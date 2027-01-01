package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.data.AppCategory
import com.heika.nativeapp.data.AppCategoryHeader
import com.heika.nativeapp.data.AppCollectionItem
import com.heika.nativeapp.data.AppSection
import com.heika.nativeapp.data.AppStoryCard
import com.heika.nativeapp.data.AppsGuestQuota
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.HeikaAppItem
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AppsHomeState(
    val loading: Boolean = true,
    val enabled: Boolean = true,
    val activeCategory: String = "all",
    val categories: List<AppCategory> = emptyList(),
    val categoryHeader: AppCategoryHeader = AppCategoryHeader(),
    val stories: List<AppStoryCard> = emptyList(),
    val sections: List<AppSection> = emptyList(),
    val heroIndex: Int = 0,
    val continuityApps: List<ContinuityAppRecord> = emptyList(),
    val acquiredSlugs: Set<String> = emptySet(),
    val recentSearches: List<String> = emptyList(),
    val showExploreBanner: Boolean = false,
    val collectionsOpen: Boolean = false,
    val collections: List<AppCollectionItem> = emptyList(),
    val collectionsBusy: Boolean = false,
    val guestQuota: AppsGuestQuota? = null,
    val error: String? = null,
    val nativeAds: List<com.heika.nativeapp.data.HeikaAdItem> = emptyList(),
)

@HiltViewModel
class AppsHomeViewModel @Inject constructor(
    private val repo: AppsRepository,
    private val local: AppsLocalState,
    private val heikaRepo: com.heika.nativeapp.data.HeikaRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(AppsHomeState())
    val state: StateFlow<AppsHomeState> = _state.asStateFlow()

    init {
        val showBanner = !local.exploreBannerSeen()
        if (showBanner) local.markExploreBannerSeen()
        _state.update {
            it.copy(
                showExploreBanner = showBanner,
                continuityApps = local.continuityApps(),
                acquiredSlugs = local.acquiredSlugs(),
                recentSearches = local.recentSearches(),
            )
        }
        load("all")
        viewModelScope.launch(HeikaCoroutineGuard) {
            val ads = heikaRepo.fetchAds(listOf("apps.native"))
            if (ads.isNotEmpty()) _state.update { it.copy(nativeAds = ads) }
        }
    }

    fun refreshLocal() {
        _state.update {
            it.copy(
                continuityApps = local.continuityApps(),
                acquiredSlugs = local.acquiredSlugs(),
                recentSearches = local.recentSearches(),
            )
        }
    }

    fun selectCategory(slug: String) {
        if (slug == _state.value.activeCategory && _state.value.sections.isNotEmpty()) return
        load(slug)
    }

    fun selectHeroIndex(index: Int) {
        _state.update { it.copy(heroIndex = index) }
    }

    fun recordSearch(query: String) {
        local.addRecentSearch(query)
        _state.update { it.copy(recentSearches = local.recentSearches()) }
    }

    fun clearSearches() {
        local.clearRecentSearches()
        _state.update { it.copy(recentSearches = emptyList()) }
    }

    fun load(category: String = _state.value.activeCategory) {
        val cacheKey = "home_${category.ifBlank { "all" }}"
        viewModelScope.launch(HeikaCoroutineGuard) {
            // 1. 先命中本地持久化缓存（0ms 秒开，避免弱网干等转圈）
            val cached = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                local.readCachedJson(cacheKey)?.let(repo::parseAppsHomeJson)
            }
            val hasCachedContent = cached != null && (cached.sections.isNotEmpty() || cached.items.isNotEmpty())
            if (hasCachedContent && cached != null) {
                _state.update {
                    it.copy(
                        loading = false,
                        activeCategory = category,
                        enabled = cached.enabled,
                        categories = if (cached.categories.isNotEmpty()) cached.categories else it.categories,
                        categoryHeader = cached.categoryHeader,
                        stories = cached.stories,
                        sections = cached.sections,
                        guestQuota = cached.guestQuota ?: it.guestQuota,
                        heroIndex = 0,
                        error = null,
                    )
                }
            } else {
                _state.update { it.copy(loading = true, activeCategory = category, error = null) }
            }

            // 2. 后台静默拉取最新数据并在返回瞬间无感刷新 + 落盘
            runCatching {
                repo.list(
                    view = "home",
                    category = if (category == "all") "" else category,
                    onRawJson = { raw -> local.writeCachedJson(cacheKey, raw) },
                )
            }
                .onSuccess { res ->
                    _state.update {
                        it.copy(
                            loading = false,
                            enabled = res.enabled,
                            categories = res.categories,
                            categoryHeader = res.categoryHeader,
                            stories = res.stories,
                            sections = res.sections,
                            guestQuota = res.guestQuota,
                            heroIndex = if (it.sections.isEmpty()) 0 else it.heroIndex,
                            error = null,
                        )
                    }
                }
                .onFailure { err ->
                    // 已有缓存内容时不盖掉屏幕，仅在无缓存时展示错误态
                    if (!hasCachedContent) {
                        _state.update { it.copy(loading = false, error = err.message ?: HeikaLocale.t("应用中心加载失败")) }
                    }
                }
        }
    }

    fun openCollections() {
        _state.update { it.copy(collectionsOpen = true) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.collections() }.onSuccess { list ->
                _state.update { it.copy(collections = list) }
            }
        }
    }

    fun closeCollections() = _state.update { it.copy(collectionsOpen = false) }

    fun createCollection(title: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(collectionsBusy = true) }
            runCatching { repo.createCollection(title) }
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

    fun toggleCollectionApp(collectionId: String, slug: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(collectionsBusy = true) }
            runCatching { repo.toggleCollectionApp(collectionId, slug) }
                .onSuccess { list -> _state.update { it.copy(collections = list, collectionsBusy = false) } }
                .onFailure { _state.update { it.copy(collectionsBusy = false) } }
        }
    }

    fun trackStoryClick(key: String) {
        viewModelScope.launch(HeikaCoroutineGuard) { repo.trackStoryEvent(key, "click") }
    }

    fun quickAcquireHint(app: HeikaAppItem) {
        local.markAcquired(app.slug)
        _state.update { it.copy(acquiredSlugs = local.acquiredSlugs()) }
    }
}
