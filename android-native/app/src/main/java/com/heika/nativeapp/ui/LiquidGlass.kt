/*
 * HEIKA 3-Tier Liquid Glass Material Engine (Android Jetpack Compose).
 *
 * Strictly enforces the 3-tier surface specification:
 *  - Tier 1 (Navigation / Floating Action Bar): Bottom nav bar, ReadingDock capsules,
 *    Chat floating input bar. Blur FIRST (16–22dp), THEN gentle narrow-band (4–8dp)
 *    convex edge refraction (zero radial streaking / zero chromatic noise), THEN
 *    controlled semi-transparent tint backing & directional Fresnel specular rim.
 *  - Tier 2 (In-Window Menu / Popover): Overflow menus & quick popovers rendered in
 *    the SAME window. Stronger blur (24dp), higher opacity backing (dark 0.72–0.78,
 *    light 0.78–0.85), ZERO aggressive refraction — guarantees absolute text legibility.
 *  - Tier 3 (Content Badges): Strictly forbidden from using liquid glass. Handled by
 *    lightweight translucent charcoal solid pills in HeikaGlass.kt.
 *
 * AGSL SDF math adapted from Kyant0/AndroidLiquidGlass (Apache License 2.0).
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
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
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
    /** Tier 1: Bottom nav bar, reading dock, floating chat input bar. */
    Navigation,
    /** Tier 2: In-window overflow menus & quick popovers (strong blur, high opacity, no refraction). */
    Menu,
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
 * Restrained narrow-band convex edge refraction shader.
 *
 * CRITICAL: Runs ONLY on an already Gaussian-blurred offscreen layer!
 * Center region passes through pure & untouched; only the outermost 4–8dp narrow band
 * receives a smooth low-amplitude lens bend so there is ZERO radial streaking,
 * ZERO noisy edge tearing, and ZERO distortion of high-contrast text edges.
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
    // Smooth cubic falloff prevents sharp transition seams & radial banding.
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

/** Whether AGSL RuntimeShader narrow-band refraction is active (Android 13+ & not lite/reduce). */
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
private class LiquidLensShaderHolder {
    val shader: RuntimeShader = RuntimeShader(HEIKA_SMOOTH_EDGE_REFRACTION_SHADER)
}

/**
 * Applies smooth narrow-band (4–8dp) convex edge refraction strictly to an already-blurred layer.
 * Never used on unblurred content and never applies chromatic aberration streaking.
 */
@Composable
fun Modifier.kyantLiquidLensLayer(
    shape: Shape,
    refractionHeight: Dp = 6.dp,
    refractionAmount: Dp = 7.dp,
    vibrancy: Float = 1.12f,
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
        val refAmt = refractionAmount.toPx().coerceIn(1f, 18f)
        val s = holder.shader
        s.setFloatUniform("size", w, h)
        s.setFloatUniform("cornerRadii", radii[0], radii[1], radii[2], radii[3])
        s.setFloatUniform("refractionHeight", refH)
        // Negative offset samples slightly inward along the SDF normal for clean convex lens feel.
        s.setFloatUniform("refractionAmount", -refAmt)
        s.setFloatUniform("vibrancy", vibrancy)
        compositingStrategy = CompositingStrategy.Offscreen
        renderEffect = RenderEffect.createRuntimeShaderEffect(s, "content").asComposeRenderEffect()
    }
}

