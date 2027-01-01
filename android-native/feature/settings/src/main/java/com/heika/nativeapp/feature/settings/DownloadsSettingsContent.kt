package com.heika.nativeapp.feature.settings

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heika.nativeapp.data.HeikaDownloadItem
import com.heika.nativeapp.data.HeikaDownloadManager
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidSwitch
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.LocalHeikaDark
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.delay

private enum class DownloadFilter(val label: String) {
    ALL(HeikaLocale.t("全部")),
    RUNNING(HeikaLocale.t("下载中")),
    COMPLETED(HeikaLocale.t("已完成")),
    FAILED(HeikaLocale.t("失败")),
}

@Composable
internal fun DownloadsSettingsContent(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val dark = LocalHeikaDark.current
    val goldAccent = if (dark) Color(0xFFD8BA7A) else Color(0xFF9F7A2E)

    LaunchedEffect(context) {
        HeikaDownloadManager.ensureLoaded(context)
        HeikaDownloadManager.refreshActiveStatuses(context)
    }

    val allItems by HeikaDownloadManager.downloads.collectAsStateWithLifecycle()
    val wifiOnly by HeikaDownloadManager.wifiOnly.collectAsStateWithLifecycle()
    val hasRunning = remember(allItems) { allItems.any { it.status == HeikaDownloadItem.Status.RUNNING } }

    LaunchedEffect(hasRunning, context) {
        while (hasRunning) {
            delay(1_500L)
            HeikaDownloadManager.refreshActiveStatuses(context)
        }
    }

    var filter by remember { mutableStateOf(DownloadFilter.ALL) }
    var pendingDelete by remember { mutableStateOf<HeikaDownloadItem?>(null) }
    var clearConfirmOpen by remember { mutableStateOf(false) }

    val runningCount = remember(allItems) { allItems.count { it.status == HeikaDownloadItem.Status.RUNNING } }
    val completedCount = remember(allItems) { allItems.count { it.status == HeikaDownloadItem.Status.COMPLETED } }
    val failedCount = remember(allItems) {
        allItems.count { it.status == HeikaDownloadItem.Status.FAILED || it.status == HeikaDownloadItem.Status.CANCELLED }
    }
    val totalCompletedBytes = remember(allItems) {
        allItems
            .filter { it.status == HeikaDownloadItem.Status.COMPLETED }
            .sumOf { maxOf(it.totalBytes, it.downloadedBytes, 0L) }
    }

    val visibleItems = remember(allItems, filter) {
        when (filter) {
            DownloadFilter.ALL -> allItems
            DownloadFilter.RUNNING -> allItems.filter { it.status == HeikaDownloadItem.Status.RUNNING }
            DownloadFilter.COMPLETED -> allItems.filter { it.status == HeikaDownloadItem.Status.COMPLETED }
            DownloadFilter.FAILED -> allItems.filter {
                it.status == HeikaDownloadItem.Status.FAILED || it.status == HeikaDownloadItem.Status.CANCELLED
            }
        }
    }

    val cardShape = RoundedCornerShape(HeikaRadii.group)
    val surfaceColor = MaterialTheme.colorScheme.surface
    val borderColor = MaterialTheme.colorScheme.outline.copy(alpha = if (dark) 0.28f else 0.22f)

    LazyColumn(
        modifier = modifier.fillMaxWidth(),
        contentPadding = PaddingValues(start = 20.dp, top = 12.dp, end = 20.dp, bottom = 110.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // 顶部统计摘要 + 仅 Wi-Fi 开关
        item(key = "summary") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(cardShape)
                    .background(surfaceColor)
                    .border(0.8.dp, borderColor, cardShape)
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(
                            text = formatDownloadSize(totalCompletedBytes),
                            color = MaterialTheme.colorScheme.onSurface,
                            fontSize = 22.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = HeikaLocale.t("已下载总量 · 保存位置：下载 / HEIKA"),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 11.5.sp,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(40.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(goldAccent.copy(alpha = 0.14f))
                            .border(0.8.dp, goldAccent.copy(alpha = 0.34f), RoundedCornerShape(12.dp)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = HeikaIcons.Download,
                            contentDescription = null,
                            tint = goldAccent,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    SummaryStatPill(HeikaLocale.t("下载中"), runningCount, if (runningCount > 0) goldAccent else MaterialTheme.colorScheme.onSurfaceVariant, Modifier.weight(1f))
                    SummaryStatPill(HeikaLocale.t("已完成"), completedCount, if (dark) Color(0xFF4ADE80) else Color(0xFF15803D), Modifier.weight(1f))
                    SummaryStatPill(HeikaLocale.t("失败"), failedCount, if (failedCount > 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant, Modifier.weight(1f))
                }

                HorizontalDivider(color = borderColor.copy(alpha = 0.6f), thickness = 0.6.dp)

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = HeikaLocale.t("仅 Wi-Fi 下载"),
                            color = MaterialTheme.colorScheme.onSurface,
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Text(
                            text = HeikaLocale.t("开启后新建下载任务仅在 Wi-Fi 下进行"),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 11.sp,
                        )
                    }
                    HeikaLiquidSwitch(
                        checked = wifiOnly,
                        onCheckedChange = { enabled ->
                            HeikaDownloadManager.setWifiOnly(context, enabled)
                            HeikaNoticeBus.showSelection(if (enabled) HeikaLocale.t("已开启仅 Wi-Fi 下载") else HeikaLocale.t("已允许移动网络下载"))
                        },
                    )
                }
            }
        }

        // 筛选胶囊行
        item(key = "filters") {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                DownloadFilter.entries.forEach { option ->
                    val count = when (option) {
                        DownloadFilter.ALL -> allItems.size
                        DownloadFilter.RUNNING -> runningCount
                        DownloadFilter.COMPLETED -> completedCount
                        DownloadFilter.FAILED -> failedCount
                    }
                    val selected = filter == option
                    Box(
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(if (selected) goldAccent.copy(alpha = if (dark) 0.22f else 0.16f) else surfaceColor)
                            .border(
                                0.8.dp,
                                if (selected) goldAccent.copy(alpha = 0.72f) else borderColor,
                                CircleShape,
                            )
                            .clickable { filter = option }
                            .padding(horizontal = 13.dp, vertical = 7.dp),
                    ) {
                        Text(
                            text = if (count > 0) "${option.label} $count" else option.label,
                            color = if (selected) goldAccent else MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                        )
                    }
                }
            }
        }

        // 空状态
        if (visibleItems.isEmpty()) {
            item(key = "empty") {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(cardShape)
                        .background(surfaceColor)
                        .border(0.8.dp, borderColor, cardShape)
                        .padding(horizontal = 24.dp, vertical = 40.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(52.dp)
                            .clip(CircleShape)
                            .background(goldAccent.copy(alpha = 0.12f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = HeikaIcons.Download,
                            contentDescription = null,
                            tint = goldAccent,
                            modifier = Modifier.size(24.dp),
                        )
                    }
                    Text(
                        text = if (filter == DownloadFilter.ALL) HeikaLocale.t("暂无下载记录") else "暂无「${filter.label}」任务",
                        color = MaterialTheme.colorScheme.onSurface,
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = HeikaLocale.t("在应用内浏览网页下载安装包、文档或资源时，会自动归档到这里管理。"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.sp,
                        lineHeight = 18.sp,
                        textAlign = TextAlign.Center,
                    )
                }
            }
        } else {
            items(visibleItems, key = { it.id }) { item ->
                DownloadTaskCard(
                    item = item,
                    dark = dark,
                    goldAccent = goldAccent,
                    onCancel = { HeikaDownloadManager.cancelDownload(context, item.id) },
                    onOpen = { HeikaDownloadManager.openFile(context, item) },
                    onShare = { HeikaDownloadManager.shareFile(context, item) },
                    onRetry = { HeikaDownloadManager.retryDownload(context, item.id) },
                    onDelete = { pendingDelete = item },
                )
            }
        }

        // 底部清理已完成记录
        if (completedCount > 0) {
            item(key = "clear-completed") {
                Spacer(Modifier.height(2.dp))
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(surfaceColor)
                        .border(0.8.dp, borderColor, RoundedCornerShape(14.dp))
                        .clickable { clearConfirmOpen = true }
                        .padding(vertical = 13.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = HeikaLocale.t("清理已完成记录 ($completedCount)"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
                Text(
                    text = HeikaLocale.t("仅清除列表记录，已保存到「下载 / HEIKA」的文件不会被删除。"),
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f),
                    fontSize = 11.sp,
                    textAlign = TextAlign.Center,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 6.dp),
                )
            }
        }
    }

    pendingDelete?.let { target ->
        HeikaAlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text(HeikaLocale.t("删除下载记录")) },
            text = {
                Text(
                    HeikaLocale.t("「${target.fileName}」\n可以选择仅移除列表记录，或同时删除本地文件。"),
                    fontSize = 13.sp,
                    lineHeight = 19.sp,
                )
            },
            confirmButton = {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    TextButton(
                        onClick = {
                            HeikaDownloadManager.deleteItem(context, target.id, deleteFile = false)
                            pendingDelete = null
                            HeikaNoticeBus.show(HeikaLocale.t("已删除记录"), HeikaNoticeKind.SUCCESS)
                        },
                    ) { Text(HeikaLocale.t("仅删除记录")) }
                    TextButton(
                        onClick = {
                            HeikaDownloadManager.deleteItem(context, target.id, deleteFile = true)
                            pendingDelete = null
                            HeikaNoticeBus.show(HeikaLocale.t("已删除记录和文件"), HeikaNoticeKind.SUCCESS)
                        },
                    ) { Text(HeikaLocale.t("同时删除文件"), color = MaterialTheme.colorScheme.error) }
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingDelete = null }) { Text(HeikaLocale.t("取消")) }
            },
        )
    }

    if (clearConfirmOpen) {
        HeikaAlertDialog(
            onDismissRequest = { clearConfirmOpen = false },
            title = { Text(HeikaLocale.t("清理已完成记录")) },
            text = { Text(HeikaLocale.t("将移除 $completedCount 条已完成记录，本地文件会保留在「下载 / HEIKA」。")) },
            confirmButton = {
                TextButton(
                    onClick = {
                        HeikaDownloadManager.clearCompleted(context)
                        clearConfirmOpen = false
                        HeikaNoticeBus.show(HeikaLocale.t("已清理已完成记录"), HeikaNoticeKind.SUCCESS)
                    },
                ) { Text(HeikaLocale.t("确认清理")) }
            },
            dismissButton = {
                TextButton(onClick = { clearConfirmOpen = false }) { Text(HeikaLocale.t("取消")) }
            },
        )
    }
}

