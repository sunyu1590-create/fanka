package com.heika.nativeapp.ui

import android.os.Build
import androidx.compose.animation.core.Easing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.chrisbanes.haze.HazeProgressive
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect

/**
 * HEIKA 3 级液态玻璃与内容层角标基元。
 *
 * - 一级（Navigation）：主底栏、阅读页底部操作栏、私信悬浮输入栏（柔和模糊 + 窄带微折射 + 定向细高光）。
 * - 二级（Menu）：同窗口浮层菜单与快捷弹窗（24dp 强模糊 + 高不透明度半透明底色 + 无激进折射）。
 * - 三级（Content Badge）：发现页/首页图片角标、评分徽章、正文标签——一律禁止液态玻璃，
 *   使用轻盈深炭半透明实底胶囊（alpha 0.68）配清晰白字与极细微边，杜绝白底海报毛边与白字隐身。
 */

/** 二级浮层菜单 / 快捷浮层：同窗口强模糊、高不透明度、无激进折射，保证文字绝对清晰。 */
@Composable
fun HeikaGlassSurface(
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    shape: RoundedCornerShape = RoundedCornerShape(HeikaRadii.control),
    contentPadding: PaddingValues = PaddingValues(horizontal = 9.dp, vertical = 6.dp),
    emphasis: Float = 1f,
    glassColor: Color? = null,
    drawTopHighlight: Boolean = true,
    tintAlpha: Float? = null,
    blurRadius: Dp? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val surface = glassColor ?: if (dark) Color(0xFF1D1F26) else Color(0xFFFCFAF6)
    val luminous = lerp(surface, if (dark) Color(0xFF282B33) else Color.White, .12f)
    val defaultTint = if (dark) {
        (0.54f * emphasis).coerceIn(0.48f, 0.72f)
    } else {
        (0.64f * emphasis).coerceIn(0.56f, 0.78f)
    }
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier,
        tier = LiquidGlassTier.Menu,
        shape = shape,
        contentPadding = contentPadding,
        glassColor = luminous,
        tintAlpha = tintAlpha ?: defaultTint,
        blurRadius = blurRadius ?: 16.dp,
        rimWidth = 0.8.dp,
        rimIntensity = 0.95f,
        drawMeniscusSheen = drawTopHighlight,
        shadowElevation = 10.dp,
        content = content,
    )
}

/** 图片上标签用的高对比实体磨砂徽标：不透明磨砂底，不追求透图。 */
@Composable
fun HeikaSolidGlassSurface(
    modifier: Modifier = Modifier,
    shape: RoundedCornerShape = RoundedCornerShape(HeikaRadii.control),
    contentPadding: PaddingValues = PaddingValues(horizontal = 9.dp, vertical = 6.dp),
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val base = if (dark) Color(0xFF1C1E24).copy(alpha = 0.84f) else Color(0xFF181A20).copy(alpha = 0.72f)
    Box(
        modifier
            .shadow(2.dp, shape)
            .clip(shape)
            .background(base, shape)
            .border(0.5.dp, Color.White.copy(alpha = 0.14f), shape)
            .padding(contentPadding),
    ) {
        CompositionLocalProvider(LocalContentColor provides Color.White.copy(alpha = 0.96f)) {
            content()
        }
    }
}

/**
 * 三级内容层元素：发现页 / 首页图片左上角分类角标、右上角评分徽章、正文标签。
 * 严格禁止使用液态玻璃与 AGSL 折射，统一采用轻盈深炭半透明实底胶囊（alpha 0.68）+ 清晰白字 + 极细微边，
 * 确保在纯白海报与深色封面上都锐利清晰、零毛边、零滚动性能损耗。
 */
@Composable
fun HeikaSolidBadgeSurface(
    hazeState: HazeState? = null,
    modifier: Modifier = Modifier,
    shape: RoundedCornerShape = RoundedCornerShape(HeikaRadii.control),
    contentPadding: PaddingValues = PaddingValues(horizontal = 6.5.dp, vertical = 2.dp),
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val badgeBg = if (dark) Color(0xFF14161B).copy(alpha = 0.72f) else Color.White.copy(alpha = 0.86f)
    val badgeBorder = if (dark) Color.White.copy(alpha = 0.16f) else Color.Black.copy(alpha = 0.10f)
    val badgeContent = if (dark) Color.White.copy(alpha = 0.96f) else Color(0xFF1C1C1E)
    Box(
        modifier
            .clip(shape)
            .background(badgeBg, shape)
            .border(0.5.dp, badgeBorder, shape)
            .padding(contentPadding),
    ) {
        CompositionLocalProvider(LocalContentColor provides badgeContent) {
            content()
        }
    }
}

