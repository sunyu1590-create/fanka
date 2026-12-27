package com.heika.lite

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.time.Instant
import java.util.Calendar
import java.util.Locale
import java.util.concurrent.Executors
import kotlin.random.Random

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
    val itemId: String = "",
)

/**
 * 轻量版自定义开屏缓存与同步器：复用官网 /api/v1/app-splash?platform=lite&appCode=<code> 接口，
 * 支持多图/多视频轮播（完整向后兼容旧单条响应），冷启动 0ms 纯本地同步读取并轮换展示。
 */
internal object LiteSplashStore {
    private const val DIR_NAME = "app_splash"
    private const val CONFIG_FILE = "config.json"
    private const val PREFS_NAME = "heika_lite_splash_prefs"
    private const val KEY_LAST_SHOWN_MS = "last_shown_ms"
    private const val KEY_LAST_SHOWN_ITEM_ID = "last_shown_item_id"
    private const val KEY_ROUND_ROBIN_INDEX = "round_robin_index"

    private const val ROTATION_RANDOM_NO_REPEAT = "random_no_repeat"
    private const val ROTATION_ROUND_ROBIN = "round_robin"
    private const val ROTATION_WEIGHTED = "weighted"

    private const val SYNC_THROTTLE_MS = 5L * 60L * 1000L
    private const val MAX_IMAGE_BYTES = 15L * 1024L * 1024L
    private const val MAX_VIDEO_BYTES = 60L * 1024L * 1024L
    private const val MAX_REDIRECTS = 3

    private data class RemoteItemSpec(
        val id: String,
        val version: Int,
        val mediaType: String,
        val mediaUrl: String,
        val posterUrl: String,
        val durationMs: Long,
        val videoPlayUntilEnd: Boolean,
        val videoMutedDefault: Boolean,
        val videoWifiOnly: Boolean,
        val skipEnabled: Boolean,
        val startsAt: String,
        val endsAt: String,
        val targetUrl: String,
        val weight: Int,
    )

    private data class CandidateItem(
        val splash: LiteReadySplash,
        val weight: Int,
    )

    private val syncExecutor = Executors.newSingleThreadExecutor()

    @Volatile
    private var lastSyncAttemptMs: Long = 0L

    private fun splashDir(context: Context): File =
        File(context.filesDir, DIR_NAME).apply { if (!exists()) mkdirs() }

    private fun configFile(context: Context): File = File(splashDir(context), CONFIG_FILE)

    /**
     * 0ms 纯本地同步读取：在首帧前判断本次冷启动是否展示自定义开屏。
     * 按 rotationMode 从本地已就绪候选素材中选取一条，并避开 last_shown_item_id。
     */
    fun readReadySplashSync(context: Context, nowMs: Long = System.currentTimeMillis()): LiteReadySplash? {
        return try {
            val cfgFile = configFile(context)
            if (!cfgFile.exists() || cfgFile.length() == 0L) return null
            val json = JSONObject(cfgFile.readText(Charsets.UTF_8))
            if (!json.optBoolean("enabled", false)) return null

            val startsAt = optNullableString(json, "startsAt")
            if (startsAt.isNotEmpty()) {
                val startMs = runCatching { Instant.parse(startsAt).toEpochMilli() }.getOrNull()
                if (startMs != null && nowMs < startMs) return null
            }
            val endsAt = optNullableString(json, "endsAt")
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

            val dir = splashDir(context)
            val itemsArr = json.optJSONArray("items")
            val candidates = if (itemsArr != null && itemsArr.length() > 0) {
                parseLocalCandidates(dir, itemsArr, nowMs)
            } else {
                readLegacyCandidate(dir, json)?.let(::listOf) ?: emptyList()
            }
            if (candidates.isEmpty()) return null

            val rotationMode = normalizeRotationMode(json.optString("rotationMode", ROTATION_RANDOM_NO_REPEAT))
            val lastShownItemId = prefs.getString(KEY_LAST_SHOWN_ITEM_ID, "").orEmpty()
            val roundRobinIndex = prefs.getInt(KEY_ROUND_ROBIN_INDEX, 0).coerceAtLeast(0)

            val (chosen, nextRrIndex) = selectCandidate(
                candidates = candidates,
                rotationMode = rotationMode,
                lastShownItemId = lastShownItemId,
                roundRobinIndex = roundRobinIndex,
            )

            val editor = prefs.edit().putString(KEY_LAST_SHOWN_ITEM_ID, chosen.splash.itemId)
            if (rotationMode == ROTATION_ROUND_ROBIN) {
                editor.putInt(KEY_ROUND_ROBIN_INDEX, nextRrIndex)
            }
            editor.apply()

            chosen.splash
        } catch (_: Throwable) {
            null
        }
    }

