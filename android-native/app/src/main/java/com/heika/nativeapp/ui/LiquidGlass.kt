/*
 * HEIKA 3-Tier Liquid Glass Material Engine (Android Jetpack Compose Only).
 *
 * - Zero dirty film grain: explicitly sets HazeStyle(noiseFactor = 0f).
 * - Blur-FIRST optical pipeline: Gaussian blur (0–28dp slider) runs inside an inner Box,
 *   then visible convex edge lens refraction + subtle center magnification + RGB chromatic
 *   dispersion run on the outer AGSL wrapper.
 * - Apple iOS Native dual optical palette (zero muddy black-gold / brown-grey):
 *     Dark  ("冷银墨晶"): neutral cool translucent dark charcoal (#1C1C1E)
 *                        + crisp silver-white directional Fresnel rim
 *                        + high-contrast #FFFFFF / #0A84FF foreground.
 *     Light ("冰白透晶"): pure frosted ice-white (#F8F9FC) + subtle cool-grey hairline
 *                        + soft shadow + high-contrast #1C1C1E / #007AFF foreground.
 * - 4 quick presets + 6 live persisted customization sliders via LocalHeikaGlassConfig.
 *
 * AGSL SDF math adapted from Kyant0/AndroidLiquidGlass (Apache License 2.0).
 */
package com.heika.nativeapp.ui

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.runtime.LaunchedEffect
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

/** Apple iOS native system accent & neutral palette for Liquid Glass chrome. */
object HeikaAppleGlass {
    val DarkBlue = Color(0xFF0A84FF)
    val LightBlue = Color(0xFF007AFF)
    val DarkSurface = Color(0xFF1C1C1E)
    val DarkOrbSurface = Color(0xFF222327)
    val LightSurface = Color(0xFFF7F8FB)
    val LightOrbSurface = Color(0xFFFCFCFE)
    val InactiveGray = Color(0xFF8E8E93)
    val LightInk = Color(0xFF1C1C1E)
}

/** Unified 3-tier material classification for Android native glass surfaces. */
enum class LiquidGlassTier {
    /** Tier 1: Floating nav bar, top bar circular buttons, reading dock, chat bar, switches, cards. */
    Navigation,
    /** Tier 2: In-window overflow menus & long-press action bars (strong blur, high opacity, no refraction). */
    Menu,
}

/** Full user-customizable Liquid Glass parameters (persisted in DataStore). */
data class LiquidGlassConfig(
    val presetId: String = "clear",
    /** 0f..1.8f — edge convex lens UV bending amplitude. */
    val refractionStrength: Float = 1.0f,
    /** 0f..1.8f — edge RGB chromatic dispersion strength. */
    val dispersionStrength: Float = 0.65f,
    /** 0f..28f — background Gaussian blur radius in dp (lower = clearer refraction). */
    val blurRadiusDp: Float = 12f,
    /** 0.08f..0.88f — glass tint opacity backing. */
    val tintAlpha: Float = 0.34f,
    /** 0f..1.8f — directional Fresnel specular rim brightness. */
    val rimBrightness: Float = 1.05f,
    /** 0f..1.8f — Q-bounce jelly squish & stretch physics intensity. */
    val jellyStrength: Float = 1.0f,
    /** 0f..1.8f — water-droplet press-bloom radial splash intensity. */
    val pressBloomStrength: Float = 1.0f,
    val shadersEnabled: Boolean = true,
) {
    fun normalized(): LiquidGlassConfig = copy(
        refractionStrength = refractionStrength.coerceIn(0f, 1.8f),
        dispersionStrength = dispersionStrength.coerceIn(0f, 1.8f),
        blurRadiusDp = blurRadiusDp.coerceIn(0f, 28f),
        tintAlpha = tintAlpha.coerceIn(0.08f, 0.88f),
        rimBrightness = rimBrightness.coerceIn(0f, 1.8f),
        jellyStrength = jellyStrength.coerceIn(0f, 1.8f),
        pressBloomStrength = pressBloomStrength.coerceIn(0f, 1.8f),
    )
}

