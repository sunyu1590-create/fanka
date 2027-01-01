package com.heika.nativeapp.feature.profile.creator

import com.heika.nativeapp.data.HeikaLocale
import android.content.Context
import androidx.compose.runtime.Immutable
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** SharedPreferences-backed store persisting dismissed Creator Center red-dot signatures per account. */
internal class CreatorDotStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("heika_creator_dots_v1", Context.MODE_PRIVATE)
    private val keys = listOf("analytics", "overview", "works", "fans", "rewards", "boost", "inspiration", "check")

    fun loadSeen(accountId: String): Map<String, String> {
        val prefix = "${accountId.ifBlank { "guest" }}:"
        return buildMap {
            keys.forEach { key ->
                val value = prefs.getString("$prefix$key", null)
                if (!value.isNullOrBlank()) put(key, value)
            }
        }
    }

    fun markSeen(accountId: String, key: String, signature: String) {
        if (key.isBlank() || signature.isBlank()) return
        val prefix = "${accountId.ifBlank { "guest" }}:"
        prefs.edit().putString("$prefix$key", signature).apply()
    }
}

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
    val boostCards: List<CreatorBoostCard> = emptyList(),
    val boostSummary: CreatorBoostSummary? = null,
    val contributionTier: CreatorContributionTier? = null,
    val eligiblePosts: List<CreatorBoostEligiblePost> = emptyList(),
    val expiringCards: List<CreatorBoostCard> = emptyList(),
    val breakoutPosts: List<CreatorBoostEligiblePost> = emptyList(),
    val boostLoading: Boolean = false,
    val boostError: String? = null,
    val boostFilter: String = "available",
    val usingBoostCard: Boolean = false,
    val checkingIn: Boolean = false,
    val compareSelectedIds: List<String> = emptyList(),
    val boostSheetOpen: Boolean = false,
    val boostSheetPreselectedPostId: String? = null,
    val boostSheetPreselectedPostTitle: String? = null,
    val dismissedTipIds: Set<String> = emptySet(),
    val seenDotSignatures: Map<String, String> = emptyMap(),
    val resolvedRedDots: CreatorRedDots = CreatorRedDots(),
    val unreadNotificationCount: Int = 0,
    val notice: String? = null,
    val toolsSheetOpen: Boolean = false,
    val metricsDialogOpen: Boolean = false,
)

