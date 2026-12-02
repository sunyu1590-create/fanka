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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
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
import coil3.compose.AsyncImage
import com.heika.nativeapp.R
import com.heika.nativeapp.data.HeikaPost
import dev.chrisbanes.haze.HazeState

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
        "https://moonclean.shop/?aiPost=${post.id}&cloudId=${Uri.encode(post.cloudId)}"
    } else {
        "https://moonclean.shop/?post=${post.id}"
    }
    val cleanTitle = post.title.trim().trimEnd('。', '！', '？', '!', '?', '，', ',')
    val source = (post.aiSummary ?: post.body).replace(Regex("[#>*_`\\[\\]()]"), " ").replace(Regex("\\s+"), " ").trim()
    val firstSentence = source.split('。', '！', '？', '；', '\n').firstOrNull { it.isNotBlank() }?.trim().orEmpty()
    val blurb = when {
        firstSentence.isEmpty() -> "${post.title.take(18)}，值得花两分钟读完"
        firstSentence.length <= 18 -> firstSentence.trimEnd('｜', '|', '，', ',', '、', ' ')
        else -> firstSentence.take(18).trimEnd('｜', '|', '，', ',', '、', ' ')
    }
    val text = "《$cleanTitle》\n$blurb\n这是黑卡的链接，打开后可以进入黑卡探索更多内容：\n$url"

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

    val scrim = remember { MutableInteractionSource() }
    Box(
        Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = .42f))
            .clickable(interactionSource = scrim, indication = null, onClick = onDismiss),
        contentAlignment = Alignment.BottomCenter,
    ) {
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
                    Text("分享作品", color = palette.title, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Text("选择一个去处，文案与链接会一起带过去。", color = palette.muted, fontSize = 11.sp)
                }
                Box(
                    Modifier.size(32.dp).clip(RoundedCornerShape(50))
                        .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null, onClick = onDismiss),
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
                    Text(post.author, color = palette.muted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("黑卡 HEIKA · 内容社区", color = palette.accent, fontSize = 10.sp)
                }
            }
            if (tab == 1) {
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

private data class ShareItem(
    val id: String,
    val label: String,
    val color: Color,
    val icon: Int,
    val onClick: () -> Unit,
)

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
