package com.heika.nativeapp.data

import com.heika.nativeapp.core.data.BuildConfig
import org.json.JSONArray
import org.json.JSONObject

data class HeikaPost(
    val id: Int,
    val cloudId: String,
    val channel: String,
    val tag: String,
    val title: String,
    val body: String,
    val tags: List<String>,
    val author: String,
    val authorId: String?,
    val authorAvatar: String?,
    val authorBadges: List<HeikaPostBadge> = emptyList(),
    val date: String,
    val thumbnails: List<String>,
    val images: List<String>,
    val videos: List<String> = emptyList(),
    val videoPoster: String? = null,
    val ratingAverage: Double?,
    val ratingCount: Int,
    val likeCount: Int,
    val contentType: String,
    val viewCount: Int,
    val saved: Boolean,
    val rawJson: String,
    val rarityTier: String = "pending",
    val resourceData: JSONObject = JSONObject(),
    val usageScenarios: List<String> = emptyList(),
    val aiSummary: String? = null,
    val status: String = "published",
    /** 所属合集（第一篇最多属于一个作者合集），用于详情页目录入口与卡片徽标。 */
    val seriesId: String? = null,
    val seriesTitle: String? = null,
    val seriesOrder: Int? = null,
    /** 首图真实宽高比（宽/高），供列表首帧预留比例。 */
    val imageRatio: Float? = null,
    /** 求助帖：2 条以上超过 6 个字的不同用户评论即求助成功，成功 24h 删除，否则 72h 删除。 */
    val postKind: String = "normal",
    val helpResolvedAt: String? = null,
    val helpDeleteAt: String? = null,
    val helpExpiredAt: String? = null,
    val helpEffectiveComments: Int? = null,
    val helpStatus: String? = null,
    /** AI 质量驳回意见与修改范文（仅作者/管理员读取未公开作品时返回）。 */
    val rejection: HeikaRejection? = null,
    /** v2.91.x 翻卡应用推荐字段。 */
    val cardKind: String = "post",
    val appSlug: String? = null,
    val appIcon: String? = null,
    val appTagline: String? = null,
    val appAcquisitionCount: Int = 0,
    val appIsOpenSource: Boolean = false,
    val pricingType: String = "free",
    val priceCoins: Int = 0,
    /** v2.91.x 文章配乐（BGM）与可见度字段。 */
    val bgmUrl: String? = null,
    val bgmTitle: String? = null,
    val bgmDurationSec: Int? = null,
    val bgmDisabled: Boolean = false,
    val visibility: String = "public",
    val visibleToUserIds: List<String> = emptyList(),
    val mediaItems: List<HeikaPostMediaItem> = emptyList(),
    val hasLivePhoto: Boolean = false,
    val livePhotoCount: Int = 0,
) {
    val isAppCard: Boolean get() = cardKind == "app" || id >= 900_000_000
    val thumbnail: String? get() = thumbnails.firstOrNull() ?: images.firstOrNull() ?: videoPoster ?: if (isAppCard) appIcon else null
    val isVideoOnly: Boolean get() = videos.isNotEmpty() && images.isEmpty()
    val hasRating: Boolean get() = ratingCount > 0 && ratingAverage != null

    companion object {
        fun from(json: JSONObject): HeikaPost {
            val images = json.stringList("images")
            val videos = json.stringList("videos").ifEmpty {
                listOfNotNull(json.optString("video").takeIf { it.isNotBlank() && it != "null" })
            }
            val videoPoster = json.optString("videoPoster").takeIf { it.isNotBlank() && it != "null" }?.toWebUrl()
            val thumbnails = json.stringList("thumbnailImages").ifEmpty {
                listOfNotNull(json.optString("image").takeIf(String::isNotBlank))
            }
            val imageSizes = json.optJSONArray("imageSizes") ?: json.optJSONArray("image_sizes")
            val firstImageSize = imageSizes?.optJSONObject(0)
            val imageWidth = firstImageSize?.optDouble("width", 0.0) ?: 0.0
            val imageHeight = firstImageSize?.optDouble("height", 0.0) ?: 0.0
            val imageRatio = if (imageWidth > 0.0 && imageHeight > 0.0) (imageWidth / imageHeight).toFloat() else null
            val clientId = PostIdMapping.clientId(json.opt("clientId"), json.opt("client_id"), json.opt("id"))
            val rejectionJson = json.optJSONObject("rejection")
            val parsedMediaItems = (json.optJSONArray("mediaItems") ?: json.optJSONArray("media_items"))
                .jsonObjects()
                .mapNotNull { m ->
                    val rawUrl = m.optString("url").takeIf { it.isNotBlank() && it != "null" } ?: return@mapNotNull null
                    val rawKind = m.optString("kind", "image").lowercase().ifBlank { "image" }
                    val thumb = (m.optString("thumbnailUrl").takeIf { it.isNotBlank() && it != "null" }
                        ?: m.optString("thumbnail_url").takeIf { it.isNotBlank() && it != "null" })?.toWebUrl()
                    val retina = (m.optString("retinaUrl").takeIf { it.isNotBlank() && it != "null" }
                        ?: m.optString("retina_url").takeIf { it.isNotBlank() && it != "null" })?.toWebUrl()
                    val motionUrl = (m.optString("motionUrl").takeIf { it.isNotBlank() && it != "null" }
                        ?: m.optString("motion_url").takeIf { it.isNotBlank() && it != "null" })?.toWebUrl()
                    val motionDurationMs = when {
                        m.has("motionDurationMs") && !m.isNull("motionDurationMs") -> m.optInt("motionDurationMs").takeIf { it > 0 }
                        m.has("motion_duration_ms") && !m.isNull("motion_duration_ms") -> m.optInt("motion_duration_ms").takeIf { it > 0 }
                        else -> null
                    }
                    val motionHasAudio = when {
                        m.has("motionHasAudio") && !m.isNull("motionHasAudio") -> m.optBoolean("motionHasAudio", false)
                        m.has("motion_has_audio") && !m.isNull("motion_has_audio") -> m.optBoolean("motion_has_audio", false)
                        else -> false
                    }
                    val storagePath = m.optString("storagePath").takeIf { it.isNotBlank() && it != "null" }
                        ?: m.optString("path").takeIf { it.isNotBlank() && it != "null" }
                        ?: m.optString("storage_path").takeIf { it.isNotBlank() && it != "null" }
                        ?: ""
                    val motionVideoPath = m.optString("motionVideoPath").takeIf { it.isNotBlank() && it != "null" }
                        ?: m.optString("motion_video_path").takeIf { it.isNotBlank() && it != "null" }
                    val w = if (m.has("width") && !m.isNull("width")) m.optInt("width").takeIf { it > 0 } else null
                    val h = if (m.has("height") && !m.isNull("height")) m.optInt("height").takeIf { it > 0 } else null
                    val sortOrder = when {
                        m.has("sortOrder") && !m.isNull("sortOrder") -> m.optInt("sortOrder")
                        m.has("sort_order") && !m.isNull("sort_order") -> m.optInt("sort_order")
                        else -> null
                    }
                    HeikaPostMediaItem(
                        kind = rawKind,
                        url = rawUrl.toWebUrl(),
                        thumbnailUrl = thumb,
                        retinaUrl = retina,
                        motionUrl = motionUrl,
                        motionDurationMs = motionDurationMs,
                        motionHasAudio = motionHasAudio,
                        storagePath = storagePath,
                        motionVideoPath = motionVideoPath,
                        width = w,
                        height = h,
                        sortOrder = sortOrder,
                    )
                }
                .let { items ->
                    if (items.any { it.sortOrder != null }) {
                        items.withIndex()
                            .sortedWith(compareBy<IndexedValue<HeikaPostMediaItem>>({ it.value.sortOrder ?: Int.MAX_VALUE }, { it.index }))
                            .map { it.value }
                    } else {
                        items
                    }
                }
            val computedLiveCount = parsedMediaItems.count { it.kind == "live_photo" }
            val livePhotoCount = when {
                json.has("livePhotoCount") && !json.isNull("livePhotoCount") -> json.optInt("livePhotoCount").coerceAtLeast(computedLiveCount)
                json.has("live_photo_count") && !json.isNull("live_photo_count") -> json.optInt("live_photo_count").coerceAtLeast(computedLiveCount)
                else -> computedLiveCount
            }
            val hasLivePhoto = json.optBoolean("hasLivePhoto", json.optBoolean("has_live_photo", livePhotoCount > 0)) || livePhotoCount > 0
            return HeikaPost(
                // Detail API responses include both the UUID `id` and numeric `client_id`.
                // The presentation mapper uses numeric `id`, but the raw detail row is spread
                // after it and therefore restores the UUID. Never coerce that UUID to zero.
                id = clientId,
                cloudId = PostIdMapping.cloudId(json.optString("cloudId"), json.optString("id"), json.optString("cloud_id")),
                channel = json.optString("channel", "community"),
                tag = json.optString("tag", "生活"),
                title = json.optString("title", "无标题内容"),
                body = json.optString("body"),
                tags = json.stringList("topics"),
                author = json.optString("author", "黑卡编辑部"),
                authorId = json.optString("authorId").takeIf(String::isNotBlank),
                authorAvatar = json.optString("authorAvatar").takeIf(String::isNotBlank)?.toWebUrl(),
                authorBadges = json.optJSONArray("authorBadges").jsonObjects().map { badge ->
                    HeikaPostBadge(
                        id = badge.optString("id"),
                        label = badge.optString("label"),
                        description = badge.optString("description"),
                        color = badge.optString("color"),
                    )
                },
                date = json.optString("date"),
                thumbnails = thumbnails.map(String::toWebUrl),
                images = images.map(String::toWebUrl),
                videos = videos.map(String::toWebUrl),
                videoPoster = videoPoster,
                ratingAverage = if (json.has("ratingAverage") && !json.isNull("ratingAverage")) json.optDouble("ratingAverage") else null,
                ratingCount = json.optInt("ratingCount"),
                likeCount = json.optInt("likeCount"),
                contentType = json.optString("contentType", "community_post"),
                viewCount = json.optInt("viewCount"),
                saved = json.optBoolean("saved"),
                rawJson = json.toString(),
                rarityTier = json.optString("rarityTier", "pending").takeIf { it in setOf("ordinary", "S", "SS", "SSS", "pending") } ?: "pending",
                resourceData = json.optJSONObject("resourceData") ?: json.optJSONObject("resource_data") ?: JSONObject(),
                usageScenarios = json.stringList("usageScenarios").ifEmpty { json.stringList("usage_scenarios") },
                aiSummary = json.optString("aiSummary").takeIf { it.isNotBlank() && it != "null" },
                status = json.optString("status", "published"),
                seriesId = (json.optString("seriesId").takeIf(String::isNotBlank) ?: json.optString("series_id").takeIf(String::isNotBlank)),
                seriesTitle = json.optString("seriesTitle").takeIf(String::isNotBlank),
                seriesOrder = json.optInt("seriesOrder").takeIf { it > 0 } ?: json.optInt("series_order").takeIf { it > 0 },
                imageRatio = imageRatio,
                postKind = if (json.optString("postKind") == "help") "help" else "normal",
                helpResolvedAt = json.optString("helpResolvedAt").takeIf(String::isNotBlank),
                helpDeleteAt = json.optString("helpDeleteAt").takeIf(String::isNotBlank),
                helpExpiredAt = json.optString("helpExpiredAt").takeIf(String::isNotBlank),
                helpEffectiveComments = json.optInt("helpEffectiveComments", -1).takeIf { it >= 0 },
                helpStatus = json.optString("helpStatus").takeIf { it.isNotBlank() },
                rejection = rejectionJson?.let { r ->
                    HeikaRejection(
                        reason = r.optString("reason"),
                        revisionSample = r.optString("revisionSample"),
                        issues = r.optJSONArray("issues").jsonObjects().map { issue ->
                            HeikaRejectionIssue(
                                quote = issue.optString("quote"),
                                problem = issue.optString("problem"),
                                fix = issue.optString("fix"),
                            )
                        },
                        qualityScore = if (r.has("qualityScore") && !r.isNull("qualityScore")) r.optInt("qualityScore") else null,
                        createdAt = r.optString("createdAt").takeIf(String::isNotBlank),
                    )
                },
                cardKind = json.optString("cardKind", "post").ifBlank { "post" },
                appSlug = json.optString("appSlug").takeIf { it.isNotBlank() && it != "null" },
                appIcon = json.optString("appIcon").takeIf { it.isNotBlank() && it != "null" }?.toWebUrl(),
                appTagline = json.optString("appTagline").takeIf { it.isNotBlank() && it != "null" },
                appAcquisitionCount = json.optInt("appAcquisitionCount", 0),
                appIsOpenSource = json.optBoolean("appIsOpenSource", false),
                pricingType = json.optString("pricingType", "free"),
                priceCoins = json.optInt("priceCoins", 0),
                bgmUrl = json.optString("bgmUrl").takeIf { it.isNotBlank() && it != "null" }?.toWebUrl(),
                bgmTitle = json.optString("bgmTitle").takeIf { it.isNotBlank() && it != "null" },
                bgmDurationSec = json.optInt("bgmDurationSec", 0).takeIf { it > 0 },
                bgmDisabled = json.optBoolean("bgmDisabled", false),
                visibility = json.optString("visibility", "public").ifBlank { "public" },
                visibleToUserIds = json.stringList("visibleToUserIds").ifEmpty { json.stringList("visible_to_user_ids") },
                mediaItems = parsedMediaItems,
                hasLivePhoto = hasLivePhoto,
                livePhotoCount = livePhotoCount,
            )
        }
    }
}

