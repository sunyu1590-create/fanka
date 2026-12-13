/*
 * Liquid Glass AGSL refraction, chromatic dispersion & SDF directional highlight primitives.
 * Adapted from Kyant0/AndroidLiquidGlass (https://github.com/Kyant0/AndroidLiquidGlass),
 * Copyright 2025 Kyant, licensed under the Apache License, Version 2.0.
 */
package com.heika.nativeapp.ui

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CornerBasedShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect
import kotlin.math.PI
import kotlin.math.min

private const val KYANT_ROUNDED_RECT_SDF = """
float radiusAt(float2 centeredCoord, float4 radii) {
    if (centeredCoord.x >= 0.0) {
        if (centeredCoord.y <= 0.0) return radii.y;
        else return radii.z;
    } else {
        if (centeredCoord.y <= 0.0) return radii.x;
        else return radii.w;
    }
}

float sdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    float outside = length(max(cornerCoord, 0.0)) - radius;
    float inside = min(max(cornerCoord.x, cornerCoord.y), 0.0);
    return outside + inside;
}

float2 gradSdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    if (cornerCoord.x >= 0.0 || cornerCoord.y >= 0.0) {
        float2 clamped = max(cornerCoord, 0.0);
        float len = length(clamped);
        return len > 0.0001 ? sign(coord) * (clamped / len) : float2(0.0);
    } else {
        float gradX = step(cornerCoord.y, cornerCoord.x);
        return sign(coord) * float2(gradX, 1.0 - gradX);
    }
}

half3 applyVibrancy(half3 rgb, float vibrancy) {
    half luma = dot(rgb, half3(0.2126, 0.7152, 0.0722));
    return clamp(mix(half3(luma), rgb, half(vibrancy)), 0.0, 1.0);
}
"""

private const val KYANT_REFRACTION_SHADER = """
uniform shader content;
uniform float2 size;
uniform float4 cornerRadii;
uniform float refractionHeight;
uniform float refractionAmount;
uniform float depthEffect;
uniform float vibrancy;

$KYANT_ROUNDED_RECT_SDF

float circleMap(float x) {
    float cx = clamp(x, 0.0, 1.0);
    return 1.0 - sqrt(max(0.0, 1.0 - cx * cx));
}

float2 safeCoord(float2 c, float2 bounds) {
    return clamp(c, float2(0.5), max(float2(0.5), bounds - float2(0.5)));
}

half4 main(float2 coord) {
    float2 halfSize = size * 0.5;
    float2 centeredCoord = coord - halfSize;
    float radius = radiusAt(centeredCoord, cornerRadii);

    float sd = sdRoundedRect(centeredCoord, halfSize, radius);
    if (-sd >= refractionHeight) {
        half4 base = content.eval(safeCoord(coord, size));
        return half4(applyVibrancy(base.rgb, vibrancy), base.a);
    }
    sd = min(sd, 0.0);

    float d = circleMap(1.0 - -sd / max(1.0, refractionHeight)) * refractionAmount;
    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float centerLen = length(centeredCoord);
    float2 radialDir = centerLen > 0.0001 ? (centeredCoord / centerLen) : float2(0.0);
    float2 rawGrad = gradSdRoundedRect(centeredCoord, halfSize, gradRadius) + depthEffect * radialDir;
    float rawLen = length(rawGrad);
    float2 grad = rawLen > 0.0001 ? (rawGrad / rawLen) : float2(0.0);

    float2 refractedCoord = safeCoord(coord + d * grad, size);
    half4 sampled = content.eval(refractedCoord);
    return half4(applyVibrancy(sampled.rgb, vibrancy), sampled.a);
}
"""

