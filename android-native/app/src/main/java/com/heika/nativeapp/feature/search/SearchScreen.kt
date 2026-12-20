@file:OptIn(androidx.compose.animation.ExperimentalSharedTransitionApi::class)

package com.heika.nativeapp.feature.search

import androidx.compose.foundation.layout.statusBarsPadding
import com.heika.nativeapp.ui.HeikaIcons
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.HeikaRankItem
import com.heika.nativeapp.data.HeikaSeriesCard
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
import androidx.compose.runtime.setValue
import androidx.compose.foundation.border
import androidx.compose.ui.graphics.Color

private val searchKinds = listOf("all" to "综合", "content" to "精选", "ai" to "AI", "series" to "合集", "apps" to "应用中心", "people" to "用户", "topics" to "话题")
private val searchSorts = listOf(
    "relevance" to "相关度", "hot" to "热度", "latest" to "最新", "bookmarks" to "最多收藏", "likes" to "最多点赞",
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
    onOpenTopic: (String) -> Unit = {},
    onOpenTopicsHub: () -> Unit = {},
    sharedTransitionScope: androidx.compose.animation.SharedTransitionScope? = null,
    animatedVisibilityScope: androidx.compose.animation.AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    viewModel: SearchViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current

    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        Row(
            Modifier.fillMaxWidth().height(62.dp).padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            com.heika.nativeapp.ui.HeikaLiquidGlassIconButton(onClick = onBack, hazeState = null, size = 38.dp) {
                Icon(HeikaIcons.Back, contentDescription = "返回", tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(19.dp))
            }
            com.heika.nativeapp.ui.HeikaLiquidGlassBox(
                hazeState = null,
                modifier = Modifier.weight(1f).height(42.dp),
                tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(21.dp),
                contentPadding = PaddingValues(horizontal = 14.dp),
                contentAlignment = Alignment.CenterStart,
                shadowElevation = 0.dp,
            ) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(HeikaIcons.Search, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
                    Box(Modifier.weight(1f)) {
                        if (state.query.isBlank()) {
                            Text("搜索作品、合集、应用或 8 位用户编号", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f), fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        androidx.compose.foundation.text.BasicTextField(
                            value = state.query,
                            onValueChange = viewModel::setQuery,
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                            textStyle = androidx.compose.ui.text.TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 13.5.sp),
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
                            contentDescription = "清空",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(15.dp).clickable { viewModel.setQuery("") },
                        )
                    }
                }
            }
            HeikaGlassHeaderAction(
                text = "搜索",
                onClick = {
                    focusManager.clearFocus()
                    keyboard?.hide()
                    viewModel.search()
                },
                enabled = state.query.isNotBlank() && !state.loading,
                color = MaterialTheme.colorScheme.primary,
                fontSize = 13.sp,
            )
        }

        val trimmedInput = state.query.trim().uppercase()
        val isUserCodeCandidate = trimmedInput.length == 8 && trimmedInput.all { it in '0'..'9' || it in 'A'..'Z' }
        if (isUserCodeCandidate) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 6.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f))
                    .border(0.7.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.42f), RoundedCornerShape(12.dp))
                    .clickable {
                        focusManager.clearFocus()
                        keyboard?.hide()
                        onProfile(trimmedInput)
                    }
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(HeikaIcons.UserSearch, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                Column(Modifier.weight(1f)) {
                    Text("直达用户编号 · $trimmedInput", color = MaterialTheme.colorScheme.primary, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    Text("点击直接打开该用户的黑卡主页", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp)
                }
                Icon(HeikaIcons.Forward, null, Modifier.size(15.dp), tint = MaterialTheme.colorScheme.primary)
            }
        }

        if (state.submittedQuery.isNotBlank()) {
            LazyRow(
                Modifier.fillMaxWidth(),
                contentPadding = PaddingValues(horizontal = 18.dp),
                horizontalArrangement = Arrangement.spacedBy(22.dp),
            ) {
                items(searchKinds, key = { it.first }) { (key, label) ->
                    val count = when (key) {
                        "all" -> state.counts["all"]
                        "content" -> state.counts["featured"]
                        "ai" -> state.counts["ai"]
                        "series" -> state.counts["series"]
                        "people" -> state.counts["people"]
                        "topics" -> state.counts["topics"]
                        else -> null
                    }
                    SearchKindTab(label, selected = state.kind == key, count = count) {
                        if (state.kind != key) {
                            viewModel.setKind(key)
                            HeikaNoticeBus.showSelection("搜索范围：$label")
                        }
                    }
                }
            }
        }

        if (state.submittedQuery.isNotBlank() && state.kind !in setOf("people", "topics", "apps")) {
            LazyRow(
                Modifier.fillMaxWidth().padding(top = 8.dp),
                contentPadding = PaddingValues(horizontal = 18.dp),
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                items(searchSorts, key = { "sort-${it.first}" }) { (key, label) ->
                    val selected = state.sort == key
                    Text(
                        label,
                        Modifier.clip(RoundedCornerShape(50))
                            .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .13f) else Color.Transparent)
                            .border(.8.dp, if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .5f) else MaterialTheme.colorScheme.outline.copy(alpha = .4f), RoundedCornerShape(50))
                            .clickable { viewModel.setSort(key) }
                            .padding(horizontal = 11.dp, vertical = 5.dp),
                        color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 10.5.sp,
                    )
                }
            }
        }

        if (state.submittedQuery.isBlank() && state.query.isNotBlank() && state.suggestions.isNotEmpty()) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 4.dp)) {
                state.suggestions.forEach { suggestion ->
                    Row(
                        Modifier.fillMaxWidth().clickable { viewModel.submitRecentSearch(suggestion) }.padding(vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                    ) {
                        Icon(HeikaIcons.Search, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f))
                        Text(suggestion, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }

        state.error?.let { error ->
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(error, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
                TextButton(onClick = viewModel::search) { Icon(HeikaIcons.Retry, null, Modifier.size(16.dp)); Text("重试") }
            }
        }

        if (state.submittedQuery.isBlank()) {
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
                onRetryHome = viewModel::loadSearchHome,
            )
        } else if (state.loading && state.posts.isEmpty() && state.people.isEmpty() && state.topics.isEmpty() && state.aiPosts.isEmpty() && state.apps.isEmpty()) {
            HeikaPulsePage(cards = 3, cardHeight = 88.dp)
        } else if (state.kind == "apps") {
            SearchAppsTabContent(query = state.submittedQuery, apps = state.apps, onOpenApps = onOpenApps, onOpenAppDetail = onOpenAppDetail)
        } else {
            SearchResults(state, onPost, onProfile, onSeries, viewModel::setKind, onOpenTopic, viewModel::loadMore, sharedTransitionScope, animatedVisibilityScope, sharedElementsEnabled)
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
    onRetryHome: () -> Unit,
) {
    val listState = rememberLazyListState()
    LazyColumn(
        Modifier.fillMaxSize(),
        state = listState,
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 132.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        if (state.recentSearches.isNotEmpty()) {
            item(key = "recent-heading") {
                HomeSectionHead(title = "最近搜索", icon = null) {
                    Text(
                        "清空",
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
                                contentDescription = "删除 $term",
                                tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f),
                                modifier = Modifier.size(13.dp).clickable { onDeleteRecent(term) }.padding(1.5.dp),
                            )
                            Spacer(Modifier.width(7.dp))
                        }
                    }
                }
            }
        }

        // 黑卡热搜：真实搜索达标显示人数，否则显示服务端给出的推荐词。
        item(key = "trending-heading") {
            HomeSectionHead(
                title = "黑卡热搜",
                icon = HeikaIcons.Sparkles,
                meta = if (state.trending?.isHot == true) "真实搜索" else "推荐搜索",
            )
        }
        val trendingItems = state.trending?.items.orEmpty().take(6)
        if (trendingItems.isNotEmpty()) {
            itemsIndexed(trendingItems, key = { _, item -> "trend-${item.term}" }) { index, item ->
                RankRow(
                    rank = index + 1,
                    title = item.term,
                    meta = if (state.trending?.isHot == true && item.users > 0) "${item.users} 人搜索" else null,
                    badge = if (state.trending?.isHot == true) null else "推荐",
                    onClick = { onTopic(item.term) },
                )
            }
            state.trending?.reason?.takeIf(String::isNotBlank)?.let { reason ->
                item(key = "trending-reason") {
                    Text(reason, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, lineHeight = 14.sp, modifier = Modifier.padding(top = 4.dp, bottom = 4.dp))
                }
            }
        } else if (!state.homeLoading) {
            item(key = "trending-empty") {
                Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("热搜暂时无法加载", Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                    TextButton(onClick = onRetryHome) { Text("重试", fontSize = 11.sp) }
                }
            }
        }

        // 热门作品：近 72 小时互动榜，只取作品，不混入合集。
        item(key = "hot-work-heading") {
            HomeSectionHead(title = "热门作品", icon = HeikaIcons.Discovery, meta = "近 72 小时互动")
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
                Text("互动数据还不够形成热榜，先去读几篇。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp, modifier = Modifier.padding(vertical = 8.dp))
            }
        }

        // 热门合集：两列小卡，点击进入合集。
        if (state.hotSeries.isNotEmpty()) {
            item(key = "hot-series-heading") {
                HomeSectionHead(title = "热门合集", icon = HeikaIcons.List, meta = "${state.hotSeries.size} 个")
            }
            items(state.hotSeries.chunked(2), key = { row -> "hot-series-${row.first().id}" }) { row ->
                Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { card -> HotSeriesMiniCard(card, Modifier.weight(1f)) { onSeries(card.id) } }
                    if (row.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }

        // 热门话题：精选话题胶囊。
        if (state.hotTopics.isNotEmpty()) {
            item(key = "topics-heading") {
                HomeSectionHead(title = "热门话题", icon = HeikaIcons.Tag, meta = "精选") {
                    if (state.loadingHotTopics) HeikaPulseDot(size = 14.dp)
                    else Text(
                        "话题广场",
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
                    TextButton(onClick = onRetryTopics) { Text("重试", fontSize = 11.sp) }
                }
            }
        }

        // AI 资源：近期热门作品，两列小卡。
        if (state.aiPicks.isNotEmpty()) {
            item(key = "ai-heading") {
                HomeSectionHead(title = "AI 资源", icon = HeikaIcons.Sparkles, meta = "近期热门")
            }
            items(state.aiPicks.chunked(2), key = { row -> "ai-pick-${row.first().id}" }) { row ->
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
                    Text("正在准备搜索首页…", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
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
        Text("${card.chapters} 篇 · ${card.authorName.ifBlank { "创作者" }}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
        Text(item.tag?.takeIf(String::isNotBlank) ?: "AI 资源", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun HotTopicRow(rank: Int, topic: SearchTopic, onClick: () -> Unit) {
    val rankColor = if (rank <= 3) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(rank.toString().padStart(2, '0'), Modifier.width(22.dp), color = rankColor, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        com.heika.nativeapp.ui.HeikaTopicIcon(
            name = topic.name,
            size = com.heika.nativeapp.ui.TopicIconSize.Sm,
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(topic.name, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("${topic.postCount} 篇内容 · ${topic.participantCount} 人参与", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
        }
        Text("热度 ${topic.activity}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
    }
}

@Composable
private fun SearchResults(
    state: SearchState,
    onPost: (HeikaPost) -> Unit,
    onProfile: (String) -> Unit,
    onSeries: (String) -> Unit,
    onKind: (String) -> Unit,
    onTopicSearch: (String) -> Unit,
    onLoadMore: () -> Unit,
    sharedTransitionScope: androidx.compose.animation.SharedTransitionScope?,
    animatedVisibilityScope: androidx.compose.animation.AnimatedVisibilityScope?,
    sharedElementsEnabled: Boolean,
) {
    when (state.kind) {
        "content", "ai" -> {
            val posts = if (state.kind == "ai") state.aiPosts else state.posts
            val gridState = rememberLazyStaggeredGridState()
            LaunchedEffect(gridState, posts.size, state.hasMore, state.loadingMore) {
                val lastVisible = gridState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
                if (state.hasMore && !state.loadingMore && posts.isNotEmpty() && lastVisible >= posts.size - 4) onLoadMore()
            }
            LazyVerticalStaggeredGrid(
                columns = StaggeredGridCells.Fixed(2),
                state = gridState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 17.dp, end = 17.dp, top = 13.dp, bottom = 132.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalItemSpacing = 15.dp,
            ) {
                items(posts, key = { "search-${state.kind}-${it.cloudId}" }) { post -> FeedCard(post, onClick = { onPost(post) }, sharedTransitionScope = sharedTransitionScope, animatedVisibilityScope = animatedVisibilityScope, sharedElementsEnabled = sharedElementsEnabled) }
                item(span = StaggeredGridItemSpan.FullLine) {
                    SearchGridFooter(state, posts.isEmpty(), onLoadMore)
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
                contentPadding = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(9.dp),
            ) {
                items(state.series, key = { "series-${it.id}" }) { hit ->
                    SeriesResultRow(hit) { onSeries(hit.id) }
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
            LazyColumn(Modifier.fillMaxSize(), state = listState, contentPadding = PaddingValues(horizontal = 19.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                items(state.people, key = { it.id }) { person -> PersonResultRow(person, onClick = { onProfile(person.id) }) }
                item { SearchListFooter(state, state.people.isEmpty(), onLoadMore) }
            }
        }
        "topics" -> LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            itemsIndexed(state.topics, key = { _, topic -> topic.id }) { index, topic -> HotTopicRow(index + 1, topic) { onTopicSearch(topic.name) } }
            item {
                if (state.topics.isEmpty()) EmptySearchResult("没有找到相关话题")
            }
        }
        else -> {
            val communityRows = state.posts.take(8).chunked(2)
            val aiRows = state.aiPosts.take(8).chunked(2)
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 17.dp, end = 17.dp, top = 12.dp, bottom = 132.dp),
                verticalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                if (state.topics.isNotEmpty()) {
                    item(key = "topics-heading") { ResultSectionHeader("话题", state.topics.size) { onKind("topics") } }
                    itemsIndexed(state.topics.take(4), key = { _, topic -> "all-topic-${topic.id}" }) { index, topic -> HotTopicRow(index + 1, topic) { onTopicSearch(topic.name) } }
                }
                if (communityRows.isNotEmpty()) {
                    item(key = "content-heading") { ResultSectionHeader("内容", state.posts.size) { onKind("content") } }
                    items(state.posts, key = { "all-post-${it.cloudId}" }) { post ->
                        SearchPostRow(post, typeLabel = "作品", onClick = { onPost(post) })
                    }
                }
                if (aiRows.isNotEmpty()) {
                    item(key = "ai-heading") { ResultSectionHeader("AI 资源", state.aiPosts.size) { onKind("ai") } }
                    items(state.aiPosts, key = { "all-ai-${it.cloudId}" }) { post ->
                        SearchPostRow(post, typeLabel = "AI", onClick = { onPost(post) })
                    }
                }
                if (state.series.isNotEmpty()) {
                    item(key = "series-heading") { ResultSectionHeader("合集", state.series.size) { onKind("series") } }
                    items(state.series.take(3), key = { "all-series-${it.id}" }) { hit -> SeriesResultRow(hit) { onSeries(hit.id) } }
                }
                if (state.people.isNotEmpty()) {
                    item(key = "people-heading") { ResultSectionHeader("用户", state.people.size) { onKind("people") } }
                    items(state.people.take(4), key = { "all-user-${it.id}" }) { person -> PersonResultRow(person) { onProfile(person.id) } }
                }
                if (state.posts.isEmpty() && state.aiPosts.isEmpty() && state.series.isEmpty() && state.people.isEmpty() && state.topics.isEmpty()) {
                    item {
                        Column(
                            Modifier.fillMaxWidth().padding(vertical = 35.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Text("没有找到「${state.submittedQuery}」相关内容", color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                            Text("试试更短的关键词，或切换到合集 / 用户。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp)
                        }
                    }
                }
            }
        }
    }
}

/** 综合结果列表行：缩略图 + 标题 + 摘要 + 作者/类型/时间，与网页端结果行信息一致。 */
@Composable
private fun SearchPostRow(post: HeikaPost, typeLabel: String, onClick: () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    Row(
        Modifier.fillMaxWidth().padding(bottom = 8.dp)
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = .3f), shape)
            .clickable(onClick = onClick)
            .padding(9.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.width(62.dp).height(80.dp).clip(RoundedCornerShape(8.dp)).background(MaterialTheme.colorScheme.surfaceVariant)) {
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
                    Icon(HeikaIcons.Content, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .5f), modifier = Modifier.size(18.dp))
                }
            }
            Text(
                post.tag.ifBlank { typeLabel },
                Modifier.align(Alignment.BottomStart).padding(4.dp)
                    .clip(RoundedCornerShape(4.dp)).background(Color.Black.copy(alpha = .55f))
                    .padding(horizontal = 4.dp, vertical = 1.5.dp),
                color = Color.White,
                fontSize = 7.5.sp,
                maxLines = 1,
            )
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(post.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            val excerpt = post.body.replace(Regex("\\s+"), " ").trim()
            if (excerpt.isNotBlank()) {
                Text(excerpt, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, lineHeight = 14.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    listOf(post.author.ifBlank { "创作者" }, typeLabel, relativeTime(post.date)).filter(String::isNotBlank).joinToString(" · "),
                    Modifier.weight(1f),
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f),
                    fontSize = 9.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    typeLabel,
                    Modifier.clip(RoundedCornerShape(4.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = .1f)).padding(horizontal = 5.dp, vertical = 1.5.dp),
                    color = MaterialTheme.colorScheme.primary,
                    fontSize = 8.sp,
                )
            }
        }
    }
}

private fun relativeTime(iso: String): String {
    val time = runCatching { java.time.Instant.parse(iso) }.getOrNull() ?: return ""
    val hours = java.time.Duration.between(time, java.time.Instant.now()).toHours()
    return when {
        hours < 1 -> "刚刚"
        hours < 24 -> "$hours 小时前"
        else -> "${hours / 24} 天前"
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
        TextButton(onClick = onViewAll) { Text("$count 条 · 查看全部", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
    }
}

/** 合集结果行：封面 + 名称 + 简介 + 作者/篇数/收藏，点击进入合集详情。 */
@Composable
private fun SeriesResultRow(hit: SearchSeriesHit, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.chip))
            .background(MaterialTheme.colorScheme.surface)
            .clickable(onClick = onClick)
            .padding(9.dp),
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
                        contentDescription = "${hit.title}封面",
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
                Text("${hit.chapters} 篇 · ${hit.bookmarks} 收藏", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 8.5.sp)
            }
            Text(hit.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (hit.excerpt.isNotBlank()) {
                Text(hit.excerpt, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, lineHeight = 14.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Text(hit.author, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .75f), fontSize = 8.5.sp)
        }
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
private fun PersonResultRow(person: SearchPerson, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(11.dp),
    ) {
        HeikaAvatar(person.avatar, person.name, 44.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(person.name, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium)
            Text(person.bio.ifBlank { "黑卡用户" }, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun SearchGridFooter(state: SearchState, isEmpty: Boolean, onLoadMore: () -> Unit) {
    when {
        isEmpty && !state.loading -> EmptySearchResult("没有找到相关内容")
        state.loadingMore -> HeikaPulseRow(Modifier.padding(vertical = 10.dp), height = 44.dp)
        state.hasMore -> TextButton(onClick = onLoadMore, modifier = Modifier.fillMaxWidth()) { Text("加载更多") }
    }
}

@Composable
private fun SearchListFooter(state: SearchState, isEmpty: Boolean, onLoadMore: () -> Unit) {
    when {
        isEmpty && !state.loading -> EmptySearchResult(if (state.kind == "people") "没有找到匹配用户" else "没有找到相关内容")
        state.loadingMore -> HeikaPulseRow(Modifier.padding(vertical = 10.dp), height = 44.dp)
        state.hasMore -> TextButton(onClick = onLoadMore, modifier = Modifier.fillMaxWidth()) { Text("加载更多") }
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
    HeikaAppSearchEntry("HEIKA APPS 应用中心", "核心平台", "探索黑卡全系独立工具与轻应用生态", "app apps 应用 中心 平台"),
    HeikaAppSearchEntry("AI 资源空间", "AI 工具", "精选提示词、模型工具与前沿 AI 专题合集", "ai 工具 提示词 模型 资源"),
    HeikaAppSearchEntry("每日翻咔", "日常探索", "每日限量盲盒翻牌与稀有度图鉴收集", "翻卡 翻咔 每日 盲盒 抽卡"),
    HeikaAppSearchEntry("黑卡合集连读", "深度阅读", "结构化连载专栏与体系化知识手册", "合集 专栏 连载 教程"),
    HeikaAppSearchEntry("装扮工坊", "个性化", "底栏样式、卡片主题与阅读纸感背景定制", "装扮 主题 背景 皮肤 样式"),
    HeikaAppSearchEntry("网络访问诊断", "实用工具", "实时测速、历史趋势与智能排障建议", "网络 测速 诊断 大陆 代理"),
)

@Composable
private fun SearchAppsTabContent(
    query: String,
    apps: List<com.heika.nativeapp.data.HeikaAppItem>,
    onOpenApps: () -> Unit,
    onOpenAppDetail: (String) -> Unit,
) {
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 14.dp),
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
                    Text("进入 HEIKA APPS 应用中心", color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    Text("探索全部独立工具、开源项目与开发者作品", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                }
                Icon(HeikaIcons.Forward, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        item {
            Text(
                if (apps.isEmpty()) "未找到「$query」相关应用" else "HEIKA APPS 匹配结果（${apps.size}）",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.Medium,
            )
        }
        items(apps, key = { it.id }) { app ->
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .border(0.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), RoundedCornerShape(14.dp))
                    .clickable { onOpenAppDetail(app.slug) }
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                com.heika.nativeapp.feature.apps.AppSquircleIcon(app.iconUrl, app.name, size = 40.dp, cornerRadius = 10.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(app.name, color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        app.category?.name?.let { Text(it, color = MaterialTheme.colorScheme.primary, fontSize = 10.sp) }
                    }
                    Text(app.tagline, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Icon(HeikaIcons.Forward, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}
