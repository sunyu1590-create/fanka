package com.heika.nativeapp.data

import org.json.JSONArray
import org.json.JSONObject

data class TopicSummary(
    val id: Int,
    val name: String,
    val description: String = "",
    val postCount: Int = 0,
    val participantCount: Int = 0,
    val followerCount: Int = 0,
    val following: Boolean = false,
    val isCustom: Boolean = false,
    val channel: String = "",
    val iconKey: String = "brand",
    val coverUrl: String? = null,
    val coverAccent: String? = null,
    val coverTemplateId: String? = null,
    val canEditCover: Boolean = false,
) {
    companion object {
        fun from(obj: JSONObject): TopicSummary {
            val id = obj.optInt("id", obj.optInt("topicId", obj.optInt("topic_id", 0)))
            val interestTagName = obj.optJSONObject("interest_tags")
                ?.optString("name")
                ?.takeIf { it.isNotBlank() && it != "null" }
                ?.trim()
            val rawName = obj.optString("name")
                .takeIf { it.isNotBlank() && it != "null" }
                ?.trim()
            return TopicSummary(
                id = id,
                name = rawName ?: interestTagName.orEmpty(),
                description = obj.optString("description").takeIf { it != "null" }.orEmpty()
                    .takeIf { it != "围绕这个话题，发现新的内容与观察。" }.orEmpty(),
                postCount = obj.optInt("postCount", obj.optInt("post_count", 0)),
                participantCount = obj.optInt("participantCount", obj.optInt("participant_count", 0)),
                followerCount = obj.optInt("followerCount", obj.optInt("follower_count", 0)),
                following = obj.optBoolean("following", false),
                isCustom = obj.optBoolean("isCustom", obj.optBoolean("is_custom", false)),
                channel = obj.optString("channel").takeIf { it != "null" }.orEmpty(),
                iconKey = obj.optString("iconKey", obj.optString("icon_key", "brand")).ifBlank { "brand" },
                coverUrl = obj.optString("coverUrl").takeIf { it.isNotBlank() && it != "null" },
                coverAccent = obj.optString("coverAccent").takeIf { it.isNotBlank() && it != "null" },
                coverTemplateId = obj.optString("coverTemplateId").takeIf { it.isNotBlank() && it != "null" },
                canEditCover = obj.optBoolean("canEditCover", false),
            )
        }
    }
}

data class TopicCoverCandidate(
    val postId: String,
    val title: String,
    val coverUrl: String,
)

data class TopicEventItem(
    val id: String,
    val title: String,
    val description: String = "",
    val startsAt: String = "",
    val endsAt: String = "",
    val postCount: Int = 0,
    val participantCount: Int = 0,
    val joined: Boolean = false,
) {
    companion object {
        fun from(obj: JSONObject): TopicEventItem = TopicEventItem(
            id = obj.optString("id"),
            title = obj.optString("title"),
            description = obj.optString("description").takeIf { it != "null" }.orEmpty(),
            startsAt = obj.optString("startsAt").takeIf { it != "null" }.orEmpty(),
            endsAt = obj.optString("endsAt").takeIf { it != "null" }.orEmpty(),
            postCount = obj.optInt("postCount", obj.optInt("post_count", 0)),
            participantCount = obj.optInt("participantCount", obj.optInt("participant_count", 0)),
            joined = obj.optBoolean("joined", false),
        )
    }
}

data class TopicCreatorItem(
    val id: String,
    val nickname: String,
    val avatar: String = "",
    val postCount: Int = 0,
) {
    companion object {
        fun from(obj: JSONObject): TopicCreatorItem = TopicCreatorItem(
            id = obj.optString("id"),
            nickname = obj.optString("nickname").ifBlank { "黑卡创作者" },
            avatar = obj.optString("avatar").takeIf { it != "null" }.orEmpty(),
            postCount = obj.optInt("postCount", obj.optInt("post_count", 0)),
        )
    }
}

data class TopicRelatedItem(
    val id: Int,
    val name: String,
    val postCount: Int = 0,
    val iconKey: String = "brand",
) {
    companion object {
        fun from(obj: JSONObject): TopicRelatedItem = TopicRelatedItem(
            id = obj.optInt("id"),
            name = obj.optString("name"),
            postCount = obj.optInt("postCount", obj.optInt("post_count", 0)),
            iconKey = obj.optString("iconKey", "brand").ifBlank { "brand" },
        )
    }
}

data class TopicDetailData(
    val topic: TopicSummary,
    val items: List<HeikaPost>,
    val total: Int,
    val page: Int,
    val limit: Int,
    val sort: String,
    val channel: String,
    val activeEvents: List<TopicEventItem>,
    val topCreators: List<TopicCreatorItem>,
    val relatedTopics: List<TopicRelatedItem>,
) {
    companion object {
        fun from(obj: JSONObject): TopicDetailData {
            val topicObj = obj.optJSONObject("topic") ?: JSONObject()
            val itemsArr = obj.optJSONArray("items") ?: JSONArray()
            val eventsArr = obj.optJSONArray("activeEvents") ?: JSONArray()
            val creatorsArr = obj.optJSONArray("topCreators") ?: JSONArray()
            val relatedArr = obj.optJSONArray("relatedTopics") ?: JSONArray()
            return TopicDetailData(
                topic = TopicSummary.from(topicObj),
                items = buildList {
                    for (i in 0 until itemsArr.length()) {
                        itemsArr.optJSONObject(i)?.let { add(HeikaPost.from(it)) }
                    }
                },
                total = obj.optInt("total", 0),
                page = obj.optInt("page", 1),
                limit = obj.optInt("limit", 12),
                sort = obj.optString("sort", "latest"),
                channel = obj.optString("channel", "all"),
                activeEvents = buildList {
                    for (i in 0 until eventsArr.length()) {
                        eventsArr.optJSONObject(i)?.let { add(TopicEventItem.from(it)) }
                    }
                },
                topCreators = buildList {
                    for (i in 0 until creatorsArr.length()) {
                        creatorsArr.optJSONObject(i)?.let { add(TopicCreatorItem.from(it)) }
                    }
                },
                relatedTopics = buildList {
                    for (i in 0 until relatedArr.length()) {
                        relatedArr.optJSONObject(i)?.let { add(TopicRelatedItem.from(it)) }
                    }
                },
            )
        }
    }
}
