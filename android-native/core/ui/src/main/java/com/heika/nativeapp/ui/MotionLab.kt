package com.heika.nativeapp.ui

import android.content.Context
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * 卡片引出 / 进入详情动画工作台（Beta）预设定义。
 * 所有预设均保留克制的黑卡单色美学，供真机调参对比后定稿。
 */
@Immutable
data class MotionLabPreset(
    val id: String,
    val name: String,
    val tag: String,
    val desc: String,
    val defaultDurationMs: Int,
    val defaultDamping: Float,
    val defaultBackdropDepth: Float,
    val defaultDimAlpha: Float,
    val defaultCornerSync: String,
    val defaultFadeLead: Float,
    val styleKind: String,
    val easing: Easing,
)

val MOTION_LAB_PRESETS: List<MotionLabPreset> = listOf(
    MotionLabPreset(
        id = "ios_silk",
        name = "iOS 丝滑展开",
        tag = "经典",
        desc = "UIKit 标准推入曲线，克制无回弹",
        defaultDurationMs = 360,
        defaultDamping = 0.94f,
        defaultBackdropDepth = 0.04f,
        defaultDimAlpha = 0.16f,
        defaultCornerSync = "follow",
        defaultFadeLead = 0.15f,
        styleKind = "slide_right",
        easing = CubicBezierEasing(0.32f, 0.72f, 0.0f, 1.0f),
    ),
    MotionLabPreset(
        id = "depth_push",
        name = "景深微缩推入",
        tag = "Apple风",
        desc = "底层后退微缩压暗，前景沉稳铺开",
        defaultDurationMs = 400,
        defaultDamping = 0.92f,
        defaultBackdropDepth = 0.07f,
        defaultDimAlpha = 0.28f,
        defaultCornerSync = "follow",
        defaultFadeLead = 0.12f,
        styleKind = "depth_scale",
        easing = CubicBezierEasing(0.28f, 0.80f, 0.12f, 1.0f),
    ),
    MotionLabPreset(
        id = "editorial_lift",
        name = "书页微仰掀开",
        tag = "纸感",
        desc = "轻盈上浮展开，圆角顺滑收平",
        defaultDurationMs = 420,
        defaultDamping = 0.90f,
        defaultBackdropDepth = 0.05f,
        defaultDimAlpha = 0.22f,
        defaultCornerSync = "late",
        defaultFadeLead = 0.20f,
        styleKind = "lift_up",
        easing = CubicBezierEasing(0.22f, 1.0f, 0.36f, 1.0f),
    ),
    MotionLabPreset(
        id = "cinema_fade",
        name = "柔光显影",
        tag = "影院",
        desc = "短程微缩放叠加先快后慢显影",
        defaultDurationMs = 340,
        defaultDamping = 0.96f,
        defaultBackdropDepth = 0.03f,
        defaultDimAlpha = 0.30f,
        defaultCornerSync = "fast",
        defaultFadeLead = 0.35f,
        styleKind = "fade_zoom",
        easing = CubicBezierEasing(0.25f, 0.10f, 0.25f, 1.0f),
    ),
    MotionLabPreset(
        id = "micro_spring",
        name = "物理磁吸",
        tag = "质感",
        desc = "临界阻尼微弹落位，末尾贴合感",
        defaultDurationMs = 380,
        defaultDamping = 0.84f,
        defaultBackdropDepth = 0.05f,
        defaultDimAlpha = 0.18f,
        defaultCornerSync = "follow",
        defaultFadeLead = 0.10f,
        styleKind = "expand_center",
        easing = CubicBezierEasing(0.18f, 0.92f, 0.24f, 1.0f),
    ),
    MotionLabPreset(
        id = "minimal_snap",
        name = "利落直切",
        tag = "效率",
        desc = "高初速短时展开，干脆不拖沓",
        defaultDurationMs = 230,
        defaultDamping = 0.98f,
        defaultBackdropDepth = 0.02f,
        defaultDimAlpha = 0.12f,
        defaultCornerSync = "fast",
        defaultFadeLead = 0.25f,
        styleKind = "slide_right",
        easing = CubicBezierEasing(0.16f, 1.0f, 0.30f, 1.0f),
    ),
    MotionLabPreset(
        id = "ink_unfold",
        name = "水墨徐展",
        tag = "舒缓",
        desc = "慢速长减速落位，极简呼吸节奏",
        defaultDurationMs = 520,
        defaultDamping = 0.96f,
        defaultBackdropDepth = 0.06f,
        defaultDimAlpha = 0.24f,
        defaultCornerSync = "late",
        defaultFadeLead = 0.30f,
        styleKind = "lift_up",
        easing = CubicBezierEasing(0.20f, 0.90f, 0.28f, 1.0f),
    ),
    MotionLabPreset(
        id = "glass_glide",
        name = "流光滑入",
        tag = "玻璃",
        desc = "侧滑与景深同步，细腻光影层次",
        defaultDurationMs = 370,
        defaultDamping = 0.91f,
        defaultBackdropDepth = 0.06f,
        defaultDimAlpha = 0.20f,
        defaultCornerSync = "follow",
        defaultFadeLead = 0.18f,
        styleKind = "slide_right",
        easing = CubicBezierEasing(0.24f, 0.86f, 0.20f, 1.0f),
    ),
    MotionLabPreset(
        id = "card_rise",
        name = "浮卡升起",
        tag = "层级",
        desc = "卡片自底部抬升，强化前后纵深",
        defaultDurationMs = 390,
        defaultDamping = 0.89f,
        defaultBackdropDepth = 0.08f,
        defaultDimAlpha = 0.32f,
        defaultCornerSync = "late",
        defaultFadeLead = 0.14f,
        styleKind = "rise_sheet",
        easing = CubicBezierEasing(0.30f, 0.78f, 0.08f, 1.0f),
    ),
    MotionLabPreset(
        id = "focus_zoom",
        name = "焦点拉近",
        tag = "沉浸",
        desc = "从 0.88 缩放聚焦铺满全屏",
        defaultDurationMs = 360,
        defaultDamping = 0.90f,
        defaultBackdropDepth = 0.05f,
        defaultDimAlpha = 0.36f,
        defaultCornerSync = "follow",
        defaultFadeLead = 0.22f,
        styleKind = "expand_center",
        easing = CubicBezierEasing(0.22f, 0.84f, 0.18f, 1.0f),
    ),
    MotionLabPreset(
        id = "shutter_wipe",
        name = "百叶收展",
        tag = "克制",
        desc = "极小位移配合轻柔揭幕显影",
        defaultDurationMs = 300,
        defaultDamping = 0.97f,
        defaultBackdropDepth = 0.03f,
        defaultDimAlpha = 0.15f,
        defaultCornerSync = "fast",
        defaultFadeLead = 0.40f,
        styleKind = "fade_zoom",
        easing = CubicBezierEasing(0.33f, 0.0f, 0.20f, 1.0f),
    ),
    MotionLabPreset(
        id = "ios_hero_bounce",
        name = "灵动微弹",
        tag = "活力",
        desc = "轻微克制的 iOS Hero 弹簧手感",
        defaultDurationMs = 430,
        defaultDamping = 0.78f,
        defaultBackdropDepth = 0.06f,
        defaultDimAlpha = 0.22f,
        defaultCornerSync = "follow",
        defaultFadeLead = 0.10f,
        styleKind = "expand_center",
        easing = CubicBezierEasing(0.20f, 0.94f, 0.22f, 1.0f),
    ),
)

