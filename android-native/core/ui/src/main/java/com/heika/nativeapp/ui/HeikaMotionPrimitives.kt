package com.heika.nativeapp.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

private fun HeikaMotionSettings.isReducedMotion(): Boolean =
    turboPerformance || HeikaMotion.normalizeMode(mode) == "reduce"

/**
 * Tactile press scale feedback via graphicsLayer (zero layout shift).
 * Automatically snaps to 1f when reduce mode or turbo performance is active.
 */
@Composable
fun Modifier.heikaPressScale(
    interactionSource: MutableInteractionSource,
    pressedScale: Float = 0.97f,
): Modifier {
    val motion = LocalHeikaMotion.current
    val reduced = motion.isReducedMotion()
    val pressed by interactionSource.collectIsPressedAsState()
    val speedScale = HeikaMotion.speedScale(motion.speed)
    val spec: AnimationSpec<Float> = when {
        reduced -> snap()
        pressed -> tween(
            durationMillis = HeikaMotion.scaled(90, motion.mode, motion.speed),
            easing = HeikaMotion.iosSheet,
        )
        else -> spring(
            dampingRatio = HeikaMotion.bouncyDamping,
            stiffness = (HeikaMotion.bouncyStiffness / speedScale).coerceIn(220f, 880f),
        )
    }
    val scale by animateFloatAsState(
        targetValue = if (pressed && !reduced) pressedScale else 1f,
        animationSpec = spec,
        label = "heika-press-scale",
    )
    return this.graphicsLayer {
        scaleX = scale
        scaleY = scale
    }
}

/**
 * Animated counter text that slides up when increasing, down when decreasing, and crossfades.
 */
@Composable
fun HeikaAnimatedNumber(
    value: Int,
    modifier: Modifier = Modifier,
    color: Color = Color.Unspecified,
    fontSize: TextUnit = TextUnit.Unspecified,
    fontWeight: FontWeight? = null,
    lineHeight: TextUnit = TextUnit.Unspecified,
    style: TextStyle = LocalTextStyle.current,
    formatter: (Int) -> String = { it.toString() },
) {
    val motion = LocalHeikaMotion.current
    val reduced = motion.isReducedMotion()
    AnimatedContent(
        targetState = value,
        modifier = modifier,
        contentAlignment = Alignment.Center,
        transitionSpec = {
            if (reduced) {
                (fadeIn(tween(0)) togetherWith fadeOut(tween(0))) using SizeTransform(clip = false)
            } else {
                val enterMs = HeikaMotion.scaled(220, motion.mode, motion.speed)
                val exitMs = HeikaMotion.scaled(140, motion.mode, motion.speed)
                val increasing = targetState >= initialState
                (
                    slideInVertically(tween(enterMs, easing = HeikaMotion.iosSheet)) { h ->
                        if (increasing) h / 2 else -h / 2
                    } + fadeIn(tween(enterMs, easing = HeikaMotion.iosSheet)) togetherWith
                        slideOutVertically(tween(exitMs, easing = HeikaMotion.closeEasing)) { h ->
                            if (increasing) -h / 2 else h / 2
                        } + fadeOut(tween(exitMs, easing = HeikaMotion.closeEasing))
                    ) using SizeTransform(clip = false)
            }
        },
        label = "heika-animated-number",
    ) { target ->
        Text(
            text = formatter(target),
            color = color,
            fontSize = fontSize,
            fontWeight = fontWeight,
            lineHeight = lineHeight,
            style = style,
            maxLines = 1,
            softWrap = false,
        )
    }
}

/**
 * Pure solid matte horizontal progress bar that animates cleanly from 0f on first composition.
 */
@Composable
fun HeikaAnimatedProgressBar(
    progress: Float,
    trackColor: Color,
    fillColor: Color,
    modifier: Modifier = Modifier,
    height: Dp = 5.dp,
    cornerRadius: Dp = 999.dp,
) {
    val motion = LocalHeikaMotion.current
    val reduced = motion.isReducedMotion()
    val clamped = progress.coerceIn(0f, 1f)
    var targetProgress by remember { mutableFloatStateOf(if (reduced) clamped else 0f) }
    LaunchedEffect(clamped, reduced) {
        targetProgress = clamped
    }
    val animatedProgress by animateFloatAsState(
        targetValue = targetProgress,
        animationSpec = if (reduced) {
            snap()
        } else {
            tween(
                durationMillis = HeikaMotion.scaled(420, motion.mode, motion.speed),
                easing = HeikaMotion.iosDecel,
            )
        },
        label = "heika-animated-progress",
    )
    val shape = RoundedCornerShape(cornerRadius)
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .clip(shape)
            .background(trackColor),
    ) {
        val fraction = animatedProgress.coerceIn(0f, 1f)
        if (fraction > 0f) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction)
                    .fillMaxHeight()
                    .clip(shape)
                    .background(fillColor),
            )
        }
    }
}

