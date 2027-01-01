package com.heika.nativeapp.feature.apps

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.DevAnalyticsPoint
import com.heika.nativeapp.data.DeveloperWorkspaceData
import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassButton
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop
import com.heika.nativeapp.ui.LiquidGlassTier
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import javax.inject.Inject
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.roundToInt
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AppsCreatorStudioState(
    val loading: Boolean = true,
    val workspace: DeveloperWorkspaceData? = null,
    val activeTab: Int = 0, // 0=概览与洞察, 1=激励与流量, 2=应用管理, 3=资产与团队
    val rangeDays: Int = 7,
    val selectedAppId: String = "all",
    val onlyWithData: Boolean = true,
    val rankSearch: String = "",
    val rankSort: Int = 0, // 0=获取量, 1=浏览量, 2=转化率
    val rankLimit: Int = 10,
    val appSearch: String = "",
    val statusFilter: Int = 0, // 0=全部, 1=已发布, 2=审核中, 3=草稿
    val appsLimit: Int = 20,
    val growthBusyKey: String? = null,
    val error: String? = null,
)

@HiltViewModel
class AppsCreatorStudioViewModel @Inject constructor(
    private val repo: AppsRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(AppsCreatorStudioState())
    val state: StateFlow<AppsCreatorStudioState> = _state.asStateFlow()

    init {
        load()
    }

    fun load(silent: Boolean = false) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            if (!silent) _state.update { it.copy(loading = true, error = null) }
            runCatching { repo.workspaceData() }
                .onSuccess { ws ->
                    val hasAnyTraffic = ws.versionSummary.any { it.views > 0 || it.acquisitions > 0 }
                    _state.update {
                        it.copy(
                            loading = false,
                            workspace = ws,
                            onlyWithData = if (silent) it.onlyWithData else hasAnyTraffic,
                            error = null,
                        )
                    }
                }
                .onFailure { err ->
                    _state.update {
                        it.copy(
                            loading = false,
                            error = err.message ?: HeikaLocale.t("加载创作者数据失败"),
                        )
                    }
                }
        }
    }

    fun setActiveTab(idx: Int) = _state.update { it.copy(activeTab = idx) }
    fun setRangeDays(days: Int) = _state.update { it.copy(rangeDays = days) }
    fun setSelectedAppId(appId: String) = _state.update { it.copy(selectedAppId = appId) }
    fun toggleOnlyWithData() = _state.update { it.copy(onlyWithData = !it.onlyWithData, rankLimit = 10) }
    fun setOnlyWithData(v: Boolean) = _state.update { it.copy(onlyWithData = v, rankLimit = 10) }
    fun setRankSearch(q: String) = _state.update { it.copy(rankSearch = q, rankLimit = 10) }
    fun setRankSort(sort: Int) = _state.update { it.copy(rankSort = sort, rankLimit = 10) }
    fun loadMoreRanking() = _state.update { it.copy(rankLimit = it.rankLimit + 20) }
    fun setAppSearch(q: String) = _state.update { it.copy(appSearch = q, appsLimit = 20) }
    fun setStatusFilter(idx: Int) = _state.update { it.copy(statusFilter = idx, appsLimit = 20) }
    fun loadMoreApps() = _state.update { it.copy(appsLimit = it.appsLimit + 20) }

    fun claimIncentive(incentiveId: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(growthBusyKey = "inc_$incentiveId") }
            runCatching { repo.claimAppIncentive(incentiveId) }
                .onSuccess { res ->
                    val coins = res.optInt("rewardCoins", 0)
                    HeikaNoticeBus.show(HeikaLocale.t("已领取奖励 +$coins 黑卡币"))
                    load(silent = true)
                }
                .onFailure { err ->
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("领取失败"))
                }
            _state.update { it.copy(growthBusyKey = null) }
        }
    }

    fun checkinBoost() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(growthBusyKey = "checkin") }
            runCatching { repo.checkinAppBoost() }
                .onSuccess { res ->
                    val granted = res.optInt("grantedCards", 1)
                    HeikaNoticeBus.show(HeikaLocale.t("签到成功，获得 $granted 张应用助推卡"))
                    load(silent = true)
                }
                .onFailure { err ->
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("签到失败"))
                }
            _state.update { it.copy(growthBusyKey = null) }
        }
    }

    fun useBoostCard(appId: String, cardType: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(growthBusyKey = "use_boost") }
            runCatching { repo.useAppBoostCard(appId, cardType) }
                .onSuccess {
                    HeikaNoticeBus.show(HeikaLocale.t("助推卡已生效，享 7 天流量加权"))
                    load(silent = true)
                }
                .onFailure { err ->
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("激活失败"))
                }
            _state.update { it.copy(growthBusyKey = null) }
        }
    }

    fun submitTopic(appId: String, topicId: String, note: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(growthBusyKey = "submit_topic") }
            runCatching { repo.submitAppTopic(appId, topicId, note) }
                .onSuccess {
                    HeikaNoticeBus.show(HeikaLocale.t("专题投稿已提交，进入编辑评审"))
                    load(silent = true)
                }
                .onFailure { err ->
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("投稿失败"))
                }
            _state.update { it.copy(growthBusyKey = null) }
        }
    }
}

private fun studioFormatCompact(n: Int): String = when {
    n >= 10000 -> String.format("%.1fw", n / 10000.0)
    n >= 1000 -> String.format("%.1fk", n / 1000.0)
    else -> n.toString()
}

