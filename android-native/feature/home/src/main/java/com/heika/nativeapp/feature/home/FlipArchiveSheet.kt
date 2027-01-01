package com.heika.nativeapp.feature.home

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.ui.HeikaPalette
import java.time.LocalDate
import java.time.format.DateTimeFormatter

private data class RarityMeta(
    val code: String,
    val label: String,
    val color: Color,
    val count: Int,
)

private fun resolvePostRarity(post: HeikaPost): String {
    val score = post.ratingAverage ?: 0.0
    return when {
        score >= 4.9 || post.likeCount >= 80 -> "SSS"
        score >= 4.6 || post.likeCount >= 30 -> "SS"
        score >= 4.0 || post.likeCount >= 10 -> "S"
        else -> "N"
    }
}

/**
 * 翻咔历史日历与稀有度图鉴（N / S / SS / SSS）面板：
 * 展示近 14 天翻咔打卡轨迹、本周期已解锁卡牌稀有度统计，点击已解锁条目可直接阅读。
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FlipArchiveSheet(
    state: HomeUiState,
    onDismiss: () -> Unit,
    onOpenPost: (HeikaPost) -> Unit,
) {
    val openedPosts = state.openedIds.mapNotNull { state.posts[it] }
    val rarityCounts = openedPosts.groupingBy { resolvePostRarity(it) }.eachCount()
    val rarities = listOf(
        RarityMeta("SSS", HeikaLocale.t("典藏黑金"), HeikaPalette.Gold, rarityCounts["SSS"] ?: 0),
        RarityMeta("SS", HeikaLocale.t("稀缺精选"), Color(0xFF8B7CF6), rarityCounts["SS"] ?: 0),
        RarityMeta("S", HeikaLocale.t("高光推荐"), Color(0xFF3DA9FC), rarityCounts["S"] ?: 0),
        RarityMeta("N", HeikaLocale.t("日常发现"), MaterialTheme.colorScheme.onSurfaceVariant, rarityCounts["N"] ?: 0),
    )
    val today = runCatching { LocalDate.parse(state.day) }.getOrElse { LocalDate.now() }
    val recentDays = (13 downTo 0).map { offset -> today.minusDays(offset.toLong()) }
    val dayFmt = DateTimeFormatter.ofPattern("d")

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surface,
        contentColor = MaterialTheme.colorScheme.onSurface,
    ) {
        Column(
            Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 20.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(HeikaLocale.t("翻咔日历与稀有度图鉴"), color = MaterialTheme.colorScheme.onBackground, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        HeikaLocale.t("本周期已翻开 ${state.openedIds.size} / ${state.allowance} 张${if (state.luckyBonus > 0) " · 幸运加成 +${state.luckyBonus}" else ""}"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.5.sp,
                    )
                }
                Text(state.day, color = HeikaPalette.Gold, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
            }

            // 近 14 天翻咔日历网格（2 行 × 7 列）
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(HeikaLocale.t("近 14 天探索轨迹"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                recentDays.chunked(7).forEach { week ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        week.forEach { date ->
                            val isToday = date == today
                            val active = isToday && state.openedIds.isNotEmpty()
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Box(
                                    Modifier.size(30.dp).clip(CircleShape)
                                        .background(
                                            when {
                                                active -> MaterialTheme.colorScheme.primary
                                                isToday -> MaterialTheme.colorScheme.primary.copy(alpha = 0.2f)
                                                else -> MaterialTheme.colorScheme.surface
                                            },
                                        )
                                        .border(
                                            0.7.dp,
                                            if (isToday) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = 0.25f),
                                            CircleShape,
                                        ),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        date.format(dayFmt),
                                        color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                                        fontSize = 11.sp,
                                        fontWeight = if (isToday) FontWeight.SemiBold else FontWeight.Normal,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // N / S / SS / SSS 稀有度图鉴统计
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                rarities.forEach { item ->
                    Column(
                        Modifier.weight(1f).clip(RoundedCornerShape(12.dp))
                            .background(item.color.copy(alpha = 0.12f))
                            .border(0.7.dp, item.color.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                            .padding(vertical = 10.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(item.code, color = item.color, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        Text(HeikaLocale.t("${item.count} 张"), color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        Text(item.label, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.5.sp)
                    }
                }
            }

            // 已解锁卡面列表
            if (openedPosts.isEmpty()) {
                Box(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                        .padding(vertical = 18.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(HeikaLocale.t("翻开首页卡片后，已解锁图鉴会实时收录在这里"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                }
            } else {
                LazyColumn(
                    Modifier.fillMaxWidth().height(190.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    items(openedPosts, key = { it.id }) { post ->
                        val code = resolvePostRarity(post)
                        val color = rarities.firstOrNull { it.code == code }?.color ?: HeikaPalette.Gold
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
                                .clickable {
                                    onDismiss()
                                    onOpenPost(post)
                                }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(
                                Modifier.clip(RoundedCornerShape(7.dp))
                                    .background(color.copy(alpha = 0.16f))
                                    .padding(horizontal = 7.dp, vertical = 3.dp),
                            ) {
                                Text(code, color = color, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
                            }
                            Column(Modifier.weight(1f)) {
                                Text(post.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(HeikaLocale.t("${post.tag.ifBlank { "精选" }} · ${post.author}"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            Text(HeikaLocale.t("阅读"), color = MaterialTheme.colorScheme.primary, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
        }
    }
}
