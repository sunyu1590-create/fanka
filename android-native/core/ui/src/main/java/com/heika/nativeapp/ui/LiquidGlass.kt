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

import com.heika.nativeapp.data.HeikaLocale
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
import androidx.compose.ui.zIndex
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
    /** 0f..2.4f — edge convex lens UV bending amplitude. */
    val refractionStrength: Float = 1.55f,
    /** 0f..2.2f — edge RGB chromatic dispersion strength. */
    val dispersionStrength: Float = 0.56f,
    /** 0f..56f — background Gaussian blur radius in dp (top-priority full-backdrop blur). */
    val blurRadiusDp: Float = 10f,
    /** 0.02f..0.88f — glass tint opacity backing (low alpha preserves crystal-clear translucency). */
    val tintAlpha: Float = 0.06f,
    /** 0f..1.8f — directional Fresnel specular rim brightness. */
    val rimBrightness: Float = 1.30f,
    /** 0f..1.8f — Q-bounce jelly squish & stretch physics intensity. */
    val jellyStrength: Float = 1.05f,
    /** 0f..1.8f — water-droplet press-bloom radial splash intensity. */
    val pressBloomStrength: Float = 1.05f,
    val shadersEnabled: Boolean = true,
) {
    fun normalized(): LiquidGlassConfig = copy(
        refractionStrength = refractionStrength.coerceIn(0f, 2.4f),
        dispersionStrength = dispersionStrength.coerceIn(0f, 2.2f),
        blurRadiusDp = blurRadiusDp.coerceIn(0f, 56f),
        tintAlpha = tintAlpha.coerceIn(0.02f, 0.88f),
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
    Off("off", HeikaLocale.t("关闭膨大"), 0f),
    Soft("soft", HeikaLocale.t("轻盈微弹"), 0.55f),
    Crisp("crisp", HeikaLocale.t("Apple 标准"), 1.0f),
    Splash("splash", HeikaLocale.t("强力果冻"), 1.55f);

    companion object {
        fun matchingOrNull(strength: Float): LiquidGlassPressPreset? =
            entries.firstOrNull { kotlin.math.abs(it.bloomStrength - strength) < 0.06f }
    }
}

/** 4 official optical Liquid Glass presets (关闭液态玻璃由独立开关控制，不再占用预设名额). */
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
    /** 官方默认：高通透水滴玻璃，极低底色浓度 + 轻模糊 + 明显边缘透镜折射。 */
    Clear(
        id = "clear",
        label = HeikaLocale.t("清透液态"),
        subtitle = HeikaLocale.t("高通透强折射 · 默认推荐"),
        blurMul = 1.0f,
        alphaOffset = 0.0f,
        refractionMul = 1.35f,
        rimMul = 1.25f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "clear",
            refractionStrength = 1.55f,
            dispersionStrength = 0.52f,
            blurRadiusDp = 10f,
            tintAlpha = 0.06f,
            rimBrightness = 1.30f,
            jellyStrength = 1.05f,
            pressBloomStrength = 1.05f,
            shadersEnabled = true,
        ),
    ),
    /** 晶莹折射：更强边缘透镜弯曲与棱镜色散，极透冷白镜面。 */
    Vision(
        id = "vision",
        label = HeikaLocale.t("晶莹折射"),
        subtitle = HeikaLocale.t("强光学折射 · 极透高光"),
        blurMul = 0.78f,
        alphaOffset = -0.02f,
        refractionMul = 1.65f,
        rimMul = 1.38f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "vision",
            refractionStrength = 1.95f,
            dispersionStrength = 0.78f,
            blurRadiusDp = 7f,
            tintAlpha = 0.04f,
            rimBrightness = 1.42f,
            jellyStrength = 1.20f,
            pressBloomStrength = 1.20f,
            shadersEnabled = true,
        ),
    ),
    /** 黑卡流金：暖金通透镜面，保留通透度同时带一丝典雅暖光。 */
    Amber(
        id = "amber",
        label = HeikaLocale.t("黑卡流金"),
        subtitle = HeikaLocale.t("暖金通透 · 奢感镜面"),
        blurMul = 1.0f,
        alphaOffset = 0.02f,
        refractionMul = 1.32f,
        rimMul = 1.30f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "amber",
            refractionStrength = 1.50f,
            dispersionStrength = 0.58f,
            blurRadiusDp = 11f,
            tintAlpha = 0.08f,
            rimBrightness = 1.32f,
            jellyStrength = 1.08f,
            pressBloomStrength = 1.12f,
            shadersEnabled = true,
        ),
    ),
    /** 冰透柔光：柔和轻磨砂玻璃，适合偏爱更稳可读性的阅读场景。 */
    Frosted(
        id = "frosted",
        label = HeikaLocale.t("冰透柔光"),
        subtitle = HeikaLocale.t("柔光微雾 · 均衡可读"),
        blurMul = 1.25f,
        alphaOffset = 0.06f,
        refractionMul = 1.0f,
        rimMul = 1.10f,
        shadersEnabled = true,
        defaultConfig = LiquidGlassConfig(
            presetId = "frosted",
            refractionStrength = 1.05f,
            dispersionStrength = 0.28f,
            blurRadiusDp = 16f,
            tintAlpha = 0.14f,
            rimBrightness = 1.10f,
            jellyStrength = 0.90f,
            pressBloomStrength = 0.90f,
            shadersEnabled = true,
        ),
    );

    companion object {
        fun fromId(id: String?): LiquidGlassPreset = when (id) {
            "clear", "readable", "lite" -> Clear
            "vision", "crystal", "aurora", "vivid" -> Vision
            "amber" -> Amber
            "frosted", "obsidian", "smoke" -> Frosted
            else -> Clear
        }
    }
}

