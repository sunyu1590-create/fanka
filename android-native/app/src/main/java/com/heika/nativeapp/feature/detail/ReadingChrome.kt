package com.heika.nativeapp.feature.detail

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.graphics.Color
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import com.heika.nativeapp.ui.performHeikaHaptic
import com.heika.nativeapp.ui.LocalHeikaMotion
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.compose.foundation.layout.PaddingValues
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.HeikaReadingPalette
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.MdHeading
import com.heika.nativeapp.ui.heikaReadingPalette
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
    progress: Float,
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
    val dark = com.heika.nativeapp.ui.LocalHeikaDark.current
    val animated by animateFloatAsState(progress.coerceIn(0f, 1f), tween(160), label = "reading-progress")
    val isScrolled = progress > 0.02f
    val barBgAlpha by animateFloatAsState(
        targetValue = if (isScrolled) (if (dark) 0.56f else 0f) else 0f,
        animationSpec = tween(220),
        label = "reading-topbar-bg",
    )
    Column(modifier.fillMaxWidth().zIndex(2f)) {
        Box(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = if (dark && isScrolled) 8.dp else 0.dp, vertical = if (dark && isScrolled) 2.dp else 0.dp)
                .clip(RoundedCornerShape(if (dark && isScrolled) 22.dp else 0.dp))
                .background(if (dark) Color(0xFF101216).copy(alpha = barBgAlpha) else Color.Transparent)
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
                    glassEnabled = true,
                ) {
                    Icon(HeikaIcons.Back, contentDescription = "返回", tint = palette.title, modifier = Modifier.size(19.dp))
                }
                Spacer(Modifier.weight(1f))
                if (showToc) {
                    HeikaLiquidGlassIconButton(
                        onClick = onToc,
                        hazeState = hazeState,
                        size = 40.dp,
                        glassEnabled = true,
                    ) {
                        Icon(HeikaIcons.List, contentDescription = "文章目录", tint = palette.title, modifier = Modifier.size(18.dp))
                    }
                }
                trailing(true)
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
            Box(Modifier.fillMaxWidth().height(1.5.dp).background(palette.progressTrack)) {
                Box(
                    Modifier
                        .fillMaxWidth(animated)
                        .height(1.5.dp)
                        .background(palette.accent),
                )
            }
        }
    }
}

/** 目录面板：完全实心，三级缩进，当前章节用品牌色标记。 */
@Composable
fun ReadingTocSheet(
    headings: List<MdHeading>,
    currentOrdinal: Int,
    onSelect: (MdHeading) -> Unit,
    onClose: () -> Unit,
    customPalette: HeikaReadingPalette? = null,
) {
    val palette = customPalette ?: heikaReadingPalette()
    Box(Modifier.fillMaxSize().zIndex(21f)) {
        Box(
            Modifier.fillMaxSize().background(androidx.compose.ui.graphics.Color.Black.copy(alpha = .36f))
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = onClose),
        )
        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                .clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp))
                .background(palette.panel)
                .navigationBarsPadding(),
        ) {
            Box(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 4.dp), contentAlignment = Alignment.Center) {
                Box(Modifier.width(38.dp).height(4.dp).clip(RoundedCornerShape(999.dp)).background(palette.line))
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("目录", Modifier.weight(1f), color = palette.title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                Text("${headings.size} 节", color = palette.muted, fontSize = 11.sp)
                Box(Modifier.size(32.dp).padding(start = 8.dp), contentAlignment = Alignment.Center) {
                    Icon(
                        HeikaIcons.Close,
                        contentDescription = "关闭目录",
                        tint = palette.muted,
                        modifier = Modifier.size(17.dp).clickable(onClick = onClose),
                    )
                }
            }
            LazyColumn(Modifier.fillMaxWidth().heightIn(max = 420.dp), contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 6.dp)) {
                items(headings, key = { "${it.ordinal}-${it.text}" }) { heading ->
                    val active = heading.ordinal == currentOrdinal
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
            contentPadding = PaddingValues(horizontal = 14.dp),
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
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(HeikaIcons.Comment, contentDescription = null, tint = palette.muted, modifier = Modifier.size(18.dp))
                Text("说说你的想法…", color = palette.muted, fontSize = 13.sp, modifier = Modifier.weight(1f))
                if (commentCount > 0) Text("$commentCount", color = palette.muted, fontSize = 11.sp)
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
                // 左侧评论入口已承载「看评论」，右侧不再重复放评论图标。
                DockAction(
                    if (liked) HeikaIcons.LikeFilled else HeikaIcons.LikeOutline,
                    "点赞",
                    liked,
                    likeSending,
                    onLike,
                    count = likeCount,
                    customPalette = palette,
                )
                DockAction(if (saved) HeikaIcons.SaveFilled else HeikaIcons.SaveOutline, "收藏", saved, saveSending, onSave, customPalette = palette)
                DockAction(HeikaIcons.Share, "分享", false, false, onShare, customPalette = palette)
            }
        }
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
    customPalette: HeikaReadingPalette? = null,
) {
    val palette = customPalette ?: heikaReadingPalette()
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed) .9f else 1f, tween(120), label = "dock-$label")
    val haptics = LocalHapticFeedback.current
    val hapticEnabled = LocalHeikaMotion.current.haptics
    Row(
        Modifier.height(42.dp)
            .clip(RoundedCornerShape(21.dp))
            .clickable(enabled = !sending, interactionSource = source, indication = null) {
                performHeikaHaptic(haptics, hapticEnabled)
                onClick()
            }
            .padding(horizontal = if (count != null) 8.dp else 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        if (sending) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 1.8.dp, color = palette.accent)
        else Icon(
            icon,
            contentDescription = label,
            tint = if (selected) palette.accent else palette.secondary,
            modifier = Modifier.size(20.dp).graphicsLayer { scaleX = scale; scaleY = scale },
        )
        if (count != null && count > 0) Text(
            "$count",
            color = if (selected) palette.accent else palette.muted,
            fontSize = 11.sp,
        )
    }
}
