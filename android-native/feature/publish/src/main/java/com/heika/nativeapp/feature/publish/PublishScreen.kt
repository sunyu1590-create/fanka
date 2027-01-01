package com.heika.nativeapp.feature.publish

import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaCoroutineGuard

import android.content.Context
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.togetherWith
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.rememberMotionReduced
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaGlassHeaderAction
import com.heika.nativeapp.ui.FilterChip
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaMarkdown
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaPulseDot
import com.heika.nativeapp.ui.HeikaPulsePage
import com.heika.nativeapp.ui.HeikaSpacing
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.heikaElasticPress
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun PublishScreen(
    onBack: () -> Unit,
    onLogin: () -> Unit,
    onPublished: (HeikaPost) -> Unit,
    draftId: Int? = null,
    channel: String = "community",
    viewModel: PublishViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val state by viewModel.state.collectAsStateWithLifecycle()

    var sheet by remember { mutableStateOf<String?>(null) }
    var imageManagerKey by remember { mutableStateOf<String?>(null) }
    var replaceImageKey by remember { mutableStateOf<String?>(null) }
    var topicQuery by remember { mutableStateOf("") }
    var appQuery by remember { mutableStateOf("") }
    var appResults by remember { mutableStateOf<List<PublishLinkedApp>>(emptyList()) }
    var appSearching by remember { mutableStateOf(false) }
    var showDeleteConfirm by remember { mutableStateOf(false) }
    val undoStack = remember { mutableStateListOf<String>() }
    val redoStack = remember { mutableStateListOf<String>() }
    var editorExpanded by remember { mutableStateOf(false) }
    fun pushBodyHistory(previous: String) {
        undoStack.add(previous)
        if (undoStack.size > 60) undoStack.removeAt(0)
        redoStack.clear()
    }
    var bodyFieldValue by remember { mutableStateOf(TextFieldValue(state.body)) }
    var inlineImageUploading by remember { mutableStateOf(false) }
    LaunchedEffect(state.body) {
        if (state.body != bodyFieldValue.text) {
            val clampedStart = bodyFieldValue.selection.start.coerceIn(0, state.body.length)
            val clampedEnd = bodyFieldValue.selection.end.coerceIn(0, state.body.length)
            bodyFieldValue = TextFieldValue(state.body, TextRange(clampedStart, clampedEnd))
        }
    }
    fun applyBody(next: String, recordHistory: Boolean = true) {
        val trimmed = next.take(5000)
        if (trimmed == state.body) return
        if (recordHistory) pushBodyHistory(state.body)
        viewModel.edit(body = trimmed)
    }
    fun insertBodyAtCursor(snippet: String) {
        val cur = bodyFieldValue.text
        val start = bodyFieldValue.selection.min.coerceIn(0, cur.length)
        val end = bodyFieldValue.selection.max.coerceIn(0, cur.length)
        val next = (cur.substring(0, start) + snippet + cur.substring(end)).take(5000)
        val newCursor = (start + snippet.length).coerceIn(0, next.length)
        bodyFieldValue = TextFieldValue(next, TextRange(newCursor))
        applyBody(next)
    }

    // AI 创作工作台
    var aiMode by remember { mutableStateOf("polish") }
    var aiPrompt by remember { mutableStateOf("") }
    var aiOutput by remember { mutableStateOf("") }
    var aiBusy by remember { mutableStateOf(false) }
    var aiMessages by remember { mutableStateOf(emptyList<Pair<String, String>>()) }
    var aiPreApply by remember { mutableStateOf<Pair<String, String>?>(null) }
    // Markdown 优化（独立面板，结果不会跑出视野）
    var mdOpen by remember { mutableStateOf(false) }
    var mdBusy by remember { mutableStateOf(false) }
    var mdOutput by remember { mutableStateOf("") }
    var mdError by remember { mutableStateOf<String?>(null) }
    var mdPreviousBody by remember { mutableStateOf<String?>(null) }

    val publishListState = rememberLazyListState()
    LaunchedEffect(draftId, channel) {
        viewModel.configureChannel(channel)
        viewModel.resumeDraft(draftId)
        viewModel.loadTopicSuggestions()
    }
    LaunchedEffect(state.notice) {
        state.notice?.let { message ->
            HeikaNoticeBus.show(message, if (message.contains("失败")) HeikaNoticeKind.ERROR else HeikaNoticeKind.SUCCESS)
        }
    }
    LaunchedEffect(state.error) {
        state.error?.let { message -> HeikaNoticeBus.show(message, HeikaNoticeKind.ERROR) }
    }
    LaunchedEffect(sheet) {
        if (sheet == "topics") viewModel.searchTopicChoices("")
    }
    LaunchedEffect(sheet, appQuery) {
        if (sheet != "apps") return@LaunchedEffect
        delay(if (appQuery.isBlank()) 0 else 220)
        appSearching = true
        appResults = viewModel.searchLinkedApps(appQuery)
        appSearching = false
    }

    val blockingOutcome = state.outcome?.status in setOf("UNKNOWN", "CHECKING")
    BackHandler(enabled = state.publishing) { }
    BackHandler(enabled = !state.loading && !state.publishing) {
        when {
            sheet != null -> sheet = null
            imageManagerKey != null -> imageManagerKey = null
            blockingOutcome -> {
                HeikaNoticeBus.show(HeikaLocale.t("提交结果确认中，已保留本机记录"))
                viewModel.consumePublishedOutcome(reset = false)
                onBack()
            }
            state.outcome?.status == "FAILED" || state.outcome?.status == "REJECTED" -> viewModel.returnToEditor()
            state.outcome?.status == "PENDING_REVIEW" || state.outcome?.status == "PUBLISHED" -> {
                viewModel.consumePublishedOutcome(reset = true); onBack()
            }
            else -> viewModel.saveDraft(onBack)
        }
    }

    val attachmentPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        if (uris.isNullOrEmpty()) return@rememberLauncherForActivityResult
        scope.launch(HeikaCoroutineGuard) {
            for (uri in uris.take(3)) {
                runCatching { withContext(Dispatchers.IO) { readAttachment(context, uri) } }
                    .onSuccess { (name, mime, bytes) -> viewModel.addAttachment(name, mime, bytes) }
                    .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("无法读取所选文件"), HeikaNoticeKind.ERROR) }
            }
        }
    }
    LaunchedEffect(state.channel) { viewModel.refreshAttachmentQuota() }
    LaunchedEffect(Unit) { viewModel.checkVideoBeta() }
    var showVideoBetaDialog by remember { mutableStateOf(false) }
    var videoBetaCodeInput by remember { mutableStateOf("") }
    var showLivePhotoMenu by remember { mutableStateOf(false) }
    var showComposeLiveDialog by remember { mutableStateOf(false) }
    var previewLivePhotoKey by remember { mutableStateOf<String?>(null) }
    val motionReduced = rememberMotionReduced()
    val previousUploadStatuses = remember { mutableMapOf<String, PendingUploadStatus>() }
    val recentlyDoneKeys = remember { mutableStateListOf<String>() }
    LaunchedEffect(state.images) {
        val currentKeys = state.images.mapTo(mutableSetOf()) { it.key }
        previousUploadStatuses.keys.retainAll(currentKeys)
        recentlyDoneKeys.retainAll(currentKeys)
        state.images.forEach { item ->
            val prev = previousUploadStatuses[item.key]
            previousUploadStatuses[item.key] = item.uploadStatus
            if (prev != null && prev != PendingUploadStatus.DONE && item.uploadStatus == PendingUploadStatus.DONE) {
                if (item.key !in recentlyDoneKeys) {
                    recentlyDoneKeys.add(item.key)
                    scope.launch {
                        delay(1800L)
                        recentlyDoneKeys.remove(item.key)
                    }
                }
            }
        }
    }
    var composeCoverUri by remember { mutableStateOf<Uri?>(null) }
    var composeMotionUri by remember { mutableStateOf<Uri?>(null) }
    var composeMotionDurationMs by remember { mutableStateOf<Long?>(null) }
    var composeMotionLabel by remember { mutableStateOf<String?>(null) }
    var composeMotionThumb by remember { mutableStateOf<Bitmap?>(null) }
    var composeMotionProbing by remember { mutableStateOf(false) }
    var composeMotionError by remember { mutableStateOf<String?>(null) }
    fun resetComposeMotionState() {
        composeMotionUri = null
        composeMotionDurationMs = null
        composeMotionLabel = null
        composeMotionThumb = null
        composeMotionProbing = false
        composeMotionError = null
    }
    var pendingBgm by remember { mutableStateOf<PublishViewModel.PendingBgmPick?>(null) }
    var bgmConsentInput by remember { mutableStateOf("") }
    val audioPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        viewModel.preparePickedBgm(uri) { pick ->
            bgmConsentInput = ""
            pendingBgm = pick
        }
    }
    val videoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            viewModel.addVideo(uri, com.heika.nativeapp.core.data.BuildConfig.API_BASE_URL)
        }
    }
    val livePhotoPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch(HeikaCoroutineGuard) {
                viewModel.addLivePhotoFromMedia(uri)
            }
        }
    }
    val composeCoverPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) composeCoverUri = uri
    }
    val composeMotionPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            composeMotionUri = uri
            composeMotionDurationMs = null
            composeMotionLabel = null
            composeMotionThumb = null
            composeMotionError = null
            composeMotionProbing = true
            scope.launch(HeikaCoroutineGuard) {
                val (label, durationMs, thumb) = probeMotionClip(context, uri)
                if (composeMotionUri == uri) {
                    composeMotionLabel = label
                    composeMotionDurationMs = durationMs
                    composeMotionThumb = thumb
                    composeMotionProbing = false
                    composeMotionError = if (durationMs > 10_000L) {
                        val secText = String.format(java.util.Locale.US, "%.1f", durationMs / 1000f)
                        "短片时长 ${secText}s，超过 10s 上限，请重新选择"
                    } else null
                }
            }
        }
    }
    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia((9 - state.images.size).coerceAtLeast(1))) { uris ->
        scope.launch(HeikaCoroutineGuard) {
            for (uri in uris) {
                viewModel.addImageOrLivePhoto(uri)
            }
        }
    }
    val inlineImagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri == null || inlineImageUploading) return@rememberLauncherForActivityResult
        scope.launch(HeikaCoroutineGuard) {
            inlineImageUploading = true
            runCatching {
                val (name, mime, bytes) = prepareImage(context, uri)
                viewModel.uploadInlineImage(name, mime, bytes)
            }.onSuccess { mediaUrl ->
                val curText = bodyFieldValue.text
                val start = bodyFieldValue.selection.min.coerceIn(0, curText.length)
                val prefix = if (start == 0 || curText[start - 1] == '\n') "" else "\n\n"
                insertBodyAtCursor(HeikaLocale.t("${prefix}![插图]($mediaUrl)\n\n"))
                HeikaNoticeBus.show(HeikaLocale.t("图片已插入正文光标处"), HeikaNoticeKind.SUCCESS)
            }.onFailure { err ->
                HeikaNoticeBus.show(err.message ?: HeikaLocale.t("正文图片上传失败，请重试"), HeikaNoticeKind.ERROR)
            }
            inlineImageUploading = false
        }
    }
    val replaceImagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        val targetKey = replaceImageKey
        replaceImageKey = null
        if (uri == null || targetKey == null) return@rememberLauncherForActivityResult
        scope.launch(HeikaCoroutineGuard) {
            runCatching { prepareImage(context, uri) }
                .onSuccess { (name, mime, bytes) ->
                    viewModel.removeImage(targetKey)
                    delay(80)
                    viewModel.addImage(name, mime, bytes)
                    HeikaNoticeBus.show(HeikaLocale.t("已替换图片"), HeikaNoticeKind.SUCCESS)
                }
                .onFailure { viewModel.reportError(it.message ?: HeikaLocale.t("无法读取所选图片")) }
        }
    }

    val openMarkdownOptimize: () -> Unit = {
        if (state.body.isBlank()) {
            HeikaNoticeBus.show(HeikaLocale.t("先写下正文，再做 Markdown 优化"), HeikaNoticeKind.ERROR)
        } else if (!mdBusy) {
            sheet = null
            mdOpen = true
            mdOutput = ""
            mdError = null
            mdBusy = true
            scope.launch(HeikaCoroutineGuard) {
                runCatching { viewModel.generateAiWorkbench("markdown", "", emptyList()) }
                    .onSuccess { mdOutput = it }
                    .onFailure { mdError = it.message ?: HeikaLocale.t("Markdown 优化失败，请重试") }
                mdBusy = false
            }
        }
    }

    if (state.outcome != null) {
        NativePublishOutcomePage(
            outcome = state.outcome!!,
            onCheck = viewModel::checkPublishOutcome,
            onRetry = viewModel::retryPublish,
            onEdit = viewModel::returnToEditor,
            onNew = { viewModel.consumePublishedOutcome(reset = true) },
            onDone = { viewModel.consumePublishedOutcome(reset = true); onBack() },
            onViewPost = { post -> viewModel.consumePublishedOutcome(reset = true); onPublished(post) },
        )
    } else {
        val hazeState = rememberHazeState()
        val darkPublish = com.heika.nativeapp.ui.LocalHeikaDark.current
        val topInset = WindowInsets.statusBars.asPaddingValues().calculateTopPadding() + HeikaSpacing.headerHeight + 6.dp
        val bottomInset = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() + 132.dp
        // 浅色模式下页面铺暖灰底，白色卡片才有明确边界，不再是白叠白的一整片。
        Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
            Box(Modifier.fillMaxSize().hazeSource(hazeState)) {
                if (state.error == "登录后可以发布内容") {
                    Column(Modifier.fillMaxWidth().padding(top = topInset + 20.dp, start = 28.dp, end = 28.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text(HeikaLocale.t("登录后可以发布内容"), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Button(onClick = onLogin) { Text(HeikaLocale.t("登录")) }
                    }
                } else if (state.loading) {
                    Box(Modifier.fillMaxSize().padding(top = topInset)) {
                        HeikaPulsePage(cards = 3, cardHeight = 92.dp)
                    }
                } else {
                    LazyColumn(
                        state = publishListState,
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = topInset, bottom = bottomInset),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        // 1) 发布状态：精简状态条 + 金色状态点
                        item {
                            Column(
                                Modifier.fillMaxWidth().publishCard(RoundedCornerShape(14.dp)).padding(horizontal = 14.dp, vertical = 11.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                                    Box(
                                        Modifier
                                            .size(6.dp)
                                            .clip(androidx.compose.foundation.shape.CircleShape)
                                            .background(MaterialTheme.colorScheme.primary),
                                    )
                                    Text(HeikaLocale.t("发布状态"), color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                    Text(
                                        if (state.revisionMode) HeikaLocale.t("沿用原分类")
                                        else if (state.publishing || state.routeChecking) "正在检查内容"
                                        else "等待发布",
                                        color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp,
                                    )
                                    Spacer(Modifier.weight(1f))
                                    Text(
                                        routeLabel(state),
                                        color = MaterialTheme.colorScheme.primary, fontSize = 11.sp, fontWeight = FontWeight.Medium,
                                        maxLines = 1, overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Text(
                                    if (state.publishing || state.routeChecking) "分类与审核完成后会直接提交，不需要再次确认。"
                                    else state.routeReason.ifBlank { "发布时将自动完成分类与审核，需要调整可在下方发布设置里改。" },
                                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.8f), fontSize = 10.5.sp, lineHeight = 15.sp,
                                )
                            }
                        }

                        // 工具/教程类内容提示，对齐网页端
                        if (!state.revisionMode && looksLikeToolPost(state)) {
                            item {
                                Row(
                                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                                        .background(MaterialTheme.colorScheme.primary.copy(alpha = .10f)).padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(9.dp),
                                ) {
                                    Icon(HeikaIcons.Sparkles, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(17.dp))
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(HeikaLocale.t("这是工具 / 教程类内容"), color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                        Text(HeikaLocale.t("除了发帖，也可以上架到应用中心；审核通过后会自动关联回这篇帖子。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, lineHeight = 15.sp)
                                    }
                                }
                            }
                        }

                        // 2) 标题：精简大标题卡片，顶部留出标题计数
                        item {
                            Column(
                                Modifier.fillMaxWidth().publishCard(RoundedCornerShape(16.dp)).padding(horizontal = 15.dp, vertical = 13.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                    Text(HeikaLocale.t("标题"), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.85f), fontSize = 11.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                                    Text("${state.title.length}/80", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f), fontSize = 10.sp)
                                }
                                BasicTextField(
                                    value = state.title,
                                    onValueChange = { viewModel.edit(title = it) },
                                    modifier = Modifier.fillMaxWidth(),
                                    cursorBrush = androidx.compose.ui.graphics.SolidColor(MaterialTheme.colorScheme.primary),
                                    textStyle = LocalTextStyle.current.copy(
                                        color = MaterialTheme.colorScheme.onBackground,
                                        fontSize = 19.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        lineHeight = 26.sp,
                                    ),
                                    singleLine = true,
                                    decorationBox = { inner ->
                                        if (state.title.isEmpty()) Text(HeikaLocale.t("给这次发现一个标题"), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .58f), fontSize = 19.sp, fontWeight = FontWeight.SemiBold)
                                        inner()
                                    },
                                )
                            }
                        }

                        // 3) 正文：移除冗余「写作/预览」玻璃按钮（右上角已提供全屏预览）
                        item {
                            Column(
                                Modifier.fillMaxWidth().publishCard(RoundedCornerShape(16.dp)).padding(horizontal = 15.dp, vertical = 13.dp),
                            ) {
                                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                    Text(HeikaLocale.t("正文"), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.85f), fontSize = 11.5.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                                    Text("${state.body.length}/5000", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f), fontSize = 10.sp)
                                }
                                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Row(
                                        Modifier
                                            .height(30.dp)
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f))
                                            .border(
                                                0.8.dp,
                                                MaterialTheme.colorScheme.primary.copy(alpha = 0.45f),
                                                RoundedCornerShape(999.dp),
                                            )
                                            .clickable(enabled = !inlineImageUploading) {
                                                inlineImagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                                            }
                                            .padding(horizontal = 11.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Icon(
                                            imageVector = HeikaIcons.Image,
                                            contentDescription = HeikaLocale.t("在光标处插入图片"),
                                            tint = MaterialTheme.colorScheme.primary,
                                            modifier = Modifier.size(13.dp),
                                        )
                                        Text(
                                            if (inlineImageUploading) HeikaLocale.t("上传中…") else "插入图片",
                                            color = MaterialTheme.colorScheme.primary,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                    listOf(
                                        "撤销" to "{{undo}}", "重做" to "{{redo}}", "放大" to "{{expand}}",
                                        "粗体" to "**", "小标题" to "\n## ", "引用" to "\n> ",
                                        "列表" to "\n- ", "链接" to HeikaLocale.t("[链接](https://)"), "代码" to "`", "分割线" to "\n\n---\n\n",
                                    ).forEach { (label, token) ->
                                        val enabled = when (token) {
                                            "{{undo}}" -> undoStack.isNotEmpty()
                                            "{{redo}}" -> redoStack.isNotEmpty()
                                            "{{expand}}" -> true
                                            else -> true
                                        }
                                        Box(
                                            Modifier
                                                .height(30.dp)
                                                .clip(RoundedCornerShape(999.dp))
                                                .background(if (darkPublish) Color.White.copy(alpha = 0.04f) else MaterialTheme.colorScheme.surface)
                                                .border(
                                                    0.7.dp,
                                                    MaterialTheme.colorScheme.outline.copy(alpha = if (darkPublish) .22f else .75f),
                                                    RoundedCornerShape(999.dp),
                                                )
                                                .clickable(enabled = enabled) {
                                                    when (token) {
                                                        "{{undo}}" -> {
                                                            val previous = undoStack.removeLastOrNull() ?: return@clickable
                                                            redoStack.add(state.body)
                                                            viewModel.edit(body = previous)
                                                        }
                                                        "{{redo}}" -> {
                                                            val next = redoStack.removeLastOrNull() ?: return@clickable
                                                            undoStack.add(state.body)
                                                            viewModel.edit(body = next)
                                                        }
                                                        "{{expand}}" -> editorExpanded = !editorExpanded
                                                        else -> {
                                                            insertBodyAtCursor(token)
                                                        }
                                                    }
                                                }
                                                .padding(horizontal = 11.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                label,
                                                color = if (enabled) MaterialTheme.colorScheme.onSurface.copy(alpha = 0.92f) else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .45f),
                                                fontSize = 11.sp,
                                            )
                                        }
                                    }
                                }
                                androidx.compose.material3.HorizontalDivider(
                                    color = if (darkPublish) Color.White.copy(alpha = 0.06f) else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f),
                                    thickness = 0.6.dp,
                                    modifier = Modifier.padding(top = 12.dp),
                                )
                                val editorMotion = LocalHeikaMotion.current
                                val editorReduced = editorMotion.turboPerformance || HeikaMotion.normalizeMode(editorMotion.mode) == "reduce"
                                val editorMinHeight by animateDpAsState(
                                    targetValue = if (editorExpanded) 420.dp else 210.dp,
                                    animationSpec = if (editorReduced) snap() else tween(HeikaMotion.scaled(260, editorMotion.mode, editorMotion.speed), easing = HeikaMotion.iosSheet),
                                    label = "publish-editor-min-height",
                                )
                                BasicTextField(
                                    value = bodyFieldValue,
                                    onValueChange = { nextVal ->
                                        val clamped = if (nextVal.text.length > 5000) {
                                            val t = nextVal.text.take(5000)
                                            nextVal.copy(text = t, selection = TextRange(nextVal.selection.start.coerceAtMost(t.length), nextVal.selection.end.coerceAtMost(t.length)))
                                        } else nextVal
                                        bodyFieldValue = clamped
                                        applyBody(clamped.text)
                                    },
                                    cursorBrush = androidx.compose.ui.graphics.SolidColor(MaterialTheme.colorScheme.primary),
                                    modifier = Modifier.fillMaxWidth().heightIn(min = editorMinHeight).padding(top = 12.dp),
                                    textStyle = LocalTextStyle.current.copy(
                                        color = MaterialTheme.colorScheme.onBackground,
                                        fontSize = 15.sp,
                                        lineHeight = 24.sp,
                                    ),
                                    decorationBox = { inner ->
                                        if (state.body.isEmpty()) Text(HeikaLocale.t("支持 Markdown：**加粗**、## 小标题、> 引用、- 列表、[链接](https://)"), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .58f), fontSize = 13.5.sp, lineHeight = 21.sp)
                                        inner()
                                    },
                                )
                                Text(
                                    HeikaLocale.t("站外链接会先跳到风险提示页"),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .58f),
                                    fontSize = 10.sp,
                                    modifier = Modifier.padding(top = 10.dp),
                                )
                            }
                        }

                        // 4) 媒体：9 槽自由混排（静图 + 实况动图 + 多条视频）
                        item {
                            val liveCount = state.images.count { it.kind == PendingMediaKind.LIVE_PHOTO }
                            val videoCount = state.images.count { it.kind == PendingMediaKind.VIDEO }
                            val mediaSummary = buildString {
                                append(HeikaLocale.t("${state.images.size}/9 项"))
                                if (liveCount > 0) append(HeikaLocale.t(" · $liveCount 实况"))
                                if (videoCount > 0) append(HeikaLocale.t(" · $videoCount 视频"))
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(HeikaLocale.t("媒体"), color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                                    Text(mediaSummary, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f), fontSize = 11.sp)
                                }
                                val liveBadgeColor = if (darkPublish) Color(0xFF4FD1C5) else Color(0xFF0F766E)
                                val videoBadgeLabel = if (state.videoBetaAllowed) "内测 · 已开通" else "内测版"
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    PublishMediaOptionCard(
                                        title = HeikaLocale.t("图片"),
                                        badge = HeikaLocale.t("稳定版"),
                                        badgeTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                        badgeBgColor = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.12f),
                                        badgeBorderColor = MaterialTheme.colorScheme.outline.copy(alpha = if (darkPublish) 0.24f else 0.35f),
                                        iconBgColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.11f),
                                        modifier = Modifier.weight(1f),
                                        icon = {
                                            Icon(HeikaIcons.Image, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(15.dp))
                                        },
                                        onClick = {
                                            if (state.images.size >= 9) {
                                                HeikaNoticeBus.show(HeikaLocale.t("最多添加 9 项媒体"), HeikaNoticeKind.ERROR)
                                            } else {
                                                imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                                            }
                                        },
                                    )
                                    PublishMediaOptionCard(
                                        title = HeikaLocale.t("动图"),
                                        badge = HeikaLocale.t("Beta 版"),
                                        badgeTextColor = liveBadgeColor,
                                        badgeBgColor = liveBadgeColor.copy(alpha = if (darkPublish) 0.14f else 0.11f),
                                        badgeBorderColor = liveBadgeColor.copy(alpha = 0.32f),
                                        iconBgColor = liveBadgeColor.copy(alpha = 0.12f),
                                        modifier = Modifier.weight(1f),
                                        icon = {
                                            PublishLiveRingsIcon(color = liveBadgeColor, modifier = Modifier.size(15.dp))
                                        },
                                        onClick = {
                                            if (state.images.size >= 9) {
                                                HeikaNoticeBus.show(HeikaLocale.t("最多添加 9 项媒体"), HeikaNoticeKind.ERROR)
                                            } else {
                                                showLivePhotoMenu = true
                                            }
                                        },
                                    )
                                    PublishMediaOptionCard(
                                        title = HeikaLocale.t("视频"),
                                        badge = videoBadgeLabel,
                                        badgeTextColor = MaterialTheme.colorScheme.primary,
                                        badgeBgColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.14f),
                                        badgeBorderColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.34f),
                                        iconBgColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f),
                                        modifier = Modifier.weight(1f),
                                        icon = {
                                            Icon(HeikaIcons.Video, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(15.dp))
                                        },
                                        onClick = {
                                            if (state.images.size >= 9) {
                                                HeikaNoticeBus.show(HeikaLocale.t("最多添加 9 项媒体"), HeikaNoticeKind.ERROR)
                                            } else if (state.videoBetaAllowed) {
                                                videoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
                                            } else {
                                                videoBetaCodeInput = ""
                                                showVideoBetaDialog = true
                                            }
                                        },
                                    )
                                }
                                state.aiClassifyHint?.let { hint ->
                                    Text(hint, color = MaterialTheme.colorScheme.primary, fontSize = 11.sp)
                                }
                                if (state.images.isNotEmpty()) {
                                    val queueTotal = state.images.size
                                    val doneCount = state.images.count { it.path != null || it.uploadStatus == PendingUploadStatus.DONE }
                                    val failedItems = state.images.filter {
                                        it.path == null && (it.error != null || it.uploadStatus == PendingUploadStatus.FAILED || it.uploadStatus == PendingUploadStatus.TIMED_OUT)
                                    }
                                    val retryableFailedCount = failedItems.count { it.localFilePath != null && !it.progress }
                                    val timedOutCount = failedItems.count { it.uploadStatus == PendingUploadStatus.TIMED_OUT }
                                    val activeItem = state.images.firstOrNull { it.progress || it.uploadStatus == PendingUploadStatus.UPLOADING }
                                    val queuedCount = state.images.count {
                                        it.path == null && !it.progress && it.error == null && it.uploadStatus == PendingUploadStatus.QUEUED
                                    }
                                    val isQueueBusy = activeItem != null || queuedCount > 0
                                    val showQueueStrip = (isQueueBusy && queueTotal > 1) || failedItems.isNotEmpty()
                                    val overallPct = if (queueTotal > 0) {
                                        val sum = state.images.sumOf { item ->
                                            when {
                                                item.path != null || item.uploadStatus == PendingUploadStatus.DONE -> 100
                                                item.progress || item.uploadStatus == PendingUploadStatus.UPLOADING -> (item.progressPercent ?: 0).coerceIn(0, 100)
                                                else -> 0
                                            }
                                        }
                                        (sum / queueTotal).coerceIn(0, 100)
                                    } else 0
                                    val animatedOverallProgress by animateFloatAsState(
                                        targetValue = overallPct / 100f,
                                        animationSpec = if (motionReduced) snap() else tween(220, easing = HeikaMotion.iosSheet),
                                        label = "publish-queue-overall-progress",
                                    )
                                    AnimatedVisibility(
                                        visible = showQueueStrip,
                                        enter = if (motionReduced) fadeIn(snap()) else fadeIn(tween(180)) + expandVertically(tween(200)),
                                        exit = if (motionReduced) fadeOut(snap()) else fadeOut(tween(160)) + shrinkVertically(tween(180)),
                                    ) {
                                        val currentIndex = (doneCount + failedItems.size + 1).coerceAtMost(queueTotal)
                                        val stripBg = if (!isQueueBusy && failedItems.isNotEmpty()) {
                                            MaterialTheme.colorScheme.errorContainer.copy(alpha = if (darkPublish) 0.36f else 0.7f)
                                        } else {
                                            MaterialTheme.colorScheme.primary.copy(alpha = if (darkPublish) 0.14f else 0.08f)
                                        }
                                        val stripBorder = if (!isQueueBusy && failedItems.isNotEmpty()) {
                                            MaterialTheme.colorScheme.error.copy(alpha = 0.45f)
                                        } else {
                                            MaterialTheme.colorScheme.primary.copy(alpha = 0.28f)
                                        }
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clip(RoundedCornerShape(12.dp))
                                                .background(stripBg)
                                                .border(0.75.dp, stripBorder, RoundedCornerShape(12.dp))
                                                .padding(horizontal = 12.dp, vertical = 9.dp),
                                            verticalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            ) {
                                                Text(
                                                    text = when {
                                                        isQueueBusy -> {
                                                            val base = HeikaLocale.t("正在上传 $currentIndex / $queueTotal · $overallPct%")
                                                            if (failedItems.isNotEmpty()) "$base · ${HeikaLocale.t("已跳过 ${failedItems.size} 项")}" else base
                                                        }
                                                        timedOutCount > 0 -> HeikaLocale.t("已跳过 ${failedItems.size} 项（含 $timedOutCount 项超时）")
                                                        else -> HeikaLocale.t("有 ${failedItems.size} 项上传失败，已跳过")
                                                    },
                                                    color = if (!isQueueBusy && failedItems.isNotEmpty()) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                                                    fontSize = 11.5.sp,
                                                    fontWeight = FontWeight.Medium,
                                                    modifier = Modifier.weight(1f),
                                                )
                                                if (retryableFailedCount > 0) {
                                                    Box(
                                                        modifier = Modifier
                                                            .clip(RoundedCornerShape(999.dp))
                                                            .background(MaterialTheme.colorScheme.error)
                                                            .clickable { viewModel.retryAllFailedUploads() }
                                                            .padding(horizontal = 10.dp, vertical = 4.dp),
                                                        contentAlignment = Alignment.Center,
                                                    ) {
                                                        Text(
                                                            text = HeikaLocale.t("重试失败项"),
                                                            color = MaterialTheme.colorScheme.onError,
                                                            fontSize = 10.5.sp,
                                                            fontWeight = FontWeight.SemiBold,
                                                            maxLines = 1,
                                                            softWrap = false,
                                                        )
                                                    }
                                                }
                                            }
                                            if (isQueueBusy) {
                                                LinearProgressIndicator(
                                                    progress = { animatedOverallProgress },
                                                    modifier = Modifier.fillMaxWidth().height(3.dp).clip(RoundedCornerShape(999.dp)),
                                                )
                                            }
                                        }
                                    }
                                    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                                        state.images.forEach { image ->
                                            val isCover = state.images.firstOrNull()?.key == image.key
                                            val hasVisualPreview = when (val p = image.preview) {
                                                is String -> p.isNotBlank()
                                                is Uri -> p != Uri.EMPTY
                                                else -> true
                                            }
                                            val isFailed = image.error != null || image.uploadStatus == PendingUploadStatus.FAILED || image.uploadStatus == PendingUploadStatus.TIMED_OUT
                                            val isTimedOut = image.uploadStatus == PendingUploadStatus.TIMED_OUT
                                            val isUploading = image.progress || image.uploadStatus == PendingUploadStatus.UPLOADING
                                            val isQueued = image.path == null && !isUploading && !isFailed && image.uploadStatus == PendingUploadStatus.QUEUED
                                            val showRecentlyDone = image.path != null && image.key in recentlyDoneKeys
                                            val canPreviewLive = image.kind == PendingMediaKind.LIVE_PHOTO && (
                                                !image.localMotionFilePath.isNullOrBlank() ||
                                                    !image.motionUrl.isNullOrBlank() ||
                                                    image.mime?.startsWith("video/") == true ||
                                                    image.mime?.equals("image/gif", true) == true ||
                                                    image.mime?.equals("image/webp", true) == true
                                                )
                                            Box(
                                                Modifier.size(104.dp).clip(RoundedCornerShape(12.dp))
                                                    .background(MaterialTheme.colorScheme.surface)
                                                    .then(
                                                        if (isFailed) Modifier.border(1.4.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.85f), RoundedCornerShape(12.dp))
                                                        else Modifier
                                                    )
                                                    .clickable {
                                                        when {
                                                            isFailed && image.localFilePath != null -> viewModel.retryUpload(image.key)
                                                            canPreviewLive -> previewLivePhotoKey = image.key
                                                            else -> {
                                                                imageManagerKey = image.key
                                                                sheet = "images"
                                                            }
                                                        }
                                                    },
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                if (hasVisualPreview) {
                                                    AsyncImage(model = image.preview, contentDescription = image.name, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                                                } else {
                                                    Icon(
                                                        if (image.kind == PendingMediaKind.VIDEO) HeikaIcons.Video else HeikaIcons.Image,
                                                        contentDescription = image.name,
                                                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                                        modifier = Modifier.size(28.dp),
                                                    )
                                                }
                                                if (isCover) {
                                                    Text(
                                                        HeikaLocale.t("封面"),
                                                        Modifier.align(Alignment.TopStart).padding(6.dp).clip(RoundedCornerShape(6.dp))
                                                            .background(MaterialTheme.colorScheme.primary).padding(horizontal = 5.dp, vertical = 2.dp),
                                                        color = MaterialTheme.colorScheme.onPrimary, fontSize = 9.sp, fontWeight = FontWeight.SemiBold,
                                                    )
                                                }
                                                if (image.kind == PendingMediaKind.LIVE_PHOTO) {
                                                    Row(
                                                        Modifier.align(Alignment.TopEnd).padding(5.dp)
                                                            .clip(RoundedCornerShape(999.dp))
                                                            .background(Color(0xC212141A))
                                                            .border(0.6.dp, Color.White.copy(alpha = 0.34f), RoundedCornerShape(999.dp))
                                                            .clickable(enabled = canPreviewLive) { previewLivePhotoKey = image.key }
                                                            .padding(horizontal = 6.dp, vertical = 2.5.dp),
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(2.5.dp),
                                                    ) {
                                                        PublishLiveRingsIcon(color = Color.White, modifier = Modifier.size(9.dp))
                                                        Text("LIVE", color = Color.White, fontSize = 8.sp, fontWeight = FontWeight.SemiBold)
                                                    }
                                                } else if (image.kind == PendingMediaKind.VIDEO) {
                                                    Text(
                                                        HeikaLocale.t("视频"),
                                                        Modifier.align(Alignment.TopEnd).padding(5.dp)
                                                            .clip(RoundedCornerShape(6.dp))
                                                            .background(Color(0xB312141A))
                                                            .padding(horizontal = 5.dp, vertical = 2.dp),
                                                        color = Color.White, fontSize = 8.5.sp, fontWeight = FontWeight.SemiBold,
                                                    )
                                                }
                                                val tileOverlayState = when {
                                                    isFailed -> "failed"
                                                    isUploading -> "uploading"
                                                    isQueued -> "queued"
                                                    showRecentlyDone -> "done"
                                                    else -> "clean"
                                                }
                                                AnimatedContent(
                                                    targetState = tileOverlayState,
                                                    transitionSpec = {
                                                        if (motionReduced) fadeIn(snap()) togetherWith fadeOut(snap())
                                                        else fadeIn(tween(180)) togetherWith fadeOut(tween(220))
                                                    },
                                                    modifier = Modifier.fillMaxSize(),
                                                    label = "publish-tile-upload-state",
                                                ) { overlay ->
                                                    Box(modifier = Modifier.fillMaxSize()) {
                                                        when (overlay) {
                                                            "queued" -> {
                                                                Box(
                                                                    modifier = Modifier
                                                                        .fillMaxSize()
                                                                        .background(Color.Black.copy(alpha = 0.28f)),
                                                                    contentAlignment = Alignment.Center,
                                                                ) {
                                                                    Text(
                                                                        text = HeikaLocale.t("等待中"),
                                                                        color = Color.White,
                                                                        fontSize = 10.sp,
                                                                        fontWeight = FontWeight.Medium,
                                                                        modifier = Modifier
                                                                            .clip(RoundedCornerShape(999.dp))
                                                                            .background(Color(0xBD12141A))
                                                                            .padding(horizontal = 8.dp, vertical = 3.5.dp),
                                                                    )
                                                                }
                                                            }
                                                            "uploading" -> {
                                                                val percent = (image.progressPercent ?: 0).coerceIn(0, 100)
                                                                val animatedBar by animateFloatAsState(
                                                                    targetValue = percent / 100f,
                                                                    animationSpec = if (motionReduced) snap() else tween(140),
                                                                    label = "publish-tile-progress-bar",
                                                                )
                                                                Box(
                                                                    modifier = Modifier
                                                                        .fillMaxSize()
                                                                        .background(Color.Black.copy(alpha = 0.34f)),
                                                                    contentAlignment = Alignment.Center,
                                                                ) {
                                                                    Column(
                                                                        Modifier.clip(RoundedCornerShape(9.dp))
                                                                            .background(Color(0xD912141A))
                                                                            .padding(horizontal = 9.dp, vertical = 6.dp),
                                                                        horizontalAlignment = Alignment.CenterHorizontally,
                                                                        verticalArrangement = Arrangement.spacedBy(4.dp),
                                                                    ) {
                                                                        Text(
                                                                            if (image.kind == PendingMediaKind.VIDEO && percent >= 100) HeikaLocale.t("压制中…") else HeikaLocale.t("上传中 $percent%"),
                                                                            color = Color.White,
                                                                            fontSize = 9.5.sp,
                                                                            fontWeight = FontWeight.SemiBold,
                                                                            maxLines = 1,
                                                                            softWrap = false,
                                                                        )
                                                                        if (image.kind == PendingMediaKind.VIDEO && percent >= 100) {
                                                                            LinearProgressIndicator(
                                                                                modifier = Modifier.size(width = 56.dp, height = 3.dp).clip(RoundedCornerShape(999.dp)),
                                                                            )
                                                                        } else {
                                                                            LinearProgressIndicator(
                                                                                progress = { animatedBar },
                                                                                modifier = Modifier.size(width = 56.dp, height = 3.dp).clip(RoundedCornerShape(999.dp)),
                                                                            )
                                                                        }
                                                                    }
                                                                }
                                                            }
                                                            "done" -> {
                                                                Row(
                                                                    modifier = Modifier
                                                                        .align(Alignment.BottomEnd)
                                                                        .padding(5.dp)
                                                                        .clip(RoundedCornerShape(999.dp))
                                                                        .background(Color(0xCC0F766E))
                                                                        .padding(horizontal = 6.dp, vertical = 2.5.dp),
                                                                    verticalAlignment = Alignment.CenterVertically,
                                                                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                                                                ) {
                                                                    Icon(HeikaIcons.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(10.dp))
                                                                    Text(HeikaLocale.t("已完成"), color = Color.White, fontSize = 8.5.sp, fontWeight = FontWeight.SemiBold)
                                                                }
                                                            }
                                                            "failed" -> {
                                                                Box(
                                                                    Modifier.align(Alignment.BottomCenter)
                                                                        .fillMaxWidth()
                                                                        .background(Color(0xD98B1E24))
                                                                        .padding(horizontal = 4.dp, vertical = 4.dp),
                                                                    contentAlignment = Alignment.Center,
                                                                ) {
                                                                    Text(
                                                                        text = when {
                                                                            image.localFilePath == null -> HeikaLocale.t("无法读取")
                                                                            isTimedOut -> HeikaLocale.t("超时 · 点按重试")
                                                                            else -> HeikaLocale.t("失败 · 点按重试")
                                                                        },
                                                                        color = Color.White,
                                                                        fontSize = 8.8.sp,
                                                                        fontWeight = FontWeight.SemiBold,
                                                                        maxLines = 1,
                                                                        overflow = TextOverflow.Ellipsis,
                                                                    )
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                        if (state.images.size < 9) {
                                            Column(
                                                Modifier.size(104.dp).clip(RoundedCornerShape(12.dp))
                                                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .6f))
                                                    .clickable { imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                                                horizontalAlignment = Alignment.CenterHorizontally,
                                                verticalArrangement = Arrangement.Center,
                                            ) {
                                                Icon(HeikaIcons.Add, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(26.dp))
                                                Text(HeikaLocale.t("加图片"), color = MaterialTheme.colorScheme.onSurface, fontSize = 11.sp, modifier = Modifier.padding(top = 5.dp))
                                            }
                                        }
                                    }
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(HeikaLocale.t("实况点按即可全屏预览；失败或超时项点按重试。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.weight(1f))
                                        if (retryableFailedCount > 0) {
                                            TextButton(
                                                onClick = { viewModel.retryAllFailedUploads() },
                                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp),
                                            ) { Text(HeikaLocale.t("全部重试"), fontSize = 10.sp) }
                                        }
                                    }
                                }
                                if (state.pendingDeletePaths.isNotEmpty()) {
                                    TextButton(onClick = viewModel::retryRemovedImageCleanup) { Text(HeikaLocale.t("重试清理已移除图片（${state.pendingDeletePaths.size}）"), color = MaterialTheme.colorScheme.error, fontSize = 10.sp) }
                                }
                            }
                        }

                        // 5) 发布设置：分为「内容归属」「扩展组件」「创作与草稿」三组清晰卡片
                        item {
                            val groupDividerColor = MaterialTheme.colorScheme.outlineVariant.copy(alpha = if (darkPublish) 0.24f else 0.48f)
                            val attributionRows = buildList<PublishSettingEntry> {
                                add(PublishSettingEntry(HeikaLocale.t("分类"), state.category.ifBlank { "请选择内容分类" }) { sheet = "category" })
                                add(PublishSettingEntry(HeikaLocale.t("话题"), viewModel.currentTopics().takeIf { it.isNotEmpty() }?.joinToString(" ") { "#$it" } ?: HeikaLocale.t("添加话题标签（最多 5 个）")) { sheet = "topics" })
                                if (state.channel != "ai" && state.seriesOptions.isNotEmpty()) {
                                    val selectedSeries = state.seriesOptions.firstOrNull { it.first == state.seriesId }?.second
                                    add(PublishSettingEntry(HeikaLocale.t("加入合集"), selectedSeries ?: HeikaLocale.t("暂不加入合集")) { sheet = "series" })
                                }
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                PublishGroupHeader(HeikaLocale.t("内容归属"))
                                Column(Modifier.fillMaxWidth().publishCard(RoundedCornerShape(14.dp))) {
                                    attributionRows.forEachIndexed { idx, entry ->
                                        SettingRow(entry.title, entry.summary, entry.danger, entry.onClick)
                                        if (idx < attributionRows.lastIndex) {
                                            androidx.compose.material3.HorizontalDivider(
                                                modifier = Modifier.padding(horizontal = 14.dp),
                                                thickness = 0.5.dp,
                                                color = groupDividerColor,
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        item {
                            val groupDividerColor = MaterialTheme.colorScheme.outlineVariant.copy(alpha = if (darkPublish) 0.24f else 0.48f)
                            val componentRows = buildList<PublishSettingEntry> {
                                add(
                                    PublishSettingEntry(
                                        "背景音乐",
                                        when {
                                            state.bgmBusy -> HeikaLocale.t("处理中 ${state.bgmProgress}%")
                                            !state.bgmTitle.isNullOrBlank() -> HeikaLocale.t("♪ ${state.bgmTitle}（点击移除）")
                                            else -> HeikaLocale.t("可选 · ≤15MB / 10 分钟")
                                        },
                                    ) {
                                        if (!state.bgmPath.isNullOrBlank()) {
                                            viewModel.clearBgm()
                                            HeikaNoticeBus.show(HeikaLocale.t("已移除背景音乐"), HeikaNoticeKind.INFO)
                                        } else if (!state.bgmBusy) {
                                            if (!state.bgmConsentChecked) viewModel.refreshAudioConsent()
                                            audioPicker.launch(arrayOf("audio/*"))
                                        }
                                    },
                                )
                                if (state.channel == "community") {
                                    add(
                                        PublishSettingEntry(HeikaLocale.t("互动投票"), state.pollQuestion.trim().takeIf { it.isNotBlank() }?.let { "已添加：$it" } ?: HeikaLocale.t("可选")) {
                                            sheet = "poll"
                                        },
                                    )
                                    add(
                                        PublishSettingEntry(HeikaLocale.t("求助帖"), if (state.helpPost) "已开启" else "可选") {
                                            viewModel.setHelpPost(!state.helpPost)
                                            HeikaNoticeBus.show(if (!state.helpPost) HeikaLocale.t("已设为求助帖") else HeikaLocale.t("已取消求助帖"), HeikaNoticeKind.SUCCESS)
                                        },
                                    )
                                }
                                if (state.channel == "ai") {
                                    add(PublishSettingEntry(HeikaLocale.t("资源类型"), aiContentTypeLabel(state.contentType)) { sheet = "types" })
                                }
                                add(PublishSettingEntry(HeikaLocale.t("关联应用"), state.linkedApps.takeIf { it.isNotEmpty() }?.let { "已挂载 ${it.size} 款" } ?: HeikaLocale.t("最多 5 款")) { sheet = "apps" })
                                add(PublishSettingEntry(HeikaLocale.t("附件"), state.attachments.takeIf { it.isNotEmpty() }?.let { "已添加 ${it.size} 个" } ?: HeikaLocale.t("最多 3 个")) { sheet = "attachments" })
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                PublishGroupHeader(HeikaLocale.t("扩展组件"))
                                Column(Modifier.fillMaxWidth().publishCard(RoundedCornerShape(14.dp))) {
                                    componentRows.forEachIndexed { idx, entry ->
                                        SettingRow(entry.title, entry.summary, entry.danger, entry.onClick)
                                        if (entry.title == "背景音乐" && state.bgmConsentAccepted) {
                                            Text(
                                                text = HeikaLocale.t("已签署音频版权声明 · 查看说明"),
                                                fontSize = 11.sp,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f),
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clickable { viewModel.setBgmConsentReadOnlyOpen(true) }
                                                    .padding(start = 14.dp, end = 14.dp, bottom = 9.dp),
                                            )
                                        }
                                        if (idx < componentRows.lastIndex) {
                                            androidx.compose.material3.HorizontalDivider(
                                                modifier = Modifier.padding(horizontal = 14.dp),
                                                thickness = 0.5.dp,
                                                color = groupDividerColor,
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // 6) 创作与草稿
                        item {
                            val groupDividerColor = MaterialTheme.colorScheme.outlineVariant.copy(alpha = if (darkPublish) 0.24f else 0.48f)
                            val creationRows = buildList<PublishSettingEntry> {
                                add(PublishSettingEntry(HeikaLocale.t("AI 创作工作台"), HeikaLocale.t("润色 · 扩写 · 标题")) { sheet = "ai" })
                                add(
                                    PublishSettingEntry(HeikaLocale.t("保存草稿"), if (state.saving) "保存中…" else "自动保存在本机") {
                                        viewModel.saveDraft()
                                        HeikaNoticeBus.show(HeikaLocale.t("草稿已保存在此设备"), HeikaNoticeKind.SUCCESS)
                                    },
                                )
                                if (!state.revisionMode) {
                                    add(PublishSettingEntry(HeikaLocale.t("删除草稿"), HeikaLocale.t("清理本机草稿"), danger = true) { showDeleteConfirm = true })
                                }
                                add(PublishSettingEntry(HeikaLocale.t("发布规则说明"), HeikaLocale.t("查看合集、求助帖、附件与草稿规则")) { sheet = "settings_help" })
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                PublishGroupHeader(HeikaLocale.t("创作与草稿"))
                                Column(Modifier.fillMaxWidth().publishCard(RoundedCornerShape(14.dp))) {
                                    creationRows.forEachIndexed { idx, entry ->
                                        SettingRow(entry.title, entry.summary, entry.danger, entry.onClick)
                                        if (idx < creationRows.lastIndex) {
                                            androidx.compose.material3.HorizontalDivider(
                                                modifier = Modifier.padding(horizontal = 14.dp),
                                                thickness = 0.5.dp,
                                                color = groupDividerColor,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 顶栏（铺实底背景与底边分割线，避免正文滚动与状态栏重叠）
            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .zIndex(2f)
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.background.copy(alpha = 0.96f)),
            ) {
                BackHeader(
                    title = if (state.revisionMode) HeikaLocale.t("修改作品") else HeikaLocale.t("发布内容"),
                    onBack = { viewModel.saveDraft(onBack) },
                    hazeState = hazeState,
                    modifier = Modifier.statusBarsPadding(),
                    trailing = {
                        if (state.revisionMode) {
                            HeikaGlassHeaderAction(
                                text = if (state.saving) "保存中" else "保存修改",
                                enabled = !state.saving,
                                hazeState = hazeState,
                                color = MaterialTheme.colorScheme.primary,
                                fontSize = 11.5.sp,
                                onClick = { if (!state.saving) viewModel.saveDraft() },
                            )
                        } else {
                            HeikaGlassHeaderAction(
                                text = HeikaLocale.t("预览"),
                                onClick = { sheet = "preview" },
                                hazeState = hazeState,
                                color = MaterialTheme.colorScheme.primary,
                                fontSize = 12.sp,
                            )
                        }
                    },
                )
                androidx.compose.material3.HorizontalDivider(
                    color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.25f),
                    modifier = Modifier.align(Alignment.BottomCenter),
                )
            }

            // 底部悬浮操作栏
            Column(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .zIndex(2f)
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .imePadding()
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (mdPreviousBody != null) {
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(999.dp))
                            .background(MaterialTheme.colorScheme.secondaryContainer)
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(HeikaLocale.t("已应用 Markdown 优化"), color = MaterialTheme.colorScheme.onSecondaryContainer, fontSize = 11.sp, modifier = Modifier.weight(1f))
                        Text(
                            HeikaLocale.t("撤回"),
                            Modifier.clip(RoundedCornerShape(999.dp)).clickable {
                                mdPreviousBody?.let { viewModel.edit(body = it) }
                                mdPreviousBody = null
                                HeikaNoticeBus.show(HeikaLocale.t("已撤回 Markdown 优化"), HeikaNoticeKind.SUCCESS)
                            }.padding(horizontal = 8.dp, vertical = 3.dp),
                            color = MaterialTheme.colorScheme.onSecondaryContainer, fontSize = 11.sp, fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
                HeikaLiquidGlassBox(
                    hazeState = hazeState,
                    modifier = Modifier.fillMaxWidth(),
                    tier = LiquidGlassTier.Navigation,
                    shape = RoundedCornerShape(26.dp),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                    shadowElevation = 8.dp,
                    // 浅色模式下玻璃几乎和白底融为一体：改用高不透明度白底 + 清晰描边，按钮层级更清楚。
                    glassColor = if (darkPublish) null else MaterialTheme.colorScheme.surface,
                    tintAlpha = if (darkPublish) null else .95f,
                    borderColor = if (darkPublish) null else MaterialTheme.colorScheme.outline.copy(alpha = .82f),
                ) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(if (state.saving) HeikaLocale.t("保存中…") else HeikaLocale.t("本地已存"), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .92f), fontSize = 10.5.sp)
                        Spacer(Modifier.weight(1f))
                        OutlinedButton(
                            onClick = openMarkdownOptimize,
                            enabled = !state.publishing && !mdBusy,
                            shape = RoundedCornerShape(999.dp),
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = if (darkPublish) .45f else .85f)),
                            colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.onSurface),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                            modifier = Modifier.padding(end = 8.dp),
                        ) { Text(if (mdBusy) HeikaLocale.t("优化中…") else HeikaLocale.t("Markdown 优化"), fontSize = 11.sp) }
                        val pubInt = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                        val pubPressed by pubInt.collectIsPressedAsState()
                        Button(
                            onClick = viewModel::requestPublish,
                            enabled = !state.publishing && !state.saving && !state.attachmentBusy && state.categories.isNotEmpty(),
                            interactionSource = pubInt,
                            shape = RoundedCornerShape(999.dp),
                            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp),
                            modifier = Modifier.heikaElasticPress(pubPressed, pressedScale = 0.93f),
                        ) {
                            if (state.publishing) HeikaPulseDot(size = 17.dp, color = MaterialTheme.colorScheme.onPrimary)
                            else {
                                Text(if (state.revisionMode) HeikaLocale.t("提交修改") else HeikaLocale.t("发布"), fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
            }
        }

        // ---------- 各功能面板 ----------
        if (sheet == "preview") {
            PublishSheet(
                title = HeikaLocale.t("内容预览"),
                onClose = { sheet = null },
                footer = {
                    HeikaLiquidGlassBox(
                        hazeState = hazeState,
                        modifier = Modifier.fillMaxWidth(),
                        tier = LiquidGlassTier.Navigation,
                        shape = RoundedCornerShape(26.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                        shadowElevation = 8.dp,
                    ) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = { sheet = null },
                                shape = RoundedCornerShape(999.dp),
                                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                            ) { Text(HeikaLocale.t("返回编辑"), fontSize = 12.sp) }
                            Spacer(Modifier.weight(1f))
                            Button(
                                onClick = {
                                    sheet = null
                                    viewModel.requestPublish()
                                },
                                enabled = !state.publishing && !state.saving && !state.attachmentBusy && state.categories.isNotEmpty(),
                                shape = RoundedCornerShape(999.dp),
                                contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp),
                            ) { Text(if (state.revisionMode) HeikaLocale.t("提交修改") else HeikaLocale.t("发布"), fontWeight = FontWeight.SemiBold) }
                        }
                    }
                },
            ) {
                PublishPreviewContent(state = state, viewModel = viewModel, onOpenApps = { sheet = "apps" })
            }
        }
        if (sheet == "category") {
            PublishSheet(title = HeikaLocale.t("选择分类"), onClose = { sheet = null }) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(HeikaLocale.t("内容发布后归入以下分类，可在发布前随时调整。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                    state.categories.forEach { category ->
                        val selected = category.name == state.category
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(11.dp))
                                .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .12f) else MaterialTheme.colorScheme.surface)
                                .clickable {
                                    viewModel.edit(category = category.name)
                                    HeikaNoticeBus.showSelection(HeikaLocale.t("内容分类：${category.name}"))
                                    sheet = null
                                }.padding(horizontal = 13.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(category.name, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal, modifier = Modifier.weight(1f))
                            if (selected) Icon(HeikaIcons.Check, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(17.dp))
                        }
                    }
                }
            }
        }
        if (sheet == "topics") {
            val topics = viewModel.currentTopics()
            val choices = (state.topicChoices.ifEmpty { state.topicSuggestions } + state.topicSuggestions).distinct()
            PublishSheet(title = HeikaLocale.t("选择话题"), onClose = { sheet = null }) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(HeikaLocale.t("已选话题"), color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                        Text("${topics.size}/5", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                    }
                    if (topics.isEmpty()) {
                        Text(HeikaLocale.t("还没有选择话题，最多可添加 5 个。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                    } else {
                        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            topics.forEach { topic ->
                                Row(
                                    Modifier.clip(RoundedCornerShape(999.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = .14f))
                                        .clickable { viewModel.removeTopic(topic) }.padding(horizontal = 11.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Text("#$topic", color = MaterialTheme.colorScheme.primary, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                                    Icon(HeikaIcons.Close, HeikaLocale.t("移除话题"), tint = MaterialTheme.colorScheme.primary.copy(alpha = .7f), modifier = Modifier.size(12.dp))
                                }
                            }
                        }
                    }
                    OutlinedTextField(
                        value = topicQuery,
                        onValueChange = { topicQuery = it.take(24); viewModel.searchTopicChoices(it) },
                        modifier = Modifier.fillMaxWidth(),
                        placeholder = { Text(HeikaLocale.t("搜索话题")) },
                        leadingIcon = { Icon(HeikaIcons.Search, null, modifier = Modifier.size(17.dp)) },
                        singleLine = true,
                    )
                    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        choices.forEach { topic ->
                            FilterChip(topic, topic in topics, {
                                if (topic in topics) viewModel.removeTopic(topic) else viewModel.addTopic(topic)
                            })
                        }
                    }
                    val trimmed = topicQuery.trim().removePrefix("#").trim()
                    if (trimmed.length >= 2 && choices.none { it.equals(trimmed, ignoreCase = true) }) {
                        OutlinedButton(
                            onClick = {
                                viewModel.addTopic(trimmed)
                                topicQuery = ""
                                viewModel.searchTopicChoices("")
                            },
                            enabled = topics.size < 5,
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text(HeikaLocale.t("创建 #$trimmed"), fontSize = 12.sp) }
                    }
                }
            }
        }
        if (sheet == "settings_help") {
            PublishSheet(title = HeikaLocale.t("发布设置说明"), onClose = { sheet = null }) {
                Column(
                    Modifier.fillMaxWidth().padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(HeikaLocale.t("• 关联应用：最多挂载 5 款应用中心作品卡片，读者可从帖子直达应用详情。"), color = MaterialTheme.colorScheme.onSurface, fontSize = 12.5.sp, lineHeight = 19.sp)
                    Text(HeikaLocale.t("• 附件：支持图片、PDF、文档与压缩包，最多上传 3 个。"), color = MaterialTheme.colorScheme.onSurface, fontSize = 12.5.sp, lineHeight = 19.sp)
                    Text(HeikaLocale.t("• 求助帖：收到 2 条以上有效评论后 24 小时自动删除（否则 72 小时删除），到期归档保留 30 天。"), color = MaterialTheme.colorScheme.onSurface, fontSize = 12.5.sp, lineHeight = 19.sp)
                    Text(HeikaLocale.t("• 互动投票：为帖子添加单选投票，读者可实时查看票数。"), color = MaterialTheme.colorScheme.onSurface, fontSize = 12.5.sp, lineHeight = 19.sp)
                    Text(HeikaLocale.t("• 合集与草稿：合集可在「我的 → 作品管理」维护；草稿仅保存在当前设备，AI 优化需确认后才覆盖原稿。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
                }
            }
        }
        if (sheet == "series") {
            PublishSheet(title = HeikaLocale.t("加入合集"), onClose = { sheet = null }) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    Text(HeikaLocale.t("可选。合集可在「我的 → 作品管理」中创建和管理。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                    val options = listOf("" to HeikaLocale.t("不加入合集")) + state.seriesOptions
                    options.forEach { (id, title) ->
                        val selected = state.seriesId == id
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(11.dp))
                                .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .12f) else MaterialTheme.colorScheme.surface)
                                .clickable {
                                    viewModel.editSeries(id)
                                    HeikaNoticeBus.showSelection(if (id.isBlank()) HeikaLocale.t("不加入合集") else HeikaLocale.t("加入合集：$title"))
                                    sheet = null
                                }.padding(horizontal = 13.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(title, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, modifier = Modifier.weight(1f))
                            if (selected) Icon(HeikaIcons.Check, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(17.dp))
                        }
                    }
                }
            }
        }
        if (sheet == "apps") {
            PublishSheet(title = HeikaLocale.t("关联黑卡应用"), onClose = { sheet = null }) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(HeikaLocale.t("最多 5 款"), color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                        Text("${state.linkedApps.size}/5", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                    }
                    if (state.linkedApps.isNotEmpty()) {
                        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            state.linkedApps.forEach { app ->
                                Row(
                                    Modifier.clip(RoundedCornerShape(999.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = .14f))
                                        .clickable { viewModel.setLinkedApps(state.linkedApps.filterNot { it.id == app.id }) }
                                        .padding(horizontal = 10.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Text(app.name, color = MaterialTheme.colorScheme.primary, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                                    Icon(HeikaIcons.Close, HeikaLocale.t("移除应用"), tint = MaterialTheme.colorScheme.primary.copy(alpha = .7f), modifier = Modifier.size(12.dp))
                                }
                            }
                        }
                    }
                    OutlinedTextField(
                        value = appQuery,
                        onValueChange = { appQuery = it.take(40) },
                        modifier = Modifier.fillMaxWidth(),
                        placeholder = { Text(HeikaLocale.t("搜索已上架应用名称或能力")) },
                        leadingIcon = { Icon(HeikaIcons.Search, null, modifier = Modifier.size(17.dp)) },
                        trailingIcon = { if (appSearching) CircularProgressIndicator(Modifier.size(15.dp), strokeWidth = 2.dp) },
                        singleLine = true,
                    )
                    if (appResults.isEmpty() && !appSearching) {
                        Text(HeikaLocale.t("没有找到匹配的应用"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                    }
                    appResults.forEach { app ->
                        val selected = state.linkedApps.any { it.id == app.id }
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                                .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .10f) else MaterialTheme.colorScheme.surface)
                                .clickable {
                                    if (selected) viewModel.setLinkedApps(state.linkedApps.filterNot { it.id == app.id })
                                    else if (state.linkedApps.size >= 5) HeikaNoticeBus.show(HeikaLocale.t("最多关联 5 款应用"), HeikaNoticeKind.ERROR)
                                    else viewModel.setLinkedApps(state.linkedApps + app)
                                }.padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            if (!app.iconUrl.isNullOrBlank()) {
                                AsyncImage(model = app.iconUrl, contentDescription = app.name, contentScale = ContentScale.Crop, modifier = Modifier.size(38.dp).clip(RoundedCornerShape(9.dp)))
                            }
                            Column(Modifier.weight(1f)) {
                                Text(app.name, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                if (app.tagline.isNotBlank()) Text(app.tagline, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            if (app.priceCoins > 0) Text(HeikaLocale.t("${app.priceCoins} 币"), color = MaterialTheme.colorScheme.primary, fontSize = 10.sp)
                            Text(if (selected) HeikaLocale.t("已关联") else HeikaLocale.t("关联"), color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
        }
        if (sheet == "types") {
            PublishSheet(title = HeikaLocale.t("AI 资源类型"), onClose = { sheet = null }) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    val types = state.aiResourceTypes.ifEmpty {
                        listOf(
                            com.heika.nativeapp.data.AiResourceType("knowledge_article", HeikaLocale.t("AI 知识"), HeikaLocale.t("模型知识与使用技巧。")),
                            com.heika.nativeapp.data.AiResourceType("agent", "Agent", HeikaLocale.t("智能体与自动化任务。")),
                            com.heika.nativeapp.data.AiResourceType("skill", "Skills", HeikaLocale.t("技能插件与能力扩展。")),
                            com.heika.nativeapp.data.AiResourceType("prompt", "Prompt", HeikaLocale.t("提示词与实用模板。")),
                            com.heika.nativeapp.data.AiResourceType("ai_tool", HeikaLocale.t("AI 工具"), HeikaLocale.t("应用与效率工具。")),
                            com.heika.nativeapp.data.AiResourceType("tutorial", HeikaLocale.t("案例实践"), HeikaLocale.t("真实场景与操作教程。")),
                        )
                    }
                    types.forEach { type ->
                        val selected = state.contentType == type.id
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(11.dp))
                                .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .12f) else MaterialTheme.colorScheme.surface)
                                .clickable {
                                    viewModel.setAiContentType(type.id)
                                    HeikaNoticeBus.showSelection(HeikaLocale.t("AI 资源类型：${type.label}"))
                                    sheet = null
                                }.padding(horizontal = 13.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(type.label, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal)
                                if (type.description.isNotBlank()) Text(type.description, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.padding(top = 2.dp))
                            }
                            if (selected) Icon(HeikaIcons.Check, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(17.dp))
                        }
                    }
                }
            }
        }
        if (sheet == "poll") {
            PublishSheet(title = HeikaLocale.t("互动投票"), onClose = { sheet = null }) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(HeikaLocale.t("给帖子增加一个单选问题，读者可查看实时结果。需要填写问题并设置 2–4 个选项；清空问题即不使用投票。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp)
                    OutlinedTextField(
                        value = state.pollQuestion,
                        onValueChange = { viewModel.editPoll(question = it) },
                        modifier = Modifier.fillMaxWidth(),
                        label = { Text(HeikaLocale.t("投票问题")) },
                        placeholder = { Text(HeikaLocale.t("例如：你更期待哪一个功能？")) },
                        singleLine = true,
                    )
                    state.pollOptions.forEachIndexed { index, option ->
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("${index + 1}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, modifier = Modifier.widthIn(min = 14.dp))
                            OutlinedTextField(
                                value = option,
                                onValueChange = { value ->
                                    viewModel.editPoll(options = state.pollOptions.mapIndexed { i, old -> if (i == index) value else old })
                                },
                                modifier = Modifier.weight(1f),
                                placeholder = { Text(HeikaLocale.t("选项 ${index + 1}")) },
                                singleLine = true,
                            )
                            if (state.pollOptions.size > 2) {
                                IconButton(onClick = { viewModel.editPoll(options = state.pollOptions.filterIndexed { i, _ -> i != index }) }) {
                                    Icon(HeikaIcons.Close, HeikaLocale.t("删除选项 ${index + 1}"), modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }
                    if (state.pollOptions.size < 4) {
                        OutlinedButton(onClick = { viewModel.editPoll(options = state.pollOptions + "") }, modifier = Modifier.fillMaxWidth()) {
                            Icon(HeikaIcons.Add, null, modifier = Modifier.size(15.dp)); Spacer(Modifier.size(5.dp)); Text(HeikaLocale.t("添加选项"), fontSize = 12.sp)
                        }
                    }
                    if (state.pollQuestion.isNotBlank() || state.pollOptions.any { it.isNotBlank() }) {
                        TextButton(onClick = { viewModel.clearPoll() }) { Text(HeikaLocale.t("清除投票"), color = MaterialTheme.colorScheme.error, fontSize = 11.sp) }
                    }
                }
            }
        }
        if (sheet == "attachments") {
            PublishSheet(
                title = HeikaLocale.t("附件"),
                onClose = { sheet = null },
                footer = {
                    HeikaLiquidGlassBox(
                        hazeState = hazeState,
                        modifier = Modifier.fillMaxWidth(),
                        tier = LiquidGlassTier.Navigation,
                        shape = RoundedCornerShape(26.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                        shadowElevation = 8.dp,
                    ) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                if (state.attachments.isEmpty()) HeikaLocale.t("尚未添加附件") else "已添加 ${state.attachments.size} 个附件",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.sp,
                                modifier = Modifier.weight(1f),
                            )
                            Button(onClick = { sheet = null }, shape = RoundedCornerShape(999.dp)) { Text(HeikaLocale.t("完成"), fontWeight = FontWeight.SemiBold) }
                        }
                    }
                },
            ) {
                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("${state.attachments.size}/3", color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Text(HeikaLocale.t("单个不超过 30 MB · 合计不超过 50 MB"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.padding(top = 2.dp))
                        }
                        val quotaText = when {
                            state.attachmentQuotaLoading -> HeikaLocale.t("额度查询中…")
                            state.attachmentQuotaFailed -> HeikaLocale.t("额度查询失败 · 重试")
                            state.attachmentQuotaUnlimited -> HeikaLocale.t("今日不限额度")
                            state.attachmentQuota != null -> HeikaLocale.t("今日剩余 ${state.attachmentQuota}/20")
                            else -> HeikaLocale.t("点击查询额度")
                        }
                        Text(
                            quotaText,
                            color = if (state.attachmentQuotaFailed) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 10.sp,
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .clickable(enabled = !state.attachmentQuotaLoading) { viewModel.refreshAttachmentQuota() }
                                .padding(horizontal = 6.dp, vertical = 4.dp),
                        )
                    }
                    state.attachments.forEach { item ->
                        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(11.dp)).background(MaterialTheme.colorScheme.surface).padding(horizontal = 11.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(item.name, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(friendlySize(item.size), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.padding(top = 2.dp))
                            }
                            val previewable = item.mime.startsWith("image/") || item.mime.startsWith("text/") || item.mime == "application/pdf" || item.mime == "application/json"
                            if (previewable) TextButton(onClick = {
                                scope.launch(HeikaCoroutineGuard) {
                                    runCatching {
                                        val url = viewModel.attachmentPreviewUrl(item)
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                                    }.onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("当前设备无法预览此附件"), HeikaNoticeKind.ERROR) }
                                }
                            }) { Text(HeikaLocale.t("预览"), color = MaterialTheme.colorScheme.onSurface, fontSize = 11.sp) }
                            TextButton(onClick = { viewModel.removeAttachment(item.path) }) { Text(HeikaLocale.t("移除"), color = MaterialTheme.colorScheme.error, fontSize = 11.sp) }
                        }
                    }
                    if (state.attachments.size < 3) {
                        OutlinedButton(
                            onClick = { attachmentPicker.launch(arrayOf("*/*")) },
                            enabled = !state.attachmentBusy,
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text(if (state.attachmentBusy) HeikaLocale.t("上传中…") else HeikaLocale.t("添加附件"), fontSize = 12.sp) }
                    }
                    if (state.attachmentBusy) {
                        LinearProgressIndicator(progress = { ((state.attachmentProgress ?: 0).coerceIn(0, 100)) / 100f }, modifier = Modifier.fillMaxWidth())
                        Text(HeikaLocale.t("附件上传 ${state.attachmentProgress ?: 0}%"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                    }
                    state.attachmentError?.let { message ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(message, color = MaterialTheme.colorScheme.error, fontSize = 11.sp, modifier = Modifier.weight(1f))
                            if (state.attachmentRetryAvailable) TextButton(onClick = { viewModel.retryAttachmentUpload() }, enabled = !state.attachmentBusy) {
                                Text(HeikaLocale.t("重试"), color = MaterialTheme.colorScheme.onSurface, fontSize = 11.sp)
                            }
                        }
                    }
                }
            }
        }
        if (sheet == "ai") {
            PublishSheet(title = HeikaLocale.t("AI 创作工作台"), onClose = { sheet = null }) {
                Column(
                    Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(11.dp),
                ) {
                    Text(HeikaLocale.t("当前标题与正文会作为上下文。你可以继续提出修改意见；原稿只有点击「使用此版本」后才会改变。整理正文排版请用底部的「Markdown 优化」。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, lineHeight = 15.sp)
                    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("polish" to HeikaLocale.t("润色"), "title" to HeikaLocale.t("标题"), "continue" to HeikaLocale.t("续写"), "outline" to HeikaLocale.t("提纲"), "topics" to HeikaLocale.t("话题")).forEach { (mode, label) ->
                            FilterChip(label, aiMode == mode, { aiMode = mode; aiOutput = ""; aiMessages = emptyList(); aiPreApply = null })
                        }
                    }
                    aiMessages.dropLast(2).forEach { (role, message) ->
                        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.surface).padding(10.dp)) {
                            Text(if (role == "user") HeikaLocale.t("你的要求") else HeikaLocale.t("AI 修改结果"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
                            Text(message, color = MaterialTheme.colorScheme.onBackground, fontSize = 11.5.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 4.dp))
                        }
                    }
                    aiMessages.lastOrNull { it.first == "user" }?.let { (_, message) ->
                        if (aiOutput.isNotBlank()) Text(HeikaLocale.t("本轮要求：$message"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                    }
                    OutlinedTextField(value = aiPrompt, onValueChange = { aiPrompt = it.take(2000) }, modifier = Modifier.fillMaxWidth(), label = { Text(HeikaLocale.t("你希望怎么修改")) }, placeholder = { Text(HeikaLocale.t("例如：保留原意，语气更自然；补充一个具体步骤。")) }, minLines = 2, maxLines = 5)
                    Row(horizontalArrangement = Arrangement.spacedBy(7.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedButton(onClick = { aiMode = "polish"; aiPrompt = "请从当前正文开始，保留原意和事实，给出一版润色结果。"; aiOutput = "" }) { Text(HeikaLocale.t("从当前正文开始润色"), fontSize = 10.sp) }
                        TextButton(onClick = { aiMessages = emptyList(); aiOutput = ""; aiPrompt = ""; aiPreApply = null }) { Text(HeikaLocale.t("清空对话"), fontSize = 10.sp) }
                    }
                    Button(onClick = {
                        if (aiBusy) return@Button
                        val prompt = aiPrompt.trim()
                        aiBusy = true
                        scope.launch(HeikaCoroutineGuard) {
                            try {
                                val result = viewModel.generateAiWorkbench(aiMode, prompt, aiMessages)
                                val userMessage = prompt.ifBlank { "请根据当前稿件完成${mapOf("polish" to "润色", "title" to "标题建议", "continue" to "续写", "outline" to "提纲整理", "topics" to "话题推荐")[aiMode]}" }
                                aiOutput = result
                                aiMessages = (aiMessages + listOf("user" to userMessage, "assistant" to result)).takeLast(12)
                                aiPrompt = ""
                            } catch (error: Exception) {
                                HeikaNoticeBus.show(error.message ?: HeikaLocale.t("AI 请求失败，请重试"), HeikaNoticeKind.ERROR)
                            } finally { aiBusy = false }
                        }
                    }, enabled = !aiBusy && (state.title.isNotBlank() || state.body.isNotBlank() || aiPrompt.isNotBlank()), modifier = Modifier.fillMaxWidth()) {
                        if (aiBusy) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp) else Icon(HeikaIcons.Robot, null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.size(7.dp)); Text(if (aiBusy) HeikaLocale.t("正在整理…") else if (aiMessages.isNotEmpty()) HeikaLocale.t("继续修改") else HeikaLocale.t("生成建议"))
                    }
                    if (aiOutput.isNotBlank()) {
                        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(11.dp)).background(MaterialTheme.colorScheme.surface).padding(12.dp)) {
                            Text(HeikaLocale.t("生成结果 · 尚未写入正文"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
                            HeikaMarkdown(aiOutput, modifier = Modifier.padding(top = 7.dp), baseSize = 12.sp)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedButton(onClick = {
                                if (aiPreApply == null) aiPreApply = state.title to state.body
                                when (aiMode) {
                                    "title" -> viewModel.edit(title = aiOutput.lines().firstOrNull()?.replace(Regex("^[#*\\-0-9.、)） ]+"), "")?.take(80) ?: state.title)
                                    "polish" -> viewModel.edit(body = aiOutput.trim())
                                    "continue", "outline" -> viewModel.edit(body = listOf(state.body.trim(), aiOutput.trim()).filter(String::isNotEmpty).joinToString("\n\n"))
                                    "topics" -> aiOutput.split(Regex("[\\s,，]+" )).map { it.trim().removePrefix("#") }.filter { it.length in 2..20 }.take(5).forEach(viewModel::addTopic)
                                }
                                HeikaNoticeBus.show(HeikaLocale.t("已将建议放入编辑区"), HeikaNoticeKind.SUCCESS)
                            }, modifier = Modifier.weight(1f)) { Text(if (aiMode == "title") HeikaLocale.t("使用首条标题") else HeikaLocale.t("使用此版本"), fontSize = 10.sp) }
                            OutlinedButton(onClick = {
                                (context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager)?.setPrimaryClip(ClipData.newPlainText(HeikaLocale.t("AI 生成结果"), aiOutput))
                                HeikaNoticeBus.show(HeikaLocale.t("已复制"), HeikaNoticeKind.SUCCESS)
                            }) { Text(HeikaLocale.t("复制"), fontSize = 10.sp) }
                            if (aiPreApply != null) TextButton(onClick = { aiPreApply?.let { (oldTitle, oldBody) -> viewModel.edit(title = oldTitle, body = oldBody) }; aiPreApply = null }) { Text(HeikaLocale.t("撤回"), fontSize = 10.sp) }
                        }
                    }
                }
            }
        }
        if (sheet == "images" && imageManagerKey != null) {
            val key = imageManagerKey
            val image = state.images.firstOrNull { it.key == key }
            if (image == null) {
                LaunchedEffect(key) { imageManagerKey = null; sheet = null }
            } else {
                val index = state.images.indexOfFirst { it.key == key }
                val kindLabel = when (image.kind) {
                    PendingMediaKind.LIVE_PHOTO -> HeikaLocale.t("实况动图")
                    PendingMediaKind.VIDEO -> HeikaLocale.t("视频")
                    PendingMediaKind.IMAGE -> HeikaLocale.t("图片")
                }
                PublishSheet(title = HeikaLocale.t("${kindLabel}管理"), onClose = { imageManagerKey = null; sheet = null }) {
                    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        AsyncImage(
                            model = image.preview,
                            contentDescription = image.name,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 180.dp, max = 360.dp).clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surface),
                        )
                        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            state.images.forEachIndexed { idx, item ->
                                val selected = item.key == image.key
                                Box(
                                    Modifier.size(62.dp).clip(RoundedCornerShape(10.dp))
                                        .border(
                                            width = if (selected) 2.dp else 0.7.dp,
                                            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = .35f),
                                            shape = RoundedCornerShape(10.dp),
                                        )
                                        .clickable { imageManagerKey = item.key },
                                ) {
                                    AsyncImage(model = item.preview, contentDescription = item.name, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(9.dp)))
                                    if (idx == 0) {
                                        Text(
                                            HeikaLocale.t("封面"),
                                            color = MaterialTheme.colorScheme.onPrimary,
                                            fontSize = 8.sp,
                                            modifier = Modifier.align(Alignment.BottomStart).padding(3.dp)
                                                .clip(RoundedCornerShape(4.dp)).background(MaterialTheme.colorScheme.primary)
                                                .padding(horizontal = 4.dp, vertical = 1.5.dp),
                                        )
                                    }
                                    if (item.kind == PendingMediaKind.LIVE_PHOTO) {
                                        Text(
                                            "LIVE",
                                            color = Color.White,
                                            fontSize = 7.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier.align(Alignment.TopEnd).padding(2.dp)
                                                .clip(RoundedCornerShape(4.dp)).background(Color(0xB312141A))
                                                .padding(horizontal = 3.dp, vertical = 1.dp),
                                        )
                                    } else if (item.kind == PendingMediaKind.VIDEO) {
                                        Text(
                                            HeikaLocale.t("视频"),
                                            color = Color.White,
                                            fontSize = 7.5.sp,
                                            modifier = Modifier.align(Alignment.TopEnd).padding(2.dp)
                                                .clip(RoundedCornerShape(4.dp)).background(Color(0xB312141A))
                                                .padding(horizontal = 3.dp, vertical = 1.dp),
                                        )
                                    }
                                }
                            }
                        }
                        val metaSuffix = buildString {
                            append(" · $kindLabel")
                            image.motionDurationMs?.takeIf { it > 0 }?.let { append(" · ${String.format(java.util.Locale.US, "%.1f", it / 1000f)}s") }
                            if (image.sizeBytes > 0L) append(" · ${friendlySize(image.sizeBytes)}")
                        }
                        Text(HeikaLocale.t("第 ${index + 1} 项 / 共 ${state.images.size} 项$metaSuffix · ${image.name}"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                        if (image.error != null) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(image.error, color = MaterialTheme.colorScheme.error, fontSize = 11.sp, modifier = Modifier.weight(1f))
                                if (image.localFilePath != null) TextButton(onClick = { viewModel.retryUpload(image.key) }) { Text(HeikaLocale.t("重试上传"), fontSize = 11.sp) }
                            }
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                            OutlinedButton(
                                onClick = {
                                    if (index > 0) { viewModel.setCover(image.key); HeikaNoticeBus.showSelection(HeikaLocale.t("已设为封面")); imageManagerKey = null; sheet = null }
                                },
                                enabled = index > 0,
                                modifier = Modifier.weight(1f),
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 8.dp),
                            ) { Text(if (index == 0) HeikaLocale.t("当前封面") else HeikaLocale.t("设为封面"), fontSize = 11.sp) }
                            OutlinedButton(
                                onClick = { viewModel.moveImage(image.key, -1); imageManagerKey = null; sheet = null },
                                enabled = index > 0,
                                modifier = Modifier.weight(1f),
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 8.dp),
                            ) { Text(HeikaLocale.t("前移"), fontSize = 11.sp) }
                            OutlinedButton(
                                onClick = { viewModel.moveImage(image.key, 1); imageManagerKey = null; sheet = null },
                                enabled = index < state.images.lastIndex,
                                modifier = Modifier.weight(1f),
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 8.dp),
                            ) { Text(HeikaLocale.t("后移"), fontSize = 11.sp) }
                        }
                        if (image.kind == PendingMediaKind.LIVE_PHOTO) {
                            OutlinedButton(
                                onClick = {
                                    imageManagerKey = null
                                    sheet = null
                                    previewLivePhotoKey = image.key
                                },
                                modifier = Modifier.fillMaxWidth(),
                            ) { Text(HeikaLocale.t("全屏预览实况动图"), fontSize = 11.5.sp, fontWeight = FontWeight.Medium) }
                        }
                        if (image.kind == PendingMediaKind.IMAGE) {
                            val insertableUrl = remember(image.path, image.preview) {
                                when {
                                    !image.path.isNullOrBlank() ->
                                        "/api/v1/media?path=${android.net.Uri.encode(image.path)}&redirect=1"
                                    image.preview is String && (image.preview.startsWith("http") || image.preview.startsWith("/api/")) ->
                                        image.preview
                                    else -> null
                                }
                            }
                            OutlinedButton(
                                onClick = {
                                    val target = insertableUrl ?: return@OutlinedButton
                                    val curText = bodyFieldValue.text
                                    val start = bodyFieldValue.selection.min.coerceIn(0, curText.length)
                                    val prefix = if (start == 0 || curText[start - 1] == '\n') "" else "\n\n"
                                    insertBodyAtCursor(HeikaLocale.t("${prefix}![图片 ${index + 1}]($target)\n\n"))
                                    imageManagerKey = null
                                    sheet = null
                                    HeikaNoticeBus.showSelection(HeikaLocale.t("已插入正文光标处"))
                                },
                                enabled = insertableUrl != null && !image.progress,
                                modifier = Modifier.fillMaxWidth(),
                            ) { Text(if (insertableUrl != null) HeikaLocale.t("插入正文（Markdown 图片）") else HeikaLocale.t("上传完成后可插入正文"), fontSize = 11.sp) }
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                            if (image.kind == PendingMediaKind.IMAGE) {
                                OutlinedButton(
                                    onClick = { replaceImageKey = image.key; replaceImagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)); imageManagerKey = null; sheet = null },
                                    modifier = Modifier.weight(1f),
                                ) { Text(HeikaLocale.t("替换图片"), fontSize = 11.sp) }
                            }
                            OutlinedButton(
                                onClick = {
                                    viewModel.removeImage(image.key)
                                    imageManagerKey = null
                                    sheet = null
                                    HeikaNoticeBus.showSelection(HeikaLocale.t("已删除$kindLabel"))
                                },
                                modifier = Modifier.weight(1f),
                            ) { Text(HeikaLocale.t("删除"), color = MaterialTheme.colorScheme.error, fontSize = 11.sp) }
                        }
                    }
                }
            }
        }
        if (mdOpen) {
            PublishSheet(title = HeikaLocale.t("Markdown 优化"), onClose = { if (!mdBusy) mdOpen = false }) {
                Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    when {
                        mdBusy -> {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                                CircularProgressIndicator(Modifier.size(17.dp), strokeWidth = 2.dp)
                                Column {
                                    Text(HeikaLocale.t("正在整理 Markdown 结构…"), color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                    Text(HeikaLocale.t("保持原意与事实，只调整标题层级、列表、引用和代码块。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.padding(top = 2.dp))
                                }
                            }
                        }
                        mdError != null -> {
                            Text(mdError ?: "", color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = openMarkdownOptimize) { Text(HeikaLocale.t("重试")) }
                                OutlinedButton(onClick = { mdOpen = false }) { Text(HeikaLocale.t("关闭")) }
                            }
                        }
                        else -> {
                            Text(HeikaLocale.t("确认这版结构后再替换正文，原稿会保留撤回入口。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surface).padding(12.dp)) {
                                HeikaMarkdown(mdOutput, baseSize = 13.sp, modifier = Modifier.fillMaxWidth())
                            }
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                                Button(
                                    onClick = {
                                        mdPreviousBody = state.body
                                        viewModel.edit(body = mdOutput.trim())
                                        mdOpen = false
                                        HeikaNoticeBus.show(HeikaLocale.t("已应用 Markdown 优化"), HeikaNoticeKind.SUCCESS)
                                    },
                                    modifier = Modifier.weight(1f),
                                ) { Text(HeikaLocale.t("使用此版本"), fontSize = 12.sp) }
                                OutlinedButton(
                                    onClick = {
                                        (context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager)?.setPrimaryClip(ClipData.newPlainText(HeikaLocale.t("Markdown 优化结果"), mdOutput))
                                        HeikaNoticeBus.show(HeikaLocale.t("已复制"), HeikaNoticeKind.SUCCESS)
                                    },
                                ) { Text(HeikaLocale.t("复制"), fontSize = 12.sp) }
                                OutlinedButton(onClick = { mdOpen = false }) { Text(HeikaLocale.t("取消"), fontSize = 12.sp) }
                            }
                        }
                    }
                }
            }
        }
        if (showDeleteConfirm) {
            HeikaAlertDialog(
                onDismissRequest = { showDeleteConfirm = false },
                title = { Text(HeikaLocale.t("删除草稿")) },
                text = { Text(HeikaLocale.t("将删除此设备上的草稿和尚未使用的上传图片，删除后无法恢复。")) },
                confirmButton = {
                    TextButton(onClick = {
                        showDeleteConfirm = false
                        viewModel.deleteLocalDraft()
                    }) { Text(HeikaLocale.t("确认删除"), color = MaterialTheme.colorScheme.error) }
                },
                dismissButton = { TextButton(onClick = { showDeleteConfirm = false }) { Text(HeikaLocale.t("取消")) } },
            )
        }
        pendingBgm?.let { pick ->
            val consentValid = bgmConsentInput.trim() == com.heika.nativeapp.data.UploadedAudioResult.CONSENT_PHRASE
            androidx.compose.material3.AlertDialog(
                onDismissRequest = { pendingBgm = null },
                title = { Text(HeikaLocale.t("音乐版权责任确认"), fontWeight = FontWeight.SemiBold) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(
                            HeikaLocale.t("你即将为文章挂载「${pick.fileName}」。首次上传音频前请签署一次版权声明（条款版本 ${com.heika.nativeapp.data.UploadedAudioResult.TERMS_VERSION}），确认你已拥有合法授权，并自行承担由此产生的全部版权责任。如涉侵权，平台有权随时下架该配乐。签署后后续上传将免重复输入。"),
                            fontSize = 12.5.sp,
                            lineHeight = 19.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Text(
                            HeikaLocale.t("请手动输入：${com.heika.nativeapp.data.UploadedAudioResult.CONSENT_PHRASE}"),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = MaterialTheme.colorScheme.onBackground,
                        )
                        OutlinedTextField(
                            value = bgmConsentInput,
                            onValueChange = { bgmConsentInput = it },
                            singleLine = true,
                            placeholder = { Text(com.heika.nativeapp.data.UploadedAudioResult.CONSENT_PHRASE) },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                },
                confirmButton = {
                    androidx.compose.material3.Button(
                        onClick = {
                            val typed = bgmConsentInput
                            pendingBgm = null
                            viewModel.checkAndUploadBgm(pick, typed)
                        },
                        enabled = consentValid,
                        shape = RoundedCornerShape(999.dp),
                        colors = androidx.compose.material3.ButtonDefaults.buttonColors(
                            containerColor = MaterialTheme.colorScheme.onBackground,
                            contentColor = MaterialTheme.colorScheme.background,
                        ),
                    ) { Text(HeikaLocale.t("确认并添加"), fontWeight = FontWeight.SemiBold) }
                },
                dismissButton = {
                    androidx.compose.material3.TextButton(
                        onClick = { pendingBgm = null },
                        shape = RoundedCornerShape(999.dp),
                    ) { Text(HeikaLocale.t("取消")) }
                },
            )
        }
        if (state.bgmConsentReadOnlyOpen) {
            androidx.compose.material3.AlertDialog(
                onDismissRequest = { viewModel.setBgmConsentReadOnlyOpen(false) },
                title = { Text(HeikaLocale.t("音频版权声明（已签署）"), fontWeight = FontWeight.SemiBold) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            HeikaLocale.t("你已于服务端签署音频版权责任声明，确认挂载的音频均拥有合法授权，并自行承担版权责任；如涉侵权，平台有权随时下架该配乐并阻止再次复用。"),
                            fontSize = 12.5.sp,
                            lineHeight = 19.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Text(
                            HeikaLocale.t("条款版本：${com.heika.nativeapp.data.UploadedAudioResult.TERMS_VERSION}"),
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onBackground,
                        )
                        state.bgmConsentAcceptedAt?.takeIf(String::isNotBlank)?.let { signedAt ->
                            Text(
                                HeikaLocale.t("签署时间：$signedAt"),
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                },
                confirmButton = {
                    androidx.compose.material3.TextButton(
                        onClick = { viewModel.setBgmConsentReadOnlyOpen(false) },
                        shape = RoundedCornerShape(999.dp),
                    ) { Text(HeikaLocale.t("知道了")) }
                },
            )
        }
        if (showLivePhotoMenu) {
            HeikaAlertDialog(
                onDismissRequest = { showLivePhotoMenu = false },
                title = { Text(HeikaLocale.t("添加实况动图")) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(HeikaLocale.t("向所有用户开放：支持手机直拍实况照片、动态 GIF / WebP、10 秒内短片，或自行合成。"), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, lineHeight = 18.sp)
                        OutlinedButton(
                            onClick = {
                                showLivePhotoMenu = false
                                livePhotoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
                            },
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text(HeikaLocale.t("从相册选择实况 / GIF / 短片"), fontSize = 12.5.sp) }
                        OutlinedButton(
                            onClick = {
                                showLivePhotoMenu = false
                                composeCoverUri = null
                                resetComposeMotionState()
                                showComposeLiveDialog = true
                            },
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text(HeikaLocale.t("静图 + 短片合成实况"), fontSize = 12.5.sp) }
                    }
                },
                confirmButton = {},
                dismissButton = {
                    TextButton(onClick = { showLivePhotoMenu = false }) { Text(HeikaLocale.t("取消")) }
                },
            )
        }
        if (showComposeLiveDialog) {
            HeikaAlertDialog(
                onDismissRequest = {
                    showComposeLiveDialog = false
                    composeCoverUri = null
                    resetComposeMotionState()
                },
                title = { Text(HeikaLocale.t("静图 + 短片合成实况")) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(HeikaLocale.t("选 1 张静态封面图与 1 段 10 秒内短片（≤30 MB），即可生成 iOS 风格实况动图。"), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, lineHeight = 18.sp)
                        OutlinedButton(
                            onClick = { composeCoverPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(if (composeCoverUri != null) HeikaLocale.t("已选封面图（点击更换）") else HeikaLocale.t("1. 选择静态封面图"), fontSize = 12.sp)
                        }
                        if (composeCoverUri != null) {
                            AsyncImage(
                                model = composeCoverUri,
                                contentDescription = HeikaLocale.t("已选封面图"),
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxWidth().height(110.dp).clip(RoundedCornerShape(10.dp)),
                            )
                        }
                        OutlinedButton(
                            onClick = { composeMotionPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly)) },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(if (composeMotionUri != null) HeikaLocale.t("已选短片（点击更换）") else HeikaLocale.t("2. 选择 10 秒内短片"), fontSize = 12.sp)
                        }
                        if (composeMotionUri != null) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
                                    .padding(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(56.dp, 42.dp)
                                        .clip(RoundedCornerShape(7.dp))
                                        .background(MaterialTheme.colorScheme.surface),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    val thumb = composeMotionThumb
                                    if (thumb != null) {
                                        Image(
                                            bitmap = thumb.asImageBitmap(),
                                            contentDescription = HeikaLocale.t("短片预览"),
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.fillMaxSize(),
                                        )
                                    } else if (composeMotionProbing) {
                                        CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                                    } else {
                                        Icon(HeikaIcons.Video, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
                                    }
                                }
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        text = composeMotionLabel ?: HeikaLocale.t("已选短片"),
                                        color = MaterialTheme.colorScheme.onSurface,
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.Medium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    val durMs = composeMotionDurationMs
                                    Text(
                                        text = when {
                                            composeMotionProbing -> HeikaLocale.t("正在读取短片时长…")
                                            durMs != null && durMs > 0L -> HeikaLocale.t("时长 ${String.format(java.util.Locale.US, "%.1f", durMs / 1000f)}s")
                                            else -> HeikaLocale.t("未检测到时长信息")
                                        },
                                        color = if (composeMotionError != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                                        fontSize = 10.5.sp,
                                    )
                                }
                            }
                        }
                        composeMotionError?.let { err ->
                            Text(err, color = MaterialTheme.colorScheme.error, fontSize = 11.sp, lineHeight = 16.sp)
                        }
                    }
                },
                confirmButton = {
                    TextButton(
                        enabled = composeCoverUri != null && composeMotionUri != null && !composeMotionProbing && composeMotionError == null,
                        onClick = {
                            val c = composeCoverUri ?: return@TextButton
                            val m = composeMotionUri ?: return@TextButton
                            val durMs = composeMotionDurationMs
                            if (durMs != null && durMs > 10_000L) {
                                val secText = String.format(java.util.Locale.US, "%.1f", durMs / 1000f)
                                composeMotionError = "短片时长 ${secText}s，超过 10s 上限，请重新选择"
                                return@TextButton
                            }
                            showComposeLiveDialog = false
                            composeCoverUri = null
                            resetComposeMotionState()
                            scope.launch(HeikaCoroutineGuard) {
                                viewModel.addComposedLivePhoto(c, m)
                            }
                        },
                    ) { Text(HeikaLocale.t("合成并上传")) }
                },
                dismissButton = {
                    TextButton(
                        onClick = {
                            showComposeLiveDialog = false
                            composeCoverUri = null
                            resetComposeMotionState()
                        },
                    ) { Text(HeikaLocale.t("取消")) }
                },
            )
        }
        if (showVideoBetaDialog) {
            HeikaAlertDialog(
                onDismissRequest = { if (!state.videoBetaBusy) showVideoBetaDialog = false },
                title = { Text(HeikaLocale.t("视频发布 · Beta")) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(HeikaLocale.t("输入 HKV- 邀请码解锁视频上传（≤200 MB，自动压制至 40 MB 内）。"), fontSize = 12.sp)
                        OutlinedTextField(
                            value = videoBetaCodeInput,
                            onValueChange = { videoBetaCodeInput = it.uppercase().take(32) },
                            placeholder = { Text("HKV-XXXX-XXXX") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        state.videoBetaError?.let { err ->
                            Text(err, color = MaterialTheme.colorScheme.error, fontSize = 11.sp)
                        }
                    }
                },
                confirmButton = {
                    TextButton(
                        enabled = !state.videoBetaBusy && videoBetaCodeInput.trim().length >= 4,
                        onClick = {
                            viewModel.redeemVideoBeta(videoBetaCodeInput) {
                                showVideoBetaDialog = false
                                videoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly))
                            }
                        },
                    ) { Text(if (state.videoBetaBusy) HeikaLocale.t("校验中…") else HeikaLocale.t("解锁并选择视频")) }
                },
                dismissButton = {
                    TextButton(enabled = !state.videoBetaBusy, onClick = { showVideoBetaDialog = false }) { Text(HeikaLocale.t("取消")) }
                },
            )
        }
        if (state.showBgmReminder) {
            val settingsItemIndex = if (!state.revisionMode && looksLikeToolPost(state)) 5 else 4
            HeikaAlertDialog(
                onDismissRequest = viewModel::dismissBgmReminder,
                title = { Text(HeikaLocale.t("要为图文配一首背景音乐吗？")) },
                text = { Text(HeikaLocale.t("图文作品还没有添加背景音乐，配一首 BGM 会让浏览更有氛围。"), fontSize = 13.sp, lineHeight = 20.sp) },
                confirmButton = {
                    Button(
                        onClick = {
                            viewModel.dismissBgmReminder()
                            scope.launch { publishListState.animateScrollToItem(settingsItemIndex) }
                            if (state.bgmPath.isNullOrBlank() && !state.bgmBusy) {
                                audioPicker.launch(arrayOf("audio/*"))
                            }
                        },
                        shape = RoundedCornerShape(999.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                    ) {
                        Text(HeikaLocale.t("去添加配乐"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, softWrap = false)
                    }
                },
                dismissButton = {
                    TextButton(
                        onClick = viewModel::confirmPublishWithoutBgm,
                        shape = RoundedCornerShape(999.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                    ) {
                        Text(HeikaLocale.t("暂不添加，直接发布"), fontSize = 13.sp, maxLines = 1, softWrap = false)
                    }
                },
            )
        }
        if (state.showLeaveDialog) {
            HeikaAlertDialog(
                onDismissRequest = viewModel::continueEditing,
                title = { Text(HeikaLocale.t("暂时无法同步到服务器")) },
                text = { Text(HeikaLocale.t("当前内容和未完成图片已保存在此设备。可以离开后稍后继续，也可以留在页面重试同步。")) },
                confirmButton = { TextButton(onClick = { viewModel.leaveWithLocalCopy(onBack) }) { Text(HeikaLocale.t("保留本机副本并离开")) } },
                dismissButton = { TextButton(onClick = viewModel::continueEditing) { Text(HeikaLocale.t("继续编辑")) } },
            )
        }
    }
    if (state.publishing) NativePublishProgressDialog(state)
    val previewItem = previewLivePhotoKey?.let { key -> state.images.firstOrNull { it.key == key } }
    if (previewItem != null) {
        PublishLivePhotoPreviewDialog(
            item = previewItem,
            onDismiss = { previewLivePhotoKey = null },
            onManage = {
                imageManagerKey = previewItem.key
                sheet = "images"
            },
        )
    }
}

/** 发布页卡片统一容器：浅色模式下区分页面底色与卡片，并加清晰描边避免“一坨”。 */
@Composable
private fun Modifier.publishCard(shape: androidx.compose.ui.graphics.Shape): Modifier {
    val dark = com.heika.nativeapp.ui.LocalHeikaDark.current
    return this
        .clip(shape)
        .background(if (dark) Color(0xFF14161A) else MaterialTheme.colorScheme.surface)
        .border(
            width = if (dark) 0.7.dp else 1.dp,
            color = if (dark) Color.White.copy(alpha = 0.075f) else MaterialTheme.colorScheme.outline.copy(alpha = .82f),
            shape = shape,
        )
}

@Composable
private fun PublishSheet(
    title: String,
    onClose: () -> Unit,
    footer: (@Composable () -> Unit)? = null,
    content: @Composable () -> Unit,
) {
    androidx.compose.ui.window.Dialog(
        onDismissRequest = onClose,
        properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding(),
        ) {
            BackHeader(
                title = title,
                onBack = onClose,
                hazeState = null,
                modifier = Modifier.fillMaxWidth(),
                trailing = {
                    HeikaGlassHeaderAction(
                        text = HeikaLocale.t("完成"),
                        onClick = onClose,
                        color = MaterialTheme.colorScheme.primary,
                        fontSize = 12.sp,
                    )
                },
            )
            Box(
                Modifier.fillMaxWidth().weight(1f).then(
                    if (footer == null) Modifier.navigationBarsPadding() else Modifier,
                ),
            ) { content() }
            if (footer != null) {
                Box(
                    Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 14.dp, vertical = 10.dp),
                ) { footer() }
            }
        }
    }
}

