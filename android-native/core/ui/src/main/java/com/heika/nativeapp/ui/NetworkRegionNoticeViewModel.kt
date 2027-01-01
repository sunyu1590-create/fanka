package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import android.content.Context
import android.net.ConnectivityManager
import android.os.Build
import android.net.Network
import android.net.NetworkCapabilities
import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.data.HeikaApi
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import org.json.JSONObject

enum class NetworkQuality { CHECKING, NORMAL, SLOW, OFFLINE, TIMEOUT, UNAVAILABLE }

data class DiagnosticHistoryEntry(
    val timestamp: Long,
    val apiLatencyMs: Long?,
    val staticLatencyMs: Long?,
    val transport: String,
    val tone: NetworkDiagnosticTone,
)

enum class NetworkDiagnosticTone { CHECKING, OK, WARN, BAD }

data class NetworkNoticeConfig(
    val enabled: Boolean,
    val region: String,
    val message: String,
    val version: Int,
    val cooldownDays: Int,
    val latencyThresholdMs: Int,
    val sampleCount: Int,
    val sampleIntervalMs: Int,
    val timeoutMs: Int,
)

data class NetworkNoticeState(
    val config: NetworkNoticeConfig,
    val quality: NetworkQuality,
    val latencyMs: Long? = null,
)

data class NetworkDiagnosticState(
    val checkingAll: Boolean = false,
    val busyKey: String? = null,
    val lastCheckedAt: Long = 0L,
    val region: String = "本站",
    val regionMessage: String = "",
    val latencyThresholdMs: Int = 1800,
    val apiTone: NetworkDiagnosticTone = NetworkDiagnosticTone.CHECKING,
    val apiStatusText: String = "检测中",
    val apiLatencyMs: Long? = null,
    val apiSamples: List<Long> = emptyList(),
    val apiHttpStatus: Int? = null,
    val apiDetail: String = "正在采样本站应用层接口",
    val staticTone: NetworkDiagnosticTone = NetworkDiagnosticTone.CHECKING,
    val staticStatusText: String = "检测中",
    val staticLatencyMs: Long? = null,
    val staticHttpStatus: Int? = null,
    val staticAssetPath: String = "/manifest.webmanifest",
    val staticDetail: String = "正在探测同源静态资源",
    val envTone: NetworkDiagnosticTone = NetworkDiagnosticTone.OK,
    val envStatusText: String = "环境正常",
    val online: Boolean = true,
    val networkTransport: String = "未知",
    val vpnActive: Boolean = false,
    val networkChangedHint: Boolean = false,
    val history: List<DiagnosticHistoryEntry> = emptyList(),
) {
    val rootCauseAdvice: String
        get() = when {
            !online -> HeikaLocale.t("当前设备处于离线状态，请检查系统飞行模式、Wi-Fi 或蜂窝数据开关。")
            vpnActive && (apiTone == NetworkDiagnosticTone.BAD || apiTone == NetworkDiagnosticTone.WARN) ->
                "检测到已启用代理/VPN 且链路耗时偏高或超时，建议切换更近节点或尝试直连后重测。"
            (region.contains("中国大陆") || region.contains("大陆")) && apiTone != NetworkDiagnosticTone.OK ->
                "当前处于中国大陆直连环境，跨境链路可能存在抖动或延迟偏高，建议切换更稳定网络或代理节点。"
            apiSamples.size >= 2 && ((apiSamples.maxOrNull() ?: 0L) - (apiSamples.minOrNull() ?: 0L)) >= 600L ->
                "多次采样延迟波动较大（Wi-Fi / 蜂窝网络抖动），建议切换至信号更稳定的网络后重测。"
            apiTone == NetworkDiagnosticTone.OK && staticTone == NetworkDiagnosticTone.OK ->
                "本站接口与静态资源链路均保持低延迟稳定响应，当前网络环境良好。"
            else -> HeikaLocale.t("如持续异常，可点击下方「附带诊断反馈」一键提交脱敏报告。")
        }
    val overallTone: NetworkDiagnosticTone
        get() {
            val tones = listOf(apiTone, staticTone, envTone)
            return when {
                checkingAll || NetworkDiagnosticTone.CHECKING in tones -> NetworkDiagnosticTone.CHECKING
                NetworkDiagnosticTone.BAD in tones -> NetworkDiagnosticTone.BAD
                NetworkDiagnosticTone.WARN in tones -> NetworkDiagnosticTone.WARN
                else -> NetworkDiagnosticTone.OK
            }
        }

    val overallTitle: String
        get() = when (overallTone) {
            NetworkDiagnosticTone.CHECKING -> HeikaLocale.t("正在检测连接质量")
            NetworkDiagnosticTone.BAD -> HeikaLocale.t("检测到连接异常")
            NetworkDiagnosticTone.WARN -> HeikaLocale.t("连接可用但响应偏慢")
            NetworkDiagnosticTone.OK -> HeikaLocale.t("当前访问状态正常")
        }
}

