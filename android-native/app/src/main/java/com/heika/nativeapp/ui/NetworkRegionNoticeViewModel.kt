package com.heika.nativeapp.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import android.content.Context
import android.net.ConnectivityManager
import com.heika.nativeapp.BuildConfig
import com.heika.nativeapp.ui.NetworkNoticePreferences
import com.heika.nativeapp.data.HeikaApi
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import org.json.JSONObject

enum class NetworkQuality { CHECKING, NORMAL, SLOW, OFFLINE, TIMEOUT, UNAVAILABLE }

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

@HiltViewModel
class NetworkRegionNoticeViewModel @Inject constructor(
    private val api: HeikaApi,
    private val preferences: NativePreferences,
    @ApplicationContext private val context: Context,
) : ViewModel() {
    private val mutableNotice = MutableStateFlow<NetworkNoticeState?>(null)
    val notice = mutableNotice.asStateFlow()
    private var started = false
    private val manualConfig = NetworkNoticeConfig(
        enabled = false,
        region = "本站",
        message = "此项检测只测量黑卡本站接口的应用层响应，不代表纯网络 RTT。",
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
                // 检测正常时不打断用户，并从本次检测时间重新开始冷却期。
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
        val connectivity = context.getSystemService(ConnectivityManager::class.java)
        val active = connectivity?.activeNetwork
        val capabilities = active?.let(connectivity::getNetworkCapabilities)
        if (active == null || capabilities?.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET) != true) {
            return NetworkNoticeState(config, NetworkQuality.OFFLINE)
        }

        val samples = mutableListOf<Long>()
        var timeoutCount = 0
        var failureCount = 0
        repeat(config.sampleCount) { index ->
            val startedAt = System.nanoTime()
            try {
                val nonce = System.nanoTime()
                val response = withTimeout(config.timeoutMs.toLong()) {
                    api.get("${BuildConfig.API_BASE_URL}/api/v1/network-notice?probe=1&sample=$nonce")
                }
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
        val quality = when {
            latency != null && latency >= config.latencyThresholdMs -> NetworkQuality.SLOW
            latency != null -> NetworkQuality.NORMAL
            timeoutCount > 0 && timeoutCount == failureCount -> NetworkQuality.TIMEOUT
            else -> NetworkQuality.UNAVAILABLE
        }
        return NetworkNoticeState(config, quality, latency)
    }
}
