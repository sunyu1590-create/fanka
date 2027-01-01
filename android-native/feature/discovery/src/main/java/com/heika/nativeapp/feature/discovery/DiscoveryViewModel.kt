package com.heika.nativeapp.feature.discovery

import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import androidx.lifecycle.ViewModel
import com.heika.nativeapp.auth.AuthRepository
import androidx.lifecycle.viewModelScope
import androidx.paging.PagingData
import androidx.paging.PagingSource
import androidx.paging.Pager
import androidx.paging.PagingConfig
import androidx.paging.PagingState
import androidx.paging.cachedIn
import com.heika.nativeapp.data.FeedFilter
import com.heika.nativeapp.data.FeedPageKey
import com.heika.nativeapp.data.AiResourceType
import com.heika.nativeapp.data.HeikaCategory
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.ui.NativePreferences
import dagger.hilt.android.lifecycle.HiltViewModel
import java.net.URLDecoder
import java.net.URLEncoder
import javax.inject.Inject
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.launch

data class DiscoveryUiState(
    val filter: FeedFilter = FeedFilter(),
    val communityCategories: List<HeikaCategory> = emptyList(),
    val aiCategories: List<HeikaCategory> = emptyList(),
    val communityTags: List<HeikaCategory> = emptyList(),
    val aiTags: List<HeikaCategory> = emptyList(),
    val catalogLoading: Boolean = true,
    val catalogError: String? = null,
)

@HiltViewModel
class DiscoveryViewModel @Inject constructor(
    private val repository: HeikaRepository,
    private val preferences: NativePreferences,
    auth: AuthRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(DiscoveryUiState())
    val state = mutableState.asStateFlow()
    val loggedIn = auth.session.map { it != null }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), false)
    /** 发现页「继续阅读」数据：本机最近翻开的内容快照，不上传、不参与推荐。 */
    val recentOpened = preferences.recentOpened.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())
    /** 当前筛选条件的服务端总数；接口未返回时为 null，界面只展示已加载数量。 */
    private val mutableFeedTotal = MutableStateFlow<Int?>(null)
    val feedTotal = mutableFeedTotal.asStateFlow()
    // 合集频道不接内容流接口：它有自己的分区聚合接口，切过去时保留上次的社区/AI 数据，
    // 切回来仍是原来的分页与滚动位置，不会重新拉一遍。
    private val mutableSeriesActive = MutableStateFlow(false)
    val seriesActive = mutableSeriesActive.asStateFlow()
    val feedLayout = preferences.feedLayout.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), "waterfall")
    private val filter = MutableStateFlow(FeedFilter())
    private var communityFilter = FeedFilter()
    // Start from published content; 推荐 remains an explicit featured-only filter.
    private var aiFilter = FeedFilter(channel = "ai", sort = "最新")

    @OptIn(ExperimentalCoroutinesApi::class)
    val posts = filter.flatMapLatest { current ->
        flow {
            mutableFeedTotal.value = null
            // 推荐上下文与首屏卡片流并行拉取，消除串行等待 /api/v1/library-state 的额外 1 RTT。
            coroutineScope {
                val recDeferred = if (current.channel == "community" && current.sort == "推荐") {
                    async {
                        runCatching { repository.recommendationContext() }
                            .getOrDefault(com.heika.nativeapp.data.RecommendationContext())
                    }
                } else null
                // 仅使用单一连续 Paging 流，不再先 emit 缓存快照再整包替换，
                // 避免 LazyVerticalStaggeredGrid 在网络返回瞬间全表重排造成滚动反弹。
                emitAll(Pager(
                    config = PagingConfig(pageSize = 24, initialLoadSize = 24, prefetchDistance = 8, enablePlaceholders = false),
                    pagingSourceFactory = {
                        NativeDiscoveryPagingSource(
                            repository = repository,
                            filter = current,
                            recommendationProvider = { recDeferred?.await() ?: com.heika.nativeapp.data.RecommendationContext() },
                        ) { total -> mutableFeedTotal.value = total }
                    },
                ).flow)
            }
        }
    }.cachedIn(viewModelScope)

    init {
        refreshCatalog()
    }

    fun selectChannel(channel: String) {
        if (channel == "series") {
            mutableSeriesActive.value = true
            return
        }
        if (channel !in setOf("community", "ai")) return
        mutableSeriesActive.value = false
        val current = filter.value
        rememberChannelFilter(current)
        val next = if (channel == "ai") aiFilter else communityFilter
        filter.value = next
        mutableState.update { it.copy(filter = next) }
    }

    fun selectCategory(category: HeikaCategory?) = updateFilter { it.copy(category = category) }
    fun selectTopic(topic: String?) = updateFilter { it.copy(topic = topic) }
    fun selectContentType(type: String?) = updateFilter { it.copy(contentType = type) }
    fun selectSort(sort: String) = updateFilter { it.copy(sort = sort) }
    fun setFeedLayout(layout: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            preferences.setFeedLayout(layout)
        }
    }

    fun refreshCatalog() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(catalogLoading = true, catalogError = null) }
            runCatching {
                val values = coroutineScope {
                    listOf(
                        async { repository.loadCategories("community", "category") },
                        async { repository.loadCategories("ai", "category") },
                        async { repository.loadCategories("community", "tag") },
                        async { repository.loadCategories("ai", "tag") },
                    ).awaitAll()
                }
                mutableState.update {
                    it.copy(
                        communityCategories = values[0], aiCategories = values[1],
                        communityTags = values[2], aiTags = values[3], catalogLoading = false,
                    )
                }
            }.onFailure { error ->
                mutableState.update { it.copy(catalogLoading = false, catalogError = error.message ?: HeikaLocale.t("筛选项目暂不可用")) }
            }
        }
    }

    private fun updateFilter(transform: (FeedFilter) -> FeedFilter) {
        filter.update { updated -> transform(updated) }
        rememberChannelFilter(filter.value)
        mutableState.update { it.copy(filter = filter.value) }
    }

    private fun rememberChannelFilter(value: FeedFilter) {
        if (value.channel == "ai") aiFilter = value else communityFilter = value
    }

}

