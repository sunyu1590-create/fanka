package com.heika.nativeapp.data

import org.json.JSONArray
import org.json.JSONObject

/** 个人中心置顶引用（最多 3 项，支持作品 post / 合集 series / 应用 app）。 */
data class PinnedItemRef(
    val type: String,
    val id: String,
) {
    fun key(): String = "$type:$id"
    fun toJson(): JSONObject = JSONObject().put("type", type).put("id", id)

    companion object {
        fun from(json: JSONObject): PinnedItemRef? {
            val type = json.optString("type")
            val id = json.optString("id")
            if (type !in setOf("post", "series", "app") || id.isBlank()) return null
            return PinnedItemRef(type = type, id = id)
        }
    }
}

/** 个人中心「我发布的应用 / 我收藏的应用」紧凑卡片模型。 */
data class ContentControlAppCard(
    val id: String,
    val slug: String,
    val name: String,
    val tagline: String,
    val iconUrl: String?,
    val coverUrl: String?,
    val status: String,
    val pricingType: String,
    val priceCoins: Int,
    val isOpenSource: Boolean,
    val acquisitionCount: Int,
    val ratingAverage: Double,
    val ratingCount: Int,
) {
    companion object {
        fun from(json: JSONObject): ContentControlAppCard = ContentControlAppCard(
            id = json.optString("id"),
            slug = json.optString("slug"),
            name = json.optString("name", json.optString("slug")),
            tagline = json.optString("tagline"),
            iconUrl = json.optString("iconUrl").takeIf { it.isNotBlank() && it != "null" }?.toWebUrl(),
            coverUrl = json.optString("coverUrl").takeIf { it.isNotBlank() && it != "null" }?.toWebUrl(),
            status = json.optString("status", "published"),
            pricingType = json.optString("pricingType", "free"),
            priceCoins = json.optInt("priceCoins", 0),
            isOpenSource = json.optBoolean("isOpenSource"),
            acquisitionCount = json.optInt("acquisitionCount", 0),
            ratingAverage = json.optDouble("ratingAverage", 0.0).takeIf { it.isFinite() } ?: 0.0,
            ratingCount = json.optInt("ratingCount", 0),
        )
    }
}

/** 个人中心「我收藏的合集」紧凑卡片模型。 */
data class ContentControlSeriesCard(
    val id: String,
    val title: String,
    val description: String,
    val coverUrl: String?,
    val kind: String,
    val status: String,
    val creatorId: String,
    val publishedCount: Int,
) {
    val kindLabel: String
        get() = when (kind) {
            "tutorial" -> "教程"
            "resource" -> "资源"
            else -> "连载"
        }

    companion object {
        fun from(json: JSONObject): ContentControlSeriesCard {
            val count = if (json.has("publishedCount") && !json.isNull("publishedCount")) {
                json.optInt("publishedCount", 0)
            } else {
                json.optInt("postCount", 0)
            }
            return ContentControlSeriesCard(
                id = json.optString("id"),
                title = json.optString("title", "未命名合集"),
                description = json.optString("description"),
                coverUrl = json.optString("coverUrl").takeIf { it.isNotBlank() && it != "null" }?.toWebUrl(),
                kind = json.optString("kind", "serial"),
                status = json.optString("status", "ongoing"),
                creatorId = json.optString("creatorId"),
                publishedCount = count,
            )
        }
    }
}

/** GET /api/v1/me/content-controls 响应快照。 */
data class ContentControlsState(
    val pinnedItems: List<PinnedItemRef> = emptyList(),
    val maxPinned: Int = MAX_PINNED_ITEMS,
    val bookmarksVisibility: String = "public",
    val likesVisibility: String = "public",
    val publishedApps: List<ContentControlAppCard> = emptyList(),
    val favoriteApps: List<ContentControlAppCard> = emptyList(),
    val savedCollections: List<ContentControlSeriesCard> = emptyList(),
) {
    fun isPinned(type: String, id: String): Boolean =
        pinnedItems.any { it.type == type && it.id == id }

    companion object {
        const val MAX_PINNED_ITEMS = 3

        val VISIBILITY_OPTIONS = listOf(
            "public" to "所有人可见",
            "mutual" to "互关好友可见",
            "custom" to "指定人可见",
            "private" to "仅自己可见",
        )

        fun visibilityLabel(code: String): String = when (code) {
            "mutual" -> "互关可见"
            "custom" -> "指定人"
            "private" -> "私密"
            else -> "公开"
        }

        fun from(json: JSONObject): ContentControlsState = ContentControlsState(
            pinnedItems = json.optJSONArray("pinnedItems").jsonObjects().mapNotNull(PinnedItemRef::from),
            maxPinned = json.optInt("maxPinned", MAX_PINNED_ITEMS).coerceAtLeast(1),
            bookmarksVisibility = json.optString("bookmarksVisibility", "public"),
            likesVisibility = json.optString("likesVisibility", "public"),
            publishedApps = json.optJSONArray("publishedApps").jsonObjects().map(ContentControlAppCard::from),
            favoriteApps = json.optJSONArray("favoriteApps").jsonObjects().map(ContentControlAppCard::from),
            savedCollections = json.optJSONArray("savedCollections").jsonObjects().map(ContentControlSeriesCard::from),
        )
    }
}

