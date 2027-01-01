@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.heika.nativeapp.feature.profile.creator

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.ui.HeikaAnimatedRedDot
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.performHeikaHaptic
import java.util.Locale
import kotlin.math.min

private val WORK_FILTERS = listOf(
    "all" to HeikaLocale.t("全部"),
    "published" to HeikaLocale.t("已发布"),
    "pending" to HeikaLocale.t("审核中"),
    "draft" to HeikaLocale.t("草稿"),
    "rejected" to HeikaLocale.t("需修改"),
)

private val WORK_SORTS = listOf(
    "newest" to HeikaLocale.t("最新"),
    "views" to HeikaLocale.t("曝光最高"),
    "likes" to HeikaLocale.t("互动最多"),
    "saves" to HeikaLocale.t("收藏最多"),
)

private const val POSTER_CREATOR_PATH = "/explore/poster?mode=creator&theme=amber"

private val TABULAR_STYLE = TextStyle(
    fontFeatureSettings = "tnum",
)

private val TIGHT_TEXT_STYLE = TextStyle(
    platformStyle = PlatformTextStyle(includeFontPadding = false),
)

private val TIGHT_TABULAR_STYLE = TextStyle(
    platformStyle = PlatformTextStyle(includeFontPadding = false),
    fontFeatureSettings = "tnum",
)

private data class KpiCell(val label: String, val value: String, val delta: Double?, val sub: String)

private data class FanTile(val metric: CreatorTrendMetric, val label: String, val value: String, val sub: String)

private data class FormulaGridItem(
    val key: String,
    val title: String,
    val valueHint: String,
    val detail: String,
)

private fun fmtMult(value: Double): String =
    String.format(Locale.US, "%.2f", value).trimEnd('0').let {
        if (it.endsWith(".")) "${it}0" else it
    }

private fun formatThresholdShort(points: Int): String = when {
    points >= 10_000 -> "${points / 10_000}w"
    points >= 1_000 -> "${points / 1_000}k"
    else -> points.toString()
}

private fun resolveFallbackStreak(data: CreatorAnalyticsData): CreatorStreak {
    val calendar = resolveWeeklyCalendar(data)
    val todayIdx = calendar.indexOfLast { it.isToday }.takeIf { it >= 0 } ?: calendar.lastIndex
    var streak = 0
    var cursor = todayIdx
    while (cursor >= 0 && !calendar[cursor].posted && cursor == todayIdx) {
        cursor--
    }
    while (cursor >= 0 && calendar[cursor].posted) {
        streak++
        cursor--
    }
    val bonus = when {
        streak >= 14 -> 0.15
        streak >= 7 -> 0.10
        streak >= 3 -> 0.05
        else -> 0.0
    }
    val badge = when {
        streak >= 14 -> HeikaLocale.t("半月常青")
        streak >= 7 -> HeikaLocale.t("周更达人")
        streak >= 3 -> HeikaLocale.t("三日连更")
        else -> null
    }
    val (nextTarget, nextBonus) = when {
        streak >= 14 -> null to null
        streak >= 7 -> 14 to 0.15
        streak >= 3 -> 7 to 0.10
        else -> 3 to 0.05
    }
    return CreatorStreak(
        currentDays = streak,
        bestDays = streak,
        bonusMultiplier = bonus,
        badgeLabel = badge,
        nextTargetDays = nextTarget,
        nextBonusMultiplier = nextBonus,
        protectionAvailable = true,
        protectionUsedThisMonth = 0,
        canProtectToday = false,
        protectedDate = null,
    )
}

@Composable
fun CreatorAnalyticsSection(
    data: CreatorAnalyticsData?,
    loading: Boolean,
    error: String?,
    subTab: CreatorAnalyticsSub,
    days: CreatorRangeDays,
    workFilter: String,
    workSort: String,
    workQuery: String,
    claimingKey: String?,
    claimingPerkKey: String?,
    protectingStreak: Boolean,
    boostCards: List<CreatorBoostCard> = emptyList(),
    boostSummary: CreatorBoostSummary? = null,
    contributionTier: CreatorContributionTier? = null,
    expiringCards: List<CreatorBoostCard> = emptyList(),
    breakoutPosts: List<CreatorBoostEligiblePost> = emptyList(),
    boostLoading: Boolean = false,
    boostError: String? = null,
    boostFilter: String = "available",
    checkingIn: Boolean = false,
    compareSelectedIds: List<String> = emptyList(),
    dismissedTipIds: Set<String>,
    redDotsOverride: CreatorRedDots? = null,
    palette: CreatorPalette,
    onSubTabChange: (CreatorAnalyticsSub) -> Unit,
    onDaysChange: (CreatorRangeDays) -> Unit,
    onWorkFilterChange: (String) -> Unit,
    onWorkSortChange: (String) -> Unit,
    onWorkQuerySubmit: (String) -> Unit,
    onClaimMission: (String) -> Unit,
    onClaimPerk: (String) -> Unit,
    onProtectStreak: () -> Unit,
    onBoostFilterChange: (String) -> Unit = {},
    onCheckin: () -> Unit = {},
    onOpenBoostSheet: (String?, String?) -> Unit = { _, _ -> },
    onToggleCompareWork: (String) -> Unit = {},
    onClearCompare: () -> Unit = {},
    onRetryBoost: () -> Unit = {},
    onDismissTip: (String) -> Unit,
    onPublish: (String?) -> Unit,
    onOpenWork: (String) -> Unit,
    onEditWork: (String) -> Unit,
    onOpenWebPath: (String) -> Unit,
    onRetry: () -> Unit,
) {
    var selectedWork by remember { mutableStateOf<CreatorWork?>(null) }
    var selectedLedgerItem by remember { mutableStateOf<CreatorIncentiveLedgerItem?>(null) }
    val redDots = redDotsOverride ?: remember(data, boostSummary) { resolveRedDots(data, boostSummary) }
    val incentiveSummary = remember(data) { data?.let(::resolveIncentiveSummary) }
    val motion = LocalHeikaMotion.current
    val reduceMotion = motion.turboPerformance || motion.mode == "reduce"
    val haptics = LocalHapticFeedback.current

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Row 1: 4 sub-tabs on their OWN full-width row (zero truncation on 360dp phones)
        Column(modifier = Modifier.fillMaxWidth()) {
            BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
                val tabCount = CreatorAnalyticsSub.entries.size
                val tabWidth = maxWidth / tabCount
                val indicatorWidth = 20.dp
                val selectedIndex = CreatorAnalyticsSub.entries.indexOf(subTab).coerceAtLeast(0)
                val targetOffset = tabWidth * selectedIndex + (tabWidth - indicatorWidth) / 2f
                val indicatorOffset by animateDpAsState(
                    targetValue = targetOffset,
                    animationSpec = tween(
                        durationMillis = if (reduceMotion) 0 else 200,
                        easing = FastOutSlowInEasing,
                    ),
                    label = "analytics-subtab-indicator",
                )
                Column(modifier = Modifier.fillMaxWidth()) {
                    Row(modifier = Modifier.fillMaxWidth()) {
                        CreatorAnalyticsSub.entries.forEach { tab ->
                            val selected = tab == subTab
                            val hasDot = when (tab) {
                                CreatorAnalyticsSub.OVERVIEW -> redDots.overview
                                CreatorAnalyticsSub.WORKS -> redDots.works
                                CreatorAnalyticsSub.FANS -> redDots.fans
                                CreatorAnalyticsSub.REWARDS -> redDots.rewards
                                CreatorAnalyticsSub.BOOST -> redDots.boost
                            }
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .clickable {
                                        if (!selected) performHeikaHaptic(haptics, motion.haptics)
                                        onSubTabChange(tab)
                                    }
                                    .padding(top = 6.dp, bottom = 7.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Box {
                                    Text(
                                        text = tab.label,
                                        color = if (selected) palette.textPrimary else palette.textMuted,
                                        fontSize = 13.5.sp,
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                        maxLines = 1,
                                        softWrap = false,
                                        style = TIGHT_TEXT_STYLE,
                                        modifier = Modifier.padding(horizontal = 4.dp),
                                    )
                                    HeikaAnimatedRedDot(
                                        visible = hasDot && !selected,
                                        color = palette.redDot,
                                        size = 5.dp,
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .offset(x = 2.dp, y = (-1).dp),
                                    )
                                }
                            }
                        }
                    }
                    Box(
                        modifier = Modifier
                            .offset(x = indicatorOffset)
                            .width(indicatorWidth)
                            .height(2.5.dp)
                            .clip(CircleShape)
                            .background(palette.textPrimary),
                    )
                }
            }
            HorizontalDivider(color = palette.hairline, thickness = 0.6.dp)
        }

        // Row 2: Muted metadata label on left + 7天 | 30天 | 90天 segmented control on right
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            val updatedDate = data?.generatedAt?.let(::formatShortDate).orEmpty()
            Text(
                text = if (updatedDate.isNotBlank()) HeikaLocale.t("近 ${days.days} 天统计 · 更新于 $updatedDate") else "近 ${days.days} 天统计",
                color = palette.textMuted,
                fontSize = 11.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                style = TIGHT_TABULAR_STYLE,
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.width(8.dp))
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(palette.inset)
                    .border(0.6.dp, palette.border, RoundedCornerShape(8.dp))
                    .padding(2.dp),
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                CreatorRangeDays.entries.forEach { opt ->
                    val active = opt == days
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .background(if (active) palette.card else Color.Transparent)
                            .then(
                                if (active) Modifier.border(0.6.dp, palette.border, RoundedCornerShape(6.dp))
                                else Modifier,
                            )
                            .clickable { onDaysChange(opt) }
                            .padding(horizontal = 9.dp, vertical = 4.dp),
                    ) {
                        Text(
                            text = opt.label,
                            color = if (active) palette.textPrimary else palette.textMuted,
                            fontSize = 11.sp,
                            lineHeight = 12.sp,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                            maxLines = 1,
                            style = TIGHT_TABULAR_STYLE,
                        )
                    }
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
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = error,
                        color = palette.red,
                        fontSize = 12.sp,
                        modifier = Modifier.weight(1f),
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = HeikaLocale.t("重试"),
                        color = palette.red,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable(onClick = onRetry),
                    )
                }
            }
        }

        AnimatedContent(
            targetState = subTab,
            transitionSpec = {
                if (reduceMotion) {
                    fadeIn(tween(0)) togetherWith fadeOut(tween(0))
                } else {
                    val forward = targetState.ordinal >= initialState.ordinal
                    val slideEnter = slideInHorizontally(tween(HeikaMotion.control, easing = FastOutSlowInEasing)) { w ->
                        if (forward) w / 16 else -w / 16
                    } + fadeIn(tween(HeikaMotion.control, easing = FastOutSlowInEasing))
                    val slideExit = slideOutHorizontally(tween(HeikaMotion.control, easing = FastOutSlowInEasing)) { w ->
                        if (forward) -w / 20 else w / 20
                    } + fadeOut(tween(170, easing = FastOutSlowInEasing))
                    slideEnter togetherWith slideExit
                }
            },
            label = "analytics-subtab-body",
        ) { activeSubTab ->
            if (activeSubTab == CreatorAnalyticsSub.BOOST) {
                CreatorBoostSection(
                    works = data?.works.orEmpty(),
                    cards = boostCards,
                    summary = boostSummary,
                    contributionTier = contributionTier,
                    analyticsBoostSummary = data?.boostSummary,
                    expiringCards = expiringCards,
                    breakoutPosts = breakoutPosts,
                    loading = boostLoading,
                    error = boostError,
                    filter = boostFilter,
                    checkingIn = checkingIn,
                    compareSelectedIds = compareSelectedIds,
                    palette = palette,
                    onFilterChange = onBoostFilterChange,
                    onCheckin = onCheckin,
                    onOpenUseSheet = onOpenBoostSheet,
                    onOpenWork = onOpenWork,
                    onToggleCompareWork = onToggleCompareWork,
                    onClearCompare = onClearCompare,
                    onRetry = onRetryBoost,
                )
            } else {
                Crossfade(
                    targetState = loading && data == null,
                    animationSpec = tween(if (reduceMotion) 0 else HeikaMotion.control, easing = FastOutSlowInEasing),
                    label = "analytics-loading-crossfade",
                ) { isSkeleton ->
                    if (isSkeleton) {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            repeat(3) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(if (it == 0) 210.dp else 120.dp)
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(palette.card),
                                )
                            }
                        }
                    } else if (data != null) {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            when (activeSubTab) {
                                CreatorAnalyticsSub.OVERVIEW -> OverviewSubContent(
                                    data = data,
                                    palette = palette,
                                    onPublish = { onPublish(null) },
                                )
                                CreatorAnalyticsSub.WORKS -> WorksSubContent(
                                    data = data,
                                    workFilter = workFilter,
                                    workSort = workSort,
                                    workQuery = workQuery,
                                    multiplier = incentiveSummary?.multiplier ?: 1.0,
                                    activeBoostByPostId = data.boostSummary?.activeByPostId.orEmpty(),
                                    palette = palette,
                                    onWorkFilterChange = onWorkFilterChange,
                                    onWorkSortChange = onWorkSortChange,
                                    onWorkQuerySubmit = onWorkQuerySubmit,
                                    onSelectWork = { selectedWork = it },
                                    onBoostWork = { w -> onOpenBoostSheet(w.id, w.title) },
                                    onPublish = { onPublish(null) },
                                )
                                CreatorAnalyticsSub.FANS -> FansSubContent(
                                    data = data,
                                    dismissedTipIds = dismissedTipIds,
                                    palette = palette,
                                    onDismissTip = onDismissTip,
                                )
                                CreatorAnalyticsSub.REWARDS -> RewardsSubContent(
                                    data = data,
                                    summary = incentiveSummary ?: resolveIncentiveSummary(data),
                                    boostAvailableCount = boostSummary?.availableCount ?: data.boostSummary?.availableCount ?: 0,
                                    claimingKey = claimingKey,
                                    claimingPerkKey = claimingPerkKey,
                                    protectingStreak = protectingStreak,
                                    reduceMotion = reduceMotion,
                                    palette = palette,
                                    onClaimMission = onClaimMission,
                                    onClaimPerk = onClaimPerk,
                                    onProtectStreak = onProtectStreak,
                                    onOpenBoostBag = { onSubTabChange(CreatorAnalyticsSub.BOOST) },
                                    onPublish = { onPublish(null) },
                                    onOpenPoster = { onOpenWebPath(POSTER_CREATOR_PATH) },
                                    onOpenLedgerItem = { item ->
                                        val matched = data.works.firstOrNull { w ->
                                            (item.postId.isNotBlank() && w.id == item.postId) ||
                                                (item.clientId != null && w.clientId == item.clientId)
                                        }
                                        if (matched != null) {
                                            selectedWork = matched
                                        } else {
                                            selectedLedgerItem = item
                                        }
                                    },
                                )
                                CreatorAnalyticsSub.BOOST -> Unit
                            }
                        }
                    }
                }
            }
        }
    }

    selectedWork?.let { work ->
        WorkDetailBottomSheet(
            work = work,
            multiplier = incentiveSummary?.multiplier ?: 1.0,
            palette = palette,
            onDismiss = { selectedWork = null },
            onOpenWork = {
                selectedWork = null
                val id = work.clientId?.toString() ?: work.id
                if (id.isNotBlank()) onOpenWork(id)
            },
            onEditWork = {
                selectedWork = null
                if (work.id.isNotBlank()) onEditWork(work.id)
            },
        )
    }

    selectedLedgerItem?.let { item ->
        LedgerFormulaBottomSheet(
            item = item,
            palette = palette,
            onDismiss = { selectedLedgerItem = null },
            onOpenWork = {
                selectedLedgerItem = null
                val id = item.clientId?.toString() ?: item.postId
                if (id.isNotBlank()) onOpenWork(id)
            },
        )
    }
}

