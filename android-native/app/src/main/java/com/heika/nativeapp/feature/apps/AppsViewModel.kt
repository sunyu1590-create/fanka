package com.heika.nativeapp.feature.apps

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.AppsAcquireResult
import com.heika.nativeapp.data.AppsDetail
import com.heika.nativeapp.data.AppsFeed
import com.heika.nativeapp.data.AppsMine
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.NativeApp
import com.heika.nativeapp.data.NativeAppCategory
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** APP 中心一级页签：发现（分区+分类）、全部（分页浏览）、我的（收藏与已获取）。 */
enum class AppsTab { Discover, Browse, Mine }

data class AppsUiState(
    val tab: AppsTab = AppsTab.Discover,
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val error: String? = null,
    val enabled: Boolean = true,
    val signedIn: Boolean = false,
    val feed: AppsFeed? = null,
    val categories: List<NativeAppCategory> = emptyList(),
    val category: String = "all",
    val sort: String = "latest",
    val query: String = "",
    val page: Int = 1,
    val loadingMore: Boolean = false,
    val detail: AppsDetail? = null,
    val detailLoading: Boolean = false,
    val detailError: String? = null,
    val busyLabel: String? = null,
    val notice: String? = null,
    val pendingAcquire: AppsAcquireResult? = null,
    val mine: AppsMine? = null,
    val mineLoading: Boolean = false,
)

