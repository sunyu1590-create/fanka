package com.heika.nativeapp.feature.detail

import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject

private val aiFieldLabels = mapOf(
    "functionality" to HeikaLocale.t("功能说明"), "platforms" to HeikaLocale.t("兼容平台"), "run_mode" to HeikaLocale.t("运行方式"), "use_cases" to HeikaLocale.t("适用场景"),
    "tutorial" to HeikaLocale.t("使用教程"), "environments" to HeikaLocale.t("兼容环境"), "installation" to HeikaLocale.t("安装步骤"), "configuration" to HeikaLocale.t("配置内容"),
    "example" to HeikaLocale.t("使用示例"), "model" to HeikaLocale.t("适用模型"), "scenario" to HeikaLocale.t("应用场景"), "prompt" to HeikaLocale.t("完整提示词"),
    "variables" to HeikaLocale.t("可替换变量"), "pricing" to HeikaLocale.t("价格信息"), "difficulty" to HeikaLocale.t("难度"), "requirements" to HeikaLocale.t("准备条件"),
    "steps" to HeikaLocale.t("实战步骤"), "source_url" to HeikaLocale.t("资源来源"), "changelog" to HeikaLocale.t("更新记录"), "version" to HeikaLocale.t("版本"),
)
private val copyableAiFields = setOf("prompt", "installation", "configuration", "example", "steps", "tutorial")
private val feedbackKinds = listOf("broken_link" to HeikaLocale.t("链接失效"), "outdated" to HeikaLocale.t("内容过时"), "unsafe" to HeikaLocale.t("安全风险"), "other" to HeikaLocale.t("其他问题"))

