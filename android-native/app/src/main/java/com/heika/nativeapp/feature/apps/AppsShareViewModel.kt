package com.heika.nativeapp.feature.apps

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.NativeApp
import com.heika.nativeapp.feature.messages.NativePeer
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import dagger.hilt.android.lifecycle.HiltViewModel
import java.util.UUID
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

data class AppsShareState(
    val app: NativeApp? = null,
    val people: List<NativePeer> = emptyList(),
    val searching: Boolean = false,
    val selected: Set<String> = emptySet(),
    val note: String = "",
    val sending: Boolean = false,
    val error: String? = null,
    val sentCount: Int = 0,
) {
    val visible: Boolean get() = app != null
}

/**
 * 应用分享：站内私信 + 复制链接。
 *
 * 站内分享走服务端 /api/v1/share（逐项鉴权、幂等），客户端只负责选人与重试；
 * resourceType 固定为 "app"，分享出去的卡片由服务端生成快照，接收方看到的是应用卡而不是纯文本。
 */
@HiltViewModel
class AppsShareViewModel @Inject constructor(
    private val heika: HeikaRepository,
    private val auth: AuthRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(AppsShareState())
    val state = mutableState.asStateFlow()

    private var searchJob: Job? = null
    private val nonces = mutableMapOf<String, String>()

    fun open(app: NativeApp) {
        nonces.clear()
        mutableState.update {
            AppsShareState(app = app, error = if (auth.session.value == null) "登录后才能发送站内私信" else null)
        }
    }

    fun dismiss() {
        searchJob?.cancel()
        mutableState.update { AppsShareState() }
    }

    fun search(query: String) {
        searchJob?.cancel()
        val text = query.trim()
        if (text.length < 2) {
            mutableState.update { it.copy(people = emptyList(), searching = false) }
            return
        }
        mutableState.update { it.copy(searching = true) }
        searchJob = viewModelScope.launch(HeikaCoroutineGuard) {
            delay(240)
            runCatching { heika.searchPeople(text) }
                .onSuccess { data ->
                    val people = data.optJSONArray("items")?.let { array ->
                        (0 until array.length()).mapNotNull { index ->
                            val row = array.optJSONObject(index) ?: return@mapNotNull null
                            val id = row.optString("id")
                            if (id.isBlank()) null else NativePeer(
                                id = id,
                                name = row.optString("nickname").ifBlank { "探索者" },
                                avatar = row.optString("avatar_url").takeIf(String::isNotBlank),
                                bio = row.optString("bio"),
                            )
                        }
                    }.orEmpty()
                    mutableState.update { it.copy(people = people, searching = false) }
                }
                .onFailure { error ->
                    mutableState.update { it.copy(searching = false, error = error.message ?: "用户搜索失败") }
                }
        }
    }

    fun toggle(id: String) {
        mutableState.update {
            it.copy(selected = if (id in it.selected) it.selected - id else it.selected + id)
        }
    }

    fun setNote(value: String) {
        mutableState.update { it.copy(note = value.take(200)) }
    }

    /** 逐个发送：任一条失败只回滚那一条的幂等键，不整批重来。 */
    fun send() {
        val current = mutableState.value
        val app = current.app ?: return
        if (current.selected.isEmpty() || current.sending) return
        if (auth.session.value == null) {
            mutableState.update { it.copy(error = "请先登录后再发送") }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(sending = true, error = null) }
            var sent = 0
            var failure: String? = null
            current.selected.forEach { peerId ->
                val key = nonces.getOrPut(peerId) { UUID.randomUUID().toString() }
                val result = runCatching {
                    heika.shareToChat(peerId, "app", app.id, current.note, key)
                }
                val payload = result.getOrNull()
                val firstResult = payload?.optJSONArray("results")?.let { array: JSONArray ->
                    if (array.length() > 0) array.optJSONObject(0) else null
                }
                val failed = firstResult?.optBoolean("ok") == false || result.isFailure
                if (failed) {
                    if (failure == null) {
                        failure = firstResult?.optString("error")?.takeIf(String::isNotBlank)
                            ?: result.exceptionOrNull()?.message
                            ?: "发送失败"
                    }
                } else {
                    sent += 1
                    nonces.remove(peerId)
                }
            }
            mutableState.update { it.copy(sending = false, sentCount = sent, error = failure) }
        }
    }

    fun consumeSent() {
        mutableState.update { it.copy(sentCount = 0) }
    }

    fun clearError() {
        mutableState.update { it.copy(error = null) }
    }

    /** 分享备注放在 JSON 里传给服务端做卡片副标题，这里只做长度裁剪。 */
    internal fun notePayload(): JSONObject = JSONObject().put("note", mutableState.value.note.take(200))
}
