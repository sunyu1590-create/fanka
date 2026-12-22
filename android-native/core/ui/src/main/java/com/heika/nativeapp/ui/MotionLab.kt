package com.heika.nativeapp.ui

import android.content.Context
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.Easing
import androidx.compose.runtime.Immutable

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
 * 翻卡完成动效定稿配置：冷波纹换幕 (cold-wave) | 时长 680ms | 强度 115%。
 */
@Immutable
data class FlipLabConfig(
    val enabled: Boolean = true,
    val presetId: String = "cold_wave",
    val durationMs: Int = 680,
    val intensity: Float = 1.15f,
    val hapticMode: String = "medium",
)

object MotionLabStore {
    val config: FlipLabConfig = FlipLabConfig()

    @Suppress("UNUSED_PARAMETER")
    fun ensureLoaded(context: Context) {
        // 翻卡动效已定稿为冷波纹换幕 (680ms / 115%)，无需再从本地读取实验开关。
    }
}
