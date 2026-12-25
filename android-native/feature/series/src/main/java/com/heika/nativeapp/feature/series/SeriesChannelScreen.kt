package com.heika.nativeapp.feature.series

import com.heika.nativeapp.ui.tourTarget

import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.heika.nativeapp.data.HeikaSeriesCard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaPulseBlock
import com.heika.nativeapp.ui.HeikaPulseLine
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.HeikaSeriesPreview
import com.heika.nativeapp.ui.HeikaSharedSourceTracker
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.heikaElasticPress
import com.heika.nativeapp.ui.heikaSharedSeriesCover
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.vector.ImageVector
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.heikaCoverGradientBrush
import com.heika.nativeapp.ui.rememberHeikaCoverAccent
import kotlinx.coroutines.launch
import com.heika.nativeapp.ui.heikaSmallCoverRequest

private val SORTS = listOf("recommended" to "推荐", "hot" to "热门", "updated" to "更新", "new" to "最新", "follows" to "收藏")

/**
 * 合集频道：分类 → 本周精选 → 继续阅读（无记录隐藏）→ 近期热门 → 最近更新 → 为你推荐 → 全部合集。
 * 每个分区只在有真实数据时渲染，数量不足时整块消失，不做占位假卡片。
 */
@OptIn(ExperimentalSharedTransitionApi::class, ExperimentalMaterial3Api::class)
@Composable
fun SeriesChannelPane(
    onOpenSeries: (String) -> Unit,
    onLogin: () -> Unit,
    modifier: Modifier = Modifier,
    topContentPadding: Dp = 0.dp,
    onScrolledChange: (Boolean) -> Unit = {},
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    viewModel: SeriesChannelViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()
    var showAllContinue by remember { mutableStateOf(false) }
    LaunchedEffect(listState) {
        snapshotFlow { listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 36 }
            .collect(onScrolledChange)
    }
    val data = state.data

    if (state.loading && data == null) {
        SeriesChannelSkeleton(modifier.padding(top = topContentPadding))
        return
    }
    if (state.error != null && data == null) {
        SeriesChannelError(state.error ?: "合集加载失败", onRetry = viewModel::refresh, modifier = modifier.padding(top = topContentPadding))
        return
    }

    val coverById = remember(data) {
        if (data == null) emptyMap()
        else (data.featured + data.continueReading + data.trending + data.updated + data.all)
            .mapNotNull { c -> c.coverUrl?.takeIf { it.isNotBlank() }?.let { c.id to it } }
            .toMap()
    }

    LazyColumn(
        modifier.fillMaxSize(),
        state = listState,
        contentPadding = PaddingValues(top = topContentPadding, bottom = 120.dp),
    ) {
        if (data == null) return@LazyColumn

        if (data.categories.size > 1) {
            item(key = "categories") {
                LazyRow(
                    Modifier.fillMaxWidth().padding(top = 6.dp),
                    contentPadding = PaddingValues(horizontal = 18.dp),
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    item(key = "all") {
                        SeriesChip("全部", state.category == null) { viewModel.selectCategory(null) }
                    }
                    items(data.categories, key = { "cat-${it.first}" }, contentType = { "cat-chip" }) { (id, name) ->
                        SeriesChip(name, state.category == id) { viewModel.selectCategory(if (state.category == id) null else id) }
                    }
                }
            }
        }

        if (data.featured.isNotEmpty()) {
            item(key = "featured") {
                Column(Modifier.padding(top = 14.dp).tourTarget("series-featured")) {
                    if (data.categories.size > 1) SeriesSectionDivider()
                    SeriesSectionHead(
                        kicker = if (data.featuredSource == "editorial") "编辑精选" else "值得从头读",
                        title = "本周精选",
                        trailing = "${data.featured.size} 个合集",
                    )
                    val lead = data.featured.first()
                    val rest = data.featured.drop(1).take(3)
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 18.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        FeaturedSeriesCard(
                            lead,
                            Modifier.weight(1.35f),
                            sharedTransitionScope = sharedTransitionScope,
                            animatedVisibilityScope = animatedVisibilityScope,
                            sharedElementsEnabled = sharedElementsEnabled,
                        ) {
                            HeikaSharedSourceTracker.selectSeries(lead.id, "series-featured")
                            HeikaSharedSourceTracker.putSeriesPreview(
                                HeikaSeriesPreview(lead.id, lead.title, lead.coverUrl, "合集", lead.chapters, lead.followCount),
                            )
                            onOpenSeries(lead.id)
                        }
                        if (rest.isNotEmpty()) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                rest.forEach { card ->
                                    MiniSeriesRow(
                                        card,
                                        sharedTransitionScope = sharedTransitionScope,
                                        animatedVisibilityScope = animatedVisibilityScope,
                                        sharedElementsEnabled = sharedElementsEnabled,
                                    ) {
                                        HeikaSharedSourceTracker.selectSeries(card.id, "series-mini")
                                        HeikaSharedSourceTracker.putSeriesPreview(
                                            HeikaSeriesPreview(card.id, card.title, card.coverUrl, "合集", card.chapters, card.followCount),
                                        )
                                        onOpenSeries(card.id)
                                    }
                                }
                            }
                        }
                    }

                    // 4 个应用中心同款水印方块：图标放右下角并倾斜淡显，背景从对应合集封面异步提取主色混色。
                    Spacer(Modifier.height(10.dp))
                    val scrollToAll: (String) -> Unit = { sortKey ->
                        viewModel.selectSort(sortKey)
                        scope.launch {
                            val idx = listState.layoutInfo.visibleItemsInfo
                                .firstOrNull { it.key == "all-head" }?.index
                                ?: (listState.layoutInfo.totalItemsCount - 2).coerceAtLeast(0)
                            listState.animateScrollToItem(idx)
                        }
                    }
                    SeriesQuickTilesGrid(
                        featuredCover = data.featured.firstOrNull()?.coverUrl,
                        trendingCover = data.trending.firstOrNull()?.coverUrl ?: data.all.getOrNull(1)?.coverUrl,
                        updatedCover = data.updated.firstOrNull()?.coverUrl ?: data.all.getOrNull(2)?.coverUrl,
                        savedCover = data.continueReading.firstOrNull()?.coverUrl ?: data.all.getOrNull(3)?.coverUrl,
                        onOpenFeatured = {
                            val target = data.featured.first()
                            HeikaSharedSourceTracker.selectSeries(target.id, "series-quick-featured")
                            HeikaSharedSourceTracker.putSeriesPreview(
                                HeikaSeriesPreview(target.id, target.title, target.coverUrl, "合集", target.chapters, target.followCount),
                            )
                            onOpenSeries(target.id)
                        },
                        onOpenTrending = { scrollToAll("hot") },
                        onOpenUpdated = { scrollToAll("updated") },
                        onOpenSaved = {
                            if (data.continueReading.isNotEmpty()) showAllContinue = true
                            else scrollToAll("follows")
                        },
                    )
                }
            }
        }

        if (data.trending.isNotEmpty()) {
            item(key = "trending") {
                Column(Modifier.padding(top = 16.dp)) {
                    SeriesSectionDivider()
                    SeriesSectionHead(kicker = "近 72 小时互动", title = "近期热门", trailing = "按点赞 · 收藏 · 阅读")
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 18.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        items(data.trending, key = { "trend-${it.id}" }, contentType = { "series-trend" }) { card ->
                            TrendingSeriesCard(
                                card,
                                sharedTransitionScope = sharedTransitionScope,
                                animatedVisibilityScope = animatedVisibilityScope,
                                sharedElementsEnabled = sharedElementsEnabled,
                            ) {
                                HeikaSharedSourceTracker.selectSeries(card.id, "series-trending")
                                HeikaSharedSourceTracker.putSeriesPreview(
                                    HeikaSeriesPreview(card.id, card.title, card.coverUrl, "合集", card.chapters, card.followCount),
                                )
                                onOpenSeries(card.id)
                            }
                        }
                    }
                }
            }
        }

        // 继续阅读固定排在近期热门之后：精简横滑 + 右上角「全部 N ›」弹出竖排清单（方案 B）
        if (data.continueReading.isNotEmpty()) {
            item(key = "continue") {
                Column(Modifier.padding(top = 16.dp)) {
                    SeriesSectionDivider()
                    SeriesSectionHead(
                        kicker = "接着上次",
                        title = "继续阅读",
                        trailing = "全部 ${data.continueReading.size} ›",
                        onTrailingClick = { showAllContinue = true },
                    )
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 18.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        items(data.continueReading.take(6), key = { "continue-${it.id}" }, contentType = { "series-continue" }) { card ->
                            ContinueSeriesCard(
                                card,
                                sharedTransitionScope = sharedTransitionScope,
                                animatedVisibilityScope = animatedVisibilityScope,
                                sharedElementsEnabled = sharedElementsEnabled,
                            ) {
                                HeikaSharedSourceTracker.selectSeries(card.id, "series-continue")
                                HeikaSharedSourceTracker.putSeriesPreview(
                                    HeikaSeriesPreview(card.id, card.title, card.coverUrl, "合集", card.chapters, card.followCount),
                                )
                                onOpenSeries(card.id)
                            }
                        }
                    }
                }
                if (showAllContinue) {
                    ModalBottomSheet(
                        onDismissRequest = { showAllContinue = false },
                        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
                        containerColor = MaterialTheme.colorScheme.surface,
                    ) {
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 18.dp)
                                .padding(bottom = 24.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Text("继续阅读", Modifier.weight(1f), color = MaterialTheme.colorScheme.onBackground, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                                Text("${data.continueReading.size} 个合集", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                            }
                            HorizontalDivider(thickness = 0.6.dp, color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f))
                            LazyColumn(
                                modifier = Modifier.fillMaxWidth(),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                items(data.continueReading, key = { "sheet-continue-${it.id}" }, contentType = { "sheet-continue" }) { card ->
                                    Column {
                                        Row(
                                            Modifier
                                                .fillMaxWidth()
                                                .clip(RoundedCornerShape(12.dp))
                                                .clickable {
                                                    showAllContinue = false
                                                    HeikaSharedSourceTracker.selectSeries(card.id, "series-continue")
                                                    HeikaSharedSourceTracker.putSeriesPreview(
                                                        HeikaSeriesPreview(card.id, card.title, card.coverUrl, "合集", card.chapters, card.followCount),
                                                    )
                                                    onOpenSeries(card.id)
                                                }
                                                .padding(vertical = 9.dp, horizontal = 4.dp),
                                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            SeriesCover(card, Modifier.width(44.dp).aspectRatio(0.75f), compact = true, sourceTag = "series-continue-sheet")
                                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                                Text(card.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                    Text("已读 ${card.readCount}/${card.chapters} 章", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                                                    Text("${card.progressPercent}%", color = MaterialTheme.colorScheme.primary, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                                                }
                                                Box(Modifier.fillMaxWidth().height(3.5.dp).clip(RoundedCornerShape(50)).background(MaterialTheme.colorScheme.surfaceVariant)) {
                                                    Box(Modifier.fillMaxWidth((card.progressPercent / 100f).coerceIn(0f, 1f)).height(3.5.dp).clip(RoundedCornerShape(50)).background(MaterialTheme.colorScheme.primary))
                                                }
                                            }
                                            Icon(HeikaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f), modifier = Modifier.size(16.dp))
                                        }
                                        HorizontalDivider(Modifier.padding(start = 56.dp), thickness = 0.5.dp, color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f))
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        if (data.updated.isNotEmpty()) {
            item(key = "updated") {
                Column(Modifier.padding(top = 16.dp)) {
                    SeriesSectionDivider()
                    SeriesSectionHead(kicker = "刚更新", title = "最近更新", trailing = null)
                    Column(Modifier.padding(horizontal = 18.dp)) {
                        val updatedList = data.updated.take(6)
                        updatedList.forEachIndexed { index, card ->
                            UpdatedSeriesRow(
                                card,
                                sharedTransitionScope = sharedTransitionScope,
                                animatedVisibilityScope = animatedVisibilityScope,
                                sharedElementsEnabled = sharedElementsEnabled,
                            ) {
                                HeikaSharedSourceTracker.selectSeries(card.id, "series-updated")
                                HeikaSharedSourceTracker.putSeriesPreview(
                                    HeikaSeriesPreview(card.id, card.title, card.coverUrl, "合集", card.chapters, card.followCount),
                                )
                                onOpenSeries(card.id)
                            }
                            if (index < updatedList.lastIndex) {
                                HorizontalDivider(
                                    modifier = Modifier.padding(start = 41.dp, end = 2.dp),
                                    thickness = 0.5.dp,
                                    color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f),
                                )
                            }
                        }
                    }
                }
            }
        }

        if (data.recommended.isNotEmpty()) {
            item(key = "recommended") {
                Column(Modifier.padding(top = 16.dp)) {
                    SeriesSectionDivider()
                    SeriesSectionHead(
                        kicker = if (data.recommendedColdStart) "先看看大家都在读" else "按你的收藏与阅读",
                        title = "为你推荐",
                        trailing = null,
                    )
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 18.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        items(data.recommended, key = { "rec-${it.id}" }, contentType = { "series-rec" }) { card ->
                            val resolved = if (card.coverUrl.isNullOrBlank()) card.copy(coverUrl = coverById[card.id]) else card
                            RecommendSeriesCard(
                                resolved,
                                sharedTransitionScope = sharedTransitionScope,
                                animatedVisibilityScope = animatedVisibilityScope,
                                sharedElementsEnabled = sharedElementsEnabled,
                            ) {
                                HeikaSharedSourceTracker.selectSeries(card.id, "series-rec")
                                HeikaSharedSourceTracker.putSeriesPreview(
                                    HeikaSeriesPreview(resolved.id, resolved.title, resolved.coverUrl, "合集", resolved.chapters, resolved.followCount),
                                )
                                onOpenSeries(card.id)
                            }
                        }
                    }
                }
            }
        }

        item(key = "all-head") {
            Column(Modifier.padding(top = 18.dp)) {
                SeriesSectionDivider()
                SeriesSectionHead(kicker = "按标签读下去", title = "全部合集", trailing = "${data.total} 个")
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 18.dp),
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    items(SORTS, key = { "sort-${it.first}" }, contentType = { "sort-chip" }) { (key, label) ->
                        SeriesChip(label, state.sort == key) { viewModel.selectSort(key) }
                    }
                }
                Spacer(Modifier.height(10.dp))
            }
        }

        if (data.all.isEmpty()) {
            item(key = "empty") {
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 34.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(HeikaIcons.List, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .6f), modifier = Modifier.size(26.dp))
                    Text(
                        if (state.category != null) "这个分类下暂时没有合集" else "还没有公开的合集",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.sp,
                    )
                    Text("合集由作者把相关作品收在一起，按顺序读下去。", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f), fontSize = 10.sp, textAlign = TextAlign.Center)
                }
            }
        } else {
            items(data.all.chunked(2), key = { "row-${it.first().id}" }, contentType = { "series-grid-row" }) { row ->
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 18.dp).padding(bottom = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    row.forEach { card ->
                        SeriesGridCard(
                            card,
                            Modifier.weight(1f),
                            sharedTransitionScope = sharedTransitionScope,
                            animatedVisibilityScope = animatedVisibilityScope,
                            sharedElementsEnabled = sharedElementsEnabled,
                        ) {
                            HeikaSharedSourceTracker.selectSeries(card.id, "series-all")
                            HeikaSharedSourceTracker.putSeriesPreview(
                                HeikaSeriesPreview(card.id, card.title, card.coverUrl, "合集", card.chapters, card.followCount),
                            )
                            onOpenSeries(card.id)
                        }
                    }
                    if (row.size == 1) Spacer(Modifier.weight(1f))
                }
            }
            if (data.hasMore) {
                item(key = "more") {
                    Box(
                        Modifier.fillMaxWidth().padding(horizontal = 18.dp).padding(top = 4.dp)
                            .clip(RoundedCornerShape(HeikaRadii.chip))
                            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .38f))
                            .clickable(enabled = !state.appending) { viewModel.loadMore() }
                            .padding(vertical = 11.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (state.appending) CircularProgressIndicator(Modifier.size(15.dp), strokeWidth = 1.6.dp)
                        else Text("加载更多", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                    }
                }
            }
        }
    }
}

