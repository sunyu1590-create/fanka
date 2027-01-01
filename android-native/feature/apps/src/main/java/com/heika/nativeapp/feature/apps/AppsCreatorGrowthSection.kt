package com.heika.nativeapp.feature.apps

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.data.DevGrowthHubData
import com.heika.nativeapp.data.DevVersionSummaryItem
import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.LocalHeikaDark

/**
 * 统一实底胶囊分段条：彻底消除玻璃双描边外圈错位，深色/浅色下对比度克制清晰，
 * 且外框高度、圆角、描边与「全部应用汇总」选择器 1:1 严格对齐。
 */
@Composable
internal fun StudioSolidSegmentedBar(
    labels: List<String>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    p: AppsPalette,
    modifier: Modifier = Modifier,
    height: Dp = 40.dp,
    badges: List<Int> = emptyList(),
) {
    val isDark = LocalHeikaDark.current
    val activeBg = if (isDark) Color(0xFF2C3038) else Color(0xFF181A1F)
    val activeBorder = if (isDark) BorderStroke(0.6.dp, Color.White.copy(alpha = 0.14f)) else null
    val activeText = Color.White

    Surface(
        shape = RoundedCornerShape(999.dp),
        color = p.surface,
        border = BorderStroke(0.5.dp, p.line),
        modifier = modifier.height(height),
    ) {
        Row(
            modifier = Modifier
                .fillMaxSize()
                .padding(3.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            labels.forEachIndexed { idx, label ->
                val selected = idx == selectedIndex
                val badgeCount = badges.getOrNull(idx) ?: 0
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (selected) activeBg else Color.Transparent,
                    border = if (selected) activeBorder else null,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(999.dp))
                        .clickable { onSelect(idx) },
                ) {
                    Row(
                        modifier = Modifier.fillMaxSize().padding(horizontal = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Text(
                            text = label,
                            color = if (selected) activeText else p.ink2,
                            fontSize = 12.sp,
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (badgeCount > 0) {
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = p.gold,
                                modifier = Modifier.padding(start = 4.dp),
                            ) {
                                Text(
                                    text = badgeCount.toString(),
                                    color = p.primaryInk,
                                    fontSize = 9.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.padding(horizontal = 4.5.dp, vertical = 1.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun StudioDailyBriefingCard(
    growthHub: DevGrowthHubData,
    p: AppsPalette,
    onOpenGrowthTab: () -> Unit,
) {
    val br = growthHub.dailyBriefing
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = p.surface,
        border = BorderStroke(0.6.dp, p.gold.copy(alpha = 0.28f)),
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        HeikaLocale.t("昨日数据简报"),
                        color = p.ink,
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    if (br.dateLabel.isNotBlank()) {
                        Text(br.dateLabel, color = p.ink3, fontSize = 11.5.sp)
                    }
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = p.gold.copy(alpha = 0.14f),
                    border = BorderStroke(0.5.dp, p.gold.copy(alpha = 0.35f)),
                    modifier = Modifier.clickable(onClick = onOpenGrowthTab),
                ) {
                    Text(
                        text = HeikaLocale.t("${growthHub.trafficPool.currentTier} · 领奖励 ›"),
                        color = p.gold,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                    )
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                BriefingStatCell(HeikaLocale.t("昨日浏览"), br.yesterdayViews.toString(), p.ink, Modifier.weight(1f), p)
                BriefingStatCell(HeikaLocale.t("昨日获取"), br.yesterdayAcquisitions.toString(), p.ink, Modifier.weight(1f), p)
                BriefingStatCell(HeikaLocale.t("助推卡"), "${growthHub.availableBoostCards}张", p.gold, Modifier.weight(1f), p)
                BriefingStatCell(HeikaLocale.t("待审"), br.pendingReviewCount.toString(), p.ink2, Modifier.weight(1f), p)
            }
        }
    }
}

@Composable
private fun BriefingStatCell(
    label: String,
    value: String,
    valueColor: Color,
    modifier: Modifier,
    p: AppsPalette,
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(12.dp),
        color = p.surface2,
        border = BorderStroke(0.5.dp, p.line),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(label, color = p.ink3, fontSize = 10.5.sp, maxLines = 1)
            Text(value, color = valueColor, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1)
        }
    }
}

internal fun LazyListScope.studioGrowthTabItems(
    growthHub: DevGrowthHubData,
    publishedApps: List<DevVersionSummaryItem>,
    busyKey: String?,
    p: AppsPalette,
    onClaimIncentive: (String) -> Unit,
    onCheckinBoost: () -> Unit,
    onUseBoostCard: (appId: String, cardType: String) -> Unit,
    onSubmitTopic: (appId: String, topicId: String, note: String) -> Unit,
) {
    // 1. 流量池阶梯
    item(key = "growth_pool") {
        val tp = growthHub.trafficPool
        val tiers = listOf(
            Triple(1, "冷启动池", tp.coldCount),
            Triple(2, "发现推荐池", tp.discoverCount),
            Triple(3, "精选专题池", tp.featuredCount),
            Triple(4, "首页焦点池", tp.heroCount),
        )
        Surface(
            shape = RoundedCornerShape(18.dp),
            color = p.surface,
            border = BorderStroke(0.5.dp, p.line),
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(HeikaLocale.t("应用流量池阶梯"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                        AppTier3Badge(tp.currentTier, accent = p.gold)
                    }
                    Text("Lv.${tp.currentLevel} / 4", color = p.ink3, fontSize = 12.sp)
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    tiers.forEach { (lvl, label, cnt) ->
                        val isCurrent = tp.currentLevel == lvl
                        Surface(
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp),
                            color = if (isCurrent) p.gold.copy(alpha = 0.12f) else p.surface2,
                            border = BorderStroke(
                                0.6.dp,
                                if (isCurrent) p.gold.copy(alpha = 0.55f) else p.line,
                            ),
                        ) {
                            Column(
                                modifier = Modifier.padding(horizontal = 7.dp, vertical = 8.dp),
                                verticalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text("L$lvl", color = if (isCurrent) p.gold else p.ink3, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                    Text("$cnt", color = p.ink, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                }
                                Text(
                                    HeikaLocale.t(label),
                                    color = p.ink,
                                    fontSize = 10.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            tp.nextRequirement,
                            color = p.ink2,
                            fontSize = 11.5.sp,
                            modifier = Modifier.weight(1f),
                        )
                        Text("${tp.progressPct}%", color = p.gold, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                    }
                    LinearProgressIndicator(
                        progress = { (tp.progressPct / 100f).coerceIn(0f, 1f) },
                        color = p.gold,
                        trackColor = p.surface2,
                        strokeCap = StrokeCap.Round,
                        gapSize = 0.dp,
                        drawStopIndicator = {},
                        modifier = Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(999.dp)),
                    )
                }
            }
        }
    }

    // 2. 应用助推卡包
    item(key = "growth_boost") {
        var selectedAppIdx by remember(publishedApps.size) { mutableStateOf(0) }
        var cardTypeIdx by remember { mutableStateOf(0) } // 0=discovery, 1=featured
        val targetApp = publishedApps.getOrNull(selectedAppIdx) ?: publishedApps.firstOrNull()

        Surface(
            shape = RoundedCornerShape(18.dp),
            color = p.surface,
            border = BorderStroke(0.5.dp, p.line),
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(HeikaLocale.t("应用助推卡包"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                        AppTier3Badge(HeikaLocale.t("可用 ${growthHub.availableBoostCards} 张"), accent = p.gold)
                    }
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = if (growthHub.checkedInToday) p.surface2 else p.gold,
                        border = if (growthHub.checkedInToday) BorderStroke(0.5.dp, p.line) else null,
                        modifier = Modifier.clickable(enabled = !growthHub.checkedInToday && busyKey == null) {
                            onCheckinBoost()
                        },
                    ) {
                        Text(
                            text = when {
                                growthHub.checkedInToday -> HeikaLocale.t("已签 (${growthHub.streakDays}天)")
                                busyKey == "checkin" -> HeikaLocale.t("领取中…")
                                else -> HeikaLocale.t("每日签到领卡")
                            },
                            color = if (growthHub.checkedInToday) p.ink3 else p.primaryInk,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp),
                        )
                    }
                }

                if (targetApp != null) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = p.surface2,
                            border = BorderStroke(0.5.dp, p.line),
                            modifier = Modifier
                                .weight(1f)
                                .clickable {
                                    if (publishedApps.size > 1) {
                                        selectedAppIdx = (selectedAppIdx + 1) % publishedApps.size.coerceAtMost(30)
                                    }
                                },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 11.dp, vertical = 9.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    targetApp.appName,
                                    color = p.ink,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                Text("切换 ▾", color = p.ink3, fontSize = 11.sp)
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = if (growthHub.availableBoostCards > 0) p.gold else p.surface2,
                            modifier = Modifier.clickable(enabled = growthHub.availableBoostCards > 0 && busyKey == null) {
                                onUseBoostCard(targetApp.appId, if (cardTypeIdx == 1) "featured" else "discovery")
                            },
                        ) {
                            Text(
                                text = if (busyKey == "use_boost") HeikaLocale.t("激活中…") else HeikaLocale.t("立即助推"),
                                color = if (growthHub.availableBoostCards > 0) p.primaryInk else p.ink3,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
                            )
                        }
                    }

                    StudioSolidSegmentedBar(
                        labels = listOf(HeikaLocale.t("发现页加权 (+350)"), HeikaLocale.t("精选位助推 (+800)")),
                        selectedIndex = cardTypeIdx,
                        onSelect = { cardTypeIdx = it },
                        p = p,
                        height = 34.dp,
                    )
                }

                if (growthHub.activeBoosts.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        growthHub.activeBoosts.forEach { b ->
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = p.surface2,
                                border = BorderStroke(0.5.dp, p.line),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 9.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(b.appName, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(
                                            HeikaLocale.t("${if (b.cardType == "featured") "精选位助推" else "发现页加权"} · 预计 +${b.estimatedExposure} 曝光"),
                                            color = p.ink3,
                                            fontSize = 11.sp,
                                        )
                                    }
                                    AppTier3Badge(HeikaLocale.t("生效中"), accent = p.gold)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // 3. 应用激励计划
    item(key = "growth_incentives_head") {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(top = 4.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(HeikaLocale.t("应用激励计划"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                AppTier3Badge(HeikaLocale.t("已领 ${growthHub.totalEarnedCoins} 黑卡币"), accent = p.gold)
            }
            if (growthHub.claimableCount > 0) {
                Text(
                    HeikaLocale.t("${growthHub.claimableCount} 项可领"),
                    color = p.gold,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }

    items(growthHub.incentives, key = { "inc_${it.id}" }) { item ->
        val pct = ((item.current.toFloat() / item.target.coerceAtLeast(1).toFloat()) * 100f).toInt().coerceIn(0, 100)
        Surface(
            shape = RoundedCornerShape(14.dp),
            color = p.surface,
            border = BorderStroke(
                0.5.dp,
                if (item.unlocked && !item.claimed) p.gold.copy(alpha = 0.45f) else p.line,
            ),
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(item.title, color = p.ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                        Text("+${item.rewardCoins} 币", color = p.gold, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                    }
                    Text(
                        "${item.desc} · ${item.current}/${item.target}",
                        color = p.ink3,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                when {
                    item.claimed -> {
                        AppTier3Badge(HeikaLocale.t("已领取"), accent = p.ink3)
                    }
                    item.unlocked -> {
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = p.gold,
                            modifier = Modifier.clickable(enabled = busyKey == null) { onClaimIncentive(item.id) },
                        ) {
                            Text(
                                text = if (busyKey == "inc_${item.id}") HeikaLocale.t("领取中") else HeikaLocale.t("领取"),
                                color = p.primaryInk,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                            )
                        }
                    }
                    else -> {
                        Text("$pct%", color = p.ink3, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    }
                }
            }
        }
    }

    // 4. 官方专题投稿
    item(key = "growth_topics") {
        var selectedTopicIdx by remember { mutableStateOf(0) }
        var selectedTopicAppIdx by remember(publishedApps.size) { mutableStateOf(0) }
        var noteText by remember { mutableStateOf("") }
        val activeTopic = growthHub.availableTopics.getOrNull(selectedTopicIdx)
        val targetApp = publishedApps.getOrNull(selectedTopicAppIdx) ?: publishedApps.firstOrNull()

        Surface(
            shape = RoundedCornerShape(18.dp),
            color = p.surface,
            border = BorderStroke(0.5.dp, p.line),
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(HeikaLocale.t("官方专题投稿"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    Text(
                        HeikaLocale.t("已投 ${growthHub.topicSubmissions.size} 次"),
                        color = p.ink3,
                        fontSize = 12.sp,
                    )
                }

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    growthHub.availableTopics.forEachIndexed { idx, tp ->
                        val selected = idx == selectedTopicIdx
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = if (selected) p.gold.copy(alpha = 0.1f) else p.surface2,
                            border = BorderStroke(0.6.dp, if (selected) p.gold.copy(alpha = 0.55f) else p.line),
                            modifier = Modifier.fillMaxWidth().clickable { selectedTopicIdx = idx },
                        ) {
                            Column(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                                verticalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(tp.title, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                    Text(tp.rewardHint, color = p.gold, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
                                }
                                Text(tp.desc, color = p.ink3, fontSize = 11.5.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                }

                if (targetApp != null && activeTopic != null) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = p.surface2,
                            border = BorderStroke(0.5.dp, p.line),
                            modifier = Modifier
                                .weight(1f)
                                .clickable {
                                    if (publishedApps.size > 1) {
                                        selectedTopicAppIdx = (selectedTopicAppIdx + 1) % publishedApps.size.coerceAtMost(30)
                                    }
                                },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 11.dp, vertical = 9.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    targetApp.appName,
                                    color = p.ink,
                                    fontSize = 12.5.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                Text("切换 ▾", color = p.ink3, fontSize = 11.sp)
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = p.gold,
                            modifier = Modifier.clickable(enabled = busyKey == null) {
                                onSubmitTopic(targetApp.appId, activeTopic.id, noteText)
                                noteText = ""
                            },
                        ) {
                            Text(
                                text = if (busyKey == "submit_topic") HeikaLocale.t("提交中…") else HeikaLocale.t("一键投稿"),
                                color = p.primaryInk,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
                            )
                        }
                    }

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(38.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(p.surface2)
                            .border(0.5.dp, p.line, RoundedCornerShape(12.dp))
                            .padding(horizontal = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        BasicTextField(
                            value = noteText,
                            onValueChange = { noteText = it.take(120) },
                            singleLine = true,
                            textStyle = TextStyle(color = p.ink, fontSize = 12.5.sp),
                            cursorBrush = SolidColor(p.gold),
                            modifier = Modifier.weight(1f),
                            decorationBox = { inner ->
                                if (noteText.isEmpty()) {
                                    Text(HeikaLocale.t("自荐理由（选填）…"), color = p.ink3, fontSize = 12.sp)
                                }
                                inner()
                            },
                        )
                    }
                }

                if (growthHub.topicSubmissions.isNotEmpty()) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        growthHub.topicSubmissions.take(8).forEach { sub ->
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = p.surface2,
                                border = BorderStroke(0.5.dp, p.line),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("${sub.appName} → ${sub.topicTitle}", color = p.ink, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        if (sub.note.isNotBlank()) {
                                            Text(sub.note, color = p.ink3, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                    }
                                    AppTier3Badge(
                                        when (sub.status) {
                                            "approved" -> HeikaLocale.t("已入选")
                                            "rejected" -> HeikaLocale.t("未入选")
                                            else -> HeikaLocale.t("评审中")
                                        },
                                        accent = if (sub.status == "approved") p.gold else p.ink2,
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
