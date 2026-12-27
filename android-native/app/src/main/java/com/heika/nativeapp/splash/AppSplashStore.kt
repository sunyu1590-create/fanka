package com.heika.nativeapp.splash

import android.content.Context
import android.content.SharedPreferences
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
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
import kotlin.random.Random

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
    val itemId: String = "",
)

object AppSplashStore {
    private const val DIR_NAME = "app_splash"
    private const val CONFIG_FILE = "config.json"
    private const val PREFS_NAME = "heika_app_splash_prefs"

    private const val KEY_LAST_SHOWN_MS = "last_shown_ms"
    private const val KEY_LAST_SHOWN_ITEM_ID = "last_shown_item_id"
    private const val KEY_ROUND_ROBIN_INDEX = "round_robin_index"

    private const val KEY_HAS_CONFIG = "has_ready_config"
    private const val KEY_ENABLED = "cfg_enabled"
    private const val KEY_VERSION = "cfg_version"
    private const val KEY_ROTATION_MODE = "cfg_rotation_mode"
    private const val KEY_FREQUENCY = "cfg_frequency"
    private const val KEY_INTERVAL_HOURS = "cfg_interval_hours"
    private const val KEY_STARTS_MS = "cfg_starts_ms"
    private const val KEY_ENDS_MS = "cfg_ends_ms"
    private const val KEY_ITEMS_JSON = "cfg_items_json"

    // 兼容旧版单素材 Prefs 字段
    private const val KEY_MEDIA_TYPE = "cfg_media_type"
    private const val KEY_LOCAL_MEDIA = "cfg_local_media"
    private const val KEY_LOCAL_POSTER = "cfg_local_poster"
    private const val KEY_DURATION_MS = "cfg_duration_ms"
    private const val KEY_PLAY_END = "cfg_play_end"
    private const val KEY_MUTED = "cfg_muted"
    private const val KEY_SKIP = "cfg_skip"
    private const val KEY_TARGET_URL = "cfg_target_url"

    private const val ROTATION_RANDOM_NO_REPEAT = "random_no_repeat"
    private const val ROTATION_ROUND_ROBIN = "round_robin"
    private const val ROTATION_WEIGHTED = "weighted"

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

    private fun splashDir(context: Context): File =
        File(context.filesDir, DIR_NAME).apply { if (!exists()) mkdirs() }

    private fun configFile(context: Context): File = File(splashDir(context), CONFIG_FILE)

