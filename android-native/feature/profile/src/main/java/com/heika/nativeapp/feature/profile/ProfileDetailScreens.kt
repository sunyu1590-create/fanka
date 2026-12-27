package com.heika.nativeapp.feature.profile

import androidx.compose.foundation.layout.statusBarsPadding
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaAlertDialog

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.Switch
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.ui.BackHeader
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.HorizontalDivider
import androidx.compose.ui.text.style.TextOverflow
import com.heika.nativeapp.data.ContentControlsState
import com.heika.nativeapp.data.HeikaCollection
import com.heika.nativeapp.ui.HeikaBottomSheetHost
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.heikaElasticPress
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import androidx.compose.foundation.layout.offset
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaGlassDialog
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.json.JSONArray
import java.io.ByteArrayOutputStream
import com.heika.nativeapp.ui.HeikaPulsePage
import com.heika.nativeapp.ui.HeikaPulseRow

/** 草稿箱二级页：独立展示本机/云端草稿，点击进入编辑（需求 7：草稿与我的作品彻底分离）。 */
@Composable
fun DraftBoxScreen(
    onBack: () -> Unit,
    onEdit: (HeikaPost) -> Unit,
    viewModel: ProfileViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var deleteTarget by remember { mutableStateOf<HeikaPost?>(null) }
    LaunchedEffect(Unit) { if (state.profile == null) viewModel.load(null) }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        BackHeader("草稿箱", onBack)
        if (state.drafts.isEmpty() && !state.loading) {
            Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                Text("暂无草稿", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
                Text("在编辑器中保存的内容会出现在这里", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f), fontSize = 11.sp, modifier = Modifier.padding(top = 6.dp))
            }
        } else {
            LazyColumn(Modifier.weight(1f), contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 20.dp, top = 12.dp, end = 20.dp, bottom = 110.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                item {
                    Text("点击草稿继续编辑。草稿会自动保存到本机。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 17.sp, modifier = Modifier.padding(bottom = 7.dp))
                    state.error?.let { Text(it, color = MaterialTheme.colorScheme.error, fontSize = 11.sp, modifier = Modifier.padding(bottom = 6.dp)) }
                }
                items(state.drafts.size, key = { state.drafts[it].cloudId.ifBlank { state.drafts[it].id.toString() } }) { index ->
                    val draft = state.drafts[index]
                    Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface, RoundedCornerShape(12.dp)).clickable { onEdit(draft) }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(draft.title.ifBlank { "未命名草稿" }, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 2)
                            if (draft.body.isNotBlank()) {
                                Text(draft.body, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 2, lineHeight = 14.sp, modifier = Modifier.padding(top = 4.dp))
                            }
                        }
                        TextButton(onClick = { deleteTarget = draft }) { Text("删除", color = MaterialTheme.colorScheme.error, fontSize = 11.sp) }
                    }
                }
                if (state.loading) item { HeikaPulseRow(Modifier.padding(vertical = 8.dp), height = 56.dp) }
            }
        }
    }
    deleteTarget?.let { draft ->
        HeikaGlassDialog(
            title = "删除这篇草稿？",
            message = "「${draft.title.ifBlank { "未命名草稿" }}」将被删除。此操作不可撤销。",
            confirmText = "删除",
            destructive = true,
            loading = state.saving,
            onConfirm = { viewModel.deleteOwnPost(draft); deleteTarget = null },
            onCancel = { deleteTarget = null },
        )
    }
}

