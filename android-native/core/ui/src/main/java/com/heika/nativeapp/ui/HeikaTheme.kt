package com.heika.nativeapp.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontWeight
import com.heika.nativeapp.core.ui.R

object HeikaRadii {
    /** 2026-11-21：与网页端统一——内容卡 16dp、设置分组 18dp、分类与按钮 11dp。 */
    val feedCard = 16.dp
    val dailyCard = 16.dp
    val categoryTag = 8.dp
    val ratingTag = 9.dp
    val control = 11.dp
    val surface = 16.dp
    val group = 18.dp
    val chip = 11.dp
    val collectionCard = 16.dp
    val dialog = 18.dp
}

/** Shared material and motion values for transient HEIKA solid-glass surfaces. */
object HeikaGlassTokens {
    val dialogRadius = 16.dp
    val menuRadius = 14.dp
    val capsuleRadius = 26.dp
    val borderWidth = .5.dp
    val dialogBlurRadius = 24.dp
    val menuBlurRadius = 22.dp
    /**
     * 2026-11-20 视觉修正：固态玻璃不是高不透明深黑面板。
     * 降低材质自身不透明度，让底层颜色真正透出；亮度由白色 tint 提上来。
     */
    const val darkDialogTintAlpha = .58f
    const val lightDialogTintAlpha = .62f
    const val backdropDimAmount = .16f
    const val glassBorderAlphaDark = .22f
    const val glassBorderAlphaLight = .26f
}

private val HeikaShapes = Shapes(
    small = RoundedCornerShape(HeikaRadii.control),
    medium = RoundedCornerShape(HeikaRadii.surface),
    large = RoundedCornerShape(HeikaRadii.dialog),
)

object HeikaSpacing {
    val pageHorizontal = 18.dp
    val compactHorizontal = 16.dp
    val sectionGap = 20.dp
    val rowGap = 12.dp
    val headerHeight = 58.dp
}

object HeikaType {
    /** 顶栏品牌字级，与网页端 19px / 9px 对应。 */
    val brand = 19.sp
    val brandLatin = 9.sp
    /** 二级页标题：比品牌小一档，保证顶栏只有一个视觉重心。 */
    val headerTitle = 16.sp
    val pageTitle = 22.sp
    val sectionTitle = 18.sp
    val body = 14.sp
    val secondary = 12.sp
    val caption = 10.sp
}

object HeikaPalette {
    val Gold = Color(0xFFD0B571)
    val LightAccent = Color(0xFFA98C51)
    val DailyCardStart = Color(0xFF28343A)
    val DailyCardMiddle = Color(0xFF141B20)
    val DailyCardEnd = Color(0xFF202A2F)
    val DailyCardRim = Color(0xFF9BA9AD)
    val DailyCardMuted = Color(0xFFC1CBCD)
    val DarkBackground = Color(0xFF000000)
    val DarkSurface = Color(0xFF1C1D21)
    val DarkRaised = Color(0xFF25262B)
    val DarkLine = Color(0xFF303137)
    val LightBackground = Color(0xFFF5F4F0)
    val LightSurface = Color(0xFFFFFFFF)
    val LightRaised = Color(0xFFEDEAE3)
    val LightInk = Color(0xFF202124)
    val LightMuted = Color(0xFF6E7076)
    val LightLine = Color(0xFFCBC3B6)
    /** 浅色模式下选中/重点描边，保证肉眼能看出分区和层级。 */
    val LightLineStrong = Color(0xFFAFA695)
    val Ink = Color(0xFFF1F0ED)
    val Muted = Color(0xFFAAA9AD)
    val Line = DarkLine
}

/**
 * 系统「减少动态效果」：把开发者选项 / 无障碍里的动画倍率读出来，
 * 面板、进度线这类新增动效据此降级为瞬时切换，不影响共享元素迁移。
 */
