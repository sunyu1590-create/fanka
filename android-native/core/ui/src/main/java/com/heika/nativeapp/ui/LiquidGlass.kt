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
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.TransformOrigin
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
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
import androidx.compose.ui.zIndex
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
    val presetId: String = "vision",
    /** 0f..1.8f — edge convex lens UV bending amplitude. */
    val refractionStrength: Float = 1.35f,
    /** 0f..1.8f — edge RGB chromatic dispersion strength. */
    val dispersionStrength: Float = 0.65f,
    /** 0f..56f — background Gaussian blur radius in dp (top-priority full-backdrop blur). */
    val blurRadiusDp: Float = 26f,
    /** 0.06f..0.88f — glass tint opacity backing (low alpha preserves crystal-clear translucency). */
    val tintAlpha: Float = 0.18f,
    /** 0f..1.8f — directional Fresnel specular rim brightness. */
    val rimBrightness: Float = 1.25f,
    /** 0f..1.8f — Q-bounce jelly squish & stretch physics intensity. */
    val jellyStrength: Float = 1.0f,
    /** 0f..1.8f — water-droplet press-bloom radial splash intensity. */
    val pressBloomStrength: Float = 1.0f,
    val shadersEnabled: Boolean = true,
) {
    fun normalized(): LiquidGlassConfig = copy(
        refractionStrength = refractionStrength.coerceIn(0f, 1.8f),
        dispersionStrength = dispersionStrength.coerceIn(0f, 1.8f),
        blurRadiusDp = blurRadiusDp.coerceIn(0f, 56f),
        tintAlpha = tintAlpha.coerceIn(0.06f, 0.88f),
        rimBrightness = rimBrightness.coerceIn(0f, 1.8f),
        jellyStrength = jellyStrength.coerceIn(0f, 1.8f),
        pressBloomStrength = pressBloomStrength.coerceIn(0f, 1.8f),
    )
}

/** 4 presets for Apple-style press inflation feedback in Settings -> 液态玻璃效果. */
enum class LiquidGlassPressPreset(
    val id: String,
    val label: String,
    val bloomStrength: Float,
) {
    Off("off", "关闭膨大", 0f),
    Soft("soft", "轻盈微弹", 0.55f),
    Crisp("crisp", "Apple 标准", 1.0f),
    Splash("splash", "强力果冻", 1.55f);

    companion object {
        fun matchingOrNull(strength: Float): LiquidGlassPressPreset? =
            entries.firstOrNull { kotlin.math.abs(it.bloomStrength - strength) < 0.06f }
    }
}

