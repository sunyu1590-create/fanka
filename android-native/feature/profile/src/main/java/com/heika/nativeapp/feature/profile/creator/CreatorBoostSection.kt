@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.heika.nativeapp.feature.profile.creator

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.ui.HeikaAnimatedNumber
import com.heika.nativeapp.ui.HeikaAnimatedProgressBar
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaStackedDeck
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.heikaPressScale
import com.heika.nativeapp.ui.performHeikaHaptic
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.util.Locale
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

private val BOOST_TIGHT_TEXT = TextStyle(
    platformStyle = PlatformTextStyle(includeFontPadding = false),
)

private val BOOST_TIGHT_NUM = TextStyle(
    platformStyle = PlatformTextStyle(includeFontPadding = false),
    fontFeatureSettings = "tnum",
)

private val BOOST_FILTERS = listOf(
    "available" to HeikaLocale.t("可用"),
    "active" to HeikaLocale.t("生效中"),
    "used" to HeikaLocale.t("已使用"),
    "expired" to HeikaLocale.t("已过期"),
)

private data class TicketColors(
    val accent: Color,
    val stubBg: Color,
    val border: Color,
    val pillBg: Color,
)

private fun ticketColorsFor(isExposurePack: Boolean, palette: CreatorPalette): TicketColors =
    if (isExposurePack) {
        if (palette.isDark) {
            TicketColors(
                accent = Color(0xFFD8BB70),
                stubBg = Color(0xFF282216),
                border = Color(0xFFD8BB70).copy(alpha = 0.34f),
                pillBg = Color(0xFF282216),
            )
        } else {
            TicketColors(
                accent = Color(0xFF9A6B00),
                stubBg = Color(0xFFFAF3E1),
                border = Color(0xFF9A6B00).copy(alpha = 0.28f),
                pillBg = Color(0xFFFAF3E1),
            )
        }
    } else {
        if (palette.isDark) {
            TicketColors(
                accent = Color(0xFF4A86F7),
                stubBg = Color(0xFF172235),
                border = Color(0xFF4A86F7).copy(alpha = 0.34f),
                pillBg = Color(0xFF172235),
            )
        } else {
            TicketColors(
                accent = Color(0xFF2563EB),
                stubBg = Color(0xFFEBF2FE),
                border = Color(0xFF2563EB).copy(alpha = 0.28f),
                pillBg = Color(0xFFEBF2FE),
            )
        }
    }

private data class StackedTicketGroup(
    val groupKey: String,
    val representative: CreatorBoostCard,
    val cards: List<CreatorBoostCard>,
)