@Composable
fun rememberReduceMotion(): Boolean {
    val context = androidx.compose.ui.platform.LocalContext.current
    return androidx.compose.runtime.remember(context) {
        android.provider.Settings.Global.getFloat(
            context.contentResolver,
            android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,
            1f,
        ) == 0f
    }
}

object HeikaMotion {
    const val quick = 160
    const val control = 220
    const val transition = 300
    const val spatial = 380
    /** 卡片 -> 详情的共享元素迁移时长。统一使用 iOS 非线性曲线。 */
    const val morph = 420
    const val rating = 260
    /** iOS UIKit / SwiftUI 克制无过冲弹簧参数（全局统一，极速性能模式自动退化）。 */
    const val bouncyDamping = 0.88f
    const val bouncyStiffness = 340f
    const val sheetDamping = 0.92f
    const val sheetStiffness = 310f
    const val popDamping = 0.86f
    const val popStiffness = 420f
    /** iOS 标准缓动曲线：起步顺滑、尾段柔和落位。 */
    val iosStandard = CubicBezierEasing(0.25f, 0.10f, 0.25f, 1.0f)
    /** iOS Sheet / 页面 Push 经典非线性曲线。 */
    val iosSheet = CubicBezierEasing(0.32f, 0.72f, 0.0f, 1.0f)
    /** iOS 减速落位曲线：刷流与列表吸附专用。 */
    val iosDecel = CubicBezierEasing(0.22f, 1.0f, 0.36f, 1.0f)
    val standard = iosStandard
    val spatialEasing = iosSheet

    /**
     * 非线性曲线：全局统一采用 iOS UIKit 风格非线性曲线，起步跟手、尾段柔和减速无廉价回弹。
     */
    val openEasing = iosSheet
    val closeEasing = CubicBezierEasing(0.32f, 0.72f, 0.18f, 1.0f)
    val expandEasing = iosStandard

    /**
     * Motion 2.0：三档模式 + 三档速度，统一作用于所有动效时长。
     * 保留上面的常量作为基准值（共享元素 morph 仍走 spatialEasing），
     * 新增组件统一用 scaled(base) 取时长，避免各页面硬编码。
     * 旧版 "lite" 配置会在 normalizeMode 中平滑映射到 "standard"。
     */
    val modes = listOf("enhanced", "standard", "reduce")
    val speeds = listOf("fast", "standard", "calm")
    fun normalizeMode(value: String): String = when (value) {
        "lite" -> "standard"
        in modes -> value
        else -> "standard"
    }
    fun normalizeSpeed(value: String): String = value.takeIf { it in speeds } ?: "calm"

    /** 速度系数：拉开三档明显体感（快速 / 标准 / 舒适）。 */
    fun speedScale(speed: String): Float = when (normalizeSpeed(speed)) {
        "fast" -> 0.55f
        "calm" -> 1.65f
        else -> 1f
    }

    /**
     * 模式上限：增强/标准保留完整时长，极简（reduce）压到接近瞬时（保留 0ms/60ms 状态反馈）。
     * 共享元素连续开关在 reduce 模式下由调用方直接用 0ms，不在 base 上叠加。
     */
    fun modeScale(mode: String): Float = when (normalizeMode(mode)) {
        "reduce" -> 0.12f
        else -> 1f
    }

    fun scaled(base: Int, mode: String, speed: String): Int =
        (base * speedScale(speed) * modeScale(mode)).coerceAtLeast(if (mode == "reduce") 0f else 60f).toInt()
}

/**
 * Motion 2.0 全局设置：由 DataStore 提供，注入到 CompositionLocal。
 * 与网页端 lib/motion.ts 的四档/三档完全对应，保证两端规范共享。
 */
data class HeikaMotionSettings(
    val mode: String = "standard",
    val speed: String = "calm",
    val glass: Boolean = true,
    val haptics: Boolean = true,
    val turboPerformance: Boolean = false,
    val smartPrompts: Boolean = true,
    val dataSaver: Boolean = false,
    val depthTransitionBlur: Boolean = false,
)