private data class PublishSettingEntry(
    val title: String,
    val summary: String,
    val danger: Boolean = false,
    val onClick: () -> Unit,
)

@Composable
private fun PublishGroupHeader(title: String) {
    Text(
        text = title,
        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.85f),
        fontSize = 11.5.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.padding(start = 4.dp, bottom = 1.dp),
    )
}

@Composable
private fun PublishMediaOptionCard(
    title: String,
    badge: String,
    badgeTextColor: Color,
    badgeBgColor: Color,
    badgeBorderColor: Color,
    iconBgColor: Color,
    modifier: Modifier = Modifier,
    icon: @Composable () -> Unit,
    onClick: () -> Unit,
) {
    Column(
        modifier = modifier
            .heightIn(min = 74.dp)
            .publishCard(RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 6.dp, vertical = 9.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterVertically),
    ) {
        Box(
            Modifier.size(28.dp).clip(RoundedCornerShape(8.dp)).background(iconBgColor),
            contentAlignment = Alignment.Center,
        ) {
            icon()
        }
        Text(
            text = title,
            color = MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            style = LocalTextStyle.current.copy(
                fontSize = 12.5.sp,
                lineHeight = 14.sp,
                fontWeight = FontWeight.SemiBold,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            ),
        )
        Box(
            modifier = Modifier
                .height(17.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(badgeBgColor)
                .border(0.6.dp, badgeBorderColor, RoundedCornerShape(999.dp))
                .padding(horizontal = 6.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = badge,
                color = badgeTextColor,
                maxLines = 1,
                softWrap = false,
                style = LocalTextStyle.current.copy(
                    fontSize = 9.sp,
                    lineHeight = 10.sp,
                    fontWeight = FontWeight.Medium,
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                ),
            )
        }
    }
}

@Composable
private fun SettingRow(title: String, summary: String, danger: Boolean = false, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(title, color = if (danger) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = FontWeight.Medium, modifier = Modifier.widthIn(min = 64.dp))
        Text(
            summary,
            color = if (danger) MaterialTheme.colorScheme.error.copy(alpha = .72f) else MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 11.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Icon(HeikaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f), modifier = Modifier.size(15.dp))
    }
}

