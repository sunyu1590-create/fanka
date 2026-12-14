package com.heika.nativeapp.feature.apps

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.data.AppsMine
import com.heika.nativeapp.data.NativeApp
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaPalette
import com.heika.nativeapp.ui.HeikaRadii
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import com.heika.nativeapp.ui.HeikaSpacing
import com.heika.nativeapp.ui.LocalHeikaDark

/**
 * HEIKA APPS 原生应用中心。
 *
 * 与网页端 /apps 同源同数据：分区（hero / 本周精选 / 开源 / Web 即用）来自服务端
 * `app_home_sections`，分类来自 `app_categories`，客户端只负责呈现，不自行编造内容。
 * 全部界面为 Compose 原生实现，不使用 WebView 承载业务 UI。
 */
@Composable
fun AppsScreen(
    onBack: () -> Unit,
    onOpenPost: (Int, String?) -> Unit = { _, _ -> },
    onOpenDeveloper: (String) -> Unit = {},
    onOpenMembership: () -> Unit = {},
    onOpenDeveloperConsole: () -> Unit = {},
    onLogin: () -> Unit = {},
    initialSlug: String? = null,
    viewModel: AppsViewModel = androidx.hilt.navigation.compose.hiltViewModel(),
    shareViewModel: AppsShareViewModel = androidx.hilt.navigation.compose.hiltViewModel(),
) {
    val state by viewModel.state.collectAsState()
    val shareState by shareViewModel.state.collectAsState()
    var queryDraft by remember { mutableStateOf("") }
    var searching by remember { mutableStateOf(false) }
    var reporting by remember { mutableStateOf(false) }
    var reportDraft by remember { mutableStateOf("") }
    val gridState = rememberLazyGridState()

    LaunchedEffect(Unit) { viewModel.start() }
    // 深链 / 分享进来直接落到具体应用；不影响用户随后自行返回列表。
    LaunchedEffect(initialSlug) {
        initialSlug?.takeIf(String::isNotBlank)?.let { viewModel.openApp(it) }
    }
    LaunchedEffect(state.notice) {
        state.notice?.let {
            val warn = listOf("失败", "不能", "不足", "请先", "无效", "至少").any(it::contains)
            HeikaNoticeBus.show(it, if (warn) HeikaNoticeKind.WARNING else HeikaNoticeKind.INFO)
            viewModel.consumeNotice()
        }
    }
    // 触底增量加载：只在「全部」页签、且还有更多时触发，不打扰发现页。
    LaunchedEffect(gridState, state.tab) {
        snapshotFlow { gridState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0 }
            .collect { last ->
                val total = gridState.layoutInfo.totalItemsCount
                if (state.tab == AppsTab.Browse && total > 0 && last >= total - 3) viewModel.loadMore()
            }
    }

    // 液态玻璃必然要「真的采到东西」：内容铺满全屏并注册为 hazeSource，
    // 顶栏与筛选胶囊浮在上面才有实时模糊与折射；否则只剩一层半透明底色。
    val chromeHaze = rememberHazeState()
    val chromeHeight = HeikaSpacing.headerHeight + if (searching) 52.dp else 0.dp + 46.dp

    // 系统返回键优先关详情/搜索，不要一把退出整个应用中心。
    androidx.activity.compose.BackHandler(enabled = state.detail != null || state.detailLoading || state.detailError != null || searching) {
        when {
            state.detail != null || state.detailLoading || state.detailError != null -> viewModel.closeDetail()
            else -> {
                searching = false
                queryDraft = ""
                viewModel.submitSearch("")
            }
        }
    }

    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Box(Modifier.fillMaxSize().hazeSource(chromeHaze)) {
            when {
                state.detail != null -> AppDetailScreen(
                    detail = state.detail!!,
                    loading = state.detailLoading,
                    busyLabel = state.busyLabel,
                    contentTopInset = chromeHeight,
                    hazeState = chromeHaze,
                    onBack = { viewModel.closeDetail() },
                    onFavorite = { viewModel.toggleFavorite() },
                    onAcquire = { channelId -> viewModel.acquire(channelId) },
                    onReview = { rating, body -> viewModel.saveReview(rating, body) },
                    onOpenApp = { slug -> viewModel.openApp(slug) },
                    onOpenPost = onOpenPost,
                    onOpenDeveloper = onOpenDeveloper,
                    onShare = { app -> shareViewModel.open(app) },
                    onReport = { reportDraft = ""; reporting = true },
                )
                state.detailLoading -> Box(Modifier.fillMaxSize().padding(top = chromeHeight)) {
                    AppsLoadingBlock("正在打开应用…", Modifier.fillMaxWidth())
                }
                state.detailError != null -> Box(Modifier.fillMaxSize().padding(top = chromeHeight)) {
                    AppsEmptyState(
                        title = "应用没能打开",
                        detail = state.detailError ?: "请检查网络后重试",
                        action = {
                            TextButton(onClick = { viewModel.closeDetail() }) {
                                Text("返回列表", fontSize = 12.sp)
                            }
                        },
                    )
                }
                state.loading && state.feed == null -> Box(Modifier.fillMaxSize().padding(top = chromeHeight)) {
                    AppsLoadingBlock("正在读取应用中心…")
                }
                state.error != null -> Box(Modifier.fillMaxSize().padding(top = chromeHeight)) {
                    AppsEmptyState(
                        title = "应用中心暂时不可用",
                        detail = state.error ?: "请稍后重试",
                        action = { TextButton(onClick = { viewModel.refresh() }) { Text("重试", fontSize = 12.sp) } },
                    )
                }
                !state.enabled -> Box(Modifier.fillMaxSize().padding(top = chromeHeight)) {
                    AppsEmptyState(
                        title = "应用中心维护中",
                        detail = "管理员正在整理上架内容，稍后再来看看。",
                    )
                }
                state.tab == AppsTab.Mine -> AppsMineView(
                    mine = state.mine,
                    loading = state.mineLoading,
                    signedIn = state.signedIn,
                    contentTopInset = chromeHeight,
                    onLogin = onLogin,
                    onOpen = { slug -> viewModel.openApp(slug) },
                    onOpenMembership = onOpenMembership,
                    onOpenDeveloperConsole = onOpenDeveloperConsole,
                )
                else -> AppsFeedView(
                    state = state,
                    gridState = gridState,
                    contentTopInset = chromeHeight,
                    onOpen = { slug -> viewModel.openApp(slug) },
                    onCategory = { viewModel.selectCategory(it) },
                    onSort = { viewModel.setSort(it) },
                    onRetry = { viewModel.refresh() },
                )
            }
        }

        // 顶栏是浮层，必须自己带一层毛玻璃底：只给按钮做玻璃的话，
        // 滚上来的卡片会直接透出来和「HEIKA APPS」叠成一团。
        Box(
            Modifier
                .fillMaxWidth()
                .align(Alignment.TopCenter),
        ) {
            Box(
                Modifier
                    .matchParentSize()
                    .hazeEffect(
                        state = chromeHaze,
                        style = HazeStyle(
                            // 0.9 的白底 + 22dp 模糊：既保留「内容在下面走」的层次，
                            // 又不会让深色卡片透上来把顶栏糊成一片灰。
                            backgroundColor = MaterialTheme.colorScheme.background.copy(alpha = .955f),
                            tint = HazeTint(MaterialTheme.colorScheme.background.copy(alpha = .04f)),
                            blurRadius = 22.dp,
                            noiseFactor = 0f,
                            fallbackTint = HazeTint(MaterialTheme.colorScheme.background.copy(alpha = .97f)),
                        ),
                    ),
            )
            Box(
                Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .height(0.5.dp)
                    .background(MaterialTheme.colorScheme.outline.copy(alpha = .35f)),
            )
            Column(Modifier.fillMaxWidth()) {
                AppsTopBar(
                    searching = searching,
                    hazeState = chromeHaze,
                    onBack = {
                        if (state.detail != null || state.detailLoading) viewModel.closeDetail() else onBack()
                    },
                    onToggleSearch = {
                        searching = !searching
                        if (!searching) {
                            queryDraft = ""
                            viewModel.submitSearch("")
                        }
                    },
                    onOpenMembership = onOpenMembership,
                )

                if (searching) {
                    AppsSearchBar(
                        value = queryDraft,
                        hazeState = chromeHaze,
                        onChange = { queryDraft = it.take(40) },
                        onSubmit = { viewModel.submitSearch(queryDraft) },
                        onClear = {
                            queryDraft = ""
                            viewModel.submitSearch("")
                        },
                    )
                }

                AppsTabs(active = state.tab, hazeState = chromeHaze) { tab -> viewModel.switchTab(tab) }
            }
        }

        state.pendingAcquire?.let { result ->
            AppsAcquireSheet(
                result = result,
                appName = state.detail?.app?.name ?: "应用",
                onDismiss = { viewModel.consumeAcquire() },
            )
        }

        if (shareState.visible) {
            AppsShareSheet(
                state = shareState,
                onDismiss = { shareViewModel.dismiss() },
                onSearch = { shareViewModel.search(it) },
                onToggle = { shareViewModel.toggle(it) },
                onNote = { shareViewModel.setNote(it) },
                onSend = { shareViewModel.send() },
                onConsumeSent = { shareViewModel.consumeSent() },
            )
        }

        if (reporting) {
            com.heika.nativeapp.ui.HeikaAlertDialog(
                onDismissRequest = { reporting = false },
                title = { Text("举报这个应用", fontSize = 15.sp, fontWeight = FontWeight.SemiBold) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("说明具体问题（如侵权、恶意内容、无法使用），至少 3 个字。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .height(76.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .45f))
                                .padding(8.dp),
                        ) {
                            BasicTextField(
                                value = reportDraft,
                                onValueChange = { reportDraft = it.take(300) },
                                textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, lineHeight = 17.sp),
                                cursorBrush = SolidColor(AppsTone.Gold),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                },
                confirmButton = {
                    TextButton(onClick = { viewModel.submitReport(reportDraft); reporting = false }) {
                        Text("提交举报", fontSize = 12.sp, color = AppsTone.Gold)
                    }
                },
                dismissButton = {
                    TextButton(onClick = { reporting = false }) { Text("取消", fontSize = 12.sp) }
                },
            )
        }
    }
}

