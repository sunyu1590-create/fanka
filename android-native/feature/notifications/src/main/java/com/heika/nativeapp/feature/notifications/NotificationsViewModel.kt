package com.heika.nativeapp.feature.notifications

import com.heika.nativeapp.data.HeikaLocale
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.HeikaNotification
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.jsonObjects
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONObject

data class NotificationUnreadCounts(
    val all: Int = 0,
    val system: Int = 0,
    val interaction: Int = 0,
    val creator: Int = 0,
) {
    fun forTab(tab: String): Int = when (tab) {
        "system" -> system
        "interaction" -> interaction
        "creator" -> creator
        else -> all
    }
}

data class NotificationsUiState(
    val items: List<HeikaNotification> = emptyList(),
    val activeTab: String = "all",
    val unreadCounts: NotificationUnreadCounts = NotificationUnreadCounts(),
    val unread: Int = 0,
    val creatorUnread: Int = 0,
    val total: Int = 0,
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val error: String? = null,
    val signedIn: Boolean = false,
    val accountId: String? = null,
)

private val NOTIFICATION_ALLOWED_TABS = setOf("all", "system", "interaction", "creator")

private val CREATOR_TYPES_SET = setOf(
    "creator_incentive",
    "creator_daily",
    "fan_milestone",
    "post_milestone",
)

private val SYSTEM_TYPES_SET = setOf(
    "system_announcement",
    "moderation",
    "post_rejected",
    "appeal_result",
    "help_resolved",
    "help_expiring_24h",
    "help_expiring_2h",
    "help_expired",
    "bgm_takedown",
    "bgm_restored",
    "audio_copyright",
    "app_approved",
    "app_rejected",
    "app_flip",
    "security",
    "security_alert",
    "account_security",
)

internal fun notificationBucketFor(item: HeikaNotification): String = when {
    item.category == "creator" || item.type in CREATOR_TYPES_SET -> "creator"
    item.category == "system" || item.type in SYSTEM_TYPES_SET -> "system"
    else -> "interaction"
}