@Composable
fun CreatorBoostSection(
    works: List<CreatorWork>,
    cards: List<CreatorBoostCard>,
    summary: CreatorBoostSummary?,
    contributionTier: CreatorContributionTier? = null,
    analyticsBoostSummary: CreatorBoostAnalyticsSummary?,
    expiringCards: List<CreatorBoostCard>,
    breakoutPosts: List<CreatorBoostEligiblePost>,
    loading: Boolean,
    error: String?,
    filter: String,
    checkingIn: Boolean,
    compareSelectedIds: List<String>,
    palette: CreatorPalette,
    onFilterChange: (String) -> Unit,
    onCheckin: () -> Unit,
    onOpenUseSheet: (postId: String?, postTitle: String?) -> Unit,
    onOpenWork: (String) -> Unit = {},
    onToggleCompareWork: (String) -> Unit,
    onClearCompare: () -> Unit,
    onRetry: () -> Unit,
) {
    val availableCards = remember(cards) { cards.filter { it.status == "available" } }
    val availableCount = summary?.availableCount
        ?: availableCards.size.takeIf { cards.isNotEmpty() }
        ?: analyticsBoostSummary?.availableCount
        ?: 0
    val exposureCount = summary?.exposureCardCount
        ?: availableCards.count { it.isExposurePack }.takeIf { availableCards.isNotEmpty() }
        ?: analyticsBoostSummary?.exposureCardCount
        ?: 0
    val speedCount = summary?.speedCardCount
        ?: availableCards.count { !it.isExposurePack }.takeIf { availableCards.isNotEmpty() }
        ?: analyticsBoostSummary?.speedCardCount
        ?: (availableCount - exposureCount).coerceAtLeast(0)
    val activeCount = summary?.activeCount
        ?: cards.count { it.status == "active" }.takeIf { cards.isNotEmpty() }
        ?: analyticsBoostSummary?.activeCount
        ?: 0
    val usedCount = summary?.usedCount ?: cards.count { it.status == "used" }
    val expiredCount = summary?.expiredCount ?: cards.count { it.status == "expired" }
    val expiringSoonCount = summary?.expiringSoonCount
        ?: expiringCards.size.takeIf { it > 0 }
        ?: analyticsBoostSummary?.expiringSoonCount
        ?: 0
    val checkinStreak = summary?.checkinStreakDays ?: analyticsBoostSummary?.checkinStreakDays ?: 0
    val cycleProgress = (summary?.checkinCycleProgress ?: analyticsBoostSummary?.checkinCycleProgress ?: 0).coerceIn(0, 4)
    val checkedInToday = summary?.checkedInToday ?: analyticsBoostSummary?.checkedInToday ?: false
    val daysUntilNext = summary?.daysUntilNextCard ?: (4 - cycleProgress).coerceAtLeast(1)
    val nextPostMilestone = summary?.nextPostMilestone ?: analyticsBoostSummary?.nextPostMilestone
    val publishedCount = summary?.publishedPostCount ?: works.count { it.status == "published" }
    val postsUntilMilestone = nextPostMilestone?.let { (it - publishedCount).coerceAtLeast(1) }

    val resolvedTier = remember(contributionTier, summary, analyticsBoostSummary) {
        contributionTier ?: CreatorContributionTier(
            level = summary?.currentTierLevel ?: 1,
            label = summary?.currentTierLabel ?: HeikaLocale.t("初芽创作者"),
            multiplier = summary?.currentMultiplier ?: analyticsBoostSummary?.currentMultiplier ?: 1.5,
        )
    }

    val motion = LocalHeikaMotion.current
    val reduceMotion = motion.turboPerformance || motion.mode == "reduce"
    val haptics = LocalHapticFeedback.current
    val nextCheckinIsExposure = (summary?.nextCheckinCardType ?: analyticsBoostSummary?.nextCheckinCardType)
        ?.trim()
        ?.lowercase(Locale.ROOT) == "exposure_pack"
    val finalNodeLabel = if (nextCheckinIsExposure) "曝光卡" else "流量卡"

    var expandedGroupKeys by remember { mutableStateOf<Set<String>>(emptySet()) }
    var stackedMode by remember { mutableStateOf(true) }

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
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
                    Text(error, color = palette.red, fontSize = 12.sp, modifier = Modifier.weight(1f))
                    Spacer(Modifier.width(8.dp))
                    Text(
                        HeikaLocale.t("重试"),
                        color = palette.red,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable(onClick = onRetry),
                    )
                }
            }
        }

        // ① Contribution Tier Card (top of 卡包)
        ContributionTierCard(tier = resolvedTier, palette = palette)

        // ② 我的卡包 Hero Card
        val heroCtaInteraction = remember { MutableInteractionSource() }
        CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        CreatorTicketIcon(color = palette.textPrimary, size = 16.dp)
                        Text(HeikaLocale.t("我的卡包"), color = palette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, style = BOOST_TIGHT_TEXT)
                    }
                    CreatorCompactPill(
                        label = HeikaLocale.t("30天有效期"),
                        tone = "muted",
                        palette = palette,
                        outlined = true,
                        modifier = Modifier.height(19.dp),
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            HeikaAnimatedNumber(
                                value = availableCount,
                                color = palette.textPrimary,
                                fontSize = 32.sp,
                                lineHeight = 34.sp,
                                fontWeight = FontWeight.Bold,
                                style = BOOST_TIGHT_NUM,
                            )
                            Text(
                                text = HeikaLocale.t("张可用"),
                                color = palette.textSecondary,
                                fontSize = 12.5.sp,
                                style = BOOST_TIGHT_TEXT,
                                modifier = Modifier.padding(bottom = 4.dp),
                            )
                        }
                        Text(
                            text = HeikaLocale.t("曝光 $exposureCount · 加速 $speedCount"),
                            color = palette.textMuted,
                            fontSize = 11.5.sp,
                            style = BOOST_TIGHT_NUM,
                        )
                    }

                    Surface(
                        shape = RoundedCornerShape(9.dp),
                        color = if (availableCount > 0) palette.ctaBg else palette.inset,
                        border = if (availableCount > 0) null else BorderStroke(0.6.dp, palette.border),
                        modifier = Modifier
                            .heikaPressScale(heroCtaInteraction)
                            .clickable(
                                interactionSource = heroCtaInteraction,
                                indication = null,
                            ) {
                                performHeikaHaptic(haptics, motion.haptics)
                                onOpenUseSheet(null, null)
                            },
                    ) {
                        Text(
                            text = HeikaLocale.t("选择作品投流"),
                            color = if (availableCount > 0) palette.ctaText else palette.textSecondary,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            style = BOOST_TIGHT_TEXT,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
                        )
                    }
                }
            }
        }

        // ③ 每日签到
        CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(
                            text = HeikaLocale.t("每日签到"),
                            color = palette.textPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            style = BOOST_TIGHT_TEXT,
                        )
                        val streakText = if (checkedInToday) {
                            "还差 $daysUntilNext 天领卡"
                        } else {
                            "今日推进第 ${(cycleProgress + 1).coerceAtMost(4)}/4 天"
                        }
                        Text(
                            text = streakText,
                            color = palette.textMuted,
                            fontSize = 11.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            style = BOOST_TIGHT_NUM,
                        )
                    }
                    Spacer(Modifier.width(10.dp))
                    AnimatedContent(
                        targetState = checkedInToday,
                        transitionSpec = {
                            if (reduceMotion) {
                                fadeIn(tween(0)) togetherWith fadeOut(tween(0))
                            } else {
                                fadeIn(tween(HeikaMotion.quick, easing = FastOutSlowInEasing)) togetherWith
                                    fadeOut(tween(HeikaMotion.quick, easing = FastOutSlowInEasing))
                            }
                        },
                        label = "checkin-action-swap",
                    ) { isChecked ->
                        if (isChecked) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(2.dp),
                                modifier = Modifier.padding(end = 2.dp),
                            ) {
                                Text(HeikaLocale.t("连签"), color = palette.textMuted, fontSize = 11.sp, style = BOOST_TIGHT_TEXT)
                                HeikaAnimatedNumber(
                                    value = checkinStreak,
                                    color = palette.textSecondary,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    style = BOOST_TIGHT_NUM,
                                )
                                Text(HeikaLocale.t("天"), color = palette.textMuted, fontSize = 11.sp, style = BOOST_TIGHT_TEXT)
                            }
                        } else {
                            val checkinInteraction = remember { MutableInteractionSource() }
                            Surface(
                                shape = RoundedCornerShape(9.dp),
                                color = palette.ctaBg,
                                modifier = Modifier
                                    .heikaPressScale(checkinInteraction)
                                    .clickable(
                                        interactionSource = checkinInteraction,
                                        indication = null,
                                        enabled = !checkingIn,
                                    ) {
                                        if (motion.haptics) {
                                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                        }
                                        onCheckin()
                                    },
                            ) {
                                Text(
                                    text = if (checkingIn) HeikaLocale.t("签到中") else HeikaLocale.t("签到"),
                                    color = palette.ctaText,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    style = BOOST_TIGHT_TEXT,
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp),
                                )
                            }
                        }
                    }
                }

                // 4-node horizontal dot/bar strip with animated progress & spring checkmark pop
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    for (day in 1..4) {
                        val reached = day <= cycleProgress
                        val isFinal = day == 4
                        val isTodayNode = !checkedInToday && day == (cycleProgress + 1).coerceAtMost(4)
                        val nodeSize = if (isFinal) 22.dp else 18.dp
                        val checkScale by animateFloatAsState(
                            targetValue = if (reached) 1f else 0f,
                            animationSpec = if (reduceMotion) {
                                tween(0)
                            } else {
                                spring(
                                    dampingRatio = HeikaMotion.popDamping,
                                    stiffness = HeikaMotion.popStiffness,
                                )
                            },
                            label = "checkin-check-$day",
                        )
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(28.dp)
                                    .then(
                                        if (isTodayNode) {
                                            Modifier.border(
                                                width = 1.2.dp,
                                                color = palette.textPrimary,
                                                shape = CircleShape,
                                            )
                                        } else {
                                            Modifier
                                        },
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(nodeSize)
                                        .graphicsLayer {
                                            val pop = if (reached) 0.9f + 0.1f * checkScale else 1f
                                            scaleX = pop
                                            scaleY = pop
                                        }
                                        .clip(CircleShape)
                                        .background(
                                            when {
                                                reached -> palette.emeraldText
                                                isFinal -> palette.amberBg
                                                else -> palette.inset
                                            },
                                        )
                                        .then(
                                            if (!reached) {
                                                Modifier.border(
                                                    width = 0.8.dp,
                                                    color = if (isFinal) palette.amberText.copy(alpha = 0.5f) else palette.hairline,
                                                    shape = CircleShape,
                                                )
                                            } else {
                                                Modifier
                                            },
                                        ),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (reached) {
                                        Icon(
                                            imageVector = HeikaIcons.Check,
                                            contentDescription = null,
                                            tint = Color(0xFF111218),
                                            modifier = Modifier
                                                .size(11.dp)
                                                .graphicsLayer {
                                                    scaleX = checkScale
                                                    scaleY = checkScale
                                                },
                                        )
                                    } else if (isFinal) {
                                        CreatorTicketIcon(color = palette.amberText, size = 11.dp)
                                    } else {
                                        Text(
                                            text = day.toString(),
                                            color = if (isTodayNode) palette.textPrimary else palette.textMuted,
                                            fontSize = 9.5.sp,
                                            fontWeight = if (isTodayNode) FontWeight.SemiBold else FontWeight.Medium,
                                            style = BOOST_TIGHT_NUM,
                                        )
                                    }
                                }
                            }
                            Text(
                                text = if (isFinal) finalNodeLabel else HeikaLocale.t("第${day}天"),
                                color = when {
                                    reached -> palette.emeraldText
                                    isTodayNode -> palette.textPrimary
                                    isFinal -> palette.amberText
                                    else -> palette.textMuted
                                },
                                fontSize = 9.5.sp,
                                fontWeight = if (reached || isFinal || isTodayNode) FontWeight.Medium else FontWeight.Normal,
                                style = BOOST_TIGHT_TEXT,
                            )
                        }
                        if (day < 4) {
                            val segFill by animateFloatAsState(
                                targetValue = if (day < cycleProgress) 1f else 0f,
                                animationSpec = if (reduceMotion) {
                                    tween(0)
                                } else {
                                    tween(
                                        durationMillis = HeikaMotion.control,
                                        easing = FastOutSlowInEasing,
                                    )
                                },
                                label = "checkin-seg-$day",
                            )
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .padding(horizontal = 3.dp)
                                    .padding(bottom = 16.dp)
                                    .height(3.dp)
                                    .clip(CircleShape)
                                    .background(palette.inset),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth(segFill)
                                        .fillMaxHeight()
                                        .clip(CircleShape)
                                        .background(palette.emeraldText),
                                )
                            }
                        }
                    }
                }

                if (postsUntilMilestone != null) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .background(palette.inset)
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        CreatorZapIcon(color = palette.textSecondary, size = 12.dp)
                        Text(
                            text = HeikaLocale.t("再发 $postsUntilMilestone 篇得流量卡"),
                            color = palette.textSecondary,
                            fontSize = 11.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            style = BOOST_TIGHT_NUM,
                        )
                    }
                }
            }
        }

        // ④ Breakout post nudge (outer yellow warning banner removed — urgency lives on ticket cards)
        if (breakoutPosts.isNotEmpty()) {
            val post = breakoutPosts.first()
            val breakoutCtaInteraction = remember { MutableInteractionSource() }
            CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    CreatorCoverImage(
                        url = post.coverUrl,
                        palette = palette,
                        cornerRadius = 6.dp,
                        emptyIconSize = 14.dp,
                        modifier = Modifier.size(38.dp),
                    )
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(
                            text = HeikaLocale.t("《${post.title.ifBlank { "未命名作品" }}》互动高于均值，建议投流"),
                            color = palette.textPrimary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            lineHeight = 16.sp,
                        )
                        Text(
                            text = HeikaLocale.t("曝光 ${formatCompactNumber(post.views)} · 赞 ${formatCompactNumber(post.likes)} · 藏 ${formatCompactNumber(post.bookmarks)}"),
                            color = palette.textMuted,
                            fontSize = 10.5.sp,
                            maxLines = 1,
                            style = BOOST_TIGHT_NUM,
                        )
                    }
                    Surface(
                        shape = RoundedCornerShape(7.dp),
                        color = palette.ctaBg,
                        modifier = Modifier
                            .heikaPressScale(breakoutCtaInteraction)
                            .clickable(
                                interactionSource = breakoutCtaInteraction,
                                indication = null,
                            ) {
                                performHeikaHaptic(haptics, motion.haptics)
                                onOpenUseSheet(post.id, post.title)
                            },
                    ) {
                        Text(
                            text = HeikaLocale.t("投流"),
                            color = palette.ctaText,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            style = BOOST_TIGHT_TEXT,
                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp),
                        )
                    }
                }
            }
        }

        // ⑤ Sliding filter tabs + 叠放/平铺 toggle + stacked-deck card rows
        val countsByFilter = mapOf(
            "available" to availableCount,
            "active" to activeCount,
            "used" to usedCount,
            "expired" to expiredCount,
        )
        val filteredCards = remember(cards, filter) {
            cards.filter { it.status == filter }
        }
        val stackedAvailableGroups = remember(filteredCards, filter) {
            if (filter != "available") {
                emptyList()
            } else {
                filteredCards
                    .groupBy { card ->
                        "${normalizeBoostCardType(card.cardType)}|${card.targetImpressions}|${card.displayBadge.orEmpty()}"
                    }
                    .entries
                    .map { (groupKey, groupCards) ->
                        val sorted = groupCards.sortedBy { it.expiresAt ?: "9999" }
                        StackedTicketGroup(
                            groupKey = groupKey,
                            representative = sorted.first(),
                            cards = sorted,
                        )
                    }
            }
        }
        val hasStackableGroups = filter == "available" && stackedAvailableGroups.any { it.cards.size > 1 }

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val selectedFilterIndex = BOOST_FILTERS.indexOfFirst { it.first == filter }.coerceAtLeast(0)
            BoxWithConstraints(
                modifier = Modifier
                    .weight(1f)
                    .height(36.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(palette.inset)
                    .border(0.6.dp, palette.border, RoundedCornerShape(10.dp))
                    .padding(3.dp),
            ) {
                val segmentWidth = maxWidth / BOOST_FILTERS.size
                val pillOffset by animateDpAsState(
                    targetValue = segmentWidth * selectedFilterIndex,
                    animationSpec = tween(
                        durationMillis = if (reduceMotion) 0 else 210,
                        easing = FastOutSlowInEasing,
                    ),
                    label = "boost-filter-pill",
                )
                Box(
                    modifier = Modifier
                        .offset(x = pillOffset)
                        .width(segmentWidth)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(7.dp))
                        .background(palette.card)
                        .border(0.6.dp, palette.border, RoundedCornerShape(7.dp)),
                )
                Row(modifier = Modifier.fillMaxWidth().fillMaxHeight()) {
                    BOOST_FILTERS.forEach { (key, label) ->
                        val active = filter == key
                        val count = countsByFilter[key] ?: 0
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .clip(RoundedCornerShape(7.dp))
                                .clickable {
                                    if (!active) performHeikaHaptic(haptics, motion.haptics)
                                    onFilterChange(key)
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "$label $count",
                                color = if (active) palette.textPrimary else palette.textMuted,
                                fontSize = 11.sp,
                                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                maxLines = 1,
                                softWrap = false,
                                style = BOOST_TIGHT_NUM,
                            )
                        }
                    }
                }
            }

            if (hasStackableGroups) {
                val toggleInteraction = remember { MutableInteractionSource() }
                Box(
                    modifier = Modifier
                        .height(36.dp)
                        .heikaPressScale(toggleInteraction)
                        .clip(RoundedCornerShape(10.dp))
                        .background(palette.inset)
                        .border(0.6.dp, palette.border, RoundedCornerShape(10.dp))
                        .clickable(
                            interactionSource = toggleInteraction,
                            indication = null,
                        ) {
                            performHeikaHaptic(haptics, motion.haptics)
                            stackedMode = !stackedMode
                        }
                        .padding(horizontal = 10.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = if (stackedMode) HeikaLocale.t("叠放") else HeikaLocale.t("平铺"),
                        color = palette.textPrimary,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        softWrap = false,
                        style = BOOST_TIGHT_TEXT,
                    )
                }
            }
        }

        AnimatedContent(
            targetState = Triple(filter, stackedMode, loading && cards.isEmpty()),
            transitionSpec = {
                if (reduceMotion) {
                    fadeIn(tween(0)) togetherWith fadeOut(tween(0))
                } else {
                    val prevIdx = BOOST_FILTERS.indexOfFirst { it.first == initialState.first }.coerceAtLeast(0)
                    val nextIdx = BOOST_FILTERS.indexOfFirst { it.first == targetState.first }.coerceAtLeast(0)
                    if (prevIdx != nextIdx) {
                        val forward = nextIdx > prevIdx
                        (slideInHorizontally(tween(HeikaMotion.control, easing = FastOutSlowInEasing)) { w ->
                            if (forward) w / 16 else -w / 16
                        } + fadeIn(tween(HeikaMotion.control, easing = FastOutSlowInEasing))) togetherWith
                            (slideOutHorizontally(tween(HeikaMotion.control, easing = FastOutSlowInEasing)) { w ->
                                if (forward) -w / 20 else w / 20
                            } + fadeOut(tween(160, easing = FastOutSlowInEasing)))
                    } else {
                        fadeIn(tween(HeikaMotion.quick, easing = FastOutSlowInEasing)) togetherWith
                            fadeOut(tween(140, easing = FastOutSlowInEasing))
                    }
                }
            },
            label = "boost-card-list",
        ) { (activeFilter, isStacked, isLoading) ->
            val tabCards = remember(cards, activeFilter) {
                cards.filter { it.status == activeFilter }
            }
            val tabStackedGroups = remember(tabCards, activeFilter) {
                if (activeFilter != "available") {
                    emptyList()
                } else {
                    tabCards
                        .groupBy { card ->
                            "${normalizeBoostCardType(card.cardType)}|${card.targetImpressions}|${card.displayBadge.orEmpty()}"
                        }
                        .entries
                        .map { (groupKey, groupCards) ->
                            val sorted = groupCards.sortedBy { it.expiresAt ?: "9999" }
                            StackedTicketGroup(
                                groupKey = groupKey,
                                representative = sorted.first(),
                                cards = sorted,
                            )
                        }
                }
            }
            when {
                isLoading -> {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        repeat(2) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(84.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(palette.card),
                            )
                        }
                    }
                }
                tabCards.isEmpty() -> {
                    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 26.dp, horizontal = 16.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            CreatorTicketIcon(color = palette.textMuted, size = 24.dp)
                            val emptyLabel = when (activeFilter) {
                                "active" -> HeikaLocale.t("暂无生效中的加速券")
                                "used" -> HeikaLocale.t("暂无已使用的加速券")
                                "expired" -> HeikaLocale.t("暂无已过期的加速券")
                                else -> HeikaLocale.t("暂无可用曝光卡或加速卡")
                            }
                            Text(emptyLabel, color = palette.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
                            Text(
                                HeikaLocale.t("每日签到满 4 天或持续发文即可获得曝光卡 / 流量卡"),
                                color = palette.textMuted,
                                fontSize = 11.5.sp,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }
                activeFilter == "available" && isStacked -> {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        tabStackedGroups.forEach { group ->
                            val expanded = group.groupKey in expandedGroupKeys
                            if (group.cards.size > 1) {
                                val backColor = if (group.representative.isExposurePack) {
                                    if (palette.isDark) Color(0xFF222019) else Color(0xFFF5EFE0)
                                } else {
                                    if (palette.isDark) Color(0xFF181E2B) else Color(0xFFEAF0FB)
                                }
                                val backBorderColor = if (isBoostExpiringSoon(group.representative.expiresAt)) {
                                    palette.amberText.copy(alpha = 0.28f)
                                } else {
                                    ticketColorsFor(group.representative.isExposurePack, palette).border.copy(alpha = 0.65f)
                                }
                                HeikaStackedDeck(
                                    items = group.cards,
                                    expanded = expanded,
                                    backCardColor = backColor,
                                    backCardBorderColor = backBorderColor,
                                    cornerRadius = 12.dp,
                                    itemSpacing = 0.dp,
                                    frontContent = { count ->
                                        BoostTicketCard(
                                            card = group.representative,
                                            tierMultiplier = resolvedTier.multiplier,
                                            stackCount = if (expanded) 1 else count,
                                            expanded = expanded,
                                            reduceMotion = reduceMotion,
                                            palette = palette,
                                            onToggleExpand = {
                                                performHeikaHaptic(haptics, motion.haptics)
                                                expandedGroupKeys = if (expanded) {
                                                    expandedGroupKeys - group.groupKey
                                                } else {
                                                    expandedGroupKeys + group.groupKey
                                                }
                                            },
                                            onAction = {
                                                performHeikaHaptic(haptics, motion.haptics)
                                                onOpenUseSheet(null, null)
                                            },
                                        )
                                    },
                                    expandedItemContent = { idx, single ->
                                        if (idx > 0) {
                                            Box(modifier = Modifier.padding(top = 8.dp)) {
                                                BoostTicketCard(
                                                    card = single,
                                                    tierMultiplier = resolvedTier.multiplier,
                                                    stackCount = 1,
                                                    expanded = false,
                                                    reduceMotion = reduceMotion,
                                                    palette = palette,
                                                    onToggleExpand = null,
                                                    onAction = {
                                                        performHeikaHaptic(haptics, motion.haptics)
                                                        onOpenUseSheet(null, null)
                                                    },
                                                )
                                            }
                                        }
                                    },
                                )
                            } else {
                                BoostTicketCard(
                                    card = group.representative,
                                    tierMultiplier = resolvedTier.multiplier,
                                    stackCount = 1,
                                    expanded = false,
                                    reduceMotion = reduceMotion,
                                    palette = palette,
                                    onToggleExpand = null,
                                    onAction = {
                                        performHeikaHaptic(haptics, motion.haptics)
                                        onOpenUseSheet(null, null)
                                    },
                                )
                            }
                        }
                    }
                }
                else -> {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        tabCards.forEach { card ->
                            BoostTicketCard(
                                card = card,
                                tierMultiplier = resolvedTier.multiplier,
                                stackCount = 1,
                                expanded = false,
                                reduceMotion = reduceMotion,
                                palette = palette,
                                onToggleExpand = null,
                                onAction = {
                                    performHeikaHaptic(haptics, motion.haptics)
                                    if (card.status == "active" && !card.postId.isNullOrBlank()) {
                                        onOpenWork(card.postId)
                                    } else {
                                        onOpenUseSheet(null, null)
                                    }
                                },
                            )
                        }
                    }
                }
            }
        }

        // ⑥ 作品对比（任选 2 篇）
        WorkComparisonCard(
            works = works,
            selectedIds = compareSelectedIds,
            palette = palette,
            onToggleWork = onToggleCompareWork,
            onClear = onClearCompare,
        )
    }
}