internal class NativeDiscoveryPagingSource(
    private val repository: HeikaRepository,
    private val filter: FeedFilter,
    private val recommendation: com.heika.nativeapp.data.RecommendationContext = com.heika.nativeapp.data.RecommendationContext(),
    private val recommendationProvider: (suspend () -> com.heika.nativeapp.data.RecommendationContext)? = null,
    private val onTotal: (Int?) -> Unit = {},
) : PagingSource<String, HeikaPost>() {
    override suspend fun load(params: LoadParams<String>): LoadResult<String, HeikaPost> = try {
        if (filter.channel == "community") {
            val cursor = params.key?.let(::decodeCursor)
            val result = coroutineScope {
                val recDeferred = recommendationProvider?.let { provider -> async { provider() } }
                val basePage = repository.communityPage(filter, cursor ?: FeedPageKey(), recommendation)
                val rec = recDeferred?.await()
                if (rec != null && filter.sort == "推荐" && basePage.posts.isNotEmpty()) {
                    basePage.copy(posts = com.heika.nativeapp.data.RecommendationRanker.rank(basePage.posts, rec))
                } else {
                    basePage
                }
            }
            if (params.key == null) onTotal(result.total)
            val nextCreatedAt = result.nextCursorCreatedAt
            val nextPostId = result.nextCursorPostId
            val next = if (result.hasMore && nextCreatedAt != null && nextPostId != null) {
                encodeCursor(nextCreatedAt, nextPostId)
            } else null
            LoadResult.Page(data = result.posts, prevKey = null, nextKey = next)
        } else {
            val rawKey = params.key
            val cursor = if (rawKey != null && rawKey.contains('\n')) decodeCursor(rawKey) else rawKey?.let { k ->
                runCatching { URLDecoder.decode(k, Charsets.UTF_8.name()) }.getOrNull()?.takeIf { it.contains('\n') }?.let(::decodeCursor)
            }
            val page = if (cursor != null) 1 else (rawKey?.toIntOrNull() ?: 1)
            val result = repository.aiPage(filter, page, cursor)
            val nextCreatedAt = result.nextCursorCreatedAt
            val nextPostId = result.nextCursorPostId
            val nextKey = when {
                !result.hasMore -> null
                filter.sort == "最新" && nextCreatedAt != null && nextPostId != null -> encodeCursor(nextCreatedAt, nextPostId)
                else -> result.nextPage?.toString()
            }
            LoadResult.Page(data = result.posts, prevKey = null, nextKey = nextKey)
        }
    } catch (error: Exception) {
        LoadResult.Error(error)
    }

    override fun getRefreshKey(state: PagingState<String, HeikaPost>): String? = null

    private fun encodeCursor(createdAt: String, postId: String) =
        URLEncoder.encode("$createdAt\n$postId", Charsets.UTF_8.name())

    private fun decodeCursor(value: String): FeedPageKey? = runCatching {
        val parts = URLDecoder.decode(value, Charsets.UTF_8.name()).split('\n', limit = 2)
        FeedPageKey(cursorCreatedAt = parts[0], cursorPostId = parts[1])
    }.getOrNull()
}

