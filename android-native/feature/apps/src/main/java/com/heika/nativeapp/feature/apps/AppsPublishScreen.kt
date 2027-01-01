package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.TextButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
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
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import com.heika.nativeapp.ui.HeikaAppleGlass
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaMarkdown
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.heikaElasticPress
import com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AppsPublishScreen(
    editAppId: String? = null,
    onBack: () -> Unit,
    onSaved: () -> Unit,
    onOpenWebPublish: (String) -> Unit = {},
    viewModel: AppsPublishViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()
    val hazeState = remember { HazeState() }
    val glassEnabled = rememberHeikaLiquidGlassEnabled()
    val context = LocalContext.current

    var imageUploadTarget by remember { mutableStateOf("icon") }
    var customTagInput by remember { mutableStateOf("") }
    var featureInput by remember { mutableStateOf("") }
    var descMode by remember { mutableStateOf("write") } // "write" | "preview"
    var categoryExpanded by remember { mutableStateOf(false) }
    var pricingExpanded by remember { mutableStateOf(false) }
    var showNativeUnavailableDialog by remember { mutableStateOf(false) }

    val pickImage = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            val maxSide = when (imageUploadTarget) {
                "icon" -> 512
                "cover" -> 1600
                else -> 1920
            }
            val prepared = readUploadImageAsWebp(context.contentResolver, uri, maxSide = maxSide, maxBytes = 1024 * 1024)
            if (prepared != null) {
                val note = "${formatUploadBytes(prepared.originalBytes)} → ${formatUploadBytes(prepared.bytes.size)}"
                viewModel.uploadImage(
                    target = imageUploadTarget,
                    fileName = "${imageUploadTarget}_${System.currentTimeMillis()}.${prepared.ext}",
                    mimeType = prepared.mime,
                    bytes = prepared.bytes,
                    compressNote = note,
                )
            } else {
                HeikaNoticeBus.show(HeikaLocale.t("图片读取或压缩失败，请更换其他图片"))
            }
        }
    }

    val pickShotMedia = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        if (uri != null) {
            val mime = context.contentResolver.getType(uri).orEmpty().lowercase()
            val name = uri.lastPathSegment.orEmpty()
            val isMotion = mime == "image/gif" || mime.startsWith("video/") ||
                name.endsWith(".gif", ignoreCase = true) ||
                name.endsWith(".mp4", ignoreCase = true) ||
                name.endsWith(".mov", ignoreCase = true) ||
                name.endsWith(".webm", ignoreCase = true) ||
                name.endsWith(".mkv", ignoreCase = true) ||
                name.endsWith(".avi", ignoreCase = true)
            if (isMotion) {
                viewModel.uploadMotionShot(
                    context = context,
                    uri = uri,
                    fileName = name.ifBlank { "shot_${System.currentTimeMillis()}.${if (mime == "image/gif") "gif" else "mp4"}" },
                    mimeType = mime.ifBlank { "video/mp4" },
                )
            } else {
                val prepared = readUploadImageAsWebp(context.contentResolver, uri, maxSide = 1920, maxBytes = 1024 * 1024)
                if (prepared != null) {
                    val note = "${formatUploadBytes(prepared.originalBytes)} → ${formatUploadBytes(prepared.bytes.size)}"
                    viewModel.uploadImage(
                        target = "shot",
                        fileName = "shot_${System.currentTimeMillis()}.${prepared.ext}",
                        mimeType = prepared.mime,
                        bytes = prepared.bytes,
                        compressNote = note,
                    )
                } else {
                    HeikaNoticeBus.show(HeikaLocale.t("素材读取或压缩失败，请更换其他图片/视频"))
                }
            }
        }
    }

    val pickPackage = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            if (bytes != null && bytes.isNotEmpty()) {
                val mime = context.contentResolver.getType(uri) ?: "application/octet-stream"
                val name = "app_package_${System.currentTimeMillis()}.apk"
                viewModel.uploadPackage(name, mime, bytes)
            }
        }
    }

    LaunchedEffect(editAppId) {
        viewModel.init(editAppId, context)
    }

    val (precheckScore, precheckItems) = remember(
        state.name, state.tagline, state.description,
        state.iconUrl, state.coverUrl, state.screenshots,
        state.channels, state.packageFileId,
    ) { state.computePrecheck() }

    Box(
        modifier = Modifier
            .fillMaxSize().statusBarsPadding()
            .background(p.bg),
    ) {
        if (state.loading) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = p.gold, modifier = Modifier.size(28.dp), strokeWidth = 2.5.dp)
            }
        } else if (state.showChooser) {
            // 入口引导页（1:1 对标网页端「发布或修订应用」）
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .background(p.bg)
                    .hazeSource(hazeState),
                contentPadding = PaddingValues(
                    top = rememberAppsTopContentPadding(62.dp),
                    bottom = rememberAppsBottomContentPadding(24.dp),
                    start = 16.dp,
                    end = 16.dp,
                ),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(HeikaLocale.t("开发者：${state.developerName}"), color = p.ink3, fontSize = 12.sp)
                        Text(HeikaLocale.t("发布或修订应用"), color = p.ink, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                        Text(
                            HeikaLocale.t("支持分步引导与一页全览两种创作视图，实时展示卡片效果与 100 分自动预审体检。"),
                            color = p.ink2,
                            fontSize = 13.sp,
                            lineHeight = 19.sp,
                        )
                    }
                }
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Surface(
                            modifier = Modifier
                                .weight(1f)
                                .clickable {
                                    showNativeUnavailableDialog = true
                                    HeikaNoticeBus.show(HeikaLocale.t("原生发布当前暂不可用，请使用网页端发布"))
                                },
                            shape = RoundedCornerShape(12.dp),
                            color = p.surface2.copy(alpha = 0.72f),
                            border = BorderStroke(0.7.dp, p.line),
                        ) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = p.surface,
                                        border = BorderStroke(0.6.dp, p.line),
                                        modifier = Modifier.size(34.dp),
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(HeikaIcons.Locked, contentDescription = null, tint = p.ink3, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                    Surface(
                                        shape = RoundedCornerShape(999.dp),
                                        color = p.surface,
                                        border = BorderStroke(0.5.dp, p.lineStrong),
                                    ) {
                                        Text(
                                            HeikaLocale.t("暂不可用"),
                                            color = p.ink3,
                                            fontSize = 10.sp,
                                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                        )
                                    }
                                }
                                Text(HeikaLocale.t("原生发布"), color = p.ink2, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                                Text(
                                    HeikaLocale.t("App 端原生编辑暂已停用，推荐使用网页端"),
                                    color = p.ink3,
                                    fontSize = 11.5.sp,
                                    lineHeight = 16.sp,
                                )
                            }
                        }
                        Surface(
                            modifier = Modifier
                                .weight(1f)
                                .clickable(enabled = !state.syncingDraftToWeb) {
                                    viewModel.prepareWebPublish(
                                        context = context,
                                        webPath = "/apps/developer/publish?app=1&from=app",
                                        onReady = onOpenWebPublish,
                                    )
                                },
                            shape = RoundedCornerShape(12.dp),
                            color = p.gold.copy(alpha = 0.08f),
                            border = BorderStroke(0.85.dp, p.goldLine),
                        ) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = p.gold.copy(alpha = 0.16f),
                                        border = BorderStroke(0.6.dp, p.goldLine),
                                        modifier = Modifier.size(34.dp),
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(HeikaIcons.Globe, contentDescription = null, tint = p.gold, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                    Surface(
                                        shape = RoundedCornerShape(999.dp),
                                        color = p.gold.copy(alpha = 0.18f),
                                        border = BorderStroke(0.5.dp, p.goldLine),
                                    ) {
                                        Text(
                                            if (state.syncingDraftToWeb) HeikaLocale.t("同步中…") else "推荐",
                                            color = p.gold,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                        )
                                    }
                                }
                                Text(HeikaLocale.t("网页端发布"), color = p.ink, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                                Text(
                                    HeikaLocale.t("功能完整，支持视频上传、AI 提示词与草稿同步"),
                                    color = p.ink2,
                                    fontSize = 11.5.sp,
                                    lineHeight = 16.sp,
                                )
                            }
                        }
                    }
                }
                if (state.hasLocalDraft) {
                    item {
                        ChooserActionCard(
                            icon = HeikaIcons.Edit,
                            title = HeikaLocale.t("继续云端草稿：${state.localDraftName}"),
                            subtitle = HeikaLocale.t("上次编辑于 ${state.localDraftTime.ifBlank { "刚刚" }} · 同步至网页端继续编辑"),
                            onClick = {
                                if (!state.syncingDraftToWeb) {
                                    viewModel.prepareWebPublish(
                                        context = context,
                                        webPath = "/apps/developer/publish?app=1&from=app",
                                        onReady = onOpenWebPublish,
                                    )
                                }
                            },
                        )
                    }
                }
                item {
                    ChooserActionCard(
                        icon = HeikaIcons.Sparkles,
                        title = HeikaLocale.t("网页端体验示范模板"),
                        subtitle = HeikaLocale.t("前往网页端一键预填标准字段结构，快速了解上架规范"),
                        onClick = {
                            if (!state.syncingDraftToWeb) {
                                viewModel.prepareWebPublish(
                                    context = context,
                                    webPath = "/apps/developer/publish?app=1&from=app",
                                    onReady = onOpenWebPublish,
                                )
                            }
                        },
                    )
                }
                if (state.existingApps.isNotEmpty()) {
                    item {
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            color = p.surface,
                            border = BorderStroke(0.7.dp, p.lineStrong),
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(HeikaLocale.t("修订已有应用"), color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                    Text("${state.existingApps.size}", color = p.ink3, fontSize = 12.sp)
                                }
                                state.existingApps.forEachIndexed { idx, app ->
                                    if (idx > 0) HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable {
                                                onOpenWebPublish("/apps/developer/publish?app=1&appId=${Uri.encode(app.id)}&from=app")
                                            }
                                            .padding(vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(app.latestRevision?.name ?: app.slug, color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                                            Text(HeikaLocale.t("${app.status} · 修订 #${app.latestRevision?.revisionNumber ?: 1}"), color = p.ink3, fontSize = 11.sp)
                                        }
                                        Icon(HeikaIcons.Forward, contentDescription = null, tint = p.ink3, modifier = Modifier.size(16.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 入口页液态玻璃顶栏
            PublishChooserTopBar(
                hazeState = hazeState,
                glassEnabled = glassEnabled,
                onBack = onBack,
                modifier = Modifier.align(Alignment.TopCenter),
            )

            if (showNativeUnavailableDialog) {
                AlertDialog(
                    onDismissRequest = { showNativeUnavailableDialog = false },
                    containerColor = p.surface,
                    titleContentColor = p.ink,
                    textContentColor = p.ink2,
                    title = { Text(HeikaLocale.t("原生发布暂不可用"), fontWeight = FontWeight.SemiBold, fontSize = 16.sp) },
                    text = {
                        Text(
                            HeikaLocale.t("为保证封面、演示视频与审核规范体验一致，App 端原生发布入口暂时停用。推荐直接前往网页端发布，本机草稿将自动实时同步。"),
                            fontSize = 13.5.sp,
                            lineHeight = 20.sp,
                        )
                    },
                    confirmButton = {
                        TextButton(
                            onClick = {
                                showNativeUnavailableDialog = false
                                viewModel.prepareWebPublish(
                                    context = context,
                                    webPath = "/apps/developer/publish?app=1&from=app",
                                    onReady = onOpenWebPublish,
                                )
                            },
                        ) {
                            Text(HeikaLocale.t("前往网页端发布"), color = p.gold, fontWeight = FontWeight.SemiBold)
                        }
                    },
                    dismissButton = {
                        TextButton(onClick = { showNativeUnavailableDialog = false }) {
                            Text(HeikaLocale.t("知道了"), color = p.ink3)
                        }
                    },
                )
            }
        } else {
            // 四步向导 / 全览主表单（接入 hazeSource + 液态玻璃顶底栏）
            val topPad = rememberAppsTopContentPadding(96.dp)
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .background(p.bg)
                    .hazeSource(hazeState),
                contentPadding = PaddingValues(
                    top = topPad,
                    bottom = rememberAppsBottomContentPadding(88.dp),
                    start = 16.dp,
                    end = 16.dp,
                ),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                val showStep1 = state.viewMode == "all" || state.currentStep == 1
                val showStep2 = state.viewMode == "all" || state.currentStep == 2
                val showStep3 = state.viewMode == "all" || state.currentStep == 3
                val showStep4 = state.viewMode == "all" || state.currentStep == 4

                // Step 1: 定位
                if (showStep1) {
                    item {
                        PublishSectionCard(title = HeikaLocale.t("作品定位与基础信息")) {
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = p.gold.copy(alpha = 0.08f),
                                border = BorderStroke(0.7.dp, p.goldLine.copy(alpha = 0.65f)),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(
                                    modifier = Modifier.padding(12.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    var ghUseAi by rememberSaveable { mutableStateOf(true) }
                                    val isGithubInput = remember(state.githubRepoUrl) {
                                        Regex("github\\.com/([^/\\s]+)/([^/\\s?#]+)", RegexOption.IGNORE_CASE).containsMatchIn(state.githubRepoUrl)
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(HeikaLocale.t("智能链接识别自动填表"), color = p.gold, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                                        Text(if (isGithubInput) HeikaLocale.t("GitHub 仓库") else HeikaLocale.t("官网 / GitHub"), color = p.ink3, fontSize = 10.5.sp)
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        OutlinedTextField(
                                            value = state.githubRepoUrl,
                                            onValueChange = { v -> viewModel.update { it.copy(githubRepoUrl = v) } },
                                            placeholder = { Text(HeikaLocale.t("粘贴官网 URL 或 GitHub 仓库链接"), fontSize = 12.sp) },
                                            singleLine = true,
                                            modifier = Modifier.weight(1f),
                                        )
                                        Surface(
                                            shape = RoundedCornerShape(10.dp),
                                            color = if (state.syncingGithub) p.surface3 else p.gold,
                                            modifier = Modifier.clickable(enabled = !state.syncingGithub) {
                                                viewModel.inspectSmartUrl(useAi = ghUseAi, mirrorImages = false)
                                            },
                                        ) {
                                            Text(
                                                text = if (state.syncingGithub) "识别中" else if (isGithubInput && ghUseAi) "AI 导入" else "识别填充",
                                                color = if (state.syncingGithub) p.ink2 else Color.Black,
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                            )
                                        }
                                    }
                                    if (state.iconCandidates.isNotEmpty()) {
                                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Text(HeikaLocale.t("检测到候选图标（点选设为应用图标）"), color = p.ink3, fontSize = 10.5.sp)
                                            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                itemsIndexed(state.iconCandidates) { idx, candidateUrl ->
                                                    val selected = state.iconUrl == candidateUrl
                                                    Box(
                                                        modifier = Modifier
                                                            .size(44.dp)
                                                            .clip(RoundedCornerShape(10.dp))
                                                            .background(p.surface2)
                                                            .border(
                                                                width = if (selected) 1.6.dp else 0.7.dp,
                                                                color = if (selected) p.gold else p.lineStrong,
                                                                shape = RoundedCornerShape(10.dp),
                                                            )
                                                            .clickable { viewModel.selectIconCandidate(candidateUrl) },
                                                        contentAlignment = Alignment.Center,
                                                    ) {
                                                        AsyncImage(
                                                            model = candidateUrl,
                                                            imageLoader = LocalHeikaImageLoader.current,
                                                            contentDescription = HeikaLocale.t("候选图标 ${idx + 1}"),
                                                            contentScale = ContentScale.Crop,
                                                            modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(9.dp)),
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        if (isGithubInput) {
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = if (ghUseAi) p.gold.copy(alpha = 0.16f) else p.surface2,
                                                border = BorderStroke(0.6.dp, if (ghUseAi) p.goldLine else p.lineStrong),
                                                modifier = Modifier.clickable { ghUseAi = !ghUseAi },
                                            ) {
                                                Text(
                                                    if (ghUseAi) HeikaLocale.t("DeepSeek 精编 · 开") else "DeepSeek 精编 · 关",
                                                    color = if (ghUseAi) p.gold else p.ink3,
                                                    fontSize = 10.5.sp,
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                                )
                                            }
                                        } else {
                                            Text(HeikaLocale.t("仅填充当前为空的字段，不覆盖手填内容"), color = p.ink3, fontSize = 10.5.sp)
                                        }
                                        state.lastImageCompressInfo?.let { info ->
                                            Spacer(Modifier.weight(1f))
                                            Text("WebP: $info", color = p.ink3, fontSize = 10.sp)
                                        }
                                    }
                                }
                            }
                            PublishFieldLabel(HeikaLocale.t("应用名称"))
                            OutlinedTextField(
                                value = state.name,
                                onValueChange = { v -> viewModel.update { it.copy(name = v) } },
                                placeholder = { Text(HeikaLocale.t("输入应用名称"), fontSize = 13.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            PublishFieldLabel(HeikaLocale.t("一句话亮点"))
                            OutlinedTextField(
                                value = state.tagline,
                                onValueChange = { v -> viewModel.update { it.copy(tagline = v) } },
                                placeholder = { Text(HeikaLocale.t("简明概括核心价值"), fontSize = 13.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            PublishFieldLabel(HeikaLocale.t("所属分类"))
                            val activeCatName = state.categories.firstOrNull { it.id == state.categoryId }?.name ?: HeikaLocale.t("暂不指定")
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = p.surface2,
                                border = BorderStroke(0.7.dp, p.lineStrong),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { categoryExpanded = !categoryExpanded },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(activeCatName, color = p.ink, fontSize = 13.sp)
                                    Text(if (categoryExpanded) "▴" else "▾", color = p.ink3, fontSize = 12.sp)
                                }
                            }
                            com.heika.nativeapp.ui.HeikaExpandable(visible = categoryExpanded) {
                                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    state.categories.forEach { cat ->
                                        AppFilterPill(cat.name, state.categoryId == cat.id) {
                                            viewModel.update { it.copy(categoryId = cat.id) }
                                            categoryExpanded = false
                                        }
                                    }
                                }
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                PublishFieldLabel(HeikaLocale.t("应用标签"))
                                Text("${state.tags.size} / 6", color = p.ink3, fontSize = 11.sp)
                            }
                            val presetTags = listOf(HeikaLocale.t("效率工具"), HeikaLocale.t("AI 助手"), HeikaLocale.t("本地优先"), HeikaLocale.t("开源免费"), HeikaLocale.t("设计创作"), HeikaLocale.t("开发者工具"), HeikaLocale.t("跨平台"), HeikaLocale.t("隐私友好"))
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                presetTags.forEach { tag ->
                                    val selected = tag in state.tags
                                    AppFilterPill(tag, selected) {
                                        viewModel.update { s ->
                                            val next = if (selected) s.tags - tag else if (s.tags.size < 6) s.tags + tag else s.tags
                                            s.copy(tags = next)
                                        }
                                    }
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                OutlinedTextField(
                                    value = customTagInput,
                                    onValueChange = { if (it.length <= 16) customTagInput = it },
                                    placeholder = { Text(HeikaLocale.t("输入自定义短标签"), fontSize = 12.sp) },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = p.surface2,
                                    border = BorderStroke(0.7.dp, p.lineStrong),
                                    modifier = Modifier.clickable {
                                        val clean = customTagInput.trim()
                                        if (clean.isNotBlank() && clean !in state.tags && state.tags.size < 6) {
                                            viewModel.update { it.copy(tags = it.tags + clean) }
                                            customTagInput = ""
                                        }
                                    },
                                ) {
                                    Text(HeikaLocale.t("+ 添加"), color = p.ink, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp))
                                }
                            }

                            PublishFieldLabel(HeikaLocale.t("开源与协议模式"))
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                listOf("closed" to HeikaLocale.t("闭源"), "osi" to HeikaLocale.t("主流开源协议"), "custom" to HeikaLocale.t("自定义开源")).forEach { (mode, label) ->
                                    AppFilterPill(label, state.openSourceMode == mode, modifier = Modifier.weight(1f)) {
                                        viewModel.update { it.copy(openSourceMode = mode) }
                                    }
                                }
                            }
                            if (state.isOpenSource) {
                                OutlinedTextField(
                                    value = state.license,
                                    onValueChange = { v -> viewModel.update { it.copy(license = v) } },
                                    label = { Text(HeikaLocale.t("开源许可证"), fontSize = 12.sp) },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                    }
                }

                // Step 2: 视觉
                if (showStep2) {
                    item {
                        PublishSectionCard(title = HeikaLocale.t("视觉封面与详情呈现")) {
                            PublishFieldLabel(HeikaLocale.t("应用图标（支持拖拽图片）"))
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = p.surface2,
                                border = BorderStroke(0.7.dp, p.line),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    AppSquircleIcon(state.iconUrl, state.name.ifBlank { "A" }, size = 56.dp, cornerRadius = 12.dp)
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = p.surface3,
                                        border = BorderStroke(0.7.dp, p.lineStrong),
                                        modifier = Modifier.clickable(enabled = !state.uploadingImage) {
                                            imageUploadTarget = "icon"
                                            pickImage.launch("image/*")
                                        },
                                    ) {
                                        Text(
                                            text = if (state.uploadingImage && imageUploadTarget == "icon") "上传中..." else "↑ 选择图片",
                                            color = p.ink,
                                            fontSize = 12.sp,
                                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
                                        )
                                    }
                                }
                            }

                            PublishFieldLabel(HeikaLocale.t("封面图（推荐 16:9）"))
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = p.surface2,
                                border = BorderStroke(0.7.dp, p.line),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(148.dp)
                                            .clip(RoundedCornerShape(8.dp))
                                            .background(p.surface3),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        if (!state.coverUrl.isNullOrBlank()) {
                                            AsyncImage(
                                                model = state.coverUrl,
                                                imageLoader = LocalHeikaImageLoader.current,
                                                contentDescription = HeikaLocale.t("封面图"),
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier.fillMaxSize(),
                                            )
                                        } else {
                                            Icon(HeikaIcons.Sparkles, contentDescription = null, tint = p.ink3, modifier = Modifier.size(30.dp))
                                        }
                                    }
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = p.surface3,
                                        border = BorderStroke(0.7.dp, p.lineStrong),
                                        modifier = Modifier.clickable(enabled = !state.uploadingImage) {
                                            imageUploadTarget = "cover"
                                            pickImage.launch("image/*")
                                        },
                                    ) {
                                        Text(
                                            text = if (state.uploadingImage && imageUploadTarget == "cover") "上传中..." else "↑ 选择图片",
                                            color = p.ink,
                                            fontSize = 12.sp,
                                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                                        )
                                    }
                                }
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                PublishFieldLabel(HeikaLocale.t("多图展示"))
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("${state.screenshots.size} / 8", color = p.ink3, fontSize = 11.sp)
                                    Surface(
                                        shape = RoundedCornerShape(8.dp),
                                        color = p.surface2,
                                        border = BorderStroke(0.7.dp, p.lineStrong),
                                        modifier = Modifier.clickable(enabled = !state.uploadingImage && state.screenshots.size < 8) {
                                            imageUploadTarget = "shot"
                                            pickShotMedia.launch(arrayOf("image/*", "video/*"))
                                        },
                                    ) {
                                        Text(HeikaLocale.t("↑ 选图/动图/视频"), color = p.ink, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp))
                                    }
                                }
                            }
                            if (state.screenshots.isEmpty()) {
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = p.surface2,
                                    border = BorderStroke(0.7.dp, p.line),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable(enabled = !state.uploadingImage) {
                                            imageUploadTarget = "shot"
                                            pickShotMedia.launch(arrayOf("image/*", "video/*"))
                                        },
                                ) {
                                    Column(
                                        modifier = Modifier.padding(vertical = 22.dp, horizontal = 12.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Icon(HeikaIcons.Add, contentDescription = null, tint = p.ink3, modifier = Modifier.size(20.dp))
                                        Text(HeikaLocale.t("支持图片、GIF 动图或短视频（最多 8 项，自动压缩转码）"), color = p.ink3, fontSize = 12.sp)
                                    }
                                }
                            } else {
                                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    itemsIndexed(state.screenshots) { idx, shotUrl ->
                                        Box(
                                            modifier = Modifier
                                                .size(width = 144.dp, height = 96.dp)
                                                .clip(RoundedCornerShape(8.dp))
                                                .background(p.surface2),
                                        ) {
                                            if (isAppVideoUrl(shotUrl)) {
                                                Box(
                                                    modifier = Modifier.fillMaxSize().background(Color(0xEB0E1015)),
                                                    contentAlignment = Alignment.Center,
                                                ) {
                                                    Text(
                                                        HeikaLocale.t("动图 #${idx + 1}"),
                                                        color = Color.White,
                                                        fontSize = 11.sp,
                                                        fontWeight = FontWeight.SemiBold,
                                                        modifier = Modifier
                                                            .clip(RoundedCornerShape(999.dp))
                                                            .background(Color(0x88000000))
                                                            .padding(horizontal = 8.dp, vertical = 3.dp),
                                                    )
                                                }
                                            } else {
                                                AsyncImage(
                                                    model = shotUrl,
                                                    imageLoader = LocalHeikaImageLoader.current,
                                                    contentDescription = null,
                                                    contentScale = ContentScale.Crop,
                                                    modifier = Modifier.fillMaxSize(),
                                                )
                                            }
                                            Box(
                                                modifier = Modifier
                                                    .align(Alignment.TopEnd)
                                                    .padding(4.dp)
                                                    .size(22.dp)
                                                    .clip(CircleShape)
                                                    .background(Color.Black.copy(alpha = 0.65f))
                                                    .clickable {
                                                        viewModel.update { it.copy(screenshots = it.screenshots.filterIndexed { i, _ -> i != idx }) }
                                                    },
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("删除"), tint = Color.White, modifier = Modifier.size(12.dp))
                                            }
                                        }
                                    }
                                }
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                PublishFieldLabel(HeikaLocale.t("功能说明与使用场景 (Markdown)"))
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(HeikaLocale.t("${state.description.length} 字"), color = p.ink3, fontSize = 11.sp, modifier = Modifier.align(Alignment.CenterVertically))
                                    AppFilterPill(HeikaLocale.t("写作"), descMode == "write") { descMode = "write" }
                                    AppFilterPill(HeikaLocale.t("预览"), descMode == "preview") { descMode = "preview" }
                                }
                            }
                            if (descMode == "write") {
                                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    val tools = listOf(
                                        "粗体" to HeikaLocale.t("**强调内容**"),
                                        "小标题" to HeikaLocale.t("\n## 小标题\n"),
                                        "列表" to HeikaLocale.t("\n- 特性要点"),
                                        "代码" to "`code`",
                                        "链接" to HeikaLocale.t("[链接说明](https://)"),
                                        "插入结构模板" to HeikaLocale.t("\n## 核心工作流\n- \n\n## 适用人群\n- "),
                                    )
                                    itemsIndexed(tools) { _, (label, snippet) ->
                                        Surface(
                                            shape = RoundedCornerShape(8.dp),
                                            color = p.surface2,
                                            border = BorderStroke(0.6.dp, p.lineStrong),
                                            modifier = Modifier.clickable {
                                                viewModel.update { it.copy(description = it.description + snippet) }
                                            },
                                        ) {
                                            Text(label, color = p.ink2, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp))
                                        }
                                    }
                                }
                                OutlinedTextField(
                                    value = state.description,
                                    onValueChange = { v -> viewModel.update { it.copy(description = v) } },
                                    placeholder = { Text(HeikaLocale.t("介绍核心工作流、适用人群、安装方式与设计亮点（支持 Markdown）"), fontSize = 12.sp) },
                                    minLines = 4,
                                    maxLines = 8,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            } else {
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = p.surface2,
                                    border = BorderStroke(0.7.dp, p.line),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Box(modifier = Modifier.padding(12.dp)) {
                                        if (state.description.isBlank()) {
                                            Text(HeikaLocale.t("暂无内容可预览"), color = p.ink3, fontSize = 12.sp)
                                        } else {
                                            HeikaMarkdown(source = state.description, modifier = Modifier.fillMaxWidth())
                                        }
                                    }
                                }
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                PublishFieldLabel(HeikaLocale.t("亮点清单"))
                                Text("${state.features.size} / 12", color = p.ink3, fontSize = 11.sp)
                            }
                            state.features.forEachIndexed { idx, feat ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text("✓ $feat", color = p.ink, fontSize = 12.5.sp, modifier = Modifier.weight(1f))
                                    Text(
                                        HeikaLocale.t("删除"),
                                        color = p.danger,
                                        fontSize = 11.sp,
                                        modifier = Modifier.clickable {
                                            viewModel.update { it.copy(features = it.features.filterIndexed { i, _ -> i != idx }) }
                                        },
                                    )
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                OutlinedTextField(
                                    value = featureInput,
                                    onValueChange = { featureInput = it },
                                    placeholder = { Text(HeikaLocale.t("添加一条核心亮点"), fontSize = 12.sp) },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = p.surface2,
                                    border = BorderStroke(0.7.dp, p.lineStrong),
                                    modifier = Modifier.clickable {
                                        val clean = featureInput.trim()
                                        if (clean.isNotBlank() && state.features.size < 12) {
                                            viewModel.update { it.copy(features = it.features + clean) }
                                            featureInput = ""
                                        }
                                    },
                                ) {
                                    Text(HeikaLocale.t("+ 添加"), color = p.ink, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp))
                                }
                            }

                            PublishFieldLabel(HeikaLocale.t("隐私与权限说明"))
                            OutlinedTextField(
                                value = state.privacySummary,
                                onValueChange = { v -> viewModel.update { it.copy(privacySummary = v) } },
                                placeholder = { Text(HeikaLocale.t("例如：所有笔记与配置均保存在本地设备，不上传云端"), fontSize = 12.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }

                // Step 3: 渠道
                if (showStep3) {
                    item {
                        PublishSectionCard(title = HeikaLocale.t("分发渠道与版本配置")) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                PublishFieldLabel(HeikaLocale.t("选择分发渠道"))
                                Text(HeikaLocale.t("已选 ${state.channels.size} 项"), color = p.ink3, fontSize = 11.sp)
                            }
                            val channelDefs = listOf(
                                "web_app" to HeikaLocale.t("Web 在线应用"),
                                "github" to HeikaLocale.t("GitHub 仓库"),
                                "official_site" to HeikaLocale.t("官方网站下载"),
                                "miniprogram" to HeikaLocale.t("微信小程序"),
                                "agent_platform" to HeikaLocale.t("Agent 平台"),
                            )
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                channelDefs.forEach { (type, label) ->
                                    val selected = state.channels.any { it.type == type }
                                    AppFilterPill(label, selected) {
                                        viewModel.update { s ->
                                            val next = if (selected) {
                                                s.channels.filterNot { it.type == type }
                                            } else {
                                                s.channels + PublishChannelDraft(type, defaultChannelLabel(type), "")
                                            }
                                            s.copy(channels = next)
                                        }
                                    }
                                }
                            }

                            state.channels.forEachIndexed { idx, ch ->
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = p.surface2,
                                    border = BorderStroke(0.7.dp, p.line),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Text(defaultChannelLabel(ch.type), color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                            Icon(
                                                HeikaIcons.Close,
                                                contentDescription = HeikaLocale.t("移除渠道"),
                                                tint = p.ink3,
                                                modifier = Modifier
                                                    .size(16.dp)
                                                    .clickable {
                                                        viewModel.update { s -> s.copy(channels = s.channels.filterIndexed { i, _ -> i != idx }) }
                                                    },
                                            )
                                        }
                                        OutlinedTextField(
                                            value = ch.label,
                                            onValueChange = { v ->
                                                viewModel.update { s ->
                                                    s.copy(channels = s.channels.mapIndexed { i, item -> if (i == idx) item.copy(label = v) else item })
                                                }
                                            },
                                            placeholder = { Text(HeikaLocale.t("渠道展示名称"), fontSize = 12.sp) },
                                            singleLine = true,
                                            modifier = Modifier.fillMaxWidth(),
                                        )
                                        OutlinedTextField(
                                            value = ch.url,
                                            onValueChange = { v ->
                                                viewModel.update { s ->
                                                    s.copy(channels = s.channels.mapIndexed { i, item -> if (i == idx) item.copy(url = v) else item })
                                                }
                                            },
                                            placeholder = { Text("https://app.example.com", fontSize = 12.sp) },
                                            singleLine = true,
                                            modifier = Modifier.fillMaxWidth(),
                                        )
                                    }
                                }
                            }

                            PublishFieldLabel(HeikaLocale.t("版本号与 GitHub 一键同步"))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                OutlinedTextField(
                                    value = state.githubRepoUrl,
                                    onValueChange = { v -> viewModel.update { it.copy(githubRepoUrl = v) } },
                                    placeholder = { Text(HeikaLocale.t("GitHub 仓库地址"), fontSize = 12.sp) },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = p.surface2,
                                    border = BorderStroke(0.7.dp, p.lineStrong),
                                    modifier = Modifier.clickable(enabled = !state.syncingGithub) { viewModel.syncGithubRelease() },
                                ) {
                                    Text(
                                        text = if (state.syncingGithub) HeikaLocale.t("同步中...") else "同步 Release",
                                        color = p.ink,
                                        fontSize = 11.5.sp,
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 12.dp),
                                    )
                                }
                            }
                            OutlinedTextField(
                                value = state.versionName,
                                onValueChange = { v -> viewModel.update { it.copy(versionName = v) } },
                                label = { Text(HeikaLocale.t("版本号"), fontSize = 12.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = state.targetPlatforms,
                                onValueChange = { v -> viewModel.update { it.copy(targetPlatforms = v) } },
                                label = { Text(HeikaLocale.t("适用平台"), fontSize = 12.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = state.minOs,
                                onValueChange = { v -> viewModel.update { it.copy(minOs = v) } },
                                label = { Text(HeikaLocale.t("最低系统（可选）"), fontSize = 12.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = state.changelog,
                                onValueChange = { v -> viewModel.update { it.copy(changelog = v) } },
                                label = { Text(HeikaLocale.t("更新日志"), fontSize = 12.sp) },
                                placeholder = { Text(HeikaLocale.t("简述本次新增或修复内容"), fontSize = 12.sp) },
                                minLines = 2,
                                maxLines = 4,
                                modifier = Modifier.fillMaxWidth(),
                            )

                            PublishFieldLabel(HeikaLocale.t("定价模式"))
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = p.surface2,
                                border = BorderStroke(0.7.dp, p.lineStrong),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { pricingExpanded = !pricingExpanded },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(if (state.pricingType == "paid") HeikaLocale.t("黑卡币付费获取") else HeikaLocale.t("免费获取"), color = p.ink, fontSize = 13.sp)
                                    Text(if (pricingExpanded) "▴" else "▾", color = p.ink3, fontSize = 12.sp)
                                }
                            }
                            if (pricingExpanded) {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    AppFilterPill(HeikaLocale.t("免费获取"), state.pricingType == "free") {
                                        viewModel.update { it.copy(pricingType = "free", priceCoins = 0) }
                                        pricingExpanded = false
                                    }
                                    AppFilterPill(HeikaLocale.t("黑卡币付费"), state.pricingType == "paid") {
                                        viewModel.update { it.copy(pricingType = "paid", priceCoins = it.priceCoins.coerceAtLeast(10)) }
                                        pricingExpanded = false
                                    }
                                }
                            }
                            if (state.pricingType == "paid") {
                                OutlinedTextField(
                                    value = state.priceCoins.toString(),
                                    onValueChange = { v ->
                                        val parsed = v.filter { it.isDigit() }.toIntOrNull() ?: 0
                                        viewModel.update { it.copy(priceCoins = parsed) }
                                    },
                                    label = { Text(HeikaLocale.t("所需黑卡币"), fontSize = 12.sp) },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }

                            PublishFieldLabel(HeikaLocale.t("演示视频地址（选填，mp4/webm 或 B站/YouTube 链接）"))
                            OutlinedTextField(
                                value = state.videoUrl,
                                onValueChange = { v -> viewModel.update { it.copy(videoUrl = v) } },
                                placeholder = { Text("https://...", fontSize = 12.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )

                            PublishFieldLabel(HeikaLocale.t("黑卡托管安装包（选填，≤ 100MB）"))
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = p.surface2,
                                border = BorderStroke(0.7.dp, p.line),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable(enabled = !state.uploadingPackage) { pickPackage.launch("*/*") },
                            ) {
                                Column(
                                    modifier = Modifier.padding(vertical = 18.dp, horizontal = 12.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Icon(HeikaIcons.Download, contentDescription = null, tint = p.ink2, modifier = Modifier.size(18.dp))
                                    Text(
                                        text = state.packageFileName?.let { "已上传：$it（点击替换）" }
                                            ?: if (state.uploadingPackage) "安装包上传中..." else "点击选择安装包文件（需先存草稿生成应用记录）",
                                        color = p.ink2,
                                        fontSize = 12.sp,
                                    )
                                }
                            }
                        }
                    }
                }

                // Step 4: 提交与 100 分预审体检
                if (showStep4) {
                    item {
                        PublishPreviewCard(
                            state = state,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    item {
                        PublishSectionCard(
                            title = HeikaLocale.t("自动预审规则体检"),
                            trailing = {
                                val failCount = precheckItems.count { it.status == "fail" }
                                val badgeColor = if (precheckScore >= 90) p.jade else if (precheckScore >= 70) p.gold else p.danger
                                AppTier3Badge(HeikaLocale.t("$precheckScore 分 · $failCount 项待修"), accent = badgeColor)
                            },
                        ) {
                            precheckItems.forEach { item ->
                                val itemColor = when (item.status) {
                                    "pass" -> p.jade
                                    "warn" -> p.gold
                                    else -> p.danger
                                }
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = p.surface2,
                                    border = BorderStroke(0.6.dp, itemColor.copy(alpha = 0.35f)),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable {
                                            viewModel.update { it.copy(viewMode = "step", currentStep = item.step) }
                                        },
                                ) {
                                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                        Text(item.title, color = itemColor, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                        Text(item.detail, color = p.ink2, fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }
                    item {
                        val validChannels = state.channels.count { it.url.trim().startsWith("http") } + if (state.packageFileId != null) 1 else 0
                        PublishSectionCard(title = HeikaLocale.t("提交前核对")) {
                            SummaryRow(HeikaLocale.t("应用定位"), HeikaLocale.t("${state.name.ifBlank { "未填写" }} · ${state.categories.firstOrNull { it.id == state.categoryId }?.name ?: "独立应用"}"))
                            SummaryRow(HeikaLocale.t("开源协议"), if (state.isOpenSource) state.license else "闭源")
                            SummaryRow(HeikaLocale.t("标签与亮点"), HeikaLocale.t("标签 ${state.tags.size} 个 · 亮点 ${state.features.size} 条"))
                            SummaryRow(HeikaLocale.t("视觉素材"), HeikaLocale.t("图标 ${if (state.iconUrl.isNullOrBlank()) "未传" else "已传"} · 封面 ${if (state.coverUrl.isNullOrBlank()) "未传" else "已传"} · 展示图 ${state.screenshots.size} 张"))
                            SummaryRow(HeikaLocale.t("渠道与版本"), HeikaLocale.t("有效渠道 $validChannels 个 · v${state.versionName}"))

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                QuickJumpChip(HeikaLocale.t("去填名称")) { viewModel.update { it.copy(viewMode = "step", currentStep = 1) } }
                                QuickJumpChip(HeikaLocale.t("去传图片")) { viewModel.update { it.copy(viewMode = "step", currentStep = 2) } }
                                QuickJumpChip(HeikaLocale.t("去配渠道")) { viewModel.update { it.copy(viewMode = "step", currentStep = 3) } }
                            }
                        }
                    }
                }
            }

            // 顶部液态玻璃向导控制栏
            PublishWizardTopBar(
                hazeState = hazeState,
                glassEnabled = glassEnabled,
                viewMode = state.viewMode,
                currentStep = state.currentStep,
                precheckScore = precheckScore,
                onBack = onBack,
                onTogglePreview = { viewModel.update { it.copy(previewModalOpen = true) } },
                onToggleViewMode = { mode -> viewModel.update { it.copy(viewMode = mode) } },
                onFillDemo = { viewModel.applyDemoTemplate() },
                onSelectStep = { step -> viewModel.update { it.copy(currentStep = step) } },
                modifier = Modifier.align(Alignment.TopCenter),
            )

            // 底部液态玻璃操作栏（上一步 / 下一步 / 存草稿 / 提交审核）
            PublishBottomGlassBar(
                hazeState = hazeState,
                currentStep = state.currentStep,
                viewMode = state.viewMode,
                saving = state.saving,
                onPrev = {
                    if (state.currentStep > 1) viewModel.update { it.copy(currentStep = it.currentStep - 1) }
                },
                onNext = {
                    if (state.currentStep < 4) viewModel.update { it.copy(currentStep = it.currentStep + 1) }
                },
                onSaveDraft = { viewModel.submit(submitForReview = false, context = context, onDone = onSaved) },
                onSubmitReview = { viewModel.submit(submitForReview = true, context = context, onDone = onSaved) },
                modifier = Modifier.align(Alignment.BottomCenter),
            )

            if (state.previewModalOpen) {
                AppsGlassModal(
                    onDismissRequest = { viewModel.update { it.copy(previewModalOpen = false) } },
                    hazeState = hazeState,
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(HeikaLocale.t("应用卡片实时预览"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                            Icon(
                                HeikaIcons.Close,
                                contentDescription = HeikaLocale.t("关闭"),
                                tint = p.ink2,
                                modifier = Modifier
                                    .size(18.dp)
                                    .clickable { viewModel.update { it.copy(previewModalOpen = false) } },
                            )
                        }
                        PublishPreviewCard(state = state, modifier = Modifier.fillMaxWidth())
                    }
                }
            }
        }
    }
}

@Composable
private fun PublishChooserTopBar(
    hazeState: HazeState,
    glassEnabled: Boolean,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val p = rememberAppsPalette()
    Row(
        modifier = modifier
            .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        HeikaLiquidGlassIconButton(onClick = onBack, hazeState = hazeState, size = 38.dp, tintAlpha = if (p.dark) 0.30f else 0.46f, glassEnabled = glassEnabled) {
            Icon(HeikaIcons.Back, contentDescription = HeikaLocale.t("返回"), tint = p.ink, modifier = Modifier.size(18.dp))
        }
        Text(HeikaLocale.t("发布应用"), color = p.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun PublishWizardTopBar(
    hazeState: HazeState,
    glassEnabled: Boolean,
    viewMode: String,
    currentStep: Int,
    precheckScore: Int,
    onBack: () -> Unit,
    onTogglePreview: () -> Unit,
    onToggleViewMode: (String) -> Unit,
    onFillDemo: () -> Unit,
    onSelectStep: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val p = rememberAppsPalette()
    val glassBg = if (p.dark) HeikaAppleGlass.DarkSurface else HeikaAppleGlass.LightSurface
    val glassTint = if (p.dark) 0.30f else 0.46f
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // 顶栏只保留悬浮胶囊：返回圆钮 + 居中标题胶囊 + 预览/提交按钮，不再使用整条长玻璃底栏。
        Box(Modifier.fillMaxWidth().height(46.dp)) {
            HeikaLiquidGlassIconButton(
                onClick = onBack,
                hazeState = hazeState,
                size = 36.dp,
                tintAlpha = glassTint,
                glassEnabled = glassEnabled,
                modifier = Modifier.align(Alignment.CenterStart),
            ) {
                Icon(HeikaIcons.Back, contentDescription = HeikaLocale.t("返回"), tint = p.ink, modifier = Modifier.size(17.dp))
            }
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                modifier = Modifier.align(Alignment.Center).height(36.dp),
                tier = LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(999.dp),
                contentPadding = PaddingValues(horizontal = 16.dp),
                contentAlignment = Alignment.Center,
                glassColor = glassBg,
                tintAlpha = glassTint,
                refractionHeight = 7.dp,
                refractionAmount = 9.dp,
                dispersionAmount = 1.2.dp,
                shadowElevation = 5.dp,
                rimWidth = 0.7.dp,
            ) {
                Text(HeikaLocale.t("发布应用"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            }
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                modifier = Modifier.align(Alignment.CenterEnd).height(36.dp).clickable(onClick = onTogglePreview),
                tier = LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(999.dp),
                contentPadding = PaddingValues(horizontal = 14.dp),
                contentAlignment = Alignment.Center,
                glassColor = glassBg,
                tintAlpha = glassTint,
                refractionHeight = 7.dp,
                refractionAmount = 9.dp,
                dispersionAmount = 1.2.dp,
                shadowElevation = 5.dp,
                rimWidth = 0.7.dp,
            ) {
                Text(HeikaLocale.t("预览"), color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            }
        }

        var controlsExpanded by rememberSaveable { mutableStateOf(false) }
        val stepLabels = listOf(1 to HeikaLocale.t("定位"), 2 to HeikaLocale.t("视觉"), 3 to HeikaLocale.t("渠道"), 4 to HeikaLocale.t("提交"))
        val currentLabel = stepLabels.firstOrNull { it.first == currentStep }?.second ?: HeikaLocale.t("定位")
        val scoreColor = if (precheckScore >= 90) p.jade else if (precheckScore >= 70) p.gold else p.danger
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = p.surface2.copy(alpha = if (p.dark) 0.62f else 0.78f),
                border = BorderStroke(0.7.dp, if (controlsExpanded) p.goldLine else p.lineStrong.copy(alpha = 0.75f)),
                modifier = Modifier.clickable { controlsExpanded = !controlsExpanded },
            ) {
                Text(
                    text = if (viewMode == "step") "$currentStep/4 $currentLabel ${if (controlsExpanded) "▴" else "▾"}" else "全览模式 ${if (controlsExpanded) "▴" else "▾"}",
                    color = p.ink,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                )
            }
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = scoreColor.copy(alpha = 0.14f),
                border = BorderStroke(0.6.dp, scoreColor.copy(alpha = 0.42f)),
                modifier = Modifier.clickable {
                    onToggleViewMode("step")
                    onSelectStep(4)
                },
            ) {
                Text(
                    text = HeikaLocale.t("预审 $precheckScore 分"),
                    color = scoreColor,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                )
            }
        }

        if (controlsExpanded) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    PublishTopChip(HeikaLocale.t("分步"), viewMode == "step") { onToggleViewMode("step") }
                    PublishTopChip(HeikaLocale.t("全览"), viewMode == "all") { onToggleViewMode("all") }
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = p.surface2.copy(alpha = if (p.dark) 0.42f else 0.62f),
                    border = BorderStroke(0.7.dp, p.lineStrong.copy(alpha = 0.80f)),
                    modifier = Modifier.clickable {
                        onFillDemo()
                        controlsExpanded = false
                    },
                ) {
                    Text(HeikaLocale.t("填入示例"), color = p.ink, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp))
                }
            }
        }

        if (controlsExpanded && viewMode == "step") {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                stepLabels.forEach { (step, label) ->
                    val active = currentStep == step
                    val done = currentStep > step
                    Surface(
                        modifier = Modifier
                            .weight(1f)
                            .clickable { onSelectStep(step) },
                        shape = RoundedCornerShape(10.dp),
                        color = if (active) p.surface2.copy(alpha = 0.78f) else p.surface.copy(alpha = 0.46f),
                        border = BorderStroke(0.7.dp, if (active) p.ink else if (done) p.goldLine else p.lineStrong),
                    ) {
                        Row(
                            modifier = Modifier.padding(vertical = 8.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = if (done) "✓ $label" else "$step $label",
                                color = if (active) p.ink else if (done) p.gold else p.ink2,
                                fontSize = 12.sp,
                                fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                            )
                        }
                    }
                }
            }
        }
    }
}

