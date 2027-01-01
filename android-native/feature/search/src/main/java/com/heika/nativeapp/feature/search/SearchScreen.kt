@file:OptIn(androidx.compose.animation.ExperimentalSharedTransitionApi::class)

package com.heika.nativeapp.feature.search

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.statusBarsPadding
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.heikaElasticPress
import com.heika.nativeapp.ui.heikaSharedAppIcon
import com.heika.nativeapp.ui.heikaSharedAppText
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridItemSpan
import androidx.compose.foundation.lazy.staggeredgrid.items
import androidx.compose.foundation.lazy.staggeredgrid.rememberLazyStaggeredGridState
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.HeikaDirectHit
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.HeikaRankItem
import com.heika.nativeapp.data.HeikaSearchIntentItem
import com.heika.nativeapp.data.HeikaSeriesCard
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.statusBars
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.zIndex
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop
import com.heika.nativeapp.ui.LiquidGlassTier
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import com.heika.nativeapp.feature.discovery.FeedCard
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.heikaSmallCoverRequest
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaGlassHeaderAction
import com.heika.nativeapp.ui.HeikaPulsePage
import com.heika.nativeapp.ui.HeikaPulseDot
import com.heika.nativeapp.ui.HeikaPulseRow
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.heika.nativeapp.ui.HeikaRadii
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.foundation.border
import androidx.compose.ui.graphics.Color
import com.heika.nativeapp.ui.LocalHeikaDark
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.HorizontalDivider

private val searchKinds = listOf("all" to HeikaLocale.t("综合"), "apps" to HeikaLocale.t("应用"), "content" to HeikaLocale.t("精选"), "videos" to HeikaLocale.t("视频"), "ai" to "AI", "series" to HeikaLocale.t("合集"), "people" to HeikaLocale.t("用户"), "topics" to HeikaLocale.t("话题"))
private val searchSorts = listOf(
    "relevance" to HeikaLocale.t("相关度"), "hot" to HeikaLocale.t("热度"), "latest" to HeikaLocale.t("最新"), "bookmarks" to HeikaLocale.t("最多收藏"), "likes" to HeikaLocale.t("最多点赞"),
)

