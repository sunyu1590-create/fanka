package com.heika.nativeapp.feature.apps

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import com.heika.nativeapp.data.HeikaAppItem
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaLiquidSegmentedBar
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AppsDiscoverScreen(
    initialQuery: String = "",
    initialCategory: String = "",
    initialSort: String = "latest",
    initialOpenSource: Boolean = false,
    initialChannel: String = "",
    onOpenHome: () -> Unit,
    onOpenAppDetail: (slug: String) -> Unit,
    onOpenAcquisitions: () -> Unit,
    onOpenDeveloper: () -> Unit,
    onOpenPublish: () -> Unit,
    onBackToMain: () -> Unit,
    onOpenMall: () -> Unit,
    viewModel: AppsDiscoverViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()
    val hazeState = remember { HazeState() }
    val glassEnabled = rememberHeikaLiquidGlassEnabled()
    val motion = com.heika.nativeapp.ui.LocalHeikaMotion.current
    val discoverListState = androidx.compose.foundation.lazy.rememberLazyListState()

    LaunchedEffect(discoverListState.isScrollInProgress, motion.turboPerformance, motion.smartPrompts) {
        if (discoverListState.isScrollInProgress && !motion.turboPerformance && motion.smartPrompts) {
            var lastFrameMs = androidx.compose.runtime.withFrameMillis { it }
            while (discoverListState.isScrollInProgress) {
                val nowMs = androidx.compose.runtime.withFrameMillis { it }
                com.heika.nativeapp.ui.HeikaSmartAdvisor.reportScrollFrameDuration(
                    frameMs = (nowMs - lastFrameMs).coerceAtLeast(0L),
                    smartEnabled = motion.smartPrompts,
                    turboActive = motion.turboPerformance,
                    dismissed = emptySet(),
                    onEnableTurbo = {
                        com.heika.nativeapp.ui.HeikaNoticeBus.show("请在「设置 -> 动效与材质」中确认极速性能模式", com.heika.nativeapp.ui.HeikaNoticeKind.INFO)
                    },
                    onDismissForever = {},
                )
                lastFrameMs = nowMs
            }
        }
    }

    LaunchedEffect(initialQuery, initialCategory, initialSort, initialOpenSource, initialChannel) {
        viewModel.initParams(initialQuery, initialCategory, initialSort, initialOpenSource, initialChannel)
    }

    val editorPicks = remember(state.curatedPool) { state.curatedPool.filter { it.featured }.take(3) }
    val highRatedPicks = remember(state.curatedPool) { state.curatedPool.sortedByDescending { it.rating }.take(3) }
    val openSourcePicks = remember(state.curatedPool) { state.curatedPool.filter { it.openSource }.take(3) }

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
                state = discoverListState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(top = 82.dp, bottom = 128.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                // 1. 顶部分类胶囊 + 筛选按钮
                item {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        LazyRow(
                            modifier = Modifier.weight(1f),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            item {
                                AppFilterPill("全部", state.category == "all") { viewModel.selectCategory("all") }
                            }
                            items(state.categories, key = { it.slug }) { cat ->
                                AppFilterPill(cat.name, state.category == cat.slug) { viewModel.selectCategory(cat.slug) }
                            }
                        }
                        HeikaLiquidGlassIconButton(
                            onClick = { viewModel.setFilterSheetOpen(true) },
                            hazeState = hazeState,
                            size = 36.dp,
                            glassEnabled = glassEnabled,
                        ) {
                            Icon(HeikaIcons.Filter, contentDescription = "多维筛选", tint = p.ink, modifier = Modifier.size(16.dp))
                        }
                    }
                }

                // 2. 搜索栏 + 排序胶囊
                item {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(10.dp),
                            color = p.surface,
                            border = BorderStroke(0.7.dp, p.lineStrong),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(HeikaIcons.Search, contentDescription = null, tint = p.ink3, modifier = Modifier.size(16.dp))
                                BasicTextField(
                                    value = state.query,
                                    onValueChange = { viewModel.updateQuery(it) },
                                    singleLine = true,
                                    cursorBrush = SolidColor(p.gold),
                                    textStyle = TextStyle(color = p.ink, fontSize = 13.sp),
                                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                                    keyboardActions = KeyboardActions(onSearch = { viewModel.submitSearch() }),
                                    decorationBox = { inner ->
                                        if (state.query.isEmpty()) Text("搜索应用名称、标签、开发者", color = p.ink3, fontSize = 13.sp)
                                        inner()
                                    },
                                    modifier = Modifier.weight(1f),
                                )
                                if (state.query.isNotEmpty()) {
                                    Icon(
                                        imageVector = HeikaIcons.Close,
                                        contentDescription = "清空",
                                        tint = p.ink2,
                                        modifier = Modifier
                                            .size(15.dp)
                                            .clickable {
                                                viewModel.updateQuery("")
                                                viewModel.submitSearch()
                                            },
                                    )
                                }
                            }
                        }

                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            val sorts = listOf(
                                "latest" to "最新发布",
                                "popular" to "最多获取",
                                "rating" to "最高评分",
                                "featured" to "编辑精选",
                            )
                            items(sorts, key = { it.first }) { (key, label) ->
                                AppFilterPill(label, state.sort == key) { viewModel.selectSort(key) }
                            }
                        }
                    }
                }

                // 3. 精选可折叠模块（1:1 对标截图 4）
                if (state.curatedPool.isNotEmpty() && state.query.isBlank()) {
                    item {
                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp),
                            shape = RoundedCornerShape(10.dp),
                            color = p.surface,
                            border = BorderStroke(0.7.dp, p.lineStrong),
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Icon(HeikaIcons.Sparkles, contentDescription = null, tint = p.gold, modifier = Modifier.size(15.dp))
                                        Text("精选", color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                    }
                                    Surface(
                                        shape = RoundedCornerShape(6.dp),
                                        color = p.surface2,
                                        border = BorderStroke(0.6.dp, p.lineStrong),
                                        modifier = Modifier.clickable { viewModel.toggleCuratedCollapsed() },
                                    ) {
                                        Text(
                                            text = if (state.curatedCollapsed) "展开 ▾" else "收起 ▴",
                                            color = p.ink2,
                                            fontSize = 11.sp,
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                        )
                                    }
                                }

                                if (!state.curatedCollapsed) {
                                    CuratedGroupBlock("编辑精选", editorPicks, state.compareItems, onOpenAppDetail) {
                                        viewModel.toggleCompare(it)
                                    }
                                    CuratedGroupBlock("高分推荐", highRatedPicks, state.compareItems, onOpenAppDetail) {
                                        viewModel.toggleCompare(it)
                                    }
                                    CuratedGroupBlock("开源合集", openSourcePicks, state.compareItems, onOpenAppDetail) {
                                        viewModel.toggleCompare(it)
                                    }
                                }
                            }
                        }
                    }
                }

                // 4. 全部上架应用标题 + 列表/卡片切换
                item {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("全部上架应用", color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                            Text("共 ${state.total} 款", color = p.ink3, fontSize = 12.sp)
                        }
                        HeikaLiquidSegmentedBar(
                            labels = listOf("列表", "卡片"),
                            selectedIndex = if (state.viewMode == "card") 1 else 0,
                            onSelect = { viewModel.setViewMode(if (it == 1) "card" else "list") },
                            hazeState = hazeState,
                            modifier = Modifier.width(126.dp),
                            height = 34.dp,
                            fontSize = 11.sp,
                        )
                    }
                }

                // 5. 应用列表 / 卡片网格
                when {
                    state.loading -> item {
                        Box(modifier = Modifier.fillMaxWidth().padding(vertical = 40.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = p.gold, modifier = Modifier.size(28.dp), strokeWidth = 2.5.dp)
                        }
                    }
                    state.error != null -> item {
                        AppsEmptyBlock(state.error ?: "加载失败", "点击重试", actionLabel = "重试") { viewModel.load() }
                    }
                    state.items.isEmpty() -> item {
                        AppsEmptyBlock("未找到符合条件的应用", "试试清空筛选条件", actionLabel = "重置筛选") { viewModel.resetFilters() }
                    }
                    state.viewMode == "card" -> {
                        val rows = state.items.chunked(2)
                        items(rows) { pair ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                pair.forEach { app ->
                                    DiscoverGridCard(
                                        app = app,
                                        acquired = app.slug in state.acquiredSlugs,
                                        comparing = state.compareItems.any { it.id == app.id },
                                        onClick = { onOpenAppDetail(app.slug) },
                                        onCompare = { viewModel.toggleCompare(app) },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                                if (pair.size == 1) Spacer(Modifier.weight(1f))
                            }
                        }
                    }
                    else -> {
                        item {
                            Surface(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp),
                                shape = RoundedCornerShape(10.dp),
                                color = p.surface,
                                border = BorderStroke(0.7.dp, p.lineStrong),
                            ) {
                                Column {
                                    state.items.forEachIndexed { idx, app ->
                                        if (idx > 0) HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                        DiscoverListRow(
                                            app = app,
                                            acquired = app.slug in state.acquiredSlugs,
                                            comparing = state.compareItems.any { it.id == app.id },
                                            onClick = { onOpenAppDetail(app.slug) },
                                            onBookmark = { viewModel.openCollections(app) },
                                            onCompare = { viewModel.toggleCompare(app) },
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 顶部悬浮液态玻璃壳
        AppsShellHeader(
            hazeState = hazeState,
            showSearchButton = false,
            onPublish = onOpenPublish,
            onOpenCollections = { viewModel.openCollections(null) },
            onBackToMain = onBackToMain,
            onOpenMall = onOpenMall,
            modifier = Modifier.align(Alignment.TopCenter),
        )

        // 悬浮应用对比栏（选中 ≥ 1 款时出现）
        if (state.compareItems.isNotEmpty()) {
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 78.dp)
                    .fillMaxWidth(),
                tier = LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(16.dp),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = "已选对比 (${state.compareItems.size}/3)",
                        color = p.ink,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = "清空",
                            color = p.ink2,
                            fontSize = 12.sp,
                            modifier = Modifier.clickable { viewModel.clearCompare() },
                        )
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = p.gold,
                            modifier = Modifier.clickable(enabled = state.compareItems.size >= 2) {
                                viewModel.setCompareOpen(true)
                            },
                        ) {
                            Text(
                                text = if (state.compareItems.size >= 2) "开始对比" else "再选 1 款",
                                color = Color(0xFF0B0C0F),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                            )
                        }
                    }
                }
            }
        }

        // 底部 Q 弹液态玻璃 4-Tab 导航栏
        AppsGlassBottomBar(
            selectedTab = "discover",
            hazeState = hazeState,
            onSelect = { tab ->
                when (tab) {
                    "home" -> onOpenHome()
                    "acquisitions" -> onOpenAcquisitions()
                    "developer" -> onOpenDeveloper()
                }
            },
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(bottom = 10.dp),
        )

        // 多维筛选同窗口弹窗
        if (state.filterSheetOpen) {
            AppsGlassModal(onDismissRequest = { viewModel.setFilterSheetOpen(false) }, hazeState = hazeState) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("多维筛选", color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        Text("重置", color = p.gold, fontSize = 12.sp, modifier = Modifier.clickable { viewModel.resetFilters() })
                    }
                    Text("定价方式", color = p.ink2, fontSize = 12.sp)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("all" to "全部", "free" to "免费", "paid" to "付费").forEach { (k, label) ->
                            AppFilterPill(label, state.pricing == k) { viewModel.selectPricing(k) }
                        }
                        AppFilterPill("仅看开源", state.openSource) { viewModel.toggleOpenSource() }
                    }
                    Text("支持平台", color = p.ink2, fontSize = 12.sp)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("web" to "Web", "android" to "Android", "ios" to "iOS", "macos" to "macOS", "windows" to "Windows").forEach { (k, label) ->
                            AppFilterPill(label, k in state.platforms) { viewModel.togglePlatform(k) }
                        }
                    }
                    Text("分发渠道", color = p.ink2, fontSize = 12.sp)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("heika_hosted" to "黑卡托管", "web_app" to "Web 应用", "github" to "GitHub").forEach { (k, label) ->
                            AppFilterPill(label, k in state.channels) { viewModel.toggleChannel(k) }
                        }
                    }
                    Surface(
                        modifier = Modifier.fillMaxWidth().clickable { viewModel.setFilterSheetOpen(false) },
                        shape = RoundedCornerShape(8.dp),
                        color = p.primaryBg,
                    ) {
                        Box(modifier = Modifier.padding(vertical = 11.dp), contentAlignment = Alignment.Center) {
                            Text("完成", color = p.primaryInk, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }

        // 应用对比弹窗（1:1 对标 AppCompareModal）
        if (state.compareOpen && state.compareItems.size >= 2) {
            AppsGlassModal(onDismissRequest = { viewModel.setCompareOpen(false) }, hazeState = hazeState) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("应用多维对比", color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        Icon(
                            imageVector = HeikaIcons.Close,
                            contentDescription = "关闭",
                            tint = p.ink2,
                            modifier = Modifier.size(18.dp).clickable { viewModel.setCompareOpen(false) },
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        state.compareItems.forEach { item ->
                            Column(
                                modifier = Modifier.weight(1f),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                AppSquircleIcon(item.iconUrl, item.name, size = 44.dp)
                                Text(item.name, color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                    HorizontalDivider(color = p.line, thickness = 0.5.dp)
                    CompareMetricRow("评分", state.compareItems.map { if (it.ratingCount > 0) "★ ${String.format("%.1f", it.rating)}" else "★ 5.0" })
                    CompareMetricRow("获取数", state.compareItems.map { "${it.acquisitions}" })
                    CompareMetricRow("定价", state.compareItems.map { if (it.priceCoins > 0) "${it.priceCoins} 币" else "免费" })
                    CompareMetricRow("开源", state.compareItems.map { if (it.openSource) "开源" else "闭源" })
                    CompareMetricRow("分类", state.compareItems.map { it.category?.name ?: "工具" })
                }
            }
        }

        if (state.collectionsOpen) {
            AppsCollectionsDialog(
                hazeState = hazeState,
                collections = state.collections,
                targetApp = state.bookmarkTargetApp,
                busy = state.collectionsBusy,
                onDismiss = { viewModel.closeCollections() },
                onCreate = { viewModel.createCollection(it) },
                onToggleApp = { cid, slug -> viewModel.toggleCollectionApp(cid, slug) },
                onDelete = { viewModel.deleteCollection(it) },
                onOpenDiscover = { viewModel.closeCollections() },
            )
        }
    }
}

@Composable
private fun CuratedGroupBlock(
    title: String,
    apps: List<HeikaAppItem>,
    compareItems: List<HeikaAppItem>,
    onOpenApp: (String) -> Unit,
    onToggleCompare: (HeikaAppItem) -> Unit,
) {
    val p = rememberAppsPalette()
    if (apps.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(title, color = p.ink2, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Text("${apps.size}", color = p.ink3, fontSize = 11.sp)
        }
        apps.forEach { item ->
            val comparing = compareItems.any { it.id == item.id }
            Surface(
                modifier = Modifier.fillMaxWidth().clickable { onOpenApp(item.slug) },
                shape = RoundedCornerShape(8.dp),
                color = p.surface2,
                border = BorderStroke(0.6.dp, p.line),
            ) {
                Row(
                    modifier = Modifier.padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    AppSquircleIcon(item.iconUrl, item.name, size = 38.dp, cornerRadius = 9.dp)
                    Column(modifier = Modifier.weight(1f)) {
                        Text(item.name, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(item.tagline, color = p.ink3, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Text("★ ${if (item.ratingCount > 0) String.format("%.1f", item.rating) else "5.0"}", color = p.gold, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = if (comparing) p.gold.copy(alpha = 0.16f) else p.surface3,
                        border = BorderStroke(0.6.dp, if (comparing) p.goldLine else p.lineStrong),
                        modifier = Modifier.clickable { onToggleCompare(item) },
                    ) {
                        Text(
                            text = if (comparing) "已选" else "对比",
                            color = if (comparing) p.gold else p.ink2,
                            fontSize = 11.sp,
                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun DiscoverListRow(
    app: HeikaAppItem,
    acquired: Boolean,
    comparing: Boolean,
    onClick: () -> Unit,
    onBookmark: () -> Unit,
    onCompare: () -> Unit,
) {
    val p = rememberAppsPalette()
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            AppSquircleIcon(app.iconUrl, app.name, size = 46.dp, cornerRadius = 11.dp)
            Column(modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(app.name, color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (app.developer?.verified == true) {
                        Icon(HeikaIcons.Check, contentDescription = null, tint = p.gold, modifier = Modifier.size(13.dp))
                    }
                }
                Text(app.tagline, color = p.ink2, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            AppTier3Badge(
                text = if (acquired) "已获取" else if (app.priceCoins > 0) "${app.priceCoins} 币" else "获取",
                accent = if (acquired) p.gold else null,
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (app.openSource) AppTier3Badge("开源", accent = p.jade)
                app.category?.name?.let { AppTier3Badge(it) }
                Text("★ ${if (app.ratingCount > 0) String.format("%.1f", app.rating) else "5.0"}", color = p.gold, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(
                    imageVector = HeikaIcons.SaveOutline,
                    contentDescription = "加入清单",
                    tint = p.ink2,
                    modifier = Modifier.size(16.dp).clickable(onClick = onBookmark),
                )
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (comparing) p.gold.copy(alpha = 0.16f) else p.surface2,
                    border = BorderStroke(0.6.dp, if (comparing) p.goldLine else p.lineStrong),
                    modifier = Modifier.clickable(onClick = onCompare),
                ) {
                    Text(
                        text = if (comparing) "已选" else "对比",
                        color = if (comparing) p.gold else p.ink2,
                        fontSize = 11.sp,
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun DiscoverGridCard(
    app: HeikaAppItem,
    acquired: Boolean,
    comparing: Boolean,
    onClick: () -> Unit,
    onCompare: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val p = rememberAppsPalette()
    Surface(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(10.dp),
        color = p.surface,
        border = BorderStroke(0.7.dp, p.lineStrong),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val cardCover = app.coverUrl?.takeIf { it.isNotBlank() } ?: app.screenshots.firstOrNull()
            if (!cardCover.isNullOrBlank()) {
                coil3.compose.AsyncImage(
                    model = cardCover,
                    contentDescription = app.name,
                    contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(92.dp)
                        .clip(RoundedCornerShape(8.dp)),
                )
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                AppSquircleIcon(app.iconUrl, app.name, size = 44.dp, cornerRadius = 10.dp)
                AppTier3Badge(if (acquired) "已获取" else if (app.priceCoins > 0) "${app.priceCoins}币" else "免费", accent = if (acquired) p.gold else null)
            }
            Text(app.name, color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(app.tagline, color = p.ink2, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("★ ${if (app.ratingCount > 0) String.format("%.1f", app.rating) else "5.0"}", color = p.gold, fontSize = 11.sp)
                Text(
                    text = if (comparing) "已选对比" else "+ 对比",
                    color = if (comparing) p.gold else p.ink3,
                    fontSize = 11.sp,
                    modifier = Modifier.clickable(onClick = onCompare),
                )
            }
        }
    }
}

@Composable
private fun CompareMetricRow(label: String, values: List<String>) {
    val p = rememberAppsPalette()
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = p.ink3, fontSize = 12.sp, modifier = Modifier.width(54.dp))
        values.forEach { v ->
            Text(v, color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
