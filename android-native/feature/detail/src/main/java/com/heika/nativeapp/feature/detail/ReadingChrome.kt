package com.heika.nativeapp.feature.detail

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.zIndex
import androidx.compose.foundation.layout.PaddingValues
import com.heika.nativeapp.core.ui.R as CoreUiR
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.HeikaReadingPalette
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.MdHeading
import com.heika.nativeapp.ui.heikaLikePop
import com.heika.nativeapp.ui.heikaReadingPalette
import com.heika.nativeapp.ui.performHeikaHaptic
import com.heika.nativeapp.ui.rememberMotionReduced
import dev.chrisbanes.haze.HazeState

/**
 * 详情页顶栏：实心底色 + 轻微模糊，不再用「从顶部往下淡出」的大渐变。
 *
 * 渐变是过去用来压封面亮部的，但它同时把正文顶部一起糊掉了；现在顶栏就是
 * 一条实心条，模糊只作用在它自己身上，正文滚到下面时不会透色。
 */
@Composable
fun ReadingTopBar(
    brand: String,
    progress: () -> Float,
    showToc: Boolean,
    showProgress: Boolean = true,
    onBack: () -> Unit,
    onToc: () -> Unit,
    trailing: @Composable (glassEnabled: Boolean) -> Unit,
    modifier: Modifier = Modifier,
    customPalette: HeikaReadingPalette? = null,
    hazeState: HazeState? = null,
) {
    val palette = customPalette ?: heikaReadingPalette()
    val glassActive = com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled()
    Column(modifier.fillMaxWidth().zIndex(2f)) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(58.dp),
        ) {
            Row(
                Modifier.fillMaxSize().padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                HeikaLiquidGlassIconButton(
                    onClick = onBack,
                    hazeState = hazeState,
                    size = 40.dp,
                    glassEnabled = glassActive,
                ) {
                    Icon(HeikaIcons.Back, contentDescription = HeikaLocale.t("返回"), tint = palette.title, modifier = Modifier.size(19.dp))
                }
                Spacer(Modifier.weight(1f))
                if (showToc) {
                    HeikaLiquidGlassIconButton(
                        onClick = onToc,
                        hazeState = hazeState,
                        size = 40.dp,
                        glassEnabled = glassActive,
                    ) {
                        Icon(HeikaIcons.List, contentDescription = HeikaLocale.t("文章目录"), tint = palette.title, modifier = Modifier.size(18.dp))
                    }
                }
                trailing(glassActive)
            }
            com.heika.nativeapp.ui.HeikaLiquidGlassBox(
                hazeState = hazeState,
                modifier = Modifier.align(Alignment.Center),
                tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
                shape = androidx.compose.foundation.shape.CircleShape,
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                contentAlignment = Alignment.Center,
                refractionHeight = 7.dp,
                refractionAmount = 9.dp,
                dispersionAmount = 1.2.dp,
                shadowElevation = 0.dp,
            ) {
                Text(
                    brand,
                    color = palette.title,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.1.sp,
                    maxLines = 1,
                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                )
            }
        }
        if (showProgress) {
            // 进度只在绘制阶段读取滚动状态，滚动时不会触发整页重组。
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(1.5.dp)
                    .background(palette.progressTrack)
                    .drawBehind {
                        val p = progress().coerceIn(0f, 1f)
                        if (p > 0f) {
                            drawRect(
                                color = palette.accent,
                                size = androidx.compose.ui.geometry.Size(size.width * p, size.height),
                            )
                        }
                    },
            )
        }
    }
}