@HiltViewModel
class AppsViewModel @Inject constructor(
    private val repository: AppsRepository,
    private val auth: AuthRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(AppsUiState())
    val state = mutableState.asStateFlow()

    private var feedJob: Job? = null
    private var detailJob: Job? = null

    init {
        // 从登录页返回时不会重建 ViewModel，必须自己盯着会话变化，
        // 否则「我的」会一直停在未登录态。
        viewModelScope.launch(HeikaCoroutineGuard) {
            auth.session.collect { session ->
                val signedIn = session != null
                val wasSignedIn = mutableState.value.signedIn
                mutableState.update {
                    it.copy(signedIn = signedIn, mine = if (signedIn) it.mine else null)
                }
                if (signedIn != wasSignedIn && mutableState.value.tab == AppsTab.Mine) loadMine()
            }
        }
    }

    fun start() {
        if (mutableState.value.feed != null || feedJob?.isActive == true) return
        mutableState.update { it.copy(signedIn = auth.session.value != null) }
        load(reset = true)
    }

    fun refresh() {
        load(reset = true, refreshing = true)
    }

    fun switchTab(tab: AppsTab) {
        if (mutableState.value.tab == tab) return
        mutableState.update { it.copy(tab = tab) }
        when (tab) {
            AppsTab.Browse -> if (mutableState.value.feed?.items.isNullOrEmpty()) load(reset = true)
            AppsTab.Mine -> loadMine()
            AppsTab.Discover -> Unit
        }
    }

    fun selectCategory(slug: String) {
        if (mutableState.value.category == slug) return
        mutableState.update { it.copy(category = slug) }
        load(reset = true)
    }

    fun setSort(sort: String) {
        if (mutableState.value.sort == sort) return
        mutableState.update { it.copy(sort = sort) }
        load(reset = true)
    }

    fun submitSearch(query: String) {
        val value = query.trim().take(40)
        mutableState.update { it.copy(query = value) }
        load(reset = true)
    }

    fun loadMore() {
        val current = mutableState.value
        val feed = current.feed ?: return
        if (current.loadingMore || current.loading) return
        if (feed.items.isEmpty() || feed.items.size >= feed.total) return
        feedJob = viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(loadingMore = true) }
            runCatching { fetch(current.page + 1, current) }
                .onSuccess { next ->
                    mutableState.update { state ->
                        val merged = (state.feed?.items.orEmpty() + next.items).distinctBy { app -> app.id }
                        state.copy(
                            feed = next.copy(items = merged, sections = state.feed?.sections.orEmpty()),
                            page = next.page,
                            loadingMore = false,
                        )
                    }
                }
                .onFailure { error ->
                    mutableState.update { it.copy(loadingMore = false, notice = error.readable()) }
                }
        }
    }

    private fun load(reset: Boolean, refreshing: Boolean = false) {
        feedJob?.cancel()
        val snapshot = mutableState.value
        feedJob = viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update {
                it.copy(
                    loading = it.feed == null || reset,
                    refreshing = refreshing,
                    error = null,
                )
            }
            runCatching { fetch(if (reset) 1 else snapshot.page, snapshot) }
                .onSuccess { feed ->
                    mutableState.update {
                        it.copy(
                            feed = feed,
                            categories = if (feed.categories.isNotEmpty()) feed.categories else it.categories,
                            enabled = feed.enabled,
                            page = 1,
                            loading = false,
                            refreshing = false,
                            error = null,
                        )
                    }
                }
                .onFailure { error ->
                    mutableState.update {
                        it.copy(loading = false, refreshing = false, error = error.readable())
                    }
                }
        }
    }

    private suspend fun fetch(page: Int, snapshot: AppsUiState): AppsFeed =
        if (snapshot.tab == AppsTab.Browse || snapshot.query.isNotBlank()) {
            repository.browse(
                category = snapshot.category,
                sort = snapshot.sort,
                query = snapshot.query,
                page = page,
            )
        } else {
            repository.home(
                category = snapshot.category,
                sort = snapshot.sort,
                query = snapshot.query,
                page = page,
            )
        }

    private fun loadMine() {
        feedJob?.cancel()
        feedJob = viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(mineLoading = true) }
            if (auth.session.value == null) {
                mutableState.update { it.copy(mineLoading = false, mine = AppsMine(), signedIn = false) }
                return@launch
            }
            runCatching { repository.mine() }
                .onSuccess { mine ->
                    mutableState.update { it.copy(mine = mine, mineLoading = false, signedIn = true) }
                }
                .onFailure { error ->
                    mutableState.update { it.copy(mineLoading = false, notice = error.readable()) }
                }
        }
    }

    // ------------------------------------------------------------- 详情

    fun openApp(slug: String) {
        detailJob?.cancel()
        detailJob = viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(detailLoading = true, detailError = null, detail = null) }
            runCatching { repository.detail(slug) }
                .onSuccess { detail ->
                    mutableState.update {
                        it.copy(detail = detail, detailLoading = false, signedIn = auth.session.value != null)
                    }
                }
                .onFailure { error ->
                    mutableState.update {
                        it.copy(detailLoading = false, detailError = error.readable())
                    }
                }
        }
    }

    fun closeDetail() {
        detailJob?.cancel()
        mutableState.update { it.copy(detail = null, detailLoading = false, detailError = null) }
    }

    fun retryDetail() {
        val slug = mutableState.value.detail?.app?.slug ?: return
        openApp(slug)
    }

    fun toggleFavorite() {
        val detail = mutableState.value.detail ?: return
        if (auth.session.value == null) {
            mutableState.update { it.copy(notice = "请先登录后再收藏") }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.setFavorite(detail.app.slug, !detail.favorited) }
                .onSuccess { (favorited, count) ->
                    mutableState.update { state ->
                        val current = state.detail ?: return@update state
                        state.copy(
                            detail = current.copy(
                                favorited = favorited,
                                app = current.app.copy(favoriteCount = count.toLong()),
                            ),
                            notice = if (favorited) "已加入收藏" else "已取消收藏",
                        )
                    }
                }
                .onFailure { error -> mutableState.update { it.copy(notice = error.readable()) } }
        }
    }

    fun acquire(channelId: String) {
        val detail = mutableState.value.detail ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(busyLabel = "正在准备获取…") }
            runCatching { repository.acquire(detail.app.slug, channelId) }
                .onSuccess { result ->
                    mutableState.update {
                        it.copy(busyLabel = null, pendingAcquire = result)
                    }
                }
                .onFailure { error ->
                    mutableState.update { it.copy(busyLabel = null, notice = error.readable()) }
                }
        }
    }

    fun consumeAcquire() {
        mutableState.update { it.copy(pendingAcquire = null) }
    }

    fun saveReview(rating: Int, body: String) {
        val detail = mutableState.value.detail ?: return
        if (auth.session.value == null) {
            mutableState.update { it.copy(notice = "请先登录后再评价") }
            return
        }
        if (body.trim().length < 2) {
            mutableState.update { it.copy(notice = "评价内容至少 2 个字") }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(busyLabel = "正在提交评价…") }
            runCatching { repository.saveReview(detail.app.slug, rating, body, detail.app.versions.firstOrNull()?.versionName) }
                .onSuccess { ratingResult ->
                    mutableState.update { state ->
                        val current = state.detail ?: return@update state
                        state.copy(
                            busyLabel = null,
                            notice = "评价已提交",
                            detail = current.copy(
                                app = current.app.copy(
                                    ratingAverage = ratingResult.average,
                                    ratingCount = ratingResult.count,
                                ),
                            ),
                        )
                    }
                    openApp(detail.app.slug)
                }
                .onFailure { error ->
                    mutableState.update { it.copy(busyLabel = null, notice = error.readable()) }
                }
        }
    }

    fun consumeNotice() {
        mutableState.update { it.copy(notice = null) }
    }

    /** 举报：原因由调用方收集，提交后只回报结果，不在客户端做二次判定。 */
    fun submitReport(reason: String) {
        val detail = mutableState.value.detail ?: return
        if (auth.session.value == null) {
            mutableState.update { it.copy(notice = "请先登录后再举报") }
            return
        }
        val text = reason.trim()
        if (text.length < 3) {
            mutableState.update { it.copy(notice = "请至少写 3 个字说明问题") }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.report(detail.app.slug, text) }
                .onSuccess { mutableState.update { it.copy(notice = "举报已提交，我们会尽快核实") } }
                .onFailure { error -> mutableState.update { it.copy(notice = error.readable()) } }
        }
    }

    private fun Throwable.readable(): String =
        (message ?: "").ifBlank { "操作失败，请稍后重试" }.take(80)
}