/** 4 presets for water-droplet press-bloom feedback in Settings -> 液态玻璃效果. */
enum class LiquidGlassPressPreset(
    val id: String,
    val label: String,
    val bloomStrength: Float,
) {
    Off("off", "关闭扩散", 0f),
    Soft("soft", "柔和微光", 0.55f),
    Crisp("crisp", "清脆水滴", 1.0f),
    Splash("splash", "澎湃扩散", 1.55f);

    companion object {
        fun matchingOrNull(strength: Float): LiquidGlassPressPreset? =
            entries.firstOrNull { kotlin.math.abs(it.bloomStrength - strength) < 0.06f }
    }
}

/** 4 quick one-tap presets in Android Settings -> 液态玻璃效果. */
enum class LiquidGlassPreset(
    val id: String,
    val label: String,
    val blurMul: Float,
    val alphaOffset: Float,
    val refractionMul: Float,
    val rimMul: Float,
    val shadersEnabled: Boolean,
    val defaultConfig: LiquidGlassConfig,
) {
    Clear(
        id = "clear",
        label = "清透液态",
        blurMul = 1.0f,
        alphaOffset = 0.0f,
        refractionMul = 1.0f,
        rimMul = 1.0f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "clear",
            refractionStrength = 1.0f,
            dispersionStrength = 0.18f,
            blurRadiusDp = 12f,
            tintAlpha = 0.34f,
            rimBrightness = 1.05f,
            jellyStrength = 1.0f,
            pressBloomStrength = 1.0f,
            shadersEnabled = true,
        ),
    ),
    Crystal(
        id = "crystal",
        label = "冰晶高透",
        blurMul = 0.55f,
        alphaOffset = -0.14f,
        refractionMul = 1.35f,
        rimMul = 1.30f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "crystal",
            refractionStrength = 1.32f,
            dispersionStrength = 0.35f,
            blurRadiusDp = 6f,
            tintAlpha = 0.22f,
            rimBrightness = 1.30f,
            jellyStrength = 1.15f,
            pressBloomStrength = 1.25f,
            shadersEnabled = true,
        ),
    ),
    Vivid(
        id = "vivid",
        label = "炫彩强折射",
        blurMul = 0.35f,
        alphaOffset = -0.18f,
        refractionMul = 1.70f,
        rimMul = 1.50f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "vivid",
            refractionStrength = 1.65f,
            dispersionStrength = 1.35f,
            blurRadiusDp = 4f,
            tintAlpha = 0.18f,
            rimBrightness = 1.50f,
            jellyStrength = 1.35f,
            pressBloomStrength = 1.50f,
            shadersEnabled = true,
        ),
    ),
    Lite(
        id = "lite",
        label = "轻量关闭",
        blurMul = 0f,
        alphaOffset = +0.42f,
        refractionMul = 0f,
        rimMul = 0.65f,
        shadersEnabled = false,
        defaultConfig = LiquidGlassConfig(
            presetId = "lite",
            refractionStrength = 0f,
            dispersionStrength = 0f,
            blurRadiusDp = 0f,
            tintAlpha = 0.82f,
            rimBrightness = 0.65f,
            jellyStrength = 0.70f,
            pressBloomStrength = 0.45f,
            shadersEnabled = false,
        ),
    );

    companion object {
        fun fromId(id: String?): LiquidGlassPreset = when (id) {
            "readable" -> Clear
            else -> entries.firstOrNull { it.id == id } ?: Clear
        }
    }
}

val LocalHeikaGlassPreset = staticCompositionLocalOf { LiquidGlassPreset.Clear }
val LocalHeikaGlassConfig = staticCompositionLocalOf { LiquidGlassPreset.Clear.defaultConfig }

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
 * Optical Liquid Glass AGSL shader:
 * - Subtle center lens magnification
 * - Pronounced smooth convex-lens edge UV bending
 * - Clean RGB chromatic dispersion along edge normal
 * - Zero film noise / zero harsh streaking
 */
