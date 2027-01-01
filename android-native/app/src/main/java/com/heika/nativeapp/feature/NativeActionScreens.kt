package com.heika.nativeapp.feature

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalContext
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.heika.nativeapp.BuildConfig
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.FilterChip
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import java.io.ByteArrayOutputStream
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private data class FeedbackAttachment(
    val uri: Uri,
    val bytes: ByteArray,
    val mime: String,
    val name: String,
)

private const val FEEDBACK_MAX_ATTACHMENT_BYTES = 5L * 1024 * 1024
private val FEEDBACK_ALLOWED_MIMES = setOf("image/jpeg", "image/png", "image/webp")

private val FEEDBACK_QUICK_TAGS = listOf(
    "加载慢/弱网",
    "界面排版",
    "闪退报错",
    "实况/视频",
    "功能建议",
)

private fun formatFeedbackSize(bytes: Int): String = when {
    bytes < 1024 -> "$bytes B"
    bytes < 1024 * 1024 -> "%.1f KB".format(bytes / 1024.0)
    else -> "%.2f MB".format(bytes / 1024.0 / 1024.0)
}

private fun readFeedbackAttachment(context: Context, uri: Uri): Result<FeedbackAttachment> = runCatching {
    val resolver = context.contentResolver
    var name = HeikaLocale.t("截图")
    resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) {
            name = cursor.getString(0)?.takeIf { it.isNotBlank() } ?: name
        }
    }
    val rawMime = resolver.getType(uri)?.lowercase(Locale.ROOT) ?: "image/jpeg"
    val mime = when {
        rawMime in FEEDBACK_ALLOWED_MIMES -> rawMime
        name.endsWith(".png", ignoreCase = true) -> "image/png"
        name.endsWith(".webp", ignoreCase = true) -> "image/webp"
        rawMime.startsWith("image/") -> "image/jpeg"
        else -> error(HeikaLocale.t("仅支持 JPG、PNG 或 WebP 格式的截图"))
    }
    val rawBytes = resolver.openInputStream(uri)?.use { input ->
        val out = ByteArrayOutputStream()
        val buf = ByteArray(32 * 1024)
        var total = 0L
        while (true) {
            val read = input.read(buf)
            if (read <= 0) break
            total += read
            if (total > 20L * 1024 * 1024) {
                error(HeikaLocale.t("图片原始体积过大，请选择 5 MB 以内的截图"))
            }
            out.write(buf, 0, read)
        }
        out.toByteArray()
    } ?: error(HeikaLocale.t("截图读取失败，请重试"))

    if (rawBytes.size.toLong() <= FEEDBACK_MAX_ATTACHMENT_BYTES) {
        return@runCatching FeedbackAttachment(uri = uri, bytes = rawBytes, mime = mime, name = name)
    }

    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
        error(HeikaLocale.t("截图超过 5 MB 上限，无法压缩，请换一张图片"))
    }
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 2000) sample *= 2
    val bitmap = BitmapFactory.decodeByteArray(
        rawBytes,
        0,
        rawBytes.size,
        BitmapFactory.Options().apply { inSampleSize = sample },
    ) ?: error(HeikaLocale.t("截图超过 5 MB 上限，无法压缩，请换一张图片"))
    var compressed = ByteArray(0)
    try {
        for (quality in listOf(88, 80, 72, 64, 54, 44)) {
            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
            compressed = out.toByteArray()
            if (compressed.size.toLong() <= FEEDBACK_MAX_ATTACHMENT_BYTES) break
        }
    } finally {
        bitmap.recycle()
    }
    if (compressed.isEmpty() || compressed.size.toLong() > FEEDBACK_MAX_ATTACHMENT_BYTES) {
        error(HeikaLocale.t("截图压缩后仍超过 5 MB，请裁剪后重试"))
    }
    val safeName = name.substringBeforeLast('.') + ".jpg"
    FeedbackAttachment(uri = uri, bytes = compressed, mime = "image/jpeg", name = safeName)
}

