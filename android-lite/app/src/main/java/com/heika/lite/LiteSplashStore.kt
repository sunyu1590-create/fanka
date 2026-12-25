package com.heika.lite

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.time.Instant
import java.util.Calendar
import java.util.Locale
import java.util.concurrent.Executors

data class LiteReadySplash(
    val version: Int,
    val mediaType: String, // "image" | "video"
    val mediaFile: File,
    val posterFile: File?,
    val durationMs: Long,
    val videoPlayUntilEnd: Boolean,
    val videoMutedDefault: Boolean,
    val skipEnabled: Boolean,
    val targetUrl: String?,
)

/**
 * 轻量版自定义开屏缓存与同步器：复用官网 /api/v1/app-splash 接口，
 * 冷启动 0ms 纯本地同步读取，主页就绪后后台静默拉取并原子缓存图片/视频与封面图。
 */
internal object LiteSplashStore {
    private const val DIR_NAME = "app_splash"
    private const val CONFIG_FILE = "config.json"
    private const val PREFS_NAME = "heika_lite_splash_prefs"
    private const val KEY_LAST_SHOWN_MS = "last_shown_ms"

    private const val SYNC_THROTTLE_MS = 5L * 60L * 1000L
    private const val MAX_IMAGE_BYTES = 15L * 1024L * 1024L
    private const val MAX_VIDEO_BYTES = 60L * 1024L * 1024L
    private const val MAX_REDIRECTS = 3

    private val syncExecutor = Executors.newSingleThreadExecutor()

    @Volatile
    private var lastSyncAttemptMs: Long = 0L

    private fun splashDir(context: Context): File =
        File(context.filesDir, DIR_NAME).apply { if (!exists()) mkdirs() }

    private fun configFile(context: Context): File = File(splashDir(context), CONFIG_FILE)

    /**
     * 0ms 纯本地同步读取：在首帧前判断本次冷启动是否展示自定义开屏。
     * 绝不触发网络请求；任何校验不通过或文件缺失均返回 null，直接回退默认启动页。
     */
    fun readReadySplashSync(context: Context, nowMs: Long = System.currentTimeMillis()): LiteReadySplash? {
        return try {
            val cfgFile = configFile(context)
            if (!cfgFile.exists() || cfgFile.length() == 0L) return null
            val json = JSONObject(cfgFile.readText(Charsets.UTF_8))
            if (!json.optBoolean("enabled", false)) return null

            val startsAt = json.optString("startsAt", "").trim()
            if (startsAt.isNotEmpty()) {
                val startMs = runCatching { Instant.parse(startsAt).toEpochMilli() }.getOrNull()
                if (startMs != null && nowMs < startMs) return null
            }
            val endsAt = json.optString("endsAt", "").trim()
            if (endsAt.isNotEmpty()) {
                val endMs = runCatching { Instant.parse(endsAt).toEpochMilli() }.getOrNull()
                if (endMs != null && nowMs >= endMs) return null
            }

            val frequency = json.optString("frequency", "every_cold_start")
            val intervalHours = json.optInt("intervalHours", 6).coerceIn(1, 168)
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val lastShownMs = prefs.getLong(KEY_LAST_SHOWN_MS, 0L)
            if (lastShownMs > 0L) {
                when (frequency) {
                    "daily" -> if (isSameLocalDay(lastShownMs, nowMs)) return null
                    "interval_hours" -> if (nowMs - lastShownMs < intervalHours * 3_600_000L) return null
                }
            }

            val mediaType = if (json.optString("mediaType") == "video") "video" else "image"
            val localMediaName = json.optString("localMediaFile", "").trim()
            if (localMediaName.isEmpty()) return null
            val mediaFile = File(splashDir(context), localMediaName)
            if (!mediaFile.exists() || mediaFile.length() <= 0L) return null

            val localPosterName = json.optString("localPosterFile", "").trim()
            val posterFile = if (localPosterName.isNotEmpty()) {
                File(splashDir(context), localPosterName).takeIf { it.exists() && it.length() > 0L }
            } else null

            val targetUrl = json.optString("targetUrl", "").trim().ifEmpty { null }
            LiteReadySplash(
                version = json.optInt("version", 0),
                mediaType = mediaType,
                mediaFile = mediaFile,
                posterFile = posterFile,
                durationMs = json.optLong("durationMs", 2500L).coerceIn(1000L, 8000L),
                videoPlayUntilEnd = json.optBoolean("videoPlayUntilEnd", true),
                videoMutedDefault = json.optBoolean("videoMutedDefault", true),
                skipEnabled = json.optBoolean("skipEnabled", true),
                targetUrl = targetUrl,
            )
        } catch (_: Throwable) {
            null
        }
    }