@Composable
private fun ContributionTierCard(
    tier: CreatorContributionTier,
    palette: CreatorPalette,
) {
    val gold = if (palette.isDark) Color(0xFFD8BB70) else Color(0xFF9A6B00)
    val goldBg = if (palette.isDark) Color(0xFF282216) else Color(0xFFFAF3E1)
    val pct = (tier.progressPct / 100.0).toFloat().coerceIn(0f, 1f)
    CreatorCard(
        palette = palette,
        borderColor = gold.copy(alpha = 0.28f),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Box(
                        modifier = Modifier
                            .height(19.dp)
                            .clip(RoundedCornerShape(5.dp))
                            .background(goldBg)
                            .border(0.6.dp, gold.copy(alpha = 0.34f), RoundedCornerShape(5.dp))
                            .padding(horizontal = 6.5.dp, vertical = 2.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "Lv.${tier.level} ${tier.label}",
                            color = gold,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            style = BOOST_TIGHT_NUM,
                        )
                    }
                    Text(
                        text = HeikaLocale.t("当前加速倍率 ${formatBoostMultiplier(tier.multiplier)}"),
                        color = palette.textPrimary,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        style = BOOST_TIGHT_NUM,
                    )
                }
                Text(
                    text = HeikaLocale.t("${formatCompactNumber(tier.cumulativePoints)} 分"),
                    color = palette.textMuted,
                    fontSize = 11.sp,
                    style = BOOST_TIGHT_NUM,
                )
            }
            HeikaAnimatedProgressBar(
                progress = if (tier.nextLevel == null) 1f else pct.coerceAtLeast(0.04f),
                trackColor = palette.inset,
                fillColor = gold,
                height = 4.dp,
            )
            val hint = if (tier.nextLevel != null) {
                val nextMult = tier.nextMultiplier?.let { "（解锁 ${formatBoostMultiplier(it)}）" }.orEmpty()
                "再得 ${formatCompactNumber(tier.pointsRemaining)} 分升级至 Lv.${tier.nextLevel} ${tier.nextLabel.orEmpty()}$nextMult"
            } else {
                "已达最高贡献等级 · 近7天发布 ${tier.recentPosts7d} 篇"
            }
            Text(
                text = hint,
                color = palette.textSecondary,
                fontSize = 11.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                style = BOOST_TIGHT_NUM,
            )
        }
    }
}

