package com.heika.nativeapp.feature.apps

import android.content.Context
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.AppDraft
import com.heika.nativeapp.data.DeveloperApp
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaPalette
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.HeikaSpacing
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaImageLoader

/**
 * 开发者工作台：身份、应用清单、编辑与提交审核。
 *
 * 所有写操作都直接调用服务端 /api/v1/apps/developer，客户端不做本地伪造状态；
 * 图片先经 /api/v1/media 上传换回地址，再随修订一起提交。
 */
@Composable
fun AppsDeveloperScreen(
    onBack: () -> Unit,
    onOpenApp: (String) -> Unit,
    viewModel: AppsDeveloperViewModel = androidx.hilt.navigation.compose.hiltViewModel(),
) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current
    var pickKind by remember { mutableStateOf("icon") }

    LaunchedEffect(Unit) { viewModel.load() }
    LaunchedEffect(state.notice) {
        state.notice?.let {
            val warn = listOf("失败", "不能", "请先", "无效", "至少", "必填", "小于").any(it::contains)
            HeikaNoticeBus.show(it, if (warn) HeikaNoticeKind.WARNING else HeikaNoticeKind.INFO)
            viewModel.consumeNotice()
        }
    }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        val payload = readImage(context, uri)
        if (payload == null) {
            HeikaNoticeBus.show("读取图片失败，请换一张试试", HeikaNoticeKind.WARNING)
        } else {
            viewModel.uploadImage(pickKind, payload.first, payload.second, payload.third)
        }
    }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Row(
            Modifier.fillMaxWidth().height(HeikaSpacing.headerHeight).padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            com.heika.nativeapp.ui.HeikaLiquidGlassIconButton(
                onClick = onBack,
                hazeState = null,
                size = 38.dp,
            ) {
                Icon(HeikaIcons.Back, "返回", Modifier.size(19.dp), tint = MaterialTheme.colorScheme.onBackground)
            }
            Column(Modifier.weight(1f)) {
                Text(
                    if (state.editing) "编辑应用" else "开发者工作台",
                    color = MaterialTheme.colorScheme.onBackground,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    if (state.editing) "改动保存后才会上线" else "HEIKA APPS",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 9.sp,
                    letterSpacing = 1.sp,
                )
            }
            if (state.editing) {
                TextButton(onClick = { viewModel.closeDraft() }) {
                    Text("取消", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            } else {
                com.heika.nativeapp.ui.HeikaLiquidGlassIconButton(
                    onClick = { if (!state.loading) viewModel.load() },
                    hazeState = null,
                    size = 34.dp,
                ) {
                    Icon(HeikaIcons.Retry, "刷新", Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }

        when {
            state.loading -> AppsLoadingBlock("正在读取工作台…")
            state.error != null -> AppsEmptyState(
                title = "工作台打不开",
                detail = state.error ?: "请稍后重试",
                action = { TextButton(onClick = { viewModel.load() }) { Text("重试", fontSize = 12.sp) } },
            )
            state.editing -> DevEditor(
                draft = state.draft!!,
                categories = state.data?.categories.orEmpty(),
                saving = state.saving,
                uploading = state.uploading,
                onDraft = { transform -> viewModel.updateDraft(transform) },
                onPick = { kind -> pickKind = kind; picker.launch("image/*") },
                onRemoveScreenshot = { viewModel.removeScreenshot(it) },
                onSave = { submit -> viewModel.save(submit) },
            )
            !state.registered -> DevRegisterForm(
                busy = state.busyLabel != null,
                onSubmit = { name, bio, site, email -> viewModel.register(name, bio, site, email) },
            )
            else -> DevWorkspace(
                state = state,
                onOpenApp = onOpenApp,
                onCreate = { viewModel.startCreate() },
                onEdit = { viewModel.startEdit(it) },
                onWithdraw = { viewModel.withdraw(it) },
                onToggle = { viewModel.toggleStatus(it) },
                onDelete = { viewModel.delete(it) },
            )
        }
    }

    if (state.busyLabel != null) {
        Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = .28f)), contentAlignment = Alignment.Center) {
            Row(
                Modifier
                    .clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant)
                    .padding(horizontal = 18.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                CircularProgressIndicator(Modifier.size(15.dp), strokeWidth = 2.dp, color = AppsTone.Gold)
                Text(state.busyLabel ?: "处理中", color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp)
            }
        }
    }
}

