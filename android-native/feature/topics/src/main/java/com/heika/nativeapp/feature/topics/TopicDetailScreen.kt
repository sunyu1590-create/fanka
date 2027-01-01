package com.heika.nativeapp.feature.topics

import com.heika.nativeapp.data.HeikaLocale
import android.net.Uri
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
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
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.TopicCoverCandidate
import com.heika.nativeapp.data.TopicCreatorItem
import com.heika.nativeapp.data.TopicEventItem
import com.heika.nativeapp.data.TopicRelatedItem
import com.heika.nativeapp.data.TopicSummary
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidSegmentedBar
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaShareBus
import com.heika.nativeapp.ui.HeikaSharePayload
import com.heika.nativeapp.ui.HeikaTopicIcon
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.TopicIconSize
import com.heika.nativeapp.ui.TopicIconVariant
import com.heika.nativeapp.ui.heikaElasticPress
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONObject

private data class TopicCoverPreset(
    val id: String,
    val label: String,
    val accentHex: String,
    val start: Color,
    val end: Color,
)

private val topicCoverPresets = listOf(
    TopicCoverPreset("obsidian", HeikaLocale.t("曜黑冷银"), "#8E96A4", Color(0xFF16181D), Color(0xFF282D38)),
    TopicCoverPreset("glacier", HeikaLocale.t("冰川冷蓝"), "#4A7FB5", Color(0xFF101926), Color(0xFF1F3B5C)),
    TopicCoverPreset("slate-teal", HeikaLocale.t("深海青灰"), "#3F8E8B", Color(0xFF0E1A1B), Color(0xFF1D4342)),
    TopicCoverPreset("mist-violet", HeikaLocale.t("暮烟紫灰"), "#7E6BA8", Color(0xFF171422), Color(0xFF342A4F)),
)

private fun parseAccentColor(hex: String?, iconKey: String?): Color {
    val safeHex = hex?.trim()?.takeIf { Regex("^#[0-9a-fA-F]{6}$").matches(it) }
    if (safeHex != null) {
        return runCatching { Color(android.graphics.Color.parseColor(safeHex)) }.getOrElse { Color(0xFF8E96A4) }
    }
    return when (iconKey) {
        "camera" -> Color(0xFF6F88A8)
        "design" -> Color(0xFF8A7CA8)
        "tech", "code" -> Color(0xFF4A7FB5)
        "ai" -> Color(0xFF5E7CE2)
        "life", "travel" -> Color(0xFF3F8E8B)
        "art", "music" -> Color(0xFF9A6B8A)
        "game" -> Color(0xFF5B80B8)
        "emotion" -> Color(0xFFA86C7E)
        "knowledge", "book" -> Color(0xFF6B8B7E)
        "film" -> Color(0xFF7A7E99)
        "food" -> Color(0xFF9A7D65)
        else -> Color(0xFF8E96A4)
    }
}