    fun markShown(context: Context, nowMs: Long = System.currentTimeMillis(), itemId: String = "") {
        val editor = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putLong(KEY_LAST_SHOWN_MS, nowMs)
        if (itemId.isNotBlank()) {
            editor.putString(KEY_LAST_SHOWN_ITEM_ID, itemId)
        }
        editor.apply()
    }

    /**
     * 主页就绪后后台异步调用：拉取最新多图/多视频开屏配置并原子预下载素材，供下次冷启动秒开。
     */
    fun syncInBackground(context: Context, apiBaseUrl: String, diagnostics: LiteDiagnostics? = null) {
        val now = System.currentTimeMillis()
        if (now - lastSyncAttemptMs < SYNC_THROTTLE_MS) return
        lastSyncAttemptMs = now
        val appContext = context.applicationContext
        val base = apiBaseUrl.trimEnd('/')

        syncExecutor.execute {
            try {
                val appCode = URLEncoder.encode(appContext.packageName.removeSuffix(".debug"), "UTF-8")
                val respText = httpGetText("$base/api/v1/app-splash?platform=lite&appCode=$appCode") ?: return@execute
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
                val rotationMode = normalizeRotationMode(data.optString("rotationMode", ROTATION_RANDOM_NO_REPEAT))
                val videoWifiOnlyDefault = data.optBoolean("videoWifiOnly", true)
                val frequency = data.optString("frequency", "every_cold_start")
                val intervalHours = data.optInt("intervalHours", 6)
                val startsAt = optNullableString(data, "startsAt")
                val endsAt = optNullableString(data, "endsAt")

                if (!enabled || !active) {
                    val disabledJson = JSONObject().apply {
                        put("enabled", false)
                        put("version", remoteVersion)
                        put("rotationMode", rotationMode)
                        put("items", JSONArray())
                    }
                    writeFileAtomic(cfgFile, disabledJson.toString().toByteArray(Charsets.UTF_8))
                    cleanupUnusedMedia(dir, setOf(CONFIG_FILE))
                    return@execute
                }

                val remoteItems = parseRemoteItems(data, base, remoteVersion, videoWifiOnlyDefault)
                if (remoteItems.isEmpty()) {
                    val disabledJson = JSONObject().apply {
                        put("enabled", false)
                        put("version", remoteVersion)
                        put("rotationMode", rotationMode)
                        put("items", JSONArray())
                    }
                    writeFileAtomic(cfgFile, disabledJson.toString().toByteArray(Charsets.UTF_8))
                    cleanupUnusedMedia(dir, setOf(CONFIG_FILE))
                    return@execute
                }

                val existingById = buildExistingItemsMap(currentCfg)
                val onWifi = isOnWifi(appContext)
                val finalItemsArray = JSONArray()
                val keepFiles = mutableSetOf(CONFIG_FILE)
                var downloadedAny = false
                var deferredByWifiCount = 0

                for (spec in remoteItems) {
                    val prev = existingById[spec.id]
                    val prevMediaUrl = prev?.optString("mediaUrl", "").orEmpty()
                    val prevPosterUrl = prev?.optString("posterUrl", "").orEmpty()
                    val prevLocalMedia = prev?.optString("localMediaFile", "").orEmpty()
                    val prevLocalPoster = prev?.optString("localPosterFile", "").orEmpty()

                    val mediaValid =
                        prevMediaUrl == spec.mediaUrl &&
                            prevLocalMedia.isNotEmpty() &&
                            File(dir, prevLocalMedia).let { it.exists() && it.length() > 0L }

                    val posterValid =
                        spec.mediaType != "video" ||
                            spec.posterUrl.isEmpty() ||
                            (prevPosterUrl == spec.posterUrl &&
                                prevLocalPoster.isNotEmpty() &&
                                File(dir, prevLocalPoster).let { it.exists() && it.length() > 0L })

                    var finalLocalMedia = if (mediaValid) prevLocalMedia else ""
                    var finalLocalPoster = if (posterValid) prevLocalPoster else ""
                    var storedMediaUrl = if (mediaValid) prevMediaUrl else spec.mediaUrl
                    var storedPosterUrl = if (posterValid) prevPosterUrl else spec.posterUrl

                    if (!mediaValid) {
                        // 视频默认仅 Wi-Fi 静默预下载，避免消耗蜂窝流量
                        if (spec.mediaType == "video" && spec.videoWifiOnly && !onWifi) {
                            deferredByWifiCount++
                            diagnostics?.record("splash_video_deferred_wifi")
                            if (prevLocalMedia.isNotEmpty() && File(dir, prevLocalMedia).let { it.exists() && it.length() > 0L }) {
                                finalLocalMedia = prevLocalMedia
                                finalLocalPoster = prevLocalPoster
                                storedMediaUrl = prevMediaUrl
                                storedPosterUrl = prevPosterUrl
                            } else {
                                continue
                            }
                        } else {
                            val safeId = sanitizeId(spec.id)
                            val hash = shortHash("${spec.version}|${spec.mediaUrl}")
                            val ext = resolveExtension(spec.mediaUrl, spec.mediaType)
                            val mediaFileName = "splash_${safeId}_${hash}.$ext"
                            val mediaTarget = File(dir, mediaFileName)
                            val maxBytes = if (spec.mediaType == "video") MAX_VIDEO_BYTES else MAX_IMAGE_BYTES
                            if (!downloadFileAtomic(spec.mediaUrl, mediaTarget, maxBytes)) {
                                diagnostics?.record("splash_download_failed")
                                if (prevLocalMedia.isNotEmpty() && File(dir, prevLocalMedia).let { it.exists() && it.length() > 0L }) {
                                    finalLocalMedia = prevLocalMedia
                                    finalLocalPoster = prevLocalPoster
                                    storedMediaUrl = prevMediaUrl
                                    storedPosterUrl = prevPosterUrl
                                } else {
                                    continue
                                }
                            } else {
                                finalLocalMedia = mediaFileName
                                storedMediaUrl = spec.mediaUrl
                                downloadedAny = true
                            }
                        }
                    }

                    if (spec.mediaType == "video" && spec.posterUrl.isNotEmpty() && !posterValid && storedMediaUrl == spec.mediaUrl) {
                        val safeId = sanitizeId(spec.id)
                        val hash = shortHash("${spec.version}|${spec.posterUrl}")
                        val posterExt = resolveExtension(spec.posterUrl, "image")
                        val posterFileName = "poster_${safeId}_${hash}.$posterExt"
                        val posterTarget = File(dir, posterFileName)
                        if (downloadFileAtomic(spec.posterUrl, posterTarget, MAX_IMAGE_BYTES)) {
                            finalLocalPoster = posterFileName
                            storedPosterUrl = spec.posterUrl
                        } else {
                            finalLocalPoster = ""
                            storedPosterUrl = ""
                        }
                    } else if (spec.mediaType != "video") {
                        finalLocalPoster = ""
                        storedPosterUrl = ""
                    }

                    if (finalLocalMedia.isEmpty()) continue
                    keepFiles.add(finalLocalMedia)
                    if (finalLocalPoster.isNotEmpty()) keepFiles.add(finalLocalPoster)

                    finalItemsArray.put(
                        JSONObject().apply {
                            put("id", spec.id)
                            put("enabled", true)
                            put("version", spec.version)
                            put("mediaType", spec.mediaType)
                            put("mediaUrl", storedMediaUrl)
                            put("posterUrl", storedPosterUrl)
                            put("localMediaFile", finalLocalMedia)
                            put("localPosterFile", finalLocalPoster)
                            put("durationMs", spec.durationMs)
                            put("videoPlayUntilEnd", spec.videoPlayUntilEnd)
                            put("videoMutedDefault", spec.videoMutedDefault)
                            put("videoWifiOnly", spec.videoWifiOnly)
                            put("skipEnabled", spec.skipEnabled)
                            put("startsAt", spec.startsAt)
                            put("endsAt", spec.endsAt)
                            put("targetUrl", spec.targetUrl)
                            put("weight", spec.weight)
                        }
                    )
                }

                if (downloadedAny) {
                    diagnostics?.record("splash_synced", remoteVersion.toLong())
                }

                if (finalItemsArray.length() == 0 && deferredByWifiCount > 0 && currentCfg?.optBoolean("enabled", false) == true) {
                    return@execute
                }

                val firstItem = finalItemsArray.optJSONObject(0)
                val nextJson = JSONObject().apply {
                    put("enabled", finalItemsArray.length() > 0)
                    put("version", remoteVersion)
                    put("rotationMode", rotationMode)
                    put("frequency", frequency)
                    put("intervalHours", intervalHours)
                    put("startsAt", startsAt)
                    put("endsAt", endsAt)
                    put("items", finalItemsArray)
                    if (firstItem != null) {
                        put("mediaType", firstItem.optString("mediaType", "image"))
                        put("mediaUrl", firstItem.optString("mediaUrl", ""))
                        put("posterUrl", firstItem.optString("posterUrl", ""))
                        put("localMediaFile", firstItem.optString("localMediaFile", ""))
                        put("localPosterFile", firstItem.optString("localPosterFile", ""))
                        put("durationMs", firstItem.optLong("durationMs", 2500L))
                        put("videoPlayUntilEnd", firstItem.optBoolean("videoPlayUntilEnd", true))
                        put("videoMutedDefault", firstItem.optBoolean("videoMutedDefault", true))
                        put("videoWifiOnly", firstItem.optBoolean("videoWifiOnly", true))
                        put("skipEnabled", firstItem.optBoolean("skipEnabled", true))
                        put("targetUrl", firstItem.optString("targetUrl", ""))
                    }
                }
                writeFileAtomic(cfgFile, nextJson.toString().toByteArray(Charsets.UTF_8))
                cleanupUnusedMedia(dir, keepFiles)
            } catch (_: Throwable) {
                // 静默容错，绝不影响主流程
            }
        }
    }