/**
 * Delicate directional Fresnel specular rim (0.5–1dp).
 *
 * Replaces dead-white uniform borders:
 *  - Top-left & top edge: soft luminous peak (alpha ~0.30–0.38)
 *  - Left & right sides: naturally fades away (alpha ~0.05–0.08)
 *  - Bottom edge: subtle ambient reflection (alpha ~0.10–0.14)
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
        val effectiveStroke = (rimWidth.toPx() * 2f).coerceIn(1f, 2.2f)
        val topPeak = ((if (dark) 0.34f else 0.42f) * rimIntensity).coerceIn(0f, 0.72f)
        val sideFade = ((if (dark) 0.06f else 0.08f) * rimIntensity).coerceIn(0f, 0.30f)
        val bottomAmbient = ((if (dark) 0.13f else 0.16f) * rimIntensity).coerceIn(0f, 0.40f)

        val directionalRimBrush = Brush.linearGradient(
            0.00f to Color.White.copy(alpha = topPeak),
            0.22f to Color.White.copy(alpha = topPeak * 0.72f),
            0.50f to Color.White.copy(alpha = sideFade),
            0.78f to Color.White.copy(alpha = sideFade * 0.9f),
            1.00f to Color.White.copy(alpha = bottomAmbient),
            start = Offset(0f, 0f),
            end = Offset(w * 0.92f, h),
        )

        val topEdgeSheen = Brush.verticalGradient(
            0.00f to Color.White.copy(alpha = (if (dark) 0.09f else 0.22f) * rimIntensity),
            0.35f to Color.White.copy(alpha = (if (dark) 0.02f else 0.06f) * rimIntensity),
            1.00f to Color.Transparent,
            startY = 0f,
            endY = h * 0.42f,
        )

        val subtleBase = baseBorderColor?.copy(alpha = baseBorderColor.alpha.coerceAtMost(0.22f))
            ?: Color.White.copy(alpha = sideFade)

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
                        color = subtleBase,
                        style = Stroke(width = 0.7.dp.toPx()),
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
 * Unified 3-Tier Liquid Glass Container.
 *
 * Rendering order strictly enforced:
 *  1. Inner layer runs Haze Gaussian blur (16–24dp) directly on the offscreen backdrop source.
 *  2. Outer wrapper layer runs restrained narrow-band AGSL convex edge refraction (4–8dp)
 *     on the ALREADY-BLURRED pixels (disabled automatically for Tier 2 Menu or API <= 32).
 *  3. Controlled semi-transparent tint backing guarantees contrast over pure white or pure black.
 *  4. Delicate directional Fresnel specular rim (0.5–1dp) replaces dead-white uniform borders.
 *  5. Crisp foreground content renders sharp and undistorted on top.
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
    vibrancy: Float = 1.12f,
    rimWidth: Dp = 0.85.dp,
    rimIntensity: Float = 1f,
    drawMeniscusSheen: Boolean = true,
    shadowElevation: Dp = 6.dp,
    borderColor: Color? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val dark = LocalHeikaDark.current
    val motion = LocalHeikaMotion.current
    val glassOn = motion.glass && motion.mode != "lite"
    val isMenuTier = tier == LiquidGlassTier.Menu
    val shaderActive = rememberLiquidGlassShaderEnabled() && !isMenuTier && hazeState != null

    val resolvedBlur = blurRadius ?: if (isMenuTier) 24.dp else 20.dp
    val resolvedRefractionH = (refractionHeight ?: if (isMenuTier) 0.dp else 6.dp).coerceIn(0.dp, 8.dp)
    val resolvedRefractionAmt = (refractionAmount ?: if (isMenuTier) 0.dp else 7.dp).coerceIn(0.dp, 10.dp)

    val baseColor = glassColor ?: when {
        isMenuTier && dark -> Color(0xFF1B1D24)
        isMenuTier -> Color(0xFFFCFAF6)
        dark -> Color(0xFF1E2027)
        else -> Color(0xFFFCFAF5)
    }

    val effectiveAlpha = when {
        !glassOn -> if (dark) 0.94f else 0.96f
        isMenuTier && hazeState != null -> (tintAlpha ?: if (dark) 0.74f else 0.82f).coerceIn(0.68f, 0.90f)
        isMenuTier -> (tintAlpha ?: if (dark) 0.92f else 0.95f).coerceIn(0.84f, 0.98f)
        hazeState != null -> (tintAlpha ?: if (dark) 0.54f else 0.64f).coerceIn(0.42f, 0.82f)
        else -> (tintAlpha ?: if (dark) 0.86f else 0.90f).coerceIn(0.68f, 0.96f)
    }

    val hazeSpecularTint = if (dark) {
        Color.White.copy(alpha = if (isMenuTier) 0.04f else 0.06f)
    } else {
        Color.White.copy(alpha = if (isMenuTier) 0.14f else 0.18f)
    }

    Box(
        propagateMinConstraints = true,
        modifier = modifier
            .then(
                if (shadowElevation > 0.dp && motion.mode != "lite") {
                    Modifier.shadow(
                        elevation = shadowElevation,
                        shape = shape,
                        ambientColor = Color.Black.copy(alpha = if (dark) 0.34f else 0.12f),
                        spotColor = Color.Black.copy(alpha = if (dark) 0.42f else 0.16f),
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
                rimIntensity = if (glassOn) rimIntensity else 0.42f,
                drawMeniscusSheen = drawMeniscusSheen && glassOn,
                baseBorderColor = borderColor,
                enabled = true,
            ),
    ) {
        if (hazeState != null && glassOn) {
            // Outer wrapper applies narrow-band AGSL refraction to the ALREADY-BLURRED inner layer.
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

        Box(
            modifier = Modifier.padding(contentPadding),
            contentAlignment = contentAlignment,
            propagateMinConstraints = true,
            content = content,
        )
    }
}