val LocalHeikaMotion = staticCompositionLocalOf { HeikaMotionSettings() }

/** 当前 Composable 是否应降级装饰性动效：极速性能模式、显式 reduce 或系统减少动态效果。 */
@Composable
fun rememberMotionReduced(): Boolean {
    val settings = LocalHeikaMotion.current
    val systemReduce = rememberReduceMotion()
    return settings.turboPerformance || settings.mode == "reduce" || systemReduce
}

/** 统一触觉反馈入口：只在用户开启时触发，避免普通操作频繁振动。 */
fun performHeikaHaptic(haptics: androidx.compose.ui.hapticfeedback.HapticFeedback, enabled: Boolean) {
    if (enabled) haptics.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.TextHandleMove)
}

val LocalHeikaDark = staticCompositionLocalOf { true }

/** Fonts are bundled locally; selectable families are restricted to packaged resources. */
object HeikaFontCatalog {
    val availableChoices = setOf("system", "oppo_sans")
    private val families = mapOf(
        "system" to FontFamily.Default,
        "oppo_sans" to FontFamily(Font(R.font.oppo_sans_4_0, FontWeight.Normal)),
    )
    fun normalize(choice: String): String = choice.takeIf { it in availableChoices } ?: "oppo_sans"
    fun resolve(choice: String): FontFamily = families[normalize(choice)] ?: FontFamily.Default
}

object HeikaPageTransitions {
    val choices = setOf("lift", "crossfade", "shared")

    /** 默认走连续转场：卡片点开就是同一张图长成详情页，不是换一页。 */
    fun normalize(value: String): String = value.takeIf { it in choices } ?: "shared"
}

object HeikaReadingSizes {
    private val choices = setOf("standard", "slightly-large", "large")
    fun normalize(value: String): String = value.takeIf { it in choices } ?: "standard"
    fun titleScale(value: String): Float = when (normalize(value)) {
        "slightly-large" -> 1.12f
        "large" -> 1.24f
        else -> 1f
    }
    fun bodyScale(value: String): Float = when (normalize(value)) {
        "slightly-large" -> 1.14f
        "large" -> 1.29f
        else -> 1f
    }
}

val LocalHeikaBodyTextScale = staticCompositionLocalOf { 1f }
val LocalHeikaTitleTextScale = staticCompositionLocalOf { 1f }

fun isScheduledDarkNow(schedule: ThemeScheduleConfig, hourNow: Int = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)): Boolean {
    val start = schedule.darkStartHour.coerceIn(0, 23)
    val end = schedule.darkEndHour.coerceIn(0, 23)
    return if (start == end) true
    else if (start > end) (hourNow >= start || hourNow < end)
    else (hourNow in start until end)
}

