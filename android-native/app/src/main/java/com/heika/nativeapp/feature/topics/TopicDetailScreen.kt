package com.heika.nativeapp.feature.topics

import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.TopicCreatorItem
import com.heika.nativeapp.data.TopicEventItem
import com.heika.nativeapp.data.TopicRelatedItem
import com.heika.nativeapp.data.TopicSummary
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaTopicIcon
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.TopicIconSize
import com.heika.nativeapp.ui.TopicIconVariant
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class TopicDetailState(
    val loading: Boolean = true,
    val loadingMore: Boolean = false,
    val topicKey: String = "",
    val topic: TopicSummary? = null,
    val items: List<HeikaPost> = emptyList(),
    val total: Int = 0,
    val page: Int = 1,
    val sort: String = "latest", // latest | hot | featured
    val channel: String = "all", // all | community | ai
    val activeEvents: List<TopicEventItem> = emptyList(),
    val topCreators: List<TopicCreatorItem> = emptyList(),
    val relatedTopics: List<TopicRelatedItem> = emptyList(),
    val error: String? = null,
) {
    val hasMore: Boolean get() = items.size < total
}

@HiltViewModel
class TopicDetailViewModel @Inject constructor(
    private val repository: HeikaRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(TopicDetailState())
    val state: StateFlow<TopicDetailState> = _state.asStateFlow()

    fun load(topicKey: String, sort: String = _state.value.sort, channel: String = _state.value.channel, append: Boolean = false) {
        val nextPage = if (append) _state.value.page + 1 else 1
        viewModelScope.launch(HeikaCoroutineGuard) {
            if (append) {
                _state.update { it.copy(loadingMore = true) }
            } else {
                _state.update { it.copy(loading = true, error = null, topicKey = topicKey, sort = sort, channel = channel) }
            }
            runCatching {
                repository.fetchTopicDetail(topicKey, sort = sort, channel = channel, page = nextPage, limit = 12)
            }.onSuccess { data ->
                _state.update { st ->
                    st.copy(
                        loading = false,
                        loadingMore = false,
                        topic = data.topic,
                        items = if (append) (st.items + data.items).distinctBy { it.cloudId.ifBlank { it.id.toString() } } else data.items,
                        total = data.total,
                        page = data.page,
                        sort = data.sort,
                        channel = data.channel,
                        activeEvents = data.activeEvents,
                        topCreators = data.topCreators,
                        relatedTopics = data.relatedTopics,
                    )
                }
            }.onFailure { err ->
                _state.update { it.copy(loading = false, loadingMore = false, error = if (append) null else (err.message ?: "话题加载失败")) }
                if (append) HeikaNoticeBus.show(err.message ?: "加载更多失败")
            }
        }
    }

    fun toggleFollow() {
        val current = _state.value.topic ?: return
        val next = !current.following
        // 乐观更新
        _state.update { st ->
            st.copy(
                topic = current.copy(
                    following = next,
                    followerCount = (current.followerCount + if (next) 1 else -1).coerceAtLeast(0),
                ),
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.toggleTopicFollow(current.id, next) }
                .onSuccess {
                    HeikaNoticeBus.show(if (next) "已订阅 #${current.name}，有新内容会通知你" else "已取消订阅")
                }
                .onFailure { err ->
                    // 失败回滚
                    _state.update { it.copy(topic = current) }
                    HeikaNoticeBus.show(err.message ?: "订阅失败，请先登录")
                }
        }
    }

    fun toggleEvent(event: TopicEventItem) {
        val nextJoined = !event.joined
        _state.update { st ->
            st.copy(
                activeEvents = st.activeEvents.map {
                    if (it.id == event.id) it.copy(
                        joined = nextJoined,
                        participantCount = (it.participantCount + if (nextJoined) 1 else -1).coerceAtLeast(0),
                    ) else it
                },
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.toggleTopicEvent(event.id) }
                .onSuccess {
                    HeikaNoticeBus.show(if (nextJoined) "已加入共创活动" else "已退出共创活动")
                }
                .onFailure { err ->
                    _state.update { st ->
                        st.copy(activeEvents = st.activeEvents.map { if (it.id == event.id) event else it })
                    }
                    HeikaNoticeBus.show(err.message ?: "操作失败，请先登录")
                }
        }
    }
}