/** 顶栏第二行的轻量玻璃风芯片：半透明底 + 细描边，浮在内容上方时让出通透感。 */
@Composable
private fun PublishTopChip(
    label: String,
    selected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val p = rememberAppsPalette()
    val fill = when {
        selected && p.dark -> p.gold.copy(alpha = 0.18f)
        selected -> p.primaryBg.copy(alpha = 0.92f)
        p.dark -> p.surface2.copy(alpha = 0.42f)
        else -> p.surface2.copy(alpha = 0.62f)
    }
    val stroke = when {
        selected && p.dark -> p.gold.copy(alpha = 0.45f)
        selected -> p.primaryBg
        else -> p.lineStrong.copy(alpha = 0.80f)
    }
    val ink = when {
        selected && p.dark -> p.gold
        selected -> p.primaryInk
        else -> p.ink2
    }
    Surface(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(999.dp),
        color = fill,
        border = BorderStroke(0.7.dp, stroke),
    ) {
        Text(
            text = label,
            color = ink,
            fontSize = 11.5.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            maxLines = 1,
            modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp),
        )
    }
}

@Composable
private fun PublishBottomGlassBar(
    hazeState: HazeState,
    currentStep: Int,
    viewMode: String,
    saving: Boolean,
    onPrev: () -> Unit,
    onNext: () -> Unit,
    onSaveDraft: () -> Unit,
    onSubmitReview: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val p = rememberAppsPalette()
    val glassBg = if (p.dark) HeikaAppleGlass.DarkSurface else HeikaAppleGlass.LightSurface
    val submitInteraction = remember { MutableInteractionSource() }
    val submitPressed by submitInteraction.collectIsPressedAsState()

    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 12.dp, vertical = 10.dp),
        tier = LiquidGlassTier.Navigation,
        shape = RoundedCornerShape(22.dp),
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
        glassColor = glassBg,
        tintAlpha = if (p.dark) 0.32f else 0.48f,
        shadowElevation = 8.dp,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            if (viewMode == "step") {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = p.surface2,
                    border = BorderStroke(0.6.dp, p.lineStrong),
                    modifier = Modifier.clickable(enabled = currentStep > 1, onClick = onPrev),
                ) {
                    Text(
                        HeikaLocale.t("上一步"),
                        color = if (currentStep > 1) p.ink else p.ink3,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 10.dp),
                    )
                }
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = p.surface2,
                    border = BorderStroke(0.6.dp, p.lineStrong),
                    modifier = Modifier.clickable(enabled = currentStep < 4, onClick = onNext),
                ) {
                    Text(
                        HeikaLocale.t("下一步"),
                        color = if (currentStep < 4) p.ink else p.ink3,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 10.dp),
                    )
                }
            }
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = p.surface2,
                border = BorderStroke(0.6.dp, p.lineStrong),
                modifier = Modifier.clickable(enabled = !saving, onClick = onSaveDraft),
            ) {
                Text(
                    HeikaLocale.t("存草稿"),
                    color = p.ink,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(horizontal = 11.dp, vertical = 10.dp),
                )
            }
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = p.gold,
                modifier = Modifier
                    .weight(1f)
                    .heikaElasticPress(pressed = submitPressed, pressedScale = 0.95f)
                    .clickable(interactionSource = submitInteraction, indication = null, enabled = !saving, onClick = onSubmitReview),
            ) {
                Box(modifier = Modifier.padding(vertical = 10.dp), contentAlignment = Alignment.Center) {
                    Text(
                        text = if (saving) HeikaLocale.t("提交中...") else HeikaLocale.t("提交审核"),
                        color = Color(0xFF0B0C0F),
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

@Composable
private fun PublishPreviewCard(
    state: AppsPublishState,
    modifier: Modifier = Modifier,
) {
    val p = rememberAppsPalette()
    val images = remember(state.coverUrl, state.screenshots) {
        buildList {
            state.coverUrl?.takeIf { it.isNotBlank() }?.let { add(it) }
            addAll(state.screenshots)
        }.distinct()
    }
    var slideIndex by remember(images.size) { mutableIntStateOf(0) }

    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (images.isNotEmpty()) {
            val activeUrl = images.getOrElse(slideIndex.coerceIn(0, images.lastIndex)) { images.first() }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(164.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(p.surface2),
            ) {
                AsyncImage(
                    model = activeUrl,
                    imageLoader = LocalHeikaImageLoader.current,
                    contentDescription = HeikaLocale.t("应用截图预览"),
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = Color.Black.copy(alpha = 0.6f),
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(8.dp),
                ) {
                    Text(
                        "${slideIndex + 1} / ${images.size}",
                        color = Color.White,
                        fontSize = 11.sp,
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp),
                    )
                }
            }
            if (images.size > 1) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    images.forEachIndexed { idx, _ ->
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = if (slideIndex == idx) p.ink else p.surface2,
                            modifier = Modifier.clickable { slideIndex = idx },
                        ) {
                            Text(
                                "${idx + 1}",
                                color = if (slideIndex == idx) p.bg else p.ink2,
                                fontSize = 11.sp,
                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                            )
                        }
                    }
                }
            }
        }

        Surface(
            shape = RoundedCornerShape(12.dp),
            color = p.surface,
            border = BorderStroke(0.7.dp, p.lineStrong),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    AppSquircleIcon(state.iconUrl, state.name.ifBlank { "未" }, size = 48.dp, cornerRadius = 12.dp)
                    Column(modifier = Modifier.weight(1f)) {
                        Text(state.name.ifBlank { HeikaLocale.t("未命名应用") }, color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(state.developerName, color = p.ink3, fontSize = 12.sp)
                    }
                    AppTier3Badge(HeikaLocale.t("获取"), accent = p.gold)
                }
                Text(state.tagline.ifBlank { HeikaLocale.t("一句话亮点") }, color = p.ink2, fontSize = 12.5.sp)
                HorizontalDivider(color = p.line, thickness = 0.5.dp)
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(
                        state.categories.firstOrNull { it.id == state.categoryId }?.name ?: HeikaLocale.t("独立应用"),
                        color = p.ink3,
                        fontSize = 11.5.sp,
                    )
                    Text("v${state.versionName.ifBlank { "1.0.0" }}", color = p.ink3, fontSize = 11.5.sp)
                }
            }
        }
    }
}