@Composable
private fun SummaryStatPill(
    label: String,
    value: Int,
    accent: Color,
    modifier: Modifier = Modifier,
) {
    val dark = LocalHeikaDark.current
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(if (dark) Color.White.copy(alpha = 0.04f) else Color.Black.copy(alpha = 0.03f))
            .padding(vertical = 8.dp, horizontal = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            text = value.toString(),
            color = accent,
            fontSize = 15.sp,
            fontWeight = FontWeight.Bold,
        )
        Text(
            text = label,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 10.5.sp,
        )
    }
}

@Composable
private fun DownloadTaskCard(
    item: HeikaDownloadItem,
    dark: Boolean,
    goldAccent: Color,
    onCancel: () -> Unit,
    onOpen: () -> Unit,
    onShare: () -> Unit,
    onRetry: () -> Unit,
    onDelete: () -> Unit,
) {
    val cardShape = RoundedCornerShape(HeikaRadii.group)
    val borderColor = MaterialTheme.colorScheme.outline.copy(alpha = if (dark) 0.28f else 0.22f)
    val (tagLabel, tagColor) = remember(item.fileName, item.mimeType, dark) {
        resolveFileTag(item.fileName, item.mimeType, dark)
    }
    val statusText = remember(item) {
        when (item.status) {
            HeikaDownloadItem.Status.RUNNING -> item.errorMessage?.takeIf { it.isNotBlank() } ?: HeikaLocale.t("下载中")
            HeikaDownloadItem.Status.COMPLETED -> HeikaLocale.t("已完成")
            HeikaDownloadItem.Status.FAILED -> item.errorMessage?.takeIf { it.isNotBlank() } ?: HeikaLocale.t("下载失败")
            HeikaDownloadItem.Status.CANCELLED -> HeikaLocale.t("已取消")
        }
    }
    val statusColor = when (item.status) {
        HeikaDownloadItem.Status.RUNNING -> goldAccent
        HeikaDownloadItem.Status.COMPLETED -> if (dark) Color(0xFF4ADE80) else Color(0xFF15803D)
        HeikaDownloadItem.Status.FAILED -> MaterialTheme.colorScheme.error
        HeikaDownloadItem.Status.CANCELLED -> MaterialTheme.colorScheme.onSurfaceVariant
    }
    val sizeText = remember(item.downloadedBytes, item.totalBytes, item.status) {
        when {
            item.status == HeikaDownloadItem.Status.RUNNING && item.totalBytes > 0 ->
                "${formatDownloadSize(item.downloadedBytes)} / ${formatDownloadSize(item.totalBytes)}"
            item.status == HeikaDownloadItem.Status.RUNNING && item.downloadedBytes > 0 ->
                formatDownloadSize(item.downloadedBytes)
            item.totalBytes > 0 -> formatDownloadSize(item.totalBytes)
            item.downloadedBytes > 0 -> formatDownloadSize(item.downloadedBytes)
            else -> HeikaLocale.t("大小未知")
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(cardShape)
            .background(MaterialTheme.colorScheme.surface)
            .border(0.8.dp, borderColor, cardShape)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(RoundedCornerShape(11.dp))
                    .background(tagColor.copy(alpha = if (dark) 0.16f else 0.12f))
                    .border(0.7.dp, tagColor.copy(alpha = 0.35f), RoundedCornerShape(11.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = tagLabel,
                    color = tagColor,
                    fontSize = if (tagLabel.length >= 3) 9.5.sp else 11.5.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                )
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Text(
                    text = item.fileName,
                    color = MaterialTheme.colorScheme.onSurface,
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = statusText,
                        color = statusColor,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Text("·", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f), fontSize = 11.sp)
                    Text(
                        text = sizeText,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.sp,
                        maxLines = 1,
                    )
                    Text("·", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f), fontSize = 11.sp)
                    Text(
                        text = formatRelativeTime(item.updatedAtMs),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.sp,
                        maxLines = 1,
                    )
                }
            }
        }

        if (item.status == HeikaDownloadItem.Status.RUNNING) {
            val fraction = if (item.totalBytes > 0) {
                (item.downloadedBytes.toFloat() / item.totalBytes.toFloat()).coerceIn(0f, 1f)
            } else null
            if (fraction != null) {
                LinearProgressIndicator(
                    progress = { fraction },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(4.dp)
                        .clip(CircleShape),
                    color = goldAccent,
                    trackColor = goldAccent.copy(alpha = 0.16f),
                    strokeCap = StrokeCap.Round,
                )
            } else {
                LinearProgressIndicator(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(4.dp)
                        .clip(CircleShape),
                    color = goldAccent,
                    trackColor = goldAccent.copy(alpha = 0.16f),
                    strokeCap = StrokeCap.Round,
                )
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            when (item.status) {
                HeikaDownloadItem.Status.RUNNING -> {
                    TaskActionChip(HeikaLocale.t("取消"), color = MaterialTheme.colorScheme.error, border = borderColor, onClick = onCancel)
                }
                HeikaDownloadItem.Status.COMPLETED -> {
                    TaskActionChip(
                        label = if (item.isApk) HeikaLocale.t("安装") else HeikaLocale.t("打开"),
                        color = goldAccent,
                        border = goldAccent.copy(alpha = 0.45f),
                        filled = true,
                        onClick = onOpen,
                    )
                    TaskActionChip(HeikaLocale.t("分享"), color = MaterialTheme.colorScheme.onSurface, border = borderColor, onClick = onShare)
                    TaskActionChip(HeikaLocale.t("删除"), color = MaterialTheme.colorScheme.onSurfaceVariant, border = borderColor, onClick = onDelete)
                }
                HeikaDownloadItem.Status.FAILED,
                HeikaDownloadItem.Status.CANCELLED,
                -> {
                    TaskActionChip(
                        label = HeikaLocale.t("重试"),
                        color = goldAccent,
                        border = goldAccent.copy(alpha = 0.45f),
                        filled = true,
                        onClick = onRetry,
                    )
                    TaskActionChip(HeikaLocale.t("删除"), color = MaterialTheme.colorScheme.onSurfaceVariant, border = borderColor, onClick = onDelete)
                }
            }
        }
    }
}