/* --------------------------------- 组件 --------------------------------- */

@Composable
private fun SeriesSectionHead(
    kicker: String,
    title: String,
    trailing: String?,
    onTrailingClick: (() -> Unit)? = null,
) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 18.dp).padding(bottom = 10.dp),
        verticalAlignment = Alignment.Bottom,
    ) {
        Column(Modifier.weight(1f)) {
            Text(kicker, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f), fontSize = 9.sp, letterSpacing = 1.sp)
            Text(title, color = MaterialTheme.colorScheme.onBackground, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
        }
        if (trailing != null) {
            if (onTrailingClick != null) {
                Text(
                    trailing,
                    color = MaterialTheme.colorScheme.primary,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .clickable(onClick = onTrailingClick)
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                )
            } else {
                Text(trailing, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f), fontSize = 9.sp)
            }
        }
    }
}

@Composable
private fun SeriesChip(label: String, selected: Boolean, onClick: () -> Unit) {
    val accent = MaterialTheme.colorScheme.primary
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Text(
        label,
        Modifier
            .heikaElasticPress(pressed, pressedScale = 0.94f)
            .clip(RoundedCornerShape(50))
            .background(if (selected) accent.copy(alpha = .14f) else Color.Transparent)
            .border(.8.dp, if (selected) accent.copy(alpha = .55f) else MaterialTheme.colorScheme.outline.copy(alpha = .45f), RoundedCornerShape(50))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 6.dp),
        color = if (selected) accent else MaterialTheme.colorScheme.onSurfaceVariant,
        fontSize = 10.5.sp,
        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
    )
}