/* ==================== 总览 (aligned with Web: ① 账号诊断 → ② 经营数据 → ③ 数据趋势) ==================== */

@Composable
private fun OverviewSubContent(
    data: CreatorAnalyticsData,
    palette: CreatorPalette,
    onPublish: () -> Unit,
) {
    val k = data.kpis
    val periodPosts = k.periodPostsCount
        ?: data.radar.firstOrNull { it.key == "postsCount" }?.mine?.toInt()
        ?: k.publishedCount
    val engRate = k.engagementRate
        ?: if (k.periodViews > 0) ((k.periodLikes + k.periodSaves + k.periodComments) * 100.0) / k.periodViews else 0.0
    val engDelta = k.prevEngagementRate?.let { engRate - it }

    // ① 账号诊断 (5-axis Radar chart)
    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(HeikaLocale.t("账号诊断"), color = palette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    Text(HeikaLocale.t("近 ${data.days} 天五维能力对比同类作者"), color = palette.textMuted, fontSize = 11.sp)
                }
                if (data.generatedAt.isNotBlank()) {
                    CreatorCompactPill(
                        label = HeikaLocale.t("更新 ${formatShortDate(data.generatedAt)}"),
                        tone = "muted",
                        palette = palette,
                    )
                }
            }
            CreatorRadarChart(
                items = data.radar,
                days = data.days,
                periodViews = k.periodViews,
                palette = palette,
            )
        }
    }

    // ② 经营数据 (2×3 KPI Grid with tabular numerals)
    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(HeikaLocale.t("经营数据"), color = palette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    Text(HeikaLocale.t("近 ${data.days} 天核心创作指标与环比变化"), color = palette.textMuted, fontSize = 11.sp)
                }
                Text(
                    text = HeikaLocale.t("去发布 ›"),
                    color = palette.blue,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.clickable(onClick = onPublish),
                )
            }

            val cells = listOf(
                KpiCell(HeikaLocale.t("投稿数"), formatCompactNumber(periodPosts), null, HeikaLocale.t("累计 ${formatCompactNumber(k.publishedCount)} 篇")),
                KpiCell(HeikaLocale.t("阅读量"), formatCompactNumber(k.periodViews), k.viewsDeltaPct, HeikaLocale.t("累计 ${formatCompactNumber(k.totalViews)}")),
                KpiCell(HeikaLocale.t("完读率"), formatPct(k.completionRate), k.completionRate - k.prevCompletionRate, HeikaLocale.t("均值 ${formatPct(data.radar.firstOrNull { it.key == "completionRate" }?.peerAvg ?: 0.0)}")),
                KpiCell(HeikaLocale.t("互动率"), formatPct(engRate), engDelta, HeikaLocale.t("赞+藏+评 / 阅读")),
                KpiCell(HeikaLocale.t("点赞量"), formatCompactNumber(k.periodLikes), k.likesDeltaPct, HeikaLocale.t("上期 ${formatCompactNumber(k.prevLikes)}")),
                KpiCell(HeikaLocale.t("收藏量"), formatCompactNumber(k.periodSaves), k.savesDeltaPct, HeikaLocale.t("上期 ${formatCompactNumber(k.prevSaves)}")),
            )

            cells.chunked(2).forEach { pair ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    pair.forEach { cell ->
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .background(palette.inset)
                                .border(0.6.dp, palette.border, RoundedCornerShape(10.dp))
                                .padding(horizontal = 11.dp, vertical = 10.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(cell.label, color = palette.textSecondary, fontSize = 11.sp, style = TIGHT_TEXT_STYLE)
                                if (cell.delta != null) {
                                    CreatorDeltaBadge(value = cell.delta, palette = palette)
                                }
                            }
                            Text(
                                text = cell.value,
                                color = palette.textPrimary,
                                fontSize = 19.sp,
                                lineHeight = 22.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                style = TIGHT_TABULAR_STYLE,
                            )
                            Text(
                                text = cell.sub,
                                color = palette.textMuted,
                                fontSize = 10.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                style = TIGHT_TABULAR_STYLE,
                            )
                        }
                    }
                }
            }
        }
    }

    // ③ 数据趋势 (Trend Chart)
    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Box(modifier = Modifier.padding(14.dp)) {
            CreatorTrendChart(
                daily = data.daily,
                title = HeikaLocale.t("近 ${data.days} 天数据趋势"),
                palette = palette,
                allowedMetrics = listOf(
                    CreatorTrendMetric.VIEWS,
                    CreatorTrendMetric.INTERACTIONS,
                    CreatorTrendMetric.NET_FOLLOWERS,
                    CreatorTrendMetric.REVISITS,
                ),
            )
        }
    }
}