@Composable
private fun AppsTopBar(
    searching: Boolean,
    hazeState: HazeState,
    onBack: () -> Unit,
    onToggleSearch: () -> Unit,
    onOpenMembership: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .height(HeikaSpacing.headerHeight)
            .padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        com.heika.nativeapp.ui.HeikaLiquidGlassIconButton(
            onClick = onBack,
            hazeState = hazeState,
            size = 38.dp,
        ) {
            Icon(HeikaIcons.Back, "返回", Modifier.size(19.dp), tint = MaterialTheme.colorScheme.onBackground)
        }
        Column(Modifier.weight(1f).padding(start = 8.dp)) {
            Text(
                "HEIKA APPS",
                color = MaterialTheme.colorScheme.onBackground,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.6.sp,
            )
            Text("原生应用分发", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp, letterSpacing = 1.2.sp)
        }
        com.heika.nativeapp.ui.HeikaLiquidGlassIconButton(
            onClick = onToggleSearch,
            hazeState = hazeState,
            size = 34.dp,
        ) {
            Icon(
                if (searching) HeikaIcons.Close else HeikaIcons.Search,
                if (searching) "关闭搜索" else "搜索应用",
                Modifier.size(16.dp),
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        com.heika.nativeapp.ui.HeikaLiquidGlassIconButton(
            onClick = onOpenMembership,
            hazeState = hazeState,
            size = 34.dp,
        ) {
            Icon(HeikaIcons.Vip, "会员中心", Modifier.size(16.dp), tint = AppsTone.Gold)
        }
    }
}

@Composable
private fun AppsSearchBar(
    value: String,
    hazeState: HazeState,
    onChange: (String) -> Unit,
    onSubmit: () -> Unit,
    onClear: () -> Unit,
) {
    com.heika.nativeapp.ui.HeikaLiquidGlassBox(
        hazeState = hazeState,
        tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
        shape = RoundedCornerShape(12.dp),
        contentPadding = PaddingValues(horizontal = 11.dp, vertical = 9.dp),
        rimIntensity = .5f,
        shadowElevation = 2.dp,
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 2.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            Icon(HeikaIcons.Search, null, Modifier.size(15.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
            Box(Modifier.weight(1f)) {
                if (value.isBlank()) {
                    Text("搜索应用、开发者或关键词", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                }
                BasicTextField(
                    value = value,
                    onValueChange = onChange,
                    singleLine = true,
                    textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp),
                    cursorBrush = SolidColor(AppsTone.Gold),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions = KeyboardActions(onSearch = { onSubmit() }),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (value.isNotBlank()) {
                TextButton(onClick = onClear, contentPadding = PaddingValues(0.dp), modifier = Modifier.height(24.dp)) {
                    Text("清空", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            TextButton(onClick = onSubmit, contentPadding = PaddingValues(0.dp), modifier = Modifier.height(24.dp)) {
                Text("搜索", fontSize = 11.sp, color = AppsTone.Gold)
            }
        }
    }
}

@Composable
private fun AppsTabs(active: AppsTab, hazeState: HazeState, onSelect: (AppsTab) -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        AppsFilterChip("发现", active == AppsTab.Discover, hazeState) { onSelect(AppsTab.Discover) }
        AppsFilterChip("全部", active == AppsTab.Browse, hazeState) { onSelect(AppsTab.Browse) }
        AppsFilterChip("我的", active == AppsTab.Mine, hazeState) { onSelect(AppsTab.Mine) }
    }
}

@Composable
private fun AppsFeedView(
    state: AppsUiState,
    gridState: androidx.compose.foundation.lazy.grid.LazyGridState,
    contentTopInset: Dp,
    onOpen: (String) -> Unit,
    onCategory: (String) -> Unit,
    onSort: (String) -> Unit,
    onRetry: () -> Unit,
) {
    val feed = state.feed ?: return
    val active = state.tab
    LazyVerticalGrid(
        columns = GridCells.Fixed(2),
        state = gridState,
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = contentTopInset, bottom = 120.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxSize(),
    ) {
        // 分类：只渲染服务端真实分类，不做假分类占位。
        if (state.categories.isNotEmpty()) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                    contentPadding = PaddingValues(vertical = 2.dp),
                ) {
                    item {
                        AppsFilterChip("全部应用", state.category == "all", null) { onCategory("all") }
                    }
                    items(state.categories, key = { it.id }) { cat ->
                        AppsFilterChip(cat.name, state.category == cat.slug, null) { onCategory(cat.slug) }
                    }
                }
            }
        }

        if (active == AppsTab.Browse) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Row(
                    Modifier.fillMaxWidth().padding(top = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    AppsFilterChip("最新", state.sort == "latest", null) { onSort("latest") }
                    AppsFilterChip("热门", state.sort == "popular", null) { onSort("popular") }
                    AppsFilterChip("高分", state.sort == "rating", null) { onSort("rating") }
                }
            }
            if (feed.items.isEmpty()) {
                item(span = { GridItemSpan(maxLineSpan) }) {
                    AppsEmptyState("没有匹配的应用", "换个关键词，或到「发现」看看编辑推荐。")
                }
            }
            items(feed.items, key = { it.id }) { app ->
                AppsGridCard(app, onClick = { onOpen(app.slug) })
            }
            if (state.loadingMore) {
                item(span = { GridItemSpan(maxLineSpan) }) { AppsLoadingBlock("正在加载更多…") }
            } else if (feed.items.size < feed.total) {
                item(span = { GridItemSpan(maxLineSpan) }) {
                    TextButton(
                        onClick = { },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("继续下滑加载更多", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            return@LazyVerticalGrid
        }

        // 发现页：hero 横滑 + 服务端分区
        val hero = feed.sections.firstOrNull { it.key == "hero" }?.items.orEmpty().ifEmpty { feed.items.take(6) }
        if (hero.isNotEmpty()) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    AppsSectionHeader("今日焦点", "编辑挑选，一次只看一个")
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        contentPadding = PaddingValues(top = 2.dp),
                    ) {
                        items(hero, key = { "hero-${it.id}" }) { app ->
                            Box(Modifier.width(272.dp)) {
                                AppsSpotlightCard(app, onClick = { onOpen(app.slug) })
                            }
                        }
                    }
                }
            }
        }

        val sections = feed.sections.filter { it.key != "hero" && it.items.isNotEmpty() }
        if (sections.isEmpty() && feed.items.isNotEmpty()) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                AppsSectionHeader("全部上架应用", "按更新时间排序")
            }
            items(feed.items, key = { it.id }) { app ->
                AppsGridCard(app, onClick = { onOpen(app.slug) })
            }
        } else {
            sections.forEach { section ->
                item(span = { GridItemSpan(maxLineSpan) }) {
                    AppsSectionHeader(
                        title = section.title.ifBlank { section.key },
                        subtitle = section.subtitle,
                    )
                }
                items(section.items.take(6), key = { "${section.key}-${it.id}" }) { app ->
                    AppsGridCard(app, onClick = { onOpen(app.slug) })
                }
                if (section.items.size > 6) {
                    item(span = { GridItemSpan(maxLineSpan) }) {
                        Row(
                            Modifier.fillMaxWidth().padding(vertical = 2.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            section.items.drop(6).take(2).forEach { app ->
                                Box(Modifier.weight(1f)) {
                                    AppsGridCard(app, onClick = { onOpen(app.slug) })
                                }
                            }
                        }
                    }
                }
            }
        }

        if (feed.isEmpty) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                AppsEmptyState(
                    title = "暂无已上架应用",
                    detail = "应用中心刚开放，开发者正在准备第一批作品。",
                    action = { TextButton(onClick = onRetry) { Text("刷新", fontSize = 12.sp) } },
                )
            }
        }
    }
}

