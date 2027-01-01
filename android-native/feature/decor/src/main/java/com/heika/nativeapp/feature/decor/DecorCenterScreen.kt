package com.heika.nativeapp.feature.decor

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.heika.nativeapp.data.DecorConfig
import com.heika.nativeapp.data.DecorThemeItem
import com.heika.nativeapp.data.OfficialDecorPresets
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaGlassHeaderAction
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidSegmentedBar
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.tr

/* ---- 全部改为 @Composable 读取，切换中英文时立即重组 ---- */

@Composable
private fun mainTabs(): List<Pair<String, String>> = listOf(
    "discover" to tr("发现装扮", "Discover"),
    "mine" to tr("我的装扮", "My Looks"),
    "studio" to tr("创作工坊", "Studio"),
)

@Composable
private fun discoverSections(): List<Pair<String, String>> = listOf(
    "official" to tr("官方精选", "Official"),
    "community" to tr("玩家工坊", "Community"),
)

@Composable
private fun mineSections(): List<Pair<String, String>> = listOf(
    "active" to tr("正在使用", "Active"),
    "favorite" to tr("我的收藏", "Saved"),
    "submissions" to tr("我的投稿", "Submissions"),
)

@Composable
private fun statusLabel(status: String): String = when (status) {
    "pending" -> tr("审核中", "Pending")
    "approved" -> tr("已上架", "Live")
    "rejected" -> tr("需修改", "Needs edit")
    "delisted" -> tr("已下架", "Removed")
    else -> status
}

private fun resolveTab(initial: String) = when (initial) {
    "studio", "bottom", "card" -> "studio"
    "mine", "submissions" -> "mine"
    else -> "discover"
}

private fun resolveDiscover(initial: String) = if (initial == "community") "community" else "official"

private fun resolveMine(initial: String) = if (initial == "submissions") "submissions" else "active"

/**
 * 装扮中心：官方预设 / 玩家工坊 / 我的装扮 / 我的投稿 / 创作工坊。
 * - 所有文案响应语言实时切换；
 * - 发现装扮支持关键词搜索与 `全部 / 底栏 / 卡片` 筛选；
 * - 工作室带未保存退出确认（系统返回键与顶部返回按钮均生效）。
 */