/* ==================== 作品分析 ==================== */

@Composable
private fun WorksSubContent(
    data: CreatorAnalyticsData,
    workFilter: String,
    workSort: String,
    workQuery: String,
    multiplier: Double,
    activeBoostByPostId: Map<String, String>,
    palette: CreatorPalette,
    onWorkFilterChange: (String) -> Unit,
    onWorkSortChange: (String) -> Unit,
    onWorkQuerySubmit: (String) -> Unit,
    onSelectWork: (CreatorWork) -> Unit,
    onBoostWork: (CreatorWork) -> Unit,
    onPublish: () -> Unit,
) {
    var searchDraft by remember(workQuery) { mutableStateOf(workQuery) }
    var sortMenuOpen by remember { mutableStateOf(false) }

    // 4-tile summary strip
    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 12.dp, horizontal = 8.dp),
        ) {
            listOf(
                Triple(HeikaLocale.t("已发布"), data.kpis.publishedCount, palette.emeraldText),
                Triple(HeikaLocale.t("草稿箱"), data.kpis.draftCount, palette.textPrimary),
                Triple(HeikaLocale.t("审核中"), data.kpis.pendingCount, palette.amberText),
                Triple(HeikaLocale.t("需修改"), data.kpis.rejectedCount, if (data.kpis.rejectedCount > 0) palette.red else palette.textPrimary),
            ).forEachIndexed { idx, (label, count, color) ->
                if (idx > 0) {
                    Box(
                        modifier = Modifier
                            .width(0.6.dp)
                            .height(32.dp)
                            .align(Alignment.CenterVertically)
                            .background(palette.hairline),
                    )
                }
                Column(
                    modifier = Modifier.weight(1f),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text(
                        text = formatCompactNumber(count),
                        color = color,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.Bold,
                        style = TIGHT_TABULAR_STYLE,
                    )
                    Text(text = label, color = palette.textSecondary, fontSize = 10.5.sp, style = TIGHT_TEXT_STYLE)
                }
            }
        }
    }

    // Filter + search + sort toolbar
    Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            WORK_FILTERS.forEach { (key, label) ->
                val active = workFilter == key
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .background(if (active) palette.textPrimary else palette.inset)
                        .clickable { onWorkFilterChange(key) }
                        .padding(horizontal = 11.dp, vertical = 5.5.dp),
                ) {
                    Text(
                        text = label,
                        color = if (active) palette.canvas else palette.textSecondary,
                        fontSize = 11.5.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                        style = TIGHT_TEXT_STYLE,
                    )
                }
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .height(36.dp)
                    .clip(RoundedCornerShape(9.dp))
                    .background(palette.inset)
                    .border(0.6.dp, palette.border, RoundedCornerShape(9.dp))
                    .padding(horizontal = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    imageVector = HeikaIcons.Search,
                    contentDescription = null,
                    tint = palette.textMuted,
                    modifier = Modifier.size(14.dp),
                )
                Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                    if (searchDraft.isEmpty()) {
                        Text(HeikaLocale.t("搜索标题或话题"), color = palette.textMuted, fontSize = 12.sp)
                    }
                    BasicTextField(
                        value = searchDraft,
                        onValueChange = {
                            searchDraft = it
                            if (it.isBlank() && workQuery.isNotBlank()) onWorkQuerySubmit("")
                        },
                        singleLine = true,
                        textStyle = TextStyle(color = palette.textPrimary, fontSize = 12.sp, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                        cursorBrush = SolidColor(palette.blue),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = { onWorkQuerySubmit(searchDraft) }),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (searchDraft.isNotEmpty()) {
                    Icon(
                        imageVector = HeikaIcons.Close,
                        contentDescription = HeikaLocale.t("清除"),
                        tint = palette.textMuted,
                        modifier = Modifier
                            .size(14.dp)
                            .clickable {
                                searchDraft = ""
                                onWorkQuerySubmit("")
                            },
                    )
                }
            }

            Box {
                Row(
                    modifier = Modifier
                        .height(36.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(palette.inset)
                        .border(0.6.dp, palette.border, RoundedCornerShape(9.dp))
                        .clickable { sortMenuOpen = true }
                        .padding(horizontal = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    val sortLabel = WORK_SORTS.firstOrNull { it.first == workSort }?.second ?: HeikaLocale.t("最新")
                    Text(sortLabel, color = palette.textPrimary, fontSize = 12.sp, maxLines = 1)
                    CreatorChevronDownIcon(color = palette.textMuted, size = 12.dp)
                }
                DropdownMenu(
                    expanded = sortMenuOpen,
                    onDismissRequest = { sortMenuOpen = false },
                    containerColor = palette.card,
                ) {
                    WORK_SORTS.forEach { (key, label) ->
                        DropdownMenuItem(
                            text = {
                                Text(
                                    label,
                                    color = if (key == workSort) palette.blue else palette.textPrimary,
                                    fontSize = 13.sp,
                                    fontWeight = if (key == workSort) FontWeight.SemiBold else FontWeight.Normal,
                                )
                            },
                            onClick = {
                                sortMenuOpen = false
                                onWorkSortChange(key)
                            },
                        )
                    }
                }
            }
        }
    }

    val items = remember(data.works, workFilter, workQuery) {
        val q = workQuery.trim().lowercase()
        data.works.filter { w ->
            val st = w.status.lowercase()
            val matchFilter = when (workFilter) {
                "all" -> true
                "pending" -> st == "pending" || st == "pending_review"
                "rejected" -> st == "rejected" || st == "hidden"
                else -> st == workFilter
            }
            val matchQuery = q.isEmpty() ||
                w.title.lowercase().contains(q) ||
                w.topic.orEmpty().lowercase().contains(q)
            matchFilter && matchQuery
        }
    }

    if (items.isEmpty()) {
        CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 36.dp, horizontal = 16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                CreatorLayersIcon(color = palette.textMuted, size = 28.dp)
                Text(HeikaLocale.t("当前筛选下暂无作品"), color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                Text(HeikaLocale.t("试试切换筛选条件，或发布一篇新的内容卡片"), color = palette.textMuted, fontSize = 12.sp)
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = palette.ctaBg,
                    modifier = Modifier.clickable(onClick = onPublish),
                ) {
                    Text(
                        HeikaLocale.t("去发布"),
                        color = palette.ctaText,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 18.dp, vertical = 8.dp),
                    )
                }
            }
        }
    } else {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items.forEach { work ->
                DouyinWorkCard(
                    work = work,
                    multiplier = multiplier,
                    isBoosted = work.id.isNotBlank() && activeBoostByPostId.containsKey(work.id),
                    palette = palette,
                    onClick = { onSelectWork(work) },
                    onBoost = { onBoostWork(work) },
                )
            }
        }
    }
}

