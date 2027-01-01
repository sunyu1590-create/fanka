package com.heika.nativeapp.feature.detail

import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.ui.NativePreferences
import com.heika.nativeapp.ui.ReadingBackgroundConfig
import com.heika.nativeapp.data.jsonObjects
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.HeikaRelated
import com.heika.nativeapp.data.LinkedAppStripItem
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONObject

data class NativeComment(
    val id: String,
    val parentId: String?,
    val body: String,
    val authorId: String,
    val author: String,
    val createdAt: String,
    val authorAvatar: String? = null,
    val pinned: Boolean = false,
    val likeCount: Int = 0,
    val liked: Boolean = false,
)

private fun JSONObject.optAvatarUrl(): String? {
    if (isNull("avatar_url")) return null
    val raw = optString("avatar_url").trim()
    if (raw.isEmpty() || raw.equals("null", ignoreCase = true)) return null
    return if (raw.startsWith("/")) "${BuildConfig.API_BASE_URL.trimEnd('/')}$raw" else raw
}

private fun JSONObject.toNativeComment(): NativeComment {
    val author = optJSONObject("author")
    return NativeComment(
        id = optString("id"),
        parentId = if (isNull("parent_id")) null else optString("parent_id").trim().takeIf { it.isNotEmpty() && !it.equals("null", ignoreCase = true) },
        body = optString("body"),
        authorId = optString("author_id"),
        author = author?.optString("nickname").orEmpty().ifBlank { "探索者" },
        createdAt = optString("created_at"),
        authorAvatar = author?.optAvatarUrl(),
        pinned = optBoolean("pinned", false),
        likeCount = optInt("likeCount"),
        liked = optBoolean("liked"),
    )
}

data class PostDetailState(
    val post: HeikaPost? = null,
    val currentUserId: String? = null,
    val comments: List<NativeComment> = emptyList(),
    val commentSort: String = "new",
    val commentsLoading: Boolean = false,
    val commentsError: String? = null,
    val commentsHasMore: Boolean = false,
    val loadingMoreComments: Boolean = false,
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val sending: Boolean = false,
    val liked: Boolean = false,
    val likeCount: Int? = null,
    val saved: Boolean = false,
    val likeSending: Boolean = false,
    val saveSending: Boolean = false,
    val followSending: Boolean = false,
    val commentLikesSending: Set<String> = emptySet(),
    val rating: Int? = null,
    val ratingSending: Boolean = false,
    val ratingError: String? = null,
    val pendingAttachmentUrl: String? = null,
    val ratingAnimationKey: Int = 0,
    val ratingAnimationScore: Int = 0,
    val average: Double? = null,
    val ratingCount: Int = 0,
    val following: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val commentSubmitted: Int = 0,
    val aiVersions: List<JSONObject> = emptyList(),
    val aiVersionsLoading: Boolean = false,
    val aiVersionsError: String? = null,
    val aiFeedbackSending: Boolean = false,
    val aiFeedbackSubmitted: Boolean = false,
    val operationSending: Boolean = false,
    val canAdminDelete: Boolean = false,
    // 合集上下文：用于详情页展示「第 N 章 / 共 M 章」与上一章、下一章、回目录。
    val seriesId: String? = null,
    val seriesTitle: String? = null,
    val chapterIndex: Int = 0,
    val chapterCount: Int = 0,
    val prevChapterKey: String? = null,
    val nextChapterKey: String? = null,
    // 正文后的关联内容：同主题、作者其他、AI 资源、话题，全部来自真实关联查询。
    val related: HeikaRelated = HeikaRelated(),
    val linkedApps: List<LinkedAppStripItem> = emptyList(),
    val detailAds: List<com.heika.nativeapp.data.HeikaAdItem> = emptyList(),
    val offlineCached: Boolean = false,
    val loadedFromOfflineCache: Boolean = false,
    /** 安全中心「站外链接保护」：关闭后普通外链直接打开。 */
    val linkProtection: Boolean = true,
)

