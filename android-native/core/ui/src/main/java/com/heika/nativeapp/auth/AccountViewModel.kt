package com.heika.nativeapp.auth

import com.heika.nativeapp.data.HeikaLocale
import org.json.JSONObject
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.HeikaRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class AccountFlow { LOGIN, SIGN_UP, RECOVERY_CODE, EMAIL_CODE }

data class AccountUiState(
    val session: HeikaSession? = null,
    val loading: Boolean = true,
    val busy: Boolean = false,
    val error: String? = null,
    val message: String? = null,
    val flow: AccountFlow = AccountFlow.LOGIN,
    val verificationId: String? = null,
    val verificationEmail: String? = null,
    /** 新注册后生成的一次性恢复码。非空时页面必须先展示它，不能直接进入主界面。 */
    val pendingRecoveryCodes: List<String> = emptyList(),
    val pendingInvitation: JSONObject? = null,
    val invitationWelcomePending: Boolean = false,
    /** 本机登录过的账号，用于快捷更换。 */
    val accounts: List<SecureSessionStore.StoredAccount> = emptyList(),
    val mfaChallenge: MfaChallenge? = null,
    val mfaEmailSent: Boolean = false,
    val passwordFailCount: Int = 0,
    val codeSentTick: Int = 0,
)

@HiltViewModel
class AccountViewModel @Inject constructor(
    private val auth: AuthRepository,
    private val repository: HeikaRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(AccountUiState())
    val state = mutableState.asStateFlow()

    init {
        // 恢复会话单独捕获异常并兜底关闭 loading，避免一次异常让页面永远停在骨架屏。
        viewModelScope.launch(HeikaCoroutineGuard) {
            val restored = runCatching { auth.restore() }.getOrNull()
            mutableState.value = AccountUiState(session = restored, loading = false)
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(accounts = runCatching { auth.savedAccounts() }.getOrDefault(emptyList())) }
            auth.session.collect { session ->
                val accounts = runCatching { auth.savedAccounts() }.getOrDefault(emptyList())
                mutableState.update { it.copy(session = session, loading = false, accounts = accounts) }
            }
        }
    }

    fun switchAccount(userId: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.busy) return@launch
        mutableState.update { it.copy(busy = true, error = null) }
        val session = runCatching { auth.switchAccount(userId) }.getOrNull()
        val accounts = auth.savedAccounts()
        mutableState.update {
            if (session == null) it.copy(busy = false, error = HeikaLocale.t("这个账号的登录已过期，请用密码重新登录"))
            else it.copy(busy = false, session = session, message = HeikaLocale.t("已切换账号"), accounts = accounts)
        }
    }

    fun forgetAccount(userId: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        runCatching { auth.forgetAccount(userId) }
        val accounts = auth.savedAccounts()
        mutableState.update { it.copy(accounts = accounts, message = HeikaLocale.t("已从本机移除")) }
    }

    fun setFlow(flow: AccountFlow) = mutableState.update {
        it.copy(flow = flow, error = null, message = null, verificationId = null, verificationEmail = null, passwordFailCount = 0)
    }

    fun signIn(email: String, password: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.busy) return@launch
        if (email.isBlank() || password.isEmpty()) return@launch showError(HeikaLocale.t("请输入邮箱或手机号和密码"))
        mutableState.update { it.copy(busy = true, error = null, message = null) }
        try {
            val session = auth.signIn(email, password)
            mutableState.update { it.copy(session = session, loading = false, busy = false, error = null, mfaChallenge = null, passwordFailCount = 0, message = HeikaLocale.t("登录成功")) }
        } catch (mfa: MfaRequiredException) {
            mutableState.update { it.copy(busy = false, error = null, mfaChallenge = mfa.challenge, mfaEmailSent = false, passwordFailCount = 0, message = HeikaLocale.t("已开启二级验证（Beta），请完成第二步验证")) }
        } catch (e: Exception) {
            val msg = e.message ?: HeikaLocale.t("登录失败，请稍后重试")
            val isCredErr = msg.contains("密码") || msg.contains("凭据") || msg.contains("不正确") || msg.contains("Invalid login", ignoreCase = true)
            mutableState.update {
                it.copy(
                    busy = false,
                    error = msg,
                    passwordFailCount = if (isCredErr) it.passwordFailCount + 1 else it.passwordFailCount,
                )
            }
        }
    }

    fun dismissMfaChallenge() = mutableState.update { it.copy(mfaChallenge = null, mfaEmailSent = false, error = null) }

    fun sendMfaEmailCode() = viewModelScope.launch(HeikaCoroutineGuard) {
        val challenge = mutableState.value.mfaChallenge ?: return@launch
        if (mutableState.value.busy) return@launch
        mutableState.update { it.copy(busy = true, error = null) }
        runCatching { auth.sendMfaEmailCode(challenge.mfaTicket) }
            .onSuccess { mutableState.update { it.copy(busy = false, mfaEmailSent = true, message = HeikaLocale.t("验证码已发送至 ${challenge.emailMasked.ifBlank { "绑定邮箱" }}")) } }
            .onFailure { err -> mutableState.update { it.copy(busy = false, error = err.message ?: HeikaLocale.t("验证码发送失败")) } }
    }

    fun verifyMfa(method: String, code: String? = null, answers: List<String>? = null) = viewModelScope.launch(HeikaCoroutineGuard) {
        val challenge = mutableState.value.mfaChallenge ?: return@launch
        if (mutableState.value.busy) return@launch
        mutableState.update { it.copy(busy = true, error = null) }
        runCatching { auth.verifyMfaLogin(challenge.mfaTicket, method, code, answers) }
            .onSuccess { session ->
                mutableState.update { it.copy(session = session, loading = false, busy = false, error = null, mfaChallenge = null, mfaEmailSent = false, message = HeikaLocale.t("登录成功")) }
            }
            .onFailure { err ->
                mutableState.update { it.copy(busy = false, error = err.message ?: HeikaLocale.t("二级验证失败")) }
            }
    }

    /** 用户确认已保存恢复码后，放行进入主界面。 */
    fun acknowledgeRecoveryCodes() = mutableState.update {
        if (it.pendingRecoveryCodes.isEmpty()) it
        else it.copy(pendingRecoveryCodes = emptyList(), invitationWelcomePending = it.pendingInvitation != null, message = if (it.pendingInvitation == null) HeikaLocale.t("账号已创建，欢迎来到黑卡。") else null)
    }

    fun acknowledgeInvitationWelcome() = mutableState.update {
        it.copy(invitationWelcomePending = false, pendingInvitation = null, message = HeikaLocale.t("账号已创建，欢迎来到黑卡。"))
    }

    fun signInWithEmailCode(email: String, code: String, nickname: String, inviteCode: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.busy) return@launch
        if (email.isBlank()) return@launch showError(HeikaLocale.t("请输入邮箱"))
        if (!Regex("^\\d{6}$").matches(code.trim())) return@launch showError("请输入 6 位数字验证码")
        perform({ auth.signInWithEmailCode(email, code, nickname, inviteCode) }) { result ->
            if (result.created) {
                // 新邮箱自动建号后与注册一致：先展示恢复码再进入主界面。
                val codes = runCatching { repository.generateRecoveryCodes() }.getOrDefault(emptyList())
                mutableState.value = AccountUiState(
                    session = result.session,
                    loading = false,
                    message = if (codes.isEmpty() && result.invitation == null) HeikaLocale.t("账号已创建，欢迎来到黑卡。") else null,
                    pendingRecoveryCodes = codes,
                    pendingInvitation = result.invitation,
                    invitationWelcomePending = codes.isEmpty() && result.invitation != null,
                )
            } else {
                mutableState.update { it.copy(busy = false, session = result.session, message = HeikaLocale.t("登录成功"), error = null) }
            }
        }
    }

    fun requestLoginCode(email: String, captchaTicket: String? = null) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (email.isBlank()) return@launch showError(HeikaLocale.t("请输入邮箱"))
        mutableState.update { it.copy(busy = true, error = null, message = null) }
        try {
            auth.requestEmailCode(email, "login", captchaTicket)
            mutableState.update {
                it.copy(
                    busy = false,
                    verificationEmail = email.trim(),
                    codeSentTick = it.codeSentTick + 1,
                    message = HeikaLocale.t("验证码已发送到邮箱，5 分钟内有效。新邮箱验证后会自动建号。"),
                )
            }
        } catch (error: Exception) {
            mutableState.update { it.copy(busy = false, error = error.message ?: HeikaLocale.t("验证码发送失败，请稍后重试。")) }
        }
    }

    fun recoverWithCode(email: String, code: String, password: String, confirm: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (password != confirm) return@launch showError(HeikaLocale.t("两次输入的密码不一致"))
        perform({ auth.recoverWithCode(email, code, password) }) {
            mutableState.value = AccountUiState(session = null, loading = false, flow = AccountFlow.LOGIN, message = HeikaLocale.t("密码已更新，请使用新密码登录。"))
        }
    }

    fun signOut(onDone: () -> Unit) = viewModelScope.launch(HeikaCoroutineGuard) {
        val userId = auth.current()?.userId
        runCatching { auth.signOut() }
        if (userId != null) runCatching { repository.clearUserCache(userId) }
        mutableState.value = AccountUiState(session = null, loading = false)
        onDone()
    }

    private suspend fun <T> perform(action: suspend () -> T, onSuccess: suspend (T) -> Unit) {
        mutableState.update { it.copy(busy = true, error = null, message = null) }
        try {
            onSuccess(action())
            mutableState.update { it.copy(busy = false) }
        } catch (error: Exception) {
            val message = error.message?.takeIf { it.isNotBlank() } ?: when (error) {
                is java.net.SocketTimeoutException -> HeikaLocale.t("网络超时，请稍后重试")
                is java.io.IOException -> HeikaLocale.t("网络不稳定，请检查网络后重试")
                else -> HeikaLocale.t("操作失败，请重试")
            }
            mutableState.update { it.copy(busy = false, error = message) }
        }
    }

    private fun showError(message: String) = mutableState.update { it.copy(error = message, message = null) }

    /** 供界面直接提示（如未勾选协议）。 */
    fun reportError(message: String) = showError(message)
}