@Composable
private fun DouyinWorkCard(
    work: CreatorWork,
    multiplier: Double,
    isBoosted: Boolean,
    palette: CreatorPalette,
    onClick: () -> Unit,
    onBoost: () -> Unit,
) {
    val status = mapWorkStatus(work.status)
    val incentive = remember(work, multiplier) { computeWorkIncentive(work, multiplier) }
    val isPublished = work.status.isBlank() || work.status == "published"
    val canBoost = isPublished && !work.isPrivate && work.visibility == "public" && !isBoosted
    val showBanner = isPublished || incentive.totalPoints > 0

    CreatorCard(
        palette = palette,
        cornerRadius = 12.dp,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(modifier = Modifier.size(width = 64.dp, height = 84.dp)) {
                CreatorCoverImage(
                    url = work.coverUrl,
                    palette = palette,
                    cornerRadius = 8.dp,
                    modifier = Modifier.size(width = 64.dp, height = 84.dp),
                )
                CreatorCoverBadge(
                    work = work,
                    palette = palette,
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(4.dp),
                )
            }

            Column(
                modifier = Modifier
                    .weight(1f)
                    .height(84.dp),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(
                        text = work.title.ifBlank { HeikaLocale.t("未命名作品") },
                        color = palette.textPrimary,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        lineHeight = 18.sp,
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        CreatorStatusPill(label = status.label, tone = status.tone, palette = palette)
                        if (isBoosted) {
                            CreatorCompactPill(label = HeikaLocale.t("加速中"), tone = "blue", palette = palette)
                        }
                        val timeText = formatDateTime(work.publishedAt ?: work.createdAt)
                        if (timeText.isNotBlank()) {
                            Text(
                                text = timeText,
                                color = palette.textMuted,
                                fontSize = 10.5.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                style = TIGHT_TABULAR_STYLE,
                            )
                        }
                    }
                }

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(IntrinsicSize.Min),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    listOf(
                        "阅读" to work.views,
                        "点赞" to work.likes,
                        "评论" to work.comments,
                        "收藏" to work.saves,
                    ).forEachIndexed { idx, (label, value) ->
                        if (idx > 0) {
                            Box(
                                modifier = Modifier
                                    .width(0.6.dp)
                                    .fillMaxHeight()
                                    .padding(vertical = 2.dp)
                                    .background(palette.hairline),
                            )
                        }
                        Column(
                            modifier = Modifier.weight(1f),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(1.dp),
                        ) {
                            Text(
                                text = formatCompactNumber(value),
                                color = palette.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                style = TIGHT_TABULAR_STYLE,
                            )
                            Text(
                                text = label,
                                color = palette.textMuted,
                                fontSize = 9.5.sp,
                                maxLines = 1,
                                style = TIGHT_TEXT_STYLE,
                            )
                        }
                    }
                }
            }
        }

        if (showBanner) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(palette.emeraldBg)
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    CreatorTrendIcon(up = true, color = palette.emeraldText, size = 12.dp)
                    Text(
                        text = HeikaLocale.t("作品共获得 ${formatCompactNumber(incentive.totalPoints)} 流量激励"),
                        color = palette.emeraldText,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        style = TIGHT_TABULAR_STYLE,
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (canBoost) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(5.dp))
                                .background(palette.card)
                                .border(0.6.dp, palette.emeraldText.copy(alpha = 0.35f), RoundedCornerShape(5.dp))
                                .clickable(onClick = onBoost)
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = HeikaLocale.t("投流"),
                                color = palette.emeraldText,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                                lineHeight = 11.sp,
                                maxLines = 1,
                                style = TIGHT_TEXT_STYLE,
                            )
                        }
                    }
                    Icon(
                        imageVector = HeikaIcons.Forward,
                        contentDescription = null,
                        tint = palette.emeraldText,
                        modifier = Modifier.size(13.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun WorkDetailBottomSheet(
    work: CreatorWork,
    multiplier: Double,
    palette: CreatorPalette,
    onDismiss: () -> Unit,
    onOpenWork: () -> Unit,
    onEditWork: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val status = mapWorkStatus(work.status)
    val inc = remember(work, multiplier) { computeWorkIncentive(work, multiplier) }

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
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .padding(bottom = 26.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(HeikaLocale.t("作品数据与激励明细"), color = palette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .background(palette.inset)
                        .clickable(onClick = onDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭"), tint = palette.textSecondary, modifier = Modifier.size(16.dp))
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(modifier = Modifier.size(width = 56.dp, height = 74.dp)) {
                    CreatorCoverImage(work.coverUrl, palette, cornerRadius = 8.dp, modifier = Modifier.size(width = 56.dp, height = 74.dp))
                    CreatorCoverBadge(work, palette, modifier = Modifier.align(Alignment.BottomEnd).padding(3.dp))
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(work.title.ifBlank { HeikaLocale.t("未命名作品") }, color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        CreatorStatusPill(status.label, status.tone, palette)
                        val t = formatDateTime(work.publishedAt ?: work.createdAt)
                        if (t.isNotBlank()) Text(t, color = palette.textMuted, fontSize = 11.sp, style = TABULAR_STYLE)
                    }
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.inset)
                    .padding(vertical = 10.dp, horizontal = 6.dp),
            ) {
                listOf(
                    "阅读" to formatCompactNumber(work.views),
                    "点赞" to formatCompactNumber(work.likes),
                    "收藏" to formatCompactNumber(work.saves),
                    "评论" to formatCompactNumber(work.comments),
                    "完读率" to formatPct(work.completionRate ?: 0.0),
                ).forEach { (label, valText) ->
                    Column(
                        modifier = Modifier.weight(1f),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(valText, color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, style = TIGHT_TABULAR_STYLE)
                        Text(label, color = palette.textMuted, fontSize = 10.sp, style = TIGHT_TEXT_STYLE)
                    }
                }
            }

            IncentiveBreakdownBox(
                basePoints = inc.basePoints,
                qualityBonus = inc.qualityBonus,
                topicBonus = inc.topicBonus,
                specialtyBonus = inc.specialtyBonus,
                multiplier = inc.multiplier,
                totalPoints = inc.totalPoints,
                reason = inc.reason,
                palette = palette,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = palette.ctaBg,
                    modifier = Modifier
                        .weight(1f)
                        .height(42.dp)
                        .clickable(onClick = onOpenWork),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        CreatorEyeIcon(color = palette.ctaText, size = 15.dp)
                        Spacer(Modifier.width(6.dp))
                        Text(HeikaLocale.t("查看作品"), color = palette.ctaText, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = palette.inset,
                    modifier = Modifier
                        .weight(1f)
                        .height(42.dp)
                        .clickable(onClick = onEditWork),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(HeikaIcons.Edit, contentDescription = null, tint = palette.textPrimary, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(HeikaLocale.t("编辑作品"), color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    }
                }
            }
        }
    }
}

@Composable
private fun LedgerFormulaBottomSheet(
    item: CreatorIncentiveLedgerItem,
    palette: CreatorPalette,
    onDismiss: () -> Unit,
    onOpenWork: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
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
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .padding(bottom = 26.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(HeikaLocale.t("激励结算公式明细"), color = palette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .background(palette.inset)
                        .clickable(onClick = onDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭"), tint = palette.textSecondary, modifier = Modifier.size(16.dp))
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                CreatorCoverImage(item.coverUrl, palette, cornerRadius = 8.dp, modifier = Modifier.size(width = 48.dp, height = 62.dp))
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(item.title.ifBlank { HeikaLocale.t("未命名作品") }, color = palette.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    val timeText = formatDateTime(item.createdAt)
                    if (timeText.isNotBlank()) {
                        Text(timeText, color = palette.textMuted, fontSize = 11.sp, style = TABULAR_STYLE)
                    }
                }
            }

            IncentiveBreakdownBox(
                basePoints = item.basePoints,
                qualityBonus = item.qualityBonus,
                topicBonus = item.topicBonus,
                specialtyBonus = item.specialtyBonus,
                multiplier = item.multiplier,
                totalPoints = item.totalPoints,
                reason = item.reason,
                palette = palette,
            )

            Surface(
                shape = RoundedCornerShape(10.dp),
                color = palette.ctaBg,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(42.dp)
                    .clickable(onClick = onOpenWork),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    CreatorEyeIcon(color = palette.ctaText, size = 15.dp)
                    Spacer(Modifier.width(6.dp))
                    Text(HeikaLocale.t("查看作品"), color = palette.ctaText, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun IncentiveBreakdownBox(
    basePoints: Int,
    qualityBonus: Int,
    topicBonus: Int,
    specialtyBonus: Int,
    multiplier: Double,
    totalPoints: Int,
    reason: String,
    palette: CreatorPalette,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(palette.inset)
            .border(0.6.dp, palette.border, RoundedCornerShape(12.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                CreatorFlameIcon(color = palette.emeraldText, size = 14.dp)
                Text(HeikaLocale.t("流量激励明细"), color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            }
            CreatorCompactPill(
                label = HeikaLocale.t("综合倍率 ×${fmtMult(multiplier)}"),
                tone = "green",
                palette = palette,
            )
        }

        FormulaRow(HeikaLocale.t("基础分"), "+${formatCompactNumber(basePoints)}", palette)
        FormulaRow(HeikaLocale.t("质量分（赞/藏/评/完播）"), "+${formatCompactNumber(qualityBonus)}", palette)
        FormulaRow(HeikaLocale.t("话题加成"), "+${formatCompactNumber(topicBonus)}", palette)
        FormulaRow(HeikaLocale.t("专项内容加成"), "+${formatCompactNumber(specialtyBonus)}", palette, accent = specialtyBonus > 0)
        FormulaRow(HeikaLocale.t("综合倍率（活跃+连更）"), "× ${fmtMult(multiplier)}", palette)
        HorizontalDivider(color = palette.hairline, thickness = 0.6.dp)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(HeikaLocale.t("总计流量激励"), color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            Text(
                formatCompactNumber(totalPoints),
                color = palette.emeraldText,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                style = TIGHT_TABULAR_STYLE,
            )
        }
        if (reason.isNotBlank()) {
            Text(reason, color = palette.textMuted, fontSize = 11.sp, lineHeight = 15.sp)
        }
    }
}

@Composable
private fun FormulaRow(
    label: String,
    value: String,
    palette: CreatorPalette,
    accent: Boolean = false,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, color = palette.textSecondary, fontSize = 12.sp)
        Text(
            value,
            color = if (accent) palette.emeraldText else palette.textPrimary,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            style = TABULAR_STYLE,
        )
    }
}

/* ==================== 粉丝分析 ==================== */

@Composable
private fun FansSubContent(
    data: CreatorAnalyticsData,
    dismissedTipIds: Set<String>,
    palette: CreatorPalette,
    onDismissTip: (String) -> Unit,
) {
    var fanMetric by remember { mutableStateOf(CreatorTrendMetric.NET_FOLLOWERS) }
    val tips = remember(data) { resolveDiagnosticTips(data) }
    val firstTip = tips.firstOrNull()
    val tipId = firstTip?.let { "fan-tip-${it.hashCode()}" }

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        val tiles = listOf(
            FanTile(
                CreatorTrendMetric.GAINED,
                HeikaLocale.t("粉丝总数"),
                formatCompactNumber(data.fans.total),
                "+${formatCompactNumber(data.fans.gained)}",
            ),
            FanTile(
                CreatorTrendMetric.NET_FOLLOWERS,
                "净增粉丝",
                "${if (data.fans.netGained > 0) "+" else ""}${formatCompactNumber(data.fans.netGained)}",
                "近${data.days}天",
            ),
            FanTile(
                CreatorTrendMetric.UNFOLLOWS,
                "取关粉丝",
                formatCompactNumber(data.fans.unfollows),
                "近${data.days}天",
            ),
            FanTile(
                CreatorTrendMetric.REVISITS,
                "回访粉丝",
                formatCompactNumber(data.fans.revisits),
                "老粉复访",
            ),
        )
        tiles.forEach { tile ->
            val active = fanMetric == tile.metric
            Surface(
                modifier = Modifier
                    .weight(1f)
                    .clickable { fanMetric = tile.metric },
                shape = RoundedCornerShape(10.dp),
                color = if (active) palette.blueTint else palette.card,
                border = BorderStroke(
                    width = if (active) 1.2.dp else 0.7.dp,
                    color = if (active) palette.blue else palette.border,
                ),
            ) {
                Column(
                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text(
                        text = tile.label,
                        color = if (active) palette.blue else palette.textSecondary,
                        fontSize = 10.sp,
                        fontWeight = if (active) FontWeight.Medium else FontWeight.Normal,
                        maxLines = 1,
                        style = TIGHT_TEXT_STYLE,
                    )
                    Text(
                        text = tile.value,
                        color = palette.textPrimary,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        style = TIGHT_TABULAR_STYLE,
                    )
                    Text(
                        text = tile.sub,
                        color = palette.textMuted,
                        fontSize = 9.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        style = TIGHT_TABULAR_STYLE,
                    )
                }
            }
        }
    }

    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Box(modifier = Modifier.padding(14.dp)) {
            CreatorTrendChart(
                daily = data.daily,
                title = HeikaLocale.t("粉丝数据趋势 · ${fanMetric.label}"),
                palette = palette,
                metric = fanMetric,
                showMetricTabs = false,
            )
        }
    }

    if (firstTip != null && tipId != null && tipId !in dismissedTipIds) {
        CreatorCard(
            palette = palette,
            cornerRadius = 10.dp,
            containerColor = palette.blueTint,
            borderColor = palette.blueBorder.copy(alpha = 0.35f),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(HeikaIcons.Sparkles, contentDescription = null, tint = palette.blue, modifier = Modifier.size(15.dp))
                Text(
                    text = firstTip,
                    color = palette.textPrimary,
                    fontSize = 12.sp,
                    lineHeight = 16.sp,
                    modifier = Modifier.weight(1f),
                )
                Icon(
                    imageVector = HeikaIcons.Close,
                    contentDescription = HeikaLocale.t("关闭提示"),
                    tint = palette.textMuted,
                    modifier = Modifier
                        .size(15.dp)
                        .clickable { onDismissTip(tipId) },
                )
            }
        }
    }

    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(HeikaLocale.t("关注来源"), color = palette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                Text(HeikaLocale.t("读者从哪些渠道发现并关注了你"), color = palette.textMuted, fontSize = 11.sp)
            }
            if (data.fans.sources.isEmpty()) {
                Text(HeikaLocale.t("暂无关注来源统计数据"), color = palette.textMuted, fontSize = 12.sp, modifier = Modifier.padding(vertical = 8.dp))
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 4.dp),
                ) {
                    Text(HeikaLocale.t("渠道"), color = palette.textMuted, fontSize = 11.sp, modifier = Modifier.weight(1.4f))
                    Text(HeikaLocale.t("占比"), color = palette.textMuted, fontSize = 11.sp, modifier = Modifier.weight(0.8f))
                    Text(HeikaLocale.t("较上期"), color = palette.textMuted, fontSize = 11.sp, modifier = Modifier.weight(0.8f))
                }
                HorizontalDivider(color = palette.hairline, thickness = 0.6.dp)
                data.fans.sources.forEachIndexed { idx, src ->
                    if (idx > 0) HorizontalDivider(color = palette.hairline, thickness = 0.5.dp)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(src.label, color = palette.textPrimary, fontSize = 13.sp, modifier = Modifier.weight(1.4f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(formatPct(src.pct), color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(0.8f), style = TABULAR_STYLE)
                        Box(modifier = Modifier.weight(0.8f)) {
                            CreatorDeltaBadge(value = src.deltaPct, palette = palette)
                        }
                    }
                }
            }
        }
    }

    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(HeikaLocale.t("粉丝兴趣"), color = palette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                Text(HeikaLocale.t("基于近期互动标签聚合"), color = palette.textMuted, fontSize = 11.sp)
            }
            if (data.fans.interests.isEmpty()) {
                Text(HeikaLocale.t("暂无兴趣标签数据"), color = palette.textMuted, fontSize = 12.sp, modifier = Modifier.padding(vertical = 6.dp))
            } else {
                data.fans.interests.forEach { tag ->
                    val frac = (if (tag.pct <= 1.0 && tag.pct > 0.0) tag.pct else tag.pct / 100.0).toFloat().coerceIn(0.04f, 1f)
                    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text("#${tag.name}", color = palette.textPrimary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${formatCompactNumber(tag.count)} · ${formatPct(tag.pct)}", color = palette.textSecondary, fontSize = 11.sp, style = TABULAR_STYLE)
                        }
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(CircleShape)
                                .background(palette.inset),
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(frac)
                                    .height(6.dp)
                                    .clip(CircleShape)
                                    .background(palette.blue),
                            )
                        }
                    }
                }
            }
        }
    }

    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Box(modifier = Modifier.padding(14.dp)) {
            CreatorHourlyBars(activeHours = data.fans.activeHours, palette = palette)
        }
    }
}