@Composable
private fun PublishPreviewContent(state: PublishState, viewModel: PublishViewModel, onOpenApps: () -> Unit) {
    val topics = viewModel.currentTopics()
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(HeikaLocale.t("${if (state.channel == "ai") "AI 空间" else "社区作品"} · ${state.category.ifBlank { "未选择分类" }}"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
        Text(state.title.ifBlank { HeikaLocale.t("未填写标题") }, color = MaterialTheme.colorScheme.onBackground, fontSize = 22.sp, fontWeight = FontWeight.SemiBold, lineHeight = 29.sp)
        val orderedImages = state.images.sortedBy { if (it == state.images.firstOrNull()) 0 else 1 }
        if (orderedImages.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                orderedImages.forEach { image ->
                    Box(Modifier.fillMaxWidth()) {
                        AsyncImage(
                            model = image.preview,
                            contentDescription = image.name,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 120.dp, max = 240.dp).clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surface),
                        )
                        if (image.kind == PendingMediaKind.LIVE_PHOTO) {
                            Row(
                                Modifier.align(Alignment.TopStart).padding(8.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(Color(0xB312141A))
                                    .padding(horizontal = 7.dp, vertical = 3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                PublishLiveRingsIcon(color = Color.White, modifier = Modifier.size(11.dp))
                                Text("LIVE", color = Color.White, fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold)
                            }
                        } else if (image.kind == PendingMediaKind.VIDEO) {
                            Text(
                                HeikaLocale.t("视频"),
                                Modifier.align(Alignment.TopStart).padding(8.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(Color(0xB312141A))
                                    .padding(horizontal = 8.dp, vertical = 3.dp),
                                color = Color.White, fontSize = 9.5.sp, fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }
        if (state.body.isBlank()) {
            Text(HeikaLocale.t("未填写正文"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
        } else {
            HeikaMarkdown(source = state.body, baseSize = 14.sp, modifier = Modifier.fillMaxWidth())
        }
        if (state.linkedApps.isNotEmpty()) {
            Text(HeikaLocale.t("关联应用"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
            Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                state.linkedApps.forEach { app ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(11.dp)).background(MaterialTheme.colorScheme.surface).padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                    ) {
                        if (!app.iconUrl.isNullOrBlank()) AsyncImage(model = app.iconUrl, contentDescription = app.name, contentScale = ContentScale.Crop, modifier = Modifier.size(34.dp).clip(RoundedCornerShape(8.dp)))
                        Column(Modifier.weight(1f)) {
                            Text(app.name, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            if (app.tagline.isNotBlank()) Text(app.tagline, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        if (app.priceCoins > 0) Text(HeikaLocale.t("${app.priceCoins} 币"), color = MaterialTheme.colorScheme.primary, fontSize = 10.sp)
                    }
                }
            }
        }
        if (state.attachments.isNotEmpty()) {
            Text(HeikaLocale.t("附件"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
            state.attachments.forEach { item ->
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(9.dp)).background(MaterialTheme.colorScheme.surface).padding(horizontal = 10.dp, vertical = 7.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(item.name, color = MaterialTheme.colorScheme.onSurface, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Text(friendlySize(item.size), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
                }
            }
        }
        if (topics.isNotEmpty()) {
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                topics.forEach { topic ->
                    Text("#$topic", Modifier.clip(RoundedCornerShape(999.dp)).background(MaterialTheme.colorScheme.surface).padding(horizontal = 10.dp, vertical = 5.dp), color = MaterialTheme.colorScheme.primary, fontSize = 11.sp)
                }
            }
        }
        if (state.channel == "community" && state.pollQuestion.isNotBlank()) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surface).padding(12.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                Text(state.pollQuestion, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                state.pollOptions.map(String::trim).filter(String::isNotBlank).forEachIndexed { index, option ->
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                        Text("${index + 1}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                        Text(option, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp)
                    }
                }
            }
        }
        Text(HeikaLocale.t("创作预览 · 提交后进入人工审核"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.padding(bottom = 20.dp))
    }
}

private fun aiContentTypeLabel(type: String): String = when (type) {
    "agent" -> HeikaLocale.t("Agent 智能体")
    "skill" -> HeikaLocale.t("Skills 技能")
    "prompt" -> HeikaLocale.t("Prompt 提示词")
    "ai_tool" -> HeikaLocale.t("AI 工具")
    "tutorial" -> HeikaLocale.t("案例实践")
    else -> HeikaLocale.t("AI 知识文章")
}

private fun looksLikeToolPost(state: PublishState): Boolean {
    if (state.channel == "ai" && state.contentType in setOf("ai_tool", "prompt", "agent", "skill", "tutorial")) return true
    val regex = Regex("(工具|软件|应用|插件|脚本|网站|模板|提示词|prompt|工作流|skill|agent|api|app|客户端|扩展)", RegexOption.IGNORE_CASE)
    return regex.containsMatchIn("${state.title} ${state.body}")
}

@Composable
private fun NativePublishOutcomePage(
    outcome: PublishOutcome,
    onCheck: () -> Unit,
    onRetry: () -> Unit,
    onEdit: () -> Unit,
    onNew: () -> Unit,
    onDone: () -> Unit,
    onViewPost: (HeikaPost) -> Unit,
) {
    val post = remember(outcome.post) { outcome.post?.let { runCatching { HeikaPost.from(it) }.getOrNull() } }
    val unknown = outcome.status == "UNKNOWN" || outcome.status == "CHECKING"
    val title = when (outcome.status) {
        "PENDING_REVIEW" -> HeikaLocale.t("已提交审核")
        "PUBLISHED" -> HeikaLocale.t("发布成功")
        "REJECTED" -> HeikaLocale.t("审核未通过")
        "FAILED" -> HeikaLocale.t("提交失败")
        else -> HeikaLocale.t("正在确认提交结果")
    }
    Column(
        Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding().padding(horizontal = 24.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        BackHeader(HeikaLocale.t("发布结果"), onBack = {
            when (outcome.status) {
                "FAILED", "REJECTED" -> onEdit()
                "PENDING_REVIEW", "PUBLISHED" -> onDone()
                else -> {
                    HeikaNoticeBus.show(HeikaLocale.t("提交结果确认中，已保留本机记录"))
                    onDone()
                }
            }
        })
        Spacer(Modifier.weight(1f))
        Text(
            if (unknown) "…" else if (outcome.status == "FAILED" || outcome.status == "REJECTED") "!" else "✓",
            color = MaterialTheme.colorScheme.primary,
            fontSize = 34.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.clip(RoundedCornerShape(18.dp)).background(MaterialTheme.colorScheme.surface).padding(horizontal = 20.dp, vertical = 12.dp),
        )
        Text(title, color = MaterialTheme.colorScheme.onBackground, fontSize = 24.sp, fontWeight = FontWeight.SemiBold)
        Text(outcome.message, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 14.sp, lineHeight = 22.sp)
        if (unknown) {
            Text("作品：${outcome.post?.optString("title").orEmpty().ifBlank { "本次发布内容" }}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
        }
        Spacer(Modifier.weight(1f))
        when {
            unknown -> {
                Button(onClick = onCheck, enabled = !outcome.checking, modifier = Modifier.fillMaxWidth()) {
                    if (outcome.checking) CircularProgressIndicator(Modifier.size(17.dp), strokeWidth = 2.dp)
                    else Text(HeikaLocale.t("查询提交结果"))
                }
                OutlinedButton(onClick = onRetry, enabled = !outcome.checking, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("安全重试（不会重复创建）")) }
            }
            outcome.status == "FAILED" -> {
                Button(onClick = onRetry, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("重试提交")) }
                OutlinedButton(onClick = onEdit, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("返回编辑")) }
            }
            outcome.status == "REJECTED" -> {
                Button(onClick = onEdit, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("返回编辑")) }
                OutlinedButton(onClick = onDone, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("完成")) }
            }
            else -> {
                if (post != null) Button(onClick = { onViewPost(post) }, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("查看作品")) }
                OutlinedButton(onClick = onNew, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("再写一篇")) }
                TextButton(onClick = onDone, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("完成")) }
            }
        }
        Spacer(Modifier.height(8.dp))
    }
}

@Composable
private fun NativePublishProgressDialog(state: PublishState) {
    val tasks by PublishTaskCoordinator.tasks.collectAsStateWithLifecycle()
    val activeKey by PublishTaskCoordinator.activeKey.collectAsStateWithLifecycle()
    val task = tasks.firstOrNull { it.taskKey == activeKey } ?: tasks.lastOrNull()
    val hasByteProgress = task != null && task.totalBytes > 0
    val hasFileProgress = task != null && task.totalImages > 0
    val percent = when {
        hasByteProgress -> ((task!!.sentBytes * 100L) / task.totalBytes).toInt().coerceIn(0, 99)
        hasFileProgress -> (task!!.readyImages * 100 / task.totalImages).coerceIn(0, 99)
        else -> null
    }
    val stage = when {
        task?.stage?.contains("检查") == true || task?.stage?.contains("校验") == true || state.routeChecking -> 0
        task?.stage?.contains("上传") == true || task?.stage?.contains("资源") == true -> 1
        else -> 2
    }
    val stageLabels = listOf(HeikaLocale.t("内容检查"), HeikaLocale.t("资源处理"), HeikaLocale.t("作品提交"))
    val completedSegments = if (percent == null) stage * 8 else (stage * 8 + percent * 8 / 100).coerceAtMost(23)
    val transferDetail = when {
        hasByteProgress -> "${friendlySize(task!!.sentBytes)} / ${friendlySize(task.totalBytes)}${if (task.speedBps > 0) " · ${friendlySize(task.speedBps)}/s" else ""}"
        hasFileProgress -> HeikaLocale.t("已完成 ${task!!.readyImages} / ${task.totalImages} 项资源")
        else -> task?.stage ?: HeikaLocale.t("正在检查内容")
    }
    androidx.compose.ui.window.Dialog(
        onDismissRequest = {},
        properties = androidx.compose.ui.window.DialogProperties(
            dismissOnBackPress = false,
            dismissOnClickOutside = false,
            usePlatformDefaultWidth = false,
        ),
    ) {
        Box(
            Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                Modifier.fillMaxWidth().widthIn(max = 620.dp).padding(horizontal = 26.dp, vertical = 32.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(20.dp),
            ) {
                Text(HeikaLocale.t("HEIKA · 发布内容"), color = MaterialTheme.colorScheme.primary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.1.sp)
                Text(HeikaLocale.t("${if (state.channel == "ai") "AI 空间" else "社区作品"} · ${state.title.ifBlank { "未命名作品" }}"), color = MaterialTheme.colorScheme.onBackground, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, maxLines = 2)
                Text(stageLabels[stage], color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 14.sp)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    repeat(24) { segment ->
                        val color = when {
                            segment < completedSegments -> MaterialTheme.colorScheme.primary.copy(alpha = .84f)
                            segment == completedSegments && percent == null -> MaterialTheme.colorScheme.primary
                            else -> MaterialTheme.colorScheme.outline.copy(alpha = .46f)
                        }
                        Box(
                            Modifier.weight(1f).height(6.dp).clip(RoundedCornerShape(2.dp)).background(color),
                        )
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text(percent?.let { "$it%" } ?: "${(stage + 1).toString().padStart(2, '0')} / 03", color = MaterialTheme.colorScheme.onBackground, fontSize = 26.sp, fontWeight = FontWeight.SemiBold)
                    Text(transferDetail, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, maxLines = 2)
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    stageLabels.forEachIndexed { index, label ->
                        Text(label, color = if (index <= stage) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                    }
                }
            }
        }
    }
}

private suspend fun probeMotionClip(context: Context, uri: Uri): Triple<String, Long, Bitmap?> = withContext(Dispatchers.IO) {
    val label = runCatching {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0)?.takeIf(String::isNotBlank) else null
        }
    }.getOrNull() ?: HeikaLocale.t("短片")
    var durationMs = 0L
    var thumb: Bitmap? = null
    val mmr = MediaMetadataRetriever()
    try {
        mmr.setDataSource(context, uri)
        durationMs = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        thumb = runCatching {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O_MR1) {
                mmr.getScaledFrameAtTime(0L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, 192, 192)
            } else {
                mmr.getFrameAtTime(0L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
            }
        }.getOrNull()
    } catch (_: Throwable) {
    } finally {
        runCatching { mmr.release() }
    }
    Triple(label, durationMs, thumb)
}

private suspend fun prepareImage(context: Context, uri: Uri): Triple<String, String, ByteArray> = withContext(Dispatchers.IO) {
    val resolver = context.contentResolver
    val mime = resolver.getType(uri) ?: "image/jpeg"
    require(mime in setOf("image/jpeg", "image/png", "image/webp", "image/gif")) { "仅支持 JPG、PNG、WebP、GIF 图片" }
    val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) cursor.getString(0) else null
    } ?: "heika-image.jpg"
    val input = resolver.openInputStream(uri) ?: error(HeikaLocale.t("无法读取图片"))
    val source = input.use { stream ->
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(32 * 1024)
        while (output.size() <= 4 * 1024 * 1024) {
            val read = stream.read(buffer, 0, minOf(buffer.size, 4 * 1024 * 1024 + 1 - output.size()))
            if (read < 0) break
            output.write(buffer, 0, read)
        }
        output.toByteArray()
    }
    // GIF 动图整文件透传：Bitmap 重编码只保留首帧，动画是内容本体不能丢。
    if (mime == "image/gif") {
        require(source.size <= 4 * 1024 * 1024) { "GIF 超过 4 MB，请压缩后再上传" }
        return@withContext Triple(name, "image/gif", source)
    }
    if (source.size <= 4 * 1024 * 1024) return@withContext Triple(name, mime, source)
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 2200) sample *= 2
    val bitmap = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample }) } ?: error(HeikaLocale.t("图片解码失败"))
    var result = ByteArray(0)
    try {
        for (quality in listOf(90, 84, 78, 72, 66)) {
            val output = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output)
            result = output.toByteArray()
            if (result.size <= 4 * 1024 * 1024) break
        }
    } finally { bitmap.recycle() }
    require(result.size <= 4 * 1024 * 1024) { "图片压缩后仍超过 4 MB，请选择较小的图片" }
    Triple(name.substringBeforeLast('.') + ".jpg", "image/jpeg", result)
}

