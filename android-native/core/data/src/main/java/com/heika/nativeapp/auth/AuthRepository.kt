package com.heika.nativeapp.auth

import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.data.HeikaApi
import dagger.Lazy
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import android.webkit.CookieManager
import android.webkit.WebStorage
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

/**
 * Native authentication backed by the Supabase auth endpoints exposed through
 * /api/client-config, plus the HEIKA APIs hosted on the same origin.
 */
@Singleton
class AuthRepository @Inject constructor(
    private val store: SecureSessionStore,
    private val api: Lazy<HeikaApi>,
    private val httpClient: OkHttpClient,
) {
    private val mutex = Mutex()
    private val mutableSession = MutableStateFlow<HeikaSession?>(null)
    @Volatile private var cachedAccessToken: String? = null
    private var restored = false
    private var authConfig: AuthConfig? = null
    // 认证请求是所有接口的前置步骤，必须快速失败，
    // 否则一次弱网刷新会把整个 App 的首屏一起拖住。
    private val authClient: OkHttpClient by lazy {
        httpClient.newBuilder()
            .connectTimeout(8, java.util.concurrent.TimeUnit.SECONDS)
            .readTimeout(12, java.util.concurrent.TimeUnit.SECONDS)
            .writeTimeout(12, java.util.concurrent.TimeUnit.SECONDS)
            .callTimeout(15, java.util.concurrent.TimeUnit.SECONDS)
            .build()
    }
    val session: StateFlow<HeikaSession?> = mutableSession.asStateFlow()

    suspend fun restore(): HeikaSession? {
        if (!restored) {
            mutex.withLock {
                if (!restored) {
                    val read = store.read()
                    cachedAccessToken = read?.accessToken
                    mutableSession.value = read
                    restored = true
                }
            }
        }
        val existing = mutableSession.value ?: return null
        if (existing.expiresAtSeconds > nowSeconds() + 90) return existing
        // 已经有协程在刷新令牌时，本次直接用现有会话返回，
        // 不让首屏十几个请求一起排在刷新后面空等。
        if (!mutex.tryLock()) return existing
        return try {
            refreshLocked(existing)
        } finally {
            mutex.unlock()
        }
    }

    suspend fun currentToken(): String? = restore()?.accessToken

    /** 零阻塞内存快照：供 OkHttp 图片拦截器等非挂起线程直接读取当前 token，杜绝 runBlocking。 */
    fun peekAccessToken(): String? = cachedAccessToken

    /** 换取 60 秒有效的一次性网页登录凭证（会员中心等内嵌网页用）。 */
    suspend fun webSessionTicket(tokenOverride: String? = null): String? = withContext(Dispatchers.IO) {
        val token = tokenOverride ?: currentToken() ?: return@withContext null
        runCatching {
            val root = apiRequest("/api/v1/auth/web-session", token = token, body = JSONObject()) as? JSONObject
            val payload = root?.optJSONObject("data") ?: root
            payload?.optString("ticket")?.takeIf(String::isNotBlank)
        }.getOrNull()
    }

    suspend fun signIn(identifier: String, password: String) = withContext(Dispatchers.IO) {
        require(identifier.isNotBlank() && password.isNotEmpty()) { "请输入邮箱或手机号和密码" }
        val payload = apiRequest(
            "/api/v1/auth/login",
            body = JSONObject()
                .put("identifier", identifier.trim())
                .put("password", password)
                .put("clientType", "app")
                .put("sessionMode", "persistent"),
        ) as? JSONObject
        val sessionJson = payload?.optJSONObject("data") ?: throw IOException("账号或密码不正确")
        if (sessionJson.optBoolean("mfaRequired", false)) {
            val methodsObj = sessionJson.optJSONObject("methods") ?: JSONObject()
            val qArr = sessionJson.optJSONArray("questions")
            val questions = buildList {
                if (qArr != null) for (i in 0 until qArr.length()) add(qArr.optString(i))
            }
            throw MfaRequiredException(
                MfaChallenge(
                    mfaTicket = sessionJson.optString("mfaTicket"),
                    emailMasked = sessionJson.optString("emailMasked"),
                    allowTotp = methodsObj.optBoolean("totp", false),
                    allowEmail = methodsObj.optBoolean("email", false),
                    allowQuestions = methodsObj.optBoolean("securityQuestions", false),
                    questions = questions,
                ),
            )
        }
        save(bootstrap(sessionFromAuth(sessionJson)))
    }

    suspend fun sendMfaEmailCode(mfaTicket: String) = withContext(Dispatchers.IO) {
        apiRequest(
            "/api/v1/auth/mfa/verify",
            body = JSONObject().put("action", "send_email_code").put("mfaTicket", mfaTicket),
        )
    }

    suspend fun verifyMfaLogin(
        mfaTicket: String,
        method: String,
        code: String? = null,
        answers: List<String>? = null,
    ): HeikaSession = withContext(Dispatchers.IO) {
        val body = JSONObject().put("mfaTicket", mfaTicket).put("method", method)
        if (!code.isNullOrBlank()) body.put("code", code.trim())
        if (answers != null) {
            val arr = JSONArray()
            answers.forEach { arr.put(it.trim()) }
            body.put("answers", arr)
        }
        val payload = apiRequest("/api/v1/auth/mfa/verify", body = body) as? JSONObject
        val sessionJson = payload?.optJSONObject("data") ?: throw IOException("二级验证失败")
        save(bootstrap(sessionFromAuth(sessionJson)))
    }

    suspend fun getSecurityCenter(): JSONObject = withContext(Dispatchers.IO) {
        val token = currentToken() ?: throw IOException(HeikaLocale.t("请先登录"))
        val payload = apiRequest("/api/v1/auth/security", token = token) as? JSONObject
        payload?.optJSONObject("data") ?: JSONObject()
    }

    suspend fun postSecurityAction(body: JSONObject): JSONObject = withContext(Dispatchers.IO) {
        val token = currentToken() ?: throw IOException(HeikaLocale.t("请先登录"))
        val payload = apiRequest("/api/v1/auth/security", token = token, body = body) as? JSONObject
        payload?.optJSONObject("data") ?: JSONObject()
    }

    /** 发送邮箱验证码：purpose 为 signup（注册）、login（验证码登录）或 reset（找回密码）。 */
    suspend fun requestEmailCode(email: String, purpose: String, captchaTicket: String? = null) = withContext(Dispatchers.IO) {
        require(email.isNotBlank()) { "请输入邮箱" }
        apiRequest(
            "/api/v1/auth/otp/request",
            body = JSONObject().put("email", normalizeEmail(email)).put("purpose", purpose)
                .apply { captchaTicket?.trim()?.takeIf(String::isNotBlank)?.let { put("captchaTicket", it) } },
        )
    }

    /** 人机验证：下发滑块拼图挑战参数。 */
    suspend fun requestCaptchaChallenge(): JSONObject = withContext(Dispatchers.IO) {
        val payload = apiRequest("/api/v1/auth/captcha/challenge", body = JSONObject().put("purpose", "signup")) as? JSONObject
        payload?.optJSONObject("data") ?: throw IOException("人机验证加载失败，请稍后重试")
    }

    /** 人机验证：提交拼图答案与拖动轨迹，成功后返回一次性票据。 */
    suspend fun verifyCaptcha(id: String, x: Double, trace: JSONArray): String = withContext(Dispatchers.IO) {
        val payload = apiRequest(
            "/api/v1/auth/captcha/verify",
            body = JSONObject().put("id", id).put("x", x).put("trace", trace),
        ) as? JSONObject
        val ticket = payload?.optJSONObject("data")?.optString("ticket").orEmpty()
        if (ticket.isBlank()) throw IOException(HeikaLocale.t("验证未通过，请重试"))
        ticket
    }

    /** 分步注册第 2 步：校验邮箱验证码，换取注册票据。 */
    suspend fun verifySignupCode(email: String, code: String): String = withContext(Dispatchers.IO) {
        require(email.isNotBlank()) { "请输入邮箱" }
        val payload = apiRequest(
            "/api/v1/auth/verify-code",
            body = JSONObject().put("email", normalizeEmail(email)).put("code", code.trim()),
        ) as? JSONObject
        val ticket = payload?.optJSONObject("data")?.optString("ticket").orEmpty()
        if (ticket.isBlank()) throw IOException(HeikaLocale.t("验证码校验失败，请重新输入"))
        ticket
    }

    suspend fun requestSignUpCode(email: String, captchaTicket: String? = null): String {
        requestEmailCode(email, "signup", captchaTicket)
        return "sent"
    }

    /** 邮箱验证码登录；新邮箱验证后会自动建号。 */
    suspend fun signInWithEmailCode(email: String, code: String, nickname: String, inviteCode: String): EmailCodeLoginResult = withContext(Dispatchers.IO) {
        require(email.isNotBlank()) { "请输入邮箱" }
        val payload = apiRequest(
            "/api/v1/auth/otp/login",
            body = JSONObject().put("email", normalizeEmail(email)).put("code", code.trim())
                .apply { nickname.trim().takeIf(String::isNotBlank)?.let { put("nickname", it) } }
                .apply { inviteCode.trim().takeIf(String::isNotBlank)?.let { put("inviteCode", it) } },
        ) as? JSONObject
        val data = payload?.optJSONObject("data") ?: throw IOException("验证码登录失败，请稍后重试")
        val session = save(bootstrap(sessionFromAuth(data)))
        EmailCodeLoginResult(session, data.optBoolean("created", false), data.optJSONObject("invitation"))
    }

    suspend fun register(
        email: String,
        password: String,
        nickname: String,
        phone: String,
        code: String,
        inviteCode: String? = null,
        ticket: String? = null,
    ): Pair<HeikaSession, JSONObject?> = withContext(Dispatchers.IO) {
        require(email.isNotBlank()) { "请输入邮箱" }
        require(password.length >= 8) { "密码至少需要 8 位" }
        val target = normalizeEmail(email)
        val display = nickname.trim().ifBlank { target.substringBefore('@') }
        val registration = apiRequest(
            "/api/v1/auth/register",
            body = JSONObject().put("email", target).put("password", password)
                // 昵称与手机号后置：不填也能注册，之后可在资料页补齐。
                .apply { display.takeIf(String::isNotBlank)?.let { put("nickname", it) } }
                .apply { phone.trim().takeIf(String::isNotBlank)?.let { put("phone", it) } }
                .apply { code.trim().takeIf(String::isNotBlank)?.let { put("code", it) } }
                .apply { ticket?.trim()?.takeIf(String::isNotBlank)?.let { put("ticket", it) } }
                .apply { inviteCode?.trim()?.takeIf(String::isNotBlank)?.let { put("inviteCode", it) } },
        ) as? JSONObject
        val invitation = registration?.optJSONObject("data")?.optJSONObject("invitation")
        signIn(target, password) to invitation
    }

    suspend fun recoverWithCode(email: String, code: String, password: String) = withContext(Dispatchers.IO) {
        require(email.isNotBlank() && code.isNotBlank()) { "请输入注册邮箱和账号恢复码" }
        require(password.length >= 8) { "新密码至少需要 8 位" }
        apiRequest(
            "/api/v1/auth/recover",
            body = JSONObject().put("email", normalizeEmail(email)).put("code", code.trim()).put("password", password),
        )
        clearSession()
    }

    suspend fun signOut() = withContext(Dispatchers.IO) { clearSession() }

    /** 本机登录过的账号（含当前），供快捷切换使用。 */
    /**
     * 网页端注册成功后用一次性票据换会话，完成 APP 登录。
     *
     * 网页与 APP 各自持有独立会话（共用 refresh_token 会互相作废），
     * 因此走 /api/v1/auth/web-session/exchange 换一份新会话。
     */
    suspend fun signInWithWebTicket(ticket: String): HeikaSession = withContext(Dispatchers.IO) {
        require(ticket.isNotBlank()) { "登录凭证无效" }
        val payload = apiRequest(
            "/api/v1/auth/web-session/exchange",
            body = JSONObject().put("ticket", ticket),
        ) as? JSONObject
        val session = payload?.optJSONObject("data") ?: payload ?: throw IOException("网页注册同步失败，请重试")
        save(bootstrap(sessionFromAuth(session)))
    }

    suspend fun savedAccounts(): List<SecureSessionStore.StoredAccount> = withContext(Dispatchers.IO) { store.accounts() }

    suspend fun switchAccount(userId: String): HeikaSession? = withContext(Dispatchers.IO) {
        val target = store.accounts().firstOrNull { it.userId == userId } ?: return@withContext null
        // 直接写回主会话，令牌过期时首屏请求会自动走一次刷新。
        save(target.session)
    }

    suspend fun forgetAccount(userId: String) = withContext(Dispatchers.IO) { store.forget(userId) }

    suspend fun retryAfterUnauthorized(): String? = mutex.withLock {
        val existing = mutableSession.value ?: store.read() ?: return@withLock null
        refreshLocked(existing, force = true)?.accessToken
    }

    suspend fun current(): HeikaSession? = restore()

    private suspend fun refreshLocked(existing: HeikaSession, force: Boolean = false): HeikaSession? {
        if (!force && existing.expiresAtSeconds > nowSeconds() + 90) return existing
        return try {
            withContext(Dispatchers.IO) {
                val config = requireConfig()
                val body = JSONObject().put("refresh_token", existing.refreshToken)
                val refreshed = sessionFromAuth(
                    authPost(config, "/auth/v1/token?grant_type=refresh_token", body, "登录状态已失效"),
                    existing,
                ).copy(userId = existing.userId)
                save(refreshed)
            }
        } catch (error: Exception) {
            // 网络抖动、DNS 解析失败、网关 502 都不应该把用户踢下线。
            // 只有服务端明确判定 refresh token 已失效时，才清理本地会话。
            val revoked = error is AuthHttpException &&
                error.statusCode in setOf(400, 401) &&
                REVOKED_HINTS.any { error.message?.contains(it, ignoreCase = true) == true }
            if (revoked) {
                clearSession()
                null
            } else {
                cachedAccessToken = existing.accessToken
                mutableSession.value = existing
                restored = true
                existing
            }
        }
    }

    private suspend fun bootstrap(session: HeikaSession): HeikaSession {
        val response = apiRequest("/api/v1/auth/bootstrap", token = session.accessToken, body = JSONObject()) as? JSONObject
        val uid = response?.optJSONObject("data")?.optString("uid").orEmpty()
        if (uid.isBlank()) throw IOException(HeikaLocale.t("账号身份同步失败，请稍后重试"))
        return session.copy(userId = uid)
    }

    private suspend fun requireConfig(): AuthConfig {
        authConfig?.let { return it }
        val response = api.get().get("${BuildConfig.API_BASE_URL}/api/client-config")
        val raw = (if (response.isSuccessful) response.body() else response.errorBody())?.use { it.string() }.orEmpty()
        val json = parseJson(raw)
        if (!response.isSuccessful) throw IOException(json.optString("error").ifBlank { "账号服务暂不可用" })
        // gateway 是本站同域网关，认证请求由服务端转发；
        // 只有旧版服务端没有该字段时才退回 Supabase 原始地址。
        val url = sequenceOf("gateway", "url")
            .map { json.optString(it) }
            .firstOrNull { it.startsWith("https://") }
            ?.trimEnd('/')
            ?: throw IOException(HeikaLocale.t("账号服务地址配置无效"))
        val key = json.optString("key").trim()
        if (key.isBlank()) throw IOException(HeikaLocale.t("账号服务密钥配置无效"))
        return AuthConfig(url, key).also { authConfig = it }
    }

    private fun authPost(config: AuthConfig, path: String, body: JSONObject, fallback: String): JSONObject {
        val request = Request.Builder()
            .url("${config.url}$path")
            .header("apikey", config.key)
            .header("Accept", "application/json")
            .header("Content-Type", "application/json")
            .post(body.toString().toRequestBody(JSON))
            .build()
        return parseResponse(request, fallback) as? JSONObject ?: JSONObject()
    }

    private suspend fun apiRequest(path: String, token: String? = null, body: JSONObject? = null): Any? {
        val deviceModel = "${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}".trim().take(48)
        val builder = Request.Builder()
            .url("${BuildConfig.API_BASE_URL}$path")
            .header("Accept", "application/json")
            .header("X-Heika-Client", "android-app")
            .header("X-Heika-Device", deviceModel)
        token?.let { builder.header("Authorization", "Bearer $it") }
        if (body != null) {
            builder.header("Content-Type", "application/json")
                .post(body.toString().toRequestBody(JSON))
        } else builder.get()
        return parseResponse(builder.build(), "账号请求失败")
    }

    private fun parseResponse(request: Request, fallback: String): Any? {
        val response = authClient.newCall(request).execute()
        val raw = response.body?.use { it.string() }.orEmpty()
        val value = parseValue(raw)
        if (!response.isSuccessful) {
            val error = value as? JSONObject ?: JSONObject()
            throw AuthHttpException(response.code, localizedAuthError(error, fallback))
        }
        return value
    }

    private fun sessionFromAuth(json: JSONObject, fallback: HeikaSession? = null): HeikaSession {
        val user = json.optJSONObject("user") ?: JSONObject(fallback?.userJson ?: "{}")
        val accessToken = json.optString("access_token", fallback?.accessToken.orEmpty())
        val refreshToken = json.optString("refresh_token", fallback?.refreshToken.orEmpty())
        require(accessToken.isNotBlank() && refreshToken.isNotBlank()) { "账号会话无效，请重新登录" }
        return HeikaSession(
            userId = fallback?.userId.orEmpty(),
            email = user.optString("email", fallback?.email.orEmpty()).takeIf(String::isNotBlank),
            accessToken = accessToken,
            refreshToken = refreshToken,
            expiresAtSeconds = json.optLong("expires_at", nowSeconds() + json.optLong("expires_in", 3600)),
            tokenType = json.optString("token_type", fallback?.tokenType ?: "bearer"),
            userJson = user.toString(),
        )
    }

    private suspend fun save(session: HeikaSession): HeikaSession {
        store.write(session)
        restored = true
        cachedAccessToken = session.accessToken
        mutableSession.value = session
        return session
    }

    private suspend fun clearSession() {
        store.clear()
        cachedAccessToken = null
        mutableSession.value = null
        restored = true
        com.heika.nativeapp.feature.web.WebSessionSyncTracker.lastSyncedUserId = null
        // 同步清空 WebView Cookie 与 localStorage，防止重新登录或点击「创建账号」时串到旧账号网页态
        runCatching {
            withContext(Dispatchers.Main) {
                CookieManager.getInstance().apply {
                    removeAllCookies(null)
                    flush()
                }
                WebStorage.getInstance().deleteAllData()
            }
        }
    }

    private fun parseJson(raw: String) = (parseValue(raw) as? JSONObject) ?: JSONObject()

    /** 去掉首尾空白、全角空格与零宽字符，避免复制粘贴带进来的隐藏字符导致校验失败。 */
    private fun normalizeEmail(raw: String): String =
        raw.trim().lowercase().replace(Regex("[\\s\\u200B\\u200C\\u200D\\uFEFF]"), "")

    /** 把 GoTrue 的英文错误码/文案翻成用户能看懂的中文。 */
    private fun localizedAuthError(error: JSONObject, fallback: String): String {
        val code = error.optString("error_code").ifBlank { error.optString("code") }
        AUTH_ERRORS[code]?.let { return it }
        val raw = sequenceOf("error_description", "msg", "message", "error")
            .map { error.optString(it) }
            .firstOrNull { it.isNotBlank() }
            ?: return fallback
        return when {
            raw.contains("Invalid login credentials", ignoreCase = true) -> "邮箱或密码不正确"
            raw.contains("Email not confirmed", ignoreCase = true) -> "邮箱尚未验证，请先完成验证"
            raw.contains("User already registered", ignoreCase = true) -> "该邮箱已注册，请直接登录"
            raw.contains("Password should be", ignoreCase = true) -> "密码长度不足，至少需要 8 位"
            raw.contains("For security purposes", ignoreCase = true) -> "操作过于频繁，请稍后再试"
            raw.contains("Email rate limit", ignoreCase = true) -> "邮件发送过于频繁，请稍后再试"
            raw.contains("invalid_grant", ignoreCase = true) ||
                raw.contains("Invalid Refresh Token", ignoreCase = true) -> "登录状态已失效，请重新登录"
            else -> raw
        }
    }
    private fun parseValue(raw: String): Any? = if (raw.isBlank()) JSONObject() else runCatching {
        org.json.JSONTokener(raw).nextValue()
    }.getOrElse { JSONObject() }
    private fun nowSeconds() = System.currentTimeMillis() / 1000

    private data class AuthConfig(val url: String, val key: String)

    private class AuthHttpException(val statusCode: Int, message: String) : IOException(message)

    private companion object {
        val JSON = "application/json; charset=utf-8".toMediaType()
        val REVOKED_HINTS = listOf("refresh_token", "invalid_grant", "refresh token", "重新登录")
        val AUTH_ERRORS = mapOf(
            "invalid_credentials" to "邮箱或密码不正确",
            "email_not_confirmed" to "邮箱尚未验证，请先完成验证",
            "user_already_exists" to "该邮箱已注册，请直接登录",
            "weak_password" to "密码强度不足，至少需要 8 位",
            "over_request_rate_limit" to "操作过于频繁，请稍后再试",
            "over_email_send_rate_limit" to "邮件发送过于频繁，请稍后再试",
            "invalid_grant" to "登录状态已失效，请重新登录",
            "refresh_token_not_found" to "登录状态已失效，请重新登录",
            "session_not_found" to "登录状态已失效，请重新登录",
        )
    }
}

/** 邮箱验证码登录结果：created 表示本次验证码登录顺带自动建了号。 */
data class EmailCodeLoginResult(
    val session: HeikaSession,
    val created: Boolean,
    val invitation: JSONObject?,
)


data class MfaChallenge(
    val mfaTicket: String,
    val emailMasked: String,
    val allowTotp: Boolean,
    val allowEmail: Boolean,
    val allowQuestions: Boolean,
    val questions: List<String>,
)

class MfaRequiredException(val challenge: MfaChallenge) : IOException("请完成二级验证（Beta）")
