@file:OptIn(androidx.compose.animation.ExperimentalSharedTransitionApi::class)

package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaSharedSourceTracker
import com.heika.nativeapp.ui.heikaSharedAppIcon
import com.heika.nativeapp.ui.heikaSharedAppText

import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.ui.zIndex
import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import android.content.Context
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidSegmentedBar
import com.heika.nativeapp.ui.HeikaNoticeBus
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource

@Composable
fun AppsAcquisitionsScreen(
    onOpenHome: () -> Unit,
    onOpenDiscover: () -> Unit,
    onOpenDeveloper: () -> Unit,
    onOpenPublish: () -> Unit,
    onOpenAppDetail: (String) -> Unit,
    onBackToMain: () -> Unit,
    onOpenMall: () -> Unit,
    sharedTransitionScope: androidx.compose.animation.SharedTransitionScope? = null,
    animatedVisibilityScope: androidx.compose.animation.AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    viewModel: AppsAcquisitionsViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()
    val hazeState = remember { HazeState() }
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current

    LaunchedEffect(Unit) { viewModel.load() }

    val rawAcqList = state.data?.acquisitions.orEmpty()
    val acqList = remember(rawAcqList) {
        val seen = LinkedHashSet<String>()
        rawAcqList.filter { rec ->
            val key = rec.appId.ifBlank { rec.appSlug.ifBlank { rec.id } }
            seen.add(key)
        }
    }
    val favList = state.data?.favorites.orEmpty()
    val hostedCount = acqList.count { it.channelType == "heika_hosted" }

    val acqListState = androidx.compose.foundation.lazy.rememberLazyListState()
    val statusBarTop = androidx.compose.foundation.layout.WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
    val acqScrolled by remember(acqListState) {
        androidx.compose.runtime.derivedStateOf {
            acqListState.firstVisibleItemIndex > 0 || acqListState.firstVisibleItemScrollOffset > 28
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(p.bg),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .hazeSource(hazeState),
        ) {
            LazyColumn(
                state = acqListState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    top = statusBarTop + 60.dp,
                    bottom = rememberAppsBottomContentPadding(),
                ),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                // 1. 标题与快捷胶囊按钮（圆角胶囊 + 压缩高度）
                item {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(HeikaLocale.t("已获取"), color = p.ink, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line),
                                modifier = Modifier.clickable(onClick = onOpenDiscover),
                            ) {
                                Text(HeikaLocale.t("去发现应用"), color = p.ink, fontSize = 11.5.sp, modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp))
                            }
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line),
                                modifier = Modifier.clickable { viewModel.load() },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Icon(HeikaIcons.Retry, contentDescription = null, tint = p.ink, modifier = Modifier.size(12.dp))
                                    Text(HeikaLocale.t("刷新"), color = p.ink, fontSize = 11.5.sp)
                                }
                            }
                        }
                    }
                }

                // 2. 统一细描边 4 栏数字概览条（对齐我的页统计条）
                item {
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp),
                        shape = RoundedCornerShape(14.dp),
                        color = p.surface,
                        border = BorderStroke(0.5.dp, p.line),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            AcqStatCell((state.data?.entitlementsCount ?: 0).toString(), HeikaLocale.t("已购权益"), Modifier.weight(1f))
                            Box(Modifier.width(0.5.dp).height(20.dp).background(p.line))
                            AcqStatCell(favList.size.toString(), HeikaLocale.t("应用收藏"), Modifier.weight(1f))
                            Box(Modifier.width(0.5.dp).height(20.dp).background(p.line))
                            AcqStatCell(hostedCount.toString(), HeikaLocale.t("托管下载"), Modifier.weight(1f))
                            Box(Modifier.width(0.5.dp).height(20.dp).background(p.line))
                            AcqStatCell(state.laterApps.size.toString(), HeikaLocale.t("稍后安装"), Modifier.weight(1f))
                        }
                    }
                }

                // 3. 月度黑卡生态足迹与激励卡片（首次访问展开，之后默认折叠为一行摘要）
                state.report?.takeIf { it.enabled }?.let { report ->
                    item {
                        val campaignKey = remember(report.campaignId, report.monthLabel) {
                            report.campaignId.ifBlank { report.monthLabel }.ifBlank { "default" }
                        }
                        val prefs = remember(context) {
                            context.getSharedPreferences("heika_monthly_campaign_seen_v1", Context.MODE_PRIVATE)
                        }
                        var expanded by remember(campaignKey) {
                            val seen = prefs.getBoolean(campaignKey, false)
                            if (!seen) {
                                prefs.edit().putBoolean(campaignKey, true).apply()
                            }
                            mutableStateOf(!seen)
                        }
                        val headingText = report.title.ifBlank {
                            "${report.monthLabel} · 黑卡生态足迹与激励"
                        }

                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp),
                            shape = RoundedCornerShape(14.dp),
                            color = p.surface,
                            border = BorderStroke(0.5.dp, p.line),
                        ) {
                            Column(
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = if (expanded) 14.dp else 11.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { expanded = !expanded },
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Row(
                                        modifier = Modifier.weight(1f),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Icon(HeikaIcons.Sparkles, contentDescription = null, tint = p.gold, modifier = Modifier.size(15.dp))
                                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(
                                                headingText,
                                                color = p.ink,
                                                fontSize = 14.sp,
                                                fontWeight = FontWeight.Bold,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            if (!expanded) {
                                                Text(
                                                    HeikaLocale.t("已获 +${report.earnedPotentialCoins} / ${report.totalRewardCoins} 黑卡币 · ${report.tasks.count { it.completed }}/${report.tasks.size} 任务达成"),
                                                    color = p.ink3,
                                                    fontSize = 11.sp,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                            }
                                        }
                                    }
                                    Spacer(Modifier.size(8.dp))
                                    Text(
                                        text = if (expanded) HeikaLocale.t("收起 ▴") else HeikaLocale.t("展开 ▾"),
                                        color = p.ink3,
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                }
                                if (expanded) {
                                    if (report.subtitle.isNotBlank()) {
                                        Text(report.subtitle, color = p.ink2, fontSize = 12.sp)
                                    }
                                    HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                    Row(modifier = Modifier.fillMaxWidth()) {
                                        ReportCell(report.monthlyAcquisitions.toString(), HeikaLocale.t("本月获取"), p.ink, Modifier.weight(1f))
                                        ReportCell(report.monthlyReviews.toString(), HeikaLocale.t("结构化评测"), p.ink, Modifier.weight(1f))
                                        ReportCell("+${report.earnedPotentialCoins}", HeikaLocale.t("已获黑卡币"), p.gold, Modifier.weight(1f))
                                        ReportCell(report.totalRewardCoins.toString(), HeikaLocale.t("本月可领上限"), p.ink, Modifier.weight(1f))
                                    }
                                    report.tasks.forEach { task ->
                                        Surface(
                                            shape = RoundedCornerShape(8.dp),
                                            color = p.surface2,
                                            border = BorderStroke(0.6.dp, if (task.completed) p.jade.copy(alpha = 0.45f) else p.line),
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(12.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                            ) {
                                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                                    Text(task.title, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                        AppTier3Badge(HeikaLocale.t("+${task.rewardCoins} 黑卡币"), accent = p.gold)
                                                        Text(HeikaLocale.t("进度 ${task.progress} / ${task.target}"), color = p.ink3, fontSize = 11.sp)
                                                    }
                                                }
                                                Spacer(Modifier.size(8.dp))
                                                Surface(
                                                    shape = RoundedCornerShape(999.dp),
                                                    color = if (task.completed) p.jade.copy(alpha = 0.14f) else p.surface3,
                                                    border = BorderStroke(0.6.dp, if (task.completed) p.jade.copy(alpha = 0.5f) else p.lineStrong),
                                                    modifier = Modifier.clickable(enabled = !task.completed) {
                                                        when {
                                                            task.href.contains("discover") -> onOpenDiscover()
                                                            task.href.contains("developer") -> onOpenDeveloper()
                                                            else -> onOpenHome()
                                                        }
                                                    },
                                                ) {
                                                    Text(
                                                        text = if (task.completed) "✓ 已达成" else "去完成",
                                                        color = if (task.completed) p.jade else p.ink,
                                                        fontSize = 11.sp,
                                                        fontWeight = FontWeight.Medium,
                                                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp),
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

                // 4. 液态玻璃分段选择栏
                item {
                    val tabs = listOf(
                        "all" to HeikaLocale.t("全部"),
                        "hosted" to HeikaLocale.t("托管"),
                        "external" to HeikaLocale.t("外链"),
                        "favorites" to HeikaLocale.t("收藏"),
                        "later" to HeikaLocale.t("待装"),
                    )
                    val selectedIdx = tabs.indexOfFirst { it.first == state.filterTab }.coerceAtLeast(0)
                    HeikaLiquidSegmentedBar(
                        labels = tabs.map { it.second },
                        selectedIndex = selectedIdx,
                        onSelect = { idx -> viewModel.selectTab(tabs[idx].first) },
                        hazeState = hazeState,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp),
                        height = 38.dp,
                        fontSize = 12.sp,
                    )
                }

                // 5. 列表内容
                if (state.loading) {
                    item {
                        Box(Modifier.fillMaxWidth().padding(vertical = 32.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = p.gold, modifier = Modifier.size(26.dp), strokeWidth = 2.5.dp)
                        }
                    }
                } else {
                    when (state.filterTab) {
                        "favorites" -> {
                            if (favList.isEmpty()) {
                                item { AppsEmptyBlock(HeikaLocale.t("暂无收藏应用"), HeikaLocale.t("在应用详情点击收藏后将同步展示在这里"), HeikaLocale.t("去发现应用"), onOpenDiscover) }
                            } else {
                                item {
                                    Column(
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth().padding(horizontal = 2.dp),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Spacer(Modifier.weight(1f))
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = Color.Transparent,
                                                modifier = Modifier.clickable {
                                                    val lines = favList.take(10).mapIndexed { i, f -> "${i + 1}. ${f.appName}" }.joinToString("\n")
                                                    val shareText = "HEIKA 黑卡应用 · 我的收藏清单（${favList.size} 款）\n$lines\n来自黑卡应用中心"
                                                    runCatching {
                                                        val send = Intent(Intent.ACTION_SEND).apply {
                                                            type = "text/plain"
                                                            putExtra(Intent.EXTRA_TEXT, shareText)
                                                        }
                                                        context.startActivity(Intent.createChooser(send, "分享收藏清单"))
                                                    }
                                                },
                                            ) {
                                                Text(
                                                    text = HeikaLocale.t("分享"),
                                                    color = p.gold,
                                                    fontSize = 11.5.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    modifier = Modifier.padding(horizontal = 11.dp, vertical = 4.dp),
                                                )
                                            }
                                        }
                                        Column {
                                            favList.forEachIndexed { idx, fav ->
                                                if (idx > 0) HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                                Row(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .clickable {
                                                            HeikaSharedSourceTracker.selectApp(fav.appSlug, "apps-acq-fav")
                                                            onOpenAppDetail(fav.appSlug)
                                                        }
                                                        .padding(14.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                                ) {
                                                    Box(
                                                        Modifier.heikaSharedAppIcon(
                                                            sharedTransitionScope = sharedTransitionScope,
                                                            animatedVisibilityScope = animatedVisibilityScope,
                                                            slug = fav.appSlug,
                                                            isDetail = false,
                                                            enabled = sharedElementsEnabled,
                                                            sourceCornerRadius = 12.dp,
                                                            targetCornerRadius = 16.dp,
                                                            sourceTag = "apps-acq-fav",
                                                        ),
                                                    ) {
                                                        AppSquircleIcon(fav.appIconUrl, fav.appName, size = 44.dp)
                                                    }
                                                    Column(modifier = Modifier.weight(1f)) {
                                                        Text(
                                                            fav.appName,
                                                            modifier = Modifier.heikaSharedAppText(
                                                                sharedTransitionScope = sharedTransitionScope,
                                                                animatedVisibilityScope = animatedVisibilityScope,
                                                                slug = fav.appSlug,
                                                                part = "title",
                                                                isDetail = false,
                                                                enabled = sharedElementsEnabled,
                                                                sourceTag = "apps-acq-fav",
                                                            ),
                                                            color = p.ink,
                                                            fontSize = 14.sp,
                                                            fontWeight = FontWeight.SemiBold,
                                                        )
                                                        Text(fav.tagline, color = p.ink2, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                    }
                                                    Text(
                                                        text = HeikaLocale.t("取消收藏"),
                                                        color = p.ink3,
                                                        fontSize = 11.sp,
                                                        modifier = Modifier.clickable { viewModel.removeFavorite(fav.appSlug) },
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        "later" -> {
                            if (state.laterApps.isEmpty()) {
                                item { AppsEmptyBlock(HeikaLocale.t("稍后安装清单为空"), HeikaLocale.t("可在应用详情页右上角菜单加入稍后安装"), HeikaLocale.t("去发现应用"), onOpenDiscover) }
                            } else {
                                item {
                                    Column(
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    ) {
                                        Column {
                                            state.laterApps.forEachIndexed { idx, item ->
                                                if (idx > 0) HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                                Row(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .clickable {
                                                            HeikaSharedSourceTracker.selectApp(item.slug, "apps-acq-later")
                                                            onOpenAppDetail(item.slug)
                                                        }
                                                        .padding(14.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                                ) {
                                                    Box(
                                                        Modifier.heikaSharedAppIcon(
                                                            sharedTransitionScope = sharedTransitionScope,
                                                            animatedVisibilityScope = animatedVisibilityScope,
                                                            slug = item.slug,
                                                            isDetail = false,
                                                            enabled = sharedElementsEnabled,
                                                            sourceCornerRadius = 12.dp,
                                                            targetCornerRadius = 16.dp,
                                                            sourceTag = "apps-acq-later",
                                                        ),
                                                    ) {
                                                        AppSquircleIcon(item.iconUrl, item.name, size = 44.dp)
                                                    }
                                                    Column(modifier = Modifier.weight(1f)) {
                                                        Text(
                                                            item.name,
                                                            modifier = Modifier.heikaSharedAppText(
                                                                sharedTransitionScope = sharedTransitionScope,
                                                                animatedVisibilityScope = animatedVisibilityScope,
                                                                slug = item.slug,
                                                                part = "title",
                                                                isDetail = false,
                                                                enabled = sharedElementsEnabled,
                                                                sourceTag = "apps-acq-later",
                                                            ),
                                                            color = p.ink,
                                                            fontSize = 14.sp,
                                                            fontWeight = FontWeight.SemiBold,
                                                        )
                                                        Text(item.tagline, color = p.ink2, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                    }
                                                    Row(
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                                    ) {
                                                        Text(
                                                            text = HeikaLocale.t("移除"),
                                                            color = p.ink3,
                                                            fontSize = 11.sp,
                                                            modifier = Modifier.clickable { viewModel.removeInstallLater(item) },
                                                        )
                                                        Surface(
                                                            shape = RoundedCornerShape(8.dp),
                                                            color = p.gold,
                                                            modifier = Modifier.clickable { onOpenAppDetail(item.slug) },
                                                        ) {
                                                            Text(
                                                                text = HeikaLocale.t("安装"),
                                                                color = Color(0xFF0B0C0F),
                                                                fontSize = 11.sp,
                                                                fontWeight = FontWeight.SemiBold,
                                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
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
                        else -> {
                            val filtered = when (state.filterTab) {
                                "hosted" -> acqList.filter { it.channelType == "heika_hosted" }
                                "external" -> acqList.filter { it.channelType != "heika_hosted" }
                                else -> acqList
                            }
                            if (filtered.isEmpty()) {
                                item { AppsEmptyBlock(HeikaLocale.t("暂无获取记录"), HeikaLocale.t("体验任意应用后，安装与打开记录将自动保存于此"), HeikaLocale.t("去发现应用"), onOpenDiscover) }
                            } else {
                                item {
                                    Column(
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    ) {
                                        Column {
                                            filtered.forEachIndexed { idx, rec ->
                                                if (idx > 0) HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                                Row(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .clickable {
                                                            HeikaSharedSourceTracker.selectApp(rec.appSlug, "apps-acq-rec")
                                                            onOpenAppDetail(rec.appSlug)
                                                        }
                                                        .padding(14.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                                ) {
                                                    Box(
                                                        Modifier.heikaSharedAppIcon(
                                                            sharedTransitionScope = sharedTransitionScope,
                                                            animatedVisibilityScope = animatedVisibilityScope,
                                                            slug = rec.appSlug,
                                                            isDetail = false,
                                                            enabled = sharedElementsEnabled,
                                                            sourceCornerRadius = 12.dp,
                                                            targetCornerRadius = 16.dp,
                                                            sourceTag = "apps-acq-rec",
                                                        ),
                                                    ) {
                                                        AppSquircleIcon(rec.appIconUrl, rec.appName, size = 44.dp)
                                                    }
                                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                        Text(
                                                            rec.appName,
                                                            modifier = Modifier.heikaSharedAppText(
                                                                sharedTransitionScope = sharedTransitionScope,
                                                                animatedVisibilityScope = animatedVisibilityScope,
                                                                slug = rec.appSlug,
                                                                part = "title",
                                                                isDetail = false,
                                                                enabled = sharedElementsEnabled,
                                                                sourceTag = "apps-acq-rec",
                                                            ),
                                                            color = p.ink,
                                                            fontSize = 14.sp,
                                                            fontWeight = FontWeight.SemiBold,
                                                            maxLines = 1,
                                                            overflow = TextOverflow.Ellipsis,
                                                        )
                                                        val chLabel = if (rec.channelType == "heika_hosted") "托管下载" else "外链访问"
                                                        Text("$chLabel · ${rec.createdAt.take(10)}", color = p.ink3, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                    }
                                                    Box(
                                                        modifier = Modifier
                                                            .height(30.dp)
                                                            .clip(RoundedCornerShape(999.dp))
                                                            .background(p.surface3)
                                                            .padding(horizontal = 14.dp),
                                                        contentAlignment = Alignment.Center,
                                                    ) {
                                                        Text(HeikaLocale.t("打开"), color = p.gold, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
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
            }
        }

        com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop(
            hazeState = hazeState,
            visible = acqScrolled,
            baseColor = p.bg,
            height = statusBarTop + 76.dp,
            modifier = Modifier.align(Alignment.TopCenter).zIndex(1f),
        )
        AppsShellHeader(
            hazeState = hazeState,
            showSearchButton = true,
            onSearch = onOpenDiscover,
            onPublish = onOpenPublish,
            onOpenCollections = { viewModel.openCollections() },
            onBackToMain = onBackToMain,
            onOpenMall = onOpenMall,
            modifier = Modifier.align(Alignment.TopCenter).statusBarsPadding().zIndex(2f),
        )

        if (state.collectionsOpen) {
            AppsCollectionsDialog(
                hazeState = hazeState,
                collections = state.collections,
                busy = state.collectionsBusy,
                onDismiss = { viewModel.closeCollections() },
                onCreate = { viewModel.createCollection(it) },
                onToggleApp = { cid, s -> viewModel.toggleCollectionApp(cid, s) },
                onDelete = { viewModel.deleteCollection(it) },
                onOpenDiscover = onOpenDiscover,
            )
        }
    }
}

@Composable
private fun AcqStatCell(value: String, label: String, modifier: Modifier = Modifier) {
    val p = rememberAppsPalette()
    Column(
        modifier = modifier.padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(value, color = p.ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
        Text(label, color = p.ink3, fontSize = 11.sp)
    }
}

@Composable
private fun ReportCell(value: String, label: String, valueColor: Color, modifier: Modifier = Modifier) {
    val p = rememberAppsPalette()
    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(value, color = valueColor, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        Text(label, color = p.ink3, fontSize = 11.sp)
    }
}
