package com.heika.nativeapp.feature.detail

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.heika.nativeapp.data.HeikaRelated
import com.heika.nativeapp.data.HeikaRelatedPost
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.HeikaSafeAsyncImage
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.heikaSmallCoverRequest

/**
 * 正文之后、评论区之前的关联内容：
 * 所属合集的上一章/下一章、固定两组「作者其他」和「同主题」、话题。
 * 只渲染服务端真实返回的分组，某一组为空时整组消失。
 */
@Composable
fun RelatedBlocks(
    related: HeikaRelated,
    onOpenPost: (String) -> Unit,
    onOpenSeries: (String) -> Unit,
    onOpenTopic: (String) -> Unit,
    currentPostId: String? = null,
    showSeriesNav: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val series = if (showSeriesNav) related.series else null
    // 严格跨组去重，固定只渲染「作者其他」和「同主题」两个模块。
    val seenIds = HashSet<String>().apply { if (!currentPostId.isNullOrBlank()) add(currentPostId) }
    val rawGroups = listOf(
        Triple(HeikaLocale.t("作者其他"), related.authorPosts, HeikaLocale.t("作者的其它作品")),
        Triple(HeikaLocale.t("同主题"), related.sameTag, HeikaLocale.t("同主题作品")),
    )
    val groups = rawGroups.mapNotNull { (title, list, label) ->
        val unique = list.filter { post -> seenIds.add(post.id) }
        if (unique.isEmpty()) null else Triple(title, unique, label)
    }
    if (series == null && groups.isEmpty() && related.topics.isEmpty()) return

    Column(modifier.fillMaxWidth().padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        if (series != null && (series.prevId != null || series.nextId != null)) {
            Column {
                BlockTitle(HeikaLocale.t("继续读这个合集"), null)
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 18.dp),
                    horizontalArrangement = Arrangement.spacedBy(9.dp),
                ) {
                    val prevId = series.prevId
                    if (prevId != null) {
                        NavCard(HeikaLocale.t("上一篇"), series.prevTitle ?: HeikaLocale.t("上一章"), Modifier.weight(1f)) { onOpenPost(prevId) }
                    }
                    val nextId = series.nextId
                    if (nextId != null) {
                        NavCard(HeikaLocale.t("下一篇"), series.nextTitle ?: HeikaLocale.t("下一章"), Modifier.weight(1f)) { onOpenPost(nextId) }
                    }
                }
                Text(
                    HeikaLocale.t("合集《${series.title}》第 ${series.position}/${series.chapters} 篇"),
                    Modifier.padding(horizontal = 18.dp, vertical = 6.dp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .75f),
                    fontSize = 9.sp,
                )
            }
        }
        groups.forEach { (title, posts, label) ->
            var page by remember(title, posts.size) { mutableIntStateOf(0) }
            val pageCount = (posts.size + 1) / 2
            val start = (page % pageCount.coerceAtLeast(1)) * 2
            val pair = posts.drop(start).take(2)
            val isDark = com.heika.nativeapp.ui.LocalHeikaDark.current
            val frameShape = RoundedCornerShape(18.dp)
            val frameBg = if (isDark) Color(0xFF121419) else Color(0xFFF3F4F6)
            val frameBorder = if (isDark) Color(0x2EC5A665) else Color.Black.copy(alpha = 0.08f)

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(frameShape)
                    .background(frameBg)
                    .border(0.85.dp, frameBorder, frameShape)
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        title,
                        Modifier.weight(1f),
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    if (posts.size > 2) {
                        Text(
                            HeikaLocale.t("换一批"),
                            Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .clickable { page += 1 }
                                .padding(horizontal = 6.5.dp, vertical = 2.dp),
                            color = MaterialTheme.colorScheme.primary,
                            maxLines = 1,
                            softWrap = false,
                            style = TextStyle(
                                fontFamily = LocalTextStyle.current.fontFamily,
                                platformStyle = PlatformTextStyle(includeFontPadding = false),
                                fontSize = 10.sp,
                                lineHeight = 11.sp,
                                fontWeight = FontWeight.Medium,
                            ),
                        )
                    } else {
                        Text(
                            HeikaLocale.t("${posts.size} 篇"),
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .75f),
                            fontSize = 10.sp,
                        )
                    }
                }
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    pair.forEach { post ->
                        RelatedCard(
                            post = post,
                            label = label,
                            modifier = Modifier.weight(1f),
                            onClick = { onOpenPost(post.id) },
                        )
                    }
                    if (pair.size == 1) {
                        Box(Modifier.weight(1f))
                    }
                }
            }
        }
        if (related.topics.isNotEmpty()) {
            Column {
                BlockTitle(HeikaLocale.t("相关话题"), null)
                LazyRow(
                    Modifier.fillMaxWidth().padding(horizontal = 18.dp),
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    items(related.topics, key = { "topic-${it.first}" }) { (_, name) ->
                        Text(
                            "#$name",
                            Modifier.clip(RoundedCornerShape(50))
                                .border(.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = .45f), RoundedCornerShape(50))
                                .clickable { onOpenTopic(name) }
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            softWrap = false,
                            style = TextStyle(
                                fontFamily = LocalTextStyle.current.fontFamily,
                                platformStyle = PlatformTextStyle(includeFontPadding = false),
                                fontSize = 10.sp,
                                lineHeight = 11.sp,
                            ),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun BlockTitle(title: String, trailing: String?) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 18.dp).padding(bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, Modifier.weight(1f), color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        if (trailing != null) Text(trailing, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .75f), fontSize = 9.sp)
    }
}

@Composable
private fun NavCard(kicker: String, title: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(HeikaRadii.chip))
            .background(MaterialTheme.colorScheme.surface)
            .border(.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = .35f), RoundedCornerShape(HeikaRadii.chip))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 9.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(kicker, color = MaterialTheme.colorScheme.primary, fontSize = 8.5.sp)
        Text(title, color = MaterialTheme.colorScheme.onBackground, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun RelatedCard(post: HeikaRelatedPost, label: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    val isDark = com.heika.nativeapp.ui.LocalHeikaDark.current
    val cardBg = if (isDark) Color(0xFF181B22) else Color(0xFFFFFFFF)
    val borderColor = if (isDark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.06f)
    Column(
        modifier
            .clip(shape)
            .background(cardBg)
            .border(0.75.dp, borderColor, shape)
            .clickable(onClick = onClick),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .height(94.dp)
                .background(MaterialTheme.colorScheme.surfaceVariant),
        ) {
            val cover = post.cover?.takeIf { url ->
                url.isNotBlank() &&
                    !url.contains("auto-cover", ignoreCase = true) &&
                    !url.contains("cover-template", ignoreCase = true) &&
                    !url.contains("text-cover", ignoreCase = true) &&
                    !url.endsWith(".svg", ignoreCase = true)
            }
            if (cover != null) {
                val context = LocalContext.current
                val request = androidx.compose.runtime.remember(context, cover, post.id) {
                    heikaSmallCoverRequest(context, cover, post.id, "related-cover")
                }
                HeikaSafeAsyncImage(
                    model = request,
                    contentKey = "related-${post.id}-$cover",
                    contentDescription = null,
                    imageLoader = LocalHeikaImageLoader.current,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxWidth().height(94.dp),
                    errorFallback = { _ ->
                        RelatedFallbackCover(isDark = isDark)
                    },
                )
            } else {
                RelatedFallbackCover(isDark = isDark)
            }
            // 三级内容层角标：半透明深炭实底胶囊，禁止使用液态玻璃，保持紧凑单行高度
            Text(
                text = post.tag ?: label,
                color = Color.White,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Ellipsis,
                style = TextStyle(
                    fontFamily = LocalTextStyle.current.fontFamily,
                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                    fontSize = 9.5.sp,
                    lineHeight = 11.sp,
                    fontWeight = FontWeight.Medium,
                ),
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(7.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xB314161A))
                    .padding(horizontal = 6.5.dp, vertical = 2.dp),
            )
        }
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 11.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                post.title,
                color = MaterialTheme.colorScheme.onBackground,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 2,
                lineHeight = 16.sp,
                overflow = TextOverflow.Ellipsis,
            )
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    post.author ?: label,
                    Modifier.weight(1f),
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.8f),
                    fontSize = 10.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Icon(
                    HeikaIcons.Forward,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f),
                    modifier = Modifier.size(12.dp),
                )
            }
        }
    }
}