data class HeikaPostMediaItem(
    val kind: String,
    val url: String,
    val thumbnailUrl: String? = null,
    val retinaUrl: String? = null,
    val motionUrl: String? = null,
    val motionDurationMs: Int? = null,
    val motionHasAudio: Boolean = false,
    val storagePath: String = "",
    val motionVideoPath: String? = null,
    val width: Int? = null,
    val height: Int? = null,
    val sortOrder: Int? = null,
)

data class HeikaPostBadge(val id: String, val label: String, val description: String, val color: String)

data class HeikaRejection(
    val reason: String,
    val revisionSample: String,
    val issues: List<HeikaRejectionIssue> = emptyList(),
    val qualityScore: Int? = null,
    val createdAt: String? = null,
)

data class HeikaRejectionIssue(val quote: String, val problem: String, val fix: String)

data class HeikaCategory(val id: Int, val name: String, val parentId: Int? = null)

data class AiResourceType(
    val id: String,
    val label: String,
    val description: String,
    val publishedCount: Int = 0,
)

data class FeedFilter(
    val channel: String = "community",
    val category: HeikaCategory? = null,
    val topic: String? = null,
    val sort: String = "推荐",
    val contentType: String? = null,
    val usageScenario: String? = null,
    val query: String? = null,
)

data class FeedPage(
    val posts: List<HeikaPost>,
    val hasMore: Boolean,
    val total: Int? = null,
    val nextCursorCreatedAt: String? = null,
    val nextCursorPostId: String? = null,
    val nextPage: Int? = null,
)

