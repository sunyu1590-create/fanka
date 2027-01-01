package com.heika.nativeapp.feature.decor

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.data.CardPalette
import com.heika.nativeapp.data.DecorConfig
import com.heika.nativeapp.feature.home.CardBack
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalDecor
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.tr
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState

private fun normalizeBarSlot(slot: String): String = when (slot) {
    "discover", "discovery" -> "discovery"
    "mine", "profile" -> "profile"
    "messages" -> "messages"
    else -> "home"
}

/**
 * 底栏实时预览：
 * - 支持真实 `dark` / `light` / `photo` 三种折射背景（hazeSource 与玻璃栏互为兄弟节点）；
 * - 直接按 DecorConfig 的实际色值、透明度、边框、文字开关 `showLabel`、自定义图标渲染；
 * - 点击图标可切换 `selectedSlot`。
 */
@Composable
fun DecorBarPreview(
    config: DecorConfig,
    dark: Boolean,
    modifier: Modifier = Modifier,
    selectedSlot: String = "home",
    onSelectSlot: (String) -> Unit = {},
    backdropMode: String = "dark",
    containerHeight: Dp = 82.dp,
) {
    val palette = config.bar.palette(dark)
    val showLabel = config.bar.showLabel
    val activeSlot = normalizeBarSlot(selectedSlot)
    val hazeState = rememberHazeState()
    val slots = listOf(
        Triple("home", "home", tr("首页", "Home")),
        Triple("discovery", "discover", tr("发现", "Discover")),
        Triple("messages", "messages", tr("消息", "Inbox")),
        Triple("profile", "mine", tr("我的", "Profile")),
    )
    val selectedIndex = slots.indexOfFirst { it.first == activeSlot }.coerceAtLeast(0)
    val barHeight = if (showLabel) 56.dp else 52.dp
    val outerRadius = barHeight / 2
    val innerPad = 4.dp
    val tabShape = RoundedCornerShape(outerRadius)
    val pillShape = RoundedCornerShape(outerRadius - innerPad)

    CompositionLocalProvider(LocalDecor provides config, LocalHeikaDark provides dark) {
        Box(
            modifier = modifier
                .height(containerHeight)
                .clip(RoundedCornerShape(14.dp)),
            contentAlignment = Alignment.Center,
        ) {
            // 1. 真实折射背景（hazeSource 兄弟节点）
            DecorBarBackdrop(
                mode = backdropMode,
                modifier = Modifier
                    .matchParentSize()
                    .hazeSource(hazeState),
            )

            // 2. 真实装扮态底栏（完整反映 bg/bgOpacity/border/borderOpacity/icon/label/activePill/showLabel/publish）
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                HeikaLiquidGlassBox(
                    hazeState = hazeState,
                    modifier = Modifier
                        .weight(1f)
                        .height(barHeight)
                        .border(0.85.dp, palette.border.copy(alpha = palette.borderOpacity.coerceIn(0f, 1f)), tabShape),
                    tier = LiquidGlassTier.Navigation,
                    shape = tabShape,
                    contentPadding = PaddingValues(innerPad),
                    glassColor = palette.bg,
                    tintAlpha = palette.bgOpacity.coerceIn(0f, 1f),
                    borderColor = palette.border.copy(alpha = palette.borderOpacity.coerceIn(0f, 1f)),
                    refractionHeight = 10.dp,
                    refractionAmount = 12.dp,
                    dispersionAmount = 2.0.dp,
                    rimWidth = 0.75.dp,
                    rimIntensity = 0.85f,
                    shadowElevation = 6.dp,
                ) {
                    BoxWithConstraints(Modifier.fillMaxSize()) {
                        val slotWidth = maxWidth / slots.size
                        val indicatorOffset by animateDpAsState(
                            targetValue = slotWidth * selectedIndex,
                            animationSpec = spring(dampingRatio = 0.78f, stiffness = Spring.StiffnessMediumLow),
                            label = "decor-preview-pill",
                        )
                        // 选中水滴底色
                        Box(
                            Modifier
                                .offset(x = indicatorOffset)
                                .width(slotWidth)
                                .fillMaxHeight()
                                .clip(pillShape)
                                .background(palette.activePill.copy(alpha = palette.activePillOpacity.coerceIn(0f, 1f))),
                        )
                        Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
                            slots.forEach { (slotKey, iconKey, label) ->
                                val isSelected = slotKey == activeSlot
                                val iconTint by animateColorAsState(
                                    targetValue = if (isSelected) palette.activeIcon else palette.icon,
                                    animationSpec = tween(160),
                                    label = "decor-preview-icon-$slotKey",
                                )
                                val labelTint by animateColorAsState(
                                    targetValue = if (isSelected) palette.activeLabel else palette.label,
                                    animationSpec = tween(160),
                                    label = "decor-preview-label-$slotKey",
                                )
                                val custom = config.bar.icon(iconKey)
                                val interaction = remember { MutableInteractionSource() }
                                Column(
                                    Modifier
                                        .weight(1f)
                                        .fillMaxHeight()
                                        .clip(pillShape)
                                        .clickable(
                                            interactionSource = interaction,
                                            indication = null,
                                            onClick = { onSelectSlot(slotKey) },
                                        ),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.Center,
                                ) {
                                    val src = custom?.source(isSelected)
                                    val resolved = src?.let { if (it.startsWith("/")) BuildConfig.API_BASE_URL + it else it }
                                    var iconFailed by remember(resolved) { mutableStateOf(false) }
                                    val iconSize = if (showLabel) 20.dp else 23.dp
                                    if (resolved != null && !iconFailed && custom != null) {
                                        AsyncImage(
                                            model = resolved,
                                            contentDescription = label,
                                            imageLoader = LocalHeikaImageLoader.current,
                                            modifier = Modifier.size((iconSize.value * custom.scale).dp),
                                            contentScale = if (custom.fitCover) ContentScale.Crop else ContentScale.Fit,
                                            colorFilter = if (custom.tint) ColorFilter.tint(iconTint) else null,
                                            onError = { iconFailed = true },
                                        )
                                    } else {
                                        val vector = when (slotKey) {
                                            "home" -> HeikaIcons.Home
                                            "discovery" -> HeikaIcons.Discovery
                                            "messages" -> HeikaIcons.Messages
                                            else -> HeikaIcons.Profile
                                        }
                                        Icon(vector, contentDescription = label, tint = iconTint, modifier = Modifier.size(iconSize))
                                    }
                                    if (showLabel) {
                                        Spacer(Modifier.height(2.dp))
                                        Text(
                                            label,
                                            color = labelTint,
                                            fontSize = 9.sp,
                                            letterSpacing = (-0.1).sp,
                                            fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Normal,
                                            maxLines = 1,
                                            softWrap = false,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                // 右侧独立发布圆钮
                Box(
                    Modifier
                        .size(barHeight)
                        .clip(CircleShape)
                        .background(config.bar.publishBg)
                        .border(0.85.dp, palette.border.copy(alpha = (palette.borderOpacity * 0.9f).coerceIn(0f, 1f)), CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    val pubUrl = config.bar.publishIconUrl?.let { if (it.startsWith("/")) BuildConfig.API_BASE_URL + it else it }
                    var pubFailed by remember(pubUrl) { mutableStateOf(false) }
                    if (pubUrl != null && !pubFailed) {
                        AsyncImage(
                            model = pubUrl,
                            contentDescription = tr("发布", "Publish"),
                            imageLoader = LocalHeikaImageLoader.current,
                            modifier = Modifier.size(22.dp),
                            colorFilter = if (config.bar.publishTinted) ColorFilter.tint(config.bar.publishIcon) else null,
                            onError = { pubFailed = true },
                        )
                    } else {
                        Icon(
                            HeikaIcons.Add,
                            contentDescription = tr("发布", "Publish"),
                            tint = config.bar.publishIcon,
                            modifier = Modifier.size(22.dp),
                        )
                    }
                }
            }
        }
    }
}

/** 丰富折射背景：让底栏玻璃透明度、边框与折射效果在深色/浅色/图文三种场景下清晰可见。 */
@Composable
private fun DecorBarBackdrop(mode: String, modifier: Modifier = Modifier) {
    val bgBrush = when (mode) {
        "light" -> Brush.linearGradient(
            listOf(Color(0xFFF3EFE6), Color(0xFFE7ECF2), Color(0xFFF8F6F0)),
        )
        "photo" -> Brush.linearGradient(
            listOf(Color(0xFF1F3242), Color(0xFF6B5349), Color(0xFF28433A)),
        )
        else -> Brush.linearGradient(
            listOf(Color(0xFF0D1014), Color(0xFF181C22), Color(0xFF101318)),
        )
    }
    Box(modifier.background(bgBrush)) {
        Canvas(Modifier.fillMaxSize()) {
            when (mode) {
                "light" -> {
                    drawCircle(Color(0xFFC9A961).copy(alpha = 0.28f), radius = size.height * 0.9f, center = Offset(size.width * 0.18f, size.height * 0.15f))
                    drawCircle(Color(0xFF6E8BA5).copy(alpha = 0.24f), radius = size.height * 0.85f, center = Offset(size.width * 0.82f, size.height * 0.85f))
                    drawRoundRect(Color(0xFFFFFFFF).copy(alpha = 0.55f), Offset(18.dp.toPx(), size.height * 0.12f), androidx.compose.ui.geometry.Size(size.width * 0.34f, 16.dp.toPx()), androidx.compose.ui.geometry.CornerRadius(6.dp.toPx()))
                    drawRoundRect(Color(0xFF242830).copy(alpha = 0.12f), Offset(size.width * 0.54f, size.height * 0.64f), androidx.compose.ui.geometry.Size(size.width * 0.3f, 14.dp.toPx()), androidx.compose.ui.geometry.CornerRadius(6.dp.toPx()))
                }
                "photo" -> {
                    drawCircle(Color(0xFFE8B474).copy(alpha = 0.42f), radius = size.height * 0.95f, center = Offset(size.width * 0.26f, size.height * 0.2f))
                    drawCircle(Color(0xFF6EC3B2).copy(alpha = 0.32f), radius = size.height * 0.8f, center = Offset(size.width * 0.78f, size.height * 0.75f))
                    drawCircle(Color(0xFF212B4A).copy(alpha = 0.46f), radius = size.height * 0.75f, center = Offset(size.width * 0.55f, size.height * 0.1f))
                    drawLine(Color.White.copy(alpha = 0.22f), Offset(0f, size.height * 0.5f), Offset(size.width, size.height * 0.36f), strokeWidth = 1.5.dp.toPx())
                }
                else -> {
                    drawCircle(Color(0xFFC9A961).copy(alpha = 0.20f), radius = size.height * 0.85f, center = Offset(size.width * 0.20f, size.height * 0.25f))
                    drawCircle(Color(0xFF4A6B88).copy(alpha = 0.24f), radius = size.height * 0.9f, center = Offset(size.width * 0.80f, size.height * 0.82f))
                    drawRoundRect(Color.White.copy(alpha = 0.08f), Offset(20.dp.toPx(), size.height * 0.12f), androidx.compose.ui.geometry.Size(size.width * 0.32f, 14.dp.toPx()), androidx.compose.ui.geometry.CornerRadius(6.dp.toPx()))
                    drawRoundRect(Color.White.copy(alpha = 0.07f), Offset(size.width * 0.56f, size.height * 0.66f), androidx.compose.ui.geometry.Size(size.width * 0.28f, 12.dp.toPx()), androidx.compose.ui.geometry.CornerRadius(6.dp.toPx()))
                }
            }
        }
    }
}

/** 卡背实时预览：复用首页 CardBack 的完整纹理与图案绘制，并在较窄容器下等比缩放字号防止裁切。 */
@Composable
fun DecorCardBackPreview(config: DecorConfig, dark: Boolean, modifier: Modifier = Modifier) {
    val density = LocalDensity.current
    BoxWithConstraints(
        modifier
            .aspectRatio(0.78f)
            .clip(RoundedCornerShape(16.dp)),
    ) {
        val previewScale = (maxWidth.value / 196f).coerceIn(0.68f, 1f)
        val previewDensity = remember(density, previewScale) {
            Density(density = density.density, fontScale = density.fontScale * previewScale)
        }
        CompositionLocalProvider(
            LocalDecor provides config,
            LocalHeikaDark provides dark,
            LocalDensity provides previewDensity,
        ) {
            CardBack(number = 1, preview = true)
        }
    }
}

/**
 * 内容面实时预览：
 * - 自定义底图在装扮层，遮罩 `contentScrim`（0–0.6）只压暗装饰底图；
 * - 完整渲染 `palette.contentTexture`（匹配 CardBack 的全部 7 种纹理！）；
 * - 标题、摘要、标签、按钮使用实际色值，确认可读性。
 */
@Composable
fun DecorCardContentPreview(config: DecorConfig, dark: Boolean, modifier: Modifier = Modifier) {
    val palette: CardPalette = config.card.palette(dark)
    val contentUrl = palette.contentImage?.let { if (it.startsWith("/")) BuildConfig.API_BASE_URL + it else it }
    Box(
        modifier
            .aspectRatio(0.78f)
            .clip(RoundedCornerShape(16.dp))
            .background(palette.contentBg)
            .border(1.dp, palette.contentBorder, RoundedCornerShape(16.dp)),
    ) {
        // 1. 装扮层：自定义内容面底图 + 遮罩
        if (contentUrl != null) {
            AsyncImage(
                model = contentUrl,
                contentDescription = null,
                imageLoader = LocalHeikaImageLoader.current,
                modifier = Modifier.fillMaxSize(),
                contentScale = ContentScale.Crop,
            )
            Box(Modifier.fillMaxSize().background(palette.contentBg.copy(alpha = palette.contentScrim.coerceIn(0f, 0.6f))))
        }
        // 2. 装扮层：内容面纹理（与 CardBack 同源 7 种纹理）
        if (palette.contentTexture != "none") {
            Canvas(Modifier.fillMaxSize()) {
                drawDecorTexture(
                    texture = palette.contentTexture,
                    strokeColor = palette.contentBorder,
                    baseColor = palette.contentBg,
                    alphaMultiplier = 0.85f,
                )
            }
        }
        // 3. 内容层：示例标签、标题、摘要与按钮
        Column(
            Modifier.fillMaxSize().padding(14.dp),
            verticalArrangement = Arrangement.Bottom,
        ) {
            Box(
                Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(palette.chipBg)
                    .border(1.dp, palette.chipBorder, RoundedCornerShape(999.dp))
                    .padding(horizontal = 9.dp, vertical = 3.dp),
            ) {
                Text(tr("AI 知识", "AI Notes"), color = palette.bodyColor, fontSize = 9.sp, maxLines = 1, softWrap = false)
            }
            Spacer(Modifier.height(7.dp))
            Text(
                tr("把复杂的事讲清楚", "Make complex clear"),
                color = palette.titleColor,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(4.dp))
            Text(
                tr("这是一段示例摘要，用来确认翻开后的标题、正文与按钮在主题下的可读性。", "Sample body text to verify readability of title, summary, and action button."),
                color = palette.bodyColor,
                fontSize = 10.sp,
                lineHeight = 14.sp,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(9.dp))
            Box(
                Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .background(palette.actionBg)
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            ) {
                Text(tr("查看更多", "Read more"), color = palette.actionText, fontSize = 10.sp, fontWeight = FontWeight.Medium, maxLines = 1, softWrap = false)
            }
        }
        // 强调色顶线
        Box(
            Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .height(2.dp)
                .background(palette.accent),
        )
    }
}

/** 深浅色预览切换分段控件。 */
@Composable
fun DecorModeToggle(dark: Boolean, onChange: (Boolean) -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier
            .clip(RoundedCornerShape(999.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        listOf(true to tr("深色", "Dark"), false to tr("浅色", "Light")).forEach { (isDark, label) ->
            val active = dark == isDark
            Box(
                Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(if (active) MaterialTheme.colorScheme.surface else Color.Transparent)
                    .clickable { onChange(isDark) }
                    .padding(horizontal = 10.dp, vertical = 5.dp),
            ) {
                Text(
                    label,
                    color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 11.sp,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    }
}

/** 资源类型小标签。 */
@Composable
fun DecorSectionHint(text: String, modifier: Modifier = Modifier) {
    Text(text, modifier, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 15.sp)
}