data class TopicDetailState(
    val loading: Boolean = true,
    val loadingMore: Boolean = false,
    val topicKey: String = "",
    val topic: TopicSummary? = null,
    val items: List<HeikaPost> = emptyList(),
    val total: Int = 0,
    val page: Int = 1,
    val sort: String = "latest",
    val channel: String = "all",
    val activeEvents: List<TopicEventItem> = emptyList(),
    val topCreators: List<TopicCreatorItem> = emptyList(),
    val relatedTopics: List<TopicRelatedItem> = emptyList(),
    val coverCandidates: List<TopicCoverCandidate> = emptyList(),
    val coverBusy: Boolean = false,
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
                _state.update { it.copy(loading = false, loadingMore = false, error = if (append) null else (err.message ?: HeikaLocale.t("话题加载失败"))) }
                if (append) HeikaNoticeBus.show(err.message ?: HeikaLocale.t("加载更多失败"))
            }
        }
    }

    fun loadCoverCandidates() {
        val topicId = _state.value.topic?.id ?: return
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.fetchTopicCoverMeta(topicId) }.onSuccess { json ->
                val arr = json.optJSONArray("candidates") ?: return@onSuccess
                val list = buildList {
                    for (i in 0 until arr.length()) {
                        val row = arr.optJSONObject(i) ?: continue
                        val url = row.optString("coverUrl").takeIf(String::isNotBlank) ?: continue
                        add(TopicCoverCandidate(row.optString("postId"), row.optString("title"), url))
                    }
                }
                _state.update { it.copy(coverCandidates = list) }
            }
        }
    }

    fun saveCoverPreset(presetId: String, accentHex: String, description: String, onDone: () -> Unit) {
        val current = _state.value.topic ?: return
        _state.update { it.copy(coverBusy = true) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            val body = JSONObject()
                .put("mode", "preset")
                .put("templateId", presetId)
                .put("accent", accentHex)
                .put("description", description.trim())
            runCatching { repository.saveTopicCover(current.id, body) }
                .onSuccess { res ->
                    _state.update {
                        it.copy(
                            coverBusy = false,
                            topic = current.copy(
                                coverUrl = null,
                                coverAccent = res.optString("accent", accentHex),
                                coverTemplateId = res.optString("templateId", presetId),
                                description = res.optString("description").takeIf { s -> s != "null" }.orEmpty(),
                            ),
                        )
                    }
                    HeikaNoticeBus.show(HeikaLocale.t("已更新话题氛围封面"))
                    onDone()
                }
                .onFailure { err ->
                    _state.update { it.copy(coverBusy = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("保存失败"))
                }
        }
    }

    fun saveCoverPost(cand: TopicCoverCandidate, description: String, onDone: () -> Unit) {
        val current = _state.value.topic ?: return
        _state.update { it.copy(coverBusy = true) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            val body = JSONObject()
                .put("mode", "post")
                .put("postId", cand.postId)
                .put("coverUrl", cand.coverUrl)
                .put("description", description.trim())
            runCatching { repository.saveTopicCover(current.id, body) }
                .onSuccess { res ->
                    _state.update {
                        it.copy(
                            coverBusy = false,
                            topic = current.copy(
                                coverUrl = res.optString("coverUrl", cand.coverUrl),
                                coverTemplateId = null,
                                description = res.optString("description").takeIf { s -> s != "null" }.orEmpty(),
                            ),
                        )
                    }
                    HeikaNoticeBus.show(HeikaLocale.t("已更新话题封面"))
                    onDone()
                }
                .onFailure { err ->
                    _state.update { it.copy(coverBusy = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("保存失败"))
                }
        }
    }

    fun resetCover(onDone: () -> Unit) {
        val current = _state.value.topic ?: return
        _state.update { it.copy(coverBusy = true) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.resetTopicCover(current.id) }
                .onSuccess {
                    _state.update {
                        it.copy(
                            coverBusy = false,
                            topic = current.copy(coverUrl = null, coverAccent = null, coverTemplateId = null, description = ""),
                        )
                    }
                    HeikaNoticeBus.show(HeikaLocale.t("已恢复默认氛围"))
                    onDone()
                }
                .onFailure { err ->
                    _state.update { it.copy(coverBusy = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("重置失败"))
                }
        }
    }

    fun toggleFollow() {
        val current = _state.value.topic ?: return
        val next = !current.following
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
                    HeikaNoticeBus.show(if (next) HeikaLocale.t("已订阅 #${current.name}，有新内容会通知你") else HeikaLocale.t("已取消订阅"))
                }
                .onFailure { err ->
                    _state.update { it.copy(topic = current) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("订阅失败，请先登录"))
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
                    HeikaNoticeBus.show(if (nextJoined) HeikaLocale.t("已加入共创活动") else HeikaLocale.t("已退出共创活动"))
                }
                .onFailure { err ->
                    _state.update { st ->
                        st.copy(activeEvents = st.activeEvents.map { if (it.id == event.id) event else it })
                    }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("操作失败，请先登录"))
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
    val hazeState = rememberHazeState()
    val dark = LocalHeikaDark.current
    var coverDialogOpen by remember { mutableStateOf(false) }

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
    val accentColor = parseAccentColor(topic?.coverAccent, topic?.iconKey)
    val preset = topicCoverPresets.find { it.id == topic?.coverTemplateId }

    Box(modifier = Modifier.fillMaxSize().background(bg)) {
        // 顶部氛围光 / 自定义封面层（自然晕染并融进纯黑或纯白背景）
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(290.dp)
                .align(Alignment.TopCenter),
        ) {
            if (!topic?.coverUrl.isNullOrBlank()) {
                AsyncImage(
                    model = topic?.coverUrl,
                    imageLoader = LocalHeikaImageLoader.current,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxSize()
                        .blur(18.dp),
                )
            } else if (preset != null) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(Brush.verticalGradient(listOf(preset.end, preset.start, bg))),
                )
            } else {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(
                            Brush.radialGradient(
                                colors = listOf(accentColor.copy(alpha = if (dark) 0.34f else 0.16f), Color.Transparent),
                                radius = 780f,
                            ),
                        ),
                )
            }
            Box(
                Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(
                                bg.copy(alpha = if (!topic?.coverUrl.isNullOrBlank()) 0.28f else 0.0f),
                                bg.copy(alpha = if (!topic?.coverUrl.isNullOrBlank()) 0.72f else 0.35f),
                                bg,
                            ),
                        ),
                    ),
            )
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize().hazeSource(hazeState),
            contentPadding = PaddingValues(top = 86.dp, bottom = 38.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // 统一比例的 Hero 头部（无冗余废话、统一圆角胶囊按钮）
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
                                fontSize = 23.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = HeikaLocale.t("${topic?.postCount ?: 0} 篇 · ${topic?.participantCount ?: 0} 位创作者 · ${topic?.followerCount ?: 0} 订阅"),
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
                            lineHeight = 18.sp,
                        )
                    }
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        // 主按钮（紧凑自适应宽度 36.dp 全胶囊，冷银曜白克制高对比）
                        val primaryBg = if (topic?.following == true) (if (dark) Color.White.copy(alpha = 0.12f) else Color.Black.copy(alpha = 0.08f)) else (if (dark) Color(0xFFECEEF2) else Color(0xFF14161B))
                        val primaryFg = if (topic?.following == true) onBg else (if (dark) Color(0xFF0E1014) else Color.White)
                        val followInteraction = remember { MutableInteractionSource() }
                        val followPressed by followInteraction.collectIsPressedAsState()
                        val publishInteraction = remember { MutableInteractionSource() }
                        val publishPressed by publishInteraction.collectIsPressedAsState()
                        Box(
                            modifier = Modifier
                                .height(36.dp)
                                .heikaElasticPress(followPressed && topic != null, inflateOnPress = true, glowShape = RoundedCornerShape(999.dp), inflateAmount = 0.075f)
                                .clip(RoundedCornerShape(999.dp))
                                .background(primaryBg)
                                .border(0.6.dp, if (topic?.following == true) hairline else Color.Transparent, RoundedCornerShape(999.dp))
                                .clickable(interactionSource = followInteraction, indication = null, enabled = topic != null) { viewModel.toggleFollow() }
                                .padding(horizontal = 18.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = if (topic?.following == true) HeikaLocale.t("已订阅") else "订阅话题",
                                color = primaryFg,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                        HeikaLiquidGlassBox(
                            hazeState = hazeState,
                            tier = LiquidGlassTier.Navigation,
                            shape = RoundedCornerShape(999.dp),
                            contentPadding = PaddingValues(horizontal = 18.dp),
                            contentAlignment = Alignment.Center,
                            shadowElevation = 0.dp,
                            modifier = Modifier
                                .height(36.dp)
                                .heikaElasticPress(publishPressed, inflateOnPress = true, glowShape = RoundedCornerShape(999.dp), inflateAmount = 0.075f)
                                .clip(RoundedCornerShape(999.dp))
                                .clickable(interactionSource = publishInteraction, indication = null) { onPublishWithTopic(displayTitle) },
                        ) {
                            Text(
                                text = HeikaLocale.t("参与发布"),
                                color = onBg,
                                fontSize = 12.5.sp,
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
                        state.activeEvents.forEach { ev ->
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(cardBg)
                                    .border(0.6.dp, hairline, RoundedCornerShape(12.dp))
                                    .padding(13.dp),
                                verticalArrangement = Arrangement.spacedBy(7.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(ev.title, color = onBg, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(HeikaLocale.t("${ev.participantCount} 人参与"), color = muted, fontSize = 11.sp)
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Box(
                                        modifier = Modifier
                                            .height(30.dp)
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(if (ev.joined) (if (dark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.08f)) else (if (dark) Color(0xFFF2F3F5) else Color(0xFF1C1C1E)))
                                            .clickable { viewModel.toggleEvent(ev) }
                                            .padding(horizontal = 13.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            if (ev.joined) HeikaLocale.t("已加入") else HeikaLocale.t("加入共创"),
                                            color = if (ev.joined) onBg else (if (dark) Color.Black else Color.White),
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                    if (ev.joined) {
                                        Box(
                                            modifier = Modifier
                                                .height(30.dp)
                                                .clip(RoundedCornerShape(999.dp))
                                                .border(0.7.dp, hairline, RoundedCornerShape(999.dp))
                                                .clickable { onPublishWithTopic(displayTitle) }
                                                .padding(horizontal = 13.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(HeikaLocale.t("去创作"), color = onBg, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 活跃创作者头像排（紧凑单行）
            if (state.topCreators.isNotEmpty()) {
                item(key = "creators") {
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        item(key = "creators-label") {
                            Text(HeikaLocale.t("活跃"), color = muted, fontSize = 11.5.sp)
                        }
                        items(state.topCreators, key = { it.id }) { creator ->
                            Row(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(cardBg)
                                    .border(0.6.dp, hairline, RoundedCornerShape(999.dp))
                                    .clickable { onOpenUser(creator.id) }
                                    .padding(start = 3.dp, end = 10.dp, top = 3.dp, bottom = 3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Box(
                                    modifier = Modifier.size(24.dp).clip(CircleShape).background(bg),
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
                                        Text(creator.nickname.take(1), color = onBg, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                                Text(creator.nickname, color = onBg, fontSize = 12.sp, maxLines = 1)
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
                        horizontalArrangement = Arrangement.spacedBy(7.dp),
                    ) {
                        items(state.relatedTopics, key = { "${it.id}_${it.name}" }) { rel ->
                            Row(
                                modifier = Modifier
                                    .height(30.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(cardBg)
                                    .border(0.6.dp, hairline, RoundedCornerShape(999.dp))
                                    .clickable { onOpenTopic(rel.name) }
                                    .padding(horizontal = 11.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                HeikaTopicIcon(name = rel.name, iconKey = rel.iconKey, size = TopicIconSize.Xs, variant = TopicIconVariant.Inline)
                                Text(rel.name, color = onBg, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                    }
                }
            }

            // 统一长条液态玻璃排序分段器（支持拖动与水滴膨大出框）+ 同系全胶囊频道筛选
            item(key = "filters") {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    val sortKeys = remember { listOf("latest", "hot", "featured") }
                    val sortLabels = remember { listOf(HeikaLocale.t("最新"), HeikaLocale.t("最热"), HeikaLocale.t("精选")) }
                    HeikaLiquidSegmentedBar(
                        labels = sortLabels,
                        selectedIndex = sortKeys.indexOf(state.sort).coerceAtLeast(0),
                        onSelect = { idx -> viewModel.load(topicName, sort = sortKeys[idx], channel = state.channel) },
                        hazeState = hazeState,
                        height = 34.dp,
                        fontSize = 12.sp,
                        modifier = Modifier.width(168.dp),
                    )

                    Spacer(Modifier.weight(1f))

                    Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                        listOf("all" to HeikaLocale.t("全部"), "community" to HeikaLocale.t("社区"), "ai" to "AI").forEach { (key, label) ->
                            val active = state.channel == key
                            val chInteraction = remember(key) { MutableInteractionSource() }
                            val chPressed by chInteraction.collectIsPressedAsState()
                            Box(
                                modifier = Modifier
                                    .height(28.dp)
                                    .heikaElasticPress(chPressed, inflateOnPress = true, glowShape = RoundedCornerShape(999.dp), inflateAmount = 0.12f)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (active) (if (dark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.08f)) else Color.Transparent)
                                    .border(0.6.dp, if (active) hairline else Color.Transparent, RoundedCornerShape(999.dp))
                                    .clickable(interactionSource = chInteraction, indication = null) { viewModel.load(topicName, sort = state.sort, channel = key) }
                                    .padding(horizontal = 9.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = label,
                                    color = if (active) onBg else muted,
                                    fontSize = 11.5.sp,
                                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                )
                            }
                        }
                    }
                }
            }

            // 作品双列方格（16:10 封面不裁字）
            if (state.loading && state.items.isEmpty()) {
                item(key = "loading") {
                    Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(26.dp), color = onBg)
                    }
                }
            } else if (state.error != null && state.items.isEmpty()) {
                item(key = "error") {
                    val rawErr = state.error.orEmpty()
                    val friendlyMsg = if (rawErr.contains("404") || rawErr.contains("不存在")) {
                        "暂时找不到这个话题，可能尚未创建或已被合并"
                    } else {
                        "内容加载遇到一点问题，请稍后重试"
                    }
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 20.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(cardBg)
                            .border(0.6.dp, hairline, RoundedCornerShape(14.dp))
                            .padding(horizontal = 20.dp, vertical = 32.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text(friendlyMsg, color = muted, fontSize = 13.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(
                                modifier = Modifier
                                    .height(34.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (dark) Color(0xFFECEEF2) else Color(0xFF14161B))
                                    .clickable { viewModel.load(topicName) }
                                    .padding(horizontal = 16.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(HeikaLocale.t("重新加载"), color = if (dark) Color(0xFF0E1014) else Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                            Box(
                                modifier = Modifier
                                    .height(34.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .border(0.6.dp, hairline, RoundedCornerShape(999.dp))
                                    .clickable(onClick = onBack)
                                    .padding(horizontal = 16.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(HeikaLocale.t("返回上一页"), color = onBg, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                    }
                }
            } else if (state.items.isEmpty()) {
                item(key = "empty") {
                    Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), contentAlignment = Alignment.Center) {
                        Text(HeikaLocale.t("该话题下暂无公开内容"), color = muted, fontSize = 13.sp)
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
                                .clip(RoundedCornerShape(999.dp))
                                .background(cardBg)
                                .border(0.6.dp, hairline, RoundedCornerShape(999.dp))
                                .clickable(enabled = !state.loadingMore) { viewModel.load(topicName, append = true) }
                                .padding(vertical = 11.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = if (state.loadingMore) HeikaLocale.t("正在加载…") else "加载更多",
                                color = onBg,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                    }
                }
            }
        }

        // 悬浮液态玻璃顶栏（返回 + 自定义封面[有权限时] + 站内分享面板）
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
                Icon(HeikaIcons.Back, contentDescription = HeikaLocale.t("返回"), tint = onBg, modifier = Modifier.size(18.dp))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                if (topic?.canEditCover == true) {
                    HeikaLiquidGlassBox(
                        hazeState = hazeState,
                        tier = LiquidGlassTier.Navigation,
                        shape = CircleShape,
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .size(38.dp)
                            .clip(CircleShape)
                            .clickable {
                                coverDialogOpen = true
                                viewModel.loadCoverCandidates()
                            },
                    ) {
                        Icon(HeikaIcons.Image, contentDescription = HeikaLocale.t("自定义封面"), tint = onBg, modifier = Modifier.size(17.dp))
                    }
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
                            val shareUrl = "https://heika.cloud/topic/${Uri.encode(displayTitle)}"
                            HeikaShareBus.open(
                                HeikaSharePayload(
                                    sheetTitle = "分享话题",
                                    title = "#$displayTitle",
                                    subtitle = HeikaLocale.t("${topic?.postCount ?: 0} 篇内容 · ${topic?.followerCount ?: 0} 人订阅"),
                                    badge = HeikaLocale.t("话题"),
                                    thumbUrl = topic?.coverUrl,
                                    shareUrl = shareUrl,
                                    shareText = "来黑卡看看话题 #$displayTitle\n$shareUrl",
                                    resourceType = "topic",
                                    resourceId = (topic?.id ?: 0).takeIf { it > 0 }?.toString() ?: displayTitle,
                                ),
                            )
                        },
                ) {
                    Icon(HeikaIcons.Share, contentDescription = HeikaLocale.t("分享话题"), tint = onBg, modifier = Modifier.size(18.dp))
                }
            }
        }
    }

    if (coverDialogOpen && topic != null) {
        TopicCoverDialog(
            topic = topic,
            candidates = state.coverCandidates,
            busy = state.coverBusy,
            dark = dark,
            onBg = onBg,
            muted = muted,
            hairline = hairline,
            onDismiss = { coverDialogOpen = false },
            onSelectPreset = { presetItem, desc ->
                viewModel.saveCoverPreset(presetItem.id, presetItem.accentHex, desc) { coverDialogOpen = false }
            },
            onSelectCandidate = { cand, desc ->
                viewModel.saveCoverPost(cand, desc) { coverDialogOpen = false }
            },
            onReset = {
                viewModel.resetCover { coverDialogOpen = false }
            },
        )
    }
}

@Composable
private fun TopicCoverDialog(
    topic: TopicSummary,
    candidates: List<TopicCoverCandidate>,
    busy: Boolean,
    dark: Boolean,
    onBg: Color,
    muted: Color,
    hairline: Color,
    onDismiss: () -> Unit,
    onSelectPreset: (TopicCoverPreset, String) -> Unit,
    onSelectCandidate: (TopicCoverCandidate, String) -> Unit,
    onReset: () -> Unit,
) {
    var desc by remember(topic.id) { mutableStateOf(topic.description) }
    val surface = if (dark) Color(0xFF14161B) else Color.White
    Dialog(onDismissRequest = onDismiss) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(18.dp))
                .background(surface)
                .border(0.8.dp, hairline, RoundedCornerShape(18.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text(HeikaLocale.t("自定义话题封面"), color = onBg, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭"), tint = muted, modifier = Modifier.size(18.dp).clickable(onClick = onDismiss))
            }
            if (candidates.isNotEmpty()) {
                Text(HeikaLocale.t("选择作品图"), color = muted, fontSize = 11.5.sp)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(candidates, key = { it.postId }) { cand ->
                        AsyncImage(
                            model = cand.coverUrl,
                            imageLoader = LocalHeikaImageLoader.current,
                            contentDescription = cand.title,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .size(width = 88.dp, height = 56.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .border(0.6.dp, hairline, RoundedCornerShape(8.dp))
                                .clickable(enabled = !busy) { onSelectCandidate(cand, desc) },
                        )
                    }
                }
            }
            Text(HeikaLocale.t("预设氛围"), color = muted, fontSize = 11.5.sp)
            Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                topicCoverPresets.chunked(2).forEach { pair ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        pair.forEach { preset ->
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(42.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Brush.horizontalGradient(listOf(preset.start, preset.end)))
                                    .border(0.6.dp, hairline, RoundedCornerShape(10.dp))
                                    .clickable(enabled = !busy) { onSelectPreset(preset, desc) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(preset.label, color = Color(0xFFF2F3F5), fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                    }
                }
            }
            OutlinedTextField(
                value = desc,
                onValueChange = { if (it.length <= 120) desc = it },
                placeholder = { Text(HeikaLocale.t("可选：一句话简介"), fontSize = 12.sp) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Box(
                    modifier = Modifier
                        .height(34.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .border(0.7.dp, hairline, RoundedCornerShape(999.dp))
                        .clickable(enabled = !busy, onClick = onReset)
                        .padding(horizontal = 14.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(HeikaLocale.t("恢复默认"), color = muted, fontSize = 12.sp)
                }
                Box(
                    modifier = Modifier
                        .height(34.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(if (dark) Color.White else Color(0xFF1C1C1E))
                        .clickable(onClick = onDismiss)
                        .padding(horizontal = 16.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(HeikaLocale.t("完成"), color = if (dark) Color.Black else Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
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
            .clip(RoundedCornerShape(12.dp))
            .background(cardBg)
            .border(0.6.dp, hairline, RoundedCornerShape(12.dp))
            .clickable(onClick = onClick),
    ) {
        val cover = post.thumbnails.firstOrNull() ?: post.images.firstOrNull() ?: post.videoPoster
        if (!cover.isNullOrBlank()) {
            Box(modifier = Modifier.fillMaxWidth().aspectRatio(1.6f).background(Color(0xFF1A1C21))) {
                AsyncImage(
                    model = cover,
                    imageLoader = LocalHeikaImageLoader.current,
                    contentDescription = post.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
                post.tag.takeIf { it.isNotBlank() }?.let { tag ->
                    Text(
                        text = tag,
                        color = Color.White,
                        fontSize = 9.5.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier
                            .align(Alignment.TopStart)
                            .padding(6.dp)
                            .clip(RoundedCornerShape(5.dp))
                            .background(Color(0xB8101115))
                            .padding(horizontal = 6.dp, vertical = 1.5.dp),
                    )
                }
                if (post.videos.isNotEmpty()) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.Center)
                            .size(30.dp)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.56f))
                            .border(0.7.dp, Color.White.copy(alpha = 0.28f), CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(HeikaIcons.Play, contentDescription = HeikaLocale.t("视频"), tint = Color.White, modifier = Modifier.size(14.dp))
                    }
                }
            }
        } else {
            val isVideo = post.videos.isNotEmpty()
            val excerpt = post.body
                .replace(Regex("!\\[[^\\]]*]\\([^)]*\\)"), "")
                .replace(Regex("\\[([^\\]]*)]\\([^)]*\\)"), "$1")
                .replace(Regex("[#>*_`~]+"), "")
                .trim()
                .ifBlank { post.title }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(1.6f)
                    .background(
                        Brush.linearGradient(
                            if (isVideo) listOf(Color(0xFF1A1D24), Color(0xFF111317))
                            else listOf(Color(0xFF181B21), Color(0xFF121418)),
                        ),
                    )
                    .padding(10.dp),
            ) {
                Row(
                    modifier = Modifier.align(Alignment.TopStart),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Text(
                        text = post.tag.takeIf { it.isNotBlank() } ?: if (isVideo) "视频" else "图文",
                        color = Color.White.copy(alpha = 0.72f),
                        fontSize = 9.5.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier
                            .clip(RoundedCornerShape(4.dp))
                            .background(Color.White.copy(alpha = 0.08f))
                            .padding(horizontal = 5.dp, vertical = 1.5.dp),
                    )
                }
                if (isVideo) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.Center)
                            .size(34.dp)
                            .clip(CircleShape)
                            .background(Color.White.copy(alpha = 0.12f))
                            .border(0.7.dp, Color.White.copy(alpha = 0.20f), CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(HeikaIcons.Play, contentDescription = HeikaLocale.t("视频"), tint = Color.White.copy(alpha = 0.90f), modifier = Modifier.size(16.dp))
                    }
                } else {
                    Text(
                        text = excerpt,
                        color = Color.White.copy(alpha = 0.80f),
                        fontSize = 11.5.sp,
                        lineHeight = 16.sp,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.align(Alignment.CenterStart).padding(top = 12.dp),
                    )
                }
            }
        }
        Column(
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(
                text = post.title.ifBlank { HeikaLocale.t("无标题作品") },
                color = onBg,
                fontSize = 12.5.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                lineHeight = 16.sp,
            )
            Text(
                text = post.author.ifBlank { HeikaLocale.t("黑卡创作者") },
                color = muted,
                fontSize = 10.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
