package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
import android.content.Context
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import com.heika.nativeapp.core.ui.R
import java.util.concurrent.ConcurrentHashMap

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
val LocalHeikaFontFamily = staticCompositionLocalOf<FontFamily> { FontFamily.Default }

/** Built-in fonts are bundled locally; stylized SIL OFL 1.1 fonts load on demand from filesDir/fonts. */
object HeikaFontCatalog {
    const val CUSTOM_PREFIX = HeikaFontDownloader.CUSTOM_FONT_PREFIX
    val builtInChoices = setOf("system", "oppo_sans")
    val remoteChoices = setOf(
        "lxgw_wenkai",
        "zhuque_fangsong",
        "zhi_mang_xing",
        "ma_shan_zheng",
        "smiley_sans",
        "yozai",
    )
    val availableChoices = builtInChoices + remoteChoices
    val scopeChoices = setOf("all", "title")

    private val _revision = mutableIntStateOf(0)
    val revision: Int get() = _revision.intValue

    @Volatile
    private var appContext: Context? = null
    private val downloadedFamilies = ConcurrentHashMap<String, FontFamily>()
    private val customFontNames = ConcurrentHashMap<String, String>()
    private val checkedMissing = ConcurrentHashMap.newKeySet<String>()

    private val oppoSansWeights = listOf(
        FontWeight.Light,
        FontWeight.Normal,
        FontWeight.Medium,
        FontWeight.SemiBold,
        FontWeight.Bold,
        FontWeight.ExtraBold,
    )

    @OptIn(ExperimentalTextApi::class)
    private fun buildOppoSansFamily(): FontFamily = runCatching {
        FontFamily(
            oppoSansWeights.map { w ->
                Font(
                    resId = R.font.oppo_sans_4_0,
                    weight = w,
                    style = FontStyle.Normal,
                    variationSettings = FontVariation.Settings(FontVariation.weight(w.weight)),
                )
            },
        )
    }.getOrElse {
        FontFamily(
            oppoSansWeights.map { w ->
                Font(resId = R.font.oppo_sans_4_0, weight = w, style = FontStyle.Normal)
            },
        )
    }

    private val oppoSansFamily by lazy { buildOppoSansFamily() }
    private val builtInFamilies by lazy {
        mapOf(
            "system" to FontFamily.Default,
            "oppo_sans" to oppoSansFamily,
        )
    }

    fun isCustomFont(choice: String): Boolean {
        if (!choice.startsWith(CUSTOM_PREFIX)) return false
        return HeikaFontDownloader.normalizeCustomId(choice) != null
    }

    private fun canonicalKey(idOrChoice: String): String =
        if (idOrChoice.startsWith(CUSTOM_PREFIX)) {
            val safeId = HeikaFontDownloader.normalizeCustomId(idOrChoice)
            if (safeId != null) "$CUSTOM_PREFIX$safeId" else idOrChoice
        } else {
            idOrChoice
        }

    fun init(context: Context) {
        appContext = context.applicationContext
        checkedMissing.clear()
        runCatching {
            HeikaFontDownloader.listCustomFonts(appContext!!).forEach { desc ->
                customFontNames[desc.choiceId] = desc.name
            }
        }
    }

    fun reloadFont(context: Context, id: String) {
        appContext = context.applicationContext
        val key = canonicalKey(id)
        checkedMissing.remove(key)
        val loaded = if (isCustomFont(key)) {
            HeikaFontDownloader.getCustomFont(context, key)?.let { customFontNames[key] = it.name }
            runCatching { HeikaFontDownloader.loadCustomFontFamily(context, key) }.getOrNull()
        } else {
            runCatching { HeikaFontDownloader.loadDownloadedFontFamily(context, key) }.getOrNull()
        }
        if (loaded != null) {
            downloadedFamilies[key] = loaded
        } else {
            downloadedFamilies.remove(key)
            checkedMissing.add(key)
        }
        _revision.intValue += 1
    }

    fun updateCustomFontName(idOrChoice: String, name: String) {
        val key = canonicalKey(idOrChoice)
        customFontNames[key] = name
        _revision.intValue += 1
    }

    fun evictFont(id: String) {
        val key = canonicalKey(id)
        downloadedFamilies.remove(key)
        customFontNames.remove(key)
        checkedMissing.add(key)
        _revision.intValue += 1
    }

