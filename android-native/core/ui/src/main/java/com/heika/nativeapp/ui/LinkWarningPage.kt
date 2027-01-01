package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * 站外链接提示页（仅在真正离开黑卡、唤起系统外部浏览器前触发）。
 *
 * 与网页端 /link-warning 保持同一套克制现代的圆角卡片与胶囊按钮视觉语言，
 * 完整适配状态栏/手势条安全区与深浅双模式液态玻璃。
 */
@Composable
fun LinkWarningPage(
    url: String,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    confirmActionLabel: String = "继续用浏览器打开",
    dismissActionLabel: String = "留在黑卡",
    onConfirmOpenExternal: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val dark = LocalHeikaDark.current
    val target = remember(url) { runCatching { Uri.parse(url.trim()) }.getOrNull() }
    val host = target?.host.orEmpty()
    val isHttps = target?.scheme.equals("https", ignoreCase = true)
    val path = remember(target) {
        val raw = target?.encodedPath.orEmpty().ifBlank { "/" }
        runCatching { Uri.decode(raw) }.getOrDefault(raw).take(96)
    }
    val valid = target != null && (target.scheme == "http" || target.scheme == "https") && host.isNotBlank()
    val cardShape = RoundedCornerShape(22.dp)
    val bgColor = MaterialTheme.colorScheme.background
    val onBg = MaterialTheme.colorScheme.onBackground
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val hairline = MaterialTheme.colorScheme.outline.copy(alpha = if (dark) 0.24f else 0.16f)

    BackHandler(enabled = true) { onDismiss() }

    Box(
        modifier
            .fillMaxSize()
            .background(bgColor),
    ) {
        // 顶部柔和氛围光晕，克制提升空间层次。
        Box(
            Modifier
                .fillMaxWidth()
                .height(260.dp)
                .background(
                    Brush.verticalGradient(
                        listOf(
                            onBg.copy(alpha = if (dark) 0.06f else 0.04f),
                            Color.Transparent,
                        ),
                    ),
                ),
        )
        Column(
            Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .navigationBarsPadding(),
        ) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .height(54.dp)
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                HeikaLiquidGlassBox(
                    hazeState = null,
                    tier = LiquidGlassTier.Navigation,
                    shape = CircleShape,
                    tintAlpha = if (dark) 0.62f else 0.86f,
                    shadowElevation = 0.dp,
                    modifier = Modifier
                        .size(38.dp)
                        .clickable(onClick = onDismiss),
                    contentPadding = PaddingValues(0.dp),
                ) {
                    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Icon(HeikaIcons.Back, HeikaLocale.t("返回"), tint = onBg, modifier = Modifier.size(18.dp))
                    }
                }
                Text(
                    HeikaLocale.t("外部链接提示"),
                    color = onBg,
                    fontSize = 15.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 18.dp, vertical = 14.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                HeikaLiquidGlassBox(
                    hazeState = null,
                    tier = LiquidGlassTier.Menu,
                    shape = cardShape,
                    tintAlpha = if (dark) 0.72f else 0.92f,
                    shadowElevation = 0.dp,
                    modifier = Modifier.fillMaxWidth(),
                    contentPadding = PaddingValues(horizontal = 20.dp, vertical = 24.dp),
                ) {
                    Column(Modifier.fillMaxWidth()) {
                        Row(
                            Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.Top,
                            horizontalArrangement = Arrangement.spacedBy(13.dp),
                        ) {
                            Box(
                                Modifier
                                    .size(44.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(onBg.copy(alpha = if (dark) 0.08f else 0.06f))
                                    .border(0.6.dp, hairline, RoundedCornerShape(14.dp)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(HeikaIcons.Shield, null, tint = onBg, modifier = Modifier.size(21.dp))
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text(
                                    if (valid) HeikaLocale.t("即将离开黑卡") else HeikaLocale.t("这个链接打不开"),
                                    color = onBg,
                                    fontSize = 19.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    if (valid) HeikaLocale.t("接下来将唤起外部浏览器打开站外地址，它不属于黑卡，也不受黑卡管理。")
                                    else "这个地址无效，或者不是可以打开的站外链接。",
                                    color = muted,
                                    fontSize = 12.5.sp,
                                    lineHeight = 19.sp,
                                )
                            }
                        }
                        if (valid) {
                            HorizontalDivider(Modifier.padding(vertical = 18.dp), thickness = 0.5.dp, color = hairline)
                            Column(
                                Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(bgColor.copy(alpha = if (dark) 0.74f else 0.85f))
                                    .border(0.6.dp, hairline, RoundedCornerShape(14.dp))
                                    .padding(horizontal = 13.dp, vertical = 12.dp),
                                verticalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                                ) {
                                    Icon(
                                        imageVector = if (isHttps) HeikaIcons.Locked else HeikaIcons.Warning,
                                        contentDescription = null,
                                        tint = if (isHttps) Color(0xFF34D399) else Color(0xFFF59E0B),
                                        modifier = Modifier.size(13.dp),
                                    )
                                    Text(
                                        host,
                                        color = onBg,
                                        fontSize = 13.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Text(
                                        if (isHttps) "HTTPS" else "HTTP",
                                        color = if (isHttps) Color(0xFF10B981) else Color(0xFFF59E0B),
                                        fontSize = 9.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier
                                            .clip(CircleShape)
                                            .background((if (isHttps) Color(0xFF10B981) else Color(0xFFF59E0B)).copy(alpha = 0.13f))
                                            .padding(horizontal = 7.dp, vertical = 2.dp),
                                    )
                                    Box(
                                        Modifier
                                            .size(26.dp)
                                            .clip(CircleShape)
                                            .clickable {
                                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                                cm.setPrimaryClip(ClipData.newPlainText(HeikaLocale.t("站外链接"), url.trim()))
                                                HeikaNoticeBus.show(HeikaLocale.t("已复制链接"), HeikaNoticeKind.SUCCESS)
                                            },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(HeikaIcons.Copy, HeikaLocale.t("复制链接"), tint = muted, modifier = Modifier.size(14.dp))
                                    }
                                }
                                Text(
                                    path,
                                    color = muted,
                                    fontSize = 11.5.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Spacer(Modifier.height(16.dp))
                            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                                listOf(
                                    HeikaLocale.t("站外页面可能要求登录、付款或下载文件，请先确认来源可信。"),
                                    HeikaLocale.t("不要在任何站外页面输入黑卡账号、密码或恢复码。"),
                                    "下载安装包、脚本或可执行文件前，请自行确认安全性。",
                                ).forEach { line ->
                                    Row(Modifier.fillMaxWidth()) {
                                        Text("·", color = muted, fontSize = 13.sp, modifier = Modifier.width(12.dp))
                                        Text(line, color = muted, fontSize = 12.sp, lineHeight = 19.sp, modifier = Modifier.weight(1f))
                                    }
                                }
                            }
                            HorizontalDivider(Modifier.padding(vertical = 16.dp), thickness = 0.5.dp, color = hairline)
                            Text(
                                HeikaLocale.t("继续访问即表示你理解并自行承担相关风险，黑卡不对站外内容负责。"),
                                color = muted.copy(alpha = 0.80f),
                                fontSize = 11.sp,
                                lineHeight = 17.sp,
                            )
                        }
                        Spacer(Modifier.height(18.dp))
                        if (valid) {
                            val primaryInteraction = remember { MutableInteractionSource() }
                            val primaryPressed by primaryInteraction.collectIsPressedAsState()
                            Box(
                                Modifier
                                    .fillMaxWidth()
                                    .height(48.dp)
                                    .heikaElasticPress(primaryPressed, pressedScale = 0.97f, glowShape = CircleShape)
                                    .clip(CircleShape)
                                    .background(onBg)
                                    .clickable(interactionSource = primaryInteraction, indication = null) {
                                        onDismiss()
                                        if (onConfirmOpenExternal != null) {
                                            onConfirmOpenExternal()
                                        } else {
                                            runCatching {
                                                context.startActivity(Intent(Intent.ACTION_VIEW, target).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                                            }.onFailure {
                                                HeikaNoticeBus.show(HeikaLocale.t("没有能打开该链接的应用"), HeikaNoticeKind.ERROR)
                                            }
                                        }
                                    },
                                contentAlignment = Alignment.Center,
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                                    Text(confirmActionLabel, color = bgColor, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                    Icon(HeikaIcons.OpenInNew, null, tint = bgColor, modifier = Modifier.size(15.dp))
                                }
                            }
                            Spacer(Modifier.height(10.dp))
                        }
                        val secondaryInteraction = remember { MutableInteractionSource() }
                        val secondaryPressed by secondaryInteraction.collectIsPressedAsState()
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .height(46.dp)
                                .heikaElasticPress(secondaryPressed, pressedScale = 0.97f, glowShape = CircleShape)
                                .clip(CircleShape)
                                .background(bgColor.copy(alpha = if (dark) 0.50f else 0.72f))
                                .border(0.75.dp, hairline, CircleShape)
                                .clickable(interactionSource = secondaryInteraction, indication = null, onClick = onDismiss),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(dismissActionLabel, color = onBg, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}
