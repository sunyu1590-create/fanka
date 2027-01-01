@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.heika.nativeapp.feature.profile.creator

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.ui.HeikaAnimatedRedDot
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.performHeikaHaptic
import kotlin.math.min

@Composable
fun CreatorCenterScreen(
    onBack: () -> Unit,
    onLogin: () -> Unit,
    onPublish: (String?) -> Unit,
    onOpenPost: (HeikaPost) -> Unit = {},
    onOpenPostById: (String) -> Unit = {},
    onEditPost: (String) -> Unit = {},
    onDrafts: () -> Unit = {},
    onManageWorks: () -> Unit = {},
    onSettings: () -> Unit = {},
    onNotifications: () -> Unit = {},
    onOpenWebPath: (String) -> Unit = {},
    viewModel: CreatorViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val palette = rememberCreatorPalette()
    val redDots = state.resolvedRedDots
    val motion = LocalHeikaMotion.current
    val reduceMotion = motion.turboPerformance || motion.mode == "reduce"
    val haptics = LocalHapticFeedback.current
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                viewModel.refreshUnreadNotifications()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    // Keep reference to callback signature cleanly
    val handleActionHref: (String) -> Unit = { href ->
        when {
            href.startsWith("/publish") || href.startsWith("/?compose") -> onPublish(null)
            href.startsWith("/creator?tab=works") -> viewModel.selectMainTab(CreatorMainTab.ANALYTICS, sub = CreatorAnalyticsSub.WORKS)
            href.startsWith("/settings") -> onSettings()
            else -> onOpenWebPath(href)
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.canvas),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Sticky Top Bar
            Surface(color = palette.canvas) {
                Column {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .statusBarsPadding()
                            .height(52.dp)
                            .padding(horizontal = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(CircleShape)
                                .clickable(onClick = onBack),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = HeikaIcons.Back,
                                contentDescription = HeikaLocale.t("返回"),
                                tint = palette.textPrimary,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                        Text(
                            text = HeikaLocale.t("创作者中心"),
                            color = palette.textPrimary,
                            fontSize = 17.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .weight(1f)
                                .padding(start = 4.dp),
                        )
                        Box(
                            modifier = Modifier
                                .size(36.dp)
                                .clip(CircleShape)
                                .clickable { viewModel.setToolsSheetOpen(true) },
                            contentAlignment = Alignment.Center,
                        ) {
                            CreatorGridIcon(color = palette.textPrimary, size = 18.dp)
                        }
                        Box(
                            modifier = Modifier
                                .size(36.dp)
                                .clip(CircleShape)
                                .clickable {
                                    viewModel.clearNotificationDot()
                                    onNotifications()
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(HeikaIcons.Notifications, contentDescription = HeikaLocale.t("通知"), tint = palette.textPrimary, modifier = Modifier.size(19.dp))
                            HeikaAnimatedRedDot(
                                visible = state.unreadNotificationCount > 0,
                                color = Color(0xFFFE2C55),
                                size = 7.dp,
                                borderColor = palette.canvas,
                                borderWidth = 1.dp,
                                modifier = Modifier
                                    .align(Alignment.TopEnd)
                                    .offset(x = (-6).dp, y = 6.dp),
                            )
                        }
                        Box(
                            modifier = Modifier
                                .size(36.dp)
                                .clip(CircleShape)
                                .clickable(onClick = onSettings),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(HeikaIcons.Settings, contentDescription = HeikaLocale.t("设置"), tint = palette.textPrimary, modifier = Modifier.size(19.dp))
                        }
                    }

                    // 4-tab bar with smoothly sliding PURE WHITE (dark) / PURE BLACK (light) underline + red dots
                    BoxWithConstraints(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp),
                    ) {
                        val tabCount = CreatorMainTab.entries.size
                        val tabWidth = maxWidth / tabCount
                        val indicatorWidth = 22.dp
                        val selectedIndex = CreatorMainTab.entries.indexOf(state.mainTab).coerceAtLeast(0)
                        val targetOffset = tabWidth * selectedIndex + (tabWidth - indicatorWidth) / 2f
                        val indicatorOffset by animateDpAsState(
                            targetValue = targetOffset,
                            animationSpec = tween(
                                durationMillis = if (reduceMotion) 0 else 220,
                                easing = FastOutSlowInEasing,
                            ),
                            label = "creator-tab-indicator",
                        )
                        Column(modifier = Modifier.fillMaxWidth()) {
                            Row(modifier = Modifier.fillMaxWidth()) {
                                CreatorMainTab.entries.forEach { tab ->
                                    val selected = state.mainTab == tab
                                    val showDot = when (tab) {
                                        CreatorMainTab.HOME -> false
                                        CreatorMainTab.ANALYTICS -> redDots.analytics
                                        CreatorMainTab.INSPIRATION -> redDots.inspiration
                                        CreatorMainTab.CHECK -> redDots.check
                                    }
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clickable {
                                                if (!selected) performHeikaHaptic(haptics, motion.haptics)
                                                viewModel.selectMainTab(tab)
                                            }
                                            .padding(top = 6.dp, bottom = 8.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                    ) {
                                        Box {
                                            Text(
                                                text = tab.label,
                                                color = if (selected) palette.textPrimary else palette.textMuted,
                                                fontSize = 14.sp,
                                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                                maxLines = 1,
                                                modifier = Modifier.padding(horizontal = 4.dp),
                                            )
                                            HeikaAnimatedRedDot(
                                                visible = showDot,
                                                color = palette.redDot,
                                                size = 6.dp,
                                                modifier = Modifier.align(Alignment.TopEnd),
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
                    HorizontalDivider(color = palette.border, thickness = 0.8.dp)
                }
            }

            // Content body
            if (state.unauth) {
                CreatorUnauthState(palette = palette, onLogin = onLogin)
            } else {
                PullToRefreshBox(
                    isRefreshing = state.refreshing,
                    onRefresh = viewModel::refreshAll,
                    modifier = Modifier.weight(1f),
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .navigationBarsPadding()
                            .padding(bottom = 28.dp),
                    ) {
                        AnimatedContent(
                            targetState = state.mainTab,
                            transitionSpec = {
                                if (reduceMotion) {
                                    fadeIn(tween(0)) togetherWith fadeOut(tween(0))
                                } else {
                                    val forward = targetState.ordinal >= initialState.ordinal
                                    val slideEnter = slideInHorizontally(tween(220, easing = FastOutSlowInEasing)) { w ->
                                        if (forward) w / 16 else -w / 16
                                    } + fadeIn(tween(220, easing = FastOutSlowInEasing))
                                    val slideExit = slideOutHorizontally(tween(220, easing = FastOutSlowInEasing)) { w ->
                                        if (forward) -w / 20 else w / 20
                                    } + fadeOut(tween(170, easing = FastOutSlowInEasing))
                                    slideEnter togetherWith slideExit
                                }
                            },
                            label = "creator-tab-body",
                        ) { activeTab ->
                            when (activeTab) {
                                CreatorMainTab.HOME -> CreatorHomeSection(
                                    state = state,
                                    palette = palette,
                                    redDots = redDots,
                                    onPublish = onPublish,
                                    onDaysChange = viewModel::selectDays,
                                    onClaimMission = viewModel::claimMission,
                                    onOpenMetricsDialog = { viewModel.setMetricsDialogOpen(true) },
                                    onOpenPostById = onOpenPostById,
                                    onNavigateTab = { tab, sub, insp -> viewModel.selectMainTab(tab, sub, insp) },
                                    onOpenTools = { viewModel.setToolsSheetOpen(true) },
                                    onOpenWebPath = onOpenWebPath,
                                    onHomePreviewTab = viewModel::selectHomePreviewTab,
                                    onHomeInspSub = viewModel::selectHomeInspSub,
                                    onRetry = { viewModel.loadAnalytics() },
                                )
                                CreatorMainTab.ANALYTICS -> CreatorAnalyticsSection(
                                    data = state.analytics,
                                    loading = state.loading,
                                    error = state.error,
                                    subTab = state.subTab,
                                    days = state.days,
                                    workFilter = state.workFilter,
                                    workSort = state.workSort,
                                    workQuery = state.workQuery,
                                    claimingKey = state.claimingKey,
                                    claimingPerkKey = state.claimingPerkKey,
                                    protectingStreak = state.protectingStreak,
                                    boostCards = state.boostCards,
                                    boostSummary = state.boostSummary,
                                    contributionTier = state.contributionTier,
                                    expiringCards = state.expiringCards,
                                    breakoutPosts = state.breakoutPosts,
                                    boostLoading = state.boostLoading,
                                    boostError = state.boostError,
                                    boostFilter = state.boostFilter,
                                    checkingIn = state.checkingIn,
                                    compareSelectedIds = state.compareSelectedIds,
                                    dismissedTipIds = state.dismissedTipIds,
                                    redDotsOverride = redDots,
                                    palette = palette,
                                    onSubTabChange = viewModel::selectSubTab,
                                    onDaysChange = viewModel::selectDays,
                                    onWorkFilterChange = viewModel::selectWorkFilter,
                                    onWorkSortChange = viewModel::selectWorkSort,
                                    onWorkQuerySubmit = viewModel::submitWorkQuery,
                                    onClaimMission = viewModel::claimMission,
                                    onClaimPerk = viewModel::claimPerk,
                                    onProtectStreak = viewModel::protectStreak,
                                    onBoostFilterChange = viewModel::selectBoostFilter,
                                    onCheckin = viewModel::performDailyCheckin,
                                    onOpenBoostSheet = { postId, postTitle -> viewModel.openBoostSheet(postId, postTitle) },
                                    onToggleCompareWork = viewModel::toggleCompareWork,
                                    onClearCompare = viewModel::clearCompareWorks,
                                    onRetryBoost = { viewModel.loadBoostCards(isRefresh = true) },
                                    onDismissTip = viewModel::dismissTip,
                                    onPublish = onPublish,
                                    onOpenWork = onOpenPostById,
                                    onEditWork = onEditPost,
                                    onOpenWebPath = onOpenWebPath,
                                    onRetry = { viewModel.loadAnalytics() },
                                )
                                CreatorMainTab.INSPIRATION -> CreatorInspirationSection(
                                    activeTab = state.inspirationTab,
                                    items = state.inspItems,
                                    loading = state.inspLoading,
                                    error = state.inspError,
                                    message = state.inspMessage,
                                    palette = palette,
                                    onTabChange = viewModel::selectInspirationTab,
                                    onPublishTopic = onPublish,
                                    onOpenPostById = onOpenPostById,
                                    onRetry = { viewModel.loadInspiration() },
                                )
                                CreatorMainTab.CHECK -> CreatorCheckSection(
                                    checkData = state.checkData,
                                    checkLoading = state.checkLoading,
                                    checkError = state.checkError,
                                    precheckTitle = state.precheckTitle,
                                    precheckBody = state.precheckBody,
                                    precheckTopic = state.precheckTopic,
                                    precheckLoading = state.precheckLoading,
                                    precheckError = state.precheckError,
                                    precheckResult = state.precheckResult,
                                    palette = palette,
                                    onRetryCheck = { viewModel.loadCheck() },
                                    onPrecheckTitleChange = viewModel::updatePrecheckTitle,
                                    onPrecheckBodyChange = viewModel::updatePrecheckBody,
                                    onPrecheckTopicChange = viewModel::updatePrecheckTopic,
                                    onRunPrecheck = viewModel::runPrecheck,
                                    onActionHref = handleActionHref,
                                )
                            }
                        }
                    }
                }
            }
        }

        // Transient notice toast pill at bottom
        AnimatedVisibility(
            visible = !state.notice.isNullOrBlank(),
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(bottom = 24.dp),
        ) {
            Surface(
                shape = CircleShape,
                color = palette.tooltipBg,
                border = BorderStroke(0.6.dp, palette.border),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(HeikaIcons.Check, contentDescription = null, tint = palette.emeraldText, modifier = Modifier.size(15.dp))
                    Text(state.notice.orEmpty(), color = palette.tooltipText, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }

    if (state.metricsDialogOpen) {
        MetricsGlossaryDialog(
            palette = palette,
            onDismiss = { viewModel.setMetricsDialogOpen(false) },
        )
    }

    if (state.toolsSheetOpen) {
        CreatorToolsBottomSheet(
            palette = palette,
            onDismiss = { viewModel.setToolsSheetOpen(false) },
            onNavigateTab = { tab, sub, insp -> viewModel.selectMainTab(tab, sub, insp) },
            onPublish = { onPublish(null) },
            onDrafts = onDrafts,
            onManageWorks = onManageWorks,
            onSettings = onSettings,
            onOpenWebPath = onOpenWebPath,
        )
    }

    if (state.boostSheetOpen) {
        BoostCardUseSheet(
            cards = state.boostCards,
            eligiblePosts = state.eligiblePosts,
            loading = state.boostLoading,
            submitting = state.usingBoostCard,
            error = state.boostError,
            preselectedPostId = state.boostSheetPreselectedPostId,
            preselectedPostTitle = state.boostSheetPreselectedPostTitle,
            contributionTier = state.contributionTier,
            palette = palette,
            onRetry = { viewModel.loadBoostCards(isRefresh = true) },
            onSubmit = { cardId, postId -> viewModel.useBoostCard(cardId, postId) },
            onDismiss = viewModel::dismissBoostSheet,
        )
    }
}

/* ==================== 首页 ==================== */

@Composable
private fun CreatorHomeSection(
    state: CreatorUiState,
    palette: CreatorPalette,
    redDots: CreatorRedDots,
    onPublish: (String?) -> Unit,
    onDaysChange: (CreatorRangeDays) -> Unit,
    onClaimMission: (String) -> Unit,
    onOpenMetricsDialog: () -> Unit,
    onOpenPostById: (String) -> Unit,
    onNavigateTab: (CreatorMainTab, CreatorAnalyticsSub?, CreatorInspirationTab?) -> Unit,
    onOpenTools: () -> Unit,
    onOpenWebPath: (String) -> Unit,
    onHomePreviewTab: (String) -> Unit,
    onHomeInspSub: (CreatorInspirationTab) -> Unit,
    onRetry: () -> Unit,
) {
    val data = state.analytics
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (!state.error.isNullOrBlank()) {
            CreatorCard(
                palette = palette,
                containerColor = palette.redBg,
                borderColor = palette.red.copy(alpha = 0.25f),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(state.error, color = palette.red, fontSize = 12.sp, modifier = Modifier.weight(1f))
                    Spacer(Modifier.width(8.dp))
                    Text(HeikaLocale.t("重试"), color = palette.red, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.clickable(onClick = onRetry))
                }
            }
        }

        if (state.loading && data == null) {
            Box(Modifier.fillMaxWidth().height(86.dp).clip(RoundedCornerShape(14.dp)).background(palette.card))
            Box(Modifier.fillMaxWidth().height(210.dp).clip(RoundedCornerShape(14.dp)).background(palette.card))
            Box(Modifier.fillMaxWidth().height(170.dp).clip(RoundedCornerShape(14.dp)).background(palette.card))
            return@Column
        }

        if (data == null) return@Column

        val status = mapAccountStatus(data.profile.accountStatus, data.profile.accountStatusLabel)
        val weeklyCalendar = remember(data) { resolveWeeklyCalendar(data) }
        val incentiveSummary = remember(data) { resolveIncentiveSummary(data) }

        // 1. Account card (flat avatar w/ hairline border, NO gradient halo; pure white/black 去发布 button)
        CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(52.dp)
                        .clip(CircleShape)
                        .border(0.8.dp, palette.hairline, CircleShape),
                ) {
                    HeikaAvatar(
                        imageUrl = data.profile.avatarUrl,
                        label = data.profile.nickname,
                        size = 52.dp,
                    )
                }

                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            text = data.profile.nickname,
                            color = palette.textPrimary,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        CreatorStatusPill(label = status.label, tone = status.tone, palette = palette)
                    }
                    if (!data.profile.certificationLabel.isNullOrBlank()) {
                        CreatorStatusPill(label = data.profile.certificationLabel, tone = "blue", palette = palette)
                    }
                    Text(
                        text = data.profile.bio.ifBlank { HeikaLocale.t("持续创作，记录你的高光灵感") },
                        color = palette.textSecondary,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                // Pure white bg + pure black text CTA in Dark mode (inverted in Light mode)
                Surface(
                    shape = RoundedCornerShape(9.dp),
                    color = palette.ctaBg,
                    modifier = Modifier.clickable { onPublish(null) },
                ) {
                    Text(
                        text = HeikaLocale.t("去发布"),
                        color = palette.ctaText,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
                    )
                }
            }
        }

        // 2. Lv.X 创作阶段 card (normal hairline border — NO green border!)
        CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                val stagePct = (data.profile.stage.progress.toFloat() / data.profile.stage.target.coerceAtLeast(1)).coerceIn(0f, 1f)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            CreatorStatusPill(label = "Lv.${data.rewards.level}", tone = "muted", palette = palette)
                            Text(data.profile.stage.title, color = palette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Text(data.profile.stage.description, color = palette.textMuted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Text(
                        text = "${data.profile.stage.progress}/${data.profile.stage.target}",
                        color = palette.textSecondary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }

                // Solid flat stage progress bar
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(CircleShape)
                        .background(palette.inset),
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(stagePct.coerceAtLeast(0.04f))
                            .height(6.dp)
                            .clip(CircleShape)
                            .background(palette.textPrimary),
                    )
                }

                // 一~日 check-in grid with solid emerald check box
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    weeklyCalendar.forEach { day ->
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (day.posted) palette.emeraldBg else palette.inset)
                                .then(
                                    if (day.isToday && !day.posted) {
                                        Modifier.border(1.dp, palette.textSecondary, RoundedCornerShape(8.dp))
                                    } else {
                                        Modifier
                                    },
                                )
                                .padding(vertical = 7.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text(
                                text = day.label,
                                color = if (day.posted) palette.emeraldText else palette.textMuted,
                                fontSize = 10.sp,
                                fontWeight = if (day.isToday) FontWeight.SemiBold else FontWeight.Normal,
                            )
                            if (day.posted) {
                                Icon(
                                    imageVector = HeikaIcons.Check,
                                    contentDescription = HeikaLocale.t("已发布"),
                                    tint = palette.emeraldText,
                                    modifier = Modifier.size(13.dp),
                                )
                            } else {
                                Box(
                                    modifier = Modifier
                                        .size(13.dp)
                                        .clip(CircleShape)
                                        .background(palette.insetPressed),
                                )
                            }
                        }
                    }
                }

                // 3 compact weekly missions
                val missions = data.rewards.weeklyMissions.take(3)
                if (missions.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                        missions.forEach { m ->
                            val done = m.progress >= m.target
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(palette.inset)
                                    .padding(horizontal = 11.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(m.title, color = palette.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        HeikaLocale.t("${min(m.progress, m.target)}/${m.target} · +${m.points} 经验"),
                                        color = palette.textMuted,
                                        fontSize = 10.sp,
                                    )
                                }
                                when {
                                    m.claimed -> CreatorStatusPill(HeikaLocale.t("已领"), "green", palette)
                                    done -> Surface(
                                        shape = RoundedCornerShape(7.dp),
                                        color = palette.emeraldBg,
                                        modifier = Modifier.clickable(enabled = state.claimingKey != m.key) { onClaimMission(m.key) },
                                    ) {
                                        Text(
                                            if (state.claimingKey == m.key) "..." else "领取",
                                            color = palette.emeraldText,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                        )
                                    }
                                    else -> Surface(
                                        shape = RoundedCornerShape(7.dp),
                                        color = palette.card,
                                        border = BorderStroke(0.6.dp, palette.border),
                                        modifier = Modifier.clickable { onPublish(null) },
                                    ) {
                                        Text(
                                            HeikaLocale.t("去完成"),
                                            color = palette.textSecondary,
                                            fontSize = 11.sp,
                                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 3. 数据分析 card (7天/30天 switcher, ? 口径说明, 3 KPI tiles + latest work strip)
        CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(HeikaLocale.t("数据分析"), color = palette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        Box(
                            modifier = Modifier
                                .size(22.dp)
                                .clip(CircleShape)
                                .clickable(onClick = onOpenMetricsDialog),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(HeikaIcons.Help, contentDescription = HeikaLocale.t("数据口径说明"), tint = palette.textMuted, modifier = Modifier.size(15.dp))
                        }
                    }
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(palette.inset)
                            .padding(2.dp),
                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        listOf(CreatorRangeDays.D7, CreatorRangeDays.D30).forEach { opt ->
                            val active = state.days == opt
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(if (active) palette.card else Color.Transparent)
                                    .clickable { onDaysChange(opt) }
                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                            ) {
                                Text(
                                    opt.label,
                                    color = if (active) palette.textPrimary else palette.textMuted,
                                    fontSize = 11.sp,
                                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                )
                            }
                        }
                    }
                }

                // 3 KPI tiles
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf(
                        Triple(HeikaLocale.t("阅读量"), data.kpis.periodViews, data.kpis.viewsDeltaPct),
                        Triple(HeikaLocale.t("净增粉丝"), data.kpis.periodNetFollowers, data.kpis.followersDeltaPct),
                        Triple(HeikaLocale.t("互动点赞"), data.kpis.periodLikes, data.kpis.likesDeltaPct),
                    ).forEach { (label, value, delta) ->
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .background(palette.inset)
                                .padding(horizontal = 10.dp, vertical = 10.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text(label, color = palette.textSecondary, fontSize = 11.sp, maxLines = 1)
                            Text(formatCompactNumber(value), color = palette.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                            CreatorDeltaBadge(value = delta, palette = palette)
                        }
                    }
                }

                // Latest work strip
                val latest = data.latestWork
                if (latest != null) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.inset)
                            .clickable {
                                val id = latest.clientId?.toString() ?: latest.id
                                if (id.isNotBlank()) onOpenPostById(id)
                            }
                            .padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Box(modifier = Modifier.size(width = 44.dp, height = 56.dp)) {
                            CreatorCoverImage(latest.coverUrl, palette, cornerRadius = 6.dp, emptyIconSize = 16.dp, modifier = Modifier.size(width = 44.dp, height = 56.dp))
                            CreatorCoverBadge(latest, palette, modifier = Modifier.align(Alignment.BottomEnd).padding(2.dp))
                        }
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                CreatorStatusPill(HeikaLocale.t("最新作品"), "blue", palette)
                                Text(formatShortDate(latest.publishedAt ?: latest.createdAt), color = palette.textMuted, fontSize = 10.sp)
                            }
                            Text(latest.title.ifBlank { HeikaLocale.t("未命名作品") }, color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                HeikaLocale.t("阅读 ${formatCompactNumber(latest.views)}  ·  点赞 ${formatCompactNumber(latest.likes)}  ·  收藏 ${formatCompactNumber(latest.saves)}"),
                                color = palette.textSecondary,
                                fontSize = 11.sp,
                                maxLines = 1,
                            )
                        }
                        Icon(HeikaIcons.Forward, null, tint = palette.textMuted, modifier = Modifier.size(16.dp))
                    }
                } else {
                    Text(
                        HeikaLocale.t("还没有发布作品，发布后将在此展示最新表现"),
                        color = palette.textMuted,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(vertical = 4.dp),
                    )
                }

                HorizontalDivider(color = palette.hairline, thickness = 0.6.dp)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onNavigateTab(CreatorMainTab.ANALYTICS, CreatorAnalyticsSub.OVERVIEW, null) }
                        .padding(vertical = 2.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(HeikaLocale.t("进入完整数据中心"), color = palette.blue, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    Spacer(Modifier.width(3.dp))
                    Icon(HeikaIcons.Forward, null, tint = palette.blue, modifier = Modifier.size(14.dp))
                }
            }
        }

        // 4. Quick-tool horizontal strip (6 minimalist flat icons)
        CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 10.dp, vertical = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                QuickToolItem(HeikaLocale.t("全部"), palette, onClick = onOpenTools) {
                    CreatorGridIcon(palette.textPrimary, size = 18.dp)
                }
                QuickToolItem(HeikaLocale.t("创作灵感"), palette, onClick = { onNavigateTab(CreatorMainTab.INSPIRATION, null, CreatorInspirationTab.TOPICS) }) {
                    Icon(HeikaIcons.Sparkles, null, tint = palette.textPrimary, modifier = Modifier.size(18.dp))
                }
                QuickToolItem(HeikaLocale.t("账号检测"), palette, onClick = { onNavigateTab(CreatorMainTab.CHECK, null, null) }) {
                    Icon(HeikaIcons.Shield, null, tint = palette.textPrimary, modifier = Modifier.size(18.dp))
                }
                QuickToolItem(HeikaLocale.t("数据中心"), palette, onClick = { onNavigateTab(CreatorMainTab.ANALYTICS, CreatorAnalyticsSub.OVERVIEW, null) }) {
                    CreatorBarChartIcon(palette.blue, size = 18.dp)
                }
                QuickToolItem(HeikaLocale.t("流量激励"), palette, onClick = { onNavigateTab(CreatorMainTab.ANALYTICS, CreatorAnalyticsSub.REWARDS, null) }) {
                    CreatorFlameIcon(palette.emeraldText, size = 18.dp)
                }
                QuickToolItem(HeikaLocale.t("应用中心"), palette, onClick = { onOpenWebPath("/apps/developer") }) {
                    Icon(HeikaIcons.Blocks, null, tint = palette.textPrimary, modifier = Modifier.size(18.dp))
                }
            }
        }

        // 5. Bottom Dual-Tab preview switcher (创作灵感 / 激励概览)
        CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                        listOf("inspiration" to HeikaLocale.t("创作灵感"), "rewards" to HeikaLocale.t("激励概览")).forEach { (key, label) ->
                            val active = state.homePreviewTab == key
                            Column(
                                modifier = Modifier.clickable { onHomePreviewTab(key) },
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Box {
                                    Text(
                                        text = label,
                                        color = if (active) palette.textPrimary else palette.textMuted,
                                        fontSize = 14.sp,
                                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                    )
                                    HeikaAnimatedRedDot(
                                        visible = key == "rewards" && redDots.rewards,
                                        color = palette.redDot,
                                        size = 5.dp,
                                        modifier = Modifier.align(Alignment.TopEnd),
                                    )
                                }
                                Spacer(Modifier.height(4.dp))
                                Box(
                                    modifier = Modifier
                                        .width(18.dp)
                                        .height(2.dp)
                                        .clip(CircleShape)
                                        .background(if (active) palette.textPrimary else Color.Transparent),
                                )
                            }
                        }
                    }

                    Row(
                        modifier = Modifier.clickable {
                            if (state.homePreviewTab == "inspiration") {
                                onNavigateTab(CreatorMainTab.INSPIRATION, null, state.homeInspSub)
                            } else {
                                onNavigateTab(CreatorMainTab.ANALYTICS, CreatorAnalyticsSub.REWARDS, null)
                            }
                        },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(HeikaLocale.t("查看更多"), color = palette.textSecondary, fontSize = 12.sp)
                        Icon(HeikaIcons.Forward, null, tint = palette.textMuted, modifier = Modifier.size(14.dp))
                    }
                }

                if (state.homePreviewTab == "inspiration") {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(7.dp),
                    ) {
                        CreatorInspirationTab.entries.forEach { st ->
                            val active = state.homeInspSub == st
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(7.dp))
                                    .background(if (active) palette.textPrimary else palette.inset)
                                    .clickable { onHomeInspSub(st) }
                                    .padding(horizontal = 10.dp, vertical = 5.dp),
                            ) {
                                Text(
                                    st.label,
                                    color = if (active) palette.canvas else palette.textSecondary,
                                    fontSize = 11.sp,
                                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                )
                            }
                        }
                    }

                    when {
                        state.homeInspLoading -> {
                            repeat(2) {
                                Box(Modifier.fillMaxWidth().height(64.dp).clip(RoundedCornerShape(10.dp)).background(palette.inset))
                            }
                        }
                        state.homeInspItems.isEmpty() -> {
                            Text(HeikaLocale.t("暂无该分类灵感内容，点击右上角探索更多"), color = palette.textMuted, fontSize = 12.sp, modifier = Modifier.padding(vertical = 8.dp))
                        }
                        else -> {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                state.homeInspItems.forEach { item ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(palette.inset)
                                            .padding(horizontal = 11.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                                CreatorStatusPill(item.badge ?: state.homeInspSub.label, if (state.homeInspSub == CreatorInspirationTab.EVENTS) "blue" else "muted", palette)
                                                if (!item.metricLabel.isNullOrBlank()) {
                                                    Text(item.metricLabel, color = palette.textMuted, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                }
                                            }
                                            Text(item.title, color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                        Surface(
                                            shape = RoundedCornerShape(7.dp),
                                            color = palette.ctaBg,
                                            modifier = Modifier.clickable { onPublish(item.topicName) },
                                        ) {
                                            Text(HeikaLocale.t("去发布"), color = palette.ctaText, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                } else {
                    // Incentive overview preview
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.emeraldBg)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column {
                            Text(HeikaLocale.t("当前周期流量激励池"), color = palette.emeraldText, fontSize = 11.sp)
                            Text(formatCompactNumber(incentiveSummary.totalPool), color = palette.emeraldText, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        }
                        CreatorStatusPill(
                            label = HeikaLocale.t("×${String.format(java.util.Locale.US, "%.1f", incentiveSummary.multiplier)} 倍率"),
                            tone = "green",
                            palette = palette,
                        )
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(
                            "经验值" to data.rewards.expTotal,
                            "收到催更" to data.rewards.totalUrges,
                            "合集数量" to data.rewards.seriesCount,
                            "精选收录" to data.rewards.featuredCount,
                        ).forEach { (label, v) ->
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(palette.inset)
                                    .padding(vertical = 9.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(formatCompactNumber(v), color = palette.textPrimary, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                Text(label, color = palette.textMuted, fontSize = 10.sp, maxLines = 1)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun QuickToolItem(
    label: String,
    palette: CreatorPalette,
    onClick: () -> Unit,
    icon: @Composable () -> Unit,
) {
    Column(
        modifier = Modifier
            .width(54.dp)
            .clickable(onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(RoundedCornerShape(11.dp))
                .background(palette.inset),
            contentAlignment = Alignment.Center,
        ) {
            icon()
        }
        Text(label, color = palette.textSecondary, fontSize = 11.sp, maxLines = 1)
    }
}

@Composable
private fun CreatorUnauthState(
    palette: CreatorPalette,
    onLogin: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        CreatorCard(palette = palette, modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 24.dp, vertical = 32.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(52.dp)
                        .clip(CircleShape)
                        .background(palette.inset),
                    contentAlignment = Alignment.Center,
                ) {
                    CreatorBarChartIcon(color = palette.textPrimary, size = 24.dp)
                }
                Text(HeikaLocale.t("登录后进入创作者中心"), color = palette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                Text(
                    HeikaLocale.t("查看作品阅读趋势、粉丝画像、流量激励与账号健康检测"),
                    color = palette.textSecondary,
                    fontSize = 12.sp,
                )
                Spacer(Modifier.height(4.dp))
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = palette.ctaBg,
                    modifier = Modifier.clickable(onClick = onLogin),
                ) {
                    Text(
                        text = HeikaLocale.t("立即登录"),
                        color = palette.ctaText,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 28.dp, vertical = 10.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun MetricsGlossaryDialog(
    palette: CreatorPalette,
    onDismiss: () -> Unit,
) {
    Dialog(onDismissRequest = onDismiss) {
        CreatorCard(
            palette = palette,
            cornerRadius = 16.dp,
            borderColor = palette.hairline,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(HeikaLocale.t("数据口径说明"), color = palette.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Icon(
                        imageVector = HeikaIcons.Close,
                        contentDescription = HeikaLocale.t("关闭"),
                        tint = palette.textMuted,
                        modifier = Modifier
                            .size(18.dp)
                            .clickable(onClick = onDismiss),
                    )
                }

                listOf(
                    "阅读量" to HeikaLocale.t("统计所选时间区间（按东八区自然日）内你的已发布作品被打开与浏览的有效次数。"),
                    "净增粉丝" to HeikaLocale.t("区间新增关注人数减去取关人数；取关事件基于实时关注关系变更日志统计。"),
                    "完读率 & 互动率" to HeikaLocale.t("完读率为完整阅读或划完图集的比例；互动率 =（点赞 + 收藏 + 评论）÷ 区间阅读量。"),
                    "流量激励" to HeikaLocale.t("单篇激励 =（基础分 + 互动质量加成 + 话题加成）× 活跃倍率（3篇×1.2 / 5篇×1.5）。"),
                ).forEach { (title, desc) ->
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(9.dp))
                            .background(palette.inset)
                            .padding(horizontal = 11.dp, vertical = 9.dp),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Text(title, color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Text(desc, color = palette.textSecondary, fontSize = 11.sp, lineHeight = 16.sp)
                    }
                }

                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = palette.ctaBg,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(40.dp)
                        .clickable(onClick = onDismiss),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Text(HeikaLocale.t("知道了"), color = palette.ctaText, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}
