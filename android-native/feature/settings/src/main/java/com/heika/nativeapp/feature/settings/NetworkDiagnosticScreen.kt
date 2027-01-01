package com.heika.nativeapp.feature.settings

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.statusBarsPadding
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.NetworkDiagnosticTone
import com.heika.nativeapp.ui.NetworkRegionNoticeViewModel
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun NetworkDiagnosticScreen(
    onBack: () -> Unit,
    onOpenFeedback: () -> Unit = {},
    viewModel: NetworkRegionNoticeViewModel = hiltViewModel(),
) {
    val diag by viewModel.diagnostic.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val dark = LocalHeikaDark.current

    LaunchedEffect(Unit) {
        viewModel.runFullDiagnostic()
    }
    DisposableEffect(Unit) {
        viewModel.observeNetworkChanges()
        onDispose { viewModel.stopObservingNetworkChanges() }
    }

    val okColor = if (dark) Color(0xFF4ADE80) else Color(0xFF15803D)
    val warnColor = if (dark) Color(0xFFF5C469) else Color(0xFFB45309)
    val badColor = if (dark) Color(0xFFF87171) else Color(0xFFDC2626)
    val checkingColor = MaterialTheme.colorScheme.primary

    fun toneColor(tone: NetworkDiagnosticTone): Color = when (tone) {
        NetworkDiagnosticTone.OK -> okColor
        NetworkDiagnosticTone.WARN -> warnColor
        NetworkDiagnosticTone.BAD -> badColor
        NetworkDiagnosticTone.CHECKING -> checkingColor
    }

    val overallTone = diag.overallTone
    val overallAccent = toneColor(overallTone)
    val checkedTimeText = if (diag.lastCheckedAt > 0L) {
        SimpleDateFormat("HH:mm:ss", Locale.CHINA).format(Date(diag.lastCheckedAt))
    } else "检测中"

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        BackHeader(HeikaLocale.t("网络环境检测"), onBack)
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 36.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (diag.networkChangedHint) {
                item(key = "network-changed") {
                    val shape = RoundedCornerShape(14.dp)
                    Row(
                        Modifier.fillMaxWidth()
                            .clip(shape)
                            .background(warnColor.copy(alpha = if (dark) .16f else .12f))
                            .border(.8.dp, warnColor.copy(alpha = .45f), shape)
                            .clickable { viewModel.runFullDiagnostic() }
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(HeikaIcons.Retry, null, tint = warnColor, modifier = Modifier.size(16.dp))
                        Text(
                            HeikaLocale.t("检测到网络切换（${diag.networkTransport}），点击立即重测"),
                            color = MaterialTheme.colorScheme.onBackground,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
            item(key = "hero") {
                val heroShape = RoundedCornerShape(HeikaRadii.group)
                Column(
                    Modifier.fillMaxWidth()
                        .clip(heroShape)
                        .background(MaterialTheme.colorScheme.surface)
                        .border(.9.dp, overallAccent.copy(alpha = if (dark) .36f else .30f), heroShape)
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Box(
                            Modifier.size(38.dp).clip(CircleShape).background(overallAccent.copy(alpha = .14f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (diag.checkingAll) {
                                CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = overallAccent)
                            } else {
                                Icon(HeikaIcons.Globe, null, tint = overallAccent, modifier = Modifier.size(19.dp))
                            }
                        }
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                diag.overallTitle,
                                color = MaterialTheme.colorScheme.onBackground,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                HeikaLocale.t("检测时间 $checkedTimeText · 应用层响应耗时，不代表纯网络 RTT"),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.sp,
                            )
                        }
                    }
                    if (diag.regionMessage.isNotBlank()) {
                        Text(
                            diag.regionMessage,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                            lineHeight = 18.sp,
                            modifier = Modifier.fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = if (dark) .36f else .55f))
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                        )
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = { viewModel.runFullDiagnostic() },
                            enabled = !diag.checkingAll,
                            modifier = Modifier.weight(1f).height(40.dp),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.primary,
                                contentColor = MaterialTheme.colorScheme.onPrimary,
                            ),
                        ) {
                            Icon(HeikaIcons.Retry, null, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.size(6.dp))
                            Text(if (diag.checkingAll) HeikaLocale.t("全面检测中…") else HeikaLocale.t("重新全面检测"), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                        OutlinedButton(
                            onClick = {
                                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                clipboard?.setPrimaryClip(ClipData.newPlainText(HeikaLocale.t("HEIKA 网络诊断摘要"), viewModel.buildDiagnosticSummary()))
                                HeikaNoticeBus.show(HeikaLocale.t("已复制诊断摘要"), HeikaNoticeKind.SUCCESS)
                            },
                            modifier = Modifier.height(40.dp),
                            shape = RoundedCornerShape(12.dp),
                        ) {
                            Icon(HeikaIcons.Copy, null, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.size(5.dp))
                            Text(HeikaLocale.t("复制摘要"), fontSize = 12.sp)
                        }
                    }
                }
            }

            item(key = "api-card") {
                DiagnosticModuleCard(
                    title = HeikaLocale.t("黑卡本站接口"),
                    icon = HeikaIcons.Globe,
                    statusText = diag.apiStatusText,
                    metric = diag.apiLatencyMs?.let { "$it ms" } ?: "—",
                    detail = diag.apiDetail,
                    accent = toneColor(diag.apiTone),
                    busy = diag.checkingAll || diag.busyKey == "api",
                    rows = listOf(
                        "服务区域" to diag.region.ifBlank { HeikaLocale.t("本站") },
                        "采样序列" to if (diag.apiSamples.isNotEmpty()) "${diag.apiSamples.joinToString(" / ")} ms" else "—",
                        "状态码" to (diag.apiHttpStatus?.toString() ?: "—"),
                        "慢响应阈值" to "${diag.latencyThresholdMs} ms",
                    ),
                    onRecheck = { viewModel.runSingleDiagnostic("api") },
                )
            }

            item(key = "static-card") {
                DiagnosticModuleCard(
                    title = HeikaLocale.t("静态资源连通性"),
                    icon = HeikaIcons.Storage,
                    statusText = diag.staticStatusText,
                    metric = diag.staticLatencyMs?.let { "$it ms" } ?: "—",
                    detail = diag.staticDetail,
                    accent = toneColor(diag.staticTone),
                    busy = diag.checkingAll || diag.busyKey == "static",
                    rows = listOf(
                        "探测路径" to diag.staticAssetPath,
                        "状态码" to (diag.staticHttpStatus?.toString() ?: "—"),
                    ),
                    onRecheck = { viewModel.runSingleDiagnostic("static") },
                )
            }

            item(key = "env-card") {
                DiagnosticModuleCard(
                    title = HeikaLocale.t("设备与运行环境"),
                    icon = HeikaIcons.Info,
                    statusText = diag.envStatusText,
                    metric = diag.networkTransport,
                    detail = if (diag.vpnActive) "检测到系统代理或加密隧道已开启" else "直连网络通道",
                    accent = toneColor(diag.envTone),
                    busy = diag.checkingAll || diag.busyKey == "env",
                    rows = listOf(
                        "网络状态" to if (diag.online) HeikaLocale.t("在线") else HeikaLocale.t("离线"),
                        "接入类型" to diag.networkTransport,
                        "代理 / VPN" to if (diag.vpnActive) "已启用" else "未检测到",
                        "客户端版本" to "Android v${BuildConfig.VERSION_NAME}",
                        "接口地址" to BuildConfig.API_BASE_URL.removePrefix("https://").removePrefix("http://"),
                    ),
                    onRecheck = { viewModel.runSingleDiagnostic("env") },
                )
            }
            item(key = "advice-history") {
                val cardShape = RoundedCornerShape(HeikaRadii.group)
                Column(
                    Modifier.fillMaxWidth()
                        .clip(cardShape)
                        .background(MaterialTheme.colorScheme.surface)
                        .border(.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = if (dark) .35f else .22f), cardShape)
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(HeikaLocale.t("根因排查建议"), color = MaterialTheme.colorScheme.onBackground, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                    Text(diag.rootCauseAdvice, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
                    if (diag.history.isNotEmpty()) {
                        androidx.compose.material3.HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = .24f))
                        Text(HeikaLocale.t("最近 ${diag.history.size} 次测速对比"), color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                        diag.history.forEach { item ->
                            val t = SimpleDateFormat("HH:mm:ss", Locale.CHINA).format(Date(item.timestamp))
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(t, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                                Text(item.transport, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp, modifier = Modifier.weight(1f))
                                Text(
                                    item.apiLatencyMs?.let { "$it ms" } ?: HeikaLocale.t("超时/失败"),
                                    color = toneColor(item.tone),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(
                            Modifier.weight(1f)
                                .clip(RoundedCornerShape(11.dp))
                                .background(MaterialTheme.colorScheme.primary.copy(alpha = .12f))
                                .border(.75.dp, MaterialTheme.colorScheme.primary.copy(alpha = .35f), RoundedCornerShape(11.dp))
                                .clickable {
                                    val report = viewModel.buildRedactedDiagnosticReport()
                                    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                    cm?.setPrimaryClip(ClipData.newPlainText(HeikaLocale.t("HEIKA 脱敏诊断报告"), report))
                                    HeikaNoticeBus.show(HeikaLocale.t("已复制脱敏诊断报告，可直接粘贴至意见反馈"), HeikaNoticeKind.SUCCESS)
                                    onOpenFeedback()
                                }
                                .padding(vertical = 10.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(HeikaLocale.t("附带脱敏诊断报告去反馈"), color = MaterialTheme.colorScheme.primary, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DiagnosticModuleCard(
    title: String,
    icon: ImageVector,
    statusText: String,
    metric: String,
    detail: String,
    accent: Color,
    busy: Boolean,
    rows: List<Pair<String, String>>,
    onRecheck: () -> Unit,
) {
    val shape = RoundedCornerShape(HeikaRadii.group)
    Column(
        Modifier.fillMaxWidth()
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = .32f), shape)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
            Box(
                Modifier.size(32.dp).clip(RoundedCornerShape(10.dp)).background(accent.copy(alpha = .13f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(icon, null, tint = accent, modifier = Modifier.size(16.dp))
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                Text(detail, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(metric, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                Text(statusText, color = accent, fontSize = 10.5.sp, fontWeight = FontWeight.Medium)
            }
        }
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .42f))
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            rows.forEach { (label, value) ->
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, modifier = Modifier.weight(1f))
                    Text(value, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            Box(
                Modifier.clip(RoundedCornerShape(999.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .5f))
                    .clickable(enabled = !busy, onClick = onRecheck)
                    .padding(horizontal = 11.dp, vertical = 5.dp),
            ) {
                Text(if (busy) HeikaLocale.t("检测中…") else HeikaLocale.t("单项重测"), color = MaterialTheme.colorScheme.primary, fontSize = 11.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}
