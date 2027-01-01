package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.HeikaAdItem
import dev.chrisbanes.haze.HazeState

/**
 * 原生广告卡片组件（硬性拒绝翻卡页槽位 home.banner / flip.*）：
 * - 统一克制的「推广」标识
 * - 自动适配深浅色与液态玻璃/极速模式
 * - 支持 card（搜索/通用）、recommend-card（详情页更多推荐）、app-card（应用中心原生伪装卡）
 */
@Composable
fun HeikaAdCard(
    ad: HeikaAdItem,
    modifier: Modifier = Modifier,
    variant: String = "card",
    hazeState: HazeState? = null,
    onClick: (String) -> Unit = {},
) {
    if (HeikaAdItem.isBlockedFlipSlot(ad.slot)) return
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val shape = RoundedCornerShape(if (variant == "app-card") 16.dp else 14.dp)

    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = modifier
            .fillMaxWidth()
            .heikaElasticPress(pressed, pressedScale = 0.975f)
            .clip(shape)
            .border(0.6.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), shape)
            .clickable(interactionSource = interaction, indication = null) {
                ad.landingUrl?.takeIf(String::isNotBlank)?.let(onClick)
            },
        tier = LiquidGlassTier.Navigation,
        shape = shape,
        tintAlpha = 0.14f,
        shadowElevation = 0.dp,
    ) {
        if (variant == "app-card") {
            Row(
                modifier = Modifier.fillMaxWidth().padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(52.dp)
                        .clip(RoundedCornerShape(13.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant),
                    contentAlignment = Alignment.Center,
                ) {
                    if (!ad.image.isNullOrBlank()) {
                        AsyncImage(
                            model = ad.image,
                            imageLoader = LocalHeikaImageLoader.current,
                            contentDescription = ad.title,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    } else {
                        Text(ad.title.take(1), color = MaterialTheme.colorScheme.onBackground, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    }
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(
                            ad.title,
                            color = MaterialTheme.colorScheme.onBackground,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        SponsoredBadge(ad.isSponsored)
                    }
                    Text(
                        ad.appTagline ?: ad.body ?: HeikaLocale.t("精选推荐"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val meta = listOfNotNull(ad.appCategory, ad.appPricingLabel).joinToString(" · ")
                    if (meta.isNotBlank()) {
                        Text(meta, color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.72f), fontSize = 10.sp)
                    }
                }
                Text(
                    HeikaLocale.t("查看"),
                    color = MaterialTheme.colorScheme.background,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(MaterialTheme.colorScheme.onBackground)
                        .padding(horizontal = 13.dp, vertical = 6.dp),
                )
            }
        } else {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (!ad.image.isNullOrBlank()) {
                    AsyncImage(
                        model = ad.image,
                        imageLoader = LocalHeikaImageLoader.current,
                        contentDescription = ad.title,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(if (variant == "recommend-card") 54.dp else 46.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant),
                    )
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        SponsoredBadge(ad.isSponsored)
                        Text(
                            ad.title,
                            color = MaterialTheme.colorScheme.onBackground,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                    }
                    ad.body?.let {
                        Text(
                            it,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 11.5.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                Text("↗", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
            }
        }
    }
}

@Composable
private fun SponsoredBadge(isSponsored: Boolean) {
    Text(
        if (isSponsored) HeikaLocale.t("推广") else HeikaLocale.t("公告"),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        fontSize = 9.5.sp,
        fontWeight = FontWeight.Medium,
        modifier = Modifier
            .clip(RoundedCornerShape(4.dp))
            .background(MaterialTheme.colorScheme.onSurface.copy(alpha = 0.08f))
            .padding(horizontal = 5.dp, vertical = 1.dp),
    )
}
