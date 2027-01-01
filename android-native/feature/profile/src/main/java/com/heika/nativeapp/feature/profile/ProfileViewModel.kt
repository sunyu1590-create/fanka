package com.heika.nativeapp.feature.profile

import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.ContentControlsState
import com.heika.nativeapp.data.HeikaCollection
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.PostLinkedAppItem
import com.heika.nativeapp.data.jsonObjects
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.LocalDate
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

data class NativeProfile(
    val id: String,
    val nickname: String,
    val bio: String,
    val avatar: String?,
    /** 个人封面：保留完整原图，取景由 cover_meta 决定；null 表示还没设置。 */
    val cover: String? = null,
    /** 封面取景（需求 4.2：网页保存后同步取景信息）。 */
    val coverMeta: NativeCoverMeta? = null,
    val tier: String,
    val showBookmarks: Boolean,
)

/** 封面取景参数，与网页 cover_meta 对齐。 */
data class NativeCoverMeta(val focusX: Float = 50f, val focusY: Float = 50f, val zoom: Float = 1f)
data class NativeBadge(val id: String, val label: String, val description: String, val color: String)

data class ProfileAttributeValue(
    val gender: String = "",
    val mbti: String = "",
    val birthday: String = "",
    val hobbies: List<String> = emptyList(),
    val visibility: Map<String, Boolean> = mapOf("gender" to false, "mbti" to false, "birthday" to false, "hobbies" to false),
)

data class ProfileStats(
    val totalOpened: Int = 0,
    val streak: Int = 0,
    val bookmarks: Int = 0,
    val experience: Int = 0,
    val level: Int = 1,
    val progress: Int = 0,
    val dailyTasks: Int? = null,
    val claimedDailyTasks: Int = 0,
    val completedDailyTasks: Int = 0,
    val dailyExperience: Int? = null,
)

data class ProfileState(
    val profile: NativeProfile? = null,
    val profileAttributes: ProfileAttributeValue = ProfileAttributeValue(),
    val badges: List<NativeBadge> = emptyList(),
    val posts: List<HeikaPost> = emptyList(),
    val bookmarks: List<HeikaPost> = emptyList(),
    val liked: List<HeikaPost> = emptyList(),
    val drafts: List<HeikaPost> = emptyList(),
    val hasMoreWorks: Boolean = false,
    val hasMoreBookmarks: Boolean = false,
    val hasMoreLiked: Boolean = false,
    val loadingMore: String? = null,
    val stats: ProfileStats = ProfileStats(),
    val following: Boolean = false,
    val followerCount: Int = 0,
    val followingCount: Int = 0,
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val saving: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val own: Boolean = false,
    val contentControls: ContentControlsState = ContentControlsState(),
    val mySeries: List<HeikaCollection> = emptyList(),
)

data class LinkedAppsSheetState(
    val postId: String,
    val postTitle: String,
    val query: String = "",
    val loading: Boolean = true,
    val saving: Boolean = false,
    val items: List<PostLinkedAppItem> = emptyList(),
    val selectedIds: Set<String> = emptySet(),
    val error: String? = null,
)