private fun parseBoostInstant(raw: String?): Instant? {
    if (raw.isNullOrBlank()) return null
    return runCatching { Instant.parse(raw) }
        .recoverCatching { OffsetDateTime.parse(raw).toInstant() }
        .getOrNull()
}

private fun formatBoostExpiringBadge(iso: String?): String {
    val target = parseBoostInstant(iso) ?: return "将到期"
    val diffMs = target.toEpochMilli() - System.currentTimeMillis()
    if (diffMs <= 0L) return "已到期"
    val totalHours = diffMs / 3_600_000L
    val days = totalHours / 24L
    return when {
        days >= 1L -> HeikaLocale.t("剩 ${days} 天")
        totalHours >= 1L -> HeikaLocale.t("剩 ${totalHours} 时")
        else -> HeikaLocale.t("剩 ${(diffMs / 60_000L).coerceAtLeast(1L)} 分")
    }
}

private fun formatBoostRemainingCompact(iso: String?): String {
    val target = parseBoostInstant(iso) ?: return ""
    val diffMs = target.toEpochMilli() - System.currentTimeMillis()
    if (diffMs <= 0L) return "已到期"
    val totalHours = diffMs / 3_600_000L
    val days = totalHours / 24L
    val hours = totalHours % 24L
    return when {
        days >= 1L && hours > 0L && days < 10L -> HeikaLocale.t("剩 ${days}天${hours}时")
        days >= 1L -> HeikaLocale.t("剩 ${days}天")
        totalHours >= 1L -> HeikaLocale.t("剩 ${totalHours}时")
        else -> HeikaLocale.t("剩 ${(diffMs / 60_000L).coerceAtLeast(1L)}分")
    }
}