@Composable
fun TopicDetailScreen(
    topicName: String,
    onBack: () -> Unit,
    onOpenPost: (HeikaPost) -> Unit,
    onOpenUser: (String) -> Unit,
    onOpenTopic: (String) -> Unit,
    onPublishWithTopic: (String) -> Unit,
    viewModel: TopicDetailViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val hazeState = rememberHazeState()
    val dark = LocalHeikaDark.current

    LaunchedEffect(topicName) {
        viewModel.load(topicName)
    }

    val bg = MaterialTheme.colorScheme.background
    val onBg = MaterialTheme.colorScheme.onBackground
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    val cardBg = if (dark) Color(0xFF14161B) else Color(0xFFF6F7F9)
    val topic = state.topic
    val displayTitle = topic?.name?.ifBlank { topicName } ?: topicName

    Box(modifier = Modifier.fillMaxSize().background(bg)) {
        LazyColumn(
            modifier = Modifier.fillMaxSize().hazeSource(hazeState),
            contentPadding = PaddingValues(top = 84.dp, bottom = 36.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // 头部 Hero：HeikaTopicIcon(hero)、话题名、统计、订阅、参与发布
            item(key = "hero") {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        HeikaTopicIcon(
                            name = displayTitle,
                            iconKey = topic?.iconKey,
                            size = TopicIconSize.Hero,
                        )
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = displayTitle,
                                color = onBg,
                                fontSize = 22.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = "${topic?.postCount ?: 0} 篇内容 · ${topic?.participantCount ?: 0} 位创作者 · ${topic?.followerCount ?: 0} 人订阅",
                                color = muted,
                                fontSize = 12.sp,
                                maxLines = 1,
                            )
                        }
                    }
                    if (!topic?.description.isNullOrBlank()) {
                        Text(
                            text = topic?.description.orEmpty(),
                            color = muted,
                            fontSize = 13.sp,
                            lineHeight = 19.sp,
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        HeikaLiquidGlassBox(
                            hazeState = hazeState,
                            tier = LiquidGlassTier.Navigation,
                            shape = RoundedCornerShape(999.dp),
                            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp),
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(999.dp))
                                .clickable(enabled = topic != null) { viewModel.toggleFollow() },
                        ) {
                            Text(
                                text = if (topic?.following == true) "已订阅" else "订阅话题",
                                color = onBg,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (dark) Color.White else Color(0xFF1C1C1E))
                                .clickable { onPublishWithTopic(displayTitle) }
                                .padding(horizontal = 18.dp, vertical = 10.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "参与发布",
                                color = if (dark) Color.Black else Color.White,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }

            // 进行中的共创活动卡片
            if (state.activeEvents.isNotEmpty()) {
                item(key = "events") {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text("共创活动", color = onBg, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        state.activeEvents.forEach { ev ->
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(cardBg)
                                    .border(0.6.dp, hairline, RoundedCornerShape(14.dp))
                                    .padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(ev.title, color = onBg, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        text = "${ev.participantCount} 人参与",
                                        color = muted,
                                        fontSize = 11.sp,
                                    )
                                }
                                if (ev.description.isNotBlank()) {
                                    Text(ev.description, color = muted, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(if (ev.joined) (if (dark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.08f)) else (if (dark) Color.White else Color(0xFF1C1C1E)))
                                            .clickable { viewModel.toggleEvent(ev) }
                                            .padding(horizontal = 14.dp, vertical = 6.dp),
                                    ) {
                                        Text(
                                            if (ev.joined) "已加入" else "一键加入",
                                            color = if (ev.joined) onBg else (if (dark) Color.Black else Color.White),
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                    if (ev.joined) {
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(999.dp))
                                                .border(0.7.dp, hairline, RoundedCornerShape(999.dp))
                                                .clickable { onPublishWithTopic(displayTitle) }
                                                .padding(horizontal = 14.dp, vertical = 6.dp),
                                        ) {
                                            Text("去发布作品", color = onBg, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 活跃创作者头像排
            if (state.topCreators.isNotEmpty()) {
                item(key = "creators") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            "活跃创作者",
                            color = onBg,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 16.dp),
                        )
                        LazyRow(
                            contentPadding = PaddingValues(horizontal = 16.dp),
                            horizontalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            items(state.topCreators, key = { it.id }) { creator ->
                                Column(
                                    modifier = Modifier.width(60.dp).clickable { onOpenUser(creator.id) },
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Box(
                                        modifier = Modifier.size(44.dp).clip(CircleShape).background(cardBg).border(0.6.dp, hairline, CircleShape),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        if (creator.avatar.isNotBlank()) {
                                            AsyncImage(
                                                model = creator.avatar,
                                                imageLoader = LocalHeikaImageLoader.current,
                                                contentDescription = creator.nickname,
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier.fillMaxSize(),
                                            )
                                        } else {
                                            Text(creator.nickname.take(1), color = onBg, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                    Text(creator.nickname, color = muted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                    }
                }
            }

            // 相关话题横向条
            if (state.relatedTopics.isNotEmpty()) {
                item(key = "related") {
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(state.relatedTopics, key = { "${it.id}_${it.name}" }) { rel ->
                            Row(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(cardBg)
                                    .border(0.6.dp, hairline, RoundedCornerShape(999.dp))
                                    .clickable { onOpenTopic(rel.name) }
                                    .padding(horizontal = 12.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                HeikaTopicIcon(name = rel.name, iconKey = rel.iconKey, size = TopicIconSize.Xs, variant = TopicIconVariant.Inline)
                                Text(rel.name, color = onBg, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                    }
                }
            }

            // 排序 Tab（最新/最热/精选）+ 频道筛选（全部/社区/AI）
            item(key = "filters") {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("latest" to "最新", "hot" to "最热", "featured" to "精选").forEach { (key, label) ->
                            val active = state.sort == key
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (active) (if (dark) Color.White else Color(0xFF1C1C1E)) else cardBg)
                                    .clickable { viewModel.load(topicName, sort = key, channel = state.channel) }
                                    .padding(horizontal = 14.dp, vertical = 6.dp),
                            ) {
                                Text(
                                    label,
                                    color = if (active) (if (dark) Color.Black else Color.White) else muted,
                                    fontSize = 12.sp,
                                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                )
                            }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("all" to "全部", "community" to "社区", "ai" to "AI").forEach { (key, label) ->
                            val active = state.channel == key
                            Text(
                                text = label,
                                color = if (active) onBg else muted,
                                fontSize = 12.sp,
                                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(if (active) (if (dark) Color.White.copy(alpha = 0.12f) else Color.Black.copy(alpha = 0.07f)) else Color.Transparent)
                                    .clickable { viewModel.load(topicName, sort = state.sort, channel = key) }
                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    }
                }
            }

            // 作品双列瀑布流
            if (state.loading && state.items.isEmpty()) {
                item(key = "loading") {
                    Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(26.dp), color = onBg)
                    }
                }
            } else if (state.error != null && state.items.isEmpty()) {
                item(key = "error") {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 40.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(state.error ?: "加载失败", color = muted, fontSize = 13.sp)
                        Text(
                            "重试",
                            color = onBg,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(cardBg).clickable { viewModel.load(topicName) }.padding(horizontal = 16.dp, vertical = 7.dp),
                        )
                    }
                }
            } else if (state.items.isEmpty()) {
                item(key = "empty") {
                    Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), contentAlignment = Alignment.Center) {
                        Text("这个话题下暂时还没有内容", color = muted, fontSize = 13.sp)
                    }
                }
            } else {
                val rows = state.items.chunked(2)
                items(rows, key = { pair -> pair.joinToString("_") { it.cloudId.ifBlank { it.id.toString() } } }) { rowItems ->
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        rowItems.forEach { post ->
                            TopicPostGridCard(
                                post = post,
                                cardBg = cardBg,
                                hairline = hairline,
                                onBg = onBg,
                                muted = muted,
                                onClick = { onOpenPost(post) },
                                modifier = Modifier.weight(1f),
                            )
                        }
                        if (rowItems.size == 1) Spacer(Modifier.weight(1f))
                    }
                }

                if (state.hasMore) {
                    item(key = "load-more") {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 6.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(cardBg)
                                .clickable(enabled = !state.loadingMore) { viewModel.load(topicName, append = true) }
                                .padding(vertical = 12.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = if (state.loadingMore) "正在加载更多…" else "加载更多",
                                color = onBg,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                    }
                }
            }
        }

        // 悬浮顶栏（液态玻璃返回 + 分享）
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                tier = LiquidGlassTier.Navigation,
                shape = CircleShape,
                contentAlignment = Alignment.Center,
                modifier = Modifier.size(38.dp).clip(CircleShape).clickable(onClick = onBack),
            ) {
                Icon(HeikaIcons.Back, contentDescription = "返回", tint = onBg, modifier = Modifier.size(18.dp))
            }
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                tier = LiquidGlassTier.Navigation,
                shape = CircleShape,
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .clickable {
                        val shareUrl = "https://moonclean.shop/topic/${Uri.encode(displayTitle)}"
                        val intent = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, "#$displayTitle\n$shareUrl")
                        }
                        runCatching { context.startActivity(Intent.createChooser(intent, "分享话题")) }
                    },
            ) {
                Icon(HeikaIcons.Share, contentDescription = "分享话题", tint = onBg, modifier = Modifier.size(18.dp))
            }
        }
    }
}

@Composable
private fun TopicPostGridCard(
    post: HeikaPost,
    cardBg: Color,
    hairline: Color,
    onBg: Color,
    muted: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(cardBg)
            .border(0.6.dp, hairline, RoundedCornerShape(14.dp))
            .clickable(onClick = onClick),
    ) {
        val cover = post.thumbnails.firstOrNull() ?: post.images.firstOrNull()
        if (!cover.isNullOrBlank()) {
            Box(modifier = Modifier.fillMaxWidth().aspectRatio(1.1f).background(Color(0xFF1A1C21))) {
                AsyncImage(
                    model = cover,
                    imageLoader = LocalHeikaImageLoader.current,
                    contentDescription = post.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
                // 内容层角标保持克制实底（Tier 3）
                post.tag.takeIf { it.isNotBlank() }?.let { tag ->
                    Text(
                        text = tag,
                        color = Color.White,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier
                            .align(Alignment.TopStart)
                            .padding(7.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color(0xB314161A))
                            .padding(horizontal = 7.dp, vertical = 2.dp),
                    )
                }
            }
        }
        Column(
            modifier = Modifier.padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = post.title.ifBlank { "无标题作品" },
                color = onBg,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                lineHeight = 17.sp,
            )
            Text(
                text = post.author.ifBlank { "黑卡创作者" },
                color = muted,
                fontSize = 11.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
