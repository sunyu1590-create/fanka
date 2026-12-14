package com.heika.nativeapp.feature.apps

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.composed
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.NativeApp
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaPalette
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.HeikaSpacing
import com.heika.nativeapp.ui.HeikaType
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.heikaElasticPress
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import dev.chrisbanes.haze.HazeState

/**
 * 应用中心统一语义色：金色只留给会员与付费，青绿代表开源与「可直接用」，其余走中性。
 *
 * 全部按主题取值：深色主题直接用亮品牌色，浅色主题压深一档，
 * 否则 0xFFD0B571 这类浅金在白底上做 9-10sp 小字会发虚看不清。
 */
internal object AppsTone {
    val Gold: Color
        @Composable @ReadOnlyComposable get() = MaterialTheme.colorScheme.primary

    val Jade: Color
        @Composable @ReadOnlyComposable get() = tinted(Color(0xFF2F9476), Color(0xFF4FA98C))

    val Sky: Color
        @Composable @ReadOnlyComposable get() = tinted(Color(0xFF3F6E9B), Color(0xFF6C93B8))

    val Violet: Color
        @Composable @ReadOnlyComposable get() = tinted(Color(0xFF75609F), Color(0xFF9C89C4))

    /** 浅色主题取 wcag 更稳的深色版本，深色主题保留亮度更高的原色。 */
    @Composable
    @ReadOnlyComposable
    private fun tinted(light: Color, dark: Color): Color =
        if (MaterialTheme.colorScheme.surface.luminance() > .55f) light else dark
}

/**
 * 液态玻璃按压：项目里的 [heikaElasticPress] 只负责视觉形变，
 * 点击要自己接 clickable，这里合成一个既跟手又不重复触发点击的修饰符。
 */
internal fun Modifier.glassPress(onClick: () -> Unit): Modifier = this.composed {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    this
        .heikaElasticPress(pressed)
        .clickable(
            interactionSource = interaction,
            indication = null,
            onClick = onClick,
        )
}

@Composable
internal fun AppsTagPill(
    text: String,
    tone: Color,
    modifier: Modifier = Modifier,
    solid: Boolean = false,
) {
    Row(
        modifier
            .clip(RoundedCornerShape(HeikaRadii.categoryTag))
            .background(if (solid) tone.copy(alpha = .18f) else tone.copy(alpha = .10f))
            .padding(horizontal = 6.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Text(
            text,
            color = tone,
            fontSize = 9.sp,
            lineHeight = 12.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
        )
    }
}

/** 图标：无图时用首字占位，避免空白格。图标本身固定走墨色底，两端主题下都像一枚真实应用图标。 */
@Composable
internal fun AppsIconTile(
    url: String?,
    name: String,
    size: Int = 52,
    radius: Int = 13,
    modifier: Modifier = Modifier,
) {
    var failed by remember(url) { mutableStateOf(false) }
    val shape = RoundedCornerShape(radius.dp)
    Box(
        modifier
            .size(size.dp)
            .clip(shape)
            .background(
                Brush.linearGradient(
                    listOf(HeikaPalette.DarkRaised, HeikaPalette.DailyCardStart),
                    start = Offset.Zero,
                    end = Offset(120f, 120f),
                ),
            )
            .border(0.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = .55f), shape),
        contentAlignment = Alignment.Center,
    ) {
        if (!url.isNullOrBlank() && !failed) {
            AsyncImage(
                model = url,
                contentDescription = name,
                contentScale = ContentScale.Crop,
                imageLoader = LocalHeikaImageLoader.current,
                modifier = Modifier.fillMaxSize(),
                onError = { failed = true },
            )
        } else {
            Text(
                name.take(1).ifBlank { "H" },
                color = Color.White.copy(alpha = .82f),
                fontSize = (size / 2.6f).sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

@Composable
internal fun AppsRatingInline(app: NativeApp, modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        Icon(
            if (app.ratingCount > 0) HeikaIcons.StarFilled else HeikaIcons.StarOutline,
            contentDescription = null,
            tint = if (app.ratingCount > 0) AppsTone.Gold else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f),
            modifier = Modifier.size(11.dp),
        )
        Text(
            if (app.ratingCount > 0) app.ratingLabel else "暂无评分",
            color = if (app.ratingCount > 0) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f),
            fontSize = 10.sp,
            maxLines = 1,
        )
        if (app.ratingCount > 0) {
            Text(
                "(${app.ratingCount})",
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f),
                fontSize = 9.sp,
                maxLines = 1,
            )
        }
    }
}