@Composable
private fun BoostTicketCard(
    card: CreatorBoostCard,
    tierMultiplier: Double,
    stackCount: Int,
    expanded: Boolean,
    reduceMotion: Boolean,
    palette: CreatorPalette,
    onToggleExpand: (() -> Unit)?,
    onAction: () -> Unit,
) {
    val isExposure = card.isExposurePack
    val ticketColors = ticketColorsFor(isExposure, palette)
    val expiringSoon = card.status == "available" && isBoostExpiringSoon(card.expiresAt)
    val mutedState = card.status == "used" || card.status == "expired"
    val stubBg = if (mutedState) palette.inset else ticketColors.stubBg
    val accent = if (mutedState) palette.textMuted else ticketColors.accent
    val borderColor = when {
        expiringSoon -> palette.amberText.copy(alpha = 0.48f)
        mutedState -> palette.border
        else -> ticketColors.border
    }

    val stubMainText = if (isExposure) {
        val target = card.targetImpressions.takeIf { it > 0 } ?: 500
        "+${String.format(Locale.US, "%,d", target)}"
    } else {
        val mult = if (card.status == "active" || card.status == "used") {
            card.effectiveMultiplier
        } else {
            maxOf(card.effectiveMultiplier, tierMultiplier)
        }
        formatBoostMultiplier(mult)
    }
    val stubUnitText = if (isExposure) "曝光包" else "7天加速"

    val statusTone = when (card.status) {
        "available" -> if (expiringSoon) "amber" else if (isExposure) "amber" else "blue"
        "active" -> if (isExposure) "amber" else "blue"
        else -> "muted"
    }
    val statusLabel = when (card.status) {
        "available" -> if (expiringSoon) formatBoostExpiringBadge(card.expiresAt) else "可用"
        "active" -> HeikaLocale.t("生效中")
        "used" -> HeikaLocale.t("已结算")
        else -> HeikaLocale.t("已过期")
    }
    val shape = RoundedCornerShape(12.dp)
    val chevronRotation by animateFloatAsState(
        targetValue = if (expanded) 180f else 0f,
        animationSpec = if (reduceMotion) tween(0) else tween(HeikaMotion.quick, easing = FastOutSlowInEasing),
        label = "boost-ticket-chevron",
    )

    Surface(
        shape = shape,
        color = palette.card,
        border = BorderStroke(if (expiringSoon) 1.dp else 0.8.dp, borderColor),
        modifier = Modifier
            .fillMaxWidth()
            .then(if (onToggleExpand != null) Modifier.clickable(onClick = onToggleExpand) else Modifier),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // Left matte numeric stub (82.dp wide)
            Column(
                modifier = Modifier
                    .width(82.dp)
                    .fillMaxHeight()
                    .background(stubBg)
                    .padding(horizontal = 6.dp, vertical = 12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Text(
                    text = card.displayBadge?.takeIf { it.isNotBlank() } ?: stubMainText,
                    color = accent,
                    fontSize = if ((card.displayBadge ?: stubMainText).length >= 6) 15.sp else 18.sp,
                    lineHeight = 20.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    style = BOOST_TIGHT_NUM,
                )
                Spacer(Modifier.height(3.dp))
                Text(
                    text = stubUnitText,
                    color = accent.copy(alpha = 0.86f),
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    style = BOOST_TIGHT_TEXT,
                )
            }

            // Crisp dashed hairline divider with semicircle notches drawn in palette.canvas
            Canvas(
                modifier = Modifier
                    .width(12.dp)
                    .fillMaxHeight(),
            ) {
                val cx = size.width / 2f
                val notchRadius = 5.5.dp.toPx()
                drawLine(
                    color = borderColor,
                    start = Offset(cx, notchRadius + 2.dp.toPx()),
                    end = Offset(cx, size.height - notchRadius - 2.dp.toPx()),
                    strokeWidth = 1.dp.toPx(),
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx()), 0f),
                )
                drawCircle(
                    color = palette.canvas,
                    radius = notchRadius,
                    center = Offset(cx, 0f),
                )
                drawCircle(
                    color = palette.canvas,
                    radius = notchRadius,
                    center = Offset(cx, size.height),
                )
            }

            // Right slimmed ticket body
            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 2.dp, end = 12.dp, top = 11.dp, bottom = 11.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            text = normalizeBoostCardTitle(card.title, card.cardType),
                            color = if (mutedState) palette.textSecondary else palette.textPrimary,
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            style = BOOST_TIGHT_TEXT,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        CreatorCompactPill(
                            label = statusLabel,
                            tone = statusTone,
                            palette = palette,
                            modifier = Modifier.height(19.dp),
                        )
                        if (stackCount > 1) {
                            Box(
                                modifier = Modifier
                                    .height(19.dp)
                                    .clip(RoundedCornerShape(5.dp))
                                    .background(palette.inset)
                                    .border(0.6.dp, palette.hairline, RoundedCornerShape(5.dp))
                                    .padding(horizontal = 6.dp, vertical = 2.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = "×$stackCount",
                                    color = palette.textPrimary,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    style = BOOST_TIGHT_NUM,
                                )
                            }
                        }
                    }
                    if (onToggleExpand != null) {
                        CreatorChevronDownIcon(
                            color = palette.textMuted,
                            size = 13.dp,
                            modifier = Modifier.graphicsLayer { rotationZ = chevronRotation },
                        )
                    }
                }

                val metaText = when (card.status) {
                    "available" -> {
                        val remain = formatBoostRemainingCompact(card.expiresAt).ifBlank { "30天内有效" }
                        "${formatBoostSource(card.sourceType)} · $remain"
                    }
                    "active" -> {
                        val postLabel = card.postTitle?.takeIf(String::isNotBlank)?.let { "《$it》" } ?: HeikaLocale.t("加速中")
                        if (isExposure) {
                            "$postLabel · ${formatCompactNumber(card.deliveredImpressions)}/${formatCompactNumber(card.targetImpressions.coerceAtLeast(card.deliveredImpressions))} 曝光"
                        } else {
                            val remain = formatBoostRemainingCompact(card.endsAt).ifBlank { "生效中" }
                            "$remain · +${formatCompactNumber(card.deltaViews)} 曝光 / +${formatCompactNumber(card.deltaLikes)} 赞 / +${formatCompactNumber(card.deltaBookmarks)} 藏"
                        }
                    }
                    "used" -> {
                        if (isExposure && card.targetImpressions > 0) {
                            "已送达 ${formatCompactNumber(card.deliveredImpressions)}/${formatCompactNumber(card.targetImpressions)} 曝光 · ${formatShortDate(card.settledAt ?: card.endsAt)}"
                        } else {
                            "+${formatCompactNumber(card.deltaViews)} 曝光 / +${formatCompactNumber(card.deltaLikes)} 赞 / +${formatCompactNumber(card.deltaBookmarks)} 藏"
                        }
                    }
                    else -> HeikaLocale.t("已过期 · ${formatShortDate(card.expiresAt)}")
                }
                Text(
                    text = metaText,
                    color = if (expiringSoon) palette.amberText else palette.textSecondary,
                    fontSize = 11.sp,
                    lineHeight = 15.sp,
                    maxLines = if (card.status == "active") 2 else 1,
                    overflow = TextOverflow.Ellipsis,
                    style = BOOST_TIGHT_NUM,
                )

                if (card.status == "available" || card.status == "active") {
                    val actionInteraction = remember { MutableInteractionSource() }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        if (card.status == "active" && isExposure && card.targetImpressions > 0) {
                            HeikaAnimatedProgressBar(
                                progress = card.progressFraction.coerceAtLeast(0.03f),
                                trackColor = palette.inset,
                                fillColor = ticketColors.accent,
                                height = 4.dp,
                                modifier = Modifier.weight(1f),
                            )
                        } else {
                            Spacer(Modifier.weight(1f))
                        }
                        Surface(
                            shape = RoundedCornerShape(7.dp),
                            color = palette.ctaBg,
                            modifier = Modifier
                                .heikaPressScale(actionInteraction)
                                .clickable(
                                    interactionSource = actionInteraction,
                                    indication = null,
                                    onClick = onAction,
                                ),
                        ) {
                            Text(
                                text = if (card.status == "available") HeikaLocale.t("使用") else "查看进度",
                                color = palette.ctaText,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                style = BOOST_TIGHT_TEXT,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

/* ==================== 作品对比（任选 2 篇） ==================== */

@Composable
private fun WorkComparisonCard(
    works: List<CreatorWork>,
    selectedIds: List<String>,
    palette: CreatorPalette,
    onToggleWork: (String) -> Unit,
    onClear: () -> Unit,
) {
    val publishedWorks = remember(works) {
        works.filter { it.id.isNotBlank() && (it.status.isBlank() || it.status == "published") }
    }
    val workA = publishedWorks.firstOrNull { it.id == selectedIds.getOrNull(0) }
    val workB = publishedWorks.firstOrNull { it.id == selectedIds.getOrNull(1) }

    CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = HeikaLocale.t("作品对比（任选 2 篇）"),
                        color = palette.textPrimary,
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        style = BOOST_TIGHT_TEXT,
                    )
                    Text(
                        text = HeikaLocale.t("对比核心互动与内容特征，找出更易起量的写法"),
                        color = palette.textMuted,
                        fontSize = 11.sp,
                        style = BOOST_TIGHT_TEXT,
                    )
                }
                if (selectedIds.isNotEmpty()) {
                    Text(
                        text = HeikaLocale.t("清空"),
                        color = palette.textMuted,
                        fontSize = 11.5.sp,
                        modifier = Modifier.clickable(onClick = onClear),
                    )
                }
            }

            if (publishedWorks.size < 2) {
                Text(
                    text = HeikaLocale.t("至少发布 2 篇作品后即可使用横向对比"),
                    color = palette.textMuted,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(vertical = 8.dp),
                )
            } else {
                // Horizontal picker strip
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    publishedWorks.take(20).forEach { w ->
                        val slot = selectedIds.indexOf(w.id)
                        val selected = slot >= 0
                        Row(
                            modifier = Modifier
                                .width(156.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (selected) palette.blueTint else palette.inset)
                                .border(
                                    width = if (selected) 1.dp else 0.6.dp,
                                    color = if (selected) palette.blueBorder else palette.border,
                                    shape = RoundedCornerShape(10.dp),
                                )
                                .clickable { onToggleWork(w.id) }
                                .padding(horizontal = 8.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            CreatorCoverImage(
                                url = w.coverUrl,
                                palette = palette,
                                cornerRadius = 5.dp,
                                emptyIconSize = 12.dp,
                                modifier = Modifier.size(30.dp),
                            )
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    text = w.title.ifBlank { HeikaLocale.t("未命名作品") },
                                    color = palette.textPrimary,
                                    fontSize = 11.sp,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    style = BOOST_TIGHT_TEXT,
                                )
                                Text(
                                    text = if (selected) HeikaLocale.t("已选 ${if (slot == 0) "A" else "B"}") else "曝光 ${formatCompactNumber(w.views)}",
                                    color = if (selected) palette.blue else palette.textMuted,
                                    fontSize = 9.5.sp,
                                    maxLines = 1,
                                    style = BOOST_TIGHT_NUM,
                                )
                            }
                        }
                    }
                }

                if (workA != null && workB != null) {
                    val engA = if (workA.views > 0) ((workA.likes + workA.saves + workA.comments) * 100.0) / workA.views else 0.0
                    val engB = if (workB.views > 0) ((workB.likes + workB.saves + workB.comments) * 100.0) / workB.views else 0.0
                    val titleLenA = workA.title.trim().length
                    val titleLenB = workB.title.trim().length
                    val tagsA = workA.tagsCount
                    val tagsB = workB.tagsCount

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.inset)
                            .border(0.6.dp, palette.border, RoundedCornerShape(10.dp))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text(HeikaLocale.t("指标"), color = palette.textMuted, fontSize = 10.5.sp, modifier = Modifier.weight(0.9f), style = BOOST_TIGHT_TEXT)
                            Text(
                                "A · ${workA.title.take(6)}",
                                color = palette.textPrimary,
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.weight(1f),
                                style = BOOST_TIGHT_TEXT,
                            )
                            Text(
                                "B · ${workB.title.take(6)}",
                                color = palette.textPrimary,
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.weight(1f),
                                style = BOOST_TIGHT_TEXT,
                            )
                        }
                        HorizontalDivider(color = palette.hairline, thickness = 0.5.dp)

                        CompareMetricRow(HeikaLocale.t("曝光"), formatCompactNumber(workA.views), formatCompactNumber(workB.views), workA.views.toDouble(), workB.views.toDouble(), palette)
                        CompareMetricRow(HeikaLocale.t("点赞"), formatCompactNumber(workA.likes), formatCompactNumber(workB.likes), workA.likes.toDouble(), workB.likes.toDouble(), palette)
                        CompareMetricRow(HeikaLocale.t("收藏"), formatCompactNumber(workA.saves), formatCompactNumber(workB.saves), workA.saves.toDouble(), workB.saves.toDouble(), palette)
                        CompareMetricRow(HeikaLocale.t("评论"), formatCompactNumber(workA.comments), formatCompactNumber(workB.comments), workA.comments.toDouble(), workB.comments.toDouble(), palette)
                        CompareMetricRow(HeikaLocale.t("完播"), formatPct(workA.completionRate ?: 0.0), formatPct(workB.completionRate ?: 0.0), workA.completionRate ?: 0.0, workB.completionRate ?: 0.0, palette)
                        CompareMetricRow(HeikaLocale.t("互动率"), formatPct(engA), formatPct(engB), engA, engB, palette)
                        CompareMetricRow(HeikaLocale.t("标题字数"), HeikaLocale.t("${titleLenA}字"), HeikaLocale.t("${titleLenB}字"), null, null, palette)
                        CompareMetricRow(HeikaLocale.t("标签数"), HeikaLocale.t("${tagsA}个"), HeikaLocale.t("${tagsB}个"), null, null, palette)
                    }

                    val diagnostics = remember(workA, workB, engA, engB, titleLenA, titleLenB, tagsA, tagsB) {
                        buildCompareDiagnostics(workA, workB, engA, engB, titleLenA, titleLenB, tagsA, tagsB)
                    }
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(9.dp))
                            .background(palette.blueTint)
                            .border(0.6.dp, palette.blueBorder.copy(alpha = 0.3f), RoundedCornerShape(9.dp))
                            .padding(horizontal = 11.dp, vertical = 9.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        diagnostics.forEach { sentence ->
                            Text(
                                text = sentence,
                                color = palette.textPrimary,
                                fontSize = 11.5.sp,
                                lineHeight = 16.sp,
                            )
                        }
                    }
                } else {
                    Text(
                        text = if (selectedIds.isEmpty()) HeikaLocale.t("请从上方点选 2 篇已发布作品开始对比") else "再选择 1 篇作品即可生成对比与诊断",
                        color = palette.textMuted,
                        fontSize = 11.5.sp,
                        style = BOOST_TIGHT_TEXT,
                    )
                }
            }
        }
    }
}

