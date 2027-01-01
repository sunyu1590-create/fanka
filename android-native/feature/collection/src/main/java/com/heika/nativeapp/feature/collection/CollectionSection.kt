package com.heika.nativeapp.feature.collection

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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.HeikaCollection
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaPulseRow
import com.heika.nativeapp.ui.LiquidGlassTier

/**
 * 作者主页 / 个人页的合集列表：与网页端一致，提供紧凑与卡片两种列表样式。
 * 默认紧凑，切换后记住选择；新建合集走弹层，不再把表单常驻在列表上方。
 */
@Composable
fun AuthorCollectionsSection(
    creatorId: String?,
    own: Boolean,
    onOpenCollection: (String) -> Unit,
    modifier: Modifier = Modifier,
    viewModel: CollectionListViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var createOpen by remember { mutableStateOf(false) }
    var cardView by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(creatorId, own) { viewModel.load(if (own) null else creatorId) }
    LaunchedEffect(state.notice) {
        val message = state.notice ?: return@LaunchedEffect
        HeikaNoticeBus.show(message, if (message.contains("失败")) HeikaNoticeKind.ERROR else HeikaNoticeKind.SUCCESS)
        viewModel.clearNotice()
    }
    if (state.loading && state.items.isEmpty()) {
        HeikaPulseRow(modifier.fillMaxWidth().padding(horizontal = 20.dp), height = 56.dp)
        return
    }
    if (state.items.isEmpty() && !own) return

    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 20.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(HeikaLocale.t("合集"), color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Text(HeikaLocale.t("${state.items.size} 个"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.weight(1f))
            Row(
                Modifier.clip(RoundedCornerShape(999.dp)).background(MaterialTheme.colorScheme.surface),
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                listOf(false to HeikaLocale.t("紧凑"), true to HeikaLocale.t("卡片")).forEach { (isCard, label) ->
                    val active = cardView == isCard
                    Text(
                        label,
                        Modifier.clip(RoundedCornerShape(999.dp))
                            .background(if (active) MaterialTheme.colorScheme.primary.copy(alpha = .16f) else androidx.compose.ui.graphics.Color.Transparent)
                            .clickable { cardView = isCard }
                            .padding(horizontal = 9.dp, vertical = 4.dp),
                        color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 10.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                    )
                }
            }
            if (own) {
                HeikaLiquidGlassBox(
                    hazeState = null,
                    modifier = Modifier.clip(RoundedCornerShape(999.dp)).clickable { createOpen = true },
                    tier = LiquidGlassTier.Menu,
                    shape = RoundedCornerShape(999.dp),
                    contentPadding = PaddingValues(horizontal = 9.dp, vertical = 5.dp),
                    shadowElevation = 2.dp,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                        Icon(HeikaIcons.Add, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(12.dp))
                        Text(HeikaLocale.t("新建"), color = MaterialTheme.colorScheme.primary, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                    }
                }
            }
        }
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(if (cardView) 10.dp else 0.dp),
        ) {
            state.items.forEachIndexed { index, collection ->
                if (index > 0 && !cardView) {
                    Box(
                        Modifier.fillMaxWidth().padding(start = 52.dp).size(width = 1.dp, height = 1.dp)
                            .background(MaterialTheme.colorScheme.outline.copy(alpha = .25f)),
                    )
                }
                CollectionRow(collection, card = cardView) { onOpenCollection(collection.id) }
            }
        }
    }

    if (createOpen) {
        CollectionMetaDialog(
            initial = null,
            busy = state.saving,
            onDismiss = { createOpen = false },
            onSave = { title, description, kind, status ->
                viewModel.create(title, description, kind, status, null) { created ->
                    createOpen = false
                    onOpenCollection(created.id)
                }
            },
        )
    }
}

@Composable
private fun CollectionRow(collection: HeikaCollection, card: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(if (card) 16.dp else 0.dp)
    Row(
        Modifier.fillMaxWidth()
            .then(if (card) Modifier.clip(shape).background(MaterialTheme.colorScheme.surface).border(0.6.dp, MaterialTheme.colorScheme.outline.copy(alpha = .28f), shape) else Modifier)
            .clickable(onClick = onClick)
            .padding(vertical = if (card) 12.dp else 10.dp, horizontal = if (card) 12.dp else 0.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        val coverSize = if (card) 64.dp else 44.dp
        Box(
            Modifier.size(coverSize).clip(RoundedCornerShape(if (card) 12.dp else 9.dp))
                .background(MaterialTheme.colorScheme.primary.copy(alpha = .12f)),
            contentAlignment = Alignment.Center,
        ) {
            if (!collection.coverUrl.isNullOrBlank()) {
                AsyncImage(
                    model = collection.coverUrl,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(coverSize).clip(RoundedCornerShape(if (card) 12.dp else 9.dp)),
                )
            } else {
                Text(collection.kindLabel.take(1), color = MaterialTheme.colorScheme.primary, fontSize = if (card) 20.sp else 14.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(collection.title, color = MaterialTheme.colorScheme.onBackground, fontSize = if (card) 14.sp else 13.sp, fontWeight = FontWeight.SemiBold, maxLines = if (card) 2 else 1, overflow = TextOverflow.Ellipsis)
            if (!collection.description.isBlank()) {
                Text(collection.description, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, maxLines = if (card) 2 else 1, overflow = TextOverflow.Ellipsis)
            }
            Text(
                HeikaLocale.t("${collection.kindLabel} · ${collection.publishedCount} 篇 · ${if (collection.awaitingReview) "待审" else collection.statusLabel}"),
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .85f),
                fontSize = 10.sp,
            )
        }
        Icon(HeikaIcons.Forward, contentDescription = HeikaLocale.t("管理合集"), tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(15.dp))
    }
}
