package com.heika.nativeapp.feature.profile.creator

import androidx.compose.runtime.Immutable
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

@Immutable
data class CreatorUiState(
    val mainTab: CreatorMainTab = CreatorMainTab.HOME,
    val subTab: CreatorAnalyticsSub = CreatorAnalyticsSub.OVERVIEW,
    val days: CreatorRangeDays = CreatorRangeDays.D7,
    val workFilter: String = "all",
    val workSort: String = "newest",
    val workQuery: String = "",
    val inspirationTab: CreatorInspirationTab = CreatorInspirationTab.EVENTS,
    val homePreviewTab: String = "inspiration",
    val homeInspSub: CreatorInspirationTab = CreatorInspirationTab.EVENTS,
    val analytics: CreatorAnalyticsData? = null,
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val unauth: Boolean = false,
    val error: String? = null,
    val homeInspItems: List<CreatorInspirationItem> = emptyList(),
    val homeInspLoading: Boolean = false,
    val inspItems: List<CreatorInspirationItem> = emptyList(),
    val inspLoading: Boolean = false,
    val inspError: String? = null,
    val inspMessage: String? = null,
    val checkData: CreatorAccountCheckData? = null,
    val checkLoading: Boolean = false,
    val checkError: String? = null,
    val precheckTitle: String = "",
    val precheckBody: String = "",
    val precheckTopic: String = "",
    val precheckLoading: Boolean = false,
    val precheckError: String? = null,
    val precheckResult: CreatorPrecheckData? = null,
    val claimingKey: String? = null,
    val claimingPerkKey: String? = null,
    val protectingStreak: Boolean = false,
    val dismissedTipIds: Set<String> = emptySet(),
    val notice: String? = null,
    val toolsSheetOpen: Boolean = false,
    val metricsDialogOpen: Boolean = false,
)

