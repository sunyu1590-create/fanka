package com.heika.nativeapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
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
        (0.74f * emphasis).coerceIn(0.68f, 0.86f)
    } else {
        (0.82f * emphasis).coerceIn(0.76f, 0.90f)
    }
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier,
        tier = LiquidGlassTier.Menu,
        shape = shape,
        contentPadding = contentPadding,
        glassColor = luminous,
        tintAlpha = tintAlpha ?: defaultTint,
        blurRadius = blurRadius ?: 24.dp,
        rimWidth = 0.8.dp,
        rimIntensity = 0.85f,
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
    contentPadding: PaddingValues = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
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
    contentPadding: PaddingValues = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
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
        tintAlpha = if (dark) 0.56f else 0.66f,
        blurRadius = 20.dp,
        refractionHeight = 6.dp,
        refractionAmount = 7.dp,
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
 * 顶部导航专用的横向玻璃条：只在下沿画一条细线，不再给整块加边框。
 */
@Composable
fun HeikaGlassTopBar(
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val base = if (dark) Color(0xFF1F2128) else Color(0xFFFDFCF9)
    val alpha = if (hazeState != null) (if (dark) .66f else .74f) else (if (dark) .94f else .95f)
    val border = if (dark) Color.White.copy(alpha = .09f) else Color(0xFF3A362B).copy(alpha = .10f)
    Box(
        modifier
            .fillMaxWidth()
            .then(
                if (hazeState != null) Modifier.hazeEffect(
                    state = hazeState,
                    style = HazeStyle(
                        backgroundColor = base,
                        tints = listOf(
                            HazeTint(base.copy(alpha = alpha)),
                            HazeTint(if (dark) Color.White.copy(alpha = .06f) else Color.White.copy(alpha = .20f)),
                        ),
                        blurRadius = 36.dp,
                        noiseFactor = 0f,
                        fallbackTint = HazeTint(base.copy(alpha = if (dark) .95f else .96f)),
                    ),
                ) {
                    blurEnabled = true
                } else Modifier.background(base.copy(alpha = alpha)),
            )
            .drawBehind {
                drawLine(border, Offset(0f, size.height), Offset(size.width, size.height), 1f)
            },
        content = content,
    )
}
