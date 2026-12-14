package com.heika.nativeapp.feature.messages

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.heika.nativeapp.ui.HeikaIcons
import org.json.JSONObject

/**
 * 私信风险提示（分级）
 *
 * L1 轻度：一行精简提示，不阻断；同一事件在同一会话只出现一次（由列表按 eventKey 去重）。
 * L2 中度：默认收起说明，可展开并举报/屏蔽。
 * L3 高度：明确警示，附可执行动作。
 *
 * 提醒只做提示，不拦截消息、不改写原文、不自动弹窗。
 */
internal val RISK_CATEGORY_TEXT = mapOf(
    "offsite_contact" to "站外联系方式",
    "privacy_leak" to "隐私信息",
    "offsite_payment" to "站外转账",
    "fraud" to "疑似诈骗",
    "phishing" to "仿冒链接",
    "credential_request" to "凭证索要",
    "impersonation" to "身份冒充",
    "dangerous_attachment" to "危险文件",
    "harassment" to "攻击性语言",
    "extortion" to "威胁勒索",
    "minor_safety" to "未成年人保护",
    "spam" to "推广内容",
    "secret_leak" to "密钥泄露",
    "account_anomaly" to "账号异常",
)

internal fun riskCategoryLabel(categories: List<String>, limit: Int = 2): String =
    categories.asSequence().mapNotNull { RISK_CATEGORY_TEXT[it] }.take(limit).joinToString(" · ")

internal fun riskHeadline(level: Int): String = when {
    level >= 3 -> "高度风险提醒"
    level == 2 -> "请注意安全"
    else -> "安全提醒"
}

internal fun riskDefaultDetail(level: Int): String = if (level >= 3) {
    "对方可能正在实施诈骗或窃取账号。请立即停止沟通，不要点击对方发来的链接，不要转账，" +
        "也不要提供任何验证码、密码或密钥。"
} else {
    "涉及转账、账号或身份信息时，请先通过官方渠道核实。黑卡官方不会通过私信索要密码、验证码或密钥。"
}