private const val KYANT_REFRACTION_DISPERSION_SHADER = """
uniform shader content;
uniform float2 size;
uniform float4 cornerRadii;
uniform float refractionHeight;
uniform float refractionAmount;
uniform float depthEffect;
uniform float chromaticAberration;
uniform float vibrancy;

$KYANT_ROUNDED_RECT_SDF

float circleMap(float x) {
    float cx = clamp(x, 0.0, 1.0);
    return 1.0 - sqrt(max(0.0, 1.0 - cx * cx));
}

float2 safeCoord(float2 c, float2 bounds) {
    return clamp(c, float2(0.5), max(float2(0.5), bounds - float2(0.5)));
}

half4 main(float2 coord) {
    float2 halfSize = size * 0.5;
    float2 centeredCoord = coord - halfSize;
    float radius = radiusAt(centeredCoord, cornerRadii);

    float sd = sdRoundedRect(centeredCoord, halfSize, radius);
    if (-sd >= refractionHeight) {
        half4 base = content.eval(safeCoord(coord, size));
        return half4(applyVibrancy(base.rgb, vibrancy), base.a);
    }
    sd = min(sd, 0.0);

    float d = circleMap(1.0 - -sd / max(1.0, refractionHeight)) * refractionAmount;
    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float centerLen = length(centeredCoord);
    float2 radialDir = centerLen > 0.0001 ? (centeredCoord / centerLen) : float2(0.0);
    float2 rawGrad = gradSdRoundedRect(centeredCoord, halfSize, gradRadius) + depthEffect * radialDir;
    float rawLen = length(rawGrad);
    float2 grad = rawLen > 0.0001 ? (rawGrad / rawLen) : float2(0.0);

    float2 refractedCoord = coord + d * grad;
    float denom = max(1.0, halfSize.x * halfSize.y);
    float dispersionIntensity = chromaticAberration * ((centeredCoord.x * centeredCoord.y) / denom);
    float2 dispersedCoord = d * grad * dispersionIntensity;

    half4 color = half4(0.0);

    half4 red = content.eval(safeCoord(refractedCoord + dispersedCoord, size));
    color.r += red.r / 3.5;
    color.a += red.a / 7.0;

    half4 orange = content.eval(safeCoord(refractedCoord + dispersedCoord * (2.0 / 3.0), size));
    color.r += orange.r / 3.5;
    color.g += orange.g / 7.0;
    color.a += orange.a / 7.0;

    half4 yellow = content.eval(safeCoord(refractedCoord + dispersedCoord * (1.0 / 3.0), size));
    color.r += yellow.r / 3.5;
    color.g += yellow.g / 3.5;
    color.a += yellow.a / 7.0;

    half4 green = content.eval(safeCoord(refractedCoord, size));
    color.g += green.g / 3.5;
    color.a += green.a / 7.0;

    half4 cyan = content.eval(safeCoord(refractedCoord - dispersedCoord * (1.0 / 3.0), size));
    color.g += cyan.g / 3.5;
    color.b += cyan.b / 3.0;
    color.a += cyan.a / 7.0;

    half4 blue = content.eval(safeCoord(refractedCoord - dispersedCoord * (2.0 / 3.0), size));
    color.b += blue.b / 3.0;
    color.a += blue.a / 7.0;

    half4 purple = content.eval(safeCoord(refractedCoord - dispersedCoord, size));
    color.r += purple.r / 7.0;
    color.b += purple.b / 3.0;
    color.a += purple.a / 7.0;

    return half4(applyVibrancy(color.rgb, vibrancy), color.a);
}
"""

private const val KYANT_HIGHLIGHT_SHADER = """
uniform float2 size;
uniform float4 cornerRadii;
layout(color) uniform half4 color;
uniform float angle;
uniform float falloff;

$KYANT_ROUNDED_RECT_SDF

half4 main(float2 coord) {
    float2 halfSize = size * 0.5;
    float2 centeredCoord = coord - halfSize;
    float radius = radiusAt(centeredCoord, cornerRadii);

    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float2 grad = gradSdRoundedRect(centeredCoord, halfSize, gradRadius);
    float2 normal = float2(cos(angle), sin(angle));
    float d = dot(grad, normal);
    float intensity = pow(abs(d), falloff);
    return color * intensity;
}
"""

/** 判断当前设备与动效档位是否启用 AGSL 真实折射液态玻璃（Android 13 / API 33+ 且未处于低配/减动效模式）。 */
@Composable
fun rememberLiquidGlassShaderEnabled(): Boolean {
    val motion = LocalHeikaMotion.current
    return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        motion.glass &&
        motion.mode != "lite" &&
        motion.mode != "reduce"
}