/**
 * Animated unread dot indicator with scale + fade entrance and exit.
 */
@Composable
fun HeikaAnimatedRedDot(
    visible: Boolean,
    color: Color,
    modifier: Modifier = Modifier,
    size: Dp = 6.dp,
    borderColor: Color? = null,
    borderWidth: Dp = 0.dp,
) {
    val motion = LocalHeikaMotion.current
    val reduced = motion.isReducedMotion()
    val speedScale = HeikaMotion.speedScale(motion.speed)
    val enterMs = HeikaMotion.scaled(180, motion.mode, motion.speed)
    val exitMs = HeikaMotion.scaled(120, motion.mode, motion.speed)
    AnimatedVisibility(
        visible = visible,
        modifier = modifier,
        enter = if (reduced) {
            EnterTransition.None
        } else {
            scaleIn(
                initialScale = 0.25f,
                animationSpec = spring(
                    dampingRatio = HeikaMotion.bouncyDamping,
                    stiffness = (HeikaMotion.bouncyStiffness / speedScale).coerceIn(240f, 880f),
                ),
            ) + fadeIn(tween(enterMs, easing = HeikaMotion.iosSheet))
        },
        exit = if (reduced) {
            ExitTransition.None
        } else {
            scaleOut(
                targetScale = 0.25f,
                animationSpec = tween(exitMs, easing = HeikaMotion.closeEasing),
            ) + fadeOut(tween(exitMs, easing = HeikaMotion.closeEasing))
        },
        label = "heika-animated-red-dot",
    ) {
        Box(
            modifier = Modifier
                .size(size)
                .clip(CircleShape)
                .background(color)
                .then(
                    if (borderColor != null && borderWidth > 0.dp) {
                        Modifier.border(borderWidth, borderColor, CircleShape)
                    } else {
                        Modifier
                    },
                ),
        )
    }
}

/**
 * Solid matte stacked-card deck with up to 2 peeking backing layers when collapsed
 * and a staggered waterfall expansion when expanded. Safe inside LazyColumn items and Columns.
 */
