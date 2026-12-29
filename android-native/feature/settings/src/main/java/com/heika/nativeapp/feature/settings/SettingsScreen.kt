package com.heika.nativeapp.feature.settings

import androidx.compose.foundation.layout.statusBarsPadding
import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.zIndex
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import com.heika.nativeapp.data.AudioNormalizePrefs
import com.heika.nativeapp.feature.messages.DmLocalKeep
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaGlassDialog
import com.heika.nativeapp.ui.HeikaIconRes
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.feature.profile.ProfileViewModel
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled
import java.util.Locale

data class SettingsEntry(val key: String, val title: String, val iconRes: Int)

private val LocalSettingsHighlight = compositionLocalOf<String?> { null }

private fun formatFriendlyCertError(raw: String): String {
    val cleaned = raw
        .replace(Regex("^HEIKA\\s+API\\s+[A-Z]+\\s+\\S+\\s+返回\\s+HTTP\\s+\\d+[：:]\\s*"), "")
        .replace(Regex("^HTTP\\s+\\d+[：:]\\s*"), "")
        .trim()
    return when {
        cleaned.isBlank() -> "认证码校验未通过，请核对后重试"
        cleaned.contains("Failed to connect", ignoreCase = true) || cleaned.contains("Unable to resolve", ignoreCase = true) ->
            "网络连接异常，请检查网络后重试"
        else -> cleaned
    }
}

@Composable
private fun CertificationSettingsContent() {
    val profileViewModel: ProfileViewModel = hiltViewModel()
    val state by profileViewModel.state.collectAsStateWithLifecycle()
    var code by remember { mutableStateOf("") }
    var localError by remember { mutableStateOf<String?>(null) }
    var congratsMessage by remember { mutableStateOf<String?>(null) }
    var submitted by remember { mutableStateOf(false) }

    LaunchedEffect(profileViewModel) { profileViewModel.load(null, force = true) }
    LaunchedEffect(state.notice, state.saving) {
        val notice = state.notice
        if (submitted && !state.saving && !notice.isNullOrBlank()) {
            congratsMessage = notice
            submitted = false
        }
    }

    val goldAccent = Color(0xFFD8BA7A)
    if (congratsMessage != null) {
        val latestBadge = state.badges.firstOrNull()?.label ?: "专属认证标识"
        Column(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(HeikaRadii.group))
                .background(MaterialTheme.colorScheme.surface)
                .border(1.dp, goldAccent.copy(alpha = 0.38f), RoundedCornerShape(HeikaRadii.group))
                .padding(horizontal = 20.dp, vertical = 26.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                Modifier
                    .size(60.dp)
                    .clip(RoundedCornerShape(18.dp))
                    .background(goldAccent.copy(alpha = 0.16f))
                    .border(1.dp, goldAccent.copy(alpha = 0.42f), RoundedCornerShape(18.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(HeikaIcons.Shield, null, tint = goldAccent, modifier = Modifier.size(28.dp))
            }
            Text("恭喜完成认证", color = MaterialTheme.colorScheme.onSurface, fontSize = 19.sp, fontWeight = FontWeight.Bold)
            Text(
                congratsMessage ?: "已成功点亮「$latestBadge」",
                color = goldAccent,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                "你的认证标识已同步生效，将自动展示在公开主页与私信资料旁。",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 12.sp,
                lineHeight = 18.sp,
            )
            Button(
                onClick = { congratsMessage = null },
                modifier = Modifier.padding(top = 6.dp),
            ) {
                Text("查看我的认证标识")
            }
        }
        return
    }

    val displayError = localError ?: state.error?.let { formatFriendlyCertError(it) }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.group)).background(MaterialTheme.colorScheme.surface).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("输入管理员发放的认证码。兑换成功后，认证标识会显示在你的公开主页和私信资料旁。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
        OutlinedTextField(
            value = code,
            onValueChange = {
                code = it.replace(" ", "").uppercase().take(32)
                localError = null
            },
            modifier = Modifier.fillMaxWidth(),
            label = { Text("认证码") },
            placeholder = { Text("HEIKA-XXXX-XXXX-XXXX") },
            singleLine = true,
            isError = displayError != null,
        )
        Button(
            enabled = !state.saving && code.isNotBlank(),
            onClick = {
                val trimmed = code.trim()
                if (trimmed.length < 6) {
                    localError = "认证码长度不足，请完整粘贴后再试（形如 HEIKA-XXXX-XXXX-XXXX）"
                } else {
                    localError = null
                    submitted = true
                    profileViewModel.redeemCertificationCode(trimmed)
                    code = ""
                }
            },
        ) {
            Text(if (state.saving) "兑换中…" else "兑换认证")
        }
        displayError?.let { msg ->
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(MaterialTheme.colorScheme.error.copy(alpha = 0.12f))
                    .border(0.8.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.30f), RoundedCornerShape(10.dp))
                    .padding(horizontal = 11.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(msg, color = MaterialTheme.colorScheme.error, fontSize = 12.sp, lineHeight = 17.sp)
            }
        }
        HorizontalDivider()
        Text("我的认证标识", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        if (state.badges.isEmpty()) Text("暂时没有认证标识。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
        state.badges.forEach { badge ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                Icon(HeikaIcons.Shield, null, tint = goldAccent, modifier = Modifier.size(15.dp))
                Text(badge.label, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}

private val SettingGroups = listOf(
    "账号" to listOf(SettingsEntry("account", "账号与安全", HeikaIconRes.Profile), SettingsEntry("certification", "兑换认证码", HeikaIconRes.Shield), SettingsEntry("membership", "会员与支持", HeikaIconRes.StarOutline)),
    "偏好" to listOf(
        SettingsEntry("appearance", "外观与阅读", HeikaIconRes.Magic),
        SettingsEntry("notifications", "通知与消息", HeikaIconRes.Notifications),
        SettingsEntry("topics-followed", "已订阅话题", HeikaIconRes.Tag),
        SettingsEntry("storage", "存储与缓存", HeikaIconRes.Storage),
        SettingsEntry("playback", "播放与音频", HeikaIconRes.VolumeOn),
        SettingsEntry("downloads", "下载管理", HeikaIconRes.Download),
    ),
    // 装扮与工坊只在网页端编辑，APP 用统一容器打开，应用后原生底栏与卡片同步生效。
    "个性化" to listOf(
        SettingsEntry("decor-liquid-glass", "液态玻璃效果", HeikaIconRes.Magic),
        SettingsEntry("decor-bg-hub", "背景装扮", HeikaIconRes.Image),
        SettingsEntry("decor-bar", "底栏装扮", HeikaIconRes.Magic),
        SettingsEntry("decor-card", "卡片装扮", HeikaIconRes.Image),
        SettingsEntry("decor-gallery", "创意工坊", HeikaIconRes.StarOutline),
    ),
    "其他" to listOf(
        SettingsEntry("welcome-tour", "新人实景导览", HeikaIconRes.Magic),
        SettingsEntry("network-access", "网络访问检测", HeikaIconRes.Info),
        SettingsEntry("support", "客服中心", HeikaIconRes.Vip),
        SettingsEntry("about", "关于黑卡", HeikaIconRes.Info),
    ),
)

/* ---------- 统一的设置视觉：一级、二级、三级共用同一套行与卡片 ---------- */

@Composable
private fun PersonalizationBentoSection(onSection: (String) -> Unit) {
    val activeGlassLabel = com.heika.nativeapp.ui.LocalHeikaGlassPreset.current.label
    val cardShape = RoundedCornerShape(HeikaRadii.group)
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PersonalizationHeroCard(
                title = "液态玻璃",
                badge = activeGlassLabel,
                iconRes = HeikaIconRes.Magic,
                modifier = Modifier.weight(1f),
                onClick = { onSection("decor-liquid-glass") },
            )
            PersonalizationHeroCard(
                title = "背景装扮",
                badge = "5 场景",
                iconRes = HeikaIconRes.Image,
                modifier = Modifier.weight(1f),
                onClick = { onSection("decor-bg-hub") },
            )
        }
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            listOf(
                Triple("decor-bar", "底栏装扮", HeikaIconRes.Magic),
                Triple("decor-card", "卡片装扮", HeikaIconRes.Image),
                Triple("decor-gallery", "创意工坊", HeikaIconRes.StarOutline),
            ).forEach { (key, label, iconRes) ->
                val interaction = remember(key) { MutableInteractionSource() }
                val pressed by interaction.collectIsPressedAsState()
                Column(
                    Modifier
                        .weight(1f)
                        .clip(cardShape)
                        .background(MaterialTheme.colorScheme.surface)
                        .border(.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = .32f), cardShape)
                        .clickable(interactionSource = interaction, indication = null) { onSection(key) }
                        .padding(horizontal = 10.dp, vertical = 12.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    Box(
                        Modifier.size(30.dp).clip(RoundedCornerShape(9.dp))
                            .background(MaterialTheme.colorScheme.primary.copy(alpha = if (pressed) .18f else .10f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(painterResource(iconRes), null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(16.dp))
                    }
                    Text(label, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1)
                }
            }
        }
    }
}

@Composable
private fun PersonalizationHeroCard(
    title: String,
    badge: String,
    iconRes: Int,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val cardShape = RoundedCornerShape(HeikaRadii.group)
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    Column(
        modifier
            .clip(cardShape)
            .background(MaterialTheme.colorScheme.surface)
            .border(.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = if (pressed) .52f else .32f), cardShape)
            .clickable(interactionSource = interaction, indication = null, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(32.dp).clip(RoundedCornerShape(10.dp))
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = .12f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(painterResource(iconRes), null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(17.dp))
            }
            Text(
                badge,
                color = MaterialTheme.colorScheme.primary,
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(MaterialTheme.colorScheme.primary.copy(alpha = .10f))
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
        }
        Text(title, color = MaterialTheme.colorScheme.onSurface, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}

@Composable
internal fun SettingsGroupTitle(text: String) {
    Text(
        text,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        fontSize = 12.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.padding(start = 4.dp, top = 22.dp, bottom = 9.dp),
    )
}

@Composable
internal fun SettingsGroup(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    // 一级、二级、三级共用同一个容器：18dp 圆角 + 细描边 + 略亮底色，内部靠分割线区分行。
    val shape = RoundedCornerShape(HeikaRadii.group)
    Column(
        modifier
            .fillMaxWidth()
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = .32f), shape),
        content = content,
    )
}

@Composable
internal fun SettingsDivider(start: Dp = 56.dp) {
    HorizontalDivider(
        modifier = Modifier.padding(start = start),
        color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .42f),
    )
}

