package com.heika.nativeapp.feature.messages

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.ui.graphics.Color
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
    "offsite_contact" to HeikaLocale.t("站外联系方式"),
    "privacy_leak" to HeikaLocale.t("隐私信息"),
    "offsite_payment" to HeikaLocale.t("站外转账"),
    "fraud" to HeikaLocale.t("疑似诈骗"),
    "phishing" to HeikaLocale.t("仿冒链接"),
    "credential_request" to HeikaLocale.t("凭证索要"),
    "impersonation" to HeikaLocale.t("身份冒充"),
    "dangerous_attachment" to HeikaLocale.t("危险文件"),
    "harassment" to HeikaLocale.t("攻击性语言"),
    "extortion" to HeikaLocale.t("威胁勒索"),
    "minor_safety" to HeikaLocale.t("未成年人保护"),
    "spam" to HeikaLocale.t("推广内容"),
    "secret_leak" to HeikaLocale.t("密钥泄露"),
    "account_anomaly" to HeikaLocale.t("账号异常"),
)

internal fun riskCategoryLabel(categories: List<String>, limit: Int = 2): String =
    categories.asSequence().mapNotNull { RISK_CATEGORY_TEXT[it] }.take(limit).joinToString(" · ")

internal fun riskHeadline(level: Int): String = when {
    level >= 3 -> HeikaLocale.t("高度风险提醒")
    level == 2 -> HeikaLocale.t("请注意安全")
    else -> HeikaLocale.t("安全提醒")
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
                HeikaLocale.t("这条消息包含${label.ifBlank { "站外联系信息" }}，请谨慎处理。"),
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
    val dark = com.heika.nativeapp.ui.LocalHeikaDark.current
    val accent = if (normalized >= 3) {
        if (dark) Color(0xFFE58A7E) else Color(0xFFB44234)
    } else {
        if (dark) Color(0xFFCBB17A) else Color(0xFF8A6C2E)
    }
    val muted = if (dark) Color.White.copy(alpha = 0.56f) else Color(0xFF5D626E)

    Column(
        modifier
            .padding(top = 4.dp)
            .then(
                if (normalized >= 3) {
                    Modifier.semantics { liveRegion = LiveRegionMode.Polite }
                } else {
                    Modifier
                },
            ),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(999.dp))
                .clickable { expanded = !expanded }
                .padding(horizontal = 2.dp, vertical = 2.dp),
            horizontalArrangement = Arrangement.spacedBy(5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                if (normalized >= 3) HeikaIcons.Warning else HeikaIcons.Shield,
                contentDescription = null,
                tint = accent.copy(alpha = 0.9f),
                modifier = Modifier.size(12.dp),
            )
            Text(
                buildString {
                    append(if (normalized >= 3) "注意安全" else "官方提示")
                    if (label.isNotBlank()) append(" · ").append(label)
                },
                color = muted,
                fontSize = 10.5.sp,
                lineHeight = 14.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                if (expanded) HeikaLocale.t("收起") else HeikaLocale.t("处理 ›"),
                color = accent,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
            )
        }
        if (expanded) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (dark) Color.White.copy(alpha = 0.055f) else Color.Black.copy(alpha = 0.04f))
                    .padding(horizontal = 11.dp, vertical = 9.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    riskDefaultDetail(normalized),
                    color = muted,
                    fontSize = 10.5.sp,
                    lineHeight = 15.5.sp,
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (onReport != null) {
                        Text(
                            HeikaLocale.t("举报消息"),
                            color = MaterialTheme.colorScheme.onSurface,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (dark) Color.White.copy(alpha = 0.09f) else Color.Black.copy(alpha = 0.06f))
                                .clickable { onReport() }
                                .padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                    if (onBlock != null) {
                        Text(
                            HeikaLocale.t("屏蔽对方"),
                            color = accent,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(accent.copy(alpha = 0.12f))
                                .clickable { onBlock() }
                                .padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                }
            }
        }
    }
}

private val SHARE_TYPE_LABEL = mapOf(
    "post" to HeikaLocale.t("作品"),
    "knowledge_article" to HeikaLocale.t("知识文章"),
    "ai_tool" to HeikaLocale.t("AI 工具"),
    "agent" to HeikaLocale.t("智能体"),
    "video" to HeikaLocale.t("视频"),
    "comment" to HeikaLocale.t("视频评论"),
    "series" to HeikaLocale.t("合集"),
    "collection" to HeikaLocale.t("合集"),
    "ai_resource" to HeikaLocale.t("AI 资源"),
    "profile" to HeikaLocale.t("用户主页"),
    "app" to HeikaLocale.t("应用"),
    "developer" to HeikaLocale.t("开发者"),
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
    highContrastBackdrop: Boolean = false,
    customPalette: com.heika.nativeapp.ui.HeikaReadingPalette? = null,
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
    val typeLabel = SHARE_TYPE_LABEL[type] ?: HeikaLocale.t("分享")
    var coverFailed by rememberSaveable(cover) { mutableStateOf(false) }
    val useSolidPanel = highContrastBackdrop || customPalette != null
    val cardShape = RoundedCornerShape(12.dp)
    val cardBg = if (useSolidPanel) {
        (customPalette?.panel ?: MaterialTheme.colorScheme.surface).copy(alpha = 0.92f)
    } else {
        MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .45f)
    }
    val cardBorder = (customPalette?.line ?: MaterialTheme.colorScheme.outline).copy(alpha = 0.65f)
    val cardTitleColor = customPalette?.title ?: MaterialTheme.colorScheme.onSurface
    val cardMetaColor = customPalette?.muted ?: MaterialTheme.colorScheme.onSurfaceVariant

    Row(
        modifier
            .fillMaxWidth()
            .widthIn(min = 190.dp)
            .clip(cardShape)
            .background(cardBg)
            .then(if (useSolidPanel) Modifier.border(0.6.dp, cardBorder, cardShape) else Modifier)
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
                color = cardTitleColor,
                fontSize = 13.sp,
                lineHeight = 17.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (summary != null) {
                Text(
                    summary,
                    color = cardMetaColor,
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
                            if (verified) append(HeikaLocale.t(" · 官方认证"))
                            append(" · ")
                        }
                        append(meta ?: typeLabel)
                        append(HeikaLocale.t(" · 黑卡 HEIKA"))
                    },
                    color = cardMetaColor,
                    fontSize = 9.sp,
                    lineHeight = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (!unavailable) {
                    Icon(
                        HeikaIcons.OpenExternal,
                        contentDescription = HeikaLocale.t("打开$typeLabel"),
                        tint = cardMetaColor,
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