@Composable
private fun CompareMetricRow(
    label: String,
    textA: String,
    textB: String,
    numA: Double?,
    numB: Double?,
    palette: CreatorPalette,
) {
    val aWins = numA != null && numB != null && numA > numB + 0.001
    val bWins = numA != null && numB != null && numB > numA + 0.001
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            color = palette.textSecondary,
            fontSize = 11.sp,
            modifier = Modifier.weight(0.9f),
            style = BOOST_TIGHT_TEXT,
        )
        Text(
            text = textA,
            color = if (aWins) palette.emeraldText else palette.textPrimary,
            fontSize = 12.sp,
            fontWeight = if (aWins) FontWeight.Bold else FontWeight.Medium,
            textAlign = TextAlign.Center,
            modifier = Modifier.weight(1f),
            style = BOOST_TIGHT_NUM,
        )
        Text(
            text = textB,
            color = if (bWins) palette.emeraldText else palette.textPrimary,
            fontSize = 12.sp,
            fontWeight = if (bWins) FontWeight.Bold else FontWeight.Medium,
            textAlign = TextAlign.Center,
            modifier = Modifier.weight(1f),
            style = BOOST_TIGHT_NUM,
        )
    }
}

private fun buildCompareDiagnostics(
    workA: CreatorWork,
    workB: CreatorWork,
    engA: Double,
    engB: Double,
    titleLenA: Int,
    titleLenB: Int,
    tagsA: Int,
    tagsB: Int,
): List<String> {
    val notes = mutableListOf<String>()
    val engWinner = if (engA >= engB) "A" to workA else "B" to workB
    val engHigh = maxOf(engA, engB)
    val engLow = minOf(engA, engB)
    if (engHigh - engLow >= 0.5) {
        notes += "诊断：作品 ${engWinner.first} 互动率领先（${formatPct(engHigh)} 对比 ${formatPct(engLow)}），建议沿用其选题切角或投流放大。"
    } else if (workA.views != workB.views) {
        val viewWinner = if (workA.views > workB.views) "A" else "B"
        notes += "诊断：两篇互动率相近，作品 $viewWinner 曝光高出 ${formatCompactNumber(kotlin.math.abs(workA.views - workB.views))}，可重点复盘其封面和发布时间。"
    } else {
        notes += "诊断：两篇整体表现接近，可挑选标签更精准的一篇先做流量卡测试。"
    }

    val compDiff = kotlin.math.abs((workA.completionRate ?: 0.0) - (workB.completionRate ?: 0.0))
    when {
        compDiff >= 5.0 -> {
            val compWinner = if ((workA.completionRate ?: 0.0) >= (workB.completionRate ?: 0.0)) "A" else "B"
            notes += "作品 $compWinner 完播率优势明显，建议将首图和开头节奏保持在同一结构。"
        }
        titleLenA != titleLenB && minOf(titleLenA, titleLenB) < 8 -> {
            val shorter = if (titleLenA < titleLenB) "A" else "B"
            notes += "作品 $shorter 标题偏短，补充核心场景词或结果词通常更有利于搜索和推荐分发。"
        }
        tagsA != tagsB -> {
            val fewer = if (tagsA < tagsB) "A" else "B"
            notes += "作品 $fewer 标签数较少，建议补齐 2～4 个精准话题标签以提升初始匹配度。"
        }
    }
    return notes.take(2)
}