private const val HEIKA_OPTICAL_LIQUID_GLASS_SHADER = """
uniform shader content;
uniform float2 size;
uniform float4 cornerRadii;
uniform float refractionHeight;
uniform float refractionAmount;
uniform float dispersionAmount;
uniform float lensZoom;
uniform float vibrancy;

$KYANT_ROUNDED_RECT_SDF

float2 safeCoord(float2 c, float2 bounds) {
    return clamp(c, float2(1.0), max(float2(1.0), bounds - float2(1.0)));
}

half4 main(float2 coord) {
    float2 halfSize = size * 0.5;
    float2 centeredCoord = coord - halfSize;
    float radius = radiusAt(centeredCoord, cornerRadii);

    // Subtle convex center lens magnification
    float2 zoomCoord = halfSize + centeredCoord * (1.0 - lensZoom);

    float sd = sdRoundedRect(centeredCoord, halfSize, radius);
    if (-sd >= refractionHeight) {
        half4 base = content.eval(safeCoord(zoomCoord, size));
        return half4(applyVibrancy(base.rgb, vibrancy), base.a);
    }

    float edgeDist = clamp(-sd, 0.0, refractionHeight);
    float t = 1.0 - (edgeDist / max(1.0, refractionHeight));
    // Smooth cubic curve so bending accelerates cleanly near the glass lip
    float smoothBand = t * t * (3.0 - 2.0 * t);
    float d = smoothBand * refractionAmount;

    float gradRadius = min(radius * 1.15, min(halfSize.x, halfSize.y));
    float2 rawGrad = gradSdRoundedRect(centeredCoord, halfSize, gradRadius);
    float rawLen = length(rawGrad);
    float2 grad = rawLen > 0.0001 ? (rawGrad / rawLen) : float2(0.0);

    float2 baseCoord = zoomCoord + d * grad;

    if (dispersionAmount > 0.15) {
        float disp = smoothBand * dispersionAmount;
        half r = content.eval(safeCoord(baseCoord + disp * grad, size)).r;
        half4 g = content.eval(safeCoord(baseCoord, size));
        half b = content.eval(safeCoord(baseCoord - disp * grad, size)).b;
        half3 rgb = applyVibrancy(half3(r, g.g, b), vibrancy);
        return half4(rgb, g.a);
    } else {
        half4 sampled = content.eval(safeCoord(baseCoord, size));
        return half4(applyVibrancy(sampled.rgb, vibrancy), sampled.a);
    }
}
"""

@Composable
fun rememberLiquidGlassShaderEnabled(): Boolean {
    val motion = LocalHeikaMotion.current
    val config = LocalHeikaGlassConfig.current
    return Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        motion.glass &&
        motion.mode != "lite" &&
        motion.mode != "reduce" &&
        config.shadersEnabled &&
        config.presetId != "lite"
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
    val shader: RuntimeShader = RuntimeShader(HEIKA_OPTICAL_LIQUID_GLASS_SHADER)
}

@Composable
fun Modifier.kyantLiquidLensLayer(
    shape: Shape,
    refractionHeight: Dp = 10.dp,
    refractionAmount: Dp = 14.dp,
    dispersionAmount: Dp = 2.6.dp,
    lensZoom: Float = 0.035f,
    vibrancy: Float = 1.16f,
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
        val refH = refractionHeight.toPx().coerceIn(3f, min(w, h) * 0.45f)
        val refAmt = refractionAmount.toPx().coerceIn(1f, 64f)
        val dispAmt = dispersionAmount.toPx().coerceIn(0f, 18f)
        val s = holder.shader
        s.setFloatUniform("size", w, h)
        s.setFloatUniform("cornerRadii", radii[0], radii[1], radii[2], radii[3])
        s.setFloatUniform("refractionHeight", refH)
        s.setFloatUniform("refractionAmount", -refAmt)
        s.setFloatUniform("dispersionAmount", dispAmt)
        s.setFloatUniform("lensZoom", lensZoom.coerceIn(0f, 0.14f))
        s.setFloatUniform("vibrancy", vibrancy)
        compositingStrategy = CompositingStrategy.Offscreen
        renderEffect = RenderEffect.createRuntimeShaderEffect(s, "content").asComposeRenderEffect()
    }
}

/**
 * Dual-mode directional Fresnel specular rim (0.5–1dp).
 * Crisp silver-white peak at top-left, gentle fade along sides, faint ambient glow at bottom.
 */