@Composable
fun DecorCenterScreen(
    initialTab: String = "official",
    studioKind: String = "bottom",
    onBack: () -> Unit,
) {
    val viewModel: DecorCenterViewModel = hiltViewModel()
    val official by viewModel.official.collectAsState()
    val community by viewModel.community.collectAsState()
    val mine by viewModel.mine.collectAsState()
    val favorites by viewModel.favorites.collectAsState()
    val applied by viewModel.applied.collectAsState()
    val dirty by viewModel.dirty.collectAsState()
    val busy by viewModel.busy.collectAsState()

    var tab by remember { mutableStateOf(resolveTab(initialTab)) }
    var discoverSection by remember { mutableStateOf(resolveDiscover(initialTab)) }
    var mineSection by remember { mutableStateOf(resolveMine(initialTab)) }
    var discoverQuery by remember { mutableStateOf("") }
    var discoverKindFilter by remember { mutableStateOf("all") }
    var detailId by remember { mutableStateOf<String?>(null) }
    var detailFallback by remember { mutableStateOf<DecorThemeItem?>(null) }
    var lastDetailItem by remember { mutableStateOf<DecorThemeItem?>(null) }
    var submitOpen by remember { mutableStateOf(false) }
    var exitConfirmOpen by remember { mutableStateOf(false) }

    val detailItem = remember(detailId, detailFallback, official.items, community.items, mine.items, favorites.items) {
        val id = detailId ?: return@remember null
        (official.items + community.items + mine.items + favorites.items).firstOrNull { it.id == id } ?: detailFallback
    }
    LaunchedEffect(detailItem) {
        if (detailItem != null) lastDetailItem = detailItem
    }

    val requestExit: () -> Unit = {
        when {
            submitOpen -> submitOpen = false
            detailId != null -> { detailId = null; detailFallback = null }
            tab == "studio" && dirty -> exitConfirmOpen = true
            else -> onBack()
        }
    }

    BackHandler(enabled = submitOpen || detailId != null || (tab == "studio" && dirty)) {
        requestExit()
    }

    LaunchedEffect(Unit) {
        viewModel.load("official")
        viewModel.load("mine")
        viewModel.notice.collect { message ->
            val kind = when {
                message.contains("云端同步失败") || message.contains("Cloud sync failed", ignoreCase = true) -> HeikaNoticeKind.WARNING
                message.contains("失败") || message.contains("failed", ignoreCase = true) -> HeikaNoticeKind.ERROR
                message.contains("已保存") || message.contains("已同步") || message.contains("Synced", ignoreCase = true) -> HeikaNoticeKind.SUCCESS
                else -> HeikaNoticeKind.SELECTION
            }
            HeikaNoticeBus.show(message, kind)
        }
    }
    LaunchedEffect(discoverSection) { viewModel.load(discoverSection) }
    LaunchedEffect(mineSection) {
        if (mineSection == "favorite") viewModel.load("favorites")
        if (mineSection == "submissions") viewModel.load("mine")
    }

    val tabs = mainTabs()
    val discoverTabs = discoverSections()
    val mineTabs = mineSections()

    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Column(Modifier.fillMaxSize().statusBarsPadding()) {
        BackHeader(
            title = tr("装扮中心", "Dress-up Center"),
            onBack = requestExit,
            trailing = if (tab == "studio") {
                {
                    HeikaGlassHeaderAction(
                        text = tr("投稿方案", "Submit"),
                        onClick = { submitOpen = true },
                        color = MaterialTheme.colorScheme.primary,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            } else {
                {}
            },
        )

        val tabIndex = tabs.indexOfFirst { it.first == tab }.coerceAtLeast(0)
        Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)) {
            HeikaLiquidSegmentedBar(
                labels = tabs.map { it.second },
                selectedIndex = tabIndex,
                onSelect = { idx ->
                    val next = tabs.getOrNull(idx)?.first ?: return@HeikaLiquidSegmentedBar
                    tab = next
                    detailId = null
                    detailFallback = null
                },
                modifier = Modifier.fillMaxWidth(),
            )
        }

        Box(Modifier.weight(1f)) {
            when (tab) {
                "discover" -> {
                    val activeState = if (discoverSection == "official") official else community
                    val filteredState = remember(activeState, discoverQuery, discoverKindFilter) {
                        val q = discoverQuery.trim().lowercase()
                        val filtered = activeState.items.filter { item ->
                            val matchesKind = when (discoverKindFilter) {
                                "bottom" -> item.kind == "bottom" || item.kind == "bundle"
                                "card" -> item.kind == "card" || item.kind == "bundle"
                                else -> true
                            }
                            val matchesQuery = q.isEmpty() ||
                                item.title.lowercase().contains(q) ||
                                item.description.lowercase().contains(q) ||
                                item.authorName.lowercase().contains(q) ||
                                item.tags.any { it.lowercase().contains(q) }
                            matchesKind && matchesQuery
                        }
                        activeState.copy(items = filtered)
                    }
                    Column(Modifier.fillMaxSize()) {
                        SegmentedRow(discoverTabs, discoverSection) {
                            discoverSection = it
                            detailId = null
                            detailFallback = null
                        }
                        DiscoverFilterBar(
                            query = discoverQuery,
                            onQueryChange = { discoverQuery = it },
                            kindFilter = discoverKindFilter,
                            onKindFilterChange = { discoverKindFilter = it },
                        )
                        ThemeList(
                            state = filteredState,
                            emptyMessage = when {
                                discoverQuery.isNotBlank() || discoverKindFilter != "all" ->
                                    tr("没有符合当前筛选的主题", "No themes match your filter")
                                discoverSection == "official" ->
                                    tr("暂无官方预设", "No official presets yet")
                                else ->
                                    tr("玩家工坊暂时空空的，投稿你的第一套装扮吧", "Community workshop is empty. Submit your first look!")
                            },
                            onOpen = { detailId = it.id; detailFallback = it },
                            onFavorite = { viewModel.toggleFavorite(it) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                "mine" -> Column(Modifier.fillMaxSize()) {
                    SegmentedRow(mineTabs, mineSection) {
                        mineSection = it
                        detailId = null
                        detailFallback = null
                    }
                    when (mineSection) {
                        "active" -> ActiveDecorPanel(
                            config = applied,
                            onEdit = { tab = "studio" },
                            onDiscover = { tab = "discover"; discoverSection = "official" },
                            modifier = Modifier.weight(1f),
                        )
                        "favorite" -> ThemeList(
                            favorites,
                            emptyMessage = tr("还没有收藏主题。在发现装扮里点收藏，就会出现在这里", "No saved themes yet. Save looks from Discover to see them here."),
                            onOpen = { detailId = it.id; detailFallback = it },
                            onFavorite = { viewModel.toggleFavorite(it) },
                            modifier = Modifier.weight(1f),
                        )
                        else -> ThemeList(
                            mine,
                            emptyMessage = tr("还没有投稿。到创作工坊调好装扮后投稿，通过审核就能上架", "No submissions yet. Design a look in Studio and submit it."),
                            onOpen = { detailId = it.id; detailFallback = it },
                            onFavorite = { viewModel.toggleFavorite(it) },
                            onWithdraw = { viewModel.withdraw(it) },
                            showStatus = true,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                else -> Box(Modifier.fillMaxSize()) {
                    DecorStudioContent(viewModel, initialKind = studioKind)
                }
            }
        }
    }

        // 主题详情（独立全屏二级预览页，覆盖标题栏与标签，返回后保留原 tab 与滚动位置）
        AnimatedVisibility(
            visible = detailItem != null,
            enter = slideInHorizontally(tween(220)) { it / 6 } + fadeIn(tween(200)),
            exit = slideOutHorizontally(tween(180)) { it / 6 } + fadeOut(tween(160)),
            modifier = Modifier.fillMaxSize(),
        ) {
            val activeDetail = detailItem ?: lastDetailItem
            if (activeDetail != null) {
                ThemeDetailOverlay(
                    item = activeDetail,
                    busy = busy,
                    onBack = { detailId = null; detailFallback = null },
                    onApply = {
                        viewModel.applyTheme(activeDetail)
                        detailId = null
                        detailFallback = null
                    },
                    onFavorite = { viewModel.toggleFavorite(activeDetail) },
                    onWithdraw = {
                        viewModel.withdraw(activeDetail)
                        detailId = null
                        detailFallback = null
                    },
                )
            }
        }

        if (submitOpen) {
            SubmitThemeDialog(
                busy = busy,
                onClose = { submitOpen = false },
                onSubmit = { title, description, tags, kind ->
                    viewModel.submit(title, description, tags, kind) { ok ->
                        if (ok) {
                            submitOpen = false
                            tab = "mine"
                            mineSection = "submissions"
                        }
                    }
                },
            )
        }

        if (exitConfirmOpen) {
            HeikaAlertDialog(
                onDismissRequest = { exitConfirmOpen = false },
                title = { Text(tr("有未应用的改动", "Unsaved changes"), fontWeight = FontWeight.SemiBold) },
                text = {
                    Text(
                        tr("你在创作工坊里的调整尚未应用。离开前要如何处理？", "Your edits in Studio haven't been applied yet. What would you like to do?"),
                        fontSize = 13.sp,
                    )
                },
                confirmButton = {
                    Column(
                        Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .height(42.dp)
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.primary)
                                .clickable {
                                    viewModel.saveWorking()
                                    exitConfirmOpen = false
                                    onBack()
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                tr("应用并退出", "Apply & exit"),
                                color = MaterialTheme.colorScheme.onPrimary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(
                                Modifier
                                    .weight(1f)
                                    .height(40.dp)
                                    .clip(CircleShape)
                                    .background(MaterialTheme.colorScheme.surfaceVariant)
                                    .clickable { exitConfirmOpen = false },
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    tr("继续编辑", "Keep editing"),
                                    color = MaterialTheme.colorScheme.onBackground,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            }
                            Box(
                                Modifier
                                    .weight(1f)
                                    .height(40.dp)
                                    .clip(CircleShape)
                                    .background(MaterialTheme.colorScheme.error.copy(alpha = 0.12f))
                                    .clickable {
                                        viewModel.discardWorkingChanges()
                                        exitConfirmOpen = false
                                        onBack()
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    tr("放弃改动", "Discard"),
                                    color = MaterialTheme.colorScheme.error,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            }
                        }
                    }
                },
            )
        }
    }
}

/** 发现装扮搜索栏 + `全部 / 底栏 / 卡片` 筛选胶囊。 */
@Composable
private fun DiscoverFilterBar(
    query: String,
    onQueryChange: (String) -> Unit,
    kindFilter: String,
    onKindFilterChange: (String) -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .height(38.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(MaterialTheme.colorScheme.surface)
                .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.25f), RoundedCornerShape(12.dp))
                .padding(horizontal = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                imageVector = HeikaIcons.Search,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(16.dp),
            )
            Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                if (query.isEmpty()) {
                    Text(
                        tr("搜索主题、标签或作者", "Search themes, tags, or creators"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f),
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                BasicTextField(
                    value = query,
                    onValueChange = onQueryChange,
                    singleLine = true,
                    textStyle = TextStyle(color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp),
                    cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (query.isNotEmpty()) {
                Icon(
                    imageVector = HeikaIcons.Close,
                    contentDescription = tr("清除", "Clear"),
                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier
                        .size(16.dp)
                        .clip(CircleShape)
                        .clickable { onQueryChange("") },
                )
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(7.dp), verticalAlignment = Alignment.CenterVertically) {
            listOf(
                "all" to tr("全部", "All"),
                "bottom" to tr("底栏", "Bar"),
                "card" to tr("卡片", "Card"),
            ).forEach { (key, label) ->
                val active = kindFilter == key
                Box(
                    Modifier
                        .clip(CircleShape)
                        .background(if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface)
                        .border(
                            width = 0.75.dp,
                            color = if (active) Color.Transparent else MaterialTheme.colorScheme.outline.copy(alpha = 0.25f),
                            shape = CircleShape,
                        )
                        .clickable { onKindFilterChange(key) }
                        .padding(horizontal = 13.dp, vertical = 5.dp),
                ) {
                    Text(
                        label,
                        color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.5.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}

/** 二级分段控件。 */
@Composable
private fun SegmentedRow(options: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 5.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        options.forEach { (id, label) ->
            val active = selected == id
            Box(
                Modifier
                    .weight(1f)
                    .height(32.dp)
                    .clip(RoundedCornerShape(9.dp))
                    .background(if (active) MaterialTheme.colorScheme.surface else Color.Transparent)
                    .clickable { onSelect(id) },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label,
                    color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 12.sp,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    }
}

/** 「正在使用」：只读展示账号当前生效装扮。 */
@Composable
private fun ActiveDecorPanel(
    config: DecorConfig,
    onEdit: () -> Unit,
    onDiscover: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val isDark = LocalHeikaDark.current
    Column(
        modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 14.dp, vertical = 10.dp),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surface)
                .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.26f), RoundedCornerShape(16.dp))
                .padding(14.dp),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally),
                ) {
                    DecorCardBackPreview(config, dark = isDark, modifier = Modifier.height(176.dp))
                    DecorCardContentPreview(config, dark = isDark, modifier = Modifier.height(176.dp))
                }
                DecorBarPreview(config, dark = isDark, backdropMode = if (isDark) "dark" else "light", modifier = Modifier.fillMaxWidth())
            }
        }
        Text(
            tr("这是账号当前生效的装扮，其他登录设备读到的也是它。调整会先进草稿，确认后才同步。", "This look is active on your account across devices. Edits stay as drafts until you apply."),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 11.5.sp,
            lineHeight = 17.sp,
            modifier = Modifier.padding(top = 12.dp, bottom = 14.dp),
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ActionPill(tr("继续调整", "Edit in Studio"), primary = true, modifier = Modifier.weight(1f), onClick = onEdit)
            ActionPill(tr("换个主题", "Browse themes"), primary = false, modifier = Modifier.weight(1f), onClick = onDiscover)
        }
    }
}

@Composable
private fun ActionPill(label: String, primary: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(
        modifier
            .height(44.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (primary) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            label,
            color = if (primary) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onBackground,
            fontSize = 13.sp,
            fontWeight = if (primary) FontWeight.SemiBold else FontWeight.Medium,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
private fun ThemeList(
    state: DecorThemeListState,
    emptyMessage: String,
    onOpen: (DecorThemeItem) -> Unit,
    onFavorite: (DecorThemeItem) -> Unit,
    onWithdraw: ((DecorThemeItem) -> Unit)? = null,
    showStatus: Boolean = false,
    modifier: Modifier = Modifier,
) {
    if (state.loading) {
        Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
        return
    }
    if (state.error != null) {
        Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(state.error ?: tr("加载失败", "Load failed"), color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
        }
        return
    }
    if (state.items.isEmpty()) {
        Box(modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(emptyMessage, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, modifier = Modifier.padding(28.dp))
        }
        return
    }
    LazyColumn(
        modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        items(state.items, key = { it.id }) { item ->
            ThemeCard(item, showStatus, onOpen, onFavorite, onWithdraw)
        }
    }
}

private fun resolvePreviewConfig(item: DecorThemeItem): DecorConfig {
    return runCatching {
        val cfg = item.config
        val resolved = when {
            cfg.optJSONObject("bottomBar") != null || cfg.optJSONObject("card") != null -> cfg
            cfg.has("preset") -> OfficialDecorPresets.resolveToJson(cfg.optString("preset")) ?: cfg
            else -> cfg
        }
        DecorConfig.fromSettings(resolved)
    }.getOrDefault(DecorConfig.DEFAULT)
}

@Composable
private fun kindLabel(kind: String): String = when (kind) {
    "bottom" -> tr("底栏", "Bar")
    "card" -> tr("卡片", "Card")
    else -> tr("套装", "Bundle")
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ThemeCard(
    item: DecorThemeItem,
    showStatus: Boolean,
    onOpen: (DecorThemeItem) -> Unit,
    onFavorite: (DecorThemeItem) -> Unit,
    onWithdraw: ((DecorThemeItem) -> Unit)?,
) {
    val previewConfig = remember(item.id, item.config.toString()) { resolvePreviewConfig(item) }
    val isDark = LocalHeikaDark.current
    val barPalette = previewConfig.bar.palette(isDark)
    val cardPalette = previewConfig.card.palette(isDark)
    val swatches = remember(previewConfig, isDark, item.kind) {
        when (item.kind) {
            "bottom" -> listOf(barPalette.bg, barPalette.activeIcon, barPalette.border, barPalette.activePill)
            "card" -> listOf(cardPalette.backBg, cardPalette.contentBg, cardPalette.contentBorder, cardPalette.accent)
            else -> listOf(barPalette.bg, barPalette.activeIcon, cardPalette.contentBg, cardPalette.contentBorder)
        }
    }
    val customTags = remember(item.tags) {
        item.tags.map(String::trim).filter(String::isNotBlank).distinct().take(3)
    }

    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.22f), RoundedCornerShape(16.dp))
            .clickable { onOpen(item) }
            .padding(horizontal = 14.dp, vertical = 13.dp),
        verticalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        // 标题行 + 轻盈「预览 ›」入口提示
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                item.title,
                color = MaterialTheme.colorScheme.onBackground,
                fontSize = 14.5.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Row(
                Modifier
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f))
                    .padding(start = 9.dp, end = 6.dp, top = 3.5.dp, bottom = 3.5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    tr("预览", "Preview"),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    softWrap = false,
                )
                Icon(
                    HeikaIcons.Forward,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.85f),
                    modifier = Modifier.size(11.dp),
                )
            }
        }

        // 标签行：来源 / 类型 / 质感 / 纯图标 / 自定义标签
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            if (item.origin == "official") {
                MetaBadge(tr("官方", "Official"), MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.primary.copy(alpha = 0.14f))
            } else {
                MetaBadge(tr("玩家", "Community"), MaterialTheme.colorScheme.onSurfaceVariant, MaterialTheme.colorScheme.surfaceVariant)
            }
            MetaBadge(kindLabel(item.kind), MaterialTheme.colorScheme.onBackground.copy(alpha = 0.82f), MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.85f))
            if (item.kind != "bottom" && cardPalette.texture != "none") {
                val texLabel = decorTextureOptions().firstOrNull { it.first == cardPalette.texture }?.second ?: cardPalette.texture
                MetaBadge(texLabel, MaterialTheme.colorScheme.onSurfaceVariant, MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f))
            }
            if (item.kind != "card" && !previewConfig.bar.showLabel) {
                MetaBadge(tr("纯图标", "Icons only"), MaterialTheme.colorScheme.onSurfaceVariant, MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f))
            }
            customTags.forEach { tag ->
                MetaBadge("#$tag", MaterialTheme.colorScheme.onSurfaceVariant, MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
            }
        }

        // 2 行摘要
        if (item.description.isNotBlank()) {
            Text(
                item.description,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 12.sp,
                lineHeight = 17.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }

        // 轻量元信息底栏：4 个 10dp 纯色圆点 + 作者 + 使用数 + 收藏 + 状态/撤回
        HorizontalDivider(thickness = 0.5.dp, color = MaterialTheme.colorScheme.outline.copy(alpha = 0.14f))
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(3.5.dp), verticalAlignment = Alignment.CenterVertically) {
                    swatches.forEach { swatch ->
                        Box(
                            Modifier
                                .size(10.dp)
                                .clip(RoundedCornerShape(3.5.dp))
                                .background(swatch)
                                .border(0.6.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), RoundedCornerShape(3.5.dp)),
                        )
                    }
                }
                Text(
                    item.authorName,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 10.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Text(
                    tr("${item.installCount} 人使用", "${item.installCount} uses"),
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f),
                    fontSize = 10.5.sp,
                    maxLines = 1,
                    softWrap = false,
                )
            }
            if (showStatus) {
                MetaBadge(
                    statusLabel(item.status),
                    fg = when (item.status) {
                        "approved" -> Color(0xFF3E9E68)
                        "rejected" -> Color(0xFFE08A72)
                        else -> Color(0xFFD9932B)
                    },
                    bg = when (item.status) {
                        "approved" -> Color(0xFF3E9E68).copy(alpha = 0.14f)
                        "rejected" -> Color(0xFFE08A72).copy(alpha = 0.14f)
                        else -> Color(0xFFD9932B).copy(alpha = 0.14f)
                    },
                )
            }
            Row(
                Modifier
                    .clip(CircleShape)
                    .background(
                        if (item.favorite) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)
                        else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f),
                    )
                    .clickable { onFavorite(item) }
                    .padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Icon(
                    imageVector = if (item.favorite) HeikaIcons.SaveFilled else HeikaIcons.SaveOutline,
                    contentDescription = if (item.favorite) tr("取消收藏", "Unsave") else tr("收藏", "Save"),
                    tint = if (item.favorite) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(11.dp),
                )
                Text(
                    "${item.favoriteCount}",
                    color = if (item.favorite) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 10.5.sp,
                    fontWeight = if (item.favorite) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1,
                    softWrap = false,
                )
            }
            if (onWithdraw != null && item.mine && item.status != "approved") {
                Text(
                    tr("撤回", "Withdraw"),
                    color = Color(0xFFE08A72),
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    softWrap = false,
                    modifier = Modifier
                        .clip(CircleShape)
                        .clickable { onWithdraw(item) }
                        .padding(horizontal = 4.dp, vertical = 3.dp),
                )
            }
        }
        if (showStatus && item.reviewNote != null) {
            Text(tr("审核意见：${item.reviewNote}", "Review note: ${item.reviewNote}"), color = Color(0xFFC9A961), fontSize = 10.5.sp, lineHeight = 15.sp)
        }
    }
}