/** 目录面板：完全实心，三级缩进，当前章节用品牌色标记。 */
@Composable
fun ReadingTocSheet(
    headings: List<MdHeading>,
    currentOrdinal: () -> Int,
    onSelect: (MdHeading) -> Unit,
    onClose: () -> Unit,
    customPalette: HeikaReadingPalette? = null,
) {
    val palette = customPalette ?: heikaReadingPalette()
    com.heika.nativeapp.ui.HeikaBottomSheetHost(
        visible = true,
        onDismiss = onClose,
        scrimAlpha = 0.36f,
        modifier = Modifier.zIndex(21f),
    ) { requestDismiss ->
        Column(
            Modifier.fillMaxWidth()
                .clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp))
                .background(palette.panel)
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                .navigationBarsPadding(),
        ) {
            Box(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 4.dp), contentAlignment = Alignment.Center) {
                Box(Modifier.width(38.dp).height(4.dp).clip(RoundedCornerShape(999.dp)).background(palette.line))
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(HeikaLocale.t("目录"), Modifier.weight(1f), color = palette.title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                Text(HeikaLocale.t("${headings.size} 节"), color = palette.muted, fontSize = 11.sp)
                Box(Modifier.size(32.dp).padding(start = 8.dp), contentAlignment = Alignment.Center) {
                    Icon(
                        HeikaIcons.Close,
                        contentDescription = HeikaLocale.t("关闭目录"),
                        tint = palette.muted,
                        modifier = Modifier.size(17.dp).clickable(onClick = requestDismiss),
                    )
                }
            }
            LazyColumn(Modifier.fillMaxWidth().heightIn(max = 420.dp), contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 6.dp)) {
                items(headings, key = { "${it.ordinal}-${it.text}" }) { heading ->
                    val activeOrdinal = currentOrdinal()
                    val active = heading.ordinal == activeOrdinal
                    Row(
                        Modifier.fillMaxWidth()
                            .clickable { onSelect(heading) }
                            .padding(start = (18 + (heading.level - 1) * 14).dp, end = 18.dp, top = 10.dp, bottom = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            heading.text,
                            color = if (active) palette.accent else palette.body,
                            fontSize = if (heading.level == 1) 14.sp else 13.sp,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        if (active) Box(Modifier.width(3.dp).height(14.dp).clip(RoundedCornerShape(2.dp)).background(palette.accent))
                    }
                }
            }
        }
    }
}

/**
 * 底部常驻操作栏：黑色微模糊，复用主底栏的 haze 材质，但把底色压到接近实心，
 * 保证按钮始终清晰、正文不会从操作栏里透出来。
 */