@Composable
fun HeikaTheme(
    theme: String,
    fontChoice: String = "oppo_sans",
    bodyTextScale: Float = 1f,
    titleTextScale: Float = 1f,
    themeSchedule: ThemeScheduleConfig = ThemeScheduleConfig(),
    content: @Composable () -> Unit,
) {
    val currentHourState = androidx.compose.runtime.remember {
        androidx.compose.runtime.mutableIntStateOf(java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY))
    }
    androidx.compose.runtime.LaunchedEffect(theme, themeSchedule) {
        if (theme == "schedule") {
            while (true) {
                currentHourState.intValue = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
                kotlinx.coroutines.delay(60_000L)
            }
        }
    }
    val dark = when (theme) {
        "light" -> false
        "system" -> isSystemInDarkTheme()
        "schedule" -> isScheduledDarkNow(themeSchedule, currentHourState.intValue)
        else -> true
    }
    val targetScheme = if (dark) darkColorScheme(
        primary = HeikaPalette.Gold,
        onPrimary = Color(0xFF18150D),
        background = HeikaPalette.DarkBackground,
        onBackground = HeikaPalette.Ink,
        surface = HeikaPalette.DarkSurface,
        onSurface = HeikaPalette.Ink,
        surfaceVariant = HeikaPalette.DarkRaised,
        onSurfaceVariant = HeikaPalette.Muted,
        outline = HeikaPalette.Line,
        outlineVariant = Color(0xFF333640),
        secondary = Color(0xFFB6B9C1),
    ) else lightColorScheme(
        primary = HeikaPalette.LightAccent,
        onPrimary = Color.White,
        background = HeikaPalette.LightBackground,
        onBackground = HeikaPalette.LightInk,
        surface = HeikaPalette.LightSurface,
        onSurface = HeikaPalette.LightInk,
        surfaceVariant = HeikaPalette.LightRaised,
        onSurfaceVariant = HeikaPalette.LightMuted,
        outline = HeikaPalette.LightLine,
        outlineVariant = Color(0xFFD8D2C6),
        secondary = Color(0xFF5F605A),
    )
    val scheme = targetScheme.copy(
        primary = animateColorAsState(targetScheme.primary, tween(HeikaMotion.transition, easing = HeikaMotion.standard), label = "theme-primary").value,
        background = animateColorAsState(targetScheme.background, tween(HeikaMotion.transition, easing = HeikaMotion.standard), label = "theme-background").value,
        onBackground = animateColorAsState(targetScheme.onBackground, tween(HeikaMotion.transition, easing = HeikaMotion.standard), label = "theme-ink").value,
        surface = animateColorAsState(targetScheme.surface, tween(HeikaMotion.transition, easing = HeikaMotion.standard), label = "theme-surface").value,
        onSurface = animateColorAsState(targetScheme.onSurface, tween(HeikaMotion.transition, easing = HeikaMotion.standard), label = "theme-on-surface").value,
        surfaceVariant = animateColorAsState(targetScheme.surfaceVariant, tween(HeikaMotion.transition, easing = HeikaMotion.standard), label = "theme-raised").value,
        onSurfaceVariant = animateColorAsState(targetScheme.onSurfaceVariant, tween(HeikaMotion.transition, easing = HeikaMotion.standard), label = "theme-muted").value,
        outline = animateColorAsState(targetScheme.outline, tween(HeikaMotion.transition, easing = HeikaMotion.standard), label = "theme-outline").value,
        outlineVariant = animateColorAsState(targetScheme.outlineVariant, tween(HeikaMotion.transition, easing = HeikaMotion.standard), label = "theme-outline-variant").value,
    )
    CompositionLocalProvider(
        LocalHeikaDark provides dark,
        LocalHeikaBodyTextScale provides bodyTextScale.coerceIn(0.85f, 1.35f),
        LocalHeikaTitleTextScale provides titleTextScale.coerceIn(0.85f, 1.3f),
    ) {
        val family = HeikaFontCatalog.resolve(fontChoice)
        val base = Typography()
        val typography = base.copy(
            displayLarge = base.displayLarge.copy(fontFamily = family),
            displayMedium = base.displayMedium.copy(fontFamily = family),
            displaySmall = base.displaySmall.copy(fontFamily = family),
            headlineLarge = base.headlineLarge.copy(fontFamily = family),
            headlineMedium = base.headlineMedium.copy(fontFamily = family),
            headlineSmall = base.headlineSmall.copy(fontFamily = family),
            titleLarge = base.titleLarge.copy(fontFamily = family),
            titleMedium = base.titleMedium.copy(fontFamily = family),
            titleSmall = base.titleSmall.copy(fontFamily = family),
            bodyLarge = base.bodyLarge.copy(fontFamily = family),
            bodyMedium = base.bodyMedium.copy(fontFamily = family),
            bodySmall = base.bodySmall.copy(fontFamily = family),
            labelLarge = base.labelLarge.copy(fontFamily = family),
            labelMedium = base.labelMedium.copy(fontFamily = family),
            labelSmall = base.labelSmall.copy(fontFamily = family),
        )
        MaterialTheme(colorScheme = scheme, shapes = HeikaShapes, typography = typography, content = content)
    }
}