@Composable
private fun MetaBadge(text: String, fg: Color, bg: Color) {
    Box(Modifier.clip(RoundedCornerShape(999.dp)).background(bg).padding(horizontal = 7.dp, vertical = 2.dp)) {
        Text(text, color = fg, fontSize = 9.5.sp, fontWeight = FontWeight.Medium, maxLines = 1, softWrap = false)
    }
}

/** 主题详情：整屏预览（含深浅色切换）+ 应用 / 收藏 / 撤回。 */
/** 主题详情：独立全屏二级预览页（深色/浅色/图文背景切换 + 大幅预览 + 固定底部操作栏）。 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ThemeDetailOverlay(
    item: DecorThemeItem,
    busy: Boolean,
    onBack: () -> Unit,
    onApply: () -> Unit,
    onFavorite: () -> Unit,
    onWithdraw: () -> Unit,
) {
    val previewConfig = remember(item.id, item.config.toString()) { resolvePreviewConfig(item) }
    val appDark = LocalHeikaDark.current
    var previewDark by remember(item.id) { mutableStateOf(appDark) }
    var backdropMode by remember(item.id) { mutableStateOf(if (appDark) "dark" else "light") }
    var previewSlot by remember(item.id) { mutableStateOf("home") }
    var cardFocus by remember(item.id) { mutableStateOf("both") } // both | back | content
    val canApply = item.status == "approved" || item.mine

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
            .statusBarsPadding(),
    ) {
        BackHeader(item.title, onBack)

        Column(
            Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // 顶部背景模式切换：深色 / 浅色 / 图文（图文模式下可独立切换卡片深浅色）
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    Modifier
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                        .padding(3.dp),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    listOf(
                        "dark" to tr("深色", "Dark"),
                        "light" to tr("浅色", "Light"),
                        "photo" to tr("图文", "Photo"),
                    ).forEach { (mode, label) ->
                        val active = backdropMode == mode
                        Box(
                            Modifier
                                .clip(CircleShape)
                                .background(if (active) MaterialTheme.colorScheme.surface else Color.Transparent)
                                .clickable {
                                    backdropMode = mode
                                    if (mode == "dark") previewDark = true
                                    else if (mode == "light") previewDark = false
                                }
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                        ) {
                            Text(
                                label,
                                color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.5.sp,
                                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                    }
                }
                if (backdropMode == "photo") {
                    DecorModeToggle(dark = previewDark, onChange = { previewDark = it })
                } else {
                    Text(
                        item.authorName,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            // 摘要、标签与状态信息
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    if (item.origin == "official") {
                        MetaBadge(tr("官方", "Official"), MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.primary.copy(alpha = 0.14f))
                    } else {
                        MetaBadge(tr("玩家", "Community"), MaterialTheme.colorScheme.onSurfaceVariant, MaterialTheme.colorScheme.surfaceVariant)
                    }
                    MetaBadge(kindLabel(item.kind), MaterialTheme.colorScheme.onBackground.copy(alpha = 0.82f), MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.85f))
                    MetaBadge(
                        if (item.hasLiveVersion) tr("线上版本", "Live version") else tr("仅作者预览", "Author preview"),
                        MaterialTheme.colorScheme.onSurfaceVariant,
                        MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f),
                    )
                    item.tags.map(String::trim).filter(String::isNotBlank).distinct().take(4).forEach { tag ->
                        MetaBadge("#$tag", MaterialTheme.colorScheme.onSurfaceVariant, MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
                    }
                }
                if (item.description.isNotBlank()) {
                    Text(
                        item.description,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.5.sp,
                        lineHeight = 19.sp,
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(item.authorName, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                    Text("·", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f), fontSize = 11.sp)
                    Text(tr("${item.installCount} 人使用", "${item.installCount} uses"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                }
                if (item.reviewNote != null) {
                    Text(
                        tr("审核意见：${item.reviewNote}", "Review note: ${item.reviewNote}"),
                        color = Color(0xFFC9A961),
                        fontSize = 11.5.sp,
                        lineHeight = 16.sp,
                    )
                }
            }

            // 底栏全宽舒展预览
            if (item.kind != "card") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    DecorGroupTitle(tr("底栏效果", "Bottom bar"), tr("点击图标切换选中态", "Tap icons to switch"))
                    DecorBarPreview(
                        previewConfig,
                        dark = previewDark,
                        selectedSlot = previewSlot,
                        onSelectSlot = { previewSlot = it },
                        backdropMode = backdropMode,
                        containerHeight = 104.dp,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            // 卡片预览：默认舒展并排（自动比例缩放避免小屏裁切），支持点击或切换放大查看单卡
            if (item.kind != "bottom") {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        DecorGroupTitle(tr("卡片效果", "Cards"))
                        Row(
                            Modifier
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.surfaceVariant)
                                .padding(2.dp),
                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            listOf(
                                "both" to tr("并排", "Side by side"),
                                "back" to tr("卡背", "Back"),
                                "content" to tr("内容", "Content"),
                            ).forEach { (key, label) ->
                                val active = cardFocus == key
                                Box(
                                    Modifier
                                        .clip(CircleShape)
                                        .background(if (active) MaterialTheme.colorScheme.surface else Color.Transparent)
                                        .clickable { cardFocus = key }
                                        .padding(horizontal = 9.dp, vertical = 4.dp),
                                ) {
                                    Text(
                                        label,
                                        color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 10.5.sp,
                                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
                            }
                        }
                    }
                    when (cardFocus) {
                        "back" -> Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                            DecorCardBackPreview(
                                previewConfig,
                                previewDark,
                                Modifier
                                    .fillMaxWidth(0.76f)
                                    .clickable { cardFocus = "both" },
                            )
                        }
                        "content" -> Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                            DecorCardContentPreview(
                                previewConfig,
                                previewDark,
                                Modifier
                                    .fillMaxWidth(0.76f)
                                    .clickable { cardFocus = "both" },
                            )
                        }
                        else -> Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            DecorCardBackPreview(
                                previewConfig,
                                previewDark,
                                Modifier
                                    .weight(1f)
                                    .clickable { cardFocus = "back" },
                            )
                            DecorCardContentPreview(
                                previewConfig,
                                previewDark,
                                Modifier
                                    .weight(1f)
                                    .clickable { cardFocus = "content" },
                            )
                        }
                    }
                    Text(
                        tr("轻触任意卡片可切换大图预览", "Tap either card to zoom in"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f),
                        fontSize = 10.5.sp,
                    )
                }
            }

            Spacer(Modifier.height(12.dp))
        }

        // 固定底部操作栏（带 navigationBarsPadding）
        HorizontalDivider(thickness = 0.6.dp, color = MaterialTheme.colorScheme.outline.copy(alpha = 0.2f))
        Row(
            Modifier
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.surface)
                .navigationBarsPadding()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                Modifier
                    .height(46.dp)
                    .clip(CircleShape)
                    .background(
                        if (item.favorite) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)
                        else MaterialTheme.colorScheme.surfaceVariant,
                    )
                    .clickable(onClick = onFavorite)
                    .padding(horizontal = 15.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Icon(
                    imageVector = if (item.favorite) HeikaIcons.SaveFilled else HeikaIcons.SaveOutline,
                    contentDescription = null,
                    tint = if (item.favorite) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onBackground,
                    modifier = Modifier.size(15.dp),
                )
                Text(
                    if (item.favorite) tr("已收藏", "Saved") else tr("收藏", "Save"),
                    color = if (item.favorite) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onBackground,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    softWrap = false,
                )
            }
            if (item.mine && item.status != "approved") {
                Box(
                    Modifier
                        .height(46.dp)
                        .clip(CircleShape)
                        .background(Color(0xFFE08A72).copy(alpha = 0.14f))
                        .clickable(onClick = onWithdraw)
                        .padding(horizontal = 14.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        tr("撤回投稿", "Withdraw"),
                        color = Color(0xFFE08A72),
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
            Box(
                Modifier
                    .weight(1f)
                    .height(46.dp)
                    .clip(CircleShape)
                    .background(if (canApply) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)
                    .clickable(enabled = canApply && !busy, onClick = onApply),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    when {
                        !canApply -> tr("待审核 · 仅作者可用", "Pending · author only")
                        item.status == "approved" -> tr("应用这套装扮", "Apply this look")
                        else -> tr("应用预览稿", "Apply preview draft")
                    },
                    color = if (canApply) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** 投稿对话框：名称、简介、标签、类型。 */