/** 8 refined optical presets in Android Settings -> 液态玻璃效果 (2×4 balanced grid). */
enum class LiquidGlassPreset(
    val id: String,
    val label: String,
    val subtitle: String,
    val blurMul: Float,
    val alphaOffset: Float,
    val refractionMul: Float,
    val rimMul: Float,
    val shadersEnabled: Boolean,
    val defaultConfig: LiquidGlassConfig,
) {
    /** Beta 2.3 Vision：默认推荐方案，最高优先级模糊串联清透边缘折射与晶莹高光。 */
    Vision(
        id = "vision",
        label = "2.3 Vision",
        subtitle = "默认均衡折射",
        blurMul = 0.85f,
        alphaOffset = -0.10f,
        refractionMul = 1.38f,
        rimMul = 1.32f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "vision",
            refractionStrength = 1.35f,
            dispersionStrength = 0.42f,
            blurRadiusDp = 26f,
            tintAlpha = 0.18f,
            rimBrightness = 1.28f,
            jellyStrength = 1.2f,
            pressBloomStrength = 1.25f,
            shadersEnabled = true,
        ),
    ),
    Clear(
        id = "clear",
        label = "清透液态",
        subtitle = "通透高可读",
        blurMul = 1.0f,
        alphaOffset = 0.0f,
        refractionMul = 1.15f,
        rimMul = 1.18f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "clear",
            refractionStrength = 1.12f,
            dispersionStrength = 0.24f,
            blurRadiusDp = 28f,
            tintAlpha = 0.22f,
            rimBrightness = 1.18f,
            jellyStrength = 1.0f,
            pressBloomStrength = 1.0f,
            shadersEnabled = true,
        ),
    ),
    Crystal(
        id = "crystal",
        label = "冰晶高透",
        subtitle = "极透冷白高光",
        blurMul = 0.80f,
        alphaOffset = -0.14f,
        refractionMul = 1.42f,
        rimMul = 1.38f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "crystal",
            refractionStrength = 1.38f,
            dispersionStrength = 0.45f,
            blurRadiusDp = 24f,
            tintAlpha = 0.14f,
            rimBrightness = 1.36f,
            jellyStrength = 1.15f,
            pressBloomStrength = 1.25f,
            shadersEnabled = true,
        ),
    ),
    Amber(
        id = "amber",
        label = "黑卡流金",
        subtitle = "暖金奢感镜面",
        blurMul = 0.90f,
        alphaOffset = -0.06f,
        refractionMul = 1.30f,
        rimMul = 1.36f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "amber",
            refractionStrength = 1.28f,
            dispersionStrength = 0.55f,
            blurRadiusDp = 27f,
            tintAlpha = 0.20f,
            rimBrightness = 1.34f,
            jellyStrength = 1.10f,
            pressBloomStrength = 1.20f,
            shadersEnabled = true,
        ),
    ),
    Aurora(
        id = "aurora",
        label = "极光棱镜",
        subtitle = "强色散幻彩",
        blurMul = 0.72f,
        alphaOffset = -0.18f,
        refractionMul = 1.72f,
        rimMul = 1.52f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "aurora",
            refractionStrength = 1.65f,
            dispersionStrength = 1.35f,
            blurRadiusDp = 22f,
            tintAlpha = 0.10f,
            rimBrightness = 1.52f,
            jellyStrength = 1.35f,
            pressBloomStrength = 1.50f,
            shadersEnabled = true,
        ),
    ),
    Obsidian(
        id = "obsidian",
        label = "墨曜深邃",
        subtitle = "OLED 护眼暗透",
        blurMul = 1.10f,
        alphaOffset = +0.10f,
        refractionMul = 1.05f,
        rimMul = 1.08f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "obsidian",
            refractionStrength = 0.98f,
            dispersionStrength = 0.18f,
            blurRadiusDp = 32f,
            tintAlpha = 0.34f,
            rimBrightness = 1.05f,
            jellyStrength = 0.90f,
            pressBloomStrength = 0.95f,
            shadersEnabled = true,
        ),
    ),
    Frosted(
        id = "frosted",
        label = "雾面柔光",
        subtitle = "柔和磨砂质感",
        blurMul = 1.28f,
        alphaOffset = +0.06f,
        refractionMul = 0.85f,
        rimMul = 0.96f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "frosted",
            refractionStrength = 0.82f,
            dispersionStrength = 0.12f,
            blurRadiusDp = 38f,
            tintAlpha = 0.30f,
            rimBrightness = 0.94f,
            jellyStrength = 0.80f,
            pressBloomStrength = 0.85f,
            shadersEnabled = true,
        ),
    ),
    Lite(
        id = "lite",
        label = "轻量关闭",
        subtitle = "省电极致流畅",
        blurMul = 0.75f,
        alphaOffset = +0.34f,
        refractionMul = 0f,
        rimMul = 0.65f,
        shadersEnabled = false,
        defaultConfig = LiquidGlassConfig(
            presetId = "lite",
            refractionStrength = 0f,
            dispersionStrength = 0f,
            blurRadiusDp = 22f,
            tintAlpha = 0.72f,
            rimBrightness = 0.65f,
            jellyStrength = 0f,
            pressBloomStrength = 0f,
            shadersEnabled = false,
        ),
    );

    companion object {
        fun fromId(id: String?): LiquidGlassPreset = when (id) {
            "readable" -> Clear
            "vivid" -> Aurora
            else -> entries.firstOrNull { it.id == id } ?: Vision
        }
    }
}

val LocalHeikaGlassPreset = staticCompositionLocalOf { LiquidGlassPreset.Vision }
val LocalHeikaGlassConfig = staticCompositionLocalOf { LiquidGlassPreset.Vision.defaultConfig }

