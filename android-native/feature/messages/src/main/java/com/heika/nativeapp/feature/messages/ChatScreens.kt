package com.heika.nativeapp.feature.messages

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.ui.graphics.lerp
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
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
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import androidx.compose.foundation.border
import androidx.compose.material3.HorizontalDivider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heika.nativeapp.feature.detail.ReadingBackgroundEditorContent
import com.heika.nativeapp.feature.detail.ReadingBackgroundLayer
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.heikaReadingPalette
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaLoadingIndicator
import com.heika.nativeapp.ui.HeikaGlassSurface
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidSegmentedBar
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.HeikaSpacing
import com.heika.nativeapp.ui.HeikaType
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.LocalHeikaMotion
import org.json.JSONObject

internal const val SAFETY_NOTICE = "安全提醒：谨慎进行站外联系，注意保护个人隐私及财产安全。"
internal val QUICK_REACTIONS = listOf("👍", "❤️", "😄", "😮", "😢", "🙏")

@Composable
internal fun chatMotionMs(base: Int): Int {
    val motion = LocalHeikaMotion.current
    return HeikaMotion.scaled(base, motion.mode, motion.speed)
}

@Composable
internal fun ChatSubHeader(title: String, onBack: () -> Unit, trailing: (@Composable () -> Unit)? = null) {
    BackHeader(title = title, onBack = onBack, trailing = trailing)
}

@Composable
internal fun ChatToggleRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    subtitle: String? = null,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().clickable { onCheckedChange(!checked) }.padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        Column(Modifier.weight(1f)) {
            Text(title, color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp)
            subtitle?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp) }
        }
        com.heika.nativeapp.ui.HeikaLiquidSwitch(checked = checked, onCheckedChange = onCheckedChange)
    }
}

@Composable
internal fun ChatEntryRow(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, subtitle: String? = null, badge: Int = 0, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        Column(Modifier.weight(1f)) {
            Text(title, color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp)
            subtitle?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp) }
        }
        if (badge > 0) {
            Text(badge.coerceAtMost(99).toString(), Modifier.clip(RoundedCornerShape(9.dp)).background(MaterialTheme.colorScheme.primary).padding(horizontal = 7.dp, vertical = 2.dp), color = MaterialTheme.colorScheme.onPrimary, fontSize = 10.sp)
        }
        Icon(HeikaIcons.Forward, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
internal fun ChatSectionTitle(text: String) {
    Text(text, Modifier.fillMaxWidth().padding(start = 16.dp, top = 16.dp, bottom = 6.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
}

@Composable
internal fun ChatChoiceChip(label: String, selected: Boolean, onClick: () -> Unit) {
    Text(
        label,
        Modifier.clip(RoundedCornerShape(14.dp))
            .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .16f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .45f))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 7.dp),
        color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
        fontSize = 12.sp,
        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
    )
}

/** 装扮预览用的颜色全部从 colorScheme 派生，不硬编码色值。 */
@Composable
internal fun chatDecorationColors(theme: String, bubble: String): Pair<androidx.compose.ui.graphics.Color, androidx.compose.ui.graphics.Color> {
    val scheme = MaterialTheme.colorScheme
    val background = when (theme) {
        "paper" -> scheme.background
        "ocean" -> scheme.surface
        "twilight" -> scheme.surfaceVariant
        else -> scheme.background
    }
    val bubbleTint = when (bubble) {
        "amber" -> scheme.primary
        "teal" -> scheme.secondary
        "violet" -> scheme.tertiary
        else -> scheme.primary
    }
    return background to bubbleTint
}

// ---------------------------------------------------------------------------
// 会话详情设置
// ---------------------------------------------------------------------------