@Composable
fun SearchScreen(
    onBack: () -> Unit,
    onPost: (HeikaPost) -> Unit,
    onPostById: (String) -> Unit = {},
    onProfile: (String) -> Unit,
    onSeries: (String) -> Unit,
    onOpenApps: () -> Unit = {},
    onOpenAppDetail: (String) -> Unit = {},
    onOpenGithubDetail: (owner: String, repo: String) -> Unit = { _, _ -> },
    onOpenTopic: (String) -> Unit = {},
    onOpenTopicsHub: () -> Unit = {},
    onOpenVideoFeed: (String) -> Unit = {},
    onOpenSettingsSection: (String) -> Unit = {},
    sharedTransitionScope: androidx.compose.animation.SharedTransitionScope? = null,
    animatedVisibilityScope: androidx.compose.animation.AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    viewModel: SearchViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val dark = LocalHeikaDark.current
    val onBg = MaterialTheme.colorScheme.onBackground
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    var gridMode by rememberSaveable { mutableStateOf(false) }
    val searchHaze = rememberHazeState()
    val statusBarTop = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
    val topBarHeight = 56.dp
    val topChromePadding = statusBarTop + topBarHeight + 4.dp
    val isTypingMode = state.submittedQuery.isBlank() && state.query.isNotBlank()

    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        // 底层可滚动内容区挂载 hazeSource：内容滚入顶栏与液态玻璃控件下方时产生真实模糊折射
        Column(
            Modifier
                .fillMaxSize()
                .hazeSource(searchHaze)
                .padding(top = topChromePadding),
        ) {
            if (state.submittedQuery.isNotBlank()) {
                // 长条液态玻璃范围分段选择器（含视频域，严格接入实时模糊）
                HeikaLiquidGlassBox(
                    hazeState = searchHaze,
                    tier = LiquidGlassTier.Navigation,
                    shape = RoundedCornerShape(999.dp),
                    contentPadding = PaddingValues(3.dp),
                    shadowElevation = 0.dp,
                    clipContent = false,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 2.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        searchKinds.forEach { (key, label) ->
                            val count = when (key) {
                                "all" -> state.counts["all"]
                                "content" -> state.counts["featured"]
                                "videos" -> state.counts["videos"]
                                "ai" -> state.counts["ai"]
                                "series" -> state.counts["series"]
                                "people" -> state.counts["people"]
                                "topics" -> state.counts["topics"]
                                "apps" -> state.counts["apps"]
                                else -> null
                            }
                            val selected = state.kind == key
                            val segInteraction = remember(key) { MutableInteractionSource() }
                            val segPressed by segInteraction.collectIsPressedAsState()
                            val pillBg by animateColorAsState(
                                if (selected) (if (dark) Color.White else Color(0xFF1C1C1E)) else Color.Transparent,
                                spring(stiffness = Spring.StiffnessMediumLow),
                                label = "search-seg-bg",
                            )
                            val pillFg by animateColorAsState(
                                if (selected) (if (dark) Color.Black else Color.White) else muted,
                                spring(stiffness = Spring.StiffnessMediumLow),
                                label = "search-seg-fg",
                            )
                            Row(
                                modifier = Modifier
                                    .heikaElasticPress(segPressed, inflateOnPress = true, glowShape = RoundedCornerShape(999.dp), inflateAmount = 0.10f)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(pillBg)
                                    .clickable(
                                        interactionSource = segInteraction,
                                        indication = null,
                                    ) {
                                        if (state.kind != key) {
                                            viewModel.setKind(key)
                                            HeikaNoticeBus.showSelection(HeikaLocale.t("搜索范围：$label"))
                                        }
                                    }
                                    .padding(horizontal = 11.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                Text(
                                    label,
                                    color = pillFg,
                                    fontSize = 12.sp,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                    maxLines = 1,
                                )
                                if (count != null && count > 0) {
                                    Text(
                                        if (count > 99) "99+" else "$count",
                                        color = pillFg.copy(alpha = if (selected) 0.72f else 0.55f),
                                        fontSize = 9.5.sp,
                                        maxLines = 1,
                                    )
                                }
                            }
                        }
                    }
                }
            }

        if (state.submittedQuery.isNotBlank() && state.kind !in setOf("people", "topics", "apps")) {
            // 极简次级工具条：左侧紧凑排序 + 右侧列表/方格切换（默认紧凑列表）
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    searchSorts.forEach { (key, label) ->
                        val selected = state.sort == key
                        val sortInteraction = remember(key) { MutableInteractionSource() }
                        val sortPressed by sortInteraction.collectIsPressedAsState()
                        Text(
                            label,
                            Modifier
                                .heikaElasticPress(sortPressed, inflateOnPress = true, glowShape = RoundedCornerShape(999.dp), inflateAmount = 0.10f)
                                .clip(RoundedCornerShape(999.dp))
                                .background(
                                    if (selected) {
                                        if (dark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.08f)
                                    } else {
                                        Color.Transparent
                                    },
                                )
                                .border(
                                    0.6.dp,
                                    if (selected) hairline else Color.Transparent,
                                    RoundedCornerShape(999.dp),
                                )
                                .clickable(
                                    interactionSource = sortInteraction,
                                    indication = null,
                                ) { viewModel.setSort(key) }
                                .padding(horizontal = 9.dp, vertical = 4.dp),
                            color = if (selected) onBg else muted,
                            fontSize = 11.sp,
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                            maxLines = 1,
                        )
                    }
                }
                val listViewInteraction = remember { MutableInteractionSource() }
                val listViewPressed by listViewInteraction.collectIsPressedAsState()
                val gridViewInteraction = remember { MutableInteractionSource() }
                val gridViewPressed by gridViewInteraction.collectIsPressedAsState()
                Row(
                    modifier = Modifier
                        .background(if (dark) Color(0xFF14161B) else Color(0xFFF3F4F6), RoundedCornerShape(9.dp))
                        .border(0.6.dp, hairline, RoundedCornerShape(9.dp))
                        .padding(2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        modifier = Modifier
                            .size(width = 28.dp, height = 24.dp)
                            .heikaElasticPress(listViewPressed, inflateOnPress = true, glowShape = RoundedCornerShape(6.dp), inflateAmount = 0.16f)
                            .clip(RoundedCornerShape(6.dp))
                            .background(if (!gridMode) (if (dark) Color.White else Color(0xFF1C1C1E)) else Color.Transparent)
                            .clickable(interactionSource = listViewInteraction, indication = null) { gridMode = false },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            HeikaIcons.List,
                            contentDescription = HeikaLocale.t("列表视图"),
                            tint = if (!gridMode) (if (dark) Color.Black else Color.White) else muted,
                            modifier = Modifier.size(14.dp),
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(width = 28.dp, height = 24.dp)
                            .heikaElasticPress(gridViewPressed, inflateOnPress = true, glowShape = RoundedCornerShape(6.dp), inflateAmount = 0.16f)
                            .clip(RoundedCornerShape(6.dp))
                            .background(if (gridMode) (if (dark) Color.White else Color(0xFF1C1C1E)) else Color.Transparent)
                            .clickable(interactionSource = gridViewInteraction, indication = null) { gridMode = true },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            HeikaIcons.Blocks,
                            contentDescription = HeikaLocale.t("方格视图"),
                            tint = if (gridMode) (if (dark) Color.Black else Color.White) else muted,
                            modifier = Modifier.size(14.dp),
                        )
                    }
                }
            }
        }

        state.error?.let { error ->
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(error, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
                TextButton(onClick = viewModel::search) { Icon(HeikaIcons.Retry, null, Modifier.size(16.dp)); Text(HeikaLocale.t("重试")) }
            }
        }

        if (isTypingMode) {
            SearchInstantPanel(
                state = state,
                dark = dark,
                onSubmitTerm = { term ->
                    focusManager.clearFocus()
                    keyboard?.hide()
                    viewModel.submitRecentSearch(term)
                },
                onFillTerm = { term -> viewModel.setQuery(term) },
                onIntent = { intent ->
                    focusManager.clearFocus()
                    keyboard?.hide()
                    when (intent.type) {
                        "user_code" -> onProfile(intent.value)
                        "topic" -> onOpenTopic(intent.value)
                        "setting" -> intent.section?.let(onOpenSettingsSection)
                        else -> viewModel.submitRecentSearch(intent.value)
                    }
                },
                onDirectHit = { hit ->
                    focusManager.clearFocus()
                    keyboard?.hide()
                    when (hit.type) {
                        "app" -> {
                            val slug = hit.slug ?: hit.id
                            if (slug.isNotBlank()) onOpenAppDetail(slug)
                        }
                        "video" -> onOpenVideoFeed(hit.id)
                        "series" -> onSeries(hit.id)
                        "people" -> onProfile(hit.id)
                        "topic" -> onOpenTopic(hit.label)
                        else -> onPostById(hit.id)
                    }
                },
            )
        } else if (state.submittedQuery.isBlank()) {
            SearchLanding(
                state = state,
                onTopic = { name -> onOpenTopic(name) },
                onRecent = viewModel::submitRecentSearch,
                onOpenTopicsHub = onOpenTopicsHub,
                onDeleteRecent = viewModel::deleteRecentSearch,
                onClearRecent = viewModel::clearRecentSearches,
                onRetryTopics = viewModel::loadHotTopics,
                onPostById = onPostById,
                onSeries = onSeries,
                onOpenAppDetail = onOpenAppDetail,
                onRetryHome = viewModel::loadSearchHome,
            )
        } else if (state.loading && state.posts.isEmpty() && state.videos.isEmpty() && state.people.isEmpty() && state.topics.isEmpty() && state.aiPosts.isEmpty() && state.apps.isEmpty() && state.githubApps.isEmpty()) {
            HeikaPulsePage(cards = 3, cardHeight = 82.dp)
        } else if (state.kind == "apps") {
            SearchAppsTabContent(
                query = state.submittedQuery,
                apps = state.apps,
                githubApps = state.githubApps,
                githubAppsLoading = state.githubAppsLoading,
                onOpenApps = onOpenApps,
                onOpenAppDetail = onOpenAppDetail,
                onOpenGithubDetail = onOpenGithubDetail,
                sharedTransitionScope = sharedTransitionScope,
                animatedVisibilityScope = animatedVisibilityScope,
                sharedElementsEnabled = sharedElementsEnabled,
            )
        } else {
            SearchResults(
                state = state,
                gridMode = gridMode,
                onPost = { post ->
                    if (post.videos.isNotEmpty() || state.kind == "videos") onOpenVideoFeed(post.cloudId)
                    else onPost(post)
                },
                onProfile = onProfile,
                onSeries = onSeries,
                onKind = viewModel::setKind,
                onTopicSearch = onOpenTopic,
                onRetryTerm = viewModel::submitRecentSearch,
                onOpenAppDetail = onOpenAppDetail,
                onOpenGithubDetail = onOpenGithubDetail,
                onLoadMore = viewModel::loadMore,
                sharedTransitionScope = sharedTransitionScope,
                animatedVisibilityScope = animatedVisibilityScope,
                sharedElementsEnabled = sharedElementsEnabled,
            )
        }
        } // end hazeSource Column

        // 顶部全局防穿模渐进模糊 + 统一 40dp 液态玻璃三件套顶栏
        HeikaProgressiveTopBackdrop(
            hazeState = searchHaze,
            visible = true,
            height = maxOf(statusBarTop + 88.dp, 132.dp),
            modifier = Modifier.align(Alignment.TopCenter).zIndex(1.5f),
        )
        Row(
            Modifier
                .align(Alignment.TopCenter)
                .zIndex(2f)
                .fillMaxWidth()
                .statusBarsPadding()
                .height(topBarHeight)
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            HeikaLiquidGlassIconButton(onClick = onBack, hazeState = searchHaze, size = 40.dp) {
                Icon(HeikaIcons.Back, contentDescription = HeikaLocale.t("返回"), tint = onBg, modifier = Modifier.size(19.dp))
            }
            HeikaLiquidGlassBox(
                hazeState = searchHaze,
                modifier = Modifier.weight(1f).height(40.dp),
                tier = LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(999.dp),
                borderColor = if (isTypingMode) MaterialTheme.colorScheme.primary.copy(alpha = 0.36f) else null,
                contentPadding = PaddingValues(horizontal = 13.dp),
                contentAlignment = Alignment.CenterStart,
                shadowElevation = 0.dp,
            ) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                    Icon(HeikaIcons.Search, contentDescription = null, tint = muted, modifier = Modifier.size(16.dp))
                    Box(Modifier.weight(1f)) {
                        if (state.query.isBlank()) {
                            val hint = when (state.scope) {
                                "ai" -> HeikaLocale.t("搜索 AI 资源、提示词或全站内容")
                                "apps" -> HeikaLocale.t("搜索应用、开发者或全站内容")
                                "series" -> HeikaLocale.t("搜索合集、连载或全站内容")
                                "videos" -> HeikaLocale.t("搜索视频或全站内容")
                                else -> HeikaLocale.t("搜索作品、视频、应用、拼音或编号")
                            }
                            Text(hint, color = muted.copy(alpha = 0.78f), fontSize = 12.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        androidx.compose.foundation.text.BasicTextField(
                            value = state.query,
                            onValueChange = viewModel::setQuery,
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                            textStyle = androidx.compose.ui.text.TextStyle(color = onBg, fontSize = 13.5.sp, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                            cursorBrush = androidx.compose.ui.graphics.SolidColor(MaterialTheme.colorScheme.primary),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                            keyboardActions = KeyboardActions(onSearch = {
                                focusManager.clearFocus()
                                keyboard?.hide()
                                viewModel.search()
                            }),
                        )
                    }
                    if (state.query.isNotEmpty()) {
                        Icon(
                            HeikaIcons.Close,
                            contentDescription = HeikaLocale.t("清空"),
                            tint = muted,
                            modifier = Modifier.size(16.dp).clip(CircleShape).clickable { viewModel.setQuery("") }.padding(1.dp),
                        )
                    }
                }
            }
            val submitEnabled = state.query.isNotBlank() && !state.loading
            val submitInt = remember { MutableInteractionSource() }
            val submitPressed by submitInt.collectIsPressedAsState()
            val submitBg = if (submitEnabled) (if (dark) Color(0xFFECEEF2) else Color(0xFF14161B)) else (if (dark) Color(0xFF1A1D24) else Color(0xFFECEEF2))
            val submitFg = if (submitEnabled) (if (dark) Color(0xFF0E1014) else Color.White) else muted.copy(alpha = 0.55f)
            HeikaLiquidGlassBox(
                hazeState = searchHaze,
                modifier = Modifier
                    .height(40.dp)
                    .heikaElasticPress(submitPressed, pressedScale = 0.94f),
                tier = LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(999.dp),
                glassColor = submitBg,
                tintAlpha = if (submitEnabled) 0.96f else 0.72f,
                contentPadding = PaddingValues(horizontal = 15.dp),
                contentAlignment = Alignment.Center,
                shadowElevation = 0.dp,
            ) {
                Box(
                    Modifier
                        .height(40.dp)
                        .clickable(interactionSource = submitInt, indication = null, enabled = submitEnabled) {
                            focusManager.clearFocus()
                            keyboard?.hide()
                            viewModel.search()
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        HeikaLocale.t("搜索"),
                        color = submitFg,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

@Composable
private fun SearchKindTab(label: String, selected: Boolean, count: Int? = null, onClick: () -> Unit) {
    val color by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
        tween(220), label = "search-kind-color",
    )
    val indicatorWidth by animateDpAsState(if (selected) 20.dp else 0.dp, tween(240), label = "search-kind-indicator")
    Column(
        Modifier.clickable(onClick = onClick).padding(top = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(label, color = color, fontSize = 13.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal)
            if (count != null && count > 0) {
                Text(
                    if (count > 99) "99+" else "$count",
                    color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .65f),
                    fontSize = 8.5.sp,
                )
            }
        }
        Box(Modifier.width(indicatorWidth).height(2.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary))
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SearchLanding(
    state: SearchState,
    onTopic: (String) -> Unit,
    onRecent: (String) -> Unit,
    onOpenTopicsHub: () -> Unit = {},
    onDeleteRecent: (String) -> Unit,
    onClearRecent: () -> Unit,
    onRetryTopics: () -> Unit,
    onPostById: (String) -> Unit,
    onSeries: (String) -> Unit,
    onOpenAppDetail: (String) -> Unit = {},
    onRetryHome: () -> Unit,
) {
    val listState = rememberLazyListState()
    LazyColumn(
        Modifier.fillMaxSize(),
        state = listState,
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        if (state.recentSearches.isNotEmpty()) {
            item(key = "recent-heading") {
                HomeSectionHead(title = HeikaLocale.t("最近搜索"), icon = null) {
                    Text(
                        HeikaLocale.t("清空"),
                        Modifier.clip(RoundedCornerShape(50)).clickable(onClick = onClearRecent).padding(horizontal = 8.dp, vertical = 4.dp),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 10.5.sp,
                    )
                }
            }
            item(key = "recent-chips") {
                FlowRow(
                    Modifier.fillMaxWidth().padding(bottom = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    state.recentSearches.forEach { term ->
                        Row(
                            Modifier.clip(RoundedCornerShape(50))
                                .background(MaterialTheme.colorScheme.surface)
                                .border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = .32f), RoundedCornerShape(50)),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                term,
                                Modifier.clickable { onRecent(term) }.padding(start = 12.dp, end = 6.dp, top = 7.dp, bottom = 7.dp),
                                color = MaterialTheme.colorScheme.onSurface,
                                fontSize = 11.5.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Icon(
                                HeikaIcons.Close,
                                contentDescription = HeikaLocale.t("删除 $term"),
                                tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f),
                                modifier = Modifier.size(13.dp).clickable { onDeleteRecent(term) }.padding(1.5.dp),
                            )
                            Spacer(Modifier.width(7.dp))
                        }
                    }
                }
            }
        }

        // 黑卡热搜：2 列紧凑榜单（一屏 8 条，移除笨重「推荐」块与冗长样本提示）。
        item(key = "trending-heading") {
            HomeSectionHead(
                title = HeikaLocale.t("黑卡热搜"),
                icon = HeikaIcons.Sparkles,
                meta = if (state.trending?.isHot == true) "实时热度" else "热门推荐",
            )
        }
        val trendingItems = state.trending?.items.orEmpty().take(8)
        if (trendingItems.isNotEmpty()) {
            items(trendingItems.chunked(2), key = { row -> "trend-pair-${row.joinToString("_") { it.term }}" }, contentType = { "trend-pair" }) { pair ->
                val isHotMode = state.trending?.isHot == true
                val baseIndex = trendingItems.indexOfFirst { it.term == pair.first().term }.coerceAtLeast(0)
                Row(
                    Modifier.fillMaxWidth().padding(vertical = 3.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    pair.forEachIndexed { colIdx, item ->
                        val rank = baseIndex + colIdx + 1
                        Row(
                            Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (LocalHeikaDark.current) Color.White.copy(alpha = 0.038f) else Color.Black.copy(alpha = 0.028f))
                                .clickable { onTopic(item.term) }
                                .padding(horizontal = 10.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            Text(
                                "$rank",
                                color = if (rank <= 3) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.width(14.dp),
                            )
                            Text(
                                item.term,
                                Modifier.weight(1f),
                                color = MaterialTheme.colorScheme.onBackground,
                                fontSize = 12.5.sp,
                                fontWeight = if (rank <= 3) FontWeight.Medium else FontWeight.Normal,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (isHotMode && rank <= 2) {
                                Text(
                                    HeikaLocale.t("热"),
                                    color = MaterialTheme.colorScheme.primary,
                                    fontSize = 9.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(4.dp))
                                        .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f))
                                        .padding(horizontal = 4.dp, vertical = 1.dp),
                                )
                            }
                        }
                    }
                    if (pair.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        } else if (!state.homeLoading) {
            item(key = "trending-empty") {
                Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(HeikaLocale.t("热搜暂时无法加载"), Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                    TextButton(onClick = onRetryHome) { Text(HeikaLocale.t("重试"), fontSize = 11.sp) }
                }
            }
        }

        // 热门作品：近 72 小时互动榜，只取作品，不混入合集。
        item(key = "hot-work-heading") {
            HomeSectionHead(title = HeikaLocale.t("热门作品"), icon = HeikaIcons.Discovery, meta = HeikaLocale.t("近 72 小时互动"))
        }
        if (state.hotWorks.isNotEmpty()) {
            itemsIndexed(state.hotWorks, key = { _, item -> "hot-work-${item.id}" }) { index, item ->
                RankRow(
                    rank = index + 1,
                    title = item.title,
                    meta = item.author ?: item.tag.orEmpty(),
                    onClick = { onPostById(item.id) },
                )
            }
        } else if (!state.homeLoading) {
            item(key = "hot-work-empty") {
                Text(HeikaLocale.t("互动数据还不够形成热榜，先去读几篇。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp, modifier = Modifier.padding(vertical = 8.dp))
            }
        }

        // 热门合集：两列小卡，点击进入合集。
        if (state.hotSeries.isNotEmpty()) {
            item(key = "hot-series-heading") {
                HomeSectionHead(title = HeikaLocale.t("热门合集"), icon = HeikaIcons.List, meta = HeikaLocale.t("${state.hotSeries.size} 个"))
            }
            items(state.hotSeries.chunked(2), key = { row -> "hot-series-${row.first().id}" }, contentType = { "hot-series-pair" }) { row ->
                Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { card -> HotSeriesMiniCard(card, Modifier.weight(1f)) { onSeries(card.id) } }
                    if (row.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
        if (state.searchAds.isNotEmpty()) {
            item(key = "search-home-ad") {
                Box(Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
                    com.heika.nativeapp.ui.HeikaAdCard(
                        ad = state.searchAds.first(),
                        variant = "card",
                        onClick = { url ->
                            val slug = url.substringAfter("/apps/", "").substringBefore('?').trim('/')
                            if (slug.isNotBlank()) onOpenAppDetail(slug)
                            else if (url.startsWith("/p/")) onPostById(url.removePrefix("/p/").substringBefore('?').trim('/'))
                        },
                    )
                }
            }
        }

        // 热门话题：精选话题胶囊。
        if (state.hotTopics.isNotEmpty()) {
            item(key = "topics-heading") {
                HomeSectionHead(title = HeikaLocale.t("热门话题"), icon = HeikaIcons.Tag, meta = HeikaLocale.t("精选")) {
                    if (state.loadingHotTopics) HeikaPulseDot(size = 14.dp)
                    else Text(
                        HeikaLocale.t("话题广场"),
                        color = MaterialTheme.colorScheme.primary,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.clickable(onClick = onOpenTopicsHub).padding(horizontal = 4.dp, vertical = 2.dp),
                    )
                }
            }
            item(key = "topics-chips") {
                FlowRow(
                    Modifier.fillMaxWidth().padding(bottom = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    state.hotTopics.take(10).forEach { topic ->
                        Row(
                            Modifier.clip(RoundedCornerShape(50))
                                .background(MaterialTheme.colorScheme.surface)
                                .border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = .32f), RoundedCornerShape(50))
                                .clickable { onTopic(topic.name) }
                                .padding(horizontal = 11.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            com.heika.nativeapp.ui.HeikaTopicIcon(
                                name = topic.name,
                                size = com.heika.nativeapp.ui.TopicIconSize.Xs,
                                variant = com.heika.nativeapp.ui.TopicIconVariant.Inline,
                            )
                            Text(
                                topic.name,
                                color = MaterialTheme.colorScheme.onSurface,
                                fontSize = 11.5.sp,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        } else if (state.hotTopicsError != null) {
            item(key = "topics-error") {
                Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(state.hotTopicsError, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                    TextButton(onClick = onRetryTopics) { Text(HeikaLocale.t("重试"), fontSize = 11.sp) }
                }
            }
        }

        // AI 资源：近期热门作品，两列小卡。
        if (state.aiPicks.isNotEmpty()) {
            item(key = "ai-heading") {
                HomeSectionHead(title = HeikaLocale.t("AI 资源"), icon = HeikaIcons.Sparkles, meta = HeikaLocale.t("近期热门"))
            }
            items(state.aiPicks.chunked(2), key = { row -> "ai-pick-${row.first().id}" }, contentType = { "ai-pick-pair" }) { row ->
                Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { item -> HotPickMiniCard(item, Modifier.weight(1f)) { onPostById(item.id) } }
                    if (row.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }

        if (state.homeLoading) {
            item(key = "home-loading") {
                Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    HeikaPulseDot(size = 14.dp)
                    Text(HeikaLocale.t("正在准备搜索首页…"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                }
            }
        }
    }
}

@Composable
private fun SearchInstantPanel(
    state: SearchState,
    dark: Boolean,
    onSubmitTerm: (String) -> Unit,
    onFillTerm: (String) -> Unit,
    onIntent: (HeikaSearchIntentItem) -> Unit,
    onDirectHit: (HeikaDirectHit) -> Unit,
) {
    val onBg = MaterialTheme.colorScheme.onBackground
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val gold = MaterialTheme.colorScheme.primary
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    val qTrim = state.query.trim()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 6.dp, bottom = 140.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        if (state.intents.isNotEmpty()) {
            items(state.intents, key = { "intent-${it.type}-${it.value}" }, contentType = { "intent" }) { intent ->
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(vertical = 3.dp)
                        .clip(RoundedCornerShape(13.dp))
                        .background(gold.copy(alpha = 0.11f))
                        .border(0.7.dp, gold.copy(alpha = 0.34f), RoundedCornerShape(13.dp))
                        .clickable { onIntent(intent) }
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(9.dp),
                ) {
                    Icon(
                        when (intent.type) {
                            "user_code" -> HeikaIcons.UserSearch
                            "setting" -> HeikaIcons.Settings
                            "topic" -> HeikaIcons.Tag
                            else -> HeikaIcons.OpenExternal
                        },
                        contentDescription = null,
                        tint = gold,
                        modifier = Modifier.size(16.dp),
                    )
                    Column(Modifier.weight(1f)) {
                        Text(intent.label, color = onBg, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(if (intent.type == "setting") HeikaLocale.t("点击直达设置项") else intent.hint, color = muted, fontSize = 10.sp)
                    }
                    Icon(HeikaIcons.Forward, contentDescription = null, tint = gold, modifier = Modifier.size(15.dp))
                }
            }
        }

        state.correction?.takeIf { it.isNotBlank() }?.let { fix ->
            item(key = "correction") {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(vertical = 4.dp)
                        .clip(RoundedCornerShape(11.dp))
                        .background(if (dark) Color.White.copy(alpha = 0.05f) else Color.Black.copy(alpha = 0.04f))
                        .clickable { onSubmitTerm(fix) }
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(HeikaLocale.t("你是不是想找："), color = muted, fontSize = 11.5.sp)
                    Text(fix, color = gold, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                }
            }
        }

        // 智能联想下一句（带关键词高亮 + 填入按钮）
        val compList = if (state.completions.isNotEmpty()) state.completions else state.suggestions.take(5)
        if (compList.isNotEmpty()) {
            item(key = "comp-head") {
                Text(HeikaLocale.t("智能联想"), color = muted, fontSize = 10.5.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(start = 4.dp, top = 8.dp, bottom = 3.dp))
            }
            items(compList, key = { "comp-$it" }, contentType = { "completion" }) { phrase ->
                val highlighted = remember(phrase, qTrim, gold, onBg) {
                    buildAnnotatedString {
                        val lower = phrase.lowercase()
                        val ql = qTrim.lowercase()
                        val idx = if (ql.isNotEmpty()) lower.indexOf(ql) else -1
                        if (idx >= 0) {
                            append(phrase.substring(0, idx))
                            withStyle(SpanStyle(color = gold, fontWeight = FontWeight.SemiBold)) {
                                append(phrase.substring(idx, idx + ql.length))
                            }
                            append(phrase.substring(idx + ql.length))
                        } else {
                            append(phrase)
                        }
                    }
                }
                Column(Modifier.fillMaxWidth()) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { onSubmitTerm(phrase) }
                            .padding(horizontal = 6.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                    ) {
                        Icon(HeikaIcons.Search, contentDescription = null, tint = muted.copy(alpha = 0.7f), modifier = Modifier.size(14.dp))
                        Text(highlighted, color = onBg, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                        Text(
                            "↖",
                            color = muted,
                            fontSize = 14.sp,
                            modifier = Modifier
                                .clip(CircleShape)
                                .clickable { onFillTerm(phrase) }
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                        )
                    }
                    HorizontalDivider(Modifier.padding(start = 30.dp), thickness = 0.5.dp, color = hairline)
                }
            }
        }

        // 即时直达结果（纯文字紧凑行，无图标/封面占位）
        if (state.directHits.isNotEmpty()) {
            item(key = "direct-head") {
                Text(HeikaLocale.t("直达"), color = muted, fontSize = 10.5.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(start = 4.dp, top = 12.dp, bottom = 4.dp))
            }
            items(state.directHits, key = { "direct-${it.type}-${it.id}" }, contentType = { "direct-hit" }) { hit ->
                val typeTag = when (hit.type) {
                    "app" -> HeikaLocale.t("应用")
                    "video" -> HeikaLocale.t("视频")
                    "series" -> HeikaLocale.t("合集")
                    "people" -> HeikaLocale.t("用户")
                    "topic" -> HeikaLocale.t("话题")
                    else -> HeikaLocale.t("作品")
                }
                Column(Modifier.fillMaxWidth()) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { onDirectHit(hit) }
                            .padding(horizontal = 8.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                    ) {
                        Text(
                            typeTag,
                            color = if (dark) Color(0xFFDCE1EA) else Color(0xFF2B303A),
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.06f))
                                .border(0.5.dp, hairline, RoundedCornerShape(999.dp))
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                        )
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(hit.label, color = onBg, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            if (hit.subtitle.isNotBlank()) {
                                Text(hit.subtitle, color = muted, fontSize = 10.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                        if (hit.hint.isNotBlank()) {
                            Text(hit.hint, color = muted.copy(alpha = 0.8f), fontSize = 10.5.sp, maxLines = 1)
                        }
                        Icon(HeikaIcons.Forward, contentDescription = null, tint = muted.copy(alpha = 0.65f), modifier = Modifier.size(13.dp))
                    }
                    HorizontalDivider(thickness = 0.5.dp, color = hairline)
                }
            }
        }

        if (state.suggestLoading && compList.isEmpty() && state.directHits.isEmpty()) {
            item(key = "suggest-loading") {
                Row(
                    Modifier.fillMaxWidth().padding(vertical = 22.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 1.6.dp, color = gold)
                    Spacer(Modifier.width(8.dp))
                    Text(HeikaLocale.t("智能检索中…"), color = muted, fontSize = 12.sp)
                }
            }
        } else if (!state.suggestLoading && compList.isEmpty() && state.directHits.isEmpty() && state.intents.isEmpty()) {
            item(key = "suggest-fallback") {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .padding(vertical = 12.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (dark) Color.White.copy(alpha = 0.04f) else Color.Black.copy(alpha = 0.03f))
                        .clickable { onSubmitTerm(qTrim) }
                        .padding(horizontal = 12.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(HeikaIcons.Search, contentDescription = null, tint = gold, modifier = Modifier.size(15.dp))
                    Text(HeikaLocale.t("直接搜索「$qTrim」"), color = onBg, fontSize = 13.sp, modifier = Modifier.weight(1f))
                    Icon(HeikaIcons.Forward, contentDescription = null, tint = muted, modifier = Modifier.size(15.dp))
                }
            }
        }
    }
}

@Composable
private fun HomeSectionHead(
    title: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector?,
    meta: String? = null,
    trailing: (@Composable () -> Unit)? = null,
) {
    Row(
        Modifier.fillMaxWidth().padding(top = 18.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (icon != null) Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(15.dp))
        Text(title, color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.weight(1f))
        if (meta != null) Text(meta, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp)
        trailing?.invoke()
    }
}

@Composable
private fun RankRow(rank: Int, title: String, meta: String?, badge: String? = null, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            rank.toString(),
            Modifier.width(20.dp),
            color = if (rank <= 3) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
        )
        Text(title, Modifier.weight(1f), color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (meta != null && meta.isNotBlank()) {
            Text(meta, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 1)
        }
        if (badge != null) {
            Text(
                badge,
                Modifier.clip(RoundedCornerShape(5.dp))
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = .12f))
                    .padding(horizontal = 6.dp, vertical = 2.dp),
                color = MaterialTheme.colorScheme.primary,
                fontSize = 9.sp,
            )
        }
    }
}

@Composable
private fun HotSeriesMiniCard(card: HeikaSeriesCard, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    Column(
        modifier.clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = .32f), shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 11.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(card.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(HeikaLocale.t("${card.chapters} 篇 · ${card.authorName.ifBlank { "创作者" }}"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun HotPickMiniCard(item: HeikaRankItem, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    Column(
        modifier.clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = .32f), shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 11.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(item.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text(item.tag?.takeIf(String::isNotBlank) ?: HeikaLocale.t("AI 资源"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** 搜索分组圆角卡片容器（参考应用中心分层质感：可感微亮底色 + 细描边）。 */
@Composable
private fun SearchSectionCard(
    title: String,
    count: Int,
    onViewAll: () -> Unit,
    contentPadding: PaddingValues = PaddingValues(0.dp),
    content: @Composable () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val surface = if (dark) Color(0xFF13151B) else Color(0xFFF6F7FA)
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(
                Brush.verticalGradient(
                    listOf(
                        if (dark) Color(0xFF171A22) else Color(0xFFFAFAFC),
                        surface,
                    ),
                ),
            )
            .border(0.6.dp, hairline, shape),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onViewAll)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(title, Modifier.weight(1f), color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            Text(HeikaLocale.t("$count 条 · 查看全部 ›"), fontSize = 10.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        HorizontalDivider(thickness = 0.5.dp, color = hairline)
        Box(modifier = Modifier.fillMaxWidth().padding(contentPadding)) {
            Column(Modifier.fillMaxWidth()) { content() }
        }
    }
}

/** 分页列表虚拟化圆角分组外壳：首尾大圆角 + 连续底色边框，不牺牲 LazyColumn 性能。 */
@Composable
private fun SearchGroupedItemFrame(
    index: Int,
    total: Int,
    content: @Composable () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val bg = if (dark) Color(0xFF13151B) else Color(0xFFF6F7FA)
    val topR = if (index == 0) 16.dp else 0.dp
    val bottomR = if (index == total - 1) 16.dp else 0.dp
    val shape = RoundedCornerShape(topStart = topR, topEnd = topR, bottomStart = bottomR, bottomEnd = bottomR)
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(bg)
            .border(if (total == 1) 0.6.dp else 0.dp, hairline, shape),
    ) {
        content()
    }
}

@Composable
private fun HotTopicRow(
    rank: Int,
    topic: SearchTopic,
    inCard: Boolean = false,
    showDivider: Boolean = false,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val onBg = MaterialTheme.colorScheme.onBackground
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier
                .fillMaxWidth()
                .let { mod ->
                    if (inCard) mod
                    else mod
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (dark) Color(0xFF14161B) else Color(0xFFF6F7F9))
                        .border(0.6.dp, hairline, RoundedCornerShape(10.dp))
                }
                .clickable(onClick = onClick)
                .padding(horizontal = if (inCard) 14.dp else 10.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(9.dp),
        ) {
            Text(
                rank.toString().padStart(2, '0'),
                Modifier.width(18.dp),
                color = if (rank <= 3) onBg else muted,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.SemiBold,
            )
            com.heika.nativeapp.ui.HeikaTopicIcon(
                name = topic.name,
                size = com.heika.nativeapp.ui.TopicIconSize.Sm,
            )
            Row(
                Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(topic.name, color = onBg, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (topic.postCount > 0) {
                    Text(HeikaLocale.t("${topic.postCount} 篇"), color = muted, fontSize = 10.5.sp, maxLines = 1)
                }
            }
            Icon(HeikaIcons.Forward, contentDescription = null, tint = muted, modifier = Modifier.size(14.dp))
        }
        if (showDivider) HorizontalDivider(modifier = Modifier.padding(horizontal = 14.dp), thickness = 0.5.dp, color = hairline)
    }
}

@Composable
private fun SearchResults(
    state: SearchState,
    gridMode: Boolean,
    onPost: (HeikaPost) -> Unit,
    onProfile: (String) -> Unit,
    onSeries: (String) -> Unit,
    onKind: (String) -> Unit,
    onTopicSearch: (String) -> Unit,
    onRetryTerm: (String) -> Unit = {},
    onOpenAppDetail: (String) -> Unit,
    onOpenGithubDetail: (owner: String, repo: String) -> Unit = { _, _ -> },
    onLoadMore: () -> Unit,
    sharedTransitionScope: androidx.compose.animation.SharedTransitionScope?,
    animatedVisibilityScope: androidx.compose.animation.AnimatedVisibilityScope?,
    sharedElementsEnabled: Boolean,
) {
    when (state.kind) {
        "content", "ai", "videos" -> {
            val posts = when (state.kind) {
                "ai" -> state.aiPosts
                "videos" -> state.videos
                else -> state.posts
            }
            val typeLabel = when (state.kind) {
                "ai" -> "AI"
                "videos" -> HeikaLocale.t("视频")
                else -> HeikaLocale.t("作品")
            }
            if (gridMode) {
                val listState = rememberLazyListState()
                LaunchedEffect(listState, posts.size, state.hasMore, state.loadingMore) {
                    val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
                    if (state.hasMore && !state.loadingMore && posts.isNotEmpty() && lastVisible >= (posts.size / 2) - 2) onLoadMore()
                }
                LazyColumn(
                    Modifier.fillMaxSize(),
                    state = listState,
                    contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 6.dp, bottom = 120.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(posts.chunked(2), key = { pair -> "grid-${state.kind}-${pair.joinToString("_") { it.cloudId }}" }, contentType = { "post-grid-pair" }) { pair ->
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            pair.forEach { post ->
                                SearchCompactGridCard(post, typeLabel = typeLabel, onClick = { onPost(post) }, modifier = Modifier.weight(1f))
                            }
                            if (pair.size == 1) Spacer(Modifier.weight(1f))
                        }
                    }
                    item { SearchListFooter(state, posts.isEmpty(), onLoadMore) }
                }
            } else {
                val listState = rememberLazyListState()
                LaunchedEffect(listState, posts.size, state.hasMore, state.loadingMore) {
                    val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
                    if (state.hasMore && !state.loadingMore && posts.isNotEmpty() && lastVisible >= posts.size - 4) onLoadMore()
                }
                LazyColumn(
                    Modifier.fillMaxSize(),
                    state = listState,
                    contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 6.dp, bottom = 120.dp),
                ) {
                    itemsIndexed(posts, key = { _, it -> "list-${state.kind}-${it.cloudId}" }) { index, post ->
                        SearchGroupedItemFrame(index = index, total = posts.size) {
                            SearchPostRow(post, typeLabel = typeLabel, showDivider = index < posts.lastIndex, inCard = true, onClick = { onPost(post) })
                        }
                    }
                    item { SearchListFooter(state, posts.isEmpty(), onLoadMore) }
                }
            }
        }
        "series" -> {
            val listState = rememberLazyListState()
            LaunchedEffect(listState, state.series.size, state.hasMore, state.loadingMore) {
                val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
                if (state.hasMore && !state.loadingMore && state.series.isNotEmpty() && lastVisible >= state.series.size - 3) onLoadMore()
            }
            LazyColumn(
                Modifier.fillMaxSize(),
                state = listState,
                contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 8.dp, bottom = 120.dp),
            ) {
                itemsIndexed(state.series, key = { _, it -> "series-${it.id}" }) { index, hit ->
                    SearchGroupedItemFrame(index = index, total = state.series.size) {
                        SeriesResultRow(hit, inCard = true, showDivider = index < state.series.lastIndex) { onSeries(hit.id) }
                    }
                }
                item { SearchListFooter(state, state.series.isEmpty(), onLoadMore) }
            }
        }
        "people" -> {
            val listState = rememberLazyListState()
            LaunchedEffect(listState, state.people.size, state.hasMore, state.loadingMore) {
                val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
                if (state.hasMore && !state.loadingMore && state.people.isNotEmpty() && lastVisible >= state.people.size - 4) onLoadMore()
            }
            LazyColumn(
                Modifier.fillMaxSize(),
                state = listState,
                contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 8.dp, bottom = 120.dp),
            ) {
                itemsIndexed(state.people, key = { _, it -> it.id }) { index, person ->
                    SearchGroupedItemFrame(index = index, total = state.people.size) {
                        PersonResultRow(person, inCard = true, showDivider = index < state.people.lastIndex, onClick = { onProfile(person.id) })
                    }
                }
                item { SearchListFooter(state, state.people.isEmpty(), onLoadMore) }
            }
        }
        "topics" -> LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 8.dp, bottom = 120.dp),
        ) {
            itemsIndexed(state.topics, key = { _, topic -> topic.id }) { index, topic ->
                SearchGroupedItemFrame(index = index, total = state.topics.size) {
                    HotTopicRow(index + 1, topic, inCard = true, showDivider = index < state.topics.lastIndex) { onTopicSearch(topic.name) }
                }
            }
            item {
                if (state.topics.isEmpty()) EmptySearchResult(HeikaLocale.t("没有找到相关话题"))
            }
        }
        else -> {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 8.dp, bottom = 120.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (state.apps.isNotEmpty()) {
                    item(key = "apps-card") {
                        SearchSectionCard(
                            title = HeikaLocale.t("应用"),
                            count = state.apps.size,
                            onViewAll = { onKind("apps") },
                        ) {
                            val shown = state.apps.take(4)
                            shown.forEachIndexed { idx, app ->
                                SearchAppCompactRow(
                                    app = app,
                                    sourceTag = "search-all",
                                    inCard = true,
                                    showDivider = idx < shown.lastIndex,
                                    sharedTransitionScope = sharedTransitionScope,
                                    animatedVisibilityScope = animatedVisibilityScope,
                                    sharedElementsEnabled = sharedElementsEnabled,
                                    onClick = {
                                        com.heika.nativeapp.ui.HeikaSharedSourceTracker.selectApp(app.slug, "search-all")
                                        onOpenAppDetail(app.slug)
                                    },
                                )
                            }
                        }
                    }
                }
                if (state.githubApps.isNotEmpty() || state.githubAppsLoading) {
                    item(key = "github-apps-card") {
                        SearchSectionCard(
                            title = HeikaLocale.t("GitHub 实时探索"),
                            count = state.githubApps.size,
                            onViewAll = { onKind("apps") },
                        ) {
                            if (state.githubAppsLoading && state.githubApps.isEmpty()) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 14.dp, vertical = 14.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(16.dp),
                                        strokeWidth = 2.dp,
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                    Text(
                                        HeikaLocale.t("正在实时检索 GitHub 开源应用…"),
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 12.5.sp,
                                    )
                                }
                            } else {
                                val shownGh = state.githubApps.take(4)
                                shownGh.forEachIndexed { idx, gh ->
                                    SearchGithubAppCompactRow(
                                        item = gh,
                                        inCard = true,
                                        showDivider = idx < shownGh.lastIndex,
                                        onClick = {
                                            val slug = gh.promotedSlug?.takeIf { it.isNotBlank() }
                                            if (slug != null) onOpenAppDetail(slug)
                                            else onOpenGithubDetail(gh.owner, gh.repoName)
                                        },
                                    )
                                }
                            }
                        }
                    }
                }
                if (state.topics.isNotEmpty()) {
                    item(key = "topics-card") {
                        SearchSectionCard(
                            title = HeikaLocale.t("话题"),
                            count = state.topics.size,
                            onViewAll = { onKind("topics") },
                        ) {
                            val shown = state.topics.take(3)
                            shown.forEachIndexed { idx, topic ->
                                HotTopicRow(idx + 1, topic, inCard = true, showDivider = idx < shown.lastIndex) {
                                    onTopicSearch(topic.name)
                                }
                            }
                        }
                    }
                }
                if (state.videos.isNotEmpty()) {
                    item(key = "videos-card") {
                        SearchSectionCard(
                            title = HeikaLocale.t("视频"),
                            count = state.videos.size,
                            onViewAll = { onKind("videos") },
                            contentPadding = if (gridMode) PaddingValues(horizontal = 10.dp, vertical = 10.dp) else PaddingValues(0.dp),
                        ) {
                            val shown = state.videos.take(4)
                            if (gridMode) {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    shown.chunked(2).forEach { pair ->
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            pair.forEach { post -> SearchCompactGridCard(post, typeLabel = "视频", onClick = { onPost(post) }, modifier = Modifier.weight(1f)) }
                                            if (pair.size == 1) Spacer(Modifier.weight(1f))
                                        }
                                    }
                                }
                            } else {
                                shown.forEachIndexed { idx, post ->
                                    SearchPostRow(post, typeLabel = "视频", showDivider = idx < shown.lastIndex, inCard = true, onClick = { onPost(post) })
                                }
                            }
                        }
                    }
                }
                if (state.posts.isNotEmpty()) {
                    item(key = "content-card") {
                        SearchSectionCard(
                            title = HeikaLocale.t("内容"),
                            count = state.posts.size,
                            onViewAll = { onKind("content") },
                            contentPadding = if (gridMode) PaddingValues(horizontal = 10.dp, vertical = 10.dp) else PaddingValues(0.dp),
                        ) {
                            if (gridMode) {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    state.posts.chunked(2).forEach { pair ->
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            pair.forEach { post -> SearchCompactGridCard(post, typeLabel = "作品", onClick = { onPost(post) }, modifier = Modifier.weight(1f)) }
                                            if (pair.size == 1) Spacer(Modifier.weight(1f))
                                        }
                                    }
                                }
                            } else {
                                state.posts.forEachIndexed { idx, post ->
                                    SearchPostRow(post, typeLabel = "作品", showDivider = idx < state.posts.lastIndex, inCard = true, onClick = { onPost(post) })
                                }
                            }
                        }
                    }
                }
                if (state.aiPosts.isNotEmpty()) {
                    item(key = "ai-card") {
                        SearchSectionCard(
                            title = HeikaLocale.t("AI 资源"),
                            count = state.aiPosts.size,
                            onViewAll = { onKind("ai") },
                            contentPadding = if (gridMode) PaddingValues(horizontal = 10.dp, vertical = 10.dp) else PaddingValues(0.dp),
                        ) {
                            if (gridMode) {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    state.aiPosts.chunked(2).forEach { pair ->
                                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            pair.forEach { post -> SearchCompactGridCard(post, typeLabel = "AI", onClick = { onPost(post) }, modifier = Modifier.weight(1f)) }
                                            if (pair.size == 1) Spacer(Modifier.weight(1f))
                                        }
                                    }
                                }
                            } else {
                                state.aiPosts.forEachIndexed { idx, post ->
                                    SearchPostRow(post, typeLabel = "AI", showDivider = idx < state.aiPosts.lastIndex, inCard = true, onClick = { onPost(post) })
                                }
                            }
                        }
                    }
                }
                if (state.series.isNotEmpty()) {
                    item(key = "series-card") {
                        SearchSectionCard(
                            title = HeikaLocale.t("合集"),
                            count = state.series.size,
                            onViewAll = { onKind("series") },
                        ) {
                            val shown = state.series.take(3)
                            shown.forEachIndexed { idx, hit ->
                                SeriesResultRow(hit, inCard = true, showDivider = idx < shown.lastIndex) { onSeries(hit.id) }
                            }
                        }
                    }
                }
                if (state.people.isNotEmpty()) {
                    item(key = "people-card") {
                        SearchSectionCard(
                            title = HeikaLocale.t("用户"),
                            count = state.people.size,
                            onViewAll = { onKind("people") },
                        ) {
                            val shown = state.people.take(4)
                            shown.forEachIndexed { idx, person ->
                                PersonResultRow(person, inCard = true, showDivider = idx < shown.lastIndex) { onProfile(person.id) }
                            }
                        }
                    }
                }
                if (state.apps.isEmpty() && state.githubApps.isEmpty() && !state.githubAppsLoading && state.posts.isEmpty() && state.videos.isEmpty() && state.aiPosts.isEmpty() && state.series.isEmpty() && state.people.isEmpty() && state.topics.isEmpty()) {
                    item {
                        Column(
                            Modifier.fillMaxWidth().padding(vertical = 35.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            Text(HeikaLocale.t("没有找到「${state.submittedQuery}」相关内容"), color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                            val fix = state.correction?.takeIf { it.isNotBlank() }
                            if (fix != null) {
                                Text(
                                    HeikaLocale.t("你是不是想找：$fix"),
                                    color = MaterialTheme.colorScheme.primary,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.13f))
                                        .clickable { onRetryTerm(fix) }
                                        .padding(horizontal = 12.dp, vertical = 6.dp),
                                )
                            } else {
                                Text(HeikaLocale.t("试试更短的关键词、拼音，或切换到应用 / 视频 / 合集。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

/** 密集紧凑列表行（与网页端 1:1 对齐，一屏可见 6–8 条）。 */
@Composable
private fun SearchPostRow(
    post: HeikaPost,
    typeLabel: String,
    showDivider: Boolean = true,
    inCard: Boolean = false,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val onBg = MaterialTheme.colorScheme.onBackground
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(onClick = onClick)
                .padding(horizontal = if (inCard) 14.dp else 0.dp, vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                Modifier
                    .width(72.dp)
                    .height(48.dp)
                    .clip(RoundedCornerShape(7.dp))
                    .background(if (dark) Color(0xFF1A1C22) else Color(0xFFEEEFF2)),
            ) {
                val cover = post.thumbnail
                if (!cover.isNullOrBlank()) {
                    val context = LocalContext.current
                    val request = remember(context, cover, post.cloudId) {
                        heikaSmallCoverRequest(context, cover, post.cloudId, "search-post-thumb")
                    }
                    AsyncImage(
                        model = request,
                        contentDescription = post.title,
                        imageLoader = LocalHeikaImageLoader.current,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Icon(HeikaIcons.Content, contentDescription = null, tint = muted.copy(alpha = .5f), modifier = Modifier.size(16.dp))
                    }
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(
                    post.title,
                    color = onBg,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    lineHeight = 16.5.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    listOf(post.author.ifBlank { HeikaLocale.t("创作者") }, post.tag.ifBlank { typeLabel }, relativeTime(post.date))
                        .filter(String::isNotBlank)
                        .joinToString(" · "),
                    color = muted.copy(alpha = 0.85f),
                    fontSize = 10.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Text(
                typeLabel,
                Modifier
                    .clip(RoundedCornerShape(5.dp))
                    .background(if (dark) Color(0xFF16181D) else Color(0xFFF2F3F5))
                    .border(0.6.dp, hairline, RoundedCornerShape(5.dp))
                    .padding(horizontal = 6.dp, vertical = 2.dp),
                color = muted,
                fontSize = 9.5.sp,
                fontWeight = FontWeight.Medium,
            )
        }
        if (showDivider) {
            HorizontalDivider(
                modifier = if (inCard) Modifier.padding(horizontal = 14.dp) else Modifier,
                thickness = 0.5.dp,
                color = hairline,
            )
        }
    }
}

/** 紧凑方格卡片（16:10 封面不裁字，双列对齐网页端）。 */
@Composable
private fun SearchCompactGridCard(
    post: HeikaPost,
    typeLabel: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val dark = LocalHeikaDark.current
    val onBg = MaterialTheme.colorScheme.onBackground
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (dark) Color(0xFF14161B) else Color(0xFFF6F7F9))
            .border(0.6.dp, hairline, RoundedCornerShape(10.dp))
            .clickable(onClick = onClick),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(1.6f)
                .background(if (dark) Color(0xFF1C1F26) else Color(0xFFECEEF2)),
        ) {
            val cover = post.thumbnail
            if (!cover.isNullOrBlank()) {
                val context = LocalContext.current
                val request = remember(context, cover, post.cloudId) {
                    heikaSmallCoverRequest(context, cover, post.cloudId, "search-grid-thumb")
                }
                AsyncImage(
                    model = request,
                    contentDescription = post.title,
                    imageLoader = LocalHeikaImageLoader.current,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            } else {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Icon(HeikaIcons.Content, contentDescription = null, tint = muted.copy(alpha = 0.45f), modifier = Modifier.size(18.dp))
                }
            }
            Text(
                post.tag.ifBlank { typeLabel },
                color = Color.White,
                fontSize = 9.5.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(6.dp)
                    .clip(RoundedCornerShape(5.dp))
                    .background(Color(0xB8101115))
                    .padding(horizontal = 5.dp, vertical = 1.5.dp),
            )
        }
        Column(Modifier.padding(horizontal = 8.dp, vertical = 7.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                post.title,
                color = onBg,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                lineHeight = 15.5.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                listOf(post.author.ifBlank { HeikaLocale.t("创作者") }, relativeTime(post.date)).filter(String::isNotBlank).joinToString(" · "),
                color = muted,
                fontSize = 10.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

private fun relativeTime(iso: String): String {
    val time = runCatching { java.time.Instant.parse(iso) }.getOrNull() ?: return ""
    val hours = java.time.Duration.between(time, java.time.Instant.now()).toHours()
    return when {
        hours < 1 -> HeikaLocale.t("刚刚")
        hours < 24 -> HeikaLocale.t("$hours 小时前")
        else -> HeikaLocale.t("${hours / 24} 天前")
    }
}

@Composable
private fun FeedCardPair(posts: List<HeikaPost>, onPost: (HeikaPost) -> Unit, sharedTransitionScope: androidx.compose.animation.SharedTransitionScope?, animatedVisibilityScope: androidx.compose.animation.AnimatedVisibilityScope?, sharedElementsEnabled: Boolean) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
        FeedCard(posts[0], onClick = { onPost(posts[0]) }, modifier = Modifier.weight(1f), sharedTransitionScope = sharedTransitionScope, animatedVisibilityScope = animatedVisibilityScope, sharedElementsEnabled = sharedElementsEnabled)
        if (posts.size > 1) FeedCard(posts[1], onClick = { onPost(posts[1]) }, modifier = Modifier.weight(1f), sharedTransitionScope = sharedTransitionScope, animatedVisibilityScope = animatedVisibilityScope, sharedElementsEnabled = sharedElementsEnabled)
        else Spacer(Modifier.weight(1f))
    }
}

@Composable
private fun ResultSectionHeader(title: String, count: Int, onViewAll: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 3.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, Modifier.weight(1f), color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        TextButton(onClick = onViewAll) { Text(HeikaLocale.t("$count 条 · 查看全部"), fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
    }
}

/** 合集结果行：封面 + 名称 + 简介 + 作者/篇数/收藏，点击进入合集详情。 */
@Composable
private fun SeriesResultRow(
    hit: SearchSeriesHit,
    inCard: Boolean = false,
    showDivider: Boolean = false,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth()
                .let { mod ->
                    if (inCard) mod
                    else mod.clip(RoundedCornerShape(HeikaRadii.chip)).background(MaterialTheme.colorScheme.surface)
                }
                .clickable(onClick = onClick)
                .padding(horizontal = if (inCard) 14.dp else 9.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
        Box(Modifier.width(58.dp).aspectRatio(.75f).clip(RoundedCornerShape(7.dp)).background(MaterialTheme.colorScheme.surfaceVariant)) {
            val cover = hit.cover
            if (cover != null) {
                val context = LocalContext.current
                var failed by remember(hit.id) { mutableStateOf(false) }
                if (!failed) {
                    val request = remember(context, cover, hit.id) {
                        heikaSmallCoverRequest(context, cover, hit.id, "search-series-cover")
                    }
                    AsyncImage(
                        model = request,
                        contentDescription = HeikaLocale.t("${hit.title}封面"),
                        imageLoader = LocalHeikaImageLoader.current,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                        onError = { failed = true },
                    )
                } else {
                    SeriesCoverFallback(hit)
                }
            } else {
                SeriesCoverFallback(hit)
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(
                    hit.kindLabel,
                    Modifier.clip(RoundedCornerShape(4.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = .11f)).padding(horizontal = 4.dp, vertical = 1.dp),
                    color = MaterialTheme.colorScheme.primary,
                    fontSize = 8.sp,
                )
                Text(HeikaLocale.t("${hit.chapters} 篇 · ${hit.bookmarks} 收藏"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 8.5.sp)
            }
            Text(hit.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (hit.excerpt.isNotBlank()) {
                Text(hit.excerpt, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, lineHeight = 14.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Text(hit.author, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .75f), fontSize = 8.5.sp)
        }
        }
        if (showDivider) HorizontalDivider(modifier = Modifier.padding(horizontal = 14.dp), thickness = 0.5.dp, color = hairline)
    }
}

@Composable
private fun SeriesCoverFallback(hit: SearchSeriesHit) {
    Box(
        Modifier.fillMaxSize().background(
            Brush.linearGradient(
                listOf(
                    MaterialTheme.colorScheme.primary.copy(alpha = .18f),
                    MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .5f),
                ),
            ),
        ),
        contentAlignment = Alignment.Center,
    ) {
        Text(hit.title, color = MaterialTheme.colorScheme.primary, fontSize = 8.sp, maxLines = 3, textAlign = TextAlign.Center, modifier = Modifier.padding(4.dp), overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun PersonResultRow(
    person: SearchPerson,
    inCard: Boolean = false,
    showDivider: Boolean = false,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth()
                .clickable(onClick = onClick)
                .padding(horizontal = if (inCard) 14.dp else 0.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(11.dp),
        ) {
            HeikaAvatar(person.avatar, person.name, 44.dp)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(person.name, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                Text(person.bio.ifBlank { HeikaLocale.t("黑卡用户") }, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        if (showDivider) HorizontalDivider(modifier = Modifier.padding(horizontal = 14.dp), thickness = 0.5.dp, color = hairline)
    }
}

@Composable
private fun SearchGridFooter(state: SearchState, isEmpty: Boolean, onLoadMore: () -> Unit) {
    when {
        isEmpty && !state.loading -> EmptySearchResult(HeikaLocale.t("没有找到相关内容"))
        state.loadingMore -> HeikaPulseRow(Modifier.padding(vertical = 10.dp), height = 44.dp)
        state.hasMore -> TextButton(onClick = onLoadMore, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("加载更多")) }
    }
}

@Composable
private fun SearchListFooter(state: SearchState, isEmpty: Boolean, onLoadMore: () -> Unit) {
    when {
        isEmpty && !state.loading -> EmptySearchResult(if (state.kind == "people") "没有找到匹配用户" else "没有找到相关内容")
        state.loadingMore -> HeikaPulseRow(Modifier.padding(vertical = 10.dp), height = 44.dp)
        state.hasMore -> TextButton(onClick = onLoadMore, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("加载更多")) }
    }
}

@Composable
private fun EmptySearchResult(message: String) {
    Box(Modifier.fillMaxWidth().padding(vertical = 35.dp), contentAlignment = Alignment.Center) {
        Text(message, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
    }
}


private data class HeikaAppSearchEntry(val name: String, val tag: String, val desc: String, val keywords: String)

private val HeikaAppCatalog = listOf(
    HeikaAppSearchEntry(HeikaLocale.t("HEIKA APPS 应用中心"), HeikaLocale.t("核心平台"), HeikaLocale.t("探索黑卡全系独立工具与轻应用生态"), HeikaLocale.t("app apps 应用 中心 平台")),
    HeikaAppSearchEntry(HeikaLocale.t("AI 资源空间"), HeikaLocale.t("AI 工具"), HeikaLocale.t("精选提示词、模型工具与前沿 AI 专题合集"), HeikaLocale.t("ai 工具 提示词 模型 资源")),
    HeikaAppSearchEntry(HeikaLocale.t("每日翻咔"), HeikaLocale.t("日常探索"), HeikaLocale.t("每日限量盲盒翻牌与稀有度图鉴收集"), HeikaLocale.t("翻卡 翻咔 每日 盲盒 抽卡")),
    HeikaAppSearchEntry(HeikaLocale.t("黑卡合集连读"), HeikaLocale.t("深度阅读"), HeikaLocale.t("结构化连载专栏与体系化知识手册"), HeikaLocale.t("合集 专栏 连载 教程")),
    HeikaAppSearchEntry(HeikaLocale.t("装扮工坊"), HeikaLocale.t("个性化"), HeikaLocale.t("底栏样式、卡片主题与阅读纸感背景定制"), HeikaLocale.t("装扮 主题 背景 皮肤 样式")),
    HeikaAppSearchEntry(HeikaLocale.t("网络访问诊断"), HeikaLocale.t("实用工具"), HeikaLocale.t("实时测速、历史趋势与智能排障建议"), HeikaLocale.t("网络 测速 诊断 大陆 代理")),
)

@Composable
private fun SearchAppCompactRow(
    app: com.heika.nativeapp.data.HeikaAppItem,
    sourceTag: String,
    sharedTransitionScope: androidx.compose.animation.SharedTransitionScope?,
    animatedVisibilityScope: androidx.compose.animation.AnimatedVisibilityScope?,
    sharedElementsEnabled: Boolean,
    inCard: Boolean = false,
    showDivider: Boolean = false,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth()
                .let { mod ->
                    if (inCard) mod
                    else mod
                        .clip(RoundedCornerShape(14.dp))
                        .background(MaterialTheme.colorScheme.surface)
                        .border(0.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), RoundedCornerShape(14.dp))
                }
                .clickable(onClick = onClick)
                .padding(horizontal = if (inCard) 14.dp else 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(11.dp),
        ) {
        Box(
            modifier = Modifier.heikaSharedAppIcon(
                sharedTransitionScope = sharedTransitionScope,
                animatedVisibilityScope = animatedVisibilityScope,
                slug = app.slug,
                isDetail = false,
                enabled = sharedElementsEnabled,
                sourceCornerRadius = 10.dp,
                targetCornerRadius = 22.dp,
                sourceTag = sourceTag,
            ),
        ) {
            com.heika.nativeapp.feature.apps.AppSquircleIcon(app.iconUrl, app.name, size = 40.dp, cornerRadius = 10.dp)
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    app.name,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .heikaSharedAppText(
                            sharedTransitionScope = sharedTransitionScope,
                            animatedVisibilityScope = animatedVisibilityScope,
                            slug = app.slug,
                            part = "name",
                            isDetail = false,
                            enabled = sharedElementsEnabled,
                            sourceTag = sourceTag,
                        ),
                )
                app.category?.name?.let { Text(it, color = MaterialTheme.colorScheme.primary, fontSize = 10.sp) }
            }
            Text(
                app.tagline.ifBlank { HeikaLocale.t("独立应用") },
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 11.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.heikaSharedAppText(
                    sharedTransitionScope = sharedTransitionScope,
                    animatedVisibilityScope = animatedVisibilityScope,
                    slug = app.slug,
                    part = "tagline",
                    isDetail = false,
                    enabled = sharedElementsEnabled,
                    sourceTag = sourceTag,
                ),
            )
        }
        Icon(HeikaIcons.Forward, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (showDivider) HorizontalDivider(modifier = Modifier.padding(horizontal = 14.dp), thickness = 0.5.dp, color = hairline)
    }
}

@Composable
private fun SearchGithubAppCompactRow(
    item: com.heika.nativeapp.data.GithubLiveSearchItem,
    inCard: Boolean = false,
    showDivider: Boolean = false,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    val initial = (item.aiTitle ?: item.repoName).trim().firstOrNull()?.uppercaseChar()?.toString() ?: "G"
    val starsLabel = when {
        item.stars >= 10000 -> String.format("%.1fw", item.stars / 10000.0)
        item.stars >= 1000 -> String.format("%.1fk", item.stars / 1000.0)
        else -> item.stars.toString()
    }
    Column(
        Modifier
            .fillMaxWidth()
            .then(
                if (inCard) Modifier
                else Modifier
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .border(0.5.dp, hairline, RoundedCornerShape(12.dp))
            ),
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(onClick = onClick)
                .padding(horizontal = if (inCard) 14.dp else 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(11.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = if (dark) 0.65f else 0.9f))
                    .border(0.5.dp, hairline, RoundedCornerShape(10.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = initial,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = item.aiTitle?.takeIf { it.isNotBlank() } ?: item.repoName,
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Text(
                        text = if (item.promotedSlug != null) HeikaLocale.t("已收录") else "GitHub",
                        color = MaterialTheme.colorScheme.primary,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
                val subtitle = item.aiTagline?.takeIf { it.isNotBlank() }
                    ?: item.description.takeIf { it.isNotBlank() }
                    ?: item.fullName
                Text(
                    text = subtitle,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 11.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = "★ $starsLabel",
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.85f),
                        fontSize = 10.5.sp,
                    )
                    item.language?.takeIf { it.isNotBlank() }?.let { lang ->
                        Text(
                            text = lang,
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.85f),
                            fontSize = 10.5.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
            Icon(HeikaIcons.Forward, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (showDivider) HorizontalDivider(modifier = Modifier.padding(horizontal = 14.dp), thickness = 0.5.dp, color = hairline)
    }
}

@Composable
private fun SearchAppsTabContent(
    query: String,
    apps: List<com.heika.nativeapp.data.HeikaAppItem>,
    githubApps: List<com.heika.nativeapp.data.GithubLiveSearchItem> = emptyList(),
    githubAppsLoading: Boolean = false,
    onOpenApps: () -> Unit,
    onOpenAppDetail: (String) -> Unit,
    onOpenGithubDetail: (owner: String, repo: String) -> Unit = { _, _ -> },
    sharedTransitionScope: androidx.compose.animation.SharedTransitionScope? = null,
    animatedVisibilityScope: androidx.compose.animation.AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = true,
) {
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 14.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .border(0.7.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.42f), RoundedCornerShape(14.dp))
                    .clickable(onClick = onOpenApps)
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    Modifier.size(38.dp).clip(RoundedCornerShape(10.dp))
                        .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.Blocks, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(HeikaLocale.t("进入 HEIKA APPS 应用中心"), color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    Text(HeikaLocale.t("探索全部独立工具、开源项目与开发者作品"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                }
                Icon(HeikaIcons.Forward, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        item {
            Text(
                if (apps.isEmpty()) HeikaLocale.t("黑卡应用库暂无「$query」相关收录") else HeikaLocale.t("HEIKA APPS 匹配结果（${apps.size}）"),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.Medium,
            )
        }
        items(apps, key = { it.id }, contentType = { "app-row" }) { app ->
            SearchAppCompactRow(
                app = app,
                sourceTag = "search-apps",
                sharedTransitionScope = sharedTransitionScope,
                animatedVisibilityScope = animatedVisibilityScope,
                sharedElementsEnabled = sharedElementsEnabled,
                onClick = {
                    com.heika.nativeapp.ui.HeikaSharedSourceTracker.selectApp(app.slug, "search-apps")
                    onOpenAppDetail(app.slug)
                },
            )
        }
        if (githubAppsLoading || githubApps.isNotEmpty()) {
            item(key = "gh-header") {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = if (githubApps.isNotEmpty()) HeikaLocale.t("GitHub 实时探索（${githubApps.size}）") else HeikaLocale.t("GitHub 实时探索"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    if (githubAppsLoading) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(13.dp),
                            strokeWidth = 1.8.dp,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                }
            }
            items(githubApps, key = { "gh-${it.repoKey}" }, contentType = { "gh-app-row" }) { gh ->
                SearchGithubAppCompactRow(
                    item = gh,
                    inCard = false,
                    showDivider = false,
                    onClick = {
                        val slug = gh.promotedSlug?.takeIf { it.isNotBlank() }
                        if (slug != null) onOpenAppDetail(slug)
                        else onOpenGithubDetail(gh.owner, gh.repoName)
                    },
                )
            }
        }
    }
}