val LocalHeikaGlassPreset = staticCompositionLocalOf { LiquidGlassPreset.Clear }
val LocalHeikaGlassConfig = staticCompositionLocalOf { LiquidGlassPreset.Clear.defaultConfig }
/** 防嵌套模糊守卫：当父级已处于实时模糊区域（如顶栏渐进模糊）内时，子级玻璃自动降为轻量半透胶囊，杜绝双重模糊与暗色叠加。 */
val LocalInsideGlassSurface = androidx.compose.runtime.compositionLocalOf { false }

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
    out: FloatArray,
) {
    val maxRadius = min(size.width, size.height) * 0.5f
    val cornerShape = shape as? CornerBasedShape
    if (cornerShape == null) {
        out[0] = maxRadius; out[1] = maxRadius; out[2] = maxRadius; out[3] = maxRadius
        return
    }
    val isLtr = layoutDirection == LayoutDirection.Ltr
    out[0] = (if (isLtr) cornerShape.topStart else cornerShape.topEnd).toPx(size, density).coerceAtMost(maxRadius)
    out[1] = (if (isLtr) cornerShape.topEnd else cornerShape.topStart).toPx(size, density).coerceAtMost(maxRadius)
    out[2] = (if (isLtr) cornerShape.bottomEnd else cornerShape.bottomStart).toPx(size, density).coerceAtMost(maxRadius)
    out[3] = (if (isLtr) cornerShape.bottomStart else cornerShape.bottomEnd).toPx(size, density).coerceAtMost(maxRadius)
}

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private data class LensEffectCacheKey(
    val w: Int,
    val h: Int,
    val r0: Int,
    val r1: Int,
    val r2: Int,
    val r3: Int,
    val refH: Int,
    val refAmt: Int,
    val dispAmt: Int,
    val zoom: Int,
    val vibrancy: Int,
)

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private object SharedLiquidLensCache {
    private val lock = Any()
    private val shader: RuntimeShader by lazy { RuntimeShader(HEIKA_OPTICAL_LIQUID_GLASS_SHADER) }
    private val cache = android.util.LruCache<LensEffectCacheKey, androidx.compose.ui.graphics.RenderEffect>(48)

    private fun q(v: Float): Int = kotlin.math.round(v * 20f).toInt()

    fun getOrCreate(
        w: Float,
        h: Float,
        radii: FloatArray,
        refH: Float,
        refAmt: Float,
        dispAmt: Float,
        zoom: Float,
        vibrancy: Float,
    ): androidx.compose.ui.graphics.RenderEffect {
        val key = LensEffectCacheKey(
            w = kotlin.math.round(w).toInt(),
            h = kotlin.math.round(h).toInt(),
            r0 = kotlin.math.round(radii[0]).toInt(),
            r1 = kotlin.math.round(radii[1]).toInt(),
            r2 = kotlin.math.round(radii[2]).toInt(),
            r3 = kotlin.math.round(radii[3]).toInt(),
            refH = q(refH),
            refAmt = q(refAmt),
            dispAmt = q(dispAmt),
            zoom = kotlin.math.round(zoom * 1000f).toInt(),
            vibrancy = kotlin.math.round(vibrancy * 1000f).toInt(),
        )
        synchronized(lock) {
            cache.get(key)?.let { return it }
            shader.setFloatUniform("size", w, h)
            shader.setFloatUniform("cornerRadii", radii[0], radii[1], radii[2], radii[3])
            shader.setFloatUniform("refractionHeight", refH)
            shader.setFloatUniform("refractionAmount", -refAmt)
            shader.setFloatUniform("dispersionAmount", dispAmt)
            shader.setFloatUniform("lensZoom", zoom)
            shader.setFloatUniform("vibrancy", vibrancy)
            val created = RenderEffect.createRuntimeShaderEffect(shader, "content").asComposeRenderEffect()
            cache.put(key, created)
            return created
        }
    }
}

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private class LiquidLensShaderHolder {
    val radiiBuf = FloatArray(4)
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
        val created = SharedLiquidLensCache.getOrCreate(w, h, radii, refH, refAmt, dispAmt, zoom, vibrancy)
        lastW = w; lastH = h
        lastR0 = radii[0]; lastR1 = radii[1]; lastR2 = radii[2]; lastR3 = radii[3]
        lastRefH = refH; lastRefAmt = refAmt; lastDispAmt = dispAmt
        lastZoom = zoom; lastVibrancy = vibrancy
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
        resolveCornerRadiiPx(shape, size, layoutDirection, this, holder.radiiBuf)
        val refH = refractionHeight.toPx().coerceIn(3f, maxRefH)
        val refAmt = refractionAmount.toPx().coerceIn(1f, 64f)
        val dispAmt = dispersionAmount.toPx().coerceIn(0f, 18f)
        val zoom = lensZoom.coerceIn(0f, 0.14f)
        compositingStrategy = CompositingStrategy.Offscreen
        renderEffect = holder.getOrUpdate(w, h, holder.radiiBuf, refH, refAmt, dispAmt, zoom, vibrancy)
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
    if (jelly <= 0.01f && bloomStrength <= 0.01f) return@composed this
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
    val insideGlass = LocalInsideGlassSurface.current
    val isMenuTier = tier == LiquidGlassTier.Menu
    val glassOn = !insideGlass && motion.glass && !motion.turboPerformance && motion.mode != "reduce" && config.shadersEnabled
    // 关闭液态玻璃时（非极速性能模式），自动提供一层干净的轻量高斯模糊兜底
    val fallbackBlurMode = !insideGlass && !glassOn && motion.glass && !motion.turboPerformance && hazeState != null
    val shaderActive = rememberLiquidGlassShaderEnabled() && !isMenuTier && hazeState != null && glassOn && config.refractionStrength > 0.02f

    // 液态玻璃模式：导航层保留通透微模糊（8..34dp）以透出背后色彩与折射畸变，菜单层保持更高模糊保障可读性
    val userBlur = config.blurRadiusDp.coerceIn(0f, 34f)
    val resolvedBlur = when {
        insideGlass -> 0.dp
        glassOn -> {
            if (userBlur <= 0.5f) 0.dp
            else {
                val floorDp = if (isMenuTier) 16f else 7f
                val targetDp = blurRadius?.value?.let { (it * 0.42f + userBlur * 0.58f) } ?: userBlur
                targetDp.coerceIn(floorDp, 34f).dp
            }
        }
        fallbackBlurMode -> 20.dp
        else -> 0.dp
    }
    val effectiveBlurEnabled = resolvedBlur > 0.5.dp

    val resolvedRefractionH = if (!shaderActive) 0.dp else {
        val baseH = refractionHeight?.value ?: 12f
        (baseH * (0.48f + 0.58f * config.refractionStrength)).coerceIn(4f, 28f).dp
    }
    val resolvedRefractionAmt = if (!shaderActive) 0.dp else {
        val baseA = refractionAmount?.value ?: 17f
        (baseA * config.refractionStrength).coerceIn(2f, 48f).dp
    }
    val resolvedDispersionAmt = if (!shaderActive) 0.dp else {
        val baseD = dispersionAmount?.value ?: 3.4f
        (baseD * config.dispersionStrength).coerceIn(0f, 14f).dp
    }
    val resolvedZoom = if (!shaderActive) 0f else (0.028f * config.refractionStrength).coerceIn(0f, 0.075f)
    val resolvedVibrancy = if (dark) (vibrancy * 1.02f).coerceIn(1.04f, 1.18f) else (vibrancy * 1.00f).coerceIn(1.02f, 1.16f)

    val baseColor = glassColor ?: when {
        isMenuTier && dark -> Color(0xFF1A1C22)
        isMenuTier -> Color(0xFFFBFBFD)
        config.presetId == "amber" && dark -> Color(0xFF282012)
        config.presetId == "amber" -> Color(0xFFFBF5E8)
        dark -> Color(0xFF141820)
        else -> Color(0xFFFFFFFF)
    }

    val rawAlpha = when {
        insideGlass -> if (dark) 0.44f else 0.64f
        fallbackBlurMode -> if (isMenuTier) (if (dark) 0.70f else 0.80f) else (if (dark) 0.44f else 0.58f)
        !glassOn -> (tintAlpha ?: if (dark) 0.86f else 0.94f)
        isMenuTier && hazeState != null -> (tintAlpha ?: if (dark) 0.54f else 0.64f)
        isMenuTier -> (tintAlpha ?: if (dark) 0.84f else 0.92f)
        hazeState != null -> {
            val baseA = if (tintAlpha != null) (tintAlpha * 0.30f + config.tintAlpha * 0.70f) else config.tintAlpha
            baseA + if (dark) 0.11f else 0.17f
        }
        else -> (tintAlpha ?: if (dark) 0.70f else 0.82f)
    }
    val effectiveAlpha = when {
        insideGlass -> rawAlpha.coerceIn(0.38f, 0.72f)
        fallbackBlurMode -> rawAlpha.coerceIn(0.40f, 0.84f)
        isMenuTier -> rawAlpha.coerceIn(0.48f, 0.84f)
        hazeState == null -> rawAlpha.coerceIn(if (dark) 0.64f else 0.76f, 0.92f)
        // 一级导航液态玻璃：兼顾水滴折射通透感与顶栏白字遮蔽度（深色 0.34..0.62 / 浅色 0.42..0.68），杜绝底层亮字锐利穿帮
        else -> rawAlpha.coerceIn(if (dark) 0.34f else 0.42f, if (dark) 0.62f else 0.68f)
    }

    val glassSurfaceMod = Modifier
        .clip(shape)
        .kyantLiquidSpecularRim(
            shape = shape,
            dark = dark,
            rimWidth = rimWidth,
            rimIntensity = when {
                insideGlass -> 0.80f
                fallbackBlurMode -> 0.55f
                else -> config.rimBrightness * rimIntensity
            },
            drawMeniscusSheen = drawMeniscusSheen && glassOn,
            baseBorderColor = borderColor ?: if (!dark) Color.Black.copy(alpha = 0.14f) else null,
            enabled = true,
        )

    Box(
        propagateMinConstraints = true,
        modifier = (if (clipContent) modifier.then(glassSurfaceMod) else modifier)
            .zIndex(if (isMenuTier) 30f else 20f),
    ) {
        if (!insideGlass && hazeState != null && (glassOn || fallbackBlurMode)) {
            // 双层 Blur-FIRST 光学管线：内层 Box 先做高斯模糊打散背后高对比文字，外层 Box 再施加 AGSL 凸透镜折射与色散
            val hazeStyle = remember(baseColor, effectiveAlpha, resolvedBlur, glassOn, isMenuTier, dark) {
                val singleTint = baseColor.copy(alpha = effectiveAlpha)
                HazeStyle(
                    backgroundColor = Color.Transparent,
                    tints = buildList(2) {
                        if (effectiveAlpha > 0.008f) add(HazeTint(singleTint))
                        if (glassOn && !isMenuTier) {
                            val sheenA = if (dark) 0.035f else 0.12f
                            add(HazeTint(Color.White.copy(alpha = sheenA)))
                        }
                    },
                    blurRadius = resolvedBlur,
                    noiseFactor = 0f,
                    fallbackTint = HazeTint(baseColor.copy(alpha = (effectiveAlpha + 0.36f).coerceAtMost(0.88f))),
                )
            }
            Box(
                Modifier
                    .matchParentSize()
                    .then(if (clipContent) Modifier else glassSurfaceMod)
                    .kyantLiquidLensLayer(
                        shape = shape,
                        refractionHeight = resolvedRefractionH,
                        refractionAmount = resolvedRefractionAmt,
                        dispersionAmount = resolvedDispersionAmt,
                        lensZoom = resolvedZoom,
                        vibrancy = resolvedVibrancy,
                        enabled = shaderActive,
                    ),
            ) {
                Box(
                    Modifier
                        .matchParentSize()
                        .hazeEffect(state = hazeState, style = hazeStyle) {
                            blurEnabled = effectiveBlurEnabled
                        },
                )
            }
        } else {
            val fallbackFill = if (insideGlass) {
                if (dark) Color(0xFF141820).copy(alpha = 0.42f) else Color.White.copy(alpha = 0.62f)
            } else {
                baseColor.copy(alpha = effectiveAlpha)
            }
            Box(
                Modifier
                    .matchParentSize()
                    .then(if (clipContent) Modifier else glassSurfaceMod)
                    .background(fallbackFill, shape),
            )
        }

        // CRITICAL: propagateMinConstraints = false keeps icons inside circular buttons crisp (~44%)!
        androidx.compose.runtime.CompositionLocalProvider(LocalInsideGlassSurface provides true) {
            Box(
                modifier = Modifier.padding(contentPadding),
                contentAlignment = contentAlignment,
                propagateMinConstraints = false,
                content = content,
            )
        }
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
        hazeState = if (glassEnabled) hazeState else null,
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
 * 通用液态玻璃按钮基元：适配全端主按钮、次按钮、操作胶囊与重试按钮，
 * 统一接入液态玻璃高光边、实时背景折射/模糊（传入 hazeState 时）与 Q 弹按压反馈。
 */
@Composable
fun HeikaLiquidGlassButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    hazeState: HazeState? = null,
    enabled: Boolean = true,
    accent: Boolean = false,
    shape: Shape = RoundedCornerShape(999.dp),
    contentPadding: PaddingValues = PaddingValues(horizontal = 18.dp, vertical = 10.dp),
    glassColor: Color? = null,
    borderColor: Color? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val haptics = LocalHapticFeedback.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val activePress = pressed && enabled
    val resolvedColor = glassColor ?: when {
        accent -> HeikaPalette.Gold
        dark -> Color(0xFF1D212A)
        else -> Color(0xFFF6F7FA)
    }
    val resolvedAlpha = when {
        !enabled -> if (dark) 0.28f else 0.42f
        accent -> if (activePress) 0.96f else 0.90f
        hazeState != null -> if (dark) 0.24f else 0.46f
        else -> if (dark) 0.72f else 0.84f
    }
    val resolvedBorder = borderColor ?: if (accent) {
        Color.White.copy(alpha = 0.42f)
    } else if (dark) {
        Color.White.copy(alpha = 0.16f)
    } else {
        Color.Black.copy(alpha = 0.10f)
    }
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier
            .heikaElasticPress(activePress, inflateOnPress = true, glowShape = shape, inflateAmount = 0.08f)
            .clip(shape)
            .clickable(
                interactionSource = interaction,
                indication = null,
                enabled = enabled,
                onClick = {
                    if (motion.haptics) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onClick()
                },
            ),
        tier = LiquidGlassTier.Navigation,
        shape = shape,
        contentPadding = contentPadding,
        contentAlignment = Alignment.Center,
        glassColor = resolvedColor,
        tintAlpha = resolvedAlpha,
        borderColor = resolvedBorder,
        refractionHeight = 7.dp,
        refractionAmount = 9.dp,
        dispersionAmount = 1.6.dp,
        rimWidth = 0.85.dp,
        rimIntensity = if (activePress) 1.32f else if (accent) 1.15f else 0.95f,
        shadowElevation = if (enabled) (if (activePress) 8.dp else 4.dp) else 0.dp,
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
        modifier = modifier
            .zIndex(40f)
            .graphicsLayer {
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
