package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.AppCategory
import com.heika.nativeapp.data.AppCollectionItem
import com.heika.nativeapp.data.AppSearchFacets
import com.heika.nativeapp.data.AppSuggestResult
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.GithubConnectionPublic
import com.heika.nativeapp.data.GithubLiveSearchItem
import com.heika.nativeapp.data.GithubLiveSearchResult
import com.heika.nativeapp.data.GithubSearchQuotaInfo
import com.heika.nativeapp.data.HeikaAppItem
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AppsDiscoverState(
    val loading: Boolean = true,
    val loadingMore: Boolean = false,
    val page: Int = 1,
    val query: String = "",
    val appliedQuery: String = "",
    val searchFocused: Boolean = false,
    val category: String = "all",
    val pricing: String = "all",
    val openSource: Boolean = false,
    val platforms: Set<String> = emptySet(),
    val channels: Set<String> = emptySet(),
    val sort: String = "latest",
    val viewMode: String = "list",
    val curatedCollapsed: Boolean = false,
    val categories: List<AppCategory> = emptyList(),
    val items: List<HeikaAppItem> = emptyList(),
    val curatedPool: List<HeikaAppItem> = emptyList(),
    val total: Int = 0,
    val unfilteredQueryTotal: Int = 0,
    val facets: AppSearchFacets = AppSearchFacets(),
    val didYouMean: String? = null,
    val suggest: AppSuggestResult = AppSuggestResult(),
    val recentSearches: List<String> = emptyList(),
    val savedPresets: List<SavedFilterPreset> = emptyList(),
    val notice: String? = null,
    val compareItems: List<HeikaAppItem> = emptyList(),
    val compareOpen: Boolean = false,
    val filterSheetOpen: Boolean = false,
    val collectionsOpen: Boolean = false,
    val bookmarkTargetApp: HeikaAppItem? = null,
    val collections: List<AppCollectionItem> = emptyList(),
    val collectionsBusy: Boolean = false,
    val acquiredSlugs: Set<String> = emptySet(),
    val githubLoading: Boolean = false,
    val githubItems: List<GithubLiveSearchItem> = emptyList(),
    val githubQuota: GithubSearchQuotaInfo? = null,
    val githubConnection: GithubConnectionPublic? = null,
    val githubError: String? = null,
    val githubErrorCode: String? = null,
    val githubAuthBusy: Boolean = false,
    val error: String? = null,
) {
    val activeFilterCount: Int
        get() = (if (category != "all") 1 else 0) +
            platforms.size +
            channels.size +
            (if (pricing != "all") 1 else 0) +
            (if (openSource) 1 else 0)

    val hasMore: Boolean
        get() = items.size < total
}