private fun buildRedactedFeedbackDiagnostics(context: Context): String {
    val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
    val caps = cm?.activeNetwork?.let { cm.getNetworkCapabilities(it) }
    val transport = when {
        caps == null -> "无网络"
        caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "Wi-Fi"
        caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "移动蜂窝网络"
        caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "以太网"
        else -> "其他网络"
    }
    val vpnSuffix = if (caps?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true) " + VPN" else ""
    val device = "${Build.MANUFACTURER.replaceFirstChar { it.uppercaseChar() }} ${Build.MODEL}".trim()
    return buildString {
        appendLine("设备：$device")
        appendLine("系统：Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
        appendLine("版本：v${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
        appendLine("网络：$transport$vpnSuffix")
        appendLine("语言：${Locale.getDefault().toLanguageTag()}")
        append("隐私：不含账号 ID、密码或 Token")
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun FeedbackScreen(onBack: () -> Unit, onLogin: () -> Unit, viewModel: NativeActionViewModel = hiltViewModel()) {
    val context = LocalContext.current
    val dark = LocalHeikaDark.current
    val scope = rememberCoroutineScope()
    val state by viewModel.state.collectAsStateWithLifecycle()
    val gold = if (dark) Color(0xFFD8BB70) else Color(0xFF9A6B00)
    val categories = listOf(
        Triple("suggestion", HeikaLocale.t("建议"), HeikaIcons.Sparkles),
        Triple("problem", HeikaLocale.t("问题"), HeikaIcons.Warning),
        Triple("other", HeikaLocale.t("其他"), HeikaIcons.Info),
    )

    var category by remember { mutableStateOf("suggestion") }
    var message by remember { mutableStateOf("") }
    var inputFocused by remember { mutableStateOf(false) }
    var attachment by remember { mutableStateOf<FeedbackAttachment?>(null) }
    var attachmentError by remember { mutableStateOf<String?>(null) }
    var pickingAttachment by remember { mutableStateOf(false) }
    var diagnosticsUserTouched by remember { mutableStateOf(false) }
    var includeDiagnostics by remember { mutableStateOf(false) }
    var diagnosticsExpanded by remember { mutableStateOf(false) }
    val diagnosticsText = remember(category, includeDiagnostics) {
        buildRedactedFeedbackDiagnostics(context)
    }

    val screenshotPicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        pickingAttachment = true
        attachmentError = null
        scope.launch(HeikaCoroutineGuard) {
            val result = withContext(Dispatchers.IO) { readFeedbackAttachment(context, uri) }
            pickingAttachment = false
            result
                .onSuccess { picked -> attachment = picked }
                .onFailure { err -> attachmentError = err.message ?: HeikaLocale.t("截图读取失败") }
        }
    }

    val trimmedLength = message.trim().length
    val canSubmit = !state.sending && !pickingAttachment && trimmedLength >= 10
    val scrollState = rememberScrollState()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding(),
    ) {
        BackHeader(HeikaLocale.t("意见反馈"), onBack)

        if (state.feedbackSubmitted) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(scrollState)
                    .padding(horizontal = 24.dp, vertical = 32.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(22.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = androidx.compose.foundation.BorderStroke(0.9.dp, gold.copy(alpha = 0.34f)),
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 32.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(58.dp)
                                .clip(CircleShape)
                                .background(gold.copy(alpha = 0.14f))
                                .border(1.dp, gold.copy(alpha = 0.36f), CircleShape),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                HeikaIcons.Check,
                                contentDescription = null,
                                tint = gold,
                                modifier = Modifier.size(28.dp),
                            )
                        }
                        Text(
                            text = HeikaLocale.t("感谢反馈，我们已收到"),
                            color = MaterialTheme.colorScheme.onBackground,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.SemiBold,
                            style = LocalTextStyle.current.copy(),
                        )
                        Text(
                            text = HeikaLocale.t("处理进展会通过通知中心同步给你"),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 13.sp,
                            lineHeight = 20.sp,
                        )
                        Spacer(Modifier.height(6.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            OutlinedButton(
                                onClick = {
                                    message = ""
                                    attachment = null
                                    attachmentError = null
                                    diagnosticsExpanded = false
                                    viewModel.resetFeedback()
                                },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(12.dp),
                            ) {
                                Text(HeikaLocale.t("再提一条"), maxLines = 1, softWrap = false)
                            }
                            Button(
                                onClick = onBack,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(12.dp),
                            ) {
                                Text(HeikaLocale.t("返回"), maxLines = 1, softWrap = false)
                            }
                        }
                    }
                }
            }
        } else {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(scrollState)
                    .padding(horizontal = 18.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Text(
                    text = HeikaLocale.t("告诉我们你遇到的问题或希望改进的地方，每一条都会认真看。"),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 12.5.sp,
                    lineHeight = 18.sp,
                )

                // 3-way equal-width segmented control
                val segContainerShape = RoundedCornerShape(14.dp)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(segContainerShape)
                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = if (dark) 0.48f else 0.76f))
                        .border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), segContainerShape)
                        .padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    categories.forEach { (value, label, icon) ->
                        val active = category == value
                        val itemShape = RoundedCornerShape(10.dp)
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .height(40.dp)
                                .clip(itemShape)
                                .background(if (active) gold.copy(alpha = if (dark) 0.16f else 0.14f) else Color.Transparent)
                                .then(
                                    if (active) Modifier.border(0.8.dp, gold.copy(alpha = 0.46f), itemShape)
                                    else Modifier,
                                )
                                .clickable {
                                    if (category != value) {
                                        category = value
                                        if (!diagnosticsUserTouched) {
                                            includeDiagnostics = (value == "problem")
                                        }
                                        HeikaNoticeBus.showSelection(HeikaLocale.t("反馈类型：$label"))
                                    }
                                },
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(
                                icon,
                                contentDescription = null,
                                tint = if (active) gold else MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(15.dp),
                            )
                            Spacer(Modifier.width(5.dp))
                            Text(
                                text = label,
                                color = if (active) gold else MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 13.sp,
                                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                maxLines = 1,
                                softWrap = false,
                                style = LocalTextStyle.current.copy(),
                            )
                        }
                    }
                }

                // Quick issue tags
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = HeikaLocale.t("快捷标签"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        FEEDBACK_QUICK_TAGS.forEach { rawTag ->
                            val tag = HeikaLocale.t(rawTag)
                            val token = "[$tag]"
                            val selected = message.contains(token)
                            val chipShape = RoundedCornerShape(999.dp)
                            Box(
                                modifier = Modifier
                                    .clip(chipShape)
                                    .background(
                                        if (selected) gold.copy(alpha = if (dark) 0.16f else 0.12f)
                                        else MaterialTheme.colorScheme.surface,
                                    )
                                    .border(
                                        0.8.dp,
                                        if (selected) gold.copy(alpha = 0.45f)
                                        else MaterialTheme.colorScheme.outline.copy(alpha = 0.30f),
                                        chipShape,
                                    )
                                    .clickable {
                                        if (!message.contains(token)) {
                                            message = ("$token $message").take(3000)
                                        }
                                    }
                                    .padding(horizontal = 11.dp, vertical = 6.dp),
                            ) {
                                Text(
                                    text = tag,
                                    color = if (selected) gold else MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 11.5.sp,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            }
                        }
                    }
                }

                // Elevated rounded card input
                val inputShape = RoundedCornerShape(16.dp)
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(inputShape)
                        .background(MaterialTheme.colorScheme.surface)
                        .border(
                            width = if (inputFocused) 1.1.dp else 0.8.dp,
                            color = if (inputFocused) gold.copy(alpha = 0.62f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.30f),
                            shape = inputShape,
                        )
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(modifier = Modifier.fillMaxWidth().heightIn(min = 132.dp)) {
                        if (message.isEmpty()) {
                            Text(
                                text = HeikaLocale.t("请尽量描述复现步骤、所在页面或期望的改进方式…"),
                                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.62f),
                                fontSize = 14.sp,
                                lineHeight = 21.sp,
                            )
                        }
                        BasicTextField(
                            value = message,
                            onValueChange = { message = it.take(3000) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 132.dp, max = 260.dp)
                                .onFocusChanged { inputFocused = it.isFocused },
                            textStyle = LocalTextStyle.current.copy(
                                color = MaterialTheme.colorScheme.onSurface,
                                fontSize = 14.sp,
                                lineHeight = 21.sp,
                            ),
                            cursorBrush = SolidColor(gold),
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                        )
                    }
                    HorizontalDivider(
                        thickness = 0.6.dp,
                        color = MaterialTheme.colorScheme.outline.copy(alpha = 0.20f),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = HeikaLocale.t("至少 10 个字符"),
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f),
                            fontSize = 11.sp,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            text = if (trimmedLength < 10) {
                                HeikaLocale.t("还差 ${10 - trimmedLength} 字")
                            } else {
                                "${message.length} / 3000"
                            },
                            color = if (trimmedLength < 10) MaterialTheme.colorScheme.onSurfaceVariant else gold,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                            style = LocalTextStyle.current.copy(fontFeatureSettings = "tnum"),
                        )
                    }
                }

                // Screenshot attachment picker
                val cardShape = RoundedCornerShape(16.dp)
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    val currentAttachment = attachment
                    if (currentAttachment == null) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(cardShape)
                                .background(MaterialTheme.colorScheme.surface)
                                .border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), cardShape)
                                .clickable(enabled = !pickingAttachment) {
                                    screenshotPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                                }
                                .padding(horizontal = 14.dp, vertical = 13.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(38.dp)
                                    .clip(RoundedCornerShape(11.dp))
                                    .background(gold.copy(alpha = 0.12f)),
                                contentAlignment = Alignment.Center,
                            ) {
                                if (pickingAttachment) {
                                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = gold)
                                } else {
                                    Icon(HeikaIcons.Image, contentDescription = null, tint = gold, modifier = Modifier.size(19.dp))
                                }
                            }
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    text = if (pickingAttachment) HeikaLocale.t("正在处理截图…") else HeikaLocale.t("添加截图（可选）"),
                                    color = MaterialTheme.colorScheme.onSurface,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                                Text(
                                    text = HeikaLocale.t("支持 JPG / PNG / WebP · 最大 5 MB"),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 11.sp,
                                )
                            }
                            Icon(HeikaIcons.Forward, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
                        }
                    } else {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(cardShape)
                                .background(MaterialTheme.colorScheme.surface)
                                .border(0.8.dp, gold.copy(alpha = 0.34f), cardShape)
                                .padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            AsyncImage(
                                model = currentAttachment.uri,
                                contentDescription = currentAttachment.name,
                                imageLoader = LocalHeikaImageLoader.current,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .size(58.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant),
                            )
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(
                                    text = currentAttachment.name,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = "${formatFeedbackSize(currentAttachment.bytes.size)} · ${currentAttachment.mime.substringAfter('/').uppercase(Locale.ROOT)}",
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 11.sp,
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.8f))
                                    .clickable {
                                        attachment = null
                                        attachmentError = null
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("移除截图"), tint = MaterialTheme.colorScheme.onSurface, modifier = Modifier.size(15.dp))
                            }
                        }
                    }
                    attachmentError?.let { err ->
                        Text(err, color = MaterialTheme.colorScheme.error, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 4.dp))
                    }
                }

                // Redacted diagnostics toggle card
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(cardShape)
                        .background(MaterialTheme.colorScheme.surface)
                        .border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), cardShape)
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(34.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(HeikaIcons.Shield, contentDescription = null, tint = if (includeDiagnostics) gold else MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(17.dp))
                        }
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = HeikaLocale.t("附带脱敏诊断信息"),
                                color = MaterialTheme.colorScheme.onSurface,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium,
                            )
                            Text(
                                text = HeikaLocale.t("不含账号 ID、密码或 Token"),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.sp,
                            )
                        }
                        Switch(
                            checked = includeDiagnostics,
                            onCheckedChange = { checked ->
                                diagnosticsUserTouched = true
                                includeDiagnostics = checked
                            },
                        )
                    }
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .clickable { diagnosticsExpanded = !diagnosticsExpanded }
                            .padding(vertical = 2.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(
                            text = if (diagnosticsExpanded) HeikaLocale.t("收起诊断内容") else HeikaLocale.t("预览诊断内容"),
                            color = gold,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Icon(
                            HeikaIcons.Forward,
                            contentDescription = null,
                            tint = gold,
                            modifier = Modifier
                                .size(12.dp)
                                .rotate(if (diagnosticsExpanded) -90f else 90f),
                        )
                    }
                    AnimatedVisibility(
                        visible = diagnosticsExpanded,
                        enter = expandVertically(tween(200)) + fadeIn(tween(200)),
                        exit = shrinkVertically(tween(160)) + fadeOut(tween(160)),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = if (dark) 0.45f else 0.7f))
                                .padding(horizontal = 11.dp, vertical = 9.dp),
                        ) {
                            Text(
                                text = diagnosticsText,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.sp,
                                lineHeight = 16.5.sp,
                                style = LocalTextStyle.current.copy(fontFeatureSettings = "tnum"),
                            )
                        }
                    }
                }

                state.error?.let { err ->
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(err, color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
                        if (err.contains("登录")) {
                            OutlinedButton(onClick = onLogin, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(12.dp)) {
                                Text(HeikaLocale.t("前往登录"))
                            }
                        }
                    }
                }
                Spacer(Modifier.height(4.dp))
            }

            // Bottom pinned CTA bar
            Surface(
                modifier = Modifier.fillMaxWidth(),
                color = MaterialTheme.colorScheme.background.copy(alpha = 0.96f),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .windowInsetsPadding(WindowInsets.navigationBars.union(WindowInsets.ime).only(WindowInsetsSides.Bottom)),
                ) {
                    HorizontalDivider(
                        thickness = 0.7.dp,
                        color = MaterialTheme.colorScheme.outline.copy(alpha = 0.22f),
                    )
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 18.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(7.dp),
                    ) {
                        Button(
                            onClick = {
                                val base = message.trim()
                                val finalMessage = if (includeDiagnostics) {
                                    val suffix = "\n\n--- 脱敏诊断 ---\n$diagnosticsText"
                                    val maxBase = (3000 - suffix.length).coerceAtLeast(10)
                                    (base.take(maxBase) + suffix).take(3000)
                                } else {
                                    base.take(3000)
                                }
                                viewModel.submitFeedback(
                                    category = category,
                                    message = finalMessage,
                                    attachmentBytes = attachment?.bytes,
                                    attachmentMime = attachment?.mime,
                                    attachmentName = attachment?.name,
                                )
                            },
                            enabled = canSubmit,
                            modifier = Modifier.fillMaxWidth().height(46.dp),
                            shape = RoundedCornerShape(14.dp),
                        ) {
                            if (state.sending) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(18.dp),
                                    strokeWidth = 2.dp,
                                    color = MaterialTheme.colorScheme.onPrimary,
                                )
                                Spacer(Modifier.width(8.dp))
                                Text(HeikaLocale.t("提交中…"), fontWeight = FontWeight.SemiBold)
                            } else {
                                Text(HeikaLocale.t("提交反馈"), fontWeight = FontWeight.SemiBold)
                            }
                        }
                        Text(
                            text = HeikaLocale.t("反馈将关联当前登录账号，仅用于产品改进与问题排查。"),
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f),
                            fontSize = 10.5.sp,
                        )
                    }
                }
            }
        }
    }
}