@Immutable
data class MotionLabConfig(
    val enabled: Boolean = false,
    val presetId: String = "ios_silk",
    val durationMs: Int = 360,
    val dampingRatio: Float = 0.92f,
    val backdropDepth: Float = 0.05f,
    val dimAlpha: Float = 0.20f,
    val cornerSync: String = "follow",
    val fadeLead: Float = 0.16f,
    val elevationShadow: Boolean = true,
) {
    val preset: MotionLabPreset
        get() = MOTION_LAB_PRESETS.firstOrNull { it.id == presetId } ?: MOTION_LAB_PRESETS.first()

    val cornerLabel: String
        get() = when (cornerSync) {
            "fast" -> "快收"
            "late" -> "晚收"
            else -> "跟随"
        }

    fun summaryLine(): String =
        "${preset.name} · ${durationMs}ms · 阻尼 ${"%.2f".format(dampingRatio)} · 退让 ${(backdropDepth * 100).toInt()}% · 压暗 ${(dimAlpha * 100).toInt()}% · 圆角$cornerLabel"
}

/**
 * 全局响应式 Beta 动效工作台状态存储（SharedPreferences 持久化）。
 */
object MotionLabStore {
    private const val PREF_NAME = "heika_motion_lab_beta"
    private var loaded = false

    var config by mutableStateOf(MotionLabConfig())
        private set

    fun ensureLoaded(context: Context) {
        if (loaded) return
        loaded = true
        val sp = context.applicationContext.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
        config = MotionLabConfig(
            enabled = sp.getBoolean("enabled", false),
            presetId = sp.getString("preset_id", "ios_silk") ?: "ios_silk",
            durationMs = sp.getInt("duration_ms", 360).coerceIn(160, 680),
            dampingRatio = sp.getFloat("damping_ratio", 0.92f).coerceIn(0.72f, 1.0f),
            backdropDepth = sp.getFloat("backdrop_depth", 0.05f).coerceIn(0f, 0.10f),
            dimAlpha = sp.getFloat("dim_alpha", 0.20f).coerceIn(0f, 0.55f),
            cornerSync = sp.getString("corner_sync", "follow") ?: "follow",
            fadeLead = sp.getFloat("fade_lead", 0.16f).coerceIn(0f, 0.5f),
            elevationShadow = sp.getBoolean("elevation_shadow", true),
        )
    }

    fun update(context: Context, next: MotionLabConfig) {
        loaded = true
        config = next
        val sp = context.applicationContext.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
        sp.edit()
            .putBoolean("enabled", next.enabled)
            .putString("preset_id", next.presetId)
            .putInt("duration_ms", next.durationMs)
            .putFloat("damping_ratio", next.dampingRatio)
            .putFloat("backdrop_depth", next.backdropDepth)
            .putFloat("dim_alpha", next.dimAlpha)
            .putString("corner_sync", next.cornerSync)
            .putFloat("fade_lead", next.fadeLead)
            .putBoolean("elevation_shadow", next.elevationShadow)
            .apply()
    }

    fun applyPreset(context: Context, preset: MotionLabPreset) {
        update(
            context,
            config.copy(
                presetId = preset.id,
                durationMs = preset.defaultDurationMs,
                dampingRatio = preset.defaultDamping,
                backdropDepth = preset.defaultBackdropDepth,
                dimAlpha = preset.defaultDimAlpha,
                cornerSync = preset.defaultCornerSync,
                fadeLead = preset.defaultFadeLead,
            ),
        )
    }

    fun reset(context: Context) {
        update(context, MotionLabConfig())
    }
}
