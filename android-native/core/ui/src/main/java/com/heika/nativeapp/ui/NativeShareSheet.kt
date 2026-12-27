package com.heika.nativeapp.ui

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.text.TextStyle
import androidx.compose.foundation.shape.CircleShape
import com.heika.nativeapp.feature.detail.ShareContact
import com.heika.nativeapp.feature.detail.ShareUiState
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.heika.nativeapp.core.ui.R
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.feature.detail.ShareTargetResult
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.chrisbanes.haze.HazeState
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import javax.inject.Inject

/**
 * 原生分享面板。
 *
 * 2026-11-25 实心化：此前底板是 Solid Glass（半透明 + 模糊），正文和封面图会直接
 * 透过面板，标题根本读不清。现在面板本身完全不透明，模糊只作为面板关闭后的
 * 背景过渡保留（由调用方的遮罩承担），面板内部不再有透光。
 *
 * 结构固定为：拖动指示器 → 标题与关闭 → 作品预览 → 分享渠道 → 系统分享/复制。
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
    val context = LocalContext.current
    val palette = heikaReadingPalette()
    var tab by remember { mutableStateOf(0) }
    var query by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf(setOf<String>()) }
    LaunchedEffect(Unit) { onLoadContacts(null) }
    LaunchedEffect(query) {
        kotlinx.coroutines.delay(260)
        onLoadContacts(query.takeIf { it.isNotBlank() })
    }
    val url = if (post.channel == "ai") {
        "https://heika.cloud/?aiPost=${post.id}&cloudId=${Uri.encode(post.cloudId)}"
    } else {
        "https://heika.cloud/?post=${post.id}"
    }
    val cleanTitle = post.title.trim().trimEnd('。', '！', '？', '!', '?', '，', ',')
    val source = (post.aiSummary ?: post.body).replace(Regex("[#>*_`\\[\\]()]"), " ").replace(Regex("\\s+"), " ").trim()
    val firstSentence = source.split('。', '！', '？', '；', '\n').firstOrNull { it.isNotBlank() }?.trim().orEmpty()
    val blurb = when {
        firstSentence.isEmpty() -> "${post.title.take(18)}，值得花两分钟读完"
        firstSentence.length <= 18 -> firstSentence.trimEnd('｜', '|', '，', ',', '、', ' ')
        else -> firstSentence.take(18).trimEnd('｜', '|', '，', ',', '、', ' ')
    }
    val text = "$cleanTitle\n$blurb\n$url"

    fun copyText(platform: String, message: String) {
        val manager = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        manager.setPrimaryClip(ClipData.newPlainText("HEIKA 分享文案", text))
        onRecord(platform)
        HeikaNoticeBus.show(message)
    }

    fun sendTo(platform: String, packageName: String) {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, "《$cleanTitle》")
            putExtra(Intent.EXTRA_TEXT, text)
            setPackage(packageName)
        }
        try {
            context.startActivity(intent)
            onRecord(platform)
            onDismiss()
        } catch (_: ActivityNotFoundException) {
            copyText(platform, "未安装对应应用，分享文案已复制")
        } catch (_: SecurityException) {
            copyText(platform, "系统限制了直接分享，文案已复制")
        }
    }

    fun systemShare() {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, "《$cleanTitle》")
            putExtra(Intent.EXTRA_TEXT, text)
        }
        runCatching { context.startActivity(Intent.createChooser(intent, "分享到")) }
            .onSuccess { onRecord("system"); onDismiss() }
            .onFailure { copyText("system", "系统分享不可用，文案已复制") }
    }

    val items = listOf(
        ShareItem("wechat", "微信", Color(0xFF07C160), R.drawable.ic_brand_wechat) { sendTo("wechat", "com.tencent.mm") },
        ShareItem("moments", "朋友圈", Color(0xFF12B45A), R.drawable.ic_brand_moments) { copyText("moments", "文案已复制，去朋友圈粘贴发布") },
        ShareItem("telegram", "Telegram", Color(0xFF229ED9), R.drawable.ic_brand_telegram) { sendTo("telegram", "org.telegram.messenger") },
        ShareItem("x", "X", Color(0xFF14171A), R.drawable.ic_brand_x) { sendTo("x", "com.twitter.android") },
        ShareItem("qq", "QQ", Color(0xFF12B7F5), R.drawable.ic_brand_qq) { sendTo("qq", "com.tencent.mobileqq") },
    )

    HeikaBottomSheetHost(
        visible = true,
        onDismiss = onDismiss,
        scrimAlpha = 0.42f,
    ) { requestDismiss ->
        HeikaLiquidGlassBox(
            hazeState = hazeState,
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 10.dp, vertical = 10.dp)
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {},
            tier = LiquidGlassTier.Navigation,
            shape = RoundedCornerShape(22.dp),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp),
            glassColor = palette.panel,
            tintAlpha = 0.86f,
            blurRadius = 22.dp,
            refractionHeight = 8.dp,
            refractionAmount = 10.dp,
            vibrancy = 1.08f,
            borderColor = palette.line,
            shadowElevation = 12.dp,
        ) {
          Column(
            Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                Box(Modifier.width(38.dp).height(4.dp).clip(RoundedCornerShape(999.dp)).background(palette.line))
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("分享作品", color = palette.title, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Text("选择一个去处，文案与链接会一起带过去。", color = palette.muted, fontSize = 11.sp)
                }
                Box(
                    Modifier.size(32.dp).clip(RoundedCornerShape(50))
                        .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = requestDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.Close, contentDescription = "关闭分享面板", tint = palette.muted, modifier = Modifier.size(17.dp))
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("发给黑卡好友", "分享到站外").forEachIndexed { index, label ->
                    Box(
                        Modifier.weight(1f).height(32.dp).clip(RoundedCornerShape(999.dp))
                            .background(if (tab == index) palette.field else Color.Transparent)
                            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { tab = index },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(label, color = if (tab == index) palette.title else palette.muted, fontSize = 12.sp, fontWeight = if (tab == index) FontWeight.SemiBold else FontWeight.Normal)
                    }
                }
            }
            // 作品预览：有封面才显示缩略图，没有就只用文字块，不留空白框。
            Row(
                Modifier.fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(palette.field)
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val thumb = post.thumbnail ?: post.images.firstOrNull()
                if (!thumb.isNullOrBlank()) {
                    AsyncImage(
                        model = thumb,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.size(46.dp, 58.dp).clip(RoundedCornerShape(8.dp)),
                    )
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(post.title, color = palette.title, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis, lineHeight = 18.sp)
                    Text(post.author.ifBlank { "黑卡创作者" }, color = palette.muted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("黑卡 HEIKA · 内容社区", color = palette.accent, fontSize = 10.sp)
                }
            }
            if (tab == 1) {
            val posterExcerpt = source.take(260).ifBlank { blurb }
            SharePosterBlock(
                input = SharePosterInput(
                    title = cleanTitle,
                    blurb = blurb,
                    url = url,
                    author = post.author,
                    source = "黑卡 HEIKA",
                    coverUrl = post.thumbnail ?: post.images.firstOrNull(),
                    excerpt = posterExcerpt,
                    tag = post.tag,
                    date = post.date,
                ),
                palette = palette,
                onRecord = onRecord,
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                items.forEach { item ->
                    Column(
                        Modifier
                            .weight(1f)
                            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = item.onClick),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box(
                            Modifier.size(46.dp).background(item.color, RoundedCornerShape(14.dp)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Image(
                                painter = painterResource(item.icon),
                                contentDescription = null,
                                modifier = Modifier.size(22.dp),
                                colorFilter = ColorFilter.tint(Color.White),
                            )
                        }
                        Text(item.label, color = palette.secondary, fontSize = 10.sp, maxLines = 1)
                    }
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ShareSecondaryButton("系统分享", palette, Modifier.weight(1f)) { systemShare() }
                ShareSecondaryButton("复制文案与链接", palette, Modifier.weight(1f)) { copyText("copy", "分享文案已复制") }
            }
            } else {
                // 站内发送：搜索、最近联系人、多选、留言与逐项结果。
                // 整块可滚动，避免小屏上联系人一多就把标题和发送按钮顶出屏幕。
                Column(
                    Modifier.fillMaxWidth().heightIn(max = 400.dp).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                BasicTextField(
                    value = query,
                    onValueChange = { query = it.take(30) },
                    singleLine = true,
                    textStyle = TextStyle(color = palette.title, fontSize = 13.sp),
                    modifier = Modifier.fillMaxWidth()
                        .background(palette.field, RoundedCornerShape(12.dp))
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    decorationBox = { inner ->
                        if (query.isBlank()) Text("搜索昵称，或从最近会话选择", color = palette.muted, fontSize = 13.sp)
                        inner()
                    },
                )
                if (shareState.loading) {
                    Text("正在加载联系人…", color = palette.muted, fontSize = 11.sp)
                }
                if (!shareState.loading && shareState.contacts.isEmpty()) {
                    Text("还没有可发送的联系人，先去私信里聊两句", color = palette.muted, fontSize = 12.sp, modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp))
                }
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    shareState.contacts.forEach { contact ->
                        val checked = selected.contains(contact.id)
                        Row(
                            Modifier.fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (checked) palette.field else Color.Transparent)
                                .clickable(enabled = contact.canMessage) {
                                    selected = if (checked) selected - contact.id else selected + contact.id
                                }
                                .padding(horizontal = 8.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(9.dp),
                        ) {
                            Box(Modifier.size(30.dp).clip(CircleShape).background(palette.line), contentAlignment = Alignment.Center) {
                                if (!contact.avatar.isNullOrBlank()) {
                                    AsyncImage(model = contact.avatar, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                                } else {
                                    Text(contact.nickname.take(1), color = palette.title, fontSize = 12.sp)
                                }
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                Text(contact.nickname + if (contact.verified) " · 官方认证" else "", color = palette.title, fontSize = 12.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(
                                    if (!contact.canMessage) "对方暂不接受私信" else if (contact.conversationId != null) "最近聊过" else "可发送",
                                    color = palette.muted, fontSize = 10.sp,
                                )
                            }
                            if (checked) Text("✓", color = palette.accent, fontSize = 13.sp)
                        }
                    }
                }
                BasicTextField(
                    value = note,
                    onValueChange = { note = it.take(200) },
                    textStyle = TextStyle(color = palette.title, fontSize = 12.5.sp),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp)
                        .background(palette.field, RoundedCornerShape(12.dp))
                        .padding(horizontal = 10.dp, vertical = 9.dp),
                    decorationBox = { inner ->
                        if (note.isBlank()) Text("附一句留言（可选）", color = palette.muted, fontSize = 12.5.sp)
                        inner()
                    },
                )
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("已选 ${selected.size} 人", color = palette.muted, fontSize = 11.sp, modifier = Modifier.weight(1f))
                    Box(
                        Modifier.clip(RoundedCornerShape(999.dp))
                            .background(if (selected.isEmpty() || shareState.sending) palette.line else palette.accent)
                            .clickable(enabled = selected.isNotEmpty() && !shareState.sending) { onSendShare(selected.toList(), note) }
                            .padding(horizontal = 18.dp, vertical = 10.dp),
                    ) {
                        Text(if (shareState.sending) "发送中…" else "发送", color = if (selected.isEmpty()) palette.muted else Color(0xFF17140C), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                if (shareState.results.isNotEmpty()) {
                    Column(Modifier.fillMaxWidth().heightIn(max = 140.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        shareState.results.forEach { result ->
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(if (result.ok) "✓ 已送达" else "✕ ${result.error ?: "发送失败"}", color = if (result.ok) palette.secondary else Color(0xFFE0685F), fontSize = 11.sp)
                            }
                        }
                    }
                }
                if (!shareState.notice.isNullOrBlank()) {
                    Text(shareState.notice, color = palette.secondary, fontSize = 11.sp)
                }
                }
            }
          }
        }
    }
}

private data class ShareItem(
    val id: String,
    val label: String,
    val color: Color,
    val icon: Int,
    val onClick: () -> Unit,
)

@Composable
private fun SharePosterBlock(
    input: SharePosterInput,
    palette: HeikaReadingPalette,
    onRecord: (String) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var template by remember { mutableStateOf(SharePosterTemplate.Showcase) }
    var exporting by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var progress by remember { mutableStateOf<SharePosterProgress?>(null) }
    var posterFile by remember { mutableStateOf<File?>(null) }

    suspend fun saveToGallery(file: File): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            val resolver = context.contentResolver
            val name = "HEIKA_${template.name.lowercase()}_${System.currentTimeMillis()}.png"
            val values = android.content.ContentValues().apply {
                put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, name)
                put(android.provider.MediaStore.Images.Media.MIME_TYPE, "image/png")
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                    put(android.provider.MediaStore.Images.Media.RELATIVE_PATH, android.os.Environment.DIRECTORY_PICTURES + "/HEIKA")
                    put(android.provider.MediaStore.Images.Media.IS_PENDING, 1)
                }
            }
            val uri = resolver.insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return@withContext false
            resolver.openOutputStream(uri)?.use { out ->
                file.inputStream().use { inputStream -> inputStream.copyTo(out) }
            } ?: return@withContext false
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                values.clear()
                values.put(android.provider.MediaStore.Images.Media.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            }
            true
        }.getOrDefault(false)
    }

    fun performSave(file: File) {
        if (saving) return
        saving = true
        scope.launch {
            val ok = saveToGallery(file)
            saving = false
            if (ok) {
                onRecord("poster-save")
                HeikaNoticeBus.show("已保存到相册（Pictures/HEIKA）", HeikaNoticeKind.SUCCESS)
            } else {
                HeikaNoticeBus.show("保存相册失败，请尝试直接分享", HeikaNoticeKind.ERROR)
            }
        }
    }

    val legacyPermissionLauncher = androidx.activity.compose.rememberLauncherForActivityResult(
        contract = androidx.activity.result.contract.ActivityResultContracts.RequestPermission(),
    ) { granted ->
        val file = posterFile
        if (granted && file != null) performSave(file)
        else if (!granted) HeikaNoticeBus.show("需要存储权限才能保存到相册，或直接点击分享")
    }

    fun requestSaveToGallery(file: File) {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
            performSave(file)
        } else {
            val granted = androidx.core.content.ContextCompat.checkSelfPermission(
                context,
                android.Manifest.permission.WRITE_EXTERNAL_STORAGE,
            ) == android.content.pm.PackageManager.PERMISSION_GRANTED
            if (granted) performSave(file)
            else legacyPermissionLauncher.launch(android.Manifest.permission.WRITE_EXTERNAL_STORAGE)
        }
    }

    fun sharePoster(file: File) {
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
            HeikaNoticeBus.show("海报已生成，但系统分享不可用")
        }
    }

    fun generatePreview() {
        if (exporting) return
        exporting = true
        progress = SharePosterProgress(4, "准备生成")
        scope.launch {
            try {
                // 仅写入应用私有缓存生成预览，无需权限，也不自动弹出系统分享或写入相册。
                val file = SharePosterRenderer.render(context, input, template, onProgress = { next ->
                    withContext(Dispatchers.Main) { progress = next }
                })
                posterFile = file
            } catch (_: Exception) {
                HeikaNoticeBus.show("海报生成失败，请尝试复制链接")
            } finally {
                exporting = false
                progress = null
            }
        }
    }

    Column(
        Modifier.fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(palette.field)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf(SharePosterTemplate.Showcase, SharePosterTemplate.Compact, SharePosterTemplate.Fusion).forEach { item ->
                val active = template == item
                Box(
                    Modifier.height(30.dp).clip(RoundedCornerShape(999.dp))
                        .background(if (active) palette.title else palette.line.copy(alpha = .32f))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            enabled = !exporting,
                        ) {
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
                        maxLines = 1,
                    )
                }
            }
        }
        Box(
            Modifier.fillMaxWidth().height(38.dp).clip(RoundedCornerShape(11.dp))
                .background(palette.panel)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    enabled = !exporting,
                ) { generatePreview() },
            contentAlignment = Alignment.Center,
        ) {
            Text(
                if (exporting) "正在生成 ${progress?.percent ?: 0}%"
                else if (posterFile != null) "重新生成海报"
                else "生成高清海报",
                color = palette.title,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
            )
        }
        if (exporting && progress != null) {
            val percent = progress?.percent ?: 0
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(progress?.label.orEmpty(), color = palette.muted, fontSize = 10.sp)
                    Text("$percent%", color = palette.muted, fontSize = 10.sp)
                }
                Box(Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(999.dp)).background(palette.line)) {
                    Box(
                        Modifier.fillMaxWidth(percent / 100f).height(4.dp)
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
                contentDescription = "分享海报预览",
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxWidth().heightIn(max = 220.dp).clip(RoundedCornerShape(8.dp)),
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    Modifier.weight(1f).height(36.dp).clip(RoundedCornerShape(10.dp))
                        .background(palette.title)
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            enabled = !saving,
                        ) { requestSaveToGallery(readyFile) },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(if (saving) "正在保存…" else "保存到相册", color = palette.panel, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                }
                Box(
                    Modifier.weight(1f).height(36.dp).clip(RoundedCornerShape(10.dp))
                        .background(palette.panel)
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                        ) { sharePoster(readyFile) },
                    contentAlignment = Alignment.Center,
                ) {
                    Text("分享海报", color = palette.title, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                }
            }
            Text("预览仅存于临时缓存；点击「保存到相册」才会写入设备（Android 10+ 免权限）。", color = palette.muted, fontSize = 10.sp)
        }
    }
}

@Composable
private fun ShareSecondaryButton(
    label: String,
    palette: HeikaReadingPalette,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Box(
        modifier
            .background(palette.field, RoundedCornerShape(12.dp))
            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = onClick)
            .padding(vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = palette.title, fontSize = 12.sp)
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

@HiltViewModel
class NativeShareViewModel @Inject constructor(
    private val repository: HeikaRepository,
) : ViewModel() {
    private val _shareState = MutableStateFlow(ShareUiState())
    val shareState: StateFlow<ShareUiState> = _shareState.asStateFlow()
    private var idempotencyKey = java.util.UUID.randomUUID().toString()

    fun reset() {
        idempotencyKey = java.util.UUID.randomUUID().toString()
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
                                        avatar = row.optString("avatar_url").takeIf(String::isNotBlank),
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
                    _shareState.update { it.copy(loading = false, notice = error.message ?: "联系人加载失败") }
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
                            repository.sendMessage(convId, messageText, java.util.UUID.randomUUID().toString())
                        } else {
                            repository.sendMessageRequest(peerId, messageText)
                        }
                    }.fold(
                        onSuccess = { ShareTargetResult(peerId = peerId, ok = true, error = null) },
                        onFailure = { err -> ShareTargetResult(peerId = peerId, ok = false, error = err.message ?: "发送失败") },
                    )
                }
                val succeeded = results.count { it.ok }
                if (succeeded == results.size && results.isNotEmpty()) {
                    HeikaNoticeBus.show("已发送给 $succeeded 位联系人", HeikaNoticeKind.SUCCESS)
                    _shareState.update { it.copy(sending = false, results = emptyList(), notice = "ALL_SENT") }
                } else {
                    val failedOnly = results.filter { !it.ok }
                    HeikaNoticeBus.show("成功 $succeeded 位，失败 ${failedOnly.size} 位", HeikaNoticeKind.ERROR)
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
                        HeikaNoticeBus.show("已发送给 $succeeded 位联系人", HeikaNoticeKind.SUCCESS)
                        _shareState.update { it.copy(sending = false, results = emptyList(), notice = "ALL_SENT") }
                    } else {
                        val failedOnly = results.filter { !it.ok }
                        val msg = "成功 $succeeded 位，失败 ${failedOnly.size} 位"
                        HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
                        _shareState.update { it.copy(sending = false, results = failedOnly, notice = null) }
                    }
                }
                .onFailure { error ->
                    HeikaNoticeBus.show(error.message ?: "发送失败", HeikaNoticeKind.ERROR)
                    _shareState.update { it.copy(sending = false, notice = null) }
                }
        }
    }
}

@Composable
fun NativeEntityShareSheet(
    payload: HeikaSharePayload,
    onDismiss: () -> Unit,
    viewModel: NativeShareViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val palette = heikaReadingPalette()
    val shareState by viewModel.shareState.collectAsState()
    var tab by remember { mutableStateOf(0) }
    var query by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf(setOf<String>()) }

    LaunchedEffect(payload.resourceId, payload.resourceType) {
        viewModel.reset()
        viewModel.loadContacts(null)
    }
    LaunchedEffect(shareState.notice) {
        if (shareState.notice == "ALL_SENT") {
            selected = emptySet()
            note = ""
            onDismiss()
        }
    }
    LaunchedEffect(query) {
        kotlinx.coroutines.delay(260)
        viewModel.loadContacts(query.takeIf { it.isNotBlank() })
    }

    fun copyText(message: String) {
        val manager = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        manager.setPrimaryClip(ClipData.newPlainText("HEIKA 分享文案", payload.shareText))
        HeikaNoticeBus.show(message)
    }

    fun sendTo(packageName: String) {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, payload.title)
            putExtra(Intent.EXTRA_TEXT, payload.shareText)
            setPackage(packageName)
        }
        try {
            context.startActivity(intent)
            onDismiss()
        } catch (_: ActivityNotFoundException) {
            copyText("未安装对应应用，分享文案已复制")
        } catch (_: SecurityException) {
            copyText("系统限制了直接分享，文案已复制")
        }
    }

    fun systemShare() {
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, payload.title)
            putExtra(Intent.EXTRA_TEXT, payload.shareText)
        }
        runCatching { context.startActivity(Intent.createChooser(intent, "分享到")) }
            .onSuccess { onDismiss() }
            .onFailure { copyText("系统分享不可用，文案已复制") }
    }

    val items = listOf(
        ShareItem("wechat", "微信", Color(0xFF07C160), R.drawable.ic_brand_wechat) { sendTo("com.tencent.mm") },
        ShareItem("moments", "朋友圈", Color(0xFF12B45A), R.drawable.ic_brand_moments) { copyText("文案已复制，去朋友圈粘贴发布") },
        ShareItem("telegram", "Telegram", Color(0xFF229ED9), R.drawable.ic_brand_telegram) { sendTo("org.telegram.messenger") },
        ShareItem("x", "X", Color(0xFF14171A), R.drawable.ic_brand_x) { sendTo("com.twitter.android") },
        ShareItem("qq", "QQ", Color(0xFF12B7F5), R.drawable.ic_brand_qq) { sendTo("com.tencent.mobileqq") },
    )

    HeikaBottomSheetHost(
        visible = true,
        onDismiss = onDismiss,
        scrimAlpha = 0.45f,
    ) { requestDismiss ->
        Column(
            Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 10.dp, vertical = 10.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panel)
                .border(.8.dp, palette.line, RoundedCornerShape(22.dp))
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {}
                .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                Box(Modifier.width(38.dp).height(4.dp).clip(RoundedCornerShape(999.dp)).background(palette.line))
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(payload.sheetTitle, color = palette.title, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Text("可直接发送到黑卡私聊，或分享到站外。", color = palette.muted, fontSize = 11.sp)
                }
                Box(
                    Modifier.size(32.dp).clip(RoundedCornerShape(50))
                        .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = requestDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.Close, contentDescription = "关闭分享面板", tint = palette.muted, modifier = Modifier.size(17.dp))
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("发给黑卡好友", "分享到站外").forEachIndexed { index, label ->
                    Box(
                        Modifier.weight(1f).height(32.dp).clip(RoundedCornerShape(999.dp))
                            .background(if (tab == index) palette.field else Color.Transparent)
                            .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { tab = index },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(label, color = if (tab == index) palette.title else palette.muted, fontSize = 12.sp, fontWeight = if (tab == index) FontWeight.SemiBold else FontWeight.Normal)
                    }
                }
            }
            Row(
                Modifier.fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(palette.field)
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (!payload.thumbUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = payload.thumbUrl,
                        imageLoader = LocalHeikaImageLoader.current,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.size(46.dp, 56.dp).clip(RoundedCornerShape(8.dp)),
                    )
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(payload.title, color = palette.title, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis, lineHeight = 18.sp)
                    Text(payload.subtitle, color = palette.muted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(payload.badge, color = palette.accent, fontSize = 10.sp)
                }
            }
            if (tab == 1) {
                SharePosterBlock(
                    input = SharePosterInput(
                        title = payload.title,
                        blurb = payload.subtitle,
                        url = payload.shareUrl,
                        author = "",
                        source = payload.badge.ifBlank { payload.sheetTitle },
                        coverUrl = payload.thumbUrl,
                    ),
                    palette = palette,
                    onRecord = { },
                )
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    items.forEach { item ->
                        Column(
                            Modifier
                                .weight(1f)
                                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = item.onClick),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Box(
                                Modifier.size(46.dp).background(item.color, RoundedCornerShape(14.dp)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Image(
                                    painter = painterResource(item.icon),
                                    contentDescription = null,
                                    modifier = Modifier.size(22.dp),
                                    colorFilter = ColorFilter.tint(Color.White),
                                )
                            }
                            Text(item.label, color = palette.secondary, fontSize = 10.sp, maxLines = 1)
                        }
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ShareSecondaryButton("系统分享", palette, Modifier.weight(1f)) { systemShare() }
                    ShareSecondaryButton("复制文案与链接", palette, Modifier.weight(1f)) { copyText("分享文案已复制") }
                }
            } else {
                Column(
                    Modifier.fillMaxWidth().heightIn(max = 380.dp).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    BasicTextField(
                        value = query,
                        onValueChange = { query = it.take(30) },
                        singleLine = true,
                        textStyle = TextStyle(color = palette.title, fontSize = 13.sp),
                        modifier = Modifier.fillMaxWidth()
                            .background(palette.field, RoundedCornerShape(12.dp))
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        decorationBox = { inner ->
                            if (query.isBlank()) Text("搜索昵称，或从最近会话选择", color = palette.muted, fontSize = 13.sp)
                            inner()
                        },
                    )
                    if (shareState.loading) {
                        Text("正在加载联系人…", color = palette.muted, fontSize = 11.sp)
                    }
                    if (!shareState.loading && shareState.contacts.isEmpty()) {
                        Text("还没有可发送的联系人，先去私信里聊两句", color = palette.muted, fontSize = 12.sp, modifier = Modifier.fillMaxWidth().padding(vertical = 14.dp))
                    }
                    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        shareState.contacts.forEach { contact ->
                            val checked = selected.contains(contact.id)
                            Row(
                                Modifier.fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(if (checked) palette.field else Color.Transparent)
                                    .clickable(enabled = contact.canMessage) {
                                        selected = if (checked) selected - contact.id else selected + contact.id
                                    }
                                    .padding(horizontal = 8.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(9.dp),
                            ) {
                                Box(Modifier.size(30.dp).clip(CircleShape).background(palette.line), contentAlignment = Alignment.Center) {
                                    if (!contact.avatar.isNullOrBlank()) {
                                        AsyncImage(model = contact.avatar, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                                    } else {
                                        Text(contact.nickname.take(1), color = palette.title, fontSize = 12.sp)
                                    }
                                }
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                    Text(contact.nickname + if (contact.verified) " · 官方认证" else "", color = palette.title, fontSize = 12.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        if (!contact.canMessage) "对方暂不接受私信" else if (contact.conversationId != null) "最近聊过" else "可发送",
                                        color = palette.muted, fontSize = 10.sp,
                                    )
                                }
                                if (checked) Text("✓", color = palette.accent, fontSize = 13.sp)
                            }
                        }
                    }
                    BasicTextField(
                        value = note,
                        onValueChange = { note = it.take(200) },
                        textStyle = TextStyle(color = palette.title, fontSize = 12.5.sp),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp)
                            .background(palette.field, RoundedCornerShape(12.dp))
                            .padding(horizontal = 10.dp, vertical = 9.dp),
                        decorationBox = { inner ->
                            if (note.isBlank()) Text("附一句留言（可选）", color = palette.muted, fontSize = 12.5.sp)
                            inner()
                        },
                    )
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("已选 ${selected.size} 人", color = palette.muted, fontSize = 11.sp, modifier = Modifier.weight(1f))
                        Box(
                            Modifier.clip(RoundedCornerShape(999.dp))
                                .background(if (selected.isEmpty() || shareState.sending) palette.line else palette.accent)
                                .clickable(enabled = selected.isNotEmpty() && !shareState.sending) {
                                    viewModel.sendShare(payload.resourceType, payload.resourceId, selected.toList(), note, fallbackText = payload.shareText)
                                }
                                .padding(horizontal = 18.dp, vertical = 10.dp),
                        ) {
                            Text(if (shareState.sending) "发送中…" else "发送", color = if (selected.isEmpty()) palette.muted else Color(0xFF17140C), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    if (shareState.results.any { !it.ok }) {
                        Column(Modifier.fillMaxWidth().heightIn(max = 120.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            shareState.results.filter { !it.ok }.forEach { result ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text("✕ ${result.error ?: "发送失败"}", color = Color(0xFFE0685F), fontSize = 11.sp)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
