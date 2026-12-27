package com.heika.nativeapp.ui

import android.content.Context
import android.media.audiofx.LoudnessEnhancer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.heika.nativeapp.data.AudioNormalizePrefs
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

/**
 * 统一响度增强控制器（音乐 BGM + 视频 ExoPlayer 共用）：
 * - 通过 Android 系统 DSP `LoudnessEnhancer` 施加柔和无破音增益（默认 +250 mB / +2.5 dB）；
 * - 实时监听 `Player.Listener.onAudioSessionIdChanged` 与 `AudioNormalizePrefs` 开关变化；
 * - 对不支持音频特效的模拟器/定制 ROM 安全吞掉异常，确保零崩溃；
 * - `release()` 释放原生音频特效与监听，避免音频会话泄漏。
 */
@UnstableApi
class HeikaLoudnessController(context: Context) {
    companion object {
        /** 柔和增益上限：+250 mB（约 +2.5 dB），提升轻声片段响度且避免削波破音。 */
        const val TARGET_GAIN_MB = 250
    }

    private val appContext = context.applicationContext
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private var player: ExoPlayer? = null
    private var enhancer: LoudnessEnhancer? = null
    private var currentSessionId: Int = C.AUDIO_SESSION_ID_UNSET
    private var normalizeEnabled: Boolean = AudioNormalizePrefs.isEnabled(appContext)
    private var released: Boolean = false

    private val sessionListener = object : Player.Listener {
        override fun onAudioSessionIdChanged(audioSessionId: Int) {
            updateEnhancer(audioSessionId, normalizeEnabled)
        }
    }

    init {
        scope.launch {
            AudioNormalizePrefs.enabledFlow(appContext).collectLatest { enabled ->
                normalizeEnabled = enabled
                updateEnhancer(currentSessionId, enabled)
            }
        }
    }

    fun attach(target: ExoPlayer) {
        if (released) return
        if (player === target) {
            updateEnhancer(target.audioSessionId, normalizeEnabled)
            return
        }
        player?.removeListener(sessionListener)
        player = target
        target.addListener(sessionListener)
        updateEnhancer(target.audioSessionId, normalizeEnabled)
    }

    private fun updateEnhancer(sessionId: Int, enabled: Boolean) {
        if (released) return
        if (sessionId == C.AUDIO_SESSION_ID_UNSET || sessionId <= 0) {
            releaseEnhancerOnly()
            currentSessionId = C.AUDIO_SESSION_ID_UNSET
            return
        }
        if (sessionId != currentSessionId) {
            releaseEnhancerOnly()
            currentSessionId = sessionId
        }
        val active = enhancer ?: createEnhancerSafely(sessionId)?.also { enhancer = it } ?: return
        try {
            if (enabled) {
                active.setTargetGain(TARGET_GAIN_MB)
                active.enabled = true
            } else {
                active.setTargetGain(0)
                active.enabled = false
            }
        } catch (_: IllegalArgumentException) {
            releaseEnhancerOnly()
        } catch (_: UnsupportedOperationException) {
            releaseEnhancerOnly()
        } catch (_: RuntimeException) {
            releaseEnhancerOnly()
        }
    }

    private fun createEnhancerSafely(sessionId: Int): LoudnessEnhancer? = try {
        LoudnessEnhancer(sessionId)
    } catch (_: IllegalArgumentException) {
        null
    } catch (_: UnsupportedOperationException) {
        null
    } catch (_: RuntimeException) {
        null
    }

    private fun releaseEnhancerOnly() {
        val old = enhancer
        enhancer = null
        if (old != null) {
            try {
                old.enabled = false
            } catch (_: RuntimeException) {
            }
            try {
                old.release()
            } catch (_: RuntimeException) {
            }
        }
    }

    fun release() {
        if (released) return
        released = true
        player?.removeListener(sessionListener)
        player = null
        currentSessionId = C.AUDIO_SESSION_ID_UNSET
        releaseEnhancerOnly()
        scope.cancel()
    }
}

@androidx.annotation.OptIn(UnstableApi::class)
@Composable
fun rememberHeikaLoudnessController(player: ExoPlayer): HeikaLoudnessController {
    val context = LocalContext.current
    val controller = remember(context, player) {
        HeikaLoudnessController(context).also { it.attach(player) }
    }
    DisposableEffect(controller) {
        onDispose { controller.release() }
    }
    return controller
}
