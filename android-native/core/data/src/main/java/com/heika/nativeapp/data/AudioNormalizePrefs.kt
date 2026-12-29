package com.heika.nativeapp.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * 统一音量/响度自动均衡与视频流静音偏好（音乐 + 视频共用）。
 * 使用 SharedPreferences 持久化并通过 StateFlow 实时广播给所有播放器与设置页。
 */
object AudioNormalizePrefs {
    private const val PREFS_NAME = "heika_audio_prefs"
    const val KEY_ENABLED = "heika_volume_normalize"
    const val KEY_VIDEO_MUTE_MODE = "video_mute_mode"
    const val KEY_VIDEO_LAST_MUTED = "video_last_muted"

    const val MUTE_MODE_REMEMBER = "remember"
    const val MUTE_MODE_ALWAYS_MUTED = "always_muted"
    const val MUTE_MODE_ALWAYS_UNMUTED = "always_unmuted"

    private val validMuteModes = setOf(
        MUTE_MODE_REMEMBER,
        MUTE_MODE_ALWAYS_MUTED,
        MUTE_MODE_ALWAYS_UNMUTED,
    )

    private val lock = Any()

    @Volatile
    private var stateFlow: MutableStateFlow<Boolean>? = null

    @Volatile
    private var muteModeFlow: MutableStateFlow<String>? = null

    @Volatile
    private var lastMutedFlow: MutableStateFlow<Boolean>? = null

    private fun ensureFlow(context: Context): MutableStateFlow<Boolean> {
        stateFlow?.let { return it }
        return synchronized(lock) {
            stateFlow ?: run {
                val appContext = context.applicationContext
                val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val initial = prefs.getBoolean(KEY_ENABLED, true)
                MutableStateFlow(initial).also { stateFlow = it }
            }
        }
    }

    private fun normalizeMuteMode(raw: String?): String =
        if (raw != null && raw in validMuteModes) raw else MUTE_MODE_REMEMBER

    private fun ensureMuteModeFlow(context: Context): MutableStateFlow<String> {
        muteModeFlow?.let { return it }
        return synchronized(lock) {
            muteModeFlow ?: run {
                val appContext = context.applicationContext
                val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val initial = normalizeMuteMode(prefs.getString(KEY_VIDEO_MUTE_MODE, MUTE_MODE_REMEMBER))
                MutableStateFlow(initial).also { muteModeFlow = it }
            }
        }
    }

    fun enabledFlow(context: Context): StateFlow<Boolean> = ensureFlow(context).asStateFlow()

    fun isEnabled(context: Context): Boolean = ensureFlow(context).value

    fun setEnabled(context: Context, enabled: Boolean) {
        val appContext = context.applicationContext
        appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_ENABLED, enabled)
            .apply()
        ensureFlow(appContext).value = enabled
    }

    fun videoMuteModeFlow(context: Context): StateFlow<String> = ensureMuteModeFlow(context).asStateFlow()

    fun getVideoMuteMode(context: Context): String = ensureMuteModeFlow(context).value

    fun setVideoMuteMode(context: Context, mode: String) {
        val normalized = normalizeMuteMode(mode)
        val appContext = context.applicationContext
        appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_VIDEO_MUTE_MODE, normalized)
            .apply()
        ensureMuteModeFlow(appContext).value = normalized
    }

    private fun ensureLastMutedFlow(context: Context): MutableStateFlow<Boolean> {
        lastMutedFlow?.let { return it }
        return synchronized(lock) {
            lastMutedFlow ?: run {
                val appContext = context.applicationContext
                val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val initial = prefs.getBoolean(KEY_VIDEO_LAST_MUTED, true)
                MutableStateFlow(initial).also { lastMutedFlow = it }
            }
        }
    }

    fun lastMutedFlow(context: Context): StateFlow<Boolean> = ensureLastMutedFlow(context).asStateFlow()

    fun getVideoLastMuted(context: Context): Boolean = ensureLastMutedFlow(context).value

    fun setVideoLastMuted(context: Context, muted: Boolean) {
        val appContext = context.applicationContext
        appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_VIDEO_LAST_MUTED, muted)
            .apply()
        ensureLastMutedFlow(appContext).value = muted
    }

    fun resolveInitialVideoMuted(context: Context): Boolean = when (getVideoMuteMode(context)) {
        MUTE_MODE_ALWAYS_MUTED -> true
        MUTE_MODE_ALWAYS_UNMUTED -> false
        else -> getVideoLastMuted(context)
    }
}