/** 兼容旧命名：内部严格遵循三级规范，使用轻盈深炭实底胶囊而非液态玻璃。 */
@Composable
fun HeikaLiquidBadgeSurface(
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    shape: RoundedCornerShape = RoundedCornerShape(HeikaRadii.control),
    contentPadding: PaddingValues = PaddingValues(horizontal = 6.5.dp, vertical = 2.dp),
    content: @Composable BoxScope.() -> Unit,
) = HeikaSolidBadgeSurface(hazeState, modifier, shape, contentPadding, content)

/** 一级悬浮导航条液态玻璃材质。 */
@Composable
fun HeikaSolidNavSurface(
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    shape: RoundedCornerShape = RoundedCornerShape(0.dp),
    contentPadding: PaddingValues = PaddingValues(0.dp),
    drawTopHighlight: Boolean = true,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val surface = MaterialTheme.colorScheme.surface
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier,
        tier = LiquidGlassTier.Navigation,
        shape = shape,
        contentPadding = contentPadding,
        glassColor = surface,
        tintAlpha = if (dark) 0.24f else 0.36f,
        blurRadius = 11.dp,
        refractionHeight = 11.dp,
        refractionAmount = 16.dp,
        rimWidth = 0.95.dp,
        rimIntensity = 1.15f,
        drawMeniscusSheen = drawTopHighlight,
        shadowElevation = 6.dp,
        content = content,
    )
}

/** 兼容旧命名：一级悬浮导航液态玻璃容器。 */
@Composable
fun HeikaLiquidGlassSurface(
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    shape: RoundedCornerShape = RoundedCornerShape(0.dp),
    contentPadding: PaddingValues = PaddingValues(0.dp),
    drawTopHighlight: Boolean = true,
    content: @Composable BoxScope.() -> Unit,
) = HeikaSolidNavSurface(hazeState, modifier, shape, contentPadding, drawTopHighlight, content)

/**
 * 固定顶栏专用「滚动感知渐进模糊」背景层（须放置在 hazeSource 之外的顶层 Box 中）。
 *
 * - 停留在顶部 / 下拉（[visible] == false）时完全透明，让页面顶部保持干净底色（如纯黑）。
 * - 向上滑动内容经过顶栏（[visible] == true）时，平滑显现由上至下的渐进式高斯模糊：
 *   - Android 12+ 且未开启极速性能/极简模式：使用 Haze 原生 `HazeProgressive.verticalGradient`。
 *   - 低版本安卓、极速性能模式或无 HazeState：自动退化为轻量半透明纯色渐变遮罩，零模糊开销。
 */
@Composable
fun HeikaProgressiveTopBackdrop(
    hazeState: HazeState?,
    visible: Boolean,
    modifier: Modifier = Modifier,
    baseColor: Color? = null,
    height: Dp = 128.dp,
    blurRadius: Dp = 24.dp,
) {
    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val glassConfig = LocalHeikaGlassConfig.current
    val reduced = rememberMotionReduced()
    val resolvedBase = baseColor ?: if (dark) Color(0xFF0A0B0F) else Color(0xFFFDFCF9)
    // 全局顶部渐进模糊防穿模护盾：保留充足最低模糊与高强度顶部暗化，确保滚动文字绝不穿模到状态栏/胶囊按钮底下
    val effectiveHeight = maxOf(height, 140.dp)
    val effectiveBlur = when {
        motion.turboPerformance -> 0.dp
        !glassConfig.shadersEnabled -> 26.dp
        else -> {
            val userBlur = glassConfig.blurRadiusDp.coerceIn(0f, 44f)
            maxOf(blurRadius.value, userBlur, 24f).coerceIn(22f, 36f).dp
        }
    }
    val targetAlpha = if (visible) 1f else 0f
    val fadeMs = if (reduced) 0 else HeikaMotion.scaled(HeikaMotion.control, motion.mode, motion.speed)
    val alpha by animateFloatAsState(
        targetValue = targetAlpha,
        animationSpec = tween(durationMillis = fadeMs, easing = FastOutSlowInEasing),
        label = "heika-progressive-top-alpha",
    )
    if (alpha <= 0.004f) return

    val useRealProgressiveBlur = !reduced &&
        motion.glass &&
        !motion.turboPerformance &&
        hazeState != null &&
        effectiveBlur > 0.5.dp &&
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S

    val topScrimBrush = Brush.verticalGradient(
        0.0f to resolvedBase.copy(alpha = if (dark) 0.90f else 0.92f),
        0.38f to resolvedBase.copy(alpha = if (dark) 0.72f else 0.76f),
        0.68f to resolvedBase.copy(alpha = if (dark) 0.34f else 0.38f),
        0.88f to resolvedBase.copy(alpha = if (dark) 0.09f else 0.12f),
        1.0f to Color.Transparent,
    )

    val fallbackScrimBrush = Brush.verticalGradient(
        0.0f to resolvedBase.copy(alpha = if (dark) 0.96f else 0.97f),
        0.52f to resolvedBase.copy(alpha = if (dark) 0.80f else 0.84f),
        0.80f to resolvedBase.copy(alpha = if (dark) 0.38f else 0.42f),
        1.0f to Color.Transparent,
    )

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(effectiveHeight)
            .graphicsLayer { this.alpha = alpha }
            .then(
                if (useRealProgressiveBlur) {
                    Modifier
                        .hazeEffect(
                            state = hazeState,
                            style = HazeStyle(
                                backgroundColor = resolvedBase.copy(alpha = if (dark) 0.48f else 0.56f),
                                tint = HazeTint(resolvedBase.copy(alpha = if (dark) 0.58f else 0.64f)),
                                blurRadius = effectiveBlur,
                                noiseFactor = 0f,
                                fallbackTint = HazeTint(resolvedBase.copy(alpha = if (dark) 0.94f else 0.95f)),
                            ),
                        ) {
                            blurEnabled = true
                            progressive = HazeProgressive.verticalGradient(
                                easing = FastOutSlowInEasing,
                                startIntensity = 1f,
                                endIntensity = 0f,
                                preferPerformance = false,
                            )
                        }
                        .background(topScrimBrush)
                } else {
                    Modifier.background(fallbackScrimBrush)
                },
            ),
    )
}