    fun evictAllDownloaded(includeCustomFonts: Boolean = false) {
        if (includeCustomFonts) {
            downloadedFamilies.clear()
            customFontNames.clear()
            checkedMissing.clear()
        } else {
            downloadedFamilies.keys.filter { !isCustomFont(it) }.forEach { downloadedFamilies.remove(it) }
            checkedMissing.removeAll { !isCustomFont(it) }
        }
        _revision.intValue += 1
    }

    fun normalize(choice: String): String = when {
        choice in availableChoices -> choice
        isCustomFont(choice) -> canonicalKey(choice)
        else -> "oppo_sans"
    }
    /** Title-only font scope was retired; map legacy values (including "title") safely to "all". */
    fun normalizeScope(@Suppress("UNUSED_PARAMETER") scope: String): String = "all"

    fun displayName(choice: String): String = when (val normalized = normalize(choice)) {
        "system" -> HeikaLocale.t("系统默认")
        "oppo_sans" -> "OPPO Sans 4.0"
        else -> if (isCustomFont(normalized)) {
            customFontNames[normalized]
                ?: appContext?.let { ctx ->
                    runCatching { HeikaFontDownloader.getCustomFont(ctx, normalized)?.name }.getOrNull()
                        ?.also { customFontNames[normalized] = it }
                }
                ?: HeikaLocale.t("自定义字体")
        } else {
            HeikaFontDownloader.RESERVED_FONTS.firstOrNull { it.id == normalized }?.name ?: "OPPO Sans 4.0"
        }
    }

    fun resolve(choice: String): FontFamily {
        val normalized = normalize(choice)
        builtInFamilies[normalized]?.let { return it }
        downloadedFamilies[normalized]?.let { return it }
        val ctx = appContext
        if (ctx != null && normalized !in checkedMissing) {
            val loaded = if (isCustomFont(normalized)) {
                runCatching { HeikaFontDownloader.loadCustomFontFamily(ctx, normalized) }.getOrNull()
            } else {
                runCatching { HeikaFontDownloader.loadDownloadedFontFamily(ctx, normalized) }.getOrNull()
            }
            if (loaded != null) {
                downloadedFamilies[normalized] = loaded
                return loaded
            } else {
                checkedMissing.add(normalized)
            }
        }
        return oppoSansFamily
    }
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
    fontScope: String = "all",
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
        val fontRevision = HeikaFontCatalog.revision
        val normalizedChoice = HeikaFontCatalog.normalize(fontChoice)
        val titleFamily = remember(normalizedChoice, fontRevision) {
            HeikaFontCatalog.resolve(normalizedChoice)
        }
        val bodyFamily = titleFamily
        val base = Typography()
        val typography = base.copy(
            displayLarge = base.displayLarge.copy(fontFamily = titleFamily),
            displayMedium = base.displayMedium.copy(fontFamily = titleFamily),
            displaySmall = base.displaySmall.copy(fontFamily = titleFamily),
            headlineLarge = base.headlineLarge.copy(fontFamily = titleFamily),
            headlineMedium = base.headlineMedium.copy(fontFamily = titleFamily),
            headlineSmall = base.headlineSmall.copy(fontFamily = titleFamily),
            titleLarge = base.titleLarge.copy(fontFamily = titleFamily),
            titleMedium = base.titleMedium.copy(fontFamily = titleFamily),
            titleSmall = base.titleSmall.copy(fontFamily = titleFamily),
            bodyLarge = base.bodyLarge.copy(fontFamily = bodyFamily),
            bodyMedium = base.bodyMedium.copy(fontFamily = bodyFamily),
            bodySmall = base.bodySmall.copy(fontFamily = bodyFamily),
            labelLarge = base.labelLarge.copy(fontFamily = bodyFamily),
            labelMedium = base.labelMedium.copy(fontFamily = bodyFamily),
            labelSmall = base.labelSmall.copy(fontFamily = bodyFamily),
        )
        CompositionLocalProvider(LocalHeikaFontFamily provides bodyFamily) {
            MaterialTheme(colorScheme = scheme, shapes = HeikaShapes, typography = typography) {
                ProvideTextStyle(
                    value = LocalTextStyle.current.copy(fontFamily = bodyFamily),
                    content = content,
                )
            }
        }
    }
}
