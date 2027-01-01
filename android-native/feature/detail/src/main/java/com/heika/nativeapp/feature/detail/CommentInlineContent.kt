package com.heika.nativeapp.feature.detail

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.vectorResource
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.core.ui.R
import com.heika.nativeapp.ui.HeikaIcons
import java.net.URI

const val MAX_COMMENT_REFERENCES = 3

sealed interface CommentToken {
    data class Text(val value: String) : CommentToken
    data class PostRef(val id: String, val title: String, val raw: String) : CommentToken
    data class AppRef(val slug: String, val name: String, val raw: String) : CommentToken
    data class LinkRef(val url: String, val label: String, val isInternal: Boolean) : CommentToken
}

private val REF_TOKEN_REGEX = Regex("""\[\[(post|app):([^\]|\s]+)\|([^\]]+)]]""")
private val URL_IN_TEXT_REGEX = Regex(
    """(?:https?://[^\s<>"'，。！？；：（）【】《》、]+)|""" +
        """(?<![A-Za-z0-9_./:-])(/(?:p|posts|apps|videos)(?:/[A-Za-z0-9._~%+-]+)*(?:\?[A-Za-z0-9._~%&+=-]*)?)|""" +
        """(?<![A-Za-z0-9_@./:-])((?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+(?:com|cn|net|org|io|dev|app|cloud|ai|co|me|cc|tv|gg|xyz|top|vip|pro|info|biz|edu|gov|jp|kr|uk|de|fr|tw|hk|sg|us|eu|tech|site|online|store|shop|blog|wiki|link|live|news|club|fun|art|ink|run|im|asia|mobi)(?::\d{1,5})?(?:/[^\s<>"'，。！？；：（）【】《》、]*)?)""",
    RegexOption.IGNORE_CASE,
)

private val TRAILING_URL_PUNCT = setOf('.', ',', ')', ']', '>', ';', '!', '?', '。', '，', '）', '】', '》', ':', '：', '"', '\'')

private val EXCLUDED_FILE_EXTENSIONS = setOf(
    "png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "ico", "heic", "avif",
    "mp4", "mov", "webm", "mkv", "avi", "m3u8", "mp3", "wav", "m4a", "flac", "ogg", "aac",
    "zip", "rar", "7z", "tar", "gz", "bz2", "xz", "apk", "ipa", "dmg", "exe", "msi",
    "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "csv", "json", "xml",
    "yaml", "yml", "toml", "ini", "log", "sh", "py", "js", "ts", "jsx", "tsx", "kt", "java",
    "go", "rs", "cpp", "c", "h", "sql", "css", "html", "htm", "php", "wasm", "bin", "iso",
    "bak", "tmp", "env", "lock", "map",
)

private val REDEMPTION_CODE_REGEX = Regex("""^[A-Z]{2,6}-[A-Z0-9]{4}-[A-Z0-9]{4}(?:-[A-Z0-9]{4})+$""", RegexOption.IGNORE_CASE)
private val VERSION_NUMBER_REGEX = Regex("""^\d+(?:\.\d+)+$""")
private val SAFE_POST_ID_REGEX = Regex("""^[A-Za-z0-9._-]{1,80}$""")
private val SAFE_APP_SLUG_REGEX = Regex("""^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$""")
private val INTERNAL_HOSTS = setOf("heika.cloud", "www.heika.cloud")

private fun truncateLabel(raw: String, maxChars: Int = 12): String {
    val clean = raw.replace('\n', ' ').replace('\r', ' ').trim()
    if (clean.length <= maxChars) return clean
    return clean.take((maxChars - 1).coerceAtLeast(1)) + "…"
}

private fun stripTrailingPunctuation(raw: String): Pair<String, String> {
    var end = raw.length
    while (end > 0) {
        val ch = raw[end - 1]
        if (ch in TRAILING_URL_PUNCT) {
            if (ch == ')') {
                val sub = raw.substring(0, end)
                if (sub.count { it == '(' } >= sub.count { it == ')' }) break
            }
            end--
        } else {
            break
        }
    }
    return raw.substring(0, end) to raw.substring(end)
}