@Composable
internal fun SettingsRow(
    title: String,
    subtitle: String? = null,
    iconRes: Int,
    enabled: Boolean = true,
    showChevron: Boolean = true,
    trailing: (@Composable () -> Unit)? = null,
    highlightTitle: String? = null,
    onClick: (() -> Unit)? = null,
) {
    val focusQuery = LocalSettingsHighlight.current ?: highlightTitle
    val highlighted = isSettingsTitleMatch(title, focusQuery)
    val titleText = if (!highlightTitle.isNullOrBlank()) highlightedText(title, highlightTitle, MaterialTheme.colorScheme.primary) else AnnotatedString(title)
    Row(
        Modifier.fillMaxWidth()
            .heightIn(min = 58.dp)
            .then(if (highlighted) Modifier.background(MaterialTheme.colorScheme.primary.copy(alpha = .08f)) else Modifier)
            .then(if (onClick != null) Modifier.clickable(enabled) { onClick() } else Modifier)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            Modifier.size(30.dp).clip(RoundedCornerShape(9.dp))
                .background(MaterialTheme.colorScheme.primary.copy(alpha = if (enabled) .10f else .05f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                painterResource(iconRes), null,
                tint = MaterialTheme.colorScheme.primary.copy(alpha = if (enabled) .92f else .35f),
                modifier = Modifier.size(17.dp),
            )
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = titleText,
                color = when {
                    highlighted -> MaterialTheme.colorScheme.primary
                    enabled -> MaterialTheme.colorScheme.onSurface
                    else -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .6f)
                },
                fontSize = 14.sp,
                fontWeight = if (highlighted) FontWeight.SemiBold else FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (!subtitle.isNullOrBlank()) {
                Text(
                    subtitle,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 11.sp,
                    lineHeight = 15.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        when {
            trailing != null -> trailing()
            onClick != null && showChevron -> Icon(
                HeikaIcons.Forward, null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .55f),
                modifier = Modifier.size(17.dp),
            )
        }
    }
}

@Composable
fun SettingsScreen(
    onBack: () -> Unit,
    onSection: (String) -> Unit,
    onSearchResult: (section: String, focus: String) -> Unit = { section, _ -> onSection(section) },
) {
    val viewModel: SettingsViewModel = hiltViewModel()
    val adminAccess by viewModel.adminAccess.collectAsStateWithLifecycle()
    // 返回设置页时保留搜索词与滚动位置，避免点进二级项再回来又要重新输入。
    var query by rememberSaveable { mutableStateOf("") }
    val trimmedQuery = query.trim()
    val visibleGroups = remember(trimmedQuery) {
        if (trimmedQuery.isBlank()) SettingGroups
        else SettingGroups.mapNotNull { (heading, entries) ->
            val hits = entries.filter { entry ->
                entry.title.contains(trimmedQuery, ignoreCase = true) || heading.contains(trimmedQuery, ignoreCase = true)
            }
            if (hits.isEmpty()) null else heading to hits
        }
    }
    val searchHits = remember(trimmedQuery, adminAccess) {
        if (trimmedQuery.isBlank()) emptyList() else searchSettings(trimmedQuery, adminAccess == true)
    }
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        BackHeader("设置", onBack)
        SettingsSearchField(query = query, onQueryChange = { query = it.take(24) })
        LazyColumn(contentPadding = PaddingValues(start = 20.dp, top = 4.dp, end = 20.dp, bottom = 110.dp)) {
            if (trimmedQuery.isBlank()) {
                visibleGroups.forEach { (heading, entries) ->
                    item(key = "heading-$heading") { SettingsGroupTitle(heading) }
                    item(key = "group-$heading") {
                        val activeGlassLabel = com.heika.nativeapp.ui.LocalHeikaGlassPreset.current.label
                        SettingsGroup {
                            entries.forEachIndexed { index, entry ->
                                val badgeText = when (entry.key) {
                                    "decor-liquid-glass" -> if (activeGlassLabel == "2.3 Vision") "Beta 2.3 Vision" else "$activeGlassLabel · Beta"
                                    "decor-bg-hub" -> "5 场景"
                                    else -> null
                                }
                                SettingsRow(
                                    title = entry.title,
                                    iconRes = entry.iconRes,
                                    trailing = if (badgeText != null) {
                                        {
                                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                Text(badgeText, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                                                Icon(
                                                    HeikaIcons.Forward, null,
                                                    tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .55f),
                                                    modifier = Modifier.size(17.dp),
                                                )
                                            }
                                        }
                                    } else null,
                                ) { onSection(entry.key) }
                                if (index < entries.lastIndex) SettingsDivider()
                            }
                        }
                    }
                }
                if (adminAccess == true) {
                    item(key = "admin-heading") { SettingsGroupTitle("管理") }
                    item(key = "admin-entry") {
                        SettingsGroup {
                            SettingsRow(
                                "管理员中心",
                                subtitle = "网页版控制台 · 内容审核与运营",
                                iconRes = HeikaIconRes.Admin,
                                onClick = { onSection("admin") },
                            )
                        }
                    }
                }
            } else if (searchHits.isEmpty()) {
                item(key = "settings-empty-$trimmedQuery") {
                    Column(
                        Modifier.fillMaxWidth().padding(top = 48.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text("没有找到相关设置", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Text("换个关键词试试，如 通知、玻璃、缓存、触觉。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                    }
                }
            } else {
                item(key = "settings-result-count-$trimmedQuery") {
                    SettingsGroupTitle("找到 ${searchHits.size} 个设置项")
                }
                item(key = "settings-results-$trimmedQuery") {
                    SettingsGroup {
                        searchHits.forEachIndexed { index, entry ->
                            SettingsRow(
                                title = entry.title,
                                subtitle = entry.summary.ifBlank { entry.group },
                                iconRes = entry.iconRes,
                                trailing = {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text(entry.group, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp, maxLines = 1)
                                        Icon(
                                            HeikaIcons.Forward, null,
                                            tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .55f),
                                            modifier = Modifier.size(17.dp),
                                        )
                                    }
                                },
                                highlightTitle = trimmedQuery,
                            ) { onSearchResult(entry.section, entry.title) }
                            if (index < searchHits.lastIndex) SettingsDivider(start = 14.dp)
                        }
                    }
                }
            }
        }
    }
}

/** 搜索框统一做成与设置分组一致的圆角：开启玻璃时为液态玻璃，关闭时保留 18dp 圆角实底。 */
@Composable
private fun SettingsSearchField(query: String, onQueryChange: (String) -> Unit) {
    val glassEnabled = rememberHeikaLiquidGlassEnabled()
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val shape = RoundedCornerShape(HeikaRadii.group)
    val borderColor = if (focused) MaterialTheme.colorScheme.primary.copy(alpha = .55f)
    else MaterialTheme.colorScheme.outline.copy(alpha = .32f)
    HeikaLiquidGlassBox(
        hazeState = null,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 6.dp),
        tier = LiquidGlassTier.Navigation,
        shape = shape,
        contentPadding = PaddingValues(horizontal = 14.dp),
        contentAlignment = Alignment.CenterStart,
        borderColor = borderColor,
        shadowElevation = if (glassEnabled) 2.dp else 0.dp,
        refractionHeight = 6.dp,
        refractionAmount = 8.dp,
        dispersionAmount = 1.2.dp,
    ) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 46.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(
                HeikaIcons.Search,
                contentDescription = null,
                tint = if (focused) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.size(17.dp),
            )
            Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                if (query.isEmpty()) {
                    Text("搜索设置项，如 通知、玻璃、缓存", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp, maxLines = 1)
                }
                BasicTextField(
                    value = query,
                    onValueChange = onQueryChange,
                    singleLine = true,
                    textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp),
                    cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                    interactionSource = interaction,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                )
            }
            if (query.isNotEmpty()) {
                Box(
                    Modifier.size(28.dp).clip(androidx.compose.foundation.shape.CircleShape)
                        .clickable { onQueryChange("") },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        HeikaIcons.Close,
                        contentDescription = "清空搜索",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(15.dp),
                    )
                }
            }
        }
    }
}

private fun isSettingsTitleMatch(title: String, query: String?): Boolean {
    val q = query?.trim().orEmpty()
    if (q.isBlank()) return false
    return title.contains(q, ignoreCase = true) || q.contains(title, ignoreCase = true)
}

