package com.heika.nativeapp.feature.search

import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.GithubLiveSearchItem
import com.heika.nativeapp.data.HeikaAppItem
import com.heika.nativeapp.data.HeikaDirectHit
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.HeikaRankItem
import com.heika.nativeapp.data.HeikaSearchIntentItem
import com.heika.nativeapp.data.HeikaSearchTrending
import com.heika.nativeapp.data.HeikaSeriesCard
import com.heika.nativeapp.data.HeikaSuggestions
import com.heika.nativeapp.data.jsonObjects
import com.heika.nativeapp.ui.NativePreferences
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

data class SearchPerson(val id: String, val name: String, val bio: String, val avatar: String?)
data class SearchTopic(
    val id: String,
    val name: String,
    val postCount: Int,
    val participantCount: Int,
) {
    // Both values come from get_topic_stats; no client-generated or placeholder trends are shown.
    val activity: Int get() = postCount + participantCount
}

/** 合集搜索结果：点进去走合集详情，不复制章节内容。 */
data class SearchSeriesHit(
    val id: String,
    val title: String,
    val excerpt: String,
    val cover: String?,
    val kindLabel: String,
    val author: String,
    val authorAvatar: String?,
    val chapters: Int,
    val bookmarks: Int,
    val updatedAt: String,
)

data class SearchState(
    val query: String = "",
    val submittedQuery: String = "",
    val scope: String = "all",
    val kind: String = "all",
    val sort: String = "relevance",
    val posts: List<HeikaPost> = emptyList(),
    val videos: List<HeikaPost> = emptyList(),
    val aiPosts: List<HeikaPost> = emptyList(),
    val series: List<SearchSeriesHit> = emptyList(),
    val people: List<SearchPerson> = emptyList(),
    val apps: List<HeikaAppItem> = emptyList(),
    val githubApps: List<GithubLiveSearchItem> = emptyList(),
    val githubAppsLoading: Boolean = false,
    val topics: List<SearchTopic> = emptyList(),
    val hotTopics: List<SearchTopic> = emptyList(),
    val recentSearches: List<String> = emptyList(),
    val suggestions: List<String> = emptyList(),
    val completions: List<String> = emptyList(),
    val directHits: List<HeikaDirectHit> = emptyList(),
    val intents: List<HeikaSearchIntentItem> = emptyList(),
    val correction: String? = null,
    val suggestLoading: Boolean = false,
    val counts: Map<String, Int> = emptyMap(),
    val loading: Boolean = false,
    val loadingMore: Boolean = false,
    val loadingHotTopics: Boolean = false,
    val trending: HeikaSearchTrending? = null,
    val hotWorks: List<HeikaRankItem> = emptyList(),
    val hotSeries: List<HeikaSeriesCard> = emptyList(),
    val aiPicks: List<HeikaRankItem> = emptyList(),
    val homeLoading: Boolean = true,
    val hasMore: Boolean = false,
    val page: Int = 1,
    val error: String? = null,
    val hotTopicsError: String? = null,
    val searchAds: List<com.heika.nativeapp.data.HeikaAdItem> = emptyList(),
)

