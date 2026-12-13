package com.heika.nativeapp.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.unit.dp
import androidx.compose.material3.MaterialTheme
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeEffect
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint

/**
 * HEIKA Liquid Glass 基元（基于 Kyant0/AndroidLiquidGlass Apache-2.0 AGSL 曲面折射 + Haze 模糊）。
 *
 * - Android 13+（API 33+）且未开启低配/减动效模式时：启用真实边缘曲面透镜折射、光谱色散与 45° SDF 菲涅尔高光边；
 * - API 26–32 或低配流畅模式：自动回退至 Haze 高斯磨砂或高对比实体底板。
 */

/** 弹窗 / 菜单 / 聊天悬浮输入胶囊 / 浮层用的液态玻璃面板。 */
@Composable
fun HeikaGlassSurface(
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    shape: RoundedCornerShape = RoundedCornerShape(HeikaRadii.control),
    contentPadding: PaddingValues = PaddingValues(horizontal = 9.dp, vertical = 6.dp),
    emphasis: Float = 1f,
    glassColor: Color? = null,
    drawTopHighlight: Boolean = true,
    /** 覆盖底色不透明度。详情页底部操作栏要和主底栏一致时传 .74f。 */
    tintAlpha: Float? = null,
    /** 覆盖模糊半径。默认菜单档 22dp，底部操作栏用 24dp 对齐主底栏。 */
    blurRadius: androidx.compose.ui.unit.Dp? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val surface = glassColor ?: MaterialTheme.colorScheme.surface
    val glassBase = if (dark) lerp(Color(0xFF282B33), surface, .18f) else lerp(Color(0xFFFFFEFA), surface, .22f)
    val luminous = lerp(glassBase, Color.White, if (dark) .05f else .02f)
    val defaultTint = if (dark) {
        (HeikaGlassTokens.darkDialogTintAlpha * emphasis).coerceIn(.38f, .88f)
    } else {
        (HeikaGlassTokens.lightDialogTintAlpha * emphasis).coerceIn(.46f, .90f)
    }
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier,
        shape = shape,
        contentPadding = contentPadding,
        glassColor = luminous,
        tintAlpha = tintAlpha ?: defaultTint,
        blurRadius = blurRadius ?: HeikaGlassTokens.menuBlurRadius,
        refractionHeight = 15.dp,
        refractionAmount = 20.dp,
        chromaticAberration = true,
        vibrancy = 1.20f,
        rimWidth = 1.dp,
        rimIntensity = 0.92f,
        drawMeniscusSheen = drawTopHighlight,
        shadowElevation = 6.dp,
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
    val base = if (dark) Color(0xFF27292E) else Color(0xFFF0EEEA)
    Box(
        modifier.shadow(5.dp, shape).clip(shape)
            .background(base, shape)
            .padding(contentPadding),
        content = content,
    )
}

/** 发现页 / 首页图片悬浮角标：轻量单次采样液态玻璃小胶囊（关闭多通道色散以保证列表 120fps 滑动）。 */
@Composable
fun HeikaSolidBadgeSurface(
    hazeState: HazeState? = null,
    modifier: Modifier = Modifier,
    shape: RoundedCornerShape = RoundedCornerShape(HeikaRadii.control),
    contentPadding: PaddingValues = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val surface = MaterialTheme.colorScheme.surface
    val neutralSurface = if (dark) lerp(surface, Color(0xFF0C0F14), .24f) else lerp(surface, Color(0xFFFFFEFC), .22f)
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier,
        shape = shape,
        contentPadding = contentPadding,
        glassColor = neutralSurface,
        tintAlpha = if (dark) .52f else .62f,
        blurRadius = 15.dp,
        refractionHeight = 8.dp,
        refractionAmount = 11.dp,
        chromaticAberration = false,
        vibrancy = 1.18f,
        rimWidth = 0.85.dp,
        rimIntensity = 0.85f,
        drawMeniscusSheen = true,
        shadowElevation = 2.dp,
        content = content,
    )
}

/** 图片与卡片悬浮液态玻璃角标。 */
@Composable
fun HeikaLiquidBadgeSurface(
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    shape: RoundedCornerShape = RoundedCornerShape(HeikaRadii.control),
    contentPadding: PaddingValues = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
    content: @Composable BoxScope.() -> Unit,
) = HeikaSolidBadgeSurface(hazeState, modifier, shape, contentPadding, content)

/** 底部 / 顶部悬浮导航条的液态玻璃材质。 */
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
        shape = shape,
        contentPadding = contentPadding,
        glassColor = surface,
        tintAlpha = if (dark) .54f else .64f,
        blurRadius = 22.dp,
        refractionHeight = 18.dp,
        refractionAmount = 24.dp,
        chromaticAberration = true,
        vibrancy = 1.22f,
        drawMeniscusSheen = drawTopHighlight,
        shadowElevation = 6.dp,
        content = content,
    )
}

/** 悬浮导航液态玻璃容器。 */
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
 * 与详情页悬浮栏共用同一个 HazeState，避免重复全屏模糊造成掉帧。
 */
@Composable
fun HeikaGlassTopBar(
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val base = if (dark) Color(0xFF24262D) else Color(0xFFFDFCF9)
    val alpha = if (hazeState != null) (if (dark) .58f else .64f) else (if (dark) .94f else .95f)
    val border = if (dark) Color.White.copy(alpha = .10f) else Color(0xFF3A362B).copy(alpha = .10f)
    Box(
        modifier
            .fillMaxWidth()
            .then(
                if (hazeState != null) Modifier.hazeEffect(
                    state = hazeState,
                    style = HazeStyle(
                        backgroundColor = base.copy(alpha = alpha),
                        tint = HazeTint(if (dark) Color.White.copy(alpha = .10f) else Color.White.copy(alpha = .26f)),
                        blurRadius = 18.dp,
                        fallbackTint = HazeTint(base.copy(alpha = if (dark) .95f else .96f)),
                    ),
                ) else Modifier,
            )
            .background(base.copy(alpha = alpha))
            .drawBehind {
                drawLine(border, Offset(0f, size.height), Offset(size.width, size.height), 1f)
            },
        content = content,
    )
}