@Composable
private fun ChooserActionCard(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    subtitle: String,
    onClick: () -> Unit,
) {
    val p = rememberAppsPalette()
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(12.dp),
        color = p.surface,
        border = BorderStroke(0.7.dp, p.lineStrong),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = p.surface2,
                border = BorderStroke(0.6.dp, p.lineStrong),
                modifier = Modifier.size(38.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(icon, contentDescription = null, tint = p.ink, modifier = Modifier.size(18.dp))
                }
            }
            Text(title, color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            Text(subtitle, color = p.ink2, fontSize = 12.sp)
        }
    }
}

@Composable
private fun PublishSectionCard(
    title: String,
    trailing: (@Composable () -> Unit)? = null,
    content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
) {
    val p = rememberAppsPalette()
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp),
        color = p.surface,
        border = BorderStroke(0.5.dp, p.line),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(title, color = p.ink, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                trailing?.invoke()
            }
            content()
        }
    }
}

@Composable
private fun PublishFieldLabel(text: String) {
    val p = rememberAppsPalette()
    Text(text, color = p.ink2, fontSize = 12.sp, fontWeight = FontWeight.Medium)
}

@Composable
private fun SummaryRow(label: String, value: String) {
    val p = rememberAppsPalette()
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, color = p.ink3, fontSize = 12.sp)
        Spacer(Modifier.width(12.dp))
        Text(value, color = p.ink, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun QuickJumpChip(label: String, onClick: () -> Unit) {
    val p = rememberAppsPalette()
    Surface(
        shape = RoundedCornerShape(8.dp),
        color = p.surface2,
        border = BorderStroke(0.6.dp, p.lineStrong),
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        Text(label, color = p.ink, fontSize = 11.5.sp, modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp))
    }
}