/** GET /api/v1/ads/serve 统一原生广告素材（硬性排除翻卡页槽位）。 */
data class HeikaAdItem(
    val slot: String,
    val format: String = "card",
    val placementId: String? = null,
    val creativeId: String? = null,
    val kind: String = "card",
    val title: String,
    val body: String? = null,
    val image: String? = null,
    val landingUrl: String? = null,
    val fallback: Boolean = false,
    val isSponsored: Boolean = true,
    val appTagline: String? = null,
    val appCategory: String? = null,
    val appPricingLabel: String? = null,
) {
    companion object {
        fun isBlockedFlipSlot(slot: String): Boolean =
            slot == "home.banner" || slot.startsWith("flip.")

        fun from(json: JSONObject): HeikaAdItem? {
            val slot = json.optString("slot")
            if (slot.isBlank() || isBlockedFlipSlot(slot)) return null
            val title = json.optString("title").trim()
            if (title.isBlank()) return null
            val extra = json.optJSONObject("extraMeta")
            return HeikaAdItem(
                slot = slot,
                format = json.optString("format", "card"),
                placementId = json.optString("placementId").takeIf { it.isNotBlank() && it != "null" },
                creativeId = json.optString("creativeId").takeIf { it.isNotBlank() && it != "null" },
                kind = json.optString("kind", "card"),
                title = title,
                body = json.optString("body").takeIf { it.isNotBlank() && it != "null" },
                image = json.optString("image").takeIf { it.isNotBlank() && it != "null" }?.toWebUrl(),
                landingUrl = json.optString("landingUrl").takeIf { it.isNotBlank() && it != "null" },
                fallback = json.optBoolean("fallback", false),
                isSponsored = json.optBoolean("isSponsored", !json.optBoolean("fallback", false)),
                appTagline = extra?.optString("tagline")?.takeIf(String::isNotBlank),
                appCategory = extra?.optString("category")?.takeIf(String::isNotBlank),
                appPricingLabel = extra?.optString("pricingLabel")?.takeIf(String::isNotBlank),
            )
        }
    }
}

/** 图文/视频混刷流偏好（与 Web 端 localStorage 结构对齐）。 */
data class HeikaStreamPrefs(
    val mode: String = "mixed",
    val videoRatio: Int = 60,
    val pacePredict: Boolean = true,
) {
    val modeLabel: String
        get() = when (mode) {
            "video" -> "只看视频"
            "article" -> "只看图文"
            else -> "混刷 $videoRatio:${100 - videoRatio}"
        }

    fun normalized(): HeikaStreamPrefs = copy(
        mode = when (mode) {
            "video", "article", "mixed" -> mode
            else -> "mixed"
        },
        videoRatio = videoRatio.coerceIn(0, 100),
    )

    fun toJson(): JSONObject = JSONObject()
        .put("mode", mode)
        .put("videoRatio", videoRatio)
        .put("pacePredict", pacePredict)

    companion object {
        fun fromJson(raw: String?): HeikaStreamPrefs {
            if (raw.isNullOrBlank()) return HeikaStreamPrefs()
            return runCatching {
                val o = JSONObject(raw)
                HeikaStreamPrefs(
                    mode = o.optString("mode", "mixed"),
                    videoRatio = o.optInt("videoRatio", 60),
                    pacePredict = o.optBoolean("pacePredict", true),
                ).normalized()
            }.getOrDefault(HeikaStreamPrefs())
        }
    }
}

/** 文章 BGM 上传确认结果。 */
data class UploadedAudioResult(
    val path: String,
    val url: String,
    val title: String,
    val durationSec: Int,
    val originalBytes: Long,
    val byteSize: Long,
    val mimeType: String,
    val reused: Boolean = false,
) {
    companion object {
        const val MAX_SOURCE_BYTES = 200L * 1024L * 1024L
        const val MAX_UPLOAD_BYTES = 15L * 1024L * 1024L
        const val MAX_DURATION_SEC = 600
        const val CONSENT_PHRASE = "我已知晓并同意"
        const val TERMS_VERSION = "v1-2026-12-25"

        fun from(json: JSONObject): UploadedAudioResult = UploadedAudioResult(
            path = json.optString("path"),
            url = json.optString("url").toWebUrl(),
            title = json.optString("title", "背景音乐"),
            durationSec = json.optInt("duration_sec", 0),
            originalBytes = json.optLong("original_bytes", 0L),
            byteSize = json.optLong("byte_size", 0L),
            mimeType = json.optString("mime_type", "audio/mp4"),
            reused = json.optBoolean("reused", false),
        )
    }
}

fun JSONArray?.toStringList(): List<String> {
    if (this == null) return emptyList()
    return buildList(length()) {
        for (i in 0 until length()) {
            val v = optString(i)
            if (v.isNotBlank() && v != "null") add(v)
        }
    }
}
