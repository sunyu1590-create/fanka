package com.heika.nativeapp.feature.topics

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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import coil3.compose.AsyncImage
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.TopicSummary
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.HeikaLiquidSegmentedBar
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaTopicIcon
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.TopicIconSize
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import javax.inject.Inject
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
                _state.update { it.copy(loading = false, error = err.message ?: "话题加载失败") }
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
                    HeikaNoticeBus.show(if (next) "已订阅 #${topic.name}" else "已取消订阅 #${topic.name}")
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
                    HeikaNoticeBus.show(err.message ?: "操作失败，请先登录")
                }
        }
    }

    fun createTopic(rawName: String, onCreated: (String) -> Unit) {
        val clean = rawName.trim().removePrefix("#").trim()
        if (clean.length < 2 || clean.length > 24) {
            HeikaNoticeBus.show("话题名称须为 2–24 个字")
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(creating = true) }
            runCatching { repository.createTopic(clean) }
                .onSuccess { created ->
                    _state.update { it.copy(creating = false) }
                    HeikaNoticeBus.show("已创建话题 #${created.name.ifBlank { clean }}")
                    load()
                    onCreated(created.name.ifBlank { clean })
                }
                .onFailure { err ->
                    _state.update { it.copy(creating = false) }
                    HeikaNoticeBus.show(err.message ?: "创建话题失败，请确认已登录")
                }
        }
    }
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
    val cardBg = if (dark) Color(0xFF14161B) else Color(0xFFF6F7F9)

    Box(modifier = Modifier.fillMaxSize().background(bg)) {
        LazyColumn(
            modifier = Modifier.fillMaxSize().hazeSource(hazeState),
            contentPadding = PaddingValues(top = 128.dp, bottom = 36.dp, start = 16.dp, end = 16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // 搜索栏
            item(key = "search-bar") {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(bottom = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = state.query,
                        onValueChange = { viewModel.setQuery(it) },
                        placeholder = { Text("搜索话题名称…", fontSize = 13.sp) },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.weight(1f),
                    )
                    Box(
                        modifier = Modifier
                            .height(50.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (dark) Color(0xFF232730) else Color(0xFF1C1E22))
                            .clickable { viewModel.load() }
                            .padding(horizontal = 16.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("搜索", color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    }
                }
            }

            // Tab 切换：热门 / 已订阅 / 最新（统一液态玻璃分段条，支持拖动与水滴膨大出框）
            item(key = "tabs") {
                val tabKeys = remember { listOf("hot", "followed", "latest") }
                val tabLabels = remember { listOf("热门", "已订阅", "最新") }
                HeikaLiquidSegmentedBar(
                    labels = tabLabels,
                    selectedIndex = tabKeys.indexOf(state.tab).coerceAtLeast(0),
                    onSelect = { idx -> viewModel.setTab(tabKeys[idx]) },
                    hazeState = hazeState,
                    height = 38.dp,
                    fontSize = 12.5.sp,
                    modifier = Modifier.fillMaxWidth().padding(bottom = 4.dp),
                )
            }

            if (state.loading) {
                item(key = "loading") {
                    Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(26.dp), color = onBg)
                    }
                }
            } else if (state.error != null) {
                item(key = "error") {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 40.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(state.error ?: "加载失败", color = muted, fontSize = 13.sp)
                        Text(
                            "点击重试",
                            color = onBg,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(cardBg).clickable { viewModel.load() }.padding(horizontal = 16.dp, vertical = 7.dp),
                        )
                    }
                }
            } else if (state.items.isEmpty()) {
                item(key = "empty") {
                    Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), contentAlignment = Alignment.Center) {
                        Text(
                            if (state.tab == "followed") "还没有订阅任何话题" else "暂无匹配话题",
                            color = muted,
                            fontSize = 13.sp,
                        )
                    }
                }
            } else {
                items(state.items, key = { "${it.id}_${it.name}" }) { topic ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(cardBg)
                            .border(0.6.dp, hairline, RoundedCornerShape(16.dp))
                            .clickable { onOpenTopic(topic.name) }
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        if (!topic.coverUrl.isNullOrBlank()) {
                            AsyncImage(
                                model = topic.coverUrl,
                                imageLoader = LocalHeikaImageLoader.current,
                                contentDescription = topic.name,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .size(44.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .border(0.6.dp, hairline, RoundedCornerShape(12.dp)),
                            )
                        } else {
                            HeikaTopicIcon(name = topic.name, iconKey = topic.iconKey, size = TopicIconSize.Lg)
                        }
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(
                                text = topic.name,
                                color = onBg,
                                fontSize = 14.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = "${topic.postCount} 篇内容 · ${topic.followerCount} 人订阅",
                                color = muted,
                                fontSize = 11.5.sp,
                                maxLines = 1,
                            )
                        }
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(
                                    if (topic.following) (if (dark) Color.White.copy(alpha = 0.12f) else Color.Black.copy(alpha = 0.08f))
                                    else (if (dark) Color.White else Color(0xFF1C1C1E)),
                                )
                                .clickable { viewModel.toggleFollow(topic) }
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                        ) {
                            Text(
                                text = if (topic.following) "已订阅" else "订阅",
                                color = if (topic.following) onBg else (if (dark) Color.Black else Color.White),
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
                Icon(HeikaIcons.Back, contentDescription = "返回", tint = onBg, modifier = Modifier.size(18.dp))
            }
            Text("话题广场", color = onBg, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                tier = LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(999.dp),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                contentAlignment = Alignment.Center,
                modifier = Modifier.clip(RoundedCornerShape(999.dp)).clickable { showCreateDialog = true },
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Icon(HeikaIcons.Add, contentDescription = "新建话题", tint = onBg, modifier = Modifier.size(14.dp))
                    Text("新建", color = onBg, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
            }
        }

        if (showCreateDialog) {
            AlertDialog(
                onDismissRequest = { if (!state.creating) showCreateDialog = false },
                title = { Text("新建自定义话题") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("请输入 2–24 个字的话题名称，无需输入 # 号。", fontSize = 12.sp, color = muted)
                        OutlinedTextField(
                            value = newTopicName,
                            onValueChange = { newTopicName = it.take(24) },
                            placeholder = { Text("例如：桌面美学") },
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
                    ) { Text(if (state.creating) "创建中…" else "创建并进入") }
                },
                dismissButton = {
                    TextButton(enabled = !state.creating, onClick = { showCreateDialog = false }) { Text("取消") }
                },
            )
        }
    }
}