@Composable
fun ManageWorksScreen(
    onBack: () -> Unit,
    onEdit: (HeikaPost) -> Unit,
    onOpenCollection: (String) -> Unit = {},
    viewModel: ProfileViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val hazeState = rememberHazeState()
    var statusFilter by remember { mutableStateOf("all") }
    var actionPost by remember { mutableStateOf<HeikaPost?>(null) }
    var actionSeries by remember { mutableStateOf<HeikaCollection?>(null) }
    var deleteTarget by remember { mutableStateOf<HeikaPost?>(null) }
    var createSeriesOpen by remember { mutableStateOf(false) }
    var newSeriesTitle by remember { mutableStateOf("") }
    var newSeriesDesc by remember { mutableStateOf("") }

    LaunchedEffect(Unit) {
        if (state.profile == null) viewModel.load(null)
    }

    val combinedWorks = remember(state.posts, state.drafts) {
        val seen = mutableSetOf<String>()
        buildList {
            (state.posts + state.drafts).forEach { p ->
                val key = p.cloudId.ifBlank { p.id.toString() }
                if (seen.add(key)) add(p)
            }
        }
    }
    val filteredWorks = remember(combinedWorks, statusFilter) {
        when (statusFilter) {
            "published" -> combinedWorks.filter { it.status == "published" }
            "draft" -> combinedWorks.filter { it.status == "draft" }
            else -> combinedWorks
        }
    }
    val dividerColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.28f)

    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Column(Modifier.fillMaxSize().hazeSource(hazeState).statusBarsPadding()) {
            BackHeader("作品管理", onBack)
            LazyColumn(
                Modifier.weight(1f),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 120.dp),
            ) {
                // 合集区：通栏 0.5dp 细分割线，准确显示篇数（postCount ?? publishedCount），不再套大块外框
                item {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .padding(start = 18.dp, end = 14.dp, top = 12.dp, bottom = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            "合集",
                            color = MaterialTheme.colorScheme.onBackground,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            " · ${state.mySeries.size}",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                            modifier = Modifier.weight(1f),
                        )
                        val createInteraction = remember { MutableInteractionSource() }
                        val createPressed by createInteraction.collectIsPressedAsState()
                        Text(
                            "+ 新建合集",
                            color = MaterialTheme.colorScheme.onBackground,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier
                                .heikaElasticPress(createPressed, pressedScale = 0.94f)
                                .clip(RoundedCornerShape(999.dp))
                                .background(MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f))
                                .clickable(interactionSource = createInteraction, indication = null) {
                                    newSeriesTitle = ""
                                    newSeriesDesc = ""
                                    createSeriesOpen = true
                                }
                                .padding(horizontal = 11.dp, vertical = 5.dp),
                        )
                    }
                    HorizontalDivider(thickness = 0.5.dp, color = dividerColor)
                }

                if (state.mySeries.isEmpty() && !state.loading) {
                    item {
                        Text(
                            "还没有合集，点击右上角创建",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(horizontal = 18.dp, vertical = 14.dp),
                        )
                    }
                } else {
                    items(state.mySeries, key = { "series-${it.id}" }) { series ->
                        val isPinned = state.contentControls.isPinned("series", series.id)
                        val rowInteraction = remember { MutableInteractionSource() }
                        val rowPressed by rowInteraction.collectIsPressedAsState()
                        Column(Modifier.fillMaxWidth()) {
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .heikaElasticPress(rowPressed, pressedScale = 0.985f)
                                    .clickable(interactionSource = rowInteraction, indication = null) {
                                        onOpenCollection(series.id)
                                    }
                                    .padding(horizontal = 18.dp, vertical = 11.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(11.dp),
                            ) {
                                Box(
                                    Modifier
                                        .size(44.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(MaterialTheme.colorScheme.surfaceVariant),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (!series.coverUrl.isNullOrBlank()) {
                                        AsyncImage(
                                            model = series.coverUrl,
                                            contentDescription = series.title,
                                            imageLoader = LocalHeikaImageLoader.current,
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.fillMaxSize(),
                                        )
                                    } else {
                                        Text(series.kindLabel, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                                    }
                                }
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                        Text(
                                            series.title.ifBlank { "未命名合集" },
                                            color = MaterialTheme.colorScheme.onBackground,
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.Medium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f, fill = false),
                                        )
                                        if (isPinned) {
                                            Text(
                                                "置顶",
                                                color = MaterialTheme.colorScheme.primary,
                                                fontSize = 9.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier
                                                    .clip(RoundedCornerShape(999.dp))
                                                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f))
                                                    .padding(horizontal = 5.dp, vertical = 1.dp),
                                            )
                                        }
                                    }
                                    Text(
                                        "${series.kindLabel} · ${series.publishedCount} 篇 · ${ContentControlsState.visibilityLabel(series.visibility)}",
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 11.sp,
                                    )
                                }
                                Icon(
                                    HeikaIcons.More,
                                    contentDescription = "合集操作",
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier
                                        .size(32.dp)
                                        .clip(CircleShape)
                                        .clickable { actionSeries = series }
                                        .padding(7.dp),
                                )
                            }
                            HorizontalDivider(
                                modifier = Modifier.padding(start = 73.dp),
                                thickness = 0.5.dp,
                                color = dividerColor,
                            )
                        }
                    }
                }

                // 作品列表区：下划线筛选（全部 | 已发布 | 草稿）+ 通栏细分割线 + 单一 ⋯ 操作
                item {
                    Spacer(Modifier.height(14.dp))
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 18.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(20.dp),
                    ) {
                        listOf("all" to "全部", "published" to "已发布", "draft" to "草稿").forEach { (key, label) ->
                            val active = statusFilter == key
                            val tabInteraction = remember { MutableInteractionSource() }
                            val tabPressed by tabInteraction.collectIsPressedAsState()
                            Column(
                                Modifier
                                    .heikaElasticPress(tabPressed, pressedScale = 0.93f)
                                    .clickable(interactionSource = tabInteraction, indication = null) { statusFilter = key }
                                    .padding(vertical = 4.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Text(
                                    label,
                                    color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 13.5.sp,
                                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                )
                                Box(
                                    Modifier
                                        .padding(top = 5.dp)
                                        .height(2.dp)
                                        .width(18.dp)
                                        .clip(RoundedCornerShape(1.dp))
                                        .background(if (active) MaterialTheme.colorScheme.onBackground else androidx.compose.ui.graphics.Color.Transparent),
                                )
                            }
                        }
                        Spacer(Modifier.weight(1f))
                        Text(
                            "${filteredWorks.size} 项",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 11.5.sp,
                        )
                    }
                    HorizontalDivider(thickness = 0.5.dp, color = dividerColor)
                    state.error?.let {
                        Text(it, color = MaterialTheme.colorScheme.error, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 18.dp, vertical = 6.dp))
                    }
                }

                items(filteredWorks, key = { "work-${it.cloudId.ifBlank { it.id.toString() }}" }) { post ->
                    val statusLabel = when (post.status) {
                        "draft" -> "草稿"
                        "pending_review" -> "审核中"
                        "rejected" -> "待修改"
                        else -> "已发布"
                    }
                    val isPinned = state.contentControls.isPinned("post", post.cloudId)
                    val rowInteraction = remember { MutableInteractionSource() }
                    val rowPressed by rowInteraction.collectIsPressedAsState()
                    Column(Modifier.fillMaxWidth()) {
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .heikaElasticPress(rowPressed, pressedScale = 0.985f)
                                .clickable(interactionSource = rowInteraction, indication = null) { onEdit(post) }
                                .padding(horizontal = 18.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(11.dp),
                        ) {
                            Box(
                                Modifier
                                    .size(46.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant),
                                contentAlignment = Alignment.Center,
                            ) {
                                if (!post.thumbnail.isNullOrBlank()) {
                                    AsyncImage(
                                        model = post.thumbnail,
                                        contentDescription = post.title,
                                        imageLoader = LocalHeikaImageLoader.current,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxSize(),
                                    )
                                } else {
                                    Text(if (post.videos.isNotEmpty()) "视频" else "图文", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                                }
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(
                                    post.title.ifBlank { "未命名内容" },
                                    color = MaterialTheme.colorScheme.onBackground,
                                    fontSize = 13.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(statusLabel, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                                    Text("· ${ContentControlsState.visibilityLabel(post.visibility)}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                                    if (isPinned) {
                                        Text(
                                            "置顶",
                                            color = MaterialTheme.colorScheme.primary,
                                            fontSize = 9.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(999.dp))
                                                .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f))
                                                .padding(horizontal = 5.dp, vertical = 1.dp),
                                        )
                                    }
                                    if (!post.bgmUrl.isNullOrBlank()) {
                                        Text("♪ 配乐", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                                    }
                                }
                            }
                            Icon(
                                HeikaIcons.More,
                                contentDescription = "更多操作",
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier
                                    .size(34.dp)
                                    .clip(CircleShape)
                                    .clickable { actionPost = post }
                                    .padding(8.dp),
                            )
                        }
                        HorizontalDivider(
                            modifier = Modifier.padding(start = 75.dp),
                            thickness = 0.5.dp,
                            color = dividerColor,
                        )
                    }
                }
                if (filteredWorks.isEmpty() && !state.loading) {
                    item {
                        Text(
                            "暂无符合筛选条件的作品",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(horizontal = 18.dp, vertical = 28.dp),
                        )
                    }
                }
                if (state.loading) {
                    item { HeikaPulseRow(Modifier.padding(horizontal = 18.dp, vertical = 12.dp), height = 56.dp) }
                }
            }
        }

        // 作品操作面板（液态玻璃底部抽屉 + 置顶上限 3 + 4 档可见度 + Q 弹反馈）
        actionPost?.let { post ->
            val isPinned = state.contentControls.isPinned("post", post.cloudId)
            ContentActionLiquidSheet(
                title = post.title.ifBlank { "未命名内容" },
                isPinned = isPinned,
                pinnedCount = state.contentControls.pinnedItems.size,
                maxPinned = state.contentControls.maxPinned,
                currentVisibility = post.visibility,
                hazeState = hazeState,
                onTogglePin = {
                    viewModel.togglePin("post", post.cloudId)
                    actionPost = null
                },
                onSelectVisibility = { vis ->
                    viewModel.updateContentVisibility("post", post.cloudId, vis, post.visibleToUserIds)
                    actionPost = null
                },
                onEdit = {
                    actionPost = null
                    onEdit(post)
                },
                onDelete = {
                    actionPost = null
                    deleteTarget = post
                },
                onDismiss = { actionPost = null },
            )
        }

        actionSeries?.let { series ->
            val isPinned = state.contentControls.isPinned("series", series.id)
            ContentActionLiquidSheet(
                title = series.title.ifBlank { "未命名合集" },
                isPinned = isPinned,
                pinnedCount = state.contentControls.pinnedItems.size,
                maxPinned = state.contentControls.maxPinned,
                currentVisibility = series.visibility,
                hazeState = hazeState,
                onTogglePin = {
                    viewModel.togglePin("series", series.id)
                    actionSeries = null
                },
                onSelectVisibility = { vis ->
                    viewModel.updateContentVisibility("series", series.id, vis, series.visibleToUserIds)
                    actionSeries = null
                },
                onEdit = {
                    actionSeries = null
                    onOpenCollection(series.id)
                },
                onDelete = null,
                onDismiss = { actionSeries = null },
            )
        }
    }

    if (createSeriesOpen) {
        HeikaAlertDialog(
            onDismissRequest = { createSeriesOpen = false },
            title = { Text("新建合集") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = newSeriesTitle,
                        onValueChange = { newSeriesTitle = it.take(40) },
                        label = { Text("合集标题") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = newSeriesDesc,
                        onValueChange = { newSeriesDesc = it.take(120) },
                        label = { Text("简介（选填）") },
                        maxLines = 3,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.createSeries(newSeriesTitle, newSeriesDesc)
                        createSeriesOpen = false
                    },
                    enabled = newSeriesTitle.isNotBlank() && !state.saving,
                ) { Text("创建") }
            },
            dismissButton = {
                TextButton(onClick = { createSeriesOpen = false }) { Text("取消") }
            },
        )
    }

    deleteTarget?.let { post ->
        HeikaGlassDialog(
            title = "删除这篇作品？",
            message = "“${post.title.ifBlank { "未命名内容" }}”将从账号中删除。此操作不可撤销。",
            confirmText = "删除",
            destructive = true,
            loading = state.saving,
            onConfirm = { viewModel.deleteOwnPost(post); deleteTarget = null },
            onCancel = { deleteTarget = null },
        )
    }
}