private fun isValidBareDomainCandidate(candidate: String): Boolean {
    if (REDEMPTION_CODE_REGEX.matches(candidate)) return false
    if (VERSION_NUMBER_REGEX.matches(candidate)) return false
    val hostPort = candidate.substringBefore('/').substringBefore('?').substringBefore('#')
    val host = hostPort.substringBefore(':').lowercase()
    val parts = host.split('.')
    if (parts.size < 2) return false
    val tld = parts.last()
    if (tld in EXCLUDED_FILE_EXTENSIONS && !candidate.contains('/')) return false
    if (parts.all { it.all(Char::isDigit) }) return false
    return true
}

private fun buildLinkLabel(url: String, isInternal: Boolean): String {
    if (url.startsWith("/")) {
        return when {
            url.startsWith("/p/") || url.startsWith("/posts/") -> "站内文章"
            url.startsWith("/apps/") -> "站内应用"
            url.startsWith("/videos") -> "站内视频"
            else -> truncateLabel(url.removePrefix("/"), 12)
        }
    }
    val parsed = runCatching { URI(url) }.getOrNull()
    val host = parsed?.host?.removePrefix("www.")?.lowercase().orEmpty()
    if (host.isBlank()) return truncateLabel(url.removePrefix("https://").removePrefix("http://"), 14)
    if (isInternal) {
        val path = parsed?.path.orEmpty()
        return when {
            path.startsWith("/p/") || path.startsWith("/posts/") -> "站内文章"
            path.startsWith("/apps/") -> "站内应用"
            path.startsWith("/videos") -> "站内视频"
            else -> truncateLabel(host, 14)
        }
    }
    val shortPath = parsed?.path?.takeIf { it.length > 1 }?.let { path ->
        val seg = path.trim('/').substringBefore('/')
        if (seg.isNotBlank() && host.length + seg.length + 1 <= 16) "/$seg" else ""
    }.orEmpty()
    return truncateLabel(host + shortPath, 16)
}

private fun parsePlainSegmentUrls(text: String, out: MutableList<CommentToken>) {
    var cursor = 0
    for (match in URL_IN_TEXT_REGEX.findAll(text)) {
        val start = match.range.first
        if (start < cursor) continue
        val rawCandidate = match.value
        val (cleanCandidate, trailing) = stripTrailingPunctuation(rawCandidate)
        if (cleanCandidate.isBlank()) continue

        val isFullScheme = cleanCandidate.startsWith("http://", ignoreCase = true) ||
            cleanCandidate.startsWith("https://", ignoreCase = true)
        val isRelative = cleanCandidate.startsWith("/")

        if (!isFullScheme && !isRelative) {
            if (!isValidBareDomainCandidate(cleanCandidate)) continue
        }
        if (cleanCandidate.contains('.') && !isFullScheme && !isRelative) {
            // Avoid matching bare words immediately followed by extra domain/path characters.
            val nextIdx = start + cleanCandidate.length
            if (nextIdx < text.length && (text[nextIdx].isLetterOrDigit() || text[nextIdx] == '_')) {
                continue
            }
        }

        if (start > cursor) {
            out += CommentToken.Text(text.substring(cursor, start))
        }
        val normalizedUrl = when {
            isFullScheme -> cleanCandidate
            isRelative -> "https://heika.cloud$cleanCandidate"
            else -> "https://$cleanCandidate"
        }
        val isInternal = isRelative || runCatching {
            val h = URI(normalizedUrl).host?.lowercase()
            h != null && h in INTERNAL_HOSTS
        }.getOrDefault(false)
        out += CommentToken.LinkRef(
            url = normalizedUrl,
            label = buildLinkLabel(if (isRelative) cleanCandidate else normalizedUrl, isInternal),
            isInternal = isInternal,
        )
        if (trailing.isNotEmpty()) {
            out += CommentToken.Text(trailing)
        }
        cursor = match.range.last + 1
    }
    if (cursor < text.length) {
        out += CommentToken.Text(text.substring(cursor))
    }
}