@Composable
internal fun ChatSettingsScreen(
    state: MessagesState,
    onBack: () -> Unit,
    onOpenMedia: () -> Unit,
    onOpenRequests: () -> Unit,
    onOpenFavorites: () -> Unit,
    onOpenPrivacy: () -> Unit,
    viewModel: MessagesViewModel,
) {
    val room = state.activeId
    var confirmArchive by remember { mutableStateOf(false) }
    var confirmUnread by remember { mutableStateOf(false) }
    var panel by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(room) { if (room != null) viewModel.loadActiveSettings(room) }
    val settings = state.activeSettings
    val decor = state.decoration
    val chatBackground by viewModel.chatBackground.collectAsStateWithLifecycle()
    val cardShape = RoundedCornerShape(16.dp)
    val cardSurface = MaterialTheme.colorScheme.surface
    val dividerColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.16f)
    val customActive = chatBackground.mode != "default"
    val themeLabel = if (customActive) "自定义背景" else (ChatDecoration.THEME_NAMES[decor.theme] ?: HeikaLocale.t("默认"))
    val bubbleLabel = ChatDecoration.BUBBLE_NAMES[decor.bubble] ?: HeikaLocale.t("默认")
    val scaleLabels = listOf(HeikaLocale.t("标准"), HeikaLocale.t("稍大"), HeikaLocale.t("大"), HeikaLocale.t("超大"))
    val scaleLabel = scaleLabels.getOrElse(ChatDecoration.SCALES.indexOf(decor.scale)) { "${decor.scale}x" }
    val backgroundLabel = when (chatBackground.mode) {
        "image" -> HeikaLocale.t("自定义图片")
        "solid" -> HeikaLocale.t("自定义纯色")
        "ambient" -> HeikaLocale.t("极光氛围")
        else -> HeikaLocale.t("跟随默认")
    }
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        ChatSubHeader(HeikaLocale.t("聊天设置"), onBack)
        LazyColumn(
            Modifier.weight(1f),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            item { ChatSectionTitle(HeikaLocale.t("会话")) }
            item {
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp)
                        .clip(cardShape).background(cardSurface)
                        .border(0.6.dp, dividerColor, cardShape),
                ) {
                    ChatToggleRow(HeikaIcons.StarFilled, HeikaLocale.t("置顶会话"), HeikaLocale.t("置顶后显示在消息列表顶部"), settings?.pinned ?: false) { viewModel.togglePin(room) }
                    HorizontalDivider(Modifier.padding(horizontal = 16.dp), thickness = 0.5.dp, color = dividerColor)
                    ChatToggleRow(HeikaIcons.VolumeOff, HeikaLocale.t("免打扰"), HeikaLocale.t("关闭该会话的新消息提示"), settings?.muted ?: false) { viewModel.setMuted(room, it) }
                    HorizontalDivider(Modifier.padding(horizontal = 16.dp), thickness = 0.5.dp, color = dividerColor)
                    ChatToggleRow(HeikaIcons.Info, HeikaLocale.t("标记为未读"), HeikaLocale.t("下次进入时显示未读标记"), settings?.manualUnread ?: false) { confirmUnread = true }
                }
            }
            item { ChatSectionTitle(HeikaLocale.t("聊天外观")) }
            item {
                HeikaLiquidGlassBox(
                    hazeState = null,
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                    tier = LiquidGlassTier.Menu,
                    shape = RoundedCornerShape(20.dp),
                    contentPadding = PaddingValues(0.dp),
                ) {
                    Column(Modifier.fillMaxWidth()) {
                        // 紧凑双气泡预览：只做外观反馈，完整设置收进二级面板
                        val previewPalette = heikaReadingPalette(chatBackground)
                        val (previewBackground, bubbleTint) = chatDecorationColors(decor.theme, decor.bubble)
                        val timeColor = if (customActive) previewPalette.muted else MaterialTheme.colorScheme.onSurfaceVariant
                        val peerBubbleBg = if (customActive) previewPalette.panel.copy(alpha = 0.92f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f)
                        val peerBubbleFg = if (customActive) previewPalette.title else MaterialTheme.colorScheme.onSurface
                        val mineBubbleBg = if (customActive) lerp(previewPalette.panel, bubbleTint, 0.24f).copy(alpha = 0.90f) else bubbleTint.copy(alpha = 0.28f)
                        val bubbleShape = RoundedCornerShape(12.dp)
                        Box(
                            Modifier.fillMaxWidth().padding(12.dp).height(118.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .border(0.6.dp, dividerColor, RoundedCornerShape(14.dp)),
                        ) {
                            if (customActive) {
                                ReadingBackgroundLayer(config = chatBackground, modifier = Modifier.matchParentSize())
                            } else {
                                Box(Modifier.matchParentSize().background(previewBackground))
                            }
                            Column(
                                Modifier.fillMaxSize().padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(HeikaLocale.t("今天 10:24"), Modifier.fillMaxWidth(), color = timeColor, fontSize = 9.5.sp, textAlign = TextAlign.Center)
                                Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Start) {
                                        Text(
                                            HeikaLocale.t("这张背景的柔焦刚刚好"),
                                            Modifier.clip(bubbleShape)
                                                .background(peerBubbleBg)
                                                .then(if (customActive) Modifier.border(0.6.dp, previewPalette.line.copy(alpha = 0.65f), bubbleShape) else Modifier)
                                                .padding(horizontal = 10.dp, vertical = 6.dp),
                                            color = peerBubbleFg,
                                            fontSize = (12f * decor.scale).coerceAtMost(15f).sp,
                                        )
                                    }
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                                        Text(
                                            HeikaLocale.t("可以自定义纯色与图片"),
                                            Modifier.clip(bubbleShape)
                                                .background(mineBubbleBg)
                                                .then(if (customActive) Modifier.border(0.6.dp, bubbleTint.copy(alpha = 0.55f), bubbleShape) else Modifier)
                                                .padding(horizontal = 10.dp, vertical = 6.dp),
                                            color = if (customActive) previewPalette.title else MaterialTheme.colorScheme.onSurface,
                                            fontSize = (12f * decor.scale).coerceAtMost(15f).sp,
                                        )
                                    }
                                }
                            }
                        }
                        HorizontalDivider(thickness = 0.5.dp, color = dividerColor)
                        ChatSettingValueRow(HeikaLocale.t("默认主题"), if (customActive) "自定义背景" else ChatDecoration.THEME_NAMES[decor.theme] ?: HeikaLocale.t("默认")) { panel = "theme" }
                        HorizontalDivider(Modifier.padding(horizontal = 16.dp), thickness = 0.5.dp, color = dividerColor)
                        ChatSettingValueRow(HeikaLocale.t("气泡颜色"), bubbleLabel) { panel = "bubble" }
                        HorizontalDivider(Modifier.padding(horizontal = 16.dp), thickness = 0.5.dp, color = dividerColor)
                        ChatSettingValueRow(HeikaLocale.t("字号"), scaleLabel) { panel = "scale" }
                        HorizontalDivider(Modifier.padding(horizontal = 16.dp), thickness = 0.5.dp, color = dividerColor)
                        ChatSettingValueRow(HeikaLocale.t("聊天背景"), backgroundLabel) { panel = "background" }
                    }
                }
            }
            item { ChatSectionTitle(HeikaLocale.t("更多")) }
            item {
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp)
                        .clip(cardShape).background(cardSurface)
                        .border(0.6.dp, dividerColor, cardShape),
                ) {
                    ChatEntryRow(HeikaIcons.Image, HeikaLocale.t("聊天媒体资源库"), HeikaLocale.t("图片、视频、文件与分享内容")) { onOpenMedia() }
                    HorizontalDivider(Modifier.padding(horizontal = 16.dp), thickness = 0.5.dp, color = dividerColor)
                    ChatEntryRow(HeikaIcons.SaveFilled, HeikaLocale.t("消息收藏"), HeikaLocale.t("查看收藏的消息")) { onOpenFavorites() }
                    HorizontalDivider(Modifier.padding(horizontal = 16.dp), thickness = 0.5.dp, color = dividerColor)
                    ChatEntryRow(HeikaIcons.UserSearch, HeikaLocale.t("陌生人消息请求"), HeikaLocale.t("收到的请求与发出请求"), state.pendingRequestCount) { onOpenRequests() }
                    HorizontalDivider(Modifier.padding(horizontal = 16.dp), thickness = 0.5.dp, color = dividerColor)
                    ChatEntryRow(HeikaIcons.Privacy, HeikaLocale.t("隐私与已读设置"), HeikaLocale.t("谁可以私信、已读回执与输入状态")) { onOpenPrivacy() }
                    HorizontalDivider(Modifier.padding(horizontal = 16.dp), thickness = 0.5.dp, color = dividerColor)
                    ChatEntryRow(HeikaIcons.Storage, HeikaLocale.t("归档此会话"), HeikaLocale.t("归档后不再出现在消息列表")) { confirmArchive = true }
                }
            }
        }
    }
    when (panel) {
        "theme", "bubble", "scale" -> {
            val title = if (panel == "theme") HeikaLocale.t("默认主题") else if (panel == "bubble") HeikaLocale.t("气泡颜色") else HeikaLocale.t("字号")
            val options: List<Pair<String, Boolean>> = when (panel) {
                "theme" -> ChatDecoration.THEMES.map { (ChatDecoration.THEME_NAMES[it] ?: it) to (!customActive && decor.theme == it) }
                "bubble" -> ChatDecoration.BUBBLES.map { (ChatDecoration.BUBBLE_NAMES[it] ?: it) to (decor.bubble == it) }
                else -> ChatDecoration.SCALES.mapIndexed { index, scale -> scaleLabels.getOrElse(index) { "${scale}x" } to (decor.scale == scale) }
            }
            ChatOptionDialog(title = title, onDismiss = { panel = null }) {
                options.forEachIndexed { index, (label, selected) ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                            .clickable {
                                when (panel) {
                                    "theme" -> {
                                        if (customActive) viewModel.setChatBackground(com.heika.nativeapp.ui.ReadingBackgroundConfig())
                                        ChatDecoration.THEMES.getOrNull(index)?.let { viewModel.setDecoration(theme = it) }
                                    }
                                    "bubble" -> ChatDecoration.BUBBLES.getOrNull(index)?.let { viewModel.setDecoration(bubble = it) }
                                    else -> ChatDecoration.SCALES.getOrNull(index)?.let { viewModel.setDecoration(scale = it) }
                                }
                                panel = null
                            }
                            .padding(horizontal = 12.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(label, color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp)
                        if (selected) Icon(HeikaIcons.Check, null, Modifier.size(17.dp), tint = MaterialTheme.colorScheme.primary)
                    }
                }
                if (panel == "theme" && customActive) {
                    TextButton(onClick = { viewModel.setChatBackground(com.heika.nativeapp.ui.ReadingBackgroundConfig()); panel = null }, modifier = Modifier.fillMaxWidth()) {
                        Text(HeikaLocale.t("恢复默认背景"))
                    }
                }
            }
        }
        "background" -> {
            ChatOptionDialog(title = HeikaLocale.t("聊天背景"), onDismiss = { panel = null }) {
                Column(
                    Modifier.fillMaxWidth().heightIn(max = 460.dp).verticalScroll(rememberScrollState()),
                ) {
                    ReadingBackgroundEditorContent(
                        config = chatBackground,
                        onUpdate = { viewModel.setChatBackground(it) },
                    )
                }
                TextButton(onClick = { panel = null }, modifier = Modifier.fillMaxWidth()) { Text(HeikaLocale.t("完成")) }
            }
        }
    }
    if (confirmArchive) {
        HeikaAlertDialog(
            onDismissRequest = { confirmArchive = false },
            title = { Text(HeikaLocale.t("归档会话")) },
            text = { Text(HeikaLocale.t("归档后该会话不再出现在消息列表，对方仍可继续发消息。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp) },
            confirmButton = { TextButton(onClick = { confirmArchive = false; viewModel.setArchived(room, true) }) { Text(HeikaLocale.t("归档")) } },
            dismissButton = { TextButton(onClick = { confirmArchive = false }) { Text(HeikaLocale.t("取消")) } },
        )
    }
    if (confirmUnread) {
        HeikaAlertDialog(
            onDismissRequest = { confirmUnread = false },
            title = { Text(HeikaLocale.t("标记为未读")) },
            text = { Text(HeikaLocale.t("该会话将显示未读标记，直到你再次打开它。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp) },
            confirmButton = { TextButton(onClick = { confirmUnread = false; viewModel.markUnread(room, true) }) { Text(HeikaLocale.t("标记")) } },
            dismissButton = { TextButton(onClick = { confirmUnread = false }) { Text(HeikaLocale.t("取消")) } },
        )
    }
}

@Composable
private fun ChatSettingValueRow(title: String, value: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(title, color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(value, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.5.sp)
            Icon(HeikaIcons.Forward, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun ChatOptionDialog(
    title: String,
    onDismiss: () -> Unit,
    content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
) {
    androidx.compose.ui.window.Dialog(onDismissRequest = onDismiss) {
        HeikaLiquidGlassBox(
            hazeState = null,
            modifier = Modifier.fillMaxWidth(),
            tier = LiquidGlassTier.Menu,
            shape = RoundedCornerShape(22.dp),
            contentPadding = PaddingValues(16.dp),
        ) {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(title, color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(bottom = 4.dp))
                content()
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 隐私与已读
// ---------------------------------------------------------------------------

@Composable
internal fun ChatPrivacyScreen(state: MessagesState, onBack: () -> Unit, viewModel: MessagesViewModel) {
    LaunchedEffect(Unit) { viewModel.loadPrivacy() }
    val privacy = state.privacy
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        ChatSubHeader(HeikaLocale.t("隐私与已读"), onBack)
        if (privacy == null) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                HeikaLoadingIndicator(text = "正在加载…", progress = null)
            }
        } else {
            LazyColumn(Modifier.weight(1f)) {
                item { ChatSectionTitle(HeikaLocale.t("私信权限")) }
                item {
                    val choices = listOf("everyone" to HeikaLocale.t("所有人"), "mutual" to HeikaLocale.t("互相关注"), "nobody" to HeikaLocale.t("不接收私信"))
                    choices.forEach { (value, label) ->
                        Row(Modifier.fillMaxWidth().clickable { viewModel.updatePrivacy(JSONObject().put("dm_permission", value)) }.padding(horizontal = 16.dp, vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(label, Modifier.weight(1f), color = if (privacy.dmPermission == value) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontSize = 14.sp)
                            if (privacy.dmPermission == value) Icon(HeikaIcons.Check, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
                item { ChatSectionTitle(HeikaLocale.t("互动设置")) }
                item {
                    ChatToggleRow(HeikaIcons.Check, "已读回执", "对方可以看到消息是否已读", privacy.readReceipt) { viewModel.updatePrivacy(JSONObject().put("read_receipt", it)) }
                    ChatToggleRow(HeikaIcons.TextFields, "输入状态", "双方可以看到对方正在输入", privacy.typingIndicator) { viewModel.updatePrivacy(JSONObject().put("typing_indicator", it)) }
                }
                item { ChatSectionTitle(HeikaLocale.t("在线状态可见范围")) }
                item {
                    val choices = listOf("everyone" to HeikaLocale.t("所有人"), "following" to HeikaLocale.t("我关注的人"), "nobody" to HeikaLocale.t("不公开"))
                    choices.forEach { (value, label) ->
                        Row(Modifier.fillMaxWidth().clickable { viewModel.updatePrivacy(JSONObject().put("online_visibility", value)) }.padding(horizontal = 16.dp, vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(label, Modifier.weight(1f), color = if (privacy.onlineVisibility == value) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontSize = 14.sp)
                            if (privacy.onlineVisibility == value) Icon(HeikaIcons.Check, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 媒体资源库
// ---------------------------------------------------------------------------

@Composable
internal fun ChatMediaLibraryScreen(state: MessagesState, onBack: () -> Unit, viewModel: MessagesViewModel) {
    var preview by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(state.mediaKind) { viewModel.loadMedia(state.mediaKind) }
    val kinds = listOf("all" to HeikaLocale.t("全部"), "image" to HeikaLocale.t("图片"), "video" to HeikaLocale.t("视频"), "file" to HeikaLocale.t("文件"), "work" to HeikaLocale.t("作品"), "collection" to HeikaLocale.t("合集"))
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        ChatSubHeader(HeikaLocale.t("聊天资源库"), onBack)
        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            kinds.forEach { (value, label) -> ChatChoiceChip(label, state.mediaKind == value) { viewModel.loadMedia(value) } }
        }
        if (state.loadingMedia && state.mediaItems.isEmpty()) {
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        } else {
            LazyColumn(Modifier.weight(1f), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 14.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(state.mediaItems, key = { it.id }) { item ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .5f))
                            .clickable { item.url?.let { preview = it } }
                            .padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(11.dp),
                    ) {
                        if (!item.url.isNullOrBlank() && item.messageType in setOf("image", "video")) {
                            AsyncImage(model = item.url, contentDescription = null, contentScale = ContentScale.Crop, imageLoader = LocalHeikaImageLoader.current, modifier = Modifier.size(52.dp).clip(RoundedCornerShape(9.dp)))
                        } else {
                            Box(Modifier.size(52.dp).clip(RoundedCornerShape(9.dp)).background(MaterialTheme.colorScheme.surface), contentAlignment = Alignment.Center) {
                                Icon(if (item.messageType == "work" || item.messageType == "collection") HeikaIcons.Bag else HeikaIcons.Content, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(22.dp))
                            }
                        }
                        Column(Modifier.weight(1f)) {
                            Text(item.body.ifBlank { HeikaLocale.t("分享内容") }, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text(messageDate(item.createdAt), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                        }
                    }
                }
                if (state.mediaItems.isEmpty()) item { Text(HeikaLocale.t("该会话还没有相关资源"), Modifier.fillMaxWidth().padding(24.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp) }
            }
        }
    }
    preview?.let { url ->
        androidx.compose.ui.window.Dialog(onDismissRequest = { preview = null }) {
            Box(Modifier.fillMaxWidth().heightIn(max = 520.dp).clickable { preview = null }, contentAlignment = Alignment.Center) {
                AsyncImage(model = url, contentDescription = HeikaLocale.t("资源预览"), contentScale = ContentScale.Fit, imageLoader = LocalHeikaImageLoader.current, modifier = Modifier.fillMaxWidth().heightIn(max = 520.dp))
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 陌生人消息请求
// ---------------------------------------------------------------------------

@Composable
internal fun ChatRequestsScreen(
    state: MessagesState,
    onBack: () -> Unit,
    viewModel: MessagesViewModel,
    onOpenConversation: (String) -> Unit,
) {
    var tab by remember { mutableStateOf(0) }
    var peerId by remember { mutableStateOf("") }
    var content by remember { mutableStateOf("") }
    var peerFocused by remember { mutableStateOf(false) }
    var contentFocused by remember { mutableStateOf(false) }
    val dark = LocalHeikaDark.current
    val cardShape = RoundedCornerShape(18.dp)
    val inputShape = RoundedCornerShape(13.dp)
    val cardSurface = if (dark) Color(0xFF14161A) else MaterialTheme.colorScheme.surface
    val fieldBg = if (dark) Color(0xFF0D0F12) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f)
    val borderColor = if (dark) Color.White.copy(alpha = 0.08f) else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.55f)
    val focusBorderColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.72f)
    val canSend = peerId.isNotBlank() && content.isNotBlank()

    LaunchedEffect(Unit) { viewModel.loadRequests() }
    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .imePadding(),
    ) {
        ChatSubHeader(HeikaLocale.t("消息请求"), onBack)
        HorizontalDivider(thickness = 0.5.dp, color = borderColor.copy(alpha = 0.65f))
        HeikaLiquidSegmentedBar(
            labels = listOf(
                HeikaLocale.t("收到的 · ${state.pendingRequestCount}"),
                HeikaLocale.t("发出的 · ${state.requestsSent.size}"),
            ),
            selectedIndex = tab,
            onSelect = { tab = it },
            height = 40.dp,
            fontSize = 12.5.sp,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
        )
        if (state.loadingRequests && state.requestsReceived.isEmpty() && state.requestsSent.isEmpty()) {
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                HeikaLoadingIndicator(text = "正在加载消息请求…", progress = null)
            }
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 36.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (tab == 0) {
                    items(state.requestsReceived, key = { it.id }) { request ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(cardShape)
                                .background(cardSurface)
                                .border(0.7.dp, borderColor, cardShape)
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
                                HeikaAvatar(request.peer.avatar, request.peer.name, 42.dp)
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(
                                        request.peer.name,
                                        color = MaterialTheme.colorScheme.onSurface,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Text(
                                        request.body,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 12.5.sp,
                                        lineHeight = 18.sp,
                                        maxLines = 3,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    val level = if (request.riskLevel > 0) request.riskLevel else if (request.safetyFlag != null) 1 else 0
                                    if (level > 0) {
                                        RiskNotice(level = level, categories = request.riskCategories, eventKey = request.riskEventId)
                                    }
                                }
                            }
                            HorizontalDivider(thickness = 0.5.dp, color = borderColor)
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                TextButton(
                                    onClick = { viewModel.updateRequest(request.id, "deleted") },
                                    colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error),
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                                ) { Text(HeikaLocale.t("删除"), fontSize = 12.5.sp) }
                                TextButton(
                                    onClick = { viewModel.updateRequest(request.id, "ignored") },
                                    colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.onSurfaceVariant),
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                                ) { Text(HeikaLocale.t("忽略"), fontSize = 12.5.sp) }
                                Button(
                                    onClick = {
                                        viewModel.acceptRequest(request.id, request.peer)
                                        onBack()
                                    },
                                    shape = RoundedCornerShape(999.dp),
                                    contentPadding = PaddingValues(horizontal = 18.dp, vertical = 8.dp),
                                    modifier = Modifier.height(34.dp),
                                ) { Text(HeikaLocale.t("接受"), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold) }
                            }
                        }
                    }
                    if (state.requestsReceived.isEmpty()) {
                        item {
                            ChatRequestEmptyCard(
                                title = HeikaLocale.t("暂时没有收到的私信请求"),
                                subtitle = HeikaLocale.t("陌生人向你发送的打招呼消息会集中展示在这里，接受后才会进入会话列表"),
                                cardSurface = cardSurface,
                                borderColor = borderColor,
                                cardShape = cardShape,
                            )
                        }
                    }
                } else {
                    items(state.requestsSent, key = { it.id }) { request ->
                        val statusLabel = when (request.status) {
                            "pending" -> HeikaLocale.t("待处理")
                            "accepted" -> HeikaLocale.t("已接受")
                            "ignored" -> HeikaLocale.t("已忽略")
                            else -> request.status
                        }
                        val statusColor = when (request.status) {
                            "accepted" -> MaterialTheme.colorScheme.primary
                            "ignored" -> MaterialTheme.colorScheme.onSurfaceVariant
                            else -> MaterialTheme.colorScheme.onSurface.copy(alpha = 0.78f)
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(cardShape)
                                .background(cardSurface)
                                .border(0.7.dp, borderColor, cardShape)
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(11.dp),
                        ) {
                            HeikaAvatar(request.peer.avatar, request.peer.name, 40.dp)
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(
                                    request.peer.name,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                                Text(
                                    request.body,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 12.sp,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Text(
                                statusLabel,
                                color = statusColor,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(statusColor.copy(alpha = 0.12f))
                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    }
                    if (state.requestsSent.isEmpty()) {
                        item {
                            ChatRequestEmptyCard(
                                title = HeikaLocale.t("还没有发出私信请求"),
                                subtitle = HeikaLocale.t("在下方填入对方用户编号和附言，对方同意后即可开始对话"),
                                cardSurface = cardSurface,
                                borderColor = borderColor,
                                cardShape = cardShape,
                            )
                        }
                    }
                }

                item {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 6.dp)
                            .clip(cardShape)
                            .background(cardSurface)
                            .border(0.7.dp, borderColor, cardShape)
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(9.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    HeikaIcons.Send,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(15.dp),
                                )
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                Text(
                                    HeikaLocale.t("发起私信请求"),
                                    color = MaterialTheme.colorScheme.onSurface,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    HeikaLocale.t("对方同意后才会建立会话并通知你"),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 11.sp,
                                )
                            }
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(
                                HeikaLocale.t("对方用户编号"),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Medium,
                            )
                            BasicTextField(
                                value = peerId,
                                onValueChange = { peerId = it.take(60) },
                                singleLine = true,
                                cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                                textStyle = TextStyle(
                                    color = MaterialTheme.colorScheme.onSurface,
                                    fontSize = 14.sp,
                                    fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(inputShape)
                                    .background(fieldBg)
                                    .border(
                                        width = if (peerFocused) 1.dp else 0.7.dp,
                                        color = if (peerFocused) focusBorderColor else borderColor,
                                        shape = inputShape,
                                    )
                                    .onFocusChanged { peerFocused = it.isFocused }
                                    .padding(horizontal = 14.dp, vertical = 13.dp),
                                decorationBox = { inner ->
                                    Box {
                                        if (peerId.isEmpty()) {
                                            Text(
                                                HeikaLocale.t("输入用户 ID 或编号"),
                                                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.56f),
                                                fontSize = 13.5.sp,
                                            )
                                        }
                                        inner()
                                    }
                                },
                            )
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    HeikaLocale.t("附言"),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                                Text(
                                    "${content.length}/200",
                                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f),
                                    fontSize = 10.5.sp,
                                )
                            }
                            BasicTextField(
                                value = content,
                                onValueChange = { content = it.take(200) },
                                cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                                textStyle = TextStyle(
                                    color = MaterialTheme.colorScheme.onSurface,
                                    fontSize = 14.sp,
                                    lineHeight = 20.sp,
                                    fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 96.dp)
                                    .clip(inputShape)
                                    .background(fieldBg)
                                    .border(
                                        width = if (contentFocused) 1.dp else 0.7.dp,
                                        color = if (contentFocused) focusBorderColor else borderColor,
                                        shape = inputShape,
                                    )
                                    .onFocusChanged { contentFocused = it.isFocused }
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                decorationBox = { inner ->
                                    Box {
                                        if (content.isEmpty()) {
                                            Text(
                                                HeikaLocale.t("简单介绍一下自己或说明来意…"),
                                                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.56f),
                                                fontSize = 13.5.sp,
                                            )
                                        }
                                        inner()
                                    }
                                },
                            )
                        }

                        Button(
                            onClick = {
                                viewModel.sendRequest(peerId.trim(), content.trim())
                                peerId = ""
                                content = ""
                            },
                            enabled = canSend,
                            shape = RoundedCornerShape(999.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.primary,
                                contentColor = MaterialTheme.colorScheme.onPrimary,
                                disabledContainerColor = if (dark) Color.White.copy(alpha = 0.08f) else MaterialTheme.colorScheme.surfaceVariant,
                                disabledContentColor = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.55f),
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(44.dp),
                        ) {
                            Text(
                                HeikaLocale.t("发送请求"),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
            Spacer(Modifier.navigationBarsPadding())
        }
    }
}

@Composable
private fun ChatRequestEmptyCard(
    title: String,
    subtitle: String,
    cardSurface: Color,
    borderColor: Color,
    cardShape: RoundedCornerShape,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(cardShape)
            .background(cardSurface.copy(alpha = 0.72f))
            .border(0.7.dp, borderColor, cardShape)
            .padding(horizontal = 24.dp, vertical = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            modifier = Modifier
                .size(46.dp)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                HeikaIcons.UserSearch,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(21.dp),
            )
        }
        Text(
            title,
            color = MaterialTheme.colorScheme.onSurface,
            fontSize = 14.sp,
            fontWeight = FontWeight.Medium,
            textAlign = TextAlign.Center,
        )
        Text(
            subtitle,
            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.8f),
            fontSize = 12.sp,
            lineHeight = 18.sp,
            textAlign = TextAlign.Center,
        )
    }
}

// ---------------------------------------------------------------------------
// 收藏
// ---------------------------------------------------------------------------

@Composable
internal fun ChatFavoritesScreen(
    state: MessagesState,
    onBack: () -> Unit,
    viewModel: MessagesViewModel,
    onOpenConversation: (String) -> Unit,
) {
    LaunchedEffect(Unit) { viewModel.loadFavorites() }
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        ChatSubHeader(HeikaLocale.t("消息收藏"), onBack)
        if (state.loadingFavorites && state.favorites.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        } else {
            LazyColumn(Modifier.weight(1f), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 14.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(state.favorites, key = { it.messageId }) { favorite ->
                    val room = favorite.message?.conversationId
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .5f))
                            .clickable(enabled = !room.isNullOrBlank()) { if (!room.isNullOrBlank()) { onOpenConversation(room); onBack() } }
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        if (favorite.unavailable || favorite.message == null) {
                            Text(HeikaLocale.t("原消息已删除或撤回"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                        } else {
                            Text(favorite.message.body, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, maxLines = 4, overflow = TextOverflow.Ellipsis)
                            Text(messageDate(favorite.message.createdAt), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                        }
                    }
                }
                if (state.favorites.isEmpty()) item { Text(HeikaLocale.t("还没有收藏的消息"), Modifier.fillMaxWidth().padding(24.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp) }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 聊天记录搜索
// ---------------------------------------------------------------------------

@Composable
internal fun ChatSearchScreen(
    state: MessagesState,
    onBack: () -> Unit,
    initialQuery: String,
    scopeConversationId: String?,
    viewModel: MessagesViewModel,
    onOpenConversation: (String) -> Unit,
) {
    var query by remember { mutableStateOf(initialQuery) }
    var scope by remember { mutableStateOf(scopeConversationId) }
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        ChatSubHeader(HeikaLocale.t("搜索聊天记录"), onBack)
        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TextField(value = query, onValueChange = { query = it.take(60) }, modifier = Modifier.weight(1f), singleLine = true, label = { Text(HeikaLocale.t("搜索消息内容")) })
            Button(onClick = { viewModel.searchMessages(query, scope) }, enabled = query.trim().length >= 1) { Text(HeikaLocale.t("搜索")) }
        }
        Row(Modifier.padding(horizontal = 14.dp, vertical = 2.dp), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            ChatChoiceChip(HeikaLocale.t("全部会话"), scope == null) { scope = null }
            if (scopeConversationId != null) ChatChoiceChip(HeikaLocale.t("当前会话"), scope == scopeConversationId) { scope = scopeConversationId }
        }
        if (state.searchingMessages) {
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        } else {
            LazyColumn(Modifier.weight(1f), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 14.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(state.searchResults, key = { it.id }) { hit ->
                    Column(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .5f))
                            .clickable { onOpenConversation(hit.conversationId); onBack() }
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(hit.peerName, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        Text(hit.body, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
                        Text(messageDate(hit.createdAt), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                    }
                }
                if (state.searchResults.isEmpty() && query.isNotBlank()) {
                    item { Text(HeikaLocale.t("没有找到相关消息"), Modifier.fillMaxWidth().padding(24.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp) }
                }
            }
        }
    }
}


/**
 * 装扮中心「聊天背景」独立设置页：
 * 与私聊内「聊天设置」共用同一份 NativePreferences.chatBackground，实时预览双气泡明暗对比。
 */
@Composable
fun ChatBackgroundSettingsScreen(
    config: com.heika.nativeapp.ui.ReadingBackgroundConfig,
    onUpdate: (com.heika.nativeapp.ui.ReadingBackgroundConfig) -> Unit,
    onBack: () -> Unit,
) {
    val customActive = config.mode != "default"
    val previewPalette = heikaReadingPalette(config)
    val previewBubbleTint = MaterialTheme.colorScheme.primary
    val peerBubbleBg = if (customActive) previewPalette.panel.copy(alpha = 0.92f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.88f)
    val mineBubbleBg = if (customActive) lerp(previewPalette.panel, previewBubbleTint, 0.24f).copy(alpha = 0.90f) else previewBubbleTint.copy(alpha = 0.28f)
    val peerBubbleFg = if (customActive) previewPalette.title else MaterialTheme.colorScheme.onSurface
    val timeColor = if (customActive) previewPalette.muted else MaterialTheme.colorScheme.onSurfaceVariant
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        ChatSubHeader(HeikaLocale.t("聊天背景"), onBack)
        LazyColumn(
            Modifier.weight(1f),
            contentPadding = PaddingValues(start = 16.dp, top = 8.dp, end = 16.dp, bottom = 36.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                Box(
                    Modifier.fillMaxWidth().height(172.dp).clip(RoundedCornerShape(16.dp))
                        .border(0.6.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.25f), RoundedCornerShape(16.dp)),
                ) {
                    if (customActive) {
                        ReadingBackgroundLayer(config = config, modifier = Modifier.matchParentSize())
                    } else {
                        Box(Modifier.matchParentSize().background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f)))
                    }
                    Column(
                        Modifier.fillMaxSize().padding(14.dp),
                        verticalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            HeikaLocale.t("今天 10:24"),
                            Modifier.fillMaxWidth(),
                            color = timeColor,
                            fontSize = 10.sp,
                            textAlign = TextAlign.Center,
                        )
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Start) {
                                Text(
                                    HeikaLocale.t("换一张柔和背景，聊天更舒心"),
                                    Modifier.clip(RoundedCornerShape(14.dp))
                                        .background(peerBubbleBg)
                                        .then(if (customActive) Modifier.border(0.6.dp, previewPalette.line.copy(alpha = 0.65f), RoundedCornerShape(14.dp)) else Modifier)
                                        .padding(horizontal = 12.dp, vertical = 8.dp),
                                    color = peerBubbleFg,
                                    fontSize = 13.5.sp,
                                )
                            }
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                                Text(
                                    HeikaLocale.t("支持纯色预设、相册裁切与模糊度调节"),
                                    Modifier.clip(RoundedCornerShape(14.dp))
                                        .background(mineBubbleBg)
                                        .then(if (customActive) Modifier.border(0.6.dp, previewBubbleTint.copy(alpha = 0.55f), RoundedCornerShape(14.dp)) else Modifier)
                                        .padding(horizontal = 12.dp, vertical = 8.dp),
                                    color = if (customActive) previewPalette.title else MaterialTheme.colorScheme.onSurface,
                                    fontSize = 13.5.sp,
                                )
                            }
                        }
                    }
                }
            }
            item {
                Column(
                    Modifier.fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(MaterialTheme.colorScheme.surface.copy(alpha = 0.72f))
                        .padding(14.dp),
                ) {
                    ReadingBackgroundEditorContent(
                        config = config,
                        onUpdate = onUpdate,
                    )
                }
            }
        }
    }
}