@Composable
internal fun AppsPriceText(app: NativeApp, modifier: Modifier = Modifier) {
    val paid = app.pricingType == "paid"
    Text(
        app.priceLabel,
        color = if (paid) AppsTone.Gold else MaterialTheme.colorScheme.onSurfaceVariant,
        fontSize = 10.sp,
        fontWeight = if (paid) FontWeight.SemiBold else FontWeight.Normal,
        maxLines = 1,
        modifier = modifier,
    )
}

/** 双列网格卡：图标主导 + 名称 + 标语 + 开发者/评分。与网页端 apps-card 同构。 */
@Composable
internal fun AppsGridCard(
    app: NativeApp,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier
            .clip(RoundedCornerShape(HeikaRadii.surface))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .72f))
            .border(0.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = .45f), RoundedCornerShape(HeikaRadii.surface))
            .glassPress { onClick() }
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            AppsIconTile(app.iconUrl, app.name, size = 48, radius = 12)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    app.name,
                    color = MaterialTheme.colorScheme.onSurface,
                    fontSize = 13.sp,
                    lineHeight = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    app.tagline.ifBlank { app.category?.name ?: "黑卡应用" },
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 10.sp,
                    lineHeight = 14.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            app.developer?.let { dev ->
                Text(
                    dev.displayName,
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .9f),
                    fontSize = 9.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (dev.verified) {
                    Icon(
                        HeikaIcons.Check,
                        contentDescription = "认证开发者",
                        tint = AppsTone.Gold,
                        modifier = Modifier.size(9.dp),
                    )
                }
            } ?: Spacer(Modifier.weight(1f))
            if (app.isOpenSource) AppsTagPill("开源", AppsTone.Jade, solid = true)
            if (app.featured) AppsTagPill("精选", AppsTone.Gold, solid = true)
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            AppsRatingInline(app, Modifier.weight(1f))
            AppsPriceText(app)
        }
    }
}

/** 单行列表卡：用于「全部」分页与收藏/已获取列表。 */
@Composable
internal fun AppsListRow(
    app: NativeApp,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    trailing: @Composable (() -> Unit)? = null,
) {
    Row(
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(HeikaRadii.surface))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .62f))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(11.dp),
    ) {
        AppsIconTile(app.iconUrl, app.name, size = 46, radius = 11)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    app.name,
                    color = MaterialTheme.colorScheme.onSurface,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (app.developer?.verified == true) {
                    Icon(HeikaIcons.Check, null, tint = AppsTone.Gold, modifier = Modifier.size(10.dp))
                }
            }
            Text(
                app.tagline.ifBlank { app.description.take(40) }.ifBlank { "暂无简介" },
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 10.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AppsRatingInline(app)
                if (app.isOpenSource) AppsTagPill("开源", AppsTone.Jade)
            }
        }
        if (trailing != null) trailing() else AppsPriceText(app)
    }
}

