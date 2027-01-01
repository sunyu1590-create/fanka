package com.heika.nativeapp.feature.messages

import com.heika.nativeapp.data.HeikaLocale
import android.content.Context
import android.net.Uri
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import dagger.hilt.android.qualifiers.ApplicationContext
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.feature.profile.NativeBadge
import com.heika.nativeapp.data.jsonObjects
import com.heika.nativeapp.ui.NativePreferences
import com.heika.nativeapp.ui.ReadingBackgroundConfig
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn
import dagger.hilt.android.lifecycle.HiltViewModel
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.Call
import org.json.JSONObject

data class NativePeer(val id: String, val name: String, val avatar: String?, val bio: String, val badges: List<NativeBadge> = emptyList())

data class NativeConversation(
    val id: String,
    val peer: NativePeer,
    val latest: String,
    val unread: Int,
    val createdAt: String,
    val pinned: Boolean = false,
    val pinnedAt: String? = null,
    val muted: Boolean = false,
    val manualUnread: Boolean = false,
    val latestType: String = "text",
    val latestSafety: String? = null,
)

data class MessageReaction(val emoji: String, val count: Int, val mine: Boolean)

data class NativeMessage(
    val id: String,
    val conversationId: String,
    val senderId: String,
    val body: String,
    val createdAt: String,
    val messageType: String = "text",
    val mediaPath: String? = null,
    val mediaUrl: String? = null,
    val mediaExpiresAt: String? = null,
    val mediaExpiredAt: String? = null,
    val mediaKind: String? = null,
    val replyTo: String? = null,
    val editedAt: String? = null,
    val editCount: Int = 0,
    val recalled: Boolean = false,
    val safetyFlag: String? = null,
    val metadata: JSONObject? = null,
    val reactions: List<MessageReaction> = emptyList(),
    val riskLevel: Int = 0,
    val riskCategories: List<String> = emptyList(),
    val riskEventId: String? = null,
    val riskRuleVersion: String? = null,
)

data class PendingMessage(
    val nonce: String,
    val conversationId: String,
    val body: String,
    val failed: Boolean = false,
    val replyTo: String? = null,
    val kind: String = "text",
    val createdAtMs: Long = System.currentTimeMillis(),
)

/** 私聊上传中的附件任务：气泡内展示进度条、速度与预计剩余时间。 */
data class PendingUpload(
    val nonce: String,
    val conversationId: String,
    val name: String,
    val size: Long,
    val kind: String,
    val percent: Int = 0,
    val loaded: Long = 0,
    val total: Long = 0,
    val speed: Long = 0,
    val etaSeconds: Long = 0,
    val status: String = "uploading",
    val error: String? = null,
)

/** 上传速度采样器：用最近数秒窗口的平均速度，避免瞬时抖动。 */
internal class UploadSpeedMeter(private val windowMs: Long = 3000) {
    private val samples = ArrayDeque<Pair<Long, Long>>()

    fun update(loaded: Long, total: Long, now: Long = System.currentTimeMillis()): Triple<Int, Long, Long> {
        samples.addLast(now to loaded)
        while (samples.size > 2 && now - samples.first().first > windowMs) samples.removeFirst()
        val first = samples.first()
        val last = samples.last()
        val seconds = maxOf(1L, last.first - first.first) / 1000.0
        val speed = ((last.second - first.second).coerceAtLeast(0L) / seconds).toLong()
        val percent = if (total > 0) ((loaded * 100L) / total).toInt().coerceIn(0, 100) else 0
        val eta = if (speed > 512) (total - loaded).coerceAtLeast(0L) / speed else 0L
        return Triple(percent, speed, eta)
    }
}

internal fun formatUploadBytes(bytes: Long): String {
    if (bytes <= 0L) return HeikaLocale.t("大小未知")
    val value = bytes.coerceAtLeast(0L)
    return when {
        value < 1024 -> "$value B"
        value < 1024 * 1024 -> "%.1f KB".format(value / 1024.0)
        else -> "%.1f MB".format(value / 1024.0 / 1024.0)
    }
}

internal fun formatUploadSpeed(bytesPerSecond: Long): String {
    val value = bytesPerSecond.coerceAtLeast(0L)
    return when {
        value <= 0L -> HeikaLocale.t("计算中")
        value < 1024 -> "$value B/s"
        value < 1024 * 1024 -> "${value / 1024} KB/s"
        else -> "%.1f MB/s".format(value / 1024.0 / 1024.0)
    }
}

internal fun formatUploadEta(seconds: Long): String {
    val value = seconds.coerceAtLeast(0L)
    return when {
        value <= 0L -> HeikaLocale.t("即将完成")
        value < 60 -> HeikaLocale.t("剩余 ${value + 1} 秒")
        else -> HeikaLocale.t("剩余 ${value / 60} 分 ${value % 60} 秒")
    }
}

data class ChatSettings(
    val pinned: Boolean = false,
    val pinnedAt: String? = null,
    val muted: Boolean = false,
    val archived: Boolean = false,
    val manualUnread: Boolean = false,
    val keepArchived: Boolean = false,
    val theme: String? = null,
    val backgroundPath: String? = null,
    val bubbleColor: String? = null,
    val fontScale: Float = 1f,
)

data class ChatSearchHit(
    val id: String,
    val conversationId: String,
    val senderId: String,
    val body: String,
    val createdAt: String,
    val messageType: String,
    val mediaPath: String?,
    val safetyFlag: String?,
    val peerName: String,
    val peerAvatar: String?,
)

data class ChatMediaItem(
    val id: String,
    val senderId: String,
    val body: String,
    val createdAt: String,
    val messageType: String,
    val mediaPath: String?,
    val metadata: JSONObject?,
    val url: String?,
)

data class ChatRequest(
    val id: String,
    val senderId: String,
    val recipientId: String,
    val body: String,
    val mediaPath: String?,
    val safetyFlag: String?,
    val status: String,
    val createdAt: String,
    val peer: NativePeer,
    val riskLevel: Int = 0,
    val riskCategories: List<String> = emptyList(),
    val riskEventId: String? = null,
)

data class ChatFavorite(
    val messageId: String,
    val favoritedAt: String,
    val message: NativeMessage?,
    val peerId: String?,
    val unavailable: Boolean,
)

data class ChatPrivacy(
    val dmPermission: String = "everyone",
    val readReceipt: Boolean = true,
    val typingIndicator: Boolean = true,
    val onlineVisibility: String = "everyone",
    val externalContactNotice: Boolean = true,
    val privacyNotice: Boolean = true,
    val linkProtection: Boolean = true,
    val harassmentFilter: Boolean = true,
    val enhancedPrivacy: Boolean = false,
)

/** 聊天装扮：主题、气泡色与字号，按账号保存在 DataStore。 */
data class ChatDecoration(
    val theme: String = "graphite",
    val bubble: String = "default",
    val scale: Float = 1f,
) {
    companion object {
        val THEMES = listOf("graphite", "paper", "ocean", "twilight")
        val THEME_NAMES = mapOf(
            "graphite" to HeikaLocale.t("石墨黑"), "paper" to HeikaLocale.t("纸质白"), "ocean" to HeikaLocale.t("深海蓝"), "twilight" to HeikaLocale.t("暮光紫"),
        )
        val BUBBLES = listOf("default", "amber", "teal", "violet")
        val BUBBLE_NAMES = mapOf(
            "default" to HeikaLocale.t("默认"), "amber" to HeikaLocale.t("琥珀"), "teal" to HeikaLocale.t("青灰"), "violet" to HeikaLocale.t("暮紫"),
        )
        val SCALES = listOf(0.9f, 1f, 1.1f, 1.2f)
        fun normalizeTheme(value: String?) = value?.takeIf { it in THEMES } ?: "graphite"
        fun normalizeBubble(value: String?) = value?.takeIf { it in BUBBLES } ?: "default"
        fun normalizeScale(value: Float) = value.takeIf { it in SCALES } ?: 1f
    }
}

data class ChatPickerItem(
    val id: String,
    val type: String,
    val title: String,
    val subtitle: String?,
    val cover: String?,
) {
    val key: String get() = "$type:$id"
}

data class ScanPrompt(
    val text: String,
    val redacted: String,
    val labels: List<String>,
    val severity: Int,
    val level: Int = 1,
    val categories: List<String> = emptyList(),
    val title: String = "",
    val body: String = "",
    val nonce: String = UUID.randomUUID().toString(),
    val replyToId: String? = null,
)

data class MessagesState(
    val conversations: List<NativeConversation> = emptyList(),
    val messages: List<NativeMessage> = emptyList(),
    val pendingMessages: List<PendingMessage> = emptyList(),
    val uploadTasks: List<PendingUpload> = emptyList(),
    val historyHasMore: Boolean = false,
    val loadingHistory: Boolean = false,
    val people: List<NativePeer> = emptyList(),
    val activeId: String? = null,
    val activePeer: NativePeer? = null,
    val userId: String? = null,
    val currentUserAvatarUrl: String? = null,
    val query: String = "",
    val searchingPeople: Boolean = false,
    val draft: String = "",
    val loading: Boolean = true,
    val sending: Boolean = false,
    val error: String? = null,
    // Chat 2.0
    val activeSettings: ChatSettings? = null,
    val replyTo: NativeMessage? = null,
    val editing: NativeMessage? = null,
    val multiSelect: Boolean = false,
    val selectedIds: Set<String> = emptySet(),
    val favoriteIds: Set<String> = emptySet(),
    val decoration: ChatDecoration = ChatDecoration(),
    val searchResults: List<ChatSearchHit> = emptyList(),
    val searchingMessages: Boolean = false,
    val mediaItems: List<ChatMediaItem> = emptyList(),
    val mediaKind: String = "all",
    val loadingMedia: Boolean = false,
    val requestsReceived: List<ChatRequest> = emptyList(),
    val requestsSent: List<ChatRequest> = emptyList(),
    val pendingRequestCount: Int = 0,
    val loadingRequests: Boolean = false,
    val favorites: List<ChatFavorite> = emptyList(),
    val loadingFavorites: Boolean = false,
    val privacy: ChatPrivacy? = null,
    val loadingPrivacy: Boolean = false,
    // 八宫格与统一资源选择器
    val toolsOpen: Boolean = false,
    val pickerCategory: String? = null,
    val pickerItems: List<ChatPickerItem> = emptyList(),
    val pickerSelected: Set<String> = emptySet(),
    val pickerSelectedItems: Map<String, ChatPickerItem> = emptyMap(),
    val pickerLoading: Boolean = false,
    val pickerHasMore: Boolean = false,
    val pickerPage: Int = 1,
    val pickerError: String? = null,
    val pickerQuery: String = "",
    val pickerResults: Map<String, String> = emptyMap(),
    val pickerNonces: Map<String, String> = emptyMap(),
    val scanPrompt: ScanPrompt? = null,
    val uploading: Boolean = false,
    val uploadProgress: Int = 0,
    val uploadLabel: String? = null,
    val localKeepVersion: Int = 0,
    // 系统通知（官方公告）未读摘要：并入消息页未读统计，入口行也用它做副标题。
    val notificationUnread: Int = 0,
    val notificationLatestTitle: String? = null,
    val notificationLatestTime: String? = null,
)