/* ==================== 激励分析 (Rewards v2 — Pure Solid Matte, Zero Gradients) ==================== */

@Composable
private fun RewardsSubContent(
    data: CreatorAnalyticsData,
    summary: CreatorIncentiveSummary,
    boostAvailableCount: Int,
    claimingKey: String?,
    claimingPerkKey: String?,
    protectingStreak: Boolean,
    reduceMotion: Boolean,
    palette: CreatorPalette,
    onClaimMission: (String) -> Unit,
    onClaimPerk: (String) -> Unit,
    onProtectStreak: () -> Unit,
    onOpenBoostBag: () -> Unit,
    onPublish: () -> Unit,
    onOpenPoster: () -> Unit,
    onOpenLedgerItem: (CreatorIncentiveLedgerItem) -> Unit,
) {
    val streak = remember(summary, data) { summary.streak ?: resolveFallbackStreak(data) }
    val specialty = remember(summary, data) {
        summary.specialtySummary ?: CreatorSpecialtySummary(
            livePhotoCount = 0,
            livePhotoBonus = 0,
            appAcquisitionCount = data.rewards.appAcquisitions,
            appAcquisitionBonus = min(200, data.rewards.appAcquisitions * 20),
            featuredCount = data.rewards.featuredCount,
            featuredBonus = data.rewards.featuredCount * 100,
            totalSpecialtyBonus = min(200, data.rewards.appAcquisitions * 20) + data.rewards.featuredCount * 100,
        )
    }
    val perks = remember(summary) {
        if (summary.perks.isNotEmpty()) summary.perks else defaultCreatorPerks(summary.totalPool)
    }
    var expandedRuleKey by remember { mutableStateOf<String?>(null) }

    // ① Hero Incentive Pool Card
    RewardsHeroCard(
        data = data,
        summary = summary,
        streak = streak,
        palette = palette,
        onPublish = onPublish,
        onOpenPoster = onOpenPoster,
    )

    // Compact 1-line link card straight to Boost Card Bag
    CreatorCard(
        palette = palette,
        cornerRadius = 12.dp,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpenBoostBag),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            CreatorTicketIcon(color = palette.textPrimary, size = 15.dp)
            Text(
                text = HeikaLocale.t("我的流量卡包 · 可用 $boostAvailableCount 张 · 去使用"),
                color = palette.textPrimary,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                style = TIGHT_TABULAR_STYLE,
                modifier = Modifier.weight(1f),
            )
            Icon(
                imageVector = HeikaIcons.Forward,
                contentDescription = null,
                tint = palette.textMuted,
                modifier = Modifier.size(15.dp),
            )
        }
    }

    // ② 连更 Streak Card
    StreakCard(
        streak = streak,
        protecting = protectingStreak,
        palette = palette,
        onProtectStreak = onProtectStreak,
    )

    // ③ 4-col Summary Strip (经验值 Lv.X / 收到催更 / 合集数量 / 应用获取)
    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 12.dp, horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            listOf(
                Triple(HeikaLocale.t("经验值"), formatCompactNumber(data.rewards.expTotal), "Lv.${data.rewards.level}"),
                Triple(HeikaLocale.t("收到催更"), formatCompactNumber(data.rewards.totalUrges), HeikaLocale.t("近期 +${formatCompactNumber(data.rewards.periodUrges)}")),
                Triple(HeikaLocale.t("合集数量"), formatCompactNumber(data.rewards.seriesCount), HeikaLocale.t("连载合集")),
                Triple(HeikaLocale.t("应用获取"), formatCompactNumber(data.rewards.appAcquisitions), HeikaLocale.t("${data.rewards.appCount} 个应用")),
            ).forEachIndexed { idx, (label, value, sub) ->
                if (idx > 0) {
                    Box(
                        modifier = Modifier
                            .width(0.6.dp)
                            .height(34.dp)
                            .background(palette.hairline),
                    )
                }
                Column(
                    modifier = Modifier.weight(1f),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = value,
                        color = palette.textPrimary,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        style = TIGHT_TABULAR_STYLE,
                    )
                    Text(
                        text = label,
                        color = palette.textSecondary,
                        fontSize = 10.sp,
                        maxLines = 1,
                        style = TIGHT_TEXT_STYLE,
                    )
                    Text(
                        text = sub,
                        color = palette.textMuted,
                        fontSize = 9.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        style = TIGHT_TABULAR_STYLE,
                    )
                }
            }
        }
    }

    // ④ 激励池里程碑权益（1k / 5k / 1w / 5w）
    MilestonePerksCard(
        totalPool = summary.totalPool,
        perks = perks,
        claimingPerkKey = claimingPerkKey,
        palette = palette,
        onClaimPerk = onClaimPerk,
    )

    // ⑤ 专项内容加成统计（实况首发 / 应用获取 / 官方精选）
    SpecialtySummaryCard(
        specialty = specialty,
        palette = palette,
    )

    // ⑥ 紧凑 2×2 激励计算公式格 (tap to expand cap details inline)
    FormulaRulesGridCard(
        summary = summary,
        expandedRuleKey = expandedRuleKey,
        reduceMotion = reduceMotion,
        palette = palette,
        onToggleRule = { key ->
            expandedRuleKey = if (expandedRuleKey == key) null else key
        },
    )

    // ⑦ 本周创作任务
    if (data.rewards.weeklyMissions.isNotEmpty()) {
        CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(HeikaLocale.t("本周创作任务"), color = palette.textPrimary, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                    val doneCount = data.rewards.weeklyMissions.count { it.progress >= it.target }
                    CreatorCompactPill(
                        label = HeikaLocale.t("已完成 $doneCount/${data.rewards.weeklyMissions.size}"),
                        tone = if (doneCount > 0) "green" else "muted",
                        palette = palette,
                    )
                }
                Column(modifier = Modifier.fillMaxWidth()) {
                    data.rewards.weeklyMissions.forEachIndexed { idx, m ->
                        if (idx > 0) HorizontalDivider(color = palette.hairline, thickness = 0.5.dp)
                        val done = m.progress >= m.target
                        val pct = (m.progress.toFloat() / m.target.coerceAtLeast(1)).coerceIn(0f, 1f)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        m.title,
                                        color = palette.textPrimary,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Medium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f, fill = false),
                                    )
                                    CreatorCompactPill(
                                        label = HeikaLocale.t("+${m.points} 经验"),
                                        tone = "green",
                                        palette = palette,
                                    )
                                }
                                if (m.description.isNotBlank()) {
                                    Text(
                                        m.description,
                                        color = palette.textMuted,
                                        fontSize = 11.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .weight(1f)
                                            .height(4.dp)
                                            .clip(CircleShape)
                                            .background(palette.inset),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth(pct)
                                                .height(4.dp)
                                                .clip(CircleShape)
                                                .background(if (done) palette.emeraldText else palette.blue),
                                        )
                                    }
                                    Text(
                                        "${min(m.progress, m.target)}/${m.target}",
                                        color = palette.textMuted,
                                        fontSize = 10.sp,
                                        style = TIGHT_TABULAR_STYLE,
                                    )
                                }
                            }
                            when {
                                m.claimed -> CreatorStatusPill(HeikaLocale.t("已领"), "green", palette)
                                done -> {
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(7.dp))
                                            .background(palette.emeraldBg)
                                            .border(0.6.dp, palette.emeraldText.copy(alpha = 0.28f), RoundedCornerShape(7.dp))
                                            .clickable(enabled = claimingKey != m.key) { onClaimMission(m.key) }
                                            .padding(horizontal = 11.dp, vertical = 5.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = if (claimingKey == m.key) "…" else "领取",
                                            color = palette.emeraldText,
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            style = TIGHT_TEXT_STYLE,
                                        )
                                    }
                                }
                                else -> {
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(7.dp))
                                            .background(palette.inset)
                                            .border(0.6.dp, palette.border, RoundedCornerShape(7.dp))
                                            .clickable(onClick = onPublish)
                                            .padding(horizontal = 10.dp, vertical = 5.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = HeikaLocale.t("去完成"),
                                            color = palette.textSecondary,
                                            fontSize = 11.sp,
                                            style = TIGHT_TEXT_STYLE,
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

    // ⑧ 近期激励流水 (tap opens work formula bottom sheet including 专项内容加成)
    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(HeikaLocale.t("近期激励流水"), color = palette.textPrimary, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                Text(HeikaLocale.t("点击查看公式"), color = palette.textMuted, fontSize = 10.5.sp, style = TIGHT_TEXT_STYLE)
            }
            val ledger = summary.ledger.ifEmpty {
                data.works
                    .filter { it.status == "published" }
                    .take(8)
                    .map { w ->
                        val inc = computeWorkIncentive(w, summary.multiplier)
                        CreatorIncentiveLedgerItem(
                            postId = w.id,
                            clientId = w.clientId,
                            title = w.title,
                            coverUrl = w.coverUrl,
                            basePoints = inc.basePoints,
                            qualityBonus = inc.qualityBonus,
                            topicBonus = inc.topicBonus,
                            specialtyBonus = inc.specialtyBonus,
                            multiplier = inc.multiplier,
                            totalPoints = inc.totalPoints,
                            reason = inc.reason.ifBlank {
                                buildString {
                                    append(HeikaLocale.t("基础 +${inc.basePoints} · 互动 +${inc.qualityBonus}"))
                                    if (inc.specialtyBonus > 0) append(HeikaLocale.t(" · 专项 +${inc.specialtyBonus}"))
                                }
                            },
                            createdAt = w.publishedAt ?: w.createdAt,
                        )
                    }
            }
            if (ledger.isEmpty()) {
                Text(HeikaLocale.t("发布作品后将在此显示单篇流量激励结算记录"), color = palette.textMuted, fontSize = 12.sp, modifier = Modifier.padding(vertical = 6.dp))
            } else {
                ledger.take(10).forEachIndexed { idx, row ->
                    if (idx > 0) HorizontalDivider(color = palette.hairline, thickness = 0.5.dp)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onOpenLedgerItem(row) }
                            .padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        CreatorCoverImage(row.coverUrl, palette, cornerRadius = 6.dp, emptyIconSize = 14.dp, modifier = Modifier.size(40.dp))
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(
                                row.title.ifBlank { HeikaLocale.t("未命名作品") },
                                color = palette.textPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            val detailLine = row.reason.ifBlank {
                                buildString {
                                    append(HeikaLocale.t("基础 +${row.basePoints} · 互动 +${row.qualityBonus}"))
                                    if (row.specialtyBonus > 0) append(HeikaLocale.t(" · 专项 +${row.specialtyBonus}"))
                                    else if (row.topicBonus > 0) append(HeikaLocale.t(" · 话题 +${row.topicBonus}"))
                                }
                            }
                            Text(
                                detailLine,
                                color = palette.textMuted,
                                fontSize = 10.5.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                style = TABULAR_STYLE,
                            )
                        }
                        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                "+${formatCompactNumber(row.totalPoints)}",
                                color = palette.emeraldText,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                style = TIGHT_TABULAR_STYLE,
                            )
                            Text(
                                "×${fmtMult(row.multiplier)}",
                                color = palette.textMuted,
                                fontSize = 9.5.sp,
                                style = TIGHT_TABULAR_STYLE,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RewardsHeroCard(
    data: CreatorAnalyticsData,
    summary: CreatorIncentiveSummary,
    streak: CreatorStreak,
    palette: CreatorPalette,
    onPublish: () -> Unit,
    onOpenPoster: () -> Unit,
) {
    val activityMult = summary.activityMultiplier.coerceAtLeast(1.0)
    val streakBonus = streak.bonusMultiplier.coerceAtLeast(0.0)
    val nextText = if (summary.nextTierTarget != null && summary.nextTierMultiplier != null) {
        "再发 ${summary.remainingToNext} 篇升级 ×${fmtMult(summary.nextTierMultiplier)}"
    } else {
        "已达成最高活跃倍率"
    }

    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            // Header line
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    CreatorFlameIcon(color = palette.emeraldText, size = 14.dp)
                    Text(HeikaLocale.t("累计流量激励池"), color = palette.textSecondary, fontSize = 12.sp, style = TIGHT_TEXT_STYLE)
                }
                Text(
                    text = HeikaLocale.t("本期 +${formatCompactNumber(summary.periodPoints)}"),
                    color = palette.emeraldText,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    style = TIGHT_TABULAR_STYLE,
                )
            }

            // Big pool figure + compact multiplier pill + breakdown subtext
            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = formatCompactNumber(summary.totalPool),
                        color = palette.textPrimary,
                        fontSize = 31.sp,
                        lineHeight = 33.sp,
                        fontWeight = FontWeight.Bold,
                        style = TIGHT_TABULAR_STYLE,
                    )
                    CreatorCompactPill(
                        label = "×${fmtMult(summary.multiplier)}",
                        tone = "green",
                        palette = palette,
                        outlined = true,
                    )
                }
                val subLine = buildString {
                    append(HeikaLocale.t("Lv.${data.rewards.level} ${data.rewards.levelTitle} · 近7天发 ${summary.periodPublishedCount} 篇"))
                    if (streakBonus > 0.0) {
                        append(HeikaLocale.t(" · 活跃 ×${fmtMult(activityMult)} + 连更 +${fmtMult(streakBonus)}"))
                    }
                }
                Text(
                    text = subLine,
                    color = palette.textMuted,
                    fontSize = 11.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    style = TIGHT_TABULAR_STYLE,
                )
            }

            // 3-node stepped tier bar (×1.0 起步 / ×1.2 · 3篇 / ×1.5 · 5篇)
            SteppedTierBar(
                publishedCount = summary.periodPublishedCount,
                nextHint = nextText,
                palette = palette,
            )

            // Tight compact pills row (今日额度 X/5, 超过同等级 XX%)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                CreatorCompactPill(
                    label = HeikaLocale.t("今日额度 ${summary.dailyCapUsed}/${summary.dailyCapMax}"),
                    tone = if (summary.dailyCapUsed >= summary.dailyCapMax) "amber" else "muted",
                    palette = palette,
                    outlined = true,
                )
                val peer = summary.peerRank
                if (peer != null) {
                    val peerLabel = when {
                        peer.label.isNotBlank() -> peer.label
                        peer.sampleSufficient -> HeikaLocale.t("超过同等级 ${peer.percentile}%")
                        else -> HeikaLocale.t("同等级样本积累中")
                    }
                    CreatorCompactPill(
                        label = peerLabel,
                        tone = if (peer.sampleSufficient && peer.percentile >= 50) "blue" else "muted",
                        palette = palette,
                        outlined = true,
                    )
                }
                if (summary.isEstimated) {
                    CreatorCompactPill(
                        label = HeikaLocale.t("本地估算"),
                        tone = "muted",
                        palette = palette,
                        outlined = true,
                    )
                }
            }

            // Primary CTA (solid white bg / black text in dark mode) + outline secondary
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    modifier = Modifier
                        .weight(1.15f)
                        .height(38.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(palette.ctaBg)
                        .clickable(onClick = onPublish),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = HeikaLocale.t("去发文提倍率"),
                        color = palette.ctaText,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        style = TIGHT_TEXT_STYLE,
                    )
                }
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(38.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(palette.card)
                        .border(0.8.dp, palette.hairline, RoundedCornerShape(9.dp))
                        .clickable(onClick = onOpenPoster),
                    contentAlignment = Alignment.Center,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(
                            imageVector = HeikaIcons.Image,
                            contentDescription = null,
                            tint = palette.textPrimary,
                            modifier = Modifier.size(13.5.dp),
                        )
                        Text(
                            text = HeikaLocale.t("生成战报海报"),
                            color = palette.textPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            style = TIGHT_TEXT_STYLE,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SteppedTierBar(
    publishedCount: Int,
    nextHint: String,
    palette: CreatorPalette,
) {
    val seg1Frac = (publishedCount / 3f).coerceIn(0f, 1f)
    val seg2Frac = ((publishedCount - 3) / 2f).coerceIn(0f, 1f)
    val reached1 = true
    val reached2 = publishedCount >= 3
    val reached3 = publishedCount >= 5

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TierNodeDot(reached = reached1, activeColor = palette.emeraldText, palette = palette)
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(4.dp)
                    .background(palette.inset),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(seg1Frac)
                        .height(4.dp)
                        .background(palette.emeraldText),
                )
            }
            TierNodeDot(reached = reached2, activeColor = palette.emeraldText, palette = palette)
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(4.dp)
                    .background(palette.inset),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(seg2Frac)
                        .height(4.dp)
                        .background(palette.emeraldText),
                )
            }
            TierNodeDot(reached = reached3, activeColor = palette.emeraldText, palette = palette)
        }

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(
                text = HeikaLocale.t("×1.0 起步"),
                color = if (reached1) palette.textPrimary else palette.textMuted,
                fontSize = 10.sp,
                fontWeight = if (!reached2) FontWeight.SemiBold else FontWeight.Normal,
                style = TIGHT_TABULAR_STYLE,
            )
            Text(
                text = HeikaLocale.t("×1.2 · 3篇"),
                color = if (reached2) palette.emeraldText else palette.textMuted,
                fontSize = 10.sp,
                fontWeight = if (reached2 && !reached3) FontWeight.SemiBold else FontWeight.Normal,
                textAlign = TextAlign.Center,
                style = TIGHT_TABULAR_STYLE,
            )
            Text(
                text = HeikaLocale.t("×1.5 · 5篇"),
                color = if (reached3) palette.emeraldText else palette.textMuted,
                fontSize = 10.sp,
                fontWeight = if (reached3) FontWeight.SemiBold else FontWeight.Normal,
                textAlign = TextAlign.End,
                style = TIGHT_TABULAR_STYLE,
            )
        }

        Text(
            text = nextHint,
            color = palette.emeraldText,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.Medium,
            style = TIGHT_TABULAR_STYLE,
        )
    }
}

