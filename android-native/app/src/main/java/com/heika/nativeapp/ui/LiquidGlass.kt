/*
 * HEIKA 3-Tier Liquid Glass Material Engine (Android Jetpack Compose Only).
 *
 * - Zero dirty film grain: explicitly sets HazeStyle(noiseFactor = 0f).
 * - Blur-FIRST rendering order: Gaussian blur (16–24dp) runs inside an inner Box,
 *   then restrained narrow-band (4–8dp) convex edge refraction runs on the outer wrapper.
 * - Dual optical recipes:
 *     Dark  ("墨晶液态"): deep charcoal tint backing + silver-white directional Fresnel rim
 *                        + high-contrast white/warm-gold foreground (readable over pure white cards).
 *     Light ("冰晶液态"): clear frosted ice-white tint + soft subtle outer shadow + cool-grey hairline
 *                        + high-contrast dark charcoal foreground (never merges into pure white bg).
 * - 4 user-selectable presets via LocalHeikaGlassPreset (Clear / Crystal / Readable / Lite).
 * - Fixes oversized icon constraint bug: inner content Box uses propagateMinConstraints = false.
 *
 * AGSL SDF math adapted from Kyant0/AndroidLiquidGlass (Apache License 2.0).
 */
package com.heika.nativeapp.ui

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.CornerBasedShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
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
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect
import kotlin.math.min

/** Unified 3-tier material classification for Android native glass surfaces. */
enum class LiquidGlassTier {
    /** Tier 1: Floating nav bar, top bar circular buttons, reading dock, chat bar, switches. */
    Navigation,
    /** Tier 2: In-window overflow menus & long-press action bars (24dp blur, high opacity, no refraction). */
    Menu,
}

/** User-selectable Liquid Glass optical preset (Android Settings -> 液态玻璃效果). */
enum class LiquidGlassPreset(
    val id: String,
    val label: String,
    val blurMul: Float,
    val alphaOffset: Float,
    val refractionMul: Float,
    val rimMul: Float,
    val shadersEnabled: Boolean,
) {
    /** 清透液态（默认推荐）：通透感、边缘微折射与图标可读性最均衡。 */
    Clear("clear", "清透液态", blurMul = 1.0f, alphaOffset = 0.0f, refractionMul = 1.0f, rimMul = 1.0f, shadersEnabled = true),
    /** 冰晶高透：更高通透度与更明显的镜面高光及边缘透镜感。 */
    Crystal("crystal", "冰晶高透", blurMul = 0.90f, alphaOffset = -0.14f, refractionMul = 1.25f, rimMul = 1.25f, shadersEnabled = true),
    /** 深邃高可读：更高不透明度的墨晶/霜晶托底，强光与白底海报下对比度最高。 */
    Readable("readable", "深邃高可读", blurMul = 1.15f, alphaOffset = +0.18f, refractionMul = 0.65f, rimMul = 0.92f, shadersEnabled = true),
    /** 轻量关闭：停用离屏模糊与折射，保留精致微光边框与 Q 弹弹性反馈。 */
    Lite("lite", "轻量关闭", blurMul = 0f, alphaOffset = +0.34f, refractionMul = 0f, rimMul = 0.68f, shadersEnabled = false);

    companion object {
        fun fromId(id: String?): LiquidGlassPreset = entries.firstOrNull { it.id == id } ?: Clear
    }
}

val LocalHeikaGlassPreset = staticCompositionLocalOf { LiquidGlassPreset.Clear }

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

/**
 * Clean narrow-band convex edge refraction shader.
 * Runs ONLY on an already Gaussian-blurred offscreen layer. Zero grain, zero chromatic streaking.
 */
