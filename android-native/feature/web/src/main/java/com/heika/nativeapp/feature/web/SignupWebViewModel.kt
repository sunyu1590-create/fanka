package com.heika.nativeapp.feature.web

import com.heika.nativeapp.data.HeikaLocale
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * 网页版注册页的落地处理。
 *
 * 注册统一在网页里完成（邮箱验证、人机验证、设置密码），网页成功后通过原生桥
 * 送来一次性票据，这里用票据换一份属于 APP 的独立会话并完成登录。
 */
@HiltViewModel
class SignupWebViewModel @Inject constructor(
    private val auth: AuthRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(SignupWebState())
    val state: StateFlow<SignupWebState> = _state.asStateFlow()

    /** 网页注册成功回调：true 表示已登录，可以回到主界面。 */
    fun completeSignUp(ticket: String) {
        if (ticket.isBlank() || _state.value.loading) return
        viewModelScope.launch {
            _state.value = SignupWebState(loading = true, error = null)
            runCatching { auth.signInWithWebTicket(ticket) }
                .onSuccess { _state.value = SignupWebState(loading = false, error = null, done = true) }
                .onFailure { error ->
                    _state.value = SignupWebState(loading = false, error = error.message ?: HeikaLocale.t("网页注册同步失败，请重试"))
                }
        }
    }

    fun clearError() {
        _state.value = _state.value.copy(error = null)
    }
}

data class SignupWebState(
    val loading: Boolean = false,
    val error: String? = null,
    /** 已用票据完成登录 */
    val done: Boolean = false,
)