@Composable
private fun TierNodeDot(
    reached: Boolean,
    activeColor: Color,
    palette: CreatorPalette,
) {
    Box(
        modifier = Modifier
            .size(10.dp)
            .clip(CircleShape)
            .background(if (reached) activeColor else palette.card)
            .then(
                if (!reached) Modifier.border(1.5.dp, palette.hairline, CircleShape)
                else Modifier,
            ),
    )
}

@Composable
private fun StreakCard(
    streak: CreatorStreak,
    protecting: Boolean,
    palette: CreatorPalette,
    onProtectStreak: () -> Unit,
) {
    val current = streak.currentDays
    val seg1Frac = if (current >= 7) 1f else ((current - 3) / 4f).coerceIn(0f, 1f)
    val seg2Frac = if (current >= 14) 1f else ((current - 7) / 7f).coerceIn(0f, 1f)
    val r3 = current >= 3
    val r7 = current >= 7
    val r14 = current >= 14

    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    CreatorFlameIcon(
                        color = if (current > 0) palette.amberText else palette.textMuted,
                        size = 15.dp,
                    )
                    Text(
                        text = HeikaLocale.t("连续更新 $current 天"),
                        color = palette.textPrimary,
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        style = TIGHT_TABULAR_STYLE,
                    )
                    if (!streak.badgeLabel.isNullOrBlank()) {
                        CreatorCompactPill(
                            label = streak.badgeLabel,
                            tone = "amber",
                            palette = palette,
                            outlined = true,
                        )
                    }
                }
                Text(
                    text = HeikaLocale.t("历史最长 ${streak.bestDays} 天"),
                    color = palette.textMuted,
                    fontSize = 10.5.sp,
                    style = TIGHT_TABULAR_STYLE,
                )
            }

            // 3 milestone dots (3天 / 7天 / 14天)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    StreakNodeDot(reached = r3, palette = palette)
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(3.5.dp)
                            .background(palette.inset),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(seg1Frac)
                                .height(3.5.dp)
                                .background(palette.amberText),
                        )
                    }
                    StreakNodeDot(reached = r7, palette = palette)
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(3.5.dp)
                            .background(palette.inset),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(seg2Frac)
                                .height(3.5.dp)
                                .background(palette.amberText),
                        )
                    }
                    StreakNodeDot(reached = r14, palette = palette)
                }

                Row(modifier = Modifier.fillMaxWidth()) {
                    StreakMilestoneCaption(HeikaLocale.t("3天"), "+0.05", r3, Alignment.Start, palette, Modifier.weight(1f))
                    StreakMilestoneCaption(HeikaLocale.t("7天"), "+0.10", r7, Alignment.CenterHorizontally, palette, Modifier.weight(1f))
                    StreakMilestoneCaption(HeikaLocale.t("14天"), "+0.15", r14, Alignment.End, palette, Modifier.weight(1f))
                }
            }

            HorizontalDivider(color = palette.hairline, thickness = 0.6.dp)

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Icon(
                        imageVector = HeikaIcons.Shield,
                        contentDescription = null,
                        tint = if (streak.protectionAvailable) palette.emeraldText else palette.textMuted,
                        modifier = Modifier.size(13.dp),
                    )
                    val protDesc = when {
                        !streak.protectedDate.isNullOrBlank() -> HeikaLocale.t("已保护 ${formatShortDate(streak.protectedDate)}")
                        streak.canProtectToday -> HeikaLocale.t("今日尚未发文，可使用保护卡续命")
                        streak.protectionAvailable -> HeikaLocale.t("本月保护卡可用（已用 ${streak.protectionUsedThisMonth}/1）")
                        else -> HeikaLocale.t("本月保护卡已用（${streak.protectionUsedThisMonth}/1）")
                    }
                    Text(
                        text = protDesc,
                        color = palette.textSecondary,
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        style = TIGHT_TABULAR_STYLE,
                    )
                }

                Spacer(Modifier.width(8.dp))

                if (streak.canProtectToday) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(7.dp))
                            .background(palette.amberBg)
                            .border(0.6.dp, palette.amberText.copy(alpha = 0.35f), RoundedCornerShape(7.dp))
                            .clickable(enabled = !protecting, onClick = onProtectStreak)
                            .padding(horizontal = 10.dp, vertical = 4.5.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = if (protecting) HeikaLocale.t("保护中…") else HeikaLocale.t("使用保护卡"),
                            color = palette.amberText,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            style = TIGHT_TEXT_STYLE,
                        )
                    }
                } else {
                    CreatorCompactPill(
                        label = when {
                            !streak.protectedDate.isNullOrBlank() -> HeikaLocale.t("今日已保护")
                            streak.protectionAvailable -> HeikaLocale.t("保护卡可用")
                            else -> HeikaLocale.t("本月已用")
                        },
                        tone = if (streak.protectionAvailable || !streak.protectedDate.isNullOrBlank()) "green" else "muted",
                        palette = palette,
                    )
                }
            }
        }
    }
}

