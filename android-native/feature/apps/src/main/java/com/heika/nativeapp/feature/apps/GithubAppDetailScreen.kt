package com.heika.nativeapp.feature.apps

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.allowHardware
import coil3.request.crossfade
import coil3.toBitmap
import com.heika.nativeapp.data.GithubHydratedRepo
import com.heika.nativeapp.data.GithubReleaseEntry
import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.feature.detail.ImagePreviewOverlay
import com.heika.nativeapp.ui.HeikaGlassSurface
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaJellyExpandMenu
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassButton
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaMarkdown
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop
import com.heika.nativeapp.ui.HeikaShareBus
import com.heika.nativeapp.ui.HeikaSharePayload
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.heikaElasticPress
import com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import kotlinx.coroutines.delay

private const val PROMOTE_HEAT_TARGET = 15

private val HTML_COMMENT_REGEX = Regex("<!--[\\s\\S]*?-->")

private fun stripReleaseHtmlComments(raw: String): String =
    raw.replace(HTML_COMMENT_REGEX, "").replace(Regex("\\n{3,}"), "\n\n").trim()

private fun formatCompactNum(n: Int): String = when {
    n >= 10000 -> String.format("%.1fw", n / 10000.0)
    n >= 1000 -> String.format("%.1fk", n / 1000.0)
    else -> n.toString()
}

private fun formatFileSize(bytes: Long): String = when {
    bytes <= 0L -> ""
    bytes >= 1024L * 1024L * 1024L -> String.format("%.2f GB", bytes / (1024.0 * 1024.0 * 1024.0))
    bytes >= 1024L * 1024L -> String.format("%.1f MB", bytes / (1024.0 * 1024.0))
    bytes >= 1024L -> "${(bytes / 1024L)} KB"
    else -> "$bytes B"
}

private fun detectAssetPlatformLabel(name: String): String {
    val s = name.lowercase()
    return when {
        s.endsWith(".apk") || "android" in s -> "Android"
        s.endsWith(".exe") || s.endsWith(".msi") || "win32" in s || "win64" in s || "windows" in s -> "Windows"
        s.endsWith(".dmg") || s.endsWith(".pkg") || "darwin" in s || "macos" in s || "osx" in s -> "macOS"
        s.endsWith(".appimage") || s.endsWith(".deb") || s.endsWith(".rpm") || "linux" in s -> "Linux"
        s.endsWith(".ipa") || "ios" in s -> "iOS"
        else -> HeikaLocale.t("通用包")
    }
}