fun parseCommentTokens(input: String): List<CommentToken> {
    if (input.isEmpty()) return emptyList()
    val out = mutableListOf<CommentToken>()
    var cursor = 0
    for (match in REF_TOKEN_REGEX.findAll(input)) {
        if (match.range.first > cursor) {
            parsePlainSegmentUrls(input.substring(cursor, match.range.first), out)
        }
        val kind = match.groupValues[1].lowercase()
        val key = match.groupValues[2].trim()
        val rawTitle = match.groupValues[3].trim()
        when {
            kind == "post" && SAFE_POST_ID_REGEX.matches(key) && rawTitle.isNotEmpty() -> {
                out += CommentToken.PostRef(id = key, title = rawTitle, raw = match.value)
            }
            kind == "app" && SAFE_APP_SLUG_REGEX.matches(key) && rawTitle.isNotEmpty() -> {
                out += CommentToken.AppRef(slug = key, name = rawTitle, raw = match.value)
            }
            else -> {
                parsePlainSegmentUrls(match.value, out)
            }
        }
        cursor = match.range.last + 1
    }
    if (cursor < input.length) {
        parsePlainSegmentUrls(input.substring(cursor), out)
    }
    return out
}

fun countCommentReferences(text: String): Int =
    REF_TOKEN_REGEX.findAll(text).count { match ->
        val kind = match.groupValues[1].lowercase()
        val key = match.groupValues[2].trim()
        val title = match.groupValues[3].trim()
        title.isNotEmpty() && when (kind) {
            "post" -> SAFE_POST_ID_REGEX.matches(key)
            "app" -> SAFE_APP_SLUG_REGEX.matches(key)
            else -> false
        }
    }

fun formatCommentReferenceToken(kind: String, key: String, label: String): String {
    val cleanKey = key.trim().replace("|", "").replace("]", "").replace("[", "")
    val cleanLabel = label.replace('\n', ' ').replace('\r', ' ').replace("|", " ").replace("[", " ").replace("]", " ").trim()
        .ifBlank { cleanKey }
    return "[[${kind.lowercase()}:$cleanKey|$cleanLabel]]"
}

fun appendCommentReference(draft: String, token: String): Pair<String, Boolean> {
    if (countCommentReferences(draft) >= MAX_COMMENT_REFERENCES) return draft to false
    val sep = if (draft.isEmpty() || draft.last().isWhitespace()) "" else " "
    val next = "$draft$sep$token "
    return if (next.length > 1000) draft to false else next to true
}

private data class PillSpec(
    val id: String,
    val label: String,
    val icon: ImageVector,
    val tint: Color,
    val bg: Color,
    val border: Color,
    val onClick: () -> Unit,
)

