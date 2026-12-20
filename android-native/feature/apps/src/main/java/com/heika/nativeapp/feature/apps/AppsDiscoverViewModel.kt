package com.heika.nativeapp.feature.apps

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.data.AppCategory
import com.heika.nativeapp.data.AppCollectionItem
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.HeikaAppItem
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AppsDiscoverState(
    val loading: Boolean = true,
    val query: String = "",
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
    val compareItems: List<HeikaAppItem> = emptyList(),
    val compareOpen: Boolean = false,
    val filterSheetOpen: Boolean = false,
    val collectionsOpen: Boolean = false,
    val bookmarkTargetApp: HeikaAppItem? = null,
    val collections: List<AppCollectionItem> = emptyList(),
    val collectionsBusy: Boolean = false,
    val acquiredSlugs: Set<String> = emptySet(),
    val error: String? = null,
)

@HiltViewModel
class AppsDiscoverViewModel @Inject constructor(
    private val repo: AppsRepository,
    private val local: AppsLocalState,
) : ViewModel() {
    private val _state = MutableStateFlow(AppsDiscoverState())
    val state: StateFlow<AppsDiscoverState> = _state.asStateFlow()

    fun initParams(query: String, category: String, sort: String, openSource: Boolean, channel: String) {
        _state.update {
            it.copy(
                query = query,
                category = category.ifBlank { "all" },
                sort = sort.ifBlank { "latest" },
                openSource = openSource,
                channels = if (channel.isNotBlank()) setOf(channel) else emptySet(),
                acquiredSlugs = local.acquiredSlugs(),
            )
        }
        load()
        loadCuratedPool()
    }

    fun refreshLocal() {
        _state.update { it.copy(acquiredSlugs = local.acquiredSlugs()) }
    }

    fun updateQuery(q: String) = _state.update { it.copy(query = q) }

    fun submitSearch() {
        val q = _state.value.query.trim()
        if (q.isNotBlank()) local.addRecentSearch(q)
        load()
    }

    fun selectCategory(slug: String) {
        _state.update { it.copy(category = slug) }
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

    fun resetFilters() {
        _state.update {
            it.copy(
                query = "",
                category = "all",
                pricing = "all",
                openSource = false,
                platforms = emptySet(),
                channels = emptySet(),
                sort = "latest",
            )
        }
        load()
    }

    fun setViewMode(mode: String) = _state.update { it.copy(viewMode = mode) }
    fun toggleCuratedCollapsed() = _state.update { it.copy(curatedCollapsed = !it.curatedCollapsed) }
    fun setFilterSheetOpen(open: Boolean) = _state.update { it.copy(filterSheetOpen = open) }
    fun setCompareOpen(open: Boolean) = _state.update { it.copy(compareOpen = open) }

    fun toggleCompare(app: HeikaAppItem) {
        _state.update { current ->
            val exists = current.compareItems.any { it.id == app.id }
            val next = if (exists) {
                current.compareItems.filterNot { it.id == app.id }
            } else {
                (current.compareItems + app).take(3)
            }
            current.copy(compareItems = next)
        }
    }

    fun clearCompare() = _state.update { it.copy(compareItems = emptyList(), compareOpen = false) }

    fun load() {
        val snap = _state.value
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(loading = true, error = null) }
            runCatching {
                repo.list(
                    view = "discover",
                    query = snap.query.trim(),
                    category = if (snap.category == "all") "" else snap.category,
                    pricing = if (snap.pricing == "all") "" else snap.pricing,
                    openSource = snap.openSource,
                    platforms = snap.platforms.toList(),
                    channels = snap.channels.toList(),
                    sort = snap.sort,
                )
            }.onSuccess { res ->
                _state.update {
                    it.copy(
                        loading = false,
                        categories = if (res.categories.isNotEmpty()) res.categories else it.categories,
                        items = res.items,
                        total = res.total,
                    )
                }
            }.onFailure { err ->
                _state.update { it.copy(loading = false, error = err.message ?: "加载失败") }
            }
        }
    }

    private fun loadCuratedPool() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.list(view = "home") }.onSuccess { res ->
                val pool = res.sections.flatMap { it.items }.distinctBy { it.id }
                _state.update { it.copy(curatedPool = pool) }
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
}