@HiltViewModel
class NetworkRegionNoticeViewModel @Inject constructor(
    private val api: HeikaApi,
    private val preferences: NativePreferences,
    @ApplicationContext private val context: Context,
) : ViewModel() {
    private val mutableNotice = MutableStateFlow<NetworkNoticeState?>(null)
    val notice = mutableNotice.asStateFlow()

    private val mutableDiagnostic = MutableStateFlow(NetworkDiagnosticState())
    val diagnostic = mutableDiagnostic.asStateFlow()

    private var started = false
    private var cachedConfig: NetworkNoticeConfig? = null
    private var activeNetworkCallback: ConnectivityManager.NetworkCallback? = null

    fun observeNetworkChanges() {
        if (activeNetworkCallback != null) return
        val cm = context.getSystemService(ConnectivityManager::class.java) ?: return
        val cb = object : ConnectivityManager.NetworkCallback() {
            private var seenInitial = false
            override fun onAvailable(network: Network) {
                if (seenInitial) {
                    val env = inspectEnv()
                    mutableDiagnostic.value = mutableDiagnostic.value.copy(
                        networkChangedHint = true,
                        online = env.third.first,
                        networkTransport = env.third.second,
                        vpnActive = env.third.third,
                    )
                } else {
                    seenInitial = true
                }
            }
            override fun onLost(network: Network) {
                val env = inspectEnv()
                mutableDiagnostic.value = mutableDiagnostic.value.copy(
                    networkChangedHint = true,
                    online = env.third.first,
                    networkTransport = env.third.second,
                    vpnActive = env.third.third,
                    envTone = env.first,
                    envStatusText = env.second,
                )
            }
            override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                if (!seenInitial) {
                    seenInitial = true
                    return
                }
                val env = inspectEnv()
                val cur = mutableDiagnostic.value
                if (cur.networkTransport != env.third.second || cur.vpnActive != env.third.third) {
                    mutableDiagnostic.value = cur.copy(
                        networkChangedHint = true,
                        online = env.third.first,
                        networkTransport = env.third.second,
                        vpnActive = env.third.third,
                    )
                }
            }
        }
        runCatching {
            cm.registerDefaultNetworkCallback(cb)
            activeNetworkCallback = cb
        }
    }

    fun stopObservingNetworkChanges() {
        val cb = activeNetworkCallback ?: return
        activeNetworkCallback = null
        val cm = context.getSystemService(ConnectivityManager::class.java) ?: return
        runCatching { cm.unregisterNetworkCallback(cb) }
    }

    override fun onCleared() {
        stopObservingNetworkChanges()
        super.onCleared()
    }

    private val manualConfig = NetworkNoticeConfig(
        enabled = false,
        region = "本站",
        message = HeikaLocale.t("此项检测只测量黑卡本站接口的应用层响应，不代表纯网络 RTT。"),
        version = 1,
        cooldownDays = 7,
        latencyThresholdMs = 1800,
        sampleCount = 3,
        sampleIntervalMs = 250,
        timeoutMs = 3500,
    )

    fun checkNetworkNotice() {
        if (started) return
        started = true
        viewModelScope.launch(HeikaCoroutineGuard) {
            val config = loadConfig() ?: return@launch
            cachedConfig = config
            val saved = runCatching { preferences.networkNoticePreferences() }.getOrDefault(NetworkNoticePreferences())
            if (saved.disabledVersion == config.version) return@launch
            val firstVisit = saved.lastShownAt == 0L
            val cooldownElapsed = System.currentTimeMillis() - saved.lastShownAt >= config.cooldownDays * 86_400_000L
            if (!firstVisit && !cooldownElapsed) return@launch

            val result = measure(config)
            if (firstVisit || result.quality != NetworkQuality.NORMAL) {
                runCatching { preferences.markNetworkNoticeSeen(config.version, System.currentTimeMillis()) }
                mutableNotice.value = result
            } else {
                runCatching { preferences.markNetworkNoticeSeen(config.version, System.currentTimeMillis()) }
            }
        }
    }

    fun recheck() {
        val current = mutableNotice.value ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableNotice.value = current.copy(quality = NetworkQuality.CHECKING, latencyMs = null)
            mutableNotice.value = measure(current.config)
        }
    }

    fun openManual() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            val config = loadConfig() ?: manualConfig
            cachedConfig = config
            mutableNotice.value = NetworkNoticeState(config, NetworkQuality.CHECKING)
            mutableNotice.value = measure(config)
        }
    }

    fun dismissForNow() {
        val current = mutableNotice.value ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            if (current.config.enabled) runCatching { preferences.markNetworkNoticeSeen(current.config.version, System.currentTimeMillis()) }
            mutableNotice.value = null
        }
    }

    fun doNotRemind() {
        val current = mutableNotice.value ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { preferences.disableNetworkNotice(current.config.version, System.currentTimeMillis()) }
            mutableNotice.value = null
        }
    }

    fun runFullDiagnostic() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            val env = inspectEnv()
            mutableDiagnostic.value = mutableDiagnostic.value.copy(
                checkingAll = true,
                busyKey = null,
                apiTone = NetworkDiagnosticTone.CHECKING,
                apiStatusText = "检测中",
                staticTone = NetworkDiagnosticTone.CHECKING,
                staticStatusText = "检测中",
                envTone = env.first,
                envStatusText = env.second,
                online = env.third.first,
                networkTransport = env.third.second,
                vpnActive = env.third.third,
            )
            val config = loadConfig() ?: cachedConfig ?: manualConfig
            cachedConfig = config
            val (apiRes, staticRes) = coroutineScope {
                val a = async { probeApiDetail(config) }
                val s = async { probeStaticDetail(config.timeoutMs) }
                a.await() to s.await()
            }
            val refreshedEnv = inspectEnv()
            val now = System.currentTimeMillis()
            val prevHistory = mutableDiagnostic.value.history
            val nextState = NetworkDiagnosticState(
                checkingAll = false,
                busyKey = null,
                lastCheckedAt = now,
                region = config.region,
                regionMessage = if (config.enabled) config.message else "",
                latencyThresholdMs = config.latencyThresholdMs,
                apiTone = apiRes.tone,
                apiStatusText = apiRes.statusText,
                apiLatencyMs = apiRes.latencyMs,
                apiSamples = apiRes.samples,
                apiHttpStatus = apiRes.httpStatus,
                apiDetail = apiRes.detail,
                staticTone = staticRes.tone,
                staticStatusText = staticRes.statusText,
                staticLatencyMs = staticRes.latencyMs,
                staticHttpStatus = staticRes.httpStatus,
                staticAssetPath = staticRes.assetPath,
                staticDetail = staticRes.detail,
                envTone = refreshedEnv.first,
                envStatusText = refreshedEnv.second,
                online = refreshedEnv.third.first,
                networkTransport = refreshedEnv.third.second,
                vpnActive = refreshedEnv.third.third,
                networkChangedHint = false,
                history = prevHistory,
            )
            val entry = DiagnosticHistoryEntry(
                timestamp = now,
                apiLatencyMs = apiRes.latencyMs,
                staticLatencyMs = staticRes.latencyMs,
                transport = refreshedEnv.third.second,
                tone = nextState.overallTone,
            )
            mutableDiagnostic.value = nextState.copy(history = (listOf(entry) + prevHistory).take(5))
        }
    }

    fun runSingleDiagnostic(key: String) {
        if (mutableDiagnostic.value.checkingAll || mutableDiagnostic.value.busyKey != null) return
        viewModelScope.launch(HeikaCoroutineGuard) {
            val config = cachedConfig ?: loadConfig() ?: manualConfig
            cachedConfig = config
            mutableDiagnostic.value = mutableDiagnostic.value.copy(busyKey = key)
            when (key) {
                "api" -> {
                    mutableDiagnostic.value = mutableDiagnostic.value.copy(apiTone = NetworkDiagnosticTone.CHECKING, apiStatusText = "检测中")
                    val r = probeApiDetail(config)
                    mutableDiagnostic.value = mutableDiagnostic.value.copy(
                        busyKey = null,
                        lastCheckedAt = System.currentTimeMillis(),
                        apiTone = r.tone,
                        apiStatusText = r.statusText,
                        apiLatencyMs = r.latencyMs,
                        apiSamples = r.samples,
                        apiHttpStatus = r.httpStatus,
                        apiDetail = r.detail,
                    )
                }
                "static" -> {
                    mutableDiagnostic.value = mutableDiagnostic.value.copy(staticTone = NetworkDiagnosticTone.CHECKING, staticStatusText = "检测中")
                    val r = probeStaticDetail(config.timeoutMs)
                    mutableDiagnostic.value = mutableDiagnostic.value.copy(
                        busyKey = null,
                        lastCheckedAt = System.currentTimeMillis(),
                        staticTone = r.tone,
                        staticStatusText = r.statusText,
                        staticLatencyMs = r.latencyMs,
                        staticHttpStatus = r.httpStatus,
                        staticAssetPath = r.assetPath,
                        staticDetail = r.detail,
                    )
                }
                else -> {
                    val env = inspectEnv()
                    mutableDiagnostic.value = mutableDiagnostic.value.copy(
                        busyKey = null,
                        lastCheckedAt = System.currentTimeMillis(),
                        envTone = env.first,
                        envStatusText = env.second,
                        online = env.third.first,
                        networkTransport = env.third.second,
                        vpnActive = env.third.third,
                    )
                }
            }
        }
    }

    fun buildDiagnosticSummary(): String {
        val d = mutableDiagnostic.value
        val ts = if (d.lastCheckedAt > 0L) SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.CHINA).format(Date(d.lastCheckedAt)) else "未完成"
        val sampleText = if (d.apiSamples.isNotEmpty()) "${d.apiSamples.joinToString(" / ")} ms" else "无有效采样"
        return buildString {
            appendLine(HeikaLocale.t("HEIKA 环境访问诊断摘要"))
            appendLine(HeikaLocale.t("检测时间：$ts"))
            appendLine(HeikaLocale.t("综合结论：${d.overallTitle}"))
            appendLine(HeikaLocale.t("本站接口：${d.apiStatusText}（中位 ${d.apiLatencyMs?.let { "$it ms" } ?: "—"}，采样 $sampleText，HTTP ${d.apiHttpStatus ?: "—"}，区域 ${d.region}）"))
            appendLine(HeikaLocale.t("静态资源：${d.staticStatusText}（耗时 ${d.staticLatencyMs?.let { "$it ms" } ?: "—"}，HTTP ${d.staticHttpStatus ?: "—"}，路径 ${d.staticAssetPath}）"))
            append(HeikaLocale.t("运行环境：${d.envStatusText}（${if (d.online) "在线" else "离线"}，接入 ${d.networkTransport}，代理/VPN ${if (d.vpnActive) "已启用" else "未检测到"}，Android v${BuildConfig.VERSION_NAME}）"))
        }
    }

    /** 脱敏客户端诊断报告：不含任何用户 Token、账号 ID 或个人敏感信息，可直接附带到意见反馈。 */
    fun buildRedactedDiagnosticReport(): String {
        val d = mutableDiagnostic.value
        val summary = buildDiagnosticSummary()
        val historyLines = if (d.history.isEmpty()) "无历史记录" else d.history.joinToString("\n") { h ->
            val t = SimpleDateFormat("HH:mm:ss", Locale.CHINA).format(Date(h.timestamp))
            "  - $t | ${h.transport} | API ${h.apiLatencyMs?.let { "${it}ms" } ?: "超时/失败"} | 静态 ${h.staticLatencyMs?.let { "${it}ms" } ?: "—"}"
        }
        return buildString {
            appendLine(summary)
            appendLine(HeikaLocale.t("根因建议：${d.rootCauseAdvice}"))
            appendLine(HeikaLocale.t("设备型号：${Build.MANUFACTURER} ${Build.MODEL} (Android ${Build.VERSION.RELEASE}, API ${Build.VERSION.SDK_INT})"))
            appendLine(HeikaLocale.t("最近 ${d.history.size} 次测速趋势："))
            append(historyLines)
        }
    }

    private fun inspectEnv(): Triple<NetworkDiagnosticTone, String, Triple<Boolean, String, Boolean>> {
        val connectivity = context.getSystemService(ConnectivityManager::class.java)
        val active = connectivity?.activeNetwork
        val capabilities = active?.let(connectivity::getNetworkCapabilities)
        val online = active != null && capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        val vpn = capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true
        val transport = when {
            !online -> HeikaLocale.t("离线")
            capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true -> "Wi-Fi"
            capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true -> HeikaLocale.t("移动网络")
            capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true -> HeikaLocale.t("以太网")
            else -> HeikaLocale.t("在线")
        }
        val tone = if (online) NetworkDiagnosticTone.OK else NetworkDiagnosticTone.BAD
        val status = if (online) "环境正常" else "设备离线"
        return Triple(tone, status, Triple(online, transport, vpn))
    }

    private data class ApiProbeDetail(
        val tone: NetworkDiagnosticTone,
        val statusText: String,
        val latencyMs: Long?,
        val samples: List<Long>,
        val httpStatus: Int?,
        val detail: String,
    )

    private data class StaticProbeDetail(
        val tone: NetworkDiagnosticTone,
        val statusText: String,
        val latencyMs: Long?,
        val httpStatus: Int?,
        val assetPath: String,
        val detail: String,
    )

    private suspend fun probeApiDetail(config: NetworkNoticeConfig): ApiProbeDetail {
        val env = inspectEnv()
        if (!env.third.first) {
            return ApiProbeDetail(NetworkDiagnosticTone.BAD, HeikaLocale.t("设备离线"), null, emptyList(), null, HeikaLocale.t("当前设备未连接网络"))
        }
        val samples = mutableListOf<Long>()
        var timeoutCount = 0
        var failureCount = 0
        var lastStatus: Int? = null
        repeat(config.sampleCount) { index ->
            val startedAt = System.nanoTime()
            try {
                val nonce = System.nanoTime()
                val response = withTimeout(config.timeoutMs.toLong()) {
                    api.get("${BuildConfig.API_BASE_URL}/api/v1/network-notice?probe=1&sample=$nonce")
                }
                lastStatus = response.code()
                if (!response.isSuccessful) {
                    response.errorBody()?.close()
                    failureCount += 1
                } else {
                    response.body()?.close()
                    samples += ((System.nanoTime() - startedAt) / 1_000_000L).coerceAtLeast(0L)
                }
            } catch (error: CancellationException) {
                if (error is TimeoutCancellationException) {
                    timeoutCount += 1
                    failureCount += 1
                } else throw error
            } catch (_: Exception) {
                failureCount += 1
            }
            if (index + 1 < config.sampleCount) delay(config.sampleIntervalMs.toLong())
        }
        val latency = samples.sorted().let { sorted ->
            when {
                sorted.isEmpty() -> null
                sorted.size % 2 == 1 -> sorted[sorted.size / 2]
                else -> (sorted[sorted.size / 2 - 1] + sorted[sorted.size / 2]) / 2
            }
        }
        return when {
            latency != null && latency >= config.latencyThresholdMs -> ApiProbeDetail(
                NetworkDiagnosticTone.WARN, HeikaLocale.t("响应偏慢"), latency, samples, lastStatus, HeikaLocale.t("中位耗时高于 ${config.latencyThresholdMs} ms"),
            )
            latency != null -> ApiProbeDetail(
                NetworkDiagnosticTone.OK, HeikaLocale.t("响应正常"), latency, samples, lastStatus, HeikaLocale.t("${samples.size}/${config.sampleCount} 次成功 · 阈值 ${config.latencyThresholdMs} ms"),
            )
            timeoutCount > 0 && timeoutCount == failureCount -> ApiProbeDetail(
                NetworkDiagnosticTone.BAD, HeikaLocale.t("请求超时"), null, samples, lastStatus, HeikaLocale.t("超过 ${config.timeoutMs} ms 未收到应用层响应"),
            )
            else -> ApiProbeDetail(
                NetworkDiagnosticTone.BAD, HeikaLocale.t("接口异常"), null, samples, lastStatus, lastStatus?.let { "接口返回 HTTP $it" } ?: HeikaLocale.t("本站探活接口暂不可达"),
            )
        }
    }

    private suspend fun probeStaticDetail(timeoutMs: Int): StaticProbeDetail {
        val env = inspectEnv()
        val path = "/manifest.webmanifest"
        if (!env.third.first) {
            return StaticProbeDetail(NetworkDiagnosticTone.BAD, HeikaLocale.t("设备离线"), null, null, path, HeikaLocale.t("设备离线，无法探测静态资源"))
        }
        val startedAt = System.nanoTime()
        return try {
            val response = withTimeout(timeoutMs.toLong()) {
                api.get("${BuildConfig.API_BASE_URL}$path")
            }
            val status = response.code()
            val elapsed = ((System.nanoTime() - startedAt) / 1_000_000L).coerceAtLeast(0L)
            if (response.isSuccessful) {
                response.body()?.close()
                if (elapsed >= 2000L) {
                    StaticProbeDetail(NetworkDiagnosticTone.WARN, HeikaLocale.t("加载偏慢"), elapsed, status, path, HeikaLocale.t("同源静态资源可访问但耗时较高"))
                } else {
                    StaticProbeDetail(NetworkDiagnosticTone.OK, HeikaLocale.t("连通正常"), elapsed, status, path, HeikaLocale.t("同源静态资源响应正常"))
                }
            } else {
                response.errorBody()?.close()
                StaticProbeDetail(NetworkDiagnosticTone.BAD, HeikaLocale.t("资源异常"), elapsed, status, path, HeikaLocale.t("静态资源返回 HTTP $status"))
            }
        } catch (error: CancellationException) {
            if (error is TimeoutCancellationException) {
                StaticProbeDetail(NetworkDiagnosticTone.BAD, HeikaLocale.t("请求超时"), null, null, path, HeikaLocale.t("超过 $timeoutMs ms 未完成静态资源加载"))
            } else throw error
        } catch (_: Exception) {
            StaticProbeDetail(NetworkDiagnosticTone.BAD, HeikaLocale.t("无法访问"), null, null, path, HeikaLocale.t("同源静态资源暂不可达"))
        }
    }

    private suspend fun loadConfig(): NetworkNoticeConfig? = runCatching {
        val response = api.get("${BuildConfig.API_BASE_URL}/api/v1/network-notice")
        if (!response.isSuccessful) { response.errorBody()?.close(); return@runCatching null }
        val root = response.body()?.use { JSONObject(it.string()) } ?: return@runCatching null
        val data = root.optJSONObject("data") ?: return@runCatching null
        if (!data.optBoolean("enabled") || data.optString("region").isBlank() || data.optString("message").isBlank()) return@runCatching null
        NetworkNoticeConfig(
            enabled = true,
            region = data.optString("region").take(40),
            message = data.optString("message").take(1000),
            version = data.optInt("version", 1).coerceAtLeast(1),
            cooldownDays = data.optInt("cooldown_days", 7).coerceIn(1, 60),
            latencyThresholdMs = data.optInt("latency_threshold_ms", 1800).coerceIn(300, 10_000),
            sampleCount = data.optInt("sample_count", 3).coerceIn(1, 5),
            sampleIntervalMs = data.optInt("sample_interval_ms", 250).coerceIn(100, 1000),
            timeoutMs = data.optInt("timeout_ms", 3500).coerceIn(1000, 10_000),
        )
    }.getOrNull()

    private suspend fun measure(config: NetworkNoticeConfig): NetworkNoticeState {
        val env = inspectEnv()
        if (!env.third.first) {
            return NetworkNoticeState(config, NetworkQuality.OFFLINE)
        }
        val detail = probeApiDetail(config)
        val quality = when {
            detail.tone == NetworkDiagnosticTone.OK -> NetworkQuality.NORMAL
            detail.tone == NetworkDiagnosticTone.WARN -> NetworkQuality.SLOW
            detail.statusText == "请求超时" -> NetworkQuality.TIMEOUT
            else -> NetworkQuality.UNAVAILABLE
        }
        return NetworkNoticeState(config, quality, detail.latencyMs)
    }
}