    private fun parseRemoteItems(
        data: JSONObject,
        base: String,
        remoteVersion: Int,
        videoWifiOnlyDefault: Boolean,
    ): List<RemoteItemSpec> {
        val globalMediaType = if (data.optString("mediaType") == "video") "video" else "image"
        val globalDurationMs = data.optLong("durationMs", 2500L).coerceIn(1000L, 8000L)
        val globalPlayEnd = data.optBoolean("videoPlayUntilEnd", true)
        val globalMuted = data.optBoolean("videoMutedDefault", true)
        val globalSkip = data.optBoolean("skipEnabled", true)
        val globalStartsAt = optNullableString(data, "startsAt")
        val globalEndsAt = optNullableString(data, "endsAt")
        val globalTargetUrl = optNullableString(data, "targetUrl")

        val arr = data.optJSONArray("items")
        if (arr != null && arr.length() > 0) {
            val result = ArrayList<RemoteItemSpec>(arr.length())
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                if (!obj.optBoolean("enabled", true)) continue
                if (!obj.optBoolean("active", true)) continue
                val mediaType = if (obj.optString("mediaType", globalMediaType) == "video") "video" else "image"
                val mediaUrl = normalizeHttpsUrl(optNullableString(obj, "mediaUrl"), base)
                if (mediaUrl.isEmpty()) continue
                val posterUrl = normalizeHttpsUrl(optNullableString(obj, "posterUrl"), base)
                val rawId = optNullableString(obj, "id")
                val id = rawId.ifEmpty { "item_${i}_${shortHash(mediaUrl)}" }
                result.add(
                    RemoteItemSpec(
                        id = id,
                        version = obj.optInt("version", remoteVersion),
                        mediaType = mediaType,
                        mediaUrl = mediaUrl,
                        posterUrl = posterUrl,
                        durationMs = obj.optLong("durationMs", globalDurationMs).coerceIn(1000L, 8000L),
                        videoPlayUntilEnd = obj.optBoolean("videoPlayUntilEnd", globalPlayEnd),
                        videoMutedDefault = obj.optBoolean("videoMutedDefault", globalMuted),
                        videoWifiOnly = obj.optBoolean("videoWifiOnly", videoWifiOnlyDefault),
                        skipEnabled = obj.optBoolean("skipEnabled", globalSkip),
                        startsAt = optNullableString(obj, "startsAt").ifEmpty { globalStartsAt },
                        endsAt = optNullableString(obj, "endsAt").ifEmpty { globalEndsAt },
                        targetUrl = optNullableString(obj, "targetUrl").ifEmpty { globalTargetUrl },
                        weight = obj.optInt("weight", 1).coerceAtLeast(1),
                    )
                )
            }
            if (result.isNotEmpty()) return result
        }