data class HeikaNotification(
    val id: String,
    val type: String,
    val title: String,
    val createdAt: String,
    val readAt: String?,
    val actorName: String,
    val actorId: String?,
    val actorAvatar: String?,
    val postTitle: String?,
    val postId: String?,
    val postCoverUrl: String? = null,
    val body: String?,
    val imageUrl: String?,
    val actionLabel: String?,
    val actionUrl: String?,
    val category: String = "interaction",
    val posterMode: String? = null,
    val posterParams: Map<String, String> = emptyMap(),
) {
    companion object {
        private val CREATOR_TYPES = setOf(
            "creator_incentive", "creator_daily", "fan_milestone", "post_milestone",
        )

        private fun JSONObject.nullableString(name: String): String? {
            if (!has(name) || isNull(name)) return null
            return optString(name).takeIf(String::isNotBlank)
        }

        private fun JSONObject.stringMap(name: String): Map<String, String> {
            val obj = optJSONObject(name) ?: return emptyMap()
            val result = LinkedHashMap<String, String>()
            val keys = obj.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                if (!obj.isNull(key)) {
                    val value = obj.opt(key)?.toString()?.trim().orEmpty()
                    if (value.isNotEmpty() && value != "null") result[key] = value
                }
            }
            return result
        }

        fun from(json: JSONObject): HeikaNotification {
            val actor = json.optJSONObject("actor")
            val post = json.optJSONObject("post")
            val type = json.optString("notification_type")
            val derivedCategory = when {
                type in CREATOR_TYPES -> "creator"
                type == "system_announcement" -> "system"
                else -> "interaction"
            }
            val parsedParams = json.stringMap("posterParams").ifEmpty { json.stringMap("poster_params") }
            return HeikaNotification(
                id = json.optString("id"),
                type = type,
                title = json.optString("title"),
                createdAt = json.optString("created_at"),
                readAt = json.nullableString("read_at"),
                actorName = actor.let { if (it == null || it.isNull("nickname")) null else it.optString("nickname").takeIf(String::isNotBlank) } ?: "黑卡 HEIKA",
                actorId = actor?.nullableString("id"),
                actorAvatar = actor?.nullableString("avatar_url")?.toWebUrl(),
                postTitle = post?.nullableString("title"),
                // The existing website's share/detail route accepts the numeric client id.
                postId = post?.optInt("id")?.takeIf { it > 0 }?.toString(),
                postCoverUrl = (
                    post?.nullableString("image")
                        ?: post?.nullableString("cover_url")
                        ?: post?.nullableString("coverUrl")
                        ?: post?.nullableString("thumbnail")
                        ?: post?.nullableString("image_url")
                    )?.toWebUrl(),
                body = json.nullableString("body"),
                imageUrl = json.nullableString("image_url")?.toWebUrl(),
                actionLabel = json.nullableString("action_label") ?: json.nullableString("actionLabel"),
                actionUrl = json.nullableString("action_url") ?: json.nullableString("actionUrl"),
                category = json.nullableString("category") ?: derivedCategory,
                posterMode = json.nullableString("posterMode") ?: json.nullableString("poster_mode"),
                posterParams = parsedParams,
            )
        }
    }
}

fun JSONObject.stringList(name: String): List<String> {
    val array = optJSONArray(name) ?: return emptyList()
    return buildList(array.length()) {
        for (index in 0 until array.length()) {
            val value = array.optString(index)
            if (value.isNotBlank()) add(value)
        }
    }
}

fun String.toWebUrl(): String = when {
    startsWith("https://", ignoreCase = true) -> this
    startsWith("http://", ignoreCase = true) -> this
    startsWith("/") -> "${BuildConfig.API_BASE_URL}$this"
    else -> this
}

fun JSONArray?.jsonObjects(): List<JSONObject> = this?.let { array -> buildList(array.length()) {
    for (index in 0 until array.length()) array.optJSONObject(index)?.let(::add)
} } ?: emptyList()
