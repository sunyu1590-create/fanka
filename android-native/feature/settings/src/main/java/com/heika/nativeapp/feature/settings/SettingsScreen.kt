package com.heika.nativeapp.feature.settings

import androidx.compose.foundation.layout.statusBarsPadding
import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.StatFs
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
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
import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.feature.messages.DmLocalKeep
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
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
import com.heika.nativeapp.ui.HeikaFontCatalog
import com.heika.nativeapp.ui.HeikaFontDownloader
import com.heika.nativeapp.ui.HeikaGlassDialog
import com.heika.nativeapp.ui.HeikaI18n
import com.heika.nativeapp.ui.LocalCustomFontDescriptor
import com.heika.nativeapp.ui.RemoteFontDescriptor
import com.heika.nativeapp.ui.HeikaIconRes
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.feature.profile.ProfileViewModel
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.heikaPressScale
import com.heika.nativeapp.ui.performHeikaHaptic
import com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled
import com.heika.nativeapp.ui.rememberMotionReduced
import com.heika.nativeapp.ui.tr
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

data class SettingsEntry(val key: String, val title: String, val iconRes: Int)

private val LocalSettingsHighlight = compositionLocalOf<String?> { null }

private fun formatFriendlyCertError(raw: String): String {
    val cleaned = raw
        .replace(Regex("^HEIKA\\s+API\\s+[A-Z]+\\s+\\S+\\s+返回\\s+HTTP\\s+\\d+[：:]\\s*"), "")
        .replace(Regex("^HTTP\\s+\\d+[：:]\\s*"), "")
        .trim()
    return when {
        cleaned.isBlank() -> HeikaLocale.t("认证码校验未通过，请核对后重试")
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
        val latestBadge = state.badges.firstOrNull()?.label ?: HeikaLocale.t("专属认证标识")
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
            Text(HeikaLocale.t("恭喜完成认证"), color = MaterialTheme.colorScheme.onSurface, fontSize = 19.sp, fontWeight = FontWeight.Bold)
            Text(
                congratsMessage ?: HeikaLocale.t("已成功点亮「$latestBadge」"),
                color = goldAccent,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                HeikaLocale.t("你的认证标识已同步生效，将自动展示在公开主页与私信资料旁。"),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 12.sp,
                lineHeight = 18.sp,
            )
            Button(
                onClick = { congratsMessage = null },
                modifier = Modifier.padding(top = 6.dp),
            ) {
                Text(HeikaLocale.t("查看我的认证标识"))
            }
        }
        return
    }

    val displayError = localError ?: state.error?.let { formatFriendlyCertError(it) }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.group)).background(MaterialTheme.colorScheme.surface).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(HeikaLocale.t("输入管理员发放的认证码。兑换成功后，认证标识会显示在你的公开主页和私信资料旁。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
        OutlinedTextField(
            value = code,
            onValueChange = {
                code = it.replace(" ", "").uppercase().take(32)
                localError = null
            },
            modifier = Modifier.fillMaxWidth(),
            label = { Text(HeikaLocale.t("认证码")) },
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
            Text(if (state.saving) HeikaLocale.t("兑换中…") else HeikaLocale.t("兑换认证"))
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
        Text(HeikaLocale.t("我的认证标识"), color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        if (state.badges.isEmpty()) Text(HeikaLocale.t("暂时没有认证标识。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
        state.badges.forEach { badge ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                Icon(HeikaIcons.Shield, null, tint = goldAccent, modifier = Modifier.size(15.dp))
                Text(badge.label, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}

private val SettingGroups = listOf(
    "账号" to listOf(SettingsEntry("account", HeikaLocale.t("账号与安全"), HeikaIconRes.Profile), SettingsEntry("certification", HeikaLocale.t("兑换认证码"), HeikaIconRes.Shield), SettingsEntry("membership", HeikaLocale.t("会员与支持"), HeikaIconRes.StarOutline)),
    "偏好" to listOf(
        SettingsEntry("appearance", HeikaLocale.t("外观与阅读"), HeikaIconRes.Magic),
        SettingsEntry("notifications", HeikaLocale.t("通知与消息"), HeikaIconRes.Notifications),
        SettingsEntry("topics-followed", HeikaLocale.t("已订阅话题"), HeikaIconRes.Tag),
        SettingsEntry("storage", HeikaLocale.t("存储与缓存"), HeikaIconRes.Storage),
        SettingsEntry("playback", HeikaLocale.t("播放与音频"), HeikaIconRes.VolumeOn),
        SettingsEntry("downloads", HeikaLocale.t("下载管理"), HeikaIconRes.Download),
    ),
    // 装扮与工坊只在网页端编辑，APP 用统一容器打开，应用后原生底栏与卡片同步生效。
    "个性化" to listOf(
        SettingsEntry("decor-liquid-glass", HeikaLocale.t("液态玻璃效果"), HeikaIconRes.Magic),
        SettingsEntry("decor-bg-hub", HeikaLocale.t("背景装扮"), HeikaIconRes.Image),
        SettingsEntry("decor-bar", HeikaLocale.t("底栏装扮"), HeikaIconRes.Magic),
        SettingsEntry("decor-card", HeikaLocale.t("卡片装扮"), HeikaIconRes.Image),
        SettingsEntry("decor-gallery", HeikaLocale.t("创意工坊"), HeikaIconRes.StarOutline),
    ),
    "其他" to listOf(
        SettingsEntry("welcome-tour", HeikaLocale.t("新人实景导览"), HeikaIconRes.Magic),
        SettingsEntry("network-access", HeikaLocale.t("网络访问检测"), HeikaIconRes.Info),
        SettingsEntry("support", HeikaLocale.t("客服中心"), HeikaIconRes.Vip),
        SettingsEntry("about", HeikaLocale.t("关于黑卡"), HeikaIconRes.Info),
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
                title = HeikaLocale.t("液态玻璃"),
                badge = activeGlassLabel,
                iconRes = HeikaIconRes.Magic,
                modifier = Modifier.weight(1f),
                onClick = { onSection("decor-liquid-glass") },
            )
            PersonalizationHeroCard(
                title = HeikaLocale.t("背景装扮"),
                badge = HeikaLocale.t("5 场景"),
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
                Triple("decor-bar", HeikaLocale.t("底栏装扮"), HeikaIconRes.Magic),
                Triple("decor-card", HeikaLocale.t("卡片装扮"), HeikaIconRes.Image),
                Triple("decor-gallery", HeikaLocale.t("创意工坊"), HeikaIconRes.StarOutline),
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
        HeikaLocale.t(text),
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
    val displayTitle = HeikaLocale.t(title)
    val displaySubtitle = subtitle?.let { HeikaLocale.t(it) }
    val highlighted = isSettingsTitleMatch(title, focusQuery) || isSettingsTitleMatch(displayTitle, focusQuery)
    val titleText = if (!highlightTitle.isNullOrBlank()) highlightedText(displayTitle, highlightTitle, MaterialTheme.colorScheme.primary) else AnnotatedString(displayTitle)
    val interactionSource = remember { MutableInteractionSource() }
    Row(
        Modifier.fillMaxWidth()
            .heightIn(min = 58.dp)
            .then(if (onClick != null && enabled) Modifier.heikaPressScale(interactionSource, pressedScale = 0.985f) else Modifier)
            .then(if (highlighted) Modifier.background(MaterialTheme.colorScheme.primary.copy(alpha = .08f)) else Modifier)
            .then(
                if (onClick != null) {
                    Modifier.clickable(
                        interactionSource = interactionSource,
                        indication = LocalIndication.current,
                        enabled = enabled,
                    ) { onClick() }
                } else {
                    Modifier
                },
            )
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
            if (!displaySubtitle.isNullOrBlank()) {
                Text(
                    displaySubtitle,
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
        BackHeader(HeikaLocale.t("设置"), onBack)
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
                                    "decor-bg-hub" -> HeikaLocale.t("5 场景")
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
                    item(key = "admin-heading") { SettingsGroupTitle(HeikaLocale.t("管理")) }
                    item(key = "admin-entry") {
                        SettingsGroup {
                            SettingsRow(
                                HeikaLocale.t("管理员中心"),
                                subtitle = HeikaLocale.t("网页版控制台 · 内容审核与运营"),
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
                        Text(HeikaLocale.t("没有找到相关设置"), color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Text(HeikaLocale.t("换个关键词试试，如 通知、玻璃、缓存、触觉。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                    }
                }
            } else {
                item(key = "settings-result-count-$trimmedQuery") {
                    SettingsGroupTitle(HeikaLocale.t("找到 ${searchHits.size} 个设置项"))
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
                    Text(HeikaLocale.t("搜索设置项，如 通知、玻璃、缓存"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp, maxLines = 1)
                }
                BasicTextField(
                    value = query,
                    onValueChange = onQueryChange,
                    singleLine = true,
                    textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontFamily = LocalTextStyle.current.fontFamily),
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
                        contentDescription = HeikaLocale.t("清空搜索"),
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
    val haptics = LocalHapticFeedback.current
    val motion = LocalHeikaMotion.current
    val isDarkTheme = LocalHeikaDark.current
    val storagePrimaryColor = MaterialTheme.colorScheme.primary
    val reducedMotion = motion.turboPerformance || HeikaMotion.normalizeMode(motion.mode) == "reduce"
    val motionReducedForFonts = rememberMotionReduced()
    val theme by viewModel.theme.collectAsStateWithLifecycle()
    val appLanguage by viewModel.appLanguage.collectAsStateWithLifecycle()
    val layout by viewModel.feedLayout.collectAsStateWithLifecycle()
    val reading by viewModel.readingMode.collectAsStateWithLifecycle()
    val pageTransition by viewModel.pageTransition.collectAsStateWithLifecycle()
    val motionSettings by viewModel.motionSettings.collectAsStateWithLifecycle()
    val fontChoice by viewModel.fontChoice.collectAsStateWithLifecycle()
    val fontManifest by viewModel.fontManifest.collectAsStateWithLifecycle()
    val fontManifestLoading by viewModel.fontManifestLoading.collectAsStateWithLifecycle()
    val downloadedFontIds by viewModel.downloadedFontIds.collectAsStateWithLifecycle()
    val customFonts by viewModel.customFonts.collectAsStateWithLifecycle()
    val fontImporting by viewModel.fontImporting.collectAsStateWithLifecycle()
    val fontDownloadProgress by viewModel.fontDownloadProgress.collectAsStateWithLifecycle()
    val fontCacheBytes by viewModel.fontCacheBytes.collectAsStateWithLifecycle()
    val cloudFontCacheBytes by viewModel.cloudFontCacheBytes.collectAsStateWithLifecycle()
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
    val fontCacheClearing by viewModel.fontCacheClearing.collectAsStateWithLifecycle()
    val allCacheClearing by viewModel.allCacheClearing.collectAsStateWithLifecycle()
    val volumeNormalize by remember(context) { AudioNormalizePrefs.enabledFlow(context) }.collectAsStateWithLifecycle()
    val videoMuteMode by remember(context) { AudioNormalizePrefs.videoMuteModeFlow(context) }.collectAsStateWithLifecycle()
    val message by viewModel.message.collectAsStateWithLifecycle()
    val bookmarksVisible by viewModel.bookmarksVisible.collectAsStateWithLifecycle()
    val privacyLoading by viewModel.privacyLoading.collectAsStateWithLifecycle()
    val privacyError by viewModel.privacyError.collectAsStateWithLifecycle()
    val privacyData by viewModel.privacyData.collectAsStateWithLifecycle()
    val recoveryCodes by viewModel.recoveryCodes.collectAsStateWithLifecycle()
    val recoveryCodesLoading by viewModel.recoveryCodesLoading.collectAsStateWithLifecycle()
    val recoveryStepUpOpen by viewModel.recoveryStepUpOpen.collectAsStateWithLifecycle()
    val recoveryStepUpHint by viewModel.recoveryStepUpHint.collectAsStateWithLifecycle()
    val recoveryStepUpError by viewModel.recoveryStepUpError.collectAsStateWithLifecycle()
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
    var clearFontCacheConfirm by remember { mutableStateOf(false) }
    var clearAllCacheConfirm by remember { mutableStateOf(false) }
    var clearKeepConfirm by remember { mutableStateOf(false) }
    var deviceStorage by remember { mutableStateOf(DeviceStorageStats()) }
    var fontImportError by remember { mutableStateOf<String?>(null) }
    var renameTargetFont by remember { mutableStateOf<LocalCustomFontDescriptor?>(null) }
    var renameFontDraft by remember { mutableStateOf("") }
    var deleteTargetCustomFont by remember { mutableStateOf<LocalCustomFontDescriptor?>(null) }
    val localFontPickerLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            performHeikaHaptic(haptics, motion.haptics)
            viewModel.importLocalFont(uri) { err ->
                fontImportError = err
            }
        }
    }
    val notificationsAllowed = remember(context, permissionRefresh) { NotificationManagerCompat.from(context).areNotificationsEnabled() }
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { permissionRefresh++ }
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) permissionRefresh++ }
        lifecycle.lifecycle.addObserver(observer)
        onDispose { lifecycle.lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(section) {
        if (section == "notifications") viewModel.loadNotificationSettings()
        if (section == "font") viewModel.refreshFontState(fetchRemote = true)
        if (section == "storage") {
            viewModel.refreshCacheUsage()
            viewModel.refreshFontState(fetchRemote = false)
            keepUsage = DmLocalKeep.usageBytes(context)
            keepEnabled = DmLocalKeep.isEnabled(context)
            keepWifiOnly = DmLocalKeep.isWifiOnly(context)
            keepLimitMb = DmLocalKeep.limitMb(context)
        }
        if (section == "account") {
            viewModel.loadSecurityCenter()
            viewModel.clearPrivacyError()
        }
        if (section.startsWith("privacy")) {
            viewModel.clearPrivacyError()
            viewModel.loadPrivacySettings()
            viewModel.loadSecurityCenter()
            viewModel.loadPhoneStatus()
        }
    }
    LaunchedEffect(section, cacheBytes, bannerCacheBytes, fontCacheBytes, keepUsage) {
        if (section == "storage") {
            deviceStorage = withContext(Dispatchers.IO) {
                runCatching {
                    val fs = StatFs(context.filesDir.absolutePath)
                    DeviceStorageStats(
                        totalBytes = fs.totalBytes.coerceAtLeast(0L),
                        availableBytes = fs.availableBytes.coerceAtLeast(0L),
                    )
                }.getOrDefault(DeviceStorageStats())
            }
        }
    }
    LaunchedEffect(recoveryCodes) { if (recoveryCodes.isNotEmpty()) recoveryCodesOpen = true }
    val title = when (section) {
        "storage" -> tr("存储与缓存", "Storage & Cache")
        "language" -> tr("语言 / Language", "Language")
        else -> SettingGroups.flatMap { it.second }.firstOrNull { it.key == section }?.title
    } ?: when (section) {
        "account" -> HeikaLocale.t("账号")
        "transition" -> HeikaLocale.t("页面切换动画")
        "motion" -> HeikaLocale.t("动效与材质")
        "font" -> HeikaLocale.t("字体")
        "text-size" -> HeikaLocale.t("阅读与字号")
        "body-size" -> HeikaLocale.t("正文大小")
        "title-size" -> HeikaLocale.t("标题大小")
        "privacy-devices" -> HeikaLocale.t("登录与设备")
        "privacy-mfa" -> HeikaLocale.t("二级验证（Beta）")
        "privacy-controls" -> HeikaLocale.t("隐私与消息权限")
        "privacy-recovery" -> HeikaLocale.t("账号恢复与安全")
        "privacy-dm" -> HeikaLocale.t("私信接收范围")
        "privacy-security-guide" -> HeikaLocale.t("黑卡安全保障")
        "privacy-blocked" -> HeikaLocale.t("黑名单")
        "theme" -> HeikaLocale.t("主题模式")
        "layout" -> HeikaLocale.t("发现页布局")
        "reading" -> HeikaLocale.t("阅读模式")
        "cache-capacity" -> tr("缓存容量", "Cache Capacity")
        "playback" -> HeikaLocale.t("播放与音频")
        "downloads" -> HeikaLocale.t("下载管理")
        "certification" -> HeikaLocale.t("兑换认证码")
        else -> HeikaLocale.t("设置")
    }
    val sectionStack = remember { mutableListOf(section) }
    val isBackNavigation = remember(section) {
        val existingIndex = sectionStack.lastIndexOf(section)
        when {
            sectionStack.size >= 2 && existingIndex >= 0 && existingIndex < sectionStack.lastIndex -> {
                while (sectionStack.size > existingIndex + 1) {
                    sectionStack.removeAt(sectionStack.lastIndex)
                }
                true
            }
            else -> {
                val prev = sectionStack.lastOrNull()
                if (prev != section) sectionStack.add(section)
                prev != null && sectionDepth(section) < sectionDepth(prev)
            }
        }
    }
    CompositionLocalProvider(LocalSettingsHighlight provides focusQuery.takeIf { it.isNotBlank() }) {
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        BackHeader(title, onBack)
        if (focusQuery.isNotBlank()) {
            Text(
                HeikaLocale.t("已为你定位到「$focusQuery」，高亮项即搜索命中"),
                color = MaterialTheme.colorScheme.primary,
                fontSize = 11.5.sp,
                modifier = Modifier.padding(start = 24.dp, end = 24.dp, top = 2.dp),
            )
        }
        AnimatedContent(
            targetState = section,
            modifier = Modifier.weight(1f),
            transitionSpec = {
                if (reducedMotion) {
                    (fadeIn(tween(0)) togetherWith fadeOut(tween(0))) using SizeTransform(clip = false)
                } else {
                    val enterMs = HeikaMotion.scaled(280, motion.mode, motion.speed)
                    val exitMs = HeikaMotion.scaled(180, motion.mode, motion.speed)
                    val forward = !isBackNavigation
                    (
                        slideInHorizontally(tween(enterMs, easing = HeikaMotion.iosSheet)) { w ->
                            if (forward) (w * 0.24f).toInt() else -(w * 0.24f).toInt()
                        } + fadeIn(tween(enterMs, easing = HeikaMotion.iosSheet)) togetherWith
                            slideOutHorizontally(tween(exitMs, easing = HeikaMotion.closeEasing)) { w ->
                                if (forward) -(w * 0.16f).toInt() else (w * 0.16f).toInt()
                            } + fadeOut(tween(exitMs, easing = HeikaMotion.closeEasing))
                        ) using SizeTransform(clip = false)
                }
            },
            label = "settings-section-transition",
        ) { currentSection ->
        if (currentSection == "downloads") {
            DownloadsSettingsContent(modifier = Modifier.fillMaxSize())
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 20.dp, top = if (focusQuery.isBlank()) 12.dp else 8.dp, end = 20.dp, bottom = 110.dp),
            ) {
            when (currentSection) {
                "certification" -> item { CertificationSettingsContent() }
                "account" -> {
                    item { SettingsGroupTitle(HeikaLocale.t("资料与权益")) }
                    item {
                        SettingsGroup {
                            SettingsRow(HeikaLocale.t("编辑个人资料"), HeikaLocale.t("更新头像、昵称和简介"), HeikaIconRes.Profile, onClick = onEditProfile)
                            SettingsDivider()
                            SettingsRow(HeikaLocale.t("会员与支持"), HeikaLocale.t("查看账号当前权益"), HeikaIconRes.Vip, onClick = onMembership)
                        }
                    }
                    item { SettingsGroupTitle(HeikaLocale.t("安全与权限")) }
                    item {
                        SettingsGroup {
                            SettingsRow(HeikaLocale.t("登录状态与账号切换"), HeikaLocale.t("查看当前登录状态、切换账号或退出"), HeikaIconRes.Shield, onClick = onAccount)
                            SettingsDivider()
                            SettingsRow(
                                if (recoveryCodesLoading) HeikaLocale.t("正在生成…") else "生成账号恢复码",
                                "生成后旧恢复码将失效，请妥善保存",
                                HeikaIconRes.Shield,
                                enabled = !recoveryCodesLoading,
                                onClick = { if (!recoveryCodesLoading) recoveryConfirm = true },
                            )
                            SettingsDivider()
                            SettingsRow(HeikaLocale.t("隐私与权限"), HeikaLocale.t("安全中心、可见性、私聊范围与安全提醒"), HeikaIconRes.Privacy) { onSection("privacy") }
                        }
                    }
                    privacyError?.let { error -> item { SettingsHint(error, isError = true) } }
                }
                "membership" -> item {
                    SettingsGroup {
                        SettingsRow(HeikaLocale.t("会员与支持中心"), HeikaLocale.t("打开黑卡现有会员与支持页面"), HeikaIconRes.Vip, onClick = onMembership)
                    }
                }
                "support" -> item {
                    SettingsGroup {
                        SettingsRow(HeikaLocale.t("客服中心"), HeikaLocale.t("自助答疑、人工客服与申诉入口"), HeikaIconRes.Vip, onClick = onSupport)
                    }
                }
                "appearance" -> item {
                    SettingsGroup {
                        SettingsRow(HeikaLocale.t("主题模式"), themeLabel(theme), HeikaIconRes.Magic) { onSection("theme") }
                        SettingsDivider()
                        SettingsRow(HeikaLocale.t("发现页布局"), layoutLabel(layout), HeikaIconRes.List) { onSection("layout") }
                        SettingsDivider()
                        SettingsRow(HeikaLocale.t("阅读模式"), readingLabel(reading), HeikaIconRes.Text) { onSection("reading") }
                        SettingsDivider()
                        SettingsRow(HeikaLocale.t("阅读与字号"), HeikaLocale.t("设置正文和标题的显示大小"), HeikaIconRes.Font) { onSection("text-size") }
                        SettingsDivider()
                        SettingsRow(HeikaLocale.t("页面切换动画"), transitionLabel(pageTransition), HeikaIconRes.Album) { onSection("transition") }
                        SettingsDivider()
                        SettingsRow(HeikaLocale.t("动效与材质"), if (motionSettings.turboPerformance) HeikaLocale.t("极速性能") else motionModeLabel(motionSettings.mode), HeikaIconRes.Magic) { onSection("motion") }
                        SettingsDivider()
                        SettingsRow(HeikaLocale.t("字体"), HeikaFontCatalog.displayName(fontChoice), HeikaIconRes.Font) { onSection("font") }
                        SettingsDivider()
                        SettingsRow(tr("语言 / Language", "Language"), HeikaLocale.modeLabel(appLanguage), HeikaIconRes.Globe) { onSection("language") }
                    }
                }
                "language" -> {
                    item {
                        ChoiceList(
                            SettingIconKey.LANGUAGE,
                            listOf(
                                HeikaLocale.MODE_SYSTEM to tr("跟随系统", "System default"),
                                HeikaLocale.MODE_ZH to HeikaLocale.t("简体中文"),
                                HeikaLocale.MODE_EN to "English",
                            ),
                            HeikaLocale.normalizeMode(appLanguage),
                            onSelect = { next ->
                                viewModel.setAppLanguage(next)
                                HeikaI18n.sync(next)
                            },
                        )
                    }
                    item {
                        SettingsHint(
                            tr(
                                HeikaLocale.t("切换语言后立即生效，无需重启应用。帖子、评论等用户创作内容保持原文显示。"),
                                "Language changes apply immediately without restarting. Posts and comments stay in their original language.",
                            ),
                        )
                    }
                }
                "theme" -> {
                    item {
                        ChoiceList(
                            SettingIconKey.THEME,
                            listOf("system" to HeikaLocale.t("跟随系统"), "light" to HeikaLocale.t("浅色"), "dark" to HeikaLocale.t("深色"), "schedule" to HeikaLocale.t("定时切换")),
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
                                Text(HeikaLocale.t("定时深浅切换时段"), color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                Text(
                                    HeikaLocale.t("当前规则：${String.format("%02d:00", themeSchedule.darkStartHour)} 进入深色，${String.format("%02d:00", themeSchedule.darkEndHour)} 恢复浅色。"),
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
                                            Text(HeikaLocale.t("晚 ${hour}:00"), color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontSize = 11.5.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal)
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
                                            Text(HeikaLocale.t("早 0${hour}:00"), color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontSize = 11.5.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal)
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
                                        Text(HeikaLocale.t("日夜联动阅读背景"), color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                                        Text(HeikaLocale.t("白天自动配暖纸白，夜间自动配深墨黑"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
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
                "layout" -> item { ChoiceList(SettingIconKey.LAYOUT, listOf("waterfall" to HeikaLocale.t("信息流 · 双列瀑布流"), "single" to HeikaLocale.t("卡片单排 · 单列浏览")), layout, viewModel::setFeedLayout) }
                "reading" -> {
                    item { ChoiceList(SettingIconKey.READING, listOf("standard" to HeikaLocale.t("标准"), "focus" to HeikaLocale.t("专注"), "night" to HeikaLocale.t("夜读")), reading, viewModel::setReadingMode) }
                    item { SettingsGroupTitle(HeikaLocale.t("阅读辅助")) }
                    item {
                        SettingsGroup {
                            Row(
                                Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(horizontal = 14.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(HeikaLocale.t("显示阅读进度条"), color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                                    Text(HeikaLocale.t("默认关闭；关闭后顶栏下方不留任何占位"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                                }
                                com.heika.nativeapp.ui.HeikaLiquidSwitch(checked = readingProgressVisible, onCheckedChange = viewModel::setReadingProgressVisible)
                            }
                        }
                    }
                }
                "motion" -> {
                    item { SettingsGroupTitle(HeikaLocale.t("极速性能与智能感知")) }
                    item {
                        SettingsGroup {
                            SettingsToggleRow(
                                HeikaLocale.t("极速性能模式"),
                                "关闭液态玻璃折射与装饰动效，仅保留单层轻量模糊，降低发热与掉帧",
                                motionSettings.turboPerformance,
                                viewModel::setTurboPerformance,
                            )
                            SettingsDivider()
                            SettingsToggleRow(
                                HeikaLocale.t("推进/返回页面景深模糊"),
                                "默认关闭；开启后推进与返回时底层页面叠加模糊（需 Android 12+ 且关闭极速性能模式）",
                                motionSettings.depthTransitionBlur,
                                viewModel::setDepthTransitionBlur,
                            )
                            SettingsDivider()
                            SettingsToggleRow(
                                HeikaLocale.t("智能提示与场景建议"),
                                "低性能设备自动降级、省电/弱网/草稿/缓存与阅读进度智能提醒",
                                motionSettings.smartPrompts,
                                viewModel::setSmartPrompts,
                            )
                            SettingsDivider()
                            SettingsToggleRow(
                                HeikaLocale.t("移动网络省流加载"),
                                "蜂窝网络下降低封面与瀑布流图片解码清晰度",
                                motionSettings.dataSaver,
                                viewModel::setDataSaver,
                            )
                        }
                    }
                    item { SettingsGroupTitle(HeikaLocale.t("动效模式")) }
                    item { ChoiceList(SettingIconKey.TRANSITION, listOf("enhanced" to HeikaLocale.t("增强"), "standard" to HeikaLocale.t("标准"), "reduce" to HeikaLocale.t("极简")), motionSettings.mode, viewModel::setMotionMode) }
                    item { SettingsGroupTitle(HeikaLocale.t("动画速度")) }
                    item { ChoiceList(SettingIconKey.TRANSITION, listOf("fast" to HeikaLocale.t("快速"), "standard" to HeikaLocale.t("标准"), "calm" to HeikaLocale.t("舒适")), motionSettings.speed, viewModel::setMotionSpeed) }
                    item { SettingsGroupTitle(HeikaLocale.t("材质与反馈")) }
                    item {
                        SettingsGroup {
                            SettingsToggleRow(HeikaLocale.t("液态玻璃基础层"), HeikaLocale.t("开启后保留单层模糊或完整折射效果"), motionSettings.glass, viewModel::setMotionGlass)
                            SettingsDivider()
                            SettingsToggleRow(HeikaLocale.t("触觉反馈"), HeikaLocale.t("仅用于翻卡与关键确认"), motionSettings.haptics, viewModel::setMotionHaptics)
                        }
                    }
                    item { SettingsHint(HeikaLocale.t("极速性能模式会在低配置或省电场景下优先保证跟手流畅度；关闭该模式即可恢复完整液态玻璃折射与 Q 弹动效。")) }
                    item {
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            androidx.compose.material3.TextButton(onClick = viewModel::resetMotionSettings) { androidx.compose.material3.Text(HeikaLocale.t("恢复默认设置")) }
                            androidx.compose.material3.TextButton(onClick = {
                                viewModel.resetSmartPrompts()
                                com.heika.nativeapp.ui.HeikaNoticeBus.show(HeikaLocale.t("已重置智能提示记录"), com.heika.nativeapp.ui.HeikaNoticeKind.SUCCESS)
                            }) { androidx.compose.material3.Text(HeikaLocale.t("重置不再提示")) }
                        }
                    }
                }
                "transition" -> {
                    item { SettingsGroupTitle(HeikaLocale.t("选择页面切换方式")) }
                    item { ChoiceList(SettingIconKey.TRANSITION, listOf("shared" to HeikaLocale.t("卡片连贯"), "crossfade" to HeikaLocale.t("叠化"), "lift" to HeikaLocale.t("上下浮")), pageTransition, viewModel::setPageTransition) }
                    item { SettingsHint(HeikaLocale.t("卡片连贯：封面与标题从卡片原位长成详情页，不是整页淡入淡出。")) }
                }
                "font" -> {
                    val fontRevision = HeikaFontCatalog.revision
                    item {
                        SettingsGroupTitle(HeikaLocale.t("导入本地字体"))
                    }
                    item {
                        SettingsGroup {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable(enabled = !fontImporting) {
                                        localFontPickerLauncher.launch(
                                            arrayOf(
                                                "font/*",
                                                "application/x-font-ttf",
                                                "application/x-font-otf",
                                                "application/octet-stream",
                                                "*/*",
                                            ),
                                        )
                                    }
                                    .padding(horizontal = 14.dp, vertical = 14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(34.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    if (fontImporting) {
                                        CircularProgressIndicator(
                                            modifier = Modifier.size(16.dp),
                                            strokeWidth = 2.dp,
                                            color = MaterialTheme.colorScheme.primary,
                                        )
                                    } else {
                                        Icon(
                                            imageVector = HeikaIcons.Upload,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.primary,
                                            modifier = Modifier.size(18.dp),
                                        )
                                    }
                                }
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(3.dp),
                                ) {
                                    Text(
                                        text = if (fontImporting) HeikaLocale.t("正在校验并导入…") else HeikaLocale.t("导入本地字体"),
                                        color = MaterialTheme.colorScheme.onSurface,
                                        fontSize = 14.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Text(
                                        text = HeikaLocale.t("支持 .ttf / .otf / .ttc，单个最大 50 MB，仅保存在本机"),
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 11.5.sp,
                                        lineHeight = 15.sp,
                                    )
                                }
                                if (!fontImporting) {
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f))
                                            .border(0.8.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.4f), RoundedCornerShape(999.dp))
                                            .padding(horizontal = 10.dp, vertical = 4.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = HeikaLocale.t("选择文件"),
                                            color = MaterialTheme.colorScheme.primary,
                                            style = LocalTextStyle.current.copy(
                                                fontSize = 11.5.sp,
                                                lineHeight = 13.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                platformStyle = PlatformTextStyle(includeFontPadding = false),
                                            ),
                                        )
                                    }
                                }
                            }
                        }
                    }
                    item {
                        AnimatedVisibility(
                            visible = customFonts.isNotEmpty(),
                            enter = if (motionReducedForFonts) fadeIn(snap()) else fadeIn(tween(HeikaMotion.scaled(220, motion.mode, motion.speed), easing = HeikaMotion.iosStandard)) + expandVertically(tween(HeikaMotion.scaled(260, motion.mode, motion.speed), easing = HeikaMotion.iosSheet)),
                            exit = if (motionReducedForFonts) fadeOut(snap()) else fadeOut(tween(HeikaMotion.scaled(160, motion.mode, motion.speed))) + shrinkVertically(tween(HeikaMotion.scaled(220, motion.mode, motion.speed), easing = HeikaMotion.iosStandard)),
                        ) {
                            Column {
                                SettingsGroupTitle(HeikaLocale.t("已导入字体（${customFonts.size}）"))
                                SettingsGroup {
                                    customFonts.forEachIndexed { index, custom ->
                                        val isSelected = fontChoice == custom.choiceId
                                        val previewFamily = remember(custom.choiceId, fontRevision) {
                                            HeikaFontCatalog.resolve(custom.choiceId)
                                        }
                                        LocalCustomFontRow(
                                            descriptor = custom,
                                            previewFamily = previewFamily,
                                            isSelected = isSelected,
                                            onApply = {
                                                if (!isSelected) {
                                                    performHeikaHaptic(haptics, motion.haptics)
                                                    viewModel.setFontChoice(custom.choiceId)
                                                    HeikaNoticeBus.show(HeikaLocale.t("已应用字体：${custom.name}"), HeikaNoticeKind.SUCCESS)
                                                }
                                            },
                                            onRename = {
                                                performHeikaHaptic(haptics, motion.haptics)
                                                renameTargetFont = custom
                                                renameFontDraft = custom.name
                                            },
                                            onDelete = {
                                                performHeikaHaptic(haptics, motion.haptics)
                                                deleteTargetCustomFont = custom
                                            },
                                        )
                                        if (index < customFonts.lastIndex) SettingsDivider()
                                    }
                                }
                            }
                        }
                    }
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 9.dp, start = 4.dp, end = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                HeikaLocale.t("选择字体"),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            if (fontManifestLoading) {
                                Text(HeikaLocale.t("同步中…"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                            }
                        }
                    }
                    item {
                        SettingsGroup {
                            val builtIns = listOf(
                                Triple("system", HeikaLocale.t("系统默认"), HeikaLocale.t("系统原生排版")),
                                Triple("oppo_sans", "OPPO Sans 4.0", HeikaLocale.t("内置默认字体 · 清晰耐看")),
                            )
                            builtIns.forEach { (id, name, subtitle) ->
                                UnifiedFontRow(
                                    name = name,
                                    subtitle = subtitle,
                                    previewFamily = if (id == "system") FontFamily.Default else HeikaFontCatalog.resolve("oppo_sans"),
                                    categoryLabel = null,
                                    isBuiltIn = true,
                                    isDownloaded = true,
                                    isAvailable = true,
                                    isSelected = fontChoice == id,
                                    downloadProgress = null,
                                    onSelect = {
                                        if (fontChoice != id) {
                                            performHeikaHaptic(haptics, motion.haptics)
                                            viewModel.setFontChoice(id)
                                            HeikaNoticeBus.show(HeikaLocale.t("已应用字体：$name"), HeikaNoticeKind.SUCCESS)
                                        }
                                    },
                                    onDownload = {},
                                    onCancelDownload = {},
                                    onDelete = null,
                                )
                                SettingsDivider()
                            }
                            fontManifest.forEachIndexed { index, descriptor ->
                                val isDownloaded = descriptor.id in downloadedFontIds
                                val isSelected = fontChoice == descriptor.id
                                val progress = fontDownloadProgress[descriptor.id]
                                val previewFamily = remember(descriptor.id, isDownloaded, fontRevision) {
                                    if (isDownloaded) HeikaFontCatalog.resolve(descriptor.id) else null
                                }
                                val shortPhrase = descriptor.previewText.substringBefore('，').trimEnd('。')
                                val subtitle = buildString {
                                    append(shortPhrase)
                                    if (descriptor.sizeBytes > 0L) {
                                        append(" · ")
                                        append(HeikaFontDownloader.formatFontSize(descriptor.sizeBytes))
                                    }
                                }
                                val styleBadge = when (descriptor.style) {
                                    "连笔体" -> HeikaLocale.t("行书")
                                    "书法体" -> HeikaLocale.t("书法")
                                    "艺术体" -> HeikaLocale.t("艺术")
                                    "手写体" -> HeikaLocale.t("手写")
                                    else -> descriptor.style
                                }
                                UnifiedFontRow(
                                    name = descriptor.name,
                                    subtitle = subtitle,
                                    previewFamily = previewFamily,
                                    categoryLabel = styleBadge,
                                    isBuiltIn = false,
                                    isDownloaded = isDownloaded,
                                    isAvailable = descriptor.available,
                                    isSelected = isSelected,
                                    downloadProgress = progress,
                                    onSelect = {
                                        if (!isSelected) {
                                            performHeikaHaptic(haptics, motion.haptics)
                                            viewModel.setFontChoice(descriptor.id)
                                            HeikaNoticeBus.show(HeikaLocale.t("已应用字体：${descriptor.name}"), HeikaNoticeKind.SUCCESS)
                                        }
                                    },
                                    onDownload = {
                                        performHeikaHaptic(haptics, motion.haptics)
                                        viewModel.downloadFont(descriptor)
                                    },
                                    onCancelDownload = {
                                        performHeikaHaptic(haptics, motion.haptics)
                                        viewModel.cancelFontDownload(descriptor.id)
                                    },
                                    onDelete = {
                                        performHeikaHaptic(haptics, motion.haptics)
                                        viewModel.deleteDownloadedFont(descriptor.id)
                                    },
                                )
                                if (index < fontManifest.lastIndex) SettingsDivider()
                            }
                        }
                    }
                    item { SettingsHint(HeikaLocale.t("OPPO Sans 4.0 版权归 OPPO。云端字体为 SIL OFL 1.1 开源协议，按需下载至本地。字体缓存可在「存储与缓存」中统一管理。")) }
                }
                "text-size" -> {
                    item {
                        SettingsGroup {
                            SettingsRow(HeikaLocale.t("正文大小"), textSizeLabel(bodyTextScale), HeikaIconRes.Text) { onSection("body-size") }
                            SettingsDivider()
                            SettingsRow(HeikaLocale.t("标题大小"), textSizeLabel(titleTextScale), HeikaIconRes.Font) { onSection("title-size") }
                        }
                    }
                    item { SettingsGroupTitle(HeikaLocale.t("预览")) }
                    item {
                        val previewState = Triple(fontChoice, bodyTextScale, HeikaFontCatalog.revision)
                        Crossfade(
                            targetState = previewState,
                            animationSpec = if (reducedMotion) {
                                snap()
                            } else {
                                tween(
                                    durationMillis = HeikaMotion.scaled(200, motion.mode, motion.speed),
                                    easing = HeikaMotion.iosStandard,
                                )
                            },
                            label = "text-size-preview-crossfade",
                        ) { (targetFontChoice, targetBodyScale, targetRevision) ->
                            val previewFamily = remember(targetFontChoice, targetRevision) {
                                HeikaFontCatalog.resolve(targetFontChoice)
                            }
                            Text(
                                HeikaLocale.t("阅读与字号会立即应用于详情正文、评论正文和内容标题。"),
                                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.group)).background(MaterialTheme.colorScheme.surface).padding(16.dp),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontFamily = previewFamily,
                                fontSize = 14.sp * targetBodyScale,
                                lineHeight = 22.sp * targetBodyScale,
                            )
                        }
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
                                HeikaLocale.t("Android 系统通知"),
                                if (notificationsAllowed) "系统通知权限已开启" else "系统通知权限未开启",
                                HeikaIconRes.Notifications,
                                onClick = { requestOrOpenNotificationPermission(context, permissionLauncher::launch) },
                            )
                        }
                    }
                    item { SettingsGroupTitle(HeikaLocale.t("站内通知偏好")) }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                HeikaLocale.t("评论与回复"),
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
                                            HeikaNoticeBus.showSelection(HeikaLocale.t("评论与回复提醒${if (value) "已开启" else "已关闭"}"))
                                        },
                                    )
                                },
                            )
                            SettingsDivider()
                            SettingsRow(
                                HeikaLocale.t("创作者激励通知"),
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
                                            HeikaNoticeBus.showSelection(HeikaLocale.t("创作者激励通知${if (value) "已开启" else "已关闭"}"))
                                        },
                                    )
                                },
                            )
                            SettingsDivider()
                            SettingsRow(
                                HeikaLocale.t("粉丝与作品里程碑"),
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
                                            HeikaNoticeBus.showSelection(HeikaLocale.t("里程碑通知${if (value) "已开启" else "已关闭"}"))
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
                                            HeikaLocale.t("创作者日报"),
                                            color = if (creatorDailyMode != null) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .6f),
                                            fontSize = 14.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                        Text(
                                            buildString {
                                                append(HeikaLocale.t("近 30 天曝光 ≥ 100 或昨日 ≥ 30 自动开启；当前 $daily30dViews"))
                                                if (dailyAutoEligible) append(HeikaLocale.t("（已达标）"))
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
                                        "auto" to HeikaLocale.t("自动"),
                                        "on" to HeikaLocale.t("开启"),
                                        "off" to HeikaLocale.t("关闭"),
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
                                                        HeikaNoticeBus.showSelection(HeikaLocale.t("创作者日报已设为「$modeLabel」"))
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
                            SettingsRow(HeikaLocale.t("通知中心"), HeikaLocale.t("查看站内通知与未读状态"), HeikaIconRes.Notifications, onClick = onNotifications)
                        }
                    }
                    notificationError?.let { error ->
                        item {
                            Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(error, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, fontSize = 11.sp)
                                TextButton(onClick = { viewModel.loadNotificationSettings(force = true) }) { Text(HeikaLocale.t("重试")) }
                            }
                        }
                    }
                    item { SettingsHint(HeikaLocale.t("以上偏好与网站账号实时同步；点赞、收藏与私信的独立开关将在后续版本开放。")) }
                }
                "storage" -> {
                    val dark = isDarkTheme
                    val totalCacheBytes = cacheBytes + bannerCacheBytes + fontCacheBytes
                    val appTotalBytes = keepUsage + totalCacheBytes
                    val imageLimitBytes = capacity.toLong() * 1024L * 1024L
                    val keepLimitBytes = keepLimitMb.toLong() * 1024L * 1024L
                    val budgetTotalBytes = (keepLimitBytes + imageLimitBytes + bannerCacheBytes + fontCacheBytes).coerceAtLeast(1L)
                    val anyCacheClearing = cacheClearing || bannerCacheClearing || fontCacheClearing || allCacheClearing
                    val imageColor = storagePrimaryColor
                    val videoColor = if (dark) Color(0xFF5FA3A0) else Color(0xFF3E7B78)
                    val fontColor = if (dark) Color(0xFF9189B5) else Color(0xFF6B638E)
                    val keepColor = if (dark) Color(0xFF7B9E7E) else Color(0xFF4F7A53)
                    val activeCloudFontName = if (fontChoice in HeikaFontCatalog.remoteChoices) {
                        HeikaFontCatalog.displayName(fontChoice)
                    } else {
                        null
                    }
                    val fontCacheLabel = if (fontCacheBytes <= 0L) "0 B" else HeikaFontDownloader.formatFontSize(fontCacheBytes)

                    item {
                        StorageOverviewCard(
                            imageBytes = cacheBytes,
                            videoBytes = bannerCacheBytes,
                            fontBytes = fontCacheBytes,
                            keepBytes = keepUsage,
                            budgetTotalBytes = budgetTotalBytes,
                            deviceStorage = deviceStorage,
                            imageColor = imageColor,
                            videoColor = videoColor,
                            fontColor = fontColor,
                            keepColor = keepColor,
                        )
                    }
                    item { SettingsGroupTitle(tr("存储分类", "Storage Categories")) }
                    item {
                        val imagePct = if (imageLimitBytes > 0L) (cacheBytes.toFloat() / imageLimitBytes.toFloat() * 100f).coerceIn(0f, 100f) else 0f
                        val keepPct = if (keepLimitBytes > 0L) (keepUsage.toFloat() / keepLimitBytes.toFloat() * 100f).coerceIn(0f, 100f) else 0f
                        val videoFrac = if (appTotalBytes > 0L) (bannerCacheBytes.toFloat() / appTotalBytes.toFloat()).coerceIn(0f, 1f) else 0f
                        val fontFrac = if (appTotalBytes > 0L) (fontCacheBytes.toFloat() / appTotalBytes.toFloat()).coerceIn(0f, 1f) else 0f
                        SettingsGroup {
                            StorageCategoryRow(
                                title = tr("图片磁盘缓存", "Image disk cache"),
                                detail = "${formatBytes(cacheBytes)} / $capacity MB · ${String.format(Locale.US, "%.1f%%", imagePct)}",
                                progress = (imagePct / 100f).coerceIn(0f, 1f),
                                accentColor = imageColor,
                                iconRes = HeikaIconRes.Storage,
                                clearing = cacheClearing,
                                canClear = cacheBytes > 0L && !anyCacheClearing,
                                showChevron = true,
                                onRowClick = { onSection("cache-capacity") },
                                onClear = {
                                    performHeikaHaptic(haptics, motion.haptics)
                                    viewModel.clearImageCache()
                                },
                            )
                            SettingsDivider()
                            StorageCategoryRow(
                                title = tr("首页视频缓存", "Banner video cache"),
                                detail = if (bannerCacheBytes > 0L && appTotalBytes > 0L) {
                                    "${formatStorageSize(bannerCacheBytes)} · ${String.format(Locale.US, "%.1f%%", videoFrac * 100f)}"
                                } else {
                                    formatStorageSize(bannerCacheBytes)
                                },
                                progress = videoFrac,
                                accentColor = videoColor,
                                iconRes = HeikaIconRes.Video,
                                clearing = bannerCacheClearing,
                                canClear = bannerCacheBytes > 0L && !anyCacheClearing,
                                onClear = {
                                    performHeikaHaptic(haptics, motion.haptics)
                                    viewModel.clearBannerCache()
                                },
                            )
                            SettingsDivider()
                            StorageCategoryRow(
                                title = tr("云端字体缓存", "Cloud font cache"),
                                detail = if (activeCloudFontName != null && cloudFontCacheBytes > 0L) {
                                    "${HeikaFontDownloader.formatFontSize(cloudFontCacheBytes)} · ${tr("使用中", "Active")}: $activeCloudFontName"
                                } else if (customFonts.isNotEmpty()) {
                                    "${HeikaFontDownloader.formatFontSize(cloudFontCacheBytes)} · ${tr("另含本地字体", "local")} ${HeikaFontDownloader.formatFontSize((fontCacheBytes - cloudFontCacheBytes).coerceAtLeast(0L))}"
                                } else {
                                    fontCacheLabel
                                },
                                progress = fontFrac,
                                accentColor = fontColor,
                                iconRes = HeikaIconRes.Font,
                                clearing = fontCacheClearing,
                                canClear = cloudFontCacheBytes > 0L && !anyCacheClearing,
                                onClear = {
                                    performHeikaHaptic(haptics, motion.haptics)
                                    clearFontCacheConfirm = true
                                },
                            )
                            SettingsDivider()
                            StorageCategoryRow(
                                title = tr("私聊本地保留", "DM local retention"),
                                detail = "${formatBytes(keepUsage)} / $keepLimitMb MB · ${String.format(Locale.US, "%.0f%%", keepPct)}",
                                progress = (keepPct / 100f).coerceIn(0f, 1f),
                                accentColor = keepColor,
                                iconRes = HeikaIconRes.Messages,
                                clearing = false,
                                canClear = keepUsage > 0L && !anyCacheClearing,
                                onClear = {
                                    performHeikaHaptic(haptics, motion.haptics)
                                    clearKeepConfirm = true
                                },
                            )
                        }
                    }
                    item { SettingsGroupTitle(tr("私聊保留设置", "DM Retention Settings")) }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                tr("自动保留私聊图片与文件", "Auto-save DM media & files"),
                                tr("线上过期后仍可在本机查看", "Still viewable after server expiry"),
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
                                tr("仅在 Wi-Fi 下下载", "Download on Wi-Fi only"),
                                tr("减少移动网络流量消耗", "Save cellular data"),
                                HeikaIconRes.Globe,
                                enabled = keepEnabled,
                                showChevron = false,
                                trailing = {
                                    com.heika.nativeapp.ui.HeikaLiquidSwitch(
                                        checked = keepWifiOnly,
                                        enabled = keepEnabled,
                                        onCheckedChange = {
                                            keepWifiOnly = it
                                            DmLocalKeep.setWifiOnly(context, it)
                                        },
                                    )
                                },
                            )
                            SettingsDivider()
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalArrangement = Arrangement.spacedBy(9.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        tr("保留上限", "Retention limit"),
                                        color = MaterialTheme.colorScheme.onSurface,
                                        fontSize = 13.5.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                    Text(
                                        tr("默认 1G · 超出自动淘汰", "Default 1G · Auto-evict"),
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 11.sp,
                                    )
                                }
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(11.dp))
                                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.56f))
                                        .padding(3.dp),
                                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                                ) {
                                    DmLocalKeep.LIMIT_OPTIONS.forEach { mb ->
                                        val selected = mb == keepLimitMb
                                        val label = if (mb >= 1024) "${mb / 1024}G" else "${mb}M"
                                        Box(
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(30.dp)
                                                .clip(RoundedCornerShape(8.dp))
                                                .background(if (selected) MaterialTheme.colorScheme.primary else Color.Transparent)
                                                .clickable {
                                                    if (!selected) {
                                                        performHeikaHaptic(haptics, motion.haptics)
                                                        keepLimitMb = mb
                                                        DmLocalKeep.setLimitMb(context, mb)
                                                        keepUsage = DmLocalKeep.usageBytes(context)
                                                    }
                                                },
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                text = label,
                                                color = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                                                style = TextStyle(
                                                    fontFamily = LocalTextStyle.current.fontFamily,
                                                    fontSize = 12.sp,
                                                    lineHeight = 13.sp,
                                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                                    fontFeatureSettings = "tnum",
                                                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                                                ),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                    item {
                        Spacer(Modifier.height(18.dp))
                        val canClearAll = totalCacheBytes > 0L && !anyCacheClearing
                        Button(
                            onClick = {
                                if (canClearAll) {
                                    performHeikaHaptic(haptics, motion.haptics)
                                    clearAllCacheConfirm = true
                                }
                            },
                            enabled = canClearAll,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth().height(48.dp),
                            colors = androidx.compose.material3.ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.primary,
                                contentColor = MaterialTheme.colorScheme.onPrimary,
                                disabledContainerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f),
                                disabledContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
                            ),
                        ) {
                            Text(
                                text = when {
                                    allCacheClearing -> tr("正在清理全部缓存…", "Clearing all caches…")
                                    totalCacheBytes > 0L -> HeikaLocale.t("${tr("一键清理全部缓存", "Clear all caches")}（${formatStorageSize(totalCacheBytes)}）")
                                    else -> tr("当前已很清爽", "All clean")
                                },
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                            )
                        }
                    }
                    message?.let { text -> item { SettingsHint(text, isError = false) } }
                }
                "cache-capacity" -> item { ChoiceList(SettingIconKey.STORAGE, listOf("256" to "256 MB", "512" to "512 MB"), capacity.toString(), onSelect = { viewModel.setCacheCapacity(it.toInt()) }) }
                "playback" -> {
                    item { SettingsGroupTitle(HeikaLocale.t("音频")) }
                    item {
                        SettingsGroup {
                            SettingsToggleRow(
                                label = HeikaLocale.t("音量自动均衡"),
                                hint = HeikaLocale.t("统一音乐与视频响度，减少切篇忽大忽小"),
                                checked = volumeNormalize,
                                onChange = { AudioNormalizePrefs.setEnabled(context, it) },
                            )
                        }
                    }
                    item { SettingsHint(HeikaLocale.t("开启后将对轻声片段施加柔和的响度补偿（+2.5 dB），切换视频或文章配乐立即生效。")) }
                    item { SettingsGroupTitle(HeikaLocale.t("视频流")) }
                    item {
                        val muteHighlighted = isSettingsTitleMatch(HeikaLocale.t("进入视频流默认静音"), LocalSettingsHighlight.current)
                        val muteOptions = listOf(
                            AudioNormalizePrefs.MUTE_MODE_REMEMBER to HeikaLocale.t("记忆上次"),
                            AudioNormalizePrefs.MUTE_MODE_ALWAYS_MUTED to HeikaLocale.t("默认静音"),
                            AudioNormalizePrefs.MUTE_MODE_ALWAYS_UNMUTED to HeikaLocale.t("默认有声"),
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
                                        HeikaLocale.t("进入视频流默认静音"),
                                        color = if (muteHighlighted) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                    Text(
                                        when (videoMuteMode) {
                                            AudioNormalizePrefs.MUTE_MODE_ALWAYS_MUTED -> HeikaLocale.t("每次打开视频流默认静音")
                                            AudioNormalizePrefs.MUTE_MODE_ALWAYS_UNMUTED -> HeikaLocale.t("每次打开视频流默认有声")
                                            else -> HeikaLocale.t("沿用上次在视频流里手动切换的状态")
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
                                                        HeikaNoticeBus.show(HeikaLocale.t("设置已更新：$label"), HeikaNoticeKind.SUCCESS)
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
                    item { SettingsHint(HeikaLocale.t("在视频流里每次手动切换静音或有声时，会自动更新「记忆上次」状态。")) }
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
                        scoreCount >= 4 -> HeikaLocale.t("强化防护")
                        scoreCount >= 2 -> HeikaLocale.t("良好防护")
                        else -> HeikaLocale.t("基础防护")
                    }
                    val healthFraction = (scoreCount + 1) / 5f
                    val dm = privacyData?.optString("dm_permission").orEmpty().ifBlank { "everyone" }
                    val dmLabel = when (dm) {
                        "following" -> HeikaLocale.t("我关注的人")
                        "mutual" -> HeikaLocale.t("互相关注")
                        "nobody" -> HeikaLocale.t("已关闭")
                        else -> HeikaLocale.t("所有人")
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
                                                !phoneLoaded -> HeikaLocale.t("正在检查账号安全状态…")
                                                bound -> HeikaLocale.t("已绑定手机 $cleanPhone · 隐私与设备保护运行中")
                                                else -> HeikaLocale.t("未绑定登录手机号，建议进入「登录与设备」尽快绑定。")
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

                    item { SettingsGroupTitle(HeikaLocale.t("安全模块")) }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                HeikaLocale.t("登录与设备"),
                                when {
                                    !phoneLoaded -> HeikaLocale.t("手机号、活跃设备 IP 与安全动态")
                                    bound -> HeikaLocale.t("手机 $cleanPhone · $sessionsCount 台活跃设备")
                                    else -> HeikaLocale.t("未绑定手机号 · $sessionsCount 台活跃设备")
                                },
                                HeikaIconRes.Profile,
                                onClick = { onSection("privacy-devices") },
                            )
                            SettingsDivider()
                            SettingsRow(
                                HeikaLocale.t("二级验证（Beta）"),
                                if (mfaOn) "已开启二步验证" else "未开启 · 支持认证器 / 邮箱 / 2 道密保",
                                HeikaIconRes.Shield,
                                onClick = { onSection("privacy-mfa") },
                            )
                            SettingsDivider()
                            SettingsRow(
                                HeikaLocale.t("隐私与消息权限"),
                                "私聊：$dmLabel · 黑名单 $blockedCount 人",
                                HeikaIconRes.Messages,
                                onClick = { onSection("privacy-controls") },
                            )
                            SettingsDivider()
                            SettingsRow(
                                HeikaLocale.t("账号恢复与安全"),
                                if (recConfirmed || recoveryCodes.isNotEmpty()) "恢复码已确认 · 可重新生成" else "建议生成并离线备份恢复码",
                                HeikaIconRes.Gavel,
                                onClick = { onSection("privacy-recovery") },
                            )
                        }
                    }

                    item { SettingsGroupTitle(HeikaLocale.t("透明说明与帮助")) }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                HeikaLocale.t("黑卡安全保障"),
                                "五层纵深防护说明：认证、RLS、上传校验与会话",
                                HeikaIconRes.Info,
                                onClick = { onSection("privacy-security-guide") },
                            )
                            SettingsDivider()
                            SettingsRow(
                                HeikaLocale.t("安全常见问答与支持"),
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
                                TextButton(onClick = { viewModel.loadPrivacySettings(force = true) }) { Text(HeikaLocale.t("重试")) }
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
                    item {
                        val dmRaw = privacyData?.optString("dm_permission").orEmpty().ifBlank { "everyone" }
                        val dmBadge = when (dmRaw) {
                            "following" -> HeikaLocale.t("私聊：仅关注")
                            "mutual" -> HeikaLocale.t("私聊：互关")
                            "nobody" -> HeikaLocale.t("私聊：已关闭")
                            else -> HeikaLocale.t("私聊：所有人")
                        }
                        val strangerOn = privacyData?.optBoolean("stranger_request") == true
                        val notesPrivate = privacyData?.optBoolean("notes_private") == true
                        val bookmarkPublic = bookmarksVisible == true
                        val visibilityTitle = when {
                            privacyLoading -> HeikaLocale.t("正在同步隐私状态…")
                            notesPrivate -> HeikaLocale.t("仅自己作品 · ${if (bookmarkPublic) "公开收藏" else "保护收藏"}")
                            bookmarkPublic -> HeikaLocale.t("公开主页 · 公开收藏")
                            else -> HeikaLocale.t("公开主页 · 保护收藏")
                        }
                        val accent = MaterialTheme.colorScheme.primary
                        val muted = MaterialTheme.colorScheme.onSurfaceVariant
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 4.dp, bottom = 6.dp)
                                .clip(RoundedCornerShape(HeikaRadii.group))
                                .background(MaterialTheme.colorScheme.surface)
                                .border(0.6.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.55f), RoundedCornerShape(HeikaRadii.group))
                                .padding(horizontal = 16.dp, vertical = 14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(34.dp)
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(accent.copy(alpha = 0.12f)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        imageVector = HeikaIcons.Shield,
                                        contentDescription = null,
                                        tint = accent,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                                Column(
                                    modifier = Modifier.weight(1f),
                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                ) {
                                    Text(
                                        text = HeikaLocale.t("当前隐私概览"),
                                        color = muted,
                                        fontSize = 11.5.sp,
                                    )
                                    Text(
                                        text = visibilityTitle,
                                        color = MaterialTheme.colorScheme.onSurface,
                                        fontSize = 14.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                FontCategoryPill(
                                    label = dmBadge,
                                    textColor = accent,
                                    backgroundColor = accent.copy(alpha = 0.10f),
                                    borderColor = accent.copy(alpha = 0.30f),
                                )
                                FontCategoryPill(
                                    label = if (strangerOn) HeikaLocale.t("陌生人拦截：已开启") else HeikaLocale.t("陌生人拦截：未开启"),
                                    textColor = if (strangerOn) accent else muted,
                                    backgroundColor = if (strangerOn) accent.copy(alpha = 0.10f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f),
                                    borderColor = if (strangerOn) accent.copy(alpha = 0.30f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.28f),
                                )
                            }
                        }
                    }
                    item { SettingsGroupTitle(HeikaLocale.t("隐私可见性")) }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                HeikaLocale.t("公开我的收藏"),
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
                                HeikaLocale.t("作品仅自己可见"),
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
                    item { SettingsGroupTitle(HeikaLocale.t("私聊与消息请求")) }
                    item {
                        val dm = privacyData?.optString("dm_permission").orEmpty().ifBlank { "everyone" }
                        val dmLabel = when (dm) {
                            "following" -> HeikaLocale.t("我关注的人")
                            "mutual" -> HeikaLocale.t("互相关注")
                            "nobody" -> HeikaLocale.t("关闭（仅保留已有会话）")
                            else -> HeikaLocale.t("所有人")
                        }
                        SettingsGroup {
                            SettingsRow(
                                HeikaLocale.t("私聊接收范围"),
                                if (privacyLoading) "正在读取账号设置…" else "当前：$dmLabel",
                                HeikaIconRes.Messages,
                                enabled = privacyData != null,
                                onClick = { onSection("privacy-dm") },
                            )
                            SettingsDivider()
                            SettingsToggleRow(
                                HeikaLocale.t("陌生人消息请求"),
                                "开启后未互关用户的首条消息进入请求区，接受前限制外链与附件",
                                privacyData?.optBoolean("stranger_request") == true,
                            ) { viewModel.setPrivacyFlag("stranger_request", it) }
                        }
                    }
                    item { SettingsGroupTitle(HeikaLocale.t("安全提醒")) }
                    item {
                        SettingsGroup {
                            val rows = listOf(
                                Triple("external_contact_notice", HeikaLocale.t("站外联系方式提醒"), HeikaLocale.t("消息包含手机号、微信、境外平台等站外联系方式时显示提醒")),
                                Triple("privacy_notice", HeikaLocale.t("隐私信息提醒"), HeikaLocale.t("发送或索要身份证、住址、银行卡、验证码等敏感信息前提醒")),
                                Triple("link_protection", HeikaLocale.t("站外链接保护"), HeikaLocale.t("打开站外链接前显示真实域名与风险提示；关闭后普通外链直接打开")),
                                Triple("harassment_filter", HeikaLocale.t("骚扰内容过滤"), HeikaLocale.t("对辱骂、威胁类消息显示警示与举报入口")),
                                Triple("enhanced_privacy", HeikaLocale.t("加强隐私保护"), HeikaLocale.t("轻提醒升级为中风险并更早弹窗，同时在分享卡片中隐藏摘要")),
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
                    item { SettingsHint(HeikaLocale.t("恶意链接、危险文件、严重诈骗、站外交易、冒充官方、凭证泄露、账号异常与未成年人保护属于核心防护，始终开启，无法通过提醒开关关闭。")) }
                    item { SettingsGroupTitle(HeikaLocale.t("黑名单")) }
                    item {
                        val blocked = privacyData?.optJSONArray("blocked")
                        SettingsGroup {
                            when {
                                blocked == null -> Box(Modifier.padding(16.dp)) { SettingsHint(HeikaLocale.t("登录后读取黑名单")) }
                                blocked.length() == 0 -> Box(Modifier.padding(16.dp)) { Text(HeikaLocale.t("黑名单为空"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp) }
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
                    item { SettingsGroupTitle(HeikaLocale.t("账号恢复码")) }
                    item {
                        SettingsGroup {
                            SettingsRow(
                                if (recoveryCodesLoading) HeikaLocale.t("正在生成…") else "生成账号恢复码",
                                "恢复码只显示一次；生成后旧恢复码立即失效，请离线保存",
                                HeikaIconRes.Shield,
                                enabled = !recoveryCodesLoading,
                                showChevron = false,
                                onClick = { if (!recoveryCodesLoading) recoveryConfirm = true },
                            )
                        }
                    }
                    item { SettingsHint(HeikaLocale.t("如果你计划开启二级验证（Beta），请务必先保存好一次性恢复码，以免更换手机或遗忘密保后无法登录。")) }
                    privacyError?.let { error -> item { SettingsHint(error, isError = true) } }
                }
                "privacy-security-guide" -> securityGuideContent()
                "privacy-dm" -> item {
                    ChoiceList(
                        SettingIconKey.MESSAGES,
                        listOf("everyone" to HeikaLocale.t("所有人"), "following" to HeikaLocale.t("我关注的人"), "mutual" to HeikaLocale.t("互相关注"), "nobody" to HeikaLocale.t("关闭")),
                        privacyData?.optString("dm_permission").orEmpty().ifBlank { "everyone" },
                        viewModel::setDmPermission,
                    )
                }
                "privacy-blocked" -> {
                    val blocked = privacyData?.optJSONArray("blocked")
                    if (blocked == null) item { SettingsHint(HeikaLocale.t("登录后读取黑名单")) }
                    else if (blocked.length() == 0) item { SettingsHint(HeikaLocale.t("黑名单为空")) }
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
                        SettingsRow(HeikaLocale.t("关于黑卡"), HeikaLocale.t("版本、项目链接与意见反馈"), HeikaIconRes.Info, onClick = onAbout)
                    }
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
            title = HeikaLocale.t("更新作品可见范围？"),
            message = if (value) HeikaLocale.t("已发布作品及关联媒体将设为仅自己可见。") else HeikaLocale.t("已发布作品将按社区规则公开展示。"),
            confirmText = HeikaLocale.t("确认"),
            onConfirm = { viewModel.setNotesPrivate(value); pendingNotesPrivate = null },
            onCancel = { pendingNotesPrivate = null },
        )
    }
    if (phoneDialog) HeikaAlertDialog(
        onDismissRequest = { if (!phoneBusy) phoneDialog = false },
        title = { Text(if (phoneMasked != null) HeikaLocale.t("更换登录手机号") else HeikaLocale.t("绑定登录手机号")) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(HeikaLocale.t("手机号只作为登录账号，不会收到短信。当前未绑定手机号时，账号找回只能通过邮箱。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 17.sp)
                OutlinedTextField(
                    value = phoneDraft,
                    onValueChange = { phoneDraft = it.filter { ch -> ch.isDigit() || ch == ' ' || ch == '-' }.take(13) },
                    label = { Text(HeikaLocale.t("11 位手机号")) },
                    singleLine = true,
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Phone),
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                )
            }
        },
        confirmButton = {
            TextButton(enabled = !phoneBusy && phoneDraft.isNotBlank(), onClick = { viewModel.bindPhone(phoneDraft) { phoneDialog = false; phoneDraft = "" } }) {
                Text(if (phoneBusy) HeikaLocale.t("保存中…") else if (phoneMasked != null) HeikaLocale.t("更换") else HeikaLocale.t("绑定"))
            }
        },
        dismissButton = { TextButton(enabled = !phoneBusy, onClick = { phoneDialog = false }) { Text(HeikaLocale.t("取消")) } },
    )
    if (recoveryConfirm) HeikaGlassDialog(
        title = HeikaLocale.t("生成新的恢复码？"),
        message = HeikaLocale.t("这会立即使之前生成的恢复码失效。新恢复码只显示一次，请安全保存。"),
        confirmText = HeikaLocale.t("生成"),
        dismissible = !recoveryCodesLoading,
        loading = recoveryCodesLoading,
        onConfirm = { viewModel.generateRecoveryCodes(); recoveryConfirm = false },
        onCancel = { recoveryConfirm = false },
    )
    if (recoveryStepUpOpen) {
        val mfaObj = securityData?.optJSONObject("mfa")
        val totpConfigured = mfaObj?.optBoolean("totpConfigured", false) == true
        val questionsConfigured = mfaObj?.optBoolean("securityQuestionsConfigured", false) == true
        val questionArray = mfaObj?.optJSONArray("securityQuestions")
        val question1Text = questionArray?.optString(0)?.takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
            ?: HeikaLocale.t("密保问题 1")
        val question2Text = questionArray?.optString(1)?.takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
            ?: HeikaLocale.t("密保问题 2")
        val methods = buildList {
            add("password" to HeikaLocale.t("当前密码"))
            if (totpConfigured) add("totp" to HeikaLocale.t("动态码"))
            if (questionsConfigured) add("questions" to HeikaLocale.t("密保问题"))
        }
        var selectedMethod by remember { mutableStateOf("password") }
        var passwordDraft by remember { mutableStateOf("") }
        var passwordVisible by remember { mutableStateOf(false) }
        var totpDraft by remember { mutableStateOf("") }
        var answer1Draft by remember { mutableStateOf("") }
        var answer2Draft by remember { mutableStateOf("") }
        val activeMethod = if (methods.any { it.first == selectedMethod }) selectedMethod else "password"
        val canSubmit = when (activeMethod) {
            "totp" -> totpDraft.length == 6
            "questions" -> answer1Draft.isNotBlank() && answer2Draft.isNotBlank()
            else -> passwordDraft.isNotEmpty()
        }
        HeikaAlertDialog(
            onDismissRequest = { if (!recoveryCodesLoading) viewModel.dismissRecoveryStepUp() },
            title = { Text(HeikaLocale.t("二次核验身份")) },
            text = {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    recoveryStepUpHint?.takeIf(String::isNotBlank)?.let { hint ->
                        Text(
                            hint,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                            lineHeight = 17.sp,
                        )
                    }
                    if (methods.size > 1) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
                                .padding(3.dp),
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            methods.forEach { (key, label) ->
                                val selected = activeMethod == key
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(
                                            if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.16f)
                                            else Color.Transparent,
                                        )
                                        .clickable(enabled = !recoveryCodesLoading) { selectedMethod = key }
                                        .padding(horizontal = 6.dp, vertical = 7.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        label,
                                        color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                        fontSize = 12.sp,
                                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                    }
                    when (activeMethod) {
                        "totp" -> OutlinedTextField(
                            value = totpDraft,
                            onValueChange = { totpDraft = it.filter(Char::isDigit).take(6) },
                            label = { Text(HeikaLocale.t("6 位认证器动态码")) },
                            singleLine = true,
                            enabled = !recoveryCodesLoading,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                        )
                        "questions" -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(question1Text, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                            OutlinedTextField(
                                value = answer1Draft,
                                onValueChange = { answer1Draft = it },
                                label = { Text(HeikaLocale.t("密保答案 1")) },
                                singleLine = true,
                                enabled = !recoveryCodesLoading,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(12.dp),
                            )
                            Text(question2Text, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                            OutlinedTextField(
                                value = answer2Draft,
                                onValueChange = { answer2Draft = it },
                                label = { Text(HeikaLocale.t("密保答案 2")) },
                                singleLine = true,
                                enabled = !recoveryCodesLoading,
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(12.dp),
                            )
                        }
                        else -> OutlinedTextField(
                            value = passwordDraft,
                            onValueChange = { passwordDraft = it.take(128) },
                            label = { Text(HeikaLocale.t("当前账号密码")) },
                            singleLine = true,
                            enabled = !recoveryCodesLoading,
                            visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                            trailingIcon = {
                                TextButton(
                                    enabled = !recoveryCodesLoading,
                                    onClick = { passwordVisible = !passwordVisible },
                                ) {
                                    Text(if (passwordVisible) HeikaLocale.t("隐藏") else HeikaLocale.t("显示"), fontSize = 11.5.sp)
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                        )
                    }
                    recoveryStepUpError?.takeIf(String::isNotBlank)?.let { error ->
                        Text(
                            error,
                            color = MaterialTheme.colorScheme.error,
                            fontSize = 12.sp,
                            lineHeight = 16.sp,
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = canSubmit && !recoveryCodesLoading,
                    onClick = {
                        val payload = org.json.JSONObject().apply {
                            when (activeMethod) {
                                "totp" -> put("verifyCode", totpDraft)
                                "questions" -> put(
                                    "verifyAnswers",
                                    org.json.JSONArray()
                                        .put(answer1Draft.trim())
                                        .put(answer2Draft.trim()),
                                )
                                else -> put("verifyPassword", passwordDraft)
                            }
                        }
                        viewModel.generateRecoveryCodes(payload, fromStepUp = true)
                    },
                ) {
                    if (recoveryCodesLoading) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp)
                            Text(HeikaLocale.t("验证中…"))
                        }
                    } else {
                        Text(HeikaLocale.t("验证并生成"))
                    }
                }
            },
            dismissButton = {
                TextButton(
                    enabled = !recoveryCodesLoading,
                    onClick = { viewModel.dismissRecoveryStepUp() },
                ) { Text(HeikaLocale.t("取消")) }
            },
        )
    }
    if (recoveryCodesOpen) HeikaAlertDialog(
        onDismissRequest = { recoveryCodesOpen = false; viewModel.clearRecoveryCodes() },
        title = { Text(HeikaLocale.t("账号恢复码")) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(HeikaLocale.t("请保存到安全位置。关闭后将无法再次查看。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                recoveryCodes.forEach { code -> Text(code, color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium) }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                clipboard.setPrimaryClip(android.content.ClipData.newPlainText(HeikaLocale.t("HEIKA 账号恢复码"), recoveryCodes.joinToString("\n")))
                HeikaNoticeBus.show(HeikaLocale.t("已复制账号恢复码，请妥善离线保存"), HeikaNoticeKind.SUCCESS)
                recoveryCodesOpen = false
                viewModel.clearRecoveryCodes()
            }) { Text(HeikaLocale.t("复制并关闭")) }
        },
        dismissButton = { TextButton(onClick = { recoveryCodesOpen = false; viewModel.clearRecoveryCodes() }) { Text(HeikaLocale.t("关闭")) } },
    )
    val activeCloudFontNameForDialog = if (fontChoice in HeikaFontCatalog.remoteChoices) {
        HeikaFontCatalog.displayName(fontChoice)
    } else {
        null
    }
    if (clearKeepConfirm) HeikaAlertDialog(
        onDismissRequest = { clearKeepConfirm = false },
        title = { Text(tr("清理私聊本地保留？", "Clear DM local files?")) },
        text = {
            Text(
                tr(
                    HeikaLocale.t("将删除本机保留的私聊图片与文件（${formatStorageSize(keepUsage)}）。清理后，服务端已过期的内容将无法恢复。"),
                    "This deletes locally saved DM media and files (${formatStorageSize(keepUsage)}). Expired server items cannot be recovered.",
                ),
            )
        },
        confirmButton = {
            TextButton(
                onClick = {
                    performHeikaHaptic(haptics, motion.haptics)
                    clearKeepConfirm = false
                    DmLocalKeep.clear(context)
                    keepUsage = DmLocalKeep.usageBytes(context)
                    viewModel.notifyMessage(HeikaLocale.pick("已清理私聊本地保留内容", "DM local files cleared"))
                },
            ) { Text(tr("确认清理", "Clear")) }
        },
        dismissButton = {
            TextButton(onClick = { clearKeepConfirm = false }) { Text(tr("取消", "Cancel")) }
        },
    )
    if (clearFontCacheConfirm) HeikaAlertDialog(
        onDismissRequest = { clearFontCacheConfirm = false },
        title = { Text(tr("清理云端字体缓存？", "Clear cloud font cache?")) },
        text = {
            val clearableLabel = if (cloudFontCacheBytes <= 0L) "0 B" else HeikaFontDownloader.formatFontSize(cloudFontCacheBytes)
            val customNote = if (customFonts.isNotEmpty()) {
                tr("\n\n本机导入的自定义字体不会被删除。", "\n\nLocally imported custom fonts will be kept.")
            } else {
                ""
            }
            Text(
                if (activeCloudFontNameForDialog != null) {
                    tr(
                        "将删除本机已下载的云端字体文件（$clearableLabel）。你当前正在使用「$activeCloudFontNameForDialog」，清理后将自动切换回 OPPO Sans 4.0，后续可随时重新下载。$customNote",
                        "Deletes downloaded cloud fonts ($clearableLabel). \"$activeCloudFontNameForDialog\" will revert to OPPO Sans 4.0 and can be re-downloaded anytime.$customNote",
                    )
                } else {
                    tr(
                        "将删除本机已下载的云端字体文件（$clearableLabel）。若当前启用了云端字体，将自动恢复为 OPPO Sans 4.0，后续可随时重新下载。$customNote",
                        "Deletes downloaded cloud fonts ($clearableLabel). Any active cloud font will revert to OPPO Sans 4.0.$customNote",
                    )
                },
            )
        },
        confirmButton = {
            TextButton(
                onClick = {
                    performHeikaHaptic(haptics, motion.haptics)
                    clearFontCacheConfirm = false
                    viewModel.clearAllDownloadedFonts()
                },
            ) { Text(tr("确认清理", "Clear")) }
        },
        dismissButton = {
            TextButton(onClick = { clearFontCacheConfirm = false }) { Text(tr("取消", "Cancel")) }
        },
    )
    if (clearAllCacheConfirm) HeikaAlertDialog(
        onDismissRequest = { clearAllCacheConfirm = false },
        title = { Text(tr("一键清理全部缓存？", "Clear all caches?")) },
        text = {
            val fontSummary = if (cloudFontCacheBytes <= 0L) "0 B" else HeikaFontDownloader.formatFontSize(cloudFontCacheBytes)
            val fontRevertNote = if (activeCloudFontNameForDialog != null) {
                tr(
                    "\n\n当前使用的云端字体「$activeCloudFontNameForDialog」将自动恢复为 OPPO Sans 4.0。",
                    "\n\nActive cloud font \"$activeCloudFontNameForDialog\" will revert to OPPO Sans 4.0.",
                )
            } else {
                ""
            }
            Text(
                tr(
                    HeikaLocale.t("将同时清理图片磁盘缓存（${formatBytes(cacheBytes)}）、首页视频缓存（${formatBytes(bannerCacheBytes)}）与云端字体缓存（$fontSummary），不影响账号资料、草稿、本地导入字体与私聊本地保留。$fontRevertNote"),
                    "Clears image cache (${formatBytes(cacheBytes)}), banner video cache (${formatBytes(bannerCacheBytes)}), and cloud font cache ($fontSummary). Account data, drafts, imported custom fonts, and DM local files stay intact.$fontRevertNote",
                ),
            )
        },
        confirmButton = {
            TextButton(
                onClick = {
                    performHeikaHaptic(haptics, motion.haptics)
                    clearAllCacheConfirm = false
                    viewModel.clearAllCaches()
                },
            ) { Text(tr("全部清理", "Clear all")) }
        },
        dismissButton = {
            TextButton(onClick = { clearAllCacheConfirm = false }) { Text(tr("取消", "Cancel")) }
        },
    )
    fontImportError?.let { errorText ->
        HeikaAlertDialog(
            onDismissRequest = { fontImportError = null },
            title = { Text(HeikaLocale.t("导入字体失败")) },
            text = { Text(errorText) },
            confirmButton = {
                TextButton(onClick = { fontImportError = null }) { Text(HeikaLocale.t("知道了")) }
            },
        )
    }
    renameTargetFont?.let { target ->
        HeikaAlertDialog(
            onDismissRequest = { renameTargetFont = null },
            title = { Text(HeikaLocale.t("重命名字体")) },
            text = {
                OutlinedTextField(
                    value = renameFontDraft,
                    onValueChange = { if (it.length <= 48) renameFontDraft = it },
                    singleLine = true,
                    label = { Text(HeikaLocale.t("显示名称")) },
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                TextButton(
                    enabled = renameFontDraft.isNotBlank(),
                    onClick = {
                        val trimmed = renameFontDraft.trim()
                        renameTargetFont = null
                        viewModel.renameCustomFont(target.id, trimmed)
                    },
                ) { Text(HeikaLocale.t("保存")) }
            },
            dismissButton = {
                TextButton(onClick = { renameTargetFont = null }) { Text(HeikaLocale.t("取消")) }
            },
        )
    }
    deleteTargetCustomFont?.let { target ->
        HeikaAlertDialog(
            onDismissRequest = { deleteTargetCustomFont = null },
            title = { Text(HeikaLocale.t("删除本地字体？")) },
            text = {
                Text(
                    if (fontChoice == target.choiceId) {
                        HeikaLocale.t("将从本机移除「${target.name}」，并自动切换回 OPPO Sans 4.0。")
                    } else {
                        HeikaLocale.t("将从本机移除「${target.name}」（${HeikaFontDownloader.formatFontSize(target.sizeBytes)}）。")
                    },
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        deleteTargetCustomFont = null
                        viewModel.deleteCustomFont(target.id)
                    },
                ) { Text(HeikaLocale.t("删除"), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton(onClick = { deleteTargetCustomFont = null }) { Text(HeikaLocale.t("取消")) }
            },
        )
    }
}

@Composable
private fun SettingsHint(text: String, isError: Boolean = false) {
    Text(
        HeikaLocale.t(text),
        color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
        fontSize = 11.sp,
        lineHeight = 17.sp,
        modifier = Modifier.padding(start = 4.dp, end = 4.dp, top = 10.dp, bottom = 2.dp),
    )
}

@Composable
internal fun SettingsToggleRow(label: String, hint: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    val displayLabel = HeikaLocale.t(label)
    val displayHint = HeikaLocale.t(hint)
    val highlighted = isSettingsTitleMatch(label, LocalSettingsHighlight.current) || isSettingsTitleMatch(displayLabel, LocalSettingsHighlight.current)
    Row(
        Modifier.fillMaxWidth()
            .then(if (highlighted) Modifier.background(MaterialTheme.colorScheme.primary.copy(alpha = .08f)) else Modifier)
            .heightIn(min = 64.dp).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(displayLabel, color = if (highlighted) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium)
            Text(displayHint, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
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
                    HeikaNoticeBus.show(HeikaLocale.t("设置已更新：$title"), HeikaNoticeKind.SUCCESS)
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
    "crossfade" -> HeikaLocale.t("叠化")
    "shared" -> HeikaLocale.t("卡片连贯")
    else -> HeikaLocale.t("上下浮")
}
private fun themeLabel(value: String) = when (value) { "light" -> HeikaLocale.t("浅色"); "dark" -> HeikaLocale.t("深色"); else -> HeikaLocale.t("跟随系统") }
private fun layoutLabel(value: String) = if (value == "single") HeikaLocale.t("卡片单排") else HeikaLocale.t("信息流 · 双列瀑布流")
private fun readingLabel(value: String) = when (value) { "focus" -> HeikaLocale.t("专注"); "night" -> HeikaLocale.t("夜读"); else -> HeikaLocale.t("标准") }
private fun motionModeLabel(value: String) = when (value) { "enhanced" -> HeikaLocale.t("增强"); "reduce" -> HeikaLocale.t("极简"); else -> HeikaLocale.t("标准") }
private fun textSizeLabel(value: Float) = "${(value * 100).toInt()}%"

@Composable
private fun FontCategoryPill(
    label: String,
    textColor: Color,
    backgroundColor: Color,
    borderColor: Color,
) {
    Box(
        modifier = Modifier
            .height(18.dp)
            .clip(RoundedCornerShape(5.dp))
            .background(backgroundColor)
            .border(0.6.dp, borderColor, RoundedCornerShape(5.dp))
            .padding(horizontal = 6.dp, vertical = 2.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            color = textColor,
            maxLines = 1,
            softWrap = false,
            style = TextStyle(
                fontFamily = LocalTextStyle.current.fontFamily,
                fontSize = 10.sp,
                lineHeight = 11.sp,
                fontWeight = FontWeight.SemiBold,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            ),
        )
    }
}

@Composable
private fun LocalCustomFontRow(
    descriptor: LocalCustomFontDescriptor,
    previewFamily: FontFamily,
    isSelected: Boolean,
    onApply: () -> Unit,
    onRename: () -> Unit,
    onDelete: () -> Unit,
) {
    val accent = MaterialTheme.colorScheme.primary
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val outline = MaterialTheme.colorScheme.outline
    val sizeLabel = HeikaFontDownloader.formatFontSize(descriptor.sizeBytes)
    val extLabel = descriptor.fileName.substringAfterLast('.', missingDelimiterValue = "ttf").uppercase(Locale.US)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onApply)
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
                    .size(30.dp)
                    .clip(RoundedCornerShape(9.dp))
                    .background(if (isSelected) accent.copy(alpha = 0.16f) else accent.copy(alpha = 0.08f))
                    .border(
                        width = if (isSelected) 0.7.dp else 0.dp,
                        color = if (isSelected) accent.copy(alpha = 0.36f) else Color.Transparent,
                        shape = RoundedCornerShape(9.dp),
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = "文",
                    color = if (isSelected) accent else accent.copy(alpha = 0.85f),
                    fontFamily = previewFamily,
                    style = LocalTextStyle.current.copy(
                        fontFamily = previewFamily,
                        fontSize = 14.sp,
                        lineHeight = 16.sp,
                        fontWeight = FontWeight.SemiBold,
                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                    ),
                )
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = descriptor.name,
                        color = MaterialTheme.colorScheme.onSurface,
                        fontSize = 14.5.sp,
                        fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (isSelected) {
                        FontCategoryPill(
                            label = HeikaLocale.t("使用中"),
                            textColor = accent,
                            backgroundColor = accent.copy(alpha = 0.14f),
                            borderColor = accent.copy(alpha = 0.34f),
                        )
                    }
                    FontCategoryPill(
                        label = extLabel,
                        textColor = muted,
                        backgroundColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f),
                        borderColor = outline.copy(alpha = 0.28f),
                    )
                }
                Text(
                    text = buildString {
                        append(sizeLabel)
                        if (descriptor.isVariable) append(" · ").append(HeikaLocale.t("可变字重"))
                        append(" · ").append(HeikaLocale.t("仅本机"))
                    },
                    color = muted,
                    fontSize = 11.sp,
                )
            }
        }
        Text(
            text = HeikaLocale.t("黑卡排版示例 · 永和九年，暮春之初 AaBb123"),
            color = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.88f),
            fontFamily = previewFamily,
            fontSize = 13.5.sp,
            lineHeight = 19.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(8.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                .padding(horizontal = 10.dp, vertical = 7.dp),
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.End,
        ) {
            if (!isSelected) {
                TextButton(onClick = onApply, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp)) {
                    Text(HeikaLocale.t("应用"), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
            TextButton(onClick = onRename, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp)) {
                Text(HeikaLocale.t("重命名"), fontSize = 12.sp, color = muted)
            }
            TextButton(onClick = onDelete, contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp)) {
                Text(HeikaLocale.t("删除"), fontSize = 12.sp, color = MaterialTheme.colorScheme.error)
            }
        }
    }
}

@Composable
private fun UnifiedFontRow(
    name: String,
    subtitle: String,
    previewFamily: FontFamily?,
    categoryLabel: String?,
    isBuiltIn: Boolean,
    isDownloaded: Boolean,
    isAvailable: Boolean,
    isSelected: Boolean,
    downloadProgress: Float?,
    onSelect: () -> Unit,
    onDownload: () -> Unit,
    onCancelDownload: () -> Unit = {},
    onDelete: (() -> Unit)?,
) {
    val accent = MaterialTheme.colorScheme.primary
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val outline = MaterialTheme.colorScheme.outline
    val motion = LocalHeikaMotion.current
    val reducedMotion = motion.turboPerformance || HeikaMotion.normalizeMode(motion.mode) == "reduce"
    val speedScale = HeikaMotion.speedScale(motion.speed)
    val canSelect = isBuiltIn || isDownloaded
    val rowClick: (() -> Unit)? = when {
        canSelect -> onSelect
        downloadProgress != null -> onCancelDownload
        isAvailable -> onDownload
        else -> null
    }
    val rowInteractionSource = remember { MutableInteractionSource() }
    val animatedDownloadProgress by animateFloatAsState(
        targetValue = (downloadProgress ?: 0f).coerceIn(0f, 1f),
        animationSpec = if (reducedMotion) {
            snap()
        } else {
            tween(
                durationMillis = HeikaMotion.scaled(180, motion.mode, motion.speed),
                easing = HeikaMotion.iosDecel,
            )
        },
        label = "font-download-progress",
    )
    val selectedDotScale by animateFloatAsState(
        targetValue = if (isSelected) 1f else 0f,
        animationSpec = if (reducedMotion) {
            snap()
        } else {
            spring(
                dampingRatio = HeikaMotion.bouncyDamping,
                stiffness = (HeikaMotion.bouncyStiffness / speedScale).coerceIn(220f, 880f),
            )
        },
        label = "font-selected-dot-scale",
    )
    val selectedRingColor by animateColorAsState(
        targetValue = if (isSelected) accent else outline.copy(alpha = 0.65f),
        animationSpec = if (reducedMotion) {
            snap()
        } else {
            tween(HeikaMotion.scaled(180, motion.mode, motion.speed), easing = HeikaMotion.iosStandard)
        },
        label = "font-selected-ring-color",
    )

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 60.dp)
            .then(if (rowClick != null) Modifier.heikaPressScale(rowInteractionSource, pressedScale = 0.985f) else Modifier)
            .then(
                if (rowClick != null) {
                    Modifier.clickable(
                        interactionSource = rowInteractionSource,
                        indication = LocalIndication.current,
                        onClick = rowClick,
                    )
                } else {
                    Modifier
                },
            )
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Left glyph box (rendered with the actual FontFamily when downloaded or built-in)
        Box(
            modifier = Modifier
                .size(30.dp)
                .clip(RoundedCornerShape(9.dp))
                .background(if (isSelected) accent.copy(alpha = 0.16f) else accent.copy(alpha = 0.08f))
                .border(
                    width = if (isSelected) 0.7.dp else 0.dp,
                    color = if (isSelected) accent.copy(alpha = 0.36f) else Color.Transparent,
                    shape = RoundedCornerShape(9.dp),
                ),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = "T",
                color = if (isSelected) accent else accent.copy(alpha = 0.85f),
                fontFamily = previewFamily,
                style = LocalTextStyle.current.copy(
                    fontFamily = previewFamily ?: LocalTextStyle.current.fontFamily,
                    fontSize = 15.sp,
                    lineHeight = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                ),
            )
        }

        // Center name, category pill, subtitle, and inline download progress
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    text = name,
                    color = MaterialTheme.colorScheme.onSurface,
                    fontSize = 15.sp,
                    fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (!categoryLabel.isNullOrBlank()) {
                    FontCategoryPill(
                        label = categoryLabel,
                        textColor = if (isSelected) accent else muted,
                        backgroundColor = if (isSelected) accent.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f),
                        borderColor = if (isSelected) accent.copy(alpha = 0.34f) else outline.copy(alpha = 0.28f),
                    )
                }
            }
            Text(
                text = subtitle,
                color = muted,
                fontFamily = previewFamily,
                fontSize = 11.5.sp,
                lineHeight = 15.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (downloadProgress != null) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 2.dp)
                        .clickable(onClick = onCancelDownload),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(3.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(animatedDownloadProgress.coerceIn(0.03f, 1f))
                                .fillMaxHeight()
                                .clip(RoundedCornerShape(999.dp))
                                .background(accent),
                        )
                    }
                    Text(
                        text = "${(animatedDownloadProgress.coerceIn(0f, 1f) * 100).toInt()}%",
                        color = accent,
                        style = TextStyle(
                            fontFamily = LocalTextStyle.current.fontFamily,
                            fontSize = 10.sp,
                            lineHeight = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                        ),
                    )
                }
            }
        }

        // Right control
        when {
            canSelect -> {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    if (!isBuiltIn && onDelete != null) {
                        Box(
                            modifier = Modifier
                                .size(28.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .clickable(onClick = onDelete),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = HeikaIcons.Delete,
                                contentDescription = HeikaLocale.t("删除已下载字体"),
                                tint = muted.copy(alpha = 0.72f),
                                modifier = Modifier.size(15.dp),
                            )
                        }
                    }
                    Box(
                        modifier = Modifier
                            .size(20.dp)
                            .clip(CircleShape)
                            .border(
                                width = if (isSelected) 1.6.dp else 1.3.dp,
                                color = selectedRingColor,
                                shape = CircleShape,
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (selectedDotScale > 0.01f) {
                            Box(
                                modifier = Modifier
                                    .size(10.dp)
                                    .graphicsLayer {
                                        scaleX = selectedDotScale
                                        scaleY = selectedDotScale
                                    }
                                    .clip(CircleShape)
                                    .background(accent),
                            )
                        }
                    }
                }
            }
            downloadProgress != null -> {
                Row(
                    modifier = Modifier
                        .height(22.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.85f))
                        .border(0.7.dp, outline.copy(alpha = 0.36f), RoundedCornerShape(999.dp))
                        .clickable(onClick = onCancelDownload)
                        .padding(horizontal = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Icon(
                        imageVector = HeikaIcons.Close,
                        contentDescription = HeikaLocale.t("取消下载"),
                        tint = muted,
                        modifier = Modifier.size(11.dp),
                    )
                    Text(
                        text = HeikaLocale.t("取消"),
                        color = muted,
                        softWrap = false,
                        style = TextStyle(
                            fontFamily = LocalTextStyle.current.fontFamily,
                            fontSize = 10.5.sp,
                            lineHeight = 11.5.sp,
                            fontWeight = FontWeight.Medium,
                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                        ),
                    )
                }
            }
            isAvailable -> {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(accent.copy(alpha = 0.12f))
                        .border(0.8.dp, accent.copy(alpha = 0.44f), RoundedCornerShape(999.dp))
                        .clickable(onClick = onDownload)
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = HeikaLocale.t("下载"),
                        color = accent,
                        style = TextStyle(
                            fontFamily = LocalTextStyle.current.fontFamily,
                            fontSize = 11.5.sp,
                            lineHeight = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                        ),
                    )
                }
            }
            else -> {
                Text(
                    text = HeikaLocale.t("待上线"),
                    color = muted.copy(alpha = 0.68f),
                    style = TextStyle(
                        fontFamily = LocalTextStyle.current.fontFamily,
                        fontSize = 11.sp,
                        lineHeight = 12.sp,
                        fontWeight = FontWeight.Medium,
                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                    ),
                )
            }
        }
    }
}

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
        SettingsGroupTitle(if (title) HeikaLocale.t("标题大小") else HeikaLocale.t("正文大小"))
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
                    TextButton(onClick = { if (selected != 1f) onSelect(1f) }) { Text(HeikaLocale.t("恢复默认"), fontSize = 12.sp) }
                }
                androidx.compose.material3.Slider(
                    value = selected,
                    onValueChange = onSelect,
                    valueRange = minimum..maximum,
                    steps = 0,
                )
                Row(Modifier.fillMaxWidth()) {
                    Text(HeikaLocale.t("小"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp)
                    Text(HeikaLocale.t("拖动即时预览"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp, modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                    Text(HeikaLocale.t("大"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp)
                }
            }
        }
        Text(
            if (title) HeikaLocale.t("标题预览") else HeikaLocale.t("正文预览"),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 11.sp,
            modifier = Modifier.padding(top = 16.dp, bottom = 6.dp),
        )
        Text(
            if (title) HeikaLocale.t("黑卡 HEIKA") else HeikaLocale.t("阅读是一种长期主义。正文会随滑块无级缩放，行高按比例调整。"),
            color = MaterialTheme.colorScheme.onBackground,
            fontSize = if (title) previewTitle else previewBody,
            lineHeight = (if (title) previewTitle else previewBody) * if (title) 1.32f else 1.72f,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

private enum class SettingIconKey { PROFILE, SECURITY, RECOVERY, MEMBERSHIP, THEME, LAYOUT, READING, TRANSITION, FONT, LANGUAGE, NOTIFICATIONS, STORAGE, PRIVACY, MESSAGES, BLOCK, INFO }

private fun settingIcon(key: SettingIconKey): Int = when (key) {
    SettingIconKey.PROFILE -> HeikaIconRes.Profile
    SettingIconKey.SECURITY, SettingIconKey.RECOVERY -> HeikaIconRes.Shield
    SettingIconKey.MEMBERSHIP -> HeikaIconRes.Vip
    SettingIconKey.THEME -> HeikaIconRes.Magic
    SettingIconKey.LAYOUT -> HeikaIconRes.List
    SettingIconKey.READING -> HeikaIconRes.Text
    SettingIconKey.TRANSITION -> HeikaIconRes.Album
    SettingIconKey.FONT -> HeikaIconRes.Font
    SettingIconKey.LANGUAGE -> HeikaIconRes.Globe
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

private fun formatStorageSize(bytes: Long): String = when {
    bytes <= 0L -> "0 B"
    bytes >= 1024L * 1024L -> formatBytes(bytes)
    else -> String.format(Locale.US, "%.0f KB", (bytes / 1024.0).coerceAtLeast(1.0))
}

private fun formatGb(bytes: Long): String = when {
    bytes <= 0L -> "0 GB"
    bytes >= 1024L * 1024L * 1024L -> String.format(Locale.US, "%.1f GB", bytes / (1024.0 * 1024.0 * 1024.0))
    else -> formatStorageSize(bytes)
}

private data class DeviceStorageStats(
    val totalBytes: Long = 0L,
    val availableBytes: Long = 0L,
) {
    val usedBytes: Long get() = (totalBytes - availableBytes).coerceAtLeast(0L)
}

private fun sectionDepth(section: String): Int = when (section) {
    "body-size", "title-size" -> 3
    "theme", "layout", "reading", "text-size", "transition", "motion", "font", "language",
    "cache-capacity", "privacy-devices", "privacy-mfa", "privacy-controls",
    "privacy-recovery", "privacy-dm", "privacy-security-guide", "privacy-blocked",
    -> 2
    else -> 1
}

@Composable
private fun StorageOverviewCard(
    imageBytes: Long,
    videoBytes: Long,
    fontBytes: Long,
    keepBytes: Long,
    budgetTotalBytes: Long,
    deviceStorage: DeviceStorageStats,
    imageColor: Color,
    videoColor: Color,
    fontColor: Color,
    keepColor: Color,
) {
    val motion = LocalHeikaMotion.current
    val reduced = motion.turboPerformance || HeikaMotion.normalizeMode(motion.mode) == "reduce"
    val safeImage = imageBytes.coerceAtLeast(0L)
    val safeVideo = videoBytes.coerceAtLeast(0L)
    val safeFont = fontBytes.coerceAtLeast(0L)
    val safeKeep = keepBytes.coerceAtLeast(0L)
    val appTotal = safeImage + safeVideo + safeFont + safeKeep
    val budgetPercent = (appTotal.toFloat() / budgetTotalBytes.coerceAtLeast(1L).toFloat() * 100f).coerceIn(0f, 100f)
    val deviceAvailPercent = if (deviceStorage.availableBytes > 0L) {
        (appTotal.toFloat() / deviceStorage.availableBytes.toFloat() * 100f).coerceIn(0f, 100f)
    } else {
        0f
    }
    val devicePctLabel = when {
        appTotal <= 0L -> "0%"
        deviceAvailPercent < 0.1f -> "<0.1%"
        else -> String.format(Locale.US, "%.1f%%", deviceAvailPercent)
    }

    var entered by remember { mutableStateOf(reduced) }
    LaunchedEffect(reduced) {
        if (!entered) entered = true
    }
    val segTotal = appTotal.coerceAtLeast(1L).toFloat()
    val targetImageFrac = if (appTotal > 0L && entered) safeImage.toFloat() / segTotal else 0f
    val targetVideoFrac = if (appTotal > 0L && entered) safeVideo.toFloat() / segTotal else 0f
    val targetFontFrac = if (appTotal > 0L && entered) safeFont.toFloat() / segTotal else 0f
    val targetKeepFrac = if (appTotal > 0L && entered) safeKeep.toFloat() / segTotal else 0f

    val animSpec = if (reduced) {
        snap<Float>()
    } else {
        tween<Float>(
            durationMillis = HeikaMotion.scaled(420, motion.mode, motion.speed),
            easing = HeikaMotion.iosDecel,
        )
    }
    val imageFrac by animateFloatAsState(targetImageFrac, animationSpec = animSpec, label = "storage-seg-image")
    val videoFrac by animateFloatAsState(targetVideoFrac, animationSpec = animSpec, label = "storage-seg-video")
    val fontFrac by animateFloatAsState(targetFontFrac, animationSpec = animSpec, label = "storage-seg-font")
    val keepFrac by animateFloatAsState(targetKeepFrac, animationSpec = animSpec, label = "storage-seg-keep")
    val emptyFrac = (1f - (imageFrac + videoFrac + fontFrac + keepFrac).coerceIn(0f, 1f)).coerceAtLeast(0f)

    val shape = RoundedCornerShape(HeikaRadii.group)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.32f), shape)
            .padding(horizontal = 16.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = String.format(Locale.US, "%.1f%%", budgetPercent),
                    color = MaterialTheme.colorScheme.onSurface,
                    style = TextStyle(
                        fontFamily = LocalTextStyle.current.fontFamily,
                        fontSize = 30.sp,
                        lineHeight = 32.sp,
                        fontWeight = FontWeight.Bold,
                        fontFeatureSettings = "tnum",
                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                    ),
                )
                Text(
                    text = tr("已用缓存预算", "Cache budget used"),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 11.5.sp,
                )
            }
            Column(
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Text(
                    text = formatStorageSize(appTotal),
                    color = MaterialTheme.colorScheme.onSurface,
                    style = TextStyle(
                        fontFamily = LocalTextStyle.current.fontFamily,
                        fontSize = 15.sp,
                        lineHeight = 17.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFeatureSettings = "tnum",
                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                    ),
                )
                if (deviceStorage.availableBytes > 0L) {
                    Text(
                        text = HeikaLocale.t("${tr("可用", "Free")} ${formatGb(deviceStorage.availableBytes)} · ${tr("占可用空间", "of free")} $devicePctLabel"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 10.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(8.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant),
            horizontalArrangement = Arrangement.spacedBy(if (appTotal > 0L) 2.dp else 0.dp),
        ) {
            if (imageFrac > 0.001f) Box(Modifier.weight(imageFrac).fillMaxHeight().background(imageColor))
            if (videoFrac > 0.001f) Box(Modifier.weight(videoFrac).fillMaxHeight().background(videoColor))
            if (fontFrac > 0.001f) Box(Modifier.weight(fontFrac).fillMaxHeight().background(fontColor))
            if (keepFrac > 0.001f) Box(Modifier.weight(keepFrac).fillMaxHeight().background(keepColor))
            if (emptyFrac > 0.001f) Spacer(Modifier.weight(emptyFrac))
        }
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                StorageLegendItem(HeikaLocale.t("${tr("图片", "Images")} ${formatStorageSize(safeImage)}"), imageColor, Modifier.weight(1f))
                StorageLegendItem(HeikaLocale.t("${tr("视频", "Videos")} ${formatStorageSize(safeVideo)}"), videoColor, Modifier.weight(1f))
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                StorageLegendItem(
                    "${tr("字体", "Fonts")} ${if (safeFont <= 0L) "0 B" else HeikaFontDownloader.formatFontSize(safeFont)}",
                    fontColor,
                    Modifier.weight(1f),
                )
                StorageLegendItem(HeikaLocale.t("${tr("私聊", "DM")} ${formatStorageSize(safeKeep)}"), keepColor, Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun StorageCategoryRow(
    title: String,
    detail: String,
    progress: Float,
    accentColor: Color,
    iconRes: Int,
    clearing: Boolean,
    canClear: Boolean,
    showChevron: Boolean = false,
    onRowClick: (() -> Unit)? = null,
    onClear: () -> Unit,
) {
    val highlighted = isSettingsTitleMatch(title, LocalSettingsHighlight.current)
    val motion = LocalHeikaMotion.current
    val reduced = motion.turboPerformance || HeikaMotion.normalizeMode(motion.mode) == "reduce"
    val animatedProgress by animateFloatAsState(
        targetValue = progress.coerceIn(0f, 1f),
        animationSpec = if (reduced) snap() else tween(HeikaMotion.scaled(320, motion.mode, motion.speed), easing = HeikaMotion.iosDecel),
        label = "storage-row-progress",
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .then(if (highlighted) Modifier.background(MaterialTheme.colorScheme.primary.copy(alpha = 0.08f)) else Modifier)
            .then(if (onRowClick != null) Modifier.clickable(onClick = onRowClick) else Modifier)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            modifier = Modifier
                .size(32.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(accentColor.copy(alpha = 0.13f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                painterResource(iconRes),
                contentDescription = null,
                tint = accentColor,
                modifier = Modifier.size(17.dp),
            )
        }
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Text(
                    text = title,
                    color = if (highlighted) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                    fontSize = 13.5.sp,
                    fontWeight = if (highlighted) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (showChevron) {
                    Icon(
                        HeikaIcons.Forward,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.55f),
                        modifier = Modifier.size(14.dp),
                    )
                }
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(4.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant),
            ) {
                if (animatedProgress > 0.002f) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(animatedProgress.coerceAtLeast(0.02f))
                            .fillMaxHeight()
                            .clip(RoundedCornerShape(999.dp))
                            .background(accentColor),
                    )
                }
            }
            Text(
                text = detail,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                style = TextStyle(
                    fontFamily = LocalTextStyle.current.fontFamily,
                    fontSize = 11.sp,
                    lineHeight = 13.sp,
                    fontFeatureSettings = "tnum",
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                ),
            )
        }
        Box(
            modifier = Modifier
                .height(26.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(
                    if (canClear) accentColor.copy(alpha = 0.13f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                )
                .border(
                    width = 0.7.dp,
                    color = if (canClear) accentColor.copy(alpha = 0.36f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.18f),
                    shape = RoundedCornerShape(999.dp),
                )
                .clickable(enabled = canClear, onClick = onClear)
                .padding(horizontal = 11.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = if (clearing) tr("清理中", "…") else tr("清理", "Clear"),
                color = if (canClear) accentColor else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.55f),
                maxLines = 1,
                softWrap = false,
                style = TextStyle(
                    fontFamily = LocalTextStyle.current.fontFamily,
                    fontSize = 11.sp,
                    lineHeight = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                ),
            )
        }
    }
}

@Composable
private fun StorageLegendItem(
    label: String,
    color: Color,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(
            modifier = Modifier
                .size(6.dp)
                .clip(CircleShape)
                .background(color),
        )
        Text(
            text = label,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            style = TextStyle(
                fontFamily = LocalTextStyle.current.fontFamily,
                fontSize = 11.sp,
                lineHeight = 12.sp,
                fontFeatureSettings = "tnum",
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            ),
        )
    }
}