@HiltViewModel
class ProfileViewModel @Inject constructor(
    private val repository: HeikaRepository,
    private val appsRepository: AppsRepository,
    private val auth: AuthRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(ProfileState())
    val state = mutableState.asStateFlow()
    private val mutableLinkedAppsSheet = MutableStateFlow<LinkedAppsSheetState?>(null)
    val linkedAppsSheet = mutableLinkedAppsSheet.asStateFlow()
    private val linkedAppCache = mutableMapOf<String, PostLinkedAppItem>()
    private var linkedAppsSearchJob: Job? = null
    private var loadedFor: String? = null
    private var lastRefreshAt: Long = 0L
    private var requestedOwnProfile = false
    private var loadGeneration = 0L
    private var profileLoadJob: Job? = null
    private var profileLoadRequestKey: String? = null

    init {
        viewModelScope.launch(HeikaCoroutineGuard) {
            auth.session.collect { session ->
                val current = mutableState.value
                if (requestedOwnProfile && loadedFor != session?.userId) {
                    loadedFor = null
                    lastRefreshAt = 0L
                    if (session == null) mutableState.value = ProfileState(loading = false, error = HeikaLocale.t("登录后查看个人主页"))
                    else load(null, force = true)
                }
            }
        }
    }

    fun load(requestedId: String?, force: Boolean = false): Job {
        val requestKey = requestedId ?: "__own__"
        if (!force && profileLoadJob?.isActive == true && profileLoadRequestKey == requestKey) return profileLoadJob!!
        profileLoadRequestKey = requestKey
        val generation = ++loadGeneration
        val job = viewModelScope.launch(HeikaCoroutineGuard) {
        requestedOwnProfile = requestedId == null
        val session = runCatching { auth.current() }.getOrNull()
        if (requestedId == null && session == null) {
            mutableState.value = ProfileState(loading = false, error = HeikaLocale.t("登录后查看个人主页"))
            return@launch
        }
        val id = requestedId ?: session!!.userId
        val own = session?.userId == id
        if (!force && loadedFor == id && !mutableState.value.loading && System.currentTimeMillis() - lastRefreshAt < 60_000L) return@launch
        loadedFor = id

        if (own && mutableState.value.profile == null) {
            runCatching { repository.cachedMyProfile(id) }.getOrNull()?.let { cached ->
                mutableState.value = decodeSnapshot(cached, own = true).copy(loading = false, refreshing = true)
            }
        } else if (mutableState.value.profile != null && mutableState.value.profile?.id == id) {
            mutableState.update { it.copy(loading = false, refreshing = true, error = null) }
        } else {
            mutableState.value = ProfileState(own = own, loading = true)
        }

        val before = mutableState.value
        if (own) {
            // 每个并行请求各自兜底：任何一个附属数据失败都不能取消整组任务，
            // 否则父协程被取消后 loading 永远停在 true，页面看起来一卡在加载。
            val profileReq = async { runCatching { repository.myProfile() } }
            val postsReq = async { runCatching { repository.myLibrary("own") } }
            val bookmarksReq = async { runCatching { repository.myLibrary("bookmarks") } }
            val likedReq = async { runCatching { repository.myLibrary("liked") } }
            val libraryStateReq = async { runCatching { repository.myLibraryState() } }
            val progressionReq = async { runCatching { repository.progression() } }
            val missionsReq = async { runCatching { repository.dailyMissions() } }
            val badgesReq = async { runCatching { repository.myAccessCodes() } }
            try {
                val data = profileReq.await().getOrThrow()
                val profileJson = data.optJSONObject("profile") ?: data
                val profile = profileJson.toProfile(id)
                val ownLibrary = postsReq.await().getOrDefault(JSONObject())
                val owned = ownLibrary.optJSONArray("items").jsonObjects().map(HeikaPost::from)
                val interactions = libraryStateReq.await().getOrNull()?.optJSONArray("interactions").jsonObjects().orEmpty()
                val openedIds = interactions.asSequence().filter { it.optString("opened_at").isNotBlank() }
                    .mapNotNull { it.optJSONObject("posts")?.optInt("client_id")?.takeIf { id -> id > 0 } }.toSet()
                val openedDates = interactions.asSequence().mapNotNull { row ->
                    if (row.optString("opened_at").isBlank()) null else row.optString("opened_at").take(10)
                }.toSet()
                val progression = progressionReq.await().getOrDefault(JSONObject())
                val missions = missionsReq.await().getOrNull()?.optJSONArray("missions")?.jsonObjects()
                val experience = progression.optInt("total")
                val levels = listOf(0, 100, 240, 430, 680, 1000, 1390, 1850, 2380, 2980)
                val levelIndex = levels.indexOfLast { experience >= it }.coerceAtLeast(0)
                val levelStart = levels[levelIndex]
                val levelEnd = levels.getOrNull(levelIndex + 1)
                val stats = ProfileStats(
                    totalOpened = openedIds.size,
                    streak = calculateStreak(openedDates),
                    bookmarks = data.optJSONArray("bookmarks")?.length() ?: before.bookmarks.size,
                    experience = experience,
                    level = levelIndex + 1,
                    progress = if (levelEnd == null) 100 else (((experience - levelStart).toFloat() / (levelEnd - levelStart)) * 100).toInt().coerceIn(0, 100),
                    dailyTasks = missions?.size,
                    claimedDailyTasks = missions?.count { it.optBoolean("claimed") } ?: 0,
                    completedDailyTasks = missions?.count { mission ->
                        val target = mission.optInt("target")
                        target > 0 && mission.optInt("progress") >= target
                    } ?: 0,
                    dailyExperience = missions?.sumOf { it.optInt("points").coerceAtLeast(0) },
                )
                // 首屏优先：资料、作品与统计一到就渲染，收藏/点赞/徽章在后台补全。
                val core = ProfileState(
                    profile = profile,
                    // /api/v1/library-state names this collection profileDetails;
                    // /api/v1/profiles/:id uses details for public profiles.
                    profileAttributes = profileAttributes(data.optJSONArray("profileDetails")),
                    badges = before.badges,
                    posts = owned.filter { JSONObject(it.rawJson).optString("status") != "draft" },
                    bookmarks = before.bookmarks,
                    liked = before.liked,
                    drafts = owned.filter { JSONObject(it.rawJson).optString("status") == "draft" },
                    hasMoreWorks = ownLibrary.optBoolean("has_more"),
                    hasMoreBookmarks = before.hasMoreBookmarks,
                    hasMoreLiked = before.hasMoreLiked,
                    stats = stats,
                    loading = false,
                    refreshing = true,
                    own = true,
                )
                if (generation != loadGeneration || loadedFor != id) return@launch
                if (runCatching { auth.current()?.userId }.getOrNull() != id) return@launch
                mutableState.value = core

                val badges = runCatching { parseBadges(badgesReq.await().getOrNull()?.optJSONArray("badges")) }.getOrNull()
                val bookmarkLibrary = bookmarksReq.await().getOrNull()
                val likedLibrary = likedReq.await().getOrNull()
                if (generation != loadGeneration || loadedFor != id) return@launch
                if (runCatching { auth.current()?.userId }.getOrNull() != id) return@launch
                val bookmarks = bookmarkLibrary?.optJSONArray("items")?.jsonObjects()?.map(HeikaPost::from)
                val liked = likedLibrary?.optJSONArray("items")?.jsonObjects()?.map(HeikaPost::from)
                val controls = runCatching { repository.fetchContentControls() }.getOrDefault(before.contentControls)
                val mySeries = runCatching { repository.creatorCollections(creatorId = id, scope = "all") }.getOrDefault(before.mySeries)
                val full = core.copy(
                    badges = badges ?: before.badges,
                    bookmarks = bookmarks ?: before.bookmarks,
                    liked = liked ?: before.liked,
                    hasMoreBookmarks = if (bookmarkLibrary != null) bookmarkLibrary.optBoolean("has_more") else before.hasMoreBookmarks,
                    hasMoreLiked = if (likedLibrary != null) likedLibrary.optBoolean("has_more") else before.hasMoreLiked,
                    stats = stats.copy(bookmarks = data.optJSONArray("bookmarks")?.length() ?: (bookmarks ?: before.bookmarks).size),
                    refreshing = false,
                    contentControls = controls,
                    mySeries = mySeries,
                )
                mutableState.value = full
                lastRefreshAt = System.currentTimeMillis()
                runCatching { repository.saveMyProfileCache(id, encodeSnapshot(full)) }
            } catch (error: Throwable) {
                if (generation == loadGeneration && loadedFor == id) {
                    mutableState.update { it.copy(loading = false, refreshing = false, error = error.message ?: HeikaLocale.t("个人主页刷新失败")) }
                }
                if (error is CancellationException) throw error
            }
        } else {
            runCatching {
                val data = repository.profile(id)
                val profileJson = data.optJSONObject("profile") ?: data
                val posts = data.optJSONArray("posts").jsonObjects().map(HeikaPost::from)
                val bookmarks = data.optJSONArray("bookmarks").jsonObjects().map(HeikaPost::from)
                val follow = if (session != null) runCatching { repository.creatorFollowState(id) }.getOrDefault(JSONObject()) else JSONObject()
                ProfileLoadResult(profileJson.toProfile(id), profileAttributes(data.optJSONArray("details")), parseBadges(data.optJSONArray("badges")), posts, bookmarks, emptyList(), emptyList(), ProfileStats(bookmarks = bookmarks.size), follow)
            }.onSuccess { result ->
                if (generation != loadGeneration || loadedFor != id) return@onSuccess
                val updated = ProfileState(
                    profile = result.profile, profileAttributes = result.profileAttributes, badges = result.badges, posts = result.posts, bookmarks = result.bookmarks, liked = result.liked,
                    drafts = result.drafts, hasMoreWorks = result.hasMoreWorks,
                    hasMoreBookmarks = result.hasMoreBookmarks, hasMoreLiked = result.hasMoreLiked,
                    stats = result.stats, following = result.follow.optBoolean("following"),
                    followerCount = result.follow.optInt("followerCount"),
                    followingCount = result.follow.optInt("followingCount", 0), loading = false, refreshing = false, own = own,
                )
                mutableState.value = updated
                lastRefreshAt = System.currentTimeMillis()
            }.onFailure { error ->
                if (generation == loadGeneration && loadedFor == id) mutableState.update { it.copy(loading = false, refreshing = false, error = error.message ?: HeikaLocale.t("个人主页刷新失败")) }
            }
        }
        }
        profileLoadJob = job
        job.invokeOnCompletion { if (profileLoadJob == job) profileLoadRequestKey = null }
        return job
    }

    fun loadMore(kind: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val before = mutableState.value
        if (!before.own || before.loadingMore != null || kind !in setOf("own", "bookmarks", "liked")) return@launch
        val hasMore = when (kind) { "own" -> before.hasMoreWorks; "bookmarks" -> before.hasMoreBookmarks; else -> before.hasMoreLiked }
        if (!hasMore) return@launch
        val existingCount = when (kind) {
            "own" -> before.posts.size + before.drafts.size
            "bookmarks" -> before.bookmarks.size
            else -> before.liked.size
        }
        val page = existingCount / 24 + 1
        val profileId = before.profile?.id ?: return@launch
        mutableState.update { it.copy(loadingMore = kind) }
        runCatching { repository.myLibrary(kind, page) }
            .onSuccess { response ->
                if (mutableState.value.profile?.id != profileId) return@onSuccess
                val incoming = response.optJSONArray("items").jsonObjects().map(HeikaPost::from)
                mutableState.update { current ->
                    fun append(old: List<HeikaPost>, new: List<HeikaPost>): List<HeikaPost> {
                        val seen = old.map { it.cloudId.ifBlank { it.id.toString() } }.toHashSet()
                        return old + new.filter { seen.add(it.cloudId.ifBlank { it.id.toString() }) }
                    }
                    when (kind) {
                        "own" -> {
                            val all = append(current.posts + current.drafts, incoming)
                            current.copy(
                                posts = all.filter { JSONObject(it.rawJson).optString("status") != "draft" },
                                drafts = all.filter { JSONObject(it.rawJson).optString("status") == "draft" },
                                hasMoreWorks = response.optBoolean("has_more"), loadingMore = null,
                            )
                        }
                        "bookmarks" -> current.copy(bookmarks = append(current.bookmarks, incoming), hasMoreBookmarks = response.optBoolean("has_more"), loadingMore = null)
                        else -> current.copy(liked = append(current.liked, incoming), hasMoreLiked = response.optBoolean("has_more"), loadingMore = null)
                    }
                }
                runCatching { repository.saveMyProfileCache(profileId, encodeSnapshot(mutableState.value)) }
            }
            .onFailure { error -> mutableState.update { it.copy(loadingMore = null, error = error.message ?: HeikaLocale.t("更多内容加载失败")) } }
    }

    fun deleteOwnPost(post: HeikaPost) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (!mutableState.value.own) return@launch
        mutableState.update { it.copy(saving = true, error = null, notice = null) }
        runCatching { repository.deleteMyPost(post.id) }
            .onSuccess {
                mutableState.update { current ->
                    current.copy(
                        posts = current.posts.filterNot { it.id == post.id },
                        drafts = current.drafts.filterNot { it.id == post.id },
                        bookmarks = current.bookmarks.filterNot { it.id == post.id },
                        liked = current.liked.filterNot { it.id == post.id },
                        saving = false,
                        notice = HeikaLocale.t("作品已删除"),
                    )
                }
                mutableState.value.profile?.id?.let { id -> runCatching { repository.saveMyProfileCache(id, encodeSnapshot(mutableState.value)) } }
            }
            .onFailure { error -> mutableState.update { it.copy(saving = false, error = error.message ?: HeikaLocale.t("删除作品失败")) } }
    }

    fun updateProfile(nickname: String, bio: String, details: JSONArray) = viewModelScope.launch(HeikaCoroutineGuard) {
        val previous = mutableState.value.profile ?: return@launch
        val name = nickname.trim()
        val description = bio.trim()
        if (name.length !in 1..24 || description.length > 80) {
            mutableState.update { it.copy(error = HeikaLocale.t("昵称需为 1–24 个字符，简介最多 80 个字符")) }
            return@launch
        }
        mutableState.update { it.copy(saving = true, error = null, notice = null) }
        runCatching { repository.updateMyProfile(name, description, details) }.onSuccess { result ->
            val json = result.optJSONObject("profile") ?: result
            val updated = json.toProfile(previous.id).let { if (it.nickname == "探索者") previous.copy(nickname = name, bio = description) else it }
            mutableState.update { it.copy(profile = updated, profileAttributes = profileAttributes(details), saving = false, notice = HeikaLocale.t("资料已保存")) }
            runCatching { repository.saveMyProfileCache(previous.id, encodeSnapshot(mutableState.value)) }
        }.onFailure { error -> mutableState.update { it.copy(saving = false, error = error.message ?: HeikaLocale.t("资料保存失败")) } }
    }

    fun updateAvatar(fileName: String, mimeType: String, bytes: ByteArray) = viewModelScope.launch(HeikaCoroutineGuard) {
        val previous = mutableState.value.profile ?: return@launch
        mutableState.update { it.copy(saving = true, error = null, notice = null) }
        runCatching { repository.uploadMyAvatar(fileName, mimeType, bytes) }.onSuccess { result ->
            val json = result.optJSONObject("profile") ?: result
            val avatar = json.optString("avatar_url").takeIf(String::isNotBlank)
            if (avatar == null) mutableState.update { it.copy(saving = false, error = HeikaLocale.t("头像已上传，但服务器未返回头像地址")) }
            else {
                mutableState.update { it.copy(profile = previous.copy(avatar = avatar), saving = false, notice = HeikaLocale.t("头像已更新")) }
                runCatching { repository.saveMyProfileCache(previous.id, encodeSnapshot(mutableState.value)) }
            }
        }.onFailure { error -> mutableState.update { it.copy(saving = false, error = error.message ?: HeikaLocale.t("头像上传失败")) } }
    }

    fun reportError(message: String) { mutableState.update { it.copy(error = message) } }

    fun togglePin(itemType: String, itemId: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (!mutableState.value.own || itemId.isBlank()) return@launch
        val current = mutableState.value.contentControls
        val alreadyPinned = current.isPinned(itemType, itemId)
        if (!alreadyPinned && current.pinnedItems.size >= current.maxPinned) {
            HeikaNoticeBus.show(HeikaLocale.t("最多只能置顶 ${current.maxPinned} 项内容，请先取消一项"), HeikaNoticeKind.INFO)
            return@launch
        }
        val action = if (alreadyPinned) "unpin" else "pin"
        runCatching { repository.updatePin(action, itemType, itemId) }
            .onSuccess { nextPins ->
                mutableState.update { st ->
                    st.copy(
                        contentControls = st.contentControls.copy(pinnedItems = nextPins),
                        notice = if (alreadyPinned) HeikaLocale.t("已取消置顶") else HeikaLocale.t("已置顶"),
                    )
                }
                HeikaNoticeBus.show(if (alreadyPinned) HeikaLocale.t("已取消置顶") else HeikaLocale.t("已置顶（${nextPins.size}/${current.maxPinned}）"), HeikaNoticeKind.SUCCESS)
            }
            .onFailure { err ->
                val msg = err.message ?: HeikaLocale.t("置顶操作失败")
                mutableState.update { it.copy(error = msg) }
                HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
            }
    }

    fun updateContentVisibility(itemType: String, itemId: String, visibility: String, customUserIds: List<String> = emptyList()) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (!mutableState.value.own || itemId.isBlank()) return@launch
        runCatching { repository.updateContentVisibility(itemType, itemId, visibility, customUserIds) }
            .onSuccess {
                mutableState.update { st ->
                    if (itemType == "post") {
                        st.copy(
                            posts = st.posts.map { p -> if (p.cloudId == itemId) p.copy(visibility = visibility, visibleToUserIds = customUserIds) else p },
                            drafts = st.drafts.map { p -> if (p.cloudId == itemId) p.copy(visibility = visibility, visibleToUserIds = customUserIds) else p },
                            notice = HeikaLocale.t("可见度已更新为「${ContentControlsState.visibilityLabel(visibility)}」"),
                        )
                    } else {
                        st.copy(
                            mySeries = st.mySeries.map { s -> if (s.id == itemId) s.copy(visibility = visibility, visibleToUserIds = customUserIds) else s },
                            notice = HeikaLocale.t("合集可见度已更新为「${ContentControlsState.visibilityLabel(visibility)}」"),
                        )
                    }
                }
                HeikaNoticeBus.show(HeikaLocale.t("已设为${ContentControlsState.visibilityLabel(visibility)}"), HeikaNoticeKind.SUCCESS)
            }
            .onFailure { err ->
                val msg = err.message ?: HeikaLocale.t("更新可见度失败")
                mutableState.update { it.copy(error = msg) }
                HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
            }
    }

    fun updateProfileListPrivacy(bookmarksVisibility: String? = null, likesVisibility: String? = null) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (!mutableState.value.own) return@launch
        runCatching { repository.updateProfilePrivacy(bookmarksVisibility, likesVisibility) }
            .onSuccess {
                mutableState.update { st ->
                    st.copy(
                        contentControls = st.contentControls.copy(
                            bookmarksVisibility = bookmarksVisibility ?: st.contentControls.bookmarksVisibility,
                            likesVisibility = likesVisibility ?: st.contentControls.likesVisibility,
                        ),
                    )
                }
                HeikaNoticeBus.show(HeikaLocale.t("列表可见度已更新"), HeikaNoticeKind.SUCCESS)
            }
            .onFailure { err ->
                HeikaNoticeBus.show(err.message ?: HeikaLocale.t("更新失败"), HeikaNoticeKind.ERROR)
            }
    }

    fun createSeries(title: String, description: String = "", kind: String = "serial") = viewModelScope.launch(HeikaCoroutineGuard) {
        val clean = title.trim()
        if (clean.isEmpty()) {
            HeikaNoticeBus.show(HeikaLocale.t("请输入合集标题"), HeikaNoticeKind.INFO)
            return@launch
        }
        mutableState.update { it.copy(saving = true) }
        runCatching {
            repository.saveCollection(
                id = null,
                title = clean,
                description = description.trim(),
                coverUrl = null,
                kind = kind,
                channel = "community",
                status = "ongoing",
            )
        }.onSuccess { created ->
            mutableState.update { st ->
                st.copy(saving = false, mySeries = listOf(created) + st.mySeries, notice = HeikaLocale.t("合集已创建"))
            }
            HeikaNoticeBus.show(HeikaLocale.t("合集「$clean」已创建"), HeikaNoticeKind.SUCCESS)
        }.onFailure { err ->
            mutableState.update { it.copy(saving = false, error = err.message ?: HeikaLocale.t("创建合集失败")) }
            HeikaNoticeBus.show(err.message ?: HeikaLocale.t("创建合集失败"), HeikaNoticeKind.ERROR)
        }
    }

    fun refreshExplorationSummary() = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutableState.value
        val userId = current.profile?.id ?: return@launch
        if (!current.own || runCatching { auth.current()?.userId }.getOrNull() != userId) return@launch
        runCatching {
            val progressionRequest = async { repository.progression() }
            val missionsRequest = async { repository.dailyMissions() }
            val progression = progressionRequest.await()
            val missions = missionsRequest.await().optJSONArray("missions")?.jsonObjects()
            val experience = progression.optInt("total")
            val thresholds = listOf(0, 100, 240, 430, 680, 1000, 1390, 1850, 2380, 2980)
            val levelIndex = thresholds.indexOfLast { experience >= it }.coerceAtLeast(0)
            val nextThreshold = thresholds.getOrNull(levelIndex + 1)
            val stats = current.stats.copy(
                experience = experience,
                level = levelIndex + 1,
                progress = if (nextThreshold == null) 100 else (((experience - thresholds[levelIndex]).toFloat() / (nextThreshold - thresholds[levelIndex])) * 100).toInt().coerceIn(0, 100),
                dailyTasks = missions?.size,
                claimedDailyTasks = missions?.count { it.optBoolean("claimed") } ?: 0,
                completedDailyTasks = missions?.count { mission ->
                    val target = mission.optInt("target")
                    target > 0 && mission.optInt("progress") >= target
                } ?: 0,
                dailyExperience = missions?.sumOf { it.optInt("points").coerceAtLeast(0) },
            )
            if (runCatching { auth.current()?.userId }.getOrNull() == userId && mutableState.value.profile?.id == userId) {
                mutableState.update { it.copy(stats = stats) }
                runCatching { repository.saveMyProfileCache(userId, encodeSnapshot(mutableState.value)) }
            }
        }
    }

    fun toggleFollow() = viewModelScope.launch(HeikaCoroutineGuard) {
        val profile = mutableState.value.profile ?: return@launch
        if (runCatching { auth.current() }.getOrNull() == null) {
            mutableState.update { it.copy(error = HeikaLocale.t("登录后可以关注创作者")) }
            return@launch
        }
        runCatching { repository.toggleCreatorFollow(profile.id) }.onSuccess { result ->
            mutableState.update {
                it.copy(
                    following = result.optBoolean("following"),
                    followerCount = result.optInt("followerCount"),
                    followingCount = if (result.has("followingCount")) result.optInt("followingCount") else it.followingCount,
                    error = null,
                    notice = if (result.optBoolean("following")) HeikaLocale.t("已关注") else HeikaLocale.t("已取消关注"),
                )
            }
        }.onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("关注操作失败")) } }
    }

    fun redeemCertificationCode(code: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (code.isBlank() || mutableState.value.saving) return@launch
        mutableState.update { it.copy(saving = true, error = null, notice = null) }
        runCatching { repository.redeemCertificationCode(code) }.onSuccess { result ->
            runCatching { repository.myAccessCodes() }.onSuccess { data ->
                val label = result.optJSONObject("badge")?.optString("label").orEmpty().ifBlank { "认证" }
                mutableState.update { it.copy(saving = false, badges = parseBadges(data.optJSONArray("badges")), notice = "已获得「$label」标识", error = null) }
            }.onFailure { error -> mutableState.update { it.copy(saving = false, error = error.message ?: HeikaLocale.t("认证信息刷新失败")) } }
        }.onFailure { error -> mutableState.update { it.copy(saving = false, error = error.message ?: HeikaLocale.t("认证码兑换失败")) } }
    }

    private fun decodeSnapshot(root: JSONObject, own: Boolean): ProfileState {
        fun posts(key: String) = root.optJSONArray(key).jsonObjects().map(HeikaPost::from)
        val profileJson = root.optJSONObject("profile") ?: JSONObject()
        return ProfileState(
            profile = profileJson.toProfile(profileJson.optString("id")), posts = posts("posts"), bookmarks = posts("bookmarks"),
            profileAttributes = profileAttributes(root.optJSONArray("profileAttributes")),
            badges = parseBadges(root.optJSONArray("badges")),
            liked = posts("liked"), drafts = posts("drafts"),
            hasMoreWorks = root.optBoolean("hasMoreWorks"), hasMoreBookmarks = root.optBoolean("hasMoreBookmarks"),
            hasMoreLiked = root.optBoolean("hasMoreLiked"),
            stats = root.optJSONObject("stats")?.let {
                ProfileStats(
                    totalOpened = it.optInt("totalOpened"), streak = it.optInt("streak"), bookmarks = it.optInt("bookmarks"),
                    experience = it.optInt("experience"), level = it.optInt("level", 1), progress = it.optInt("progress"),
                    dailyTasks = if (it.has("dailyTasks") && !it.isNull("dailyTasks")) it.optInt("dailyTasks") else null,
                    claimedDailyTasks = it.optInt("claimedDailyTasks"), completedDailyTasks = it.optInt("completedDailyTasks"),
                    dailyExperience = if (it.has("dailyExperience") && !it.isNull("dailyExperience")) it.optInt("dailyExperience") else null,
                )
            } ?: ProfileStats(),
            loading = false, own = own,
        )
    }

    private fun encodeSnapshot(state: ProfileState) = JSONObject()
        .put("profile", JSONObject().put("id", state.profile?.id).put("nickname", state.profile?.nickname).put("bio", state.profile?.bio).put("avatar_url", state.profile?.avatar).put("cover_url", state.profile?.cover)
            .put("cover_meta", state.profile?.coverMeta?.let { JSONObject().put("focusX", it.focusX).put("focusY", it.focusY).put("zoom", it.zoom) } ?: JSONObject())
            .put("membership_tier", state.profile?.tier).put("show_bookmarks", state.profile?.showBookmarks))
        .put("posts", JSONArray(state.posts.map { JSONObject(it.rawJson) }))
        .put("bookmarks", JSONArray(state.bookmarks.map { JSONObject(it.rawJson) }))
        .put("liked", JSONArray(state.liked.map { JSONObject(it.rawJson) }))
        .put("drafts", JSONArray(state.drafts.map { JSONObject(it.rawJson) }))
        .put("profileAttributes", profileAttributesJson(state.profileAttributes))
        .put("badges", JSONArray(state.badges.map { JSONObject().put("id", it.id).put("label", it.label).put("description", it.description).put("color", it.color) }))
        .put("hasMoreWorks", state.hasMoreWorks).put("hasMoreBookmarks", state.hasMoreBookmarks).put("hasMoreLiked", state.hasMoreLiked)
        .put("stats", JSONObject().put("totalOpened", state.stats.totalOpened).put("streak", state.stats.streak).put("bookmarks", state.stats.bookmarks).put("experience", state.stats.experience).put("level", state.stats.level).put("progress", state.stats.progress)
            .put("dailyTasks", state.stats.dailyTasks ?: JSONObject.NULL).put("claimedDailyTasks", state.stats.claimedDailyTasks)
            .put("completedDailyTasks", state.stats.completedDailyTasks).put("dailyExperience", state.stats.dailyExperience ?: JSONObject.NULL))

    private fun JSONObject.toProfile(idFallback: String) = NativeProfile(
        id = optString("id").ifBlank { idFallback }, nickname = optString("nickname").ifBlank { "探索者" },
        bio = optString("bio"), avatar = optString("avatar_url").takeIf(String::isNotBlank),
        cover = optString("cover_url").takeIf { it.isNotBlank() && it != "null" },
        coverMeta = optJSONObject("cover_meta")?.let { meta ->
            NativeCoverMeta(
                focusX = meta.optDouble("focusX", 50.0).toFloat().coerceIn(0f, 100f),
                focusY = meta.optDouble("focusY", 50.0).toFloat().coerceIn(0f, 100f),
                zoom = meta.optDouble("zoom", 1.0).toFloat().coerceIn(1f, 3f),
            )
        },
        tier = optString("membership_tier", "free"), showBookmarks = optBoolean("show_bookmarks"),
    )

    private fun profileAttributes(rows: JSONArray?): ProfileAttributeValue {
        val values = mutableMapOf<String, Pair<String, Boolean>>()
        rows?.jsonObjects()?.forEach { row ->
            val key = row.optString("attribute")
            if (key in setOf("gender", "mbti", "birthday", "hobbies")) {
                val rawValue = row.opt("value")
                val value = if (key == "hobbies") {
                    when (rawValue) {
                        is JSONArray -> (0 until rawValue.length()).mapNotNull { rawValue.optString(it).takeIf(String::isNotBlank) }.joinToString("\u0000")
                        is String -> runCatching { JSONArray(rawValue).let { array -> (0 until array.length()).mapNotNull { array.optString(it).takeIf(String::isNotBlank) }.joinToString("\u0000") } }.getOrDefault("")
                        else -> ""
                    }
                } else rawValue?.toString()?.takeUnless { it == "null" }.orEmpty()
                values[key] = value to row.optBoolean("is_public")
            }
        }
        return ProfileAttributeValue(
            gender = values["gender"]?.first.orEmpty(), mbti = values["mbti"]?.first.orEmpty(),
            birthday = values["birthday"]?.first.orEmpty(), hobbies = values["hobbies"]?.first.orEmpty().split('\u0000').filter(String::isNotBlank),
            visibility = setOf("gender", "mbti", "birthday", "hobbies").associateWith { values[it]?.second ?: false },
        )
    }

    private fun profileAttributesJson(value: ProfileAttributeValue): JSONArray = JSONArray().apply {
        fun add(attribute: String, rawValue: Any) {
            put(JSONObject().put("attribute", attribute).put("value", rawValue).put("is_public", value.visibility[attribute] == true))
        }
        add("gender", value.gender); add("mbti", value.mbti); add("birthday", value.birthday); add("hobbies", JSONArray(value.hobbies))
    }

    private fun calculateStreak(dates: Set<String>): Int {
        var day = LocalDate.now()
        if (day.toString() !in dates) day = day.minusDays(1)
        var count = 0
        while (day.toString() in dates) { count++; day = day.minusDays(1) }
        return count
    }

    private data class ProfileLoadResult(
        val profile: NativeProfile, val profileAttributes: ProfileAttributeValue, val badges: List<NativeBadge>, val posts: List<HeikaPost>, val bookmarks: List<HeikaPost>,
        val liked: List<HeikaPost>, val drafts: List<HeikaPost>, val stats: ProfileStats, val follow: JSONObject,
        val hasMoreWorks: Boolean = false, val hasMoreBookmarks: Boolean = false, val hasMoreLiked: Boolean = false,
    )

    private fun parseBadges(rows: JSONArray?) = rows.jsonObjects().mapNotNull { row ->
        val badge = row.optJSONObject("profile_badge_types") ?: row
        badge.optString("label").takeIf(String::isNotBlank)?.let {
            NativeBadge(badge.optString("id"), it, badge.optString("description"), badge.optString("color", "#78613B"))
        }
    }

    fun openLinkedAppsSheet(post: HeikaPost) {
        val postId = post.cloudId.ifBlank { post.id.toString() }
        if (postId.isBlank()) return
        linkedAppCache.clear()
        linkedAppsSearchJob?.cancel()
        mutableLinkedAppsSheet.value = LinkedAppsSheetState(
            postId = postId,
            postTitle = post.title.ifBlank { "未命名内容" },
            loading = true,
        )
        linkedAppsSearchJob = viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { appsRepository.fetchLinkedApps(postId, query = null) }
                .onSuccess { res ->
                    res.items.forEach { linkedAppCache[it.id] = it }
                    val selected = res.linkedIds.toSet()
                    mutableLinkedAppsSheet.update { cur ->
                        if (cur == null || cur.postId != postId) cur
                        else cur.copy(
                            loading = false,
                            items = res.items,
                            selectedIds = selected,
                            error = null,
                        )
                    }
                }
                .onFailure { err ->
                    mutableLinkedAppsSheet.update { cur ->
                        if (cur == null || cur.postId != postId) cur
                        else cur.copy(loading = false, error = err.message ?: HeikaLocale.t("加载关联应用失败"))
                    }
                }
        }
    }

    fun searchLinkedApps(query: String) {
        val cur = mutableLinkedAppsSheet.value ?: return
        mutableLinkedAppsSheet.update { it?.copy(query = query, loading = true, error = null) }
        linkedAppsSearchJob?.cancel()
        linkedAppsSearchJob = viewModelScope.launch(HeikaCoroutineGuard) {
            kotlinx.coroutines.delay(220L)
            runCatching { appsRepository.fetchLinkedApps(cur.postId, query = query) }
                .onSuccess { res ->
                    res.items.forEach { linkedAppCache[it.id] = it }
                    mutableLinkedAppsSheet.update { latest ->
                        if (latest == null || latest.postId != cur.postId) latest
                        else {
                            val resultIds = res.items.mapTo(mutableSetOf()) { it.id }
                            val pinnedSelected = if (query.isBlank()) {
                                latest.selectedIds.mapNotNull { id -> if (id !in resultIds) linkedAppCache[id] else null }
                            } else emptyList()
                            latest.copy(
                                loading = false,
                                items = pinnedSelected + res.items,
                                error = null,
                            )
                        }
                    }
                }
                .onFailure { err ->
                    mutableLinkedAppsSheet.update { latest ->
                        if (latest == null || latest.postId != cur.postId) latest
                        else latest.copy(loading = false, error = err.message ?: HeikaLocale.t("搜索应用失败"))
                    }
                }
        }
    }

    fun toggleLinkedAppSelection(appId: String) {
        mutableLinkedAppsSheet.update { cur ->
            if (cur == null || cur.saving) return@update cur
            val next = if (appId in cur.selectedIds) cur.selectedIds - appId else cur.selectedIds + appId
            cur.copy(selectedIds = next)
        }
    }

    fun saveLinkedApps() {
        val cur = mutableLinkedAppsSheet.value ?: return
        if (cur.saving) return
        mutableLinkedAppsSheet.update { it?.copy(saving = true, error = null) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { appsRepository.updateLinkedApps(cur.postId, cur.selectedIds.toList()) }
                .onSuccess {
                    HeikaNoticeBus.show(HeikaLocale.t("已更新关联应用"), HeikaNoticeKind.SUCCESS)
                    mutableLinkedAppsSheet.value = null
                }
                .onFailure { err ->
                    mutableLinkedAppsSheet.update { latest ->
                        if (latest == null || latest.postId != cur.postId) latest
                        else latest.copy(saving = false, error = err.message ?: HeikaLocale.t("保存失败，请重试"))
                    }
                }
        }
    }

    fun dismissLinkedAppsSheet() {
        linkedAppsSearchJob?.cancel()
        mutableLinkedAppsSheet.value = null
    }
}