private fun resolveCornerRadiiPx(
    shape: Shape,
    size: Size,
    layoutDirection: LayoutDirection,
    density: Density,
): FloatArray {
    val maxRadius = min(size.width, size.height) * 0.5f
    val cornerShape = shape as? CornerBasedShape ?: return floatArrayOf(maxRadius, maxRadius, maxRadius, maxRadius)
    val isLtr = layoutDirection == LayoutDirection.Ltr
    val tl = (if (isLtr) cornerShape.topStart else cornerShape.topEnd).toPx(size, density).coerceAtMost(maxRadius)
    val tr = (if (isLtr) cornerShape.topEnd else cornerShape.topStart).toPx(size, density).coerceAtMost(maxRadius)
    val br = (if (isLtr) cornerShape.bottomEnd else cornerShape.bottomStart).toPx(size, density).coerceAtMost(maxRadius)
    val bl = (if (isLtr) cornerShape.bottomStart else cornerShape.bottomEnd).toPx(size, density).coerceAtMost(maxRadius)
    return floatArrayOf(tl, tr, br, bl)
}

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private class LiquidLensShaderHolder(chromaticAberration: Boolean) {
    val shader: RuntimeShader = RuntimeShader(
        if (chromaticAberration) KYANT_REFRACTION_DISPERSION_SHADER else KYANT_REFRACTION_SHADER,
    )
}

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private class LiquidHighlightShaderHolder {
    val shader: RuntimeShader = RuntimeShader(KYANT_HIGHLIGHT_SHADER)
}

/**
 * 仅作用于背景采样层的 Kyant0 曲面透镜折射与棱镜色散 Modifier（不影响前景文字与图标清晰度）。
 */
