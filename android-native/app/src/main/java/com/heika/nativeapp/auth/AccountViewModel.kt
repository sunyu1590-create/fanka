package com.heika.nativeapp.auth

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

/** 注册分步流程：邮箱 → 验证码 → 设置密码。 */
enum class SignUpStep { EMAIL, CODE, PROFILE }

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
    /** 注册当前步骤。 */
    val signUpStep: SignUpStep = SignUpStep.EMAIL,
    /** 第 2 步校验通过后的注册票据。 */
    val signUpTicket: String = "",
    /** 人机验证弹层是否打开。 */
    val captchaOpen: Boolean = false,
    /** 人机验证挑战参数。 */
    val captchaScene: CaptchaScene? = null,
    val captchaLoading: Boolean = false,
    val captchaError: String? = null,
)

@HiltViewModel
class AccountViewModel @Inject constructor(
    private val auth: AuthRepository,
    private val repository: HeikaRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(AccountUiState())
    val state = mutableState.asStateFlow()

    init {
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.value = AccountUiState(session = auth.restore(), loading = false)
            mutableState.value = mutableState.value.copy(accounts = auth.savedAccounts())
            auth.session.collect { session -> mutableState.value = mutableState.value.copy(session = session, loading = false, accounts = auth.savedAccounts()) }
        }
    }

    fun switchAccount(userId: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.busy) return@launch
        mutableState.update { it.copy(busy = true, error = null) }
        val session = runCatching { auth.switchAccount(userId) }.getOrNull()
        val accounts = auth.savedAccounts()
        mutableState.update {
            if (session == null) it.copy(busy = false, error = "这个账号的登录已过期，请用密码重新登录")
            else it.copy(busy = false, session = session, message = "已切换账号", accounts = accounts)
        }
    }

    fun forgetAccount(userId: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        runCatching { auth.forgetAccount(userId) }
        val accounts = auth.savedAccounts()
        mutableState.update { it.copy(accounts = accounts, message = "已从本机移除") }
    }

    fun setFlow(flow: AccountFlow) = mutableState.update {
        it.copy(
            flow = flow, error = null, message = null, verificationId = null, verificationEmail = null,
            signUpStep = SignUpStep.EMAIL, signUpTicket = "", captchaOpen = false, captchaScene = null, captchaError = null,
        )
    }

    /** 打开人机验证并拉取挑战。 */
    fun openCaptcha() = viewModelScope.launch(HeikaCoroutineGuard) {
        mutableState.update { it.copy(captchaOpen = true, captchaLoading = true, captchaError = null, captchaScene = null) }
        runCatching { parseCaptchaScene(auth.requestCaptchaChallenge()) }
            .onSuccess { scene -> mutableState.update { it.copy(captchaScene = scene, captchaLoading = false) } }
            .onFailure { error -> mutableState.update { it.copy(captchaLoading = false, captchaError = error.message ?: "人机验证加载失败") } }
    }

    fun closeCaptcha() = mutableState.update { it.copy(captchaOpen = false, captchaScene = null, captchaError = null) }

    /** 校验拼图答案：通过后拿票据并发送邮箱验证码。 */
    fun submitCaptcha(x: Double, trace: org.json.JSONArray, email: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val scene = mutableState.value.captchaScene ?: return@launch
        mutableState.update { it.copy(captchaLoading = true, captchaError = null) }
        runCatching { auth.verifyCaptcha(scene.id, x, trace) }
            .onSuccess { ticket ->
                mutableState.update { it.copy(captchaOpen = false, captchaScene = null, captchaLoading = false) }
                requestSignUpCode(email, ticket)
            }
            .onFailure { error ->
                mutableState.update { it.copy(captchaLoading = false, captchaError = error.message ?: "验证未通过，请重试", captchaScene = null) }
                openCaptcha()
            }
    }

    /** 第 2 步：校验邮箱验证码，换取注册票据。 */
    fun verifySignUpCode(email: String, code: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.busy) return@launch
        if (!Regex("^\\d{6}$").matches(code.trim())) return@launch showError("请输入 6 位数字验证码")
        mutableState.update { it.copy(busy = true, error = null, message = null) }
        runCatching { auth.verifySignupCode(email, code) }
            .onSuccess { ticket ->
                mutableState.update {
                    it.copy(busy = false, signUpStep = SignUpStep.PROFILE, signUpTicket = ticket, message = "邮箱验证通过，接下来设置密码即可完成注册。")
                }
            }
            .onFailure { error -> mutableState.update { it.copy(busy = false, error = error.message ?: "验证码校验失败，请重新输入") } }
    }

    fun signIn(email: String, password: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        // 连点两次会并发发出两个登录请求：第一个成功、第二个用同一口令拿到 400，
        // 后到的失败把界面改成"密码不正确"，用户看到的就是"明明对了却报错"。
        if (mutableState.value.busy) return@launch
        if (email.isBlank() || password.isEmpty()) return@launch showError("请输入邮箱或手机号和密码")
        perform({ auth.signIn(email, password) }) { session ->
            mutableState.update { it.copy(session = session, loading = false, busy = false, error = null, message = "登录成功") }
        }
    }

    fun signUp(email: String, password: String, confirm: String, nickname: String, inviteCode: String, phone: String, code: String, ticket: String = "") = viewModelScope.launch(HeikaCoroutineGuard) {
        if (password != confirm) return@launch showError("两次输入的密码不一致")
        if (password.length < 8) return@launch showError("密码至少需要 8 位")
        val compactPhone = phone.replace(" ", "").replace("-", "")
        // 昵称与手机号后置：不填也能注册，之后可在资料页补齐。
        if (compactPhone.isNotBlank() && !Regex("^1[3-9]\\d{9}$").matches(compactPhone)) return@launch showError("请输入正确的 11 位手机号")
        if (ticket.isBlank() && !Regex("^\\d{6}$").matches(code.trim())) return@launch showError("请先完成邮箱验证码校验")
        perform({ auth.register(email, password, nickname, compactPhone, code, inviteCode, ticket) }) { result ->
            // 注册成功立刻生成恢复码：目前找回密码只有这一种方式，
            // 让用户"稍后去设置里生成"等于大概率永远不会生成。
            val codes = runCatching { repository.generateRecoveryCodes() }.getOrDefault(emptyList())
            mutableState.value = AccountUiState(
                session = result.first,
                loading = false,
                message = if (codes.isEmpty() && result.second == null) "账号已创建，欢迎来到黑卡。" else null,
                pendingRecoveryCodes = codes,
                pendingInvitation = result.second,
                invitationWelcomePending = codes.isEmpty() && result.second != null,
            )
        }
    }

    /** 用户确认已保存恢复码后，放行进入主界面。 */
    fun acknowledgeRecoveryCodes() = mutableState.update {
        if (it.pendingRecoveryCodes.isEmpty()) it
        else it.copy(pendingRecoveryCodes = emptyList(), invitationWelcomePending = it.pendingInvitation != null, message = if (it.pendingInvitation == null) "账号已创建，欢迎来到黑卡。" else null)
    }

    fun acknowledgeInvitationWelcome() = mutableState.update {
        it.copy(invitationWelcomePending = false, pendingInvitation = null, message = "账号已创建，欢迎来到黑卡。")
    }

    fun requestSignUpCode(email: String, captchaTicket: String? = null) = viewModelScope.launch(HeikaCoroutineGuard) {
        mutableState.update { it.copy(busy = true, error = null, message = null) }
        try {
            val id = auth.requestSignUpCode(email, captchaTicket)
            mutableState.update {
                it.copy(
                    busy = false,
                    verificationId = id,
                    verificationEmail = email.trim(),
                    signUpStep = SignUpStep.CODE,
                    message = "验证码已发送到邮箱，请查收。",
                )
            }
        } catch (error: Exception) {
            mutableState.update { it.copy(busy = false, error = error.message ?: "验证码发送失败，请稍后重试。") }
        }
    }

    fun signInWithEmailCode(email: String, code: String, nickname: String, inviteCode: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.busy) return@launch
        if (email.isBlank()) return@launch showError("请输入邮箱")
        if (!Regex("^\\d{6}$").matches(code.trim())) return@launch showError("请输入 6 位数字验证码")
        perform({ auth.signInWithEmailCode(email, code, nickname, inviteCode) }) { result ->
            if (result.created) {
                // 新邮箱自动建号后与注册一致：先展示恢复码再进入主界面。
                val codes = runCatching { repository.generateRecoveryCodes() }.getOrDefault(emptyList())
                mutableState.value = AccountUiState(
                    session = result.session,
                    loading = false,
                    message = if (codes.isEmpty() && result.invitation == null) "账号已创建，欢迎来到黑卡。" else null,
                    pendingRecoveryCodes = codes,
                    pendingInvitation = result.invitation,
                    invitationWelcomePending = codes.isEmpty() && result.invitation != null,
                )
            } else {
                mutableState.update { it.copy(busy = false, session = result.session, message = "登录成功", error = null) }
            }
        }
    }

    fun requestLoginCode(email: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (email.isBlank()) return@launch showError("请输入邮箱")
        mutableState.update { it.copy(busy = true, error = null, message = null) }
        try {
            auth.requestEmailCode(email, "login")
            mutableState.update {
                it.copy(
                    busy = false,
                    verificationEmail = email.trim(),
                    message = "验证码已发送到邮箱，5 分钟内有效。新邮箱验证后会自动建号。",
                )
            }
        } catch (error: Exception) {
            mutableState.update { it.copy(busy = false, error = error.message ?: "验证码发送失败，请稍后重试。") }
        }
    }

    fun recoverWithCode(email: String, code: String, password: String, confirm: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (password != confirm) return@launch showError("两次输入的密码不一致")
        perform({ auth.recoverWithCode(email, code, password) }) {
            mutableState.value = AccountUiState(session = null, loading = false, flow = AccountFlow.LOGIN, message = "密码已更新，请使用新密码登录。")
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
                is java.net.SocketTimeoutException -> "网络超时，请稍后重试"
                is java.io.IOException -> "网络不稳定，请检查网络后重试"
                else -> "操作失败，请重试"
            }
            mutableState.update { it.copy(busy = false, error = message) }
        }
    }

    private fun showError(message: String) = mutableState.update { it.copy(error = message, message = null) }
}