/** 读取用户选中的附件：显示名、MIME 与实际字节。 */
private fun readAttachment(context: Context, uri: Uri): Triple<String, String, ByteArray> {
    val resolver = context.contentResolver
    var name = "附件"
    var size = 0L
    resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) {
            name = cursor.getString(0) ?: name
            size = if (cursor.isNull(1)) 0L else cursor.getLong(1)
        }
    }
    if (size > 30L * 1024 * 1024) throw IllegalStateException(HeikaLocale.t("「$name」超过单个 30 MB 的限制"))
    val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: throw IllegalStateException(HeikaLocale.t("无法读取该文件"))
    if (bytes.isEmpty()) throw IllegalStateException(HeikaLocale.t("该文件是空的"))
    if (bytes.size > 30 * 1024 * 1024) throw IllegalStateException(HeikaLocale.t("「$name」超过单个 30 MB 的限制"))
    val rawMime = resolver.getType(uri)?.takeIf { it.contains("/") } ?: "application/octet-stream"
    var safeName = name.ifBlank { "附件" }
    if (!safeName.contains('.')) {
        val inferredExt = runCatching { MimeTypeMap.getSingleton().getExtensionFromMimeType(rawMime) }.getOrNull()
        if (!inferredExt.isNullOrBlank()) safeName = "$safeName.$inferredExt"
    }
    return Triple(safeName, rawMime, bytes)
}

