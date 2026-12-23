package com.heika.nativeapp.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt

private data class WelcomeTourStep(
    val id: String,
    val badge: String,
    val title: String,
    val description: String,
    val route: String?,
    val discoveryChannel: String? = null,
    val targetKey: String? = null,
    val pills: List<String> = emptyList(),
    val showLayoutToggle: Boolean = false,
    val isFinalGift: Boolean = false,
)

private val WELCOME_TOUR_STEPS = listOf(
    WelcomeTourStep(
        id = "home",
        badge = "01 / 07 · 黑卡翻刊主页",
        title = "每天 5 张精选黑卡，翻完也能自由逛",
        description = "眼前就是真实的黑卡主页。每天优先为你翻开精选内容；下方可随时切换发现页双列瀑布流或单列卡片样式。",
        route = "home",
        targetKey = "today-facet",
        showLayoutToggle = true,
    ),
    WelcomeTourStep(
        id = "discover",
        badge = "02 / 07 · 发现与频道",
        title = "精选、AI、合集与商城一键直达",
        description = "顶部频道栏聚合了黑卡全部核心版块，支持按分类、话题与多维排序随时发现好内容。",
        route = "discovery",
        discoveryChannel = "community",
        targetKey = "discover-tabs",
        pills = listOf("精选内容", "话题筛选", "多维排序"),
    ),
    WelcomeTourStep(
        id = "ai",
        badge = "03 / 07 · AI 内容专区",
        title = "黑卡 AI 内容流与资源空间",
        description = "这里聚合 AI 前沿动态、热门 AI 合集与实战教程，并可直达 AI 资源中心按 Agent / Skills / Prompt 分类检索。",
        route = "discovery",
        discoveryChannel = "ai",
        targetKey = "ai-featured",
        pills = listOf("AI 前沿", "热门合集", "AI 资源中心"),
    ),
    WelcomeTourStep(
        id = "series",
        badge = "04 / 07 · 专题合集",
        title = "系统化专题合集，一键订阅追更",
        description = "创作者会把同主题好内容整理成系列合集，支持整套收藏与订阅更新，告别零散翻找。",
        route = "discovery",
        discoveryChannel = "series",
        targetKey = "series-featured",
        pills = listOf("编辑精选", "一键订阅", "系统化阅读"),
    ),
    WelcomeTourStep(
        id = "explore",
        badge = "05 / 07 · 探索与福利",
        title = "探索日历、每日任务与福利中心",
        description = "这里汇总你的连续翻卡日历、每日任务与月度回望，点击高亮卡片即可进入「福利中心」领应用黑卡币与会员权益。",
        route = "web/explore-center",
        targetKey = "explore-welfare",
        pills = listOf("探索日历", "每日任务", "福利中心"),
    ),
    WelcomeTourStep(
        id = "apps",
        badge = "06 / 07 · 黑卡应用中心",
        title = "独立精品应用，免登录也能先体验",
        description = "汇集编辑精选与独立开发者作品，支持应用黑卡币抵扣；未登录访客每日也可免费获取 2 款应用。",
        route = "apps-home",
        targetKey = "apps-showcase",
        pills = listOf("编辑精选", "应用黑卡币", "访客体验"),
    ),
    WelcomeTourStep(
        id = "gift",
        badge = "07 / 07 · 福利中心新人见面礼",
        title = "一切就绪，别忘了领取你的新人礼",
        description = "进入「福利中心」即可手动激活新人 7 天 Pro 会员，每周签到领 200 应用黑卡币，学生认证还可额外享 90 天 Pro。",
        route = null,
        targetKey = null,
        isFinalGift = true,
    ),
)