@Composable
private fun StreakNodeDot(reached: Boolean, palette: CreatorPalette) {
    Box(
        modifier = Modifier
            .size(16.dp)
            .clip(CircleShape)
            .background(if (reached) palette.amberText else palette.inset)
            .then(
                if (!reached) Modifier.border(0.8.dp, palette.hairline, CircleShape)
                else Modifier,
            ),
        contentAlignment = Alignment.Center,
    ) {
        if (reached) {
            Icon(
                imageVector = HeikaIcons.Check,
                contentDescription = null,
                tint = Color(0xFF111218),
                modifier = Modifier.size(10.dp),
            )
        }
    }
}

@Composable
private fun StreakMilestoneCaption(
    daysLabel: String,
    bonusLabel: String,
    reached: Boolean,
    alignment: Alignment.Horizontal,
    palette: CreatorPalette,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier, horizontalAlignment = alignment, verticalArrangement = Arrangement.spacedBy(1.dp)) {
        Text(
            text = daysLabel,
            color = if (reached) palette.textPrimary else palette.textMuted,
            fontSize = 10.5.sp,
            fontWeight = if (reached) FontWeight.SemiBold else FontWeight.Normal,
            style = TIGHT_TABULAR_STYLE,
        )
        Text(
            text = HeikaLocale.t("倍率 $bonusLabel"),
            color = if (reached) palette.amberText else palette.textMuted,
            fontSize = 9.5.sp,
            style = TIGHT_TABULAR_STYLE,
        )
    }
}

