@file:OptIn(androidx.compose.animation.ExperimentalSharedTransitionApi::class)

package com.heika.nativeapp.feature.search

import com.heika.nativeapp.ui.HeikaIcons
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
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
import com.heika.nativeapp.feature.discovery.FeedCard
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.heikaSmallCoverRequest
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaNoticeBus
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
    onProfile: (String) -> Unit,
    onSeries: (String) -> Unit,
    onOpenApps: () -> Unit = {},
    onOpenAppDetail: (String) -> Unit = {},
    sharedTransitionScope: androidx.compose.animation.SharedTransitionScope? = null,
    animatedVisibilityScope: androidx.compose.animation.AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    viewModel: SearchViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current

    Column(Modifier.fillMaxSize()) {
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
            TextButton(onClick = {
                focusManager.clearFocus()
                keyboard?.hide()
                viewModel.search()
            }, enabled = state.query.isNotBlank() && !state.loading) {
                Text("搜索", color = MaterialTheme.colorScheme.primary, fontSize = 13.sp, fontWeight = FontWeight.Medium)
            }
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
                onTopic = viewModel::submitRecentSearch,
                onRecent = viewModel::submitRecentSearch,
                onDeleteRecent = viewModel::deleteRecentSearch,
                onClearRecent = viewModel::clearRecentSearches,
                onRetryTopics = viewModel::loadHotTopics,
            )
        } else if (state.loading && state.posts.isEmpty() && state.people.isEmpty() && state.topics.isEmpty() && state.aiPosts.isEmpty() && state.apps.isEmpty()) {
            HeikaPulsePage(cards = 3, cardHeight = 88.dp)
        } else if (state.kind == "apps") {
            SearchAppsTabContent(query = state.submittedQuery, apps = state.apps, onOpenApps = onOpenApps, onOpenAppDetail = onOpenAppDetail)
        } else {
            SearchResults(state, onPost, onProfile, onSeries, viewModel::setKind, viewModel::submitTopicSearch, viewModel::loadMore, sharedTransitionScope, animatedVisibilityScope, sharedElementsEnabled)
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

@Composable
private fun SearchLanding(
    state: SearchState,
    onTopic: (String) -> Unit,
    onRecent: (String) -> Unit,
    onDeleteRecent: (String) -> Unit,
    onClearRecent: () -> Unit,
    onRetryTopics: () -> Unit,
) {
    val listState = rememberLazyListState()
    LazyColumn(
        Modifier.fillMaxSize(),
        state = listState,
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 17.dp, bottom = 132.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        item(key = "hot-heading") {
            Row(Modifier.fillMaxWidth().padding(bottom = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("实时热搜", color = MaterialTheme.colorScheme.onBackground, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                    Text("按内容量与参与人数排序", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.padding(top = 3.dp))
                }
                if (state.loadingHotTopics) HeikaPulseDot(size = 16.dp)
                else IconButton(onClick = onRetryTopics) { Icon(HeikaIcons.Retry, "刷新热搜", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp)) }
            }
        }
        if (state.hotTopicsError != null && state.hotTopics.isEmpty()) {
            item(key = "hot-error") {
                Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(state.hotTopicsError, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                    TextButton(onClick = onRetryTopics) { Text("重试") }
                }
            }
        } else if (!state.loadingHotTopics && state.hotTopics.isEmpty()) {
            item(key = "hot-empty") {
                Text("暂时没有热门话题，搜索感兴趣的内容试试。", Modifier.padding(vertical = 18.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
            }
        } else {
            itemsIndexed(state.hotTopics, key = { _, topic -> "hot-${topic.id}" }) { index, topic ->
                HotTopicRow(index + 1, topic) { onTopic(topic.name) }
            }
        }
        if (state.recentSearches.isNotEmpty()) {
            item(key = "recent-heading") {
                Row(Modifier.fillMaxWidth().padding(top = 25.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("最近搜索", Modifier.weight(1f), color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    TextButton(onClick = onClearRecent) { Icon(HeikaIcons.DeleteOutline, null, Modifier.size(16.dp)); Text("清除", fontSize = 11.sp) }
                }
            }
            items(state.recentSearches, key = { "recent-$it" }) { term ->
                Row(
                    Modifier.fillMaxWidth().clickable { onRecent(term) }.padding(vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(11.dp),
                ) {
                    Icon(HeikaIcons.Search, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(term, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Icon(
                        HeikaIcons.Close,
                        contentDescription = "删除这条历史",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .55f),
                        modifier = Modifier.size(15.dp).clickable { onDeleteRecent(term) }.padding(1.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun HotTopicRow(rank: Int, topic: SearchTopic, onClick: () -> Unit) {
    val rankColor = if (rank <= 3) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(13.dp),
    ) {
        Text(rank.toString().padStart(2, '0'), Modifier.width(22.dp), color = rankColor, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text("#${topic.name}", color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
                    itemsIndexed(communityRows, key = { _, row -> "all-post-${row.first().cloudId}" }) { _, row ->
                        FeedCardPair(row, onPost, sharedTransitionScope, animatedVisibilityScope, sharedElementsEnabled)
                    }
                }
                if (aiRows.isNotEmpty()) {
                    item(key = "ai-heading") { ResultSectionHeader("AI 资源", state.aiPosts.size) { onKind("ai") } }
                    itemsIndexed(aiRows, key = { _, row -> "all-ai-${row.first().cloudId}" }) { _, row -> FeedCardPair(row, onPost, sharedTransitionScope, animatedVisibilityScope, sharedElementsEnabled) }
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
                    item { EmptySearchResult("没有找到相关内容") }
                }
            }
        }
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
