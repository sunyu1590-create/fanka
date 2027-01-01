package com.heika.nativeapp.feature.profile

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.statusBarsPadding
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaAlertDialog

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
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
import com.heika.nativeapp.ui.heikaElasticPress
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import androidx.compose.foundation.layout.offset
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaGlassDialog
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.feature.profile.creator.BoostCardQuickUseHost
import com.heika.nativeapp.feature.profile.creator.CreatorEyeIcon
import com.heika.nativeapp.feature.profile.creator.CreatorTicketIcon
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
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
        BackHeader(HeikaLocale.t("草稿箱"), onBack)
        if (state.drafts.isEmpty() && !state.loading) {
            Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                Text(HeikaLocale.t("暂无草稿"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
                Text(HeikaLocale.t("在编辑器中保存的内容会出现在这里"), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f), fontSize = 11.sp, modifier = Modifier.padding(top = 6.dp))
            }
        } else {
            LazyColumn(Modifier.weight(1f), contentPadding = androidx.compose.foundation.layout.PaddingValues(start = 20.dp, top = 12.dp, end = 20.dp, bottom = 110.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                item {
                    Text(HeikaLocale.t("点击草稿继续编辑。草稿会自动保存到本机。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 17.sp, modifier = Modifier.padding(bottom = 7.dp))
                    state.error?.let { Text(it, color = MaterialTheme.colorScheme.error, fontSize = 11.sp, modifier = Modifier.padding(bottom = 6.dp)) }
                }
                items(state.drafts.size, key = { state.drafts[it].cloudId.ifBlank { state.drafts[it].id.toString() } }) { index ->
                    val draft = state.drafts[index]
                    Row(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface, RoundedCornerShape(12.dp)).clickable { onEdit(draft) }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(draft.title.ifBlank { HeikaLocale.t("未命名草稿") }, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 2)
                            if (draft.body.isNotBlank()) {
                                Text(draft.body, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 2, lineHeight = 14.sp, modifier = Modifier.padding(top = 4.dp))
                            }
                        }
                        TextButton(onClick = { deleteTarget = draft }) { Text(HeikaLocale.t("删除"), color = MaterialTheme.colorScheme.error, fontSize = 11.sp) }
                    }
                }
                if (state.loading) item { HeikaPulseRow(Modifier.padding(vertical = 8.dp), height = 56.dp) }
            }
        }
    }
    deleteTarget?.let { draft ->
        HeikaGlassDialog(
            title = HeikaLocale.t("删除这篇草稿？"),
            message = HeikaLocale.t("「${draft.title.ifBlank { "未命名草稿" }}」将被删除。此操作不可撤销。"),
            confirmText = HeikaLocale.t("删除"),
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
    var boostTargetPost by remember { mutableStateOf<HeikaPost?>(null) }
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
            BackHeader(HeikaLocale.t("作品管理"), onBack)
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
                            HeikaLocale.t("合集"),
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
                            HeikaLocale.t("+ 新建合集"),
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
                            HeikaLocale.t("还没有合集，点击右上角创建"),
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
                                            series.title.ifBlank { HeikaLocale.t("未命名合集") },
                                            color = MaterialTheme.colorScheme.onBackground,
                                            fontSize = 13.5.sp,
                                            fontWeight = FontWeight.Medium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f, fill = false),
                                        )
                                        if (isPinned) {
                                            Text(
                                                HeikaLocale.t("置顶"),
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
                                        HeikaLocale.t("${series.kindLabel} · ${series.publishedCount} 篇 · ${ContentControlsState.visibilityLabel(series.visibility)}"),
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 11.sp,
                                    )
                                }
                                Icon(
                                    HeikaIcons.More,
                                    contentDescription = HeikaLocale.t("合集操作"),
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
                        listOf("all" to HeikaLocale.t("全部"), "published" to HeikaLocale.t("已发布"), "draft" to HeikaLocale.t("草稿")).forEach { (key, label) ->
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
                            HeikaLocale.t("${filteredWorks.size} 项"),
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
                        "draft" -> HeikaLocale.t("草稿")
                        "pending_review" -> HeikaLocale.t("审核中")
                        "rejected" -> HeikaLocale.t("待修改")
                        else -> HeikaLocale.t("已发布")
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
                                    Text(if (post.videos.isNotEmpty()) HeikaLocale.t("视频") else HeikaLocale.t("图文"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                                }
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(
                                    post.title.ifBlank { HeikaLocale.t("未命名内容") },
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
                                            HeikaLocale.t("置顶"),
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
                                        Text(HeikaLocale.t("♪ 配乐"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                                    }
                                }
                            }
                            Icon(
                                HeikaIcons.More,
                                contentDescription = HeikaLocale.t("更多操作"),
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
                            HeikaLocale.t("暂无符合筛选条件的作品"),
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

        // 作品操作面板（1:1 复刻 Web hk-action-sheet 实心哑光底部抽屉）
        actionPost?.let { post ->
            val isPinned = state.contentControls.isPinned("post", post.cloudId)
            val canBoost = post.cloudId.isNotBlank() && (post.status.isBlank() || post.status == "published") && post.visibility == "public"
            ContentActionLiquidSheet(
                title = post.title.ifBlank { HeikaLocale.t("未命名内容") },
                status = post.status,
                isPinned = isPinned,
                pinnedCount = state.contentControls.pinnedItems.size,
                maxPinned = state.contentControls.maxPinned,
                currentVisibility = post.visibility,
                currentVisibleToUserIds = post.visibleToUserIds,
                hazeState = hazeState,
                onTogglePin = {
                    viewModel.togglePin("post", post.cloudId)
                    actionPost = null
                },
                onSelectVisibility = { vis, ids ->
                    viewModel.updateContentVisibility("post", post.cloudId, vis, ids)
                    actionPost = null
                },
                onUseBoostCard = if (canBoost) ({
                    actionPost = null
                    boostTargetPost = post
                }) else null,
                onEdit = {
                    actionPost = null
                    onEdit(post)
                },
                editLabel = if (post.status == "rejected") "重新修改" else "编辑作品",
                onDelete = {
                    actionPost = null
                    deleteTarget = post
                },
                deleteLabel = "删除作品",
                onDismiss = { actionPost = null },
            )
        }

        actionSeries?.let { series ->
            val isPinned = state.contentControls.isPinned("series", series.id)
            ContentActionLiquidSheet(
                title = series.title.ifBlank { HeikaLocale.t("未命名合集") },
                status = if (series.awaitingReview) "pending_review" else "published",
                isPinned = isPinned,
                pinnedCount = state.contentControls.pinnedItems.size,
                maxPinned = state.contentControls.maxPinned,
                currentVisibility = series.visibility,
                currentVisibleToUserIds = series.visibleToUserIds,
                hazeState = hazeState,
                onTogglePin = {
                    viewModel.togglePin("series", series.id)
                    actionSeries = null
                },
                onSelectVisibility = { vis, ids ->
                    viewModel.updateContentVisibility("series", series.id, vis, ids)
                    actionSeries = null
                },
                onEdit = {
                    actionSeries = null
                    onOpenCollection(series.id)
                },
                editLabel = "编辑合集",
                onDelete = null,
                onDismiss = { actionSeries = null },
            )
        }

        boostTargetPost?.let { post ->
            BoostCardQuickUseHost(
                postId = post.cloudId,
                postTitle = post.title.ifBlank { "未命名作品" },
                onDismiss = { boostTargetPost = null },
            )
        }
    }

    if (createSeriesOpen) {
        HeikaAlertDialog(
            onDismissRequest = { createSeriesOpen = false },
            title = { Text(HeikaLocale.t("新建合集")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = newSeriesTitle,
                        onValueChange = { newSeriesTitle = it.take(40) },
                        label = { Text(HeikaLocale.t("合集标题")) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = newSeriesDesc,
                        onValueChange = { newSeriesDesc = it.take(120) },
                        label = { Text(HeikaLocale.t("简介（选填）")) },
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
                ) { Text(HeikaLocale.t("创建")) }
            },
            dismissButton = {
                TextButton(onClick = { createSeriesOpen = false }) { Text(HeikaLocale.t("取消")) }
            },
        )
    }

    deleteTarget?.let { post ->
        HeikaGlassDialog(
            title = HeikaLocale.t("删除这篇作品？"),
            message = HeikaLocale.t("“${post.title.ifBlank { "未命名内容" }}”将从账号中删除。此操作不可撤销。"),
            confirmText = HeikaLocale.t("删除"),
            destructive = true,
            loading = state.saving,
            onConfirm = { viewModel.deleteOwnPost(post); deleteTarget = null },
            onCancel = { deleteTarget = null },
        )
    }
}

private val ACTION_TIGHT_TEXT = TextStyle(
    platformStyle = PlatformTextStyle(includeFontPadding = false),
)

data class ActionFriendItem(
    val id: String,
    val nickname: String,
    val avatarUrl: String?,
    val isMutual: Boolean,
)

data class ActionFriendsUiState(
    val loading: Boolean = false,
    val error: String? = null,
    val items: List<ActionFriendItem> = emptyList(),
)

@HiltViewModel
class ContentActionFriendsViewModel @Inject constructor(
    private val repository: HeikaRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(ActionFriendsUiState())
    val state = mutableState.asStateFlow()
    private var searchJob: Job? = null

    fun load(query: String, debounceMs: Long = 0L) {
        searchJob?.cancel()
        searchJob = viewModelScope.launch(HeikaCoroutineGuard) {
            if (debounceMs > 0L) delay(debounceMs)
            mutableState.update { it.copy(loading = true, error = null) }
            val trimmed = query.trim()
            try {
                val friendsJson = repository.fetchFriends(trimmed)
                val byId = LinkedHashMap<String, ActionFriendItem>()
                parseFriendItems(friendsJson).forEach { byId[it.id] = it }
                if (trimmed.isNotBlank() && byId.size < 12) {
                    runCatching { repository.searchPeople(trimmed) }
                        .getOrNull()
                        ?.let { parseFriendItems(it) }
                        ?.forEach { if (!byId.containsKey(it.id)) byId[it.id] = it }
                }
                val sorted = byId.values.sortedWith(
                    compareByDescending<ActionFriendItem> { it.isMutual }
                        .thenBy { it.nickname.lowercase() },
                )
                mutableState.update { it.copy(loading = false, items = sorted, error = null) }
            } catch (ce: CancellationException) {
                throw ce
            } catch (e: Throwable) {
                mutableState.update {
                    it.copy(
                        loading = false,
                        error = e.message?.takeIf(String::isNotBlank) ?: HeikaLocale.t("无法加载好友列表"),
                    )
                }
            }
        }
    }

    private fun parseFriendItems(root: JSONObject): List<ActionFriendItem> {
        val arr = root.optJSONArray("items")
            ?: root.optJSONArray("people")
            ?: root.optJSONArray("results")
            ?: root.optJSONArray("data")
            ?: return emptyList()
        return buildList(arr.length()) {
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id").ifBlank { obj.optString("user_id") }.trim()
                if (id.isEmpty()) continue
                val nickname = obj.optString("nickname")
                    .ifBlank { obj.optString("name") }
                    .ifBlank { "黑卡用户" }
                    .trim()
                val avatar = obj.optString("avatarUrl")
                    .ifBlank { obj.optString("avatar_url") }
                    .trim()
                    .takeIf { it.isNotEmpty() && !it.equals("null", ignoreCase = true) }
                val isMutual = obj.optBoolean("isMutual", obj.optBoolean("is_mutual", false))
                add(ActionFriendItem(id = id, nickname = nickname, avatarUrl = avatar, isMutual = isMutual))
            }
        }
    }
}

private enum class ActionSheetPage {
    MENU,
    VISIBILITY,
    CUSTOM_USERS,
}

/** 1:1 复刻 Web `hk-action-sheet`：纯实心哑光底部抽屉（无毛玻璃透底）+ 二级可见范围 + 原生指定好友多选。 */
@Composable
internal fun ContentActionLiquidSheet(
    title: String,
    isPinned: Boolean,
    pinnedCount: Int,
    maxPinned: Int,
    currentVisibility: String,
    hazeState: dev.chrisbanes.haze.HazeState,
    onTogglePin: () -> Unit,
    onSelectVisibility: (String, List<String>) -> Unit,
    onEdit: () -> Unit,
    status: String = "published",
    currentVisibleToUserIds: List<String> = emptyList(),
    editLabel: String = "编辑作品",
    onLinkApps: (() -> Unit)? = null,
    onUseBoostCard: (() -> Unit)? = null,
    onShare: (() -> Unit)? = null,
    onDelete: (() -> Unit)? = null,
    deleteLabel: String = "删除作品",
    onDismiss: () -> Unit,
) {
    @Suppress("UNUSED_VARIABLE")
    val unusedHaze = hazeState
    val isDark = LocalHeikaDark.current
    val sheetBg = if (isDark) Color(0xFF141418) else Color(0xFFF7F7F9)
    val cardBg = if (isDark) Color(0xFF1D1D22) else Color(0xFFFFFFFF)
    val sheetBorder = if (isDark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.08f)
    val hairline = if (isDark) Color.White.copy(alpha = 0.09f) else Color.Black.copy(alpha = 0.08f)
    val textPrimary = if (isDark) Color(0xFFF4F5F8) else Color(0xFF111218)
    val textSecondary = if (isDark) Color(0xFF9DA3B4) else Color(0xFF525866)
    val textMuted = if (isDark) Color(0xFF6E7488) else Color(0xFF7D8596)
    val closeBg = if (isDark) Color.White.copy(alpha = 0.09f) else Color.Black.copy(alpha = 0.07f)
    val dangerColor = if (isDark) Color(0xFFF87171) else Color(0xFFDC2626)
    val inputBg = if (isDark) Color(0xFF25252C) else Color(0xFFECEEF2)
    val ctaBg = if (isDark) Color(0xFFFFFFFF) else Color(0xFF111218)
    val ctaText = if (isDark) Color(0xFF111218) else Color(0xFFFFFFFF)
    val activeTint = if (isDark) Color(0x144A86F7) else Color(0x142563EB)
    val accentBlue = if (isDark) Color(0xFF4A86F7) else Color(0xFF2563EB)

    val (statusLabel, statusDotColor) = when (status.lowercase()) {
        "pending_review", "pending" -> "审核中" to Color(0xFFFBBF24)
        "hidden" -> "已隐藏" to dangerColor
        "rejected" -> "需修改" to dangerColor
        "draft" -> "草稿" to textMuted
        else -> "已发布" to Color(0xFF34D399)
    }

    val visibilityShort = when (currentVisibility) {
        "mutual" -> HeikaLocale.t("互关可见")
        "custom" -> if (currentVisibleToUserIds.isNotEmpty()) "指定人(${currentVisibleToUserIds.size})" else "指定人"
        "private", "self" -> HeikaLocale.t("私密")
        else -> HeikaLocale.t("公开")
    }

    var page by remember { mutableStateOf(ActionSheetPage.MENU) }
    var searchQuery by remember { mutableStateOf("") }
    var selectedCustomIds by remember(currentVisibleToUserIds) {
        mutableStateOf(currentVisibleToUserIds.toSet())
    }
    val friendsViewModel: ContentActionFriendsViewModel = hiltViewModel()
    val friendsState by friendsViewModel.state.collectAsStateWithLifecycle()

    LaunchedEffect(page) {
        if (page == ActionSheetPage.CUSTOM_USERS) {
            friendsViewModel.load(searchQuery, debounceMs = 0L)
        }
    }

    HeikaBottomSheetHost(
        visible = true,
        onDismiss = onDismiss,
        scrimAlpha = 0.56f,
    ) { requestDismiss ->
        Surface(
            color = sheetBg,
            shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
            border = androidx.compose.foundation.BorderStroke(0.8.dp, sheetBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 14.dp)
                    .padding(top = 8.dp, bottom = 16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                // Grab handle
                Box(
                    Modifier
                        .align(Alignment.CenterHorizontally)
                        .padding(top = 2.dp, bottom = 2.dp)
                        .size(width = 36.dp, height = 4.dp)
                        .clip(CircleShape)
                        .background(if (isDark) Color.White.copy(alpha = 0.20f) else Color.Black.copy(alpha = 0.18f)),
                )

                when (page) {
                    ActionSheetPage.MENU -> {
                        // Header: title + status dot + circular close
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 4.dp, vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    title,
                                    color = textPrimary,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    style = ACTION_TIGHT_TEXT,
                                )
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Box(
                                        Modifier
                                            .size(6.dp)
                                            .clip(CircleShape)
                                            .background(statusDotColor),
                                    )
                                    Text(
                                        statusLabel,
                                        color = textSecondary,
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.Medium,
                                        lineHeight = 13.sp,
                                        style = ACTION_TIGHT_TEXT,
                                    )
                                }
                            }
                            Box(
                                Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .background(closeBg)
                                    .clickable { requestDismiss() },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭"), tint = textPrimary, modifier = Modifier.size(16.dp))
                            }
                        }

                        // Grouped solid action card
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(cardBg),
                        ) {
                            ActionSheetGroupedRow(
                                label = if (isPinned) HeikaLocale.t("取消置顶") else HeikaLocale.t("置顶到主页顶部"),
                                trailingText = if (isPinned) "已置顶" else "$pinnedCount/$maxPinned",
                                showChevron = false,
                                textColor = textPrimary,
                                valueColor = textMuted,
                                icon = { ActionPinIcon(color = textPrimary, size = 18.dp) },
                                onClick = onTogglePin,
                            )
                            HorizontalDivider(thickness = 0.5.dp, color = hairline)
                            ActionSheetGroupedRow(
                                label = HeikaLocale.t("可见范围"),
                                trailingText = visibilityShort,
                                showChevron = true,
                                textColor = textPrimary,
                                valueColor = textMuted,
                                icon = { CreatorEyeIcon(color = textPrimary, size = 18.dp) },
                                onClick = { page = ActionSheetPage.VISIBILITY },
                            )
                            if (onLinkApps != null) {
                                HorizontalDivider(thickness = 0.5.dp, color = hairline)
                                ActionSheetGroupedRow(
                                    label = HeikaLocale.t("关联应用"),
                                    trailingText = null,
                                    showChevron = true,
                                    textColor = textPrimary,
                                    valueColor = textMuted,
                                    icon = { ActionLinkIcon(color = textPrimary, size = 18.dp) },
                                    onClick = onLinkApps,
                                )
                            }
                            if (onUseBoostCard != null) {
                                HorizontalDivider(thickness = 0.5.dp, color = hairline)
                                ActionSheetGroupedRow(
                                    label = HeikaLocale.t("使用流量卡"),
                                    trailingText = null,
                                    showChevron = true,
                                    textColor = textPrimary,
                                    valueColor = textMuted,
                                    icon = { CreatorTicketIcon(color = textPrimary, size = 18.dp) },
                                    onClick = onUseBoostCard,
                                )
                            }
                            if (onShare != null) {
                                HorizontalDivider(thickness = 0.5.dp, color = hairline)
                                ActionSheetGroupedRow(
                                    label = HeikaLocale.t("分享"),
                                    trailingText = null,
                                    showChevron = true,
                                    textColor = textPrimary,
                                    valueColor = textMuted,
                                    icon = { Icon(HeikaIcons.Share, null, tint = textPrimary, modifier = Modifier.size(18.dp)) },
                                    onClick = onShare,
                                )
                            }
                            HorizontalDivider(thickness = 0.5.dp, color = hairline)
                            ActionSheetGroupedRow(
                                label = editLabel,
                                trailingText = null,
                                showChevron = true,
                                textColor = textPrimary,
                                valueColor = textMuted,
                                icon = { Icon(HeikaIcons.Edit, null, tint = textPrimary, modifier = Modifier.size(18.dp)) },
                                onClick = onEdit,
                            )
                        }

                        // Separate danger card (8dp gap -> Spacer 0 or Column spacedBy(8/10))
                        if (onDelete != null) {
                            val delInteraction = remember { MutableInteractionSource() }
                            val delPressed by delInteraction.collectIsPressedAsState()
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .height(48.dp)
                                    .heikaElasticPress(delPressed, pressedScale = 0.985f)
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(if (delPressed) cardBg.copy(alpha = 0.85f) else cardBg)
                                    .clickable(interactionSource = delInteraction, indication = null, onClick = onDelete),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                            ) {
                                Icon(HeikaIcons.Delete, contentDescription = null, tint = dangerColor, modifier = Modifier.size(17.dp))
                                Text(
                                    deleteLabel,
                                    color = dangerColor,
                                    fontSize = 14.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    style = ACTION_TIGHT_TEXT,
                                )
                            }
                        }
                    }

                    ActionSheetPage.VISIBILITY -> {
                        // Secondary visibility picker header
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 2.dp, vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(
                                Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .background(closeBg)
                                    .clickable { page = ActionSheetPage.MENU },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(HeikaIcons.Back, contentDescription = HeikaLocale.t("返回"), tint = textPrimary, modifier = Modifier.size(16.dp))
                            }
                            Text(
                                HeikaLocale.t("可见范围"),
                                color = textPrimary,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                style = ACTION_TIGHT_TEXT,
                                modifier = Modifier.weight(1f),
                            )
                            Box(
                                Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .background(closeBg)
                                    .clickable { requestDismiss() },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭"), tint = textPrimary, modifier = Modifier.size(16.dp))
                            }
                        }

                        val visOptions = listOf(
                            Triple("public", HeikaLocale.t("公开"), HeikaLocale.t("所有人可见，参与社区推荐")),
                            Triple("mutual", HeikaLocale.t("互关可见"), HeikaLocale.t("仅你关注且也关注你的好友可见")),
                            Triple("custom", HeikaLocale.t("指定人"), HeikaLocale.t("勾选特定好友可见")),
                            Triple("private", HeikaLocale.t("私密"), HeikaLocale.t("仅自己可见，不会进入推荐流")),
                        )

                        Column(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(cardBg),
                        ) {
                            visOptions.forEachIndexed { idx, (code, label, desc) ->
                                if (idx > 0) HorizontalDivider(thickness = 0.5.dp, color = hairline)
                                val selected = currentVisibility == code || (code == "private" && currentVisibility == "self")
                                val interaction = remember { MutableInteractionSource() }
                                val pressed by interaction.collectIsPressedAsState()
                                Row(
                                    Modifier
                                        .fillMaxWidth()
                                        .background(if (pressed) textPrimary.copy(alpha = 0.05f) else Color.Transparent)
                                        .clickable(interactionSource = interaction, indication = null) {
                                            if (code == "custom") {
                                                page = ActionSheetPage.CUSTOM_USERS
                                            } else {
                                                onSelectVisibility(code, emptyList())
                                            }
                                        }
                                        .padding(horizontal = 15.dp, vertical = 13.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(11.dp),
                                ) {
                                    val leadingIcon = when (code) {
                                        "public" -> HeikaIcons.Globe
                                        "mutual" -> HeikaIcons.CoExplore
                                        "custom" -> HeikaIcons.Groups
                                        else -> HeikaIcons.Locked
                                    }
                                    Icon(
                                        imageVector = leadingIcon,
                                        contentDescription = null,
                                        tint = if (selected) accentBlue else textPrimary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Text(
                                                label,
                                                color = if (selected) accentBlue else textPrimary,
                                                fontSize = 14.5.sp,
                                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                                style = ACTION_TIGHT_TEXT,
                                            )
                                            if (code == "custom" && currentVisibleToUserIds.isNotEmpty()) {
                                                Text(
                                                    HeikaLocale.t("已选 ${currentVisibleToUserIds.size} 人"),
                                                    color = textMuted,
                                                    fontSize = 11.sp,
                                                    style = ACTION_TIGHT_TEXT,
                                                )
                                            }
                                        }
                                        Text(desc, color = textMuted, fontSize = 11.5.sp, style = ACTION_TIGHT_TEXT)
                                    }
                                    if (code == "custom") {
                                        Icon(HeikaIcons.ChevronRight, null, tint = textMuted, modifier = Modifier.size(16.dp))
                                    } else if (selected) {
                                        Icon(HeikaIcons.Check, null, tint = accentBlue, modifier = Modifier.size(18.dp))
                                    }
                                }
                            }
                        }
                    }

                    ActionSheetPage.CUSTOM_USERS -> {
                        // Native searchable multi-select friend picker
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 2.dp, vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(
                                Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .background(closeBg)
                                    .clickable { page = ActionSheetPage.VISIBILITY },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(HeikaIcons.Back, contentDescription = HeikaLocale.t("返回"), tint = textPrimary, modifier = Modifier.size(16.dp))
                            }
                            Text(
                                HeikaLocale.t("指定可见好友"),
                                color = textPrimary,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                style = ACTION_TIGHT_TEXT,
                                modifier = Modifier.weight(1f),
                            )
                            Box(
                                Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .background(closeBg)
                                    .clickable { requestDismiss() },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭"), tint = textPrimary, modifier = Modifier.size(16.dp))
                            }
                        }

                        // Search bar
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .height(38.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(inputBg)
                                .padding(horizontal = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            Icon(HeikaIcons.Search, null, tint = textMuted, modifier = Modifier.size(15.dp))
                            Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                                if (searchQuery.isEmpty()) {
                                    Text(HeikaLocale.t("搜索关注、粉丝或昵称"), color = textMuted, fontSize = 12.5.sp, style = ACTION_TIGHT_TEXT)
                                }
                                BasicTextField(
                                    value = searchQuery,
                                    onValueChange = { next ->
                                        searchQuery = next
                                        friendsViewModel.load(next, debounceMs = 260L)
                                    },
                                    singleLine = true,
                                    textStyle = TextStyle(color = textPrimary, fontSize = 13.sp, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                                    cursorBrush = SolidColor(accentBlue),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                            if (searchQuery.isNotEmpty()) {
                                Icon(
                                    HeikaIcons.Close,
                                    contentDescription = HeikaLocale.t("清除"),
                                    tint = textMuted,
                                    modifier = Modifier
                                        .size(15.dp)
                                        .clickable {
                                            searchQuery = ""
                                            friendsViewModel.load("", debounceMs = 0L)
                                        },
                                )
                            }
                        }

                        // List container
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .heightIn(min = 160.dp, max = 280.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(cardBg),
                        ) {
                            when {
                                friendsState.loading && friendsState.items.isEmpty() -> {
                                    Box(Modifier.fillMaxWidth().height(160.dp), contentAlignment = Alignment.Center) {
                                        CircularProgressIndicator(color = textPrimary, strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
                                    }
                                }
                                !friendsState.error.isNullOrBlank() && friendsState.items.isEmpty() -> {
                                    Column(
                                        Modifier.fillMaxWidth().padding(24.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        Text(friendsState.error.orEmpty(), color = dangerColor, fontSize = 12.5.sp)
                                        Text(
                                            HeikaLocale.t("重试"),
                                            color = accentBlue,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier.clickable { friendsViewModel.load(searchQuery, debounceMs = 0L) },
                                        )
                                    }
                                }
                                friendsState.items.isEmpty() -> {
                                    Box(Modifier.fillMaxWidth().height(160.dp), contentAlignment = Alignment.Center) {
                                        Text(
                                            if (searchQuery.isBlank()) HeikaLocale.t("暂无关注或粉丝好友，可直接搜索昵称") else "未找到匹配的用户",
                                            color = textMuted,
                                            fontSize = 12.5.sp,
                                        )
                                    }
                                }
                                else -> {
                                    LazyColumn(Modifier.fillMaxWidth()) {
                                        items(friendsState.items, key = { it.id }) { friend ->
                                            val checked = friend.id in selectedCustomIds
                                            Row(
                                                Modifier
                                                    .fillMaxWidth()
                                                    .background(if (checked) activeTint else Color.Transparent)
                                                    .clickable {
                                                        selectedCustomIds = if (checked) {
                                                            selectedCustomIds - friend.id
                                                        } else {
                                                            selectedCustomIds + friend.id
                                                        }
                                                    }
                                                    .padding(horizontal = 13.dp, vertical = 10.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                            ) {
                                                HeikaAvatar(
                                                    imageUrl = friend.avatarUrl,
                                                    label = friend.nickname,
                                                    size = 34.dp,
                                                )
                                                Row(
                                                    Modifier.weight(1f),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                ) {
                                                    Text(
                                                        friend.nickname,
                                                        color = textPrimary,
                                                        fontSize = 13.5.sp,
                                                        fontWeight = FontWeight.Medium,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                        modifier = Modifier.weight(1f, fill = false),
                                                        style = ACTION_TIGHT_TEXT,
                                                    )
                                                    if (friend.isMutual) {
                                                        Box(
                                                            Modifier
                                                                .clip(RoundedCornerShape(5.dp))
                                                                .background(if (isDark) Color(0xFF1A2E26) else Color(0xFFE8F5EE))
                                                                .padding(horizontal = 6.dp, vertical = 2.dp),
                                                            contentAlignment = Alignment.Center,
                                                        ) {
                                                            Text(
                                                                HeikaLocale.t("互关"),
                                                                color = if (isDark) Color(0xFF34D399) else Color(0xFF15803D),
                                                                fontSize = 10.sp,
                                                                lineHeight = 11.sp,
                                                                fontWeight = FontWeight.Medium,
                                                                style = ACTION_TIGHT_TEXT,
                                                            )
                                                        }
                                                    }
                                                }
                                                Box(
                                                    Modifier
                                                        .size(20.dp)
                                                        .clip(CircleShape)
                                                        .background(if (checked) accentBlue else Color.Transparent)
                                                        .border(
                                                            width = if (checked) 0.dp else 1.4.dp,
                                                            color = if (checked) Color.Transparent else textMuted.copy(alpha = 0.55f),
                                                            shape = CircleShape,
                                                        ),
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    if (checked) {
                                                        Icon(HeikaIcons.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(13.dp))
                                                    }
                                                }
                                            }
                                            HorizontalDivider(thickness = 0.5.dp, color = hairline)
                                        }
                                    }
                                }
                            }
                        }

                        // Confirm primary CTA (white bg + black text in dark mode)
                        val canSaveCustom = selectedCustomIds.isNotEmpty()
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = if (canSaveCustom) ctaBg else inputBg,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(44.dp)
                                .clickable(enabled = canSaveCustom) {
                                    onSelectVisibility("custom", selectedCustomIds.toList())
                                },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(
                                    if (canSaveCustom) HeikaLocale.t("确定（${selectedCustomIds.size} 人）") else "请至少选择 1 位好友",
                                    color = if (canSaveCustom) ctaText else textMuted,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    style = ACTION_TIGHT_TEXT,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ActionSheetGroupedRow(
    label: String,
    trailingText: String?,
    showChevron: Boolean,
    textColor: Color,
    valueColor: Color,
    icon: @Composable () -> Unit,
    onClick: () -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Row(
        Modifier
            .fillMaxWidth()
            .height(48.dp)
            .background(if (pressed) textColor.copy(alpha = 0.06f) else Color.Transparent)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = 15.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(11.dp),
    ) {
        icon()
        Text(
            label,
            color = textColor,
            fontSize = 14.5.sp,
            fontWeight = FontWeight.Normal,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            style = ACTION_TIGHT_TEXT,
            modifier = Modifier.weight(1f),
        )
        if (!trailingText.isNullOrBlank()) {
            Text(
                trailingText,
                color = valueColor,
                fontSize = 13.sp,
                maxLines = 1,
                style = ACTION_TIGHT_TEXT,
            )
        }
        if (showChevron) {
            Icon(
                imageVector = HeikaIcons.ChevronRight,
                contentDescription = null,
                tint = valueColor,
                modifier = Modifier.size(16.dp),
            )
        }
    }
}

@Composable
private fun ActionPinIcon(color: Color, size: Dp = 18.dp) {
    Canvas(modifier = Modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val sw = (w * 0.095f).coerceAtLeast(1.4f)
        val stroke = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val body = Path().apply {
            moveTo(w * 0.32f, h * 0.16f)
            lineTo(w * 0.68f, h * 0.16f)
            lineTo(w * 0.62f, h * 0.44f)
            lineTo(w * 0.78f, h * 0.58f)
            lineTo(w * 0.22f, h * 0.58f)
            lineTo(w * 0.38f, h * 0.44f)
            close()
        }
        drawPath(body, color = color, style = stroke)
        drawLine(color, Offset(w * 0.50f, h * 0.58f), Offset(w * 0.50f, h * 0.88f), sw, StrokeCap.Round)
    }
}

@Composable
private fun ActionLinkIcon(color: Color, size: Dp = 18.dp) {
    Canvas(modifier = Modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val sw = (w * 0.095f).coerceAtLeast(1.4f)
        val stroke = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val left = Path().apply {
            moveTo(w * 0.44f, h * 0.34f)
            lineTo(w * 0.30f, h * 0.34f)
            cubicTo(w * 0.14f, h * 0.34f, w * 0.14f, h * 0.66f, w * 0.30f, h * 0.66f)
            lineTo(w * 0.44f, h * 0.66f)
        }
        val right = Path().apply {
            moveTo(w * 0.56f, h * 0.34f)
            lineTo(w * 0.70f, h * 0.34f)
            cubicTo(w * 0.86f, h * 0.34f, w * 0.86f, h * 0.66f, w * 0.70f, h * 0.66f)
            lineTo(w * 0.56f, h * 0.66f)
        }
        drawPath(left, color = color, style = stroke)
        drawPath(right, color = color, style = stroke)
        drawLine(color, Offset(w * 0.36f, h * 0.50f), Offset(w * 0.64f, h * 0.50f), sw, StrokeCap.Round)
    }
}
