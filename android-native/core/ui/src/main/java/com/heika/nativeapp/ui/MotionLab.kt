package com.heika.nativeapp.ui

import android.content.Context
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * 卡片引出 / 页面推进已最终定稿的全局标准参数：
 * 508ms · 阻尼 0.93 · 背景退让 4% · 背景压暗 16% · 透明提前 15% · 圆角跟随 · 展开投影开启。
 */
object HeikaFinalPushTokens {
    const val DURATION_MS = 508
    const val DAMPING_RATIO = 0.93f
    const val BACKDROP_RETREAT_SCALE = 0.96f
    const val BACKDROP_RETREAT_ALPHA = 0.84f
    const val FADE_LEAD = 0.15f
    const val ELEVATION_SHADOW = true
    val EASING: Easing = CubicBezierEasing(0.32f, 0.72f, 0.0f, 1.0f)
}

/**
 * 翻卡完成动效工作台（Beta）预设定义。
 * 替代旧版彩带雨，仅保留克制、高质感、符合黑卡美学的 8 种方案。
 */
@Immutable
data class FlipLabPreset(
    val id: String,
    val name: String,
    val tag: String,
    val desc: String,
    val defaultDurationMs: Int,
    val defaultIntensity: Float,
    val defaultPress: String,
    val defaultBadge: String,
    val defaultTint: String,
)

val FLIP_LAB_PRESETS: List<FlipLabPreset> = listOf(
    FlipLabPreset(
        id = "emboss_settle",
        name = "纸面压印回弹",
        tag = "方案D",
        desc = "轻压回弹叠加柔和桌面暗影脉冲",
        defaultDurationMs = 620,
        defaultIntensity = 0.70f,
        defaultPress = "soft",
        defaultBadge = "text",
        defaultTint = "white",
    ),
    FlipLabPreset(
        id = "foil_sweep",
        name = "金属箔扫光",
        tag = "推荐",
        desc = "冷白/香槟金高光斜扫实体卡面",
        defaultDurationMs = 640,
        defaultIntensity = 0.75f,
        defaultPress = "soft",
        defaultBadge = "text",
        defaultTint = "gold",
    ),
    FlipLabPreset(
        id = "halo_pulse",
        name = "呼吸光环",
        tag = "干净",
        desc = "卡缘泛开极细光环后利落消散",
        defaultDurationMs = 580,
        defaultIntensity = 0.65f,
        defaultPress = "soft",
        defaultBadge = "icon",
        defaultTint = "white",
    ),
    FlipLabPreset(
        id = "magnetic_snap",
        name = "磁吸落位",
        tag = "手感",
        desc = "末尾微缩贴合压感配合触觉微震",
        defaultDurationMs = 540,
        defaultIntensity = 0.60f,
        defaultPress = "strong",
        defaultBadge = "text",
        defaultTint = "white",
    ),
    FlipLabPreset(
        id = "ink_reveal",
        name = "墨韵显影",
        tag = "纸刊",
        desc = "中心暗雾柔和散开，图文层次浮出",
        defaultDurationMs = 740,
        defaultIntensity = 0.72f,
        defaultPress = "soft",
        defaultBadge = "none",
        defaultTint = "white",
    ),
    FlipLabPreset(
        id = "fine_dust",
        name = "微金星屑",
        tag = "克制",
        desc = "少量极细微粒沿边缘轻缓上浮消散",
        defaultDurationMs = 720,
        defaultIntensity = 0.68f,
        defaultPress = "soft",
        defaultBadge = "text",
        defaultTint = "gold",
    ),
    FlipLabPreset(
        id = "stamp_mark",
        name = "角标印章",
        tag = "仪式",
        desc = "卡角轻落极简细线印章后淡出",
        defaultDurationMs = 660,
        defaultIntensity = 0.70f,
        defaultPress = "soft",
        defaultBadge = "text",
        defaultTint = "gold",
    ),
    FlipLabPreset(
        id = "pure_flip",
        name = "纯净直翻",
        tag = "极简",
        desc = "零额外特效，仅保留丝滑 3D 翻面",
        defaultDurationMs = 520,
        defaultIntensity = 0.40f,
        defaultPress = "none",
        defaultBadge = "none",
        defaultTint = "white",
    ),
)

@Immutable
data class FlipLabConfig(
    val enabled: Boolean = true,
    val presetId: String = "foil_sweep",
    val durationMs: Int = 640,
    val intensity: Float = 0.75f,
    val pressScale: String = "soft",
    val badgeMode: String = "text",
    val hapticMode: String = "light",
    val tintMode: String = "gold",
) {
    val preset: FlipLabPreset
        get() = FLIP_LAB_PRESETS.firstOrNull { it.id == presetId } ?: FLIP_LAB_PRESETS.first()

    val pressLabel: String
        get() = when (pressScale) {
            "none" -> "无"
            "strong" -> "明显"
            else -> "轻柔"
        }

    val badgeLabel: String
        get() = when (badgeMode) {
            "icon" -> "仅图标"
            "none" -> "无"
            else -> "已翻开·+1"
        }

    val hapticLabel: String
        get() = when (hapticMode) {
            "off" -> "无"
            "confirm" -> "确认"
            else -> "轻点"
        }

    val tintLabel: String
        get() = if (tintMode == "gold") "香槟金" else "冷白"

    fun summaryLine(): String =
        "${preset.name} · ${durationMs}ms · 强度 ${(intensity * 100).toInt()}% · 压感$pressLabel · 角标$badgeLabel · $tintLabel"
}

/**
 * 全局响应式「翻卡动效工作台（Beta）」配置存储。
 */
object MotionLabStore {
    private const val PREF_NAME = "heika_flip_lab_beta"
    private var loaded = false

    var config by mutableStateOf(FlipLabConfig())
        private set

    fun ensureLoaded(context: Context) {
        if (loaded) return
        loaded = true
        val sp = context.applicationContext.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
        config = FlipLabConfig(
            enabled = sp.getBoolean("enabled", true),
            presetId = sp.getString("preset_id", "foil_sweep") ?: "foil_sweep",
            durationMs = sp.getInt("duration_ms", 640).coerceIn(360, 900),
            intensity = sp.getFloat("intensity", 0.75f).coerceIn(0.20f, 1.0f),
            pressScale = sp.getString("press_scale", "soft") ?: "soft",
            badgeMode = sp.getString("badge_mode", "text") ?: "text",
            hapticMode = sp.getString("haptic_mode", "light") ?: "light",
            tintMode = sp.getString("tint_mode", "gold") ?: "gold",
        )
    }

    fun update(context: Context, next: FlipLabConfig) {
        loaded = true
        config = next
        val sp = context.applicationContext.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
        sp.edit()
            .putBoolean("enabled", next.enabled)
            .putString("preset_id", next.presetId)
            .putInt("duration_ms", next.durationMs)
            .putFloat("intensity", next.intensity)
            .putString("press_scale", next.pressScale)
            .putString("badge_mode", next.badgeMode)
            .putString("haptic_mode", next.hapticMode)
            .putString("tint_mode", next.tintMode)
            .apply()
    }

    fun applyPreset(context: Context, preset: FlipLabPreset) {
        update(
            context,
            config.copy(
                presetId = preset.id,
                durationMs = preset.defaultDurationMs,
                intensity = preset.defaultIntensity,
                pressScale = preset.defaultPress,
                badgeMode = preset.defaultBadge,
                tintMode = preset.defaultTint,
            ),
        )
    }

    fun reset(context: Context) {
        update(context, FlipLabConfig())
    }
}