@HiltViewModel
class SearchViewModel @Inject constructor(
    private val repository: HeikaRepository,
    private val appsRepository: AppsRepository,
    private val preferences: NativePreferences,
) : ViewModel() {
    private val mutableState = MutableStateFlow(SearchState())
    val state = mutableState.asStateFlow()
    private var searchJob: Job? = null
    private var hotTopicsJob: Job? = null
    private var homeJob: Job? = null
    private var suggestJob: Job? = null
    private var generation = 0
    private var suggestGeneration = 0
    private val suggestCache = LinkedHashMap<String, HeikaSuggestions>(32, 0.75f, true)

    init {
        viewModelScope.launch(HeikaCoroutineGuard) {
            preferences.searchHistory.collect { history -> mutableState.update { it.copy(recentSearches = history) } }
        }
        loadSearchHome()
        viewModelScope.launch(HeikaCoroutineGuard) {
            val ads = repository.fetchAds(listOf("search.feed"))
            if (ads.isNotEmpty()) mutableState.update { it.copy(searchAds = ads) }
        }
        // 从任意场景（首页、发现、AI 中心、合集、应用中心、话题页）带范围/关键词进入时自动消费。
        SearchIntent.consumeRequest()?.let { req ->
            val mappedKind = when (req.scope) {
                "ai" -> "ai"
                "videos" -> "videos"
                "series" -> "series"
                "apps" -> "apps"
                "people" -> "people"
                "topics" -> "topics"
                "featured" -> "content"
                else -> "all"
            }
            mutableState.update { it.copy(scope = req.scope, kind = mappedKind, query = req.term) }
            if (req.term.isNotBlank()) search()
        }
    }

    fun setQuery(value: String) {
        val query = value.take(60)
        if (query == mutableState.value.query) return
        generation++
        searchJob?.cancel()
        val localIntents = matchLocalIntents(query)
        mutableState.update {
            it.copy(
                query = query,
                submittedQuery = "",
                posts = emptyList(), videos = emptyList(), aiPosts = emptyList(), series = emptyList(), people = emptyList(), topics = emptyList(),
                apps = emptyList(), githubApps = emptyList(), githubAppsLoading = false,
                counts = emptyMap(), suggestions = emptyList(), completions = emptyList(), directHits = emptyList(),
                intents = localIntents, correction = null,
                loading = false, loadingMore = false, hasMore = false, error = null,
            )
        }
        requestSuggestions(query)
    }

    /** 输入即响应：本地意图 0ms 呈现，服务端 Orama 联想 130ms 防抖 + LRU 缓存秒出。 */
    private fun requestSuggestions(raw: String) {
        val query = raw.trim()
        val scope = mutableState.value.scope
        suggestJob?.cancel()
        if (query.isEmpty()) {
            mutableState.update {
                it.copy(suggestions = emptyList(), completions = emptyList(), directHits = emptyList(), intents = emptyList(), correction = null, suggestLoading = false)
            }
            return
        }
        val cacheKey = "$scope::${query.lowercase()}"
        val cached = suggestCache[cacheKey]
        val localIntents = matchLocalIntents(query)
        if (cached != null) {
            mutableState.update {
                it.copy(
                    suggestions = cached.items.take(8),
                    completions = cached.completions.take(6),
                    directHits = cached.directHits.take(6),
                    intents = mergeIntents(localIntents, cached.intents),
                    correction = cached.corrected,
                    suggestLoading = false,
                )
            }
            return
        }
        val ticket = ++suggestGeneration
        mutableState.update { it.copy(suggestLoading = true) }
        suggestJob = viewModelScope.launch(HeikaCoroutineGuard) {
            delay(130)
            runCatching { repository.searchSuggest(query, scope) }
                .onSuccess { result ->
                    if (suggestCache.size > 40) {
                        val oldest = suggestCache.entries.firstOrNull()?.key
                        if (oldest != null) suggestCache.remove(oldest)
                    }
                    suggestCache[cacheKey] = result
                    if (ticket != suggestGeneration || mutableState.value.query.trim() != query) return@onSuccess
                    mutableState.update {
                        it.copy(
                            suggestions = result.items.take(8),
                            completions = result.completions.take(6),
                            directHits = result.directHits.take(6),
                            intents = mergeIntents(localIntents, result.intents),
                            correction = result.corrected,
                            suggestLoading = false,
                        )
                    }
                }
                .onFailure {
                    if (ticket == suggestGeneration) {
                        mutableState.update { it.copy(suggestLoading = false) }
                    }
                }
        }
    }

    private fun mergeIntents(local: List<HeikaSearchIntentItem>, remote: List<HeikaSearchIntentItem>): List<HeikaSearchIntentItem> {
        val seen = HashSet<String>()
        return (local + remote).filter { seen.add("${it.type}:${it.value}") }.take(3)
    }

    private fun matchLocalIntents(raw: String): List<HeikaSearchIntentItem> {
        val trimmed = raw.trim()
        if (trimmed.length < 2) return emptyList()
        val list = mutableListOf<HeikaSearchIntentItem>()
        val upper = trimmed.uppercase()
        if (upper.length == 8 && upper.all { it in '0'..'9' || it in 'A'..'Z' }) {
            list += HeikaSearchIntentItem("user_code", upper, HeikaLocale.t("直达用户编号 · $upper"), HeikaLocale.t("用户主页"))
        }
        val ql = trimmed.lowercase()
        val shortcuts = listOf(
            Triple("appearance", HeikaLocale.t("外观与深浅模式"), listOf(HeikaLocale.t("深色"), HeikaLocale.t("浅色"), HeikaLocale.t("暗黑"), HeikaLocale.t("夜间"), HeikaLocale.t("外观"), HeikaLocale.t("主题"), HeikaLocale.t("字体"), "dark", "light")),
            Triple("motion", HeikaLocale.t("动效与液态玻璃"), listOf(HeikaLocale.t("液态玻璃"), HeikaLocale.t("玻璃"), HeikaLocale.t("模糊"), HeikaLocale.t("动效"), HeikaLocale.t("动画"), HeikaLocale.t("性能"), "glass", "blur")),
            Triple("notifications", HeikaLocale.t("通知与消息提醒"), listOf(HeikaLocale.t("通知"), HeikaLocale.t("提醒"), HeikaLocale.t("推送"), HeikaLocale.t("免打扰"), HeikaLocale.t("声音"))),
            Triple("privacy", HeikaLocale.t("隐私与安全设置"), listOf(HeikaLocale.t("隐私"), HeikaLocale.t("安全"), HeikaLocale.t("拉黑"), HeikaLocale.t("屏蔽"), HeikaLocale.t("密码"), HeikaLocale.t("设备"))),
            Triple("storage", HeikaLocale.t("缓存与存储空间"), listOf(HeikaLocale.t("缓存"), HeikaLocale.t("清理"), HeikaLocale.t("存储"), HeikaLocale.t("空间"), HeikaLocale.t("离线"), HeikaLocale.t("预加载"))),
            Triple("about", HeikaLocale.t("关于黑卡与版本更新"), listOf(HeikaLocale.t("关于"), HeikaLocale.t("版本"), HeikaLocale.t("更新"), HeikaLocale.t("日志"), HeikaLocale.t("检查更新"))),
            Triple("feedback", HeikaLocale.t("意见反馈与客服"), listOf(HeikaLocale.t("反馈"), HeikaLocale.t("客服"), HeikaLocale.t("建议"), HeikaLocale.t("报错"))),
        )
        for ((section, label, keywords) in shortcuts) {
            if (keywords.any { ql == it || it.contains(ql) || ql.contains(it) }) {
                list += HeikaSearchIntentItem("setting", label, label, HeikaLocale.t("设置"), section)
                if (list.size >= 3) break
            }
        }
        return list.take(3)
    }

    fun setKind(value: String) {
        if (value !in SEARCH_KINDS || value == mutableState.value.kind) return
        mutableState.update { it.copy(kind = value) }
        if (mutableState.value.submittedQuery.isNotBlank()) search()
    }

    fun setSort(value: String) {
        if (value !in SORTS || value == mutableState.value.sort) return
        mutableState.update { it.copy(sort = value) }
        if (mutableState.value.submittedQuery.isNotBlank()) search()
    }

    fun submitRecentSearch(term: String) {
        setQuery(term)
        search()
    }

    fun submitTopicSearch(term: String) {
        mutableState.update { it.copy(kind = "topics") }
        setQuery(term)
        search()
    }

    fun deleteRecentSearch(term: String) {
        viewModelScope.launch(HeikaCoroutineGuard) { preferences.removeRecentSearch(term) }
    }

    fun clearRecentSearches() {
        viewModelScope.launch(HeikaCoroutineGuard) { preferences.clearRecentSearches() }
    }

    /** 搜索首页：热搜、热门作品、热门合集、话题、AI 资源并发加载，单块失败不影响其他区块。 */
    fun loadSearchHome() {
        homeJob?.cancel()
        mutableState.update { it.copy(homeLoading = true) }
        homeJob = viewModelScope.launch(HeikaCoroutineGuard) {
            coroutineScope {
                val trendingJob = async { runCatching { repository.searchTrending() }.getOrNull() }
                val rankingsJob = async { runCatching { repository.rankings("global,ai") }.getOrDefault(emptyMap()) }
                val seriesJob = async { runCatching { repository.seriesDiscover(limit = 6) }.getOrNull() }
                val topicsJob = async { runCatching { repository.searchTopics(featured = true) }.getOrNull() }
                val trending = trendingJob.await()
                val rankings = rankingsJob.await()
                var series = seriesJob.await()?.all.orEmpty()
                if (series.isEmpty()) series = seriesJob.await()?.featured.orEmpty()
                val topics = topicsJob.await()?.toTopicList()
                mutableState.update { state ->
                    state.copy(
                        trending = trending ?: state.trending,
                        hotWorks = rankings["global"].orEmpty().filter { it.type == "post" }.take(5),
                        aiPicks = rankings["ai"].orEmpty().filter { it.type == "post" }.take(4),
                        hotSeries = series.take(4),
                        hotTopics = topics ?: state.hotTopics,
                        loadingHotTopics = false,
                        homeLoading = false,
                    )
                }
            }
        }
    }

    fun loadHotTopics() {
        if (mutableState.value.loadingHotTopics) return
        hotTopicsJob?.cancel()
        mutableState.update { it.copy(loadingHotTopics = true, hotTopicsError = null) }
        hotTopicsJob = viewModelScope.launch(HeikaCoroutineGuard) {
            try {
                val topics = repository.searchTopics(featured = true).toTopicList()
                mutableState.update { it.copy(hotTopics = topics, loadingHotTopics = false) }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                mutableState.update { it.copy(loadingHotTopics = false, hotTopicsError = error.message ?: HeikaLocale.t("话题暂时无法加载")) }
            }
        }
    }

    fun search() {
        val current = mutableState.value
        val query = current.query.trim().take(60)
        if (query.isBlank()) return
        searchJob?.cancel()
        val ticket = ++generation
        val tab = tabOf(current.kind)
        val sort = current.sort
        val fetchGithub = current.kind == "apps" || current.kind == "all"
        mutableState.update {
            it.copy(
                submittedQuery = query, posts = emptyList(), aiPosts = emptyList(), series = emptyList(),
                people = emptyList(), topics = emptyList(), suggestions = emptyList(),
                githubApps = emptyList(), githubAppsLoading = fetchGithub,
                loading = true, loadingMore = false, hasMore = false, page = 1, error = null,
            )
        }
        searchJob = viewModelScope.launch(HeikaCoroutineGuard) {
            try {
                preferences.addRecentSearch(query)
                if (current.kind == "apps") {
                    coroutineScope {
                        val localDeferred = async { runCatching { appsRepository.searchUnified(query) }.getOrNull() }
                        val ghDeferred = async { runCatching { appsRepository.searchGithubLive(query) }.getOrNull() }
                        val appRes = localDeferred.await()
                        if (ticket != generation) return@coroutineScope
                        val localApps = appRes?.apps.orEmpty()
                        mutableState.update { st ->
                            st.copy(
                                apps = localApps,
                                counts = st.counts + ("apps" to localApps.size),
                                loading = false,
                                hasMore = false,
                            )
                        }
                        val ghRes = ghDeferred.await()
                        if (ticket == generation) {
                            val ghItems = ghRes?.items.orEmpty()
                            mutableState.update { st ->
                                st.copy(
                                    githubApps = ghItems,
                                    githubAppsLoading = false,
                                    counts = st.counts + ("apps" to (st.apps.size + ghItems.size)),
                                )
                            }
                        }
                    }
                } else {
                    coroutineScope {
                        val appsDeferred = async { runCatching { appsRepository.searchUnified(query) }.getOrNull() }
                        val ghDeferred = if (fetchGithub) {
                            async { runCatching { appsRepository.searchGithubLive(query) }.getOrNull() }
                        } else null
                        val payload = repository.searchUnified(query, tab, sort, 1, 12, current.scope)
                        if (ticket != generation) return@coroutineScope
                        apply(payload, append = false)
                        val appRes = appsDeferred.await()
                        if (appRes != null && ticket == generation) {
                            mutableState.update { st ->
                                st.copy(
                                    apps = appRes.apps,
                                    counts = st.counts + ("apps" to appRes.apps.size),
                                )
                            }
                        }
                        if (ghDeferred != null) {
                            val ghRes = ghDeferred.await()
                            if (ticket == generation) {
                                val ghItems = ghRes?.items.orEmpty()
                                mutableState.update { st ->
                                    st.copy(
                                        githubApps = ghItems,
                                        githubAppsLoading = false,
                                        counts = st.counts + ("apps" to (st.apps.size + ghItems.size)),
                                    )
                                }
                            }
                        }
                    }
                }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                if (ticket == generation) mutableState.update { it.copy(loading = false, loadingMore = false, githubAppsLoading = false, error = error.message ?: HeikaLocale.t("搜索失败，请重试")) }
            }
        }
    }

    fun loadMore() {
        val current = mutableState.value
        if (current.loading || current.loadingMore || !current.hasMore || current.submittedQuery.isBlank()) return
        val ticket = generation
        val tab = tabOf(current.kind)
        val sort = current.sort
        val nextPage = current.page + 1
        mutableState.update { it.copy(loadingMore = true, error = null) }
        searchJob = viewModelScope.launch(HeikaCoroutineGuard) {
            try {
                val payload = repository.searchUnified(current.submittedQuery, tab, sort, nextPage, 12)
                if (ticket != generation) return@launch
                apply(payload, append = true)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                if (ticket == generation) mutableState.update { it.copy(loadingMore = false, error = error.message ?: HeikaLocale.t("加载更多失败")) }
            }
        }
    }

    /** 服务端已按分类与排序返回结果，这里只做结构与去重合并。 */
    private fun apply(payload: JSONObject, append: Boolean) {
        val items = payload.optJSONArray("items").jsonObjects()
        val hitPosts = items.filter { it.optString("type") == "post" }.map { row -> row to postOf(row) }
        val hitVideos = payload.optJSONArray("videos").jsonObjects().map(::postOf)
        val hitSeries = items.filter { it.optString("type") == "series" }.map(::seriesOf)
        val people = payload.optJSONArray("people").jsonObjects().map(::personOf)
        val topics = payload.optJSONArray("topics").toTopicList()
        val counts = payload.optJSONObject("counts")
        val page = payload.optInt("page", 1)
        val correction = payload.optString("correction").takeIf { it.isNotBlank() && it != "null" }
            ?: payload.optString("didYouMean").takeIf { it.isNotBlank() && it != "null" }
        val compArray = payload.optJSONArray("completions")
        val completions = (0 until (compArray?.length() ?: 0)).mapNotNull { idx ->
            compArray?.optString(idx)?.trim()?.takeIf { it.isNotBlank() }
        }
        mutableState.update { state ->
            val community = hitPosts.filter { (raw, post) -> post.channel != "ai" && !raw.optBoolean("isVideo") }.map { it.second }
            val ai = hitPosts.filter { (_, post) -> post.channel == "ai" }.map { it.second }
            val pagedVideos = hitPosts.filter { (raw, _) -> raw.optBoolean("isVideo") }.map { it.second }
            val resolvedVideos = if (state.kind == "videos" && pagedVideos.isNotEmpty()) pagedVideos else hitVideos
            state.copy(
                posts = if (append) state.posts + community else community,
                videos = if (append) state.videos + resolvedVideos else resolvedVideos,
                aiPosts = if (append) state.aiPosts + ai else ai,
                series = if (append) state.series + hitSeries else hitSeries,
                people = people,
                topics = topics,
                correction = correction,
                completions = if (completions.isNotEmpty()) completions else state.completions,
                counts = buildMap {
                    listOf("apps", "featured", "videos", "ai", "series", "people", "topics", "all").forEach { key ->
                        counts?.optInt(key)?.let { put(key, it) }
                    }
                },
                loading = false,
                loadingMore = false,
                hasMore = payload.optBoolean("hasMore"),
                page = page,
            )
        }
    }

    private fun postOf(row: JSONObject): HeikaPost = HeikaPost.from(JSONObject().apply {
        put("id", row.optString("id"))
        put("clientId", row.optInt("clientId"))
        put("title", row.optString("title"))
        put("body", row.optString("excerpt"))
        put("channel", row.optString("channel", "community"))
        put("tag", row.optString("tag"))
        put("contentType", row.optString("contentType"))
        put("author", row.optJSONObject("author")?.optString("name").orEmpty().ifBlank { "黑卡作者" })
        put("image", row.optString("cover"))
        put("createdAt", row.optString("createdAt"))
        put("likeCount", row.optInt("likes"))
    })

    private fun seriesOf(row: JSONObject): SearchSeriesHit = SearchSeriesHit(
        id = row.optString("id"),
        title = row.optString("title"),
        excerpt = row.optString("excerpt"),
        cover = row.optString("cover").takeIf(String::isNotBlank),
        kindLabel = when (row.optString("kind")) {
            "tutorial" -> HeikaLocale.t("教程")
            "resource" -> HeikaLocale.t("资源")
            else -> HeikaLocale.t("连载")
        },
        author = row.optJSONObject("author")?.optString("name").orEmpty().ifBlank { "黑卡作者" },
        authorAvatar = row.optJSONObject("author")?.optString("avatar")?.takeIf { it.isNotBlank() },
        chapters = row.optInt("chapters"),
        bookmarks = row.optInt("bookmarks"),
        updatedAt = row.optString("updatedAt"),
    )

    private fun personOf(row: JSONObject) = SearchPerson(
        id = row.optString("id"),
        name = row.optString("nickname").ifBlank { "探索者" },
        bio = row.optString("bio"),
        avatar = row.optString("avatar").takeIf(String::isNotBlank),
    )

    private fun JSONArray.toTopicList(): List<SearchTopic> = jsonObjects().map { row ->
        SearchTopic(
            id = row.optString("id"),
            name = row.optString("name"),
            postCount = row.optInt("count"),
            participantCount = 0,
        )
    }.filter { it.name.isNotBlank() }

    private fun tabOf(kind: String) = when (kind) {
        "content" -> "featured"
        "videos", "series", "people", "topics", "ai", "apps" -> kind
        else -> "all"
    }

    private companion object {
        val SEARCH_KINDS = setOf("all", "apps", "content", "videos", "ai", "series", "people", "topics")
        val SORTS = setOf("relevance", "hot", "latest", "bookmarks", "likes")
    }
}