private data class CompressedUploadImage(
    val bytes: ByteArray,
    val mime: String,
    val ext: String,
    val originalBytes: Int,
)

private fun formatUploadBytes(bytes: Int): String = when {
    bytes >= 1024 * 1024 -> String.format(java.util.Locale.US, "%.2f MB", bytes / (1024f * 1024f))
    bytes >= 1024 -> String.format(java.util.Locale.US, "%.0f KB", bytes / 1024f)
    else -> "$bytes B"
}

/**
 * 端侧统一 WebP 压缩（对齐网页端 2.78.93）：
 * - 图标 maxSide=512、封面 maxSide=1600、截图 maxSide=1920；
 * - 循环下调质量与分辨率，确保输出严格 ≤ 1 MB（1,048,576 字节）。
 */
private fun readUploadImageAsWebp(
    resolver: android.content.ContentResolver,
    uri: Uri,
    maxSide: Int,
    maxBytes: Int = 1024 * 1024,
): CompressedUploadImage? {
    val raw = runCatching { resolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull() ?: return null
    if (raw.isEmpty()) return null
    val originalSize = raw.size
    return runCatching {
        val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
        android.graphics.BitmapFactory.decodeByteArray(raw, 0, raw.size, bounds)
        var sample = 1
        while (bounds.outWidth / sample > maxSide * 2 || bounds.outHeight / sample > maxSide * 2) sample *= 2
        val decoded = android.graphics.BitmapFactory.decodeByteArray(
            raw, 0, raw.size,
            android.graphics.BitmapFactory.Options().apply { inSampleSize = sample },
        ) ?: return@runCatching null

        var working = scaleDownIfNeeded(decoded, maxSide)
        if (working !== decoded) decoded.recycle()

        val format = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
            android.graphics.Bitmap.CompressFormat.WEBP_LOSSY
        } else {
            @Suppress("DEPRECATION")
            android.graphics.Bitmap.CompressFormat.WEBP
        }

        var resultBytes = ByteArray(0)
        var currentSide = maxSide
        while (true) {
            for (quality in listOf(84, 74, 62, 50, 38)) {
                val out = java.io.ByteArrayOutputStream()
                working.compress(format, quality, out)
                resultBytes = out.toByteArray()
                if (resultBytes.size <= maxBytes) break
            }
            if (resultBytes.size <= maxBytes || currentSide <= 360) break
            currentSide = (currentSide * 0.78f).toInt().coerceAtLeast(360)
            val next = scaleDownIfNeeded(working, currentSide)
            if (next !== working) {
                working.recycle()
                working = next
            } else break
        }
        working.recycle()
        if (resultBytes.isEmpty()) null else CompressedUploadImage(resultBytes, "image/webp", "webp", originalSize)
    }.getOrNull()
}

private fun scaleDownIfNeeded(src: android.graphics.Bitmap, maxSide: Int): android.graphics.Bitmap {
    val longest = maxOf(src.width, src.height)
    if (longest <= maxSide || maxSide <= 0) return src
    val ratio = maxSide.toFloat() / longest.toFloat()
    val w = (src.width * ratio).toInt().coerceAtLeast(1)
    val h = (src.height * ratio).toInt().coerceAtLeast(1)
    return android.graphics.Bitmap.createScaledBitmap(src, w, h, true)
}