@Composable
fun CommentInlineText(
    text: String,
    color: Color,
    fontSize: TextUnit,
    lineHeight: TextUnit,
    accentColor: Color,
    modifier: Modifier = Modifier,
    prefix: String = "",
    darkSurface: Boolean = false,
    onOpenPost: (String) -> Unit = {},
    onOpenApp: (String) -> Unit = {},
    onOpenUrl: (String) -> Unit = {},
) {
    val tokens = remember(text) { parseCommentTokens(text) }
    val hasRichTokens = remember(tokens) { tokens.any { it !is CommentToken.Text } }

    if (!hasRichTokens) {
        Text(
            text = if (prefix.isEmpty()) text else "$prefix$text",
            color = color,
            fontSize = fontSize,
            lineHeight = lineHeight,
            modifier = modifier,
        )
        return
    }

    val linkIcon = ImageVector.vectorResource(R.drawable.ic_pack_link_two)
    val postIcon = HeikaIcons.Content
    val appIcon = HeikaIcons.Blocks
    val density = LocalDensity.current
    val textMeasurer = rememberTextMeasurer()
    val baseFontFamily = LocalTextStyle.current.fontFamily
    val pillTextStyle = remember(baseFontFamily) {
        TextStyle(
            fontFamily = baseFontFamily,
            fontSize = 11.5.sp,
            lineHeight = 13.sp,
            fontWeight = FontWeight.Medium,
            platformStyle = PlatformTextStyle(includeFontPadding = false),
        )
    }

    val postBg = accentColor.copy(alpha = if (darkSurface) 0.16f else 0.11f)
    val postBorder = accentColor.copy(alpha = if (darkSurface) 0.36f else 0.30f)
    val appTint = if (darkSurface) Color(0xFF7CC4FA) else Color(0xFF2563A8)
    val appBg = if (darkSurface) Color(0x2663B3ED) else Color(0x162563A8)
    val appBorder = if (darkSurface) Color(0x557CC4FA) else Color(0x402563A8)
    val linkTint = if (darkSurface) Color(0xFFDCE1EA) else Color(0xFF475060)
    val linkBg = if (darkSurface) Color.White.copy(alpha = 0.10f) else Color(0x0F12141A)
    val linkBorder = if (darkSurface) Color.White.copy(alpha = 0.22f) else Color(0x2912141A)

    val specs = ArrayList<PillSpec>(4)
    val annotated = buildAnnotatedString {
        if (prefix.isNotEmpty()) append(prefix)
        tokens.forEach { token ->
            when (token) {
                is CommentToken.Text -> append(token.value)
                is CommentToken.PostRef -> {
                    val id = "ref_${specs.size}"
                    specs += PillSpec(
                        id = id,
                        label = truncateLabel(token.title, 12),
                        icon = postIcon,
                        tint = accentColor,
                        bg = postBg,
                        border = postBorder,
                        onClick = { onOpenPost(token.id) },
                    )
                    appendInlineContent(id, alternateText = token.title)
                }
                is CommentToken.AppRef -> {
                    val id = "ref_${specs.size}"
                    specs += PillSpec(
                        id = id,
                        label = truncateLabel(token.name, 12),
                        icon = appIcon,
                        tint = appTint,
                        bg = appBg,
                        border = appBorder,
                        onClick = { onOpenApp(token.slug) },
                    )
                    appendInlineContent(id, alternateText = token.name)
                }
                is CommentToken.LinkRef -> {
                    val id = "ref_${specs.size}"
                    specs += PillSpec(
                        id = id,
                        label = token.label,
                        icon = linkIcon,
                        tint = linkTint,
                        bg = linkBg,
                        border = linkBorder,
                        onClick = { onOpenUrl(token.url) },
                    )
                    appendInlineContent(id, alternateText = token.label)
                }
            }
        }
    }

    val iconSizeDp = 11.dp
    val iconGapDp = 3.dp
    val horizontalPadDp = 6.dp
    val outerGapDp = 2.dp
    val extraChromePx = with(density) { (iconSizeDp + iconGapDp + horizontalPadDp * 2 + outerGapDp * 2 + 2.dp).toPx() }
    val pillHeightSp = 21.sp
    val inlineContentMap = specs.associate { spec ->
        val measuredTextPx = textMeasurer.measure(text = spec.label, style = pillTextStyle).size.width
        val totalWidthSp = with(density) { (measuredTextPx + extraChromePx).toSp() }
        spec.id to InlineTextContent(
            placeholder = Placeholder(
                width = totalWidthSp,
                height = pillHeightSp,
                placeholderVerticalAlign = PlaceholderVerticalAlign.Center,
            ),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = outerGapDp),
                contentAlignment = Alignment.Center,
            ) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(spec.bg)
                        .border(0.6.dp, spec.border, RoundedCornerShape(999.dp))
                        .clickable(onClick = spec.onClick)
                        .padding(horizontal = horizontalPadDp, vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(iconGapDp),
                ) {
                    Icon(
                        imageVector = spec.icon,
                        contentDescription = null,
                        tint = spec.tint,
                        modifier = Modifier.size(iconSizeDp),
                    )
                    Text(
                        text = spec.label,
                        style = pillTextStyle.copy(color = spec.tint),
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }

    Text(
        text = annotated,
        inlineContent = inlineContentMap,
        color = color,
        fontSize = fontSize,
        lineHeight = lineHeight,
        modifier = modifier,
    )
}
