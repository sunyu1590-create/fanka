package com.heika.nativeapp.feature.apps

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.BuildConfig
import com.heika.nativeapp.data.NativeApp
import com.heika.nativeapp.feature.messages.NativePeer
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaPalette
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.LiquidGlassTier

/**
 * 应用分享面板。
 *
 * 三种出口：站内私信（服务端生成分享卡）、复制链接、系统分享。
 * 全部为原生实现；不使用网页分享页，也不把链接当成唯一分享方式。
 */
@Composable
internal fun AppsShareSheet(
    state: AppsShareState,
    onDismiss: () -> Unit,
    onSearch: (String) -> Unit,
    onToggle: (String) -> Unit,
    onNote: (String) -> Unit,
    onSend: () -> Unit,
    onConsumeSent: () -> Unit,
) {
    val app = state.app ?: return
    val context = LocalContext.current
    var query by remember(app.id) { mutableStateOf("") }
    val link = "${BuildConfig.API_BASE_URL}/apps/${app.slug}"

    LaunchedEffect(state.sentCount) {
        if (state.sentCount > 0) {
            HeikaNoticeBus.show("已发送给 ${state.sentCount} 位联系人", HeikaNoticeKind.SUCCESS)
            onConsumeSent()
            onDismiss()
        }
    }

    androidx.compose.ui.window.Dialog(onDismissRequest = onDismiss) {
        com.heika.nativeapp.ui.HeikaGlassSurface(
            hazeState = null,
            shape = RoundedCornerShape(HeikaRadii.dialog),
            contentPadding = PaddingValues(16.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(Modifier.fillMaxWidth().heightIn(max = 528.dp), verticalArrangement = Arrangement.spacedBy(11.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("分享应用", color = MaterialTheme.colorScheme.onSurface, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                IconButton(onClick = onDismiss, modifier = Modifier.size(30.dp)) {
                    Icon(HeikaIcons.Close, "关闭", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
                }
            }

            // 应用摘要
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(HeikaRadii.surface))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .7f))
                    .padding(10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(9.dp),
            ) {
                AppsIconTile(app.iconUrl, app.name, size = 38, radius = 10)
                Column(Modifier.weight(1f)) {
                    Text(app.name, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(app.tagline.ifBlank { app.priceLabel }, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }

            // 快捷出口
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ShareQuickAction(HeikaIcons.Copy, "复制链接") {
                    val manager = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                    manager?.setPrimaryClip(ClipData.newPlainText("HEIKA 应用链接", link))
                    HeikaNoticeBus.show("链接已复制", HeikaNoticeKind.SUCCESS)
                }
                ShareQuickAction(HeikaIcons.Share, "系统分享") {
                    val intent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_SUBJECT, app.name)
                        putExtra(Intent.EXTRA_TEXT, "${app.name} — ${app.tagline}\n$link")
                    }
                    runCatching { context.startActivity(Intent.createChooser(intent, "分享应用")) }
                }
                ShareQuickAction(HeikaIcons.Messages, "发给好友") {
                    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("heika://apps/${app.slug}"))) }
                }
            }

            // 搜索联系人
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(11.dp))
                    .background(Color.Black.copy(alpha = .24f))
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(HeikaIcons.UserSearch, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(14.dp))
                Box(Modifier.weight(1f)) {
                    if (query.isBlank()) Text("搜索昵称，至少 2 个字", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                    BasicTextField(
                        value = query,
                        onValueChange = { query = it.take(30); onSearch(it) },
                        singleLine = true,
                        textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 11.sp),
                        cursorBrush = SolidColor(AppsTone.Gold),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (state.searching) {
                    CircularProgressIndicator(Modifier.size(13.dp), strokeWidth = 1.5.dp, color = AppsTone.Gold)
                }
            }

            if (state.people.isNotEmpty()) {
                LazyColumn(Modifier.weight(1f, fill = false), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    items(state.people, key = { it.id }) { peer ->
                        PeerShareRow(
                            peer = peer,
                            selected = peer.id in state.selected,
                            onClick = { onToggle(peer.id) },
                        )
                    }
                }
            } else {
                Text(
                    "输入昵称可以找到想分享的人。分享会以应用卡片的形式出现在私信里。",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 10.sp,
                    lineHeight = 15.sp,
                )
            }

            // 附言
            val selectedCount = state.selected.size
            if (selectedCount > 0) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 44.dp)
                        .clip(RoundedCornerShape(11.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .4f))
                        .padding(9.dp),
                ) {
                    if (state.note.isBlank()) {
                        Text("加一句附言（可选）", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f), fontSize = 10.sp)
                    }
                    BasicTextField(
                        value = state.note,
                        onValueChange = onNote,
                        textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 11.sp, lineHeight = 15.sp),
                        cursorBrush = SolidColor(AppsTone.Gold),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            state.error?.let {
                Text(it, color = MaterialTheme.colorScheme.error, fontSize = 10.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }

            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = onDismiss) { Text("取消", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                Spacer(Modifier.size(4.dp))
                HeikaLiquidGlassBox(
                    hazeState = null,
                    tier = LiquidGlassTier.Navigation,
                    shape = RoundedCornerShape(50),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    glassColor = AppsTone.Gold,
                    tintAlpha = if (selectedCount > 0 && !state.sending) .18f else .06f,
                    shadowElevation = 0.dp,
                    modifier = Modifier.glassPress { if (selectedCount > 0 && !state.sending) onSend() },
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        if (state.sending) {
                            CircularProgressIndicator(Modifier.size(12.dp), strokeWidth = 1.5.dp, color = AppsTone.Gold)
                        }
                        Text(
                            if (state.sending) "发送中…" else if (selectedCount > 0) "发送 ($selectedCount)" else "选择联系人",
                            color = AppsTone.Gold,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
            }
            }
        }
    }
}

@Composable
private fun ShareQuickAction(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    onClick: () -> Unit,
) {
    Column(
        Modifier
            .clip(RoundedCornerShape(HeikaRadii.control))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .3f))
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 9.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(icon, label, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
        Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
    }
}

@Composable
private fun PeerShareRow(peer: NativePeer, selected: Boolean, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(if (selected) AppsTone.Gold.copy(alpha = .12f) else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        AppsIconTile(peer.avatar, peer.name, size = 32, radius = 16)
        Column(Modifier.weight(1f)) {
            Text(peer.name, color = MaterialTheme.colorScheme.onSurface, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (peer.bio.isNotBlank()) {
                Text(peer.bio, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        Icon(
            if (selected) HeikaIcons.Check else HeikaIcons.Add,
            contentDescription = if (selected) "已选择" else "选择",
            tint = if (selected) AppsTone.Gold else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(14.dp),
        )
    }
}