@Composable
private fun DevRegisterForm(
    busy: Boolean,
    onSubmit: (String, String, String, String) -> Unit,
) {
    var name by remember { mutableStateOf("") }
    var bio by remember { mutableStateOf("") }
    var site by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    LazyColumn(
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(11.dp),
    ) {
        item {
            Text("开通开发者身份", color = MaterialTheme.colorScheme.onSurface, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
            Text(
                "开通后可以发布应用、管理版本，并在应用详情页展示开发者信息。",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 11.sp,
                lineHeight = 16.sp,
                modifier = Modifier.padding(top = 5.dp),
            )
        }
        item { DevField("开发者名称", name, 60) { name = it } }
        item { DevField("简介", bio, 500, singleLine = false) { bio = it } }
        item { DevField("主页链接（可选）", site, 200) { site = it } }
        item { DevField("联系邮箱（可选，不公开）", email, 120) { email = it } }
        item {
            val ready = !busy && name.trim().length >= 2
            com.heika.nativeapp.ui.HeikaLiquidGlassBox(
                hazeState = null,
                tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(HeikaRadii.control),
                contentPadding = PaddingValues(vertical = 12.dp),
                contentAlignment = Alignment.Center,
                glassColor = AppsTone.Gold,
                tintAlpha = if (ready) .2f else .06f,
                shadowElevation = 0.dp,
                modifier = Modifier.fillMaxWidth().padding(top = 4.dp).glassPress { if (ready) onSubmit(name, bio, site, email) },
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (busy) CircularProgressIndicator(Modifier.size(13.dp), strokeWidth = 1.6.dp, color = AppsTone.Gold)
                    Text("开通开发者身份", color = if (ready) AppsTone.Gold else MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}

@Composable
private fun DevWorkspace(
    state: AppsDevUiState,
    onOpenApp: (String) -> Unit,
    onCreate: () -> Unit,
    onEdit: (DeveloperApp) -> Unit,
    onWithdraw: (DeveloperApp) -> Unit,
    onToggle: (DeveloperApp) -> Unit,
    onDelete: (DeveloperApp) -> Unit,
) {
    val data = state.data
    var pendingDelete by remember { mutableStateOf<DeveloperApp?>(null) }
    LazyColumn(
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(HeikaRadii.group))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .62f))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(9.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                    AppsIconTile(data?.developer?.avatarUrl, data?.developer?.displayName ?: "开", size = 38, radius = 12)
                    Column(Modifier.weight(1f)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                data?.developer?.displayName.orEmpty().ifBlank { "开发者" },
                                color = MaterialTheme.colorScheme.onSurface,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                            )
                            if (data?.developer?.verified == true) {
                                Icon(HeikaIcons.Check, "已认证", tint = AppsTone.Gold, modifier = Modifier.size(11.dp))
                            }
                        }
                        Text(
                            "身份：${devRoleLabel(data?.role)}",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 9.sp,
                        )
                    }
                    HeikaLiquidGlassBox(
                        hazeState = null,
                        tier = LiquidGlassTier.Navigation,
                        shape = RoundedCornerShape(50),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 7.dp),
                        glassColor = AppsTone.Gold,
                        tintAlpha = .16f,
                        shadowElevation = 0.dp,
                        modifier = Modifier.glassPress(onCreate),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Icon(HeikaIcons.Add, null, tint = AppsTone.Gold, modifier = Modifier.size(12.dp))
                            Text("新建应用", color = AppsTone.Gold, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                    data?.stats?.let { stats ->
                        DevStat("应用", "${stats.totalApps}")
                        DevStat("已发布", "${stats.publishedApps}")
                        DevStat("浏览", compact(stats.totalViews))
                        DevStat("获取", compact(stats.totalAcquisitions))
                    }
                }
            }
        }

        item { AppsSectionHeader("我的应用", "共 ${data?.apps?.size ?: 0} 个", null) }

        if (data?.apps.isNullOrEmpty()) {
            item { AppsEmptyState("还没有应用", "点「新建应用」开始，保存草稿后随时补全资料再提交审核。") }
        } else {
            items(data!!.apps, key = { it.id }) { app ->
                DevAppRow(
                    app = app,
                    onOpen = { onOpenApp(app.slug) },
                    onEdit = { onEdit(app) },
                    onWithdraw = { onWithdraw(app) },
                    onToggle = { onToggle(app) },
                    onDelete = { pendingDelete = app },
                )
            }
        }
        item { Spacer(Modifier.height(80.dp)) }
    }

    pendingDelete?.let { app ->
        HeikaAlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text("删除《${app.name}》", fontSize = 15.sp, fontWeight = FontWeight.SemiBold) },
            text = { Text("删除后应用会从应用中心移除，已发布的安装包与记录会一并下架。此操作不可撤销。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp) },
            confirmButton = {
                TextButton(onClick = { onDelete(app); pendingDelete = null }) {
                    Text("确认删除", fontSize = 12.sp, color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = { TextButton(onClick = { pendingDelete = null }) { Text("取消", fontSize = 12.sp) } },
        )
    }
}

@Composable
private fun DevStat(label: String, value: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
    }
}

@Composable
private fun DevAppRow(
    app: DeveloperApp,
    onOpen: () -> Unit,
    onEdit: () -> Unit,
    onWithdraw: () -> Unit,
    onToggle: () -> Unit,
    onDelete: () -> Unit,
) {
    val tone = when (app.status) {
        "published" -> AppsTone.Jade
        "pending_review" -> AppsTone.Sky
        "rejected", "changes_requested" -> MaterialTheme.colorScheme.error
        "suspended" -> AppsTone.Violet
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(HeikaRadii.surface))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .55f))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AppsIconTile(app.iconUrl, app.name, size = 44, radius = 11)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(
                        app.name,
                        color = MaterialTheme.colorScheme.onSurface,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    AppsTagPill(app.statusLabel, tone, solid = true)
                    if (app.isOpenSource) AppsTagPill("开源", AppsTone.Jade)
                }
                Text(
                    buildString {
                        append(app.tagline.ifBlank { "未填写标语" })
                    },
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 10.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    buildString {
                        append(if (app.versionCount > 0) "v${app.latestVersion} · ${app.versionCount} 个版本" else "暂无版本")
                        append(" · 浏览 ${compact(app.viewCount)}")
                        append(" · 获取 ${compact(app.acquisitionCount)}")
                        if (app.fileCount > 0) append(" · ${app.fileCount} 个安装包")
                    },
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .75f),
                    fontSize = 9.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            DevAction("编辑", AppsTone.Gold, onEdit)
            if (app.revisionStatus == "pending_review") DevAction("撤回审核", AppsTone.Sky, onWithdraw)
            if (app.isLive) DevAction("隐藏", MaterialTheme.colorScheme.onSurfaceVariant, onToggle)
            else if (app.status == "unlisted" || app.status == "draft") DevAction("上架", AppsTone.Jade, onToggle)
            if (app.isLive) DevAction("查看", MaterialTheme.colorScheme.onSurfaceVariant, onOpen)
            Spacer(Modifier.weight(1f))
            DevAction("删除", MaterialTheme.colorScheme.error.copy(alpha = .8f), onDelete)
        }
    }
}

