package com.heika.nativeapp.feature.topics

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.TopicSummary
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidSegmentedBar
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import javax.inject.Inject
import kotlin.math.abs
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class TopicsHubState(
    val loading: Boolean = true,
    val tab: String = "hot", // hot | followed | latest
    val query: String = "",
    val items: List<TopicSummary> = emptyList(),
    val error: String? = null,
    val creating: Boolean = false,
)

@HiltViewModel
class TopicsHubViewModel @Inject constructor(
    private val repository: HeikaRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(TopicsHubState())
    val state: StateFlow<TopicsHubState> = _state.asStateFlow()

    fun setTab(tab: String) {
        if (_state.value.tab == tab && !_state.value.loading) return
        _state.update { it.copy(tab = tab) }
        load()
    }

    fun setQuery(q: String) {
        _state.update { it.copy(query = q) }
    }

    fun load(initialTab: String? = null) {
        if (initialTab != null) _state.update { it.copy(tab = initialTab) }
        val s = _state.value
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(loading = true, error = null) }
            runCatching {
                when (s.tab) {
                    "followed" -> if (s.query.isBlank()) repository.fetchFollowedTopics()
                    else repository.fetchTopics(query = s.query, followed = true)
                    "latest" -> repository.fetchTopics(query = s.query, sort = "latest")
                    else -> repository.fetchTopics(query = s.query, sort = "hot")
                }
            }.onSuccess { list ->
                _state.update { it.copy(loading = false, items = list) }
            }.onFailure { err ->
                _state.update { it.copy(loading = false, error = err.message ?: HeikaLocale.t("话题加载失败")) }
            }
        }
    }

    fun toggleFollow(topic: TopicSummary) {
        val next = !topic.following
        // 乐观更新
        _state.update { st ->
            st.copy(
                items = st.items.map {
                    if (it.id == topic.id) it.copy(
                        following = next,
                        followerCount = (it.followerCount + if (next) 1 else -1).coerceAtLeast(0),
                    ) else it
                },
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.toggleTopicFollow(topic.id, next) }
                .onSuccess {
                    HeikaNoticeBus.show(if (next) HeikaLocale.t("已订阅 #${topic.name}") else HeikaLocale.t("已取消订阅 #${topic.name}"))
                }
                .onFailure { err ->
                    // 回滚
                    _state.update { st ->
                        st.copy(
                            items = st.items.map {
                                if (it.id == topic.id) topic else it
                            },
                        )
                    }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("操作失败，请先登录"))
                }
        }
    }

    fun createTopic(rawName: String, onCreated: (String) -> Unit) {
        val clean = rawName.trim().removePrefix("#").trim()
        if (clean.length < 2 || clean.length > 24) {
            HeikaNoticeBus.show(HeikaLocale.t("话题名称须为 2–24 个字"))
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(creating = true) }
            runCatching { repository.createTopic(clean) }
                .onSuccess { created ->
                    _state.update { it.copy(creating = false) }
                    HeikaNoticeBus.show(HeikaLocale.t("已创建话题 #${created.name.ifBlank { clean }}"))
                    load()
                    onCreated(created.name.ifBlank { clean })
                }
                .onFailure { err ->
                    _state.update { it.copy(creating = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("创建话题失败，请确认已登录"))
                }
        }
    }
}

private val TOPIC_TINTS_DARK = listOf(
    Color(0xFFC8A86B) to Color(0xFF282217),
    Color(0xFF7CA7D9) to Color(0xFF17202B),
    Color(0xFF81B99A) to Color(0xFF16241D),
    Color(0xFFB394D4) to Color(0xFF211A29),
    Color(0xFFD6907C) to Color(0xFF2A1B17),
    Color(0xFF72B5BE) to Color(0xFF152427),
)