@Composable
private fun RelatedFallbackCover(isDark: Boolean) {
    // 无图或封面加载失败：统一渲染黑卡暗金质感文摘封面，杜绝死灰空白块
    val noImgBrush = if (isDark) {
        Brush.linearGradient(
            0f to Color(0xFF22242E),
            0.55f to Color(0xFF171920),
            1f to Color(0xFF262016),
        )
    } else {
        Brush.linearGradient(
            0f to Color(0xFFF8F4EC),
            0.55f to Color(0xFFEEE8DC),
            1f to Color(0xFFE5DCC8),
        )
    }
    Box(
        Modifier
            .fillMaxWidth()
            .height(94.dp)
            .background(noImgBrush)
            .padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        Box(
            Modifier
                .align(Alignment.TopEnd)
                .size(44.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(
                    Brush.radialGradient(
                        listOf(
                            (if (isDark) Color(0xFFD6B77A) else Color(0xFF9C7C38)).copy(alpha = 0.14f),
                            Color.Transparent,
                        ),
                    ),
                ),
        )
        Column(
            modifier = Modifier.align(Alignment.BottomStart),
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Box(
                Modifier
                    .width(22.dp)
                    .height(1.5.dp)
                    .background(
                        if (isDark) Color(0xB3D6B77A) else Color(0xB39C7C38),
                        RoundedCornerShape(999.dp),
                    ),
            )
            Text(
                text = HeikaLocale.t("HEIKA · 文摘"),
                color = if (isDark) Color(0xB3D6B77A) else Color(0xBB7A6230),
                fontSize = 9.5.sp,
                fontWeight = FontWeight.Medium,
                letterSpacing = 1.1.sp,
                maxLines = 1,
            )
        }
    }
}
