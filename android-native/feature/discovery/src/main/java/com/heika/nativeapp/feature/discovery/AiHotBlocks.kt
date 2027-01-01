package com.heika.nativeapp.feature.discovery

import com.heika.nativeapp.data.HeikaLocale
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.heika.nativeapp.data.HeikaRankItem
import com.heika.nativeapp.data.HeikaRelatedPost
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.HeikaSeriesCard
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaPulseBlock
import com.heika.nativeapp.ui.HeikaSeriesPreview
import com.heika.nativeapp.ui.HeikaSharedSourceTracker
import com.heika.nativeapp.ui.heikaSharedSeriesCover
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.HeikaSafeAsyncImage
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.heikaSmallCoverRequest
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AiHotState(
    val hot: List<HeikaRankItem> = emptyList(),
    val series: List<HeikaSeriesCard> = emptyList(),
    val picks: List<HeikaRelatedPost> = emptyList(),
    val loading: Boolean = true,
    val error: String? = null,
)

/** AI 专区顶部三块：近期热门榜、热门 AI 合集、为你推荐。全部走真实接口，空数据就不渲染。 */
@HiltViewModel
class AiHotViewModel @Inject constructor(private val repository: HeikaRepository) : ViewModel() {
    private val mutableState = MutableStateFlow(AiHotState())
    val state = mutableState.asStateFlow()

    init { load() }

