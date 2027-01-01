package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.ui.zIndex
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.graphics.Brush
import coil3.compose.AsyncImage
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.border
import coil3.request.ImageRequest
import coil3.request.allowHardware
import coil3.request.crossfade
import coil3.toBitmap
import coil3.size.Precision
import com.heika.nativeapp.feature.detail.HeikaMediaItem
import com.heika.nativeapp.feature.detail.ImagePreviewOverlay
import com.heika.nativeapp.feature.detail.MediaPreviewOverlay
import com.heika.nativeapp.ui.HeikaMarkdown
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.data.HeikaAppItem
import com.heika.nativeapp.ui.HeikaAppPreview
import com.heika.nativeapp.ui.HeikaAppleGlass
import com.heika.nativeapp.ui.HeikaGlassSurface
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaJellyExpandMenu
import androidx.compose.runtime.mutableStateMapOf
import com.heika.nativeapp.ui.HeikaLiquidGlassButton
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop
import com.heika.nativeapp.ui.HeikaSharedSourceTracker
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.heikaLikePop
import com.heika.nativeapp.ui.heikaSharedAppIcon
import com.heika.nativeapp.ui.heikaSharedAppText
import com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource

@OptIn(ExperimentalLayoutApi::class, ExperimentalSharedTransitionApi::class)
@Composable
fun AppDetailScreen(
    slug: String,
    onBack: () -> Unit,
    onOpenAppDetail: (String) -> Unit,
    onOpenDeveloperProfile: (String) -> Unit,
    onOpenPost: (String) -> Unit,
    onShareApp: (HeikaAppItem) -> Unit,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
    viewModel: AppDetailViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()
    val hazeState = remember { HazeState() }
    val glassEnabled = rememberHeikaLiquidGlassEnabled()
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current

    LaunchedEffect(slug) { viewModel.load(slug) }
    val detailListState = rememberLazyListState()
    val isDark = LocalHeikaDark.current
    val dividerColor = if (isDark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.08f)
    var guideOpen by remember { mutableStateOf(false) }
    val defaultHeroTint = if (isDark) Color(0xFF2B2416) else Color(0xFFF3EFE6)
    var heroTintTarget by remember(slug, isDark) { mutableStateOf(defaultHeroTint) }
    val heroTint by animateColorAsState(
        targetValue = heroTintTarget,
        animationSpec = tween(durationMillis = 480),
        label = "app_hero_tint",
    )
    val iconUrlForTint = state.detail?.app?.iconUrl
    val preview = remember(slug) { HeikaSharedSourceTracker.appPreview(slug) }
    val imgLoader = LocalHeikaImageLoader.current
    LaunchedEffect(iconUrlForTint, isDark) {
        if (iconUrlForTint.isNullOrBlank()) {
            heroTintTarget = defaultHeroTint
            return@LaunchedEffect
        }
        val req = ImageRequest.Builder(context)
            .data(iconUrlForTint)
            .size(32, 32)
            .allowHardware(false)
            .build()
        val result = runCatching { imgLoader.execute(req) }.getOrNull()
        val bmp = runCatching { result?.image?.toBitmap() }.getOrNull()
        if (bmp != null && bmp.width > 0 && bmp.height > 0) {
            var rSum = 0L; var gSum = 0L; var bSum = 0L; var count = 0L
            for (y in 0 until bmp.height step 2) {
                for (x in 0 until bmp.width step 2) {
                    val px = bmp.getPixel(x, y)
                    val a = (px ushr 24) and 0xFF
                    if (a < 180) continue
                    val r = (px ushr 16) and 0xFF
                    val g = (px ushr 8) and 0xFF
                    val b = px and 0xFF
                    val maxC = maxOf(r, g, b)
                    val minC = minOf(r, g, b)
                    // 跳过近纯白 / 近纯黑像素，取真正有彩度的主色
                    if (maxC - minC < 18 && maxC > 220) continue
                    if (maxC < 24) continue
                    rSum += r; gSum += g; bSum += b; count++
                }
            }
            if (count > 0L) {
                val avgR = (rSum / count).toInt().coerceIn(0, 255)
                val avgG = (gSum / count).toInt().coerceIn(0, 255)
                val avgB = (bSum / count).toInt().coerceIn(0, 255)
                val hsv = FloatArray(3)
                android.graphics.Color.RGBToHSV(avgR, avgG, avgB, hsv)
                if (hsv[1] > 0.08f) {
                    // 拉高饱和度，保留主色鲜活度，同时控制亮度确保文字清晰可读
                    hsv[1] = (hsv[1] * 1.48f).coerceIn(0.48f, 0.94f)
                    hsv[2] = if (isDark) hsv[2].coerceIn(0.44f, 0.72f) else hsv[2].coerceIn(0.86f, 0.98f)
                } else {
                    hsv[2] = if (isDark) 0.26f else 0.92f
                }
                heroTintTarget = Color(android.graphics.Color.HSVToColor(hsv))
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(p.bg),
    ) {
        // 顶部图标氛围光按密度换算：下滑约 165dp 即彻底褪回纯黑底色，绝不残留到评价区
        val heroFadeDistancePx = with(androidx.compose.ui.platform.LocalDensity.current) { 165.dp.toPx() }
        val heroScrollFade = if (detailListState.firstVisibleItemIndex > 0) 0f
        else (1f - detailListState.firstVisibleItemScrollOffset / heroFadeDistancePx).coerceIn(0f, 1f)
        val heroShiftPx = if (detailListState.firstVisibleItemIndex > 0) heroFadeDistancePx
        else detailListState.firstVisibleItemScrollOffset.toFloat().coerceAtMost(heroFadeDistancePx)
        val heroFadeAlpha = heroScrollFade * heroScrollFade
        if (heroFadeAlpha > 0.004f) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(380.dp)
                    .graphicsLayer {
                        alpha = heroFadeAlpha
                        translationY = -heroShiftPx * 0.75f
                    }
                    .background(
                        Brush.verticalGradient(
                            colorStops = arrayOf(
                                0.0f to heroTint.copy(alpha = if (isDark) 0.68f else 0.44f),
                                0.42f to heroTint.copy(alpha = if (isDark) 0.30f else 0.16f),
                                0.72f to heroTint.copy(alpha = if (isDark) 0.08f else 0.04f),
                                1.0f to Color.Transparent,
                            ),
                        ),
                    ),
            )
        }
        Box(
            modifier = Modifier
                .fillMaxSize()
                .hazeSource(hazeState),
        ) {
            when {
                state.detail == null && preview != null -> Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .statusBarsPadding()
                        .padding(
                            top = rememberAppsTopContentPadding(78.dp),
                            start = 16.dp,
                            end = 16.dp,
                            bottom = rememberAppsBottomContentPadding(96.dp),
                        ),
                    verticalArrangement = Arrangement.spacedBy(18.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.Top,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(68.dp)
                                .heikaSharedAppIcon(
                                    sharedTransitionScope = sharedTransitionScope,
                                    animatedVisibilityScope = animatedVisibilityScope,
                                    slug = preview.slug,
                                    isDetail = true,
                                    enabled = sharedElementsEnabled,
                                    sourceCornerRadius = 10.dp,
                                    targetCornerRadius = 16.dp,
                                )
                                .clip(RoundedCornerShape(16.dp))
                                .border(0.6.dp, if (isDark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.08f), RoundedCornerShape(16.dp)),
                        ) {
                            AppSquircleIcon(preview.iconUrl, preview.name, size = 68.dp, cornerRadius = 16.dp)
                        }
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                preview.name,
                                modifier = Modifier.heikaSharedAppText(
                                    sharedTransitionScope = sharedTransitionScope,
                                    animatedVisibilityScope = animatedVisibilityScope,
                                    slug = preview.slug,
                                    part = "title",
                                    isDetail = true,
                                    enabled = sharedElementsEnabled,
                                ),
                                color = p.ink,
                                fontSize = 18.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                preview.tagline,
                                modifier = Modifier.heikaSharedAppText(
                                    sharedTransitionScope = sharedTransitionScope,
                                    animatedVisibilityScope = animatedVisibilityScope,
                                    slug = preview.slug,
                                    part = "tagline",
                                    isDetail = true,
                                    enabled = sharedElementsEnabled,
                                ),
                                color = p.ink2,
                                fontSize = 13.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(preview.developerName, color = p.ink2, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1)
                                if (preview.openSource) AppTier3Badge(HeikaLocale.t("开源"))
                            }
                        }
                    }
                    if (state.loading) {
                        Row(
                            Modifier.fillMaxWidth().padding(top = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            CircularProgressIndicator(color = p.gold, modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                            Text(HeikaLocale.t("正在加载应用详情…"), color = p.ink3, fontSize = 12.sp)
                        }
                    } else if (state.error != null) {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text(state.error ?: HeikaLocale.t("加载失败"), color = p.ink3, fontSize = 12.5.sp)
                            Box(
                                Modifier.height(36.dp).clip(RoundedCornerShape(999.dp)).background(p.surface2).clickable { viewModel.load(slug) }.padding(horizontal = 16.dp),
                                contentAlignment = Alignment.Center,
                            ) { Text(HeikaLocale.t("重试"), color = p.ink, fontSize = 12.5.sp) }
                        }
                    }
                }
                state.loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Box(
                            Modifier.size(72.dp).clip(RoundedCornerShape(20.dp)).background(p.surface2),
                            contentAlignment = Alignment.Center,
                        ) { CircularProgressIndicator(color = p.gold, modifier = Modifier.size(26.dp), strokeWidth = 2.5.dp) }
                        Text(HeikaLocale.t("正在加载应用详情"), color = p.ink2, fontSize = 13.sp)
                    }
                }
                state.error != null || state.detail == null -> Box(
                    Modifier.fillMaxSize().padding(horizontal = 28.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            Modifier.size(72.dp).clip(RoundedCornerShape(20.dp)).background(p.surface2),
                            contentAlignment = Alignment.Center,
                        ) { Icon(HeikaIcons.Sparkles, contentDescription = null, tint = p.ink3, modifier = Modifier.size(30.dp)) }
                        Text(HeikaLocale.t("该应用暂无详情页"), color = p.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                        Text(HeikaLocale.t("应用可能已下架、正在审核，或链接已失效。\n你可以返回应用中心查看其他应用。"), color = p.ink3, fontSize = 12.5.sp, textAlign = TextAlign.Center, lineHeight = 19.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                Modifier.height(40.dp).clip(RoundedCornerShape(999.dp)).background(p.gold).clickable(onClick = onBack).padding(horizontal = 18.dp),
                                contentAlignment = Alignment.Center,
                            ) { Text(HeikaLocale.t("返回应用中心"), color = p.primaryInk, fontSize = 13.sp, fontWeight = FontWeight.Bold) }
                            HeikaLiquidGlassButton(
                                onClick = { viewModel.load(slug) },
                                hazeState = hazeState,
                                modifier = Modifier.height(40.dp),
                            ) { Text(HeikaLocale.t("重试"), color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.Medium) }
                        }
                    }
                }
                else -> {
                    val detail = state.detail!!
                    val app = detail.app
                    val videoUrlClean = app.videoUrl?.trim()?.takeIf { it.startsWith("http://", true) || it.startsWith("https://", true) }
                    val galleryMedia = remember(app.coverUrl, app.screenshots) {
                        buildList {
                            if (!app.coverUrl.isNullOrBlank()) add(app.coverUrl)
                            app.screenshots.forEach { if (it.isNotBlank() && !contains(it)) add(it) }
                        }
                    }
                    val totalGalleryCount = galleryMedia.size + if (videoUrlClean != null) 1 else 0
                    LazyColumn(
                        state = detailListState,
                        modifier = Modifier.fillMaxSize().statusBarsPadding(),
                        contentPadding = PaddingValues(
                            top = rememberAppsTopContentPadding(78.dp),
                            bottom = rememberAppsBottomContentPadding(96.dp),
                        ),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        // 1. 封面与主信息卡（1:1 对标网页端详情页 Hero + 3 快捷操作钮）
                        item {
                            val latestVerName = app.versions.firstOrNull { it.latest }?.name
                                ?: app.versions.firstOrNull()?.name
                                ?: "1.0.0"
                            val appUrl = "https://heika.cloud/apps/${app.slug}"
                            val primaryChannelUrl = app.channels.firstOrNull { !it.url.isNullOrBlank() }?.url ?: appUrl
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.Top,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(68.dp)
                                            .heikaSharedAppIcon(
                                                sharedTransitionScope = sharedTransitionScope,
                                                animatedVisibilityScope = animatedVisibilityScope,
                                                slug = app.slug,
                                                isDetail = true,
                                                enabled = sharedElementsEnabled,
                                                sourceCornerRadius = 10.dp,
                                                targetCornerRadius = 16.dp,
                                            )
                                            .clip(RoundedCornerShape(16.dp))
                                            .border(0.6.dp, if (isDark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.08f), RoundedCornerShape(16.dp)),
                                    ) {
                                        AppSquircleIcon(app.iconUrl, app.name, size = 68.dp, cornerRadius = 16.dp)
                                    }
                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Text(
                                                app.name,
                                                modifier = Modifier
                                                    .weight(1f, fill = false)
                                                    .heikaSharedAppText(
                                                        sharedTransitionScope = sharedTransitionScope,
                                                        animatedVisibilityScope = animatedVisibilityScope,
                                                        slug = app.slug,
                                                        part = "title",
                                                        isDetail = true,
                                                        enabled = sharedElementsEnabled,
                                                    ),
                                                color = p.ink,
                                                fontSize = 18.sp,
                                                fontWeight = FontWeight.Bold,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            when (app.sourceType.lowercase()) {
                                                "repost" -> AppTier3Badge(HeikaLocale.t("搬运"))
                                                "fork" -> AppTier3Badge(HeikaLocale.t("二开"))
                                            }
                                            if (app.developer?.verified == true) {
                                                AppTier3Badge(HeikaLocale.t("官方认证"), accent = p.gold)
                                            }
                                        }
                                        Text(
                                            app.tagline,
                                            modifier = Modifier.heikaSharedAppText(
                                                sharedTransitionScope = sharedTransitionScope,
                                                animatedVisibilityScope = animatedVisibilityScope,
                                                slug = app.slug,
                                                part = "tagline",
                                                isDetail = true,
                                                enabled = sharedElementsEnabled,
                                            ),
                                            color = p.ink2,
                                            fontSize = 13.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Text(
                                                text = app.developer?.name ?: HeikaLocale.t("独立开发者"),
                                                color = p.ink2,
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.Medium,
                                                maxLines = 1,
                                                modifier = Modifier.clickable(enabled = !app.developer?.slug.isNullOrBlank()) {
                                                    app.developer?.slug?.let(onOpenDeveloperProfile)
                                                },
                                            )
                                            if (app.openSource) AppTier3Badge(HeikaLocale.t("开源"))
                                            if (app.channels.any { it.type == "web_app" }) AppTier3Badge(HeikaLocale.t("Web 即用"))
                                        }
                                    }
                                }
                            }
                        }

                        // 2. 数据指标条（56dp，四栏等分 + 极细竖线）
                        item {
                            val latestVerName = app.versions.firstOrNull { it.latest }?.name ?: app.versions.firstOrNull()?.name ?: "1.0.0"
                            val formLabel = when {
                                app.channels.any { it.type == "web_app" } && app.channels.any { it.type != "web_app" } -> "Web / APK"
                                app.channels.any { it.type == "web_app" } -> "Web"
                                app.channels.isNotEmpty() -> "APK"
                                else -> "—"
                            }
                            val licenseLabel = (app.license?.takeIf { it.isNotBlank() } ?: if (app.openSource) "开源" else "标准") + " / v" + latestVerName
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp)
                                    .height(52.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                val metrics = listOf(
                                    (if (app.ratingCount > 0) String.format("%.1f", app.rating) else "—") to HeikaLocale.t("评分"),
                                    (if (app.acquisitions > 0) app.acquisitions.toString() else "0") to HeikaLocale.t("获取量"),
                                    formLabel to HeikaLocale.t("形态"),
                                    licenseLabel to HeikaLocale.t("协议与版本"),
                                )
                                metrics.forEachIndexed { idx, (value, label) ->
                                    Row(Modifier.weight(1f).height(56.dp), verticalAlignment = Alignment.CenterVertically) {
                                        if (idx > 0) Box(Modifier.width(0.5.dp).height(16.dp).background(p.line))
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                            verticalArrangement = Arrangement.Center,
                                        ) {
                                            Text(value, color = p.ink, fontSize = if (idx == 3) 11.sp else 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text(label, color = p.ink3, fontSize = 10.sp, maxLines = 1)
                                        }
                                    }
                                }
                            }
                            HorizontalDivider(color = dividerColor, thickness = 0.7.dp, modifier = Modifier.padding(horizontal = 16.dp))
                        }

                        // 2. 演示视频 + 截图画廊
                        if (totalGalleryCount > 0) {
                            item {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    val shotState = rememberLazyListState()
                                    val shotCount = totalGalleryCount
                                    val currentShot = (shotState.firstVisibleItemIndex + 1).coerceAtMost(shotCount)
                                    Row(
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Text(if (videoUrlClean != null) HeikaLocale.t("预览与截图") else HeikaLocale.t("应用截图"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                        Text(HeikaLocale.t("$currentShot / $shotCount · 左右滑动"), color = p.ink3, fontSize = 10.5.sp)
                                    }
                                    val shotRatios = remember(app.slug) { mutableStateMapOf<String, Float>() }
                                    val activeGalleryRowIdx by remember(shotState) {
                                        derivedStateOf {
                                            val visible = shotState.layoutInfo.visibleItemsInfo
                                            if (visible.isEmpty()) {
                                                shotState.firstVisibleItemIndex
                                            } else {
                                                val center = (shotState.layoutInfo.viewportStartOffset + shotState.layoutInfo.viewportEndOffset) / 2
                                                visible.minByOrNull { item ->
                                                    kotlin.math.abs((item.offset + item.size / 2) - center)
                                                }?.index ?: shotState.firstVisibleItemIndex
                                            }
                                        }
                                    }
                                    val videoOffset = if (videoUrlClean != null) 1 else 0
                                    LazyRow(
                                        state = shotState,
                                        contentPadding = PaddingValues(horizontal = 16.dp),
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        if (videoUrlClean != null) {
                                            item(key = "video_0") {
                                                val posterUrl = app.coverUrl ?: galleryMedia.firstOrNull()
                                                Box(
                                                    modifier = Modifier
                                                        .size(width = 316.dp, height = 198.dp)
                                                        .clip(RoundedCornerShape(12.dp))
                                                        .background(Color(0xEB0E1015))
                                                        .clickable {
                                                            viewModel.setPreviewImageUrl(videoUrlClean)
                                                        },
                                                ) {
                                                    if (!posterUrl.isNullOrBlank()) {
                                                        val posterReq = remember(posterUrl, context) {
                                                            ImageRequest.Builder(context)
                                                                .data(posterUrl)
                                                                .size(960, 960)
                                                                .precision(Precision.INEXACT)
                                                                .crossfade(220)
                                                                .build()
                                                        }
                                                        AsyncImage(
                                                            model = posterReq,
                                                            imageLoader = LocalHeikaImageLoader.current,
                                                            contentDescription = HeikaLocale.t("演示视频封面"),
                                                            contentScale = ContentScale.Crop,
                                                            modifier = Modifier.fillMaxSize(),
                                                        )
                                                    }
                                                    Box(
                                                        modifier = Modifier.fillMaxSize().background(Color(0x44000000)),
                                                        contentAlignment = Alignment.Center,
                                                    ) {
                                                        Box(
                                                            modifier = Modifier
                                                                .size(48.dp)
                                                                .clip(CircleShape)
                                                                .background(Color(0xB30C0E12))
                                                                .border(0.5.dp, Color(0x44FFFFFF), CircleShape),
                                                            contentAlignment = Alignment.Center,
                                                        ) {
                                                            Icon(
                                                                imageVector = HeikaIcons.Play,
                                                                contentDescription = HeikaLocale.t("播放演示视频"),
                                                                tint = Color.White,
                                                                modifier = Modifier.size(22.dp),
                                                            )
                                                        }
                                                    }
                                                    Text(
                                                        HeikaLocale.t("演示"),
                                                        color = Color.White,
                                                        fontSize = 10.sp,
                                                        modifier = Modifier.align(Alignment.TopStart).padding(8.dp)
                                                            .clip(RoundedCornerShape(999.dp)).background(Color(0x99000000))
                                                            .padding(horizontal = 8.dp, vertical = 3.dp),
                                                    )
                                                    Text(
                                                        "1/$shotCount",
                                                        color = Color.White,
                                                        fontSize = 10.sp,
                                                        modifier = Modifier.align(Alignment.BottomEnd).padding(8.dp)
                                                            .clip(RoundedCornerShape(999.dp)).background(Color(0x88000000))
                                                            .padding(horizontal = 8.dp, vertical = 3.dp),
                                                    )
                                                }
                                            }
                                        }
                                        itemsIndexed(
                                            items = galleryMedia,
                                            key = { index, imgUrl -> "${index}_$imgUrl" },
                                        ) { index, imgUrl ->
                                            val isAnimShot = remember(imgUrl) { isAppVideoUrl(imgUrl) }
                                            val rowIndex = index + videoOffset
                                            val isAnimActive = isAnimShot && activeGalleryRowIdx == rowIndex && state.previewImageUrl == null
                                            // 自适应截图比例（同步网页端 2.90.14）：按真实解码宽高比动态呈现竖屏 / 方形 / 横屏，不再写死横屏
                                            val ratioKey = imgUrl ?: ""
                                            val ratio = shotRatios[ratioKey]
                                            val (boxW, boxH) = when {
                                                ratio == null -> 252.dp to 220.dp
                                                ratio < 0.85f -> (256f * ratio).coerceIn(136f, 218f).dp to 256.dp
                                                ratio <= 1.18f -> 228.dp to 228.dp
                                                else -> 316.dp to (316f / ratio).coerceIn(176f, 240f).dp
                                            }
                                            Box(
                                                modifier = Modifier
                                                    .size(width = boxW, height = boxH)
                                                    .clip(RoundedCornerShape(12.dp))
                                                    .background(Color(0xEB0E1015))
                                                    .clickable { viewModel.setPreviewImageUrl(imgUrl) },
                                            ) {
                                                if (isAnimShot && !imgUrl.isNullOrBlank()) {
                                                    AnimatedScreenshotPlayer(
                                                        url = imgUrl,
                                                        isActive = isAnimActive,
                                                        onAspectRatio = { r -> shotRatios[ratioKey] = r },
                                                        modifier = Modifier.fillMaxSize(),
                                                    )
                                                    Row(
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                                        modifier = Modifier
                                                            .align(Alignment.TopStart)
                                                            .padding(8.dp)
                                                            .clip(RoundedCornerShape(999.dp))
                                                            .background(Color(0xA6000000))
                                                            .padding(horizontal = 8.dp, vertical = 3.dp),
                                                    ) {
                                                        Box(
                                                            modifier = Modifier
                                                                .size(5.dp)
                                                                .clip(CircleShape)
                                                                .background(p.gold),
                                                        )
                                                        Text(HeikaLocale.t("动图"), color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                                                    }
                                                } else {
                                                    val shotReq = remember(imgUrl, context) {
                                                        ImageRequest.Builder(context)
                                                            .data(imgUrl)
                                                            .size(960, 960)
                                                            .precision(Precision.INEXACT)
                                                            .crossfade(220)
                                                            .build()
                                                    }
                                                    AsyncImage(
                                                        model = shotReq,
                                                        imageLoader = LocalHeikaImageLoader.current,
                                                        contentDescription = HeikaLocale.t("应用截图 ${index + 1}"),
                                                        contentScale = ContentScale.Fit,
                                                        onSuccess = { res ->
                                                            val s = res.painter.intrinsicSize
                                                            if (s.width.isFinite() && s.height.isFinite() && s.width > 0f && s.height > 0f) {
                                                                shotRatios[ratioKey] = (s.width / s.height).coerceIn(0.45f, 2.2f)
                                                            }
                                                        },
                                                        modifier = Modifier.fillMaxSize(),
                                                    )
                                                }
                                                Text(
                                                    "${index + 1 + videoOffset}/$shotCount",
                                                    color = Color.White,
                                                    fontSize = 10.sp,
                                                    modifier = Modifier.align(Alignment.BottomEnd).padding(8.dp)
                                                        .clip(RoundedCornerShape(999.dp)).background(Color(0x88000000))
                                                        .padding(horizontal = 8.dp, vertical = 3.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 3. 应用介绍整合卡（同步网页端 2.90.14：默认完整展开，支持手动收起）
                        item {
                            var introExpanded by remember(app.slug) { mutableStateOf(true) }
                            val descText = app.description.ifBlank { app.tagline }
                            val canExpandIntro = descText.length > 110 || app.features.isNotEmpty()
                            Surface(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(top = 12.dp),
                                shape = RoundedCornerShape(14.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line),
                            ) {
                                Column(modifier = Modifier.animateContentSize().padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Text(HeikaLocale.t("应用介绍"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                    Box(
                                        modifier = if (!introExpanded && canExpandIntro) {
                                            Modifier
                                                .fillMaxWidth()
                                                .heightIn(max = 112.dp)
                                                .clip(RoundedCornerShape(6.dp))
                                        } else {
                                            Modifier.fillMaxWidth()
                                        },
                                    ) {
                                        HeikaMarkdown(
                                            source = descText,
                                            modifier = Modifier.fillMaxWidth(),
                                        )
                                        if (!introExpanded && canExpandIntro) {
                                            Box(
                                                modifier = Modifier
                                                    .align(Alignment.BottomCenter)
                                                    .fillMaxWidth()
                                                    .height(32.dp)
                                                    .background(
                                                        Brush.verticalGradient(
                                                            colors = listOf(Color.Transparent, p.surface.copy(alpha = 0.94f)),
                                                        ),
                                                    ),
                                            )
                                        }
                                    }
                                    if (introExpanded && app.features.isNotEmpty()) {
                                        HorizontalDivider(color = dividerColor, thickness = 0.5.dp)
                                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                            app.features.forEach { feat ->
                                                Row(
                                                    verticalAlignment = Alignment.Top,
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                ) {
                                                    Text("·", color = p.ink3, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                                    Text(feat, color = p.ink2, fontSize = 12.5.sp, lineHeight = 18.sp)
                                                }
                                            }
                                        }
                                    }
                                    if (canExpandIntro) {
                                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                                            Text(
                                                text = if (introExpanded) HeikaLocale.t("收起") else "更多",
                                                color = p.gold,
                                                fontSize = 12.5.sp,
                                                fontWeight = FontWeight.Medium,
                                                modifier = Modifier.clickable { introExpanded = !introExpanded }.padding(vertical = 2.dp),
                                            )
                                        }
                                    }
                                    if (app.openSource || !app.license.isNullOrBlank() || app.privacySummary.isNotBlank() || app.permissions.isNotEmpty()) {
                                        HorizontalDivider(color = dividerColor, thickness = 0.5.dp)
                                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                            if (app.openSource || !app.license.isNullOrBlank()) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                ) {
                                                    Text(HeikaLocale.t("授权协议"), color = p.ink3, fontSize = 12.sp)
                                                    Text(
                                                        if (app.openSource) (app.license?.let { "开源 · $it" } ?: HeikaLocale.t("开源项目")) else app.license.orEmpty(),
                                                        color = p.ink2,
                                                        fontSize = 12.sp,
                                                        fontWeight = FontWeight.Medium,
                                                    )
                                                }
                                            }
                                            if (app.privacySummary.isNotBlank()) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.Top,
                                                ) {
                                                    Text(HeikaLocale.t("隐私与权限"), color = p.ink3, fontSize = 12.sp)
                                                    Spacer(Modifier.width(12.dp))
                                                    Text(
                                                        app.privacySummary,
                                                        color = p.ink2,
                                                        fontSize = 12.sp,
                                                        fontWeight = FontWeight.Medium,
                                                        textAlign = TextAlign.End,
                                                    )
                                                }
                                            }
                                            if (app.permissions.isNotEmpty()) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.Top,
                                                ) {
                                                    Text(HeikaLocale.t("所需权限"), color = p.ink3, fontSize = 12.sp)
                                                    Spacer(Modifier.width(12.dp))
                                                    Text(
                                                        app.permissions.joinToString("、"),
                                                        color = p.ink2,
                                                        fontSize = 12.sp,
                                                        fontWeight = FontWeight.Medium,
                                                        textAlign = TextAlign.End,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 3.4 搬运应用承诺卡（1:1 严格对齐网页端 RepostPledgeCard）
                        if (app.sourceType.equals("repost", ignoreCase = true) ||
                            (app.sourceType.equals("fork", ignoreCase = true) && (!app.originalAuthor.isNullOrBlank() || !app.originalUrl.isNullOrBlank()))
                        ) {
                            item {
                                val isRepost = app.sourceType.equals("repost", ignoreCase = true)
                                val pledgeItems = listOf(
                                    HeikaLocale.t("完全免费，不设任何隐形收费或付费门槛"),
                                    HeikaLocale.t("保证提供官方原始直链，来源真实可查"),
                                    "不对安装包/源码进行二次修改或植入内容",
                                    "严禁任何形式的转卖与倒卖",
                                )
                                val originalUrlStr = app.originalUrl?.trim().orEmpty()
                                val validSourceUrl = originalUrlStr.startsWith("http://", ignoreCase = true) ||
                                    originalUrlStr.startsWith("https://", ignoreCase = true)
                                val rawSignedAt = app.repostCommitmentAcceptedAt?.trim().takeUnless { it.isNullOrBlank() }
                                val rawCreatedAt = app.createdAt?.trim().takeUnless { it.isNullOrBlank() }
                                val usedFallback = rawSignedAt == null && rawCreatedAt != null
                                val displayDate = (rawSignedAt ?: rawCreatedAt)?.take(10)?.takeIf { it.length >= 10 }
                                val pledgeBorder = p.gold.copy(alpha = 0.36f)
                                val pledgeBg = androidx.compose.ui.graphics.lerp(p.surface, p.gold, 0.055f)
                                Surface(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    shape = RoundedCornerShape(10.dp),
                                    color = pledgeBg,
                                    border = BorderStroke(1.dp, pledgeBorder),
                                ) {
                                    Column(
                                        modifier = Modifier.padding(horizontal = 13.dp, vertical = 12.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                                            ) {
                                                Icon(
                                                    HeikaIcons.Shield,
                                                    contentDescription = null,
                                                    tint = p.gold,
                                                    modifier = Modifier.size(14.dp),
                                                )
                                                Text(
                                                    if (isRepost) HeikaLocale.t("黑卡搬运应用承诺") else "二开源头说明",
                                                    color = p.ink,
                                                    fontSize = 12.5.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                )
                                            }
                                            if (!app.originalAuthor.isNullOrBlank()) {
                                                Row(
                                                    modifier = Modifier
                                                        .then(
                                                            if (validSourceUrl) {
                                                                Modifier.clickable {
                                                                    if (!com.heika.nativeapp.ui.InAppBrowserBus.open(originalUrlStr, HeikaLocale.t("原始出处"))) {
                                                                        runCatching {
                                                                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(originalUrlStr)))
                                                                        }
                                                                    }
                                                                }
                                                            } else Modifier,
                                                        ),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                                ) {
                                                    Text(
                                                        HeikaLocale.t("原作者：${app.originalAuthor}"),
                                                        color = p.ink3,
                                                        fontSize = 11.sp,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    if (validSourceUrl) {
                                                        Icon(
                                                            HeikaIcons.OpenExternal,
                                                            contentDescription = HeikaLocale.t("打开官方源链接"),
                                                            tint = p.gold,
                                                            modifier = Modifier.size(11.dp),
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                        if (isRepost) {
                                            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                                pledgeItems.forEachIndexed { idx, line ->
                                                    Row(
                                                        modifier = Modifier.fillMaxWidth(),
                                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                                    ) {
                                                        Text(
                                                            "${idx + 1}.",
                                                            color = p.ink2,
                                                            fontSize = 12.sp,
                                                            lineHeight = 17.5.sp,
                                                        )
                                                        Text(
                                                            line,
                                                            color = p.ink2,
                                                            fontSize = 12.sp,
                                                            lineHeight = 17.5.sp,
                                                            modifier = Modifier.weight(1f),
                                                        )
                                                    }
                                                }
                                            }
                                        } else if (validSourceUrl) {
                                            Text(
                                                HeikaLocale.t("原始出处：$originalUrlStr"),
                                                color = p.gold,
                                                fontSize = 11.5.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.clickable {
                                                    if (!com.heika.nativeapp.ui.InAppBrowserBus.open(originalUrlStr, HeikaLocale.t("原始出处"))) {
                                                        runCatching {
                                                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(originalUrlStr)))
                                                        }
                                                    }
                                                },
                                            )
                                        }
                                        if (isRepost && displayDate != null) {
                                            HorizontalDivider(
                                                color = p.gold.copy(alpha = 0.22f),
                                                thickness = 0.6.dp,
                                            )
                                            Text(
                                                HeikaLocale.t("承诺签署日期：$displayDate${if (usedFallback) "（收录时间）" else ""}"),
                                                color = p.ink3,
                                                fontSize = 11.sp,
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // 3.5 获取渠道直出卡（1:1 对标网页端）
                        if (app.channels.isNotEmpty()) {
                            item {
                                Surface(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    shape = RoundedCornerShape(14.dp),
                                    color = p.surface,
                                    border = BorderStroke(0.5.dp, p.line),
                                ) {
                                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Text(HeikaLocale.t("获取渠道"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                            ) {
                                                Text(HeikaLocale.t("${app.channels.size} 个"), color = p.ink3, fontSize = 12.sp)
                                                Text(
                                                    text = HeikaLocale.t("说明"),
                                                    color = p.ink3,
                                                    fontSize = 12.sp,
                                                    modifier = Modifier.clickable { guideOpen = true },
                                                )
                                            }
                                        }
                                        app.channels.forEach { ch ->
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = p.surface2,
                                                border = BorderStroke(0.6.dp, p.line),
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clickable(enabled = !state.acquiring && ch.available) {
                                                        viewModel.acquireChannel(ch.id) { res ->
                                                            if (res.url.isNotBlank()) {
                                                                val isDownloadFile = ch.type == "heika_hosted" || res.url.contains(Regex("\\.(apk|zip|gz|exe|dmg|msi|deb|appimage)(\\?|$)", RegexOption.IGNORE_CASE))
                                                                if (isDownloadFile || !com.heika.nativeapp.ui.InAppBrowserBus.open(res.url, ch.label)) {
                                                                    runCatching {
                                                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(res.url)))
                                                                    }.onFailure {
                                                                        HeikaNoticeBus.show(HeikaLocale.t("已生成链接，请检查默认浏览器"))
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    },
                                            ) {
                                                Row(
                                                    modifier = Modifier.padding(12.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                ) {
                                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                        val abiMatch = com.heika.nativeapp.ui.HeikaSmartAdvisor.isChannelMatchingDevice("${ch.label} ${ch.type}")
                                                        Row(
                                                            verticalAlignment = Alignment.CenterVertically,
                                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                        ) {
                                                            Text(ch.label.ifBlank { ch.type }, color = p.ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f, fill = false), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                            if (abiMatch) {
                                                                Surface(
                                                                    shape = RoundedCornerShape(999.dp),
                                                                    color = p.jade.copy(alpha = 0.16f),
                                                                    border = BorderStroke(0.5.dp, p.jade.copy(alpha = 0.45f)),
                                                                ) {
                                                                    Text(
                                                                        HeikaLocale.t("本机架构推荐"),
                                                                        color = p.jade,
                                                                        fontSize = 10.sp,
                                                                        fontWeight = FontWeight.SemiBold,
                                                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                                                                    )
                                                                }
                                                            }
                                                        }
                                                        Text(
                                                            buildList {
                                                                add(channelSubtitle(ch.type))
                                                                if (ch.sizeBytes > 0) add(formatAppSize(ch.sizeBytes))
                                                                if (ch.platforms.isNotEmpty()) add(ch.platforms.joinToString(" / "))
                                                            }.joinToString(" · "),
                                                            color = p.ink3,
                                                            fontSize = 11.5.sp,
                                                        )
                                                    }
                                                    Surface(
                                                        shape = RoundedCornerShape(999.dp),
                                                        color = p.surface3,
                                                        border = BorderStroke(0.6.dp, p.lineStrong),
                                                    ) {
                                                        Text(
                                                            text = if (ch.available) "打开" else "不可用",
                                                            color = if (ch.available) p.ink else p.ink3,
                                                            fontSize = 12.sp,
                                                            fontWeight = FontWeight.Medium,
                                                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 4. 版本历史
                        if (app.versions.isNotEmpty()) {
                            item {
                                Surface(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    shape = RoundedCornerShape(14.dp),
                                    color = p.surface,
                                    border = BorderStroke(0.5.dp, p.line),
                                ) {
                                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text(HeikaLocale.t("版本记录"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                        app.versions.take(5).forEachIndexed { idx, ver ->
                                            if (idx > 0) HorizontalDivider(color = dividerColor, thickness = 0.7.dp)
                                            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                    Text("v${ver.name}", color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                                    if (ver.latest) AppTier3Badge(HeikaLocale.t("最新"), accent = p.jade)
                                                    if (ver.status == "recalled") AppTier3Badge(HeikaLocale.t("已撤回"), accent = p.danger)
                                                    Spacer(Modifier.weight(1f))
                                                    if (ver.createdAt.isNotBlank()) {
                                                        Text(ver.createdAt.take(10), color = p.ink3, fontSize = 10.sp)
                                                    }
                                                }
                                                val meta = buildList {
                                                    if (ver.minOs.isNotBlank() && ver.minOs != "null") add(HeikaLocale.t("最低系统 ${ver.minOs}"))
                                                    if (ver.architectures.isNotEmpty()) add(ver.architectures.joinToString(" / "))
                                                    if (ver.code > 0) add(HeikaLocale.t("构建 ${ver.code}"))
                                                }
                                                if (meta.isNotEmpty()) Text(meta.joinToString(" · "), color = p.ink3, fontSize = 10.5.sp)
                                                if (ver.changelog.isNotBlank()) {
                                                    val isLongLog = remember(ver.changelog) {
                                                        ver.changelog.length > 160 || ver.changelog.count { it == '\n' } >= 5
                                                    }
                                                    var logExpanded by remember(ver.id, ver.name) { mutableStateOf(false) }
                                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                                        Box(
                                                            modifier = if (isLongLog && !logExpanded) {
                                                                Modifier
                                                                    .fillMaxWidth()
                                                                    .heightIn(max = 168.dp)
                                                                    .clip(RoundedCornerShape(6.dp))
                                                            } else {
                                                                Modifier.fillMaxWidth()
                                                            },
                                                        ) {
                                                            HeikaMarkdown(source = ver.changelog, modifier = Modifier.fillMaxWidth())
                                                            if (isLongLog && !logExpanded) {
                                                                Box(
                                                                    modifier = Modifier
                                                                        .align(Alignment.BottomCenter)
                                                                        .fillMaxWidth()
                                                                        .height(48.dp)
                                                                        .background(
                                                                            Brush.verticalGradient(
                                                                                listOf(Color.Transparent, p.surface),
                                                                            ),
                                                                        ),
                                                                )
                                                            }
                                                        }
                                                        if (isLongLog) {
                                                            Text(
                                                                text = if (logExpanded) "收起更新日志" else "展开完整日志",
                                                                color = p.gold,
                                                                fontSize = 11.5.sp,
                                                                fontWeight = FontWeight.Medium,
                                                                modifier = Modifier
                                                                    .clip(RoundedCornerShape(6.dp))
                                                                    .clickable { logExpanded = !logExpanded }
                                                                    .padding(horizontal = 4.dp, vertical = 2.dp),
                                                            )
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 5. 评分与评价
                        item {
                            AppReviewsSection(
                                detail = detail,
                                state = state,
                                viewModel = viewModel,
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).padding(top = 12.dp),
                            )
                        }

                        // 6. 关联社区内容
                        item {
                            var linkedFilter by remember { mutableStateOf("all") }
                            val filteredPosts = remember(detail.linkedPosts, linkedFilter) {
                                if (linkedFilter == "all") detail.linkedPosts
                                else detail.linkedPosts.filter { classifyLinkedPostKind(it.title) == linkedFilter }
                            }
                            Surface(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                shape = RoundedCornerShape(14.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line),
                            ) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(HeikaLocale.t("相关社区评测与教程"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                    if (detail.linkedPosts.isNotEmpty()) {
                                        if (detail.linkedPosts.size >= 2) {
                                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            listOf("all" to HeikaLocale.t("全部"), "review" to HeikaLocale.t("评测"), "tutorial" to HeikaLocale.t("教程")).forEach { (key, label) ->
                                                val active = linkedFilter == key
                                                Surface(
                                                    shape = RoundedCornerShape(999.dp),
                                                    color = if (active) p.gold.copy(alpha = 0.16f) else Color.Transparent,
                                                    border = BorderStroke(0.6.dp, if (active) p.gold else p.line),
                                                    modifier = Modifier.clickable { linkedFilter = key },
                                                ) {
                                                    Text(
                                                        text = label,
                                                        color = if (active) p.gold else p.ink2,
                                                        fontSize = 11.5.sp,
                                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                                    )
                                                }
                                            }
                                        }
                                        }
                                        if (filteredPosts.isNotEmpty()) {
                                            filteredPosts.forEachIndexed { idx, post ->
                                                if (idx > 0) HorizontalDivider(color = dividerColor, thickness = 0.7.dp)
                                                Row(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .clickable { onOpenPost(post.clientId.ifBlank { post.id }) }
                                                        .padding(vertical = 6.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                ) {
                                                    Text(post.title, color = p.ink, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                                    Icon(HeikaIcons.Forward, contentDescription = null, tint = p.ink3, modifier = Modifier.size(14.dp))
                                                }
                                            }
                                        } else {
                                            Text(HeikaLocale.t("暂无内容"), color = p.ink3, fontSize = 12.sp)
                                        }
                                    } else {
                                        Text(HeikaLocale.t("暂无关联内容"), color = p.ink3, fontSize = 12.sp, lineHeight = 17.sp)
                                    }
                                }
                            }
                        }

                        // 7. 相关应用
                        if (detail.related.isNotEmpty()) {
                            item {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(HeikaLocale.t("同类相关应用"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 16.dp))
                                    LazyRow(
                                        contentPadding = PaddingValues(horizontal = 16.dp),
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        items(detail.related, key = { it.id }) { rel ->
                                            Surface(
                                                modifier = Modifier.width(176.dp).clickable { onOpenAppDetail(rel.slug) },
                                                shape = RoundedCornerShape(10.dp),
                                                color = p.surface,
                                                border = BorderStroke(0.7.dp, p.lineStrong),
                                            ) {
                                                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                                    AppSquircleIcon(rel.iconUrl, rel.name, size = 40.dp)
                                                    Text(rel.name, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                    Text(rel.tagline, color = p.ink2, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 顶部固定渐进模糊背景（仅在内容上滑穿过顶栏时显现，停留在顶部/下拉时保持干净底色）
        val headerScrolled = detailListState.firstVisibleItemIndex > 0 || detailListState.firstVisibleItemScrollOffset > 36
        HeikaProgressiveTopBackdrop(
            hazeState = hazeState,
            visible = headerScrolled,
            baseColor = p.bg,
            height = 160.dp,
            modifier = Modifier.align(Alignment.TopCenter).zIndex(1f),
        )

        // 顶部悬浮液态玻璃操作栏（统一组件库，随液态玻璃设置联动，最高层级置顶）
        Box(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .zIndex(2f)
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(top = 6.dp),
        ) {
            val scrolled = detailListState.firstVisibleItemIndex > 0 || detailListState.firstVisibleItemScrollOffset > 160
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp)
                    .padding(horizontal = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                HeikaLiquidGlassIconButton(onClick = onBack, hazeState = hazeState, size = 38.dp, glassEnabled = glassEnabled) {
                    Icon(HeikaIcons.Back, contentDescription = HeikaLocale.t("返回"), tint = p.ink, modifier = Modifier.size(18.dp))
                }
                // 收藏移至返回按钮旁，避免与右侧操作按钮重叠
                state.detail?.app?.let {
                    HeikaLiquidGlassIconButton(onClick = { viewModel.toggleFavorite() }, hazeState = hazeState, size = 38.dp, glassEnabled = glassEnabled) {
                        Icon(
                            if (state.detail?.favorited == true) HeikaIcons.StarFilled else HeikaIcons.StarOutline,
                            contentDescription = if (state.detail?.favorited == true) HeikaLocale.t("已收藏") else HeikaLocale.t("收藏"),
                            tint = if (state.detail?.favorited == true) p.gold else p.ink,
                            modifier = Modifier.size(17.dp),
                        )
                    }
                }
                Box(
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                    contentAlignment = Alignment.Center,
                ) {
                    if (scrolled && state.detail != null) {
                        val dApp = state.detail!!.app
                        HeikaLiquidGlassBox(
                            hazeState = hazeState,
                            modifier = Modifier.height(38.dp).widthIn(max = 220.dp),
                            shape = RoundedCornerShape(999.dp),
                            tier = LiquidGlassTier.Navigation,
                            shadowElevation = 6.dp,
                            rimWidth = 0.7.dp,
                        ) {
                            Row(
                                modifier = Modifier.fillMaxHeight().padding(horizontal = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                AppSquircleIcon(dApp.iconUrl, dApp.name, size = 28.dp, cornerRadius = 8.dp)
                                Text(dApp.name, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                            }
                        }
                    }
                }
                state.detail?.app?.let { app ->
                    HeikaLiquidGlassIconButton(onClick = { onShareApp(app) }, hazeState = hazeState, size = 38.dp, glassEnabled = glassEnabled) {
                        Icon(HeikaIcons.Share, contentDescription = HeikaLocale.t("分享应用"), tint = p.ink, modifier = Modifier.size(17.dp))
                    }
                }
                HeikaLiquidGlassIconButton(
                    onClick = { viewModel.setMoreMenuOpen(!state.moreMenuOpen) },
                    hazeState = hazeState,
                    size = 38.dp,
                    glassEnabled = glassEnabled,
                ) {
                    Icon(HeikaIcons.More, contentDescription = HeikaLocale.t("更多"), tint = p.ink, modifier = Modifier.size(17.dp))
                }
            }
        }

        // 底部悬浮液态玻璃操作栏：左侧 48dp 圆形收藏（仅图标）+ 右侧填充剩余宽度的香槟金胶囊主操作
        state.detail?.let { detail ->
            val app = detail.app
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp)
                    .padding(bottom = 8.dp)
                    .fillMaxWidth()
                    .height(60.dp),
                shape = RoundedCornerShape(30.dp),
                tier = LiquidGlassTier.Navigation,
                shadowElevation = 10.dp,
                rimWidth = 0.85.dp,
            ) {
                Row(
                    modifier = Modifier.fillMaxSize().padding(horizontal = 8.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (app.channels.isNotEmpty()) {
                        AppsPressable(
                            onClick = { viewModel.toggleFavorite() },
                            modifier = Modifier
                                .size(44.dp)
                                .background(p.surface3.copy(alpha = 0.72f), CircleShape),
                            shape = CircleShape,
                            pressedScale = 0.90f,
                        ) {
                            Icon(
                                if (detail.favorited) HeikaIcons.StarFilled else HeikaIcons.StarOutline,
                                contentDescription = if (detail.favorited) HeikaLocale.t("已收藏") else HeikaLocale.t("收藏"),
                                tint = if (detail.favorited) p.gold else p.ink,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                        AppsPressable(
                            onClick = { viewModel.setAcquireSheetOpen(true) },
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .background(p.gold, RoundedCornerShape(999.dp)),
                            shape = RoundedCornerShape(999.dp),
                            pressedScale = 0.94f,
                        ) {
                            Text(
                                text = if (app.priceCoins > 0) HeikaLocale.t("${app.priceCoins} 币获取") else "获取",
                                color = p.primaryInk,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    } else {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .fillMaxHeight()
                                .clip(RoundedCornerShape(999.dp))
                                .background(p.gold),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(HeikaLocale.t("暂无可用渠道"), color = p.primaryInk, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }

        // 同窗口二级三点菜单：高不透明度实底浮层，彻底杜绝底图文字透出
        HeikaJellyExpandMenu(
            visible = state.moreMenuOpen,
            modifier = Modifier
                .align(Alignment.TopEnd)
                .zIndex(40f)
                .statusBarsPadding()
                .padding(top = 56.dp, end = 12.dp),
        ) {
            val menuDark = LocalHeikaDark.current
            Surface(
                modifier = Modifier.width(210.dp),
                shape = RoundedCornerShape(16.dp),
                color = if (menuDark) Color(0xF7181A1F) else Color(0xFAFFFFFF),
                border = BorderStroke(
                    0.75.dp,
                    if (menuDark) Color.White.copy(alpha = 0.14f) else p.lineStrong,
                ),
                shadowElevation = 14.dp,
            ) {
                Column(modifier = Modifier.padding(6.dp)) {
                    DetailMenuRow(if (state.installLater) "移出稍后安装" else "加入稍后安装") {
                        viewModel.setMoreMenuOpen(false)
                        viewModel.toggleInstallLater()
                    }
                    HorizontalDivider(color = dividerColor, thickness = 0.7.dp)
                    DetailMenuRow(if (state.subscribed) "取消更新提醒" else "订阅版本更新") {
                        viewModel.setMoreMenuOpen(false)
                        viewModel.toggleSubscription()
                    }
                    HorizontalDivider(color = dividerColor, thickness = 0.7.dp)
                    DetailMenuRow(HeikaLocale.t("兑换内测邀请码")) {
                        viewModel.setMoreMenuOpen(false)
                        viewModel.setBetaDialogOpen(true)
                    }
                    HorizontalDivider(color = dividerColor, thickness = 0.7.dp)
                    DetailMenuRow(HeikaLocale.t("认领作者归属")) {
                        viewModel.setMoreMenuOpen(false)
                        viewModel.setClaimDialogOpen(true)
                    }
                    HorizontalDivider(color = dividerColor, thickness = 0.7.dp)
                    DetailMenuRow(HeikaLocale.t("举报违规应用"), color = p.danger) {
                        viewModel.setMoreMenuOpen(false)
                        viewModel.setReportDialogOpen(true)
                    }
                }
            }
        }

        // 快速获取抽屉（同窗口弹窗）
        if (state.acquireSheetOpen && state.detail != null) {
            val app = state.detail!!.app
            AppsGlassModal(onDismissRequest = { viewModel.setAcquireSheetOpen(false) }, hazeState = hazeState) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text(HeikaLocale.t("选择获取渠道"), color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                        Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭"), tint = p.ink2, modifier = Modifier.size(18.dp).clickable { viewModel.setAcquireSheetOpen(false) })
                    }
                    if (app.channels.isEmpty()) {
                        Text(HeikaLocale.t("暂无可用分发渠道"), color = p.ink2, fontSize = 13.sp)
                    } else {
                        app.channels.forEach { ch ->
                            Surface(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable(enabled = !state.acquiring && ch.available) {
                                        viewModel.acquireChannel(ch.id) { res ->
                                            if (res.url.isNotBlank()) {
                                                val isDownloadFile = ch.type == "heika_hosted" || res.url.contains(Regex("\\.(apk|zip|gz|exe|dmg|msi|deb|appimage)(\\?|$)", RegexOption.IGNORE_CASE))
                                                if (isDownloadFile || !com.heika.nativeapp.ui.InAppBrowserBus.open(res.url, ch.label)) {
                                                    runCatching {
                                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(res.url)))
                                                    }.onFailure {
                                                        HeikaNoticeBus.show(HeikaLocale.t("已生成链接，请检查默认浏览器"))
                                                    }
                                                }
                                            }
                                        }
                                    },
                                shape = RoundedCornerShape(10.dp),
                                color = p.surface2,
                                border = BorderStroke(0.7.dp, p.lineStrong),
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(ch.label.ifBlank { ch.type }, color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                        if (ch.sizeBytes > 0) {
                                            Text(HeikaLocale.t("大小 ${String.format("%.1f", ch.sizeBytes / (1024f * 1024f))} MB"), color = p.ink3, fontSize = 11.sp)
                                        }
                                    }
                                    AppTier3Badge(if (ch.type == "heika_hosted") "托管下载" else "前往打开", accent = p.gold)
                                }
                            }
                        }
                    }
                    state.acquireResult?.sha256?.let { sha ->
                        Text("SHA-256: $sha", color = p.ink3, fontSize = 10.sp)
                    }
                }
            }
        }

        // 举报 / 认领 / 内测码弹窗
        if (state.reportDialogOpen) {
            SimpleTextActionDialog(
                hazeState = hazeState,
                title = HeikaLocale.t("举报应用"),
                placeholder = HeikaLocale.t("请填写违规或安全问题说明"),
                onDismiss = { viewModel.setReportDialogOpen(false) },
                onSubmit = { reason, _ -> viewModel.submitReport(reason) },
            )
        }
        if (state.claimDialogOpen) {
            SimpleTextActionDialog(
                hazeState = hazeState,
                title = HeikaLocale.t("认领应用所有权"),
                placeholder = HeikaLocale.t("说明你是原作者的原因"),
                secondPlaceholder = HeikaLocale.t("证明链接（如 GitHub 仓库或官网）"),
                onDismiss = { viewModel.setClaimDialogOpen(false) },
                onSubmit = { reason, proof -> viewModel.submitClaim(reason, proof) },
            )
        }
        if (state.betaDialogOpen) {
            SimpleTextActionDialog(
                hazeState = hazeState,
                title = HeikaLocale.t("兑换内测邀请码"),
                placeholder = HeikaLocale.t("输入 HK-XXXX-XXXX 内测码"),
                onDismiss = { viewModel.setBetaDialogOpen(false) },
                onSubmit = { code, _ -> viewModel.redeemBeta(code) },
            )
        }

        if (state.collectionsOpen && state.detail != null) {
            AppsCollectionsDialog(
                hazeState = hazeState,
                collections = state.collections,
                targetApp = state.detail!!.app,
                busy = state.collectionsBusy,
                onDismiss = { viewModel.closeCollections() },
                onCreate = { viewModel.createCollection(it) },
                onToggleApp = { cid, s -> viewModel.toggleCollectionApp(cid, s) },
                onDelete = { viewModel.deleteCollection(it) },
                onOpenDiscover = { viewModel.closeCollections() },
            )
        }

        if (guideOpen) {
            AppGuideDialog(onDismiss = { guideOpen = false })
        }

        // 演示视频与截图统一全屏画廊预览（Scheme A：混排 + 纯自研控制条 + 应用内小窗）
        state.previewImageUrl?.let { targetUrl ->
            val currentApp = state.detail?.app
            val videoUrlClean = currentApp?.videoUrl?.trim()?.takeIf { it.startsWith("http://", true) || it.startsWith("https://", true) }
            val unifiedItems = buildList {
                if (videoUrlClean != null) {
                    add(
                        HeikaMediaItem(
                            url = videoUrlClean,
                            isVideo = true,
                            title = currentApp.name.ifBlank { HeikaLocale.t("演示视频") },
                            posterUrl = currentApp.coverUrl ?: currentApp.screenshots.firstOrNull(),
                        ),
                    )
                }
                val cover = currentApp?.coverUrl
                if (!cover.isNullOrBlank()) {
                    add(HeikaMediaItem(url = cover, isVideo = isAppVideoUrl(cover), title = currentApp.name))
                }
                currentApp?.screenshots.orEmpty().forEachIndexed { idx, s ->
                    if (s.isNotBlank() && none { it.url == s }) {
                        val isAnim = isAppVideoUrl(s)
                        add(
                            HeikaMediaItem(
                                url = s,
                                isVideo = isAnim,
                                title = if (isAnim) HeikaLocale.t("${currentApp?.name.orEmpty()} · 动图 ${idx + 1}") else HeikaLocale.t("${currentApp?.name.orEmpty()} · 截图 ${idx + 1}"),
                            ),
                        )
                    }
                }
            }
            val previewList = if (unifiedItems.any { it.url == targetUrl }) unifiedItems else listOf(HeikaMediaItem(url = targetUrl, isVideo = isAppVideoUrl(targetUrl)))
            val initIndex = previewList.indexOfFirst { it.url == targetUrl }.coerceAtLeast(0)
            MediaPreviewOverlay(
                items = previewList,
                initialIndex = initIndex,
                onClose = { viewModel.setPreviewImageUrl(null) },
            )
        }
    }
}

@Composable
private fun AppReviewStars(
    rating: Int,
    size: Int = 14,
    activeColor: Color,
    inactiveColor: Color,
    modifier: Modifier = Modifier,
) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(1.dp)) {
        (1..5).forEach { star ->
            Icon(
                imageVector = if (star <= rating) HeikaIcons.StarFilled else HeikaIcons.StarOutline,
                contentDescription = null,
                tint = if (star <= rating) activeColor else inactiveColor,
                modifier = Modifier.size(size.dp),
            )
        }
    }
}

@Composable
private fun AppReviewDimChips(
    smoothness: Int?,
    design: Int?,
    value: Int?,
    p: AppsPalette,
    modifier: Modifier = Modifier,
) {
    if (smoothness == null && design == null && value == null) return
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        if (smoothness != null) ReviewDimChip(HeikaLocale.t("流畅 $smoothness"), p)
        if (design != null) ReviewDimChip(HeikaLocale.t("颜值 $design"), p)
        if (value != null) ReviewDimChip(HeikaLocale.t("性价比 $value"), p)
    }
}

@Composable
private fun ReviewDimChip(text: String, p: AppsPalette) {
    Box(
        Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(p.surface3)
            .padding(horizontal = 8.dp, vertical = 3.dp),
    ) {
        Text(text, color = p.ink2, fontSize = 10.sp)
    }
}

@Composable
private fun ReviewDimSelector(
    label: String,
    score: Int,
    onSelect: (Int) -> Unit,
    p: AppsPalette,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(label, color = p.ink2, fontSize = 12.sp, modifier = Modifier.width(52.dp))
        Row(modifier = Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            (1..5).forEach { n ->
                val active = score == n
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(30.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(if (active) p.gold else p.surface2)
                        .clickable { onSelect(n) },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = n.toString(),
                        color = if (active) p.primaryInk else p.ink2,
                        fontSize = 12.sp,
                        fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                    )
                }
            }
        }
        Text("$score.0", color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.width(28.dp), textAlign = TextAlign.End)
    }
}

@Composable
private fun AppReviewsSection(
    detail: com.heika.nativeapp.data.AppDetail,
    state: AppDetailState,
    viewModel: AppDetailViewModel,
    modifier: Modifier = Modifier,
) {
    val p = rememberAppsPalette()
    var confirmDelete by remember { mutableStateOf(false) }
    var reviewsExpanded by remember { mutableStateOf(false) }
    val totalCount = detail.ratingBreakdown.values.sum().coerceAtLeast(1)
    val myReview = detail.myReview
    val otherReviews = remember(detail.reviews, myReview?.id) {
        detail.reviews
            .filter { it.id != myReview?.id }
            .sortedWith(compareByDescending<com.heika.nativeapp.data.AppReview> { it.likeCount }.thenByDescending { it.createdAt })
    }
    val displayedReviews = remember(otherReviews, reviewsExpanded) {
        if (reviewsExpanded) otherReviews else otherReviews.take(3)
    }
    val versionLabel = detail.app.versions.firstOrNull { it.latest }?.name ?: detail.app.versions.firstOrNull()?.name.orEmpty()

    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        color = p.surface,
        border = BorderStroke(0.5.dp, p.line),
    ) {
        Column(
            modifier = Modifier.animateContentSize().padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
        // 标题 + 概要
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(HeikaLocale.t("评分与评价"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            if (detail.app.ratingCount > 0) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    AppReviewStars(rating = detail.app.rating.toInt().coerceIn(1, 5), size = 11, activeColor = p.gold, inactiveColor = p.ink3)
                    Text(
                        text = String.format("%.1f", detail.app.rating) + " · " + detail.app.ratingCount + HeikaLocale.t(" 条"),
                        color = p.ink3,
                        fontSize = 11.sp,
                    )
                }
            }
        }

        // 摘要卡：左均分 / 右分布 / 下维度均分
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(p.surface2)
                .border(0.6.dp, p.line, RoundedCornerShape(12.dp))
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                Column(
                    modifier = Modifier.width(84.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        text = if (detail.app.ratingCount > 0) String.format("%.1f", detail.app.rating) else "—",
                        color = p.ink,
                        fontSize = 32.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    AppReviewStars(
                        rating = detail.app.rating.toInt().coerceIn(0, 5),
                        size = 11,
                        activeColor = p.gold,
                        inactiveColor = p.ink3,
                    )
                    Text(HeikaLocale.t("${detail.app.ratingCount} 条评价"), color = p.ink3, fontSize = 10.sp)
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    (5 downTo 1).forEach { star ->
                        val count = detail.ratingBreakdown[star] ?: 0
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("$star★", color = p.gold, fontSize = 10.sp, modifier = Modifier.width(22.dp))
                            LinearProgressIndicator(
                                progress = { count.toFloat() / totalCount.toFloat() },
                                color = p.gold,
                                trackColor = p.surface3,
                                gapSize = 0.dp,
                                drawStopIndicator = {},
                                modifier = Modifier.weight(1f).height(5.dp).clip(RoundedCornerShape(999.dp)),
                            )
                            Text("$count", color = p.ink3, fontSize = 10.sp, modifier = Modifier.width(24.dp), textAlign = TextAlign.End)
                        }
                    }
                }
            }
            val subs = detail.subscoreAverages
            if (subs != null && (subs.smoothness != null || subs.design != null || subs.value != null)) {
                HorizontalDivider(color = if (LocalHeikaDark.current) Color.White.copy(alpha = 0.11f) else Color.Black.copy(alpha = 0.08f), thickness = 0.7.dp)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf(
                        "流畅度" to subs.smoothness,
                        "颜值" to subs.design,
                        "性价比" to subs.value,
                    ).forEach { (label, score) ->
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .background(p.surface3.copy(alpha = 0.55f))
                                .padding(vertical = 8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(label, color = p.ink3, fontSize = 10.sp)
                            Text(
                                text = if (score != null) String.format("%.1f", score) else "—",
                                color = p.ink,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }
        }

        HorizontalDivider(color = if (LocalHeikaDark.current) Color.White.copy(alpha = 0.11f) else Color.Black.copy(alpha = 0.08f), thickness = 0.7.dp)

        // 我的评价 / 编辑表单 / 写评价入口
        when {
            myReview != null && !state.editingReview -> {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(p.gold.copy(alpha = 0.08f))
                        .border(0.6.dp, p.goldLine, RoundedCornerShape(12.dp)),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(
                                Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(p.gold.copy(alpha = 0.2f))
                                    .padding(horizontal = 9.dp, vertical = 3.dp),
                            ) {
                                Text(HeikaLocale.t("我的评价"), color = p.gold, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                            }
                            Text(
                                text = (if (myReview.version.isNotBlank()) "v${myReview.version.trimStart('v', 'V')} · " else "") + myReview.createdAt.take(10).replace("-", "."),
                                color = p.ink3,
                                fontSize = 10.sp,
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = HeikaLocale.t("编辑"),
                                color = p.ink2,
                                fontSize = 11.5.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .clickable(enabled = !state.reviewBusy) { viewModel.openReviewEditor() }
                                    .padding(horizontal = 7.dp, vertical = 4.dp),
                            )
                            Text(
                                text = HeikaLocale.t("删除"),
                                color = p.danger,
                                fontSize = 11.5.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .clickable(enabled = !state.reviewBusy) { confirmDelete = true }
                                    .padding(horizontal = 7.dp, vertical = 4.dp),
                            )
                        }
                    }
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            AppReviewStars(rating = myReview.rating, size = 13, activeColor = p.gold, inactiveColor = p.ink3)
                            Text("${myReview.rating}.0", color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                        AppReviewDimChips(myReview.smoothness, myReview.design, myReview.value, p)
                        Text(myReview.body, color = p.ink2, fontSize = 12.5.sp, lineHeight = 19.sp)
                    }
                }
            }
            state.editingReview -> {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(p.surface2)
                        .border(0.6.dp, p.line, RoundedCornerShape(12.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(if (myReview != null) HeikaLocale.t("编辑评价") else HeikaLocale.t("写评价"), color = p.ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                        if (versionLabel.isNotBlank()) {
                            Text(
                                "v${versionLabel.trimStart('v', 'V')}",
                                color = p.ink3,
                                fontSize = 10.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(p.surface3)
                                    .padding(horizontal = 8.dp, vertical = 2.dp),
                            )
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(HeikaLocale.t("总体评分"), color = p.ink2, fontSize = 12.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            (1..5).forEach { star ->
                                Icon(
                                    imageVector = if (star <= state.reviewRating) HeikaIcons.StarFilled else HeikaIcons.StarOutline,
                                    contentDescription = HeikaLocale.t("$star 星"),
                                    tint = if (star <= state.reviewRating) p.gold else p.ink3,
                                    modifier = Modifier
                                        .size(24.dp)
                                        .clickable { viewModel.setReviewRating(star) },
                                )
                            }
                        }
                        Text(
                            listOf("", HeikaLocale.t("很差"), HeikaLocale.t("较差"), HeikaLocale.t("一般"), HeikaLocale.t("推荐"), HeikaLocale.t("强烈推荐"))[state.reviewRating.coerceIn(0, 5)],
                            color = p.ink2,
                            fontSize = 11.sp,
                        )
                    }
                    ReviewDimSelector(HeikaLocale.t("流畅度"), state.reviewSmoothness, viewModel::setReviewSmoothness, p)
                    ReviewDimSelector(HeikaLocale.t("颜值"), state.reviewDesign, viewModel::setReviewDesign, p)
                    ReviewDimSelector(HeikaLocale.t("性价比"), state.reviewValue, viewModel::setReviewValue, p)
                    OutlinedTextField(
                        value = state.reviewBody,
                        onValueChange = { if (it.length <= 1000) viewModel.setReviewBody(it) },
                        placeholder = { Text(HeikaLocale.t("写下真实使用体验（至少 2 个字）…"), fontSize = 12.sp) },
                        minLines = 3,
                        maxLines = 5,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(
                            if (state.reviewBody.trim().isNotEmpty() && state.reviewBody.trim().length < 2) "至少输入 2 个字" else "",
                            color = p.danger,
                            fontSize = 10.5.sp,
                        )
                        Text("${state.reviewBody.length} / 1000", color = p.ink3, fontSize = 10.5.sp)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (state.reviewBusy || state.reviewBody.trim().length < 2) p.ink3 else p.primaryBg)
                                .clickable(enabled = !state.reviewBusy && state.reviewBody.trim().length >= 2) { viewModel.submitReview() }
                                .padding(horizontal = 16.dp, vertical = 9.dp),
                        ) {
                            Text(
                                text = if (state.reviewBusy) HeikaLocale.t("提交中…") else if (myReview != null) "保存修改" else "发布评价",
                                color = p.primaryInk,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(p.surface3)
                                .clickable(enabled = !state.reviewBusy) { viewModel.cancelReviewEditor() }
                                .padding(horizontal = 16.dp, vertical = 9.dp),
                        ) {
                            Text(HeikaLocale.t("取消"), color = p.ink2, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
            else -> {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(p.surface2)
                        .border(0.6.dp, p.line, RoundedCornerShape(12.dp))
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                        (1..5).forEach { star ->
                            Icon(
                                imageVector = if (star <= state.reviewRating) HeikaIcons.StarFilled else HeikaIcons.StarOutline,
                                contentDescription = HeikaLocale.t("$star 星评价"),
                                tint = if (star <= state.reviewRating) p.gold else p.ink3,
                                modifier = Modifier
                                    .size(22.dp)
                                    .clickable {
                                        viewModel.setReviewRating(star)
                                        viewModel.openReviewEditor()
                                    },
                            )
                        }
                    }
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                        Text(HeikaLocale.t("写下你的评价"), color = p.ink, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        Text(HeikaLocale.t("点星星选择评分，聊聊流畅度、颜值和性价比"), color = p.ink3, fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(p.primaryBg)
                            .clickable { viewModel.openReviewEditor() }
                            .padding(horizontal = 12.dp, vertical = 7.dp),
                    ) {
                        Text(HeikaLocale.t("写评价"), color = p.primaryInk, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }

        if (otherReviews.isNotEmpty()) {
            HorizontalDivider(color = if (LocalHeikaDark.current) Color.White.copy(alpha = 0.11f) else Color.Black.copy(alpha = 0.08f), thickness = 0.7.dp)
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                displayedReviews.forEachIndexed { idx, rev ->
                    if (idx > 0) {
                        HorizontalDivider(color = p.line.copy(alpha = 0.7f), thickness = 0.5.dp)
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(rev.nickname.ifBlank { HeikaLocale.t("黑卡用户") }, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                            AppReviewStars(rating = rev.rating, size = 12, activeColor = p.gold, inactiveColor = p.ink3)
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            AppReviewDimChips(rev.smoothness, rev.design, rev.value, p)
                            Text(
                                text = listOfNotNull(
                                    rev.version.takeIf { it.isNotBlank() }?.let { "v${it.trimStart('v', 'V')}" },
                                    rev.createdAt.take(10).takeIf { it.isNotBlank() }?.replace("-", "."),
                                ).joinToString(" · "),
                                color = p.ink3,
                                fontSize = 10.sp,
                            )
                        }
                        Text(rev.body, color = p.ink2, fontSize = 12.5.sp, lineHeight = 19.sp)
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
                            horizontalArrangement = Arrangement.End,
                        ) {
                            Row(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (rev.likedByMe) p.gold.copy(alpha = 0.14f) else Color.Transparent)
                                    .border(
                                        0.6.dp,
                                        if (rev.likedByMe) p.goldLine else p.line,
                                        RoundedCornerShape(999.dp),
                                    )
                                    .clickable { viewModel.toggleReviewLike(rev.id) }
                                    .padding(horizontal = 10.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Icon(
                                    imageVector = if (rev.likedByMe) HeikaIcons.LikeFilled else HeikaIcons.LikeOutline,
                                    contentDescription = HeikaLocale.t("点赞评价"),
                                    tint = if (rev.likedByMe) p.gold else p.ink3,
                                    modifier = Modifier.size(12.dp).heikaLikePop(rev.likedByMe, triggerHaptic = true),
                                )
                                Text(
                                    text = if (rev.likeCount > 0) "${rev.likeCount}" else "赞",
                                    color = if (rev.likedByMe) p.gold else p.ink3,
                                    fontSize = 11.sp,
                                    fontWeight = if (rev.likedByMe) FontWeight.SemiBold else FontWeight.Normal,
                                )
                            }
                        }
                    }
                }
                if (otherReviews.size > 3) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(p.surface2)
                            .border(0.6.dp, p.line, RoundedCornerShape(10.dp))
                            .clickable { reviewsExpanded = !reviewsExpanded }
                            .padding(vertical = 9.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = if (reviewsExpanded) HeikaLocale.t("收起更多评价") else HeikaLocale.t("展开其余 ${otherReviews.size - 3} 条评价"),
                            color = p.ink2,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                }
            }
        } else if (detail.reviews.isEmpty()) {
            Text(HeikaLocale.t("还没有评价，来写下第一条真实体验吧。"), color = p.ink3, fontSize = 11.5.sp, modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp), textAlign = TextAlign.Center)
        }
        }
    }

    if (confirmDelete) {
        com.heika.nativeapp.ui.HeikaAlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text(HeikaLocale.t("删除评价"), color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold) },
            text = { Text(HeikaLocale.t("确认删除你发布的这条评价？删除后评分统计会同步更新。"), color = p.ink2, fontSize = 13.sp, lineHeight = 20.sp) },
            confirmButton = {
                Text(
                    HeikaLocale.t("删除"),
                    color = p.danger,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .clickable {
                            confirmDelete = false
                            viewModel.deleteReview()
                        }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                )
            },
            dismissButton = {
                Text(
                    HeikaLocale.t("取消"),
                    color = p.ink2,
                    fontSize = 13.sp,
                    modifier = Modifier
                        .clip(RoundedCornerShape(8.dp))
                        .clickable { confirmDelete = false }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                )
            },
        )
    }
}

@Composable
private fun DetailMenuRow(label: String, color: Color? = null, onClick: () -> Unit) {
    val p = rememberAppsPalette()
    Text(
        text = label,
        color = color ?: p.ink,
        fontSize = 13.sp,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
    )
}

@Composable
private fun SimpleTextActionDialog(
    hazeState: HazeState,
    title: String,
    placeholder: String,
    secondPlaceholder: String? = null,
    onDismiss: () -> Unit,
    onSubmit: (String, String) -> Unit,
) {
    val p = rememberAppsPalette()
    var first by remember { mutableStateOf("") }
    var second by remember { mutableStateOf("") }
    AppsGlassModal(onDismissRequest = onDismiss, hazeState = hazeState) {
        Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(title, color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            OutlinedTextField(
                value = first,
                onValueChange = { first = it },
                placeholder = { Text(placeholder, fontSize = 12.sp) },
                modifier = Modifier.fillMaxWidth(),
            )
            if (secondPlaceholder != null) {
                OutlinedTextField(
                    value = second,
                    onValueChange = { second = it },
                    placeholder = { Text(secondPlaceholder, fontSize = 12.sp) },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                Text(HeikaLocale.t("取消"), color = p.ink2, fontSize = 13.sp, modifier = Modifier.clickable(onClick = onDismiss).padding(10.dp))
                Spacer(Modifier.width(8.dp))
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = p.primaryBg,
                    modifier = Modifier.clickable(enabled = first.isNotBlank()) { onSubmit(first.trim(), second.trim()) },
                ) {
                    Text(HeikaLocale.t("提交"), color = p.primaryInk, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp))
                }
            }
        }
    }
}

@Composable
private fun DetailQuickActionBtn(
    icon: ImageVector,
    label: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val p = rememberAppsPalette()
    Surface(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(10.dp),
        color = p.surface,
        border = BorderStroke(0.7.dp, p.lineStrong),
    ) {
        Row(
            modifier = Modifier.padding(vertical = 9.dp, horizontal = 6.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(icon, contentDescription = null, tint = p.ink2, modifier = Modifier.size(13.dp))
            Spacer(Modifier.width(5.dp))
            Text(label, color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1)
        }
    }
}

@Composable
private fun DetailBarIconBtn(
    icon: ImageVector,
    label: String,
    tint: Color,
    onClick: () -> Unit,
) {
    Column(
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 3.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(17.dp))
        Text(label, color = tint, fontSize = 10.sp, maxLines = 1)
    }
}

private fun channelSubtitle(type: String): String = when (type) {
    "web_app" -> HeikaLocale.t("Web 在线应用")
    "github" -> HeikaLocale.t("GitHub 仓库 / Releases")
    "heika_hosted" -> HeikaLocale.t("黑卡官方托管下载")
    "app_store" -> HeikaLocale.t("App Store 应用商店")
    "google_play" -> HeikaLocale.t("Google Play 应用商店")
    else -> HeikaLocale.t("外部官方分发渠道")
}


private fun formatAppSize(bytes: Long): String = when {
    bytes >= 1024L * 1024 * 1024 -> String.format(java.util.Locale.US, "%.2f GB", bytes / 1024.0 / 1024.0 / 1024.0)
    bytes >= 1024L * 1024 -> String.format(java.util.Locale.US, "%.1f MB", bytes / 1024.0 / 1024.0)
    bytes >= 1024L -> "${bytes / 1024} KB"
    else -> "$bytes B"
}

private fun classifyLinkedPostKind(title: String): String {
    val t = title.lowercase()
    return when {
        Regex("(教程|指南|实战|配置|安装|入门|部署|上手|攻略|howto|guide|tutorial)").containsMatchIn(t) -> "tutorial"
        Regex("(评测|测评|体验|对比|推荐|盘点|安利|分享|review|vs)").containsMatchIn(t) -> "review"
        else -> "other"
    }
}

@Composable
private fun AppGuideDialog(onDismiss: () -> Unit) {
    val p = rememberAppsPalette()
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = p.surface,
        title = {
            Text(HeikaLocale.t("说明"), color = p.ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                GuideSection(HeikaLocale.t("渠道与安全"), HeikaLocale.t("平台托管提供 SHA-256 校验；开源直链指向 GitHub 官方地址；外链由外部站点提供。"))
                GuideSection(HeikaLocale.t("版本与日志"), HeikaLocale.t("较长更新日志默认折叠，点击展开全文；收藏或订阅后可接收新版本提醒。"))
                GuideSection(HeikaLocale.t("评测与关联"), HeikaLocale.t("发帖时选择本应用即可自动聚合到此，多篇内容时可按评测或教程筛选。"))
                GuideSection(HeikaLocale.t("同步与分享"), HeikaLocale.t("关联仓库的应用可在开发者页检测新版；收藏页支持一键分享清单。"))
            }
        },
        confirmButton = {
            Text(
                text = HeikaLocale.t("知道了"),
                color = p.gold,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clickable { onDismiss() }.padding(horizontal = 12.dp, vertical = 6.dp),
            )
        },
    )
}

@Composable
private fun GuideSection(title: String, body: String) {
    val p = rememberAppsPalette()
    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(title, color = p.gold, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        Text(body, color = p.ink2, fontSize = 12.5.sp, lineHeight = 18.sp)
    }
}