/* ==================== Reusable BoostCardUseSheet Modal ==================== */

@Composable
fun BoostCardUseSheet(
    cards: List<CreatorBoostCard>,
    eligiblePosts: List<CreatorBoostEligiblePost>,
    loading: Boolean,
    submitting: Boolean,
    error: String? = null,
    preselectedPostId: String? = null,
    preselectedPostTitle: String? = null,
    contributionTier: CreatorContributionTier? = null,
    palette: CreatorPalette = rememberCreatorPalette(),
    onRetry: () -> Unit = {},
    onSubmit: (cardId: String, postId: String) -> Unit,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val availableCards = remember(cards) {
        cards.filter { it.status == "available" }.sortedBy { it.expiresAt ?: "9999" }
    }
    val selectablePosts = remember(eligiblePosts, preselectedPostId, preselectedPostTitle) {
        val base = eligiblePosts.filter { it.activeBoostCardId.isNullOrBlank() }
        if (!preselectedPostId.isNullOrBlank() && base.none { it.id == preselectedPostId }) {
            listOf(
                CreatorBoostEligiblePost(
                    id = preselectedPostId,
                    title = preselectedPostTitle?.ifBlank { HeikaLocale.t("当前作品") } ?: HeikaLocale.t("当前作品"),
                    coverUrl = null,
                    views = 0,
                    likes = 0,
                    bookmarks = 0,
                    createdAt = null,
                    activeBoostCardId = null,
                ),
            ) + base
        } else {
            base
        }
    }

    var selectedCardId by remember(availableCards) {
        mutableStateOf(availableCards.firstOrNull()?.id)
    }
    var selectedPostId by remember(selectablePosts, preselectedPostId) {
        mutableStateOf(
            preselectedPostId?.takeIf(String::isNotBlank)
                ?: selectablePosts.firstOrNull()?.id,
        )
    }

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
                .navigationBarsPadding()
                .padding(horizontal = 16.dp)
                .padding(bottom = 22.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = HeikaLocale.t("使用流量卡投流"),
                        color = palette.textPrimary,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.SemiBold,
                        style = BOOST_TIGHT_TEXT,
                    )
                    Text(
                        text = HeikaLocale.t("选择一次性曝光卡或 7 天加速卡，为单篇公开作品提升曝光"),
                        color = palette.textMuted,
                        fontSize = 11.5.sp,
                        style = BOOST_TIGHT_TEXT,
                    )
                }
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

            if (loading && availableCards.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(120.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    CircularProgressIndicator(
                        color = palette.textPrimary,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(22.dp),
                    )
                }
            } else if (!error.isNullOrBlank() && availableCards.isEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(palette.redBg)
                        .padding(14.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(error, color = palette.red, fontSize = 12.sp)
                    Text(
                        HeikaLocale.t("重试"),
                        color = palette.red,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable(onClick = onRetry),
                    )
                }
            } else if (availableCards.isEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(palette.inset)
                        .padding(vertical = 24.dp, horizontal = 16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    CreatorTicketIcon(color = palette.textMuted, size = 24.dp)
                    Text(HeikaLocale.t("当前没有可用的流量卡"), color = palette.textPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
                    Text(HeikaLocale.t("前往创作者中心「卡包」完成 4 天签到即可免费获取流量卡"), color = palette.textMuted, fontSize = 11.5.sp, textAlign = TextAlign.Center)
                }
            } else {
                val activeTierLevel = contributionTier?.level ?: 1
                val activeTierMult = contributionTier?.multiplier ?: 1.5
                val sheetMotion = LocalHeikaMotion.current
                val sheetHaptics = LocalHapticFeedback.current
                Text(HeikaLocale.t("1. 选择卡片类型（一次性曝光卡 / 7天加速卡）"), color = palette.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.Medium, style = BOOST_TIGHT_TEXT)
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 175.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    availableCards.forEach { card ->
                        val active = selectedCardId == card.id
                        val expiring = isBoostExpiringSoon(card.expiresAt)
                        val colors = ticketColorsFor(card.isExposurePack, palette)
                        val previewText = if (card.isExposurePack) {
                            val quota = card.targetImpressions.takeIf { it > 0 } ?: 500
                            "保底送达 +${String.format(Locale.US, "%,d", quota)} 曝光 · ${formatBoostRemaining(card.expiresAt).ifBlank { "30天内有效" }}"
                        } else {
                            val lockMult = maxOf(card.effectiveMultiplier, activeTierMult)
                            "按当前 Lv.$activeTierLevel 锁定 ${formatBoostMultiplier(lockMult)} 倍率 · ${formatBoostRemaining(card.expiresAt).ifBlank { "30天内有效" }}"
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(11.dp))
                                .background(if (active) colors.stubBg else palette.inset)
                                .border(
                                    width = if (active) 1.dp else 0.6.dp,
                                    color = if (active) colors.accent.copy(alpha = 0.72f) else palette.border,
                                    shape = RoundedCornerShape(11.dp),
                                )
                                .clickable { selectedCardId = card.id }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .width(56.dp)
                                    .clip(RoundedCornerShape(7.dp))
                                    .background(if (active) palette.card else colors.stubBg)
                                    .padding(vertical = 5.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = if (card.isExposurePack) {
                                        "+${card.targetImpressions.takeIf { it > 0 } ?: 500}"
                                    } else {
                                        formatBoostMultiplier(maxOf(card.effectiveMultiplier, activeTierMult))
                                    },
                                    color = colors.accent,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    style = BOOST_TIGHT_NUM,
                                )
                            }
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(
                                        normalizeBoostCardTitle(card.title, card.cardType),
                                        color = palette.textPrimary,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        style = BOOST_TIGHT_TEXT,
                                    )
                                    if (expiring) {
                                        CreatorCompactPill(
                                            formatBoostExpiringBadge(card.expiresAt),
                                            "amber",
                                            palette,
                                            modifier = Modifier.height(19.dp),
                                        )
                                    }
                                }
                                Text(
                                    text = previewText,
                                    color = if (active) colors.accent else palette.textMuted,
                                    fontSize = 10.5.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    style = BOOST_TIGHT_NUM,
                                )
                            }
                            if (active) {
                                Icon(HeikaIcons.Check, contentDescription = null, tint = colors.accent, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                }

                Text(HeikaLocale.t("2. 选择投流作品（已发布 · 公开）"), color = palette.textSecondary, fontSize = 12.sp, fontWeight = FontWeight.Medium, style = BOOST_TIGHT_TEXT)
                if (selectablePosts.isEmpty()) {
                    Text(
                        HeikaLocale.t("暂无可投流的已发布公开作品"),
                        color = palette.textMuted,
                        fontSize = 12.sp,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.inset)
                            .padding(14.dp),
                    )
                } else {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 200.dp)
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(7.dp),
                    ) {
                        selectablePosts.forEach { post ->
                            val active = selectedPostId == post.id
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(11.dp))
                                    .background(if (active) palette.blueTint else palette.inset)
                                    .border(
                                        width = if (active) 1.dp else 0.6.dp,
                                        color = if (active) palette.blueBorder else palette.border,
                                        shape = RoundedCornerShape(11.dp),
                                    )
                                    .clickable { selectedPostId = post.id }
                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                CreatorCoverImage(
                                    url = post.coverUrl,
                                    palette = palette,
                                    cornerRadius = 6.dp,
                                    emptyIconSize = 14.dp,
                                    modifier = Modifier.size(38.dp),
                                )
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        text = post.title.ifBlank { HeikaLocale.t("未命名作品") },
                                        color = palette.textPrimary,
                                        fontSize = 12.5.sp,
                                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        style = BOOST_TIGHT_TEXT,
                                    )
                                    Text(
                                        text = if (post.id == preselectedPostId && post.views == 0 && post.likes == 0) {
                                            "当前选中作品"
                                        } else {
                                            "曝光 ${formatCompactNumber(post.views)} · 赞 ${formatCompactNumber(post.likes)} · 藏 ${formatCompactNumber(post.bookmarks)}"
                                        },
                                        color = palette.textMuted,
                                        fontSize = 10.5.sp,
                                        maxLines = 1,
                                        style = BOOST_TIGHT_NUM,
                                    )
                                }
                                if (active) {
                                    Icon(HeikaIcons.Check, contentDescription = null, tint = palette.blue, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }
                }

                val selectedCard = availableCards.firstOrNull { it.id == selectedCardId }
                if (selectedCard != null) {
                    val expectedEffectText = if (selectedCard.isExposurePack) {
                        val quota = selectedCard.targetImpressions.takeIf { it > 0 } ?: 500
                        "预计冲刺 +${String.format(Locale.US, "%,d", quota)} 曝光，14 天内达标自动结算"
                    } else {
                        val lockMult = maxOf(selectedCard.effectiveMultiplier, activeTierMult)
                        val endDate = LocalDate.now(ZoneId.of("Asia/Shanghai"))
                            .plusDays(selectedCard.durationDays.toLong().coerceAtLeast(7L))
                        "Lv.$activeTierLevel 当前 ${formatBoostMultiplier(lockMult)}，预计加速至 ${endDate.monthValue} 月 ${endDate.dayOfMonth} 日"
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(9.dp))
                            .background(palette.inset)
                            .border(0.6.dp, palette.border, RoundedCornerShape(9.dp))
                            .padding(horizontal = 11.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            text = HeikaLocale.t("预计效果"),
                            color = palette.textMuted,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                            style = BOOST_TIGHT_TEXT,
                        )
                        Text(
                            text = expectedEffectText,
                            color = palette.textPrimary,
                            fontSize = 11.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            style = BOOST_TIGHT_NUM,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                val canSubmit = !selectedCardId.isNullOrBlank() && !selectedPostId.isNullOrBlank() && !submitting
                val submitInteraction = remember { MutableInteractionSource() }
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (canSubmit) palette.ctaBg else palette.inset,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(44.dp)
                        .heikaPressScale(submitInteraction)
                        .clickable(
                            interactionSource = submitInteraction,
                            indication = null,
                            enabled = canSubmit,
                        ) {
                            if (sheetMotion.haptics) {
                                sheetHaptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            }
                            onSubmit(selectedCardId!!, selectedPostId!!)
                        },
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Text(
                            text = if (submitting) HeikaLocale.t("开启加速中…") else HeikaLocale.t("确认使用流量卡"),
                            color = if (canSubmit) palette.ctaText else palette.textMuted,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            style = BOOST_TIGHT_TEXT,
                        )
                    }
                }
            }
        }
    }
}