@Composable
fun ReadingDock(
    commentCount: Int,
    liked: Boolean,
    likeCount: Int,
    saved: Boolean,
    likeSending: Boolean,
    saveSending: Boolean,
    onComment: () -> Unit,
    onInput: () -> Unit,
    onLike: () -> Unit,
    onSave: () -> Unit,
    onShare: () -> Unit,
    modifier: Modifier = Modifier,
    customPalette: HeikaReadingPalette? = null,
    hazeState: HazeState? = null,
    hasBgm: Boolean = false,
    bgmExpanded: Boolean = false,
    bgmPlaying: Boolean = false,
    bgmBuffering: Boolean = false,
    bgmBufferedPct: Int? = null,
    onToggleBgmPanel: () -> Unit = {},
) {
    val palette = customPalette ?: heikaReadingPalette()
    val dark = LocalHeikaDark.current
    val dockShape = RoundedCornerShape(25.dp)
    val dockAlpha = if (dark) 0.58f else 0.70f
    Row(
        modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        HeikaLiquidGlassBox(
            hazeState = hazeState,
            modifier = Modifier
                .weight(1f)
                .height(50.dp)
                .clip(dockShape)
                .clickable(onClick = onInput),
            tier = LiquidGlassTier.Navigation,
            shape = dockShape,
            contentPadding = PaddingValues(horizontal = if (hasBgm) 12.dp else 14.dp),
            glassColor = palette.dockBackground,
            tintAlpha = dockAlpha,
            blurRadius = 20.dp,
            refractionHeight = 6.dp,
            refractionAmount = 7.dp,
            vibrancy = 1.12f,
            borderColor = palette.dockBorder,
            shadowElevation = 6.dp,
        ) {
            Row(
                Modifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Icon(HeikaIcons.Comment, contentDescription = null, tint = palette.muted, modifier = Modifier.size(18.dp))
                Text(
                    HeikaLocale.t("说说你的想法…"),
                    color = palette.muted,
                    fontSize = 13.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (commentCount > 0) Text(
                    "$commentCount",
                    color = palette.muted,
                    fontSize = 11.sp,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
        HeikaLiquidGlassBox(
            hazeState = hazeState,
            modifier = Modifier.height(50.dp),
            tier = LiquidGlassTier.Navigation,
            shape = dockShape,
            contentPadding = PaddingValues(horizontal = 4.dp),
            glassColor = palette.dockBackground,
            tintAlpha = dockAlpha,
            blurRadius = 20.dp,
            refractionHeight = 6.dp,
            refractionAmount = 7.dp,
            vibrancy = 1.12f,
            borderColor = palette.dockBorder,
            shadowElevation = 6.dp,
        ) {
            Row(
                Modifier.height(50.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                DockAction(
                    if (liked) HeikaIcons.LikeFilled else HeikaIcons.LikeOutline,
                    "点赞",
                    liked,
                    likeSending,
                    onLike,
                    count = likeCount,
                    compact = hasBgm,
                    customPalette = palette,
                )
                DockAction(
                    if (saved) HeikaIcons.SaveFilled else HeikaIcons.SaveOutline,
                    HeikaLocale.t("收藏"),
                    saved,
                    saveSending,
                    onSave,
                    compact = hasBgm,
                    customPalette = palette,
                )
                DockAction(
                    HeikaIcons.Share,
                    HeikaLocale.t("分享"),
                    false,
                    false,
                    onShare,
                    compact = hasBgm,
                    customPalette = palette,
                )
                if (hasBgm) {
                    Box(
                        Modifier
                            .padding(horizontal = 2.dp)
                            .width(0.6.dp)
                            .height(18.dp)
                            .background(palette.line.copy(alpha = 0.9f)),
                    )
                    DockBgmToggleButton(
                        expanded = bgmExpanded,
                        playing = bgmPlaying,
                        buffering = bgmBuffering,
                        bufferedPct = bgmBufferedPct,
                        palette = palette,
                        onClick = onToggleBgmPanel,
                    )
                }
            }
        }
    }
}

@Composable
private fun DockBgmToggleButton(
    expanded: Boolean,
    playing: Boolean,
    buffering: Boolean,
    bufferedPct: Int?,
    palette: HeikaReadingPalette,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val haptics = LocalHapticFeedback.current
    val hapticEnabled = LocalHeikaMotion.current.haptics
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val pressScale by animateFloatAsState(if (pressed) 0.88f else 1f, tween(95), label = "dock-bgm-press")
    val bgmPrimary = if (dark) Color(0xFFFFFFFF) else Color(0xFF141414)
    val bgmTrack = if (dark) Color.White.copy(alpha = 0.22f) else Color.Black.copy(alpha = 0.16f)
    val musicIcon = ImageVector.vectorResource(CoreUiR.drawable.ic_ip_music)
    val highlightAlpha by animateFloatAsState(
        targetValue = when {
            expanded -> if (dark) 0.22f else 0.14f
            playing || buffering -> if (dark) 0.14f else 0.08f
            else -> 0f
        },
        animationSpec = tween(180),
        label = "dock-bgm-bg",
    )
    val iconTint = if (expanded || playing || buffering) bgmPrimary else palette.secondary
    Box(
        modifier = Modifier
            .size(38.dp)
            .clip(CircleShape)
            .background(bgmPrimary.copy(alpha = highlightAlpha))
            .clickable(interactionSource = source, indication = null) {
                performHeikaHaptic(haptics, hapticEnabled)
                onClick()
            }
            .graphicsLayer {
                scaleX = pressScale
                scaleY = pressScale
            },
        contentAlignment = Alignment.Center,
    ) {
        if (buffering) {
            if (bufferedPct != null && bufferedPct in 1..99) {
                CircularProgressIndicator(
                    progress = { bufferedPct / 100f },
                    modifier = Modifier.size(28.dp),
                    color = bgmPrimary,
                    trackColor = bgmTrack,
                    strokeWidth = 1.6.dp,
                )
            } else {
                CircularProgressIndicator(
                    modifier = Modifier.size(28.dp),
                    color = bgmPrimary,
                    trackColor = bgmTrack,
                    strokeWidth = 1.6.dp,
                )
            }
        }
        Icon(
            imageVector = musicIcon,
            contentDescription = if (expanded) HeikaLocale.t("收起背景音乐") else HeikaLocale.t("展开背景音乐"),
            tint = iconTint,
            modifier = Modifier.size(18.dp),
        )
    }
}

private fun formatDetailBgmTime(ms: Long): String {
    val totalSec = (ms.coerceAtLeast(0L) / 1000L).toInt()
    return "%02d:%02d".format(totalSec / 60, totalSec % 60)
}

@Composable
fun ExpandableDetailBgmBar(
    expanded: Boolean,
    title: String,
    isPlaying: Boolean,
    isBuffering: Boolean,
    bufferedPct: Int?,
    readyFlashSeq: Int,
    error: String?,
    positionMs: Long,
    durationMs: Long,
    volume: Float,
    muted: Boolean,
    volumeExpanded: Boolean,
    onTogglePlayPause: () -> Unit,
    onRetry: () -> Unit,
    onScrubbingChange: (Boolean) -> Unit,
    onSeekTo: (Long) -> Unit,
    onToggleVolumeExpanded: () -> Unit,
    onToggleMute: () -> Unit,
    onVolumeChange: (Float) -> Unit,
    onCollapse: () -> Unit,
    modifier: Modifier = Modifier,
    customPalette: HeikaReadingPalette? = null,
    hazeState: HazeState? = null,
) {
    val palette = customPalette ?: heikaReadingPalette()
    val dark = LocalHeikaDark.current
    val reduced = rememberMotionReduced()
    val density = LocalDensity.current
    val enterTransition = if (reduced) {
        fadeIn(tween(100))
    } else {
        expandHorizontally(
            expandFrom = Alignment.End,
            animationSpec = spring(dampingRatio = 0.78f, stiffness = 340f),
        ) + scaleIn(
            initialScale = 0.86f,
            transformOrigin = TransformOrigin(1f, 1f),
            animationSpec = spring(dampingRatio = 0.78f, stiffness = 340f),
        ) + fadeIn(tween(180))
    }
    val exitTransition = if (reduced) {
        fadeOut(tween(90))
    } else {
        shrinkHorizontally(
            shrinkTowards = Alignment.End,
            animationSpec = spring(dampingRatio = 0.88f, stiffness = 420f),
        ) + scaleOut(
            targetScale = 0.88f,
            transformOrigin = TransformOrigin(1f, 1f),
            animationSpec = tween(150),
        ) + fadeOut(tween(130))
    }

    AnimatedVisibility(
        visible = expanded,
        enter = enterTransition,
        exit = exitTransition,
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(start = 12.dp, end = 12.dp, bottom = 72.dp),
    ) {
        val barShape = RoundedCornerShape(24.dp)
        val hasError = !error.isNullOrBlank()
        val bgmPrimary = if (dark) Color(0xFFFFFFFF) else Color(0xFF141414)
        val bgmOnPrimary = if (dark) Color(0xFF111111) else Color(0xFFFFFFFF)
        val bgmTrack = if (dark) Color.White.copy(alpha = 0.18f) else Color.Black.copy(alpha = 0.14f)
        val bgmBuffered = if (dark) Color.White.copy(alpha = 0.36f) else Color.Black.copy(alpha = 0.28f)
        val bgmThumbRing = if (dark) Color(0xFF111111).copy(alpha = 0.55f) else Color.White.copy(alpha = 0.72f)
        val bgmError = Color(0xFFE55C65)
        val shimmerAnim = remember { Animatable(-0.6f) }
        var lastReadySeq by remember { mutableIntStateOf(readyFlashSeq) }
        var titleWidthPx by remember { mutableFloatStateOf(0f) }

        LaunchedEffect(readyFlashSeq) {
            if (readyFlashSeq > 0 && readyFlashSeq != lastReadySeq) {
                lastReadySeq = readyFlashSeq
                if (!reduced) {
                    shimmerAnim.snapTo(-0.6f)
                    shimmerAnim.animateTo(1.6f, tween(durationMillis = 620, easing = FastOutSlowInEasing))
                }
            }
        }

        var isScrubbing by remember { mutableStateOf(false) }
        var scrubFraction by remember { mutableFloatStateOf(0f) }
        val displayPosMs = if (isScrubbing && durationMs > 0L) {
            (scrubFraction * durationMs).toLong().coerceIn(0L, durationMs)
        } else positionMs
        val playFraction = when {
            isScrubbing -> scrubFraction.coerceIn(0f, 1f)
            durationMs > 0L -> (positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f)
            else -> 0f
        }
        val bufFraction = if (bufferedPct != null && bufferedPct in 0..100) bufferedPct / 100f else 0f
        val shimmerPos = shimmerAnim.value
        val showShimmer = !hasError && shimmerPos > -0.55f && shimmerPos < 1.55f && titleWidthPx > 0f
        val shimmerBrush = if (showShimmer) {
            val cx = shimmerPos * titleWidthPx
            val band = (titleWidthPx * 0.35f).coerceAtLeast(18f)
            Brush.linearGradient(
                colors = listOf(
                    palette.title.copy(alpha = 0.72f),
                    palette.title,
                    if (dark) Color.White else Color(0xFF111111),
                    palette.title,
                    palette.title.copy(alpha = 0.72f),
                ),
                start = Offset(cx - band, 0f),
                end = Offset(cx + band, 14f),
            )
        } else null

        val statusReadout = when {
            hasError -> HeikaLocale.t("重试")
            isBuffering && bufferedPct != null && bufferedPct in 0..99 -> "$bufferedPct%"
            isBuffering -> HeikaLocale.t("缓冲中")
            durationMs > 0L -> "${formatDetailBgmTime(displayPosMs)} / ${formatDetailBgmTime(durationMs)}"
            else -> formatDetailBgmTime(displayPosMs)
        }
        val bubbleOffsetPx = with(density) { 28.dp.roundToPx() }
        val effectiveVolume = if (muted) 0f else volume.coerceIn(0f, 1f)

        HeikaLiquidGlassBox(
            hazeState = hazeState,
            modifier = Modifier.fillMaxWidth(),
            tier = LiquidGlassTier.Navigation,
            shape = barShape,
            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
            glassColor = palette.dockBackground,
            tintAlpha = if (dark) 0.74f else 0.84f,
            blurRadius = 24.dp,
            refractionHeight = 6.dp,
            refractionAmount = 8.dp,
            vibrancy = 1.15f,
            borderColor = palette.dockBorder,
            shadowElevation = 10.dp,
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                // 1. Play / Pause circular button with loading ring & error retry
                val btnFill = when {
                    hasError -> bgmError.copy(alpha = 0.18f)
                    isPlaying -> bgmPrimary
                    else -> bgmPrimary.copy(alpha = if (dark) 0.16f else 0.10f)
                }
                val btnIconTint = when {
                    hasError -> bgmError
                    isPlaying -> bgmOnPrimary
                    else -> bgmPrimary
                }
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(btnFill)
                        .clickable { if (hasError) onRetry() else onTogglePlayPause() },
                    contentAlignment = Alignment.Center,
                ) {
                    if (isBuffering) {
                        if (bufferedPct != null && bufferedPct in 1..99) {
                            CircularProgressIndicator(
                                progress = { bufferedPct / 100f },
                                modifier = Modifier.size(34.dp),
                                color = bgmPrimary,
                                trackColor = bgmTrack,
                                strokeWidth = 2.dp,
                            )
                        } else {
                            CircularProgressIndicator(
                                modifier = Modifier.size(34.dp),
                                color = bgmPrimary,
                                trackColor = bgmTrack,
                                strokeWidth = 2.dp,
                            )
                        }
                    }
                    when {
                        hasError -> Icon(
                            HeikaIcons.Retry,
                            contentDescription = HeikaLocale.t("重试播放"),
                            tint = btnIconTint,
                            modifier = Modifier.size(16.dp),
                        )
                        isPlaying -> BgmPauseBarsGlyph(
                            color = btnIconTint,
                            modifier = Modifier.size(14.dp),
                        )
                        else -> Icon(
                            HeikaIcons.Play,
                            contentDescription = HeikaLocale.t("播放背景音乐"),
                            tint = btnIconTint,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                }

                // 2. Title + readout + scrubbable progress slider
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            text = title,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            onTextLayout = { titleWidthPx = it.size.width.toFloat() },
                            style = if (shimmerBrush != null) {
                                LocalTextStyle.current.copy(
                                    brush = shimmerBrush,
                                    fontSize = 12.sp,
                                    lineHeight = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                                )
                            } else {
                                LocalTextStyle.current.copy(
                                    color = palette.title,
                                    fontSize = 12.sp,
                                    lineHeight = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                                )
                            },
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            text = statusReadout,
                            maxLines = 1,
                            softWrap = false,
                            style = LocalTextStyle.current.copy(
                                color = if (hasError) bgmError else palette.muted,
                                fontSize = 10.sp,
                                lineHeight = 12.sp,
                                fontWeight = FontWeight.Medium,
                                fontFeatureSettings = "tnum",
                                platformStyle = PlatformTextStyle(includeFontPadding = false),
                            ),
                        )
                    }
                    Box(modifier = Modifier.fillMaxWidth()) {
                        if (isScrubbing && durationMs > 0L) {
                            Popup(
                                alignment = Alignment.TopCenter,
                                offset = IntOffset(0, -bubbleOffsetPx),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(Color(0xE014161D))
                                        .border(0.6.dp, Color.White.copy(alpha = 0.24f), RoundedCornerShape(999.dp))
                                        .padding(horizontal = 8.dp, vertical = 3.dp),
                                ) {
                                    Text(
                                        text = "${formatDetailBgmTime(displayPosMs)} / ${formatDetailBgmTime(durationMs)}",
                                        color = Color.White,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        softWrap = false,
                                        style = LocalTextStyle.current.copy(
                                            fontFeatureSettings = "tnum",
                                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                                        ),
                                    )
                                }
                            }
                        }
                        FineScrubTrack(
                            fraction = playFraction,
                            bufferedFraction = bufFraction,
                            enabled = durationMs > 0L && !hasError,
                            trackColor = bgmTrack,
                            bufferedColor = bgmBuffered,
                            activeColor = bgmPrimary,
                            thumbColor = bgmPrimary,
                            thumbRingColor = bgmThumbRing,
                            onDragStart = { startFrac ->
                                isScrubbing = true
                                scrubFraction = startFrac
                                onScrubbingChange(true)
                            },
                            onDragChange = { nextFrac ->
                                scrubFraction = nextFrac
                            },
                            onDragFinish = { finalFrac ->
                                isScrubbing = false
                                onScrubbingChange(false)
                                if (durationMs > 0L) {
                                    onSeekTo((finalFrac * durationMs).toLong().coerceIn(0L, durationMs))
                                }
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(20.dp),
                        )
                    }
                }

                // 3. Volume icon + expandable inline horizontal volume slider
                Row(verticalAlignment = Alignment.CenterVertically) {
                    AnimatedVisibility(
                        visible = volumeExpanded,
                        enter = if (reduced) fadeIn(tween(80)) else expandHorizontally(
                            expandFrom = Alignment.End,
                            animationSpec = spring(dampingRatio = 0.82f, stiffness = 360f),
                        ) + fadeIn(tween(140)),
                        exit = if (reduced) fadeOut(tween(80)) else shrinkHorizontally(
                            shrinkTowards = Alignment.End,
                            animationSpec = tween(140),
                        ) + fadeOut(tween(110)),
                    ) {
                        Row(
                            modifier = Modifier
                                .padding(end = 2.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(palette.field.copy(alpha = 0.72f))
                                .padding(horizontal = 6.dp, vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(22.dp)
                                    .clip(CircleShape)
                                    .clickable(onClick = onToggleMute),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = if (muted || volume <= 0.01f) HeikaIcons.VolumeOff else HeikaIcons.VolumeOn,
                                    contentDescription = if (muted) HeikaLocale.t("取消静音") else HeikaLocale.t("静音"),
                                    tint = if (muted) palette.muted else bgmPrimary,
                                    modifier = Modifier.size(13.dp),
                                )
                            }
                            FineScrubTrack(
                                fraction = effectiveVolume,
                                bufferedFraction = 0f,
                                enabled = true,
                                trackColor = bgmTrack,
                                bufferedColor = Color.Transparent,
                                activeColor = bgmPrimary,
                                thumbBaseRadiusDp = 4.5f,
                                thumbColor = bgmPrimary,
                                thumbRingColor = bgmThumbRing,
                                onDragStart = { v -> onVolumeChange(v) },
                                onDragChange = { v -> onVolumeChange(v) },
                                onDragFinish = { v -> onVolumeChange(v) },
                                modifier = Modifier
                                    .width(56.dp)
                                    .height(22.dp),
                            )
                        }
                    }
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .background(if (volumeExpanded) bgmPrimary.copy(alpha = if (dark) 0.14f else 0.08f) else Color.Transparent)
                            .clickable(onClick = onToggleVolumeExpanded),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = if (muted || volume <= 0.01f) HeikaIcons.VolumeOff else HeikaIcons.VolumeOn,
                            contentDescription = HeikaLocale.t("音量调节"),
                            tint = if (volumeExpanded) bgmPrimary else palette.secondary,
                            modifier = Modifier.size(16.dp),
                        )
                    }
                }

                // 4. Compact collapse button
                Box(
                    modifier = Modifier
                        .size(28.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onCollapse),
                    contentAlignment = Alignment.Center,
                ) {
                    BgmChevronDownGlyph(
                        color = palette.muted,
                        modifier = Modifier.size(15.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun FineScrubTrack(
    fraction: Float,
    bufferedFraction: Float,
    enabled: Boolean,
    trackColor: Color,
    bufferedColor: Color,
    activeColor: Color,
    thumbBaseRadiusDp: Float = 5f,
    thumbColor: Color = activeColor,
    thumbRingColor: Color = Color.Transparent,
    onDragStart: (Float) -> Unit,
    onDragChange: (Float) -> Unit,
    onDragFinish: (Float) -> Unit,
    modifier: Modifier = Modifier,
) {
    var activeDrag by remember { mutableStateOf(false) }
    val currentEnabled by rememberUpdatedState(enabled)
    val currentOnStart by rememberUpdatedState(onDragStart)
    val currentOnChange by rememberUpdatedState(onDragChange)
    val currentOnFinish by rememberUpdatedState(onDragFinish)
    val thumbScale by animateFloatAsState(if (activeDrag) 1.32f else 1f, tween(110), label = "fine-scrub-thumb")

    Canvas(
        modifier = modifier.pointerInput(Unit) {
            awaitEachGesture {
                val down = awaitFirstDown(requireUnconsumed = false)
                if (!currentEnabled) return@awaitEachGesture
                val widthPx = size.width.toFloat().coerceAtLeast(1f)
                var latestFrac = (down.position.x / widthPx).coerceIn(0f, 1f)
                activeDrag = true
                down.consume()
                currentOnStart(latestFrac)
                try {
                    while (true) {
                        val event = awaitPointerEvent()
                        val change = event.changes.firstOrNull { it.id == down.id }
                            ?: event.changes.firstOrNull()
                            ?: break
                        latestFrac = (change.position.x / widthPx).coerceIn(0f, 1f)
                        change.consume()
                        if (!change.pressed) {
                            currentOnFinish(latestFrac)
                            break
                        }
                        currentOnChange(latestFrac)
                    }
                } finally {
                    activeDrag = false
                }
            }
        },
    ) {
        val hPx = 3.dp.toPx()
        val thumbR = thumbBaseRadiusDp.dp.toPx()
        val trackStart = thumbR
        val trackEnd = (size.width - thumbR).coerceAtLeast(trackStart)
        val trackWidth = (trackEnd - trackStart).coerceAtLeast(1f)
        val centerY = size.height / 2f
        val topY = centerY - hPx / 2f
        val radius = CornerRadius(hPx / 2f, hPx / 2f)

        drawRoundRect(
            color = trackColor,
            topLeft = Offset(trackStart, topY),
            size = Size(trackWidth, hPx),
            cornerRadius = radius,
        )
        val buf = bufferedFraction.coerceIn(0f, 1f)
        if (buf > 0f) {
            drawRoundRect(
                color = bufferedColor,
                topLeft = Offset(trackStart, topY),
                size = Size(trackWidth * buf, hPx),
                cornerRadius = radius,
            )
        }
        val play = fraction.coerceIn(0f, 1f)
        if (play > 0f) {
            drawRoundRect(
                color = activeColor,
                topLeft = Offset(trackStart, topY),
                size = Size(trackWidth * play, hPx),
                cornerRadius = radius,
            )
        }
        if (enabled) {
            val thumbX = trackStart + trackWidth * play
            drawCircle(
                color = activeColor.copy(alpha = 0.20f),
                radius = thumbR * thumbScale * 1.38f,
                center = Offset(thumbX, centerY),
            )
            if (thumbRingColor.alpha > 0f) {
                drawCircle(
                    color = thumbRingColor,
                    radius = thumbR * thumbScale + 1.2.dp.toPx(),
                    center = Offset(thumbX, centerY),
                )
            }
            drawCircle(
                color = thumbColor,
                radius = thumbR * thumbScale,
                center = Offset(thumbX, centerY),
            )
        }
    }
}

@Composable
private fun BgmPauseBarsGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val barW = size.width * 0.26f
        val barH = size.height * 0.84f
        val topY = (size.height - barH) / 2f
        val radius = CornerRadius(barW / 2f, barW / 2f)
        drawRoundRect(color = color, topLeft = Offset(size.width * 0.16f, topY), size = Size(barW, barH), cornerRadius = radius)
        drawRoundRect(color = color, topLeft = Offset(size.width * 0.58f, topY), size = Size(barW, barH), cornerRadius = radius)
    }
}

@Composable
private fun BgmChevronDownGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val path = Path().apply {
            moveTo(size.width * 0.20f, size.height * 0.36f)
            lineTo(size.width * 0.50f, size.height * 0.66f)
            lineTo(size.width * 0.80f, size.height * 0.36f)
        }
        drawPath(
            path = path,
            color = color,
            style = Stroke(width = 1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round),
        )
    }
}

@Composable
private fun DockAction(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    selected: Boolean,
    sending: Boolean,
    onClick: () -> Unit,
    count: Int? = null,
    compact: Boolean = false,
    customPalette: HeikaReadingPalette? = null,
) {
    val palette = customPalette ?: heikaReadingPalette()
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) .88f else 1f, tween(95), label = "dock-$label")
    val haptics = LocalHapticFeedback.current
    val hapticEnabled = LocalHeikaMotion.current.haptics
    val hPad = when {
        compact && count != null -> 6.dp
        compact -> 7.dp
        count != null -> 8.dp
        else -> 10.dp
    }
    Row(
        Modifier.height(42.dp)
            .clip(RoundedCornerShape(21.dp))
            .clickable(enabled = !sending, interactionSource = source, indication = null) {
                performHeikaHaptic(haptics, hapticEnabled)
                onClick()
            }
            .padding(horizontal = hPad),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        if (sending) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 1.8.dp, color = palette.accent)
        else Icon(
            icon,
            contentDescription = label,
            tint = if (selected) palette.accent else palette.secondary,
            modifier = Modifier.size(19.dp).graphicsLayer { scaleX = scale; scaleY = scale }.heikaLikePop(selected),
        )
        if (count != null && count > 0) Text(
            "$count",
            color = if (selected) palette.accent else palette.muted,
            fontSize = 11.sp,
            maxLines = 1,
            softWrap = false,
        )
    }
}