@Composable
private fun DevAction(label: String, tone: Color, onClick: () -> Unit) {
    Box(
        Modifier
            .clip(RoundedCornerShape(50))
            .background(tone.copy(alpha = .10f))
            .clickable(onClick = onClick)
            .padding(horizontal = 11.dp, vertical = 5.dp),
    ) {
        Text(label, color = tone, fontSize = 10.sp)
    }
}

@Composable
private fun DevEditor(
    draft: AppDraft,
    categories: List<com.heika.nativeapp.data.NativeAppCategory>,
    saving: Boolean,
    uploading: String?,
    onDraft: ((AppDraft) -> AppDraft) -> Unit,
    onPick: (String) -> Unit,
    onRemoveScreenshot: (String) -> Unit,
    onSave: (Boolean) -> Unit,
) {
    var featuresText by remember(draft.appId) { mutableStateOf(draft.features.joinToString("\n")) }
    var permissionsText by remember(draft.appId) { mutableStateOf(draft.permissionsSummary.joinToString("\n")) }

    LazyColumn(
        contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(11.dp),
    ) {
        item { DevField("应用名称", draft.name, 80) { v -> onDraft { it.copy(name = v) } } }
        item { DevField("一句话标语", draft.tagline, 140) { v -> onDraft { it.copy(tagline = v) } } }
        item {
            DevField("应用简介", draft.description, 4000, singleLine = false, minHeight = 110) { v ->
                onDraft { it.copy(description = v) }
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("分类", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(categories, key = { it.id }) { cat ->
                        AppsFilterChip(
                            label = cat.name,
                            active = draft.categoryId?.toString() == cat.id,
                        ) { onDraft { it.copy(categoryId = cat.id.toIntOrNull()) } }
                    }
                }
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("定价方式", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("free" to "免费", "freemium" to "免费+内购", "paid" to "付费").forEach { (value, label) ->
                        AppsFilterChip(label, draft.pricingType == value) { onDraft { it.copy(pricingType = value) } }
                    }
                }
            }
        }

        item {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    Modifier
                        .size(20.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .background(if (draft.isOpenSource) AppsTone.Jade.copy(alpha = .22f) else Color.White.copy(alpha = .06f))
                        .border(
                            0.5.dp,
                            if (draft.isOpenSource) AppsTone.Jade else Color.White.copy(alpha = .12f),
                            RoundedCornerShape(6.dp),
                        )
                        .clickable { onDraft { it.copy(isOpenSource = !it.isOpenSource) } },
                    contentAlignment = Alignment.Center,
                ) {
                    if (draft.isOpenSource) Icon(HeikaIcons.Check, null, tint = AppsTone.Jade, modifier = Modifier.size(13.dp))
                }
                Text("开源应用", color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp)
                if (draft.isOpenSource) {
                    Box(Modifier.weight(1f)) {
                        DevFieldInline(draft.license.orEmpty(), "许可证（如 MIT）") { v -> onDraft { it.copy(license = v.ifBlank { null }) } }
                    }
                }
            }
        }

        // 图标与封面
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                DevImagePicker(
                    label = "图标",
                    url = draft.iconUrl,
                    uploading = uploading == "icon",
                    size = 68,
                    onClick = { onPick("icon") },
                )
                DevImagePicker(
                    label = "封面",
                    url = draft.coverUrl,
                    uploading = uploading == "cover",
                    size = 68,
                    onClick = { onPick("cover") },
                )
            }
        }

        // 截图
        item {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("截图（最多 8 张）", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.weight(1f))
                    if (draft.screenshots.size < 8) {
                        Text(
                            if (uploading == "screenshot") "上传中…" else "添加截图",
                            color = AppsTone.Gold,
                            fontSize = 10.sp,
                            modifier = Modifier.clickable(enabled = uploading == null) { onPick("screenshot") }.padding(4.dp),
                        )
                    }
                }
                androidx.compose.foundation.lazy.LazyRow(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                    items(draft.screenshots, key = { it }) { url ->
                        Box(Modifier.width(96.dp).height(170.dp)) {
                            AsyncImage(
                                model = url,
                                contentDescription = "截图",
                                contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                                imageLoader = LocalHeikaImageLoader.current,
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(RoundedCornerShape(HeikaRadii.control))
                                    .border(0.5.dp, Color.White.copy(alpha = .1f), RoundedCornerShape(HeikaRadii.control)),
                            )
                            Box(
                                Modifier
                                    .align(Alignment.TopEnd)
                                    .padding(3.dp)
                                    .size(18.dp)
                                    .clip(RoundedCornerShape(50))
                                    .background(Color.Black.copy(alpha = .55f))
                                    .clickable { onRemoveScreenshot(url) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(HeikaIcons.Close, "移除", tint = Color.White, modifier = Modifier.size(11.dp))
                            }
                        }
                    }
                }
            }
        }

        item {
            DevField(
                "功能亮点（每行一条）",
                featuresText,
                2000,
                singleLine = false,
                minHeight = 80,
            ) { v ->
                featuresText = v
                onDraft { it.copy(features = v.split('\n').map(String::trim).filter(String::isNotBlank).take(12)) }
            }
        }

        item {
            DevField(
                "申请权限（每行一条）",
                permissionsText,
                1000,
                singleLine = false,
                minHeight = 64,
            ) { v ->
                permissionsText = v
                onDraft { it.copy(permissionsSummary = v.split('\n').map(String::trim).filter(String::isNotBlank).take(12)) }
            }
        }

        item {
            DevField("隐私说明", draft.privacySummary, 1000, singleLine = false, minHeight = 70) { v ->
                onDraft { it.copy(privacySummary = v) }
            }
        }

        item {
            Row(
                Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 90.dp),
                horizontalArrangement = Arrangement.spacedBy(9.dp),
            ) {
                Box(
                    Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(HeikaRadii.group))
                        .background(Color.White.copy(alpha = .06f))
                        .clickable(enabled = !saving) { onSave(false) }
                        .padding(vertical = 12.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(if (saving) "保存中…" else "保存草稿", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                }
                HeikaLiquidGlassBox(
                    hazeState = null,
                    tier = LiquidGlassTier.Navigation,
                    shape = RoundedCornerShape(HeikaRadii.group),
                    contentPadding = PaddingValues(vertical = 12.dp),
                    glassColor = AppsTone.Gold,
                    tintAlpha = if (saving) .06f else .18f,
                    shadowElevation = 0.dp,
                    modifier = Modifier.weight(1f).glassPress { if (!saving) onSave(true) },
                ) {
                    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        Text("提交审核", color = AppsTone.Gold, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    }
                }
            }
        }
    }
}

