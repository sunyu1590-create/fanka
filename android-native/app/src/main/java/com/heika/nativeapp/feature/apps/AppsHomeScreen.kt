package com.heika.nativeapp.feature.apps

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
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
import com.heika.nativeapp.data.AppSection
import com.heika.nativeapp.data.HeikaAppItem
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.heikaElasticPress
import com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource

@Composable
fun AppsHomeScreen(
    onOpenDiscover: (query: String, category: String, sort: String, openSource: Boolean, channel: String) -> Unit,
    onOpenAppDetail: (slug: String) -> Unit,
    onOpenAcquisitions: () -> Unit,
    onOpenDeveloper: () -> Unit,
    onOpenPublish: () -> Unit,
    onBackToMain: () -> Unit,
    onOpenMall: () -> Unit,
    viewModel: AppsHomeViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()
    val hazeState = remember { HazeState() }
    val glassEnabled = rememberHeikaLiquidGlassEnabled()
    val motion = com.heika.nativeapp.ui.LocalHeikaMotion.current
    val context = androidx.compose.ui.platform.LocalContext.current
    var searchText by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        viewModel.refreshLocal()
        com.heika.nativeapp.ui.HeikaSmartAdvisor.checkPendingAppDraft(
            context = context,
            smartEnabled = motion.smartPrompts,
            dismissed = emptySet(),
            onResumeDraft = onOpenPublish,
            onDismissForever = {},
        )
    }

    val heroSection = remember(state.sections) { state.sections.firstOrNull { it.key == "hero" } }
    val trendingSection = remember(state.sections) { state.sections.firstOrNull { it.key == "trending" } }
    val heroItems = heroSection?.items.orEmpty()
    val activeHero = heroItems.getOrNull(state.heroIndex % heroItems.size.coerceAtLeast(1))
    val otherSections = remember(state.sections, heroSection, trendingSection) {
        val shown = buildSet {
            activeHero?.id?.let(::add)
            trendingSection?.items?.take(5)?.forEach { add(it.id) }
        }
        state.sections.filter { it.key != "hero" && it.key != "trending" }
            .map { sec -> sec.copy(items = sec.items.filterNot { it.id in shown }) }
            .filter { it.items.isNotEmpty() }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(p.bg),
    ) {
        // 滚动内容作为离屏采样源
        Box(
            modifier = Modifier
                .fillMaxSize()
                .hazeSource(hazeState),
        ) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(top = 82.dp, bottom = 124.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                // 1. 分类横滑胶囊条 + 右侧筛选按钮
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
                                AppFilterPill(
                                    label = "推荐",
                                    selected = state.activeCategory == "all",
                                    onClick = { viewModel.selectCategory("all") },
                                )
                            }
                            items(state.categories, key = { it.slug }) { cat ->
                                AppFilterPill(
                                    label = cat.name,
                                    selected = state.activeCategory == cat.slug,
                                    onClick = { viewModel.selectCategory(cat.slug) },
                                )
                            }
                            item {
                                AppFilterPill(
                                    label = "全部分类",
                                    selected = false,
                                    onClick = {
                                        onOpenDiscover("", if (state.activeCategory == "all") "" else state.activeCategory, "latest", false, "")
                                    },
                                )
                            }
                        }
                        HeikaLiquidGlassIconButton(
                            onClick = {
                                onOpenDiscover("", if (state.activeCategory == "all") "" else state.activeCategory, "latest", false, "")
                            },
                            hazeState = hazeState,
                            size = 36.dp,
                            glassEnabled = glassEnabled,
                        ) {
                            Icon(HeikaIcons.Filter, contentDescription = "筛选", tint = p.ink, modifier = Modifier.size(16.dp))
                        }
                    }
                }

                // 2. 移动端搜索胶囊
                item {
                    Surface(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp),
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
                                value = searchText,
                                onValueChange = { searchText = it },
                                singleLine = true,
                                cursorBrush = SolidColor(p.gold),
                                textStyle = TextStyle(color = p.ink, fontSize = 13.sp),
                                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                                keyboardActions = KeyboardActions(
                                    onSearch = {
                                        val q = searchText.trim()
                                        viewModel.recordSearch(q)
                                        onOpenDiscover(q, if (state.activeCategory == "all") "" else state.activeCategory, "latest", false, "")
                                    },
                                ),
                                decorationBox = { inner ->
                                    if (searchText.isEmpty()) {
                                        Text("搜索应用、开源项目、开发者", color = p.ink3, fontSize = 13.sp)
                                    }
                                    inner()
                                },
                                modifier = Modifier.weight(1f),
                            )
                            if (searchText.isNotEmpty()) {
                                Icon(
                                    imageVector = HeikaIcons.Close,
                                    contentDescription = "清空",
                                    tint = p.ink2,
                                    modifier = Modifier
                                        .size(15.dp)
                                        .clickable { searchText = "" },
                                )
                            }
                        }
                    }
                }

                // 3. 首次进入探索横幅（仅首次展示）
                if (state.showExploreBanner) {
                    item {
                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp),
                            shape = RoundedCornerShape(10.dp),
                            color = p.surface,
                            border = BorderStroke(0.7.dp, p.goldLine),
                        ) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(HeikaIcons.Sparkles, contentDescription = null, tint = p.gold, modifier = Modifier.size(15.dp))
                                    Text("探索黑卡应用中心", color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                }
                                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    item {
                                        AppFilterPill("开源精选", false) { onOpenDiscover("", "", "latest", true, "") }
                                    }
                                    item {
                                        AppFilterPill("Web 在线", false) { onOpenDiscover("", "", "latest", false, "web_app") }
                                    }
                                    item {
                                        AppFilterPill("托管直装", false) { onOpenDiscover("", "", "latest", false, "heika_hosted") }
                                    }
                                    item {
                                        AppFilterPill("开发者入驻", false) { onOpenDeveloper() }
                                    }
                                }
                            }
                        }
                    }
                }

                // 4. 最近浏览与待装
                if (state.continuityApps.isNotEmpty() && state.activeCategory == "all") {
                    item {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text("最近浏览与待装", color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = p.surface2,
                                    border = BorderStroke(0.6.dp, p.lineStrong),
                                    modifier = Modifier.clickable(onClick = onOpenAcquisitions),
                                ) {
                                    Text(
                                        text = "管理记录 (${state.continuityApps.size}) →",
                                        color = p.ink2,
                                        fontSize = 11.sp,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                    )
                                }
                            }
                            LazyRow(
                                contentPadding = PaddingValues(horizontal = 16.dp),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                items(state.continuityApps, key = { it.slug }) { item ->
                                    Surface(
                                        modifier = Modifier
                                            .width(210.dp)
                                            .clickable { onOpenAppDetail(item.slug) },
                                        shape = RoundedCornerShape(10.dp),
                                        color = p.surface,
                                        border = BorderStroke(0.7.dp, p.lineStrong),
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(12.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        ) {
                                            AppSquircleIcon(item.iconUrl, item.name, size = 44.dp, cornerRadius = 10.dp)
                                            Column(modifier = Modifier.weight(1f)) {
                                                Row(
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                                ) {
                                                    Text(item.categoryName, color = p.ink3, fontSize = 10.sp)
                                                    if (item.isLater) {
                                                        Icon(HeikaIcons.SaveFilled, contentDescription = null, tint = p.gold, modifier = Modifier.size(11.dp))
                                                    }
                                                }
                                                Text(item.name, color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                Text(
                                                    text = if (item.isLater) "前往安装 →" else "继续查看 →",
                                                    color = p.gold,
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.Medium,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // 加载 / 错误 / 维护状态
                when {
                    !state.enabled -> item {
                        AppsEmptyBlock("应用中心维护中", "社区与阅读服务不受影响。")
                    }
                    state.loading -> item {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 48.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            CircularProgressIndicator(color = p.gold, modifier = Modifier.size(28.dp), strokeWidth = 2.5.dp)
                        }
                    }
                    state.error != null -> item {
                        AppsEmptyBlock(state.error ?: "加载失败", "点击重试重新拉取应用列表", actionLabel = "重试") {
                            viewModel.load()
                        }
                    }
                    state.sections.isEmpty() -> item {
                        AppsEmptyBlock("暂无已上架应用", "成为首批入驻黑卡的独立开发者，发布你的作品。", actionLabel = "发布应用", onAction = onOpenPublish)
                    }
                    else -> {
                        // 5. 本周精选 Hero 舞台（1:1 对标截图 3）
                        if (activeHero != null) {
                            item {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 16.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Text("本周精选", color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                    HeroFeaturedCard(
                                        app = activeHero,
                                        acquired = activeHero.slug in state.acquiredSlugs,
                                        onPrimaryClick = {
                                            viewModel.quickAcquireHint(activeHero)
                                            onOpenAppDetail(activeHero.slug)
                                        },
                                        onDetailClick = { onOpenAppDetail(activeHero.slug) },
                                    )
                                    if (heroItems.size > 1) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.Center,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            heroItems.forEachIndexed { idx, _ ->
                                                val active = idx == (state.heroIndex % heroItems.size)
                                                Box(
                                                    modifier = Modifier
                                                        .padding(horizontal = 3.dp)
                                                        .size(width = if (active) 18.dp else 6.dp, height = 6.dp)
                                                        .clip(CircleShape)
                                                        .background(if (active) p.gold else p.lineStrong)
                                                        .clickable { viewModel.selectHeroIndex(idx) },
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 6. 热门排行（1:1 对标截图 3）
                        if (trendingSection != null && trendingSection.items.isNotEmpty()) {
                            item {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 16.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text(trendingSection.title.ifBlank { "热门排行" }, color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                        Surface(
                                            shape = RoundedCornerShape(999.dp),
                                            color = p.surface2,
                                            border = BorderStroke(0.6.dp, p.lineStrong),
                                            modifier = Modifier.clickable { onOpenDiscover("", "", "popular", false, "") },
                                        ) {
                                            Text(
                                                text = "完整榜单 →",
                                                color = p.ink2,
                                                fontSize = 11.sp,
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                            )
                                        }
                                    }
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = p.surface,
                                        border = BorderStroke(0.7.dp, p.lineStrong),
                                    ) {
                                        Column {
                                            trendingSection.items.take(5).forEachIndexed { idx, item ->
                                                if (idx > 0) HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                                TrendingAppRow(
                                                    rank = idx + 1,
                                                    app = item,
                                                    acquired = item.slug in state.acquiredSlugs,
                                                    onClick = { onOpenAppDetail(item.slug) },
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 7. 其余推荐分区
                        items(otherSections, key = { it.key }) { sec ->
                            AppHomeSectionBlock(
                                section = sec,
                                acquiredSlugs = state.acquiredSlugs,
                                onOpenApp = onOpenAppDetail,
                                onOpenMore = {
                                    val openSrc = sec.key == "open_source"
                                    val ch = if (sec.key == "instant_web") "web_app" else ""
                                    onOpenDiscover("", "", "latest", openSrc, ch)
                                },
                            )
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
            onOpenCollections = { viewModel.openCollections() },
            onBackToMain = onBackToMain,
            onOpenMall = onOpenMall,
            modifier = Modifier.align(Alignment.TopCenter),
        )

        // 底部 Q 弹液态玻璃 4-Tab 导航栏
        AppsGlassBottomBar(
            selectedTab = "home",
            hazeState = hazeState,
            onSelect = { tab ->
                when (tab) {
                    "discover" -> onOpenDiscover("", "", "latest", false, "")
                    "acquisitions" -> onOpenAcquisitions()
                    "developer" -> onOpenDeveloper()
                }
            },
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(bottom = 10.dp),
        )

        if (state.collectionsOpen) {
            AppsCollectionsDialog(
                hazeState = hazeState,
                collections = state.collections,
                busy = state.collectionsBusy,
                onDismiss = { viewModel.closeCollections() },
                onCreate = { viewModel.createCollection(it) },
                onToggleApp = { cid, slug -> viewModel.toggleCollectionApp(cid, slug) },
                onDelete = { viewModel.deleteCollection(it) },
                onOpenDiscover = { onOpenDiscover("", "", "latest", false, "") },
            )
        }
    }
}

@Composable
private fun HeroFeaturedCard(
    app: HeikaAppItem,
    acquired: Boolean,
    onPrimaryClick: () -> Unit,
    onDetailClick: () -> Unit,
) {
    val p = rememberAppsPalette()
    val hasWeb = app.channels.any { it.type == "web_app" }
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onDetailClick),
        shape = RoundedCornerShape(10.dp),
        color = p.surface,
        border = BorderStroke(0.8.dp, p.goldLine),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = "✦ 精选应用 · ${app.category?.name ?: "效率工具"}",
                    color = p.gold,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                if (app.openSource) AppTier3Badge("开源", accent = p.jade)
                if (hasWeb) AppTier3Badge("Web 即用")
            }

            val heroCover = app.coverUrl?.takeIf { it.isNotBlank() } ?: app.screenshots.firstOrNull()
            if (!heroCover.isNullOrBlank()) {
                coil3.compose.AsyncImage(
                    model = heroCover,
                    contentDescription = app.name,
                    contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(156.dp)
                        .clip(RoundedCornerShape(10.dp)),
                )
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                AppSquircleIcon(app.iconUrl, app.name, size = 56.dp, cornerRadius = 14.dp)
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Text(app.name, color = p.ink, fontSize = 18.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        if (app.developer?.verified == true) {
                            Icon(HeikaIcons.Check, contentDescription = "认证开发者", tint = p.gold, modifier = Modifier.size(14.dp))
                        }
                    }
                    val ratingLabel = if (app.ratingCount > 0) String.format("%.1f", app.rating) else "5.0"
                    Text(
                        text = "${app.developer?.name ?: "独立开发者"} · ★ $ratingLabel · ${app.acquisitions} 获取",
                        color = p.ink2,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            Text(
                text = app.tagline.ifBlank { app.description },
                color = p.ink2,
                fontSize = 13.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                val primaryInteraction = remember { MutableInteractionSource() }
                val primaryPressed by primaryInteraction.collectIsPressedAsState()
                Surface(
                    modifier = Modifier
                        .weight(1f)
                        .heikaElasticPress(pressed = primaryPressed, pressedScale = 0.96f)
                        .clickable(interactionSource = primaryInteraction, indication = null, onClick = onPrimaryClick),
                    shape = RoundedCornerShape(8.dp),
                    color = p.gold,
                ) {
                    Row(
                        modifier = Modifier.padding(vertical = 11.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(HeikaIcons.Download, contentDescription = null, tint = Color(0xFF0B0C0F), modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = if (acquired || hasWeb) "打开应用" else "立即获取",
                            color = Color(0xFF0B0C0F),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }

                val secInteraction = remember { MutableInteractionSource() }
                val secPressed by secInteraction.collectIsPressedAsState()
                Surface(
                    modifier = Modifier
                        .weight(1f)
                        .heikaElasticPress(pressed = secPressed, pressedScale = 0.96f)
                        .clickable(interactionSource = secInteraction, indication = null, onClick = onDetailClick),
                    shape = RoundedCornerShape(8.dp),
                    color = p.surface2,
                    border = BorderStroke(0.7.dp, p.lineStrong),
                ) {
                    Box(
                        modifier = Modifier.padding(vertical = 11.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("查看详情", color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
private fun TrendingAppRow(
    rank: Int,
    app: HeikaAppItem,
    acquired: Boolean,
    onClick: () -> Unit,
) {
    val p = rememberAppsPalette()
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Surface(
            shape = RoundedCornerShape(6.dp),
            color = if (rank <= 3) p.gold.copy(alpha = 0.14f) else p.surface2,
            border = BorderStroke(0.6.dp, if (rank <= 3) p.goldLine else p.line),
            modifier = Modifier.size(26.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Text(
                    text = rank.toString(),
                    color = if (rank <= 3) p.gold else p.ink2,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
        AppSquircleIcon(app.iconUrl, app.name, size = 42.dp, cornerRadius = 10.dp)
        Column(modifier = Modifier.weight(1f)) {
            Text(app.name, color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            val ratingLabel = if (app.ratingCount > 0) String.format("%.1f", app.rating) else "5.0"
            Text("★ $ratingLabel · ${app.acquisitions} 获取", color = p.ink3, fontSize = 11.sp)
        }
        Surface(
            shape = RoundedCornerShape(999.dp),
            color = if (acquired) p.gold.copy(alpha = 0.14f) else p.surface2,
            border = BorderStroke(0.6.dp, if (acquired) p.goldLine else p.lineStrong),
        ) {
            Text(
                text = if (acquired) "已获取" else if (app.priceCoins > 0) "${app.priceCoins} 币" else "获取",
                color = if (acquired) p.gold else p.ink,
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
            )
        }
    }
}

@Composable
private fun AppHomeSectionBlock(
    section: AppSection,
    acquiredSlugs: Set<String>,
    onOpenApp: (String) -> Unit,
    onOpenMore: () -> Unit,
) {
    val p = rememberAppsPalette()
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(section.title, color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            Text(
                text = "更多 →",
                color = p.ink2,
                fontSize = 12.sp,
                modifier = Modifier.clickable(onClick = onOpenMore),
            )
        }
        Surface(
            shape = RoundedCornerShape(10.dp),
            color = p.surface,
            border = BorderStroke(0.7.dp, p.lineStrong),
        ) {
            Column {
                section.items.forEachIndexed { idx, app ->
                    if (idx > 0) HorizontalDivider(color = p.line, thickness = 0.5.dp)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onOpenApp(app.slug) }
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        AppSquircleIcon(app.iconUrl, app.name, size = 46.dp, cornerRadius = 11.dp)
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(app.name, color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                if (app.openSource) AppTier3Badge("开源", accent = p.jade)
                            }
                            Text(app.tagline, color = p.ink2, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            val ratingLabel = if (app.ratingCount > 0) String.format("%.1f", app.rating) else "5.0"
                            Text(
                                text = "${app.developer?.name ?: "开发者"} · ★ $ratingLabel",
                                color = p.ink3,
                                fontSize = 11.sp,
                            )
                        }
                        AppTier3Badge(
                            text = if (app.slug in acquiredSlugs) "已获取" else if (app.priceCoins > 0) "${app.priceCoins} 币" else "免费",
                            accent = if (app.slug in acquiredSlugs) p.gold else null,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun AppsEmptyBlock(
    title: String,
    subtitle: String,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    val p = rememberAppsPalette()
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp),
        shape = RoundedCornerShape(10.dp),
        color = p.surface,
        border = BorderStroke(0.7.dp, p.lineStrong),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(title, color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            Text(subtitle, color = p.ink2, fontSize = 12.sp)
            if (actionLabel != null && onAction != null) {
                Spacer(Modifier.height(4.dp))
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = p.primaryBg,
                    modifier = Modifier.clickable(onClick = onAction),
                ) {
                    Text(
                        text = actionLabel,
                        color = p.primaryInk,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp),
                    )
                }
            }
        }
    }
}