    fun markShown(context: Context, nowMs: Long = System.currentTimeMillis()) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putLong(KEY_LAST_SHOWN_MS, nowMs)
            .apply()
    }

    /**
     * 主页就绪后后台异步调用：拉取最新开屏配置并原子预下载素材，供下次冷启动秒开。
     */
    fun syncInBackground(context: Context, apiBaseUrl: String, diagnostics: LiteDiagnostics? = null) {
        val now = System.currentTimeMillis()
        if (now - lastSyncAttemptMs < SYNC_THROTTLE_MS) return
        lastSyncAttemptMs = now
        val appContext = context.applicationContext
        val base = apiBaseUrl.trimEnd('/')

        syncExecutor.execute {
            try {
                val respText = httpGetText("$base/api/v1/app-splash") ?: return@execute
                val root = JSONObject(respText)
                val data = root.optJSONObject("data") ?: return@execute

                val dir = splashDir(appContext)
                val cfgFile = configFile(appContext)
                val currentCfg = if (cfgFile.exists()) {
                    runCatching { JSONObject(cfgFile.readText(Charsets.UTF_8)) }.getOrNull()
                } else null

                val enabled = data.optBoolean("enabled", false)
                val active = data.optBoolean("active", false)
                val remoteVersion = data.optInt("version", 0)
                val mediaType = if (data.optString("mediaType") == "video") "video" else "image"
                val mediaUrl = normalizeHttpsUrl(data.optString("mediaUrl", "").trim(), base)
                val posterUrl = normalizeHttpsUrl(data.optString("posterUrl", "").trim(), base)
                val videoWifiOnly = data.optBoolean("videoWifiOnly", true)

                if (!enabled || !active || mediaUrl.isEmpty()) {
                    val disabledJson = JSONObject().apply {
                        put("enabled", false)
                        put("version", remoteVersion)
                    }
                    writeFileAtomic(cfgFile, disabledJson.toString().toByteArray(Charsets.UTF_8))
                    cleanupUnusedMedia(dir, setOf(CONFIG_FILE))
                    return@execute
                }

                val currentVersion = currentCfg?.optInt("version", -1) ?: -1
                val currentMediaType = currentCfg?.optString("mediaType", "") ?: ""
                val currentMediaUrl = currentCfg?.optString("mediaUrl", "") ?: ""
                val currentPosterUrl = currentCfg?.optString("posterUrl", "") ?: ""
                val currentLocalMedia = currentCfg?.optString("localMediaFile", "") ?: ""
                val currentLocalPoster = currentCfg?.optString("localPosterFile", "") ?: ""

                val mediaAlreadyValid =
                    currentVersion == remoteVersion &&
                        currentMediaType == mediaType &&
                        currentMediaUrl == mediaUrl &&
                        currentLocalMedia.isNotEmpty() &&
                        File(dir, currentLocalMedia).let { it.exists() && it.length() > 0L }

                val posterMatches =
                    mediaType != "video" ||
                        posterUrl.isEmpty() ||
                        (currentPosterUrl == posterUrl &&
                            currentLocalPoster.isNotEmpty() &&
                            File(dir, currentLocalPoster).let { it.exists() && it.length() > 0L })

                var finalMediaFileName = currentLocalMedia
                var finalPosterFileName = currentLocalPoster

                if (!mediaAlreadyValid) {
                    // 视频默认仅 Wi-Fi 静默预下载，避免消耗蜂窝流量
                    if (mediaType == "video" && videoWifiOnly && !isOnWifi(appContext)) {
                        diagnostics?.record("splash_video_deferred_wifi")
                        return@execute
                    }
                    val ext = resolveExtension(mediaUrl, mediaType)
                    val mediaFileName = "splash_v${remoteVersion}.$ext"
                    val mediaTarget = File(dir, mediaFileName)
                    val maxBytes = if (mediaType == "video") MAX_VIDEO_BYTES else MAX_IMAGE_BYTES
                    if (!downloadFileAtomic(mediaUrl, mediaTarget, maxBytes)) {
                        diagnostics?.record("splash_download_failed")
                        return@execute
                    }
                    finalMediaFileName = mediaFileName
                    diagnostics?.record("splash_synced", remoteVersion.toLong())
                }

                if (mediaType == "video" && posterUrl.isNotEmpty()) {
                    if (!mediaAlreadyValid || !posterMatches) {
                        val posterExt = resolveExtension(posterUrl, "image")
                        val posterFileName = "poster_v${remoteVersion}.$posterExt"
                        val posterTarget = File(dir, posterFileName)
                        finalPosterFileName = if (downloadFileAtomic(posterUrl, posterTarget, MAX_IMAGE_BYTES)) {
                            posterFileName
                        } else {
                            ""
                        }
                    }
                } else {
                    finalPosterFileName = ""
                }

                val nextJson = JSONObject().apply {
                    put("enabled", true)
                    put("version", remoteVersion)
                    put("mediaType", mediaType)
                    put("mediaUrl", mediaUrl)
                    put("posterUrl", posterUrl)
                    put("localMediaFile", finalMediaFileName)
                    put("localPosterFile", finalPosterFileName)
                    put("durationMs", data.optLong("durationMs", 2500L))
                    put("videoPlayUntilEnd", data.optBoolean("videoPlayUntilEnd", true))
                    put("videoMutedDefault", data.optBoolean("videoMutedDefault", true))
                    put("videoWifiOnly", videoWifiOnly)
                    put("skipEnabled", data.optBoolean("skipEnabled", true))
                    put("frequency", data.optString("frequency", "every_cold_start"))
                    put("intervalHours", data.optInt("intervalHours", 6))
                    put("startsAt", optNullableString(data, "startsAt"))
                    put("endsAt", optNullableString(data, "endsAt"))
                    put("targetUrl", optNullableString(data, "targetUrl"))
                }
                writeFileAtomic(cfgFile, nextJson.toString().toByteArray(Charsets.UTF_8))

                val keep = buildSet {
                    add(CONFIG_FILE)
                    if (finalMediaFileName.isNotEmpty()) add(finalMediaFileName)
                    if (finalPosterFileName.isNotEmpty()) add(finalPosterFileName)
                }
                cleanupUnusedMedia(dir, keep)
            } catch (_: Throwable) {
                // 静默容错，绝不影响主流程
            }
        }
    }

    private fun optNullableString(json: JSONObject, key: String): String {
        if (json.isNull(key)) return ""
        return json.optString(key, "").trim()
    }

    private fun normalizeHttpsUrl(raw: String, base: String): String {
        if (raw.isEmpty() || raw.equals("null", ignoreCase = true)) return ""
        return when {
            raw.startsWith("https://", ignoreCase = true) -> raw
            raw.startsWith("/") && !raw.startsWith("//") -> "$base$raw"
            else -> ""
        }
    }

    private fun resolveExtension(urlStr: String, mediaType: String): String {
        val path = runCatching { URI(urlStr).path.orEmpty() }.getOrDefault("")
        val ext = path.substringAfterLast('.', "").lowercase(Locale.ROOT)
        return if (mediaType == "video") {
            if (ext in setOf("mp4", "webm", "mov")) ext else "mp4"
        } else {
            if (ext in setOf("webp", "png", "jpg", "jpeg", "gif")) ext else "webp"
        }
    }

    private fun isSameLocalDay(a: Long, b: Long): Boolean {
        val ca = Calendar.getInstance().apply { timeInMillis = a }
        val cb = Calendar.getInstance().apply { timeInMillis = b }
        return ca.get(Calendar.YEAR) == cb.get(Calendar.YEAR) &&
            ca.get(Calendar.DAY_OF_YEAR) == cb.get(Calendar.DAY_OF_YEAR)
    }

    private fun isOnWifi(context: Context): Boolean {
        return try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
            val net = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(net) ?: return false
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
        } catch (_: Throwable) {
            false
        }
    }

    private fun openHttpsConnection(
        urlStr: String,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
        acceptHeader: String? = null,
    ): HttpURLConnection? {
        var current = urlStr
        var redirects = 0
        while (redirects <= MAX_REDIRECTS) {
            if (!current.startsWith("https://", ignoreCase = true)) return null
            val conn = (URL(current).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                requestMethod = "GET"
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                if (!acceptHeader.isNullOrEmpty()) {
                    setRequestProperty("Accept", acceptHeader)
                }
            }
            val code = conn.responseCode
            if (code in 301..303 || code == 307 || code == 308) {
                val location = conn.getHeaderField("Location")?.trim().orEmpty()
                conn.disconnect()
                if (location.isEmpty()) return null
                val next = runCatching { URL(URL(current), location).toString() }.getOrNull() ?: return null
                if (!next.startsWith("https://", ignoreCase = true)) return null
                current = next
                redirects++
                continue
            }
            return conn
        }
        return null
    }

    private fun httpGetText(urlStr: String): String? {
        val conn = openHttpsConnection(urlStr, 8_000, 8_000, acceptHeader = "application/json") ?: return null
        return try {
            if (conn.responseCode !in 200..299) return null
            conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private fun downloadFileAtomic(urlStr: String, target: File, maxBytes: Long): Boolean {
        val tmp = File(target.parentFile, "${target.name}.tmp")
        val conn = openHttpsConnection(urlStr, 10_000, 25_000) ?: return false
        return try {
            if (conn.responseCode !in 200..299) return false
            val contentLen = conn.contentLengthLong
            if (contentLen > maxBytes) return false

            var total = 0L
            val buffer = ByteArray(32 * 1024)
            conn.inputStream.use { input ->
                FileOutputStream(tmp).use { output ->
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        total += read
                        if (total > maxBytes) return false
                        output.write(buffer, 0, read)
                    }
                    output.fd.sync()
                }
            }
            if (!tmp.exists() || tmp.length() <= 0L) {
                tmp.delete()
                return false
            }
            if (target.exists()) target.delete()
            tmp.renameTo(target)
        } catch (_: Throwable) {
            tmp.delete()
            false
        } finally {
            conn.disconnect()
        }
    }

    private fun writeFileAtomic(target: File, bytes: ByteArray) {
        val tmp = File(target.parentFile, "${target.name}.tmp")
        FileOutputStream(tmp).use {
            it.write(bytes)
            it.fd.sync()
        }
        if (target.exists()) target.delete()
        tmp.renameTo(target)
    }

    private fun cleanupUnusedMedia(dir: File, keep: Set<String>) {
        dir.listFiles()?.forEach { f ->
            if (f.isFile && f.name !in keep) {
                runCatching { f.delete() }
            }
        }
    }
}