private data class MemberPlan(val id: String, val title: String, val quota: Int, val attachmentQuota: Int, val price: String, val details: List<String>, val note: String)
private val memberPlans = listOf(
    MemberPlan("free", "Free", 5, 20, HeikaLocale.t("免费"), listOf(HeikaLocale.t("每日基础翻卡额度 5 次"), HeikaLocale.t("每日附件额度 20 个"), HeikaLocale.t("基础内容浏览、收藏、评论与分享")), HeikaLocale.t("免费基础权益持续可用。")),
    MemberPlan("plus", "Plus", 9, 23, HeikaLocale.t("方案配置暂不可用"), listOf(HeikaLocale.t("每日基础翻卡额度 9 次"), HeikaLocale.t("每日附件额度 23 个"), HeikaLocale.t("保留现有浏览与社区功能"), HeikaLocale.t("自愿支持独立开发者")), HeikaLocale.t("购买须通过实际配置的爱发电商品获取激活码。")),
    MemberPlan("pro", "Pro", 13, 26, HeikaLocale.t("方案配置暂不可用"), listOf(HeikaLocale.t("每日基础翻卡额度 13 次"), HeikaLocale.t("每日附件额度 26 个"), HeikaLocale.t("保留现有浏览与社区功能"), HeikaLocale.t("支持黑卡持续维护")), HeikaLocale.t("购买须通过实际配置的爱发电商品获取激活码。")),
)