/** 封面：真实封面优先，缺图时用类型 + 标题的排版封面，不做灰色空块。 */
@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun SeriesCover(
    card: HeikaSeriesCard,
    modifier: Modifier = Modifier,
    compact: Boolean = false,
    sourceTag: String = "",
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
) {
    val context = LocalContext.current
    var failed by remember(card.id) { mutableStateOf(false) }
    val cornerRadius = if (compact) 6.dp else 9.dp
    Box(
        modifier
            .heikaSharedSeriesCover(
                sharedTransitionScope = sharedTransitionScope,
                animatedVisibilityScope = animatedVisibilityScope,
                seriesId = card.id,
                isDetail = false,
                enabled = sharedElementsEnabled,
                sourceCornerRadius = cornerRadius,
                sourceTag = sourceTag,
            )
            .clip(RoundedCornerShape(cornerRadius))
            .background(MaterialTheme.colorScheme.surfaceVariant),
    ) {
        val cover = card.coverUrl
        if (cover != null && !failed) {
            val request = remember(context, cover, card.id) {
                heikaSmallCoverRequest(context, cover, card.id, "series-cover", crossfadeMs = 0)
            }
            AsyncImage(
                model = request,
                contentDescription = "${card.title}封面",
                imageLoader = LocalHeikaImageLoader.current,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
                onError = { failed = true },
            )
            if (!compact && card.progressPercent in 1..99) {
                Text(
                    "${card.progressPercent}%",
                    Modifier
                        .align(Alignment.BottomEnd)
                        .padding(6.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color.Black.copy(alpha = 0.68f))
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                    color = Color.White,
                    fontSize = 9.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        } else {
            Box(
                Modifier.fillMaxSize().background(
                    Brush.linearGradient(
                        listOf(
                            MaterialTheme.colorScheme.primary.copy(alpha = .2f),
                            MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .55f),
                        ),
                    ),
                ),
            ) {
                Column(
                    Modifier.fillMaxSize().padding(if (compact) 6.dp else 9.dp),
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(card.kindLabel, color = MaterialTheme.colorScheme.primary, fontSize = if (compact) 7.sp else 8.sp, letterSpacing = 1.sp)
                    Text(
                        card.title,
                        color = MaterialTheme.colorScheme.onSurface,
                        fontSize = if (compact) 9.sp else 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        lineHeight = if (compact) 11.sp else 14.sp,
                        maxLines = if (compact) 3 else 4,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

private data class SeriesQuickTileSpec(
    val title: String,
    val sub: String,
    val icon: ImageVector,
    val coverUrl: String?,
    val fallbackColor: Color,
    val onClick: () -> Unit,
)

/** 参考应用中心顶部 4 方块风格：封面异步取色微渐变底 + 左上小图标徽章 + 右下倾斜低透明水印图标。 */
@Composable
private fun SeriesQuickTilesGrid(
    featuredCover: String?,
    trendingCover: String?,
    updatedCover: String?,
    savedCover: String?,
    onOpenFeatured: () -> Unit,
    onOpenTrending: () -> Unit,
    onOpenUpdated: () -> Unit,
    onOpenSaved: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val surface = MaterialTheme.colorScheme.surface
    val line = MaterialTheme.colorScheme.outline.copy(alpha = if (dark) 0.36f else 0.28f)
    val tiles = listOf(
        SeriesQuickTileSpec("编辑精选", "值得从头读", HeikaIcons.Sparkles, featuredCover, Color(0xFFD4AF37), onOpenFeatured),
        SeriesQuickTileSpec("近期热门", "互动热度排行", HeikaIcons.StarFilled, trendingCover, Color(0xFFFB923C), onOpenTrending),
        SeriesQuickTileSpec("最近更新", "连载新章节", HeikaIcons.Album, updatedCover, Color(0xFF38BDF8), onOpenUpdated),
        SeriesQuickTileSpec("继续阅读", "进度与收藏", HeikaIcons.List, savedCover, Color(0xFF34D399), onOpenSaved),
    )
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        tiles.chunked(2).forEach { pair ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                pair.forEach { tile ->
                    val accent = rememberHeikaCoverAccent(tile.coverUrl, fallback = tile.fallbackColor, dark = dark)
                    val tileShape = RoundedCornerShape(14.dp)
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(tileShape)
                            .background(heikaCoverGradientBrush(surface, accent, dark, endAlpha = if (dark) 0.14f else 0.10f))
                            .border(0.6.dp, accent.copy(alpha = if (dark) 0.24f else 0.20f).takeIf { tile.coverUrl != null } ?: line, tileShape)
                            .clickable(onClick = tile.onClick),
                    ) {
                        Icon(
                            imageVector = tile.icon,
                            contentDescription = null,
                            tint = accent.copy(alpha = if (dark) 0.15f else 0.13f),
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
                                        .background(accent.copy(alpha = if (dark) 0.18f else 0.14f))
                                        .border(0.6.dp, accent.copy(alpha = 0.30f), RoundedCornerShape(7.dp)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(tile.icon, contentDescription = null, tint = accent, modifier = Modifier.size(12.dp))
                                }
                                Text(tile.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                            }
                            Text(tile.sub, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun FeaturedSeriesCard(
    card: HeikaSeriesCard,
    modifier: Modifier = Modifier,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val accent = rememberHeikaCoverAccent(card.coverUrl, fallback = MaterialTheme.colorScheme.primary, dark = dark)
    val shape = RoundedCornerShape(HeikaRadii.collectionCard)
    Box(
        modifier
            .clip(shape)
            .background(heikaCoverGradientBrush(MaterialTheme.colorScheme.surface, accent, dark, endAlpha = if (dark) 0.16f else 0.10f))
            .border(.8.dp, accent.copy(alpha = if (dark) 0.30f else 0.24f), shape)
            .clickable(onClick = onClick),
    ) {
        Icon(
            imageVector = HeikaIcons.Sparkles,
            contentDescription = null,
            tint = accent.copy(alpha = if (dark) 0.12f else 0.10f),
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .size(62.dp)
                .padding(end = 6.dp, bottom = 2.dp)
                .rotate(-12f),
        )
        Column(Modifier.fillMaxWidth()) {
            Row(Modifier.padding(10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SeriesCover(card, Modifier.width(74.dp).aspectRatio(.75f), sourceTag = "series-featured", sharedTransitionScope = sharedTransitionScope, animatedVisibilityScope = animatedVisibilityScope, sharedElementsEnabled = sharedElementsEnabled)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            card.kindLabel,
                            Modifier.clip(RoundedCornerShape(4.dp)).background(accent.copy(alpha = .16f)).padding(horizontal = 4.dp, vertical = 1.dp),
                            color = accent,
                            fontSize = 8.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text("${card.chapters} 篇", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 8.sp)
                    }
                    Text(card.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, lineHeight = 18.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(
                        card.description.ifBlank { "把相关作品收在一起，按顺序读下去。" },
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 9.5.sp,
                        lineHeight = 13.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text("${card.authorName} · ${card.followCount} 人收藏", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .75f), fontSize = 8.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 10.dp).padding(bottom = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("查看合集", color = accent, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.weight(1f))
                Icon(HeikaIcons.Forward, contentDescription = null, tint = accent, modifier = Modifier.size(13.dp))
            }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun MiniSeriesRow(
    card: HeikaSeriesCard,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val accent = rememberHeikaCoverAccent(card.coverUrl, fallback = MaterialTheme.colorScheme.primary, dark = dark)
    val shape = RoundedCornerShape(HeikaRadii.chip)
    Box(
        Modifier.fillMaxWidth().clip(shape)
            .background(heikaCoverGradientBrush(MaterialTheme.colorScheme.surface, accent, dark, endAlpha = if (dark) 0.12f else 0.08f))
            .border(.7.dp, accent.copy(alpha = if (dark) 0.24f else 0.18f), shape)
            .clickable(onClick = onClick),
    ) {
        Icon(
            imageVector = HeikaIcons.Album,
            contentDescription = null,
            tint = accent.copy(alpha = if (dark) 0.12f else 0.10f),
            modifier = Modifier.align(Alignment.BottomEnd).size(26.dp).padding(end = 2.dp).rotate(-12f),
        )
        Row(
            Modifier.fillMaxWidth().padding(7.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SeriesCover(card, Modifier.width(36.dp).aspectRatio(.75f), compact = true, sourceTag = "series-mini", sharedTransitionScope = sharedTransitionScope, animatedVisibilityScope = animatedVisibilityScope, sharedElementsEnabled = sharedElementsEnabled)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(card.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 10.5.sp, fontWeight = FontWeight.Medium, maxLines = 2, lineHeight = 13.sp, overflow = TextOverflow.Ellipsis)
                Text("${card.chapters} 篇 · ${card.followCount} 收藏", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f), fontSize = 8.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun ContinueSeriesCard(
    card: HeikaSeriesCard,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val accent = rememberHeikaCoverAccent(card.coverUrl, fallback = MaterialTheme.colorScheme.primary, dark = dark)
    val shape = RoundedCornerShape(HeikaRadii.chip)
    Row(
        Modifier.widthIn(max = 260.dp).clip(shape)
            .background(heikaCoverGradientBrush(MaterialTheme.colorScheme.surface, accent, dark, endAlpha = if (dark) 0.11f else 0.08f))
            .border(.7.dp, accent.copy(alpha = if (dark) 0.24f else 0.18f), shape)
            .clickable(onClick = onClick)
            .padding(9.dp),
        horizontalArrangement = Arrangement.spacedBy(9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SeriesCover(card, Modifier.width(42.dp).aspectRatio(.75f), compact = true, sourceTag = "series-continue", sharedTransitionScope = sharedTransitionScope, animatedVisibilityScope = animatedVisibilityScope, sharedElementsEnabled = sharedElementsEnabled)
        Column(Modifier.widthIn(max = 170.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(card.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 11.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("已读 ${card.readCount}/${card.chapters} 章", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 8.5.sp)
            Box(Modifier.fillMaxWidth().height(3.5.dp).clip(RoundedCornerShape(50)).background(MaterialTheme.colorScheme.surfaceVariant)) {
                Box(Modifier.fillMaxWidth((card.progressPercent / 100f).coerceIn(0f, 1f)).height(3.5.dp).clip(RoundedCornerShape(50)).background(accent))
            }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun TrendingSeriesCard(
    card: HeikaSeriesCard,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    onClick: () -> Unit,
) {
    Column(Modifier.width(112.dp).clickable(onClick = onClick), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Box {
            SeriesCover(card, Modifier.fillMaxWidth().aspectRatio(.75f), sourceTag = "series-trending", sharedTransitionScope = sharedTransitionScope, animatedVisibilityScope = animatedVisibilityScope, sharedElementsEnabled = sharedElementsEnabled)
            Text(
                "${card.rank}".padStart(2, '0'),
                Modifier.padding(6.dp).clip(RoundedCornerShape(5.dp))
                    .background(if (card.rank <= 3) MaterialTheme.colorScheme.primary else Color.Black.copy(alpha = .45f))
                    .padding(horizontal = 5.dp, vertical = 1.dp),
                color = if (card.rank <= 3) MaterialTheme.colorScheme.surface else Color.White,
                fontSize = 8.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
        Text(card.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 10.5.sp, fontWeight = FontWeight.Medium, maxLines = 2, lineHeight = 13.sp, overflow = TextOverflow.Ellipsis)
        Text("${card.chapters} 篇 · ${card.authorName}", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f), fontSize = 8.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun SeriesSectionDivider() {
    HorizontalDivider(
        modifier = Modifier.padding(horizontal = 18.dp).padding(bottom = 14.dp),
        thickness = 0.5.dp,
        color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f),
    )
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun UpdatedSeriesRow(
    card: HeikaSeriesCard,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    onClick: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.chip)).clickable(onClick = onClick).padding(vertical = 6.dp, horizontal = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SeriesCover(card, Modifier.width(30.dp).aspectRatio(.75f), compact = true, sourceTag = "series-updated", sharedTransitionScope = sharedTransitionScope, animatedVisibilityScope = animatedVisibilityScope, sharedElementsEnabled = sharedElementsEnabled)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(card.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("${card.kindLabel} · ${card.chapters} 篇 · ${card.authorName}", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f), fontSize = 8.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Text(timeAgo(card.updatedAt), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f), fontSize = 8.sp)
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun RecommendSeriesCard(
    card: HeikaSeriesCard,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    onClick: () -> Unit,
) {
    Column(Modifier.width(126.dp).clickable(onClick = onClick), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        SeriesCover(card, Modifier.fillMaxWidth().aspectRatio(.75f), sourceTag = "series-rec", sharedTransitionScope = sharedTransitionScope, animatedVisibilityScope = animatedVisibilityScope, sharedElementsEnabled = sharedElementsEnabled)
        Text(card.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 10.5.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(card.reason ?: "${card.kindLabel} · ${card.chapters} 篇", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f), fontSize = 8.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun SeriesGridCard(
    card: HeikaSeriesCard,
    modifier: Modifier = Modifier,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    onClick: () -> Unit,
) {
    Column(modifier.clip(RoundedCornerShape(HeikaRadii.collectionCard)).clickable(onClick = onClick), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        SeriesCover(card, Modifier.fillMaxWidth().aspectRatio(.75f), sourceTag = "series-all", sharedTransitionScope = sharedTransitionScope, animatedVisibilityScope = animatedVisibilityScope, sharedElementsEnabled = sharedElementsEnabled)
        Text(card.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text("${card.kindLabel} · ${card.chapters} 篇 · ${card.authorName}", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f), fontSize = 8.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(timeAgo(card.updatedAt), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .65f), fontSize = 8.sp)
    }
}

@Composable
private fun SeriesChannelSkeleton(modifier: Modifier = Modifier) {
    Column(modifier.fillMaxSize().padding(horizontal = 18.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            repeat(4) { HeikaPulseBlock(Modifier.width(56.dp).height(26.dp), RoundedCornerShape(50)) }
        }
        HeikaPulseLine(height = 16.dp, widthFraction = .4f)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            HeikaPulseBlock(Modifier.weight(1.35f).height(150.dp), RoundedCornerShape(HeikaRadii.collectionCard))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                repeat(3) { HeikaPulseBlock(Modifier.fillMaxWidth().height(44.dp), RoundedCornerShape(9.dp)) }
            }
        }
        HeikaPulseLine(height = 14.dp, widthFraction = .3f)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            repeat(3) { HeikaPulseBlock(Modifier.width(112.dp).aspectRatio(.75f), RoundedCornerShape(9.dp)) }
        }
    }
}

@Composable
private fun SeriesChannelError(message: String, onRetry: () -> Unit, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxSize().padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(HeikaIcons.List, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .55f), modifier = Modifier.size(30.dp))
        Spacer(Modifier.height(10.dp))
        Text(message, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, textAlign = TextAlign.Center)
        Spacer(Modifier.height(12.dp))
        Text(
            "重试",
            Modifier.clip(RoundedCornerShape(50))
                .border(.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = .6f), RoundedCornerShape(50))
                .clickable(onClick = onRetry)
                .padding(horizontal = 16.dp, vertical = 7.dp),
            color = MaterialTheme.colorScheme.onBackground,
            fontSize = 11.sp,
        )
    }
}

private fun timeAgo(iso: String): String {
    val time = runCatching { java.time.Instant.parse(iso) }.getOrNull() ?: return ""
    val hours = java.time.Duration.between(time, java.time.Instant.now()).toHours()
    return when {
        hours < 1 -> "刚刚更新"
        hours < 24 -> "${hours} 小时前更新"
        hours < 24 * 30 -> "${hours / 24} 天前更新"
        else -> "${hours / (24 * 30)} 个月前更新"
    }
}
