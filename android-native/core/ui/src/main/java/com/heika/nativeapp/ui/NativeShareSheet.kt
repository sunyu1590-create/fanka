package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
import android.Manifest
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.core.ui.R
import org.json.JSONObject
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.feature.detail.ShareContact
import com.heika.nativeapp.feature.detail.ShareTargetResult
import com.heika.nativeapp.feature.detail.ShareUiState
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.chrisbanes.haze.HazeState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID
import javax.inject.Inject

/**
 * 原生分享面板：横滑好友单屏架构（拖动指示器 → 紧凑预览 → 横滑好友 → 站外渠道 → 快捷操作）。
 * 面板本身完全实心，避免正文透光影响可读性；海报预览按需展开。
 */
@Composable
fun NativeShareSheet(
    post: HeikaPost,
    hazeState: HazeState?,
    onDismiss: () -> Unit,
    onRecord: (String) -> Unit,
    shareState: ShareUiState = ShareUiState(),
    onLoadContacts: (String?) -> Unit = {},
    onSendShare: (List<String>, String) -> Unit = { _, _ -> },
    onResetShare: () -> Unit = {},
) {
    val url = if (post.channel == "ai") {
        "https://heika.cloud/?aiPost=${post.id}&cloudId=${Uri.encode(post.cloudId)}"
    } else {
        "https://heika.cloud/?post=${post.id}"
    }
    val cleanTitle = post.title.trim().trimEnd('。', '！', '？', '!', '?', '，', ',')
    val source = (post.aiSummary ?: post.body)
        .replace(Regex("[#>*_`\\[\\]()]"), " ")
        .replace(Regex("\\s+"), " ")
        .trim()
    val firstSentence = source.split('。', '！', '？', '；', '\n')
        .firstOrNull { it.isNotBlank() }?.trim().orEmpty()
    val blurb = when {
        firstSentence.isEmpty() -> HeikaLocale.t("${post.title.take(18)}，值得花两分钟读完")
        firstSentence.length <= 18 -> firstSentence.trimEnd('｜', '|', '，', ',', '、', ' ')
        else -> firstSentence.take(18).trimEnd('｜', '|', '，', ',', '、', ' ')
    }
    val shareText = "$cleanTitle\n$blurb\n$url"
    val coverUrl = post.thumbnail ?: post.images.firstOrNull()
    val posterExcerpt = source.take(260).ifBlank { blurb }

    LaunchedEffect(post.id) {
        onResetShare()
        onLoadContacts(null)
    }

    UnifiedShareSheetContent(
        data = UnifiedShareSheetData(
            sheetTitle = "分享作品",
            title = post.title,
            subtitle = post.author.ifBlank { HeikaLocale.t("黑卡创作者") },
            badge = HeikaLocale.t("黑卡 HEIKA"),
            thumbUrl = coverUrl,
            shareUrl = url,
            shareText = shareText,
            posterInput = SharePosterInput(
                title = cleanTitle,
                blurb = blurb,
                url = url,
                author = post.author,
                source = "黑卡 HEIKA",
                coverUrl = coverUrl,
                excerpt = posterExcerpt,
                tag = post.tag,
                date = post.date,
            ),
        ),
        scrimAlpha = 0.42f,
        shareState = shareState,
        onLoadContacts = onLoadContacts,
        onSendShare = onSendShare,
        onRecord = onRecord,
        onDismiss = onDismiss,
    )
}

@Composable
fun NativeEntityShareSheet(
    payload: HeikaSharePayload,
    onDismiss: () -> Unit,
    viewModel: NativeShareViewModel = hiltViewModel(),
) {
    val shareState by viewModel.shareState.collectAsState()

    LaunchedEffect(payload.resourceId, payload.resourceType) {
        viewModel.reset()
        viewModel.loadContacts(null)
    }

    UnifiedShareSheetContent(
        data = UnifiedShareSheetData(
            sheetTitle = payload.sheetTitle,
            title = payload.title,
            subtitle = payload.subtitle,
            badge = payload.badge,
            thumbUrl = payload.thumbUrl,
            shareUrl = payload.shareUrl,
            shareText = payload.shareText,
            isLink = payload.resourceType == "link",
            posterInput = SharePosterInput(
                title = payload.title,
                blurb = payload.subtitle,
                url = payload.shareUrl,
                author = "",
                source = payload.badge.ifBlank { payload.sheetTitle },
                coverUrl = payload.thumbUrl,
            ),
        ),
        scrimAlpha = 0.45f,
        shareState = shareState,
        onLoadContacts = { query -> viewModel.loadContacts(query) },
        onSendShare = { peers, note ->
            viewModel.sendShare(
                resourceType = payload.resourceType,
                resourceId = payload.resourceId,
                peerIds = peers,
                note = note,
                fallbackText = payload.shareText,
            )
        },
        onRecord = {},
        onDismiss = onDismiss,
    )
}

private data class UnifiedShareSheetData(
    val sheetTitle: String,
    val title: String,
    val subtitle: String,
    val badge: String,
    val thumbUrl: String?,
    val shareUrl: String,
    val shareText: String,
    val posterInput: SharePosterInput,
    val isLink: Boolean = false,
)

private data class SharePlatformItem(
    val id: String,
    val label: String,
    val color: Color,
    val iconRes: Int? = null,
    val isDarkBrand: Boolean = false,
    val isNeutral: Boolean = false,
    val isActive: Boolean = false,
    val onClick: () -> Unit,
)

