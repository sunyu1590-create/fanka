package com.heika.nativeapp.feature.detail

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.runtime.Stable
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.HeikaAdItem
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.HeikaStreamPrefs
import com.heika.nativeapp.data.toStringList
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import dagger.hilt.android.lifecycle.HiltViewModel
import java.util.UUID
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

@Stable
data class VideoLinkedAppUi(
    val slug: String,
    val name: String,
    val iconUrl: String? = null,
    val tagline: String = "",
)

@Stable
data class VideoCommentUi(
    val id: String,
    val parentId: String? = null,
    val authorId: String = "",
    val authorName: String,
    val authorAvatar: String? = null,
    val body: String,
    val createdAt: String = "",
    val pinned: Boolean = false,
    val likeCount: Int = 0,
    val liked: Boolean = false,
)

@Stable
data class VideoShareContactUi(
    val id: String,
    val nickname: String,
    val avatarUrl: String? = null,
)

@Stable
data class VideoFeedUiState(
    val items: List<HeikaVideoFeedEntry> = emptyList(),
    val viewerId: String? = null,
    val startIndex: Int = 0,
    val loading: Boolean = true,
    val likedIds: Set<String> = emptySet(),
    val likeDeltas: Map<String, Int> = emptyMap(),
    val savedIds: Set<String> = emptySet(),
    val saveDeltas: Map<String, Int> = emptyMap(),
    val followingAuthorIds: Set<String> = emptySet(),
    val commentsByPost: Map<String, List<VideoCommentUi>> = emptyMap(),
    val commentDeltas: Map<String, Int> = emptyMap(),
    val commentsLoadingPostId: String? = null,
    val commentSending: Boolean = false,
    val shareContacts: List<VideoShareContactUi> = emptyList(),
    val contactsLoading: Boolean = false,
    val streamPrefs: HeikaStreamPrefs = HeikaStreamPrefs(),
    val streamAds: List<HeikaAdItem> = emptyList(),
)