private val TOPIC_TINTS_LIGHT = listOf(
    Color(0xFF9E7B3B) to Color(0xFFF6EFE1),
    Color(0xFF3E6CA3) to Color(0xFFE9F1FA),
    Color(0xFF3A7A58) to Color(0xFFE8F4ED),
    Color(0xFF7352A1) to Color(0xFFF1EBF8),
    Color(0xFFA85C45) to Color(0xFFF9ECE8),
    Color(0xFF2F7883) to Color(0xFFE7F3F5),
)

private fun topicTintPair(topic: TopicSummary, dark: Boolean): Pair<Color, Color> {
    val palette = if (dark) TOPIC_TINTS_DARK else TOPIC_TINTS_LIGHT
    val seed = abs((topic.name.hashCode() * 31) + topic.id)
    return palette[seed % palette.size]
}

@Composable
fun TopicsHubScreen(
    initialTab: String = "hot",
    onBack: () -> Unit,
    onOpenTopic: (String) -> Unit,
    viewModel: TopicsHubViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val hazeState = rememberHazeState()
    val focusManager = LocalFocusManager.current
    val dark = LocalHeikaDark.current
    var showCreateDialog by remember { mutableStateOf(false) }
    var newTopicName by remember { mutableStateOf("") }

    LaunchedEffect(initialTab) {
        viewModel.load(initialTab = initialTab.takeIf { it in setOf("hot", "followed", "latest") } ?: "hot")
    }

    val bg = MaterialTheme.colorScheme.background
    val onBg = MaterialTheme.colorScheme.onBackground
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    val cardBg = if (dark) Color(0xFF14161B) else Color(0xFFFFFFFF)
    val inputBg = if (dark) Color(0xFF171A20) else Color(0xFFECEAE4)
    val gold = Color(0xFFC8A86B)

    Box(modifier = Modifier.fillMaxSize().background(bg)) {
        LazyColumn(
            modifier = Modifier.fillMaxSize().hazeSource(hazeState),
            contentPadding = PaddingValues(top = 122.dp, bottom = 36.dp, start = 16.dp, end = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // 紧凑一体化搜索胶囊
            item(key = "search-bar") {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(44.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(inputBg)
                        .border(0.6.dp, hairline, RoundedCornerShape(999.dp))
                        .padding(start = 14.dp, end = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        imageVector = HeikaIcons.Search,
                        contentDescription = HeikaLocale.t("搜索话题"),
                        tint = muted,
                        modifier = Modifier.size(16.dp),
                    )
                    Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                        if (state.query.isEmpty()) {
                            Text(
                                text = HeikaLocale.t("搜索感兴趣的话题…"),
                                color = muted,
                                fontSize = 13.sp,
                                maxLines = 1,
                            )
                        }
                        BasicTextField(
                            value = state.query,
                            onValueChange = { viewModel.setQuery(it) },
                            singleLine = true,
                            textStyle = TextStyle(color = onBg, fontSize = 13.5.sp, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                            cursorBrush = SolidColor(gold),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                            keyboardActions = KeyboardActions(
                                onSearch = {
                                    focusManager.clearFocus()
                                    viewModel.load()
                                },
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    if (state.query.isNotEmpty()) {
                        Box(
                            modifier = Modifier
                                .size(22.dp)
                                .clip(CircleShape)
                                .background(if (dark) Color.White.copy(alpha = 0.12f) else Color.Black.copy(alpha = 0.08f))
                                .clickable {
                                    viewModel.setQuery("")
                                    viewModel.load()
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = HeikaIcons.Close,
                                contentDescription = HeikaLocale.t("清除"),
                                tint = muted,
                                modifier = Modifier.size(12.dp),
                            )
                        }
                    }
                    Box(
                        modifier = Modifier
                            .height(34.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (dark) Color(0xFF2B2F39) else Color(0xFF1F2126))
                            .clickable {
                                focusManager.clearFocus()
                                viewModel.load()
                            }
                            .padding(horizontal = 14.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = HeikaLocale.t("搜索"),
                            color = Color.White,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }

            // Tab 切换：热门 / 已订阅 / 最新（统一液态玻璃分段条）
            item(key = "tabs") {
                val tabKeys = remember { listOf("hot", "followed", "latest") }
                val tabLabels = remember { listOf(HeikaLocale.t("热门"), HeikaLocale.t("已订阅"), HeikaLocale.t("最新")) }
                HeikaLiquidSegmentedBar(
                    labels = tabLabels,
                    selectedIndex = tabKeys.indexOf(state.tab).coerceAtLeast(0),
                    onSelect = { idx -> viewModel.setTab(tabKeys[idx]) },
                    hazeState = hazeState,
                    height = 38.dp,
                    fontSize = 12.5.sp,
                    modifier = Modifier.fillMaxWidth().padding(top = 2.dp, bottom = 4.dp),
                )
            }

            if (state.loading) {
                item(key = "loading") {
                    Box(Modifier.fillMaxWidth().padding(vertical = 56.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(24.dp), color = gold)
                    }
                }
            } else if (state.error != null) {
                item(key = "error") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(18.dp))
                            .background(cardBg)
                            .border(0.6.dp, hairline, RoundedCornerShape(18.dp))
                            .padding(vertical = 36.dp, horizontal = 20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text(state.error ?: HeikaLocale.t("话题加载失败"), color = muted, fontSize = 13.sp)
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (dark) Color.White.copy(alpha = 0.12f) else Color.Black.copy(alpha = 0.08f))
                                .clickable { viewModel.load() }
                                .padding(horizontal = 18.dp, vertical = 8.dp),
                        ) {
                            Text(HeikaLocale.t("重新加载"), color = onBg, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            } else if (state.items.isEmpty()) {
                item(key = "empty") {
                    val isFollowedTab = state.tab == "followed"
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 8.dp)
                            .clip(RoundedCornerShape(20.dp))
                            .background(cardBg)
                            .border(0.6.dp, hairline, RoundedCornerShape(20.dp))
                            .padding(vertical = 42.dp, horizontal = 24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(50.dp)
                                .clip(RoundedCornerShape(15.dp))
                                .background(gold.copy(alpha = if (dark) 0.14f else 0.12f))
                                .border(0.6.dp, gold.copy(alpha = 0.34f), RoundedCornerShape(15.dp)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "#",
                                color = gold,
                                fontSize = 24.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                        Text(
                            text = if (isFollowedTab) HeikaLocale.t("还没有订阅任何话题") else HeikaLocale.t("暂无匹配话题"),
                            color = onBg,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = if (isFollowedTab) HeikaLocale.t("订阅感兴趣的话题后，新作品与共创活动会在这里聚合展示。") else "试试更换关键词，或点击右上角新建自定义话题。",
                            color = muted,
                            fontSize = 12.sp,
                            lineHeight = 18.sp,
                        )
                        if (isFollowedTab) {
                            Spacer(Modifier.height(2.dp))
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(gold)
                                    .clickable { viewModel.setTab("hot") }
                                    .padding(horizontal = 20.dp, vertical = 9.dp),
                            ) {
                                Text(
                                    text = HeikaLocale.t("去逛热门话题"),
                                    color = Color(0xFF14120E),
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                }
            } else {
                itemsIndexed(
                    items = state.items,
                    key = { index, it -> "topic_${index}_${it.id}_${it.name}" },
                ) { _, topic ->
                    val (tintFg, tintBg) = topicTintPair(topic, dark)
                    val displayName = topic.name.ifBlank { "未命名话题" }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(18.dp))
                            .background(cardBg)
                            .border(0.6.dp, hairline, RoundedCornerShape(18.dp))
                            .clickable { onOpenTopic(displayName) }
                            .padding(horizontal = 13.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        if (!topic.coverUrl.isNullOrBlank()) {
                            AsyncImage(
                                model = topic.coverUrl,
                                imageLoader = LocalHeikaImageLoader.current,
                                contentDescription = displayName,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .size(46.dp)
                                    .clip(RoundedCornerShape(13.dp))
                                    .border(0.6.dp, hairline, RoundedCornerShape(13.dp)),
                            )
                        } else {
                            Box(
                                modifier = Modifier
                                    .size(46.dp)
                                    .clip(RoundedCornerShape(13.dp))
                                    .background(tintBg)
                                    .border(0.6.dp, tintFg.copy(alpha = if (dark) 0.24f else 0.18f), RoundedCornerShape(13.dp)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = "#",
                                    color = tintFg,
                                    fontSize = 21.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }

                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(
                                    text = displayName,
                                    color = onBg,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f, fill = false),
                                )
                                if (topic.isCustom) {
                                    Text(
                                        text = HeikaLocale.t("共创"),
                                        color = tintFg,
                                        fontSize = 9.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(5.dp))
                                            .background(tintBg)
                                            .padding(horizontal = 5.dp, vertical = 1.dp),
                                    )
                                }
                            }
                            if (topic.description.isNotBlank()) {
                                Text(
                                    text = topic.description,
                                    color = muted.copy(alpha = 0.88f),
                                    fontSize = 11.5.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Text(
                                text = HeikaLocale.t("${topic.postCount} 篇内容 · ${topic.followerCount} 人订阅"),
                                color = muted,
                                fontSize = 11.sp,
                                maxLines = 1,
                            )
                        }

                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(
                                    if (topic.following) {
                                        if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.06f)
                                    } else {
                                        if (dark) Color(0xFFF3F1EC) else Color(0xFF1A1B1F)
                                    },
                                )
                                .border(
                                    width = if (topic.following) 0.6.dp else 0.dp,
                                    color = if (topic.following) hairline else Color.Transparent,
                                    shape = RoundedCornerShape(999.dp),
                                )
                                .clickable { viewModel.toggleFollow(topic) }
                                .padding(horizontal = 13.dp, vertical = 6.5.dp),
                        ) {
                            Text(
                                text = if (topic.following) HeikaLocale.t("已订阅") else HeikaLocale.t("订阅"),
                                color = if (topic.following) muted else if (dark) Color(0xFF151517) else Color.White,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }

        // 顶部悬浮液态玻璃导航栏
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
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
            Text(HeikaLocale.t("话题广场"), color = onBg, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                tier = LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(999.dp),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                contentAlignment = Alignment.Center,
                modifier = Modifier.clip(RoundedCornerShape(999.dp)).clickable { showCreateDialog = true },
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Icon(HeikaIcons.Add, contentDescription = HeikaLocale.t("新建话题"), tint = onBg, modifier = Modifier.size(14.dp))
                    Text(HeikaLocale.t("新建"), color = onBg, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
            }
        }

        if (showCreateDialog) {
            AlertDialog(
                onDismissRequest = { if (!state.creating) showCreateDialog = false },
                title = { Text(HeikaLocale.t("新建自定义话题")) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(HeikaLocale.t("请输入 2–24 个字的话题名称，无需输入 # 号。"), fontSize = 12.sp, color = muted)
                        OutlinedTextField(
                            value = newTopicName,
                            onValueChange = { newTopicName = it.take(24) },
                            placeholder = { Text(HeikaLocale.t("例如：桌面美学")) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                },
                confirmButton = {
                    TextButton(
                        enabled = !state.creating && newTopicName.trim().length >= 2,
                        onClick = {
                            viewModel.createTopic(newTopicName) { createdName ->
                                showCreateDialog = false
                                newTopicName = ""
                                onOpenTopic(createdName)
                            }
                        },
                    ) { Text(if (state.creating) HeikaLocale.t("创建中…") else HeikaLocale.t("创建并进入")) }
                },
                dismissButton = {
                    TextButton(enabled = !state.creating, onClick = { showCreateDialog = false }) { Text(HeikaLocale.t("取消")) }
                },
            )
        }
    }
}