private const val HEIKA_SMOOTH_EDGE_REFRACTION_SHADER = """
uniform shader content;
uniform float2 size;
uniform float4 cornerRadii;
uniform float refractionHeight;
uniform float refractionAmount;
uniform float vibrancy;

$KYANT_ROUNDED_RECT_SDF

float2 safeCoord(float2 c, float2 bounds) {
    return clamp(c, float2(1.0), max(float2(1.0), bounds - float2(1.0)));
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

    float edgeDist = clamp(-sd, 0.0, refractionHeight);
    float t = 1.0 - (edgeDist / max(1.0, refractionHeight));
    float smoothBand = t * t * (3.0 - 2.0 * t);
    float d = smoothBand * refractionAmount;

    float gradRadius = min(radius * 1.2, min(halfSize.x, halfSize.y));
    float2 rawGrad = gradSdRoundedRect(centeredCoord, halfSize, gradRadius);
    float rawLen = length(rawGrad);
    float2 grad = rawLen > 0.0001 ? (rawGrad / rawLen) : float2(0.0);

    float2 refractedCoord = safeCoord(coord + d * grad, size);
    half4 sampled = content.eval(refractedCoord);
    return half4(applyVibrancy(sampled.rgb, vibrancy), sampled.a);
}
"""

@Composable
fun rememberLiquidGlassShaderEnabled(): Boolean {
    val motion = LocalHeikaMotion.current
    val preset = LocalHeikaGlassPreset.current
    return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        motion.glass &&
        motion.mode != "lite" &&
        motion.mode != "reduce" &&
        preset.shadersEnabled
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
private class LiquidLensShaderHolder {
    val shader: RuntimeShader = RuntimeShader(HEIKA_SMOOTH_EDGE_REFRACTION_SHADER)
}

@Composable
fun Modifier.kyantLiquidLensLayer(
    shape: Shape,
    refractionHeight: Dp = 6.dp,
    refractionAmount: Dp = 7.dp,
    vibrancy: Float = 1.10f,
    enabled: Boolean = rememberLiquidGlassShaderEnabled(),
): Modifier {
    if (!enabled || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return this
    if (refractionHeight <= 0.dp || refractionAmount <= 0.dp) return this
    val layoutDirection = LocalLayoutDirection.current
    val holder = remember { LiquidLensShaderHolder() }
    return this.graphicsLayer {
        val w = size.width
        val h = size.height
        if (w <= 4f || h <= 4f) return@graphicsLayer
        val radii = resolveCornerRadiiPx(shape, size, layoutDirection, this)
        val refH = refractionHeight.toPx().coerceIn(2f, min(w, h) * 0.25f)
        val refAmt = refractionAmount.toPx().coerceIn(1f, 16f)
        val s = holder.shader
        s.setFloatUniform("size", w, h)
        s.setFloatUniform("cornerRadii", radii[0], radii[1], radii[2], radii[3])
        s.setFloatUniform("refractionHeight", refH)
        s.setFloatUniform("refractionAmount", -refAmt)
        s.setFloatUniform("vibrancy", vibrancy)
        compositingStrategy = CompositingStrategy.Offscreen
        renderEffect = RenderEffect.createRuntimeShaderEffect(s, "content").asComposeRenderEffect()
    }
}

/**
 * Dual-mode directional Fresnel specular rim (0.5–1dp).
 * Top-left & top peak (0.30–0.40), sides fade out (0.05–0.08), subtle bottom ambient reflection.
 * Light mode adds a delicate cool-grey hairline so glass never merges into pure white background.
 */
@Composable
fun Modifier.kyantLiquidSpecularRim(
    shape: Shape,
    dark: Boolean,
    rimWidth: Dp = 0.8.dp,
    rimIntensity: Float = 1f,
    drawMeniscusSheen: Boolean = true,
    baseBorderColor: Color? = null,
    enabled: Boolean = true,
): Modifier {
    val layoutDirection = LocalLayoutDirection.current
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
        val effectiveStroke = (rimWidth.toPx() * 2f).coerceIn(1f, 2f)
        val topPeak = ((if (dark) 0.34f else 0.78f) * rimIntensity).coerceIn(0f, 0.90f)
        val sideFade = ((if (dark) 0.06f else 0.14f) * rimIntensity).coerceIn(0f, 0.32f)
        val bottomAmbient = ((if (dark) 0.12f else 0.24f) * rimIntensity).coerceIn(0f, 0.45f)

        val directionalRimBrush = Brush.linearGradient(
            0.00f to Color.White.copy(alpha = topPeak),
            0.22f to Color.White.copy(alpha = topPeak * 0.70f),
            0.50f to Color.White.copy(alpha = sideFade),
            0.78f to Color.White.copy(alpha = sideFade * 0.9f),
            1.00f to Color.White.copy(alpha = bottomAmbient),
            start = Offset(0f, 0f),
            end = Offset(w * 0.92f, h),
        )

        val topEdgeSheen = Brush.verticalGradient(
            0.00f to Color.White.copy(alpha = (if (dark) 0.08f else 0.24f) * rimIntensity),
            0.38f to Color.White.copy(alpha = (if (dark) 0.015f else 0.06f) * rimIntensity),
            1.00f to Color.Transparent,
            startY = 0f,
            endY = h * 0.42f,
        )

        val hairlineColor = baseBorderColor?.copy(alpha = baseBorderColor.alpha.coerceAtMost(0.24f))
            ?: if (dark) Color.White.copy(alpha = 0.07f) else Color(0xFF1F2430).copy(alpha = 0.11f)

        onDrawWithContent {
            if (drawMeniscusSheen && w > 2f && h > 2f) {
                clipPath(clip) {
                    drawRect(brush = topEdgeSheen)
                }
            }
            drawContent()
            if (enabled && w > 2f && h > 2f) {
                clipPath(clip) {
                    drawOutline(
                        outline = outline,
                        color = hairlineColor,
                        style = Stroke(width = 0.75.dp.toPx()),
                    )
                    drawOutline(
                        outline = outline,
                        brush = directionalRimBrush,
                        style = Stroke(width = effectiveStroke),
                        blendMode = if (dark) BlendMode.Plus else BlendMode.SrcOver,
                    )
                }
            }
        }
    }
}

/**
 * Unified elastic press feedback modifier for core buttons & interactive capsules.
 * Spring scale-down on press, low-damping spring bounce back, subtle highlight, light haptic.
 */
fun Modifier.heikaElasticPress(
    pressed: Boolean,
    pressedScale: Float = 0.93f,
    enableGlow: Boolean = true,
): Modifier = composed {
    val scale by animateFloatAsState(
        targetValue = if (pressed) pressedScale else 1f,
        animationSpec = spring(dampingRatio = 0.60f, stiffness = 430f),
        label = "elastic-press-scale",
    )
    val glowAlpha by animateFloatAsState(
        targetValue = if (pressed && enableGlow) 0.09f else 0f,
        animationSpec = tween(100),
        label = "elastic-press-glow",
    )
    this
        .graphicsLayer {
            scaleX = scale
            scaleY = scale
        }
        .drawWithCache {
            onDrawWithContent {
                drawContent()
                if (glowAlpha > 0.005f) {
                    drawRect(Color.White.copy(alpha = glowAlpha))
                }
            }
        }
}

/**
 * Unified 3-Tier Liquid Glass Container (noise-free, dual-mode, preset-aware).
 */
@Composable
fun HeikaLiquidGlassBox(
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    tier: LiquidGlassTier = LiquidGlassTier.Navigation,
    shape: Shape = RoundedCornerShape(26.dp),
    contentPadding: PaddingValues = PaddingValues(0.dp),
    contentAlignment: Alignment = Alignment.TopStart,
    glassColor: Color? = null,
    tintAlpha: Float? = null,
    blurRadius: Dp? = null,
    refractionHeight: Dp? = null,
    refractionAmount: Dp? = null,
    vibrancy: Float = 1.10f,
    rimWidth: Dp = 0.8.dp,
    rimIntensity: Float = 1f,
    drawMeniscusSheen: Boolean = true,
    shadowElevation: Dp = 6.dp,
    borderColor: Color? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val preset = LocalHeikaGlassPreset.current
    val isMenuTier = tier == LiquidGlassTier.Menu
    val glassOn = motion.glass && motion.mode != "lite" && preset.shadersEnabled
    val shaderActive = rememberLiquidGlassShaderEnabled() && !isMenuTier && hazeState != null

    val baseBlur = blurRadius ?: if (isMenuTier) 24.dp else 20.dp
    val resolvedBlur = (baseBlur * preset.blurMul).coerceAtLeast(0.dp)
    val baseRefH = (refractionHeight ?: if (isMenuTier) 0.dp else 6.dp).coerceIn(0.dp, 8.dp)
    val baseRefAmt = (refractionAmount ?: if (isMenuTier) 0.dp else 7.dp).coerceIn(0.dp, 10.dp)
    val resolvedRefractionH = (baseRefH * preset.refractionMul).coerceIn(0.dp, 8.dp)
    val resolvedRefractionAmt = (baseRefAmt * preset.refractionMul).coerceIn(0.dp, 10.dp)

    // Dual optical recipe:
    // Dark ("墨晶液态"): deep charcoal tint backing so icons stay crisp over pure white cards.
    // Light ("冰晶液态"): clear ice-white frost + soft shadow + cool hairline over pure white bg.
    val baseColor = glassColor ?: when {
        isMenuTier && dark -> Color(0xFF15171E)
        isMenuTier -> Color(0xFFFAF9F6)
        dark -> Color(0xFF14161D)
        else -> Color(0xFFF6F8FB)
    }

    val rawAlpha = when {
        !glassOn -> if (dark) 0.90f else 0.94f
        isMenuTier && hazeState != null -> (tintAlpha ?: if (dark) 0.76f else 0.84f) + preset.alphaOffset * 0.45f
        isMenuTier -> (tintAlpha ?: if (dark) 0.92f else 0.95f)
        hazeState != null -> (tintAlpha ?: if (dark) 0.62f else 0.68f) + preset.alphaOffset
        else -> (tintAlpha ?: if (dark) 0.86f else 0.90f)
    }
    val effectiveAlpha = when {
        isMenuTier -> rawAlpha.coerceIn(0.68f, 0.94f)
        !glassOn -> rawAlpha.coerceIn(0.84f, 0.96f)
        else -> rawAlpha.coerceIn(0.42f, 0.86f)
    }

    val hazeSpecularTint = if (dark) {
        Color.White.copy(alpha = if (isMenuTier) 0.03f else 0.05f)
    } else {
        Color.White.copy(alpha = if (isMenuTier) 0.14f else 0.22f)
    }

    val effectiveShadow = if (motion.mode == "lite") 0.dp else if (!dark) shadowElevation.coerceAtLeast(4.dp) else shadowElevation

    Box(
        propagateMinConstraints = true,
        modifier = modifier
            .then(
                if (effectiveShadow > 0.dp) {
                    Modifier.shadow(
                        elevation = effectiveShadow,
                        shape = shape,
                        ambientColor = Color.Black.copy(alpha = if (dark) 0.36f else 0.10f),
                        spotColor = Color.Black.copy(alpha = if (dark) 0.44f else 0.14f),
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
                rimIntensity = preset.rimMul * rimIntensity,
                drawMeniscusSheen = drawMeniscusSheen && glassOn,
                baseBorderColor = borderColor,
                enabled = true,
            ),
    ) {
        if (hazeState != null && glassOn && resolvedBlur > 0.dp) {
            Box(
                Modifier
                    .matchParentSize()
                    .then(
                        if (shaderActive && resolvedRefractionH > 0.dp && resolvedRefractionAmt > 0.dp) {
                            Modifier.kyantLiquidLensLayer(
                                shape = shape,
                                refractionHeight = resolvedRefractionH,
                                refractionAmount = resolvedRefractionAmt,
                                vibrancy = vibrancy,
                                enabled = true,
                            )
                        } else {
                            Modifier
                        },
                    ),
            ) {
                Box(
                    Modifier
                        .matchParentSize()
                        .hazeEffect(
                            state = hazeState,
                            style = HazeStyle(
                                backgroundColor = baseColor.copy(alpha = effectiveAlpha),
                                tint = HazeTint(hazeSpecularTint),
                                blurRadius = resolvedBlur,
                                // CRITICAL: noiseFactor = 0f eliminates ALL dirty grainy film noise!
                                noiseFactor = 0f,
                                fallbackTint = HazeTint(baseColor.copy(alpha = if (dark) 0.90f else 0.94f)),
                            ),
                        ),
                )
            }
        } else {
            Box(
                Modifier
                    .matchParentSize()
                    .background(baseColor.copy(alpha = effectiveAlpha), shape),
            )
        }

        // CRITICAL: propagateMinConstraints = false keeps icons inside circular buttons at their true crisp size (~44%)!
        Box(
            modifier = Modifier.padding(contentPadding),
            contentAlignment = contentAlignment,
            propagateMinConstraints = false,
            content = content,
        )
    }
}

/**
 * Reusable circular Liquid Glass icon button (top bars, back/more/close controls).
 * Enforces crisp ~44–48% icon proportion & unified elastic press + haptic feedback.
 */
@Composable
fun HeikaLiquidGlassIconButton(
    onClick: () -> Unit,
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    size: Dp = 40.dp,
    tintAlpha: Float? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val motion = LocalHeikaMotion.current
    val haptics = LocalHapticFeedback.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier
            .size(size)
            .heikaElasticPress(pressed, pressedScale = 0.90f)
            .clip(CircleShape)
            .clickable(
                interactionSource = interaction,
                indication = null,
                onClick = {
                    if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onClick()
                },
            ),
        tier = LiquidGlassTier.Navigation,
        shape = CircleShape,
        contentAlignment = Alignment.Center,
        tintAlpha = tintAlpha,
        blurRadius = 18.dp,
        refractionHeight = 5.dp,
        refractionAmount = 6.dp,
        rimWidth = 0.8.dp,
        shadowElevation = 4.dp,
        content = content,
    )
}

/**
 * Liquid Glass Toggle Switch (replaces native Switch on Settings / Chat Settings).
 * Resting glossy knob stretches into a translucent liquid droplet on press/drag.
 */
@Composable
fun HeikaLiquidSwitch(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val haptics = LocalHapticFeedback.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()

    val trackW = 50.dp
    val trackH = 28.dp
    val pad = 3.dp
    val knobH = trackH - pad * 2
    val knobW by animateDpAsState(
        targetValue = if (pressed && enabled) 28.dp else knobH,
        animationSpec = spring(dampingRatio = 0.60f, stiffness = 430f),
        label = "lswitch-kw",
    )
    val knobOffsetX by animateDpAsState(
        targetValue = if (checked) trackW - knobW - pad else pad,
        animationSpec = spring(dampingRatio = 0.62f, stiffness = 420f),
        label = "lswitch-ox",
    )
    val trackColor by animateColorAsState(
        targetValue = when {
            checked -> if (dark) HeikaPalette.Gold else Color(0xFFB6934C)
            else -> if (dark) Color(0xFF2B2E36) else Color(0xFFDCDDE2)
        }.copy(alpha = if (enabled) 1f else 0.45f),
        animationSpec = tween(180),
        label = "lswitch-track",
    )
    val knobBg = if (pressed) Color.White.copy(alpha = 0.86f) else Color.White

    Box(
        modifier = modifier
            .width(trackW)
            .height(trackH)
            .clip(RoundedCornerShape(999.dp))
            .background(trackColor)
            .kyantLiquidSpecularRim(
                shape = RoundedCornerShape(999.dp),
                dark = dark,
                rimWidth = 0.65.dp,
                rimIntensity = if (checked) 0.9f else 0.55f,
                drawMeniscusSheen = false,
                enabled = true,
            )
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = enabled,
                onClick = {
                    if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onCheckedChange(!checked)
                },
            ),
    ) {
        Box(
            modifier = Modifier
                .offset(x = knobOffsetX, y = pad)
                .width(knobW)
                .height(knobH)
                .shadow(2.dp, RoundedCornerShape(999.dp))
                .clip(RoundedCornerShape(999.dp))
                .background(knobBg)
                .kyantLiquidSpecularRim(
                    shape = RoundedCornerShape(999.dp),
                    dark = false,
                    rimWidth = 0.75.dp,
                    rimIntensity = if (pressed) 1.15f else 0.75f,
                    drawMeniscusSheen = true,
                    enabled = true,
                ),
        )
    }
}