@Composable
private fun UnifiedShareSheetContent(
    data: UnifiedShareSheetData,
    scrimAlpha: Float,
    shareState: ShareUiState,
    onLoadContacts: (String?) -> Unit,
    onSendShare: (List<String>, String) -> Unit,
    onRecord: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val palette = heikaReadingPalette()
    val isDark = LocalHeikaDark.current
    val baseStyle = LocalTextStyle.current
    val compactTextStyle = remember { PlatformTextStyle(includeFontPadding = false) }

    var moreOpen by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf(setOf<String>()) }
    var copiedKind by remember { mutableStateOf<String?>(null) }
    var posterOpen by remember { mutableStateOf(false) }
    var template by remember { mutableStateOf(SharePosterTemplate.Showcase) }
    var posterExporting by remember { mutableStateOf(false) }
    var posterSaving by remember { mutableStateOf(false) }
    var posterProgress by remember { mutableStateOf<SharePosterProgress?>(null) }
    var posterFile by remember { mutableStateOf<File?>(null) }
    var pendingSaveAfterPermission by remember { mutableStateOf(false) }
    val contactCache = remember { mutableStateMapOf<String, ShareContact>() }

    LaunchedEffect(shareState.contacts) {
        shareState.contacts.forEach { contactCache[it.id] = it }
    }

    var queryInitialized by remember { mutableStateOf(false) }
    LaunchedEffect(query) {
        if (!queryInitialized) {
            queryInitialized = true
            return@LaunchedEffect
        }
        delay(260)
        onLoadContacts(query.takeIf { it.isNotBlank() })
    }

    LaunchedEffect(shareState.notice) {
        if (shareState.notice == "ALL_SENT") {
            selected = emptySet()
            note = ""
            onDismiss()
        }
    }

    LaunchedEffect(copiedKind) {
        if (copiedKind != null) {
            delay(2200)
            copiedKind = null
        }
    }

    fun copyRaw(label: String, value: String, platform: String, message: String, kind: String? = null) {
        val manager = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        manager.setPrimaryClip(ClipData.newPlainText(label, value))
        if (kind != null) copiedKind = kind
        onRecord(platform)
        HeikaNoticeBus.show(message)
    }

    fun sendToApp(platform: String, packageName: String) {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, data.title)
            putExtra(Intent.EXTRA_TEXT, data.shareText)
            setPackage(packageName)
        }
        try {
            context.startActivity(intent)
            onRecord(platform)
            onDismiss()
        } catch (_: ActivityNotFoundException) {
            copyRaw(HeikaLocale.t("HEIKA 分享文案"), data.shareText, platform, HeikaLocale.t("未安装对应应用，分享文案已复制"), kind = "text")
        } catch (_: SecurityException) {
            copyRaw(HeikaLocale.t("HEIKA 分享文案"), data.shareText, platform, HeikaLocale.t("系统限制了直接分享，文案已复制"), kind = "text")
        }
    }

    fun systemShare() {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, data.title)
            putExtra(Intent.EXTRA_TEXT, data.shareText)
        }
        runCatching { context.startActivity(Intent.createChooser(intent, "分享到")) }
            .onSuccess { onRecord("system"); onDismiss() }
            .onFailure { copyRaw(HeikaLocale.t("HEIKA 分享文案"), data.shareText, "system", HeikaLocale.t("系统分享不可用，文案已复制"), kind = "text") }
    }

    suspend fun saveFileToGallery(file: File): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            val resolver = context.contentResolver
            val name = "HEIKA_${template.name.lowercase()}_${System.currentTimeMillis()}.png"
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, name)
                put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/HEIKA")
                    put(MediaStore.Images.Media.IS_PENDING, 1)
                }
            }
            val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return@withContext false
            resolver.openOutputStream(uri)?.use { out ->
                file.inputStream().use { inputStream -> inputStream.copyTo(out) }
            } ?: return@withContext false
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.clear()
                values.put(MediaStore.Images.Media.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            }
            true
        }.getOrDefault(false)
    }

    fun performSavePoster(file: File) {
        if (posterSaving) return
        posterSaving = true
        scope.launch {
            val ok = saveFileToGallery(file)
            posterSaving = false
            if (ok) {
                onRecord("poster-save")
                HeikaNoticeBus.show(HeikaLocale.t("已保存到相册（Pictures/HEIKA）"), HeikaNoticeKind.SUCCESS)
            } else {
                HeikaNoticeBus.show(HeikaLocale.t("保存相册失败，请尝试直接分享"), HeikaNoticeKind.ERROR)
            }
        }
    }

    val legacyPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        val file = posterFile
        val shouldSave = pendingSaveAfterPermission
        pendingSaveAfterPermission = false
        if (granted && shouldSave && file != null) performSavePoster(file)
        else if (!granted) HeikaNoticeBus.show(HeikaLocale.t("需要存储权限才能保存到相册，或直接点击分享"))
    }

    fun requestSavePoster(file: File) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            performSavePoster(file)
        } else {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.WRITE_EXTERNAL_STORAGE,
            ) == PackageManager.PERMISSION_GRANTED
            if (granted) performSavePoster(file)
            else {
                pendingSaveAfterPermission = true
                legacyPermissionLauncher.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
            }
        }
    }

    fun generatePoster(saveWhenReady: Boolean = false) {
        if (posterExporting || posterSaving) return
        posterExporting = true
        posterProgress = SharePosterProgress(4, HeikaLocale.t("准备生成"))
        scope.launch {
            try {
                val file = SharePosterRenderer.render(context, data.posterInput, template, onProgress = { next ->
                    withContext(Dispatchers.Main) { posterProgress = next }
                })
                posterFile = file
                if (saveWhenReady) requestSavePoster(file)
            } catch (_: Exception) {
                HeikaNoticeBus.show(HeikaLocale.t("海报生成失败，请尝试复制链接"))
            } finally {
                posterExporting = false
                posterProgress = null
            }
        }
    }

    fun sharePosterFile(file: File) {
        runCatching {
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "image/png"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, "分享海报"))
            onRecord("poster")
        }.onFailure {
            HeikaNoticeBus.show(HeikaLocale.t("海报已生成，但系统分享不可用"))
        }
    }

    val platformItems = listOf(
        SharePlatformItem("wechat", HeikaLocale.t("微信"), Color(0xFF07C160), R.drawable.ic_brand_wechat) {
            sendToApp("wechat", "com.tencent.mm")
        },
        SharePlatformItem("moments", HeikaLocale.t("朋友圈"), Color(0xFF12B45A), R.drawable.ic_brand_moments) {
            copyRaw(HeikaLocale.t("HEIKA 分享文案"), data.shareText, "moments", HeikaLocale.t("文案已复制，去朋友圈粘贴发布"), kind = "text")
        },
        SharePlatformItem("qq", "QQ", Color(0xFF12B7F5), R.drawable.ic_brand_qq) {
            sendToApp("qq", "com.tencent.mobileqq")
        },
        SharePlatformItem("telegram", "Telegram", Color(0xFF229ED9), R.drawable.ic_brand_telegram) {
            sendToApp("telegram", "org.telegram.messenger")
        },
        SharePlatformItem("x", "X", Color(0xFF14171A), R.drawable.ic_brand_x, isDarkBrand = true) {
            sendToApp("x", "com.twitter.android")
        },
        SharePlatformItem("poster", HeikaLocale.t("生成海报"), palette.field, isNeutral = true, isActive = posterOpen) {
            posterOpen = !posterOpen
        },
        SharePlatformItem("system", HeikaLocale.t("系统分享"), palette.field, isNeutral = true) {
            systemShare()
        },
    )

    val failedResults = shareState.results.filter { !it.ok }
    val accentInk = Color(0xFF17140C)
    val monogram = data.badge.trim().take(1).ifBlank { data.title.trim().take(1) }.ifBlank { "黑" }

    HeikaBottomSheetHost(
        visible = true,
        onDismiss = onDismiss,
        scrimAlpha = scrimAlpha,
    ) { requestDismiss ->
        Column(
            Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .padding(horizontal = 10.dp, vertical = 10.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panel)
                .border(1.dp, palette.line, RoundedCornerShape(22.dp))
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                .heightIn(max = 680.dp)
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp)
                .semantics {
                    paneTitle = data.sheetTitle
                },
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // Drag handle
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                Box(
                    Modifier
                        .width(36.dp)
                        .height(4.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(palette.line),
                )
            }

            // Compact preview header
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val validThumbUrl = data.thumbUrl?.trim()?.takeIf { it.isNotEmpty() && !it.equals("null", ignoreCase = true) }
                Box(
                    Modifier
                        .size(42.dp, 52.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(
                            if (validThumbUrl == null && data.isLink) {
                                palette.accent.copy(alpha = if (isDark) 0.14f else 0.10f)
                            } else {
                                palette.field
                            },
                        )
                        .border(0.8.dp, palette.line, RoundedCornerShape(8.dp)),
                    contentAlignment = Alignment.Center,
                ) {
                    if (validThumbUrl != null) {
                        AsyncImage(
                            model = validThumbUrl,
                            imageLoader = LocalHeikaImageLoader.current,
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    } else if (data.isLink) {
                        Icon(
                            HeikaIcons.Globe,
                            contentDescription = null,
                            tint = palette.accent,
                            modifier = Modifier.size(20.dp),
                        )
                    } else {
                        Text(
                            monogram,
                            color = palette.muted,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            style = TextStyle(platformStyle = compactTextStyle, fontFamily = LocalTextStyle.current.fontFamily),
                        )
                    }
                }
                Column(
                    Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text(
                        data.title,
                        color = palette.title,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        lineHeight = 18.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        if (data.subtitle.isNotBlank()) {
                            Text(
                                data.subtitle,
                                color = palette.muted,
                                fontSize = 11.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                        }
                        if (data.subtitle.isNotBlank() && data.badge.isNotBlank()) {
                            Text("·", color = palette.muted, fontSize = 11.sp)
                        }
                        if (data.badge.isNotBlank()) {
                            Text(
                                data.badge,
                                color = palette.accent,
                                fontSize = 10.5.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
                Box(
                    Modifier
                        .size(32.dp)
                        .clip(CircleShape)
                        .background(palette.field)
                        .border(0.8.dp, palette.line, CircleShape)
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = requestDismiss,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        HeikaIcons.Close,
                        contentDescription = HeikaLocale.t("关闭分享面板"),
                        tint = palette.secondary,
                        modifier = Modifier.size(16.dp),
                    )
                }
            }

            // Row 1: Recent friends (horizontal strip + optional expandable search list)
            Column(
                Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            HeikaLocale.t("发给好友"),
                            color = palette.secondary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        if (selected.isNotEmpty()) {
                            Box(
                                Modifier
                                    .height(18.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(palette.accent.copy(alpha = if (isDark) 0.18f else 0.16f))
                                    .padding(horizontal = 7.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    HeikaLocale.t("已选 ${selected.size}"),
                                    color = palette.accent,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    style = TextStyle(platformStyle = compactTextStyle, fontFamily = LocalTextStyle.current.fontFamily),
                                )
                            }
                        }
                    }
                    Row(
                        Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                            ) {
                                val next = !moreOpen
                                moreOpen = next
                                if (!next && query.isNotBlank()) {
                                    query = ""
                                }
                            }
                            .padding(horizontal = 6.dp, vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(
                            if (moreOpen) HeikaLocale.t("收起") else HeikaLocale.t("更多"),
                            color = palette.muted,
                            fontSize = 11.5.sp,
                        )
                        Icon(
                            if (moreOpen) HeikaIcons.Close else HeikaIcons.Forward,
                            contentDescription = null,
                            tint = palette.muted,
                            modifier = Modifier.size(13.dp),
                        )
                    }
                }

                if (!moreOpen) {
                    when {
                        shareState.loading && shareState.contacts.isEmpty() -> {
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                repeat(5) {
                                    Column(
                                        Modifier.width(56.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Box(
                                            Modifier
                                                .size(48.dp)
                                                .clip(CircleShape)
                                                .background(palette.field),
                                        )
                                        Box(
                                            Modifier
                                                .width(36.dp)
                                                .height(9.dp)
                                                .clip(RoundedCornerShape(999.dp))
                                                .background(palette.field),
                                        )
                                    }
                                }
                            }
                        }
                        shareState.contacts.isEmpty() -> {
                            Text(
                                HeikaLocale.t("去私信认识好友后可快捷分享"),
                                color = palette.muted,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(vertical = 4.dp),
                            )
                        }
                        else -> {
                            LazyRow(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                contentPadding = PaddingValues(vertical = 2.dp),
                            ) {
                                items(shareState.contacts, key = { it.id }) { contact ->
                                    val checked = selected.contains(contact.id)
                                    ShareFriendAvatarItem(
                                        contact = contact,
                                        checked = checked,
                                        palette = palette,
                                        accentInk = accentInk,
                                        compactTextStyle = compactTextStyle,
                                        onClick = {
                                            selected = if (checked) selected - contact.id else selected + contact.id
                                        },
                                    )
                                }
                            }
                        }
                    }
                } else {
                    Column(
                        Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .height(36.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(palette.field)
                                .border(0.8.dp, palette.line, RoundedCornerShape(12.dp))
                                .padding(horizontal = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            Icon(
                                HeikaIcons.Search,
                                contentDescription = null,
                                tint = palette.muted,
                                modifier = Modifier.size(15.dp),
                            )
                            BasicTextField(
                                value = query,
                                onValueChange = { query = it.take(30) },
                                singleLine = true,
                                cursorBrush = SolidColor(palette.accent),
                                textStyle = TextStyle(
                                    color = palette.title,
                                    fontSize = 13.sp,
                                    fontFamily = baseStyle.fontFamily,
                                    fontWeight = baseStyle.fontWeight,
                                ),
                                modifier = Modifier.weight(1f),
                                decorationBox = { inner ->
                                    Box(contentAlignment = Alignment.CenterStart) {
                                        if (query.isBlank()) {
                                            Text(HeikaLocale.t("搜索昵称"), color = palette.muted, fontSize = 13.sp)
                                        }
                                        inner()
                                    }
                                },
                            )
                            if (query.isNotBlank()) {
                                Icon(
                                    HeikaIcons.Close,
                                    contentDescription = HeikaLocale.t("清除搜索"),
                                    tint = palette.muted,
                                    modifier = Modifier
                                        .size(15.dp)
                                        .clickable(
                                            interactionSource = remember { MutableInteractionSource() },
                                            indication = null,
                                        ) { query = "" },
                                )
                            }
                        }
                        if (shareState.loading) {
                            Text(HeikaLocale.t("正在加载联系人…"), color = palette.muted, fontSize = 11.sp)
                        } else if (shareState.contacts.isEmpty()) {
                            Text(
                                if (query.isNotBlank()) HeikaLocale.t("没有找到匹配的联系人") else HeikaLocale.t("去私信认识好友后可快捷分享"),
                                color = palette.muted,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(vertical = 8.dp),
                            )
                        } else {
                            Column(
                                Modifier
                                    .fillMaxWidth()
                                    .heightIn(max = 216.dp)
                                    .verticalScroll(rememberScrollState()),
                                verticalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                shareState.contacts.forEach { contact ->
                                    val checked = selected.contains(contact.id)
                                    Row(
                                        Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(12.dp))
                                            .background(if (checked) palette.accent.copy(alpha = if (isDark) 0.14f else 0.12f) else Color.Transparent)
                                            .border(
                                                0.8.dp,
                                                if (checked) palette.accent.copy(alpha = 0.55f) else Color.Transparent,
                                                RoundedCornerShape(12.dp),
                                            )
                                            .alpha(if (contact.canMessage) 1f else 0.45f)
                                            .clickable(enabled = contact.canMessage) {
                                                selected = if (checked) selected - contact.id else selected + contact.id
                                            }
                                            .padding(horizontal = 8.dp, vertical = 7.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        HeikaAvatar(
                                            imageUrl = contact.avatar,
                                            label = contact.nickname.ifBlank { HeikaLocale.t("探") },
                                            size = 34.dp,
                                        )
                                        Column(
                                            Modifier.weight(1f),
                                            verticalArrangement = Arrangement.spacedBy(1.dp),
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                            ) {
                                                Text(
                                                    contact.nickname,
                                                    color = palette.title,
                                                    fontSize = 12.5.sp,
                                                    fontWeight = FontWeight.Medium,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                                if (contact.verified) {
                                                    Box(
                                                        Modifier
                                                            .size(12.dp)
                                                            .clip(CircleShape)
                                                            .background(palette.accent),
                                                        contentAlignment = Alignment.Center,
                                                    ) {
                                                        Icon(
                                                            HeikaIcons.Check,
                                                            contentDescription = HeikaLocale.t("认证用户"),
                                                            tint = accentInk,
                                                            modifier = Modifier.size(8.dp),
                                                        )
                                                    }
                                                }
                                            }
                                            Text(
                                                when {
                                                    !contact.canMessage -> HeikaLocale.t("对方暂不接受私信")
                                                    contact.conversationId != null -> HeikaLocale.t("最近聊过")
                                                    else -> HeikaLocale.t("可发送")
                                                },
                                                color = palette.muted,
                                                fontSize = 10.5.sp,
                                            )
                                        }
                                        Box(
                                            Modifier
                                                .size(20.dp)
                                                .clip(CircleShape)
                                                .background(if (checked) palette.accent else Color.Transparent)
                                                .border(
                                                    1.dp,
                                                    if (checked) palette.accent else palette.line,
                                                    CircleShape,
                                                ),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            if (checked) {
                                                Icon(
                                                    HeikaIcons.Check,
                                                    contentDescription = null,
                                                    tint = accentInk,
                                                    modifier = Modifier.size(12.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // Contextual inline note + send bar (only when >= 1 friend selected)
                AnimatedVisibility(
                    visible = selected.isNotEmpty(),
                    enter = expandVertically() + fadeIn(),
                    exit = shrinkVertically() + fadeOut(),
                ) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(palette.field)
                            .border(0.8.dp, palette.line, RoundedCornerShape(14.dp))
                            .padding(start = 12.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        BasicTextField(
                            value = note,
                            onValueChange = { note = it.take(200) },
                            maxLines = 2,
                            cursorBrush = SolidColor(palette.accent),
                            textStyle = TextStyle(
                                color = palette.title,
                                fontSize = 12.5.sp,
                                fontFamily = baseStyle.fontFamily,
                                fontWeight = baseStyle.fontWeight,
                                lineHeight = 17.sp,
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 24.dp),
                            decorationBox = { inner ->
                                Box(contentAlignment = Alignment.CenterStart) {
                                    if (note.isBlank()) {
                                        Text(
                                            HeikaLocale.t("附一句留言（可选）"),
                                            color = palette.muted,
                                            fontSize = 12.5.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    inner()
                                }
                            },
                        )
                        Row(
                            Modifier
                                .height(34.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (shareState.sending) palette.accent.copy(alpha = 0.7f) else palette.accent)
                                .clickable(enabled = selected.isNotEmpty() && !shareState.sending) {
                                    onSendShare(selected.toList(), note)
                                }
                                .padding(horizontal = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            if (shareState.sending) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(13.dp),
                                    color = accentInk,
                                    strokeWidth = 1.8.dp,
                                )
                            }
                            Text(
                                if (shareState.sending) HeikaLocale.t("发送中") else HeikaLocale.t("发送给 ${selected.size} 人"),
                                color = accentInk,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                style = TextStyle(platformStyle = compactTextStyle, fontFamily = LocalTextStyle.current.fontFamily),
                            )
                        }
                    }
                }

                // Inline retry chips when any delivery failed
                if (failedResults.isNotEmpty()) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        failedResults.forEach { result ->
                            val labelName = contactCache[result.peerId]?.nickname ?: result.peerId.take(6)
                            Row(
                                Modifier
                                    .height(26.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(Color(0xFFE0685F).copy(alpha = 0.14f))
                                    .border(0.8.dp, Color(0xFFE0685F).copy(alpha = 0.4f), RoundedCornerShape(999.dp))
                                    .clickable(enabled = !shareState.sending) {
                                        onSendShare(listOf(result.peerId), note)
                                    }
                                    .padding(horizontal = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text(
                                    HeikaLocale.t("✕ $labelName · 重试"),
                                    color = Color(0xFFE0685F),
                                    fontSize = 10.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    style = TextStyle(platformStyle = compactTextStyle, fontFamily = LocalTextStyle.current.fontFamily),
                                )
                            }
                        }
                        if (failedResults.size > 1) {
                            Row(
                                Modifier
                                    .height(26.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(palette.field)
                                    .border(0.8.dp, palette.line, RoundedCornerShape(999.dp))
                                    .clickable(enabled = !shareState.sending) {
                                        onSendShare(failedResults.map { it.peerId }, note)
                                    }
                                    .padding(horizontal = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Icon(HeikaIcons.Retry, contentDescription = null, tint = palette.title, modifier = Modifier.size(11.dp))
                                Text(
                                    HeikaLocale.t("全部重试"),
                                    color = palette.title,
                                    fontSize = 10.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    style = TextStyle(platformStyle = compactTextStyle, fontFamily = LocalTextStyle.current.fontFamily),
                                )
                            }
                        }
                    }
                }
            }

            // Subtle divider
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(0.8.dp)
                    .background(palette.line.copy(alpha = 0.7f)),
            )

            // Row 2: External share platforms (horizontal squircle row)
            Column(
                Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    HeikaLocale.t("分享到"),
                    color = palette.secondary,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Row(
                    Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    platformItems.forEach { item ->
                        Column(
                            Modifier
                                .width(56.dp)
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                    onClick = item.onClick,
                                ),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            val tileBorder = when {
                                item.isActive -> palette.accent
                                item.isNeutral -> palette.line
                                item.isDarkBrand && isDark -> Color.White.copy(alpha = 0.2f)
                                else -> Color.Transparent
                            }
                            val tileBg = when {
                                item.isActive -> palette.accent.copy(alpha = if (isDark) 0.18f else 0.14f)
                                else -> item.color
                            }
                            Box(
                                Modifier
                                    .size(46.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(tileBg)
                                    .border(1.dp, tileBorder, RoundedCornerShape(14.dp)),
                                contentAlignment = Alignment.Center,
                            ) {
                                when {
                                    item.iconRes != null -> Image(
                                        painter = painterResource(item.iconRes),
                                        contentDescription = null,
                                        modifier = Modifier.size(22.dp),
                                        colorFilter = ColorFilter.tint(Color.White),
                                    )
                                    item.id == "poster" -> Icon(
                                        HeikaIcons.Image,
                                        contentDescription = null,
                                        tint = if (item.isActive) palette.accent else palette.title,
                                        modifier = Modifier.size(20.dp),
                                    )
                                    else -> Icon(
                                        HeikaIcons.Share,
                                        contentDescription = null,
                                        tint = palette.title,
                                        modifier = Modifier.size(20.dp),
                                    )
                                }
                            }
                            Text(
                                item.label,
                                color = if (item.isActive) palette.accent else palette.secondary,
                                fontSize = 10.5.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }
            }

            // Expandable poster panel (on demand only)
            AnimatedVisibility(
                visible = posterOpen,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut(),
            ) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(palette.field)
                        .border(0.8.dp, palette.line, RoundedCornerShape(14.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(
                            Modifier
                                .weight(1f)
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            listOf(
                                SharePosterTemplate.Showcase,
                                SharePosterTemplate.Compact,
                                SharePosterTemplate.Fusion,
                            ).forEach { item ->
                                val active = template == item
                                Box(
                                    Modifier
                                        .height(28.dp)
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(if (active) palette.title else palette.panel)
                                        .border(0.8.dp, if (active) palette.title else palette.line, RoundedCornerShape(999.dp))
                                        .clickable(enabled = !posterExporting && !posterSaving) {
                                            template = item
                                            posterFile = null
                                        }
                                        .padding(horizontal = 10.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        item.label,
                                        color = if (active) palette.panel else palette.secondary,
                                        fontSize = 10.5.sp,
                                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                        maxLines = 1,
                                        style = TextStyle(platformStyle = compactTextStyle, fontFamily = LocalTextStyle.current.fontFamily),
                                    )
                                }
                            }
                        }
                        Box(
                            Modifier
                                .size(26.dp)
                                .clip(CircleShape)
                                .clickable { posterOpen = false },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("收起海报"), tint = palette.muted, modifier = Modifier.size(14.dp))
                        }
                    }

                    Row(
                        Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Box(
                            Modifier
                                .weight(1f)
                                .height(36.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(palette.panel)
                                .border(0.8.dp, palette.line, RoundedCornerShape(10.dp))
                                .clickable(enabled = !posterExporting && !posterSaving) {
                                    generatePoster(saveWhenReady = false)
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                when {
                                    posterExporting -> HeikaLocale.t("正在生成 ${posterProgress?.percent ?: 0}%")
                                    posterFile != null -> HeikaLocale.t("重新生成海报")
                                    else -> HeikaLocale.t("生成高清海报")
                                },
                                color = palette.title,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                        val readyFile = posterFile
                        if (readyFile != null) {
                            Box(
                                Modifier
                                    .weight(1f)
                                    .height(36.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(palette.panel)
                                    .border(0.8.dp, palette.line, RoundedCornerShape(10.dp))
                                    .clickable { sharePosterFile(readyFile) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    HeikaLocale.t("分享海报"),
                                    color = palette.title,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }
                    }

                    if (posterExporting && posterProgress != null) {
                        val percent = posterProgress?.percent ?: 0
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(posterProgress?.label.orEmpty(), color = palette.muted, fontSize = 10.sp)
                                Text("$percent%", color = palette.muted, fontSize = 10.sp)
                            }
                            Box(
                                Modifier
                                    .fillMaxWidth()
                                    .height(4.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(palette.line),
                            ) {
                                Box(
                                    Modifier
                                        .fillMaxWidth((percent / 100f).coerceIn(0f, 1f))
                                        .height(4.dp)
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(palette.accent),
                                )
                            }
                        }
                    }

                    val readyFile = posterFile
                    if (readyFile != null) {
                        AsyncImage(
                            model = readyFile,
                            imageLoader = LocalHeikaImageLoader.current,
                            contentDescription = HeikaLocale.t("分享海报预览"),
                            contentScale = ContentScale.Fit,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(max = 220.dp)
                                .clip(RoundedCornerShape(10.dp)),
                        )
                        Text(
                            HeikaLocale.t("预览仅存于临时缓存；点击「保存海报」写入相册。"),
                            color = palette.muted,
                            fontSize = 10.sp,
                        )
                    }
                }
            }

            // Row 3: Quick actions bar (bottom pills)
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                val linkCopied = copiedKind == "link"
                val textCopied = copiedKind == "text"
                ShareQuickPill(
                    label = if (linkCopied) HeikaLocale.t("已复制") else HeikaLocale.t("复制链接"),
                    highlighted = linkCopied,
                    palette = palette,
                    modifier = Modifier.weight(1f),
                    icon = {
                        if (linkCopied) {
                            Icon(HeikaIcons.Check, contentDescription = null, tint = palette.accent, modifier = Modifier.size(15.dp))
                        } else {
                            Icon(
                                painter = painterResource(R.drawable.ic_pack_link_two),
                                contentDescription = null,
                                tint = palette.title,
                                modifier = Modifier.size(14.dp),
                            )
                        }
                    },
                    onClick = {
                        copyRaw(HeikaLocale.t("HEIKA 链接"), data.shareUrl, "copy", HeikaLocale.t("链接已复制"), kind = "link")
                    },
                )
                ShareQuickPill(
                    label = if (textCopied) HeikaLocale.t("已复制") else HeikaLocale.t("复制文案"),
                    highlighted = textCopied,
                    palette = palette,
                    modifier = Modifier.weight(1f),
                    icon = {
                        Icon(
                            if (textCopied) HeikaIcons.Check else HeikaIcons.Copy,
                            contentDescription = null,
                            tint = if (textCopied) palette.accent else palette.title,
                            modifier = Modifier.size(14.dp),
                        )
                    },
                    onClick = {
                        copyRaw(HeikaLocale.t("HEIKA 分享文案"), data.shareText, "copy", HeikaLocale.t("分享文案已复制"), kind = "text")
                    },
                )
                if (posterOpen) {
                    ShareQuickPill(
                        label = when {
                            posterSaving -> HeikaLocale.t("保存中…")
                            posterExporting -> HeikaLocale.t("生成中…")
                            else -> HeikaLocale.t("保存海报")
                        },
                        primary = true,
                        palette = palette,
                        modifier = Modifier.weight(1f),
                        enabled = !posterSaving && !posterExporting,
                        icon = {
                            if (posterSaving || posterExporting) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(13.dp),
                                    color = palette.panel,
                                    strokeWidth = 1.8.dp,
                                )
                            } else {
                                Icon(HeikaIcons.Download, contentDescription = null, tint = palette.panel, modifier = Modifier.size(14.dp))
                            }
                        },
                        onClick = {
                            val file = posterFile
                            if (file != null) requestSavePoster(file)
                            else generatePoster(saveWhenReady = true)
                        },
                    )
                } else {
                    ShareQuickPill(
                        label = HeikaLocale.t("系统分享"),
                        palette = palette,
                        modifier = Modifier.weight(1f),
                        icon = {
                            Icon(HeikaIcons.Share, contentDescription = null, tint = palette.title, modifier = Modifier.size(14.dp))
                        },
                        onClick = { systemShare() },
                    )
                }
            }
        }
    }
}

@Composable
private fun ShareFriendAvatarItem(
    contact: ShareContact,
    checked: Boolean,
    palette: HeikaReadingPalette,
    accentInk: Color,
    compactTextStyle: PlatformTextStyle,
    onClick: () -> Unit,
) {
    Column(
        Modifier
            .width(58.dp)
            .alpha(if (contact.canMessage) 1f else 0.42f)
            .clickable(
                enabled = contact.canMessage,
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onClick,
            ),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(Modifier.size(52.dp), contentAlignment = Alignment.Center) {
            Box(
                Modifier
                    .size(50.dp)
                    .clip(CircleShape)
                    .then(
                        if (checked) {
                            Modifier.border(2.dp, palette.accent, CircleShape).padding(3.dp)
                        } else {
                            Modifier.padding(1.dp).border(1.dp, palette.line, CircleShape)
                        },
                    ),
                contentAlignment = Alignment.Center,
            ) {
                HeikaAvatar(
                    imageUrl = contact.avatar,
                    label = contact.nickname.ifBlank { HeikaLocale.t("探") },
                    size = if (checked) 44.dp else 48.dp,
                    modifier = Modifier.fillMaxSize(),
                )
            }
            if (checked) {
                Box(
                    Modifier
                        .align(Alignment.BottomEnd)
                        .offset(x = (-1).dp, y = (-1).dp)
                        .size(18.dp)
                        .clip(CircleShape)
                        .background(palette.accent)
                        .border(1.6.dp, palette.panel, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        HeikaIcons.Check,
                        contentDescription = HeikaLocale.t("已选择"),
                        tint = accentInk,
                        modifier = Modifier.size(10.dp),
                    )
                }
            } else if (contact.verified) {
                Box(
                    Modifier
                        .align(Alignment.BottomEnd)
                        .offset(x = (-2).dp, y = (-2).dp)
                        .size(14.dp)
                        .clip(CircleShape)
                        .background(palette.accent)
                        .border(1.6.dp, palette.panel, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        HeikaIcons.Check,
                        contentDescription = HeikaLocale.t("认证用户"),
                        tint = accentInk,
                        modifier = Modifier.size(8.dp),
                    )
                }
            }
        }
        Text(
            contact.nickname,
            color = if (checked) palette.title else palette.secondary,
            fontSize = 11.sp,
            fontWeight = if (checked) FontWeight.SemiBold else FontWeight.Normal,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun ShareQuickPill(
    label: String,
    palette: HeikaReadingPalette,
    modifier: Modifier = Modifier,
    highlighted: Boolean = false,
    primary: Boolean = false,
    enabled: Boolean = true,
    icon: @Composable () -> Unit,
    onClick: () -> Unit,
) {
    val bg = when {
        primary -> palette.title
        highlighted -> palette.accent.copy(alpha = 0.14f)
        else -> palette.field
    }
    val border = when {
        primary -> palette.title
        highlighted -> palette.accent.copy(alpha = 0.65f)
        else -> palette.line
    }
    val fg = when {
        primary -> palette.panel
        highlighted -> palette.accent
        else -> palette.title
    }
    Row(
        modifier
            .height(38.dp)
            .clip(RoundedCornerShape(999.dp))
            .background(bg)
            .border(0.8.dp, border, RoundedCornerShape(999.dp))
            .alpha(if (enabled) 1f else 0.62f)
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 8.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        icon()
        Spacer(Modifier.width(5.dp))
        Text(
            label,
            color = fg,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            style = TextStyle(platformStyle = PlatformTextStyle(includeFontPadding = false), fontFamily = LocalTextStyle.current.fontFamily),
        )
    }
}

data class HeikaSharePayload(
    val sheetTitle: String,
    val title: String,
    val subtitle: String,
    val badge: String,
    val thumbUrl: String?,
    val shareUrl: String,
    val shareText: String,
    val resourceType: String,
    val resourceId: String,
)

object HeikaShareBus {
    private val _events = MutableSharedFlow<HeikaSharePayload>(extraBufferCapacity = 4)
    val events = _events.asSharedFlow()

    fun open(payload: HeikaSharePayload) {
        _events.tryEmit(payload)
    }
}

private fun normalizeShareAvatarUrl(row: JSONObject): String? {
    if (row.isNull("avatar_url")) return null
    val raw = row.optString("avatar_url", "").trim()
    if (raw.isEmpty() || raw.equals("null", ignoreCase = true)) return null
    return if (raw.startsWith("/")) BuildConfig.API_BASE_URL.trimEnd('/') + raw else raw
}

@HiltViewModel
class NativeShareViewModel @Inject constructor(
    private val repository: HeikaRepository,
) : ViewModel() {
    private val _shareState = MutableStateFlow(ShareUiState())
    val shareState: StateFlow<ShareUiState> = _shareState.asStateFlow()
    private var idempotencyKey = UUID.randomUUID().toString()

    fun reset() {
        idempotencyKey = UUID.randomUUID().toString()
        _shareState.value = ShareUiState()
    }

    fun loadContacts(query: String? = null) {
        _shareState.update { it.copy(loading = true, notice = null) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.shareContacts(query) }
                .onSuccess { data ->
                    val items = data.optJSONArray("items")
                    val contacts = buildList {
                        if (items != null) {
                            for (index in 0 until items.length()) {
                                val row = items.optJSONObject(index) ?: continue
                                val id = row.optString("id")
                                if (id.isBlank()) continue
                                add(
                                    ShareContact(
                                        id = id,
                                        nickname = row.optString("nickname").ifBlank { "探索者" },
                                        avatar = normalizeShareAvatarUrl(row),
                                        conversationId = row.optString("conversation_id").takeIf(String::isNotBlank),
                                        verified = row.optBoolean("verified"),
                                        canMessage = row.optBoolean("can_message"),
                                    ),
                                )
                            }
                        }
                    }
                    _shareState.update { it.copy(loading = false, contacts = contacts) }
                }
                .onFailure { error ->
                    _shareState.update { it.copy(loading = false, notice = error.message ?: HeikaLocale.t("联系人加载失败")) }
                }
        }
    }

    fun sendShare(resourceType: String, resourceId: String, peerIds: List<String>, note: String, fallbackText: String = "") {
        if (peerIds.isEmpty() || resourceId.isBlank()) return
        _shareState.update { it.copy(sending = true, notice = null) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            if (resourceType == "link") {
                val contactsById = _shareState.value.contacts.associateBy { it.id }
                val messageText = listOfNotNull(
                    note.trim().takeIf(String::isNotBlank),
                    fallbackText.trim().takeIf(String::isNotBlank) ?: resourceId.trim(),
                ).joinToString("\n").take(1500)
                val results = peerIds.map { peerId ->
                    runCatching {
                        val convId = contactsById[peerId]?.conversationId
                        if (!convId.isNullOrBlank()) {
                            repository.sendMessage(convId, messageText, UUID.randomUUID().toString())
                        } else {
                            repository.sendMessageRequest(peerId, messageText)
                        }
                    }.fold(
                        onSuccess = { ShareTargetResult(peerId = peerId, ok = true, error = null) },
                        onFailure = { err -> ShareTargetResult(peerId = peerId, ok = false, error = err.message ?: HeikaLocale.t("发送失败")) },
                    )
                }
                val succeeded = results.count { it.ok }
                if (succeeded == results.size && results.isNotEmpty()) {
                    HeikaNoticeBus.show(HeikaLocale.t("已发送给 $succeeded 位联系人"), HeikaNoticeKind.SUCCESS)
                    _shareState.update { it.copy(sending = false, results = emptyList(), notice = "ALL_SENT") }
                } else {
                    val failedOnly = results.filter { !it.ok }
                    HeikaNoticeBus.show(HeikaLocale.t("成功 $succeeded 位，失败 ${failedOnly.size} 位"), HeikaNoticeKind.ERROR)
                    _shareState.update { it.copy(sending = false, results = failedOnly, notice = null) }
                }
                return@launch
            }
            runCatching { repository.sendShare(resourceType, resourceId, note, peerIds, idempotencyKey) }
                .onSuccess { data ->
                    val rows = data.optJSONArray("results")
                    val results = buildList {
                        if (rows != null) {
                            for (index in 0 until rows.length()) {
                                val row = rows.optJSONObject(index) ?: continue
                                add(
                                    ShareTargetResult(
                                        peerId = row.optString("peerId"),
                                        ok = row.optBoolean("ok"),
                                        error = row.optString("error").takeIf(String::isNotBlank),
                                    ),
                                )
                            }
                        }
                    }
                    val succeeded = results.count { it.ok }
                    if (succeeded == results.size && results.isNotEmpty()) {
                        HeikaNoticeBus.show(HeikaLocale.t("已发送给 $succeeded 位联系人"), HeikaNoticeKind.SUCCESS)
                        _shareState.update { it.copy(sending = false, results = emptyList(), notice = "ALL_SENT") }
                    } else {
                        val failedOnly = results.filter { !it.ok }
                        val msg = "成功 $succeeded 位，失败 ${failedOnly.size} 位"
                        HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
                        _shareState.update { it.copy(sending = false, results = failedOnly, notice = null) }
                    }
                }
                .onFailure { error ->
                    HeikaNoticeBus.show(error.message ?: HeikaLocale.t("发送失败"), HeikaNoticeKind.ERROR)
                    _shareState.update { it.copy(sending = false, notice = null) }
                }
        }
    }
}