private fun studioFormatBytes(bytes: Long): String = when {
    bytes <= 0L -> "0 MB"
    bytes >= 1024L * 1024L * 1024L -> String.format("%.2f GB", bytes / (1024.0 * 1024.0 * 1024.0))
    else -> String.format("%.1f MB", bytes / (1024.0 * 1024.0))
}

private fun studioPctRatio(num: Int, den: Int): String {
    if (den <= 0) return "0%"
    val pct = ((num.toDouble() / den.toDouble()) * 100.0).coerceIn(0.0, 100.0)
    return String.format("%.1f%%", pct)
}

private fun studioStatusLabel(status: String): String = when (status) {
    "published" -> HeikaLocale.t("已发布")
    "pending", "pending_review" -> HeikaLocale.t("审核中")
    "draft" -> HeikaLocale.t("草稿")
    "rejected" -> HeikaLocale.t("已退回")
    "archived" -> HeikaLocale.t("已下架")
    else -> status
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun AppsCreatorStudioScreen(
    onBack: () -> Unit,
    onOpenDeveloper: () -> Unit,
    onOpenPublish: () -> Unit,
    onOpenAppDetail: (slug: String) -> Unit,
    viewModel: AppsCreatorStudioViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()
    val hazeState = remember { HazeState() }
    val listState = rememberLazyListState()
    var appPickerOpen by remember { mutableStateOf(false) }

    val scrolled by remember(listState) {
        derivedStateOf { listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 28 }
    }

    val ws = state.workspace
    val dev = ws?.developer
    val selectedPerApp = remember(ws, state.selectedAppId) {
        if (state.selectedAppId != "all") ws?.perAppAnalytics?.get(state.selectedAppId) else null
    }
    val series = remember(ws, selectedPerApp, state.rangeDays) {
        if (selectedPerApp != null) {
            if (state.rangeDays == 7) selectedPerApp.series7d else selectedPerApp.series30d
        } else {
            if (state.rangeDays == 7) ws?.series7d.orEmpty() else ws?.series30d.orEmpty()
        }
    }
    var activePointIdx by remember(series) { mutableIntStateOf((series.size - 1).coerceAtLeast(0)) }

    val funnel = selectedPerApp?.funnel ?: ws?.funnel
    val rankingList = remember(ws?.versionSummary, state.onlyWithData, state.rankSearch, state.rankSort) {
        val raw = ws?.versionSummary.orEmpty()
        val q = state.rankSearch.trim().lowercase()
        val filtered = raw.filter { item ->
            if (state.onlyWithData && item.views <= 0 && item.acquisitions <= 0) return@filter false
            if (q.isEmpty()) return@filter true
            item.appName.lowercase().contains(q) || item.slug.lowercase().contains(q)
        }
        when (state.rankSort) {
            1 -> filtered.sortedWith(compareByDescending<com.heika.nativeapp.data.DevVersionSummaryItem> { it.views }.thenByDescending { it.acquisitions })
            2 -> filtered.sortedWith(
                compareByDescending<com.heika.nativeapp.data.DevVersionSummaryItem> {
                    if (it.views > 0) it.acquisitions.toDouble() / it.views.toDouble() else 0.0
                }.thenByDescending { it.acquisitions },
            )
            else -> filtered.sortedWith(compareByDescending<com.heika.nativeapp.data.DevVersionSummaryItem> { it.acquisitions }.thenByDescending { it.views })
        }
    }
    val publishedSummaryApps = remember(ws?.versionSummary) {
        ws?.versionSummary.orEmpty().filter { it.status == "published" }
    }
    val selectedAppLabel = remember(state.selectedAppId, ws?.versionSummary) {
        if (state.selectedAppId == "all") {
            HeikaLocale.t("全部应用汇总")
        } else {
            ws?.versionSummary?.firstOrNull { it.appId == state.selectedAppId }?.appName ?: HeikaLocale.t("全部应用汇总")
        }
    }
    val summaryNameById = remember(ws?.versionSummary) {
        ws?.versionSummary.orEmpty().associateBy { it.appId }
    }
    val filteredApps = remember(ws?.apps, state.appSearch, state.statusFilter, summaryNameById) {
        val q = state.appSearch.trim().lowercase()
        ws?.apps.orEmpty().filter { a ->
            val stOk = when (state.statusFilter) {
                1 -> a.status == "published"
                2 -> a.status == "pending" || a.status == "pending_review"
                3 -> a.status == "draft"
                else -> true
            }
            if (!stOk) return@filter false
            if (q.isEmpty()) return@filter true
            val title = (a.latestRevision?.name ?: summaryNameById[a.id]?.appName ?: a.slug).lowercase()
            title.contains(q) || a.slug.lowercase().contains(q)
        }
    }

    Box(modifier = Modifier.fillMaxSize().background(p.bg)) {
        Box(modifier = Modifier.fillMaxSize().hazeSource(hazeState)) {
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize().statusBarsPadding(),
                contentPadding = PaddingValues(
                    top = rememberAppsTopContentPadding(78.dp),
                    bottom = rememberAppsBottomContentPadding(36.dp),
                ),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                when {
                    state.loading -> item {
                        Box(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 64.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            CircularProgressIndicator(color = p.gold, modifier = Modifier.size(28.dp), strokeWidth = 2.5.dp)
                        }
                    }

                    state.error != null -> item {
                        AppsEmptyBlock(
                            title = state.error ?: HeikaLocale.t("加载失败"),
                            subtitle = HeikaLocale.t("请检查网络或登录后重试"),
                            actionLabel = HeikaLocale.t("重试"),
                            onAction = { viewModel.load() },
                        )
                    }

                    dev == null -> item {
                        AppsEmptyBlock(
                            title = HeikaLocale.t("尚未入驻应用创作者"),
                            subtitle = HeikaLocale.t("先在开发者工作台完成资料登记，即可发布应用并查看完整数据洞察。"),
                            actionLabel = HeikaLocale.t("前往入驻"),
                            onAction = onOpenDeveloper,
                        )
                    }

                    else -> {
                        // 1. 顶部创作者身份 Hero 卡片（深浅色统一实底 + 高对比度实心金色发布按钮）
                        item(key = "studio_identity") {
                            val publishedCount = remember(ws.apps) { ws.apps.count { it.status == "published" } }
                            val poolTier = ws.growthHub?.trafficPool?.currentTier
                            Surface(
                                shape = RoundedCornerShape(18.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 14.dp, vertical = 13.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(44.dp)
                                            .clip(RoundedCornerShape(14.dp))
                                            .background(p.gold.copy(alpha = 0.14f))
                                            .border(0.8.dp, p.gold.copy(alpha = 0.35f), RoundedCornerShape(14.dp)),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = dev.name.take(1).uppercase(),
                                            color = p.gold,
                                            fontSize = 18.sp,
                                            fontWeight = FontWeight.Bold,
                                        )
                                    }
                                    Column(
                                        modifier = Modifier.weight(1f),
                                        verticalArrangement = Arrangement.spacedBy(3.dp),
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Text(
                                                text = dev.name,
                                                color = p.ink,
                                                fontSize = 17.sp,
                                                fontWeight = FontWeight.Bold,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f, fill = false),
                                            )
                                            if (dev.verified) {
                                                AppTier3Badge(HeikaLocale.t("✓ 认证"), accent = p.gold)
                                            }
                                        }
                                        Text(
                                            text = buildString {
                                                append(HeikaLocale.t("共 ${ws.apps.size} 款 · $publishedCount 已上架"))
                                                if (!poolTier.isNullOrBlank()) append(" · $poolTier")
                                            },
                                            color = p.ink3,
                                            fontSize = 11.5.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    Surface(
                                        shape = RoundedCornerShape(999.dp),
                                        color = p.gold,
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(999.dp))
                                            .clickable(onClick = onOpenPublish),
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 13.dp, vertical = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            Icon(
                                                HeikaIcons.Add,
                                                contentDescription = null,
                                                tint = p.primaryInk,
                                                modifier = Modifier.size(14.dp),
                                            )
                                            Text(
                                                HeikaLocale.t("发布"),
                                                color = p.primaryInk,
                                                fontSize = 12.5.sp,
                                                fontWeight = FontWeight.Bold,
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // 2. 四大实底胶囊导航分段条（深浅色统一、无外圈错位）
                        item(key = "studio_tabs") {
                            Box(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                                StudioSolidSegmentedBar(
                                    labels = listOf(
                                        HeikaLocale.t("概览"),
                                        HeikaLocale.t("激励流量"),
                                        HeikaLocale.t("应用(${ws.apps.size})"),
                                        HeikaLocale.t("资产"),
                                    ),
                                    selectedIndex = state.activeTab,
                                    onSelect = { viewModel.setActiveTab(it) },
                                    p = p,
                                    modifier = Modifier.fillMaxWidth(),
                                    height = 40.dp,
                                    badges = listOf(0, ws.growthHub?.claimableCount ?: 0, 0, 0),
                                )
                            }
                        }

                        when (state.activeTab) {
                            // ========== TAB 0: 概览与洞察 ==========
                            0 -> {
                                // 昨日数据简报
                                val gh = ws.growthHub
                                if (gh != null) {
                                    item(key = "studio_daily_briefing") {
                                        StudioDailyBriefingCard(
                                            growthHub = gh,
                                            p = p,
                                            onOpenGrowthTab = { viewModel.setActiveTab(1) },
                                        )
                                    }
                                }

                                // 筛选工具栏：应用范围 + 7天/30天（高度、圆角、外框 1:1 严格对齐）
                                item(key = "studio_toolbar") {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Surface(
                                            shape = RoundedCornerShape(999.dp),
                                            color = p.surface,
                                            border = BorderStroke(0.5.dp, p.line),
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(40.dp)
                                                .clip(RoundedCornerShape(999.dp))
                                                .clickable { appPickerOpen = true },
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                            ) {
                                                Text(
                                                    text = selectedAppLabel,
                                                    color = p.ink,
                                                    fontSize = 13.sp,
                                                    fontWeight = FontWeight.Medium,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                    modifier = Modifier.weight(1f),
                                                )
                                                Text("▾", color = p.ink3, fontSize = 13.sp)
                                            }
                                        }

                                        StudioSolidSegmentedBar(
                                            labels = listOf(HeikaLocale.t("7 天"), HeikaLocale.t("30 天")),
                                            selectedIndex = if (state.rangeDays == 7) 0 else 1,
                                            onSelect = { viewModel.setRangeDays(if (it == 0) 7 else 30) },
                                            p = p,
                                            modifier = Modifier.width(126.dp),
                                            height = 40.dp,
                                        )
                                    }
                                }

                                // 核心转化漏斗指标（实底深浅色卡片）
                                if (funnel != null) {
                                    item(key = "studio_funnel") {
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
                                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                                ) {
                                                    StudioKpiCell(HeikaLocale.t("发现页曝光"), studioFormatCompact(funnel.discoverViews), Modifier.weight(1f), p)
                                                    StudioKpiCell(HeikaLocale.t("详情页访问"), studioFormatCompact(funnel.detailVisits), Modifier.weight(1f), p)
                                                }
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                                ) {
                                                    StudioKpiCell(HeikaLocale.t("点击获取"), studioFormatCompact(funnel.acquireClicks), Modifier.weight(1f), p)
                                                    StudioKpiCell(HeikaLocale.t("实际下载"), studioFormatCompact(funnel.actualDownloads), Modifier.weight(1f), p)
                                                }
                                                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                                    StudioFunnelRow(HeikaLocale.t("曝光→访问"), studioPctRatio(funnel.detailVisits, funnel.discoverViews), p)
                                                    StudioFunnelRow(HeikaLocale.t("访问→点击"), studioPctRatio(funnel.acquireClicks, funnel.detailVisits), p)
                                                    StudioFunnelRow(HeikaLocale.t("点击→下载"), studioPctRatio(funnel.actualDownloads, funnel.acquireClicks), p)
                                                }
                                            }
                                        }
                                    }
                                }

                                // 交互式趋势折线图（实底深浅色卡片）
                                item(key = "studio_chart") {
                                    Surface(
                                        shape = RoundedCornerShape(18.dp),
                                        color = p.surface,
                                        border = BorderStroke(0.5.dp, p.line),
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    ) {
                                        Column(
                                            modifier = Modifier.padding(16.dp),
                                            verticalArrangement = Arrangement.spacedBy(10.dp),
                                        ) {
                                                val activePt = series.getOrNull(activePointIdx) ?: series.lastOrNull()
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.CenterVertically,
                                                ) {
                                                    Row(
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                                    ) {
                                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                                            Box(Modifier.width(10.dp).height(2.dp).background(p.ink))
                                                            Text(HeikaLocale.t("浏览"), color = p.ink2, fontSize = 11.5.sp)
                                                        }
                                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                                            Box(Modifier.width(10.dp).height(2.dp).background(p.ink3))
                                                            Text(HeikaLocale.t("获取"), color = p.ink3, fontSize = 11.5.sp)
                                                        }
                                                    }
                                                    if (activePt != null) {
                                                        Row(
                                                            verticalAlignment = Alignment.CenterVertically,
                                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                        ) {
                                                            Text(activePt.date, color = p.ink3, fontSize = 11.5.sp)
                                                            Text(HeikaLocale.t("浏览 ${activePt.views}"), color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                                            Text(HeikaLocale.t("获取 ${activePt.acquisitions}"), color = p.ink2, fontSize = 11.5.sp)
                                                        }
                                                    }
                                                }

                                                StudioTrendChart(
                                                    series = series,
                                                    activeIdx = activePointIdx,
                                                    onSelectIdx = { activePointIdx = it },
                                                    p = p,
                                                )

                                                if (series.isNotEmpty()) {
                                                    Row(
                                                        modifier = Modifier.fillMaxWidth(),
                                                        horizontalArrangement = Arrangement.SpaceBetween,
                                                    ) {
                                                        Text(series.first().date, color = p.ink3, fontSize = 11.sp)
                                                        Text(series[series.size / 2].date, color = p.ink3, fontSize = 11.sp)
                                                        Text(series.last().date, color = p.ink3, fontSize = 11.sp)
                                                    }
                                                }
                                        }
                                    }
                                }

                                // 应用表现排行（扁平化 LazyColumn 复用 + 搜索 + 排序 + 分页，600+ 应用零卡顿）
                                item(key = "studio_ranking_header") {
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
                                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                ) {
                                                    Icon(HeikaIcons.Calendar, contentDescription = null, tint = p.ink2, modifier = Modifier.size(15.dp))
                                                    Text(HeikaLocale.t("应用表现排行"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                                    Surface(
                                                        shape = RoundedCornerShape(999.dp),
                                                        color = p.surface2,
                                                        border = BorderStroke(0.5.dp, p.line),
                                                    ) {
                                                        Text(
                                                            rankingList.size.toString(),
                                                            color = p.ink2,
                                                            fontSize = 11.sp,
                                                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                                        )
                                                    }
                                                }
                                                Surface(
                                                    shape = RoundedCornerShape(999.dp),
                                                    color = if (state.onlyWithData) p.gold.copy(alpha = 0.16f) else p.surface2,
                                                    border = BorderStroke(0.6.dp, if (state.onlyWithData) p.gold.copy(alpha = 0.45f) else p.line),
                                                    modifier = Modifier.clickable { viewModel.toggleOnlyWithData() },
                                                ) {
                                                    Text(
                                                        text = if (state.onlyWithData) HeikaLocale.t("仅看有数据") else HeikaLocale.t("全部应用"),
                                                        color = if (state.onlyWithData) p.gold else p.ink2,
                                                        fontSize = 11.5.sp,
                                                        fontWeight = FontWeight.SemiBold,
                                                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp),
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
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            ) {
                                                Icon(HeikaIcons.Search, contentDescription = null, tint = p.ink3, modifier = Modifier.size(14.dp))
                                                BasicTextField(
                                                    value = state.rankSearch,
                                                    onValueChange = { viewModel.setRankSearch(it) },
                                                    singleLine = true,
                                                    textStyle = TextStyle(color = p.ink, fontSize = 13.sp),
                                                    cursorBrush = SolidColor(p.gold),
                                                    modifier = Modifier.weight(1f),
                                                    decorationBox = { inner ->
                                                        if (state.rankSearch.isEmpty()) {
                                                            Text(
                                                                HeikaLocale.t("快速搜索 ${ws.versionSummary.size} 款应用…"),
                                                                color = p.ink3,
                                                                fontSize = 12.5.sp,
                                                            )
                                                        }
                                                        inner()
                                                    },
                                                )
                                            }

                                            StudioSolidSegmentedBar(
                                                labels = listOf(
                                                    HeikaLocale.t("按获取量"),
                                                    HeikaLocale.t("按浏览量"),
                                                    HeikaLocale.t("按转化率"),
                                                ),
                                                selectedIndex = state.rankSort,
                                                onSelect = { viewModel.setRankSort(it) },
                                                p = p,
                                                modifier = Modifier.fillMaxWidth(),
                                                height = 34.dp,
                                            )
                                        }
                                    }
                                }

                                if (rankingList.isEmpty()) {
                                    item(key = "studio_ranking_empty") {
                                        Surface(
                                            shape = RoundedCornerShape(16.dp),
                                            color = p.surface,
                                            border = BorderStroke(0.5.dp, p.line),
                                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                        ) {
                                            Column(
                                                modifier = Modifier.fillMaxWidth().padding(vertical = 22.dp),
                                                horizontalAlignment = Alignment.CenterHorizontally,
                                                verticalArrangement = Arrangement.spacedBy(8.dp),
                                            ) {
                                                Text(HeikaLocale.t("暂无匹配的应用数据记录"), color = p.ink3, fontSize = 12.5.sp)
                                                if (state.onlyWithData && ws.versionSummary.isNotEmpty()) {
                                                    Surface(
                                                        shape = RoundedCornerShape(999.dp),
                                                        color = p.surface2,
                                                        border = BorderStroke(0.5.dp, p.lineStrong),
                                                        modifier = Modifier.clickable { viewModel.setOnlyWithData(false) },
                                                    ) {
                                                        Text(
                                                            HeikaLocale.t("查看全部 ${ws.versionSummary.size} 款应用"),
                                                            color = p.ink,
                                                            fontSize = 12.sp,
                                                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                } else {
                                    val visibleRank = rankingList.take(state.rankLimit)
                                    itemsIndexed(visibleRank, key = { _, item -> "rank_${item.appId}" }) { idx, item ->
                                        val isSelected = state.selectedAppId == item.appId
                                        val convText = if (item.views > 0) "${((item.acquisitions.toDouble() / item.views.toDouble()) * 100.0).coerceAtMost(100.0).roundToInt()}%" else "0%"
                                        Surface(
                                            shape = RoundedCornerShape(14.dp),
                                            color = if (isSelected) p.gold.copy(alpha = 0.12f) else p.surface,
                                            border = BorderStroke(0.6.dp, if (isSelected) p.gold.copy(alpha = 0.55f) else p.line),
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = 16.dp)
                                                .clickable {
                                                    viewModel.setSelectedAppId(if (isSelected) "all" else item.appId)
                                                },
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                            ) {
                                                Text(
                                                    "${idx + 1}",
                                                    color = if (idx < 3) p.gold else p.ink3,
                                                    fontSize = 12.5.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    modifier = Modifier.width(22.dp),
                                                )
                                                StudioAppMonogram(item.iconUrl, item.appName, p)
                                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                    Text(item.appName, color = p.ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                    Text(
                                                        HeikaLocale.t("v${item.latestVersion} · 转化 $convText"),
                                                        color = p.ink3,
                                                        fontSize = 11.sp,
                                                        maxLines = 1,
                                                    )
                                                }
                                                Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                    Text(HeikaLocale.t("${studioFormatCompact(item.acquisitions)} 获取"), color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                                    Text(HeikaLocale.t("${studioFormatCompact(item.views)} 浏览"), color = p.ink3, fontSize = 11.sp)
                                                }
                                            }
                                        }
                                    }

                                    if (rankingList.size > state.rankLimit) {
                                        item(key = "studio_ranking_more") {
                                            Box(
                                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Surface(
                                                    shape = RoundedCornerShape(999.dp),
                                                    color = p.surface,
                                                    border = BorderStroke(0.5.dp, p.lineStrong),
                                                    modifier = Modifier.clickable { viewModel.loadMoreRanking() },
                                                ) {
                                                    Text(
                                                        HeikaLocale.t("加载更多（已显示 ${state.rankLimit} / ${rankingList.size}）"),
                                                        color = p.ink2,
                                                        fontSize = 12.sp,
                                                        fontWeight = FontWeight.Medium,
                                                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }

                                if (selectedPerApp != null && selectedPerApp.versions.isNotEmpty()) {
                                    item(key = "studio_selected_versions") {
                                        Surface(
                                            shape = RoundedCornerShape(14.dp),
                                            color = p.surface,
                                            border = BorderStroke(0.5.dp, p.line),
                                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                        ) {
                                            FlowRow(
                                                modifier = Modifier.padding(12.dp),
                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                verticalArrangement = Arrangement.spacedBy(6.dp),
                                            ) {
                                                Text(HeikaLocale.t("版本记录"), color = p.ink3, fontSize = 11.5.sp, modifier = Modifier.padding(top = 4.dp, end = 4.dp))
                                                selectedPerApp.versions.forEach { ver ->
                                                    Surface(
                                                        shape = RoundedCornerShape(999.dp),
                                                        color = p.surface2,
                                                        border = BorderStroke(0.5.dp, p.line),
                                                    ) {
                                                        val tag = buildString {
                                                            append("v${ver.versionName}")
                                                            if (ver.isLatest) append(HeikaLocale.t(" · 最新"))
                                                            if (ver.status == "recalled") append(HeikaLocale.t(" · 已撤回"))
                                                        }
                                                        Text(tag, color = p.ink2, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp))
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            // ========== TAB 1: 激励与流量 ==========
                            1 -> {
                                val gh = ws.growthHub
                                if (gh != null) {
                                    studioGrowthTabItems(
                                        growthHub = gh,
                                        publishedApps = publishedSummaryApps,
                                        busyKey = state.growthBusyKey,
                                        p = p,
                                        onClaimIncentive = { viewModel.claimIncentive(it) },
                                        onCheckinBoost = { viewModel.checkinBoost() },
                                        onUseBoostCard = { appId, cardType -> viewModel.useBoostCard(appId, cardType) },
                                        onSubmitTopic = { appId, topicId, note -> viewModel.submitTopic(appId, topicId, note) },
                                    )
                                } else {
                                    item(key = "growth_empty") {
                                        Box(modifier = Modifier.fillMaxWidth().padding(vertical = 36.dp), contentAlignment = Alignment.Center) {
                                            Text(HeikaLocale.t("暂无激励与流量数据"), color = p.ink3, fontSize = 13.sp)
                                        }
                                    }
                                }
                            }

                            // ========== TAB 2: 应用管理 ==========
                            2 -> {
                                item(key = "studio_apps_tools") {
                                    Column(
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                        verticalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .height(42.dp)
                                                .clip(RoundedCornerShape(14.dp))
                                                .background(p.surface)
                                                .border(0.6.dp, p.line, RoundedCornerShape(14.dp))
                                                .padding(horizontal = 12.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            Icon(HeikaIcons.Search, contentDescription = null, tint = p.ink3, modifier = Modifier.size(15.dp))
                                            BasicTextField(
                                                value = state.appSearch,
                                                onValueChange = { viewModel.setAppSearch(it) },
                                                singleLine = true,
                                                textStyle = TextStyle(color = p.ink, fontSize = 13.5.sp),
                                                cursorBrush = SolidColor(p.gold),
                                                modifier = Modifier.weight(1f),
                                                decorationBox = { inner ->
                                                    if (state.appSearch.isEmpty()) {
                                                        Text(HeikaLocale.t("搜索应用名称或标识…"), color = p.ink3, fontSize = 13.sp)
                                                    }
                                                    inner()
                                                },
                                            )
                                        }
                                        StudioSolidSegmentedBar(
                                            labels = listOf(
                                                HeikaLocale.t("全部"),
                                                HeikaLocale.t("已发布"),
                                                HeikaLocale.t("审核中"),
                                                HeikaLocale.t("草稿"),
                                            ),
                                            selectedIndex = state.statusFilter,
                                            onSelect = { viewModel.setStatusFilter(it) },
                                            p = p,
                                            modifier = Modifier.fillMaxWidth(),
                                            height = 38.dp,
                                        )
                                    }
                                }

                                if (filteredApps.isEmpty()) {
                                    item(key = "studio_apps_empty") {
                                        Box(
                                            modifier = Modifier.fillMaxWidth().padding(vertical = 36.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(HeikaLocale.t("当前筛选下暂无应用"), color = p.ink3, fontSize = 13.sp)
                                        }
                                    }
                                } else {
                                    items(filteredApps.take(state.appsLimit), key = { it.id }) { appItem ->
                                        val meta = summaryNameById[appItem.id]
                                        val title = appItem.latestRevision?.name?.ifBlank { null } ?: meta?.appName ?: appItem.slug
                                        val iconUrl = appItem.latestRevision?.iconUrl ?: meta?.iconUrl
                                        val latestVer = appItem.versions.firstOrNull()?.name ?: "1.0.0"
                                        Surface(
                                            shape = RoundedCornerShape(14.dp),
                                            color = p.surface,
                                            border = BorderStroke(0.5.dp, p.line),
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = 16.dp)
                                                .clickable { onOpenAppDetail(appItem.slug) },
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            ) {
                                                StudioAppMonogram(iconUrl, title, p)
                                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                                    Row(
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                    ) {
                                                        Text(
                                                            title,
                                                            color = p.ink,
                                                            fontSize = 14.sp,
                                                            fontWeight = FontWeight.SemiBold,
                                                            maxLines = 1,
                                                            overflow = TextOverflow.Ellipsis,
                                                            modifier = Modifier.weight(1f, fill = false),
                                                        )
                                                        AppTier3Badge(studioStatusLabel(appItem.status), accent = if (appItem.status == "published") p.jade else p.gold)
                                                    }
                                                    Text(
                                                        HeikaLocale.t("v$latestVer · ${appItem.acquisitionCount} 获取 · ${appItem.viewCount} 浏览"),
                                                        color = p.ink3,
                                                        fontSize = 11.5.sp,
                                                    )
                                                }
                                                Icon(HeikaIcons.ChevronRight, contentDescription = null, tint = p.ink3, modifier = Modifier.size(16.dp))
                                            }
                                        }
                                    }
                                    if (filteredApps.size > state.appsLimit) {
                                        item(key = "studio_apps_more") {
                                            Box(
                                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Surface(
                                                    shape = RoundedCornerShape(999.dp),
                                                    color = p.surface,
                                                    border = BorderStroke(0.5.dp, p.lineStrong),
                                                    modifier = Modifier.clickable { viewModel.loadMoreApps() },
                                                ) {
                                                    Text(
                                                        HeikaLocale.t("加载更多（已显示 ${state.appsLimit} / ${filteredApps.size}）"),
                                                        color = p.ink2,
                                                        fontSize = 12.sp,
                                                        fontWeight = FontWeight.Medium,
                                                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            // ========== TAB 3: 资产与团队 ==========
                            else -> {
                                item(key = "studio_assets_quota") {
                                    val quotaPct = (ws.storageUsedBytes.toFloat() / ws.storageQuotaBytes.coerceAtLeast(1L).toFloat()).coerceIn(0f, 1f)
                                    Surface(
                                        shape = RoundedCornerShape(18.dp),
                                        color = p.surface,
                                        border = BorderStroke(0.5.dp, p.line),
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    ) {
                                        Column(
                                            modifier = Modifier.padding(16.dp),
                                            verticalArrangement = Arrangement.spacedBy(10.dp),
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Text(HeikaLocale.t("托管空间配额"), color = p.ink, fontSize = 14.5.sp, fontWeight = FontWeight.Bold)
                                                Text(
                                                    "${studioFormatBytes(ws.storageUsedBytes)} / ${studioFormatBytes(ws.storageQuotaBytes)} (${(quotaPct * 100).roundToInt()}%)",
                                                    color = p.ink3,
                                                    fontSize = 12.sp,
                                                )
                                            }
                                            LinearProgressIndicator(
                                                progress = { quotaPct },
                                                color = p.gold,
                                                trackColor = p.surface2,
                                                gapSize = 0.dp,
                                                drawStopIndicator = {},
                                                modifier = Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(999.dp)),
                                            )
                                        }
                                    }
                                }

                                item(key = "studio_assets_team") {
                                    Surface(
                                        shape = RoundedCornerShape(18.dp),
                                        color = p.surface,
                                        border = BorderStroke(0.5.dp, p.line),
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    ) {
                                        Column(
                                            modifier = Modifier.padding(16.dp),
                                            verticalArrangement = Arrangement.spacedBy(12.dp),
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                    Icon(HeikaIcons.Groups, contentDescription = null, tint = p.ink2, modifier = Modifier.size(16.dp))
                                                    Text(HeikaLocale.t("创作者团队与资料"), color = p.ink, fontSize = 14.5.sp, fontWeight = FontWeight.Bold)
                                                }
                                                Surface(
                                                    shape = RoundedCornerShape(10.dp),
                                                    color = p.surface2,
                                                    border = BorderStroke(0.5.dp, p.lineStrong),
                                                    modifier = Modifier.clickable(onClick = onOpenDeveloper),
                                                ) {
                                                    Text(
                                                        HeikaLocale.t("完整管理"),
                                                        color = p.ink,
                                                        fontSize = 12.sp,
                                                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp),
                                                    )
                                                }
                                            }
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            ) {
                                                StudioAssetCell(HeikaLocale.t("开发者名称"), dev.name, Modifier.weight(1f), p)
                                                StudioAssetCell(HeikaLocale.t("团队成员"), HeikaLocale.t("${max(1, ws.members.size)} 人"), Modifier.weight(1f), p)
                                                StudioAssetCell(HeikaLocale.t("认证状态"), if (dev.verified) HeikaLocale.t("已认证") else HeikaLocale.t("未认证"), Modifier.weight(1f), p)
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

        // 顶部液态玻璃悬浮顶栏
        HeikaProgressiveTopBackdrop(
            hazeState = hazeState,
            visible = scrolled,
            modifier = Modifier.align(Alignment.TopCenter).zIndex(8f),
        )
        Row(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 8.dp)
                .zIndex(10f),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            HeikaLiquidGlassIconButton(onClick = onBack, hazeState = hazeState, size = 38.dp) {
                Icon(HeikaIcons.Back, contentDescription = HeikaLocale.t("返回"), tint = p.ink, modifier = Modifier.size(18.dp))
            }
            Text(
                text = HeikaLocale.t("应用创作者中心"),
                color = p.ink,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
            )
            HeikaLiquidGlassIconButton(onClick = { viewModel.load() }, hazeState = hazeState, size = 38.dp) {
                Icon(HeikaIcons.Retry, contentDescription = HeikaLocale.t("刷新"), tint = p.ink, modifier = Modifier.size(16.dp))
            }
        }

        // 应用范围选择器抽屉
        if (appPickerOpen && ws != null) {
            val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
            ModalBottomSheet(
                onDismissRequest = { appPickerOpen = false },
                sheetState = sheetState,
                containerColor = p.surface,
            ) {
                LazyColumn(
                    modifier = Modifier.fillMaxWidth().navigationBarsPadding(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    item {
                        Text(
                            HeikaLocale.t("选择洞察范围"),
                            color = p.ink,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(bottom = 8.dp),
                        )
                    }
                    item {
                        val allSelected = state.selectedAppId == "all"
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = if (allSelected) p.gold.copy(alpha = 0.14f) else p.surface2,
                            border = BorderStroke(0.5.dp, if (allSelected) p.gold.copy(alpha = 0.5f) else p.line),
                            modifier = Modifier.fillMaxWidth().clickable {
                                viewModel.setSelectedAppId("all")
                                appPickerOpen = false
                            },
                        ) {
                            Text(
                                HeikaLocale.t("全部应用汇总"),
                                color = if (allSelected) p.gold else p.ink,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                            )
                        }
                    }
                    items(ws.versionSummary, key = { it.appId }) { item ->
                        val selected = state.selectedAppId == item.appId
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = if (selected) p.gold.copy(alpha = 0.14f) else p.surface2.copy(alpha = 0.6f),
                            border = BorderStroke(0.5.dp, if (selected) p.gold.copy(alpha = 0.5f) else p.line),
                            modifier = Modifier.fillMaxWidth().clickable {
                                viewModel.setSelectedAppId(item.appId)
                                appPickerOpen = false
                            },
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(item.appName, color = if (selected) p.gold else p.ink, fontSize = 13.5.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                Text(HeikaLocale.t("${item.views} 浏览"), color = p.ink3, fontSize = 11.5.sp)
                            }
                        }
                    }
                    item { Spacer(Modifier.height(16.dp)) }
                }
            }
        }
    }
}

@Composable
private fun StudioKpiCell(label: String, value: String, modifier: Modifier, p: AppsPalette) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        color = p.surface2.copy(alpha = 0.62f),
        border = BorderStroke(0.5.dp, p.line),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(label, color = p.ink3, fontSize = 11.5.sp)
            Text(value, color = p.ink, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun StudioFunnelRow(label: String, pct: String, p: AppsPalette) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = p.surface2.copy(alpha = 0.55f),
        border = BorderStroke(0.5.dp, p.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 9.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(label, color = p.ink2, fontSize = 12.sp)
            Text(pct, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun StudioAssetCell(label: String, value: String, modifier: Modifier, p: AppsPalette) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        color = p.surface2.copy(alpha = 0.6f),
        border = BorderStroke(0.5.dp, p.line),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(label, color = p.ink3, fontSize = 11.sp, maxLines = 1)
            Text(value, color = p.ink, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun StudioAppMonogram(iconUrl: String?, title: String, p: AppsPalette) {
    AppSquircleIcon(
        iconUrl = iconUrl,
        name = title,
        size = 36.dp,
        cornerRadius = 10.dp,
    )
}

@Composable
private fun StudioTrendChart(
    series: List<DevAnalyticsPoint>,
    activeIdx: Int,
    onSelectIdx: (Int) -> Unit,
    p: AppsPalette,
) {
    val gridColor = p.line
    val viewsColor = p.ink
    val acqColor = p.ink3
    val hairlineColor = p.lineStrong

    Canvas(
        modifier = Modifier
            .fillMaxWidth()
            .height(132.dp)
            .pointerInput(series) {
                if (series.isEmpty()) return@pointerInput
                detectTapGestures { offset ->
                    val ratio = (offset.x / size.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                    onSelectIdx((ratio * (series.size - 1)).roundToInt().coerceIn(0, series.lastIndex))
                }
            }
            .pointerInput(series) {
                if (series.isEmpty()) return@pointerInput
                detectHorizontalDragGestures { change, _ ->
                    val ratio = (change.position.x / size.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                    onSelectIdx((ratio * (series.size - 1)).roundToInt().coerceIn(0, series.lastIndex))
                }
            },
    ) {
        val padL = 8.dp.toPx()
        val padR = 8.dp.toPx()
        val padT = 10.dp.toPx()
        val padB = 10.dp.toPx()
        val plotW = (size.width - padL - padR).coerceAtLeast(1f)
        val plotH = (size.height - padT - padB).coerceAtLeast(1f)

        // Horizontal grid lines
        listOf(0f, 0.5f, 1f).forEach { r ->
            val y = padT + plotH * r
            drawLine(gridColor, Offset(padL, y), Offset(padL + plotW, y), strokeWidth = 1f)
        }

        if (series.isEmpty()) return@Canvas
        val maxRaw = max(4, series.maxOf { max(it.views, it.acquisitions) })
        val niceMax = if (maxRaw <= 10) (ceil(maxRaw / 2.0) * 2).toFloat() else (ceil(maxRaw / 5.0) * 5).toFloat()
        val stepX = if (series.size > 1) plotW / (series.size - 1) else 0f

        val viewPts = series.mapIndexed { idx, pt ->
            Offset(padL + idx * stepX, padT + plotH - (pt.views / niceMax) * plotH)
        }
        val acqPts = series.mapIndexed { idx, pt ->
            Offset(padL + idx * stepX, padT + plotH - (pt.acquisitions / niceMax) * plotH)
        }

        // Views area fill
        if (viewPts.size >= 2) {
            val areaPath = Path().apply {
                moveTo(viewPts.first().x, padT + plotH)
                viewPts.forEach { lineTo(it.x, it.y) }
                lineTo(viewPts.last().x, padT + plotH)
                close()
            }
            drawPath(
                path = areaPath,
                brush = Brush.verticalGradient(
                    colors = listOf(viewsColor.copy(alpha = 0.16f), Color.Transparent),
                    startY = padT,
                    endY = padT + plotH,
                ),
            )
            val viewPath = Path().apply {
                moveTo(viewPts.first().x, viewPts.first().y)
                viewPts.drop(1).forEach { lineTo(it.x, it.y) }
            }
            drawPath(
                path = viewPath,
                color = viewsColor,
                style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round),
            )

            val acqPath = Path().apply {
                moveTo(acqPts.first().x, acqPts.first().y)
                acqPts.drop(1).forEach { lineTo(it.x, it.y) }
            }
            drawPath(
                path = acqPath,
                color = acqColor,
                style = Stroke(
                    width = 1.5.dp.toPx(),
                    cap = StrokeCap.Round,
                    join = StrokeJoin.Round,
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f), 0f),
                ),
            )
        }

        val clamped = activeIdx.coerceIn(0, series.lastIndex)
        val vp = viewPts[clamped]
        val ap = acqPts[clamped]
        drawLine(hairlineColor, Offset(vp.x, padT), Offset(vp.x, padT + plotH), strokeWidth = 1.dp.toPx())
        drawCircle(viewsColor, radius = 4.dp.toPx(), center = vp)
        drawCircle(acqColor, radius = 3.2.dp.toPx(), center = ap)
    }
}