data class AiResourceCatalogState(
    val items: List<AiResourceType> = emptyList(),
    val loading: Boolean = true,
    val error: String? = null,
)

@HiltViewModel
class AiResourceCatalogViewModel @Inject constructor(private val repository: HeikaRepository) : ViewModel() {
    private val mutableState = MutableStateFlow(AiResourceCatalogState())
    val state = mutableState.asStateFlow()

    init { load() }

    fun load() = viewModelScope.launch(HeikaCoroutineGuard) {
        mutableState.update { it.copy(loading = true, error = null) }
        runCatching { repository.loadAiResourceTypes() }
            .onSuccess { items -> mutableState.value = AiResourceCatalogState(items = items, loading = false) }
            .onFailure { error -> mutableState.update { it.copy(loading = false, error = error.message ?: HeikaLocale.t("AI 资源暂不可用")) } }
    }
}

@HiltViewModel
class AiResourceFeedViewModel @Inject constructor(
    private val repository: HeikaRepository,
    preferences: NativePreferences,
) : ViewModel() {
    private val mutableFilter = MutableStateFlow<FeedFilter?>(null)
    val filter = mutableFilter.asStateFlow()
    val feedLayout = preferences.feedLayout.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), "waterfall")
    @OptIn(ExperimentalCoroutinesApi::class)
    val posts = mutableFilter.flatMapLatest { current ->
        if (current == null) flow { emit(PagingData.empty<HeikaPost>()) }
        else flow {
            repository.cachedFeed(current).takeIf { it.isNotEmpty() }?.let { emit(PagingData.from(it)) }
            emitAll(Pager(
                config = PagingConfig(pageSize = 24, initialLoadSize = 24, prefetchDistance = 6, enablePlaceholders = false),
                pagingSourceFactory = { NativeDiscoveryPagingSource(repository, current, com.heika.nativeapp.data.RecommendationContext()) },
            ).flow)
        }
    }.cachedIn(viewModelScope)

    fun configure(type: String?) {
        if (type != null && type !in setOf("knowledge_article", "agent", "skill", "prompt", "ai_tool", "tutorial")) return
        val old = mutableFilter.value
        if (old == null) mutableFilter.value = FeedFilter(channel = "ai", sort = "最新", contentType = type)
        else if (old.contentType != type) mutableFilter.value = old.copy(contentType = type)
    }

    fun setType(type: String?) { mutableFilter.update { it?.copy(contentType = type) } }
    fun setScenario(scenario: String?) {
        if (scenario != null && scenario !in setOf("learning", "programming", "writing", "office", "creation", "life")) return
        mutableFilter.update { it?.copy(usageScenario = scenario) }
    }
    fun setSort(sort: String) {
        if (sort !in setOf("最新", "热门", "推荐")) return
        mutableFilter.update { it?.copy(sort = sort) }
    }
    fun search(query: String) { mutableFilter.update { it?.copy(query = query.trim().take(60).takeIf(String::isNotBlank)) } }
    fun resetSearch() { mutableFilter.update { it?.copy(query = null) } }
}