@HiltViewModel
class MessagesViewModel @Inject constructor(
    private val repository: HeikaRepository,
    private val appsRepository: AppsRepository,
    private val auth: AuthRepository,
    private val preferences: NativePreferences,
    @ApplicationContext private val appContext: Context,
) : ViewModel() {
    private val mutableState = MutableStateFlow(MessagesState())

    private data class UploadRetryUri(
        val uri: Uri,
        val fileName: String,
        val mimeType: String,
        val fileSize: Long,
    )

    private val uploadLock = Any()

    /** 流式文件上传失败后用于重试的 URI 元信息（不入 Compose 状态，避免重组开销）。 */
    private val uploadRetryUris = mutableMapOf<String, UploadRetryUri>()

    /** 兼容旧版图片上传失败重试的原始字节（仅用于图片消息）。 */
    private val uploadRetryBytes = mutableMapOf<String, ByteArray>()

    /** 进行中的上传请求与协程，支持气泡内即时取消。 */
    private val uploadCalls = mutableMapOf<String, Call>()
    private val uploadJobs = mutableMapOf<String, Job>()
    val state = mutableState.asStateFlow()
    val chatBackground: StateFlow<ReadingBackgroundConfig> = preferences.chatBackground.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = ReadingBackgroundConfig(),
    )
    fun setChatBackground(config: ReadingBackgroundConfig) = viewModelScope.launch(HeikaCoroutineGuard) {
        preferences.setChatBackground(config)
    }
    private var searchJob: Job? = null
    private var openingPeerId: String? = null
    private var authInitialized = false
    private var observedUserId: String? = null
    private var pollingJob: Job? = null
    private val sendMutex = Mutex()
    private val sendInFlight = AtomicBoolean(false)
    @Volatile private var lastSendAtMs = 0L
    private val inboxMutex = Mutex()
    private val conversationMutex = Mutex()
    private var conversationGeneration = 0L
    @Volatile private var pendingConversationId: String? = null
    private var retryReadFor: String? = null
    private var avatarLookupAttemptedFor: String? = null
    private var decorLoadedFor: String? = null
    private var requestsCheckedFor: String? = null

    init {
        viewModelScope.launch(HeikaCoroutineGuard) {
            auth.session.collect { session ->
                if (!authInitialized) return@collect
                val currentUserId = mutableState.value.userId
                if (currentUserId != session?.userId && observedUserId != session?.userId) {
                    // Account switch: drop all account-scoped cache before loading the new one.
                    cancelAllUploads()
                    currentUserId?.let { previous -> runCatching { repository.clearUserCache(previous) } }
                    pollingJob?.cancel()
                    conversationGeneration++
                    retryReadFor = null
                    observedUserId = session?.userId
                    avatarLookupAttemptedFor = null
                    decorLoadedFor = null
                    requestsCheckedFor = null
                    mutableState.value = MessagesState(loading = session != null, userId = session?.userId, error = if (session == null) HeikaLocale.t("登录后查看私信") else null)
                    if (session != null) {
                        loadDecoration(session.userId)
                        load()
                    }
                }
            }
        }
    }

    fun load(initialConversation: String? = null) = viewModelScope.launch(HeikaCoroutineGuard) {
        val session = runCatching { auth.current() }.getOrNull()
        if (!authInitialized) {
            authInitialized = true
            observedUserId = session?.userId
        }
        if (session == null) {
            mutableState.value = MessagesState(loading = false, error = HeikaLocale.t("登录后查看私信"))
            return@launch
        }
        if (!inboxMutex.tryLock()) return@launch
        val requestUser = session.userId
        try {
            if (mutableState.value.userId != requestUser) {
                conversationGeneration++
                mutableState.value = MessagesState(userId = requestUser, loading = true)
            }
            if (decorLoadedFor != requestUser) loadDecoration(requestUser)
            loadNotificationSummary()
            if (avatarLookupAttemptedFor != requestUser) {
                avatarLookupAttemptedFor = requestUser
                viewModelScope.launch(HeikaCoroutineGuard) {
                    runCatching { repository.myProfile() }.onSuccess { data ->
                        val profile = data.optJSONObject("profile") ?: data
                        val avatar = profile.optString("avatar_url").takeIf(String::isNotBlank)
                        if (runCatching { auth.current()?.userId }.getOrNull() == requestUser) {
                            mutableState.update { if (it.userId == requestUser) it.copy(currentUserAvatarUrl = avatar) else it }
                        }
                    }
                }
            }
            if (mutableState.value.conversations.isEmpty()) {
                val cached = runCatching { repository.cachedInbox(requestUser) }.getOrNull()
                if (cached != null && mutableState.value.userId == requestUser) {
                    mutableState.update { it.copy(conversations = parseInbox(cached), loading = false) }
                }
            }
            mutableState.update { it.copy(userId = requestUser, loading = it.conversations.isEmpty(), error = null) }
            runCatching { repository.inbox() }
                .onSuccess { data ->
                    if (runCatching { auth.current()?.userId }.getOrNull() != requestUser) return@onSuccess
                    val items = parseInbox(data)
                    mutableState.update { it.copy(conversations = items, loading = false, error = null) }
                    runCatching { repository.saveInboxCache(requestUser, data) }
                    if (requestsCheckedFor != requestUser) {
                        requestsCheckedFor = requestUser
                        loadRequests()
                    }
                    if (!initialConversation.isNullOrBlank() && mutableState.value.activeId != initialConversation) {
                        val existing = items.firstOrNull { it.id == initialConversation }
                        conversationGeneration++
                        mutableState.update { it.copy(activeId = initialConversation, activePeer = existing?.peer) }
                        loadConversation(initialConversation)
                    }
                }
                .onFailure { error ->
                    if (runCatching { auth.current()?.userId }.getOrNull() == requestUser) {
                        mutableState.update { it.copy(loading = false, error = error.message ?: HeikaLocale.t("消息列表加载失败")) }
                    }
                }
        } finally {
            inboxMutex.unlock()
        }
    }

    fun refreshActive(force: Boolean = false) = viewModelScope.launch(HeikaCoroutineGuard) {
        val id = mutableState.value.activeId ?: return@launch
        loadConversation(id, forceRefresh = force)
        loadActiveSettings(id)
    }

    /**
     * 系统通知（官方公告）未读摘要：并入消息页的未读统计与列表首行入口。
     * 复用通知接口的本地缓存先显示，再拉最新；只保留最新一条作为入口副标题。
     */
    fun loadNotificationSummary() = viewModelScope.launch(HeikaCoroutineGuard) {
        val userId = runCatching { auth.current()?.userId }.getOrNull() ?: return@launch
        runCatching { repository.cachedNotifications(userId) }.getOrNull()?.let { cached ->
            if (runCatching { auth.current()?.userId }.getOrNull() == userId) applyNotificationSummary(cached)
        }
        runCatching { repository.loadNotifications() }
            .onSuccess { data ->
                if (runCatching { auth.current()?.userId }.getOrNull() != userId) return@onSuccess
                applyNotificationSummary(data)
                runCatching { repository.saveNotificationsCache(userId, data) }
            }
    }

    private fun applyNotificationSummary(data: JSONObject) {
        val unread = data.optInt("unread")
        val items = runCatching { data.optJSONArray("items").jsonObjects() }.getOrDefault(emptyList())
        val latest = items.firstOrNull { row -> row.optString("read_at").isNullOrBlank() || row.isNull("read_at") } ?: items.firstOrNull()
        val title = latest?.optString("title")?.takeIf(String::isNotBlank)
        val createdAt = latest?.optString("created_at")?.takeIf(String::isNotBlank)
        mutableState.update {
            if (it.userId == null) it else it.copy(
                notificationUnread = unread,
                notificationLatestTitle = title,
                notificationLatestTime = createdAt,
            )
        }
    }

    fun startForegroundSync() {
        if (pollingJob?.isActive == true) return
        pollingJob = viewModelScope.launch(HeikaCoroutineGuard) {
            while (true) {
                val active = mutableState.value.activeId
                if (active == null) load() else refreshActive(force = true)
                delay(if (active == null) 15_000 else 3_500)
            }
        }
    }

    fun stopForegroundSync() { pollingJob?.cancel(); pollingJob = null }

    private suspend fun loadConversation(id: String, forceRefresh: Boolean = false) {
        // 慢网络下会话请求会排队，这里用循环而不是递归重试，
        // 避免 generation 连续变化时堆栈无限增长导致崩溃。
        var target: String? = id
        var hops = 0
        while (target != null && hops < 3) {
            hops++
            target = loadConversationOnce(target, forceRefresh)
        }
    }

    private suspend fun loadConversationOnce(id: String, forceRefresh: Boolean = false): String? {
        if (!conversationMutex.tryLock()) { pendingConversationId = id; return null }
        val requestGeneration = conversationGeneration
        val requestUserId = mutableState.value.userId
        try {
            // Cache-first + SWR（秒出缓存并立即向云端同步最新消息，避免点进会话还要等轮询才看到新消息）。
            if (requestUserId != null) {
                val cached = runCatching { repository.cachedConversation(requestUserId, id) }.getOrNull()
                if (cached != null && requestGeneration == conversationGeneration && mutableState.value.activeId == id) {
                    val cachedRows = parseMessages(cached)
                    if (cachedRows.isNotEmpty()) {
                        mutableState.update { state ->
                            if (state.activeId != id || state.messages.any { it.conversationId == id }) state
                            else state.copy(messages = cachedRows.sortedBy { it.createdAt }, loading = false, error = null)
                        }
                    }
                }
            }
            runCatching { repository.conversation(id) }.onSuccess { data ->
                if (requestGeneration != conversationGeneration || mutableState.value.activeId != id || mutableState.value.userId != requestUserId) return@onSuccess
                saveConversationCache(requestUserId, id, data)
                val rows = parseMessages(data)
                val existingIds = mutableState.value.messages.asSequence().filter { it.conversationId == id }.map { it.id }.toSet()
                val userId = requestUserId
                val receivedNewMessage = rows.any { it.senderId != userId && it.id !in existingIds }
                mutableState.update { state ->
                    if (state.activeId != id) return@update state
                    val messages = (state.messages + rows).distinctBy { it.id }.sortedBy { it.createdAt }
                    state.copy(messages = messages, historyHasMore = data.optBoolean("has_more"), loadingHistory = false, loading = false, error = null)
                }
                loadReactions(id)
                keepMessagesLocally(rows)
                val hasUnread = mutableState.value.conversations.any { it.id == id && it.unread > 0 }
                if (receivedNewMessage || hasUnread || retryReadFor == id) {
                    runCatching { repository.markConversationRead(id) }
                        .onSuccess {
                            retryReadFor = null
                            mutableState.update { state ->
                                if (state.activeId != id) state else state.copy(conversations = state.conversations.map { row ->
                                    if (row.id == id) row.copy(unread = 0, manualUnread = false) else row
                                })
                            }
                        }
                    .onFailure { retryReadFor = id }
                }
            }.onFailure { error ->
                if (requestGeneration == conversationGeneration && mutableState.value.activeId == id) {
                    mutableState.update { it.copy(loading = false, error = error.message ?: HeikaLocale.t("会话加载失败")) }
                }
            }
        } finally {
            conversationMutex.unlock()
        }
        val pending = pendingConversationId
        pendingConversationId = null
        val active = mutableState.value.activeId
        return when {
            pending != null && pending == active -> pending
            requestGeneration != conversationGeneration && active != null -> active
            else -> null
        }
    }

    private fun saveConversationCache(userId: String?, id: String, data: JSONObject) {
        if (userId.isNullOrBlank()) return
        viewModelScope.launch(HeikaCoroutineGuard) { runCatching { repository.saveConversationCache(userId, id, data) } }
    }

    fun loadOlderMessages() = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutableState.value
        val id = current.activeId ?: return@launch
        val before = current.messages.firstOrNull()?.createdAt ?: return@launch
        if (!current.historyHasMore || current.loadingHistory) return@launch
        mutableState.update { it.copy(loadingHistory = true) }
        runCatching { repository.conversation(id, before) }.onSuccess { data ->
            val older = parseMessages(data)
            mutableState.update { state ->
                if (state.activeId != id) state else state.copy(messages = (older + state.messages).distinctBy { it.id }.sortedBy { it.createdAt }, historyHasMore = data.optBoolean("has_more"), loadingHistory = false)
            }
        }.onFailure { error -> mutableState.update { it.copy(loadingHistory = false, error = error.message ?: HeikaLocale.t("更早消息加载失败")) } }
    }

    fun search(query: String) {
        mutableState.update { it.copy(query = query.take(60), people = emptyList(), error = null, searchingPeople = query.trim().length >= 2) }
        searchJob?.cancel()
        if (query.trim().length < 2) { mutableState.update { it.copy(people = emptyList(), searchingPeople = false) }; return }
        val requested = query.trim().take(60)
        searchJob = viewModelScope.launch(HeikaCoroutineGuard) {
            delay(250)
            runCatching { repository.searchPeople(requested) }.onSuccess { data ->
                if (mutableState.value.query.trim() != requested) return@onSuccess
                val people = data.optJSONArray("items").jsonObjects().map(::parsePeer).filter { it.id.isNotBlank() }.distinctBy { it.id }
                mutableState.update { it.copy(people = people, searchingPeople = false) }
            }.onFailure { error -> if (mutableState.value.query.trim() == requested) mutableState.update { it.copy(searchingPeople = false, error = error.message ?: HeikaLocale.t("用户搜索失败")) } }
        }
    }

    fun reportError(message: String) = mutableState.update { it.copy(error = message) }

    fun setQuery(query: String) = mutableState.update { it.copy(query = query.take(60), people = emptyList(), searchingPeople = false, error = null) }

    fun openPeer(peer: NativePeer) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (openingPeerId == peer.id || mutableState.value.activePeer?.id == peer.id) return@launch
        openingPeerId = peer.id
        try {
            mutableState.update { it.copy(loading = true, error = null) }
            val result = runCatching { repository.openConversation(peer.id) }
            result.onSuccess { data ->
                val id = data.optString("conversation_id")
                if (id.isBlank()) mutableState.update { it.copy(loading = false, error = HeikaLocale.t("会话未创建")) }
                else {
                    mutableState.update { it.copy(activeId = id, activePeer = peer, messages = emptyList(), loading = false, replyTo = null) }
                    conversationGeneration++
                    loadConversation(id)
                    loadActiveSettings(id)
                    load()
                }
            }.onFailure { error -> mutableState.update { it.copy(loading = false, error = error.message ?: HeikaLocale.t("无法打开会话")) } }
        } finally {
            openingPeerId = null
        }
    }

    fun startWithPeer(userId: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (userId.isBlank()) return@launch
        runCatching { repository.profile(userId) }.onSuccess { data ->
            val peer = parsePeer(data.optJSONObject("profile") ?: JSONObject())
            if (peer.id.isNotBlank()) openPeer(peer) else mutableState.update { it.copy(error = HeikaLocale.t("用户不存在")) }
        }.onFailure { error -> mutableState.update { it.copy(loading = false, error = error.message ?: HeikaLocale.t("无法打开用户资料")) } }
    }

    fun openConversation(item: NativeConversation) = openConversationInternal(item.id, item.peer)

    fun openConversationById(id: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (id.isBlank()) return@launch
        val item = mutableState.value.conversations.firstOrNull { it.id == id }
        if (item != null) {
            openConversationInternal(id, item.peer)
        } else {
            runCatching { repository.inbox() }.onSuccess { data ->
                parseInbox(data).firstOrNull { it.id == id }?.let { openConversationInternal(id, it.peer) }
                    ?: mutableState.update { it.copy(error = HeikaLocale.t("会话不存在或已归档")) }
            }.onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("会话打开失败")) } }
        }
    }

    private fun openConversationInternal(id: String, peer: NativePeer?) = viewModelScope.launch(HeikaCoroutineGuard) {
        conversationGeneration++
        retryReadFor = null
        mutableState.update {
            it.copy(
                activeId = id, activePeer = peer, messages = emptyList(), loading = true, error = null,
                replyTo = null, editing = null, multiSelect = false, selectedIds = emptySet(),
            )
        }
        loadConversation(id)
        loadActiveSettings(id)
    }

    fun closeConversation() {
        conversationGeneration++
        retryReadFor = null
        mutableState.update {
            it.copy(activeId = null, activePeer = null, messages = emptyList(), draft = "",
                replyTo = null, editing = null, multiSelect = false, selectedIds = emptySet())
        }
    }
    fun setDraft(value: String) = mutableState.update { it.copy(draft = value.take(2000)) }
    fun setReplyTo(message: NativeMessage?) = mutableState.update { it.copy(replyTo = message) }

    fun send() {
        val nowMs = System.nanoTime() / 1_000_000L
        if (lastSendAtMs != 0L && nowMs - lastSendAtMs < 300L) return
        if (!sendInFlight.compareAndSet(false, true)) return
        val current = mutableState.value
        val id = current.activeId
        val text = current.draft.trim()
        val replyObj = current.replyTo
        val replyId = replyObj?.id
        val peerId = current.activePeer?.id
        if (id == null || text.isEmpty() || current.sending) {
            sendInFlight.set(false)
            return
        }
        lastSendAtMs = nowMs
        val nonce = UUID.randomUUID().toString()
        // Frame-0 optimistic update: clear draft, set sending, insert bubble immediately.
        mutableState.update { s ->
            s.copy(
                draft = "",
                replyTo = null,
                sending = true,
                error = null,
                pendingMessages = s.pendingMessages.filterNot { it.nonce == nonce } +
                    PendingMessage(nonce = nonce, conversationId = id, body = text, replyTo = replyId, kind = "text"),
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            try {
                val scan = runCatching { repository.scanMessage(text, peerId) }.getOrNull()
                if (mutableState.value.activeId != id) {
                    mutableState.update { s ->
                        s.copy(
                            sending = false,
                            pendingMessages = s.pendingMessages.filterNot { it.nonce == nonce },
                        )
                    }
                    return@launch
                }
                val level = (scan?.optInt("level") ?: 0).coerceIn(0, 3)
                if (scan != null && (level > 0 || scan.optBoolean("requires_confirm"))) {
                    val redactions = scan.optJSONArray("redactions")
                    val labels = buildList {
                        if (redactions != null) for (i in 0 until redactions.length()) {
                            redactions.optJSONObject(i)?.optString("label")?.takeIf(String::isNotBlank)?.let(::add)
                        }
                    }.distinct().take(3)
                    val categories = buildList {
                        val arr = scan.optJSONArray("categories")
                        if (arr != null) for (i in 0 until arr.length()) {
                            arr.optString(i).takeIf(String::isNotBlank)?.let(::add)
                        }
                    }
                    val notice = scan.optJSONObject("notice")
                    mutableState.update { s ->
                        s.copy(
                            sending = false,
                            draft = if (s.draft.isBlank()) text else s.draft,
                            replyTo = s.replyTo ?: replyObj,
                            pendingMessages = s.pendingMessages.filterNot { it.nonce == nonce },
                            scanPrompt = ScanPrompt(
                                text = text,
                                redacted = scan.optString("redacted").ifBlank { text },
                                labels = labels,
                                severity = (if (redactions == null) 0 else (0 until redactions.length()).maxOfOrNull { i -> redactions.optJSONObject(i)?.optInt("severity") ?: 0 } ?: 0),
                                level = level.coerceAtLeast(1),
                                categories = categories,
                                title = notice?.optString("title").orEmpty(),
                                body = notice?.optString("body").orEmpty(),
                                nonce = nonce,
                                replyToId = replyId,
                            ),
                        )
                    }
                    return@launch
                }
                sendWithNonce(id, text, nonce, replyId, "text")
            } finally {
                sendInFlight.set(false)
            }
        }
    }

    fun sendConfirmed() {
        if (!sendInFlight.compareAndSet(false, true)) return
        val current = mutableState.value
        val prompt = current.scanPrompt
        val id = current.activeId
        if (prompt == null || id == null) {
            sendInFlight.set(false)
            return
        }
        val replyId = prompt.replyToId ?: current.replyTo?.id
        lastSendAtMs = System.nanoTime() / 1_000_000L
        mutableState.update { s ->
            s.copy(
                scanPrompt = null,
                draft = if (s.draft.trim() == prompt.text) "" else s.draft,
                replyTo = null,
                sending = true,
                error = null,
                pendingMessages = s.pendingMessages.filterNot { it.nonce == prompt.nonce } +
                    PendingMessage(nonce = prompt.nonce, conversationId = id, body = prompt.text, replyTo = replyId, kind = "text"),
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            try {
                sendWithNonce(id, prompt.text, prompt.nonce, replyId, "text", confirmed = true)
            } finally {
                sendInFlight.set(false)
            }
        }
    }

    fun sendRedacted() {
        if (!sendInFlight.compareAndSet(false, true)) return
        val current = mutableState.value
        val prompt = current.scanPrompt
        val id = current.activeId
        if (prompt == null || id == null) {
            sendInFlight.set(false)
            return
        }
        val replyId = prompt.replyToId ?: current.replyTo?.id
        lastSendAtMs = System.nanoTime() / 1_000_000L
        mutableState.update { s ->
            s.copy(
                scanPrompt = null,
                draft = if (s.draft.trim() == prompt.text) "" else s.draft,
                replyTo = null,
                sending = true,
                error = null,
                pendingMessages = s.pendingMessages.filterNot { it.nonce == prompt.nonce } +
                    PendingMessage(nonce = prompt.nonce, conversationId = id, body = prompt.redacted, replyTo = replyId, kind = "text"),
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            try {
                sendWithNonce(id, prompt.redacted, prompt.nonce, replyId, "text")
            } finally {
                sendInFlight.set(false)
            }
        }
    }

    fun dismissPendingMessage(nonce: String) {
        mutableState.update { s ->
            s.copy(pendingMessages = s.pendingMessages.filterNot { it.nonce == nonce })
        }
    }

    fun dismissScanPrompt() = mutableState.update { it.copy(scanPrompt = null) }

    fun toggleTools() = mutableState.update { it.copy(toolsOpen = !it.toolsOpen) }
    fun closeTools() = mutableState.update { it.copy(toolsOpen = false, pickerCategory = null, pickerItems = emptyList(), pickerSelected = emptySet(), pickerSelectedItems = emptyMap(), pickerResults = emptyMap(), pickerNonces = emptyMap(), pickerError = null) }

    fun openPicker(category: String) {
        mutableState.update {
            it.copy(toolsOpen = true, pickerCategory = category, pickerItems = emptyList(),
                pickerPage = 1, pickerHasMore = false, pickerError = null)
        }
        loadPicker(1, false)
    }

    fun backFromPicker() = mutableState.update { it.copy(pickerCategory = null, pickerItems = emptyList(), pickerError = null) }

    private fun loadPicker(page: Int, append: Boolean) {
        val current = mutableState.value
        val category = current.pickerCategory ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(pickerLoading = true, pickerError = null) }
            if (category == "apps") {
                runCatching { appsRepository.list(view = "discover", query = mutableState.value.pickerQuery, page = page) }
                    .onSuccess { res ->
                        val items = res.items.map { app ->
                            ChatPickerItem(
                                id = app.id,
                                type = "app",
                                title = app.name,
                                subtitle = app.tagline.ifBlank { app.category?.name ?: "HEIKA APPS" },
                                cover = app.iconUrl,
                            )
                        }
                        mutableState.update {
                            if (it.pickerCategory != category) it else it.copy(
                                pickerItems = if (append) (it.pickerItems + items).distinctBy(ChatPickerItem::key) else items,
                                pickerLoading = false, pickerPage = page,
                                pickerHasMore = res.items.size >= 24,
                            )
                        }
                    }
                    .onFailure { error -> mutableState.update { it.copy(pickerLoading = false, pickerError = error.message ?: HeikaLocale.t("应用加载失败")) } }
                return@launch
            }
            runCatching { repository.pickerResources(category, page, mutableState.value.pickerQuery) }
                .onSuccess { data ->
                    val items = data.optJSONArray("items")?.let { array ->
                        (0 until array.length()).mapNotNull { index ->
                            val row = array.optJSONObject(index) ?: return@mapNotNull null
                            val id = row.optString("id"); val type = row.optString("type")
                            if (id.isBlank() || type.isBlank()) null else ChatPickerItem(
                                id = id, type = type, title = row.optString("title").ifBlank { "未命名内容" },
                                subtitle = listOf(row.optString("author"), row.optString("meta")).filter { it.isNotBlank() }.joinToString(" · ").ifBlank { null },
                                cover = row.optNullableString("cover"),
                            )
                        }
                    } ?: emptyList()
                    mutableState.update {
                        if (it.pickerCategory != category) it else it.copy(
                            pickerItems = if (append) (it.pickerItems + items).distinctBy(ChatPickerItem::key) else items,
                            pickerLoading = false, pickerPage = page,
                            pickerHasMore = data.optBoolean("has_more"),
                        )
                    }
                }
                .onFailure { error -> mutableState.update { it.copy(pickerLoading = false, pickerError = error.message ?: HeikaLocale.t("资源加载失败")) } }
        }
    }

    fun searchPicker(value: String) {
        mutableState.update { it.copy(pickerQuery = value.take(40)) }
        loadPicker(1, false)
    }

    fun loadMorePicker() {
        val current = mutableState.value
        if (current.pickerLoading || !current.pickerHasMore) return
        loadPicker(current.pickerPage + 1, true)
    }

    fun retryPicker() = loadPicker(1, false)

    fun clearPickerSelection() = mutableState.update { it.copy(pickerSelected = emptySet(), pickerSelectedItems = emptyMap(), pickerResults = emptyMap(), pickerNonces = emptyMap()) }

    fun togglePickerItem(item: ChatPickerItem) = mutableState.update {
        val selected = if (item.key in it.pickerSelected) it.pickerSelected - item.key else it.pickerSelected + item.key
        val selectedItems = it.pickerSelectedItems.toMutableMap()
        if (item.key in selected) selectedItems[item.key] = item else selectedItems.remove(item.key)
        it.copy(pickerSelected = selected, pickerSelectedItems = selectedItems)
    }

    fun sendPicked(note: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutableState.value
        if (current.uploading) return@launch
        val id = current.activeId ?: return@launch
        val peerId = current.activePeer?.id ?: return@launch
        val chosen = current.pickerSelectedItems.values.filter { it.key in current.pickerSelected && current.pickerResults[it.key] != "" }
        if (chosen.isEmpty()) return@launch
        val nonces = current.pickerNonces.toMutableMap()
        chosen.forEach { item -> if (nonces[item.key].isNullOrBlank()) nonces[item.key] = UUID.randomUUID().toString() }
        mutableState.update { it.copy(pickerNonces = nonces.toMap()) }
        mutableState.update { it.copy(uploading = true, pickerError = null) }
        val results = mutableState.value.pickerResults.toMutableMap()
        for (item in chosen) {
            val response = runCatching {
                repository.shareToChat(peerId, item.type, item.id, note, nonces.getValue(item.key))
            }
            val payload = response.getOrNull()
            val failed = payload?.optJSONArray("results")?.optJSONObject(0)?.optBoolean("ok") == false
            results[item.key] = if (response.isSuccess && !failed) "" else (payload?.optJSONArray("results")?.optJSONObject(0)?.optString("error")?.ifBlank { null } ?: response.exceptionOrNull()?.message ?: "发送失败")
            mutableState.update {
                it.copy(
                    pickerResults = results.toMap(),
                    pickerNonces = if (response.isSuccess && !failed) it.pickerNonces - item.key else it.pickerNonces,
                )
            }
        }
        mutableState.update { it.copy(uploading = false) }
        loadConversation(id, forceRefresh = true)
        load()
    }

    override fun onCleared() {
        cancelAllUploads()
        super.onCleared()
    }

    private fun cancelAllUploads() {
        val calls: List<Call>
        val jobs: List<Job>
        synchronized(uploadLock) {
            calls = uploadCalls.values.toList()
            jobs = uploadJobs.values.toList()
            uploadCalls.clear()
            uploadJobs.clear()
        }
        calls.forEach { runCatching { it.cancel() } }
        jobs.forEach { it.cancel() }
        uploadRetryUris.clear()
        uploadRetryBytes.clear()
    }

    fun sendImageBytes(bytes: ByteArray, mimeType: String, fileName: String, camera: Boolean) {
        val current = mutableState.value
        val id = current.activeId ?: return
        if (current.uploading) return
        val nonce = "upload-${UUID.randomUUID()}"
        val job = viewModelScope.launch(HeikaCoroutineGuard, start = CoroutineStart.LAZY) {
            mutableState.update { it.copy(uploading = true, uploadProgress = 0, uploadLabel = if (camera) "[拍摄]" else "[图片]", error = null) }
            startUploadTask(nonce, id, fileName, bytes.size.toLong(), "image", bytes)
            try {
                val meter = UploadSpeedMeter()
                val uploaded = repository.uploadChatImage(id, fileName, mimeType, bytes) { written, total ->
                    val effectiveTotal = if (total > 0) total else bytes.size.toLong()
                    val (percent, speed, eta) = meter.update(written, effectiveTotal)
                    updateUploadTask(nonce) { it.copy(percent = percent, loaded = written, total = effectiveTotal, speed = speed, etaSeconds = eta) }
                }
                updateUploadTask(nonce) { it.copy(status = "sending", percent = 100, loaded = maxOf(it.loaded, it.total), speed = 0, etaSeconds = 0) }
                val data = repository.sendChatImage(id, uploaded.optString("path"), UUID.randomUUID().toString(), if (camera) "[拍摄]" else "[图片]")
                parseMessage(data)?.let { message ->
                    mutableState.update { s -> s.copy(messages = s.messages.filterNot { it.id == message.id } + message) }
                }
                finishUploadTask(nonce)
                loadConversation(id, forceRefresh = true)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Throwable) {
                val message = error.message ?: HeikaLocale.t("图片发送失败")
                failUploadTask(nonce, message)
                mutableState.update { it.copy(error = message) }
            } finally {
                synchronized(uploadLock) {
                    uploadCalls.remove(nonce)
                    uploadJobs.remove(nonce)
                }
                refreshUploadingFlag()
            }
        }
        synchronized(uploadLock) { uploadJobs[nonce] = job }
        job.start()
    }

    /** 以 Content URI 流式上传文件（最高 300 MB，零整包内存驻留）。 */
    fun sendFileUri(uri: Uri, mimeType: String, fileName: String, fileSize: Long) {
        val current = mutableState.value
        val id = current.activeId ?: return
        if (current.uploading) return
        val nonce = "upload-${UUID.randomUUID()}"
        val kind = uploadKindOf(fileName, mimeType)
        val normalizedMime = mimeType.ifBlank { "application/octet-stream" }
        val normalizedName = fileName.ifBlank { HeikaLocale.t("文件") }
        val job = viewModelScope.launch(HeikaCoroutineGuard, start = CoroutineStart.LAZY) {
            mutableState.update { it.copy(uploading = true, uploadProgress = 0, uploadLabel = normalizedName, error = null) }
            startUploadUriTask(nonce, id, uri, normalizedName, normalizedMime, fileSize, kind)
            try {
                val meter = UploadSpeedMeter()
                val uploaded = repository.uploadChatFileStreaming(
                    context = appContext,
                    conversationId = id,
                    uri = uri,
                    fileName = normalizedName,
                    mimeType = normalizedMime,
                    fileSize = fileSize,
                    onCallCreated = { call ->
                        val shouldCancel = synchronized(uploadLock) {
                            val activeJob = uploadJobs[nonce]
                            if (activeJob == null || !activeJob.isActive) {
                                true
                            } else {
                                uploadCalls[nonce] = call
                                false
                            }
                        }
                        if (shouldCancel) runCatching { call.cancel() }
                    },
                    onProgress = { written, total ->
                        val effectiveTotal = when {
                            total > 0L -> total
                            fileSize > 0L -> fileSize
                            else -> 0L
                        }
                        val (percent, speed, eta) = meter.update(written, effectiveTotal)
                        updateUploadTask(nonce) {
                            it.copy(
                                percent = percent,
                                loaded = written,
                                total = effectiveTotal,
                                speed = speed,
                                etaSeconds = eta,
                            )
                        }
                    },
                )
                updateUploadTask(nonce) {
                    it.copy(
                        status = "sending",
                        percent = 100,
                        loaded = maxOf(it.loaded, it.total),
                        speed = 0,
                        etaSeconds = 0,
                    )
                }
                val path = uploaded.optString("path")
                val serverKind = uploaded.optString("kind")
                val data = if (serverKind == "image" || kind == "image") {
                    repository.sendChatImage(id, path, UUID.randomUUID().toString(), HeikaLocale.t("[图片]"))
                } else {
                    repository.sendChatFile(
                        id,
                        path,
                        uploaded.optString("name").ifBlank { normalizedName },
                        uploaded.optString("mime").ifBlank { normalizedMime },
                        UUID.randomUUID().toString(),
                    )
                }
                parseMessage(data)?.let { message ->
                    mutableState.update { s -> s.copy(messages = s.messages.filterNot { it.id == message.id } + message) }
                }
                finishUploadTask(nonce)
                loadConversation(id, forceRefresh = true)
                load()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Throwable) {
                val message = error.message ?: HeikaLocale.t("文件发送失败")
                failUploadTask(nonce, message)
                mutableState.update { it.copy(error = message) }
            } finally {
                synchronized(uploadLock) {
                    uploadCalls.remove(nonce)
                    uploadJobs.remove(nonce)
                }
                refreshUploadingFlag()
            }
        }
        synchronized(uploadLock) { uploadJobs[nonce] = job }
        job.start()
    }

    /** 取消进行中的上传（或移除失败的上传气泡）。 */
    fun cancelUpload(nonce: String) {
        val call: Call?
        val job: Job?
        synchronized(uploadLock) {
            call = uploadCalls.remove(nonce)
            job = uploadJobs.remove(nonce)
        }
        runCatching { call?.cancel() }
        job?.cancel()
        uploadRetryUris.remove(nonce)
        uploadRetryBytes.remove(nonce)
        mutableState.update { state ->
            val remaining = state.uploadTasks.filterNot { it.nonce == nonce }
            val stillUploading = remaining.any { it.status == "uploading" || it.status == "sending" }
            state.copy(
                uploadTasks = remaining,
                uploading = stillUploading,
                uploadProgress = if (stillUploading) state.uploadProgress else 0,
                uploadLabel = if (stillUploading) state.uploadLabel else null,
            )
        }
    }

    private fun refreshUploadingFlag() {
        val activeJobs = synchronized(uploadLock) { uploadJobs.isNotEmpty() }
        mutableState.update { state ->
            val activeTasks = activeJobs || state.uploadTasks.any { it.status == "uploading" || it.status == "sending" }
            state.copy(
                uploading = activeTasks,
                uploadProgress = if (activeTasks) state.uploadProgress else 0,
                uploadLabel = if (activeTasks) state.uploadLabel else null,
            )
        }
    }

    /** 建立上传任务（气泡内展示进度条）：流式 URI 文件通道。 */
    private fun startUploadUriTask(
        nonce: String,
        conversationId: String,
        uri: Uri,
        name: String,
        mimeType: String,
        size: Long,
        kind: String,
    ) {
        uploadRetryUris[nonce] = UploadRetryUri(uri, name, mimeType, size)
        mutableState.update { state ->
            state.copy(
                uploadTasks = state.uploadTasks.filterNot { it.nonce == nonce } + PendingUpload(
                    nonce = nonce,
                    conversationId = conversationId,
                    name = name,
                    size = size.coerceAtLeast(0L),
                    kind = kind,
                    total = size.coerceAtLeast(0L),
                )
            )
        }
    }

    /** 建立上传任务（气泡内展示进度条）：仅图片字节通道保留。 */
    private fun startUploadTask(nonce: String, conversationId: String, name: String, size: Long, kind: String, bytes: ByteArray) {
        if (kind == "image") uploadRetryBytes[nonce] = bytes
        mutableState.update { state ->
            state.copy(
                uploadTasks = state.uploadTasks.filterNot { it.nonce == nonce } + PendingUpload(
                    nonce = nonce,
                    conversationId = conversationId,
                    name = name,
                    size = size,
                    kind = kind,
                    total = size,
                )
            )
        }
    }

    private fun updateUploadTask(nonce: String, patch: (PendingUpload) -> PendingUpload) {
        mutableState.update { state ->
            state.copy(uploadTasks = state.uploadTasks.map { if (it.nonce == nonce) patch(it) else it })
        }
    }

    private fun finishUploadTask(nonce: String) {
        uploadRetryUris.remove(nonce)
        uploadRetryBytes.remove(nonce)
        mutableState.update { state -> state.copy(uploadTasks = state.uploadTasks.filterNot { it.nonce == nonce }) }
    }

    private fun failUploadTask(nonce: String, error: String) {
        updateUploadTask(nonce) { it.copy(status = "failed", error = error) }
    }

    /** 失败后重试上传：优先复用流式 URI，其次仅对图片兼容旧版字节缓存。 */
    fun retryUpload(nonce: String) {
        val task = mutableState.value.uploadTasks.firstOrNull { it.nonce == nonce && it.status == "failed" } ?: return
        val retryUri = uploadRetryUris[nonce]
        val legacyImageBytes = if (retryUri == null && task.kind == "image") uploadRetryBytes[nonce] else null
        if (retryUri == null && legacyImageBytes == null) return
        val conversationId = task.conversationId
        val job = viewModelScope.launch(HeikaCoroutineGuard, start = CoroutineStart.LAZY) {
            mutableState.update { it.copy(uploading = true, uploadProgress = 0, uploadLabel = task.name, error = null) }
            updateUploadTask(nonce) { it.copy(status = "uploading", error = null, percent = 0, loaded = 0, speed = 0, etaSeconds = 0) }
            try {
                val meter = UploadSpeedMeter()
                val data = if (retryUri != null) {
                    val uploaded = repository.uploadChatFileStreaming(
                        context = appContext,
                        conversationId = conversationId,
                        uri = retryUri.uri,
                        fileName = retryUri.fileName,
                        mimeType = retryUri.mimeType,
                        fileSize = retryUri.fileSize,
                        onCallCreated = { call ->
                            val shouldCancel = synchronized(uploadLock) {
                                val activeJob = uploadJobs[nonce]
                                if (activeJob == null || !activeJob.isActive) {
                                    true
                                } else {
                                    uploadCalls[nonce] = call
                                    false
                                }
                            }
                            if (shouldCancel) runCatching { call.cancel() }
                        },
                        onProgress = { written, total ->
                            val effectiveTotal = when {
                                total > 0L -> total
                                retryUri.fileSize > 0L -> retryUri.fileSize
                                else -> 0L
                            }
                            val (percent, speed, eta) = meter.update(written, effectiveTotal)
                            updateUploadTask(nonce) {
                                it.copy(
                                    percent = percent,
                                    loaded = written,
                                    total = effectiveTotal,
                                    speed = speed,
                                    etaSeconds = eta,
                                )
                            }
                        },
                    )
                    updateUploadTask(nonce) { it.copy(status = "sending", percent = 100, loaded = maxOf(it.loaded, it.total), speed = 0, etaSeconds = 0) }
                    val path = uploaded.optString("path")
                    val kind = uploaded.optString("kind")
                    if (kind == "image" || task.kind == "image") {
                        repository.sendChatImage(conversationId, path, UUID.randomUUID().toString(), HeikaLocale.t("[图片]"))
                    } else {
                        repository.sendChatFile(
                            conversationId,
                            path,
                            uploaded.optString("name").ifBlank { retryUri.fileName },
                            uploaded.optString("mime").ifBlank { retryUri.mimeType },
                            UUID.randomUUID().toString(),
                        )
                    }
                } else {
                    val bytes = legacyImageBytes!!
                    val uploaded = repository.uploadChatImage(conversationId, task.name, "image/jpeg", bytes) { written, total ->
                        val effectiveTotal = if (total > 0) total else bytes.size.toLong()
                        val (percent, speed, eta) = meter.update(written, effectiveTotal)
                        updateUploadTask(nonce) { it.copy(percent = percent, loaded = written, total = effectiveTotal, speed = speed, etaSeconds = eta) }
                    }
                    updateUploadTask(nonce) { it.copy(status = "sending", percent = 100, loaded = maxOf(it.loaded, it.total), speed = 0, etaSeconds = 0) }
                    repository.sendChatImage(conversationId, uploaded.optString("path"), UUID.randomUUID().toString(), HeikaLocale.t("[图片]"))
                }
                parseMessage(data)?.let { message ->
                    mutableState.update { s -> s.copy(messages = s.messages.filterNot { it.id == message.id } + message) }
                }
                finishUploadTask(nonce)
                loadConversation(conversationId, forceRefresh = true)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Throwable) {
                val message = error.message ?: HeikaLocale.t("文件上传失败")
                failUploadTask(nonce, message)
                mutableState.update { it.copy(error = message) }
            } finally {
                synchronized(uploadLock) {
                    uploadCalls.remove(nonce)
                    uploadJobs.remove(nonce)
                }
                refreshUploadingFlag()
            }
        }
        synchronized(uploadLock) { uploadJobs[nonce] = job }
        job.start()
    }

    /** 私聊文件下载：优先使用本机保留副本，其次按消息换取签名地址（历史附件仍走旧接口）。 */
    fun requestAttachment(messageId: String, path: String, name: String, onReady: (String, Boolean) -> Unit) = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutableState.value
        val conversationId = current.activeId
        val local = DmLocalKeep.localFile(appContext, messageId)
        if (local != null) {
            val uri = androidx.core.content.FileProvider.getUriForFile(appContext, "${appContext.packageName}.fileprovider", local)
            onReady(uri.toString(), true)
            return@launch
        }
        runCatching {
            if (conversationId != null && path.startsWith(conversationId)) repository.chatFileUrl(conversationId, messageId)
            else repository.attachmentUrl(path, name)
        }
            .onSuccess { url -> onReady(url, false) }
            .onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("文件已失效或无权访问")) } }
    }

    fun sendFileBytes(bytes: ByteArray, mimeType: String, fileName: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutableState.value
        val id = current.activeId ?: return@launch
        if (current.uploading) return@launch
        // 全类型开放：任意后缀均可发送，仅保留会员等级大小上限（服务端校验）。
        mutableState.update { it.copy(uploading = true, uploadProgress = 0, uploadLabel = fileName, error = null) }
        val nonce = "upload-${UUID.randomUUID()}"
        val kind = uploadKindOf(fileName, mimeType)
        startUploadTask(nonce, id, fileName, bytes.size.toLong(), kind, bytes)
        runCatching {
            val meter = UploadSpeedMeter()
            val uploaded = repository.uploadChatFile(id, fileName, mimeType, bytes) { written, total ->
                val (percent, speed, eta) = meter.update(written, if (total > 0) total else bytes.size.toLong())
                updateUploadTask(nonce) { it.copy(percent = percent, loaded = written, total = if (total > 0) total else bytes.size.toLong(), speed = speed, etaSeconds = eta) }
            }
            updateUploadTask(nonce) { it.copy(status = "sending", percent = 100, loaded = it.total, speed = 0, etaSeconds = 0) }
            val path = uploaded.optString("path")
            val serverKind = uploaded.optString("kind")
            if (serverKind == "image" || kind == "image") {
                repository.sendChatImage(id, path, UUID.randomUUID().toString(), HeikaLocale.t("[图片]"))
            } else {
                repository.sendChatFile(id, path, uploaded.optString("name").ifBlank { fileName }, uploaded.optString("mime").ifBlank { mimeType }, UUID.randomUUID().toString())
            }
        }.onSuccess { data ->
            parseMessage(data)?.let { message ->
                mutableState.update { s -> s.copy(messages = s.messages.filterNot { it.id == message.id } + message) }
            }
            finishUploadTask(nonce)
            loadConversation(id, forceRefresh = true)
            load()
        }.onFailure { error ->
            val message = error.message ?: HeikaLocale.t("文件发送失败")
            failUploadTask(nonce, message)
            mutableState.update { it.copy(error = message) }
        }
        mutableState.update { it.copy(uploading = false, uploadProgress = 0, uploadLabel = null) }
    }

    /** 依据文件名与 MIME 判断附件类型（图片 / 视频 / 音频 / 压缩包 / 文档 / 其他）。 */
    private fun uploadKindOf(fileName: String, mimeType: String): String {
        val ext = fileName.substringAfterLast('.', "").lowercase()
        val mime = mimeType.lowercase()
        return when {
            ext in setOf("jpg", "jpeg", "png", "webp", "gif") || mime.startsWith("image/") -> "image"
            ext in setOf("mp4", "mov", "avi", "mkv", "webm", "flv", "wmv", "m4v", "3gp") || mime.startsWith("video/") -> "video"
            ext in setOf("mp3", "wav", "ogg", "m4a", "flac", "aac", "amr", "wma") || mime.startsWith("audio/") -> "audio"
            ext == "pdf" || mime == "application/pdf" -> "pdf"
            ext in setOf("doc", "docx") || mime.contains("word") -> "word"
            ext in setOf("zip", "rar", "7z", "tar", "gz", "bz2", "xz", "apk", "ipa") || mime.contains("zip") || mime.contains("compressed") -> "archive"
            else -> "file"
        }
    }

    /** 按设置自动把私聊图片/文件保留到本机，服务端过期后仍可查看。 */
    private fun keepMessagesLocally(rows: List<NativeMessage>) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (!DmLocalKeep.isEnabled(appContext) || !DmLocalKeep.canKeepNow(appContext, 0)) return@launch
        var keptAny = false
        for (message in rows) {
            if (DmLocalKeep.localFile(appContext, message.id) != null) continue
            val imageUrl = message.mediaUrl
            if (message.messageType == "image" && imageUrl != null) {
                val bytes = repository.downloadBytes(imageUrl) ?: continue
                if (DmLocalKeep.keep(appContext, message.id, "image-${message.id}.jpg", bytes)) keptAny = true
                continue
            }
            if (message.messageType == "file") {
                val file = message.metadata?.optJSONObject("file") ?: continue
                if (file.optBoolean("expired") || file.optString("path").isBlank()) continue
                val name = file.optString("name").ifBlank { "文件" }
                runCatching {
                    val url = repository.chatFileUrl(message.conversationId, message.id)
                    repository.downloadBytes(url)
                }.getOrNull()?.let { bytes ->
                    if (DmLocalKeep.keep(appContext, message.id, name, bytes)) keptAny = true
                }
            }
        }
        if (keptAny) mutableState.update { it.copy(localKeepVersion = it.localKeepVersion + 1) }
    }

    fun retryMessage(nonce: String) {
        if (!sendInFlight.compareAndSet(false, true)) return
        val item = mutableState.value.pendingMessages.firstOrNull { it.nonce == nonce && it.failed }
        if (item == null) {
            sendInFlight.set(false)
            return
        }
        // Same nonce => server-side idempotent replay; never mint a new id on retry.
        mutableState.update { s ->
            s.copy(
                sending = true,
                error = null,
                pendingMessages = s.pendingMessages.map { p ->
                    if (p.nonce == nonce) p.copy(failed = false) else p
                },
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            try {
                sendWithNonce(item.conversationId, item.body, item.nonce, item.replyTo, item.kind)
            } finally {
                sendInFlight.set(false)
            }
        }
    }

    /**
     * 撤回自己发出的消息：双方同时消失，只允许发送后 3 分钟内操作。
     * 先本地移除让气泡立刻消失，失败再整段回滚，避免长按后没有任何反馈。
     */
    fun recallMessage(messageId: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutableState.value
        val conversationId = current.activeId ?: return@launch
        val target = current.messages.firstOrNull { it.id == messageId } ?: return@launch
        if (current.userId != null && target.senderId != current.userId) {
            mutableState.update { it.copy(error = HeikaLocale.t("只能撤回自己发送的消息")) }
            return@launch
        }
        if (recallRemainingSeconds(target.createdAt) <= 0) {
            mutableState.update { it.copy(error = HeikaLocale.t("超过 3 分钟，这条消息已经无法撤回")) }
            return@launch
        }
        val snapshot = current.messages
        mutableState.update {
            it.copy(messages = it.messages.filterNot { m -> m.id == messageId },
                favoriteIds = it.favoriteIds - messageId, replyTo = if (it.replyTo?.id == messageId) null else it.replyTo,
                editing = if (it.editing?.id == messageId) null else it.editing, error = null)
        }
        runCatching { repository.recallMessage(conversationId, messageId) }
            .onFailure { error ->
                mutableState.update {
                    if (it.activeId == conversationId) it.copy(messages = snapshot, error = error.message ?: HeikaLocale.t("撤回失败，请重试")) else it
                }
            }
    }

    private suspend fun sendWithNonce(id: String, text: String, nonce: String, replyTo: String?, kind: String, confirmed: Boolean = false) = sendMutex.withLock {
        val owner = mutableState.value.userId ?: run {
            mutableState.update { it.copy(sending = false) }
            return@withLock
        }
        mutableState.update { s ->
            val exists = s.pendingMessages.any { p -> p.nonce == nonce }
            val updated = if (exists) {
                s.pendingMessages.map { p -> if (p.nonce == nonce) p.copy(failed = false) else p }
            } else {
                s.pendingMessages + PendingMessage(nonce, id, text, replyTo = replyTo, kind = kind)
            }
            s.copy(sending = true, error = null, pendingMessages = updated)
        }
        val result = runCatching { repository.sendMessage2(id, text, nonce, kind, replyTo, confirmed = confirmed) }
        if (runCatching { auth.current()?.userId }.getOrNull() != owner || mutableState.value.activeId != id) {
            mutableState.update { s -> s.copy(sending = false) }
            return@withLock
        }
        result.onSuccess { data ->
            val sent = parseMessage(data)
            mutableState.update { s ->
                val merged = if (sent != null) s.messages.filterNot { it.id == sent.id } + sent else s.messages
                s.copy(
                    messages = merged,
                    draft = if (s.draft.trim() == text) "" else s.draft,
                    sending = false,
                    replyTo = null,
                    pendingMessages = s.pendingMessages.filterNot { p -> p.nonce == nonce },
                )
            }
            viewModelScope.launch(HeikaCoroutineGuard) {
                loadConversation(id, forceRefresh = true)
            }
            load()
        }.onFailure { error ->
            if (error is CancellationException) {
                mutableState.update { s -> s.copy(sending = false) }
                throw error
            }
            mutableState.update { s ->
                s.copy(sending = false, pendingMessages = s.pendingMessages.map { p ->
                    if (p.nonce == nonce) p.copy(failed = true) else p
                }, error = error.message ?: HeikaLocale.t("发送失败，可长按重试"))
            }
        }
    }

    // -----------------------------------------------------------------
    // Settings / conversation actions
    // -----------------------------------------------------------------

    private fun roomId(explicit: String?): String? =
        explicit?.takeIf(String::isNotBlank) ?: mutableState.value.activeId

    fun loadActiveSettings(id: String? = null) = viewModelScope.launch(HeikaCoroutineGuard) {
        val room = roomId(id) ?: return@launch
        val userId = mutableState.value.userId ?: return@launch
        val cached = runCatching { repository.cachedChatSettings(userId, room) }.getOrNull()
        if (cached != null) {
            mutableState.update { it.copy(activeSettings = parseSettings(cached)) }
        }
        runCatching { repository.chatSettings(room) }.onSuccess { data ->
            runCatching { repository.saveChatSettingsCache(userId, room, data) }
            mutableState.update { state ->
                if (state.activeId != room) state else state.copy(activeSettings = parseSettings(data))
            }
            refreshConversationFlags(room, data)
        }.onFailure { error ->
            mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("会话设置加载失败")) }
        }
    }

    private fun refreshConversationFlags(room: String, settings: JSONObject) {
        val pinned = settings.optBoolean("pinned")
        val muted = settings.optBoolean("muted")
        val manualUnread = settings.optBoolean("manual_unread")
        mutableState.update { state ->
            state.copy(conversations = state.conversations.map { row ->
                if (row.id == room) row.copy(pinned = pinned, muted = muted, manualUnread = manualUnread) else row
            })
        }
    }

    fun togglePin(id: String? = null) = viewModelScope.launch(HeikaCoroutineGuard) {
        changeSetting(id, "pinned", !(mutableState.value.activeSettings?.pinned ?: roomConversation(id)?.pinned ?: false))
    }

    fun setMuted(id: String? = null, muted: Boolean) = viewModelScope.launch(HeikaCoroutineGuard) {
        changeSetting(id, "muted", muted)
    }

    fun setArchived(id: String? = null, archived: Boolean) = viewModelScope.launch(HeikaCoroutineGuard) {
        val room = roomId(id) ?: return@launch
        runCatching { repository.updateChatSettings(room, JSONObject().put("archived", archived)) }
            .onSuccess {
                mutableState.update { state ->
                    val remaining = state.conversations.filterNot { it.id == room }
                    if (state.activeId == room) state.copy(conversations = remaining, activeId = null, activePeer = null, messages = emptyList(), activeSettings = null)
                    else state.copy(conversations = remaining)
                }
                load()
            }
            .onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("归档失败，请重试")) } }
    }

    fun markUnread(id: String? = null, unread: Boolean) = viewModelScope.launch(HeikaCoroutineGuard) {
        val room = roomId(id) ?: return@launch
        runCatching { repository.markConversationUnread(room, unread) }
            .onSuccess {
                mutableState.update { state ->
                    state.copy(
                        conversations = state.conversations.map { row -> if (row.id == room) row.copy(manualUnread = unread) else row },
                        activeSettings = if (state.activeId == room) (state.activeSettings ?: ChatSettings()).copy(manualUnread = unread) else state.activeSettings,
                    )
                }
                load()
            }
            .onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("标记失败，请重试")) } }
    }

    private fun roomConversation(id: String?): NativeConversation? {
        val room = roomId(id) ?: return null
        return mutableState.value.conversations.firstOrNull { it.id == room }
    }

    private suspend fun changeSetting(id: String?, key: String, value: Boolean) {
        val room = roomId(id) ?: return
        val payload = JSONObject().put(key, value)
        runCatching { repository.updateChatSettings(room, payload) }
            .onSuccess { data ->
                mutableState.update { state ->
                    state.copy(
                        activeSettings = if (state.activeId == room) (state.activeSettings ?: ChatSettings()).copy(
                            pinned = if (key == "pinned") value else (state.activeSettings?.pinned ?: false),
                            muted = if (key == "muted") value else (state.activeSettings?.muted ?: false),
                            manualUnread = if (key == "manual_unread") value else (state.activeSettings?.manualUnread ?: false),
                        ) else state.activeSettings,
                        conversations = state.conversations.map { row ->
                            if (row.id == room) row.copy(
                                pinned = if (key == "pinned") value else row.pinned,
                                muted = if (key == "muted") value else row.muted,
                                manualUnread = if (key == "manual_unread") value else row.manualUnread,
                                pinnedAt = if (key == "pinned" && !value) null else row.pinnedAt,
                            ) else row
                        }.let { rows ->
                            if (key == "pinned") rows.sortedWith(
                                compareByDescending<NativeConversation> { it.pinned }
                                    .thenByDescending { it.pinnedAt ?: "" }
                                    .thenByDescending { it.createdAt },
                            ) else rows
                        },
                    )
                }
                load()
            }
            .onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("设置保存失败，请重试")) } }
    }

    // -----------------------------------------------------------------
    // Message actions
    // -----------------------------------------------------------------

    fun startEdit(message: NativeMessage) = mutableState.update {
        if (message.senderId != it.userId || message.recalled || message.messageType != "text") it
        else it.copy(editing = message, replyTo = null)
    }

    fun cancelEdit() = mutableState.update { it.copy(editing = null) }

    fun submitEdit(content: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutableState.value
        val target = current.editing ?: return@launch
        val room = current.activeId ?: return@launch
        val text = content.trim()
        if (text.isBlank()) {
            mutableState.update { it.copy(error = HeikaLocale.t("消息内容不能为空")) }
            return@launch
        }
        runCatching { repository.editMessage(room, target.id, text, target.editCount) }
            .onSuccess { data ->
                val updated = parseMessage(data)
                mutableState.update { state ->
                    state.copy(
                        editing = null, error = null,
                        messages = state.messages.map { m ->
                            if (m.id != target.id) m else updated?.copy(reactions = m.reactions)
                                ?: m.copy(body = text, editedAt = data.optString("edited_at"), editCount = target.editCount + 1)
                        },
                    )
                }
            }
            .onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("编辑失败，请重试")) } }
    }

    fun reactMessage(messageId: String, emoji: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val room = mutableState.value.activeId ?: return@launch
        runCatching { repository.reactMessage(room, messageId, emoji) }
            .onSuccess { loadReactions(room) }
            .onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("回应失败，请重试")) } }
    }

    private fun loadReactions(room: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        runCatching { repository.chatReactions(room) }.onSuccess { data ->
            val mine = data.optString("mine")
            val grouped = data.optJSONArray("items").jsonObjects()
                .groupBy { it.optString("message_id") }
                .mapValues { (_, rows) ->
                    rows.groupBy { row -> row.optString("emoji") }.map { (emoji, entries) ->
                        MessageReaction(emoji, entries.size, entries.any { it.optString("user_id") == mine })
                    }
                }
            mutableState.update { state ->
                if (state.activeId != room) state else state.copy(messages = state.messages.map { m ->
                    if (m.reactions == grouped[m.id].orEmpty()) m else m.copy(reactions = grouped[m.id].orEmpty())
                })
            }
        }
    }

    fun favoriteMessage(messageId: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val room = mutableState.value.activeId ?: return@launch
        runCatching { repository.favoriteMessage(room, messageId) }
            .onSuccess { data ->
                val active = data.optBoolean("favorite")
                mutableState.update { state ->
                    val next = if (active) state.favoriteIds + messageId else state.favoriteIds - messageId
                    state.copy(favoriteIds = next)
                }
            }
            .onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("收藏失败，请重试")) } }
    }

    /** 举报具体私信消息：保留消息上下文，走既有 dm_reports 管理流程。 */
    fun reportMessage(messageId: String, reason: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val room = mutableState.value.activeId ?: return@launch
        if (reason.trim().length < 3) {
            mutableState.update { it.copy(error = HeikaLocale.t("举报原因至少需要 3 个字")) }
            return@launch
        }
        runCatching {
            repository.messageAction(
                JSONObject().put("action", "report_message").put("conversation", room)
                    .put("message", messageId).put("reason", reason.trim())
            )
        }.onSuccess {
            mutableState.update { it.copy(error = HeikaLocale.t("举报已提交，等待管理员处理")) }
        }.onFailure { error ->
            mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("举报失败，请重试")) }
        }
    }

    /** 屏蔽对方：以服务端 user_blocks 为准，屏蔽后对方无法再发私信或请求。 */
    fun blockPeer(userId: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (!userId.matches(Regex("(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"))) {
            mutableState.update { it.copy(error = HeikaLocale.t("对方账号无效，暂时无法屏蔽")) }
            return@launch
        }
        runCatching { repository.blockAccount(userId) }
            .onSuccess {
                mutableState.update { it.copy(error = HeikaLocale.t("已屏蔽对方，对方无法再向你发送私信")) }
                load()
            }
            .onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("屏蔽失败，请重试")) } }
    }

    fun toggleMultiSelect() = mutableState.update {
        it.copy(multiSelect = !it.multiSelect, selectedIds = emptySet(), replyTo = null, editing = null)
    }    fun toggleMessageSelection(messageId: String) = mutableState.update { state ->
        val next = if (messageId in state.selectedIds) state.selectedIds - messageId else state.selectedIds + messageId
        state.copy(selectedIds = next)
    }

    fun forwardMessages(targetConversationId: String, sourceIds: List<String>? = null) = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutableState.value
        val ids = sourceIds?.takeIf(List<String>::isNotEmpty) ?: if (current.selectedIds.isNotEmpty()) current.selectedIds.toList()
            else current.replyTo?.id?.let { listOf(it) }.orEmpty()
        if (ids.isEmpty() || targetConversationId.isBlank()) return@launch
        var failures = 0
        ids.forEach { id ->
            runCatching { repository.forwardMessage(targetConversationId, id, UUID.randomUUID().toString()) }
                .onFailure { failures++ }
        }
        mutableState.update {
            it.copy(multiSelect = false, selectedIds = emptySet(), replyTo = null,
                error = if (failures > 0) HeikaLocale.t("$failures 条消息转发失败") else null)
        }
        load(); loadConversation(targetConversationId)
    }

    fun favoriteSelected() = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutableState.value
        val room = current.activeId ?: return@launch
        val ids = current.selectedIds.toList()
        if (ids.isEmpty()) return@launch
        ids.forEach { id -> runCatching { repository.favoriteMessage(room, id) } }
        mutableState.update { it.copy(multiSelect = false, selectedIds = emptySet()) }
        loadFavorites()
    }

    // -----------------------------------------------------------------
    // Secondary views: search / media / requests / favorites / privacy
    // -----------------------------------------------------------------

    fun searchMessages(query: String, conversationId: String? = null) = viewModelScope.launch(HeikaCoroutineGuard) {
        val term = query.trim()
        if (term.isBlank() || term.length > 60) return@launch
        mutableState.update { it.copy(searchingMessages = true, error = null) }
        runCatching { repository.chatSearch(term, conversationId) }
            .onSuccess { data ->
                val hits = data.optJSONArray("items").jsonObjects().map { row ->
                    ChatSearchHit(
                        row.optString("id"), row.optString("conversation_id"), row.optString("sender_id"),
                        row.optString("body"), row.optString("created_at"),
                        row.optString("message_type").ifBlank { "text" },
                        row.optNullableString("media_path"),
                        row.optNullableString("safety_flag"),
                        row.optString("peer_name").ifBlank { "探索者" },
                        row.optNullableString("peer_avatar"),
                    )
                }.filter { it.id.isNotBlank() }
                mutableState.update { it.copy(searchResults = hits, searchingMessages = false) }
            }
            .onFailure { error -> mutableState.update { it.copy(searchingMessages = false, error = error.message ?: HeikaLocale.t("搜索失败，请重试")) } }
    }

    fun clearSearchResults() = mutableState.update { it.copy(searchResults = emptyList(), searchingMessages = false) }

    fun loadMedia(kind: String = mutableState.value.mediaKind) = viewModelScope.launch(HeikaCoroutineGuard) {
        val room = mutableState.value.activeId ?: return@launch
        mutableState.update { it.copy(mediaKind = kind, loadingMedia = true, error = null) }
        runCatching { repository.chatMedia(room, kind) }
            .onSuccess { data ->
                val items = data.optJSONArray("items").jsonObjects().map { row ->
                    ChatMediaItem(
                        row.optString("id"), row.optString("sender_id"), row.optString("body"), row.optString("created_at"),
                        row.optString("message_type").ifBlank { "text" },
                        row.optNullableString("media_path"),
                        parseMetadata(row.opt("metadata")),
                        row.optNullableString("url"),
                    )
                }.filter { it.id.isNotBlank() }
                mutableState.update { it.copy(mediaItems = items, loadingMedia = false) }
            }
            .onFailure { error -> mutableState.update { it.copy(loadingMedia = false, error = error.message ?: HeikaLocale.t("资源库加载失败")) } }
    }

    fun loadRequests() = viewModelScope.launch(HeikaCoroutineGuard) {
        mutableState.update { it.copy(loadingRequests = true) }
        runCatching { repository.chatRequests() }
            .onSuccess { data ->
                mutableState.update {
                    it.copy(
                        requestsReceived = data.optJSONArray("received").jsonObjects().map(::parseRequest),
                        requestsSent = data.optJSONArray("sent").jsonObjects().map(::parseRequest),
                        pendingRequestCount = data.optInt("pending_count"),
                        loadingRequests = false,
                    )
                }
            }
            .onFailure { error -> mutableState.update { it.copy(loadingRequests = false, error = error.message ?: HeikaLocale.t("消息请求加载失败")) } }
    }

    fun acceptRequest(requestId: String, peer: NativePeer) = viewModelScope.launch(HeikaCoroutineGuard) {
        runCatching { repository.acceptMessageRequest(requestId) }.onSuccess { data ->
            val id = data.optString("conversation_id")
            loadRequests()
            if (id.isNotBlank()) openConversationInternal(id, peer)
        }.onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("接受失败，请重试")) } }
    }

    fun updateRequest(requestId: String, status: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        runCatching { repository.updateMessageRequest(requestId, status) }
            .onSuccess { loadRequests() }
            .onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("操作失败，请重试")) } }
    }

    fun sendRequest(peerId: String, content: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val text = content.trim()
        if (peerId.isBlank() || text.isBlank()) return@launch
        runCatching { repository.sendMessageRequest(peerId, text) }
            .onSuccess { loadRequests() }
            .onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("请求发送失败，请重试")) } }
    }

    fun loadFavorites() = viewModelScope.launch(HeikaCoroutineGuard) {
        mutableState.update { it.copy(loadingFavorites = true) }
        runCatching { repository.chatFavorites() }
            .onSuccess { data ->
                val items = data.optJSONArray("items").jsonObjects().map { row ->
                    ChatFavorite(
                        row.optString("message_id"), row.optString("favorited_at"),
                        row.optJSONObject("message")?.let(::parseMessage),
                        row.optNullableString("peer_id"),
                        row.optBoolean("unavailable"),
                    )
                }.filter { it.messageId.isNotBlank() }
                mutableState.update {
                    it.copy(favorites = items, loadingFavorites = false, favoriteIds = items.map { item -> item.messageId }.toSet())
                }
            }
            .onFailure { error -> mutableState.update { it.copy(loadingFavorites = false, error = error.message ?: HeikaLocale.t("收藏加载失败")) } }
    }

    fun loadPrivacy() = viewModelScope.launch(HeikaCoroutineGuard) {
        mutableState.update { it.copy(loadingPrivacy = true) }
        runCatching { repository.chatPrivacy() }.onSuccess { data ->
            mutableState.update { it.copy(privacy = parsePrivacy(data), loadingPrivacy = false) }
        }.onFailure { error -> mutableState.update { it.copy(loadingPrivacy = false, error = error.message ?: HeikaLocale.t("隐私设置加载失败")) } }
    }

    fun updatePrivacy(patch: JSONObject) = viewModelScope.launch(HeikaCoroutineGuard) {
        runCatching { repository.updatePrivacy(patch) }.onSuccess {
            mutableState.update { state ->
                state.privacy?.let { current ->
                    state.copy(privacy = current.copy(
                        dmPermission = patch.optString("dm_permission", current.dmPermission),
                        readReceipt = patch.optBoolean("read_receipt", current.readReceipt),
                        typingIndicator = patch.optBoolean("typing_indicator", current.typingIndicator),
                        onlineVisibility = patch.optString("online_visibility", current.onlineVisibility),
                    ))
                } ?: state
            }
        }.onFailure { error -> mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("隐私设置保存失败")) } }
    }

    // -----------------------------------------------------------------
    // Decoration
    // -----------------------------------------------------------------

    private fun loadDecoration(userId: String) {
        decorLoadedFor = userId
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { preferences.chatDecorJson(userId) }.getOrNull()?.let { raw ->
                runCatching {
                    val json = JSONObject(raw)
                    ChatDecoration(
                        ChatDecoration.normalizeTheme(json.optString("theme")),
                        ChatDecoration.normalizeBubble(json.optString("bubble")),
                        runCatching { json.optDouble("scale", 1.0).toFloat() }.getOrDefault(1f),
                    )
                }.getOrNull()?.let { decor ->
                    mutableState.update { if (it.userId == userId) it.copy(decoration = decor) else it }
                }
            }
        }
    }

    fun setDecoration(theme: String? = null, bubble: String? = null, scale: Float? = null) {
        val userId = mutableState.value.userId ?: return
        val next = mutableState.value.decoration.copy(
            theme = theme?.let(ChatDecoration::normalizeTheme) ?: mutableState.value.decoration.theme,
            bubble = bubble?.let(ChatDecoration::normalizeBubble) ?: mutableState.value.decoration.bubble,
            scale = scale?.let(ChatDecoration::normalizeScale) ?: mutableState.value.decoration.scale,
        )
        mutableState.update { it.copy(decoration = next) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { preferences.setChatDecorJson(userId, next.theme, next.bubble, next.scale) }
        }
    }

    // -----------------------------------------------------------------
    // Parsers
    // -----------------------------------------------------------------

    private fun parsePeer(json: JSONObject) = NativePeer(
        json.optString("id"),
        json.optString("nickname").ifBlank { "探索者" },
        json.optNullableString("avatar_url"),
        json.optString("bio"),
        json.optJSONArray("badges").jsonObjects().map { row -> NativeBadge(row.optString("id"), row.optString("label"), row.optString("description"), row.optString("color")) },
    )

    private fun parseInbox(data: JSONObject): List<NativeConversation> = data.optJSONArray("items").jsonObjects().map { row ->
        val peer = parsePeer(row.optJSONObject("peer") ?: JSONObject())
        NativeConversation(
            row.optString("conversation_id"), peer, row.optString("latest_body"), row.optInt("unread"), row.optString("created_at"),
            pinned = row.optBoolean("pinned"),
            pinnedAt = row.optNullableString("pinned_at"),
            muted = row.optBoolean("muted"),
            manualUnread = row.optBoolean("manual_unread"),
            latestType = row.optString("latest_type").ifBlank { "text" },
            latestSafety = row.optNullableString("latest_safety"),
        )
    }.filter { it.id.isNotBlank() }.distinctBy { it.id }.sortedWith(
        compareByDescending<NativeConversation> { it.pinned }
            .thenByDescending { it.pinnedAt ?: "" }
            .thenByDescending { it.createdAt },
    )

    private fun parseMessages(data: JSONObject): List<NativeMessage> =
        data.optJSONArray("items").jsonObjects().mapNotNull(::parseMessage)

    private fun parseMessage(row: JSONObject): NativeMessage? {
        val id = row.optString("id")
        if (id.isBlank() || row.optBoolean("recalled")) return null
        return NativeMessage(
            id = id,
            conversationId = row.optString("conversation_id"),
            senderId = row.optString("sender_id"),
            body = row.optString("body"),
            createdAt = row.optString("created_at"),
            messageType = row.optString("message_type").ifBlank { "text" },
            mediaPath = row.optNullableString("media_path"),
            mediaUrl = row.optNullableString("media_url"),
            mediaExpiresAt = row.optNullableString("media_expires_at"),
            mediaExpiredAt = row.optNullableString("media_expired_at"),
            mediaKind = row.optNullableString("media_kind"),
            replyTo = row.optNullableString("reply_to"),
            editedAt = row.optNullableString("edited_at"),
            editCount = row.optInt("edit_count"),
            recalled = row.optBoolean("recalled"),
            safetyFlag = row.optNullableString("safety_flag"),
            metadata = parseMetadata(row.opt("metadata")),
            riskLevel = row.optInt("risk_level").coerceIn(0, 3),
            riskCategories = row.optJSONArray("risk_categories")?.let { array ->
                (0 until array.length()).mapNotNull { index -> array.optString(index).takeIf(String::isNotBlank) }
            } ?: emptyList(),
            riskEventId = row.optNullableString("risk_event_id"),
            riskRuleVersion = row.optNullableString("risk_rule_version"),
        )
    }

    private fun parseMetadata(value: Any?): JSONObject? = when (value) {
        is JSONObject -> value
        is String -> runCatching { JSONObject(value) }.getOrNull()
        else -> null
    }

    private fun parseRequest(row: JSONObject) = ChatRequest(
        row.optString("id"), row.optString("sender_id"), row.optString("recipient_id"), row.optString("body"),
        row.optNullableString("media_path"),
        row.optNullableString("safety_flag"),
        row.optString("status"), row.optString("created_at"),
        parsePeer(row.optJSONObject("peer") ?: JSONObject()),
        riskLevel = row.optInt("risk_level").coerceIn(0, 3),
        riskCategories = row.optJSONArray("risk_categories")?.let { array ->
            (0 until array.length()).mapNotNull { index -> array.optString(index).takeIf(String::isNotBlank) }
        } ?: emptyList(),
        riskEventId = row.optNullableString("risk_event_id"),
    )

    private fun parseSettings(json: JSONObject) = ChatSettings(
        pinned = json.optBoolean("pinned"),
        pinnedAt = json.optNullableString("pinned_at"),
        muted = json.optBoolean("muted"),
        archived = json.optBoolean("archived"),
        manualUnread = json.optBoolean("manual_unread"),
        keepArchived = json.optBoolean("keep_archived"),
        theme = json.optNullableString("theme"),
        backgroundPath = json.optNullableString("background_path"),
        bubbleColor = json.optNullableString("bubble_color"),
        fontScale = runCatching { json.optDouble("font_scale", 1.0).toFloat() }.getOrDefault(1f),
    )

    private fun parsePrivacy(json: JSONObject) = ChatPrivacy(
        dmPermission = json.optString("dm_permission").ifBlank { "everyone" },
        readReceipt = json.optBoolean("read_receipt", true),
        typingIndicator = json.optBoolean("typing_indicator", true),
        onlineVisibility = json.optString("online_visibility").ifBlank { "everyone" },
        externalContactNotice = json.optBoolean("external_contact_notice", true),
        privacyNotice = json.optBoolean("privacy_notice", true),
        linkProtection = json.optBoolean("link_protection", true),
        harassmentFilter = json.optBoolean("harassment_filter", true),
        enhancedPrivacy = json.optBoolean("enhanced_privacy", false),
    )
}