@Composable
private fun SubmitThemeDialog(
    busy: Boolean,
    onClose: () -> Unit,
    onSubmit: (title: String, description: String, tags: List<String>, kind: String) -> Unit,
) {
    var title by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var tags by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("bundle") }

    Box(
        Modifier
            .fillMaxSize()
            .background(Color(0xCC000000))
            .clickable(onClick = onClose),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .padding(22.dp)
                .clip(RoundedCornerShape(18.dp))
                .background(MaterialTheme.colorScheme.surface)
                .border(0.85.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), RoundedCornerShape(18.dp))
                .clickable(enabled = false) {}
                .padding(18.dp),
        ) {
            Text(tr("投稿到玩家工坊", "Submit to Community"), color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            DecorSectionHint(tr("投稿后进入审核，通过后其他用户就能使用你的方案。", "Reviewed before going live for other creators."), Modifier.padding(top = 4.dp, bottom = 8.dp))

            OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text(tr("主题名称（2–24 字）", "Title (2–24 chars)")) }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = description, onValueChange = { description = it }, label = { Text(tr("简介（4–120 字）", "Description (4–120 chars)")) }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp))
            OutlinedTextField(value = tags, onValueChange = { tags = it }, label = { Text(tr("标签（逗号分隔，最多 4 个）", "Tags (comma separated, max 4)")) }, singleLine = true, modifier = Modifier.fillMaxWidth().padding(top = 8.dp))

            Spacer(Modifier.height(10.dp))
            Text(tr("类型", "Type"), color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("bundle" to tr("整套", "Bundle"), "bottom" to tr("底栏", "Bar"), "card" to tr("卡片", "Card")).forEach { (value, label) ->
                    val active = kind == value
                    Box(
                        Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)
                            .clickable { kind = value }
                            .padding(horizontal = 13.dp, vertical = 7.dp),
                    ) {
                        Text(label, color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal, maxLines = 1, softWrap = false)
                    }
                }
            }

            Spacer(Modifier.height(16.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = onClose) { Text(tr("取消", "Cancel"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp) }
                Spacer(Modifier.width(4.dp))
                TextButton(
                    enabled = !busy && title.trim().length in 2..24 && description.trim().length in 4..120,
                    onClick = {
                        val tagList = tags.split(Regex("[,，\\s]+")).filter { it.isNotBlank() }.map { it.trim() }.take(4)
                        onSubmit(title.trim(), description.trim(), tagList, kind)
                    },
                ) {
                    Text(if (busy) tr("提交中…", "Submitting…") else tr("提交审核", "Submit"), color = MaterialTheme.colorScheme.primary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}
