package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.BorderStroke
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionScope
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
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.ui.zIndex
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.request.crossfade
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heika.nativeapp.data.AppSection
import com.heika.nativeapp.data.AppStoryCard
import com.heika.nativeapp.data.HeikaAppItem
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaSharedSourceTracker
import com.heika.nativeapp.ui.tourTarget
import com.heika.nativeapp.ui.heikaElasticPress
import com.heika.nativeapp.ui.HeikaAppPreview
import com.heika.nativeapp.ui.heikaSharedAppIcon
import com.heika.nativeapp.ui.heikaSharedAppText
import com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource

@OptIn(ExperimentalMaterial3Api::class, ExperimentalSharedTransitionApi::class)
@Composable
fun AppsHomeScreen(
    onOpenDiscover: (query: String, category: String, sort: String, openSource: Boolean, channel: String) -> Unit,
    onOpenAppDetail: (slug: String) -> Unit,
    onOpenAcquisitions: () -> Unit,
    onOpenDeveloper: () -> Unit,
    onOpenPublish: () -> Unit,
    onBackToMain: () -> Unit,
    onOpenMall: () -> Unit,
    onOpenSearch: () -> Unit = {},
    onOpenStory: (key: String, category: String) -> Unit = { _, _ -> },
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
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
        val smartPrefs = context.getSharedPreferences("heika_smart_dismissed_v1", android.content.Context.MODE_PRIVATE)
        val dismissedKeys = smartPrefs.getStringSet("dismissed", emptySet()).orEmpty()
        com.heika.nativeapp.ui.HeikaSmartAdvisor.checkPendingAppDraft(
            context = context,
            smartEnabled = motion.smartPrompts,
            dismissed = dismissedKeys,
            onResumeDraft = onOpenPublish,
            onDismissForever = { key ->
                val updated = smartPrefs.getStringSet("dismissed", emptySet()).orEmpty() + key
                smartPrefs.edit().putStringSet("dismissed", updated).apply()
            },
        )
    }

    val heroSection = remember(state.sections) { state.sections.firstOrNull { it.key == "hero" } }
    val trendingSection = remember(state.sections) { state.sections.firstOrNull { it.key == "trending" } }
    val heroItems = heroSection?.items.orEmpty()
    val activeHero = heroItems.getOrNull(state.heroIndex % heroItems.size.coerceAtLeast(1))
    val otherSections = remember(state.sections, heroSection, trendingSection, state.stories) {
        val shown = buildSet {
            activeHero?.id?.let(::add)
            trendingSection?.items?.take(5)?.forEach { add(it.id) }
        }
        state.sections.filter {
            it.key != "hero" &&
                it.key != "trending" &&
                !(state.stories.isNotEmpty() && (it.key == "weekly_picks" || it.key == "indie_spotlight"))
        }
            .map { sec -> sec.copy(items = sec.items.filterNot { it.id in shown }) }
            .filter { it.items.isNotEmpty() }
    }
    val isAllCategory = state.activeCategory == "all"
    val spotlightHeader = remember(isAllCategory, state.activeCategory, state.categoryHeader, state.categories) {
        if (isAllCategory) {
            Triple(HeikaLocale.t("本周精选"), HeikaLocale.t("编辑推荐"), false)
        } else if (state.categoryHeader.isCategoryView) {
            Triple(state.categoryHeader.title, state.categoryHeader.subtitle, true)
        } else {
            val catName = state.categories.firstOrNull { it.slug == state.activeCategory }?.name ?: state.activeCategory
            val short = catName.removeSuffix("项目").removeSuffix("应用").removeSuffix("工具").ifBlank { catName.take(6) }
            Triple(HeikaLocale.t("${short}精选"), HeikaLocale.t("$catName · 智能排序"), true)
        }
    }
    val storiesAfterCommon = remember(state.stories) { state.stories.filter { it.insertAfter == "common" } }
    val storiesAfterTrending = remember(state.stories) { state.stories.filter { it.insertAfter == "trending" } }
    val storiesAfterLatest = remember(state.stories) { state.stories.filter { it.insertAfter == "latest" } }

    val cardWidth = (LocalConfiguration.current.screenWidthDp * 0.86f).dp
    val featurePool = remember(state.sections) {
        val seen = HashSet<String>()
        val out = ArrayList<HeikaAppItem>()
        for (sec in state.sections) {
            for (item in sec.items) {
                if (seen.add(item.slug)) out.add(item)
                if (out.size >= 6) break
            }
            if (out.size >= 6) break
        }
        out
    }
    val iconGridItems = remember(state.sections) {
        val seen = HashSet<String>()
        val out = ArrayList<HeikaAppItem>()
        for (sec in state.sections) {
            for (item in sec.items) {
                if (seen.add(item.id)) out.add(item)
                if (out.size >= 10) break
            }
            if (out.size >= 10) break
        }
        out
    }

    val homeListState = androidx.compose.foundation.lazy.rememberLazyListState()
    val statusBarTop = androidx.compose.foundation.layout.WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
    val homeScrolled by remember(homeListState) {
        androidx.compose.runtime.derivedStateOf {
            homeListState.firstVisibleItemIndex > 0 || homeListState.firstVisibleItemScrollOffset > 28
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(p.bg),
    ) {
        // 底层沉浸式内容区：文字与卡片上滑可自然延伸至顶栏后方并被渐进模糊柔化
        Box(
            modifier = Modifier
                .fillMaxSize()
                .hazeSource(hazeState),
        ) {
            PullToRefreshBox(
                isRefreshing = state.loading && state.sections.isNotEmpty(),
                onRefresh = { viewModel.load() },
                modifier = Modifier.fillMaxSize(),
            ) {
            LazyColumn(
                state = homeListState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    top = statusBarTop + 56.dp,
                    bottom = rememberAppsBottomContentPadding(),
                ),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                // 未登录访客每日限额提醒条
                val guestQuota = state.guestQuota
                if (guestQuota != null) {
                    item(key = "home-guest-quota") {
                        var guestBannerDismissed by remember { mutableStateOf(false) }
                        if (!guestBannerDismissed) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 2.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(p.gold.copy(alpha = 0.12f))
                                    .border(0.8.dp, p.gold.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                                    .padding(horizontal = 12.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        HeikaLocale.t("游客每日可免费获取 ${guestQuota.limit} 款应用（剩余 ${guestQuota.remaining}/${guestQuota.limit} 次）"),
                                        color = p.gold,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Text(
                                        HeikaLocale.t("登录后解锁全部应用、完整分类与无限获取"),
                                        color = p.ink2,
                                        fontSize = 11.sp,
                                    )
                                }
                                Text(
                                    HeikaLocale.t("知道了"),
                                    color = p.ink2,
                                    fontSize = 11.5.sp,
                                    modifier = Modifier.clickable { guestBannerDismissed = true }.padding(horizontal = 4.dp, vertical = 4.dp),
                                )
                            }
                        }
                    }
                }
                // 分类 Tab + 筛选入口：放在信息流顶部，向上滑动时随信息流划走
                item(key = "home-category-bar") {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(44.dp)
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        val tabs = remember(state.categories) { listOf("all" to HeikaLocale.t("推荐")) + state.categories.map { it.slug to it.name } }
                        LazyRow(
                            modifier = Modifier.weight(1f),
                            horizontalArrangement = Arrangement.spacedBy(18.dp),
                        ) {
                            items(tabs, key = { it.first }) { (slug, label) ->
                                val active = state.activeCategory == slug
                                Column(
                                    modifier = Modifier
                                        .fillMaxHeight()
                                        .clickable { viewModel.selectCategory(slug) },
                                    verticalArrangement = Arrangement.Center,
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                ) {
                                    Text(
                                        text = label,
                                        color = if (active) p.ink else p.ink2,
                                        fontSize = 14.sp,
                                        fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                                        maxLines = 1,
                                    )
                                    Spacer(Modifier.height(5.dp))
                                    Box(
                                        Modifier
                                            .width(16.dp)
                                            .height(2.dp)
                                            .clip(RoundedCornerShape(1.dp))
                                            .background(if (active) p.gold else Color.Transparent),
                                    )
                                }
                            }
                        }
                        Box(
                            modifier = Modifier
                                .size(34.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(p.surface)
                                .clickable { onOpenDiscover("", if (state.activeCategory == "all") "" else state.activeCategory, "latest", false, "") },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(HeikaIcons.Filter, contentDescription = HeikaLocale.t("筛选"), tint = p.ink, modifier = Modifier.size(17.dp))
                        }
                    }
                }
                // 加载 / 错误 / 维护状态
                when {
                    !state.enabled -> item {
                        AppsEmptyBlock(HeikaLocale.t("应用中心维护中"), HeikaLocale.t("社区与阅读服务不受影响。"))
                    }
                    state.loading -> item {
                        AppsHomeSkeleton(p)
                    }
                    state.error != null -> item {
                        AppsEmptyBlock(state.error ?: HeikaLocale.t("加载失败"), HeikaLocale.t("点击重试重新拉取应用列表"), actionLabel = HeikaLocale.t("重试")) {
                            viewModel.load()
                        }
                    }
                    state.sections.isEmpty() -> item {
                        AppsEmptyBlock(HeikaLocale.t("暂无已上架应用"), HeikaLocale.t("成为首批入驻黑卡的独立开发者，发布你的作品。"), actionLabel = HeikaLocale.t("发布应用"), onAction = onOpenPublish)
                    }
                    else -> {
                        // 5. 本周精选 / 分类精选：动态切换标题与去重内容
                        if (heroItems.isNotEmpty()) {
                            item {
                                val heroRowState = rememberLazyListState()
                                val primary = featurePool.firstOrNull() ?: heroItems.first()
                                val collection = (if (featurePool.size >= 4) featurePool.drop(1).take(3) else featurePool.take(3)).ifEmpty { listOf(primary) }
                                val ranking = (trendingSection?.items ?: featurePool).take(3).ifEmpty { listOf(primary) }
                                val showCollectionCard = !spotlightHeader.third || featurePool.size >= 2
                                val showRankingCard = !spotlightHeader.third || ranking.size >= 2
                                val dotCount = 1 + (if (showCollectionCard) 1 else 0) + (if (showRankingCard) 1 else 0)
                                Column(
                                    modifier = Modifier.tourTarget("apps-showcase"),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text(spotlightHeader.first, color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                        Text(spotlightHeader.second, color = p.ink3, fontSize = 11.5.sp)
                                    }
                                    LazyRow(
                                        state = heroRowState,
                                        contentPadding = PaddingValues(horizontal = 16.dp),
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    ) {
                                        item {
                                            FeatureEditorialCard(
                                                app = primary,
                                                acquired = primary.slug in state.acquiredSlugs,
                                                width = if (dotCount == 1) (LocalConfiguration.current.screenWidthDp - 32).dp else cardWidth,
                                                sharedTransitionScope = sharedTransitionScope,
                                                animatedVisibilityScope = animatedVisibilityScope,
                                                sharedElementsEnabled = sharedElementsEnabled,
                                                onOpen = {
                                                    HeikaSharedSourceTracker.selectApp(primary.slug, "apps-hero")
                                                    HeikaSharedSourceTracker.putAppPreview(
                                                        HeikaAppPreview(primary.slug, primary.name, primary.tagline, primary.iconUrl, primary.developer?.name ?: HeikaLocale.t("独立开发者"), primary.openSource),
                                                    )
                                                    onOpenAppDetail(primary.slug)
                                                },
                                                onCta = {
                                                    viewModel.quickAcquireHint(primary)
                                                    HeikaSharedSourceTracker.selectApp(primary.slug, "apps-hero")
                                                    HeikaSharedSourceTracker.putAppPreview(
                                                        HeikaAppPreview(primary.slug, primary.name, primary.tagline, primary.iconUrl, primary.developer?.name ?: HeikaLocale.t("独立开发者"), primary.openSource),
                                                    )
                                                    onOpenAppDetail(primary.slug)
                                                },
                                            )
                                        }
                                        if (showCollectionCard) {
                                            item {
                                                FeatureCollectionCard(
                                                    apps = collection,
                                                    width = cardWidth,
                                                    onOpen = {
                                                        val target = collection.first()
                                                        HeikaSharedSourceTracker.selectApp(target.slug, "")
                                                        HeikaSharedSourceTracker.putAppPreview(
                                                            HeikaAppPreview(target.slug, target.name, target.tagline, target.iconUrl, target.developer?.name ?: HeikaLocale.t("独立开发者"), target.openSource),
                                                        )
                                                        onOpenAppDetail(target.slug)
                                                    },
                                                    onBrowse = { onOpenDiscover("", if (isAllCategory) "" else state.activeCategory, "featured", false, "") },
                                                )
                                            }
                                        }
                                        if (showRankingCard) {
                                            item {
                                                FeatureRankingCard(
                                                    apps = ranking,
                                                    width = cardWidth,
                                                    onOpen = {
                                                        val target = ranking.first()
                                                        HeikaSharedSourceTracker.selectApp(target.slug, "")
                                                        HeikaSharedSourceTracker.putAppPreview(
                                                            HeikaAppPreview(target.slug, target.name, target.tagline, target.iconUrl, target.developer?.name ?: HeikaLocale.t("独立开发者"), target.openSource),
                                                        )
                                                        onOpenAppDetail(target.slug)
                                                    },
                                                    onAll = { onOpenDiscover("", if (isAllCategory) "" else state.activeCategory, "popular", false, "") },
                                                )
                                            }
                                        }
                                    }
                                    if (dotCount > 1) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            val activeIdx = heroRowState.firstVisibleItemIndex.coerceIn(0, dotCount - 1)
                                            repeat(dotCount) { dotIdx ->
                                                val isCur = dotIdx == activeIdx
                                                Box(
                                                    modifier = Modifier
                                                        .height(4.dp)
                                                        .width(if (isCur) 16.dp else 4.dp)
                                                        .clip(RoundedCornerShape(999.dp))
                                                        .background(if (isCur) p.gold else p.ink3.copy(alpha = 0.35f)),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 5.0 场景精选快捷入口（仅推荐首页展示，切换具体分类后保持专注干净）
                        if (isAllCategory) item {
                            data class SceneEntry(
                                val title: String,
                                val sub: String,
                                val icon: androidx.compose.ui.graphics.vector.ImageVector,
                                val accent: Color,
                                val action: () -> Unit,
                            )
                            val scenes = listOf(
                                SceneEntry(HeikaLocale.t("AI 效率"), HeikaLocale.t("智能体与工作流"), HeikaIcons.Sparkles, Color(0xFFD4AF37)) { onOpenDiscover("", "", "featured", false, "") },
                                SceneEntry(HeikaLocale.t("开源必备"), HeikaLocale.t("透明可审计"), HeikaIcons.List, Color(0xFF34D399)) { onOpenDiscover("", "", "latest", true, "") },
                                SceneEntry(HeikaLocale.t("即开即用"), HeikaLocale.t("免装网页应用"), HeikaIcons.Discovery, Color(0xFF38BDF8)) { onOpenDiscover("", "", "latest", false, "web_app") },
                                SceneEntry(HeikaLocale.t("人气热榜"), HeikaLocale.t("口碑精选排行"), HeikaIcons.StarFilled, Color(0xFFFB923C)) { onOpenDiscover("", "", "popular", false, "") },
                            )
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                scenes.chunked(2).forEach { pair ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        pair.forEach { sc ->
                                            val sceneGlow = Brush.linearGradient(
                                                listOf(
                                                    p.surface,
                                                    if (p.dark) sc.accent.copy(alpha = 0.10f) else sc.accent.copy(alpha = 0.08f),
                                                ),
                                            )
                                            Surface(
                                                modifier = Modifier.weight(1f).clickable(onClick = sc.action),
                                                shape = RoundedCornerShape(14.dp),
                                                color = p.surface,
                                                border = BorderStroke(0.6.dp, p.line),
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .background(sceneGlow),
                                                ) {
                                                    Icon(
                                                        imageVector = sc.icon,
                                                        contentDescription = null,
                                                        tint = sc.accent.copy(alpha = if (p.dark) 0.13f else 0.12f),
                                                        modifier = Modifier
                                                            .align(Alignment.BottomEnd)
                                                            .size(46.dp)
                                                            .padding(end = 2.dp)
                                                            .rotate(-12f),
                                                    )
                                                    Column(
                                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 11.dp),
                                                        verticalArrangement = Arrangement.spacedBy(4.dp),
                                                    ) {
                                                        Row(
                                                            verticalAlignment = Alignment.CenterVertically,
                                                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                                                        ) {
                                                            Box(
                                                                modifier = Modifier
                                                                    .size(22.dp)
                                                                    .clip(RoundedCornerShape(7.dp))
                                                                    .background(sc.accent.copy(alpha = if (p.dark) 0.16f else 0.14f))
                                                                    .border(0.6.dp, sc.accent.copy(alpha = 0.28f), RoundedCornerShape(7.dp)),
                                                                contentAlignment = Alignment.Center,
                                                            ) {
                                                                Icon(sc.icon, contentDescription = null, tint = sc.accent, modifier = Modifier.size(12.dp))
                                                            }
                                                            Text(sc.title, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                                        }
                                                        Text(sc.sub, color = p.ink3, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 5.1 高密度纯图标矩阵
                        if (iconGridItems.isNotEmpty()) {
                            item {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text(HeikaLocale.t("常用应用"), color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                        Text(HeikaLocale.t("全部应用 →"), color = p.ink3, fontSize = 12.sp, modifier = Modifier.clickable { onOpenDiscover("", "", "latest", false, "") })
                                    }
                                    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                                        iconGridItems.chunked(4).forEach { rowItems ->
                                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                                rowItems.forEach { app ->
                                                    Column(
                                                        modifier = Modifier
                                                            .width(68.dp)
                                                            .clickable {
                                                                HeikaSharedSourceTracker.selectApp(app.slug, "apps-common")
                                                                HeikaSharedSourceTracker.putAppPreview(
                                                                    HeikaAppPreview(app.slug, app.name, app.tagline, app.iconUrl, app.developer?.name ?: HeikaLocale.t("独立开发者"), app.openSource),
                                                                )
                                                                onOpenAppDetail(app.slug)
                                                            },
                                                        horizontalAlignment = Alignment.CenterHorizontally,
                                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                                    ) {
                                                        Box(
                                                            Modifier.heikaSharedAppIcon(
                                                                sharedTransitionScope = sharedTransitionScope,
                                                                animatedVisibilityScope = animatedVisibilityScope,
                                                                slug = app.slug,
                                                                isDetail = false,
                                                                enabled = sharedElementsEnabled,
                                                                sourceCornerRadius = 10.dp,
                                                                targetCornerRadius = 16.dp,
                                                                sourceTag = "apps-common",
                                                            ),
                                                        ) {
                                                            AppSquircleIcon(app.iconUrl, app.name, size = 52.dp, cornerRadius = 10.dp)
                                                        }
                                                        Text(
                                                            app.name,
                                                            modifier = Modifier.heikaSharedAppText(
                                                                sharedTransitionScope = sharedTransitionScope,
                                                                animatedVisibilityScope = animatedVisibilityScope,
                                                                slug = app.slug,
                                                                part = "title",
                                                                isDetail = false,
                                                                enabled = sharedElementsEnabled,
                                                                sourceTag = "apps-common",
                                                            ),
                                                            color = p.ink,
                                                            fontSize = 12.sp,
                                                            maxLines = 1,
                                                            overflow = TextOverflow.Ellipsis,
                                                            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                                                        )
                                                    }
                                                }
                                                repeat(4 - rowItems.size) { Spacer(Modifier.width(68.dp)) }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        if (storiesAfterCommon.isNotEmpty()) {
                            items(storiesAfterCommon, key = { "story-common-${it.key}" }) { st ->
                                AppEditorialStoryCardBlock(
                                    story = st,
                                    onClick = {
                                        viewModel.trackStoryClick(st.key)
                                        onOpenStory(st.key, if (isAllCategory) "" else state.activeCategory)
                                    },
                                )
                            }
                        }

                        // 6. 热门排行（1:1 对标截图 3，含序号）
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
                                        Text(trendingSection.title.ifBlank { HeikaLocale.t("热门排行") }, color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                        Surface(
                                            shape = RoundedCornerShape(999.dp),
                                            color = p.surface2,
                                            border = BorderStroke(0.6.dp, p.lineStrong),
                                            modifier = Modifier.clickable { onOpenDiscover("", "", "popular", false, "") },
                                        ) {
                                            Text(
                                                text = HeikaLocale.t("完整榜单 →"),
                                                color = p.ink2,
                                                fontSize = 11.sp,
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                            )
                                        }
                                    }
                                    Column {
                                        trendingSection.items.take(5).forEachIndexed { idx, item ->
                                            if (idx > 0) HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                            TrendingAppRow(
                                                rank = idx + 1,
                                                app = item,
                                                acquired = item.slug in state.acquiredSlugs,
                                                sharedTransitionScope = sharedTransitionScope,
                                                animatedVisibilityScope = animatedVisibilityScope,
                                                sharedElementsEnabled = sharedElementsEnabled,
                                                onClick = {
                                                    HeikaSharedSourceTracker.selectApp(item.slug, "apps-trending")
                                                    HeikaSharedSourceTracker.putAppPreview(
                                                        HeikaAppPreview(item.slug, item.name, item.tagline, item.iconUrl, item.developer?.name ?: HeikaLocale.t("独立开发者"), item.openSource),
                                                    )
                                                    onOpenAppDetail(item.slug)
                                                },
                                                onQuickClick = {
                                                    viewModel.quickAcquireHint(item)
                                                    HeikaSharedSourceTracker.selectApp(item.slug, "apps-trending")
                                                    HeikaSharedSourceTracker.putAppPreview(
                                                        HeikaAppPreview(item.slug, item.name, item.tagline, item.iconUrl, item.developer?.name ?: HeikaLocale.t("独立开发者"), item.openSource),
                                                    )
                                                    onOpenAppDetail(item.slug)
                                                },
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        if (storiesAfterTrending.isNotEmpty()) {
                            items(storiesAfterTrending, key = { "story-trending-${it.key}" }) { st ->
                                AppEditorialStoryCardBlock(
                                    story = st,
                                    onClick = {
                                        viewModel.trackStoryClick(st.key)
                                        onOpenStory(st.key, if (isAllCategory) "" else state.activeCategory)
                                    },
                                )
                            }
                        }

                        // 7. 其余推荐分区（中间克制插入原生推广应用卡，带「推广」标识）
                        if (state.nativeAds.isNotEmpty()) {
                            item(key = "apps-native-ad-0") {
                                Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)) {
                                    com.heika.nativeapp.ui.HeikaAdCard(
                                        ad = state.nativeAds.first(),
                                        variant = "app-card",
                                        onClick = { url ->
                                            val slug = url.substringAfter("/apps/", "").substringBefore('?').trim('/')
                                            if (slug.isNotBlank()) onOpenAppDetail(slug)
                                        },
                                    )
                                }
                            }
                        }
                        items(otherSections, key = { it.key }) { sec ->
                            AppHomeSectionBlock(
                                section = sec,
                                acquiredSlugs = state.acquiredSlugs,
                                sharedTransitionScope = sharedTransitionScope,
                                animatedVisibilityScope = animatedVisibilityScope,
                                sharedElementsEnabled = sharedElementsEnabled,
                                onOpenApp = onOpenAppDetail,
                                onOpenMore = {
                                    val openSrc = sec.key == "open_source"
                                    val ch = if (sec.key == "instant_web") "web_app" else ""
                                    onOpenDiscover("", "", "latest", openSrc, ch)
                                },
                            )
                        }
                        if (storiesAfterLatest.isNotEmpty()) {
                            items(storiesAfterLatest, key = { "story-latest-${it.key}" }) { st ->
                                AppEditorialStoryCardBlock(
                                    story = st,
                                    onClick = {
                                        viewModel.trackStoryClick(st.key)
                                        onOpenStory(st.key, if (isAllCategory) "" else state.activeCategory)
                                    },
                                )
                            }
                        }
                    }
                }
            }
            }
        }

        com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop(
            hazeState = hazeState,
            visible = homeScrolled,
            baseColor = p.bg,
            height = statusBarTop + 76.dp,
            modifier = Modifier.align(Alignment.TopCenter).zIndex(1f),
        )
        AppsShellHeader(
            hazeState = hazeState,
            showSearchButton = true,
            onSearch = onOpenSearch,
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
                onToggleApp = { cid, slug -> viewModel.toggleCollectionApp(cid, slug) },
                onDelete = { viewModel.deleteCollection(it) },
                onOpenDiscover = { onOpenDiscover("", "", "latest", false, "") },
            )
        }
    }
}


@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun FeatureEditorialCard(
    app: HeikaAppItem,
    acquired: Boolean,
    width: androidx.compose.ui.unit.Dp,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    onOpen: () -> Unit,
    onCta: () -> Unit,
) {
    val p = rememberAppsPalette()
    val cardBg = if (p.dark) {
        Brush.linearGradient(listOf(Color(0xFF2A2313), Color(0xFF141416), Color(0xFF0C0C0E)))
    } else {
        Brush.linearGradient(listOf(Color(0xFFFBF6EA), Color(0xFFF5EFE0), Color(0xFFEDE4CE)))
    }
    val cardBorder = if (p.dark) Color.White.copy(alpha = 0.10f) else p.goldLine.copy(alpha = 0.45f)
    val badgeBg = if (p.dark) Color(0x55000000) else p.gold.copy(alpha = 0.14f)
    val badgeInk = if (p.dark) Color(0xFFE8D9A8) else p.gold
    val titleInk = if (p.dark) Color.White else p.ink
    val subInk = if (p.dark) Color(0xB3FFFFFF) else p.ink2
    val mutedInk = if (p.dark) Color(0x85FFFFFF) else p.ink3
    Box(
        modifier = Modifier
            .width(width)
            .height(252.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(cardBg)
            .border(0.8.dp, cardBorder, RoundedCornerShape(16.dp))
            .clickable(onClick = onOpen),
    ) {
        // 复刻并升级网页端大 Logo 水印置入：右上角微倾大图标 + 柔和氛围，填补视觉重心不遮挡左侧文字
        Box(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(top = 12.dp, end = 12.dp)
                .rotate(-10f)
                .alpha(if (p.dark) 0.28f else 0.22f),
        ) {
            AppSquircleIcon(app.iconUrl, app.name, size = 112.dp, cornerRadius = 26.dp)
        }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(16.dp),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Row(
                    Modifier.clip(RoundedCornerShape(999.dp)).background(badgeBg).padding(horizontal = 8.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(HeikaIcons.Discovery, null, Modifier.size(11.dp), tint = badgeInk)
                    Text(HeikaLocale.t("编辑精选"), color = badgeInk, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
                }
            Text("01", color = mutedInk, fontSize = 11.sp)
        }
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                app.name,
                modifier = Modifier.heikaSharedAppText(
                    sharedTransitionScope = sharedTransitionScope,
                    animatedVisibilityScope = animatedVisibilityScope,
                    slug = app.slug,
                    part = "title",
                    isDetail = false,
                    enabled = sharedElementsEnabled,
                    sourceTag = "apps-hero",
                ),
                color = titleInk,
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                app.tagline.ifBlank { HeikaLocale.t("黑卡编辑部本周精选的独立精品应用。") },
                modifier = Modifier.heikaSharedAppText(
                    sharedTransitionScope = sharedTransitionScope,
                    animatedVisibilityScope = animatedVisibilityScope,
                    slug = app.slug,
                    part = "tagline",
                    isDetail = false,
                    enabled = sharedElementsEnabled,
                    sourceTag = "apps-hero",
                ),
                color = subInk,
                fontSize = 12.5.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(
                    Modifier.heikaSharedAppIcon(
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = animatedVisibilityScope,
                        slug = app.slug,
                        isDetail = false,
                        enabled = sharedElementsEnabled,
                        sourceCornerRadius = 10.dp,
                        targetCornerRadius = 16.dp,
                        sourceTag = "apps-hero",
                    ),
                ) {
                    AppSquircleIcon(app.iconUrl, app.name, size = 40.dp, cornerRadius = 10.dp)
                }
                Column(Modifier.weight(1f)) {
                    Text(app.developer?.name ?: HeikaLocale.t("独立开发者"), color = titleInk, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(app.tagline.ifBlank { HeikaLocale.t("本周精选") }, color = mutedInk, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            Box(
                modifier = Modifier
                    .height(32.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(p.gold)
                    .clickable(onClick = onCta)
                    .padding(horizontal = 14.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(if (acquired) HeikaLocale.t("打开") else if (app.priceCoins > 0) HeikaLocale.t("${app.priceCoins} 币") else HeikaLocale.t("获取"), color = p.primaryInk, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
        }
        }
    }
}

@Composable
private fun FeatureCollectionCard(
    apps: List<HeikaAppItem>,
    width: androidx.compose.ui.unit.Dp,
    onOpen: () -> Unit,
    onBrowse: () -> Unit,
) {
    val p = rememberAppsPalette()
    val cardBg = if (p.dark) {
        Brush.linearGradient(listOf(Color(0xFF1C1D24), Color(0xFF131418), Color(0xFF0B0B0D)))
    } else {
        Brush.linearGradient(listOf(Color(0xFFF6F7FB), Color(0xFFEEF1F7), Color(0xFFE5EAF3)))
    }
    val cardBorder = if (p.dark) Color.White.copy(alpha = 0.10f) else p.lineStrong
    val badgeBg = if (p.dark) Color(0x55000000) else Color.Black.copy(alpha = 0.06f)
    val badgeInk = if (p.dark) Color(0xFFE4E4E7) else p.ink2
    val titleInk = if (p.dark) Color.White else p.ink
    val subInk = if (p.dark) Color(0xB3FFFFFF) else p.ink2
    val mutedInk = if (p.dark) Color(0x85FFFFFF) else p.ink3
    val ctaBg = if (p.dark) Color.White else p.primaryBg
    val ctaInk = if (p.dark) Color.Black else p.primaryInk
    Column(
        modifier = Modifier
            .width(width)
            .height(252.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(cardBg)
            .border(0.8.dp, cardBorder, RoundedCornerShape(16.dp))
            .clickable(onClick = onOpen)
            .padding(16.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(Modifier.clip(RoundedCornerShape(999.dp)).background(badgeBg).padding(horizontal = 8.dp, vertical = 4.dp)) {
            Text(HeikaLocale.t("专题合集 · ${apps.size} 款"), color = badgeInk, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
        }
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(HeikaLocale.t("效率与创作\n黑卡精选组合"), color = titleInk, fontSize = 22.sp, fontWeight = FontWeight.Bold, lineHeight = 26.sp)
            Text(apps.joinToString(" · ") { it.name }, color = subInk, fontSize = 12.5.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Row {
                    apps.take(3).forEachIndexed { idx, a ->
                        Box(Modifier.padding(start = if (idx == 0) 0.dp else 0.dp)) {
                            AppSquircleIcon(a.iconUrl, a.name, size = 32.dp, cornerRadius = 9.dp)
                        }
                    }
                }
                Column(Modifier.weight(1f)) {
                    Text(HeikaLocale.t("查看专题"), color = titleInk, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Text(HeikaLocale.t("共 ${apps.size} 款应用"), color = mutedInk, fontSize = 11.sp)
                }
            }
            Box(
                modifier = Modifier
                    .height(32.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(ctaBg)
                    .clickable(onClick = onBrowse)
                    .padding(horizontal = 14.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(HeikaLocale.t("浏览专题"), color = ctaInk, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
private fun FeatureRankingCard(
    apps: List<HeikaAppItem>,
    width: androidx.compose.ui.unit.Dp,
    onOpen: () -> Unit,
    onAll: () -> Unit,
) {
    val p = rememberAppsPalette()
    val cardBg = if (p.dark) {
        Brush.linearGradient(listOf(Color(0xFF17181C), Color(0xFF101113), Color(0xFF09090B)))
    } else {
        Brush.linearGradient(listOf(Color(0xFFFAF9F5), Color(0xFFF3F0E9), Color(0xFFEBE7DC)))
    }
    val cardBorder = if (p.dark) Color.White.copy(alpha = 0.10f) else p.lineStrong
    val labelInk = if (p.dark) Color(0xFFE4E4E7) else p.ink2
    val titleInk = if (p.dark) Color.White else p.ink
    val mutedInk = if (p.dark) Color(0x85FFFFFF) else p.ink3
    Column(
        modifier = Modifier
            .width(width)
            .height(252.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(cardBg)
            .border(0.8.dp, cardBorder, RoundedCornerShape(16.dp))
            .clickable(onClick = onOpen)
            .padding(16.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text(HeikaLocale.t("本周榜单"), color = labelInk, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
            Text("TOP ${apps.size}", color = p.ink3, fontSize = 11.sp)
        }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(HeikaLocale.t("黑卡人气榜"), color = titleInk, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                apps.forEachIndexed { idx, a ->
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("${idx + 1}", color = p.gold, fontSize = 11.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(14.dp))
                        AppSquircleIcon(a.iconUrl, a.name, size = 24.dp, cornerRadius = 7.dp)
                        Text(a.name, color = labelInk, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            Column(Modifier.weight(1f)) {
                Text(HeikaLocale.t("完整榜单"), color = titleInk, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Text(HeikaLocale.t("按获取量与评分实时更新"), color = mutedInk, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Box(
                modifier = Modifier
                    .height(32.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(p.gold)
                    .clickable(onClick = onAll)
                    .padding(horizontal = 14.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(HeikaLocale.t("查看榜单"), color = p.primaryInk, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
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
                    text = HeikaLocale.t("✦ 精选应用 · ${app.category?.name ?: "效率工具"}"),
                    color = p.gold,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                if (app.openSource) AppTier3Badge(HeikaLocale.t("开源"), accent = p.jade)
                if (hasWeb) AppTier3Badge(HeikaLocale.t("Web 即用"))
            }

            val heroCover = app.coverUrl?.takeIf { it.isNotBlank() && !isAppVideoUrl(it) }
                ?: app.screenshots.firstOrNull { it.isNotBlank() && !isAppVideoUrl(it) }
            if (!heroCover.isNullOrBlank()) {
                val ctx = androidx.compose.ui.platform.LocalContext.current
                val heroReq = remember(heroCover, ctx) {
                    coil3.request.ImageRequest.Builder(ctx)
                        .data(heroCover)
                        .crossfade(220)
                        .build()
                }
                coil3.compose.AsyncImage(
                    model = heroReq,
                    imageLoader = LocalHeikaImageLoader.current,
                    contentDescription = app.name,
                    contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(156.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(p.surface2),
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
                            Icon(HeikaIcons.Check, contentDescription = HeikaLocale.t("认证开发者"), tint = p.gold, modifier = Modifier.size(14.dp))
                        }
                    }
                    val ratingLabel = if (app.ratingCount > 0) String.format("%.1f", app.rating) else "5.0"
                    Text(
                        text = HeikaLocale.t("${app.developer?.name ?: "独立开发者"} · ★ $ratingLabel · ${app.acquisitions} 获取"),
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
                            text = if (acquired || hasWeb) HeikaLocale.t("打开应用") else HeikaLocale.t("立即获取"),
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
                        Text(HeikaLocale.t("查看详情"), color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun TrendingAppRow(
    rank: Int,
    app: HeikaAppItem,
    acquired: Boolean,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    onClick: () -> Unit,
    onQuickClick: () -> Unit = onClick,
) {
    val p = rememberAppsPalette()
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(64.dp)
            .clickable(onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            text = rank.toString(),
            color = if (rank <= 3) p.gold else p.ink3,
            fontSize = 13.5.sp,
            fontWeight = FontWeight.Bold,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            modifier = Modifier.width(18.dp),
        )
        Box(
            Modifier.heikaSharedAppIcon(
                sharedTransitionScope = sharedTransitionScope,
                animatedVisibilityScope = animatedVisibilityScope,
                slug = app.slug,
                isDetail = false,
                enabled = sharedElementsEnabled,
                sourceCornerRadius = 10.dp,
                targetCornerRadius = 16.dp,
                sourceTag = "apps-trending",
            ),
        ) {
            AppSquircleIcon(app.iconUrl, app.name, size = 44.dp, cornerRadius = 10.dp)
        }
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                app.name,
                modifier = Modifier.heikaSharedAppText(
                    sharedTransitionScope = sharedTransitionScope,
                    animatedVisibilityScope = animatedVisibilityScope,
                    slug = app.slug,
                    part = "title",
                    isDetail = false,
                    enabled = sharedElementsEnabled,
                    sourceTag = "apps-trending",
                ),
                color = p.ink,
                fontSize = 14.5.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            val ratingLabel = if (app.ratingCount > 0) String.format("%.1f", app.rating) + HeikaLocale.t("分") else null
            val meta = buildList {
                if (app.openSource) add(HeikaLocale.t("开源"))
                ratingLabel?.let(::add)
                add(HeikaLocale.t("${app.acquisitions} 获取"))
            }.joinToString(" · ")
            Text(meta, color = p.ink3, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Box(
            modifier = Modifier
                .height(28.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(if (acquired) p.surface3 else p.gold)
                .clickable(onClick = onQuickClick)
                .padding(horizontal = 11.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = if (acquired) HeikaLocale.t("打开") else if (app.priceCoins > 0) HeikaLocale.t("${app.priceCoins} 币") else "获取",
                color = if (acquired) p.gold else p.primaryInk,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun AppHomeSectionBlock(
    section: AppSection,
    acquiredSlugs: Set<String>,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    onOpenApp: (String) -> Unit,
    onOpenMore: () -> Unit,
) {
    val p = rememberAppsPalette()
    val sectionTag = "apps-sec-${section.key}"
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(section.title, color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            Text(
                text = HeikaLocale.t("更多 →"),
                color = p.ink3,
                fontSize = 12.sp,
                modifier = Modifier.clickable(onClick = onOpenMore),
            )
        }
        section.items.forEachIndexed { idx, app ->
            if (idx > 0) HorizontalDivider(color = p.line, thickness = 0.5.dp)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(64.dp)
                    .clickable {
                        HeikaSharedSourceTracker.selectApp(app.slug, sectionTag)
                        HeikaSharedSourceTracker.putAppPreview(
                            HeikaAppPreview(app.slug, app.name, app.tagline, app.iconUrl, app.developer?.name ?: HeikaLocale.t("独立开发者"), app.openSource),
                        )
                        onOpenApp(app.slug)
                    },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    Modifier.heikaSharedAppIcon(
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = animatedVisibilityScope,
                        slug = app.slug,
                        isDetail = false,
                        enabled = sharedElementsEnabled,
                        sourceCornerRadius = 10.dp,
                        targetCornerRadius = 16.dp,
                        sourceTag = sectionTag,
                    ),
                ) {
                    AppSquircleIcon(app.iconUrl, app.name, size = 44.dp, cornerRadius = 10.dp)
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Text(
                            app.name,
                            modifier = Modifier.heikaSharedAppText(
                                sharedTransitionScope = sharedTransitionScope,
                                animatedVisibilityScope = animatedVisibilityScope,
                                slug = app.slug,
                                part = "title",
                                isDetail = false,
                                enabled = sharedElementsEnabled,
                                sourceTag = sectionTag,
                            ),
                            color = p.ink,
                            fontSize = 14.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (app.openSource) AppTier3Badge(HeikaLocale.t("开源"))
                    }
                    val ratingLabel = if (app.ratingCount > 0) " · " + String.format("%.1f", app.rating) + HeikaLocale.t("分") else ""
                    Text(
                        text = HeikaLocale.t("${app.category?.name ?: app.developer?.name ?: "独立应用"}$ratingLabel"),
                        color = p.ink3,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Box(
                    modifier = Modifier
                        .height(28.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(if (app.slug in acquiredSlugs) p.surface3 else p.gold)
                        .padding(horizontal = 11.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = if (app.slug in acquiredSlugs) HeikaLocale.t("打开") else if (app.priceCoins > 0) "${app.priceCoins} 币" else "获取",
                        color = if (app.slug in acquiredSlugs) p.gold else p.primaryInk,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

@Composable
private fun AppEditorialStoryCardBlock(
    story: AppStoryCard,
    onClick: () -> Unit,
) {
    val p = rememberAppsPalette()
    val shape = RoundedCornerShape(18.dp)
    // 与「本周精选」图三一致的克制深色平滑渐变底 + 右上角微倾圆角图标水印，主体内容保持不变。
    val accentHint = remember(story.accent) {
        runCatching { Color(android.graphics.Color.parseColor(story.accent)) }.getOrDefault(Color(0xFF8E96A4))
    }
    val topGlow = remember(accentHint, p.dark) {
        if (p.dark) {
            Color(
                red = 0.08f + accentHint.red * 0.09f,
                green = 0.08f + accentHint.green * 0.09f,
                blue = 0.09f + accentHint.blue * 0.09f,
            )
        } else {
            Color(0xFFF7F4EC)
        }
    }
    val cardBg = if (p.dark) {
        Brush.linearGradient(listOf(topGlow, Color(0xFF141416), Color(0xFF0C0C0E)))
    } else {
        Brush.linearGradient(listOf(topGlow, Color(0xFFF2EFE8), Color(0xFFEAE5D9)))
    }
    val cardBorder = if (p.dark) Color.White.copy(alpha = 0.10f) else p.lineStrong
    val watermarkApp = story.previewApps.firstOrNull { !it.iconUrl.isNullOrBlank() } ?: story.previewApps.firstOrNull()
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .clip(shape)
            .background(cardBg)
            .border(0.8.dp, cardBorder, shape)
            .clickable(onClick = onClick),
    ) {
        if (watermarkApp != null) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(top = 12.dp, end = 12.dp)
                    .rotate(-10f)
                    .alpha(if (p.dark) 0.22f else 0.18f),
            ) {
                AppSquircleIcon(watermarkApp.iconUrl, watermarkApp.name, size = 112.dp, cornerRadius = 26.dp)
            }
        }
        Column(
            modifier = Modifier.fillMaxWidth().padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = story.kicker,
                    color = Color(0xFFF4F4F5).copy(alpha = 0.62f),
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = 0.8.sp,
                )
                Text(
                    text = HeikaLocale.t("${story.itemCount} 款"),
                    color = Color(0xFFF4F4F5).copy(alpha = 0.48f),
                    fontSize = 11.5.sp,
                )
            }
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    story.title,
                    color = Color(0xFFF8F8F9),
                    fontSize = 20.sp,
                    lineHeight = 26.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (story.subtitle.isNotBlank()) {
                    Text(
                        story.subtitle,
                        color = Color(0xFFF4F4F5).copy(alpha = 0.66f),
                        fontSize = 12.5.sp,
                        lineHeight = 18.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            // iOS Today 风格内嵌应用预览列表（真实高清圆角图标 + 应用名 + 箭头）
            if (story.previewApps.isNotEmpty()) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(Color.White.copy(alpha = 0.055f))
                        .border(0.6.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(14.dp))
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    story.previewApps.take(3).forEachIndexed { idx, pa ->
                        if (idx > 0) HorizontalDivider(color = Color.White.copy(alpha = 0.07f), thickness = 0.5.dp)
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            AppSquircleIcon(pa.iconUrl, pa.name, size = 36.dp, cornerRadius = 9.dp)
                            Text(
                                text = pa.name,
                                color = Color(0xFFF4F4F5).copy(alpha = 0.92f),
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Icon(
                                HeikaIcons.Forward,
                                contentDescription = null,
                                tint = Color.White.copy(alpha = 0.34f),
                                modifier = Modifier.size(14.dp),
                            )
                        }
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = story.previewApps.take(2).joinToString(" · ") { it.name } + if (story.itemCount > 2) " 等 ${story.itemCount} 款" else "",
                    color = Color.White.copy(alpha = 0.54f),
                    fontSize = 11.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color.White.copy(alpha = 0.10f))
                        .border(0.6.dp, Color.White.copy(alpha = 0.16f), RoundedCornerShape(999.dp))
                        .padding(horizontal = 12.dp, vertical = 5.dp),
                ) {
                    Text(HeikaLocale.t("查看专题 →"), color = Color(0xFFF4F4F5), fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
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


@Composable
internal fun AppsHomeSkeleton(p: AppsPalette) {
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        repeat(2) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                repeat(2) {
                    Column(
                        Modifier.weight(1f).height(172.dp).clip(RoundedCornerShape(16.dp)).background(p.surface)
                            .padding(14.dp),
                        verticalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Box(Modifier.size(40.dp).clip(RoundedCornerShape(10.dp)).background(p.surface2))
                        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                            Box(Modifier.fillMaxWidth(0.62f).height(11.dp).clip(RoundedCornerShape(5.dp)).background(p.surface2))
                            Box(Modifier.fillMaxWidth(0.9f).height(9.dp).clip(RoundedCornerShape(5.dp)).background(p.surface2.copy(alpha = .7f)))
                        }
                    }
                }
            }
        }
    }
}
