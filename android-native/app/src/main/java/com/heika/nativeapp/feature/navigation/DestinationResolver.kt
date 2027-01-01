package com.heika.nativeapp.feature.navigation

import com.heika.nativeapp.data.HeikaLocale
import java.util.UUID

sealed interface HeikaDestination {
    data class CommunityPost(val id: Int, val cloudId: String? = null) : HeikaDestination
    data class AiResource(val id: Int, val cloudId: String) : HeikaDestination
    data class UserProfile(val id: String) : HeikaDestination
    data class StartConversation(val userId: String) : HeikaDestination
    data object Messages : HeikaDestination
    data class Conversation(val id: String) : HeikaDestination
    data object MyPage : HeikaDestination
    data object Search : HeikaDestination
    data object Publish : HeikaDestination
    data object Settings : HeikaDestination
    data object WebsiteSettings : HeikaDestination
    data object Membership : HeikaDestination
    data object About : HeikaDestination
    data object Feedback : HeikaDestination
    data object Notifications : HeikaDestination
    data object Apps : HeikaDestination
    data class AppDetail(val slug: String) : HeikaDestination
    data class TopicDetail(val name: String) : HeikaDestination
    data class TopicsHub(val tab: String = "hot") : HeikaDestination
    data class CollectionDetail(val id: String) : HeikaDestination
    data class VideoFeed(val startId: String = "") : HeikaDestination
    data object ManageWorks : HeikaDestination
}

sealed interface DestinationTarget {
    data class Native(val route: String, val type: String) : DestinationTarget
    data class Invalid(val message: String) : DestinationTarget
}

/** Resolves business destinations to the Native 3.0 Compose navigation graph. */
object DestinationResolver {
    fun resolve(destination: HeikaDestination): DestinationTarget = when (destination) {
        is HeikaDestination.CommunityPost -> if (destination.cloudId?.let(::isUuid) == true) {
            native("post/${destination.cloudId.lowercase()}", "community_post")
        } else if (destination.id > 0) {
            val key = "client-${destination.id}"
            native("post/${key}", "community_post")
        } else invalid(HeikaLocale.t("内容编号无效"))
        is HeikaDestination.AiResource -> if (destination.id > 0 && isUuid(destination.cloudId)) {
            native("post/${destination.cloudId.lowercase()}", "ai_resource")
        } else invalid(HeikaLocale.t("AI 资源信息无效"))
        is HeikaDestination.UserProfile -> if (isUuid(destination.id)) {
            native("user/${destination.id.lowercase()}", "user_profile")
        } else invalid(HeikaLocale.t("用户主页地址无效"))
        is HeikaDestination.StartConversation -> if (isUuid(destination.userId)) {
            native("new-conversation/${destination.userId.lowercase()}", "new_conversation")
        } else invalid(HeikaLocale.t("聊天对象无效"))
        HeikaDestination.Messages -> native("messages", "messages")
        is HeikaDestination.Conversation -> if (isUuid(destination.id)) {
            native("conversation/${destination.id.lowercase()}", "conversation")
        } else invalid(HeikaLocale.t("私信会话地址无效"))
        HeikaDestination.MyPage -> native("profile", "my_page")
        HeikaDestination.Search -> native("search", "search")
        HeikaDestination.Publish -> native("publish", "publish")
        HeikaDestination.Settings -> DestinationTarget.Native("settings", "settings")
        HeikaDestination.WebsiteSettings -> native("settings", "website_settings")
        HeikaDestination.Membership -> native("membership", "membership")
        HeikaDestination.About -> DestinationTarget.Native("about", "about")
        HeikaDestination.Feedback -> native("feedback", "feedback")
        HeikaDestination.Notifications -> DestinationTarget.Native("notifications", "notifications")
        HeikaDestination.Apps -> native(appsRoute("/apps"), "apps")
        is HeikaDestination.AppDetail -> {
            val slug = destination.slug.trim()
            if (slug.isEmpty()) invalid(HeikaLocale.t("应用地址无效")) else native(appsRoute("/apps/$slug"), "app_detail")
        }
        is HeikaDestination.TopicDetail -> {
            val name = destination.name.trim()
            if (name.isEmpty()) invalid(HeikaLocale.t("话题名称无效")) else native("topic/${encodeRouteValue(name)}", "topic_detail")
        }
        is HeikaDestination.TopicsHub -> native("topics?tab=${encodeRouteValue(destination.tab.ifBlank { "hot" })}", "topics_hub")
        is HeikaDestination.CollectionDetail -> if (isUuid(destination.id)) {
            native("collection/${destination.id.lowercase()}", "collection_detail")
        } else invalid(HeikaLocale.t("合集地址无效"))
        is HeikaDestination.VideoFeed -> {
            val start = destination.startId.trim()
            native(if (start.isEmpty()) "videos" else "videos?start=${encodeRouteValue(start)}", "video_feed")
        }
        HeikaDestination.ManageWorks -> native("manage-works", "manage_works")
    }

    private fun appsRoute(path: String): String {
        val full = if (path.contains('?')) path else "$path?app=1"
        return "apps?path=" + encodeRouteValue(full)
    }

    private fun encodeRouteValue(value: String): String =
        java.net.URLEncoder.encode(value, "UTF-8").replace("+", "%20")

    private fun native(route: String, type: String) = DestinationTarget.Native(route, type)
    private fun invalid(message: String) = DestinationTarget.Invalid(message)

    private fun isUuid(value: String): Boolean = runCatching {
        UUID.fromString(value).toString().equals(value, ignoreCase = true)
    }.getOrDefault(false)
}