@Composable
fun Modifier.kyantLiquidLensLayer(
    shape: Shape,
    refractionHeight: Dp = 18.dp,
    refractionAmount: Dp = 24.dp,
    depthEffect: Float = 0.28f,
    chromaticAberration: Boolean = true,
    vibrancy: Float = 1.22f,
    enabled: Boolean = rememberLiquidGlassShaderEnabled(),
): Modifier {
    if (!enabled || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return this
    val layoutDirection = LocalLayoutDirection.current
    val holder = remember(chromaticAberration) { LiquidLensShaderHolder(chromaticAberration) }
    return this.graphicsLayer {
        val w = size.width
        val h = size.height
        if (w <= 2f || h <= 2f) return@graphicsLayer
        val radii = resolveCornerRadiiPx(shape, size, layoutDirection, this)
        val refH = refractionHeight.toPx().coerceAtMost(min(w, h) * 0.48f)
        val refAmt = refractionAmount.toPx().coerceAtMost(min(w, h) * 0.44f)
        val s = holder.shader
        s.setFloatUniform("size", w, h)
        s.setFloatUniform("cornerRadii", radii[0], radii[1], radii[2], radii[3])
        s.setFloatUniform("refractionHeight", refH)
        // 负值使边缘采样向胶囊中心收敛放大，还原水滴凸透镜折射且绝不越界采样。
        s.setFloatUniform("refractionAmount", -refAmt)
        s.setFloatUniform("depthEffect", depthEffect)
        s.setFloatUniform("vibrancy", vibrancy)
        if (chromaticAberration) {
            s.setFloatUniform("chromaticAberration", 0.42f)
        }
        compositingStrategy = CompositingStrategy.Offscreen
        renderEffect = RenderEffect.createRuntimeShaderEffect(s, "content").asComposeRenderEffect()
    }
}

/**
 * Kyant0 45° SDF 定向菲涅尔高光边 + 顶部微弯液面反光（API 33+ 使用 AGSL 着色器，低版本平滑降级为斜向高光渐变）。
 */
@Composable
fun Modifier.kyantLiquidSpecularRim(
    shape: Shape,
    dark: Boolean,
    rimWidth: Dp = 1.15.dp,
    rimIntensity: Float = 1f,
    drawMeniscusSheen: Boolean = true,
    baseBorderColor: Color? = null,
    enabled: Boolean = rememberLiquidGlassShaderEnabled(),
): Modifier {
    val layoutDirection = LocalLayoutDirection.current
    val highlightHolder = remember(enabled) {
        if (enabled && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) LiquidHighlightShaderHolder() else null
    }
    return this.drawWithCache {
        val w = size.width
        val h = size.height
        val outline = shape.createOutline(size, layoutDirection, this)
        val clip = Path().apply {
            when (outline) {
                is Outline.Rounded -> addRoundRect(outline.roundRect)
                is Outline.Generic -> addPath(outline.path)
                is Outline.Rectangle -> addRect(outline.rect)
            }
        }
        val strokePx = rimWidth.toPx() * 2f
        val glowStrokePx = (rimWidth.toPx() * 4.4f).coerceAtMost(min(w, h) * 0.35f)
        val peakAlpha = ((if (dark) 0.56f else 0.72f) * rimIntensity).coerceIn(0f, 1f)
        val glowAlpha = ((if (dark) 0.16f else 0.22f) * rimIntensity).coerceIn(0f, 1f)

        val shaderBrush: Brush = if (highlightHolder != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && w > 2f && h > 2f) {
            val radii = resolveCornerRadiiPx(shape, size, layoutDirection, this)
            val s = highlightHolder.shader
            s.setFloatUniform("size", w, h)
            s.setFloatUniform("cornerRadii", radii[0], radii[1], radii[2], radii[3])
            s.setColorUniform("color", Color.White.copy(alpha = peakAlpha).toArgb())
            s.setFloatUniform("angle", (-45f * (PI / 180.0)).toFloat())
            s.setFloatUniform("falloff", 1.35f)
            ShaderBrush(s)
        } else {
            Brush.linearGradient(
                colors = listOf(
                    Color.White.copy(alpha = peakAlpha * 0.92f),
                    Color.White.copy(alpha = peakAlpha * 0.14f),
                    Color.White.copy(alpha = peakAlpha * 0.52f),
                ),
                start = Offset.Zero,
                end = Offset(w, h),
            )
        }

        val sheenBrush = Brush.verticalGradient(
            colors = listOf(
                Color.White.copy(alpha = (if (dark) 0.10f else 0.22f) * rimIntensity),
                Color.White.copy(alpha = (if (dark) 0.02f else 0.05f) * rimIntensity),
                Color.Transparent,
            ),
            startY = 0f,
            endY = h * 0.46f,
        )

        val hairlineColor = baseBorderColor ?: if (dark) {
            Color.White.copy(alpha = 0.14f * rimIntensity)
        } else {
            Color(0xFF3A362B).copy(alpha = 0.11f * rimIntensity)
        }

        onDrawWithContent {
            if (drawMeniscusSheen && w > 2f && h > 2f) {
                clipPath(clip) {
                    drawRect(brush = sheenBrush)
                }
            }
            drawContent()
            if (w > 2f && h > 2f) {
                clipPath(clip) {
                    // 内侧柔光折射晕边
                    drawOutline(
                        outline = outline,
                        brush = shaderBrush,
                        alpha = glowAlpha / peakAlpha.coerceAtLeast(0.01f),
                        style = Stroke(width = glowStrokePx),
                        blendMode = if (dark) BlendMode.Plus else BlendMode.SrcOver,
                    )
                    // 精密菲涅尔亮边
                    drawOutline(
                        outline = outline,
                        brush = shaderBrush,
                        style = Stroke(width = strokePx),
                        blendMode = if (dark) BlendMode.Plus else BlendMode.SrcOver,
                    )
                    // 全周连续微边兜底，防止垂直法线角完全隐形
                    drawOutline(
                        outline = outline,
                        color = hairlineColor,
                        style = Stroke(width = 1.dp.toPx()),
                    )
                }
            }
        }
    }
}

/**
 * 通用黑卡液态玻璃容器：
 * - 底层：Haze 实时背景高斯模糊 + Kyant0 AGSL 曲面透镜边缘折射 & 7 段光谱色散（仅折射背景，不扭曲前景图文）
 * - 中层：顶部液面光泽 + 45° SDF 菲涅尔边缘高光
 * - 顶层：清晰锐利的前景控件内容
 * - 兼容：API 26–32 或低配流畅模式自动降级为轻量磨砂/实体底板。
 */
@Composable
fun HeikaLiquidGlassBox(
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(26.dp),
    contentPadding: PaddingValues = PaddingValues(0.dp),
    contentAlignment: Alignment = Alignment.TopStart,
    glassColor: Color? = null,
    tintAlpha: Float? = null,
    blurRadius: Dp = 22.dp,
    refractionHeight: Dp = 18.dp,
    refractionAmount: Dp = 24.dp,
    chromaticAberration: Boolean = true,
    vibrancy: Float = 1.22f,
    rimWidth: Dp = 1.15.dp,
    rimIntensity: Float = 1f,
    drawMeniscusSheen: Boolean = true,
    shadowElevation: Dp = 6.dp,
    borderColor: Color? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val liquidShaderOn = rememberLiquidGlassShaderEnabled()
    val glassOn = motion.glass && motion.mode != "lite"

    val baseColor = glassColor ?: if (dark) Color(0xFF23262E) else Color(0xFFFFFEFA)
    val effectiveAlpha = when {
        !glassOn -> if (dark) 0.94f else 0.96f
        hazeState != null && liquidShaderOn -> (tintAlpha ?: if (dark) 0.46f else 0.56f).coerceIn(0.24f, 0.88f)
        hazeState != null -> (tintAlpha ?: if (dark) 0.64f else 0.72f).coerceIn(0.32f, 0.92f)
        else -> (tintAlpha ?: if (dark) 0.84f else 0.88f).coerceIn(0.55f, 0.96f)
    }

    val specularTint = if (dark) {
        Color.White.copy(alpha = if (liquidShaderOn) 0.08f else 0.06f)
    } else {
        Color.White.copy(alpha = if (liquidShaderOn) 0.24f else 0.20f)
    }

    Box(
        propagateMinConstraints = true,
        modifier = modifier
            .then(
                if (shadowElevation > 0.dp && motion.mode != "lite") {
                    Modifier.shadow(
                        elevation = shadowElevation,
                        shape = shape,
                        ambientColor = Color.Black.copy(alpha = if (dark) 0.36f else 0.14f),
                        spotColor = Color.Black.copy(alpha = if (dark) 0.42f else 0.18f),
                    )
                } else {
                    Modifier
                },
            )
            .clip(shape)
            .kyantLiquidSpecularRim(
                shape = shape,
                dark = dark,
                rimWidth = rimWidth,
                rimIntensity = if (glassOn) rimIntensity else 0.45f,
                drawMeniscusSheen = drawMeniscusSheen && glassOn,
                baseBorderColor = borderColor,
                enabled = liquidShaderOn,
            ),
    ) {
        if (hazeState != null && glassOn) {
            Box(
                Modifier
                    .matchParentSize()
                    .kyantLiquidLensLayer(
                        shape = shape,
                        refractionHeight = refractionHeight,
                        refractionAmount = refractionAmount,
                        chromaticAberration = chromaticAberration,
                        vibrancy = vibrancy,
                        enabled = liquidShaderOn,
                    )
                    .hazeEffect(
                        state = hazeState,
                        style = HazeStyle(
                            backgroundColor = baseColor.copy(alpha = effectiveAlpha),
                            tint = HazeTint(specularTint),
                            blurRadius = blurRadius,
                            fallbackTint = HazeTint(baseColor.copy(alpha = if (dark) 0.93f else 0.95f)),
                        ),
                    ),
            )
        } else {
            Box(
                Modifier
                    .matchParentSize()
                    .background(baseColor.copy(alpha = effectiveAlpha), shape),
            )
        }

        Box(
            modifier = Modifier.padding(contentPadding),
            contentAlignment = contentAlignment,
            propagateMinConstraints = true,
            content = content,
        )
    }
}