    fun load() = viewModelScope.launch(HeikaCoroutineGuard) {
        mutableState.update { it.copy(loading = true, error = null) }
        runCatching {
            val hot = async { runCatching { repository.rankings("ai")["ai"].orEmpty() }.getOrDefault(emptyList()) }
            val series = async { runCatching { repository.seriesDiscover(channel = "ai", limit = 8).all }.getOrDefault(emptyList()) }
            val picks = async { runCatching { repository.recommendationPosts("ai", 8) }.getOrDefault(emptyList()) }
            Triple(hot.await(), series.await(), picks.await())
        }.onSuccess { (hot, series, picks) ->
            mutableState.value = AiHotState(hot = hot.take(6), series = series.take(6), picks = picks.take(6), loading = false)
        }.onFailure { error ->
            mutableState.update { it.copy(loading = false, error = error.message ?: HeikaLocale.t("AI 热榜暂不可用")) }
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
fun AiHotSections(
    onOpenPost: (String) -> Unit,
    onOpenSeries: (String) -> Unit,
    modifier: Modifier = Modifier,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    viewModel: AiHotViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    if (state.loading) {
        Column(modifier.fillMaxWidth().padding(vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
            HeikaPulseBlock(Modifier.fillMaxWidth(.34f).height(14.dp), RoundedCornerShape(5.dp))
            repeat(3) { HeikaPulseBlock(Modifier.fillMaxWidth().height(44.dp), RoundedCornerShape(HeikaRadii.chip)) }
        }
        return
    }
    if (state.hot.isEmpty() && state.series.isEmpty() && state.picks.isEmpty()) return

    Column(modifier.fillMaxWidth().padding(top = 2.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (state.hot.isNotEmpty()) {
            Column {
                BlockHead(kicker = "近 72 小时互动", title = HeikaLocale.t("近期热门"), trailing = null)
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    state.hot.forEach { item ->
                        HotRankRow(item) {
                            if (item.type == "series") onOpenSeries(item.id) else onOpenPost(item.id)
                        }
                    }
                }
            }
        }
        if (state.series.isNotEmpty()) {
            if (state.hot.isNotEmpty()) AiSectionDivider()
            Column {
                BlockHead(kicker = "按合集读", title = HeikaLocale.t("热门 AI 合集"), trailing = HeikaLocale.t("${state.series.size} 个"))
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 0.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(state.series, key = { "ai-series-${it.id}" }) { card ->
                        AiSeriesCard(
                            card = card,
                            sharedTransitionScope = sharedTransitionScope,
                            animatedVisibilityScope = animatedVisibilityScope,
                            sharedElementsEnabled = sharedElementsEnabled,
                        ) {
                            HeikaSharedSourceTracker.selectSeries(card.id, "ai-series")
                            HeikaSharedSourceTracker.putSeriesPreview(
                                HeikaSeriesPreview(card.id, card.title, card.coverUrl, HeikaLocale.t("AI 合集"), card.chapters, card.followCount),
                            )
                            onOpenSeries(card.id)
                        }
                    }
                }
            }
        }
        if (state.picks.isNotEmpty()) {
            if (state.hot.isNotEmpty() || state.series.isNotEmpty()) AiSectionDivider()
            Column {
                BlockHead(kicker = "按你的收藏与阅读", title = HeikaLocale.t("为你推荐"), trailing = null)
                LazyRow(
                    contentPadding = PaddingValues(horizontal = 0.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(state.picks, key = { "ai-pick-${it.id}" }) { post ->
                        AiPickCard(post) { onOpenPost(post.id) }
                    }
                }
            }
        }
    }
}

@Composable
private fun AiSectionDivider() {
    HorizontalDivider(
        thickness = 0.5.dp,
        color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f),
    )
}

@Composable
private fun BlockHead(kicker: String, title: String, trailing: String?) {
    // 统一模块头：说明文字压到最小，标题/操作入口同一基线，靠留白而不是粗描边分层。
    Row(
        Modifier.fillMaxWidth().padding(bottom = 6.dp),
        verticalAlignment = Alignment.Bottom,
    ) {
        Column(Modifier.weight(1f)) {
            Text(kicker, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .72f), fontSize = 8.5.sp, letterSpacing = .8.sp)
            Text(title, color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        }
        if (trailing != null) Text(trailing, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .72f), fontSize = 9.5.sp)
    }
}

@Composable
private fun HotRankRow(item: HeikaRankItem, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.chip))
            .background(MaterialTheme.colorScheme.surface)
            .border(.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = .32f), RoundedCornerShape(HeikaRadii.chip))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Text(
            "${item.rank}".padStart(2, '0'),
            Modifier.width(20.dp),
            color = if (item.rank <= 3) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .6f),
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(item.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                buildString {
                    append(if (item.type == "series") "合集" else (item.tag ?: HeikaLocale.t("AI 资源")))
                    item.author?.let { append(" · $it") }
                },
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .78f),
                fontSize = 8.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Text(
            if (item.type == "series") HeikaLocale.t("合集") else "AI",
            Modifier.clip(RoundedCornerShape(4.dp))
                .background(MaterialTheme.colorScheme.primary.copy(alpha = .1f))
                .padding(horizontal = 4.dp, vertical = 1.dp),
            color = MaterialTheme.colorScheme.primary,
            fontSize = 7.5.sp,
        )
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun AiSeriesCard(
    card: HeikaSeriesCard,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    onClick: () -> Unit,
) {
    // 统一 3:4 封面 + 统一卡宽 + 标题固定两行高度：
    // 同一行里每张卡的正文起点、统计行位置完全对齐，横向滑动时不会参差。
    Column(
        Modifier.width(AiSeriesCardWidth).clickable(onClick = onClick),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Box(
            Modifier.fillMaxWidth().aspectRatio(AiSeriesCoverRatio)
                .heikaSharedSeriesCover(
                    sharedTransitionScope = sharedTransitionScope,
                    animatedVisibilityScope = animatedVisibilityScope,
                    seriesId = card.id,
                    isDetail = false,
                    enabled = sharedElementsEnabled,
                    sourceCornerRadius = 9.dp,
                    sourceTag = "ai-series",
                )
                .clip(RoundedCornerShape(9.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant),
        ) {
            val cover = card.coverUrl
            if (cover != null) {
                val context = LocalContext.current
                val request = remember(context, cover, card.id) {
                    heikaSmallCoverRequest(context, cover, card.id, "series-cover", crossfadeMs = 0)
                }
                HeikaSafeAsyncImage(
                    model = request,
                    contentKey = "ai-series-${card.id}-$cover",
                    contentDescription = HeikaLocale.t("${card.title}封面"),
                    imageLoader = LocalHeikaImageLoader.current,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                    errorFallback = { _ -> CoverText(card) },
                )
            } else {
                CoverText(card)
            }
        }
        Text(
            card.title,
            color = MaterialTheme.colorScheme.onBackground,
            fontSize = 11.sp,
            fontWeight = FontWeight.Medium,
            lineHeight = 15.sp,
            minLines = 2,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            HeikaLocale.t("${card.chapters} 篇 · ${card.followCount} 收藏"),
            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f),
            fontSize = 8.5.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun CoverText(card: HeikaSeriesCard) {
    Box(
        Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(Modifier.fillMaxSize().padding(8.dp), verticalArrangement = Arrangement.SpaceBetween) {
            Text(card.kindLabel, color = MaterialTheme.colorScheme.primary, fontSize = 7.sp, letterSpacing = 1.sp)
            Text(
                card.title,
                color = MaterialTheme.colorScheme.onSurface,
                fontSize = 9.5.sp,
                fontWeight = FontWeight.SemiBold,
                lineHeight = 12.sp,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun AiPickCard(post: HeikaRelatedPost, onClick: () -> Unit) {
    // 紧凑横向图文卡：定宽定高，左图右文，滑动时高度一致、不会跳动；
    // 弱底色替代厚描边，标题两行截断，尾部露出下一张提示可滑动。
    Row(
        Modifier.width(AiPickCardWidth).height(AiPickCardHeight)
            .clip(RoundedCornerShape(HeikaRadii.chip))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .38f))
            .clickable(onClick = onClick)
            .padding(6.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.width(52.dp).height(58.dp)
                .clip(RoundedCornerShape(7.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant),
            contentAlignment = Alignment.Center,
        ) {
            val cover = post.cover
            if (cover != null) {
                val context = LocalContext.current
                val request = remember(context, cover, post.id) {
                    heikaSmallCoverRequest(context, cover, post.id, "ai-hot-cover")
                }
                HeikaSafeAsyncImage(
                    model = request,
                    contentKey = "ai-pick-${post.id}-$cover",
                    contentDescription = null,
                    imageLoader = LocalHeikaImageLoader.current,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                    errorFallback = { _ ->
                        Icon(
                            HeikaIcons.Sparkles,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary.copy(alpha = .7f),
                            modifier = Modifier.align(Alignment.Center).size(16.dp),
                        )
                    },
                )
            } else {
                Icon(
                    HeikaIcons.Sparkles,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary.copy(alpha = .7f),
                    modifier = Modifier.size(16.dp),
                )
            }
        }
        Column(
            Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(
                post.title,
                color = MaterialTheme.colorScheme.onBackground,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.Medium,
                lineHeight = 13.5.sp,
                minLines = 2,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                buildString {
                    append(post.tag ?: HeikaLocale.t("AI 资源"))
                    post.author?.let { append(" · $it") }
                },
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .78f),
                fontSize = 8.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/** 合集卡统一尺寸：3:4 封面，宽度固定，横向滑动时每张卡等宽等高。 */
private val AiSeriesCardWidth = 112.dp
private const val AiSeriesCoverRatio = 0.75f

/** 推荐卡统一尺寸：紧凑横向图文卡。 */
private val AiPickCardWidth = 196.dp
private val AiPickCardHeight = 72.dp