@HiltViewModel
class NotificationsViewModel @Inject constructor(
    private val repository: HeikaRepository,
    private val auth: AuthRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(NotificationsUiState())
    val state = mutableState.asStateFlow()
    private val tabCache = HashMap<String, List<HeikaNotification>>()
    private val tabTotalCache = HashMap<String, Int>()
    private var loadJob: Job? = null
    private var loadAccountId: String? = null
    private var lastLoadedAccountId: String? = null
    private var lastLoadedAt = 0L
    private var requestGeneration = 0L

    private fun normalizeTab(raw: String): String =
        raw.trim().lowercase().takeIf { it in NOTIFICATION_ALLOWED_TABS } ?: "all"

    private fun parseUnreadCounts(
        root: JSONObject,
        fallback: NotificationUnreadCounts,
        items: List<HeikaNotification>,
    ): NotificationUnreadCounts {
        val obj = root.optJSONObject("unreadCounts")
        if (obj != null) {
            val sys = obj.optInt("system", 0).coerceAtLeast(0)
            val inter = obj.optInt("interaction", 0).coerceAtLeast(0)
            val cre = obj.optInt("creator", 0).coerceAtLeast(0)
            val all = if (obj.has("all")) obj.optInt("all", sys + inter + cre).coerceAtLeast(0) else (sys + inter + cre)
            return NotificationUnreadCounts(all = all, system = sys, interaction = inter, creator = cre)
        }
        val unreadAll = if (root.has("unread")) root.optInt("unread", fallback.all).coerceAtLeast(0) else fallback.all
        val creatorUnread = if (root.has("creatorUnread")) {
            root.optInt("creatorUnread", fallback.creator).coerceAtLeast(0)
        } else {
            fallback.creator
        }
        val unreadItems = items.filter { it.readAt == null }
        val systemFallback = unreadItems.count { notificationBucketFor(it) == "system" }
        val interactionFallback = unreadItems.count { notificationBucketFor(it) == "interaction" }
        val inferredSys = if (root.has("systemUnread")) root.optInt("systemUnread", systemFallback).coerceAtLeast(0) else systemFallback
        val inferredInter = if (root.has("interactionUnread")) {
            root.optInt("interactionUnread", interactionFallback).coerceAtLeast(0)
        } else {
            (unreadAll - creatorUnread - inferredSys).coerceAtLeast(interactionFallback)
        }
        return NotificationUnreadCounts(
            all = unreadAll,
            system = inferredSys,
            interaction = inferredInter,
            creator = creatorUnread,
        )
    }

    fun selectTab(tab: String) {
        val normalized = normalizeTab(tab)
        if (mutableState.value.activeTab == normalized) return
        val cached = tabCache[normalized]
        val placeholder = cached ?: tabCache["all"]?.filter { row ->
            normalized == "all" || notificationBucketFor(row) == normalized
        }.orEmpty()
        mutableState.update {
            it.copy(
                activeTab = normalized,
                items = placeholder,
                total = tabTotalCache[normalized] ?: placeholder.size,
                loading = cached == null && placeholder.isEmpty(),
                error = null,
            )
        }
        load(force = true, tab = normalized)
    }

    fun load(force: Boolean = false, tab: String = mutableState.value.activeTab): Job {
        val normalizedTab = normalizeTab(tab)
        val requestedAccountId = auth.session.value?.userId
        if (!force && loadJob?.isActive == true && loadAccountId == requestedAccountId) return loadJob!!
        val generation = ++requestGeneration
        val job = viewModelScope.launch(HeikaCoroutineGuard) {
            val session = auth.restore()
            if (session == null) {
                tabCache.clear()
                tabTotalCache.clear()
                mutableState.value = NotificationsUiState(loading = false, signedIn = false, activeTab = normalizedTab)
                return@launch
            }
            val userId = session.userId
            if (mutableState.value.accountId != userId) {
                tabCache.clear()
                tabTotalCache.clear()
                mutableState.value = NotificationsUiState(accountId = userId, signedIn = true, activeTab = normalizedTab)
            }
            if (mutableState.value.items.isEmpty() && normalizedTab == "all") {
                runCatching { repository.cachedNotifications(userId) }.getOrNull()?.let { cached ->
                    if (generation != requestGeneration) return@launch
                    val parsed = cached.optJSONArray("items").jsonObjects().map(HeikaNotification::from)
                    val counts = parseUnreadCounts(cached, mutableState.value.unreadCounts, parsed)
                    val total = cached.optInt("total", parsed.size)
                    tabCache["all"] = parsed
                    tabTotalCache["all"] = total
                    mutableState.update {
                        it.copy(
                            items = parsed,
                            unreadCounts = counts,
                            unread = counts.all,
                            creatorUnread = counts.creator,
                            total = total,
                            loading = false,
                        )
                    }
                }
            }
            if (!force && normalizedTab == "all" && lastLoadedAccountId == userId && System.currentTimeMillis() - lastLoadedAt < 45_000L && mutableState.value.error == null) {
                return@launch
            }
            mutableState.update {
                it.copy(
                    loading = it.items.isEmpty(),
                    refreshing = it.items.isNotEmpty(),
                    signedIn = true,
                    accountId = userId,
                    activeTab = normalizedTab,
                    error = null,
                )
            }
            runCatching { repository.loadNotifications(tab = normalizedTab, page = 1, limit = 30) }
                .onSuccess { data ->
                    if (generation != requestGeneration || runCatching { auth.current()?.userId }.getOrNull() != userId || mutableState.value.accountId != userId) {
                        return@onSuccess
                    }
                    val parsed = data.optJSONArray("items").jsonObjects().map(HeikaNotification::from)
                    val hasServerCounts = data.optJSONObject("unreadCounts") != null
                    val nextCounts = if (hasServerCounts || normalizedTab == "all") {
                        parseUnreadCounts(data, mutableState.value.unreadCounts, parsed)
                    } else {
                        val cur = mutableState.value.unreadCounts
                        val unreadInResponse = if (data.has("unread")) data.optInt("unread").coerceAtLeast(0) else null
                        when (normalizedTab) {
                            "creator" -> cur.copy(creator = data.optInt("creatorUnread", unreadInResponse ?: cur.creator).coerceAtLeast(0))
                            "system" -> cur.copy(system = unreadInResponse ?: cur.system)
                            "interaction" -> cur.copy(interaction = unreadInResponse ?: cur.interaction)
                            else -> cur
                        }
                    }
                    val total = data.optInt("total", parsed.size)
                    tabCache[normalizedTab] = parsed
                    tabTotalCache[normalizedTab] = total
                    mutableState.update {
                        it.copy(
                            items = parsed,
                            unreadCounts = nextCounts,
                            unread = nextCounts.all,
                            creatorUnread = nextCounts.creator,
                            total = total,
                            loading = false,
                            refreshing = false,
                        )
                    }
                    if (normalizedTab == "all") {
                        runCatching { repository.saveNotificationsCache(userId, data) }
                        lastLoadedAccountId = userId
                        lastLoadedAt = System.currentTimeMillis()
                    }
                }
                .onFailure { error ->
                    if (generation == requestGeneration && mutableState.value.accountId == userId) {
                        mutableState.update {
                            it.copy(
                                loading = false,
                                refreshing = false,
                                error = error.message ?: HeikaLocale.t("通知暂时无法加载"),
                            )
                        }
                    }
                }
        }
        loadJob = job
        loadAccountId = requestedAccountId
        job.invokeOnCompletion { if (loadJob == job) loadJob = null }
        return job
    }

    fun markAllRead(tab: String = mutableState.value.activeTab) = viewModelScope.launch(HeikaCoroutineGuard) {
        val normalizedTab = normalizeTab(tab)
        val previous = mutableState.value
        val prevCounts = previous.unreadCounts
        val nextCounts = when (normalizedTab) {
            "system" -> prevCounts.copy(
                system = 0,
                all = (prevCounts.all - prevCounts.system).coerceAtLeast(0),
            )
            "interaction" -> prevCounts.copy(
                interaction = 0,
                all = (prevCounts.all - prevCounts.interaction).coerceAtLeast(0),
            )
            "creator" -> prevCounts.copy(
                creator = 0,
                all = (prevCounts.all - prevCounts.creator).coerceAtLeast(0),
            )
            else -> NotificationUnreadCounts()
        }
        val shouldMark: (HeikaNotification) -> Boolean = { row ->
            normalizedTab == "all" || notificationBucketFor(row) == normalizedTab
        }
        tabCache.keys.toList().forEach { key ->
            tabCache[key] = tabCache[key].orEmpty().map { row ->
                if (row.readAt == null && shouldMark(row)) row.copy(readAt = "pending") else row
            }
        }
        mutableState.update { cur ->
            cur.copy(
                unreadCounts = nextCounts,
                unread = nextCounts.all,
                creatorUnread = nextCounts.creator,
                items = cur.items.map { row ->
                    if (row.readAt == null && shouldMark(row)) row.copy(readAt = "pending") else row
                },
            )
        }
        runCatching { repository.markNotification(all = true, tab = normalizedTab) }
            .onFailure { error -> mutableState.value = previous.copy(error = error.message ?: HeikaLocale.t("已读状态更新失败")) }
            .onSuccess { load(force = true, tab = mutableState.value.activeTab) }
    }

    fun markRead(id: String) {
        markReadMany(listOf(id))
    }

    fun markReadMany(ids: List<String>) = viewModelScope.launch(HeikaCoroutineGuard) {
        val cleanIds = ids.map { it.trim() }.filter { it.isNotBlank() }.distinct()
        if (cleanIds.isEmpty()) return@launch
        val idSet = cleanIds.toSet()
        val previous = mutableState.value
        val unreadMatches = previous.items.filter { it.id in idSet && it.readAt == null }
        if (unreadMatches.isEmpty()) return@launch

        var sysDec = 0
        var interDec = 0
        var creDec = 0
        unreadMatches.forEach { row ->
            when (notificationBucketFor(row)) {
                "system" -> sysDec++
                "creator" -> creDec++
                else -> interDec++
            }
        }
        val prevCounts = previous.unreadCounts
        val nextCounts = NotificationUnreadCounts(
            all = (prevCounts.all - unreadMatches.size).coerceAtLeast(0),
            system = (prevCounts.system - sysDec).coerceAtLeast(0),
            interaction = (prevCounts.interaction - interDec).coerceAtLeast(0),
            creator = (prevCounts.creator - creDec).coerceAtLeast(0),
        )
        tabCache.keys.toList().forEach { key ->
            tabCache[key] = tabCache[key].orEmpty().map { row ->
                if (row.id in idSet && row.readAt == null) row.copy(readAt = "pending") else row
            }
        }
        mutableState.update { cur ->
            cur.copy(
                unreadCounts = nextCounts,
                unread = nextCounts.all,
                creatorUnread = nextCounts.creator,
                items = cur.items.map { row ->
                    if (row.id in idSet && row.readAt == null) row.copy(readAt = "pending") else row
                },
            )
        }
        runCatching { repository.markNotification(ids = cleanIds) }
            .onFailure { error -> mutableState.value = previous.copy(error = error.message ?: HeikaLocale.t("已读状态更新失败")) }
            .onSuccess { load(force = true, tab = mutableState.value.activeTab) }
    }
}