@Composable
fun MembershipScreen(onBack: () -> Unit, onLogin: () -> Unit, onAbout: () -> Unit = {}, onRedeem: () -> Unit = {}, viewModel: NativeActionViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val lifecycleOwner = LocalLifecycleOwner.current
    LaunchedEffect(Unit) { viewModel.loadMembership() }
    DisposableEffect(lifecycleOwner, viewModel) {
        var initialLoadObserved = lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                if (initialLoadObserved) viewModel.loadMembership() else initialLoadObserved = true
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    val actualTier = state.tier.lowercase().takeIf { it in setOf("free", "plus", "pro") } ?: "free"
    var previewTier by remember(actualTier) { mutableStateOf(actualTier) }
    var detailsExpanded by remember { mutableStateOf(false) }
    var supportInfoExpanded by remember { mutableStateOf(false) }
    var faqExpanded by remember { mutableStateOf(false) }
    val configuredPlans = remember(state.membershipData) {
        val rows = state.membershipData?.optJSONArray("plans")
        if (rows == null || rows.length() == 0) memberPlans else (0 until rows.length()).mapNotNull { index ->
            val row = rows.optJSONObject(index) ?: return@mapNotNull null
            val id = row.optString("tier")
            if (id !in setOf("free", "plus", "pro")) return@mapNotNull null
            val benefits = row.optJSONArray("benefits")
            val details = if (benefits == null) emptyList() else (0 until benefits.length()).mapNotNull { benefits.optString(it).takeIf(String::isNotBlank) }
            val cents = row.optInt("support_price_cents")
            val price = if (id == "free") "免费" else "¥${cents / 100}${if (cents % 100 == 0) "" else ".${(cents % 100).toString().padStart(2, '0')}"} / ${row.optInt("duration_days", 30)} 天"
            MemberPlan(id, row.optString("display_name", id.uppercase()), row.optInt("daily_flips", 5), row.optInt("daily_attachments", 20), price, details.ifEmpty { memberPlans.first { it.id == id }.details }, "会员预览不创建订单或直接修改账号等级。")
        }.ifEmpty { memberPlans }
    }
    val selected = configuredPlans.firstOrNull { it.id == previewTier } ?: configuredPlans.first { it.id == actualTier }
    val loginError = state.error?.takeIf { it.contains("登录") }
    val context = LocalContext.current
    val currentAllowance = state.membershipData?.optInt("dailyAllowance") ?: selected.quota
    val remainingAllowance = state.membershipData?.optInt("remaining") ?: currentAllowance
    val expiresAt = state.membershipData?.optString("expiresAt")?.takeIf { it.isNotBlank() && it != "null" }
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        val memberDark = com.heika.nativeapp.ui.LocalHeikaDark.current
        val memberBlue = if (memberDark) com.heika.nativeapp.ui.HeikaAppleGlass.DarkBlue else com.heika.nativeapp.ui.HeikaAppleGlass.LightBlue
        Row(
            Modifier.fillMaxWidth().height(54.dp).padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            com.heika.nativeapp.ui.HeikaLiquidGlassIconButton(onClick = onBack, hazeState = null, size = 38.dp) {
                Icon(HeikaIcons.Back, contentDescription = HeikaLocale.t("返回"), tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(19.dp))
            }
            Text(HeikaLocale.t("会员与支持"), color = MaterialTheme.colorScheme.onBackground, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
        }
        if (loginError != null) {
            Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                Text(HeikaLocale.t("登录后查看当前会员权益"), color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(12.dp)); Button(onClick = onLogin) { Text(HeikaLocale.t("登录")) }
            }
        } else LazyColumn(contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
            item {
                com.heika.nativeapp.ui.HeikaLiquidGlassBox(
                    hazeState = null,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(18.dp),
                    contentPadding = PaddingValues(16.dp),
                    shadowElevation = 6.dp,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) { Text(HeikaLocale.t("当前会员状态"), color = memberBlue, fontSize = 10.sp, fontWeight = FontWeight.Medium); Text(if (state.membershipLoaded) actualTier.uppercase() else HeikaLocale.t("等级暂不可用"), color = MaterialTheme.colorScheme.onSurface, fontSize = 16.sp, fontWeight = FontWeight.SemiBold) }
                            com.heika.nativeapp.ui.HeikaLiquidGlassBox(
                                hazeState = null,
                                shape = CircleShape,
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                shadowElevation = 3.dp,
                            ) {
                                Text(if (state.membershipLoaded) actualTier.uppercase() else "HEIKA", color = memberBlue, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                        Text(HeikaLocale.t("探索未知，发现更多。"), color = MaterialTheme.colorScheme.onSurface, fontSize = 18.sp, fontWeight = FontWeight.Medium)
                        if (state.loading) LinearProgressIndicator(Modifier.fillMaxWidth())
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            MemberMetric(HeikaLocale.t("每日翻卡额度"), if (state.membershipLoaded) "${currentAllowance} 次 / 日" else "暂不可用", Modifier.weight(1f))
                            MemberMetric(HeikaLocale.t("今日剩余"), if (state.membershipLoaded) "$remainingAllowance 次" else "暂不可用", Modifier.weight(1f))
                        }
                        MemberMetric(HeikaLocale.t("每日附件额度"), if (state.membershipLoaded) "${state.membershipData?.optInt("dailyAttachmentAllowance", 20) ?: 20} 个 / 日" else "暂不可用")
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            MemberMetric(HeikaLocale.t("经验值"), if (state.membershipLoaded) "${state.experience} EXP" else "暂不可用", Modifier.weight(1f))
                            if (actualTier != "free") MemberMetric(HeikaLocale.t("会员到期"), expiresAt?.take(10) ?: HeikaLocale.t("长期有效"), Modifier.weight(1f))
                        }
                        state.error?.takeUnless { it.contains("登录") }?.let { Text(HeikaLocale.t("会员数据暂不可用，当前展示缓存等级。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp) }
                    }
                }
            }
            item { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(HeikaLocale.t("探索会员方案"), color = MaterialTheme.colorScheme.onSurface, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    configuredPlans.forEach { plan ->
                        val active = previewTier == plan.id
                        Column(Modifier.width(112.dp).heightIn(min = 102.dp).clip(RoundedCornerShape(14.dp))
                            .background(if (active) MaterialTheme.colorScheme.primary.copy(alpha = .10f) else MaterialTheme.colorScheme.surface)
                            .border(if (active) 1.dp else .5.dp, if (active) MaterialTheme.colorScheme.primary.copy(alpha = .65f) else MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(14.dp))
                            .clickable {
                                if (previewTier != plan.id) {
                                    previewTier = plan.id
                                    HeikaNoticeBus.showSelection(HeikaLocale.t("正在预览 ${plan.title} 权益；不会修改账号等级"))
                                }
                            }.padding(11.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) { Text(plan.title, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.SemiBold); if (active) Icon(HeikaIcons.Check, contentDescription = HeikaLocale.t("已选择${plan.title}预览"), tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(15.dp)) }
                            if (plan.id == actualTier) Text(HeikaLocale.t("当前账号"), color = MaterialTheme.colorScheme.primary, fontSize = 9.sp)
                            Text(HeikaLocale.t("${plan.quota} 次 / 日"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                            Text(HeikaLocale.t("${plan.attachmentQuota} 附件 / 日"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
                            Text(plan.price, color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                        }
                    }
                }
            } }
            item {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surface).padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) { Text(HeikaLocale.t("${selected.title} 权益"), Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface, fontSize = 16.sp, fontWeight = FontWeight.SemiBold); Text(HeikaLocale.t("${selected.quota} 次翻卡 · ${selected.attachmentQuota} 个附件 / 日"), color = MaterialTheme.colorScheme.primary, fontSize = 11.sp) }
                    AnimatedContent(targetState = selected, transitionSpec = { fadeIn(tween(210)) togetherWith fadeOut(tween(170)) }, label = "membership-benefit-preview") { plan ->
                        Column(Modifier.animateContentSize(), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                            plan.details.take(if (detailsExpanded) plan.details.size else 2).forEach { Text("•  $it", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp) }
                            AnimatedVisibility(detailsExpanded, enter = fadeIn(tween(150)) + expandVertically(tween(170)), exit = fadeOut(tween(120)) + shrinkVertically(tween(130))) { Text(HeikaLocale.t("幸运奖励单独计算，不包含在每日基础额度中。实际体验还受当前账号权限及服务端规则约束。${plan.note}"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp) }
                        }
                    }
                    TextButton(onClick = { detailsExpanded = !detailsExpanded }) { Text(if (detailsExpanded) HeikaLocale.t("收起权益详情") else HeikaLocale.t("查看权益详情")) }
                }
            }
            item { Text(HeikaLocale.t("会员方案仅供预览，暂未开放在线订阅。切换档位不会创建订单、发起支付或更改账号等级。爱发电商品配置完成后，按商品说明领取激活码。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp) }
            item {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surface).padding(14.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    Text(HeikaLocale.t("一个人的开发，也需要大家的支持"), color = MaterialTheme.colorScheme.onSurface, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Text(HeikaLocale.t("黑卡 HEIKA 由个人独立开发与维护，服务运行在腾讯云 CloudBase。部分地区访问可能较慢；存储、网络与持续维护也需要投入。作为一名还在读高三的开发者，我希望将更多时间用于改善体验和建设内容。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
                    Text(HeikaLocale.t("支持完全自愿，免费功能会持续保留。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                    Button(onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://afdian.com/a/heikaka"))) }.onFailure { HeikaNoticeBus.show("无法打开爱发电，请稍后重试", HeikaNoticeKind.ERROR) } }, modifier = Modifier.fillMaxWidth()) { Text("前往爱发电支持  ↗") }
                    TextButton(onClick = onRedeem) { Text(HeikaLocale.t("已经获得卡密？兑换会员")) }
                    Row(Modifier.fillMaxWidth().clickable { supportInfoExpanded = !supportInfoExpanded }, verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(HeikaLocale.t("你的支持将用于哪里？"), color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            Text(HeikaLocale.t("服务器、数据库、内容服务与体验优化"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                        }
                        Icon(HeikaIcons.Forward, contentDescription = if (supportInfoExpanded) HeikaLocale.t("收起支持用途") else HeikaLocale.t("查看支持用途"), tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(16.dp).rotate(if (supportInfoExpanded) 270f else 90f))
                    }
                    AnimatedVisibility(supportInfoExpanded, enter = fadeIn(tween(220)) + expandVertically(tween(220)), exit = fadeOut(tween(180)) + shrinkVertically(tween(180))) {
                        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            listOf(HeikaLocale.t("应用部署与服务器维护"), HeikaLocale.t("数据库、存储与网络资源"), HeikaLocale.t("内容及图片服务"), HeikaLocale.t("应用功能优化与国内访问体验改善")).forEach { item ->
                                Text("•  $item", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp)
                            }
                        }
                    }
                    TextButton(onClick = onAbout) { Text(HeikaLocale.t("了解开发者故事  ›")) }
                }
            }
            item {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surface).padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable { faqExpanded = !faqExpanded }) { Text(HeikaLocale.t("会员与额度规则"), Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium); Text(if (faqExpanded) HeikaLocale.t("收起") else HeikaLocale.t("常见问题 · 查看"), color = MaterialTheme.colorScheme.primary, fontSize = 11.sp) }
                    AnimatedVisibility(faqExpanded) { Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                        Text(HeikaLocale.t("每日基础额度按 Free 5 次、Plus 9 次、Pro 13 次计算；额外幸运奖励独立计入。EXP 与成长任务按服务端记录为准。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
                        Text(HeikaLocale.t("爱发电通过项目商品配置发放激活码；在线订单自动同步尚未接入。兑换前会先验证卡密、等级和有效期。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
                    } }
                }
            }
        }
    }
}

@Composable
fun MembershipRedeemScreen(onBack: () -> Unit, onLogin: () -> Unit, viewModel: NativeActionViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var code by remember { mutableStateOf("") }
    val preview = state.redeemPreview
    val result = state.redeemResult
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        BackHeader(HeikaLocale.t("兑换会员"), onBack)
        Column(Modifier.fillMaxWidth().weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surface).padding(18.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(9.dp)) {
                Icon(HeikaIcons.Tag, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(28.dp))
                Text(if (result != null) HeikaLocale.t("探索权益已激活") else HeikaLocale.t("激活你的探索权益"), color = MaterialTheme.colorScheme.onSurface, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                Text(HeikaLocale.t("输入通过爱发电获得的会员激活码。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
            }
            if (result == null) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(value = code, onValueChange = { code = it.uppercase().filter { ch -> ch in 'A'..'Z' || ch in '0'..'9' || ch == '-' }.take(40); viewModel.clearMembershipRedemption() }, modifier = Modifier.weight(1f), label = { Text(HeikaLocale.t("会员激活码")) }, placeholder = { Text("HEIKA-XXXX-XXXX-XXXX") }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, keyboardType = KeyboardType.Ascii, autoCorrect = false))
                    TextButton(onClick = {
                        val clipboard = context.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as? ClipboardManager
                        val pasted = clipboard?.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(context)?.toString().orEmpty()
                        if (pasted.isNotBlank()) { code = pasted.uppercase().filter { it in 'A'..'Z' || it in '0'..'9' || it == '-' }.take(40); viewModel.clearMembershipRedemption() }
                    }) { Text(HeikaLocale.t("粘贴")) }
                }
                state.error?.let { Text(it, color = MaterialTheme.colorScheme.error, fontSize = 12.sp) }
                if (state.error?.contains("登录") == true) Button(onClick = onLogin, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("登录后继续兑换")) }
                if (preview == null) Button(onClick = { viewModel.previewMembershipCode(code) }, enabled = !state.sending && code.isNotBlank(), modifier = Modifier.fillMaxWidth()) { Text(if (state.sending) HeikaLocale.t("正在验证…") else HeikaLocale.t("验证激活码")) }
                else Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(13.dp)).border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(13.dp)).background(MaterialTheme.colorScheme.surface).padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("${preview.optString("tier").uppercase()} · ${preview.optInt("durationDays")} 天", color = MaterialTheme.colorScheme.onSurface, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    Text("预计生效：${preview.optString("effectiveFrom").take(10)}\n预计到期：${preview.optString("expiresAt").take(10)}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
                    Text(HeikaLocale.t("确认后将为当前账号兑换，不能撤回。会员状态与翻卡额度由服务端更新。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 17.sp)
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { viewModel.clearMembershipRedemption() }, enabled = !state.sending, modifier = Modifier.weight(1f)) { Text(HeikaLocale.t("取消")) }
                        Button(onClick = { viewModel.confirmMembershipCode(code) }, enabled = !state.sending, modifier = Modifier.weight(1f)) { Text(if (state.sending) HeikaLocale.t("正在兑换…") else HeikaLocale.t("确认兑换")) }
                    }
                }
            } else {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(13.dp)).background(MaterialTheme.colorScheme.surface).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("${result.optString("tier").uppercase()} 权益已激活", color = MaterialTheme.colorScheme.primary, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Text("账号当前等级：${result.optString("membershipTier").uppercase()}\n有效至：${result.optString("expiresAt").take(10)}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
                    Button(onClick = { code = ""; viewModel.clearMembershipRedemption(); onBack() }, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("完成")) }
                }
            }
            TextButton(onClick = { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://afdian.com/a/heikaka"))) }.onFailure { HeikaNoticeBus.show("无法打开爱发电，请稍后重试", HeikaNoticeKind.ERROR) } }, modifier = Modifier.align(Alignment.CenterHorizontally)) { Text("还没有激活码？前往爱发电") }
        }
    }
}

@Composable private fun MemberMetric(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier.clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.background.copy(alpha = .55f)).padding(horizontal = 10.dp, vertical = 8.dp)) {
        Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
        Text(value, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable private fun MemberTierBadge(label: String) {
    Text(label, Modifier.clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = .12f)).padding(horizontal = 11.dp, vertical = 7.dp), color = MaterialTheme.colorScheme.primary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
}