@Composable
fun Modifier.kyantLiquidSpecularRim(
    shape: Shape,
    dark: Boolean,
    rimWidth: Dp = 0.85.dp,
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
        val effectiveStroke = (rimWidth.toPx() * 2f).coerceIn(1f, 2.4f)
        val topPeak = ((if (dark) 0.44f else 0.86f) * rimIntensity).coerceIn(0f, 0.96f)
        val sideFade = ((if (dark) 0.08f else 0.16f) * rimIntensity).coerceIn(0f, 0.36f)
        val bottomAmbient = ((if (dark) 0.16f else 0.30f) * rimIntensity).coerceIn(0f, 0.55f)

        val directionalRimBrush = Brush.linearGradient(
            0.00f to Color.White.copy(alpha = topPeak),
            0.24f to Color.White.copy(alpha = topPeak * 0.72f),
            0.50f to Color.White.copy(alpha = sideFade),
            0.78f to Color.White.copy(alpha = sideFade * 0.9f),
            1.00f to Color.White.copy(alpha = bottomAmbient),
            start = Offset(0f, 0f),
            end = Offset(w * 0.92f, h),
        )

        val topEdgeSheen = Brush.verticalGradient(
            0.00f to Color.White.copy(alpha = (if (dark) 0.11f else 0.28f) * rimIntensity),
            0.38f to Color.White.copy(alpha = (if (dark) 0.02f else 0.07f) * rimIntensity),
            1.00f to Color.Transparent,
            startY = 0f,
            endY = h * 0.44f,
        )

        val hairlineColor = baseBorderColor?.copy(alpha = baseBorderColor.alpha.coerceAtMost(0.28f))
            ?: if (dark) Color.White.copy(alpha = 0.09f) else HeikaAppleGlass.LightInk.copy(alpha = 0.11f)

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
 * Unified elastic press + water-droplet bloom feedback modifier driven by user's
 * jellyStrength and pressBloomStrength sliders.
 */
fun Modifier.heikaElasticPress(
    pressed: Boolean,
    pressedScale: Float = 0.93f,
    enableGlow: Boolean = true,
): Modifier = composed {
    val config = LocalHeikaGlassConfig.current
    val dark = LocalHeikaDark.current
    val jelly = config.jellyStrength.coerceIn(0f, 1.8f)
    val bloomStrength = config.pressBloomStrength.coerceIn(0f, 1.8f)
    val effectiveScale = 1f - (1f - pressedScale) * (0.45f + 0.55f * jelly)
    val damping = (0.76f - 0.18f * jelly).coerceIn(0.42f, 0.85f)
    val scale by animateFloatAsState(
        targetValue = if (pressed) effectiveScale else 1f,
        animationSpec = spring(dampingRatio = damping, stiffness = 430f),
        label = "elastic-press-scale",
    )
    val bloomRadius = remember { Animatable(0f) }
    val bloomAlpha = remember { Animatable(0f) }
    LaunchedEffect(pressed) {
        if (pressed) {
            bloomRadius.snapTo(0.18f)
            bloomAlpha.snapTo(1f)
            bloomRadius.animateTo(1.12f, tween(280, easing = FastOutSlowInEasing))
        } else {
            bloomAlpha.animateTo(0f, tween(260))
            if (bloomAlpha.value <= 0.01f) bloomRadius.snapTo(0f)
        }
    }
    this
        .graphicsLayer {
            scaleX = scale
            scaleY = scale
        }
        .drawWithCache {
            onDrawWithContent {
                drawContent()
                val alphaVal = bloomAlpha.value
                if (enableGlow && bloomStrength > 0.01f && alphaVal > 0.01f) {
                    val maxR = kotlin.math.hypot(size.width.toDouble(), size.height.toDouble()).toFloat() * 0.58f
                    val r = (maxR * bloomRadius.value).coerceAtLeast(4f)
                    val c = Offset(size.width * 0.5f, size.height * 0.5f)
                    val peak = (0.28f * bloomStrength * alphaVal).coerceIn(0f, 0.58f)
                    val ring = (0.42f * bloomStrength * alphaVal).coerceIn(0f, 0.72f)
                    val tint = if (dark) Color.White else Color(0xFF007AFF)
                    drawCircle(
                        brush = Brush.radialGradient(
                            0.0f to tint.copy(alpha = peak * 0.72f),
                            0.48f to tint.copy(alpha = peak * 0.45f),
                            0.78f to tint.copy(alpha = ring),
                            0.94f to tint.copy(alpha = ring * 0.35f),
                            1.0f to Color.Transparent,
                            center = c,
                            radius = r,
                        ),
                        radius = r,
                        center = c,
                    )
                }
            }
        }
}

/**
 * Unified 3-Tier Liquid Glass Container (noise-free, Apple palette, full optical slider support).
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
    dispersionAmount: Dp? = null,
    vibrancy: Float = 1.16f,
    rimWidth: Dp = 0.85.dp,
    rimIntensity: Float = 1f,
    drawMeniscusSheen: Boolean = true,
    shadowElevation: Dp = 7.dp,
    borderColor: Color? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val config = LocalHeikaGlassConfig.current
    val isMenuTier = tier == LiquidGlassTier.Menu
    val glassOn = motion.glass && motion.mode != "lite" && config.shadersEnabled && config.presetId != "lite"
    val shaderActive = rememberLiquidGlassShaderEnabled() && !isMenuTier && hazeState != null

    val resolvedBlur = when {
        !glassOn -> 0.dp
        isMenuTier -> blurRadius ?: config.blurRadiusDp.coerceAtLeast(22f).dp
        else -> {
            val base = blurRadius?.value ?: config.blurRadiusDp
            // When user lowers global blur slider, honor it directly across all controls
            val scale = if (blurRadius != null) (config.blurRadiusDp / 12f).coerceIn(0f, 2.4f) else 1f
            (base * scale).coerceIn(0f, 28f).dp
        }
    }

    val resolvedRefractionH = if (isMenuTier || !glassOn) 0.dp else {
        val baseH = refractionHeight?.value ?: 10f
        (baseH * (0.4f + 0.6f * config.refractionStrength)).coerceIn(0f, 22f).dp
    }
    val resolvedRefractionAmt = if (isMenuTier || !glassOn) 0.dp else {
        val baseA = refractionAmount?.value ?: 14f
        (baseA * config.refractionStrength).coerceIn(0f, 36f).dp
    }
    val resolvedDispersionAmt = if (isMenuTier || !glassOn) 0.dp else {
        val baseD = dispersionAmount?.value ?: 2.8f
        (baseD * config.dispersionStrength).coerceIn(0f, 10f).dp
    }
    val resolvedZoom = if (isMenuTier || !glassOn) 0f else (0.032f * config.refractionStrength).coerceIn(0f, 0.09f)

    // Apple native cool neutral glass tint
    val baseColor = glassColor ?: when {
        isMenuTier && dark -> Color(0xFF1C1C1E)
        isMenuTier -> Color(0xFFFBFBFD)
        dark -> HeikaAppleGlass.DarkSurface
        else -> HeikaAppleGlass.LightSurface
    }

    val rawAlpha = when {
        !glassOn -> if (dark) 0.88f else 0.94f
        isMenuTier && hazeState != null -> (tintAlpha ?: if (dark) 0.78f else 0.86f)
        isMenuTier -> (tintAlpha ?: if (dark) 0.92f else 0.96f)
        hazeState != null -> {
            val baseA = tintAlpha ?: config.tintAlpha
            val delta = config.tintAlpha - 0.34f
            (if (tintAlpha != null) baseA + delta * 0.75f else config.tintAlpha)
        }
        else -> (tintAlpha ?: if (dark) 0.84f else 0.90f)
    }
    val effectiveAlpha = when {
        isMenuTier -> rawAlpha.coerceIn(0.66f, 0.94f)
        !glassOn -> rawAlpha.coerceIn(0.82f, 0.96f)
        else -> rawAlpha.coerceIn(0.08f, 0.88f)
    }

    val hazeSpecularTint = if (dark) {
        Color.White.copy(alpha = if (isMenuTier) 0.03f else 0.06f)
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
                        ambientColor = Color.Black.copy(alpha = if (dark) 0.38f else 0.10f),
                        spotColor = Color.Black.copy(alpha = if (dark) 0.46f else 0.14f),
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
                rimIntensity = config.rimBrightness * rimIntensity,
                drawMeniscusSheen = drawMeniscusSheen && glassOn,
                baseBorderColor = borderColor,
                enabled = true,
            ),
    ) {
        if (hazeState != null && glassOn) {
            Box(
                Modifier
                    .matchParentSize()
                    .then(
                        if (shaderActive && resolvedRefractionH > 0.dp && resolvedRefractionAmt > 0.dp) {
                            Modifier.kyantLiquidLensLayer(
                                shape = shape,
                                refractionHeight = resolvedRefractionH,
                                refractionAmount = resolvedRefractionAmt,
                                dispersionAmount = resolvedDispersionAmt,
                                lensZoom = resolvedZoom,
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
                                blurRadius = resolvedBlur.coerceAtLeast(0.5.dp),
                                noiseFactor = 0f,
                                fallbackTint = HazeTint(baseColor.copy(alpha = if (dark) 0.88f else 0.94f)),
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

        // CRITICAL: propagateMinConstraints = false keeps icons inside circular buttons crisp (~44%)!
        Box(
            modifier = Modifier.padding(contentPadding),
            contentAlignment = contentAlignment,
            propagateMinConstraints = false,
            content = content,
        )
    }
}

/**
 * Reusable circular Liquid Glass icon button (top bars, back/more/close/background buttons).
 * Set [glassEnabled] = false to smoothly degrade to a clean flat button (e.g. when top bar is scrolled).
 */
@Composable
fun HeikaLiquidGlassIconButton(
    onClick: () -> Unit,
    hazeState: HazeState?,
    modifier: Modifier = Modifier,
    size: Dp = 40.dp,
    tintAlpha: Float? = null,
    glassEnabled: Boolean = true,
    content: @Composable BoxScope.() -> Unit,
) {
    val motion = LocalHeikaMotion.current
    val haptics = LocalHapticFeedback.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    if (!glassEnabled) {
        Box(
            modifier = modifier
                .size(size)
                .heikaElasticPress(pressed, pressedScale = 0.89f)
                .clip(CircleShape)
                .clickable(
                    interactionSource = interaction,
                    indication = null,
                    onClick = {
                        if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onClick()
                    },
                ),
            contentAlignment = Alignment.Center,
            content = content,
        )
        return
    }
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier
            .size(size)
            .heikaElasticPress(pressed, pressedScale = 0.89f)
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
        refractionHeight = 9.dp,
        refractionAmount = 12.dp,
        dispersionAmount = 2.4.dp,
        rimWidth = 0.85.dp,
        shadowElevation = 5.dp,
        content = content,
    )
}