        // 完整向后兼容旧单字段响应
        val legacyMediaUrl = normalizeHttpsUrl(optNullableString(data, "mediaUrl"), base)
        if (legacyMediaUrl.isEmpty()) return emptyList()
        val legacyPosterUrl = normalizeHttpsUrl(optNullableString(data, "posterUrl"), base)
        val legacyId = "legacy_v${remoteVersion}_${shortHash(legacyMediaUrl)}"
        return listOf(
            RemoteItemSpec(
                id = legacyId,
                version = remoteVersion,
                mediaType = globalMediaType,
                mediaUrl = legacyMediaUrl,
                posterUrl = legacyPosterUrl,
                durationMs = globalDurationMs,
                videoPlayUntilEnd = globalPlayEnd,
                videoMutedDefault = globalMuted,
                videoWifiOnly = videoWifiOnlyDefault,
                skipEnabled = globalSkip,
                startsAt = globalStartsAt,
                endsAt = globalEndsAt,
                targetUrl = globalTargetUrl,
                weight = 1,
            )
        )
    }

    private fun buildExistingItemsMap(currentCfg: JSONObject?): Map<String, JSONObject> {
        if (currentCfg == null) return emptyMap()
        val map = LinkedHashMap<String, JSONObject>()
        val arr = currentCfg.optJSONArray("items")
        if (arr != null && arr.length() > 0) {
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "").trim()
                if (id.isNotEmpty()) map[id] = obj
            }
        } else {
            val legacyMedia = currentCfg.optString("mediaUrl", "").trim()
            val legacyLocal = currentCfg.optString("localMediaFile", "").trim()
            if (legacyMedia.isNotEmpty() && legacyLocal.isNotEmpty()) {
                val legacyId = "legacy_v${currentCfg.optInt("version", 0)}_${shortHash(legacyMedia)}"
                map[legacyId] = JSONObject(currentCfg.toString()).put("id", legacyId)
            }
        }
        return map
    }

    private fun parseLocalCandidates(dir: File, arr: JSONArray, nowMs: Long): List<CandidateItem> {
        val result = ArrayList<CandidateItem>(arr.length())
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            if (!obj.optBoolean("enabled", true)) continue
            val startsAt = optNullableString(obj, "startsAt")
            if (startsAt.isNotEmpty()) {
                val startMs = runCatching { Instant.parse(startsAt).toEpochMilli() }.getOrNull()
                if (startMs != null && nowMs < startMs) continue
            }
            val endsAt = optNullableString(obj, "endsAt")
            if (endsAt.isNotEmpty()) {
                val endMs = runCatching { Instant.parse(endsAt).toEpochMilli() }.getOrNull()
                if (endMs != null && nowMs >= endMs) continue
            }
            val localMediaName = optNullableString(obj, "localMediaFile")
            if (localMediaName.isEmpty()) continue
            val mediaFile = File(dir, localMediaName)
            if (!mediaFile.exists() || mediaFile.length() <= 0L) continue
            val localPosterName = optNullableString(obj, "localPosterFile")
            val posterFile = if (localPosterName.isNotEmpty()) {
                File(dir, localPosterName).takeIf { it.exists() && it.length() > 0L }
            } else null
            val mediaType = if (obj.optString("mediaType") == "video") "video" else "image"
            val itemId = optNullableString(obj, "id").ifEmpty { localMediaName }
            result.add(
                CandidateItem(
                    splash = LiteReadySplash(
                        version = obj.optInt("version", 0),
                        mediaType = mediaType,
                        mediaFile = mediaFile,
                        posterFile = posterFile,
                        durationMs = obj.optLong("durationMs", 2500L).coerceIn(1000L, 8000L),
                        videoPlayUntilEnd = obj.optBoolean("videoPlayUntilEnd", true),
                        videoMutedDefault = obj.optBoolean("videoMutedDefault", true),
                        skipEnabled = obj.optBoolean("skipEnabled", true),
                        targetUrl = optNullableString(obj, "targetUrl").ifEmpty { null },
                        itemId = itemId,
                    ),
                    weight = obj.optInt("weight", 1).coerceAtLeast(1),
                )
            )
        }
        return result
    }

    private fun readLegacyCandidate(dir: File, json: JSONObject): CandidateItem? {
        val localMediaName = optNullableString(json, "localMediaFile")
        if (localMediaName.isEmpty()) return null
        val mediaFile = File(dir, localMediaName)
        if (!mediaFile.exists() || mediaFile.length() <= 0L) return null
        val localPosterName = optNullableString(json, "localPosterFile")
        val posterFile = if (localPosterName.isNotEmpty()) {
            File(dir, localPosterName).takeIf { it.exists() && it.length() > 0L }
        } else null
        return CandidateItem(
            splash = LiteReadySplash(
                version = json.optInt("version", 0),
                mediaType = if (json.optString("mediaType") == "video") "video" else "image",
                mediaFile = mediaFile,
                posterFile = posterFile,
                durationMs = json.optLong("durationMs", 2500L).coerceIn(1000L, 8000L),
                videoPlayUntilEnd = json.optBoolean("videoPlayUntilEnd", true),
                videoMutedDefault = json.optBoolean("videoMutedDefault", true),
                skipEnabled = json.optBoolean("skipEnabled", true),
                targetUrl = optNullableString(json, "targetUrl").ifEmpty { null },
                itemId = localMediaName,
            ),
            weight = 1,
        )
    }

    private fun selectCandidate(
        candidates: List<CandidateItem>,
        rotationMode: String,
        lastShownItemId: String,
        roundRobinIndex: Int,
    ): Pair<CandidateItem, Int> {
        if (candidates.size == 1) return candidates[0] to 0
        return when (rotationMode) {
            ROTATION_ROUND_ROBIN -> {
                var idx = roundRobinIndex % candidates.size
                if (candidates[idx].splash.itemId == lastShownItemId) {
                    idx = (idx + 1) % candidates.size
                }
                candidates[idx] to ((idx + 1) % candidates.size)
            }
            ROTATION_WEIGHTED -> {
                val pool = candidates.filter { it.splash.itemId != lastShownItemId }.ifEmpty { candidates }
                val totalWeight = pool.sumOf { it.weight.coerceAtLeast(1) }.coerceAtLeast(1)
                var roll = Random.nextInt(totalWeight)
                var picked = pool.last()
                for (item in pool) {
                    val w = item.weight.coerceAtLeast(1)
                    if (roll < w) {
                        picked = item
                        break
                    }
                    roll -= w
                }
                picked to roundRobinIndex
            }
            else -> {
                val pool = candidates.filter { it.splash.itemId != lastShownItemId }.ifEmpty { candidates }
                pool[Random.nextInt(pool.size)] to roundRobinIndex
            }
        }
    }

    private fun normalizeRotationMode(raw: String?): String = when (raw?.trim()) {
        ROTATION_ROUND_ROBIN -> ROTATION_ROUND_ROBIN
        ROTATION_WEIGHTED -> ROTATION_WEIGHTED
        else -> ROTATION_RANDOM_NO_REPEAT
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

    private fun sanitizeId(raw: String): String =
        raw.replace(Regex("[^a-zA-Z0-9_-]"), "_").take(48).ifEmpty { "item" }

    private fun shortHash(input: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
        return digest.take(4).joinToString("") { "%02x".format(it) }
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