/** 通用液态玻璃内容操作面板（作品 / 合集复用：置顶上限 3 + 4 档可见度 + Q 弹反馈）。 */
@Composable
internal fun ContentActionLiquidSheet(
    title: String,
    isPinned: Boolean,
    pinnedCount: Int,
    maxPinned: Int,
    currentVisibility: String,
    hazeState: dev.chrisbanes.haze.HazeState,
    onTogglePin: () -> Unit,
    onSelectVisibility: (String) -> Unit,
    onEdit: () -> Unit,
    onLinkApps: (() -> Unit)? = null,
    onShare: (() -> Unit)? = null,
    onDelete: (() -> Unit)? = null,
    onDismiss: () -> Unit,
) {
    HeikaBottomSheetHost(visible = true, onDismiss = onDismiss) { requestDismiss ->
        HeikaLiquidGlassBox(
            hazeState = hazeState,
            tier = LiquidGlassTier.Menu,
            shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
            tintAlpha = 0.80f,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 20.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    Modifier
                        .align(Alignment.CenterHorizontally)
                        .size(width = 36.dp, height = 4.dp)
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.onSurface.copy(alpha = 0.22f)),
                )
                Text(
                    title,
                    color = MaterialTheme.colorScheme.onBackground,
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text("可见范围", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                Row(
                    Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf("public" to "公开", "mutual" to "互关可见", "custom" to "指定人", "private" to "私密").forEach { (code, label) ->
                        val active = currentVisibility == code
                        val interaction = remember { MutableInteractionSource() }
                        val pressed by interaction.collectIsPressedAsState()
                        Box(
                            Modifier
                                .heikaElasticPress(pressed, pressedScale = 0.93f)
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f))
                                .clickable(interactionSource = interaction, indication = null) {
                                    if (code == "custom") {
                                        HeikaNoticeBus.show("请在网页端「作品管理」勾选指定可见好友", com.heika.nativeapp.ui.HeikaNoticeKind.INFO)
                                    } else {
                                        onSelectVisibility(code)
                                    }
                                }
                                .padding(horizontal = 13.dp, vertical = 7.dp),
                        ) {
                            Text(
                                label,
                                color = if (active) MaterialTheme.colorScheme.background else MaterialTheme.colorScheme.onBackground,
                                fontSize = 12.sp,
                                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                            )
                        }
                    }
                }
                HorizontalDivider(thickness = 0.5.dp, color = MaterialTheme.colorScheme.outline.copy(alpha = 0.25f))
                SheetActionRow(
                    label = if (isPinned) "取消置顶（已置顶 $pinnedCount/$maxPinned）" else "置顶到主页（$pinnedCount/$maxPinned）",
                    onClick = onTogglePin,
                )
                SheetActionRow(label = "编辑内容", onClick = onEdit)
                if (onLinkApps != null) {
                    SheetActionRow(label = "关联应用", onClick = onLinkApps)
                }
                if (onShare != null) {
                    SheetActionRow(label = "分享", onClick = onShare)
                }
                if (onDelete != null) {
                    SheetActionRow(label = "删除", destructive = true, onClick = onDelete)
                }
                Spacer(Modifier.height(2.dp))
            }
        }
    }
}

@Composable
private fun SheetActionRow(
    label: String,
    destructive: Boolean = false,
    onClick: () -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Row(
        Modifier
            .fillMaxWidth()
            .heikaElasticPress(pressed, pressedScale = 0.97f)
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.onSurface.copy(alpha = if (pressed) 0.10f else 0.04f))
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            label,
            color = if (destructive) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onBackground,
            fontSize = 13.5.sp,
            fontWeight = FontWeight.Medium,
        )
    }
}
