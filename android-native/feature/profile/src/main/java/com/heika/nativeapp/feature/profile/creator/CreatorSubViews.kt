@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.heika.nativeapp.feature.profile.creator

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.animateIntAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.LocalHeikaMotion

/* ==================== 创作灵感 ==================== */

@Composable
fun CreatorInspirationSection(
    activeTab: CreatorInspirationTab,
    items: List<CreatorInspirationItem>,
    loading: Boolean,
    error: String?,
    message: String?,
    palette: CreatorPalette,
    onTabChange: (CreatorInspirationTab) -> Unit,
    onPublishTopic: (String?) -> Unit,
    onOpenPostById: (String) -> Unit,
    onRetry: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // 4 sub-tabs
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            CreatorInspirationTab.entries.forEach { tab ->
                val active = tab == activeTab
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(if (active) palette.textPrimary else palette.inset)
                        .clickable { onTabChange(tab) }
                        .padding(horizontal = 13.dp, vertical = 7.dp),
                ) {
                    Text(
                        text = tab.label,
                        color = if (active) palette.canvas else palette.textSecondary,
                        fontSize = 12.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                    )
                }
            }
        }

        if (!error.isNullOrBlank()) {
            CreatorCard(
                palette = palette,
                containerColor = palette.redBg,
                borderColor = palette.red.copy(alpha = 0.25f),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(error, color = palette.red, fontSize = 12.sp, modifier = Modifier.weight(1f))
                    Text("重试", color = palette.red, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.clickable(onClick = onRetry))
                }
            }
        }

        if (loading && items.isEmpty()) {
            repeat(4) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(92.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(palette.card),
                )
            }
            return@Column
        }

        if (items.isEmpty()) {
            CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 36.dp, horizontal = 16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(HeikaIcons.Sparkles, contentDescription = null, tint = palette.textMuted, modifier = Modifier.size(26.dp))
                    Text(message ?: "当前分类暂无灵感推荐", color = palette.textSecondary, fontSize = 13.sp)
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = palette.ctaBg,
                        modifier = Modifier.clickable { onPublishTopic(null) },
                    ) {
                        Text(
                            "自由创作",
                            color = palette.ctaText,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 7.dp),
                        )
                    }
                }
            }
            return@Column
        }

        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items.forEach { item ->
                CreatorCard(
                    palette = palette,
                    cornerRadius = 12.dp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable {
                            if (activeTab == CreatorInspirationTab.TRENDING && (item.clientId != null || item.id.isNotBlank())) {
                                onOpenPostById(item.clientId?.toString() ?: item.id)
                            } else {
                                onPublishTopic(item.topicName)
                            }
                        },
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(12.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (!item.coverUrl.isNullOrBlank()) {
                            CreatorCoverImage(
                                url = item.coverUrl,
                                palette = palette,
                                cornerRadius = 8.dp,
                                modifier = Modifier.size(width = 58.dp, height = 74.dp),
                            )
                        } else {
                            Box(
                                modifier = Modifier
                                    .size(44.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(palette.inset),
                                contentAlignment = Alignment.Center,
                            ) {
                                when (activeTab) {
                                    CreatorInspirationTab.EVENTS -> Icon(HeikaIcons.Calendar, null, tint = palette.textPrimary, modifier = Modifier.size(18.dp))
                                    CreatorInspirationTab.TOPICS -> CreatorHashIcon(palette.textPrimary, size = 18.dp)
                                    CreatorInspirationTab.TRENDING -> CreatorFlameIcon(palette.blue, size = 18.dp)
                                    CreatorInspirationTab.FANS -> Icon(HeikaIcons.LikeOutline, null, tint = palette.textPrimary, modifier = Modifier.size(18.dp))
                                }
                            }
                        }

                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                val badgeTone = when (activeTab) {
                                    CreatorInspirationTab.EVENTS -> "blue"
                                    CreatorInspirationTab.TOPICS -> "green"
                                    CreatorInspirationTab.TRENDING -> "amber"
                                    CreatorInspirationTab.FANS -> "muted"
                                }
                                CreatorStatusPill(
                                    label = item.badge ?: activeTab.label,
                                    tone = badgeTone,
                                    palette = palette,
                                )
                                if (!item.metricLabel.isNullOrBlank()) {
                                    Text(
                                        item.metricLabel,
                                        color = palette.textMuted,
                                        fontSize = 10.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            Text(
                                text = item.title,
                                color = palette.textPrimary,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (item.description.isNotBlank()) {
                                Text(
                                    text = item.description,
                                    color = palette.textSecondary,
                                    fontSize = 12.sp,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                    lineHeight = 16.sp,
                                )
                            }
                        }

                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = palette.ctaBg,
                            modifier = Modifier.clickable { onPublishTopic(item.topicName) },
                        ) {
                            Text(
                                text = "去发布",
                                color = palette.ctaText,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

/* ==================== 账号检测 & 发布前预检 ==================== */

@Composable
fun CreatorCheckSection(
    checkData: CreatorAccountCheckData?,
    checkLoading: Boolean,
    checkError: String?,
    precheckTitle: String,
    precheckBody: String,
    precheckTopic: String,
    precheckLoading: Boolean,
    precheckError: String?,
    precheckResult: CreatorPrecheckData?,
    palette: CreatorPalette,
    onRetryCheck: () -> Unit,
    onPrecheckTitleChange: (String) -> Unit,
    onPrecheckBodyChange: (String) -> Unit,
    onPrecheckTopicChange: (String) -> Unit,
    onRunPrecheck: () -> Unit,
    onActionHref: (String) -> Unit,
) {
    val motion = LocalHeikaMotion.current
    val reduceMotion = motion.turboPerformance || motion.mode == "reduce"
    var rowsRevealed by remember(checkData?.score, checkData?.checks?.size) { mutableStateOf(reduceMotion) }
    LaunchedEffect(checkData?.score, checkData?.checks?.size, reduceMotion) {
        if (checkData != null) rowsRevealed = true
    }

    var cachedPrecheck by remember { mutableStateOf<CreatorPrecheckData?>(null) }
    if (precheckResult != null) cachedPrecheck = precheckResult

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Account health score card — pure-solid matte Douyin design, zero gradients
        CreatorCard(palette = palette, cornerRadius = 14.dp, modifier = Modifier.fillMaxWidth()) {
            if (checkLoading && checkData == null) {
                Box(
                    modifier = Modifier.fillMaxWidth().height(112.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp, color = palette.textPrimary)
                }
            } else if (!checkError.isNullOrBlank() && checkData == null) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(checkError, color = palette.red, fontSize = 12.sp)
                    Text(
                        "点击重试",
                        color = palette.textPrimary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(palette.inset)
                            .clickable(onClick = onRetryCheck)
                            .padding(horizontal = 12.dp, vertical = 5.dp),
                    )
                }
            } else if (checkData != null) {
                val targetScore = checkData.score.coerceIn(0, 100)
                var animateRingStart by remember(targetScore) { mutableStateOf(reduceMotion) }
                LaunchedEffect(targetScore, reduceMotion) { animateRingStart = true }
                val ringProgress by animateFloatAsState(
                    targetValue = if (animateRingStart) targetScore / 100f else 0f,
                    animationSpec = tween(
                        durationMillis = if (reduceMotion) 0 else 680,
                        easing = FastOutSlowInEasing,
                    ),
                    label = "creator-check-ring",
                )
                val animatedScore by animateIntAsState(
                    targetValue = if (animateRingStart) targetScore else 0,
                    animationSpec = tween(
                        durationMillis = if (reduceMotion) 0 else 640,
                        easing = FastOutSlowInEasing,
                    ),
                    label = "creator-check-score",
                )
                val ringColor = when (checkData.status) {
                    "pass" -> palette.emeraldText
                    "warn" -> palette.amberText
                    else -> palette.red
                }
                val passCount = remember(checkData.checks) { checkData.checks.count { it.status == "pass" } }
                val warnCount = remember(checkData.checks) { checkData.checks.count { it.status == "warn" } }
                val failCount = remember(checkData.checks) { checkData.checks.count { it.status == "fail" } }
                val badgeLabel = when (checkData.status) {
                    "pass" -> "账号健康"
                    "warn" -> "待优化项"
                    else -> "存在风险"
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 18.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Box(modifier = Modifier.size(64.dp), contentAlignment = Alignment.Center) {
                        Canvas(modifier = Modifier.size(64.dp)) {
                            val strokeW = 5.dp.toPx()
                            drawArc(
                                color = palette.inset,
                                startAngle = 0f,
                                sweepAngle = 360f,
                                useCenter = false,
                                style = Stroke(width = strokeW),
                            )
                            drawArc(
                                color = ringColor,
                                startAngle = -90f,
                                sweepAngle = (ringProgress * 360f).coerceIn(0f, 360f),
                                useCenter = false,
                                style = Stroke(width = strokeW, cap = StrokeCap.Round),
                            )
                        }
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(
                                text = animatedScore.toString(),
                                color = palette.textPrimary,
                                fontSize = 20.sp,
                                fontWeight = FontWeight.Bold,
                                lineHeight = 20.sp,
                                style = TextStyle(
                                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                                    fontFeatureSettings = "tnum",
                                ),
                            )
                            Text(
                                "健康分",
                                color = palette.textMuted,
                                fontSize = 9.sp,
                                lineHeight = 10.sp,
                                style = TextStyle(platformStyle = PlatformTextStyle(includeFontPadding = false)),
                            )
                        }
                    }

                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("账号状态检测", color = palette.textPrimary, fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold)
                            CreatorStatusPill(badgeLabel, checkData.status, palette)
                        }
                        Text(checkData.summary, color = palette.textSecondary, fontSize = 12.sp, lineHeight = 17.sp)
                        if (checkData.checks.isNotEmpty()) {
                            Text(
                                text = buildString {
                                    append("$passCount 项通过 · $warnCount 项待优化")
                                    if (failCount > 0) append(" · $failCount 项异常")
                                },
                                color = palette.textMuted,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                    }
                }
            }
        }

        // Single matte grouped card for check items separated by 0.5dp hairlines
        if (checkData != null && checkData.checks.isNotEmpty()) {
            CreatorCard(palette = palette, cornerRadius = 14.dp, modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    checkData.checks.forEachIndexed { index, item ->
                        AnimatedVisibility(
                            visible = rowsRevealed,
                            enter = if (reduceMotion) {
                                fadeIn(tween(0))
                            } else {
                                fadeIn(tween(240, delayMillis = index * 45, easing = FastOutSlowInEasing)) +
                                    slideInVertically(tween(240, delayMillis = index * 45, easing = FastOutSlowInEasing)) { it / 3 }
                            },
                        ) {
                            Column(modifier = Modifier.fillMaxWidth()) {
                                CheckItemRow(item = item, palette = palette, onActionHref = onActionHref)
                                if (index < checkData.checks.lastIndex) {
                                    HorizontalDivider(
                                        modifier = Modifier.padding(horizontal = 16.dp),
                                        color = palette.hairline,
                                        thickness = 0.5.dp,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        // Interactive 发布前预检 grouped card
        CreatorCard(palette = palette, cornerRadius = 14.dp, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text("发布前预检", color = palette.textPrimary, fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold)
                    Text("在投稿前检查标题长度、正文深度、话题规范与外链风险", color = palette.textMuted, fontSize = 11.5.sp, lineHeight = 16.sp)
                }

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("作品标题", color = palette.textSecondary, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                    CreatorInputField(
                        value = precheckTitle,
                        placeholder = "建议 6–40 字，清晰表达核心看点",
                        palette = palette,
                        singleLine = true,
                        onValueChange = onPrecheckTitleChange,
                    )
                }

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("正文内容", color = palette.textSecondary, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                    CreatorInputField(
                        value = precheckBody,
                        placeholder = "建议不少于 40 字，避免堆砌外链或导流词",
                        palette = palette,
                        singleLine = false,
                        minHeightDp = 96,
                        onValueChange = onPrecheckBodyChange,
                    )
                }

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("话题标签（可选）", color = palette.textSecondary, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                    CreatorInputField(
                        value = precheckTopic,
                        placeholder = "如：设计灵感、效率工具",
                        palette = palette,
                        singleLine = true,
                        onValueChange = onPrecheckTopicChange,
                    )
                }

                if (!precheckError.isNullOrBlank()) {
                    Text(precheckError, color = palette.red, fontSize = 12.sp)
                }

                val precheckCtaBg = if (palette.isDark) Color(0xFFFFFFFF) else Color(0xFF0A0B0E)
                val precheckCtaFg = if (palette.isDark) Color(0xFF0A0B0E) else Color(0xFFFFFFFF)
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = precheckCtaBg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(44.dp)
                        .clickable(enabled = !precheckLoading, onClick = onRunPrecheck),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        if (precheckLoading) {
                            CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = precheckCtaFg)
                            Spacer(Modifier.width(8.dp))
                            Text("预检中…", color = precheckCtaFg, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                        } else {
                            Text("开始预检", color = precheckCtaFg, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }

                AnimatedVisibility(
                    visible = precheckResult != null,
                    enter = if (reduceMotion) fadeIn(tween(0)) else expandVertically(tween(260, easing = FastOutSlowInEasing)) + fadeIn(tween(220)),
                    exit = if (reduceMotion) fadeOut(tween(0)) else shrinkVertically(tween(200, easing = FastOutSlowInEasing)) + fadeOut(tween(160)),
                ) {
                    val result = cachedPrecheck
                    if (result != null) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 4.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            HorizontalDivider(color = palette.hairline, thickness = 0.5.dp)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text("预检结果", color = palette.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                                CreatorStatusPill(
                                    label = "得分 ${result.score}",
                                    tone = result.level,
                                    palette = palette,
                                )
                            }
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(palette.inset),
                            ) {
                                result.checks.forEachIndexed { idx, item ->
                                    CheckItemRow(item = item, palette = palette, onActionHref = onActionHref)
                                    if (idx < result.checks.lastIndex) {
                                        HorizontalDivider(
                                            modifier = Modifier.padding(horizontal = 14.dp),
                                            color = palette.hairline,
                                            thickness = 0.5.dp,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CheckItemRow(
    item: CreatorCheckItem,
    palette: CreatorPalette,
    onActionHref: (String) -> Unit,
) {
    val hasAction = !item.actionHref.isNullOrBlank()
    val statusLabel = when (item.status) {
        "pass" -> "通过"
        "warn" -> if (hasAction) "建议 ›" else "建议"
        "fail" -> if (hasAction) "异常 ›" else "异常"
        else -> if (hasAction) "提示 ›" else "提示"
    }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .then(
                if (hasAction) Modifier.clickable { onActionHref(item.actionHref!!) }
                else Modifier,
            )
            .padding(horizontal = 16.dp, vertical = 13.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                item.title,
                color = palette.textPrimary,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (item.detail.isNotBlank()) {
                Text(
                    item.detail,
                    color = palette.textMuted,
                    fontSize = 11.sp,
                    lineHeight = 15.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        CreatorStatusPill(
            label = if (!item.actionLabel.isNullOrBlank() && hasAction && item.status != "pass") "${item.actionLabel} ›" else statusLabel,
            tone = item.status,
            palette = palette,
        )
    }
}

@Composable
private fun CreatorInputField(
    value: String,
    placeholder: String,
    palette: CreatorPalette,
    singleLine: Boolean,
    minHeightDp: Int = 40,
    onValueChange: (String) -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = minHeightDp.dp)
            .clip(RoundedCornerShape(9.dp))
            .background(palette.inset)
            .border(0.8.dp, palette.border, RoundedCornerShape(9.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        contentAlignment = if (singleLine) Alignment.CenterStart else Alignment.TopStart,
    ) {
        if (value.isEmpty()) {
            Text(placeholder, color = palette.textMuted, fontSize = 13.sp)
        }
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = singleLine,
            textStyle = TextStyle(color = palette.textPrimary, fontSize = 13.sp, lineHeight = 19.sp),
            cursorBrush = SolidColor(palette.blue),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/* ==================== 工具服务 Bottom Sheet (17 tools) ==================== */

private data class ToolEntry(
    val id: String,
    val label: String,
    val desc: String,
    val onClick: () -> Unit,
)

private data class ToolGroupEntry(
    val title: String,
    val items: List<ToolEntry>,
)

@Composable
fun CreatorToolsBottomSheet(
    palette: CreatorPalette,
    onDismiss: () -> Unit,
    onNavigateTab: (CreatorMainTab, CreatorAnalyticsSub?, CreatorInspirationTab?) -> Unit,
    onPublish: () -> Unit,
    onDrafts: () -> Unit,
    onManageWorks: () -> Unit,
    onSettings: () -> Unit,
    onOpenWebPath: (String) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val groups = listOf(
        ToolGroupEntry(
            title = "创作工具",
            items = listOf(
                ToolEntry("inspiration", "创作灵感", "选题与热度参考") { onNavigateTab(CreatorMainTab.INSPIRATION, null, CreatorInspirationTab.TOPICS) },
                ToolEntry("events", "官方活动", "参与征集与专题") { onNavigateTab(CreatorMainTab.INSPIRATION, null, CreatorInspirationTab.EVENTS) },
                ToolEntry("works", "作品与草稿", "发布与草稿管理") { onManageWorks() },
                ToolEntry("series", "合集管理", "连载与合集编排") { onOpenWebPath("/series") },
                ToolEntry("chain", "卡片接龙", "共创接龙内容") { onOpenWebPath("/explore/chain") },
                ToolEntry("analytics", "数据中心", "阅读·粉丝·作品") { onNavigateTab(CreatorMainTab.ANALYTICS, CreatorAnalyticsSub.OVERVIEW, null) },
                ToolEntry("precheck", "发布前检测", "规则自检防限流") { onNavigateTab(CreatorMainTab.CHECK, null, null) },
            ),
        ),
        ToolGroupEntry(
            title = "成长工具",
            items = listOf(
                ToolEntry("incentives", "流量激励", "激励池与倍率") { onNavigateTab(CreatorMainTab.ANALYTICS, CreatorAnalyticsSub.REWARDS, null) },
                ToolEntry("goals", "成长中心", "目标与里程碑") { onOpenWebPath("/explore/goals") },
                ToolEntry("poster", "战报海报", "生成创作战报") { onOpenWebPath("/explore/poster?mode=creator&theme=amber") },
                ToolEntry("atlas", "闪卡图鉴", "徽章与收藏记录") { onOpenWebPath("/atlas") },
            ),
        ),
        ToolGroupEntry(
            title = "生态频道",
            items = listOf(
                ToolEntry("apps", "应用工作台", "发布与管理应用") { onOpenWebPath("/apps/developer") },
                ToolEntry("decor", "装扮中心", "主页主题与挂件") { onOpenWebPath("/?tab=settings&detail=decor") },
                ToolEntry("topics", "话题广场", "热门社区话题") { onOpenWebPath("/topics") },
            ),
        ),
        ToolGroupEntry(
            title = "账号服务",
            items = listOf(
                ToolEntry("check", "账号检测", "健康分与规范") { onNavigateTab(CreatorMainTab.CHECK, null, null) },
                ToolEntry("support", "安全与申诉", "反馈与申诉通道") { onSettings() },
                ToolEntry("benefits", "会员与认证", "权益与认证说明") { onOpenWebPath("/benefits") },
            ),
        ),
    )

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = palette.card,
        scrimColor = palette.sheetBackdrop,
        dragHandle = {
            Box(
                modifier = Modifier
                    .padding(top = 10.dp, bottom = 6.dp)
                    .size(width = 36.dp, height = 4.dp)
                    .clip(CircleShape)
                    .background(palette.hairline),
            )
        },
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            // Pinned header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column {
                    Text("工具服务", color = palette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Text("HEIKA 创作者全部常用能力", color = palette.textMuted, fontSize = 11.sp)
                }
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .background(palette.inset)
                        .clickable(onClick = onDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.Close, contentDescription = "关闭", tint = palette.textSecondary, modifier = Modifier.size(16.dp))
                }
            }
            HorizontalDivider(color = palette.hairline, thickness = 0.6.dp)

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 520.dp)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                // Quick row: publish / drafts
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = palette.ctaBg,
                        modifier = Modifier
                            .weight(1f)
                            .clickable {
                                onDismiss()
                                onPublish()
                            },
                    ) {
                        Row(
                            modifier = Modifier.padding(vertical = 10.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(HeikaIcons.Add, null, tint = palette.ctaText, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(5.dp))
                            Text("立即发布", color = palette.ctaText, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = palette.inset,
                        modifier = Modifier
                            .weight(1f)
                            .clickable {
                                onDismiss()
                                onDrafts()
                            },
                    ) {
                        Row(
                            modifier = Modifier.padding(vertical = 10.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(HeikaIcons.Content, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(5.dp))
                            Text("草稿箱", color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }

                groups.forEach { group ->
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(group.title, color = palette.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        group.items.chunked(2).forEach { pair ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                pair.forEach { tool ->
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = palette.inset,
                                        border = BorderStroke(0.6.dp, palette.border),
                                        modifier = Modifier
                                            .weight(1f)
                                            .clickable {
                                                onDismiss()
                                                tool.onClick()
                                            },
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(9.dp),
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(30.dp)
                                                    .clip(RoundedCornerShape(8.dp))
                                                    .background(palette.card),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                ToolMiniIcon(tool.id, palette)
                                            }
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(tool.label, color = palette.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                Text(tool.desc, color = palette.textMuted, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            }
                                        }
                                    }
                                }
                                if (pair.size == 1) {
                                    Spacer(modifier = Modifier.weight(1f))
                                }
                            }
                        }
                    }
                }
                Spacer(Modifier.height(10.dp))
            }
        }
    }
}

@Composable
private fun ToolMiniIcon(id: String, palette: CreatorPalette) {
    when (id) {
        "inspiration" -> Icon(HeikaIcons.Sparkles, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
        "events" -> Icon(HeikaIcons.Calendar, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
        "works" -> Icon(HeikaIcons.Content, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
        "series" -> CreatorLayersIcon(palette.textPrimary, size = 15.dp)
        "chain" -> Icon(HeikaIcons.StoryChain, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
        "analytics" -> CreatorBarChartIcon(palette.blue, size = 15.dp)
        "precheck" -> Icon(HeikaIcons.Shield, null, tint = palette.emeraldText, modifier = Modifier.size(15.dp))
        "incentives" -> CreatorFlameIcon(palette.emeraldText, size = 15.dp)
        "goals" -> Icon(HeikaIcons.Medal, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
        "poster" -> Icon(HeikaIcons.Image, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
        "atlas" -> Icon(HeikaIcons.Discovery, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
        "apps" -> Icon(HeikaIcons.Blocks, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
        "decor" -> Icon(HeikaIcons.Magic, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
        "topics" -> CreatorHashIcon(palette.textPrimary, size = 15.dp)
        "check" -> Icon(HeikaIcons.Shield, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
        "support" -> Icon(HeikaIcons.Help, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
        "benefits" -> Icon(HeikaIcons.Vip, null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
        else -> CreatorGridIcon(palette.textPrimary, size = 15.dp)
    }
}