@Composable
private fun MilestonePerksCard(
    totalPool: Int,
    perks: List<CreatorPerk>,
    claimingPerkKey: String?,
    palette: CreatorPalette,
    onClaimPerk: (String) -> Unit,
) {
    val unlockedCount = perks.count { it.unlocked || it.claimed }
    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(HeikaLocale.t("激励池里程碑权益"), color = palette.textPrimary, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                CreatorCompactPill(
                    label = HeikaLocale.t("已解锁 $unlockedCount/${perks.size}"),
                    tone = if (unlockedCount > 0) "green" else "muted",
                    palette = palette,
                )
            }

            perks.chunked(2).forEach { pair ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    pair.forEach { perk ->
                        val claimable = perk.unlocked && !perk.claimed
                        val pct = if (perk.thresholdPoints > 0) {
                            (totalPool.toFloat() / perk.thresholdPoints).coerceIn(0f, 1f)
                        } else 1f
                        val remaining = (perk.thresholdPoints - totalPool).coerceAtLeast(0)
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .background(palette.inset)
                                .border(
                                    width = if (claimable) 0.8.dp else 0.6.dp,
                                    color = if (claimable) palette.emeraldText.copy(alpha = 0.55f) else palette.border,
                                    shape = RoundedCornerShape(10.dp),
                                )
                                .padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                CreatorCompactPill(
                                    label = formatThresholdShort(perk.thresholdPoints),
                                    tone = when {
                                        perk.claimed -> "green"
                                        claimable -> "amber"
                                        else -> "muted"
                                    },
                                    palette = palette,
                                )
                                Text(
                                    text = "+${perk.rewardExp} EXP",
                                    color = if (perk.unlocked || perk.claimed) palette.emeraldText else palette.textMuted,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Medium,
                                    style = TIGHT_TABULAR_STYLE,
                                )
                            }

                            Text(
                                text = perk.title,
                                color = palette.textPrimary,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                style = TIGHT_TEXT_STYLE,
                            )

                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(3.5.dp)
                                    .clip(CircleShape)
                                    .background(palette.insetPressed),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth(pct)
                                        .height(3.5.dp)
                                        .clip(CircleShape)
                                        .background(if (perk.claimed || claimable) palette.emeraldText else palette.blue),
                                )
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = if (perk.claimed || remaining == 0) "已达标" else "差 ${formatCompactNumber(remaining)}",
                                    color = palette.textMuted,
                                    fontSize = 9.5.sp,
                                    style = TIGHT_TABULAR_STYLE,
                                )
                                when {
                                    perk.claimed -> CreatorCompactPill(HeikaLocale.t("已领"), "green", palette)
                                    claimable -> {
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(5.dp))
                                                .background(palette.ctaBg)
                                                .clickable(enabled = claimingPerkKey != perk.key) { onClaimPerk(perk.key) }
                                                .padding(horizontal = 8.dp, vertical = 2.5.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                text = if (claimingPerkKey == perk.key) "…" else "领取",
                                                color = palette.ctaText,
                                                fontSize = 10.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                lineHeight = 11.sp,
                                                style = TIGHT_TEXT_STYLE,
                                            )
                                        }
                                    }
                                    else -> Text(
                                        text = "${(pct * 100).toInt()}%",
                                        color = palette.textSecondary,
                                        fontSize = 9.5.sp,
                                        fontWeight = FontWeight.Medium,
                                        style = TIGHT_TABULAR_STYLE,
                                    )
                                }
                            }
                        }
                    }
                    if (pair.size == 1) Spacer(modifier = Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun SpecialtySummaryCard(
    specialty: CreatorSpecialtySummary,
    palette: CreatorPalette,
) {
    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(HeikaLocale.t("专项内容加成统计"), color = palette.textPrimary, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                CreatorCompactPill(
                    label = HeikaLocale.t("合计 +${formatCompactNumber(specialty.totalSpecialtyBonus)}"),
                    tone = if (specialty.totalSpecialtyBonus > 0) "green" else "muted",
                    palette = palette,
                )
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.inset)
                    .border(0.6.dp, palette.border, RoundedCornerShape(10.dp))
                    .padding(vertical = 10.dp, horizontal = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                listOf(
                    Triple(HeikaLocale.t("实况首发"), HeikaLocale.t("${specialty.livePhotoCount} 篇"), "+${formatCompactNumber(specialty.livePhotoBonus)}"),
                    Triple(HeikaLocale.t("应用获取"), HeikaLocale.t("${specialty.appAcquisitionCount} 次"), "+${formatCompactNumber(specialty.appAcquisitionBonus)}"),
                    Triple(HeikaLocale.t("官方精选"), HeikaLocale.t("${specialty.featuredCount} 篇"), "+${formatCompactNumber(specialty.featuredBonus)}"),
                ).forEachIndexed { idx, (title, countText, bonusText) ->
                    if (idx > 0) {
                        Box(
                            modifier = Modifier
                                .width(0.6.dp)
                                .height(36.dp)
                                .background(palette.hairline),
                        )
                    }
                    Column(
                        modifier = Modifier.weight(1f),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            text = bonusText,
                            color = palette.emeraldText,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold,
                            style = TIGHT_TABULAR_STYLE,
                        )
                        Text(
                            text = title,
                            color = palette.textPrimary,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.Medium,
                            style = TIGHT_TEXT_STYLE,
                        )
                        Text(
                            text = countText,
                            color = palette.textMuted,
                            fontSize = 9.5.sp,
                            style = TIGHT_TABULAR_STYLE,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun FormulaRulesGridCard(
    summary: CreatorIncentiveSummary,
    expandedRuleKey: String?,
    reduceMotion: Boolean,
    palette: CreatorPalette,
    onToggleRule: (String) -> Unit,
) {
    val apiRulesByKey = remember(summary.rules) { summary.rules.associateBy { it.key } }
    val items = remember(apiRulesByKey) {
        listOf(
            FormulaGridItem(
                key = "base",
                title = HeikaLocale.t("基础发布分"),
                valueHint = "+100 / +150",
                detail = apiRulesByKey["base"]?.description
                    ?: HeikaLocale.t("视频或多图（≥2张）+150，普通图文 +100；单日最多前 5 篇计入基础分。"),
            ),
            FormulaGridItem(
                key = "quality",
                title = HeikaLocale.t("互动质量分"),
                valueHint = HeikaLocale.t("赞4 · 藏6 · 评5"),
                detail = apiRulesByKey["quality"]?.description
                    ?: HeikaLocale.t("点赞 ×4（上限200）+ 收藏 ×6（上限200）+ 评论 ×5（上限100）+ 完播 ×3（上限300）。"),
            ),
            FormulaGridItem(
                key = "specialty",
                title = HeikaLocale.t("专项内容加成"),
                valueHint = HeikaLocale.t("实况 · 应用 · 精选"),
                detail = apiRulesByKey["specialty"]?.description
                    ?: apiRulesByKey["topic"]?.description
                    ?: HeikaLocale.t("实况首发 +60、关联应用每次获取 +20（上限200）、官方精选 +100；话题/活动单篇 +40。"),
            ),
            FormulaGridItem(
                key = "multiplier",
                title = HeikaLocale.t("活跃与连更倍率"),
                valueHint = HeikaLocale.t("封顶 ×1.65"),
                detail = apiRulesByKey["multiplier"]?.description
                    ?: HeikaLocale.t("3篇×1.2 / 5篇×1.5，连更3/7/14天再叠+0.05/+0.10/+0.15，封顶×1.65"),
            ),
        )
    }

    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(HeikaLocale.t("激励计算公式"), color = palette.textPrimary, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                Text(HeikaLocale.t("点击卡片查看上限"), color = palette.textMuted, fontSize = 10.5.sp, style = TIGHT_TEXT_STYLE)
            }

            items.chunked(2).forEach { pair ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    pair.forEach { item ->
                        val active = expandedRuleKey == item.key
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (active) palette.insetPressed else palette.inset)
                                .border(
                                    width = if (active) 0.8.dp else 0.6.dp,
                                    color = if (active) palette.textSecondary.copy(alpha = 0.45f) else palette.border,
                                    shape = RoundedCornerShape(10.dp),
                                )
                                .clickable { onToggleRule(item.key) }
                                .padding(horizontal = 10.dp, vertical = 9.dp),
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = item.title,
                                    color = palette.textPrimary,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    style = TIGHT_TEXT_STYLE,
                                )
                                CreatorChevronDownIcon(
                                    color = if (active) palette.textPrimary else palette.textMuted,
                                    size = 10.dp,
                                )
                            }
                            Text(
                                text = item.valueHint,
                                color = palette.emeraldText,
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                style = TIGHT_TABULAR_STYLE,
                            )
                        }
                    }
                }
            }

            var lastExpandedItem by remember { mutableStateOf<FormulaGridItem?>(null) }
            val expandedItem = items.firstOrNull { it.key == expandedRuleKey }
            if (expandedItem != null) lastExpandedItem = expandedItem
            AnimatedVisibility(
                visible = expandedItem != null,
                enter = if (reduceMotion) fadeIn(tween(0)) else expandVertically(tween(200, easing = FastOutSlowInEasing)) + fadeIn(tween(180)),
                exit = if (reduceMotion) fadeOut(tween(0)) else shrinkVertically(tween(180, easing = FastOutSlowInEasing)) + fadeOut(tween(140)),
            ) {
                lastExpandedItem?.let { item ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(9.dp))
                            .background(palette.insetPressed)
                            .border(0.6.dp, palette.hairline, RoundedCornerShape(9.dp))
                            .padding(horizontal = 11.dp, vertical = 9.dp),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Text(item.title, color = palette.textPrimary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, style = TIGHT_TEXT_STYLE)
                        Text(item.detail, color = palette.textSecondary, fontSize = 11.sp, lineHeight = 16.sp)
                    }
                }
            }
        }
    }
}