@HiltViewModel
class VideoFeedViewModel @Inject constructor(
    private val repository: HeikaRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(VideoFeedUiState())
    val state = _state.asStateFlow()
    private var apiBase: String = "https://heika.cloud"
    private val likeDebounceJobs = mutableMapOf<String, Job>()
    private val likeCommittedState = mutableMapOf<String, Boolean>()

    private fun absUrl(raw: String?): String? {
        val u = raw?.trim()?.takeIf { it.isNotEmpty() && !it.equals("null", ignoreCase = true) } ?: return null
        return when {
            u.startsWith("http://") || u.startsWith("https://") -> u
            u.startsWith("/") -> "$apiBase$u"
            else -> "$apiBase/$u"
        }
    }

    fun loadFeed(startId: String, baseUrl: String, prefsOverride: HeikaStreamPrefs? = null) {
        apiBase = baseUrl.trimEnd('/')
        _state.update { it.copy(loading = true) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            val prefs = (prefsOverride ?: repository.loadStreamPrefs()).normalized()
            _state.update { it.copy(streamPrefs = prefs) }
            val ads = runCatching { repository.fetchAds(listOf("stream.feed")) }.getOrDefault(emptyList())
            runCatching { repository.videoFeed(startId = startId, mode = prefs.mode, videoRatio = prefs.videoRatio) }
                .onSuccess { data ->
                    val viewerId = data.optString("viewerId").takeIf { it.isNotBlank() && it != "null" }
                    val arr = data.optJSONArray("items")
                    val liked = mutableSetOf<String>()
                    val saved = mutableSetOf<String>()
                    val following = mutableSetOf<String>()
                    val list = buildList {
                        if (arr != null) for (i in 0 until arr.length()) {
                            val o = arr.optJSONObject(i) ?: continue
                            val id = o.optString("id")
                            if (id.isBlank()) continue
                            val rawKind = o.optString("itemKind", "video")
                            val videoUrl = absUrl(o.optString("videoUrl")).orEmpty()
                            // 图文模式客户端双保险：严禁混入任何视频条目
                            if (prefs.mode == "article" && (rawKind != "article" || videoUrl.isNotBlank())) continue
                            val itemKind = if (rawKind == "article" || videoUrl.isBlank()) "article" else "video"
                            if (itemKind == "video" && videoUrl.isBlank()) continue
                            val hlsUrl = absUrl(o.optString("hlsUrl"))
                            val posterUrl = absUrl(o.optString("posterUrl"))
                            val images = o.optJSONArray("images").toStringList().mapNotNull(::absUrl)
                            val mediaItemsArr = o.optJSONArray("mediaItems") ?: o.optJSONArray("media_items")
                            val parsedMediaItems = buildList {
                                if (mediaItemsArr != null) for (m in 0 until mediaItemsArr.length()) {
                                    val mo = mediaItemsArr.optJSONObject(m) ?: continue
                                    val rawUrl = mo.optString("url").takeIf { it.isNotBlank() && it != "null" } ?: continue
                                    val url = absUrl(rawUrl) ?: continue
                                    val kind = mo.optString("kind", "image").lowercase().ifBlank { "image" }
                                    val motionUrl = absUrl(
                                        mo.optString("motionUrl").takeIf { it.isNotBlank() && it != "null" }
                                            ?: mo.optString("motion_url").takeIf { it.isNotBlank() && it != "null" },
                                    )
                                    val motionDurationMs = when {
                                        mo.has("motionDurationMs") && !mo.isNull("motionDurationMs") -> mo.optInt("motionDurationMs").takeIf { it > 0 }
                                        mo.has("motion_duration_ms") && !mo.isNull("motion_duration_ms") -> mo.optInt("motion_duration_ms").takeIf { it > 0 }
                                        else -> null
                                    }
                                    val motionHasAudio = when {
                                        mo.has("motionHasAudio") && !mo.isNull("motionHasAudio") -> mo.optBoolean("motionHasAudio", false)
                                        mo.has("motion_has_audio") && !mo.isNull("motion_has_audio") -> mo.optBoolean("motion_has_audio", false)
                                        else -> false
                                    }
                                    val w = if (mo.has("width") && !mo.isNull("width")) mo.optInt("width").takeIf { it > 0 } else null
                                    val h = if (mo.has("height") && !mo.isNull("height")) mo.optInt("height").takeIf { it > 0 } else null
                                    val sortOrder = when {
                                        mo.has("sortOrder") && !mo.isNull("sortOrder") -> mo.optInt("sortOrder", m)
                                        mo.has("sort_order") && !mo.isNull("sort_order") -> mo.optInt("sort_order", m)
                                        else -> m
                                    }
                                    add(
                                        HeikaVideoFeedMediaItem(
                                            kind = kind,
                                            url = url,
                                            motionUrl = motionUrl,
                                            motionDurationMs = motionDurationMs,
                                            motionHasAudio = motionHasAudio,
                                            width = w,
                                            height = h,
                                            sortOrder = sortOrder,
                                        ),
                                    )
                                }
                            }.sortedBy { it.sortOrder }
                            val resolvedImages = if (images.isNotEmpty()) images
                            else parsedMediaItems.filter { it.kind != "video" }.map { it.url }
                                .ifEmpty { listOfNotNull(posterUrl).takeIf { itemKind == "article" }.orEmpty() }
                            val bgmUrl = absUrl(o.optString("bgmUrl"))
                            val bgmTitle = o.optString("bgmTitle").takeIf { it.isNotBlank() && it != "null" }
                            val bgmDurationSec = o.optInt("bgmDurationSec", 0).takeIf { it > 0 }
                            val authorId = o.optString("authorId")
                            val topicsArr = o.optJSONArray("topics")
                            val topics = buildList {
                                if (topicsArr != null) for (t in 0 until topicsArr.length()) {
                                    topicsArr.optString(t).takeIf(String::isNotBlank)?.let(::add)
                                }
                            }
                            val appsArr = o.optJSONArray("linkedApps")
                            val linkedApps = buildList {
                                if (appsArr != null) for (a in 0 until appsArr.length()) {
                                    val ao = appsArr.optJSONObject(a) ?: continue
                                    val slug = ao.optString("slug").takeIf(String::isNotBlank) ?: continue
                                    val name = ao.optString("name").ifBlank { slug }
                                    add(
                                        VideoLinkedAppUi(
                                            slug = slug,
                                            name = name,
                                            iconUrl = absUrl(ao.optString("iconUrl")),
                                            tagline = ao.optString("tagline"),
                                        ),
                                    )
                                }
                            }.ifEmpty {
                                o.optJSONObject("linkedApp")?.let { ao ->
                                    val slug = ao.optString("slug").takeIf(String::isNotBlank)
                                    val name = ao.optString("name").takeIf(String::isNotBlank)
                                    if (slug != null && name != null) {
                                        listOf(
                                            VideoLinkedAppUi(
                                                slug = slug,
                                                name = name,
                                                iconUrl = absUrl(ao.optString("iconUrl")),
                                                tagline = ao.optString("tagline"),
                                            ),
                                        )
                                    } else emptyList()
                                } ?: emptyList()
                            }
                            if (o.optBoolean("liked")) liked += id
                            if (o.optBoolean("saved")) saved += id
                            if (authorId.isNotBlank() && o.optBoolean("followingAuthor")) following += authorId
                            val clientId = if (o.has("clientId") && !o.isNull("clientId")) o.optInt("clientId") else 0
                            val createdAt = o.optString("createdAt")
                                .ifBlank { o.optString("created_at") }
                                .ifBlank { o.optString("publishedAt") }
                                .ifBlank { o.optString("published_at") }
                            add(
                                HeikaVideoFeedEntry(
                                    id = id,
                                    itemKind = itemKind,
                                    clientId = clientId,
                                    title = o.optString("title"),
                                    body = o.optString("body"),
                                    videoUrl = videoUrl,
                                    hlsUrl = hlsUrl,
                                    posterUrl = posterUrl,
                                    images = resolvedImages,
                                    mediaItems = parsedMediaItems,
                                    bgmUrl = bgmUrl,
                                    bgmTitle = bgmTitle,
                                    bgmDurationSec = bgmDurationSec,
                                    authorId = authorId,
                                    authorName = o.optString("authorName", "黑卡创作者"),
                                    authorAvatar = absUrl(o.optString("authorAvatar")),
                                    createdAt = createdAt,
                                    likeCount = o.optInt("likeCount"),
                                    commentCount = o.optInt("commentCount"),
                                    bookmarkCount = o.optInt("bookmarkCount"),
                                    topics = topics,
                                    seriesId = o.optString("seriesId").takeIf { it.isNotBlank() && it != "null" },
                                    seriesTitle = o.optString("seriesTitle").takeIf { it.isNotBlank() && it != "null" },
                                    linkedAppName = linkedApps.firstOrNull()?.name,
                                    linkedAppSlug = linkedApps.firstOrNull()?.slug,
                                    linkedApps = linkedApps,
                                ),
                            )
                        }
                    }
                    val startIdx = if (startId.isNotBlank()) {
                        list.indexOfFirst { it.id == startId || (it.clientId > 0 && it.clientId.toString() == startId) }
                            .coerceAtLeast(0)
                    } else 0
                    likeCommittedState.clear()
                    list.forEach { entry -> likeCommittedState[entry.id] = entry.id in liked }
                    _state.update {
                        it.copy(
                            items = list,
                            viewerId = viewerId,
                            startIndex = startIdx,
                            loading = false,
                            likedIds = liked,
                            savedIds = saved,
                            followingAuthorIds = following,
                            streamPrefs = prefs,
                            streamAds = ads,
                        )
                    }
                }
                .onFailure {
                    _state.update { it.copy(loading = false, streamAds = ads) }
                }
        }
    }

    fun applyStreamPrefs(prefs: HeikaStreamPrefs) {
        val normalized = prefs.normalized()
        _state.update { it.copy(streamPrefs = normalized) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            repository.saveStreamPrefs(normalized)
            loadFeed("", apiBase, prefsOverride = normalized)
        }
    }

    fun toggleLike(entry: HeikaVideoFeedEntry) {
        if (entry.clientId <= 0) {
            HeikaNoticeBus.show(HeikaLocale.t("该作品暂不支持点赞"))
            return
        }
        val wasLiked = entry.id in _state.value.likedIds
        val next = !wasLiked
        if (entry.id !in likeCommittedState) likeCommittedState[entry.id] = wasLiked
        _state.update {
            it.copy(
                likedIds = if (next) it.likedIds + entry.id else it.likedIds - entry.id,
                likeDeltas = it.likeDeltas + (entry.id to ((it.likeDeltas[entry.id] ?: 0) + if (next) 1 else -1)),
            )
        }
        // 400ms 防抖：快速点赞/取消只把最终状态同步到服务端，避免狂发通知与请求抖动。
        likeDebounceJobs.remove(entry.id)?.cancel()
        likeDebounceJobs[entry.id] = viewModelScope.launch(HeikaCoroutineGuard) {
            delay(400L)
            val targetLiked = entry.id in _state.value.likedIds
            val committed = likeCommittedState[entry.id]
            if (committed == targetLiked) return@launch
            runCatching { repository.setPostInteraction(entry.clientId, "like", targetLiked) }
                .onSuccess {
                    likeCommittedState[entry.id] = targetLiked
                }
                .onFailure { err ->
                    val fallback = committed ?: false
                    _state.update {
                        val current = entry.id in it.likedIds
                        val deltaFix = when {
                            current == fallback -> 0
                            fallback -> 1
                            else -> -1
                        }
                        it.copy(
                            likedIds = if (fallback) it.likedIds + entry.id else it.likedIds - entry.id,
                            likeDeltas = it.likeDeltas + (entry.id to ((it.likeDeltas[entry.id] ?: 0) + deltaFix)),
                        )
                    }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("请先登录后再点赞"), HeikaNoticeKind.ERROR)
                }
        }
    }

    fun toggleBookmark(entry: HeikaVideoFeedEntry) {
        if (entry.clientId <= 0) {
            HeikaNoticeBus.show(HeikaLocale.t("该作品暂不支持收藏"))
            return
        }
        val wasSaved = entry.id in _state.value.savedIds
        val next = !wasSaved
        _state.update {
            it.copy(
                savedIds = if (next) it.savedIds + entry.id else it.savedIds - entry.id,
                saveDeltas = it.saveDeltas + (entry.id to ((it.saveDeltas[entry.id] ?: 0) + if (next) 1 else -1)),
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.setPostInteraction(entry.clientId, "bookmark", next) }
                .onSuccess {
                    HeikaNoticeBus.show(if (next) HeikaLocale.t("已收藏") else HeikaLocale.t("已取消收藏"), HeikaNoticeKind.SUCCESS)
                }
                .onFailure { err ->
                    _state.update {
                        it.copy(
                            savedIds = if (wasSaved) it.savedIds + entry.id else it.savedIds - entry.id,
                            saveDeltas = it.saveDeltas + (entry.id to ((it.saveDeltas[entry.id] ?: 0) - if (next) 1 else -1)),
                        )
                    }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("请先登录后再收藏"), HeikaNoticeKind.ERROR)
                }
        }
    }

    fun toggleFollow(entry: HeikaVideoFeedEntry) {
        if (entry.authorId.isBlank()) return
        if (_state.value.viewerId == entry.authorId) return
        val wasFollowing = entry.authorId in _state.value.followingAuthorIds
        val next = !wasFollowing
        _state.update {
            it.copy(
                followingAuthorIds = if (next) it.followingAuthorIds + entry.authorId else it.followingAuthorIds - entry.authorId,
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.toggleCreatorFollow(entry.authorId) }
                .onSuccess { res ->
                    val confirmed = res.optBoolean("following", next)
                    _state.update {
                        it.copy(
                            followingAuthorIds = if (confirmed) it.followingAuthorIds + entry.authorId else it.followingAuthorIds - entry.authorId,
                        )
                    }
                    HeikaNoticeBus.show(if (confirmed) HeikaLocale.t("已关注 ${entry.authorName}") else HeikaLocale.t("已取消关注"), HeikaNoticeKind.SUCCESS)
                }
                .onFailure { err ->
                    _state.update {
                        it.copy(
                            followingAuthorIds = if (wasFollowing) it.followingAuthorIds + entry.authorId else it.followingAuthorIds - entry.authorId,
                        )
                    }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("请先登录后再关注"), HeikaNoticeKind.ERROR)
                }
        }
    }

    fun loadComments(postId: String) {
        _state.update { it.copy(commentsLoadingPostId = postId) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.comments(postId, page = 1, sort = "new") }
                .onSuccess { data ->
                    val arr = data.optJSONArray("items")
                    val list = buildList {
                        if (arr != null) for (i in 0 until arr.length()) {
                            val o = arr.optJSONObject(i) ?: continue
                            val authorObj = o.optJSONObject("author") ?: o.optJSONObject("profiles")
                            add(
                                VideoCommentUi(
                                    id = o.optString("id"),
                                    parentId = o.optString("parent_id").takeIf { it.isNotBlank() && it != "null" },
                                    authorId = o.optString("author_id").ifBlank { authorObj?.optString("id").orEmpty() },
                                    authorName = authorObj?.optString("nickname")?.takeIf(String::isNotBlank) ?: "黑卡成员",
                                    authorAvatar = if (authorObj == null || authorObj.isNull("avatar_url")) null else absUrl(authorObj.optString("avatar_url")),
                                    body = o.optString("body"),
                                    createdAt = o.optString("created_at").take(10),
                                    pinned = o.optBoolean("pinned", false),
                                    likeCount = o.optInt("likeCount"),
                                    liked = o.optBoolean("liked"),
                                ),
                            )
                        }
                    }
                    _state.update {
                        it.copy(
                            commentsByPost = it.commentsByPost + (postId to list),
                            commentsLoadingPostId = if (it.commentsLoadingPostId == postId) null else it.commentsLoadingPostId,
                        )
                    }
                }
                .onFailure {
                    _state.update {
                        it.copy(commentsLoadingPostId = if (it.commentsLoadingPostId == postId) null else it.commentsLoadingPostId)
                    }
                }
        }
    }

    fun sendComment(entry: HeikaVideoFeedEntry, body: String, parentId: String? = null) {
        val text = body.trim()
        if (text.isEmpty() || _state.value.commentSending) return
        _state.update { it.copy(commentSending = true) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.addComment(entry.id, text, parentId) }
                .onSuccess {
                    HeikaNoticeBus.show(HeikaLocale.t("评论已发布"), HeikaNoticeKind.SUCCESS)
                    _state.update {
                        it.copy(
                            commentSending = false,
                            commentDeltas = it.commentDeltas + (entry.id to ((it.commentDeltas[entry.id] ?: 0) + 1)),
                        )
                    }
                    loadComments(entry.id)
                }
                .onFailure { err ->
                    _state.update { it.copy(commentSending = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("请先登录后再评论"), HeikaNoticeKind.ERROR)
                }
        }
    }

    fun toggleCommentLike(postId: String, comment: VideoCommentUi) {
        val nextLiked = !comment.liked
        _state.update { st ->
            val updated = st.commentsByPost[postId]?.map { c ->
                if (c.id == comment.id) c.copy(liked = nextLiked, likeCount = (c.likeCount + if (nextLiked) 1 else -1).coerceAtLeast(0))
                else c
            } ?: return@update st
            st.copy(commentsByPost = st.commentsByPost + (postId to updated))
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.setCommentLiked(comment.id, nextLiked) }
                .onFailure {
                    _state.update { st ->
                        val reverted = st.commentsByPost[postId]?.map { c ->
                            if (c.id == comment.id) c.copy(liked = comment.liked, likeCount = comment.likeCount)
                            else c
                        } ?: return@update st
                        st.copy(commentsByPost = st.commentsByPost + (postId to reverted))
                    }
                    HeikaNoticeBus.show(HeikaLocale.t("请先登录后再点赞评论"), HeikaNoticeKind.ERROR)
                }
        }
    }

    fun deleteComment(postId: String, comment: VideoCommentUi) {
        val prevList = _state.value.commentsByPost[postId] ?: return
        _state.update { st ->
            st.copy(
                commentsByPost = st.commentsByPost + (postId to prevList.filterNot { it.id == comment.id }),
                commentDeltas = st.commentDeltas + (postId to ((st.commentDeltas[postId] ?: 0) - 1)),
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.deleteComment(comment.id) }
                .onSuccess {
                    HeikaNoticeBus.show(HeikaLocale.t("评论已删除"), HeikaNoticeKind.SUCCESS)
                }
                .onFailure { err ->
                    _state.update { st ->
                        st.copy(
                            commentsByPost = st.commentsByPost + (postId to prevList),
                            commentDeltas = st.commentDeltas + (postId to ((st.commentDeltas[postId] ?: 0) + 1)),
                        )
                    }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("删除评论失败"), HeikaNoticeKind.ERROR)
                }
        }
    }

    fun togglePinComment(postId: String, comment: VideoCommentUi) {
        val nextPinned = !comment.pinned
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.pinComment(comment.id, nextPinned) }
                .onSuccess {
                    HeikaNoticeBus.show(if (nextPinned) HeikaLocale.t("已设为作者置顶") else HeikaLocale.t("已取消置顶"), HeikaNoticeKind.SUCCESS)
                    loadComments(postId)
                }
                .onFailure { err ->
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("操作失败"), HeikaNoticeKind.ERROR)
                }
        }
    }

    fun loadShareContacts() {
        _state.update { it.copy(contactsLoading = true) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.shareContacts(null) }
                .onSuccess { data ->
                    val arr = data.optJSONArray("items")
                    val list = buildList {
                        if (arr != null) for (i in 0 until arr.length()) {
                            val o = arr.optJSONObject(i) ?: continue
                            val id = o.optString("id").takeIf(String::isNotBlank) ?: continue
                            add(
                                VideoShareContactUi(
                                    id = id,
                                    nickname = o.optString("nickname").ifBlank { "探索者" },
                                    avatarUrl = if (o.isNull("avatar_url")) null else absUrl(o.optString("avatar_url")),
                                ),
                            )
                        }
                    }.take(12)
                    _state.update { it.copy(shareContacts = list, contactsLoading = false) }
                }
                .onFailure {
                    _state.update { it.copy(contactsLoading = false) }
                }
        }
    }

    fun quickSendToContact(entry: HeikaVideoFeedEntry, contact: VideoShareContactUi, onDone: () -> Unit) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching {
                repository.sendShare(
                    resourceType = "post",
                    resourceId = entry.id,
                    note = "",
                    peerIds = listOf(contact.id),
                    idempotencyKey = UUID.randomUUID().toString(),
                )
            }
                .onSuccess {
                    HeikaNoticeBus.show(HeikaLocale.t("已发送给 ${contact.nickname}"), HeikaNoticeKind.SUCCESS)
                    onDone()
                }
                .onFailure { err ->
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("请先登录再私信分享"), HeikaNoticeKind.ERROR)
                }
        }
    }

    fun quickSendCommentToContact(
        entry: HeikaVideoFeedEntry,
        comment: VideoCommentUi,
        contact: VideoShareContactUi,
        onDone: () -> Unit,
    ) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching {
                repository.sendShare(
                    resourceType = "comment",
                    resourceId = comment.id,
                    note = "",
                    peerIds = listOf(contact.id),
                    idempotencyKey = UUID.randomUUID().toString(),
                )
            }
                .onSuccess {
                    HeikaNoticeBus.show(HeikaLocale.t("已转发评论给 ${contact.nickname}"), HeikaNoticeKind.SUCCESS)
                    onDone()
                }
                .onFailure { err ->
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("请先登录再私信转发"), HeikaNoticeKind.ERROR)
                }
        }
    }
}