@Composable
fun AiResourceDetails(
    contentType: String,
    resourceData: JSONObject,
    versions: List<JSONObject>,
    versionsLoading: Boolean,
    versionsError: String?,
    feedbackSending: Boolean,
    feedbackSubmitted: Boolean,
    onRetryVersions: () -> Unit,
    onSubmitFeedback: (String, String) -> Unit,
    onOpenAttachment: (String, String) -> Unit = { _, _ -> },
    action: String? = null,
    onActionClose: () -> Unit = {},
) {
    val context = LocalContext.current
    var feedbackOpen by remember { mutableStateOf(false) }
    var selectedKind by remember { mutableStateOf("broken_link") }
    var details by remember { mutableStateOf("") }
    var expandedVersion by remember { mutableStateOf<String?>(null) }
    val bringIntoViewRequester = remember { BringIntoViewRequester() }
    LaunchedEffect(action) {
        when (action) {
            "versions" -> bringIntoViewRequester.bringIntoView()
            "resources" -> { bringIntoViewRequester.bringIntoView(); onActionClose() }
            "feedback" -> feedbackOpen = true
        }
    }
    LaunchedEffect(feedbackSubmitted) { if (feedbackSubmitted) { feedbackOpen = false; details = ""; onActionClose() } }
    val entries = remember(resourceData.toString()) {
        resourceData.keys().asSequence().filter { it != "attachments" }.mapNotNull { key ->
            val value = resourceData.opt(key)
            val text = when (value) {
                is JSONArray -> buildList { for (index in 0 until value.length()) add(value.optString(index)) }.filter(String::isNotBlank).joinToString("\n")
                JSONObject.NULL, null -> ""
                else -> value.toString().trim()
            }
            text.takeIf(String::isNotBlank)?.let { key to it }
        }.toList()
    }
    val typeLabel = when (contentType) {
        "agent" -> HeikaLocale.t("智能体"); "skill" -> HeikaLocale.t("技能"); "prompt" -> HeikaLocale.t("提示词"); "ai_tool" -> HeikaLocale.t("AI 工具"); "tutorial" -> HeikaLocale.t("实战教程"); else -> HeikaLocale.t("AI 知识")
    }

    Column(
        Modifier.fillMaxWidth().bringIntoViewRequester(bringIntoViewRequester).clip(RoundedCornerShape(14.dp)).padding(vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(HeikaLocale.t("$typeLabel · 结构化资源"), color = MaterialTheme.colorScheme.primary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        val attachments = remember(resourceData.toString()) {
            buildList {
                val array = resourceData.optJSONArray("attachments") ?: return@buildList
                for (index in 0 until array.length()) {
                    val item = array.optJSONObject(index) ?: continue
                    val path = item.optString("path")
                    if (path.isNotBlank()) add(Triple(path, item.optString("name").ifBlank { "附件" }, item.optLong("size")))
                }
            }
        }
        if (attachments.isNotEmpty()) {
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(11.dp)).background(MaterialTheme.colorScheme.surface).padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(HeikaLocale.t("附件 · ${attachments.size}"), color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                attachments.forEach { (path, name, size) ->
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(name, color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
                            Text(friendlyAttachmentSize(size), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.padding(top = 2.dp))
                        }
                        TextButton(onClick = { onOpenAttachment(path, name) }) { Text(HeikaLocale.t("下载"), fontSize = 12.sp) }
                    }
                }
                Text(HeikaLocale.t("附件由作者上传，下载与使用请自行判断安全性，黑卡不对附件内容负责。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, lineHeight = 15.sp)
            }
        }
        entries.forEach { (key, value) ->
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).padding(vertical = 7.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(aiFieldLabels[key] ?: HeikaLocale.t("其他信息"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                val url = if (key.endsWith("_url")) safeExternalUrl(value) else null
                if (url != null) {
                    TextButton(onClick = {
                        if (!com.heika.nativeapp.ui.InAppBrowserBus.open(url)) {
                            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                                .onFailure { HeikaNoticeBus.show(HeikaLocale.t("无法打开此资源链接"), HeikaNoticeKind.ERROR) }
                        }
                    }) { Text(HeikaLocale.t("打开资源链接 ↗"), color = MaterialTheme.colorScheme.primary) }
                } else {
                    Text(value, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, lineHeight = 21.sp)
                    if (key in copyableAiFields) {
                        TextButton(onClick = {
                            val clipboard = context.getSystemService(ClipboardManager::class.java)
                            clipboard?.setPrimaryClip(ClipData.newPlainText(aiFieldLabels[key] ?: HeikaLocale.t("其他信息"), value))
                        HeikaNoticeBus.show(if (clipboard != null) HeikaLocale.t("已复制到剪贴板") else HeikaLocale.t("无法访问系统剪贴板"), if (clipboard != null) HeikaNoticeKind.SUCCESS else HeikaNoticeKind.ERROR)
                        }) { Text(HeikaLocale.t("复制")) }
                    }
                }
            }
        }

        if (action == "versions") {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(HeikaLocale.t("更新记录${versions.takeIf { it.isNotEmpty() }?.let { " · ${it.size}" }.orEmpty()}"), Modifier.weight(1f), color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                TextButton(onClick = onActionClose) { Text(HeikaLocale.t("关闭"), fontSize = 11.sp) }
            }
            if (versionsLoading) Text(HeikaLocale.t("正在加载版本记录…"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
            if (versionsError != null) {
                Row {
                    Text(versionsError, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, fontSize = 11.sp)
                    Text(HeikaLocale.t("重试"), Modifier.clickable(onClick = onRetryVersions), color = MaterialTheme.colorScheme.primary, fontSize = 11.sp)
                }
            }
            if (versions.isEmpty() && !versionsLoading && versionsError == null) {
                Text(HeikaLocale.t("暂无已发布的版本记录"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
            }
            versions.forEach { version ->
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(version.optString("version_label").ifBlank { "未标注版本" }, color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Text(version.optString("changelog").ifBlank { "资源更新" }, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 19.sp)
                    Text(version.optString("created_at").take(10), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                    val id = version.optString("id")
                    val payload = version.optJSONObject("payload")
                    if (payload != null) {
                        Text(if (expandedVersion == id) HeikaLocale.t("收起版本内容") else HeikaLocale.t("查看版本内容"), Modifier.clickable { expandedVersion = if (expandedVersion == id) null else id }, color = MaterialTheme.colorScheme.primary, fontSize = 10.sp)
                        if (expandedVersion == id) {
                            payload.optString("title").takeIf(String::isNotBlank)?.let { Text(it, color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, fontWeight = FontWeight.Medium) }
                            payload.optString("body").takeIf(String::isNotBlank)?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 18.sp) }
                            payload.optJSONObject("resourceData")?.let { data ->
                                data.keys().asSequence().forEach { key ->
                                    Text(HeikaLocale.t("${aiFieldLabels[key] ?: "其他信息"}: ${data.opt(key)}"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (feedbackOpen) HeikaAlertDialog(
        onDismissRequest = { if (!feedbackSending) { feedbackOpen = false; onActionClose() } },
        title = { Text(HeikaLocale.t("AI 资源反馈")) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                feedbackKinds.forEach { (kind, label) ->
                    Text("${if (selectedKind == kind) "●" else "○"}  $label", Modifier.fillMaxWidth().clickable { selectedKind = kind }.padding(vertical = 5.dp), color = if (selectedKind == kind) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface)
                }
                OutlinedTextField(value = details, onValueChange = { details = it.take(1000) }, label = { Text(HeikaLocale.t("补充说明")) }, supportingText = { Text(HeikaLocale.t("至少 3 个字")) })
            }
        },
        confirmButton = { Button(enabled = !feedbackSending && details.trim().length >= 3, onClick = { onSubmitFeedback(selectedKind, details) }) { Text(if (feedbackSending) HeikaLocale.t("提交中…") else HeikaLocale.t("提交反馈")) } },
        dismissButton = { TextButton(onClick = { feedbackOpen = false; onActionClose() }, enabled = !feedbackSending) { Text(HeikaLocale.t("取消")) } },
    )
}

private fun safeExternalUrl(raw: String): String? = runCatching {
    val uri = Uri.parse(raw.trim())
    val host = uri.host?.lowercase()?.removeSuffix(".") ?: return null
    if (uri.scheme != "https" || uri.userInfo != null || host.isBlank() || host == "localhost" || host.endsWith(".local") || host.endsWith(".internal") || host.matches(Regex("(?:\\d{1,3}\\.){3}\\d{1,3}"))) return null
    if (uri.port !in setOf(-1, 443)) return null
    uri.toString()
}.getOrNull()

private fun friendlyAttachmentSize(bytes: Long): String = when {
    bytes >= 1024L * 1024 -> String.format("%.1f MB", bytes / 1024.0 / 1024.0)
    bytes >= 1024 -> "${bytes / 1024} KB"
    else -> "$bytes B"
}