/**
 * Apple-styled Liquid Glass Toggle Switch (Settings / Chat Settings).
 * Translucent stretched droplet knob reveals the vibrant Apple blue/gray track underneath.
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
    val jelly = LocalHeikaGlassConfig.current.jellyStrength.coerceIn(0f, 1.8f)
    val haptics = LocalHapticFeedback.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()

    val trackW = 50.dp
    val trackH = 28.dp
    val pad = 3.dp
    val knobH = trackH - pad * 2
    val stretchedW = (knobH.value + 7f * (0.4f + 0.6f * jelly)).dp
    val damping = (0.72f - 0.16f * jelly).coerceIn(0.42f, 0.82f)
    val knobW by animateDpAsState(
        targetValue = if (pressed && enabled) stretchedW else knobH,
        animationSpec = spring(dampingRatio = damping, stiffness = 430f),
        label = "lswitch-kw",
    )
    val knobOffsetX by animateDpAsState(
        targetValue = if (checked) trackW - knobW - pad else pad,
        animationSpec = spring(dampingRatio = damping, stiffness = 420f),
        label = "lswitch-ox",
    )
    val trackColor by animateColorAsState(
        targetValue = when {
            checked -> if (dark) HeikaAppleGlass.DarkBlue else HeikaAppleGlass.LightBlue
            else -> if (dark) Color(0xFF39393D) else Color(0xFFE5E5EA)
        }.copy(alpha = if (enabled) 1f else 0.45f),
        animationSpec = tween(180),
        label = "lswitch-track",
    )
    val knobBg = if (pressed) Color.White.copy(alpha = 0.72f) else Color.White

    Box(
        modifier = modifier
            .width(trackW)
            .height(trackH)
            .clip(RoundedCornerShape(999.dp))
            .background(trackColor)
            .kyantLiquidSpecularRim(
                shape = RoundedCornerShape(999.dp),
                dark = dark,
                rimWidth = 0.7.dp,
                rimIntensity = if (checked) 0.95f else 0.55f,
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
                .shadow(2.5.dp, RoundedCornerShape(999.dp))
                .clip(RoundedCornerShape(999.dp))
                .background(knobBg)
                .kyantLiquidSpecularRim(
                    shape = RoundedCornerShape(999.dp),
                    dark = false,
                    rimWidth = 0.8.dp,
                    rimIntensity = if (pressed) 1.3f else 0.8f,
                    drawMeniscusSheen = true,
                    enabled = true,
                ),
        )
    }
}