/**
 * 顶部导航专用的横向玻璃条：只在下沿画一条细线，不再给整块加边框。
 * 支持可选 [progressive] 与 [scrolled]，在启用极速性能或低版本安卓时自动退化为轻量渐变底板。
 */
@Composable
fun HeikaGlassTopBar(
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    progressive: Boolean = false,
    scrolled: Boolean = true,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val glassConfig = LocalHeikaGlassConfig.current
    val reduced = rememberMotionReduced()
    val base = if (dark) Color(0xFF1F2128) else Color(0xFFFDFCF9)
    val userBlur = glassConfig.blurRadiusDp.coerceIn(0f, 56f)
    val topBarBlur = if (userBlur <= 0.5f) 0.dp else ((if (progressive) 26f else 36f) * (userBlur / 26f).coerceIn(0f, 1.8f)).coerceIn(0f, 56f).dp
    val useBlur = !reduced && motion.glass && hazeState != null && topBarBlur > 0.5.dp && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
    val alpha = if (useBlur) (if (dark) .66f else .74f) else (if (dark) .94f else .95f)
    val border = if (dark) Color.White.copy(alpha = if (scrolled) .09f else 0f) else Color(0xFF3A362B).copy(alpha = if (scrolled) .10f else 0f)
    Box(
        modifier
            .fillMaxWidth()
            .then(
                when {
                    !scrolled && progressive -> Modifier
                    useBlur -> Modifier.hazeEffect(
                        state = hazeState,
                        style = HazeStyle(
                            backgroundColor = base,
                            tints = listOf(
                                HazeTint(base.copy(alpha = alpha)),
                                HazeTint(if (dark) Color.White.copy(alpha = .06f) else Color.White.copy(alpha = .20f)),
                            ),
                            blurRadius = topBarBlur,
                            noiseFactor = 0f,
                            fallbackTint = HazeTint(base.copy(alpha = if (dark) .95f else .96f)),
                        ),
                    ) {
                        blurEnabled = topBarBlur > 0.5.dp
                        if (progressive) {
                            this.progressive = HazeProgressive.verticalGradient(
                                easing = FastOutSlowInEasing,
                                startIntensity = 1f,
                                endIntensity = 0f,
                                preferPerformance = true,
                            )
                        }
                    }
                    progressive -> Modifier.background(
                        Brush.verticalGradient(
                            0.0f to base.copy(alpha = alpha),
                            1.0f to Color.Transparent,
                        ),
                    )
                    else -> Modifier.background(base.copy(alpha = alpha))
                },
            )
            .drawBehind {
                if (border.alpha > 0f) {
                    drawLine(border, Offset(0f, size.height), Offset(size.width, size.height), 1f)
                }
            },
        content = content,
    )
}