    /**
     * 0ms 纯本地同步读取：在 MainActivity 首帧前判断本次冷启动是否需要展示自定义开屏。
     * 支持多图/多视频轮播并避开上一次展示的 itemId；绝不触发网络请求。
     */
    fun readReadySplashSync(context: Context, nowMs: Long = System.currentTimeMillis()): ReadySplash? {
        return try {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            if (!prefs.getBoolean(KEY_HAS_CONFIG, false)) {
                val cfgFile = configFile(context)
                if (!cfgFile.exists() || cfgFile.length() == 0L) {
                    prefs.edit().putBoolean(KEY_HAS_CONFIG, true).putBoolean(KEY_ENABLED, false).apply()
                    return null
                }
                val json = JSONObject(cfgFile.readText(Charsets.UTF_8))
                mirrorConfigToPrefs(prefs, json)
            }

            if (!prefs.getBoolean(KEY_ENABLED, false)) return null

            val startMs = prefs.getLong(KEY_STARTS_MS, 0L)
            if (startMs > 0L && nowMs < startMs) return null
            val endMs = prefs.getLong(KEY_ENDS_MS, 0L)
            if (endMs > 0L && nowMs >= endMs) return null

            val frequency = prefs.getString(KEY_FREQUENCY, "every_cold_start").orEmpty()
            val intervalHours = prefs.getInt(KEY_INTERVAL_HOURS, 6).coerceIn(1, 168)
            val lastShownMs = prefs.getLong(KEY_LAST_SHOWN_MS, 0L)
            if (lastShownMs > 0L) {
                when (frequency) {
                    "daily" -> if (isSameLocalDay(lastShownMs, nowMs)) return null
                    "interval_hours" -> if (nowMs - lastShownMs < intervalHours * 3_600_000L) return null
                }
            }

            val dir = splashDir(context)
            val itemsJson = prefs.getString(KEY_ITEMS_JSON, "").orEmpty()
            val candidates = if (itemsJson.isNotBlank()) {
                parseLocalCandidates(dir, JSONArray(itemsJson), nowMs)
            } else {
                emptyList()
            }

            val effectiveCandidates = if (candidates.isNotEmpty()) {
                candidates
            } else {
                // 回退读取旧版单字段镜像
                readLegacyCandidateFromPrefs(dir, prefs)?.let(::listOf) ?: emptyList()
            }
            if (effectiveCandidates.isEmpty()) return null

            val rotationMode = normalizeRotationMode(prefs.getString(KEY_ROTATION_MODE, ROTATION_RANDOM_NO_REPEAT))
            val lastShownItemId = prefs.getString(KEY_LAST_SHOWN_ITEM_ID, "").orEmpty()
            val roundRobinIndex = prefs.getInt(KEY_ROUND_ROBIN_INDEX, 0).coerceAtLeast(0)

            val (chosen, nextRrIndex) = selectCandidate(
                candidates = effectiveCandidates,
                rotationMode = rotationMode,
                lastShownItemId = lastShownItemId,
                roundRobinIndex = roundRobinIndex,
            )

            // 立即写入新的 last_shown_item_id 与 round_robin_index，确保下次冷启动轮换不重样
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
     * 主页就绪后错峰调用（IO 线程）：静默拉取多图/多视频开屏候选集并按 item.id 原子缓存。
     */
    suspend fun syncInBackground(context: Context, apiBaseUrl: String) = withContext(Dispatchers.IO) {
        try {
            val base = apiBaseUrl.trimEnd('/')
            val appCode = URLEncoder.encode(context.packageName.removeSuffix(".debug"), "UTF-8")
            val respText = httpGetText("$base/api/v1/app-splash?platform=native&appCode=$appCode") ?: return@withContext
            val root = JSONObject(respText)
            val data = root.optJSONObject("data") ?: return@withContext

            val dir = splashDir(context)
            val cfgFile = configFile(context)
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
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
                mirrorConfigToPrefs(prefs, disabledJson)
                cleanupUnusedMedia(dir, setOf(CONFIG_FILE))
                return@withContext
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
                mirrorConfigToPrefs(prefs, disabledJson)
                cleanupUnusedMedia(dir, setOf(CONFIG_FILE))
                return@withContext
            }

            val existingById = buildExistingItemsMap(currentCfg)
            val onWifi = isOnWifi(context)
            val finalItemsArray = JSONArray()
            val keepFiles = mutableSetOf(CONFIG_FILE)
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
                    if (spec.mediaType == "video" && spec.videoWifiOnly && !onWifi) {
                        deferredByWifiCount++
                        // 非 Wi-Fi 时若已有旧版有效素材则暂时保留，避免开屏断档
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
                        if (!downloadFileAtomic(spec.mediaUrl, mediaTarget)) {
                            // 下载失败时若有旧文件仍可兜底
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
                        }
                    }
                }

                if (spec.mediaType == "video" && spec.posterUrl.isNotEmpty() && !posterValid && storedMediaUrl == spec.mediaUrl) {
                    val safeId = sanitizeId(spec.id)
                    val hash = shortHash("${spec.version}|${spec.posterUrl}")
                    val posterExt = resolveExtension(spec.posterUrl, "image")
                    val posterFileName = "poster_${safeId}_${hash}.$posterExt"
                    val posterTarget = File(dir, posterFileName)
                    if (downloadFileAtomic(spec.posterUrl, posterTarget)) {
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

            // 如果全部因非 Wi-Fi 跳过且当前已有可用缓存，则保留旧配置
            if (finalItemsArray.length() == 0 && deferredByWifiCount > 0 && currentCfg?.optBoolean("enabled", false) == true) {
                return@withContext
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
                // 同时写入首条兼容字段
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
            mirrorConfigToPrefs(prefs, nextJson)
            cleanupUnusedMedia(dir, keepFiles)
        } catch (_: Throwable) {
            // 静默容错，绝不影响主流程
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
                val mediaUrl = normalizeUrl(optNullableString(obj, "mediaUrl"), base)
                if (mediaUrl.isEmpty()) continue
                val posterUrl = normalizeUrl(optNullableString(obj, "posterUrl"), base)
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
        val legacyMediaUrl = normalizeUrl(optNullableString(data, "mediaUrl"), base)
        if (legacyMediaUrl.isEmpty()) return emptyList()
        val legacyPosterUrl = normalizeUrl(optNullableString(data, "posterUrl"), base)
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

    private data class CandidateItem(
        val splash: ReadySplash,
        val weight: Int,
    )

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
                    splash = ReadySplash(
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

    private fun readLegacyCandidateFromPrefs(dir: File, prefs: SharedPreferences): CandidateItem? {
        val localMediaName = prefs.getString(KEY_LOCAL_MEDIA, "").orEmpty().trim()
        if (localMediaName.isEmpty()) return null
        val mediaFile = File(dir, localMediaName)
        if (!mediaFile.exists() || mediaFile.length() <= 0L) return null
        val localPosterName = prefs.getString(KEY_LOCAL_POSTER, "").orEmpty().trim()
        val posterFile = if (localPosterName.isNotEmpty()) {
            File(dir, localPosterName).takeIf { it.exists() && it.length() > 0L }
        } else null
        return CandidateItem(
            splash = ReadySplash(
                version = prefs.getInt(KEY_VERSION, 0),
                mediaType = if (prefs.getString(KEY_MEDIA_TYPE, "image") == "video") "video" else "image",
                mediaFile = mediaFile,
                posterFile = posterFile,
                durationMs = prefs.getLong(KEY_DURATION_MS, 2500L).coerceIn(1000L, 8000L),
                videoPlayUntilEnd = prefs.getBoolean(KEY_PLAY_END, true),
                videoMutedDefault = prefs.getBoolean(KEY_MUTED, true),
                skipEnabled = prefs.getBoolean(KEY_SKIP, true),
                targetUrl = prefs.getString(KEY_TARGET_URL, "").orEmpty().trim().ifEmpty { null },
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

    private fun mirrorConfigToPrefs(prefs: SharedPreferences, json: JSONObject) {
        val startsAt = optNullableString(json, "startsAt")
        val endsAt = optNullableString(json, "endsAt")
        val startMs = if (startsAt.isNotEmpty()) runCatching { Instant.parse(startsAt).toEpochMilli() }.getOrDefault(0L) else 0L
        val endMs = if (endsAt.isNotEmpty()) runCatching { Instant.parse(endsAt).toEpochMilli() }.getOrDefault(0L) else 0L
        val itemsArr = json.optJSONArray("items")
        prefs.edit()
            .putBoolean(KEY_HAS_CONFIG, true)
            .putBoolean(KEY_ENABLED, json.optBoolean("enabled", false))
            .putInt(KEY_VERSION, json.optInt("version", 0))
            .putString(KEY_ROTATION_MODE, normalizeRotationMode(json.optString("rotationMode", ROTATION_RANDOM_NO_REPEAT)))
            .putString(KEY_ITEMS_JSON, itemsArr?.toString().orEmpty())
            .putString(KEY_MEDIA_TYPE, if (json.optString("mediaType") == "video") "video" else "image")
            .putString(KEY_LOCAL_MEDIA, optNullableString(json, "localMediaFile"))
            .putString(KEY_LOCAL_POSTER, optNullableString(json, "localPosterFile"))
            .putLong(KEY_DURATION_MS, json.optLong("durationMs", 2500L))
            .putBoolean(KEY_PLAY_END, json.optBoolean("videoPlayUntilEnd", true))
            .putBoolean(KEY_MUTED, json.optBoolean("videoMutedDefault", true))
            .putBoolean(KEY_SKIP, json.optBoolean("skipEnabled", true))
            .putString(KEY_FREQUENCY, json.optString("frequency", "every_cold_start"))
            .putInt(KEY_INTERVAL_HOURS, json.optInt("intervalHours", 6))
            .putLong(KEY_STARTS_MS, startMs)
            .putLong(KEY_ENDS_MS, endMs)
            .putString(KEY_TARGET_URL, optNullableString(json, "targetUrl"))
            .apply()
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

    private fun normalizeUrl(raw: String, base: String): String {
        if (raw.isEmpty() || raw.equals("null", ignoreCase = true)) return ""
        return when {
            raw.startsWith("https://", ignoreCase = true) -> raw
            raw.startsWith("http://", ignoreCase = true) -> raw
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