/** Hero：截图/封面铺底 + 底部渐变保证标题可读，和首页翻卡的处理一致。 */
@Composable
internal fun AppsSpotlightCard(
    app: NativeApp,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var coverFailed by remember(app.id) { mutableStateOf(false) }
    val image = app.coverUrl ?: app.screenshots.firstOrNull()
    Box(
        modifier
            .fillMaxWidth()
            .aspectRatio(1.62f)
            .clip(RoundedCornerShape(HeikaRadii.dailyCard))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .border(0.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = .5f), RoundedCornerShape(HeikaRadii.dailyCard))
            .clickable(onClick = onClick),
    ) {
        if (!image.isNullOrBlank() && !coverFailed) {
            AsyncImage(
                model = image,
                contentDescription = app.name,
                contentScale = ContentScale.Crop,
                imageLoader = LocalHeikaImageLoader.current,
                modifier = Modifier.fillMaxSize(),
                onError = { coverFailed = true },
            )
        } else {
            // 无封面时用墨色渐变兜底：卡片正文是白色，底色必须跟着走深，不能落回浅色 surface。
            Box(
                Modifier
                    .fillMaxSize()
                    .background(
                        Brush.linearGradient(
                            listOf(
                                HeikaPalette.DailyCardStart,
                                HeikaPalette.DailyCardMiddle,
                                HeikaPalette.DailyCardEnd,
                            ),
                            start = Offset(0f, 0f),
                            end = Offset(900f, 900f),
                        ),
                    ),
            )
        }
        Box(
            Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        0.42f to Color.Transparent,
                        1f to Color.Black.copy(alpha = .82f),
                    ),
                ),
        )
        Column(
            Modifier
                .align(Alignment.BottomStart)
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AppsIconTile(app.iconUrl, app.name, size = 40, radius = 10)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    Text(
                        app.name,
                        color = Color.White,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        app.tagline.ifBlank { app.category?.name ?: "黑卡精选应用" },
                        color = Color.White.copy(alpha = .72f),
                        fontSize = 10.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Box(
                    Modifier
                        .clip(CircleShape)
                        // 卡片正文是白色，价签必须用半透明白底压深，跟随浅色 surface 会白字白底看不清。
                        .background(Color.White.copy(alpha = .18f))
                        .border(0.5.dp, Color.White.copy(alpha = .28f), CircleShape)
                        .padding(horizontal = 9.dp, vertical = 5.dp),
                ) {
                    Text(app.priceLabel, color = Color.White, fontSize = 9.sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}

@Composable
internal fun AppsSectionHeader(
    title: String,
    subtitle: String?,
    onMore: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier
            .fillMaxWidth()
            .padding(horizontal = HeikaSpacing.pageHorizontal, vertical = 0.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(title, color = MaterialTheme.colorScheme.onSurface, fontSize = HeikaType.sectionTitle.value.sp * .86f, fontWeight = FontWeight.SemiBold)
            if (!subtitle.isNullOrBlank()) {
                Text(subtitle, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        if (onMore != null) {
            Row(
                Modifier
                    .clip(RoundedCornerShape(50))
                    .clickable(onClick = onMore)
                    .padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text("全部", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                Icon(HeikaIcons.Forward, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(10.dp))
            }
        }
    }
}

/** 分段筛选胶囊：选中态走液态玻璃（真采样背景），未选中保持轻盈实底，避免一屏十几个 AGSL 层。 */
@Composable
internal fun AppsFilterChip(
    label: String,
    active: Boolean,
    hazeState: HazeState? = null,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Box(modifier) {
        if (active) {
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                tier = LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(50),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                glassColor = AppsTone.Gold,
                tintAlpha = .24f,
                rimIntensity = .85f,
                shadowElevation = 0.dp,
                modifier = Modifier.glassPress(onClick),
            ) {
                Text(label, color = AppsTone.Gold, fontSize = 11.sp, fontWeight = FontWeight.Medium, maxLines = 1)
            }
        } else {
            Box(
                Modifier
                    .clip(RoundedCornerShape(50))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .3f))
                    .border(0.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = .45f), RoundedCornerShape(50))
                    .clickable(onClick = onClick)
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            ) {
                Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, maxLines = 1)
            }
        }
    }
}

/** 空态：不糊一条「暂无数据」，给出下一步动作。 */
@Composable
internal fun AppsEmptyState(
    title: String,
    detail: String,
    modifier: Modifier = Modifier,
    action: @Composable (() -> Unit)? = null,
) {
    Column(
        modifier
            .fillMaxWidth()
            .padding(horizontal = 32.dp, vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(HeikaIcons.Blocks, null, tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .5f), modifier = Modifier.size(30.dp))
        Text(title, color = MaterialTheme.colorScheme.onSurface.copy(alpha = .85f), fontSize = 13.sp, fontWeight = FontWeight.Medium)
        Text(
            detail,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 11.sp,
            lineHeight = 16.sp,
            modifier = Modifier.fillMaxWidth(),
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        )
        action?.invoke()
    }
}

@Composable
internal fun AppsLoadingBlock(label: String, modifier: Modifier = Modifier) {
    Column(
        modifier
            .fillMaxWidth()
            .padding(vertical = 56.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        androidx.compose.material3.CircularProgressIndicator(
            modifier = Modifier.size(20.dp),
            strokeWidth = 2.dp,
            color = AppsTone.Gold,
        )
        Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
    }
}

@Composable
internal fun AppsSectionGap(height: Int = 18) {
    Spacer(Modifier.height(height.dp))
}

@Composable
internal fun AppsHorizontalGap(width: Int = 10) {
    Spacer(Modifier.width(width.dp))
}