/* ==================== Quick Launch Host (used from ProfileScreen / ManageWorksScreen) ==================== */

data class BoostQuickUiState(
    val loading: Boolean = false,
    val submitting: Boolean = false,
    val error: String? = null,
    val bag: CreatorBoostBagData = CreatorBoostBagData(),
)

@HiltViewModel
class CreatorBoostQuickViewModel @Inject constructor(
    private val repository: HeikaRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(BoostQuickUiState())
    val state = mutableState.asStateFlow()

    fun load() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(loading = true, error = null) }
            try {
                val json = repository.loadCreatorBoostCards()
                val bag = json?.let(CreatorParsers::parseBoostCards) ?: CreatorBoostBagData()
                mutableState.update { it.copy(loading = false, bag = bag, error = null) }
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                mutableState.update {
                    it.copy(
                        loading = false,
                        error = e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("无法加载流量卡包"),
                    )
                }
            }
        }
    }

    fun submit(cardId: String, postId: String, onDone: () -> Unit) {
        if (mutableState.value.submitting) return
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(submitting = true) }
            try {
                val res = repository.useCreatorBoostCard(cardId, postId)
                val msg = res.optString("message").takeIf(String::isNotBlank) ?: "已开启 7 天流量加速"
                HeikaNoticeBus.show(msg, HeikaNoticeKind.SUCCESS)
                onDone()
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                HeikaNoticeBus.show(
                    e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("使用流量卡失败，请稍后重试"),
                    HeikaNoticeKind.ERROR,
                )
            } finally {
                mutableState.update { it.copy(submitting = false) }
            }
        }
    }
}

@Composable
fun BoostCardQuickUseHost(
    postId: String,
    postTitle: String,
    onDismiss: () -> Unit,
    viewModel: CreatorBoostQuickViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LaunchedEffect(postId) {
        viewModel.load()
    }
    BoostCardUseSheet(
        cards = state.bag.cards,
        eligiblePosts = state.bag.eligiblePosts,
        loading = state.loading,
        submitting = state.submitting,
        error = state.error,
        preselectedPostId = postId,
        preselectedPostTitle = postTitle,
        contributionTier = state.bag.contributionTier,
        onRetry = { viewModel.load() },
        onSubmit = { cardId, targetPostId ->
            viewModel.submit(cardId, targetPostId, onDone = onDismiss)
        },
        onDismiss = onDismiss,
    )
}

/* ==================== Minimalist Canvas Icons (Zero Emojis) ==================== */

@Composable
fun CreatorTicketIcon(
    color: Color,
    size: Dp = 16.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val sw = (w * 0.105f).coerceAtLeast(1.3f)
        drawRoundRect(
            color = color,
            topLeft = Offset(w * 0.08f, h * 0.20f),
            size = Size(w * 0.84f, h * 0.60f),
            cornerRadius = CornerRadius(w * 0.14f, w * 0.14f),
            style = Stroke(width = sw, join = StrokeJoin.Round),
        )
        drawLine(
            color = color,
            start = Offset(w * 0.36f, h * 0.26f),
            end = Offset(w * 0.36f, h * 0.74f),
            strokeWidth = sw * 0.9f,
            cap = StrokeCap.Round,
        )
        drawCircle(
            color = color,
            radius = w * 0.06f,
            center = Offset(w * 0.64f, h * 0.50f),
        )
    }
}

@Composable
fun CreatorZapIcon(
    color: Color,
    size: Dp = 14.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val path = Path().apply {
            moveTo(w * 0.56f, h * 0.08f)
            lineTo(w * 0.18f, h * 0.54f)
            lineTo(w * 0.48f, h * 0.54f)
            lineTo(w * 0.42f, h * 0.92f)
            lineTo(w * 0.82f, h * 0.44f)
            lineTo(w * 0.52f, h * 0.44f)
            close()
        }
        drawPath(
            path = path,
            color = color,
            style = Stroke(width = (w * 0.10f).coerceAtLeast(1.3f), join = StrokeJoin.Round, cap = StrokeCap.Round),
        )
    }
}