@Composable
private fun AppsMineView(
    mine: AppsMine?,
    loading: Boolean,
    signedIn: Boolean,
    contentTopInset: Dp,
    onLogin: () -> Unit,
    onOpen: (String) -> Unit,
    onOpenMembership: () -> Unit,
    onOpenDeveloperConsole: () -> Unit,
) {
    if (!signedIn) {
        Box(Modifier.fillMaxSize().padding(top = contentTopInset)) {
            AppsEmptyState(
                title = "登录后查看我的应用",
                detail = "已获取的安装包、收藏与权益会按账号保存，换设备也能找回。",
                action = { TextButton(onClick = onLogin) { Text("去登录", fontSize = 12.sp) } },
            )
        }
        return
    }
    if (loading && mine == null) {
        Box(Modifier.fillMaxSize().padding(top = contentTopInset)) {
            AppsLoadingBlock("正在读取我的应用…")
        }
        return
    }
    val data = mine ?: AppsMine()
    androidx.compose.foundation.lazy.LazyColumn(
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = contentTopInset, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxSize(),
    ) {
        item {
            // 开发者入口：与「我的」并列，不塞进顶栏，避免和会员入口挤压。
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(HeikaRadii.surface))
                    .background(AppsTone.Gold.copy(alpha = .08f))
                    .clickable(onClick = onOpenDeveloperConsole)
                    .padding(horizontal = 12.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(9.dp),
            ) {
                Icon(HeikaIcons.Terminal, null, tint = AppsTone.Gold, modifier = Modifier.size(16.dp))
                Column(Modifier.weight(1f)) {
                    Text("开发者工作台", color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    Text("发布应用、管理版本与审核状态", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
                }
                Icon(HeikaIcons.Forward, null, tint = AppsTone.Gold, modifier = Modifier.size(13.dp))
            }
        }
        item {
            AppsSectionHeader("已获取", "从黑卡获取过的应用与安装包", null)
        }
        if (data.acquisitions.isEmpty()) {
            item { AppsEmptyState("还没有获取过应用", "去「发现」挑一个，获取后会出现在这里。") }
        } else {
            items(data.acquisitions, key = { "acq-${it.id}" }) { item ->
                AppsMineRow(item.name, item.iconUrl, item.createdAt, item.eventType) { onOpen(item.slug) }
            }
        }
        item { Spacer(Modifier.height(8.dp)) }
        item { AppsSectionHeader("我的收藏", "点过收藏的应用", null) }
        if (data.favorites.isEmpty()) {
            item { AppsEmptyState("还没有收藏", "在应用详情页点收藏，下次直接从这儿打开。") }
        } else {
            items(data.favorites, key = { "fav-${it.id}" }) { item ->
                AppsMineRow(item.name, item.iconUrl, item.createdAt, null) { onOpen(item.slug) }
            }
        }
        if (data.entitlements.isNotEmpty()) {
            item { Spacer(Modifier.height(8.dp)) }
            item { AppsSectionHeader("商城权益", "已购买的应用权益", null) }
            items(data.entitlements, key = { "ent-${it.id}" }) { ent ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(HeikaRadii.surface))
                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .62f))
                        .clickable(onClick = onOpenMembership)
                        .padding(horizontal = 12.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(HeikaIcons.Vip, null, tint = AppsTone.Gold, modifier = Modifier.size(18.dp))
                    Column(Modifier.weight(1f)) {
                        Text(ent.title.ifBlank { "应用权益" }, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(ent.grantedAt.take(10), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
                    }
                    Text("已生效", color = AppsTone.Jade, fontSize = 10.sp)
                }
            }
        }
    }
}

@Composable
private fun AppsMineRow(
    name: String,
    iconUrl: String?,
    createdAt: String,
    eventType: String?,
    onClick: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(HeikaRadii.surface))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .62f))
            .clickable(onClick = onClick)
            .padding(horizontal = 11.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        AppsIconTile(iconUrl, name, size = 42, radius = 11)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(name, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                eventType?.let {
                    Text(
                        when (it) {
                            "external_visit" -> "已访问外链"
                            "download" -> "已获取安装包"
                            else -> it
                        },
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 9.sp,
                    )
                }
                Text(createdAt.take(10), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f), fontSize = 9.sp)
            }
        }
        Icon(HeikaIcons.Forward, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(14.dp))
    }
}