@Composable
private fun DevImagePicker(
    label: String,
    url: String?,
    uploading: Boolean,
    size: Int,
    onClick: () -> Unit,
) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(
            Modifier
                .size(size.dp)
                .clip(RoundedCornerShape(HeikaRadii.control))
                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .3f))
                .border(0.5.dp, Color.White.copy(alpha = .1f), RoundedCornerShape(HeikaRadii.control))
                .clickable(onClick = onClick),
            contentAlignment = Alignment.Center,
        ) {
            if (!url.isNullOrBlank() && !uploading) {
                AsyncImage(
                    model = url,
                    contentDescription = label,
                    contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                    imageLoader = LocalHeikaImageLoader.current,
                    modifier = Modifier.fillMaxSize(),
                )
            } else if (uploading) {
                CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 1.6.dp, color = AppsTone.Gold)
            } else {
                Icon(HeikaIcons.Add, label, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
            }
        }
        Text(if (url.isNullOrBlank()) "添加$label" else "更换$label", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
    }
}

/** 统一输入框：黑底、细描边、聚焦时不换主题色，保持与应用中心一致。 */
@Composable
private fun DevField(
    label: String,
    value: String,
    maxLength: Int,
    singleLine: Boolean = true,
    minHeight: Int = 44,
    onChange: (String) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.weight(1f))
            Text("${value.length}/$maxLength", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .6f), fontSize = 9.sp)
        }
        Box(
            Modifier
                .fillMaxWidth()
                .heightIn(min = minHeight.dp)
                .clip(RoundedCornerShape(HeikaRadii.control))
                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .45f))
                .border(0.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = .45f), RoundedCornerShape(HeikaRadii.control))
                .padding(horizontal = 10.dp, vertical = 9.dp),
        ) {
            if (value.isBlank()) {
                Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .55f), fontSize = 11.sp)
            }
            BasicTextField(
                value = value,
                onValueChange = { if (it.length <= maxLength) onChange(it) },
                textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, lineHeight = 18.sp),
                cursorBrush = SolidColor(AppsTone.Gold),
                singleLine = singleLine,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun DevFieldInline(value: String, placeholder: String, onChange: (String) -> Unit) {
    Box(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(HeikaRadii.control))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .4f))
            .padding(horizontal = 9.dp, vertical = 7.dp),
    ) {
        if (value.isBlank()) Text(placeholder, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .55f), fontSize = 10.sp)
        BasicTextField(
            value = value,
            onValueChange = { if (it.length <= 60) onChange(it) },
            singleLine = true,
            textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 11.sp),
            cursorBrush = SolidColor(AppsTone.Gold),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

private fun devRoleLabel(role: String?): String = when (role) {
    "owner" -> "所有者"
    "maintainer" -> "维护者"
    "viewer" -> "只读成员"
    else -> "开发者"
}

/** 读取相册图片，限制 4 MB（与服务端媒体通道一致），返回文件名、MIME 与字节。 */
private fun readImage(context: Context, uri: Uri): Triple<String, String, ByteArray>? = runCatching {
    val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
    val bytes = context.contentResolver.openInputStream(uri)?.use { stream ->
        val buffer = stream.readBytes()
        if (buffer.size > 4 * 1024 * 1024) null else buffer
    } ?: return null
    val ext = when {
        mime.contains("png") -> "png"
        mime.contains("webp") -> "webp"
        else -> "jpg"
    }
    Triple("app-image-${System.currentTimeMillis()}.$ext", mime, bytes)
}.getOrNull()
