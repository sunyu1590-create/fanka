package com.heika.nativeapp.ui

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.data.HeikaLocale

@Composable
fun NetworkAccessNoticeBanner(
    state: NetworkNoticeState,
    onRecheck: () -> Unit,
    onOpenDiagnostic: () -> Unit,
    onDismiss: () -> Unit,
    onDisable: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val dark = LocalHeikaDark.current
    val motionReduced = rememberMotionReduced()
    val accentGold = MaterialTheme.colorScheme.primary
    val cardShape = RoundedCornerShape(24.dp)

    val surfaceColor = if (dark) Color(0xFF14151A).copy(alpha = 0.94f) else Color(0xFFFCFBF8).copy(alpha = 0.97f)
    val topSheenColor = if (dark) accentGold.copy(alpha = 0.08f) else accentGold.copy(alpha = 0.07f)
    val titleColor = if (dark) Color(0xFFF6F4EE) else MaterialTheme.colorScheme.onSurface
    val bodyColor = if (dark) Color(0xFFC8C7CE) else MaterialTheme.colorScheme.onSurfaceVariant
    val captionColor = if (dark) Color(0xFF96969F) else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.85f)
    val subtleDivider = if (dark) Color.White.copy(alpha = 0.10f) else Color.Black.copy(alpha = 0.09f)
    val closeBg = if (dark) Color.White.copy(alpha = 0.07f) else Color.Black.copy(alpha = 0.05f)
    val closeBorder = if (dark) Color.White.copy(alpha = 0.10f) else Color.Black.copy(alpha = 0.08f)
    val capsuleBg = if (dark) Color.White.copy(alpha = 0.055f) else Color.Black.copy(alpha = 0.038f)
    val capsuleBorder = if (dark) Color.White.copy(alpha = 0.085f) else Color.Black.copy(alpha = 0.07f)

    val borderBrush = Brush.verticalGradient(
        colorStops = if (dark) {
            arrayOf(
                0.0f to accentGold.copy(alpha = 0.62f),
                0.28f to Color.White.copy(alpha = 0.16f),
                1.0f to Color.White.copy(alpha = 0.06f),
            )
        } else {
            arrayOf(
                0.0f to accentGold.copy(alpha = 0.52f),
                0.30f to Color(0xFFD2C9B8),
                1.0f to Color(0xFFE3DDD1),
            )
        },
    )

    val isChecking = state.quality == NetworkQuality.CHECKING
    val statusDotColor = when (state.quality) {
        NetworkQuality.NORMAL -> Color(0xFF34C759)
        NetworkQuality.SLOW -> Color(0xFFFFB020)
        NetworkQuality.OFFLINE, NetworkQuality.TIMEOUT, NetworkQuality.UNAVAILABLE -> Color(0xFFFF5A5F)
        NetworkQuality.CHECKING -> accentGold
    }
    val statusLabel = when (state.quality) {
        NetworkQuality.CHECKING -> HeikaLocale.t("正在检测响应…")
        NetworkQuality.NORMAL -> state.latencyMs?.let { HeikaLocale.t("连接正常 · ${it} ms") } ?: HeikaLocale.t("连接正常")
        NetworkQuality.SLOW -> state.latencyMs?.let { HeikaLocale.t("响应较慢 · ${it} ms") } ?: HeikaLocale.t("响应较慢")
        NetworkQuality.OFFLINE -> HeikaLocale.t("当前网络已断开")
        NetworkQuality.TIMEOUT -> HeikaLocale.t("检测请求超时")
        NetworkQuality.UNAVAILABLE -> HeikaLocale.t("检测接口暂不可用")
    }
    val titleText = when {
        state.quality == NetworkQuality.SLOW || state.quality == NetworkQuality.TIMEOUT || state.quality == NetworkQuality.OFFLINE ->
            HeikaLocale.t("连接质量可能影响访问")
        state.config.enabled -> HeikaLocale.t("获得更流畅的黑卡体验")
        else -> HeikaLocale.t("检测黑卡服务响应")
    }
    val regionCaption = if (state.config.enabled) {
        HeikaLocale.t("网络访问优化 · ${state.config.region}")
    } else {
        HeikaLocale.t("网络访问检测 · 本站")
    }

    val pulseAlpha = if (isChecking && !motionReduced) {
        val transition = rememberInfiniteTransition(label = "network-status-pulse")
        val animated by transition.animateFloat(
            initialValue = 0.45f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 720),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "network-status-alpha",
        )
        animated
    } else {
        1f
    }

    Surface(
        modifier = modifier
            .widthIn(max = 360.dp)
            .fillMaxWidth()
            .pointerInput(Unit) { detectTapGestures { } },
        shape = cardShape,
        color = surfaceColor,
        tonalElevation = 0.dp,
        shadowElevation = 24.dp,
        border = BorderStroke(1.dp, borderBrush),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .background(
                    Brush.verticalGradient(
                        colorStops = arrayOf(
                            0.0f to topSheenColor,
                            0.36f to Color.Transparent,
                        ),
                    ),
                ),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 18.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                // Top row: gold badge pill + region caption + circular close button
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(accentGold.copy(alpha = if (dark) 0.14f else 0.12f))
                            .border(0.75.dp, accentGold.copy(alpha = 0.36f), CircleShape)
                            .padding(horizontal = 8.dp, vertical = 3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(
                            imageVector = HeikaIcons.Globe,
                            contentDescription = null,
                            tint = accentGold,
                            modifier = Modifier.size(11.dp),
                        )
                        Text(
                            text = HeikaLocale.t("网络"),
                            color = accentGold,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                    Text(
                        text = regionCaption,
                        color = captionColor,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .background(closeBg)
                            .border(0.75.dp, closeBorder, CircleShape)
                            .clickable(onClick = onDismiss),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = HeikaIcons.Close,
                            contentDescription = HeikaLocale.t("本次收起"),
                            tint = bodyColor,
                            modifier = Modifier.size(15.dp),
                        )
                    }
                }

                // Title & body copy
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = titleText,
                        color = titleColor,
                        fontSize = 18.sp,
                        lineHeight = 24.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    if (state.config.message.isNotBlank()) {
                        Text(
                            text = state.config.message,
                            color = bodyColor,
                            fontSize = 13.sp,
                            lineHeight = 19.5.sp,
                        )
                    }
                }

                // Compact latency status capsule
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(capsuleBg)
                        .border(0.75.dp, capsuleBorder, RoundedCornerShape(14.dp))
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(14.dp)
                                .graphicsLayer { alpha = pulseAlpha },
                            contentAlignment = Alignment.Center,
                        ) {
                            Box(
                                Modifier
                                    .size(14.dp)
                                    .clip(CircleShape)
                                    .background(statusDotColor.copy(alpha = 0.22f)),
                            )
                            Box(
                                Modifier
                                    .size(7.dp)
                                    .clip(CircleShape)
                                    .background(statusDotColor),
                            )
                        }
                        Text(
                            text = statusLabel,
                            color = titleColor,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text(
                        text = HeikaLocale.t("应用层响应耗时"),
                        color = captionColor.copy(alpha = 0.85f),
                        fontSize = 10.sp,
                        maxLines = 1,
                        softWrap = false,
                    )
                }

                // Actions: full-width primary CTA + balanced bottom row
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = onOpenDiagnostic,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(44.dp),
                        shape = RoundedCornerShape(14.dp),
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 0.dp),
                        elevation = ButtonDefaults.buttonElevation(
                            defaultElevation = 0.dp,
                            pressedElevation = 0.dp,
                        ),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = accentGold,
                            contentColor = MaterialTheme.colorScheme.onPrimary,
                        ),
                    ) {
                        Text(
                            text = HeikaLocale.t("进入网络环境检测"),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        ModalFooterAction(
                            label = if (isChecking) HeikaLocale.t("检测中…") else HeikaLocale.t("重测"),
                            enabled = !isChecking,
                            color = if (isChecking) captionColor else titleColor.copy(alpha = 0.86f),
                            showRetryIcon = !isChecking,
                            onClick = onRecheck,
                            modifier = Modifier.weight(1f),
                        )
                        Box(
                            Modifier
                                .width(1.dp)
                                .height(14.dp)
                                .background(subtleDivider),
                        )
                        ModalFooterAction(
                            label = HeikaLocale.t("收起"),
                            enabled = true,
                            color = bodyColor,
                            showRetryIcon = false,
                            onClick = onDismiss,
                            modifier = Modifier.weight(1f),
                        )
                        if (state.config.enabled) {
                            Box(
                                Modifier
                                    .width(1.dp)
                                    .height(14.dp)
                                    .background(subtleDivider),
                            )
                            ModalFooterAction(
                                label = HeikaLocale.t("不再提醒"),
                                enabled = true,
                                color = captionColor,
                                showRetryIcon = false,
                                onClick = onDisable,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ModalFooterAction(
    label: String,
    enabled: Boolean,
    color: Color,
    showRetryIcon: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .height(34.dp)
            .clip(RoundedCornerShape(10.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally),
    ) {
        if (showRetryIcon) {
            Icon(
                imageVector = HeikaIcons.Retry,
                contentDescription = null,
                tint = color,
                modifier = Modifier.size(12.dp),
            )
        }
        Text(
            text = label,
            color = color,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            softWrap = false,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