@Composable
fun rememberHeikaLiquidGlassEnabled(): Boolean {
    val motion = LocalHeikaMotion.current
    val config = LocalHeikaGlassConfig.current
    return motion.glass && !motion.turboPerformance && motion.mode != "reduce" && config.shadersEnabled && config.presetId != "lite"
}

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
        !motion.turboPerformance &&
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
    private var cachedEffect: androidx.compose.ui.graphics.RenderEffect? = null
    private var lastW = -1f
    private var lastH = -1f
    private var lastR0 = -1f
    private var lastR1 = -1f
    private var lastR2 = -1f
    private var lastR3 = -1f
    private var lastRefH = -1f
    private var lastRefAmt = -1f
    private var lastDispAmt = -1f
    private var lastZoom = -1f
    private var lastVibrancy = -1f

    fun getOrUpdate(
        w: Float,
        h: Float,
        radii: FloatArray,
        refH: Float,
        refAmt: Float,
        dispAmt: Float,
        zoom: Float,
        vibrancy: Float,
    ): androidx.compose.ui.graphics.RenderEffect {
        val current = cachedEffect
        if (current != null &&
            lastW == w && lastH == h &&
            lastR0 == radii[0] && lastR1 == radii[1] && lastR2 == radii[2] && lastR3 == radii[3] &&
            lastRefH == refH && lastRefAmt == refAmt && lastDispAmt == dispAmt &&
            lastZoom == zoom && lastVibrancy == vibrancy
        ) {
            return current
        }
        shader.setFloatUniform("size", w, h)
        shader.setFloatUniform("cornerRadii", radii[0], radii[1], radii[2], radii[3])
        shader.setFloatUniform("refractionHeight", refH)
        shader.setFloatUniform("refractionAmount", -refAmt)
        shader.setFloatUniform("dispersionAmount", dispAmt)
        shader.setFloatUniform("lensZoom", zoom)
        shader.setFloatUniform("vibrancy", vibrancy)
        lastW = w; lastH = h
        lastR0 = radii[0]; lastR1 = radii[1]; lastR2 = radii[2]; lastR3 = radii[3]
        lastRefH = refH; lastRefAmt = refAmt; lastDispAmt = dispAmt
        lastZoom = zoom; lastVibrancy = vibrancy
        val created = RenderEffect.createRuntimeShaderEffect(shader, "content").asComposeRenderEffect()
        cachedEffect = created
        return created
    }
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
        if (!w.isFinite() || !h.isFinite() || w <= 8f || h <= 8f) return@graphicsLayer
        val maxRefH = min(w, h) * 0.45f
        if (!maxRefH.isFinite() || maxRefH <= 3f) return@graphicsLayer
        val radii = resolveCornerRadiiPx(shape, size, layoutDirection, this)
        val refH = refractionHeight.toPx().coerceIn(3f, maxRefH)
        val refAmt = refractionAmount.toPx().coerceIn(1f, 64f)
        val dispAmt = dispersionAmount.toPx().coerceIn(0f, 18f)
        val zoom = lensZoom.coerceIn(0f, 0.14f)
        compositingStrategy = CompositingStrategy.Offscreen
        renderEffect = holder.getOrUpdate(w, h, radii, refH, refAmt, dispAmt, zoom, vibrancy)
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
        val topPeak = ((if (dark) 0.58f else 0.90f) * rimIntensity).coerceIn(0f, 0.98f)
        val sideFade = ((if (dark) 0.11f else 0.18f) * rimIntensity).coerceIn(0f, 0.40f)
        val bottomAmbient = ((if (dark) 0.22f else 0.34f) * rimIntensity).coerceIn(0f, 0.60f)

        val directionalRimBrush = Brush.linearGradient(
            0.00f to Color.White.copy(alpha = topPeak),
            0.24f to Color.White.copy(alpha = topPeak * 0.74f),
            0.50f to Color.White.copy(alpha = sideFade),
            0.78f to Color.White.copy(alpha = sideFade * 0.92f),
            1.00f to Color.White.copy(alpha = bottomAmbient),
            start = Offset(0f, 0f),
            end = Offset(w * 0.92f, h),
        )

        val topEdgeSheen = Brush.verticalGradient(
            0.00f to Color.White.copy(alpha = (if (dark) 0.17f else 0.32f) * rimIntensity),
            0.36f to Color.White.copy(alpha = (if (dark) 0.04f else 0.09f) * rimIntensity),
            1.00f to Color.Transparent,
            startY = 0f,
            endY = h * 0.46f,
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
 * Apple-style Liquid Glass press inflation modifier driven by user's
 * jellyStrength and pressBloomStrength sliders (expands smoothly on press, springs back on release).
 */
fun Modifier.heikaElasticPress(
    pressed: Boolean,
    pressedScale: Float = 0.93f,
    enableGlow: Boolean = true,
    inflateOnPress: Boolean = true,
    glowShape: Shape = RoundedCornerShape(999.dp),
    inflateAmount: Float = 0.105f,
): Modifier = composed {
    val config = LocalHeikaGlassConfig.current
    val motion = LocalHeikaMotion.current
    val dark = LocalHeikaDark.current
    if (motion.turboPerformance || motion.mode == "reduce") return@composed this
    val jelly = config.jellyStrength.coerceIn(0f, 1.8f)
    val bloomStrength = config.pressBloomStrength.coerceIn(0f, 1.8f)
    val targetScale = if (inflateOnPress && bloomStrength > 0.01f) {
        (1f + inflateAmount * (0.32f + 0.68f * bloomStrength) * (0.70f + 0.30f * jelly)).coerceIn(1f, 1.26f)
    } else if (inflateOnPress) {
        1f
    } else {
        1f - (1f - pressedScale) * (0.45f + 0.55f * jelly)
    }
    val damping = (0.76f - 0.14f * jelly).coerceIn(0.50f, 0.86f)
    val scale by animateFloatAsState(
        targetValue = if (pressed) targetScale else 1f,
        animationSpec = spring(dampingRatio = damping, stiffness = 440f),
        label = "elastic-press-scale",
    )
    val sheenAlpha by animateFloatAsState(
        targetValue = if (pressed && enableGlow && bloomStrength > 0.01f) {
            (0.13f * bloomStrength).coerceIn(0f, 0.20f)
        } else 0f,
        animationSpec = tween(130),
        label = "elastic-press-sheen",
    )
    this
        .zIndex(if (pressed && inflateOnPress) 1f else 0f)
        .graphicsLayer {
            scaleX = scale
            scaleY = scale
        }
        .drawWithCache {
            val outline = glowShape.createOutline(size, layoutDirection, this)
            val sheenBrush = androidx.compose.ui.graphics.Brush.verticalGradient(
                0.0f to (if (dark) Color.White else Color(0xFFF5F5F7)).copy(alpha = sheenAlpha * 1.15f),
                0.42f to (if (dark) Color.White else Color(0xFFF5F5F7)).copy(alpha = sheenAlpha * 0.25f),
                1.0f to Color.Transparent,
            )
            onDrawWithContent {
                if (sheenAlpha > 0.004f) {
                    drawOutline(outline, brush = sheenBrush)
                }
                drawContent()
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
    clipContent: Boolean = true,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val config = LocalHeikaGlassConfig.current
    val isMenuTier = tier == LiquidGlassTier.Menu
    val glassOn = motion.glass && !motion.turboPerformance && motion.mode != "reduce" && config.shadersEnabled && config.presetId != "lite"
    val blurOnlyMode = !glassOn && motion.glass && hazeState != null
    val shaderActive = rememberLiquidGlassShaderEnabled() && !isMenuTier && hazeState != null && glassOn

    // 液态模糊完全尊重用户滑块（拉到 0dp 时彻底关闭模糊，不再叠固定保底模糊层）
    val userBlur = config.blurRadiusDp.coerceIn(0f, 56f)
    val resolvedBlur = when {
        userBlur <= 0.5f -> 0.dp
        glassOn && isMenuTier -> {
            val base = blurRadius?.value ?: userBlur
            val scale = if (blurRadius != null) (userBlur / 26f).coerceIn(0f, 1.8f) else 1f
            (base * scale).coerceIn(0f, 56f).dp
        }
        glassOn -> {
            val base = blurRadius?.value ?: userBlur
            val scale = if (blurRadius != null) (userBlur / 26f).coerceIn(0f, 1.8f) else 1f
            (base * scale).coerceIn(0f, 56f).dp
        }
        blurOnlyMode -> userBlur.coerceIn(0f, 56f).dp
        else -> 0.dp
    }
    val effectiveBlurEnabled = resolvedBlur > 0.5.dp

    val resolvedRefractionH = if (isMenuTier || !glassOn) 0.dp else {
        val baseH = refractionHeight?.value ?: 11f
        (baseH * (0.45f + 0.60f * config.refractionStrength)).coerceIn(0f, 24f).dp
    }
    val resolvedRefractionAmt = if (isMenuTier || !glassOn) 0.dp else {
        val baseA = refractionAmount?.value ?: 15f
        (baseA * config.refractionStrength).coerceIn(0f, 38f).dp
    }
    val resolvedDispersionAmt = if (isMenuTier || !glassOn) 0.dp else {
        val baseD = dispersionAmount?.value ?: 3.0f
        (baseD * config.dispersionStrength).coerceIn(0f, 11f).dp
    }
    val resolvedZoom = if (isMenuTier || !glassOn) 0f else (0.036f * config.refractionStrength).coerceIn(0f, 0.095f)
    val resolvedVibrancy = if (dark) (vibrancy * 1.10f).coerceIn(1.16f, 1.36f) else (vibrancy * 1.04f).coerceIn(1.08f, 1.26f)

    // Apple native cool neutral glass tint
    val baseColor = glassColor ?: when {
        isMenuTier && dark -> Color(0xFF1C1C1E)
        isMenuTier -> Color(0xFFFBFBFD)
        dark -> HeikaAppleGlass.DarkSurface
        else -> HeikaAppleGlass.LightSurface
    }

    val rawAlpha = when {
        !glassOn && blurOnlyMode -> (tintAlpha ?: if (dark) 0.62f else 0.74f)
        !glassOn -> (tintAlpha ?: if (dark) 0.88f else 0.94f)
        isMenuTier && hazeState != null -> (tintAlpha ?: if (dark) 0.72f else 0.84f)
        isMenuTier -> (tintAlpha ?: if (dark) 0.90f else 0.96f)
        hazeState != null -> {
            // 完全尊重用户液态玻璃透明度滑块，取消高下限锁死，确保滑块拉低与 0 模糊时呈现真正通透无雾的玻璃质感
            if (tintAlpha != null) {
                (tintAlpha * 0.40f + config.tintAlpha * 0.60f)
            } else {
                config.tintAlpha
            }
        }
        else -> (tintAlpha ?: if (dark) 0.76f else 0.86f)
    }
    val effectiveAlpha = when {
        isMenuTier -> rawAlpha.coerceIn(0.42f, 0.92f)
        hazeState == null -> rawAlpha.coerceIn(if (dark) 0.64f else 0.78f, 0.94f)
        !glassOn && blurOnlyMode -> rawAlpha.coerceIn(0.20f, 0.88f)
        !glassOn -> rawAlpha.coerceIn(0.38f, 0.96f)
        else -> rawAlpha.coerceIn(0.02f, if (dark) 0.68f else 0.78f)
    }

    // 通透系数：模糊为 0 或用户调低底色浓度时，同步衰减白雾与渐变，避免“雾蒙蒙”的灰白底膜
    val blurFactor = (resolvedBlur.value / 22f).coerceIn(0f, 1f)
    val clarityScale = ((effectiveAlpha / 0.32f).coerceIn(0f, 1f) * 0.55f + blurFactor * 0.45f).coerceIn(0f, 1f)

    // 轻盈冷白镜面提亮层：随通透度动态缩放，低模糊/低浓度下趋近纯透明
    val hazeSpecularTint = if (dark) {
        Color(0xFFEAF3FF).copy(alpha = (if (isMenuTier) 0.045f else 0.065f) * clarityScale)
    } else {
        Color.White.copy(alpha = (if (isMenuTier) 0.14f else 0.18f) * clarityScale)
    }

    val glassSurfaceMod = Modifier
        .clip(shape)
        .kyantLiquidSpecularRim(
            shape = shape,
            dark = dark,
            rimWidth = rimWidth,
            rimIntensity = config.rimBrightness * rimIntensity,
            drawMeniscusSheen = drawMeniscusSheen && glassOn && clarityScale > 0.12f,
            baseBorderColor = borderColor ?: if (!dark) Color.Black.copy(alpha = 0.22f) else null,
            enabled = true,
        )

    Box(
        propagateMinConstraints = true,
        modifier = if (clipContent) modifier.then(glassSurfaceMod) else modifier,
    ) {
        if (hazeState != null && (glassOn || blurOnlyMode)) {
            // 仅在开启模糊或菜单层时保留极轻垫色；0 模糊通透模式下不额外叠灰白垫底
            val guardAlpha = when {
                isMenuTier -> (effectiveAlpha * 0.62f).coerceAtLeast(if (dark) 0.42f else 0.56f)
                !effectiveBlurEnabled -> 0f
                else -> (effectiveAlpha * 0.24f * blurFactor).coerceIn(0f, if (dark) 0.12f else 0.18f)
            }
            Box(
                Modifier
                    .matchParentSize()
                    .then(if (clipContent) Modifier else glassSurfaceMod)
                    .then(if (guardAlpha > 0.002f) Modifier.background(baseColor.copy(alpha = guardAlpha)) else Modifier)
                    .hazeEffect(
                        state = hazeState,
                        style = HazeStyle(
                            backgroundColor = if (effectiveBlurEnabled) baseColor else Color.Transparent,
                            tints = buildList {
                                if (effectiveAlpha > 0.005f) add(HazeTint(baseColor.copy(alpha = effectiveAlpha)))
                                if (hazeSpecularTint.alpha > 0.004f) add(HazeTint(hazeSpecularTint))
                            },
                            blurRadius = resolvedBlur,
                            noiseFactor = 0f,
                            fallbackTint = HazeTint(baseColor.copy(alpha = effectiveAlpha.coerceIn(0.06f, 0.72f))),
                        ),
                    ) {
                        blurEnabled = effectiveBlurEnabled
                    },
            )
            // 柔和内高光渐变随通透度衰减，避免低浓度下出现白雾
            if (drawMeniscusSheen && glassOn && clarityScale > 0.15f) {
                Box(
                    Modifier
                        .matchParentSize()
                        .background(
                            Brush.verticalGradient(
                                0.0f to (if (dark) Color.White.copy(alpha = 0.065f * clarityScale) else Color.White.copy(alpha = 0.18f * clarityScale)),
                                0.45f to Color.Transparent,
                                1.0f to (if (dark) Color.Black.copy(alpha = 0.055f * clarityScale) else Color.Black.copy(alpha = 0.02f * clarityScale)),
                            ),
                            shape,
                        ),
                )
            }
        } else {
            Box(
                Modifier
                    .matchParentSize()
                    .then(if (clipContent) Modifier else glassSurfaceMod)
                    .background(
                        Brush.verticalGradient(
                            0.0f to baseColor.copy(alpha = (effectiveAlpha + 0.06f).coerceAtMost(0.95f)),
                            1.0f to baseColor.copy(alpha = effectiveAlpha),
                        ),
                        shape,
                    ),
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
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier
            .size(size)
            .heikaElasticPress(pressed, pressedScale = 0.89f, glowShape = CircleShape, inflateAmount = 0.14f)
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
    val glassConfig = LocalHeikaGlassConfig.current
    val reduced = rememberMotionReduced()
    val jelly = if (reduced) 0f else glassConfig.jellyStrength.coerceIn(0f, 1.8f)
    val bloom = if (reduced) 0f else glassConfig.pressBloomStrength.coerceIn(0f, 1.8f)
    val haptics = LocalHapticFeedback.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()

    val trackW = 50.dp
    val trackH = 28.dp
    val pad = 3.dp
    val knobH = trackH - pad * 2
    // 舒展丝滑的苹果式开关阻尼：起步稍缓、整体时长 +0.25s，回弹仅微幅克制保持视觉舒适
    val speedScale = HeikaMotion.speedScale(motion.speed)
    val switchEasing = CubicBezierEasing(0.32f, 0.08f, 0.24f, 1f)
    val flightStretch = remember { Animatable(0f) }
    var lastChecked by remember { mutableStateOf(checked) }
    LaunchedEffect(checked, reduced) {
        if (checked != lastChecked) {
            lastChecked = checked
            if (!reduced) {
                flightStretch.snapTo(1f)
                flightStretch.animateTo(
                    targetValue = 0f,
                    animationSpec = tween(
                        durationMillis = (390 * speedScale).toInt().coerceIn(240, 520),
                        easing = switchEasing,
                    ),
                )
            } else {
                flightStretch.snapTo(0f)
            }
        }
    }
    val stretchedW = (knobH.value + 4.2f * (0.4f + 0.6f * jelly.coerceAtMost(1.2f))).dp
    val flightExtraW = (flightStretch.value * 3.6f).dp
    val damping = (0.82f - 0.06f * jelly.coerceAtMost(1.2f)).coerceIn(0.74f, 0.84f)
    val switchStiff = (300f / speedScale).coerceIn(210f, 440f)
    val knobW by animateDpAsState(
        targetValue = (if (pressed && enabled && !reduced) stretchedW else knobH) + flightExtraW,
        animationSpec = if (reduced) tween(0) else spring(dampingRatio = damping, stiffness = switchStiff),
        label = "lswitch-kw",
    )
    val knobOffsetX by animateDpAsState(
        targetValue = if (checked) trackW - knobW - pad else pad,
        animationSpec = if (reduced) tween(60) else spring(dampingRatio = damping, stiffness = switchStiff * 0.94f),
        label = "lswitch-ox",
    )
    val trackScale by animateFloatAsState(
        targetValue = if (pressed && enabled && !reduced && bloom > 0.01f) {
            (1f + 0.028f * bloom.coerceAtMost(1.2f)).coerceIn(1f, 1.04f)
        } else 1f,
        animationSpec = if (reduced) tween(0) else spring(dampingRatio = 0.82f, stiffness = switchStiff),
        label = "lswitch-track-scale",
    )
    val knobScaleY by animateFloatAsState(
        targetValue = if (pressed && enabled && !reduced && bloom > 0.01f) {
            (1f + 0.09f * bloom.coerceAtMost(1.2f)).coerceIn(1f, 1.13f)
        } else 1f,
        animationSpec = if (reduced) tween(0) else spring(dampingRatio = damping, stiffness = switchStiff),
        label = "lswitch-knob-sy",
    )
    val knobScaleX by animateFloatAsState(
        targetValue = if (pressed && enabled && !reduced && bloom > 0.01f) {
            (1f + 0.06f * bloom.coerceAtMost(1.2f)).coerceIn(1f, 1.09f)
        } else 1f,
        animationSpec = if (reduced) tween(0) else spring(dampingRatio = damping, stiffness = switchStiff),
        label = "lswitch-knob-sx",
    )
    val knobElevation by animateDpAsState(
        targetValue = if (pressed && enabled && !reduced && bloom > 0.01f) 5.dp else 2.5.dp,
        animationSpec = if (reduced) tween(0) else spring(dampingRatio = 0.82f, stiffness = switchStiff),
        label = "lswitch-knob-elev",
    )
    val trackColor by animateColorAsState(
        targetValue = when {
            checked -> if (dark) HeikaAppleGlass.DarkBlue else HeikaAppleGlass.LightBlue
            else -> if (dark) Color(0xFF39393D) else Color(0xFFE5E5EA)
        }.copy(alpha = if (enabled) 1f else 0.45f),
        animationSpec = if (reduced) tween(60) else tween(
            durationMillis = (370 * speedScale).toInt().coerceIn(220, 490),
            easing = switchEasing,
        ),
        label = "lswitch-track",
    )
    val knobBg = if (pressed) Color.White.copy(alpha = 0.80f) else Color.White
    val pillShape = RoundedCornerShape(999.dp)

    Box(
        modifier = modifier
            .width(trackW)
            .height(trackH)
            .zIndex(if (pressed) 1f else 0f)
            .graphicsLayer {
                scaleX = trackScale
                scaleY = trackScale
            }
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
            Modifier
                .matchParentSize()
                .clip(pillShape)
                .background(trackColor)
                .kyantLiquidSpecularRim(
                    shape = pillShape,
                    dark = dark,
                    rimWidth = 0.7.dp,
                    rimIntensity = if (checked) 0.95f else 0.55f,
                    drawMeniscusSheen = false,
                    enabled = true,
                ),
        )
        Box(
            modifier = Modifier
                .offset(x = knobOffsetX, y = pad)
                .width(knobW)
                .height(knobH)
                .graphicsLayer {
                    scaleX = knobScaleX
                    scaleY = knobScaleY
                }
                .shadow(
                    elevation = knobElevation,
                    shape = pillShape,
                    clip = false,
                    ambientColor = Color.Black.copy(alpha = if (dark) 0.34f else 0.16f),
                    spotColor = Color.Black.copy(alpha = if (dark) 0.42f else 0.22f),
                )
                .clip(pillShape)
                .background(knobBg)
                .kyantLiquidSpecularRim(
                    shape = pillShape,
                    dark = false,
                    rimWidth = 0.8.dp,
                    rimIntensity = if (pressed) 1.35f else 0.8f,
                    drawMeniscusSheen = true,
                    enabled = true,
                ),
        )
    }
}

/**
 * 液态玻璃菜单平滑过渡容器（克制、沉稳、无四角裁切伪影）。
 *
 * - 永远从收起态起跳，确保哪怕父级刚挂载且 visible==true，打开过渡也 100% 必播；
 * - **不再**在外层叠加 `graphicsLayer { shape = ...; clip = true }`，避免与内层
 *   `HeikaGlassSurface` 的圆角、阴影与高光边框冲突导致四角发毛；
 * - 采用高阻尼平滑过渡（0.88 → 1.0 + 轻微位移），对齐原生 iOS 菜单手感。
 */
@Composable
fun HeikaJellyExpandMenu(
    visible: Boolean,
    modifier: Modifier = Modifier,
    transformOrigin: TransformOrigin = TransformOrigin(1f, 0f),
    collapsedCornerRadius: Dp = 18.dp,
    expandedCornerRadius: Dp = 18.dp,
    collapsedScaleX: Float = 0.84f,
    collapsedScaleY: Float = 0.82f,
    dropOffsetDp: Float = -8f,
    hapticOnExpand: Boolean = true,
    content: @Composable () -> Unit,
) {
    val motion = LocalHeikaMotion.current
    val reduced = rememberMotionReduced()
    val haptics = LocalHapticFeedback.current
    var wasVisible by remember { mutableStateOf(false) }

    LaunchedEffect(visible) {
        if (visible && !wasVisible && hapticOnExpand && motion.haptics) {
            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        }
        wasVisible = visible
    }

    if (reduced) {
        AnimatedVisibility(
            visible = visible,
            modifier = modifier,
            enter = fadeIn(tween(75)),
            exit = fadeOut(tween(65)),
        ) {
            content()
        }
        return
    }

    val speedScale = HeikaMotion.speedScale(motion.speed)
    val openMs = (195 * speedScale).toInt().coerceIn(85, 420)
    val closeMs = (150 * speedScale).toInt().coerceIn(70, 320)
    val openStiffness = (HeikaMotion.bouncyStiffness / speedScale).coerceIn(200f, 760f)

    // 永远从收起态初始化，确保父级条件挂载时打开过渡 100% 必播
    var mounted by remember { mutableStateOf(visible) }
    val scaleX = remember { Animatable(collapsedScaleX) }
    val scaleY = remember { Animatable(collapsedScaleY) }
    val dropY = remember { Animatable(dropOffsetDp) }
    val shellAlpha = remember { Animatable(0f) }

    LaunchedEffect(visible) {
        if (visible) {
            mounted = true
            coroutineScope {
                launch { shellAlpha.animateTo(1f, tween(openMs, easing = FastOutSlowInEasing)) }
                launch { dropY.animateTo(0f, spring(dampingRatio = 0.74f, stiffness = openStiffness)) }
                launch { scaleY.animateTo(1f, spring(dampingRatio = HeikaMotion.bouncyDamping, stiffness = openStiffness)) }
                launch { scaleX.animateTo(1f, spring(dampingRatio = 0.72f, stiffness = openStiffness)) }
            }
        } else {
            coroutineScope {
                launch { shellAlpha.animateTo(0f, tween(closeMs, easing = FastOutSlowInEasing)) }
                launch { dropY.animateTo(dropOffsetDp, tween(closeMs, easing = HeikaMotion.closeEasing)) }
                launch { scaleX.animateTo(collapsedScaleX, tween(closeMs, easing = HeikaMotion.closeEasing)) }
                launch { scaleY.animateTo(collapsedScaleY, tween(closeMs, easing = HeikaMotion.closeEasing)) }
            }
            mounted = false
        }
    }

    if (!mounted) return

    Box(
        modifier = modifier.graphicsLayer {
            this.transformOrigin = transformOrigin
            this.scaleX = scaleX.value
            this.scaleY = scaleY.value
            this.translationY = dropY.value * density
            this.alpha = shellAlpha.value
        },
    ) {
        content()
    }
}