@HiltViewModel
class AppsDiscoverViewModel @Inject constructor(
    private val repo: AppsRepository,
    private val local: AppsLocalState,
) : ViewModel() {
    private val _state = MutableStateFlow(AppsDiscoverState())
    val state: StateFlow<AppsDiscoverState> = _state.asStateFlow()

    private var loadJob: Job? = null
    private var suggestJob: Job? = null
    private var githubJob: Job? = null

    companion object {
        private const val GH_CACHE_TTL_MS = 5 * 60_000L
        private val ghSearchCache = LinkedHashMap<String, Pair<Long, GithubLiveSearchResult>>()
    }

    fun initParams(query: String, category: String, sort: String, openSource: Boolean, channel: String) {
        val cleanQ = query.trim()
        val effectiveSort = sort.ifBlank { if (cleanQ.isNotBlank()) "relevance" else "latest" }
        _state.update {
            it.copy(
                query = cleanQ,
                appliedQuery = cleanQ,
                category = category.ifBlank { "all" },
                sort = effectiveSort,
                openSource = openSource,
                channels = if (channel.isNotBlank()) setOf(channel) else emptySet(),
                acquiredSlugs = local.acquiredSlugs(),
                recentSearches = local.recentSearches(),
                savedPresets = local.savedFilterPresets(),
            )
        }
        load()
        loadSuggest(cleanQ, immediate = true)
        loadGithubLive(cleanQ, forceFresh = false)
    }

    fun refreshLocal() {
        _state.update {
            it.copy(
                acquiredSlugs = local.acquiredSlugs(),
                recentSearches = local.recentSearches(),
                savedPresets = local.savedFilterPresets(),
            )
        }
    }

    fun setSearchFocused(focused: Boolean) {
        _state.update { it.copy(searchFocused = focused) }
        if (focused) {
            loadSuggest(_state.value.query, immediate = _state.value.query.isBlank())
        }
    }

    fun updateQuery(q: String) {
        _state.update { it.copy(query = q) }
        loadSuggest(q, immediate = q.isBlank())
    }

    fun submitSearch(overrideQuery: String? = null) {
        val q = (overrideQuery ?: _state.value.query).trim()
        if (q.isNotBlank()) local.addRecentSearch(q)
        _state.update {
            val nextSort = if (q.isNotBlank()) "relevance" else if (it.sort == "relevance") "latest" else it.sort
            it.copy(
                query = q,
                appliedQuery = q,
                sort = nextSort,
                searchFocused = false,
                recentSearches = local.recentSearches(),
            )
        }
        load()
        loadGithubLive(q, forceFresh = false)
    }

    fun clearQuery() {
        _state.update {
            it.copy(
                query = "",
                appliedQuery = "",
                sort = if (it.sort == "relevance") "latest" else it.sort,
            )
        }
        load()
        loadSuggest("", immediate = true)
        loadGithubLive("", forceFresh = false)
    }

    fun removeRecentSearch(word: String) {
        local.removeRecentSearch(word)
        _state.update { it.copy(recentSearches = local.recentSearches()) }
    }

    fun clearRecentSearches() {
        local.clearRecentSearches()
        _state.update { it.copy(recentSearches = emptyList()) }
    }

    fun selectCategory(slug: String) {
        _state.update { it.copy(category = slug, searchFocused = false) }
        load()
    }

    fun selectSort(sort: String) {
        _state.update { it.copy(sort = sort) }
        load()
    }

    fun selectPricing(pricing: String) {
        _state.update { it.copy(pricing = pricing) }
        load()
    }

    fun toggleFreeOnly() {
        _state.update { it.copy(pricing = if (it.pricing == "free") "all" else "free") }
        load()
    }

    fun toggleOpenSource() {
        _state.update { it.copy(openSource = !it.openSource) }
        load()
    }

    fun togglePlatform(platform: String) {
        _state.update {
            val next = if (platform in it.platforms) it.platforms - platform else it.platforms + platform
            it.copy(platforms = next)
        }
        load()
    }

    fun toggleChannel(channel: String) {
        _state.update {
            val next = if (channel in it.channels) it.channels - channel else it.channels + channel
            it.copy(channels = next)
        }
        load()
    }

    fun clearFiltersOnly() {
        _state.update {
            it.copy(
                category = "all",
                pricing = "all",
                openSource = false,
                platforms = emptySet(),
                channels = emptySet(),
            )
        }
        load()
    }

    fun resetFilters() {
        _state.update {
            it.copy(
                query = "",
                appliedQuery = "",
                category = "all",
                pricing = "all",
                openSource = false,
                platforms = emptySet(),
                channels = emptySet(),
                sort = "latest",
                searchFocused = false,
            )
        }
        load()
    }

    fun saveCurrentPreset() {
        val s = _state.value
        if (s.activeFilterCount == 0) return
        val parts = mutableListOf<String>()
        if (s.openSource) parts += "开源"
        when (s.pricing) {
            "free" -> parts += "免费"
            "freemium" -> parts += "增值"
            "paid" -> parts += "付费"
        }
        if (s.category != "all") {
            parts += s.categories.firstOrNull { it.slug == s.category }?.name ?: s.category
        }
        if (s.platforms.isNotEmpty()) {
            parts += s.platforms.take(2).joinToString("/") { it.replaceFirstChar(Char::uppercase) }
        }
        if (s.channels.isNotEmpty()) {
            val chLabel = when (s.channels.first()) {
                "web_app" -> HeikaLocale.t("即开即用")
                "heika_hosted" -> HeikaLocale.t("黑卡托管")
                "github" -> "GitHub"
                "wechat_miniprogram" -> HeikaLocale.t("小程序")
                "agent_platform" -> "Agent"
                else -> s.channels.first()
            }
            parts += chLabel
        }
        val label = parts.take(2).joinToString(" · ").ifBlank { HeikaLocale.t("常用筛选") }
        val id = "${s.category}|${s.pricing}|${if (s.openSource) 1 else 0}|${s.platforms.sorted().joinToString(",")}|${s.channels.sorted().joinToString(",")}"
        val next = local.saveFilterPreset(
            SavedFilterPreset(
                id = id,
                label = label,
                category = s.category,
                pricing = s.pricing,
                openSource = s.openSource,
                platforms = s.platforms,
                channels = s.channels,
            ),
        )
        _state.update { it.copy(savedPresets = next, notice = HeikaLocale.t("已保存常用筛选「$label」")) }
    }

    fun applyPreset(preset: SavedFilterPreset) {
        _state.update {
            it.copy(
                category = preset.category,
                pricing = preset.pricing,
                openSource = preset.openSource,
                platforms = preset.platforms,
                channels = preset.channels,
            )
        }
        load()
    }

    fun deletePreset(id: String) {
        val next = local.deleteFilterPreset(id)
        _state.update { it.copy(savedPresets = next) }
    }

    fun clearNotice() = _state.update { it.copy(notice = null) }

    fun setViewMode(mode: String) = _state.update { it.copy(viewMode = mode) }
    fun toggleCuratedCollapsed() = _state.update { it.copy(curatedCollapsed = !it.curatedCollapsed) }
    fun setFilterSheetOpen(open: Boolean) = _state.update { it.copy(filterSheetOpen = open, searchFocused = false) }
    fun setCompareOpen(open: Boolean) = _state.update { it.copy(compareOpen = open) }

    fun toggleCompare(app: HeikaAppItem) {
        _state.update { current ->
            val exists = current.compareItems.any { it.id == app.id }
            val next = if (exists) {
                current.compareItems.filterNot { it.id == app.id }
            } else {
                (current.compareItems + app).take(3)
            }
            val msg = if (!exists && current.compareItems.size >= 3) "最多同时对比 3 款应用" else null
            current.copy(compareItems = next, notice = msg ?: current.notice)
        }
    }

    fun clearCompare() = _state.update { it.copy(compareItems = emptyList(), compareOpen = false) }

    private fun loadSuggest(q: String, immediate: Boolean = false) {
        suggestJob?.cancel()
        suggestJob = viewModelScope.launch(HeikaCoroutineGuard) {
            if (!immediate) delay(160)
            runCatching { repo.suggest(q) }.onSuccess { res ->
                _state.update { it.copy(suggest = res) }
            }
        }
    }

    private var loadMoreJob: Job? = null

    fun load() {
        val snap = _state.value
        loadJob?.cancel()
        loadMoreJob?.cancel()
        val cacheKey = if (snap.appliedQuery.isBlank() && snap.platforms.isEmpty() && snap.channels.isEmpty()) {
            "discover_${snap.category}_${snap.pricing}_${if (snap.openSource) 1 else 0}_${snap.sort}"
        } else {
            null
        }
        loadJob = viewModelScope.launch(HeikaCoroutineGuard) {
            val cached = if (cacheKey != null) {
                kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                    local.readCachedJson(cacheKey)?.let(repo::parseAppsHomeJson)
                }
            } else {
                null
            }
            val hasCachedItems = cached != null && cached.items.isNotEmpty()
            if (hasCachedItems && cached != null) {
                _state.update {
                    it.copy(
                        loading = false,
                        loadingMore = false,
                        page = 1,
                        categories = if (cached.categories.isNotEmpty()) cached.categories else it.categories,
                        items = cached.items,
                        total = cached.total,
                        unfilteredQueryTotal = cached.unfilteredQueryTotal,
                        facets = cached.facets,
                        didYouMean = cached.didYouMean,
                        error = null,
                    )
                }
            } else {
                _state.update { it.copy(loading = true, loadingMore = false, page = 1, error = null) }
            }

            runCatching {
                repo.list(
                    view = "discover",
                    query = snap.appliedQuery.trim(),
                    category = if (snap.category == "all") "" else snap.category,
                    pricing = if (snap.pricing == "all") "" else snap.pricing,
                    openSource = snap.openSource,
                    platforms = snap.platforms.toList(),
                    channels = snap.channels.toList(),
                    sort = snap.sort,
                    page = 1,
                    onRawJson = if (cacheKey != null) { raw -> local.writeCachedJson(cacheKey, raw) } else null,
                )
            }.onSuccess { res ->
                _state.update {
                    it.copy(
                        loading = false,
                        loadingMore = false,
                        page = 1,
                        categories = if (res.categories.isNotEmpty()) res.categories else it.categories,
                        items = res.items,
                        total = res.total,
                        unfilteredQueryTotal = res.unfilteredQueryTotal,
                        facets = res.facets,
                        didYouMean = res.didYouMean,
                        error = null,
                    )
                }
            }.onFailure { err ->
                if (!hasCachedItems) {
                    _state.update { it.copy(loading = false, loadingMore = false, error = err.message ?: HeikaLocale.t("加载失败")) }
                }
            }
        }
    }

    /** 滑动触底 / 蜂窝拖拽自动加载下一页，无需手动点击。 */
    fun loadMore() {
        val snap = _state.value
        if (snap.loading || snap.loadingMore || !snap.hasMore) return
        val nextPage = snap.page + 1
        loadMoreJob?.cancel()
        loadMoreJob = viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(loadingMore = true) }
            runCatching {
                repo.list(
                    view = "discover",
                    query = snap.appliedQuery.trim(),
                    category = if (snap.category == "all") "" else snap.category,
                    pricing = if (snap.pricing == "all") "" else snap.pricing,
                    openSource = snap.openSource,
                    platforms = snap.platforms.toList(),
                    channels = snap.channels.toList(),
                    sort = snap.sort,
                    page = nextPage,
                )
            }.onSuccess { res ->
                _state.update { cur ->
                    val existingIds = cur.items.asSequence().map { it.id }.toHashSet()
                    val merged = cur.items + res.items.filter { it.id !in existingIds }
                    cur.copy(
                        loadingMore = false,
                        page = nextPage,
                        items = merged,
                        total = if (res.total > 0) res.total else cur.total,
                    )
                }
            }.onFailure {
                _state.update { it.copy(loadingMore = false) }
            }
        }
    }

    fun openCollections(targetApp: HeikaAppItem? = null) {
        _state.update { it.copy(collectionsOpen = true, bookmarkTargetApp = targetApp) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.collections() }.onSuccess { list ->
                _state.update { it.copy(collections = list) }
            }
        }
    }

    fun closeCollections() = _state.update { it.copy(collectionsOpen = false, bookmarkTargetApp = null) }

    fun createCollection(title: String) {
        val targetSlug = _state.value.bookmarkTargetApp?.slug
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(collectionsBusy = true) }
            runCatching { repo.createCollection(title, appSlug = targetSlug) }
                .onSuccess { list -> _state.update { it.copy(collections = list, collectionsBusy = false) } }
                .onFailure { _state.update { it.copy(collectionsBusy = false) } }
        }
    }

    fun toggleCollectionApp(collectionId: String, slug: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(collectionsBusy = true) }
            runCatching { repo.toggleCollectionApp(collectionId, slug) }
                .onSuccess { list -> _state.update { it.copy(collections = list, collectionsBusy = false) } }
                .onFailure { _state.update { it.copy(collectionsBusy = false) } }
        }
    }

    fun deleteCollection(id: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(collectionsBusy = true) }
            runCatching { repo.deleteCollection(id) }
                .onSuccess { list -> _state.update { it.copy(collections = list, collectionsBusy = false) } }
                .onFailure { _state.update { it.copy(collectionsBusy = false) } }
        }
    }

    fun loadGithubLive(query: String, forceFresh: Boolean = false) {
        val clean = query.trim()
        githubJob?.cancel()
        if (clean.isEmpty()) {
            _state.update {
                it.copy(
                    githubLoading = false,
                    githubItems = emptyList(),
                    githubError = null,
                    githubErrorCode = null,
                )
            }
            return
        }
        val key = clean.lowercase()
        if (!forceFresh) {
            val cached = synchronized(ghSearchCache) { ghSearchCache[key] }
            if (cached != null && System.currentTimeMillis() - cached.first < GH_CACHE_TTL_MS) {
                val res = cached.second
                _state.update {
                    it.copy(
                        githubLoading = false,
                        githubItems = res.items,
                        githubQuota = res.quota,
                        githubConnection = res.connection,
                        githubError = res.error,
                        githubErrorCode = res.errorCode,
                    )
                }
                return
            }
        }
        _state.update { it.copy(githubLoading = true, githubError = null, githubErrorCode = null) }
        githubJob = viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.searchGithubLive(clean) }
                .onSuccess { res ->
                    if (res.error == null) {
                        synchronized(ghSearchCache) {
                            ghSearchCache[key] = System.currentTimeMillis() to res
                            if (ghSearchCache.size > 30) {
                                ghSearchCache.keys.firstOrNull()?.let { ghSearchCache.remove(it) }
                            }
                        }
                    }
                    _state.update {
                        it.copy(
                            githubLoading = false,
                            githubItems = res.items,
                            githubQuota = res.quota ?: it.githubQuota,
                            githubConnection = res.connection ?: it.githubConnection,
                            githubError = res.error,
                            githubErrorCode = res.errorCode,
                        )
                    }
                }
                .onFailure { err ->
                    _state.update {
                        it.copy(
                            githubLoading = false,
                            githubError = err.message ?: HeikaLocale.t("GitHub 实时探索暂时不可用"),
                        )
                    }
                }
        }
    }

    fun refreshGithubLive() {
        val q = _state.value.appliedQuery.trim()
        if (q.isNotBlank()) loadGithubLive(q, forceFresh = true)
    }

    fun startGithubBind(onAuthorizeUrl: (String) -> Unit) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(githubAuthBusy = true) }
            runCatching { repo.githubStartAuth("/apps/discover") }
                .onSuccess { url ->
                    _state.update { it.copy(githubAuthBusy = false) }
                    onAuthorizeUrl(url)
                }
                .onFailure { err ->
                    _state.update {
                        it.copy(
                            githubAuthBusy = false,
                            notice = err.message ?: HeikaLocale.t("发起 GitHub 授权失败"),
                        )
                    }
                }
        }
    }
}
