package com.heika.nativeapp.feature.notifications

import com.heika.nativeapp.ui.HeikaCoroutineGuard
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.HeikaNotification
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.jsonObjects
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.Job
import org.json.JSONObject

data class NotificationsUiState(
    val items: List<HeikaNotification> = emptyList(),
    val activeTab: String = "all",
    val unread: Int = 0,
    val creatorUnread: Int = 0,
    val total: Int = 0,
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val error: String? = null,
    val signedIn: Boolean = false,
    val accountId: String? = null,
)

@HiltViewModel
class NotificationsViewModel @Inject constructor(
    private val repository: HeikaRepository,
    private val auth: AuthRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(NotificationsUiState())
    val state = mutableState.asStateFlow()
    private val tabCache = HashMap<String, List<HeikaNotification>>()
    private var loadJob: Job? = null
    private var loadAccountId: String? = null
    private var lastLoadedAccountId: String? = null
    private var lastLoadedAt = 0L
    private var requestGeneration = 0L

    fun selectTab(tab: String) {
        val normalized = tab.takeIf { it in setOf("all", "creator", "interaction") } ?: "all"
        if (mutableState.value.activeTab == normalized) return
        val cached = tabCache[normalized]
        mutableState.update {
            it.copy(
                activeTab = normalized,
                items = cached ?: tabCache["all"] ?: it.items,
            )
        }
        load(force = true, tab = normalized)
    }

    fun load(force: Boolean = false, tab: String = mutableState.value.activeTab): Job {
        val normalizedTab = tab.takeIf { it in setOf("all", "creator", "interaction") } ?: "all"
        val requestedAccountId = auth.session.value?.userId
        if (!force && loadJob?.isActive == true && loadAccountId == requestedAccountId) return loadJob!!
        val generation = ++requestGeneration
        val job = viewModelScope.launch(HeikaCoroutineGuard) {
            val session = auth.restore()
            if (session == null) {
                tabCache.clear()
                mutableState.value = NotificationsUiState(loading = false, signedIn = false, activeTab = normalizedTab)
                return@launch
            }
            val userId = session.userId
            if (mutableState.value.accountId != userId) {
                tabCache.clear()
                mutableState.value = NotificationsUiState(accountId = userId, signedIn = true, activeTab = normalizedTab)
            }
            if (mutableState.value.items.isEmpty() && normalizedTab == "all") {
                runCatching { repository.cachedNotifications(userId) }.getOrNull()?.let { cached ->
                    if (generation != requestGeneration) return@launch
                    val parsed = cached.optJSONArray("items").jsonObjects().map(HeikaNotification::from)
                    tabCache["all"] = parsed
                    mutableState.update { it.copy(
                        items = parsed,
                        unread = cached.optInt("unread"), total = cached.optInt("total"), loading = false,
                    ) }
                }
            }
            if (!force && normalizedTab == "all" && lastLoadedAccountId == userId && System.currentTimeMillis() - lastLoadedAt < 45_000L && mutableState.value.error == null) return@launch
            mutableState.update { it.copy(loading = it.items.isEmpty(), refreshing = it.items.isNotEmpty(), signedIn = true, accountId = userId, activeTab = normalizedTab, error = null) }
            runCatching { repository.loadNotifications(tab = normalizedTab) }
                .onSuccess { data ->
                    if (generation != requestGeneration || runCatching { auth.current()?.userId }.getOrNull() != userId || mutableState.value.accountId != userId) return@onSuccess
                    val parsed = data.optJSONArray("items").jsonObjects().map(HeikaNotification::from)
                    tabCache[normalizedTab] = parsed
                    mutableState.update {
                        it.copy(
                            items = parsed,
                            unread = if (normalizedTab == "creator") it.unread else data.optInt("unread"),
                            creatorUnread = data.optInt("creatorUnread", it.creatorUnread),
                            total = data.optInt("total"), loading = false, refreshing = false,
                        )
                    }
                    if (normalizedTab == "all") {
                        runCatching { repository.saveNotificationsCache(userId, data) }
                        lastLoadedAccountId = userId
                        lastLoadedAt = System.currentTimeMillis()
                    }
                }
                .onFailure { error -> if (generation == requestGeneration && mutableState.value.accountId == userId) mutableState.update { it.copy(loading = false, refreshing = false, error = error.message ?: "通知暂时无法加载") } }
        }
        loadJob = job
        loadAccountId = requestedAccountId
        job.invokeOnCompletion { if (loadJob == job) loadJob = null }
        return job
    }

    fun markAllRead() = viewModelScope.launch(HeikaCoroutineGuard) {
        val previous = mutableState.value
        mutableState.update { it.copy(unread = 0, items = it.items.map { row -> row.copy(readAt = row.readAt ?: "pending") }) }
        runCatching { repository.markNotification(all = true) }
            .onFailure { error -> mutableState.value = previous.copy(error = error.message ?: "已读状态更新失败") }
            .onSuccess { load(force = true) }
    }

    fun markRead(id: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val previous = mutableState.value
        mutableState.update {
            it.copy(
                unread = (it.unread - if (it.items.any { row -> row.id == id && row.readAt == null }) 1 else 0).coerceAtLeast(0),
                items = it.items.map { row -> if (row.id == id) row.copy(readAt = "pending") else row },
            )
        }
        runCatching { repository.markNotification(id = id) }
            .onFailure { error -> mutableState.value = previous.copy(error = error.message ?: "已读状态更新失败") }
            .onSuccess { load(force = true) }
    }
}
