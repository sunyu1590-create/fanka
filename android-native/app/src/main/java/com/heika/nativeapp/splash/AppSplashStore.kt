package com.heika.nativeapp.splash

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.util.Calendar

data class ReadySplash(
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

object AppSplashStore {
    private const val DIR_NAME = "app_splash"
    private const val CONFIG_FILE = "config.json"
    private const val PREFS_NAME = "heika_app_splash_prefs"
    private const val KEY_LAST_SHOWN_MS = "last_shown_ms"

    private fun splashDir(context: Context): File =
        File(context.filesDir, DIR_NAME).apply { if (!exists()) mkdirs() }

    private fun configFile(context: Context): File = File(splashDir(context), CONFIG_FILE)

    /**
     * 0ms 纯本地同步读取：在 MainActivity 首帧前判断本次冷启动是否需要展示自定义开屏。
     * 绝不触发网络请求；任何校验不通过或文件缺失均返回 null，直接进入主页。
     */
    fun readReadySplashSync(context: Context, nowMs: Long = System.currentTimeMillis()): ReadySplash? {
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
                    "daily" -> {
                        if (isSameLocalDay(lastShownMs, nowMs)) return null
                    }
                    "interval_hours" -> {
                        if (nowMs - lastShownMs < intervalHours * 3600_000L) return null
                    }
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
            ReadySplash(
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
     * 主页就绪后错峰调用（IO 线程）：静默拉取最新开屏配置并原子预下载素材，供下次冷启动秒开。
     */
    suspend fun syncInBackground(context: Context, apiBaseUrl: String) = withContext(Dispatchers.IO) {
        try {
            val base = apiBaseUrl.trimEnd('/')
            val respText = httpGetText("$base/api/v1/app-splash") ?: return@withContext
            val root = JSONObject(respText)
            val data = root.optJSONObject("data") ?: return@withContext

            val dir = splashDir(context)
            val cfgFile = configFile(context)
            val currentCfg = if (cfgFile.exists()) runCatching { JSONObject(cfgFile.readText(Charsets.UTF_8)) }.getOrNull() else null

            val enabled = data.optBoolean("enabled", false)
            val active = data.optBoolean("active", false)
            val remoteVersion = data.optInt("version", 0)
            val mediaType = if (data.optString("mediaType") == "video") "video" else "image"
            val mediaUrl = data.optString("mediaUrl", "").trim()
            val posterUrl = data.optString("posterUrl", "").trim()
            val videoWifiOnly = data.optBoolean("videoWifiOnly", true)

            if (!enabled || !active || mediaUrl.isEmpty()) {
                val disabledJson = JSONObject().apply {
                    put("enabled", false)
                    put("version", remoteVersion)
                }
                writeFileAtomic(cfgFile, disabledJson.toString().toByteArray(Charsets.UTF_8))
                cleanupUnusedMedia(dir, emptySet())
                return@withContext
            }

            val currentVersion = currentCfg?.optInt("version", -1) ?: -1
            val currentMediaUrl = currentCfg?.optString("mediaUrl", "") ?: ""
            val currentLocalMedia = currentCfg?.optString("localMediaFile", "") ?: ""
            val currentLocalPoster = currentCfg?.optString("localPosterFile", "") ?: ""
            val mediaAlreadyValid =
                currentVersion == remoteVersion &&
                    currentMediaUrl == mediaUrl &&
                    currentLocalMedia.isNotEmpty() &&
                    File(dir, currentLocalMedia).let { it.exists() && it.length() > 0L }

            var finalMediaFileName = currentLocalMedia
            var finalPosterFileName = currentLocalPoster

            if (!mediaAlreadyValid) {
                // 视频默认仅 Wi-Fi 静默预下载，避免偷跑蜂窝流量
                if (mediaType == "video" && videoWifiOnly && !isOnWifi(context)) {
                    return@withContext
                }
                val ext = if (mediaType == "video") "mp4" else "webp"
                val mediaFileName = "splash_v${remoteVersion}.$ext"
                val mediaTarget = File(dir, mediaFileName)
                if (!downloadFileAtomic(mediaUrl, mediaTarget)) return@withContext
                finalMediaFileName = mediaFileName

                if (mediaType == "video" && posterUrl.isNotEmpty()) {
                    val posterFileName = "poster_v${remoteVersion}.webp"
                    val posterTarget = File(dir, posterFileName)
                    if (downloadFileAtomic(posterUrl, posterTarget)) {
                        finalPosterFileName = posterFileName
                    } else {
                        finalPosterFileName = ""
                    }
                } else {
                    finalPosterFileName = ""
                }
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
                put("startsAt", data.optString("startsAt", ""))
                put("endsAt", data.optString("endsAt", ""))
                put("targetUrl", data.optString("targetUrl", ""))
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
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
        } catch (_: Throwable) {
            false
        }
    }

    private fun httpGetText(urlStr: String): String? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8_000
                readTimeout = 8_000
                setRequestProperty("Accept", "application/json")
            }
            if (conn.responseCode !in 200..299) return null
            conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            conn?.disconnect()
        }
    }

    private fun downloadFileAtomic(urlStr: String, target: File): Boolean {
        var conn: HttpURLConnection? = null
        val tmp = File(target.parentFile, "${target.name}.tmp")
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 10_000
                readTimeout = 20_000
            }
            if (conn.responseCode !in 200..299) return false
            conn.inputStream.use { input ->
                FileOutputStream(tmp).use { output ->
                    input.copyTo(output, bufferSize = 32 * 1024)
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
            conn?.disconnect()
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