@HiltViewModel
class PostDetailViewModel @Inject constructor(
    private val repository: HeikaRepository,
    private val appsRepository: AppsRepository,
    private val auth: AuthRepository,
    private val preferences: NativePreferences,
) : ViewModel() {
    val readingMode = preferences.readingMode.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), "standard")
    val readingProgressVisible = preferences.readingProgressVisible.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), false)
    val readingBackground = preferences.readingBackground.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ReadingBackgroundConfig())
    val readingLineSpacingScale = preferences.readingLineSpacingScale.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 1.0f)
    val bodyTextScale = preferences.bodyTextScale.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 1.0f)
    fun setReadingBackground(config: ReadingBackgroundConfig) = viewModelScope.launch { preferences.setReadingBackground(config) }
    fun setReadingMode(mode: String) = viewModelScope.launch { preferences.setReadingMode(mode) }
    fun setBodyTextScale(scale: Float) = viewModelScope.launch { preferences.setBodyTextScale(scale) }
    fun setReadingLineSpacingScale(scale: Float) = viewModelScope.launch { preferences.setReadingLineSpacingScale(scale) }
    private val mutableState = MutableStateFlow(PostDetailState())
    private val mutableShare = MutableStateFlow(ShareUiState())
    val shareState = mutableShare.asStateFlow()
    private var shareIdempotencyKey: String = java.util.UUID.randomUUID().toString()
    val state = mutableState.asStateFlow()
    private var loadedId: String? = null
    private var requestVersion = 0
    private var aiVersionRequest = 0
    private var requestedVersionsFor: String? = null
    private var commentPage = 0
    private var commentsRequestVersion = 0
    private var requestedKey: String? = null
    private var relatedVersion = 0
    private var linkedAppsVersion = 0

    /** 上一次读到哪儿：只存相对进度，正文增删章节后仍能落到合理位置。 */
    suspend fun readingProgress(postId: String): Float? =
        runCatching { preferences.readingProgress(postId, mutableState.value.currentUserId) }.getOrNull()

    fun recordReadingProgress(postId: String, fraction: Float) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { preferences.saveReadingProgress(postId, mutableState.value.currentUserId, fraction) }
        }
    }

    init {
        // 管理员可以在任意作品上执行删除；普通账号隐藏该入口。
        viewModelScope.launch(HeikaCoroutineGuard) {
            val allowed = runCatching { repository.isStaff() }.getOrDefault(false)
            if (allowed) mutableState.update { it.copy(canAdminDelete = true) }
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.accountPrivacy() }.onSuccess { data ->
                mutableState.update { it.copy(linkProtection = data.optBoolean("link_protection", true)) }
            }
        }
    }

    /** 站内分享：加载最近联系人与搜索结果。 */
    fun loadShareContacts(query: String? = null) {
        mutableShare.update { it.copy(loading = true, notice = null) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.shareContacts(query) }
                .onSuccess { data ->
                    val items = data.optJSONArray("items")
                    val contacts = buildList {
                        if (items != null) {
                            for (index in 0 until items.length()) {
                                val row = items.optJSONObject(index) ?: continue
                                val id = row.optString("id")
                                if (id.isBlank()) continue
                                add(
                                    ShareContact(
                                        id = id,
                                        nickname = row.optString("nickname").ifBlank { "探索者" },
                                        avatar = row.optAvatarUrl(),
                                        conversationId = row.optString("conversation_id").takeIf(String::isNotBlank),
                                        verified = row.optBoolean("verified"),
                                        canMessage = row.optBoolean("can_message"),
                                    )
                                )
                            }
                        }
                        }
                    mutableShare.update { it.copy(loading = false, contacts = contacts) }
                }
                .onFailure { error ->
                    mutableShare.update { it.copy(loading = false, notice = error.message ?: HeikaLocale.t("联系人加载失败")) }
                }
        }
    }

    /** 站内分享：逐个返回真实结果，失败项可单独重试。 */
    fun sendShare(peerIds: List<String>, note: String, retryOnly: List<String>? = null) {
        val post = mutableState.value.post ?: return
        if (peerIds.isEmpty()) return
        val resourceType = when {
            post.channel == "ai" -> "ai_resource"
            else -> "post"
        }
        mutableShare.update { it.copy(sending = true, notice = null) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.sendShare(resourceType, post.cloudId, note, peerIds, shareIdempotencyKey) }
                .onSuccess { data ->
                    val rows = data.optJSONArray("results")
                    val results = buildList {
                        if (rows != null) {
                            for (index in 0 until rows.length()) {
                                val row = rows.optJSONObject(index) ?: continue
                                add(
                                    ShareTargetResult(
                                        peerId = row.optString("peerId"),
                                        ok = row.optBoolean("ok"),
                                        error = row.optString("error").takeIf(String::isNotBlank),
                                    )
                                )
                            }
                        }
                        }
                    val succeeded = results.count { it.ok }
                    if (succeeded == results.size && results.isNotEmpty()) {
                        com.heika.nativeapp.ui.HeikaNoticeBus.show(HeikaLocale.t("已发送给 $succeeded 位联系人"), com.heika.nativeapp.ui.HeikaNoticeKind.SUCCESS)
                        mutableShare.update { it.copy(sending = false, results = emptyList(), notice = "ALL_SENT") }
                    } else {
                        val failedOnly = results.filter { !it.ok }
                        val msg = "成功 $succeeded 位，失败 ${failedOnly.size} 位"
                        com.heika.nativeapp.ui.HeikaNoticeBus.show(msg, com.heika.nativeapp.ui.HeikaNoticeKind.ERROR)
                        mutableShare.update { it.copy(sending = false, results = failedOnly, notice = null) }
                    }
                }
                .onFailure { error ->
                    com.heika.nativeapp.ui.HeikaNoticeBus.show(error.message ?: HeikaLocale.t("发送失败"), com.heika.nativeapp.ui.HeikaNoticeKind.ERROR)
                    mutableShare.update { it.copy(sending = false, notice = null) }
                }
        }
    }

    fun resetShare() {
        shareIdempotencyKey = java.util.UUID.randomUUID().toString()
        mutableShare.value = ShareUiState()
    }

    fun recordShare(clientId: Int, platform: String) {
        viewModelScope.launch(HeikaCoroutineGuard) { repository.recordShare(clientId, platform) }
    }

    fun load(post: HeikaPost, force: Boolean = false) {
        val key = post.cloudId.ifBlank { post.id.toString() }
        if (!force && loadedId == key && mutableState.value.post != null) return
        loadedId = key
        requestedKey = key
        val version = ++requestVersion
        aiVersionRequest++
        mutableState.value = PostDetailState(post = post, likeCount = post.likeCount, loading = false, refreshing = true)
        if (post.channel == "ai") loadAiVersions(post)
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.postDetail(post) }
                .onSuccess { detail ->
                    if (version != requestVersion) return@onSuccess
                    preferences.markOfflineReadable(detail.cloudId.ifBlank { detail.id.toString() })
                    runCatching { preferences.recordRecentOpened(detail) }
                    mutableState.update { it.copy(post = detail, likeCount = detail.likeCount, loading = false, refreshing = false, error = null, offlineCached = true, loadedFromOfflineCache = false) }
                    loadComments(detail, version)
                    loadInteractions(detail, version)
                    loadRelated(detail)
                    loadLinkedApps(detail)
                    loadDetailAds()
                    if (detail.seriesId != null) loadSeriesContext(detail)
                }
                .onFailure {
                    if (version == requestVersion) {
                        val fallbackKey = post.cloudId.ifBlank { post.id.toString() }
                        val offline = runCatching { repository.cachedPostDetail(fallbackKey) }.getOrNull()
                        if (offline != null) {
                            mutableState.update { it.copy(post = offline, likeCount = offline.likeCount, loading = false, refreshing = false, error = null, offlineCached = true, loadedFromOfflineCache = true) }
                        } else {
                            mutableState.update { it.copy(loading = false, refreshing = false, error = HeikaLocale.t("内容暂时无法加载，请重试")) }
                        }
                    }
                }
        }
    }

    private fun loadDetailAds() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            val ads = repository.fetchAds(listOf("recommendation.feed", "article.inline"))
            if (ads.isNotEmpty()) mutableState.update { it.copy(detailAds = ads) }
        }
    }

    fun loadByKey(key: String, force: Boolean = false) {
        if (!force && loadedId == key && mutableState.value.post != null) return
        loadedId = key
        requestedKey = key
        val version = ++requestVersion
        aiVersionRequest++
        mutableState.value = PostDetailState(loading = true)
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.cachedPostDetail(key) }.getOrNull()?.let { cached ->
                if (version == requestVersion) {
                    mutableState.update { it.copy(post = cached, likeCount = cached.likeCount, loading = false, refreshing = true, error = null) }
                    if (cached.channel == "ai") loadAiVersions(cached)
                }
            }
            runCatching { repository.postDetailByKey(key) }
                .onSuccess { detail ->
                    if (version != requestVersion) return@onSuccess
                    preferences.markOfflineReadable(detail.cloudId.ifBlank { key })
                    runCatching { preferences.recordRecentOpened(detail) }
                    mutableState.update { it.copy(post = detail, likeCount = detail.likeCount, loading = false, refreshing = false, error = null, offlineCached = true, loadedFromOfflineCache = false) }
                    loadComments(detail, version)
                    loadInteractions(detail, version)
                    if (detail.channel == "ai") loadAiVersions(detail)
                    loadRelated(detail)
                    loadLinkedApps(detail)
                    loadDetailAds()
                    if (detail.seriesId != null) loadSeriesContext(detail)
                }
                .onFailure {
                    if (version == requestVersion) {
                        if (mutableState.value.post != null) {
                            mutableState.update { it.copy(loading = false, refreshing = false, error = null, offlineCached = true, loadedFromOfflineCache = true) }
                        } else {
                            mutableState.update { it.copy(loading = false, refreshing = false, error = HeikaLocale.t("内容暂时无法加载，请重试")) }
                        }
                    }
                }
        }
    }

    fun reload() {
        val key = requestedKey ?: return
        if (mutableState.value.post != null) load(mutableState.value.post!!, force = true) else loadByKey(key, force = true)
    }

    /** 拉取正文后的关联内容；失败只是少一块推荐，不影响正文与评论。 */
    /** 拉取帖子挂载的应用卡片；失败静默忽略，不影响正文与评论。 */
    private fun loadLinkedApps(post: HeikaPost) {
        val postId = post.cloudId
        if (postId.isBlank()) {
            mutableState.update { it.copy(linkedApps = emptyList()) }
            return
        }
        val version = ++linkedAppsVersion
        viewModelScope.launch(HeikaCoroutineGuard) {
            val items = runCatching { appsRepository.linkedApps(postId) }.getOrDefault(emptyList())
            if (version != linkedAppsVersion) return@launch
            mutableState.update { it.copy(linkedApps = items) }
        }
    }

    fun loadRelated(post: HeikaPost) {
        val key = post.cloudId.ifBlank { post.id.toString() }
        val version = ++relatedVersion
        viewModelScope.launch(HeikaCoroutineGuard) {
            val result = runCatching { repository.postRelated(key) }.getOrNull() ?: return@launch
            if (version != relatedVersion) return@launch
            mutableState.update { it.copy(related = result) }
        }
    }

    /**
     * 拉取所属合集的目录，算出上一章/下一章，并记录章节级阅读进度。
     * 失败不影响正文阅读：拿不到目录时详情页只是不显示章节导航。
     */
    fun loadSeriesContext(post: HeikaPost) {
        val seriesId = post.seriesId ?: return
        if (!isUuid(seriesId)) return
        viewModelScope.launch(HeikaCoroutineGuard) {
            val collection = runCatching { repository.collectionDetail(seriesId) }.getOrNull() ?: return@launch
            val index = collection.chapters.indexOfFirst { it.id == post.cloudId }
            if (index < 0) {
                mutableState.update { it.copy(seriesId = seriesId, seriesTitle = collection.title) }
                return@launch
            }
            mutableState.update {
                it.copy(
                    seriesId = seriesId,
                    seriesTitle = collection.title,
                    chapterIndex = index + 1,
                    chapterCount = collection.chapters.size,
                    prevChapterKey = collection.chapters.getOrNull(index - 1)?.id,
                    nextChapterKey = collection.chapters.getOrNull(index + 1)?.id,
                )
            }
            repository.recordCollectionProgress(seriesId, collection.chapters[index].id)
        }
    }

    fun loadAiVersions(post: HeikaPost? = mutableState.value.post, force: Boolean = false) {
        val resource = post ?: return
        val requestedPostId = resource.cloudId.ifBlank { resource.id.toString() }
        if (!force && requestedVersionsFor == requestedPostId) return
        requestedVersionsFor = requestedPostId
        val requestId = ++aiVersionRequest
        viewModelScope.launch(HeikaCoroutineGuard) {
        if (resource.channel != "ai" || !isUuid(resource.cloudId)) return@launch
        val resourceKey = resource.cloudId.ifBlank { resource.id.toString() }
        val cached = runCatching { repository.cachedAiResourceVersions(resource.cloudId) }.getOrNull()
        if (requestId != aiVersionRequest || mutableState.value.post?.let { it.cloudId.ifBlank { it.id.toString() } } != resourceKey) return@launch
        if (cached != null) mutableState.update { it.copy(aiVersions = cached, aiVersionsLoading = false, aiVersionsError = null) }
        else mutableState.update { it.copy(aiVersionsLoading = true, aiVersionsError = null) }
        runCatching { repository.aiResourceVersions(resource.cloudId) }
            .onSuccess { versions -> if (requestId == aiVersionRequest && mutableState.value.post?.let { it.cloudId.ifBlank { it.id.toString() } } == resourceKey) {
                mutableState.update { it.copy(aiVersions = versions, aiVersionsLoading = false, aiVersionsError = null) }
                runCatching { repository.saveAiResourceVersions(resource.cloudId, versions) }
            } }
            .onFailure { error -> if (requestId == aiVersionRequest && mutableState.value.post?.let { it.cloudId.ifBlank { it.id.toString() } } == resourceKey) mutableState.update { it.copy(aiVersionsLoading = false, aiVersionsError = if (cached == null) error.message ?: HeikaLocale.t("版本记录加载失败") else null) } }
        }
    }

    fun submitAiFeedback(kind: String, details: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val post = mutableState.value.post ?: return@launch
        val version = requestVersion
        if (post.channel != "ai") return@launch
        if (runCatching { auth.current() != null }.getOrDefault(false).not()) {
            mutableState.update { it.copy(notice = HeikaLocale.t("登录后可以提交资源反馈")) }
            return@launch
        }
        if (mutableState.value.aiFeedbackSending) return@launch
        mutableState.update { it.copy(aiFeedbackSending = true, aiFeedbackSubmitted = false, error = null) }
        runCatching { repository.submitAiResourceFeedback(post.cloudId, kind, details) }
            .onSuccess { if (version == requestVersion) mutableState.update { it.copy(aiFeedbackSending = false, aiFeedbackSubmitted = true, notice = HeikaLocale.t("反馈已提交，管理员会核查")) } }
            .onFailure { error -> if (version == requestVersion) mutableState.update { it.copy(aiFeedbackSending = false, error = error.message ?: HeikaLocale.t("反馈提交失败")) } }
    }

    private fun loadComments(post: HeikaPost, version: Int = requestVersion) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (!isUuid(post.cloudId)) return@launch
        val sort = mutableState.value.commentSort
        val commentsVersion = ++commentsRequestVersion
        commentPage = 0
        mutableState.update { it.copy(comments = emptyList(), commentsLoading = true, commentsError = null, commentsHasMore = false, loadingMoreComments = false) }
        runCatching { repository.comments(post.cloudId, 1, sort) }.onSuccess { data ->
            val rows = data.optJSONArray("items").jsonObjects().map { it.toNativeComment() }
            if (version == requestVersion && commentsVersion == commentsRequestVersion && mutableState.value.commentSort == sort) {
                commentPage = 1
                mutableState.update { it.copy(comments = rows, commentsHasMore = data.optBoolean("has_more"), loadingMoreComments = false, commentsLoading = false, commentsError = null) }
            }
        }.onFailure { if (version == requestVersion && commentsVersion == commentsRequestVersion) mutableState.update { it.copy(commentsLoading = false, commentsError = "评论加载失败，请重试") } }
    }

    fun setCommentSort(sort: String) {
        if (sort !in setOf("hot", "new") || mutableState.value.commentSort == sort) return
        mutableState.update { it.copy(commentSort = sort) }
        mutableState.value.post?.let { loadComments(it) }
    }

    fun retryComments() {
        val current = mutableState.value
        if (current.comments.isNotEmpty() && current.commentsHasMore && current.commentsError != null) loadMoreComments()
        else current.post?.let { loadComments(it) }
    }

    fun toggleCommentLike(commentId: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val before = mutableState.value
        val comment = before.comments.firstOrNull { it.id == commentId } ?: return@launch
        val version = requestVersion
        val postId = before.post?.cloudId ?: return@launch
        if (commentId in before.commentLikesSending) return@launch
        mutableState.update { it.copy(commentLikesSending = it.commentLikesSending + commentId) }
        val signedIn = runCatching { auth.current() != null }.getOrDefault(false)
        if (version != requestVersion || mutableState.value.post?.cloudId != postId) return@launch
        if (!signedIn) {
            mutableState.update { it.copy(commentLikesSending = it.commentLikesSending - commentId, notice = HeikaLocale.t("登录后可以点赞评论")) }
            return@launch
        }
        val liked = !comment.liked
        mutableState.update { state -> state.copy(comments = state.comments.map { if (it.id == commentId) it.copy(liked = liked, likeCount = (it.likeCount + if (liked) 1 else -1).coerceAtLeast(0)) else it }) }
        runCatching { repository.setCommentLiked(commentId, liked) }
            .onFailure { if (version == requestVersion && mutableState.value.post?.cloudId == postId) mutableState.update { state -> state.copy(commentLikesSending = state.commentLikesSending - commentId, comments = state.comments.map { if (it.id == commentId) comment else it }, notice = HeikaLocale.t("评论点赞失败，请重试")) } }
            .onSuccess { if (version == requestVersion && mutableState.value.post?.cloudId == postId) mutableState.update { it.copy(commentLikesSending = it.commentLikesSending - commentId) } }
    }

    fun loadMoreComments() = viewModelScope.launch(HeikaCoroutineGuard) {
        val post = mutableState.value.post ?: return@launch
        val version = requestVersion
        val commentsVersion = commentsRequestVersion
        val sort = mutableState.value.commentSort
        if (!isUuid(post.cloudId) || !mutableState.value.commentsHasMore || mutableState.value.loadingMoreComments) return@launch
        val next = commentPage + 1
        mutableState.update { it.copy(loadingMoreComments = true, commentsError = null) }
        runCatching { repository.comments(post.cloudId, next, sort) }.onSuccess { data ->
            if (version != requestVersion || commentsVersion != commentsRequestVersion || mutableState.value.commentSort != sort || mutableState.value.post?.cloudId != post.cloudId) return@onSuccess
            val rows = data.optJSONArray("items").jsonObjects().map { it.toNativeComment() }
            commentPage = next
            mutableState.update { state -> state.copy(comments = (state.comments + rows).distinctBy { it.id }, commentsHasMore = data.optBoolean("has_more"), loadingMoreComments = false, commentsError = null) }
        }.onFailure { if (version == requestVersion && commentsVersion == commentsRequestVersion) mutableState.update { it.copy(loadingMoreComments = false, commentsError = "更多评论加载失败，请重试") } }
    }

    private fun loadInteractions(post: HeikaPost, version: Int = requestVersion) = viewModelScope.launch(HeikaCoroutineGuard) {
        val currentUserId = runCatching { auth.current()?.userId }.getOrNull()
        val signedIn = currentUserId != null
        val state = runCatching { repository.interactionState(post.id) }.getOrDefault(JSONObject())
        val rating = runCatching { repository.ratingState(post.id) }.getOrDefault(JSONObject())
        if (version != requestVersion) return@launch
        mutableState.update { it.copy(currentUserId = currentUserId, liked = signedIn && state.optBoolean("liked"), saved = signedIn && state.optBoolean("saved"), rating = rating.optInt("myRating").takeIf { value -> value in 1..5 }, average = rating.optDouble("average").takeIf { value -> value > 0 }, ratingCount = rating.optInt("count")) }
        val authorId = post.authorId
        if (signedIn && authorId != null) {
            runCatching { repository.creatorFollowState(authorId) }.onSuccess { follow -> if (version == requestVersion) mutableState.update { it.copy(following = follow.optBoolean("following")) } }
        }
    }

    fun toggleLike() = toggleInteraction("like")
    fun toggleSaved() = toggleInteraction("bookmark")

    private fun toggleInteraction(action: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val post = mutableState.value.post ?: return@launch
        val version = requestVersion
        val alreadySending = if (action == "like") mutableState.value.likeSending else mutableState.value.saveSending
        if (alreadySending) return@launch
        if (post.id <= 0) {
            android.util.Log.w("PostDetail", "Blocked $action: invalid client post id=${post.id}")
            mutableState.update { it.copy(notice = HeikaLocale.t("内容暂不可用")) }
            return@launch
        }
        val old = mutableState.value
        // 点赞与收藏各自独立：只让被点的那个按钮转圈，另一个不受影响。
        val mark: (Boolean) -> Unit = { on ->
            mutableState.update { if (action == "like") it.copy(likeSending = on) else it.copy(saveSending = on) }
        }
        mark(true)
        val signedIn = runCatching { auth.current() != null }.getOrDefault(false)
        if (version != requestVersion) return@launch
        if (!signedIn) {
            mark(false)
            mutableState.update { it.copy(notice = HeikaLocale.t("请先登录后继续")) }
            return@launch
        }
        val liked = if (action == "like") !old.liked else old.liked
        val saved = if (action == "bookmark") !old.saved else old.saved
        val likeCount = if (action == "like") ((old.likeCount ?: post.likeCount) + if (liked) 1 else -1).coerceAtLeast(0) else old.likeCount
        mutableState.update { it.copy(liked = liked, likeCount = likeCount, saved = saved, error = null, notice = null) }
        runCatching { repository.setPostInteraction(post.id, action, if (action == "like") liked else saved) }
            .onSuccess { if (version == requestVersion) mark(false) }
            .onFailure {
                if (version == requestVersion) {
                    mutableState.update { it.copy(liked = old.liked, likeCount = old.likeCount, saved = old.saved, notice = if (action == "like") HeikaLocale.t("点赞失败，请重试") else HeikaLocale.t("收藏失败，请重试")) }
                    mark(false)
                }
            }
    }

    fun rate(value: Int) = viewModelScope.launch(HeikaCoroutineGuard) {
        val post = mutableState.value.post ?: return@launch
        val old = mutableState.value
        val version = requestVersion
        if (old.ratingSending || value !in 1..5) return@launch
        if (post.id <= 0 || post.channel !in setOf("community", "ai")) {
            android.util.Log.w("PostDetail", "Blocked rating: invalid post id/type id=${post.id} type=${post.channel}")
            mutableState.update { it.copy(ratingError = "内容暂不可用，请重试") }
            return@launch
        }
        mutableState.update { it.copy(ratingSending = true, ratingError = null) }
        val signedIn = runCatching { auth.current() != null }.getOrDefault(false)
        if (version != requestVersion) return@launch
        if (!signedIn) {
            mutableState.update { it.copy(ratingSending = false, notice = HeikaLocale.t("登录后可以为内容评分")) }
            return@launch
        }
        mutableState.update { it.copy(rating = value, ratingSending = true, ratingError = null, error = null, notice = null) }
        runCatching { repository.ratePost(post.id, value) }.onSuccess { result ->
            if (version != requestVersion) return@onSuccess
            val awarded = result.optJSONObject("experience")?.optInt("awarded", 0) ?: 0
            mutableState.update {
                it.copy(
                    rating = result.optInt("myRating", value).takeIf { score -> score in 1..5 },
                    average = result.optDouble("average").takeIf { it.isFinite() },
                    ratingCount = result.optInt("count").coerceAtLeast(0),
                    ratingSending = false,
                    ratingError = null,
                    ratingAnimationKey = it.ratingAnimationKey + 1,
                    ratingAnimationScore = result.optInt("myRating", value),
                    notice = if (awarded > 0) HeikaLocale.t("评分已保存 · +$awarded EXP") else HeikaLocale.t("评分已保存"),
                )
            }
        }.onFailure { if (version == requestVersion) mutableState.update { it.copy(rating = old.rating, ratingSending = false, ratingError = "评分失败，请重试") } }
    }

    fun toggleFollow() = viewModelScope.launch(HeikaCoroutineGuard) {
        val post = mutableState.value.post ?: return@launch
        val id = post.authorId ?: return@launch
        val version = requestVersion
        if (mutableState.value.followSending) return@launch
        mutableState.update { it.copy(followSending = true) }
        val signedIn = runCatching { auth.current() != null }.getOrDefault(false)
        if (version != requestVersion) return@launch
        if (!signedIn) {
            mutableState.update { it.copy(followSending = false, notice = HeikaLocale.t("登录后可以关注创作者")) }
            return@launch
        }
        runCatching { repository.toggleCreatorFollow(id) }.onSuccess { result -> if (version == requestVersion) mutableState.update { it.copy(following = result.optBoolean("following"), followSending = false, notice = if (result.optBoolean("following")) HeikaLocale.t("已关注") else HeikaLocale.t("已取消关注")) } }
            .onFailure { if (version == requestVersion) mutableState.update { it.copy(followSending = false, notice = HeikaLocale.t("关注失败，请重试")) } }
    }

    fun reportComment(commentId: String, reason: String, note: String = "") = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.operationSending) return@launch
        val version = requestVersion
        mutableState.update { it.copy(operationSending = true, notice = null) }
        runCatching { repository.reportPost("", reason, note, commentId) }
            .onSuccess { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("举报已提交")) } }
            .onFailure { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("举报失败，请重试")) } }
    }

    fun deleteComment(commentId: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.operationSending) return@launch
        val version = requestVersion
        val old = mutableState.value.comments
        if (old.none { it.id == commentId }) return@launch
        mutableState.update { it.copy(operationSending = true, comments = old.filterNot { comment -> comment.id == commentId }) }
        runCatching { repository.deleteComment(commentId) }
            .onSuccess { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("评论已删除")) } }
            .onFailure { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, comments = old, notice = HeikaLocale.t("删除失败，请重试")) } }
    }

    fun togglePinComment(commentId: String, pinned: Boolean) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.operationSending) return@launch
        val post = mutableState.value.post ?: return@launch
        val version = requestVersion
        mutableState.update { it.copy(operationSending = true, notice = null) }
        runCatching { repository.pinComment(commentId, pinned) }
            .onSuccess {
                if (version != requestVersion) return@onSuccess
                mutableState.update {
                    it.copy(
                        operationSending = false,
                        notice = if (pinned) HeikaLocale.t("已设为作者置顶") else HeikaLocale.t("已取消置顶"),
                    )
                }
                loadComments(post, version)
            }
            .onFailure { err ->
                if (version == requestVersion) {
                    mutableState.update {
                        it.copy(
                            operationSending = false,
                            notice = err.message ?: HeikaLocale.t("操作失败，请重试"),
                        )
                    }
                }
            }
    }

    fun deletePost(onDeleted: () -> Unit) = viewModelScope.launch(HeikaCoroutineGuard) {
        val post = mutableState.value.post ?: return@launch
        if (mutableState.value.operationSending || post.authorId != mutableState.value.currentUserId) return@launch
        val version = requestVersion
        mutableState.update { it.copy(operationSending = true, notice = null) }
        runCatching { repository.deletePost(post.cloudId) }
            .onSuccess { if (version == requestVersion) { mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("内容已删除")) }; onDeleted() } }
            .onFailure { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("删除失败，请重试")) } }
    }

    fun muteAuthor() = viewModelScope.launch(HeikaCoroutineGuard) {
        val post = mutableState.value.post ?: return@launch
        val authorId = post.authorId ?: run { mutableState.update { it.copy(notice = HeikaLocale.t("作者信息暂不可用")) }; return@launch }
        if (mutableState.value.operationSending) return@launch
        val version = requestVersion
        mutableState.update { it.copy(operationSending = true, notice = null) }
        runCatching { repository.muteRecommendationAuthor(authorId) }
            .onSuccess { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("已减少此作者的推荐")) } }
            .onFailure { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("操作失败，请重试")) } }
    }

    fun muteTopic(topic: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.operationSending) return@launch
        val version = requestVersion
        mutableState.update { it.copy(operationSending = true, notice = null) }
        runCatching { repository.muteRecommendationTopic(topic) }
            .onSuccess { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("已减少该话题的推荐")) } }
            .onFailure { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("操作失败，请重试")) } }
    }

    fun blockAuthor() = viewModelScope.launch(HeikaCoroutineGuard) {
        val post = mutableState.value.post ?: return@launch
        val authorId = post.authorId ?: run { mutableState.update { it.copy(notice = HeikaLocale.t("作者信息暂不可用")) }; return@launch }
        if (mutableState.value.operationSending) return@launch
        val version = requestVersion
        mutableState.update { it.copy(operationSending = true, notice = null) }
        runCatching { repository.blockAccount(authorId) }
            .onSuccess { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("已屏蔽作者")) } }
            .onFailure { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("屏蔽失败，请重试")) } }
    }

    /** 附件在私有桶里，需要签名链接；拿到后交给界面用系统浏览器打开。 */
    fun openAttachment(path: String, name: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        runCatching { repository.attachmentUrl(path, name) }
            .onSuccess { url -> mutableState.update { it.copy(pendingAttachmentUrl = url) } }
            .onFailure { error -> mutableState.update { it.copy(notice = error.message ?: HeikaLocale.t("附件下载失败")) } }
    }

    fun consumeAttachmentUrl() { mutableState.update { it.copy(pendingAttachmentUrl = null) } }

    fun showNotice(message: String) { mutableState.update { it.copy(notice = message) } }
    fun clearNotice() { mutableState.update { it.copy(notice = null) } }

    fun submitContentFeedback(category: String, message: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.operationSending) return@launch
        val version = requestVersion
        mutableState.update { it.copy(operationSending = true, notice = null) }
        runCatching { repository.submitFeedback(category, message) }
            .onSuccess { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("反馈已提交")) } }
            .onFailure { if (version == requestVersion) mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("反馈提交失败，请重试")) } }
    }

    fun comment(body: String, parentId: String? = null) = viewModelScope.launch(HeikaCoroutineGuard) {
        val post = mutableState.value.post ?: return@launch
        val version = requestVersion
        if (mutableState.value.sending) return@launch
        if (!isUuid(post.cloudId)) {
            mutableState.update { it.copy(error = HeikaLocale.t("这篇内容暂不支持评论")) }
            return@launch
        }
        mutableState.update { it.copy(sending = true, error = null) }
        val signedIn = runCatching { auth.current() != null }.getOrDefault(false)
        if (version != requestVersion) return@launch
        if (!signedIn) {
            mutableState.update { it.copy(sending = false, notice = HeikaLocale.t("请先登录后发表评论")) }
            return@launch
        }
        val text = body.trim()
        if (text.isBlank()) {
            mutableState.update { it.copy(sending = false) }
            return@launch
        }
        runCatching { repository.addComment(post.cloudId, text, parentId) }
            .onSuccess { item ->
                if (version != requestVersion) return@onSuccess
                val comment = item.toNativeComment().let { it.copy(author = it.author.ifBlank { "我" }) }
            mutableState.update { it.copy(comments = listOf(comment) + it.comments, sending = false, notice = HeikaLocale.t("评论已发送"), commentSubmitted = it.commentSubmitted + 1, commentsError = null) }
            }
            .onFailure { if (version == requestVersion) mutableState.update { it.copy(sending = false, error = HeikaLocale.t("评论发送失败，请重试")) } }
    }

    /** 作者对 AI 质量驳回提交人工复核。 */
    fun submitContentAppeal(reason: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val post = mutableState.value.post ?: return@launch
        if (!isUuid(post.cloudId)) { mutableState.update { it.copy(notice = HeikaLocale.t("该作品暂不支持申诉")) }; return@launch }
        if (reason.trim().length < 3) { mutableState.update { it.copy(notice = HeikaLocale.t("申诉说明至少 3 个字")) }; return@launch }
        mutableState.update { it.copy(operationSending = true) }
        runCatching { repository.submitContentAppeal(post.cloudId, reason) }
            .onSuccess { mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("申诉已提交，人工复核结果会通过站内通知告知")) } }
            .onFailure { error -> mutableState.update { it.copy(operationSending = false, notice = error.message ?: HeikaLocale.t("申诉提交失败，请重试")) } }
    }

    /** 质量驳回后修改重提：仅做安全审核，通过后自动恢复公开。 */
    fun resubmitPost(title: String, body: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val post = mutableState.value.post ?: return@launch
        if (!isUuid(post.cloudId)) { mutableState.update { it.copy(notice = HeikaLocale.t("该作品暂不支持重提")) }; return@launch }
        if (title.trim().isEmpty() || body.trim().isEmpty()) { mutableState.update { it.copy(notice = HeikaLocale.t("请补充标题与正文后再重提")) }; return@launch }
        mutableState.update { it.copy(operationSending = true) }
        runCatching { repository.resubmitPost(post.cloudId, title, body) }
            .onSuccess {
                mutableState.update { it.copy(operationSending = false, notice = HeikaLocale.t("已修改并提交重提，本次仅做安全审核，通过后自动恢复公开")) }
                load(post, force = true)
            }
            .onFailure { error -> mutableState.update { it.copy(operationSending = false, notice = error.message ?: HeikaLocale.t("修改重提失败，请重试")) } }
    }

    fun report(reason: String, note: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val post = mutableState.value.post ?: return@launch
        val version = requestVersion
        if (!isUuid(post.cloudId)) {
            mutableState.update { it.copy(error = HeikaLocale.t("该内容暂不支持举报")) }
            return@launch
        }
        if (runCatching { auth.current() != null }.getOrDefault(false).not()) {
            mutableState.update { it.copy(notice = HeikaLocale.t("请先登录后举报内容")) }
            return@launch
        }
        runCatching { repository.reportPost(post.cloudId, reason, note) }.onSuccess { result ->
            if (version != requestVersion) return@onSuccess
            mutableState.update { it.copy(notice = if (result.optBoolean("duplicate")) HeikaLocale.t("你已举报过这篇内容，平台会继续处理") else HeikaLocale.t("举报已提交，平台会进行人工复核")) }
        }.onFailure { if (version == requestVersion) mutableState.update { it.copy(error = HeikaLocale.t("举报提交失败，请重试")) } }
    }

    private fun isUuid(value: String) = value.matches(Regex("(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"))
}