@Composable
private fun highlightedText(text: String, query: String, color: androidx.compose.ui.graphics.Color): AnnotatedString {
    val start = text.indexOf(query, ignoreCase = true)
    if (start < 0) return AnnotatedString(text)
    return buildAnnotatedString {
        append(text.substring(0, start))
        withStyle(SpanStyle(color = color, fontWeight = FontWeight.SemiBold)) {
            append(text.substring(start, start + query.length))
        }
        append(text.substring(start + query.length))
    }
}

@Composable
fun SettingsDetailScreen(
    section: String,
    focusQuery: String = "",
    onBack: () -> Unit,
    onAccount: () -> Unit,
    onEditProfile: () -> Unit,
    onMembership: () -> Unit,
    onSupport: () -> Unit,
    onAbout: () -> Unit,
    onNotifications: () -> Unit,
    onSection: (String) -> Unit,
    viewModel: SettingsViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current
    val theme by viewModel.theme.collectAsStateWithLifecycle()
    val layout by viewModel.feedLayout.collectAsStateWithLifecycle()
    val reading by viewModel.readingMode.collectAsStateWithLifecycle()
    val pageTransition by viewModel.pageTransition.collectAsStateWithLifecycle()
    val motionSettings by viewModel.motionSettings.collectAsStateWithLifecycle()
    val fontChoice by viewModel.fontChoice.collectAsStateWithLifecycle()
    val bodyTextScale by viewModel.bodyTextScale.collectAsStateWithLifecycle()
    val themeSchedule by viewModel.themeSchedule.collectAsStateWithLifecycle()
    val titleTextScale by viewModel.titleTextScale.collectAsStateWithLifecycle()
    val readingProgressVisible by viewModel.readingProgressVisible.collectAsStateWithLifecycle()
    val capacity by viewModel.imageCacheMb.collectAsStateWithLifecycle()
    val comments by viewModel.commentsEnabled.collectAsStateWithLifecycle()
    val creatorIncentive by viewModel.creatorIncentiveEnabled.collectAsStateWithLifecycle()
    val creatorMilestone by viewModel.creatorMilestoneEnabled.collectAsStateWithLifecycle()
    val creatorDailyMode by viewModel.creatorDailyMode.collectAsStateWithLifecycle()
    val dailyAutoEligible by viewModel.dailyAutoEligible.collectAsStateWithLifecycle()
    val daily30dViews by viewModel.daily30dViews.collectAsStateWithLifecycle()
    val notificationError by viewModel.notificationError.collectAsStateWithLifecycle()
    val notificationsLoading by viewModel.notificationsLoading.collectAsStateWithLifecycle()
    val cacheBytes by viewModel.cacheBytes.collectAsStateWithLifecycle()
    val cacheClearing by viewModel.cacheClearing.collectAsStateWithLifecycle()
    val bannerCacheBytes by viewModel.bannerCacheBytes.collectAsStateWithLifecycle()
    val bannerCacheClearing by viewModel.bannerCacheClearing.collectAsStateWithLifecycle()
    val volumeNormalize by remember(context) { AudioNormalizePrefs.enabledFlow(context) }.collectAsStateWithLifecycle()
    val videoMuteMode by remember(context) { AudioNormalizePrefs.videoMuteModeFlow(context) }.collectAsStateWithLifecycle()
    val message by viewModel.message.collectAsStateWithLifecycle()
    val bookmarksVisible by viewModel.bookmarksVisible.collectAsStateWithLifecycle()
    val privacyLoading by viewModel.privacyLoading.collectAsStateWithLifecycle()
    val privacyError by viewModel.privacyError.collectAsStateWithLifecycle()
    val privacyData by viewModel.privacyData.collectAsStateWithLifecycle()
    val recoveryCodes by viewModel.recoveryCodes.collectAsStateWithLifecycle()
    val recoveryCodesLoading by viewModel.recoveryCodesLoading.collectAsStateWithLifecycle()
    val securityData by viewModel.securityData.collectAsStateWithLifecycle()
    val securityLoading by viewModel.securityLoading.collectAsStateWithLifecycle()
    val securityBusy by viewModel.securityBusy.collectAsStateWithLifecycle()
    val totpSetup by viewModel.totpSetup.collectAsStateWithLifecycle()
    var pendingBetaEnable by remember { mutableStateOf(false) }
    var questionsDialogOpen by remember { mutableStateOf(false) }
    var pendingRevokeSession by remember { mutableStateOf<Pair<String, String>?>(null) }
    var pendingRenameSession by remember { mutableStateOf<Triple<String, String, String>?>(null) }
    var pendingRevokeAll by remember { mutableStateOf(false) }
    val phoneMasked by viewModel.phoneMasked.collectAsStateWithLifecycle()
    val phoneLoaded by viewModel.phoneLoaded.collectAsStateWithLifecycle()
    val phoneBusy by viewModel.phoneBusy.collectAsStateWithLifecycle()
    var phoneDialog by remember { mutableStateOf(false) }
    var phoneDraft by remember { mutableStateOf("") }
    var permissionRefresh by remember { mutableIntStateOf(0) }
    var pendingNotesPrivate by remember { mutableStateOf<Boolean?>(null) }
    var keepEnabled by remember { mutableStateOf(DmLocalKeep.isEnabled(context)) }
    var keepWifiOnly by remember { mutableStateOf(DmLocalKeep.isWifiOnly(context)) }
    var keepLimitMb by remember { mutableIntStateOf(DmLocalKeep.limitMb(context)) }
    var keepUsage by remember { mutableLongStateOf(DmLocalKeep.usageBytes(context)) }
    var recoveryConfirm by remember { mutableStateOf(false) }
    var recoveryCodesOpen by remember { mutableStateOf(false) }
    val notificationsAllowed = remember(context, permissionRefresh) { NotificationManagerCompat.from(context).areNotificationsEnabled() }
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { permissionRefresh++ }
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) permissionRefresh++ }
        lifecycle.lifecycle.addObserver(observer)
        onDispose { lifecycle.lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(section) {
        if (section == "notifications") viewModel.loadNotificationSettings()
        if (section == "storage") {
            viewModel.refreshCacheUsage()
            keepUsage = DmLocalKeep.usageBytes(context)
            keepEnabled = DmLocalKeep.isEnabled(context)
            keepWifiOnly = DmLocalKeep.isWifiOnly(context)
            keepLimitMb = DmLocalKeep.limitMb(context)
        }
        if (section.startsWith("privacy")) {
            viewModel.loadPrivacySettings()
            viewModel.loadSecurityCenter()
            viewModel.loadPhoneStatus()
        }
    }
    LaunchedEffect(recoveryCodes) { if (recoveryCodes.isNotEmpty()) recoveryCodesOpen = true }
    val title = SettingGroups.flatMap { it.second }.firstOrNull { it.key == section }?.title ?: when (section) {
        "account" -> "账号"
        "transition" -> "页面切换动画"
        "motion" -> "动效与材质"
        "font" -> "字体"
        "text-size" -> "阅读与字号"
        "body-size" -> "正文大小"
        "title-size" -> "标题大小"
        "privacy-devices" -> "登录与设备"
        "privacy-mfa" -> "二级验证（Beta）"
        "privacy-controls" -> "隐私与消息权限"
        "privacy-recovery" -> "账号恢复与安全"
        "privacy-dm" -> "私信接收范围"
        "privacy-security-guide" -> "黑卡安全保障"
        "privacy-blocked" -> "黑名单"
        "theme" -> "主题模式"
        "layout" -> "发现页布局"
        "reading" -> "阅读模式"
        "cache-capacity" -> "缓存容量"
        "playback" -> "播放与音频"
        "downloads" -> "下载管理"
        "certification" -> "兑换认证码"
        else -> "设置"
    }
    CompositionLocalProvider(LocalSettingsHighlight provides focusQuery.takeIf { it.isNotBlank() }) {
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        BackHeader(title, onBack)
        if (focusQuery.isNotBlank()) {
            Text(
                "已为你定位到「$focusQuery」，高亮项即搜索命中",
                color = MaterialTheme.colorScheme.primary,
                fontSize = 11.5.sp,
                modifier = Modifier.padding(start = 24.dp, end = 24.dp, top = 2.dp),
            )
        }
        if (section == "downloads") {
            DownloadsSettingsContent(modifier = Modifier.weight(1f))
        } else {
            LazyColumn(
                modifier = Modifier.weight(1f),
                contentPadding = PaddingValues(start = 20.dp, top = if (focusQuery.isBlank()) 12.dp else 8.dp, end = 20.dp, bottom = 110.dp),
            ) {
            when (section) {
                "certification" -> item { CertificationSettingsContent() }
                "account" -> {
                    item { SettingsGroupTitle("资料与权益") }
                    item {
                        SettingsGroup {
                            SettingsRow("编辑个人资料", "更新头像、昵称和简介", HeikaIconRes.Profile, onClick = onEditProfile)
                            SettingsDivider()
                            SettingsRow("会员与支持", "查看账号当前权益", HeikaIconRes.Vip, onClick = onMembership)
                        }
                    }
                    item { SettingsGroupTitle("安全与权限") }
                    item {
                        SettingsGroup {
                            SettingsRow("登录状态与账号切换", "查看当前登录状态、切换账号或退出", HeikaIconRes.Shield, onClick = onAccount)
                            SettingsDivider()
                            SettingsRow(
                                if (recoveryCodesLoading) "正在生成…" else "生成账号恢复码",
                                "生成后旧恢复码将失效，请妥善保存",
                                HeikaIconRes.Shield,
                                enabled = !recoveryCodesLoading,
                                onClick = { if (!recoveryCodesLoading) recoveryConfirm = true },
                            )
                            SettingsDivider()
                            SettingsRow("隐私与权限", "安全中心、可见性、私聊范围与安全提醒", HeikaIconRes.Privacy) { onSection("privacy") }
                        }
                    }
                    privacyError?.let { error -> item { SettingsHint(error, isError = true) } }
                }
                "membership" -> item {
                    SettingsGroup {
                        SettingsRow("会员与支持中心", "打开黑卡现有会员与支持页面", HeikaIconRes.Vip, onClick = onMembership)
                    }
                }
                "support" -> item {
                    SettingsGroup {
                        SettingsRow("客服中心", "自助答疑、人工客服与申诉入口", HeikaIconRes.Vip, onClick = onSupport)
                    }
                }
                "appearance" -> item {
                    SettingsGroup {
                        SettingsRow("主题模式", themeLabel(theme), HeikaIconRes.Magic) { onSection("theme") }
                        SettingsDivider()
                        SettingsRow("发现页布局", layoutLabel(layout), HeikaIconRes.List) { onSection("layout") }
                        SettingsDivider()
                        SettingsRow("阅读模式", readingLabel(reading), HeikaIconRes.Text) { onSection("reading") }
                        SettingsDivider()
                        SettingsRow("阅读与字号", "设置正文和标题的显示大小", HeikaIconRes.Font) { onSection("text-size") }
                        SettingsDivider()
                        SettingsRow("页面切换动画", transitionLabel(pageTransition), HeikaIconRes.Album) { onSection("transition") }
                        SettingsDivider()
                        SettingsRow("动效与材质", if (motionSettings.turboPerformance) "极速性能" else motionModeLabel(motionSettings.mode), HeikaIconRes.Magic) { onSection("motion") }
                        SettingsDivider()
                        SettingsRow("字体", if (fontChoice == "oppo_sans") "OPPO Sans 4.0" else "系统默认", HeikaIconRes.Font) { onSection("font") }
                    }
                }
                "theme" -> {
                    item {
                        ChoiceList(
                            SettingIconKey.THEME,
                            listOf("system" to "跟随系统", "light" to "浅色", "dark" to "深色", "schedule" to "定时切换"),
                            theme,
                            viewModel::setTheme,
                        )
                    }
                    if (theme == "schedule") {
                        item {
                            Column(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
                                    .background(MaterialTheme.colorScheme.surface)
                                    .padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Text("定时深浅切换时段", color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                Text(
                                    "当前规则：${String.format("%02d:00", themeSchedule.darkStartHour)} 进入深色，${String.format("%02d:00", themeSchedule.darkEndHour)} 恢复浅色。",
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 12.sp,
                                )
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    listOf(20, 21, 22, 23).forEach { hour ->
                                        val selected = themeSchedule.darkStartHour == hour
                                        Box(
                                            Modifier.weight(1f).clip(RoundedCornerShape(10.dp))
                                                .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surfaceVariant)
                                                .clickable { viewModel.setThemeSchedule(themeSchedule.copy(enabled = true, darkStartHour = hour)) }
                                                .padding(vertical = 8.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text("晚 ${hour}:00", color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontSize = 11.5.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal)
                                        }
                                    }
                                }
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    listOf(6, 7, 8, 9).forEach { hour ->
                                        val selected = themeSchedule.darkEndHour == hour
                                        Box(
                                            Modifier.weight(1f).clip(RoundedCornerShape(10.dp))
                                                .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surfaceVariant)
                                                .clickable { viewModel.setThemeSchedule(themeSchedule.copy(enabled = true, darkEndHour = hour)) }
                                                .padding(vertical = 8.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text("早 0${hour}:00", color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontSize = 11.5.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal)
                                        }
                                    }
                                }
                                Row(
                                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
                                        .clickable {
                                            val next = !themeSchedule.pairReadingBackground
                                            viewModel.setThemeSchedule(themeSchedule.copy(enabled = true, pairReadingBackground = next))
                                            if (next) {
                                                val isDarkNow = com.heika.nativeapp.ui.isScheduledDarkNow(themeSchedule)
                                                viewModel.setReadingBackground(
                                                    com.heika.nativeapp.ui.ReadingBackgroundConfig(
                                                        mode = "solid",
                                                        solidColorHex = if (isDarkNow) "#121316" else "#F8F5EE",
                                                    )
                                                )
                                            }
                                        }
                                        .padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Column(Modifier.weight(1f)) {
                                        Text("日夜联动阅读背景", color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                                        Text("白天自动配暖纸白，夜间自动配深墨黑", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                                    }
                                    Text(
                                        if (themeSchedule.pairReadingBackground) "已开启" else "未开启",
                                        color = if (themeSchedule.pairReadingBackground) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                            }
                        }
                    }
                }
                "layout" -> item { ChoiceList(SettingIconKey.LAYOUT, listOf("waterfall" to "信息流 · 双列瀑布流", "single" to "卡片单排 · 单列浏览"), layout, viewModel::setFeedLayout) }
                "reading" -> {
                    item { ChoiceList(SettingIconKey.READING, listOf("standard" to "标准", "focus" to "专注", "night" to "夜读"), reading, viewModel::setReadingMode) }
                    item { SettingsGroupTitle("阅读辅助") }
                    item {
                        SettingsGroup {
                            Row(
                                Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(horizontal = 14.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text("显示阅读进度条", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                                    Text("默认关闭；关闭后顶栏下方不留任何占位", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                                }
                                com.heika.nativeapp.ui.HeikaLiquidSwitch(checked = readingProgressVisible, onCheckedChange = viewModel::setReadingProgressVisible)
                            }
                        }
                    }
                }
                "motion" -> {
                    item { SettingsGroupTitle("极速性能与智能感知") }
                    item {
                        SettingsGroup {
                            SettingsToggleRow(
                                "极速性能模式",
                                "关闭液态玻璃折射与装饰动效，仅保留单层轻量模糊，降低发热与掉帧",
                                motionSettings.turboPerformance,
                                viewModel::setTurboPerformance,
                            )
                            SettingsDivider()
                            SettingsToggleRow(
                                "推进/返回页面景深模糊",
                                "默认关闭；开启后推进与返回时底层页面叠加模糊（需 Android 12+ 且关闭极速性能模式）",
                                motionSettings.depthTransitionBlur,
                                viewModel::setDepthTransitionBlur,
                            )
                            SettingsDivider()
                            SettingsToggleRow(
                                "智能提示与场景建议",
                                "低性能设备自动降级、省电/弱网/草稿/缓存与阅读进度智能提醒",
                                motionSettings.smartPrompts,
                                viewModel::setSmartPrompts,
                            )
                            SettingsDivider()
                            SettingsToggleRow(
                                "移动网络省流加载",
                                "蜂窝网络下降低封面与瀑布流图片解码清晰度",
                                motionSettings.dataSaver,
                                viewModel::setDataSaver,
                            )
                        }
                    }
                    item { SettingsGroupTitle("动效模式") }
                    item { ChoiceList(SettingIconKey.TRANSITION, listOf("enhanced" to "增强", "standard" to "标准", "reduce" to "极简"), motionSettings.mode, viewModel::setMotionMode) }
                    item { SettingsGroupTitle("动画速度") }
                    item { ChoiceList(SettingIconKey.TRANSITION, listOf("fast" to "快速", "standard" to "标准", "calm" to "舒适"), motionSettings.speed, viewModel::setMotionSpeed) }
                    item { SettingsGroupTitle("材质与反馈") }
                    item {
                        SettingsGroup {
                            SettingsToggleRow("液态玻璃基础层", "开启后保留单层模糊或完整折射效果", motionSettings.glass, viewModel::setMotionGlass)
                            SettingsDivider()
                            SettingsToggleRow("触觉反馈", "仅用于翻卡与关键确认", motionSettings.haptics, viewModel::setMotionHaptics)
                        }
                    }
                    item { SettingsHint("极速性能模式会在低配置或省电场景下优先保证跟手流畅度；关闭该模式即可恢复完整液态玻璃折射与 Q 弹动效。") }
                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            androidx.compose.material3.TextButton(onClick = viewModel::resetMotionSettings) { androidx.compose.material3.Text("恢复默认设置") }
                            androidx.compose.material3.TextButton(onClick = {
                                viewModel.resetSmartPrompts()
                                com.heika.nativeapp.ui.HeikaNoticeBus.show("已重置智能提示记录", com.heika.nativeapp.ui.HeikaNoticeKind.SUCCESS)
                            }) { androidx.compose.material3.Text("重置不再提示") }
                        }
                    }
                }
                "transition" -> {
                    item { SettingsGroupTitle("选择页面切换方式") }
                    item { ChoiceList(SettingIconKey.TRANSITION, listOf("shared" to "卡片连贯", "crossfade" to "叠化", "lift" to "上下浮"), pageTransition, viewModel::setPageTransition) }
                    item { SettingsHint("卡片连贯：封面与标题从卡片原位长成详情页，不是整页淡入淡出。") }
                }
                "font" -> {
                    item { SettingsGroupTitle("字体") }
                    item { ChoiceList(SettingIconKey.FONT, listOf("system" to "系统默认", "oppo_sans" to "OPPO Sans 4.0"), fontChoice, viewModel::setFontChoice) }
                    item { SettingsHint("OPPO Sans 4.0 随应用提供，字体版权归 OPPO。") }
                }
                "text-size" -> {
                    item {
                        SettingsGroup {
                            SettingsRow("正文大小", textSizeLabel(bodyTextScale), HeikaIconRes.Text) { onSection("body-size") }
                            SettingsDivider()
                            SettingsRow("标题大小", textSizeLabel(titleTextScale), HeikaIconRes.Font) { onSection("title-size") }
                        }
                    }
                    item { SettingsGroupTitle("预览") }
                    item {
                        Text(
                            "阅读与字号会立即应用于详情正文、评论正文和内容标题。",
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.group)).background(MaterialTheme.colorScheme.surface).padding(16.dp),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 14.sp * bodyTextScale,
                            lineHeight = 22.sp * bodyTextScale,
                        )
                    }
                }
                "body-size" -> item {
                    TextSizeChoiceList(
                        iconKey = SettingIconKey.READING,
                        selected = bodyTextScale,
                        title = false,
                        onSelect = viewModel::setBodyTextScale,
                    )
                }
                "title-size" -> item {
                    TextSizeChoiceList(
                        iconKey = SettingIconKey.FONT,
                        selected = titleTextScale,
                        title = true,
                        onSelect = viewModel::setTitleTextScale,
                    )
                }
                "notifications" -> {
                    item {
                        SettingsGroup {
                            SettingsRow(
                                "Android 系统通知",
                                if (notificationsAllowed) "系统通知权限已开启" else "系统通知权限未开启",
                                HeikaIconRes.Notifications,
                                onClick = { requestOrOpenNotificationPermission(context, permissionLauncher::launch) },
                            )
                        }
                    }
                    item { SettingsGroupTitle("站内通知偏好") }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                "评论与回复",
                                if (notificationsLoading) "正在读取网站账号偏好…" else "此开关与网站账号偏好同步",
                                HeikaIconRes.Notifications,
                                enabled = comments != null,
                                showChevron = false,
                                trailing = {
                                    com.heika.nativeapp.ui.HeikaLiquidSwitch(
                                        checked = comments == true,
                                        enabled = comments != null,
                                        onCheckedChange = { value ->
                                            viewModel.setCommentsEnabled(value)
                                            HeikaNoticeBus.showSelection("评论与回复提醒${if (value) "已开启" else "已关闭"}")
                                        },
                                    )
                                },
                            )
                            SettingsDivider()
                            SettingsRow(
                                "创作者激励通知",
                                "流量激励池结算、倍率变更与激励活动提醒",
                                HeikaIconRes.Sparkles,
                                enabled = creatorIncentive != null,
                                showChevron = false,
                                trailing = {
                                    com.heika.nativeapp.ui.HeikaLiquidSwitch(
                                        checked = creatorIncentive == true,
                                        enabled = creatorIncentive != null,
                                        onCheckedChange = { value ->
                                            viewModel.setCreatorIncentiveEnabled(value)
                                            HeikaNoticeBus.showSelection("创作者激励通知${if (value) "已开启" else "已关闭"}")
                                        },
                                    )
                                },
                            )
                            SettingsDivider()
                            SettingsRow(
                                "粉丝与作品里程碑",
                                "粉丝突破及作品爆款纪念提醒，可一键生成海报",
                                HeikaIconRes.Medal,
                                enabled = creatorMilestone != null,
                                showChevron = false,
                                trailing = {
                                    com.heika.nativeapp.ui.HeikaLiquidSwitch(
                                        checked = creatorMilestone == true,
                                        enabled = creatorMilestone != null,
                                        onCheckedChange = { value ->
                                            viewModel.setCreatorMilestoneEnabled(value)
                                            HeikaNoticeBus.showSelection("里程碑通知${if (value) "已开启" else "已关闭"}")
                                        },
                                    )
                                },
                            )
                            SettingsDivider()
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Box(
                                        Modifier.size(30.dp).clip(RoundedCornerShape(9.dp))
                                            .background(MaterialTheme.colorScheme.primary.copy(alpha = if (creatorDailyMode != null) .10f else .05f)),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            painterResource(HeikaIconRes.Content),
                                            null,
                                            tint = MaterialTheme.colorScheme.primary.copy(alpha = if (creatorDailyMode != null) .92f else .35f),
                                            modifier = Modifier.size(17.dp),
                                        )
                                    }
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(
                                            "创作者日报",
                                            color = if (creatorDailyMode != null) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .6f),
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                        Text(
                                            buildString {
                                                append("近 30 天曝光 ≥ 100 或昨日 ≥ 30 自动开启；当前 $daily30dViews")
                                                if (dailyAutoEligible) append("（已达标）")
                                            },
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            fontSize = 11.sp,
                                            lineHeight = 15.sp,
                                        )
                                    }
                                }
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.52f))
                                        .padding(3.dp),
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    listOf(
                                        "auto" to "自动",
                                        "on" to "开启",
                                        "off" to "关闭",
                                    ).forEach { (modeKey, modeLabel) ->
                                        val selected = creatorDailyMode == modeKey
                                        val enabled = creatorDailyMode != null
                                        Box(
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(34.dp)
                                                .clip(RoundedCornerShape(8.dp))
                                                .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.18f) else Color.Transparent)
                                                .border(
                                                    width = 0.7.dp,
                                                    color = if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.48f) else Color.Transparent,
                                                    shape = RoundedCornerShape(8.dp),
                                                )
                                                .clickable(enabled = enabled) {
                                                    if (creatorDailyMode != modeKey) {
                                                        viewModel.setCreatorDailyMode(modeKey)
                                                        HeikaNoticeBus.showSelection("创作者日报已设为「$modeLabel」")
                                                    }
                                                },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                modeLabel,
                                                color = when {
                                                    selected -> MaterialTheme.colorScheme.primary
                                                    enabled -> MaterialTheme.colorScheme.onSurfaceVariant
                                                    else -> MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.45f)
                                                },
                                                fontSize = 12.5.sp,
                                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                            )
                                        }
                                    }
                                }
                            }
                            SettingsDivider()
                            SettingsRow("通知中心", "查看站内通知与未读状态", HeikaIconRes.Notifications, onClick = onNotifications)
                        }
                    }
                    notificationError?.let { error ->
                        item {
                            Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(error, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, fontSize = 11.sp)
                                TextButton(onClick = { viewModel.loadNotificationSettings(force = true) }) { Text("重试") }
                            }
                        }
                    }
                    item { SettingsHint("以上偏好与网站账号实时同步；点赞、收藏与私信的独立开关将在后续版本开放。") }
                }
                "storage" -> {
                    item { SettingsGroupTitle("私聊内容本地保留") }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                "私聊图片与文件自动保留",
                                "浏览或收到的私聊图片、PDF、Word 自动保存到本机，线上过期清理后仍可查看",
                                HeikaIconRes.Storage,
                                showChevron = false,
                                trailing = {
                                    com.heika.nativeapp.ui.HeikaLiquidSwitch(
                                        checked = keepEnabled,
                                        onCheckedChange = {
                                            keepEnabled = it
                                            DmLocalKeep.setEnabled(context, it)
                                        },
                                    )
                                },
                            )
                            SettingsDivider()
                            SettingsRow(
                                "仅在 Wi-Fi 下自动下载",
                                "关闭后移动网络也会自动保留，请注意流量消耗",
                                HeikaIconRes.Storage,
                                enabled = keepEnabled,
                                showChevron = false,
                                trailing = {
                                    com.heika.nativeapp.ui.HeikaLiquidSwitch(
                                        checked = keepWifiOnly,
                                        onCheckedChange = {
                                            keepWifiOnly = it
                                            DmLocalKeep.setWifiOnly(context, it)
                                        },
                                    )
                                },
                            )
                            SettingsDivider()
                            SettingsRow(
                                "本地保留上限",
                                "当前已保留 ${formatBytes(keepUsage)} / ${keepLimitMb} MB · 超出后按最久未看自动淘汰",
                                HeikaIconRes.Storage,
                                showChevron = false,
                            )
                        }
                    }
                    item {
                        Column(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 6.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            DmLocalKeep.LIMIT_OPTIONS.chunked(2).forEach { pair ->
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    pair.forEach { mb ->
                                        val selected = mb == keepLimitMb
                                        Box(
                                            Modifier.weight(1f).clip(RoundedCornerShape(14.dp))
                                                .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .16f) else MaterialTheme.colorScheme.surface)
                                                .border(0.8.dp, if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .7f) else MaterialTheme.colorScheme.outline.copy(alpha = .28f), RoundedCornerShape(14.dp))
                                                .clickable {
                                                    keepLimitMb = mb
                                                    DmLocalKeep.setLimitMb(context, mb)
                                                    keepUsage = DmLocalKeep.usageBytes(context)
                                                }
                                                .padding(vertical = 11.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(if (mb >= 1024) "${mb / 1024} GB${if (mb == 1024) " · 默认" else ""}" else "$mb MB", color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontSize = 12.5.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium)
                                        }
                                    }
                                }
                            }
                            Text("自动保留默认上限 1 GB，可按需在 100 MB 至 2 GB 之间调整。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp)
                        }
                    }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                "清理本地保留",
                                "释放本机空间；清理后已过期的私聊内容将无法恢复",
                                HeikaIconRes.Storage,
                                onClick = {
                                    DmLocalKeep.clear(context)
                                    keepUsage = DmLocalKeep.usageBytes(context)
                                    viewModel.notifyMessage("已清理本地保留内容")
                                },
                            )
                        }
                    }
                    item { SettingsGroupTitle("缓存") }
                    item {
                        SettingsGroup {
                            SettingsRow("图片磁盘缓存", "${formatBytes(cacheBytes)} / $capacity MB", HeikaIconRes.Storage) { onSection("cache-capacity") }
                            SettingsDivider()
                            SettingsRow(
                                if (cacheClearing) "正在清理…" else "清理图片缓存",
                                "只清理可重新下载的图片，不影响翻卡记录、草稿与账号资料",
                                HeikaIconRes.Storage,
                                enabled = !cacheClearing,
                                onClick = { if (!cacheClearing) viewModel.clearImageCache() },
                            )
                            SettingsDivider()
                            SettingsRow("首页视频缓存", formatBytes(bannerCacheBytes), HeikaIconRes.Storage)
                            SettingsDivider()
                            SettingsRow(
                                if (bannerCacheClearing) "正在清理…" else "清理首页视频缓存",
                                "只清理轮播视频的本地片段，下次播放会按需重新缓存",
                                HeikaIconRes.Storage,
                                enabled = !bannerCacheClearing,
                                onClick = { if (!bannerCacheClearing) viewModel.clearBannerCache() },
                            )
                        }
                    }
                    message?.let { text -> item { SettingsHint(text, isError = false) } }
                }
                "cache-capacity" -> item { ChoiceList(SettingIconKey.STORAGE, listOf("256" to "256 MB", "512" to "512 MB"), capacity.toString(), onSelect = { viewModel.setCacheCapacity(it.toInt()) }) }
                "playback" -> {
                    item { SettingsGroupTitle("音频") }
                    item {
                        SettingsGroup {
                            SettingsToggleRow(
                                label = "音量自动均衡",
                                hint = "统一音乐与视频响度，减少切篇忽大忽小",
                                checked = volumeNormalize,
                                onChange = { AudioNormalizePrefs.setEnabled(context, it) },
                            )
                        }
                    }
                    item { SettingsHint("开启后将对轻声片段施加柔和的响度补偿（+2.5 dB），切换视频或文章配乐立即生效。") }
                    item { SettingsGroupTitle("视频流") }
                    item {
                        val muteHighlighted = isSettingsTitleMatch("进入视频流默认静音", LocalSettingsHighlight.current)
                        val muteOptions = listOf(
                            AudioNormalizePrefs.MUTE_MODE_REMEMBER to "记忆上次",
                            AudioNormalizePrefs.MUTE_MODE_ALWAYS_MUTED to "默认静音",
                            AudioNormalizePrefs.MUTE_MODE_ALWAYS_UNMUTED to "默认有声",
                        )
                        SettingsGroup {
                            Column(
                                Modifier
                                    .fillMaxWidth()
                                    .then(if (muteHighlighted) Modifier.background(MaterialTheme.colorScheme.primary.copy(alpha = .08f)) else Modifier)
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        "进入视频流默认静音",
                                        color = if (muteHighlighted) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                    Text(
                                        when (videoMuteMode) {
                                            AudioNormalizePrefs.MUTE_MODE_ALWAYS_MUTED -> "每次打开视频流默认静音"
                                            AudioNormalizePrefs.MUTE_MODE_ALWAYS_UNMUTED -> "每次打开视频流默认有声"
                                            else -> "沿用上次在视频流里手动切换的状态"
                                        },
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 11.5.sp,
                                    )
                                }
                                Row(
                                    Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f))
                                        .padding(3.dp),
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    muteOptions.forEach { (value, label) ->
                                        val selected = videoMuteMode == value
                                        Box(
                                            Modifier
                                                .weight(1f)
                                                .clip(RoundedCornerShape(8.dp))
                                                .background(if (selected) MaterialTheme.colorScheme.primary else Color.Transparent)
                                                .clickable {
                                                    if (!selected) {
                                                        AudioNormalizePrefs.setVideoMuteMode(context, value)
                                                        HeikaNoticeBus.show("设置已更新：$label", HeikaNoticeKind.SUCCESS)
                                                    }
                                                }
                                                .padding(vertical = 8.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                label,
                                                color = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 12.5.sp,
                                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                    item { SettingsHint("在视频流里每次手动切换静音或有声时，会自动更新「记忆上次」状态。") }
                }
                "privacy" -> {
                    val amber = androidx.compose.ui.graphics.Color(0xFFD6B271)
                    val green = androidx.compose.ui.graphics.Color(0xFF34D399)
                    val cleanPhone = phoneMasked?.takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
                    val bound = cleanPhone != null
                    val sessionsArr = securityData?.optJSONArray("sessions")
                    val sessionsCount = sessionsArr?.length() ?: 0
                    val mfaObj = securityData?.optJSONObject("mfa")
                    val mfaOn = mfaObj?.optBoolean("enabled", false) == true
                    val alertOn = mfaObj?.optBoolean("loginAlertEmail", true) ?: true
                    val recConfirmed = mfaObj?.optString("recoveryConfirmedAt")?.takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) } != null
                    val scoreCount = listOf(bound, alertOn, recConfirmed || recoveryCodes.isNotEmpty(), mfaOn).count { it }
                    val healthLabel = when {
                        scoreCount >= 4 -> "强化防护"
                        scoreCount >= 2 -> "良好防护"
                        else -> "基础防护"
                    }
                    val healthFraction = (scoreCount + 1) / 5f
                    val dm = privacyData?.optString("dm_permission").orEmpty().ifBlank { "everyone" }
                    val dmLabel = when (dm) {
                        "following" -> "我关注的人"
                        "mutual" -> "互相关注"
                        "nobody" -> "已关闭"
                        else -> "所有人"
                    }
                    val blockedCount = privacyData?.optJSONArray("blocked")?.length() ?: 0

                    item {
                        HeikaLiquidGlassBox(
                            hazeState = null,
                            modifier = Modifier.fillMaxWidth().clickable { if (!bound) onSection("privacy-devices") },
                            tier = LiquidGlassTier.Navigation,
                            shape = RoundedCornerShape(20.dp),
                            contentPadding = PaddingValues(18.dp),
                            borderColor = if (bound) MaterialTheme.colorScheme.outline.copy(alpha = .32f) else amber.copy(alpha = .44f),
                            shadowElevation = 4.dp,
                        ) {
                            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Box(
                                        Modifier.size(42.dp).clip(RoundedCornerShape(13.dp))
                                            .background((if (bound) green else amber).copy(alpha = .15f)),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(
                                            painterResource(HeikaIconRes.Shield),
                                            null,
                                            tint = if (bound) green else amber,
                                            modifier = Modifier.size(21.dp),
                                        )
                                    }
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Text(healthLabel, color = MaterialTheme.colorScheme.onBackground, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                                            Text(
                                                "${(healthFraction * 100).toInt()}%",
                                                color = if (bound) green else amber,
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold,
                                            )
                                        }
                                        Text(
                                            when {
                                                !phoneLoaded -> "正在检查账号安全状态…"
                                                bound -> "已绑定手机 $cleanPhone · 隐私与设备保护运行中"
                                                else -> "未绑定登录手机号，建议进入「登录与设备」尽快绑定。"
                                            },
                                            color = if (bound || !phoneLoaded) MaterialTheme.colorScheme.onSurfaceVariant else amber,
                                            fontSize = 12.sp,
                                            lineHeight = 17.sp,
                                        )
                                    }
                                }
                                Box(
                                    Modifier
                                        .fillMaxWidth()
                                        .height(6.dp)
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f)),
                                ) {
                                    Box(
                                        Modifier
                                            .fillMaxWidth(healthFraction)
                                            .fillMaxHeight()
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(if (bound) green else amber),
                                    )
                                }
                            }
                        }
                    }

                    item { SettingsGroupTitle("安全模块") }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                "登录与设备",
                                when {
                                    !phoneLoaded -> "手机号、活跃设备 IP 与安全动态"
                                    bound -> "手机 $cleanPhone · $sessionsCount 台活跃设备"
                                    else -> "未绑定手机号 · $sessionsCount 台活跃设备"
                                },
                                HeikaIconRes.Profile,
                                onClick = { onSection("privacy-devices") },
                            )
                            SettingsDivider()
                            SettingsRow(
                                "二级验证（Beta）",
                                if (mfaOn) "已开启二步验证" else "未开启 · 支持认证器 / 邮箱 / 2 道密保",
                                HeikaIconRes.Shield,
                                onClick = { onSection("privacy-mfa") },
                            )
                            SettingsDivider()
                            SettingsRow(
                                "隐私与消息权限",
                                "私聊：$dmLabel · 黑名单 $blockedCount 人",
                                HeikaIconRes.Messages,
                                onClick = { onSection("privacy-controls") },
                            )
                            SettingsDivider()
                            SettingsRow(
                                "账号恢复与安全",
                                if (recConfirmed || recoveryCodes.isNotEmpty()) "恢复码已确认 · 可重新生成" else "建议生成并离线备份恢复码",
                                HeikaIconRes.Gavel,
                                onClick = { onSection("privacy-recovery") },
                            )
                        }
                    }

                    item { SettingsGroupTitle("透明说明与帮助") }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                "黑卡安全保障",
                                "五层纵深防护说明：认证、RLS、上传校验与会话",
                                HeikaIconRes.Info,
                                onClick = { onSection("privacy-security-guide") },
                            )
                            SettingsDivider()
                            SettingsRow(
                                "安全常见问答与支持",
                                "二级验证、普通会话与异地登录排查指引",
                                HeikaIconRes.Notifications,
                                onClick = onMembership,
                            )
                        }
                    }

                    privacyError?.let { error ->
                        item {
                            Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(error, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, fontSize = 11.sp)
                                TextButton(onClick = { viewModel.loadPrivacySettings(force = true) }) { Text("重试") }
                            }
                        }
                    }
                }
                "privacy-devices" -> {
                    securityDevicesContent(
                        phoneMasked = phoneMasked,
                        phoneLoaded = phoneLoaded,
                        onBindPhone = { phoneDialog = true },
                        securityData = securityData,
                        securityLoading = securityLoading,
                        securityBusy = securityBusy,
                        onRevokeSession = { id, label -> pendingRevokeSession = id to label },
                        onRevokeOthers = { pendingRevokeAll = true },
                        onRenameSession = { sid, alias, deviceLabel ->
                            pendingRenameSession = Triple(sid, alias, deviceLabel)
                        },
                        onToggleLoginAlert = { enabled -> viewModel.setLoginAlertEmail(enabled) },
                    )
                }
                "privacy-mfa" -> {
                    securityMfaContent(
                        securityData = securityData,
                        securityBusy = securityBusy,
                        onToggleMfaBeta = { wantEnable ->
                            if (wantEnable) pendingBetaEnable = true
                            else viewModel.setMfaBetaEnabled(false)
                        },
                        onStartTotp = { viewModel.startTotpSetup() },
                        onDisableTotp = { viewModel.disableTotp() },
                        onToggleMethod = { key, enabled -> viewModel.toggleMfaMethod(key, enabled) },
                        onOpenQuestionsDialog = { questionsDialogOpen = true },
                    )
                }
                "privacy-controls" -> {
                    item { SettingsGroupTitle("隐私可见性") }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                "公开我的收藏",
                                if (privacyLoading) "正在读取账号设置…" else if (bookmarksVisible == true) "其他人可以在你的主页浏览收藏" else "目前仅自己可见",
                                HeikaIconRes.Privacy,
                                enabled = bookmarksVisible != null && !privacyLoading,
                                showChevron = false,
                                trailing = {
                                    com.heika.nativeapp.ui.HeikaLiquidSwitch(
                                        checked = bookmarksVisible == true,
                                        onCheckedChange = { viewModel.setBookmarksVisible(it) },
                                    )
                                },
                            )
                            SettingsDivider()
                            SettingsRow(
                                "作品仅自己可见",
                                if (privacyData?.optBoolean("notes_private") == true) "仅自己可见，管理员仍可审核" else "公开展示，其他用户可按社区规则访问",
                                HeikaIconRes.Image,
                                enabled = privacyData != null && !privacyLoading,
                                showChevron = false,
                                trailing = {
                                    com.heika.nativeapp.ui.HeikaLiquidSwitch(
                                        checked = privacyData?.optBoolean("notes_private") == true,
                                        onCheckedChange = { pendingNotesPrivate = it },
                                    )
                                },
                            )
                        }
                    }
                    item { SettingsGroupTitle("私聊与消息请求") }
                    item {
                        val dm = privacyData?.optString("dm_permission").orEmpty().ifBlank { "everyone" }
                        val dmLabel = when (dm) {
                            "following" -> "我关注的人"
                            "mutual" -> "互相关注"
                            "nobody" -> "关闭（仅保留已有会话）"
                            else -> "所有人"
                        }
                        SettingsGroup {
                            SettingsRow(
                                "私聊接收范围",
                                if (privacyLoading) "正在读取账号设置…" else "当前：$dmLabel",
                                HeikaIconRes.Messages,
                                enabled = privacyData != null,
                                onClick = { onSection("privacy-dm") },
                            )
                            SettingsDivider()
                            SettingsToggleRow(
                                "陌生人消息请求",
                                "开启后未互关用户的首条消息进入请求区，接受前限制外链与附件",
                                privacyData?.optBoolean("stranger_request") == true,
                            ) { viewModel.setPrivacyFlag("stranger_request", it) }
                        }
                    }
                    item { SettingsGroupTitle("安全提醒") }
                    item {
                        SettingsGroup {
                            val rows = listOf(
                                Triple("external_contact_notice", "站外联系方式提醒", "消息包含手机号、微信、境外平台等站外联系方式时显示提醒"),
                                Triple("privacy_notice", "隐私信息提醒", "发送或索要身份证、住址、银行卡、验证码等敏感信息前提醒"),
                                Triple("link_protection", "站外链接保护", "打开站外链接前显示真实域名与风险提示；关闭后普通外链直接打开"),
                                Triple("harassment_filter", "骚扰内容过滤", "对辱骂、威胁类消息显示警示与举报入口"),
                                Triple("enhanced_privacy", "加强隐私保护", "轻提醒升级为中风险并更早弹窗，同时在分享卡片中隐藏摘要"),
                            )
                            rows.forEachIndexed { index, (key, label, hint) ->
                                val default = key !in setOf("enhanced_privacy")
                                SettingsToggleRow(label, hint, privacyData?.optBoolean(key, default) ?: default) {
                                    viewModel.setPrivacyFlag(key, it)
                                }
                                if (index < rows.lastIndex) SettingsDivider()
                            }
                        }
                    }
                    item { SettingsHint("恶意链接、危险文件、严重诈骗、站外交易、冒充官方、凭证泄露、账号异常与未成年人保护属于核心防护，始终开启，无法通过提醒开关关闭。") }
                    item { SettingsGroupTitle("黑名单") }
                    item {
                        val blocked = privacyData?.optJSONArray("blocked")
                        SettingsGroup {
                            when {
                                blocked == null -> Box(Modifier.padding(16.dp)) { SettingsHint("登录后读取黑名单") }
                                blocked.length() == 0 -> Box(Modifier.padding(16.dp)) { Text("黑名单为空", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp) }
                                else -> {
                                    val people = (0 until blocked.length()).mapNotNull { blocked.optJSONObject(it) }
                                    people.forEachIndexed { index, person ->
                                        Row(
                                            Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(horizontal = 16.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                                        ) {
                                            Box(
                                                Modifier.size(30.dp).clip(RoundedCornerShape(9.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = .10f)),
                                                contentAlignment = Alignment.Center,
                                            ) { Icon(HeikaIcons.Block, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(17.dp)) }
                                            Text(person.optString("nickname", "探索者"), Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp)
                                            TextButton(onClick = { viewModel.unblockAccount(person.optString("id")) }) { Text("解除") }
                                        }
                                        if (index < people.lastIndex) SettingsDivider()
                                    }
                                }
                            }
                        }
                    }
                }
                "privacy-recovery" -> {
                    item { SettingsGroupTitle("账号恢复码") }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                if (recoveryCodesLoading) "正在生成…" else "生成账号恢复码",
                                "恢复码只显示一次；生成后旧恢复码立即失效，请离线保存",
                                HeikaIconRes.Shield,
                                enabled = !recoveryCodesLoading,
                                showChevron = false,
                                onClick = { if (!recoveryCodesLoading) recoveryConfirm = true },
                            )
                        }
                    }
                    item { SettingsHint("如果你计划开启二级验证（Beta），请务必先保存好一次性恢复码，以免更换手机或遗忘密保后无法登录。") }
                }
                "privacy-security-guide" -> securityGuideContent()
                "privacy-dm" -> item {
                    ChoiceList(
                        SettingIconKey.MESSAGES,
                        listOf("everyone" to "所有人", "following" to "我关注的人", "mutual" to "互相关注", "nobody" to "关闭"),
                        privacyData?.optString("dm_permission").orEmpty().ifBlank { "everyone" },
                        viewModel::setDmPermission,
                    )
                }
                "privacy-blocked" -> {
                    val blocked = privacyData?.optJSONArray("blocked")
                    if (blocked == null) item { SettingsHint("登录后读取黑名单") }
                    else if (blocked.length() == 0) item { SettingsHint("黑名单为空") }
                    else item {
                        SettingsGroup {
                            val people = (0 until blocked.length()).mapNotNull { blocked.optJSONObject(it) }
                            people.forEachIndexed { index, person ->
                                Row(
                                    Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(horizontal = 14.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Box(
                                        Modifier.size(30.dp).clip(RoundedCornerShape(9.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = .10f)),
                                        contentAlignment = Alignment.Center,
                                    ) { Icon(HeikaIcons.Block, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(17.dp)) }
                                    Text(person.optString("nickname", "探索者"), Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp)
                                    TextButton(onClick = { viewModel.unblockAccount(person.optString("id")) }) { Text("解除屏蔽") }
                                }
                                if (index < people.lastIndex) SettingsDivider()
                            }
                        }
                    }
                }
                "about" -> item {
                    SettingsGroup {
                        SettingsRow("关于黑卡", "版本、项目链接与意见反馈", HeikaIconRes.Info, onClick = onAbout)
                    }
                }
            }
        }
        }
    }
    }
    val mfaQuestionsArr = securityData?.optJSONObject("mfa")?.optJSONArray("securityQuestions")
    SecurityCenterDialogs(
        pendingBetaEnable = pendingBetaEnable,
        onDismissBetaEnable = { pendingBetaEnable = false },
        onConfirmBetaEnable = {
            pendingBetaEnable = false
            viewModel.setMfaBetaEnabled(true)
        },
        totpSetup = totpSetup,
        onDismissTotp = { viewModel.dismissTotpSetup() },
        onConfirmTotp = { code -> viewModel.confirmTotpSetup(code) },
        questionsDialogOpen = questionsDialogOpen,
        initialQ1 = mfaQuestionsArr?.optString(0).orEmpty(),
        initialQ2 = mfaQuestionsArr?.optString(1).orEmpty(),
        onDismissQuestions = { questionsDialogOpen = false },
        onSaveQuestions = { q1, a1, q2, a2 ->
            questionsDialogOpen = false
            viewModel.saveSecurityQuestions(q1, a1, q2, a2)
        },
        pendingRevoke = pendingRevokeSession,
        onDismissRevoke = { pendingRevokeSession = null },
        onConfirmRevoke = { sid ->
            pendingRevokeSession = null
            viewModel.revokeSecuritySession(sid)
        },
        pendingRevokeAll = pendingRevokeAll,
        onDismissRevokeAll = { pendingRevokeAll = false },
        onConfirmRevokeAll = {
            pendingRevokeAll = false
            viewModel.revokeOtherSecuritySessions()
        },
        pendingRename = pendingRenameSession,
        onDismissRename = { pendingRenameSession = null },
        onConfirmRename = { sid, alias ->
            pendingRenameSession = null
            viewModel.renameSecuritySession(sid, alias)
        },
    )
    pendingNotesPrivate?.let { value ->
        HeikaGlassDialog(
            title = "更新作品可见范围？",
            message = if (value) "已发布作品及关联媒体将设为仅自己可见。" else "已发布作品将按社区规则公开展示。",
            confirmText = "确认",
            onConfirm = { viewModel.setNotesPrivate(value); pendingNotesPrivate = null },
            onCancel = { pendingNotesPrivate = null },
        )
    }
    if (phoneDialog) HeikaAlertDialog(
        onDismissRequest = { if (!phoneBusy) phoneDialog = false },
        title = { Text(if (phoneMasked != null) "更换登录手机号" else "绑定登录手机号") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("手机号只作为登录账号，不会收到短信。当前未绑定手机号时，账号找回只能通过邮箱。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 17.sp)
                OutlinedTextField(
                    value = phoneDraft,
                    onValueChange = { phoneDraft = it.filter { ch -> ch.isDigit() || ch == ' ' || ch == '-' }.take(13) },
                    label = { Text("11 位手机号") },
                    singleLine = true,
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Phone),
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                )
            }
        },
        confirmButton = {
            TextButton(enabled = !phoneBusy && phoneDraft.isNotBlank(), onClick = { viewModel.bindPhone(phoneDraft) { phoneDialog = false; phoneDraft = "" } }) {
                Text(if (phoneBusy) "保存中…" else if (phoneMasked != null) "更换" else "绑定")
            }
        },
        dismissButton = { TextButton(enabled = !phoneBusy, onClick = { phoneDialog = false }) { Text("取消") } },
    )
    if (recoveryConfirm) HeikaGlassDialog(
        title = "生成新的恢复码？",
        message = "这会立即使之前生成的恢复码失效。新恢复码只显示一次，请安全保存。",
        confirmText = "生成",
        dismissible = !recoveryCodesLoading,
        loading = recoveryCodesLoading,
        onConfirm = { viewModel.generateRecoveryCodes(); recoveryConfirm = false },
        onCancel = { recoveryConfirm = false },
    )
    if (recoveryCodesOpen) HeikaAlertDialog(
        onDismissRequest = { recoveryCodesOpen = false; viewModel.clearRecoveryCodes() },
        title = { Text("账号恢复码") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text("请保存到安全位置。关闭后将无法再次查看。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                recoveryCodes.forEach { code -> Text(code, color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium) }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                clipboard.setPrimaryClip(android.content.ClipData.newPlainText("HEIKA 账号恢复码", recoveryCodes.joinToString("\n")))
                recoveryCodesOpen = false
                viewModel.clearRecoveryCodes()
            }) { Text("复制并关闭") }
        },
        dismissButton = { TextButton(onClick = { recoveryCodesOpen = false; viewModel.clearRecoveryCodes() }) { Text("关闭") } },
    )
}