@Composable
fun WelcomeTourOverlay(
    visible: Boolean,
    registry: TourTargetRegistry,
    feedLayout: String,
    onSetFeedLayout: (String) -> Unit,
    onNavigateRoute: (String) -> Unit,
    onOpenWelfare: () -> Unit,
    onFinish: (goHome: Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (!visible) return

    var stepIndex by remember { mutableIntStateOf(0) }
    val step = WELCOME_TOUR_STEPS[stepIndex.coerceIn(0, WELCOME_TOUR_STEPS.lastIndex)]

    LaunchedEffect(stepIndex) {
        step.route?.let(onNavigateRoute)
        if (step.discoveryChannel != null) {
            registry.requestedDiscoveryChannel.value = step.discoveryChannel
        }
    }

    BackHandler(enabled = true) {
        if (stepIndex > 0) stepIndex -= 1 else onFinish(false)
    }

    val gold = Color(0xFFD4B572)
    val cardBg = Color(0xFF15161A)
    val cardBorder = gold.copy(alpha = 0.34f)
    val inkPrimary = Color(0xFFF5F3EE)
    val inkMuted = Color(0xFFA8A39B)
    val surfacePill = Color(0xFF212329)

    val density = LocalDensity.current
    val padPx = with(density) { 8.dp.toPx() }
    val gapPx = with(density) { 14.dp.toPx() }
    val edgePadPx = with(density) { 16.dp.toPx() }
    val topSafePx = with(density) { 48.dp.toPx() }
    val bottomSafePx = with(density) { 36.dp.toPx() }

    val rawRect: Rect? = step.targetKey?.let { registry[it] }

    BoxWithConstraints(
        modifier = modifier
            .fillMaxSize()
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = {},
            ),
    ) {
        val screenW = with(density) { maxWidth.toPx() }
        val screenH = with(density) { maxHeight.toPx() }

        val targetRect = remember(rawRect, screenW, screenH) {
            rawRect?.let { r ->
                Rect(
                    left = (r.left - padPx).coerceIn(6f, screenW - 6f),
                    top = (r.top - padPx).coerceIn(6f, screenH - 6f),
                    right = (r.right + padPx).coerceIn(6f, screenW - 6f),
                    bottom = (r.bottom + padPx).coerceIn(6f, screenH - 6f),
                )
            }
        }

        val animSpec = tween<Float>(durationMillis = 300, easing = FastOutSlowInEasing)
        val hasSpot = targetRect != null && !step.isFinalGift && targetRect.width > 8f && targetRect.height > 8f
        val spotLeft by animateFloatAsState(if (hasSpot) targetRect!!.left else screenW * 0.5f, animSpec, label = "tour-l")
        val spotTop by animateFloatAsState(if (hasSpot) targetRect!!.top else screenH * 0.5f, animSpec, label = "tour-t")
        val spotRight by animateFloatAsState(if (hasSpot) targetRect!!.right else screenW * 0.5f, animSpec, label = "tour-r")
        val spotBottom by animateFloatAsState(if (hasSpot) targetRect!!.bottom else screenH * 0.5f, animSpec, label = "tour-b")

        // 全屏暗幕 + 真实聚光灯镂空框
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer(compositingStrategy = CompositingStrategy.Offscreen),
        ) {
            drawRect(color = Color.Black.copy(alpha = 0.74f))
            if (hasSpot && spotRight > spotLeft + 4f && spotBottom > spotTop + 4f) {
                val r = CornerRadius(16.dp.toPx(), 16.dp.toPx())
                val topLeft = Offset(spotLeft, spotTop)
                val size = Size(spotRight - spotLeft, spotBottom - spotTop)
                drawRoundRect(
                    color = Color.Transparent,
                    topLeft = topLeft,
                    size = size,
                    cornerRadius = r,
                    blendMode = BlendMode.Clear,
                )
                drawRoundRect(
                    color = gold.copy(alpha = 0.88f),
                    topLeft = topLeft,
                    size = size,
                    cornerRadius = r,
                    style = Stroke(width = 1.6.dp.toPx()),
                )
            }
        }

        // 动态测量浮窗高度，自动决定放在高亮框下方还是上方
        var cardHeightPx by remember { mutableIntStateOf(0) }
        val estimatedCardH = if (cardHeightPx > 0) cardHeightPx.toFloat() else with(density) { 260.dp.toPx() }

        val placeBelow = if (!hasSpot) {
            true
        } else {
            val spaceBelow = screenH - spotBottom - bottomSafePx
            val spaceAbove = spotTop - topSafePx
            spaceBelow >= estimatedCardH + gapPx || spaceBelow >= spaceAbove
        }

        val cardTopPx = if (step.isFinalGift || !hasSpot) {
            ((screenH - estimatedCardH) / 2f).coerceIn(topSafePx, (screenH - estimatedCardH - bottomSafePx).coerceAtLeast(topSafePx))
        } else if (placeBelow) {
            (spotBottom + gapPx).coerceIn(topSafePx, (screenH - estimatedCardH - bottomSafePx).coerceAtLeast(topSafePx))
        } else {
            (spotTop - gapPx - estimatedCardH).coerceIn(topSafePx, (screenH - estimatedCardH - bottomSafePx).coerceAtLeast(topSafePx))
        }

        val animatedCardTop by animateFloatAsState(cardTopPx, animSpec, label = "tour-card-y")
        val arrowCenterX = if (hasSpot) {
            ((spotLeft + spotRight) / 2f).coerceIn(edgePadPx + 28f, screenW - edgePadPx - 28f)
        } else {
            screenW / 2f
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .offset { IntOffset(0, animatedCardTop.roundToInt()) }
                .padding(horizontal = 16.dp)
                .onSizeChanged { cardHeightPx = it.height },
        ) {
            // 顶部指向高亮框的金色三角箭头（卡片位于聚光灯下方时显示）
            if (hasSpot && placeBelow) {
                Canvas(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(9.dp),
                ) {
                    val cx = (arrowCenterX - edgePadPx).coerceIn(22.dp.toPx(), size.width - 22.dp.toPx())
                    val halfW = 9.dp.toPx()
                    val path = Path().apply {
                        moveTo(cx, 0f)
                        lineTo(cx - halfW, size.height)
                        lineTo(cx + halfW, size.height)
                        close()
                    }
                    drawPath(path, color = cardBg)
                    drawLine(gold.copy(alpha = 0.72f), Offset(cx - halfW, size.height), Offset(cx, 0f), strokeWidth = 1.2.dp.toPx())
                    drawLine(gold.copy(alpha = 0.72f), Offset(cx, 0f), Offset(cx + halfW, size.height), strokeWidth = 1.2.dp.toPx())
                }
            }

            // 主说明卡片
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(cardBg)
                    .border(1.dp, cardBorder, RoundedCornerShape(20.dp))
                    .padding(horizontal = 18.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // 顶行：步骤徽章 + 关闭按钮
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(gold.copy(alpha = 0.14f))
                            .border(0.8.dp, gold.copy(alpha = 0.35f), RoundedCornerShape(999.dp))
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(
                            HeikaIcons.Sparkles,
                            contentDescription = null,
                            tint = gold,
                            modifier = Modifier.size(12.dp),
                        )
                        Text(
                            step.badge,
                            color = gold,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(28.dp)
                            .clip(CircleShape)
                            .background(surfacePill)
                            .clickable { onFinish(false) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("✕", color = inkMuted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    }
                }

                // 标题与说明
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        step.title,
                        color = inkPrimary,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        lineHeight = 23.sp,
                    )
                    Text(
                        step.description,
                        color = inkMuted,
                        fontSize = 13.sp,
                        lineHeight = 19.sp,
                    )
                }

                // Step 1：布局即时切换按钮
                if (step.showLayoutToggle) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        TourToggleChip(
                            label = "双列瀑布流",
                            active = feedLayout != "single",
                            gold = gold,
                            surface = surfacePill,
                            inkPrimary = inkPrimary,
                            inkMuted = inkMuted,
                            modifier = Modifier.weight(1f),
                            onClick = { onSetFeedLayout("waterfall") },
                        )
                        TourToggleChip(
                            label = "单列卡片流",
                            active = feedLayout == "single",
                            gold = gold,
                            surface = surfacePill,
                            inkPrimary = inkPrimary,
                            inkMuted = inkMuted,
                            modifier = Modifier.weight(1f),
                            onClick = { onSetFeedLayout("single") },
                        )
                    }
                }

                // 功能标签胶囊
                if (step.pills.isNotEmpty()) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        step.pills.forEach { pill ->
                            Text(
                                pill,
                                color = inkPrimary.copy(alpha = 0.85f),
                                fontSize = 11.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(surfacePill)
                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    }
                }

                // Step 7 专属：新人礼双按钮
                if (step.isFinalGift) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(gold.copy(alpha = 0.08f))
                            .border(0.8.dp, gold.copy(alpha = 0.28f), RoundedCornerShape(14.dp))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text("新用户专享 · 手动随时激活", color = gold, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                        Text("免费领取 7 天 Pro 会员 + 每周签到 200 应用币", color = inkPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(gold)
                                .clickable {
                                    onFinish(false)
                                    onOpenWelfare()
                                }
                                .padding(vertical = 11.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("去福利中心领 7 天 Pro", color = Color(0xFF14120E), fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(surfacePill)
                                .clickable { onFinish(true) }
                                .padding(vertical = 10.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("直接开始翻卡 →", color = inkPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                } else {
                    // 底部：可点击 7 步进度点 + 上一步 / 下一步
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            WELCOME_TOUR_STEPS.indices.forEach { idx ->
                                val active = idx == stepIndex
                                Box(
                                    modifier = Modifier
                                        .height(6.dp)
                                        .width(if (active) 18.dp else 6.dp)
                                        .clip(CircleShape)
                                        .background(if (active) gold else Color.White.copy(alpha = 0.24f))
                                        .clickable { stepIndex = idx },
                                )
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (stepIndex > 0) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(surfacePill)
                                        .clickable { stepIndex -= 1 }
                                        .padding(horizontal = 12.dp, vertical = 7.dp),
                                ) {
                                    Text("上一步", color = inkPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                                }
                            }
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(gold)
                                    .clickable {
                                        if (stepIndex < WELCOME_TOUR_STEPS.lastIndex) stepIndex += 1
                                        else onFinish(true)
                                    }
                                    .padding(horizontal = 14.dp, vertical = 7.dp),
                            ) {
                                Text("下一步 →", color = Color(0xFF14120E), fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            // 底部指向高亮框的金色三角箭头（卡片位于聚光灯上方时显示）
            if (hasSpot && !placeBelow) {
                Canvas(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(9.dp),
                ) {
                    val cx = (arrowCenterX - edgePadPx).coerceIn(22.dp.toPx(), size.width - 22.dp.toPx())
                    val halfW = 9.dp.toPx()
                    val path = Path().apply {
                        moveTo(cx - halfW, 0f)
                        lineTo(cx + halfW, 0f)
                        lineTo(cx, size.height)
                        close()
                    }
                    drawPath(path, color = cardBg)
                    drawLine(gold.copy(alpha = 0.72f), Offset(cx - halfW, 0f), Offset(cx, size.height), strokeWidth = 1.2.dp.toPx())
                    drawLine(gold.copy(alpha = 0.72f), Offset(cx, size.height), Offset(cx + halfW, 0f), strokeWidth = 1.2.dp.toPx())
                }
            }
        }
    }
}

@Composable
private fun TourToggleChip(
    label: String,
    active: Boolean,
    gold: Color,
    surface: Color,
    inkPrimary: Color,
    inkMuted: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(11.dp))
            .background(if (active) gold.copy(alpha = 0.16f) else surface)
            .border(
                width = 1.dp,
                color = if (active) gold.copy(alpha = 0.72f) else Color.White.copy(alpha = 0.08f),
                shape = RoundedCornerShape(11.dp),
            )
            .clickable(onClick = onClick)
            .padding(vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = if (active) gold else inkMuted.copy(alpha = 0.9f),
            fontSize = 12.5.sp,
            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
        )
    }
}
