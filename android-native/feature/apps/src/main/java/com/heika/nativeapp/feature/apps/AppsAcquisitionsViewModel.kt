package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.AcquisitionsData
import com.heika.nativeapp.data.AppCollectionItem
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.MonthlyReportData
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaNoticeBus
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AppsAcquisitionsState(
    val loading: Boolean = true,
    val data: AcquisitionsData? = null,
    val report: MonthlyReportData? = null,
    val laterApps: List<ContinuityAppRecord> = emptyList(),
    val filterTab: String = "all",
    val collectionsOpen: Boolean = false,
    val collections: List<AppCollectionItem> = emptyList(),
    val collectionsBusy: Boolean = false,
    val error: String? = null,
)

@HiltViewModel
class AppsAcquisitionsViewModel @Inject constructor(
    private val repo: AppsRepository,
    private val local: AppsLocalState,
) : ViewModel() {
    private val _state = MutableStateFlow(AppsAcquisitionsState())
    val state: StateFlow<AppsAcquisitionsState> = _state.asStateFlow()

    init {
        load()
    }

    fun selectTab(tab: String) = _state.update { it.copy(filterTab = tab) }

    fun load() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update {
                it.copy(
                    loading = true,
                    laterApps = local.continuityApps().filter { c -> c.isLater },
                    error = null,
                )
            }
            val acqDeferred = async { runCatching { repo.acquisitionsData() } }
            val repDeferred = async { runCatching { repo.monthlyReport() } }
            val acqRes = acqDeferred.await()
            val repRes = repDeferred.await()
            acqRes.onSuccess { data ->
                _state.update {
                    it.copy(
                        loading = false,
                        data = data,
                        report = repRes.getOrNull(),
                    )
                }
            }.onFailure { err ->
                _state.update {
                    it.copy(
                        loading = false,
                        report = repRes.getOrNull(),
                        error = err.message ?: HeikaLocale.t("获取记录加载失败"),
                    )
                }
            }
        }
    }

    fun removeFavorite(slug: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.favorite(slug, false) }
                .onSuccess {
                    HeikaNoticeBus.show(HeikaLocale.t("已取消收藏"))
                    load()
                }
                .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("操作失败")) }
        }
    }

    fun removeInstallLater(item: ContinuityAppRecord) {
        local.toggleInstallLater(item.slug, item.name, item.tagline, item.iconUrl)
        _state.update { it.copy(laterApps = local.continuityApps().filter { c -> c.isLater }) }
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
}