private fun formatIsoDate(iso: String?): String {
    if (iso.isNullOrBlank()) return ""
    val datePart = iso.take(10)
    return if (datePart.length == 10 && datePart[4] == '-' && datePart[7] == '-') {
        datePart.replace('-', '/')
    } else {
        datePart
    }
}

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun GithubAppDetailScreen(
    owner: String,
    repoName: String,
    onBack: () -> Unit,
    onOpenAppDetail: (slug: String) -> Unit,
    onOpenWebPublish: (webPath: String) -> Unit,
    viewModel: GithubAppDetailViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()
    val isDark = LocalHeikaDark.current
    val glassEnabled = rememberHeikaLiquidGlassEnabled()
    val hazeState = remember { HazeState() }
    val listState = rememberLazyListState()
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val imgLoader = LocalHeikaImageLoader.current

    var stageIdx by remember { mutableIntStateOf(0) }
    var introExpanded by remember { mutableStateOf(true) }
    var moreMenuOpen by remember { mutableStateOf(false) }
    var channelSheetOpen by remember { mutableStateOf(false) }
    var previewImages by remember { mutableStateOf<Pair<List<String>, Int>?>(null) }
    val expandedReleases = remember { mutableStateMapOf<String, Boolean>() }

    LaunchedEffect(owner, repoName) {
        viewModel.load(owner, repoName, forceRefresh = false)
    }

    LaunchedEffect(state.loading) {
        if (!state.loading) {
            stageIdx = 0
            return@LaunchedEffect
        }
        stageIdx = 0
        delay(1300)
        stageIdx = 1
        delay(1700)
        stageIdx = 2
    }

    // Auto-redirect if already promoted to official catalog
    LaunchedEffect(state.repo?.promotedSlug) {
        val promoted = state.repo?.promotedSlug
        if (!promoted.isNullOrBlank()) {
            onOpenAppDetail(promoted)
        }
    }

    val defaultHeroTint = if (isDark) Color(0xFF2B2416) else Color(0xFFF3EFE6)
    var heroTintTarget by remember(owner, repoName, isDark) { mutableStateOf(defaultHeroTint) }
    val heroTint by animateColorAsState(
        targetValue = heroTintTarget,
        animationSpec = tween(durationMillis = 480),
        label = "gh_hero_tint",
    )

    val avatarUrlForTint = state.repo?.ownerAvatarUrl
    LaunchedEffect(avatarUrlForTint, isDark) {
        if (avatarUrlForTint.isNullOrBlank()) {
            heroTintTarget = defaultHeroTint
            return@LaunchedEffect
        }
        val req = ImageRequest.Builder(context)
            .data(avatarUrlForTint)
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
                    if (((px ushr 24) and 0xFF) < 180) continue
                    val r = (px ushr 16) and 0xFF
                    val g = (px ushr 8) and 0xFF
                    val b = px and 0xFF
                    val maxC = maxOf(r, g, b)
                    val minC = minOf(r, g, b)
                    if (maxC - minC < 18 && maxC > 220) continue
                    if (maxC < 24) continue
                    rSum += r; gSum += g; bSum += b; count++
                }
            }
            if (count > 0L) {
                val hsv = FloatArray(3)
                android.graphics.Color.RGBToHSV((rSum / count).toInt(), (gSum / count).toInt(), (bSum / count).toInt(), hsv)
                if (hsv[1] > 0.08f) {
                    hsv[1] = (hsv[1] * 1.45f).coerceIn(0.46f, 0.92f)
                    hsv[2] = if (isDark) hsv[2].coerceIn(0.42f, 0.70f) else hsv[2].coerceIn(0.86f, 0.98f)
                } else {
                    hsv[2] = if (isDark) 0.26f else 0.92f
                }
                heroTintTarget = Color(android.graphics.Color.HSVToColor(hsv))
            }
        }
    }

    val openExternalUrl: (String) -> Unit = { url ->
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        }.onFailure {
            HeikaNoticeBus.show(HeikaLocale.t("无法打开外部链接"))
        }
    }

    val openShareSheet: (GithubHydratedRepo) -> Unit = { data ->
        val shareUrl = "https://heika.cloud/apps/github/${Uri.encode(data.owner)}/${Uri.encode(data.repoName)}"
        val titleText = data.aiTitle.ifBlank { data.repoName }
        val shareText = listOf(titleText, data.aiTagline, shareUrl).filter { it.isNotBlank() }.joinToString("\n")
        HeikaShareBus.open(
            HeikaSharePayload(
                sheetTitle = HeikaLocale.t("分享应用"),
                title = titleText,
                subtitle = data.aiTagline.ifBlank { "${data.owner}/${data.repoName}" },
                badge = HeikaLocale.t("黑卡 HEIKA · GitHub 实时探索"),
                thumbUrl = data.ownerAvatarUrl,
                shareUrl = shareUrl,
                shareText = shareText,
                resourceType = "github_app",
                resourceId = data.repoKey,
            ),
        )
    }

    val scrolled by remember(listState) {
        derivedStateOf { listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 72 }
    }

    val dividerColor = if (isDark) Color.White.copy(alpha = 0.12f) else Color.Black.copy(alpha = 0.08f)
    val heroFadeDistancePx = with(LocalDensity.current) { 165.dp.toPx() }
    val heroScrollFade = if (listState.firstVisibleItemIndex > 0) 0f
    else (1f - listState.firstVisibleItemScrollOffset / heroFadeDistancePx).coerceIn(0f, 1f)
    val heroShiftPx = if (listState.firstVisibleItemIndex > 0) heroFadeDistancePx
    else listState.firstVisibleItemScrollOffset.toFloat().coerceAtMost(heroFadeDistancePx)
    val heroFadeAlpha = heroScrollFade * heroScrollFade

    Box(modifier = Modifier.fillMaxSize().background(p.bg)) {
        if (heroFadeAlpha > 0.004f) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(360.dp)
                    .graphicsLayer {
                        alpha = heroFadeAlpha
                        translationY = -heroShiftPx * 0.75f
                    }
                    .background(
                        Brush.verticalGradient(
                            colorStops = arrayOf(
                                0.0f to heroTint.copy(alpha = if (isDark) 0.62f else 0.42f),
                                0.42f to heroTint.copy(alpha = if (isDark) 0.26f else 0.14f),
                                0.75f to heroTint.copy(alpha = if (isDark) 0.07f else 0.03f),
                                1.0f to Color.Transparent,
                            ),
                        ),
                    ),
            )
        }

        Box(modifier = Modifier.fillMaxSize().hazeSource(hazeState)) {
            when {
                state.loading -> {
                    val stages = listOf(
                        0.28f to HeikaLocale.t("正在读取 GitHub 仓库元数据与历史 Release…"),
                        0.64f to HeikaLocale.t("正在提取 README 实景截图与核心特性…"),
                        0.90f to HeikaLocale.t("AI 正在生成完整中文应用详情…"),
                    )
                    val (pct, msg) = stages[stageIdx.coerceIn(0, stages.lastIndex)]
                    Box(
                        modifier = Modifier.fillMaxSize().padding(horizontal = 24.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        HeikaLiquidGlassBox(
                            hazeState = hazeState,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(22.dp),
                            contentPadding = PaddingValues(24.dp),
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Icon(HeikaIcons.Sparkles, contentDescription = null, tint = p.gold, modifier = Modifier.size(28.dp))
                                Text(repoName, color = p.ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                                Text(msg, color = p.ink2, fontSize = 13.sp)
                                LinearProgressIndicator(
                                    progress = { pct },
                                    color = p.gold,
                                    trackColor = p.surface3,
                                    gapSize = 0.dp,
                                    drawStopIndicator = {},
                                    modifier = Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(999.dp)),
                                )
                            }
                        }
                    }
                }

                state.error != null || state.repo == null -> {
                    Box(
                        modifier = Modifier.fillMaxSize().padding(horizontal = 24.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        HeikaLiquidGlassBox(
                            hazeState = hazeState,
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(22.dp),
                            contentPadding = PaddingValues(22.dp),
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Icon(HeikaIcons.Sparkles, contentDescription = null, tint = p.gold, modifier = Modifier.size(28.dp))
                                Text(HeikaLocale.t("暂未能完成解析"), color = p.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                                Text(state.error ?: HeikaLocale.t("仓库不存在或当前不可访问"), color = p.ink2, fontSize = 13.sp)
                                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    HeikaLiquidGlassButton(
                                        onClick = { viewModel.load(owner, repoName, forceRefresh = true) },
                                        hazeState = hazeState,
                                        accent = true,
                                    ) {
                                        Text(HeikaLocale.t("重新解析"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                    HeikaLiquidGlassButton(
                                        onClick = { openExternalUrl("https://github.com/${Uri.encode(owner)}/${Uri.encode(repoName)}") },
                                        hazeState = hazeState,
                                    ) {
                                        Text(HeikaLocale.t("前往原仓库"), fontSize = 13.sp)
                                    }
                                }
                            }
                        }
                    }
                }

                else -> {
                    val data = state.repo!!
                    val titleText = data.aiTitle.ifBlank { data.repoName }
                    val downloadableAssets = remember(data.releaseAssets) {
                        data.releaseAssets.filter { !Regex("\\.sha256|checksum|\\.sig$", RegexOption.IGNORE_CASE).containsMatchIn(it.name) }
                    }
                    val timelineReleases = remember(data) {
                        if (data.recentReleases.isNotEmpty()) {
                            data.recentReleases
                        } else if (data.releaseNotes.isNotBlank()) {
                            listOf(
                                GithubReleaseEntry(
                                    tagName = data.versionName,
                                    versionName = data.versionName,
                                    name = "$titleText ${data.versionName}".trim(),
                                    publishedAt = null,
                                    body = data.releaseNotes,
                                    htmlUrl = "${data.htmlUrl}/releases",
                                ),
                            )
                        } else {
                            emptyList()
                        }
                    }
                    val heatPct = (data.heatScore.toFloat() / PROMOTE_HEAT_TARGET.toFloat()).coerceIn(0.08f, 1f)
                    val submitPath = "/apps/developer/publish?repo=${Uri.encode(data.htmlUrl)}&app=1"

                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize().statusBarsPadding(),
                        contentPadding = PaddingValues(
                            top = rememberAppsTopContentPadding(78.dp),
                            bottom = rememberAppsBottomContentPadding(108.dp),
                        ),
                        verticalArrangement = Arrangement.spacedBy(18.dp),
                    ) {
                        // 1. Hero 头部
                        item(key = "gh_hero") {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                verticalArrangement = Arrangement.spacedBy(14.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                                    verticalAlignment = Alignment.Top,
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(68.dp)
                                            .clip(RoundedCornerShape(16.dp))
                                            .background(p.surface2)
                                            .border(0.5.dp, p.lineStrong, RoundedCornerShape(16.dp)),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        if (!data.ownerAvatarUrl.isNullOrBlank()) {
                                            val avatarReq = remember(data.ownerAvatarUrl, context) {
                                                ImageRequest.Builder(context)
                                                    .data(data.ownerAvatarUrl)
                                                    .crossfade(220)
                                                    .build()
                                            }
                                            AsyncImage(
                                                model = avatarReq,
                                                imageLoader = LocalHeikaImageLoader.current,
                                                contentDescription = titleText,
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier.fillMaxSize(),
                                            )
                                        } else {
                                            Text(
                                                titleText.take(1).uppercase(),
                                                color = p.gold,
                                                fontSize = 24.sp,
                                                fontWeight = FontWeight.Bold,
                                            )
                                        }
                                    }
                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                        FlowRow(
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            verticalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            Text(
                                                text = titleText,
                                                color = p.ink,
                                                fontSize = 20.sp,
                                                fontWeight = FontWeight.Bold,
                                                maxLines = 2,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            AppTier3Badge(HeikaLocale.t("开源"), accent = p.jade)
                                            AppTier3Badge(HeikaLocale.t("GitHub 实时解析"), accent = p.gold)
                                        }
                                        if (data.aiTagline.isNotBlank()) {
                                            Text(
                                                text = data.aiTagline,
                                                color = p.ink2,
                                                fontSize = 13.sp,
                                                lineHeight = 18.sp,
                                                maxLines = 2,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        Text(
                                            text = "@${data.owner}  ·  ★ ${formatCompactNum(data.stars)}  ·  ${data.versionName}",
                                            color = p.ink3,
                                            fontSize = 12.sp,
                                        )
                                    }
                                }

                                // 4 栏核心指标（液态玻璃微凹容器）
                                HeikaLiquidGlassBox(
                                    hazeState = hazeState,
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(16.dp),
                                    contentPadding = PaddingValues(vertical = 12.dp),
                                    shadowElevation = 0.dp,
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        GhMetricCell(formatCompactNum(data.stars), "GitHub Star", Modifier.weight(1f), p)
                                        Box(Modifier.width(0.5.dp).height(24.dp).background(dividerColor))
                                        GhMetricCell(data.language ?: HeikaLocale.t("开源"), HeikaLocale.t("主力语言"), Modifier.weight(1f), p)
                                        Box(Modifier.width(0.5.dp).height(24.dp).background(dividerColor))
                                        GhMetricCell(data.license ?: "OSS", HeikaLocale.t("协议"), Modifier.weight(1f), p)
                                        Box(Modifier.width(0.5.dp).height(24.dp).background(dividerColor))
                                        GhMetricCell(data.heatScore.toString(), HeikaLocale.t("黑卡热度"), Modifier.weight(1f), p)
                                    }
                                }
                            }
                        }

                        // 2. README 实景截图画廊（按图片真实宽高比自适应高度，不硬裁竖图/宽图）
                        if (data.readmeImages.isNotEmpty()) {
                            item(key = "gh_gallery") {
                                val imageRatios = remember(data.repoKey) { mutableStateMapOf<Int, Float>() }
                                LazyRow(
                                    contentPadding = PaddingValues(horizontal = 16.dp),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    itemsIndexed(data.readmeImages) { idx, imgUrl ->
                                        val ratio = (imageRatios[idx] ?: 1.6f).coerceIn(0.56f, 2.2f)
                                        val cardWidthDp = if (ratio < 0.85f) 210f else 276f
                                        val cardHeightDp = (cardWidthDp / ratio).coerceIn(148f, 340f)
                                        Box(
                                            modifier = Modifier
                                                .width(cardWidthDp.dp)
                                                .height(cardHeightDp.dp)
                                                .clip(RoundedCornerShape(16.dp))
                                                .background(p.surface2)
                                                .border(0.5.dp, p.line, RoundedCornerShape(16.dp))
                                                .clickable { previewImages = data.readmeImages to idx },
                                        ) {
                                            val shotReq = remember(imgUrl, context) {
                                                ImageRequest.Builder(context)
                                                    .data(imgUrl)
                                                    .crossfade(220)
                                                    .build()
                                            }
                                            AsyncImage(
                                                model = shotReq,
                                                imageLoader = LocalHeikaImageLoader.current,
                                                contentDescription = null,
                                                contentScale = ContentScale.Crop,
                                                onSuccess = { res ->
                                                    val s = res.painter.intrinsicSize
                                                    if (s.width > 0f && s.height > 0f && s.width.isFinite() && s.height.isFinite()) {
                                                        imageRatios[idx] = s.width / s.height
                                                    }
                                                },
                                                modifier = Modifier.fillMaxSize(),
                                            )
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = Color.Black.copy(alpha = 0.56f),
                                                modifier = Modifier.align(Alignment.BottomEnd).padding(8.dp),
                                            ) {
                                                Text(
                                                    "${idx + 1} / ${data.readmeImages.size}",
                                                    color = Color.White,
                                                    fontSize = 10.5.sp,
                                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 3. 应用介绍（默认展开，1:1 对齐网页端）
                        item(key = "gh_intro") {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                HorizontalDivider(color = dividerColor, thickness = 0.5.dp)
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(HeikaLocale.t("应用介绍"), color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                    val introLong = data.aiDescription.length > 160 || data.aiFeatures.isNotEmpty()
                                    if (introLong) {
                                        Text(
                                            text = if (introExpanded) HeikaLocale.t("收起") else HeikaLocale.t("展开"),
                                            color = p.gold,
                                            fontSize = 12.5.sp,
                                            fontWeight = FontWeight.Medium,
                                            modifier = Modifier.clickable { introExpanded = !introExpanded },
                                        )
                                    }
                                }
                                Text(
                                    text = data.aiDescription.ifBlank { HeikaLocale.t("暂无详细中文介绍") },
                                    color = p.ink2,
                                    fontSize = 14.sp,
                                    lineHeight = 22.sp,
                                    maxLines = if (introExpanded) Int.MAX_VALUE else 4,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (introExpanded && data.aiFeatures.isNotEmpty()) {
                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        data.aiFeatures.forEach { feat ->
                                            Row(
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                verticalAlignment = Alignment.Top,
                                            ) {
                                                Text("•", color = p.gold, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                                                Text(feat, color = p.ink2, fontSize = 13.5.sp, lineHeight = 20.sp)
                                            }
                                        }
                                    }
                                }
                                if (data.topics.isNotEmpty()) {
                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        data.topics.take(8).forEach { topic ->
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = p.surface2,
                                                border = BorderStroke(0.5.dp, p.line),
                                            ) {
                                                Text(
                                                    "#$topic",
                                                    color = p.ink2,
                                                    fontSize = 11.sp,
                                                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 4. 获取渠道
                        item(key = "gh_channels") {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                HorizontalDivider(color = dividerColor, thickness = 0.5.dp)
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(HeikaLocale.t("获取渠道"), color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                    val totalCh = downloadableAssets.size.coerceAtMost(4) + 1 + if (!data.homepage.isNullOrBlank()) 1 else 0
                                    Text(HeikaLocale.t("$totalCh 个"), color = p.ink3, fontSize = 12.sp)
                                }
                                downloadableAssets.take(4).forEach { asset ->
                                    GhChannelCard(
                                        hazeState = hazeState,
                                        title = asset.name,
                                        subtitle = listOf(detectAssetPlatformLabel(asset.name), formatFileSize(asset.sizeBytes))
                                            .filter { it.isNotBlank() }.joinToString(" · "),
                                        actionLabel = HeikaLocale.t("下载"),
                                        p = p,
                                        onClick = { openExternalUrl(asset.url) },
                                    )
                                }
                                val homepageUrl = data.homepage
                                if (!homepageUrl.isNullOrBlank()) {
                                    GhChannelCard(
                                        hazeState = hazeState,
                                        title = HeikaLocale.t("官网 / 主页"),
                                        subtitle = homepageUrl,
                                        actionLabel = HeikaLocale.t("打开"),
                                        p = p,
                                        onClick = { openExternalUrl(homepageUrl) },
                                    )
                                }
                                GhChannelCard(
                                    hazeState = hazeState,
                                    title = HeikaLocale.t("GitHub 源码与发行版"),
                                    subtitle = data.fullName,
                                    actionLabel = HeikaLocale.t("打开"),
                                    p = p,
                                    onClick = { openExternalUrl(data.htmlUrl) },
                                )
                            }
                        }

                        // 5. 版本更新记录（过滤 HTML 注释）
                        if (timelineReleases.isNotEmpty()) {
                            item(key = "gh_releases") {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    HorizontalDivider(color = dividerColor, thickness = 0.5.dp)
                                    Text(HeikaLocale.t("版本更新记录"), color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                    timelineReleases.take(5).forEach { rel ->
                                        val cleanBody = remember(rel.body) { stripReleaseHtmlComments(rel.body) }
                                        val relKey = rel.tagName.ifBlank { rel.versionName }
                                        val isRelExpanded = expandedReleases[relKey] == true
                                        Surface(
                                            shape = RoundedCornerShape(16.dp),
                                            color = p.surface,
                                            border = BorderStroke(0.5.dp, p.line),
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(6.dp),
                                            ) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.CenterVertically,
                                                ) {
                                                    Row(
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    ) {
                                                        Text(rel.versionName.ifBlank { rel.tagName }, color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                                                        val d = formatIsoDate(rel.publishedAt)
                                                        if (d.isNotBlank()) {
                                                            Text(d, color = p.ink3, fontSize = 11.5.sp)
                                                        }
                                                    }
                                                    if (rel.htmlUrl.isNotBlank()) {
                                                        Text(
                                                            HeikaLocale.t("原日志 ↗"),
                                                            color = p.gold,
                                                            fontSize = 11.5.sp,
                                                            modifier = Modifier.clickable { openExternalUrl(rel.htmlUrl) },
                                                        )
                                                    }
                                                }
                                                if (rel.name.isNotBlank() && rel.name != rel.versionName) {
                                                    Text(rel.name, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                                }
                                                if (cleanBody.isNotBlank()) {
                                                    val displayMd = if (isRelExpanded || cleanBody.length <= 240) cleanBody else cleanBody.take(240) + "…"
                                                    HeikaMarkdown(
                                                        source = displayMd,
                                                        modifier = Modifier.fillMaxWidth(),
                                                    )
                                                    if (cleanBody.length > 240) {
                                                        Surface(
                                                            shape = RoundedCornerShape(999.dp),
                                                            color = p.surface2,
                                                            border = BorderStroke(0.5.dp, p.line),
                                                            modifier = Modifier.clickable { expandedReleases[relKey] = !isRelExpanded },
                                                        ) {
                                                            Text(
                                                                if (isRelExpanded) HeikaLocale.t("收起日志") else HeikaLocale.t("展开完整日志"),
                                                                color = p.ink2,
                                                                fontSize = 11.5.sp,
                                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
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

                        // 6. 黑卡收录进度（液态玻璃卡片）
                        item(key = "gh_promote") {
                            Box(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                                HeikaLiquidGlassBox(
                                    hazeState = hazeState,
                                    modifier = Modifier.fillMaxWidth(),
                                    shape = RoundedCornerShape(18.dp),
                                    contentPadding = PaddingValues(16.dp),
                                    shadowElevation = 0.dp,
                                ) {
                                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                                Text(HeikaLocale.t("黑卡收录进度"), color = p.ink, fontSize = 14.5.sp, fontWeight = FontWeight.Bold)
                                                Text(
                                                    HeikaLocale.t("当前热度 ${data.heatScore} · ${data.uniqueViewers} 人关注 · 达到 $PROMOTE_HEAT_TARGET 自动进入精选评估"),
                                                    color = p.ink3,
                                                    fontSize = 11.5.sp,
                                                )
                                            }
                                            Spacer(Modifier.width(10.dp))
                                            Surface(
                                                shape = RoundedCornerShape(10.dp),
                                                color = p.surface2,
                                                border = BorderStroke(0.5.dp, p.lineStrong),
                                                modifier = Modifier.clickable { onOpenWebPublish(submitPath) },
                                            ) {
                                                Row(
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                                ) {
                                                    Icon(HeikaIcons.Upload, contentDescription = null, tint = p.ink, modifier = Modifier.size(13.dp))
                                                    Text(HeikaLocale.t("投稿收录"), color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                                }
                                            }
                                        }
                                        LinearProgressIndicator(
                                            progress = { heatPct },
                                            color = p.ink,
                                            trackColor = p.surface3,
                                            gapSize = 0.dp,
                                            drawStopIndicator = {},
                                            modifier = Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(999.dp)),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 顶部渐进模糊 + 悬浮液态玻璃顶栏
        HeikaProgressiveTopBackdrop(
            hazeState = hazeState,
            visible = scrolled,
            modifier = Modifier.align(Alignment.TopCenter).zIndex(8f),
        )
        Row(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 8.dp)
                .zIndex(10f),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            HeikaLiquidGlassIconButton(
                onClick = onBack,
                hazeState = hazeState,
                size = 38.dp,
            ) {
                Icon(HeikaIcons.Back, contentDescription = HeikaLocale.t("返回"), tint = p.ink, modifier = Modifier.size(18.dp))
            }

            AnimatedVisibility(
                visible = scrolled && state.repo != null,
                enter = fadeIn(tween(180)),
                exit = fadeOut(tween(160)),
                modifier = Modifier.weight(1f).padding(horizontal = 10.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    val title = state.repo?.aiTitle?.ifBlank { state.repo?.repoName.orEmpty() } ?: repoName
                    Text(
                        text = title,
                        color = p.ink,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            HeikaLiquidGlassIconButton(
                onClick = { if (state.repo != null) moreMenuOpen = !moreMenuOpen },
                hazeState = hazeState,
                size = 38.dp,
            ) {
                Icon(HeikaIcons.More, contentDescription = HeikaLocale.t("更多"), tint = p.ink, modifier = Modifier.size(18.dp))
            }
        }

        // 同窗口二级液态玻璃三点菜单：对齐官方 AppDetailScreen 规范（zIndex 40 防裁切）
        val menuRepo = state.repo
        if (menuRepo != null) {
            if (moreMenuOpen) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .zIndex(39f)
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = { moreMenuOpen = false },
                        ),
                )
            }
            HeikaJellyExpandMenu(
                visible = moreMenuOpen,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .zIndex(40f)
                    .statusBarsPadding()
                    .padding(top = 56.dp, end = 12.dp),
                transformOrigin = TransformOrigin(0.92f, 0.0f),
            ) {
                val menuDark = LocalHeikaDark.current
                Surface(
                    modifier = Modifier.width(214.dp),
                    shape = RoundedCornerShape(16.dp),
                    color = if (menuDark) Color(0xF7181A1F) else Color(0xFAFFFFFF),
                    border = BorderStroke(
                        0.75.dp,
                        if (menuDark) Color.White.copy(alpha = 0.14f) else p.lineStrong,
                    ),
                    shadowElevation = 14.dp,
                ) {
                    Column(
                        modifier = Modifier.padding(6.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        GhMoreMenuRow(HeikaIcons.Share, HeikaLocale.t("分享应用"), p) {
                            moreMenuOpen = false
                            openShareSheet(menuRepo)
                        }
                        HorizontalDivider(color = dividerColor, thickness = 0.6.dp)
                        GhMoreMenuRow(HeikaIcons.Copy, HeikaLocale.t("复制仓库链接"), p) {
                            moreMenuOpen = false
                            clipboard.setText(AnnotatedString(menuRepo.htmlUrl))
                            HeikaNoticeBus.show(HeikaLocale.t("已复制仓库链接"))
                        }
                        HorizontalDivider(color = dividerColor, thickness = 0.6.dp)
                        GhMoreMenuRow(HeikaIcons.Retry, HeikaLocale.t("重新 AI 解析"), p) {
                            moreMenuOpen = false
                            viewModel.load(owner, repoName, forceRefresh = true)
                        }
                        HorizontalDivider(color = dividerColor, thickness = 0.6.dp)
                        GhMoreMenuRow(HeikaIcons.Upload, HeikaLocale.t("投稿至黑卡收录"), p) {
                            moreMenuOpen = false
                            onOpenWebPublish("/apps/developer/publish?repo=${Uri.encode(menuRepo.htmlUrl)}&app=1")
                        }
                        HorizontalDivider(color = dividerColor, thickness = 0.6.dp)
                        GhMoreMenuRow(HeikaIcons.OpenExternal, HeikaLocale.t("打开 GitHub 原仓库"), p) {
                            moreMenuOpen = false
                            openExternalUrl(menuRepo.htmlUrl)
                        }
                    }
                }
            }
        }

        // 底部悬浮液态玻璃操作栏：左圆形分享 + 右金色获取（1:1 对齐网页端）
        val readyRepo = state.repo
        if (readyRepo != null && !state.loading) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 12.dp)
                    .zIndex(12f),
            ) {
                HeikaLiquidGlassBox(
                    hazeState = hazeState,
                    modifier = Modifier.fillMaxWidth(),
                    tier = LiquidGlassTier.Navigation,
                    shape = RoundedCornerShape(999.dp),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        val shareInt = remember { MutableInteractionSource() }
                        val sharePressed by shareInt.collectIsPressedAsState()
                        Box(
                            modifier = Modifier
                                .size(44.dp)
                                .heikaElasticPress(sharePressed, pressedScale = 0.92f)
                                .clip(CircleShape)
                                .background(if (glassEnabled) p.surface2.copy(alpha = 0.72f) else p.surface2)
                                .border(0.6.dp, p.lineStrong, CircleShape)
                                .clickable(interactionSource = shareInt, indication = null) {
                                    openShareSheet(readyRepo)
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(HeikaIcons.Share, contentDescription = HeikaLocale.t("分享"), tint = p.ink, modifier = Modifier.size(18.dp))
                        }

                        val getInt = remember { MutableInteractionSource() }
                        val getPressed by getInt.collectIsPressedAsState()
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(44.dp)
                                .heikaElasticPress(getPressed, pressedScale = 0.96f)
                                .clip(RoundedCornerShape(999.dp))
                                .background(p.gold)
                                .clickable(interactionSource = getInt, indication = null) {
                                    channelSheetOpen = true
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = HeikaLocale.t("获取"),
                                color = Color.White,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }
        }

        // 获取渠道抽屉
        if (channelSheetOpen && readyRepo != null) {
            val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
            val assets = readyRepo.releaseAssets.filter { !Regex("\\.sha256|checksum|\\.sig$", RegexOption.IGNORE_CASE).containsMatchIn(it.name) }
            ModalBottomSheet(
                onDismissRequest = { channelSheetOpen = false },
                sheetState = sheetState,
                containerColor = p.surface,
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .padding(horizontal = 18.dp)
                        .padding(bottom = 22.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        HeikaLocale.t("选择获取渠道"),
                        color = p.ink,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    assets.take(6).forEach { asset ->
                        GhChannelCard(
                            hazeState = hazeState,
                            title = asset.name,
                            subtitle = listOf(detectAssetPlatformLabel(asset.name), formatFileSize(asset.sizeBytes))
                                .filter { it.isNotBlank() }.joinToString(" · "),
                            actionLabel = HeikaLocale.t("下载"),
                            p = p,
                            onClick = {
                                channelSheetOpen = false
                                openExternalUrl(asset.url)
                            },
                        )
                    }
                    val sheetHomepage = readyRepo.homepage
                    if (!sheetHomepage.isNullOrBlank()) {
                        GhChannelCard(
                            hazeState = hazeState,
                            title = HeikaLocale.t("访问官网"),
                            subtitle = sheetHomepage,
                            actionLabel = HeikaLocale.t("打开"),
                            p = p,
                            onClick = {
                                channelSheetOpen = false
                                openExternalUrl(sheetHomepage)
                            },
                        )
                    }
                    GhChannelCard(
                        hazeState = hazeState,
                        title = HeikaLocale.t("GitHub Releases 页面"),
                        subtitle = "${readyRepo.htmlUrl}/releases",
                        actionLabel = HeikaLocale.t("前往"),
                        p = p,
                        onClick = {
                            channelSheetOpen = false
                            openExternalUrl("${readyRepo.htmlUrl}/releases")
                        },
                    )
                }
            }
        }

        // 全屏图片查看器
        previewImages?.let { (imgs, idx) ->
            ImagePreviewOverlay(
                urls = imgs,
                initialIndex = idx,
                onClose = { previewImages = null },
            )
        }
    }
}

@Composable
private fun GhMetricCell(value: String, label: String, modifier: Modifier, p: AppsPalette) {
    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Text(value, color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(label, color = p.ink3, fontSize = 11.sp, maxLines = 1)
    }
}

@Composable
private fun GhChannelCard(
    hazeState: HazeState,
    title: String,
    subtitle: String,
    actionLabel: String,
    p: AppsPalette,
    onClick: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = p.surface,
        border = BorderStroke(0.5.dp, p.line),
        modifier = Modifier.fillMaxWidth().clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, color = p.ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (subtitle.isNotBlank()) {
                    Text(subtitle, color = p.ink3, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = p.surface2,
                border = BorderStroke(0.5.dp, p.lineStrong),
            ) {
                Text(
                    actionLabel,
                    color = p.ink,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                )
            }
        }
    }
}

@Composable
private fun GhMoreMenuRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    p: AppsPalette,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(icon, contentDescription = null, tint = p.ink2, modifier = Modifier.size(16.dp))
        Text(label, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.Medium)
    }
}