@Composable
fun <T> HeikaStackedDeck(
    items: List<T>,
    expanded: Boolean,
    backCardColor: Color,
    backCardBorderColor: Color,
    modifier: Modifier = Modifier,
    cornerRadius: Dp = 12.dp,
    itemSpacing: Dp = 8.dp,
    frontContent: @Composable (count: Int) -> Unit,
    expandedItemContent: @Composable (index: Int, item: T) -> Unit,
) {
    val motion = LocalHeikaMotion.current
    val reduced = motion.isReducedMotion()
    val speedScale = HeikaMotion.speedScale(motion.speed)
    val showSecond = items.size >= 2
    val showThird = items.size >= 3
    val shape = RoundedCornerShape(cornerRadius)

    val collapseProgress by animateFloatAsState(
        targetValue = if (expanded) 1f else 0f,
        animationSpec = if (reduced) {
            snap()
        } else {
            tween(
                durationMillis = HeikaMotion.scaled(if (expanded) 220 else 280, motion.mode, motion.speed),
                easing = if (expanded) HeikaMotion.closeEasing else HeikaMotion.iosSheet,
            )
        },
        label = "heika-deck-collapse",
    )
    val targetPeek = when {
        !showSecond || expanded -> 0.dp
        showThird -> 10.dp
        else -> 5.dp
    }
    val animatedPeekBottom by animateDpAsState(
        targetValue = targetPeek,
        animationSpec = if (reduced) {
            snap()
        } else {
            tween(
                durationMillis = HeikaMotion.scaled(if (expanded) 200 else 260, motion.mode, motion.speed),
                easing = if (expanded) HeikaMotion.closeEasing else HeikaMotion.iosSheet,
            )
        },
        label = "heika-deck-peek",
    )

    val expandEnterMs = HeikaMotion.scaled(280, motion.mode, motion.speed)
    val expandExitMs = HeikaMotion.scaled(190, motion.mode, motion.speed)

    Column(modifier = modifier.fillMaxWidth()) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = animatedPeekBottom),
        ) {
            Box(modifier = Modifier.fillMaxWidth()) {
                if (showThird && collapseProgress < 0.99f) {
                    Box(
                        modifier = Modifier
                            .matchParentSize()
                            .padding(horizontal = 16.dp)
                            .graphicsLayer {
                                val factor = (1f - collapseProgress).coerceIn(0f, 1f)
                                translationY = 10.dp.toPx() * factor
                                alpha = 0.38f * factor
                            }
                            .clip(shape)
                            .background(backCardColor)
                            .border(0.8.dp, backCardBorderColor, shape),
                    )
                }
                if (showSecond && collapseProgress < 0.99f) {
                    Box(
                        modifier = Modifier
                            .matchParentSize()
                            .padding(horizontal = 8.dp)
                            .graphicsLayer {
                                val factor = (1f - collapseProgress).coerceIn(0f, 1f)
                                translationY = 5.dp.toPx() * factor
                                alpha = 0.65f * factor
                            }
                            .clip(shape)
                            .background(backCardColor)
                            .border(0.8.dp, backCardBorderColor, shape),
                    )
                }
                Box(modifier = Modifier.fillMaxWidth()) {
                    frontContent(items.size)
                }
            }
        }

        AnimatedVisibility(
            visible = expanded,
            enter = if (reduced) {
                EnterTransition.None
            } else {
                expandVertically(
                    animationSpec = spring(
                        dampingRatio = HeikaMotion.bouncyDamping,
                        stiffness = (HeikaMotion.bouncyStiffness / speedScale).coerceIn(220f, 880f),
                    ),
                    expandFrom = Alignment.Top,
                ) + fadeIn(tween(expandEnterMs, easing = HeikaMotion.iosSheet))
            },
            exit = if (reduced) {
                ExitTransition.None
            } else {
                shrinkVertically(
                    animationSpec = tween(expandExitMs, easing = HeikaMotion.closeEasing),
                    shrinkTowards = Alignment.Top,
                ) + fadeOut(tween((expandExitMs * 0.85f).toInt().coerceAtLeast(60), easing = HeikaMotion.closeEasing))
            },
            label = "heika-stacked-deck-items",
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = itemSpacing),
                verticalArrangement = Arrangement.spacedBy(itemSpacing),
            ) {
                items.forEachIndexed { index, item ->
                    val staggerDelayMs = if (reduced) {
                        0
                    } else {
                        (index.coerceAtMost(6) * 35f * speedScale).toInt().coerceIn(0, 360)
                    }
                    StaggeredDeckChild(
                        delayMillis = staggerDelayMs,
                        reduced = reduced,
                        mode = motion.mode,
                        speed = motion.speed,
                    ) {
                        expandedItemContent(index, item)
                    }
                }
            }
        }
    }
}

@Composable
private fun StaggeredDeckChild(
    delayMillis: Int,
    reduced: Boolean,
    mode: String,
    speed: String,
    content: @Composable () -> Unit,
) {
    val speedScale = HeikaMotion.speedScale(speed)
    val density = LocalDensity.current
    val slideDistancePx = with(density) { 14.dp.toPx() }
    val progress = remember { Animatable(if (reduced) 1f else 0f) }

    LaunchedEffect(reduced, delayMillis, mode, speed) {
        if (reduced) {
            progress.snapTo(1f)
            return@LaunchedEffect
        }
        if (delayMillis > 0) delay(delayMillis.toLong())
        progress.animateTo(
            targetValue = 1f,
            animationSpec = spring(
                dampingRatio = HeikaMotion.bouncyDamping,
                stiffness = (HeikaMotion.bouncyStiffness / speedScale).coerceIn(220f, 880f),
            ),
        )
    }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .graphicsLayer {
                val p = progress.value
                translationY = (1f - p) * slideDistancePx
                alpha = p.coerceIn(0f, 1f)
            },
    ) {
        content()
    }
}
