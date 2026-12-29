package com.heika.nativeapp.feature.web

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.json.JSONObject

/** 内嵌网页容器的登录态准备进度，直接驱动进度页，不再额外叠一层阻塞圆圈。 */
data class WebContainerState(
    val ready: Boolean = false,
    val sessionJson: String? = null,
    val ticket: String? = null,
    val stage: String = "restoring",
)

/**
 * 为网页容器准备登录态。
 *
 * 原生与网页共用同一个 Supabase 账号体系，但两者的会话存储不同：
 * 这里把当前会话通过 JS 接口交给网页，由网页调用 setSession 接上，
 * 令牌只走内存中的桥接调用，不拼进 URL，也不写进页面源码。
 *
 * 会话与一次性桥接票据都在这里一次性准备好，页面侧等 ready=true 后只加载一次，
 * 避免「先加载不带票据的页面、票据到了再整页重载」的二次闪屏。
 */
@HiltViewModel
class WebContainerViewModel @Inject constructor(
    private val auth: AuthRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(WebContainerState())
    val state: StateFlow<WebContainerState> = _state.asStateFlow()

    init {
        viewModelScope.launch {
            val current = runCatching { auth.restore() }.getOrNull()
            val sessionJson = current?.let {
                JSONObject()
                    .put("access_token", it.accessToken)
                    .put("refresh_token", it.refreshToken)
                    .put("user_id", it.userId)
                    .toString()
            }
            val alreadySynced = current != null && WebSessionSyncTracker.lastSyncedUserId == current.userId
            if (current == null || alreadySynced) {
                // 未登录或当前账号已同步到 WebView：直接秒开目标页，不重复换票、不触发二次加载。
                _state.value = WebContainerState(
                    ready = true,
                    sessionJson = sessionJson,
                    ticket = null,
                    stage = "ready",
                )
                return@launch
            }
            _state.value = WebContainerState(
                sessionJson = sessionJson,
                stage = "ticket",
            )
            val ticket = runCatching {
                auth.webSessionTicket(current.accessToken)
            }.getOrNull()
            // 仅在网页端真实完成 setSession 并回传 session-synced 后才写入 lastSyncedUserId，
            // 避免拿到票据但兑换失败/超时后后续打开永久跳过同步。
            _state.value = WebContainerState(
                ready = true,
                sessionJson = sessionJson,
                ticket = ticket,
                stage = "ready",
            )
        }
    }

    /** 网页端回传未登录或重试加载时，重新向服务端申请一张新的一次性桥接票据。 */
    suspend fun refetchTicket(): String? {
        WebSessionSyncTracker.lastSyncedUserId = null
        val current = runCatching { auth.restore() }.getOrNull() ?: return null
        val freshSessionJson = JSONObject()
            .put("access_token", current.accessToken)
            .put("refresh_token", current.refreshToken)
            .put("user_id", current.userId)
            .toString()
        val freshTicket = runCatching { auth.webSessionTicket(current.accessToken) }.getOrNull()
        _state.value = _state.value.copy(
            ready = true,
            sessionJson = freshSessionJson,
            ticket = freshTicket,
            stage = "ready",
        )
        return freshTicket
    }
}