@Composable
private fun SettingsHint(text: String, isError: Boolean = false) {
    Text(
        text,
        color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
        fontSize = 11.sp,
        lineHeight = 17.sp,
        modifier = Modifier.padding(start = 4.dp, end = 4.dp, top = 10.dp, bottom = 2.dp),
    )
}

@Composable
internal fun SettingsToggleRow(label: String, hint: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    val highlighted = isSettingsTitleMatch(label, LocalSettingsHighlight.current)
    Row(
        Modifier.fillMaxWidth()
            .then(if (highlighted) Modifier.background(MaterialTheme.colorScheme.primary.copy(alpha = .08f)) else Modifier)
            .heightIn(min = 64.dp).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(label, color = if (highlighted) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium)
            Text(hint, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
        }
        com.heika.nativeapp.ui.HeikaLiquidSwitch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun ChoiceList(iconKey: SettingIconKey, options: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit) {
    SettingsGroup {
        options.forEachIndexed { index, (value, title) ->
            val select = {
                if (selected != value) {
                    onSelect(value)
                    HeikaNoticeBus.show("设置已更新：$title", HeikaNoticeKind.SUCCESS)
                }
            }
            SettingsRow(
                title,
                iconRes = settingIcon(iconKey),
                showChevron = false,
                trailing = { RadioButton(selected = selected == value, onClick = select) },
                onClick = select,
            )
            if (index < options.lastIndex) SettingsDivider()
        }
    }
}

private fun transitionLabel(value: String) = when (value) {
    "crossfade" -> "叠化"
    "shared" -> "卡片连贯"
    else -> "上下浮"
}
private fun themeLabel(value: String) = when (value) { "light" -> "浅色"; "dark" -> "深色"; else -> "跟随系统" }
private fun layoutLabel(value: String) = if (value == "single") "卡片单排" else "信息流 · 双列瀑布流"
private fun readingLabel(value: String) = when (value) { "focus" -> "专注"; "night" -> "夜读"; else -> "标准" }
private fun motionModeLabel(value: String) = when (value) { "enhanced" -> "增强"; "reduce" -> "极简"; else -> "标准" }
private fun textSizeLabel(value: Float) = "${(value * 100).toInt()}%"

/** 无级字号：滑块即时生效，预览跟随，恢复默认不离开当前页。 */
@Composable
private fun TextSizeChoiceList(
    iconKey: SettingIconKey,
    selected: Float,
    title: Boolean,
    onSelect: (Float) -> Unit,
) {
    val minimum = 0.85f
    val maximum = if (title) 1.3f else 1.35f
    val previewTitle = 22.sp * (if (title) selected else 1f)
    val previewBody = 14.sp * (if (title) 1f else selected)
    Column(Modifier.fillMaxWidth()) {
        SettingsGroupTitle(if (title) "标题大小" else "正文大小")
        SettingsGroup {
            Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        Modifier.size(30.dp).clip(RoundedCornerShape(9.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = .10f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(painterResource(settingIcon(iconKey)), null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(17.dp))
                    }
                    Text(
                        "${(selected * 100).toInt()}%",
                        color = MaterialTheme.colorScheme.onSurface,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { if (selected != 1f) onSelect(1f) }) { Text("恢复默认", fontSize = 12.sp) }
                }
                androidx.compose.material3.Slider(
                    value = selected,
                    onValueChange = onSelect,
                    valueRange = minimum..maximum,
                    steps = 0,
                )
                Row(Modifier.fillMaxWidth()) {
                    Text("小", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp)
                    Text("拖动即时预览", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp, modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                    Text("大", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp)
                }
            }
        }
        Text(
            if (title) "标题预览" else "正文预览",
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 11.sp,
            modifier = Modifier.padding(top = 16.dp, bottom = 6.dp),
        )
        Text(
            if (title) "黑卡 HEIKA" else "阅读是一种长期主义。正文会随滑块无级缩放，行高按比例调整。",
            color = MaterialTheme.colorScheme.onBackground,
            fontSize = if (title) previewTitle else previewBody,
            lineHeight = (if (title) previewTitle else previewBody) * if (title) 1.32f else 1.72f,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

private enum class SettingIconKey { PROFILE, SECURITY, RECOVERY, MEMBERSHIP, THEME, LAYOUT, READING, TRANSITION, FONT, NOTIFICATIONS, STORAGE, PRIVACY, MESSAGES, BLOCK, INFO }

private fun settingIcon(key: SettingIconKey): Int = when (key) {
    SettingIconKey.PROFILE -> HeikaIconRes.Profile
    SettingIconKey.SECURITY, SettingIconKey.RECOVERY -> HeikaIconRes.Shield
    SettingIconKey.MEMBERSHIP -> HeikaIconRes.Vip
    SettingIconKey.THEME -> HeikaIconRes.Magic
    SettingIconKey.LAYOUT -> HeikaIconRes.List
    SettingIconKey.READING -> HeikaIconRes.Text
    SettingIconKey.TRANSITION -> HeikaIconRes.Album
    SettingIconKey.FONT -> HeikaIconRes.Font
    SettingIconKey.NOTIFICATIONS -> HeikaIconRes.Notifications
    SettingIconKey.STORAGE -> HeikaIconRes.Storage
    SettingIconKey.PRIVACY -> HeikaIconRes.Privacy
    SettingIconKey.MESSAGES -> HeikaIconRes.Messages
    SettingIconKey.BLOCK -> HeikaIconRes.Block
    SettingIconKey.INFO -> HeikaIconRes.Info
}
private fun requestOrOpenNotificationPermission(context: Context, launch: (String) -> Unit) {
    if (Build.VERSION.SDK_INT >= 33 && !NotificationManagerCompat.from(context).areNotificationsEnabled()) {
        val activity = context as? Activity
        if (activity != null && ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.POST_NOTIFICATIONS)) openNotificationSettings(context)
        else launch(Manifest.permission.POST_NOTIFICATIONS)
    } else openNotificationSettings(context)
}

private fun openNotificationSettings(context: Context) {
    val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
    runCatching { context.startActivity(intent) }.onFailure { openAppSettings(context) }
}

private fun openAppSettings(context: Context) {
    context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")))
}

private fun formatBytes(value: Long) = String.format(Locale.US, "%.1f MB", value / (1024f * 1024f))
