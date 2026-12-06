package com.heika.nativeapp.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun NetworkAccessNoticeBanner(
    state: NetworkNoticeState,
    onRecheck: () -> Unit,
    onDismiss: () -> Unit,
    onDisable: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(12.dp)
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = shape,
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, Brush.linearGradient(listOf(MaterialTheme.colorScheme.tertiary.copy(alpha = .82f), MaterialTheme.colorScheme.outlineVariant, MaterialTheme.colorScheme.primary.copy(alpha = .62f)))),
        shadowElevation = 8.dp,
    ) {
        Column(Modifier.padding(horizontal = 14.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("网络", color = MaterialTheme.colorScheme.tertiary, fontSize = 10.sp)
                Column(Modifier.weight(1f)) {
                    Text(if (state.config.enabled) "网络访问优化 · ${state.config.region}" else "网络访问检测 · 本站", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                    Text(
                        if (state.quality == NetworkQuality.SLOW || state.quality == NetworkQuality.TIMEOUT || state.quality == NetworkQuality.OFFLINE) "连接质量可能影响访问" else if (state.config.enabled) "获得更流畅的黑卡体验" else "检测黑卡服务响应",
                        color = MaterialTheme.colorScheme.onSurface,
                        fontSize = 13.sp,
                        style = MaterialTheme.typography.titleSmall,
                    )
                }
                IconButton(onClick = onDismiss) {
                    Icon(HeikaIcons.Close, contentDescription = "本次收起", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Text(state.config.message, color = MaterialTheme.colorScheme.onSurface, fontSize = 11.sp, lineHeight = 17.sp)
            Text(
                text = when (state.quality) {
                    NetworkQuality.CHECKING -> "正在检测本站接口响应…"
                    NetworkQuality.NORMAL -> state.latencyMs?.let { "连接正常 · 本站响应 ${it} ms" } ?: "连接正常"
                    NetworkQuality.SLOW -> "本站响应较慢 · ${state.latencyMs} ms"
                    NetworkQuality.OFFLINE -> "当前设备显示网络已断开，请检查连接后重试。"
                    NetworkQuality.TIMEOUT -> "本站检测请求超时，暂时无法确认连接质量。"
                    NetworkQuality.UNAVAILABLE -> "本站检测接口暂不可用，无法判断当前网络质量。"
                } + " · 应用层响应耗时，不代表纯网络 RTT",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 10.sp,
                lineHeight = 15.sp,
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = onRecheck) { Text(if (state.quality == NetworkQuality.CHECKING) "检测中…" else "重新检测", fontSize = 11.sp) }
                Spacer(Modifier.weight(1f))
                TextButton(onClick = onDismiss) { Text("本次收起", fontSize = 10.sp) }
                if (state.config.enabled) TextButton(onClick = onDisable) { Text("不再提醒", fontSize = 10.sp) }
            }
        }
    }
}