@HiltViewModel
class CreatorViewModel @Inject constructor(
    private val repository: HeikaRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(CreatorUiState())
    val state = mutableState.asStateFlow()

    private var analyticsJob: Job? = null
    private var homeInspJob: Job? = null
    private var inspJob: Job? = null
    private var checkJob: Job? = null
    private var noticeJob: Job? = null
    private var loadedInspTab: CreatorInspirationTab? = null
    private var checkLoadedOnce: Boolean = false

    init {
        loadAnalytics()
        loadHomeInspiration(CreatorInspirationTab.EVENTS)
    }

    fun selectMainTab(
        tab: CreatorMainTab,
        sub: CreatorAnalyticsSub? = null,
        inspirationTab: CreatorInspirationTab? = null,
    ) {
        mutableState.update { current ->
            current.copy(
                mainTab = tab,
                subTab = if (tab == CreatorMainTab.ANALYTICS && sub != null) sub else current.subTab,
                inspirationTab = if (tab == CreatorMainTab.INSPIRATION && inspirationTab != null) {
                    inspirationTab
                } else {
                    current.inspirationTab
                },
            )
        }
        when (tab) {
            CreatorMainTab.HOME -> {
                if (mutableState.value.homeInspItems.isEmpty() && !mutableState.value.unauth) {
                    loadHomeInspiration(mutableState.value.homeInspSub)
                }
            }
            CreatorMainTab.INSPIRATION -> {
                val target = mutableState.value.inspirationTab
                if (loadedInspTab != target || mutableState.value.inspItems.isEmpty()) {
                    loadInspiration(target)
                }
            }
            CreatorMainTab.CHECK -> {
                if (!checkLoadedOnce && !mutableState.value.unauth) {
                    loadCheck()
                }
            }
            CreatorMainTab.ANALYTICS -> Unit
        }
    }

    fun selectSubTab(sub: CreatorAnalyticsSub) {
        mutableState.update { it.copy(subTab = sub) }
    }

    fun selectDays(days: CreatorRangeDays) {
        if (mutableState.value.days == days) return
        mutableState.update { it.copy(days = days) }
        loadAnalytics()
    }

    fun selectWorkFilter(filter: String) {
        if (mutableState.value.workFilter == filter) return
        mutableState.update { it.copy(workFilter = filter) }
        loadAnalytics()
    }

    fun selectWorkSort(sort: String) {
        if (mutableState.value.workSort == sort) return
        mutableState.update { it.copy(workSort = sort) }
        loadAnalytics()
    }

    fun submitWorkQuery(query: String) {
        val trimmed = query.trim()
        if (mutableState.value.workQuery == trimmed) return
        mutableState.update { it.copy(workQuery = trimmed) }
        loadAnalytics()
    }

    fun selectHomePreviewTab(tab: String) {
        mutableState.update { it.copy(homePreviewTab = tab) }
    }

    fun selectHomeInspSub(tab: CreatorInspirationTab) {
        mutableState.update { it.copy(homeInspSub = tab) }
        if (!mutableState.value.unauth) {
            loadHomeInspiration(tab)
        }
    }

    fun selectInspirationTab(tab: CreatorInspirationTab) {
        mutableState.update { it.copy(inspirationTab = tab) }
        loadInspiration(tab)
    }

    fun setToolsSheetOpen(open: Boolean) {
        mutableState.update { it.copy(toolsSheetOpen = open) }
    }

    fun setMetricsDialogOpen(open: Boolean) {
        mutableState.update { it.copy(metricsDialogOpen = open) }
    }

    fun dismissTip(id: String) {
        mutableState.update { it.copy(dismissedTipIds = it.dismissedTipIds + id) }
    }

    fun updatePrecheckTitle(value: String) {
        mutableState.update { it.copy(precheckTitle = value, precheckError = null) }
    }

    fun updatePrecheckBody(value: String) {
        mutableState.update { it.copy(precheckBody = value, precheckError = null) }
    }

    fun updatePrecheckTopic(value: String) {
        mutableState.update { it.copy(precheckTopic = value, precheckError = null) }
    }

    fun refreshAll() {
        loadAnalytics(isRefresh = true)
        when (mutableState.value.mainTab) {
            CreatorMainTab.HOME -> loadHomeInspiration(mutableState.value.homeInspSub)
            CreatorMainTab.INSPIRATION -> loadInspiration(mutableState.value.inspirationTab)
            CreatorMainTab.CHECK -> loadCheck()
            CreatorMainTab.ANALYTICS -> Unit
        }
    }

    fun loadAnalytics(isRefresh: Boolean = false) {
        analyticsJob?.cancel()
        val snap = mutableState.value
        analyticsJob = viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update {
                it.copy(
                    loading = if (it.analytics == null && !isRefresh) true else it.loading,
                    refreshing = isRefresh || it.analytics != null,
                    error = null,
                )
            }
            try {
                val json = repository.creatorAnalytics(
                    days = snap.days.days,
                    filter = snap.workFilter,
                    sort = snap.workSort,
                    query = snap.workQuery,
                )
                if (json == null) {
                    mutableState.update {
                        it.copy(
                            loading = false,
                            refreshing = false,
                            unauth = true,
                            analytics = null,
                            error = null,
                        )
                    }
                } else {
                    val parsed = CreatorParsers.parseAnalytics(json)
                    mutableState.update {
                        it.copy(
                            loading = false,
                            refreshing = false,
                            unauth = false,
                            analytics = parsed,
                            error = null,
                        )
                    }
                    if (itNeedsHomeInsp()) {
                        loadHomeInspiration(mutableState.value.homeInspSub)
                    }
                }
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                mutableState.update {
                    it.copy(
                        loading = false,
                        refreshing = false,
                        error = e.message?.takeIf(String::isNotBlank) ?: "无法加载创作者数据",
                    )
                }
            }
        }
    }

    private fun itNeedsHomeInsp(): Boolean =
        mutableState.value.mainTab == CreatorMainTab.HOME &&
            mutableState.value.homeInspItems.isEmpty() &&
            homeInspJob?.isActive != true

    fun loadHomeInspiration(tab: CreatorInspirationTab) {
        homeInspJob?.cancel()
        homeInspJob = viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(homeInspLoading = true) }
            try {
                val json = repository.creatorInspiration(tab.key)
                val parsed = json?.let { CreatorParsers.parseInspiration(it, tab) }
                mutableState.update {
                    it.copy(
                        homeInspItems = parsed?.items.orEmpty().take(4),
                        homeInspLoading = false,
                    )
                }
            } catch (ce: CancellationException) {
                throw ce
            } catch (_: Throwable) {
                mutableState.update { it.copy(homeInspItems = emptyList(), homeInspLoading = false) }
            }
        }
    }

    fun loadInspiration(tab: CreatorInspirationTab = mutableState.value.inspirationTab) {
        inspJob?.cancel()
        inspJob = viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(inspLoading = true, inspError = null, inspMessage = null) }
            try {
                val json = repository.creatorInspiration(tab.key)
                val parsed = json?.let { CreatorParsers.parseInspiration(it, tab) }
                loadedInspTab = tab
                mutableState.update {
                    it.copy(
                        inspItems = parsed?.items.orEmpty(),
                        inspMessage = parsed?.message,
                        inspLoading = false,
                        inspError = null,
                    )
                }
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                mutableState.update {
                    it.copy(
                        inspLoading = false,
                        inspError = e.message?.takeIf(String::isNotBlank) ?: "加载创作灵感失败",
                    )
                }
            }
        }
    }

    fun loadCheck() {
        checkJob?.cancel()
        checkJob = viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(checkLoading = true, checkError = null) }
            try {
                val json = repository.creatorCheck()
                checkLoadedOnce = true
                if (json == null) {
                    mutableState.update {
                        it.copy(
                            checkLoading = false,
                            unauth = true,
                            checkData = null,
                        )
                    }
                } else {
                    mutableState.update {
                        it.copy(
                            checkLoading = false,
                            checkData = CreatorParsers.parseAccountCheck(json),
                            checkError = null,
                        )
                    }
                }
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                mutableState.update {
                    it.copy(
                        checkLoading = false,
                        checkError = e.message?.takeIf(String::isNotBlank) ?: "加载账号检测失败",
                    )
                }
            }
        }
    }

    fun runPrecheck() {
        val snap = mutableState.value
        if (snap.precheckTitle.isBlank() && snap.precheckBody.isBlank()) {
            mutableState.update { it.copy(precheckError = "请先填写标题或正文再进行检测") }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(precheckLoading = true, precheckError = null) }
            try {
                val json = repository.creatorPrecheck(
                    title = snap.precheckTitle,
                    body = snap.precheckBody,
                    topic = snap.precheckTopic,
                )
                mutableState.update {
                    it.copy(
                        precheckLoading = false,
                        precheckResult = CreatorParsers.parsePrecheck(json),
                        precheckError = null,
                    )
                }
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                mutableState.update {
                    it.copy(
                        precheckLoading = false,
                        precheckError = e.message?.takeIf(String::isNotBlank) ?: "预检失败，请稍后重试",
                    )
                }
            }
        }
    }

    fun claimMission(missionKey: String) {
        if (mutableState.value.claimingKey != null) return
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(claimingKey = missionKey) }
            try {
                repository.claimCreatorMission(missionKey)
                showNotice("任务奖励已领取")
                loadAnalytics(isRefresh = true)
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                showNotice(e.message?.takeIf(String::isNotBlank) ?: "领取失败，请稍后重试")
            } finally {
                mutableState.update { it.copy(claimingKey = null) }
            }
        }
    }

    fun claimPerk(perkKey: String) {
        if (mutableState.value.claimingPerkKey != null) return
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(claimingPerkKey = perkKey) }
            try {
                val res = repository.claimCreatorPerk(perkKey)
                val rewardExp = res.optInt("rewardExp", 0)
                val msg = if (rewardExp > 0) "权益已领取，获得 +$rewardExp 经验" else "里程碑权益已领取"
                HeikaNoticeBus.show(msg, HeikaNoticeKind.SUCCESS)
                loadAnalytics(isRefresh = true)
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                HeikaNoticeBus.show(
                    e.message?.takeIf(String::isNotBlank) ?: "领取权益失败，请稍后重试",
                    HeikaNoticeKind.ERROR,
                )
            } finally {
                mutableState.update { it.copy(claimingPerkKey = null) }
            }
        }
    }

    fun protectStreak() {
        if (mutableState.value.protectingStreak) return
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(protectingStreak = true) }
            try {
                repository.protectCreatorStreak()
                HeikaNoticeBus.show("已使用连更保护卡，今日连更已保住", HeikaNoticeKind.SUCCESS)
                loadAnalytics(isRefresh = true)
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                HeikaNoticeBus.show(
                    e.message?.takeIf(String::isNotBlank) ?: "使用保护卡失败，请稍后重试",
                    HeikaNoticeKind.ERROR,
                )
            } finally {
                mutableState.update { it.copy(protectingStreak = false) }
            }
        }
    }

    fun showNotice(message: String) {
        noticeJob?.cancel()
        mutableState.update { it.copy(notice = message) }
        noticeJob = viewModelScope.launch(HeikaCoroutineGuard) {
            delay(2600)
            mutableState.update { it.copy(notice = null) }
        }
    }
}