@Composable
private fun TaskActionChip(
    label: String,
    color: Color,
    border: Color,
    filled: Boolean = false,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .clip(CircleShape)
            .background(if (filled) color.copy(alpha = 0.14f) else Color.Transparent)
            .border(0.75.dp, border, CircleShape)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 5.dp),
    ) {
        Text(
            text = label,
            color = color,
            fontSize = 11.5.sp,
            fontWeight = if (filled) FontWeight.SemiBold else FontWeight.Medium,
        )
    }
}

private fun resolveFileTag(fileName: String, mimeType: String, dark: Boolean): Pair<String, Color> {
    val ext = fileName.substringAfterLast('.', "").lowercase(Locale.US)
    val mime = mimeType.lowercase(Locale.US)
    return when {
        ext == "apk" || mime == HeikaDownloadItem.APK_MIME -> "APK" to if (dark) Color(0xFF4ADE80) else Color(0xFF15803D)
        ext == "pdf" || mime == "application/pdf" -> "PDF" to if (dark) Color(0xFFF87171) else Color(0xFFB91C1C)
        ext in setOf("zip", "rar", "7z", "tar", "gz", "tgz") -> "ZIP" to if (dark) Color(0xFFFBBF24) else Color(0xFFB45309)
        mime.startsWith("image/") || ext in setOf("png", "jpg", "jpeg", "webp", "gif", "svg") -> "图" to if (dark) Color(0xFF60A5FA) else Color(0xFF1D4ED8)
        mime.startsWith("video/") || ext in setOf("mp4", "mkv", "mov", "webm") -> "视" to if (dark) Color(0xFFC084FC) else Color(0xFF7E22CE)
        mime.startsWith("audio/") || ext in setOf("mp3", "m4a", "flac", "wav", "ogg") -> "音" to if (dark) Color(0xFF2DD4BF) else Color(0xFF0F766E)
        ext in setOf("doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "csv") -> "文" to if (dark) Color(0xFF93C5FD) else Color(0xFF2563EB)
        else -> (ext.take(3).uppercase(Locale.US).ifBlank { "FILE" }) to if (dark) Color(0xFFD8BA7A) else Color(0xFF9F7A2E)
    }
}

private fun formatDownloadSize(bytes: Long): String {
    if (bytes <= 0L) return "0 B"
    val kb = 1024.0
    val mb = kb * 1024.0
    val gb = mb * 1024.0
    return when {
        bytes >= gb -> String.format(Locale.US, "%.2f GB", bytes / gb)
        bytes >= mb -> String.format(Locale.US, "%.1f MB", bytes / mb)
        bytes >= kb -> String.format(Locale.US, "%.0f KB", bytes / kb)
        else -> "$bytes B"
    }
}

private fun formatRelativeTime(timestampMs: Long): String {
    val diff = (System.currentTimeMillis() - timestampMs).coerceAtLeast(0L)
    val minute = 60_000L
    val hour = 60 * minute
    val day = 24 * hour
    return when {
        diff < minute -> HeikaLocale.t("刚刚")
        diff < hour -> HeikaLocale.t("${diff / minute} 分钟前")
        diff < day -> HeikaLocale.t("${diff / hour} 小时前")
        diff < 2 * day -> HeikaLocale.t("昨天")
        else -> SimpleDateFormat("MM-dd", Locale.US).format(Date(timestampMs))
    }
}