@HiltViewModel
class CreatorViewModel @Inject constructor(
    @ApplicationContext appContext: Context,
    private val repository: HeikaRepository,
    private val auth: AuthRepository,
) : ViewModel() {
    private val dotStore = CreatorDotStore(appContext)
    private var dotAccountId: String = ""
    private val mutableState = MutableStateFlow(CreatorUiState())
    val state = mutableState.asStateFlow()

    private var analyticsJob: Job? = null
    private var homeInspJob: Job? = null
    private var inspJob: Job? = null
    private var checkJob: Job? = null
    private var boostJob: Job? = null
    private var noticeJob: Job? = null
    private var loadedInspTab: CreatorInspirationTab? = null
    private var checkLoadedOnce: Boolean = false
    private var boostLoadedOnce: Boolean = false

    init {
        viewModelScope.launch(HeikaCoroutineGuard) { ensureDotStoreAccount() }
        loadAnalytics()
        loadBoostCards()
        loadHomeInspiration(CreatorInspirationTab.EVENTS)
        refreshUnreadNotifications()
    }

    private suspend fun ensureDotStoreAccount(): Map<String, String> {
        val currentId = auth.current()?.userId.orEmpty()
        if (currentId != dotAccountId || mutableState.value.seenDotSignatures.isEmpty()) {
            dotAccountId = currentId
            val loaded = dotStore.loadSeen(currentId)
            mutableState.update { cur ->
                cur.copy(
                    seenDotSignatures = loaded,
                    resolvedRedDots = resolveRedDots(cur.analytics, cur.boostSummary, loaded),
                )
            }
            return loaded
        }
        return mutableState.value.seenDotSignatures
    }

    private fun markDotSeen(key: String) {
        val snap = mutableState.value
        val sigs = computeCreatorDotSignatures(snap.analytics, snap.boostSummary)
        val sig = sigs[key] ?: return
        val cachedAccountId = dotAccountId
        mutableState.update { cur ->
            val nextSeen = cur.seenDotSignatures + (key to sig)
            cur.copy(
                seenDotSignatures = nextSeen,
                resolvedRedDots = resolveRedDots(cur.analytics, cur.boostSummary, nextSeen),
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            val accountId = auth.current()?.userId.orEmpty().ifBlank { cachedAccountId }
            dotAccountId = accountId
            dotStore.markSeen(accountId, key, sig)
        }
    }

    fun refreshUnreadNotifications() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            if (auth.current() == null) {
                mutableState.update { it.copy(unreadNotificationCount = 0) }
                return@launch
            }
            runCatching { repository.loadNotifications(tab = "all", page = 1, limit = 1) }
                .onSuccess { res ->
                    val count = res.optJSONObject("unreadCounts")?.optInt("all", 0)
                        ?: res.optInt("unread", 0)
                    mutableState.update { it.copy(unreadNotificationCount = count.coerceAtLeast(0)) }
                }
        }
    }

    fun clearNotificationDot() {
        mutableState.update { it.copy(unreadNotificationCount = 0) }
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
                markDotSeen("inspiration")
                val target = mutableState.value.inspirationTab
                if (loadedInspTab != target || mutableState.value.inspItems.isEmpty()) {
                    loadInspiration(target)
                }
            }
            CreatorMainTab.CHECK -> {
                markDotSeen("check")
                if (!checkLoadedOnce && !mutableState.value.unauth) {
                    loadCheck()
                }
            }
            CreatorMainTab.ANALYTICS -> {
                markDotSeen("analytics")
                if (sub != null) {
                    markDotSeen(sub.key)
                }
            }
        }
    }

    fun selectSubTab(sub: CreatorAnalyticsSub) {
        mutableState.update { it.copy(subTab = sub) }
        markDotSeen(sub.key)
        if (sub == CreatorAnalyticsSub.BOOST && !boostLoadedOnce && !mutableState.value.unauth) {
            loadBoostCards()
        }
    }

    fun selectBoostFilter(filter: String) {
        mutableState.update { it.copy(boostFilter = filter) }
    }

    fun toggleCompareWork(workId: String) {
        if (workId.isBlank()) return
        mutableState.update { cur ->
            val current = cur.compareSelectedIds
            val next = when {
                workId in current -> current - workId
                current.size < 2 -> current + workId
                else -> listOf(current.last(), workId)
            }
            cur.copy(compareSelectedIds = next)
        }
    }

    fun clearCompareWorks() {
        mutableState.update { it.copy(compareSelectedIds = emptyList()) }
    }

    fun openBoostSheet(postId: String? = null, postTitle: String? = null) {
        mutableState.update {
            it.copy(
                boostSheetOpen = true,
                boostSheetPreselectedPostId = postId?.takeIf(String::isNotBlank),
                boostSheetPreselectedPostTitle = postTitle?.takeIf(String::isNotBlank),
            )
        }
        if (!mutableState.value.unauth) {
            loadBoostCards(isRefresh = boostLoadedOnce)
        }
    }

    fun dismissBoostSheet() {
        mutableState.update {
            it.copy(
                boostSheetOpen = false,
                boostSheetPreselectedPostId = null,
                boostSheetPreselectedPostTitle = null,
            )
        }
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
        loadBoostCards(isRefresh = true)
        refreshUnreadNotifications()
        when (mutableState.value.mainTab) {
            CreatorMainTab.HOME -> loadHomeInspiration(mutableState.value.homeInspSub)
            CreatorMainTab.INSPIRATION -> loadInspiration(mutableState.value.inspirationTab)
            CreatorMainTab.CHECK -> loadCheck()
            CreatorMainTab.ANALYTICS -> Unit
        }
    }

    fun loadBoostCards(isRefresh: Boolean = false) {
        boostJob?.cancel()
        boostJob = viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update {
                it.copy(
                    boostLoading = if (!isRefresh && it.boostSummary == null) true else it.boostLoading,
                    boostError = null,
                )
            }
            try {
                val json = repository.loadCreatorBoostCards()
                boostLoadedOnce = true
                if (json == null) {
                    mutableState.update { it.copy(boostLoading = false, boostError = null) }
                } else {
                    val bag = CreatorParsers.parseBoostCards(json)
                    val seen = ensureDotStoreAccount()
                    mutableState.update {
                        it.copy(
                            boostCards = bag.cards,
                            boostSummary = bag.summary,
                            contributionTier = bag.contributionTier,
                            eligiblePosts = bag.eligiblePosts,
                            expiringCards = bag.expiringCards,
                            breakoutPosts = bag.breakoutPosts,
                            boostLoading = false,
                            boostError = null,
                            resolvedRedDots = resolveRedDots(it.analytics, bag.summary, seen),
                        )
                    }
                }
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                mutableState.update {
                    it.copy(
                        boostLoading = false,
                        boostError = e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("无法加载流量卡包"),
                    )
                }
            }
        }
    }

    fun useBoostCard(cardId: String, postId: String) {
        if (mutableState.value.usingBoostCard || cardId.isBlank() || postId.isBlank()) return
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(usingBoostCard = true) }
            try {
                val res = repository.useCreatorBoostCard(cardId, postId)
                val msg = res.optString("message").takeIf(String::isNotBlank) ?: "已开启 7 天流量加速"
                HeikaNoticeBus.show(msg, HeikaNoticeKind.SUCCESS)
                dismissBoostSheet()
                loadBoostCards(isRefresh = true)
                loadAnalytics(isRefresh = true)
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                HeikaNoticeBus.show(
                    e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("使用流量卡失败，请稍后重试"),
                    HeikaNoticeKind.ERROR,
                )
            } finally {
                mutableState.update { it.copy(usingBoostCard = false) }
            }
        }
    }

    fun performDailyCheckin() {
        if (mutableState.value.checkingIn) return
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(checkingIn = true) }
            try {
                val res = repository.performDailyBoostCheckin()
                val already = res.optBoolean("alreadyCheckedIn", false)
                val granted = res.optBoolean("grantedCard", false) || res.optJSONObject("grantedCard") != null
                val grantedTitle = res.optString("grantedCardTitle").takeIf { it.isNotBlank() && it != "null" } ?: "加速卡"
                val msg = when {
                    already -> HeikaLocale.t("今日已签到")
                    granted -> HeikaLocale.t("签到成功！已获得 1 张 $grantedTitle")
                    else -> {
                        val progress = res.optInt("cycleProgress", 0)
                        val remain = (4 - progress).coerceAtLeast(0)
                        if (remain > 0) "签到成功，再签 $remain 天得加速卡" else "签到成功"
                    }
                }
                res.optJSONObject("overview")?.let { ov ->
                    val bag = CreatorParsers.parseBoostCards(ov)
                    val seen = ensureDotStoreAccount()
                    boostLoadedOnce = true
                    mutableState.update {
                        it.copy(
                            boostCards = bag.cards,
                            boostSummary = bag.summary,
                            contributionTier = bag.contributionTier ?: it.contributionTier,
                            eligiblePosts = bag.eligiblePosts,
                            expiringCards = bag.expiringCards,
                            breakoutPosts = bag.breakoutPosts,
                            resolvedRedDots = resolveRedDots(it.analytics, bag.summary, seen),
                        )
                    }
                }
                HeikaNoticeBus.show(msg, if (already) HeikaNoticeKind.INFO else HeikaNoticeKind.SUCCESS)
                if (res.optJSONObject("overview") == null) {
                    loadBoostCards(isRefresh = true)
                }
                loadAnalytics(isRefresh = true)
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                HeikaNoticeBus.show(
                    e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("签到失败，请稍后重试"),
                    HeikaNoticeKind.ERROR,
                )
            } finally {
                mutableState.update { it.copy(checkingIn = false) }
            }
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
                    val seen = ensureDotStoreAccount()
                    mutableState.update {
                        it.copy(
                            loading = false,
                            refreshing = false,
                            unauth = false,
                            analytics = parsed,
                            error = null,
                            resolvedRedDots = resolveRedDots(parsed, it.boostSummary, seen),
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
                        error = e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("无法加载创作者数据"),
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
                        inspError = e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("加载创作灵感失败"),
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
                        checkError = e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("加载账号检测失败"),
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
                        precheckError = e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("预检失败，请稍后重试"),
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
                showNotice(HeikaLocale.t("任务奖励已领取"))
                loadAnalytics(isRefresh = true)
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                showNotice(e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("领取失败，请稍后重试"))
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
                    e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("领取权益失败，请稍后重试"),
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
                HeikaNoticeBus.show(HeikaLocale.t("已使用连更保护卡，今日连更已保住"), HeikaNoticeKind.SUCCESS)
                loadAnalytics(isRefresh = true)
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                HeikaNoticeBus.show(
                    e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("使用保护卡失败，请稍后重试"),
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