@Composable
internal fun RiskNotice(
    level: Int,
    categories: List<String>,
    eventKey: String?,
    onReport: (() -> Unit)? = null,
    onBlock: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val normalized = level.coerceIn(0, 3)
    if (normalized == 0) return
    val label = riskCategoryLabel(categories)

    if (normalized == 1) {
        Row(
            modifier.padding(top = 3.dp),
            horizontalArrangement = Arrangement.spacedBy(3.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Icon(
                HeikaIcons.Shield,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 1.dp).size(11.dp),
            )
            Text(
                "这条消息包含${label.ifBlank { "站外联系信息" }}，请谨慎处理。",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 10.sp,
                lineHeight = 13.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        return
    }

    var expanded by rememberSaveable(eventKey ?: "risk-$normalized-$label") { mutableStateOf(false) }
    val accent = MaterialTheme.colorScheme.error
    val surface = if (normalized >= 3) accent.copy(alpha = .12f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .55f)

    Column(
        modifier
            .padding(top = 4.dp)
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(surface)
            .padding(horizontal = 9.dp, vertical = 7.dp)
            .then(
                if (normalized >= 3) {
                    Modifier.semantics { liveRegion = LiveRegionMode.Polite }
                } else {
                    Modifier
                },
            ),
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.Top) {
            Icon(
                HeikaIcons.Warning,
                contentDescription = null,
                tint = accent,
                modifier = Modifier.padding(top = 1.dp).size(13.dp),
            )
            Text(
                buildString {
                    append(riskHeadline(normalized))
                    if (label.isNotBlank()) append(" · ").append(label)
                },
                color = MaterialTheme.colorScheme.onSurface,
                fontSize = 11.sp,
                lineHeight = 15.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
        if (expanded) {
            Text(
                riskDefaultDetail(normalized),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 10.sp,
                lineHeight = 15.sp,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                if (expanded) "收起" else "查看说明",
                color = MaterialTheme.colorScheme.primary,
                fontSize = 10.sp,
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .clickable { expanded = !expanded }
                    .padding(horizontal = 4.dp, vertical = 3.dp),
            )
            if (onReport != null) {
                Text(
                    "举报这条消息",
                    color = MaterialTheme.colorScheme.primary,
                    fontSize = 10.sp,
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .clickable { onReport() }
                        .padding(horizontal = 4.dp, vertical = 3.dp),
                )
            }
            if (onBlock != null) {
                Text(
                    "屏蔽对方",
                    color = accent,
                    fontSize = 10.sp,
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .clickable { onBlock() }
                        .padding(horizontal = 4.dp, vertical = 3.dp),
                )
            }
        }
    }
}

private val SHARE_TYPE_LABEL = mapOf(
    "post" to "作品",
    "knowledge_article" to "知识文章",
    "ai_tool" to "AI 工具",
    "agent" to "智能体",
    "video" to "视频",
    "series" to "合集",
    "collection" to "合集",
    "ai_resource" to "AI 资源",
    "profile" to "用户主页",
    // HEIKA APPS 与商城：服务端 /api/v1/share 已支持这三类，客户端缺标签会退化成「分享」。
    "app" to "应用",
    "developer" to "开发者",
    "product" to "商品",
)

private fun plainShareSummary(value: String): String = value
    .replace(Regex("<[^>]*>"), " ")
    .replace(Regex("!\\[([^]]*)]\\([^)]*\\)")) { it.groupValues[1] }
    .replace(Regex("\\[([^]]+)]\\([^)]*\\)")) { it.groupValues[1] }
    .replace(Regex("(?m)^\\s{0,3}#{1,6}\\s*"), "")
    .replace(Regex("(?m)^\\s*[-*+]\\s+"), "")
    .replace(Regex("[>*_~`]"), "")
    .replace(Regex("\\s+"), " ")
    .trim()

private fun shareField(value: String?, maxLength: Int = 180): String? {
    val clean = value?.trim()?.takeUnless { it.isEmpty() || it.matches(Regex("(?i)null|undefined|nan|\\[object object]")) }
        ?.let(::plainShareSummary)
        ?.takeIf(String::isNotBlank)
        ?.take(maxLength)
    return clean
}

/**
 * 私信结构化分享卡片
 *
 * 渲染服务端快照（metadata.share）；封面缺失时用文字占位，缺资源时显示不可访问占位，
 * 不自动播放、不加载第三方脚本。
 */
@Composable
internal fun DmShareCardView(
    share: JSONObject,
    modifier: Modifier = Modifier,
    onOpen: (String) -> Unit,
) {
    val snapshot = share.optJSONObject("snapshot") ?: JSONObject()
    val type = share.optString("resourceType").ifBlank { share.optString("resource_type") }
    val resourceId = share.optString("resourceId").ifBlank { share.optString("resource_id") }
    val url = share.optString("url")
    val title = shareField(snapshot.optString("title"), 120) ?: "内容不可访问"
    val unavailable = title == "内容不可访问" || resourceId.isBlank()
    val summary = shareField(snapshot.optString("summary"))
    val cover = shareField(snapshot.optString("cover"), 2048)
    val author = shareField(snapshot.optString("author"), 40)
    val verified = snapshot.optBoolean("verified")
    val meta = shareField(snapshot.optString("meta"), 48)?.let { value ->
        SHARE_TYPE_LABEL[value] ?: value.takeUnless { it.matches(Regex("^[a-z][a-z0-9_]*$")) }
    }
    val typeLabel = SHARE_TYPE_LABEL[type] ?: "分享"
    var coverFailed by rememberSaveable(cover) { mutableStateOf(false) }

    Row(
        modifier
            .fillMaxWidth()
            .widthIn(min = 190.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .45f))
            .then(
                if (unavailable) Modifier else Modifier.clickable { onOpen(url.ifBlank { resourceId }) },
            )
            .padding(9.dp),
        horizontalArrangement = Arrangement.spacedBy(9.dp),
        verticalAlignment = Alignment.Top,
    ) {
        if (cover != null && !unavailable && !coverFailed) {
            AsyncImage(
                model = cover,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(52.dp).clip(RoundedCornerShape(8.dp)),
                onError = { coverFailed = true },
            )
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                title,
                color = MaterialTheme.colorScheme.onSurface,
                fontSize = 13.sp,
                lineHeight = 17.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (summary != null) {
                Text(
                    summary,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 11.sp,
                    lineHeight = 15.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(
                    buildString {
                        if (author != null) {
                            append(author)
                            if (verified) append(" · 官方认证")
                            append(" · ")
                        }
                        append(meta ?: typeLabel)
                        append(" · 黑卡 HEIKA")
                    },
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 9.sp,
                    lineHeight = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (!unavailable) {
                    Icon(
                        HeikaIcons.OpenExternal,
                        contentDescription = "打开$typeLabel",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(9.dp),
                    )
                }
            }
        }
    }
}

/** 未读会话行/请求行用的极简标记：只给“有风险”这一个事实，不泄露类别细节。 */
@Composable
internal fun RiskDot(level: Int, modifier: Modifier = Modifier) {
    if (level <= 0) return
    Box(
        modifier
            .size(if (level >= 3) 9.dp else 7.dp)
            .clip(CircleShape)
            .background(
                if (level >= 3) MaterialTheme.colorScheme.error
                else MaterialTheme.colorScheme.error.copy(alpha = .55f),
            ),
    )
}