/** 撤回窗口：180 秒，和服务端一致。返回剩余秒数，<=0 表示已超时。 */
internal fun recallRemainingSeconds(createdAt: String, nowMillis: Long = System.currentTimeMillis()): Long {
    val sentAt = runCatching { java.time.Instant.parse(createdAt).toEpochMilli() }.getOrNull() ?: return 0
    return ((sentAt + 180_000L) - nowMillis) / 1000L
}

/** 编辑窗口：15 分钟，与服务端 dm_edit_v2 一致。 */
internal fun editRemainingSeconds(createdAt: String, nowMillis: Long = System.currentTimeMillis()): Long {
    val sentAt = runCatching { java.time.Instant.parse(createdAt).toEpochMilli() }.getOrNull() ?: return 0
    return ((sentAt + 900_000L) - nowMillis) / 1000L
}

/**
 * 安全读取可空字符串字段。
 * org.json 的 optString 在字段值为 JSON null 时会返回字符串 "null"，直接当成非空会让
 * media_expired_at 永远被判为“已过期”，这里统一按真正缺失处理。
 */
internal fun JSONObject.optNullableString(key: String): String? {
    if (!has(key) || isNull(key)) return null
    val value = optString(key).trim()
    if (value.isEmpty() || value.equals("null", ignoreCase = true)) return null
    return value
}