private fun friendlySize(bytes: Long): String = when {
    bytes >= 1024L * 1024 -> String.format("%.1f MB", bytes / 1024.0 / 1024.0)
    bytes >= 1024 -> "${bytes / 1024} KB"
    else -> "$bytes B"
}

private fun routeLabel(state: PublishState): String {
    if (state.channel != "ai") return "社区精选 · ${state.category.ifBlank { "生活" }}"
    val label = when (state.contentType) {
        "agent" -> HeikaLocale.t("Agent 智能体")
        "skill" -> HeikaLocale.t("Skills 技能")
        "prompt" -> HeikaLocale.t("Prompt 提示词")
        "ai_tool" -> HeikaLocale.t("AI 工具")
        "tutorial" -> HeikaLocale.t("实战教程")
        else -> HeikaLocale.t("AI 知识文章")
    }
    return "AI 空间 · $label"
}

@Composable
private fun PublishLiveRingsIcon(color: Color, modifier: Modifier = Modifier) {
    androidx.compose.foundation.Canvas(modifier = modifier) {
        val c = center
        val r = size.minDimension / 2f
        drawCircle(
            color = color.copy(alpha = 0.55f),
            radius = r * 0.90f,
            center = c,
            style = androidx.compose.ui.graphics.drawscope.Stroke(width = 1.dp.toPx()),
        )
        drawCircle(
            color = color.copy(alpha = 0.85f),
            radius = r * 0.55f,
            center = c,
            style = androidx.compose.ui.graphics.drawscope.Stroke(width = 1.dp.toPx()),
        )
        drawCircle(
            color = color,
            radius = r * 0.22f,
            center = c,
        )
    }
}

/** 图片与视频入口必须等宽等高：原来一个是整块空态、一个是小按钮，视觉上明显失衡。 */
@Composable
private fun ComposerMediaCard(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    detail: String,
    selected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Column(
        modifier
            .height(92.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .10f) else MaterialTheme.colorScheme.surface)
            .clickable(onClick = onClick)
            .padding(horizontal = 13.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(22.dp))
        Text(title, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp))
        Text(detail, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 1, modifier = Modifier.padding(top = 3.dp))
    }
}
