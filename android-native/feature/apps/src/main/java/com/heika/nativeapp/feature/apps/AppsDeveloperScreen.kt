package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.ui.zIndex
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.TransformOrigin
import com.heika.nativeapp.ui.HeikaJellyExpandMenu
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.layout.ContentScale
import coil3.compose.AsyncImage
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import com.heika.nativeapp.ui.HeikaNoticeBus
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heika.nativeapp.data.DevAnalyticsPoint
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidSegmentedBar
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource

@Composable
fun AppsDeveloperScreen(
    onOpenHome: () -> Unit,
    onOpenDiscover: () -> Unit,
    onOpenAcquisitions: () -> Unit,
    onOpenPublish: (appId: String?) -> Unit,
    onOpenDeveloperProfile: (String) -> Unit,
    onOpenAppDetail: (String) -> Unit,
    onOpenStudio: () -> Unit = {},
    onBackToMain: () -> Unit,
    onOpenMall: () -> Unit,
    viewModel: AppsDeveloperViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()
    val hazeState = remember { HazeState() }

    LaunchedEffect(Unit) { viewModel.load() }

    val devListState = androidx.compose.foundation.lazy.rememberLazyListState()
    val statusBarTop = androidx.compose.foundation.layout.WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
    val devScrolled by remember(devListState) {
        androidx.compose.runtime.derivedStateOf {
            devListState.firstVisibleItemIndex > 0 || devListState.firstVisibleItemScrollOffset > 28
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(p.bg),
    ) {
        val devCtx = LocalContext.current
        var appsListOpen by remember { mutableStateOf(false) }
        var appSearchQuery by remember { mutableStateOf("") }
        var statusFilter by remember { mutableStateOf("all") }
        var expandedMoreAppId by remember { mutableStateOf<String?>(null) }
        var expandedReviewAppId by remember { mutableStateOf<String?>(null) }
        var visibleAppsLimit by remember(statusFilter, appSearchQuery, appsListOpen) { mutableStateOf(12) }
        val wsApps = state.workspace?.apps.orEmpty()
        val filteredApps = remember(wsApps, statusFilter, appSearchQuery) {
            val q = appSearchQuery.trim().lowercase()
            wsApps.filter { app ->
                val statusOk = when (statusFilter) {
                    "published" -> app.status == "published"
                    "pending_review" -> app.status == "pending_review"
                    "draft" -> app.status != "published" && app.status != "pending_review"
                    else -> true
                }
                val nameStr = (app.latestRevision?.name ?: app.slug).lowercase()
                val queryOk = q.isEmpty() || nameStr.contains(q) || app.slug.lowercase().contains(q)
                statusOk && queryOk
            }
        }
        val shownApps = remember(filteredApps, visibleAppsLimit) {
            filteredApps.take(visibleAppsLimit)
        }
        val remainingAppsCount = (filteredApps.size - shownApps.size).coerceAtLeast(0)
        val hasExternalChannels = remember(wsApps) {
            wsApps.any { a -> a.channels.any { it.type != "heika_hosted" && !it.url.isNullOrBlank() } }
        }
        Box(
            modifier = Modifier
                .fillMaxSize()
                .hazeSource(hazeState),
        ) {
            LazyColumn(
                state = devListState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    top = statusBarTop + 60.dp,
                    bottom = rememberAppsBottomContentPadding(),
                ),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                when {
                    state.loading -> item {
                        Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = p.gold, modifier = Modifier.size(28.dp), strokeWidth = 2.5.dp)
                        }
                    }
                    state.error != null -> item {
                        AppsEmptyBlock(state.error ?: HeikaLocale.t("加载失败"), HeikaLocale.t("请登录后重试"), HeikaLocale.t("重试")) { viewModel.load() }
                    }
                    state.workspace?.registered != true -> {
                        val up = state.workspace?.userProfile
                        if (up != null) {
                            item {
                                Surface(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    shape = RoundedCornerShape(20.dp),
                                    color = p.surface,
                                    border = BorderStroke(0.5.dp, p.line),
                                ) {
                                    Column {
                                        Box(modifier = Modifier.fillMaxWidth().height(110.dp)) {
                                            if (!up.coverUrl.isNullOrBlank()) {
                                                AsyncImage(
                                                    model = up.coverUrl,
                                                    contentDescription = null,
                                                    contentScale = ContentScale.Crop,
                                                    modifier = Modifier.fillMaxSize(),
                                                )
                                            } else {
                                                Box(
                                                    modifier = Modifier.fillMaxSize().background(
                                                        Brush.linearGradient(listOf(Color(0xFF1F1B14), Color(0xFF141821), Color(0xFF101217))),
                                                    ),
                                                )
                                            }
                                            Box(
                                                modifier = Modifier.fillMaxSize().background(
                                                    Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.12f), p.surface)),
                                                ),
                                            )
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = Color.Black.copy(alpha = 0.45f),
                                                border = BorderStroke(0.6.dp, p.gold.copy(alpha = 0.4f)),
                                                modifier = Modifier.align(Alignment.TopEnd).padding(10.dp).clickable(onClick = onOpenMall),
                                            ) {
                                                Text(
                                                    HeikaLocale.t("✦ ${up.blackCoins} 黑卡币"),
                                                    color = p.gold,
                                                    fontSize = 11.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                                )
                                            }
                                        }
                                        Row(
                                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(54.dp)
                                                    .clip(CircleShape)
                                                    .background(p.surface2)
                                                    .border(1.5.dp, p.gold.copy(alpha = 0.45f), CircleShape),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                if (!up.avatarUrl.isNullOrBlank()) {
                                                    AsyncImage(
                                                        model = up.avatarUrl,
                                                        contentDescription = null,
                                                        contentScale = ContentScale.Crop,
                                                        modifier = Modifier.fillMaxSize(),
                                                    )
                                                } else {
                                                    Text((up.nickname.firstOrNull() ?: '黑').toString(), color = p.gold, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                                                }
                                            }
                                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                                Text(up.nickname.ifBlank { HeikaLocale.t("黑卡用户") }, color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                                if (up.id.isNotBlank()) {
                                                    Text(HeikaLocale.t("用户编号 · ${up.id.take(8).uppercase()}"), color = p.ink3, fontSize = 11.sp)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        item {
                            DeveloperOnboardingCard(busy = state.busy) { name, bio, site, email ->
                                viewModel.registerDeveloper(name, bio, site, email)
                            }
                        }
                    }
                    else -> {
                        val ws = state.workspace!!
                        val dev = ws.developer!!
                        val up = ws.userProfile
                        val heroCover = up?.coverUrl
                        val heroAvatar = up?.avatarUrl ?: dev.avatarUrl
                        val displayName = up?.nickname?.takeIf { it.isNotBlank() } ?: dev.name
                        val displayBio = up?.bio?.takeIf { it.isNotBlank() } ?: dev.bio
                        val uidShort = up?.id?.take(8)?.uppercase().orEmpty()
                        val blackCoins = up?.blackCoins ?: 0
                        val favoriteCount = up?.favoriteCount ?: 0

                        // 1. 升级版「我的」视觉头图卡片（复用主站头像/背景/黑卡币余额，对标 13768）
                        item {
                            Surface(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                shape = RoundedCornerShape(20.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line),
                            ) {
                                Column {
                                    // 顶部背景图 + 暗色渐变融合 + 悬浮刷新与黑卡币胶囊（1:1 对齐网页端）
                                    Box(modifier = Modifier.fillMaxWidth().height(132.dp)) {
                                        if (!heroCover.isNullOrBlank()) {
                                            AsyncImage(
                                                model = heroCover,
                                                contentDescription = null,
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier.fillMaxSize(),
                                            )
                                        } else {
                                            Box(
                                                modifier = Modifier.fillMaxSize().background(
                                                    Brush.linearGradient(
                                                        listOf(Color(0xFF231D12), Color(0xFF141822), Color(0xFF0E1015)),
                                                    ),
                                                ),
                                            )
                                        }
                                        Box(
                                            modifier = Modifier.fillMaxSize().background(
                                                Brush.verticalGradient(
                                                    colorStops = arrayOf(
                                                        0f to Color.Black.copy(alpha = 0.12f),
                                                        0.52f to p.surface.copy(alpha = 0.36f),
                                                        1f to p.surface,
                                                    ),
                                                ),
                                            ),
                                        )
                                        Row(
                                            modifier = Modifier
                                                .align(Alignment.TopEnd)
                                                .padding(12.dp),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Surface(
                                                shape = CircleShape,
                                                color = Color.Black.copy(alpha = 0.48f),
                                                border = BorderStroke(0.5.dp, Color.White.copy(alpha = 0.14f)),
                                                modifier = Modifier.size(30.dp).clickable { viewModel.load() },
                                            ) {
                                                Box(contentAlignment = Alignment.Center) {
                                                    Icon(HeikaIcons.Retry, contentDescription = HeikaLocale.t("刷新"), tint = Color.White, modifier = Modifier.size(14.dp))
                                                }
                                            }
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = Color.Black.copy(alpha = 0.52f),
                                                border = BorderStroke(0.5.dp, Color.White.copy(alpha = 0.14f)),
                                                modifier = Modifier.clickable(onClick = onOpenMall),
                                            ) {
                                                Text(
                                                    HeikaLocale.t("黑卡币 $blackCoins"),
                                                    color = Color.White,
                                                    fontSize = 11.5.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp),
                                                )
                                            }
                                        }
                                    }

                                    // 头像上压背景图 + 昵称 + 官方认证 + 用户编号 + 编辑（1:1 对齐网页端）
                                    Column(
                                        modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 16.dp),
                                        verticalArrangement = Arrangement.spacedBy(12.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth().offset(y = (-18).dp),
                                            verticalAlignment = Alignment.Bottom,
                                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(64.dp)
                                                    .clip(CircleShape)
                                                    .background(p.surface2)
                                                    .border(2.5.dp, p.surface, CircleShape),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                if (!heroAvatar.isNullOrBlank()) {
                                                    AsyncImage(
                                                        model = heroAvatar,
                                                        contentDescription = null,
                                                        contentScale = ContentScale.Crop,
                                                        modifier = Modifier.fillMaxSize(),
                                                    )
                                                } else {
                                                    Text(
                                                        (displayName.firstOrNull() ?: '黑').toString(),
                                                        color = p.gold,
                                                        fontSize = 22.sp,
                                                        fontWeight = FontWeight.Bold,
                                                    )
                                                }
                                            }
                                            Column(
                                                modifier = Modifier.weight(1f).padding(bottom = 2.dp),
                                                verticalArrangement = Arrangement.spacedBy(3.dp),
                                            ) {
                                                Row(
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                ) {
                                                    Text(
                                                        displayName,
                                                        color = p.ink,
                                                        fontSize = 18.sp,
                                                        fontWeight = FontWeight.Bold,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                        modifier = Modifier.weight(1f, fill = false),
                                                    )
                                                    if (dev.verified) {
                                                        AppTier3Badge(HeikaLocale.t("✓ 官方认证"), accent = p.gold)
                                                    }
                                                }
                                                if (uidShort.isNotBlank()) {
                                                    Text(HeikaLocale.t("用户编号 · $uidShort"), color = p.ink3, fontSize = 11.5.sp)
                                                }
                                            }
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = p.surface2,
                                                border = BorderStroke(0.5.dp, p.line),
                                                modifier = Modifier.padding(bottom = 4.dp).clickable { viewModel.setEditProfileOpen(true) },
                                            ) {
                                                Row(
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                                ) {
                                                    Icon(HeikaIcons.Edit, contentDescription = null, tint = p.ink2, modifier = Modifier.size(11.dp))
                                                    Text(HeikaLocale.t("编辑"), color = p.ink, fontSize = 11.sp)
                                                }
                                            }
                                        }

                                        if (displayBio.isNotBlank()) {
                                            Text(
                                                displayBio,
                                                color = p.ink2,
                                                fontSize = 12.5.sp,
                                                maxLines = 2,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.offset(y = (-8).dp),
                                            )
                                        }

                                        // 4 栏统一核心数据（独立微凹圆角容器 + 极细竖线分隔，1:1 对齐网页端）
                                        Surface(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(14.dp),
                                            color = p.surface2.copy(alpha = 0.65f),
                                            border = BorderStroke(0.5.dp, p.line),
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Column(
                                                    modifier = Modifier.weight(1f).clickable(onClick = onOpenMall),
                                                    horizontalAlignment = Alignment.CenterHorizontally,
                                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                                ) {
                                                    Text(blackCoins.toString(), color = p.gold, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                                                    Text(HeikaLocale.t("黑卡币"), color = p.ink3, fontSize = 11.sp)
                                                }
                                                Box(Modifier.width(0.5.dp).height(22.dp).background(p.line))
                                                DevStatCol(ws.apps.size.toString(), HeikaLocale.t("已发布"), Modifier.weight(1f))
                                                Box(Modifier.width(0.5.dp).height(22.dp).background(p.line))
                                                DevStatCol(ws.totalAcquisitions.toString(), HeikaLocale.t("总获取"), Modifier.weight(1f))
                                                Box(Modifier.width(0.5.dp).height(22.dp).background(p.line))
                                                DevStatCol(favoriteCount.toString(), HeikaLocale.t("收藏数"), Modifier.weight(1f))
                                            }
                                        }

                                        // 4 宫格圆角快捷入口（1:1 对齐网页端深灰圆环 + 暖金图标）
                                        Row(
                                            modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            listOf(
                                                Triple(HeikaLocale.t("发布应用"), HeikaIcons.Add) { onOpenPublish(null) },
                                                Triple(HeikaLocale.t("已获取"), HeikaIcons.Download, onOpenAcquisitions),
                                                Triple(HeikaLocale.t("黑卡商城"), HeikaIcons.Sparkles, onOpenMall),
                                                Triple(HeikaLocale.t("开发者主页"), HeikaIcons.Profile) { onOpenDeveloperProfile(dev.slug) },
                                            ).forEach { (label, icon, action) ->
                                                Column(
                                                    modifier = Modifier
                                                        .weight(1f)
                                                        .clip(RoundedCornerShape(12.dp))
                                                        .clickable(onClick = action)
                                                        .padding(vertical = 4.dp),
                                                    horizontalAlignment = Alignment.CenterHorizontally,
                                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                                ) {
                                                    Box(
                                                        modifier = Modifier
                                                            .size(40.dp)
                                                            .clip(CircleShape)
                                                            .background(p.surface2)
                                                            .border(0.5.dp, p.line, CircleShape),
                                                        contentAlignment = Alignment.Center,
                                                    ) {
                                                        Icon(icon, contentDescription = label, tint = p.gold, modifier = Modifier.size(16.dp))
                                                    }
                                                    Text(label, color = p.ink2, fontSize = 11.sp, maxLines = 1)
                                                }
                                            }
                                        }

                                        // 托管空间进度条
                                        val usedMb = ws.storageUsedBytes / (1024f * 1024f)
                                        val quotaGb = (ws.storageQuotaBytes / (1024f * 1024f * 1024f)).coerceAtLeast(1f)
                                        val pct = (ws.storageUsedBytes.toFloat() / ws.storageQuotaBytes.coerceAtLeast(1L).toFloat()).coerceIn(0f, 1f)
                                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                                Text(HeikaLocale.t("托管空间"), color = p.ink2, fontSize = 12.sp)
                                                Text("${String.format("%.0f", usedMb)} MB / ${String.format("%.2f", quotaGb)} GB (${(pct * 100).toInt()}%)", color = p.ink2, fontSize = 12.sp)
                                            }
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
                        }

                        // 1.5 应用创作者中心入口卡片（液态玻璃，1:1 对齐网页端）
                        item(key = "dev_studio_entry") {
                            val visits7 = ws.funnel?.detailVisits ?: ws.series7d.sumOf { it.views }
                            val clicks7 = ws.funnel?.acquireClicks ?: ws.series7d.sumOf { it.acquisitions }
                            Box(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                                Surface(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(16.dp))
                                        .clickable(onClick = onOpenStudio),
                                    shape = RoundedCornerShape(16.dp),
                                    color = p.surface,
                                    border = BorderStroke(0.5.dp, p.line),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(40.dp)
                                                .clip(RoundedCornerShape(12.dp))
                                                .background(p.gold.copy(alpha = 0.14f))
                                                .border(0.6.dp, p.gold.copy(alpha = 0.35f), RoundedCornerShape(12.dp)),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Icon(HeikaIcons.Sparkles, contentDescription = null, tint = p.gold, modifier = Modifier.size(18.dp))
                                        }
                                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            ) {
                                                Text(HeikaLocale.t("应用创作者中心"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                                AppTier3Badge(HeikaLocale.t("工作台"), accent = p.gold)
                                            }
                                            Text(
                                                HeikaLocale.t("${ws.apps.size} 款应用 · 近 7 天 $visits7 次浏览 · $clicks7 次获取"),
                                                color = p.ink3,
                                                fontSize = 11.5.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(HeikaLocale.t("进入"), color = p.gold, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                                            Icon(HeikaIcons.ChevronRight, contentDescription = null, tint = p.gold, modifier = Modifier.size(15.dp))
                                        }
                                    }
                                }
                            }
                        }

                        // 1.6 GitHub 账号绑定卡片（实底色对齐上下文卡片，深浅色均清晰可读）
                        item(key = "dev_github_bind") {
                            val ghConn = state.githubConnection
                            val isBound = ghConn?.connected == true
                            Surface(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                shape = RoundedCornerShape(16.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line),
                            ) {
                                Column(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Icon(HeikaIcons.Terminal, contentDescription = null, tint = p.ink, modifier = Modifier.size(16.dp))
                                            Text(HeikaLocale.t("GitHub 账号绑定"), color = p.ink, fontSize = 14.5.sp, fontWeight = FontWeight.Bold)
                                        }
                                        if (isBound) {
                                            AppTier3Badge("@${ghConn?.githubLogin ?: "GitHub"}", accent = p.gold)
                                        }
                                    }
                                    Text(
                                        text = if (isBound) {
                                            HeikaLocale.t("已解锁无限次 GitHub 实时探索与完整详情解析。")
                                        } else {
                                            HeikaLocale.t("绑定 GitHub 账号后，可无限次使用应用中心 GitHub 实时探索与完整详情解析。")
                                        },
                                        color = p.ink2,
                                        fontSize = 12.sp,
                                        lineHeight = 18.sp,
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        if (isBound) {
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = p.surface2,
                                                border = BorderStroke(0.6.dp, p.lineStrong),
                                                modifier = Modifier
                                                    .clip(RoundedCornerShape(999.dp))
                                                    .clickable(enabled = !state.githubBusy) { viewModel.unbindGithub() },
                                            ) {
                                                Text(
                                                    text = if (state.githubBusy) HeikaLocale.t("处理中…") else HeikaLocale.t("解除绑定"),
                                                    color = p.ink,
                                                    fontSize = 12.sp,
                                                    fontWeight = FontWeight.Medium,
                                                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                                                )
                                            }
                                        } else {
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = if (state.githubOauthConfigured) p.gold else p.surface2,
                                                modifier = Modifier
                                                    .clip(RoundedCornerShape(999.dp))
                                                    .clickable(enabled = !state.githubBusy && state.githubOauthConfigured) {
                                                        viewModel.startGithubBind { url ->
                                                            runCatching {
                                                                devCtx.startActivity(
                                                                    android.content.Intent(
                                                                        android.content.Intent.ACTION_VIEW,
                                                                        android.net.Uri.parse(url),
                                                                    ),
                                                                )
                                                            }
                                                        }
                                                    },
                                            ) {
                                                Text(
                                                    text = when {
                                                        state.githubBusy -> HeikaLocale.t("跳转中…")
                                                        state.githubOauthConfigured -> HeikaLocale.t("一键授权 GitHub")
                                                        else -> HeikaLocale.t("暂未开启 OAuth")
                                                    },
                                                    color = if (state.githubOauthConfigured) Color.White else p.ink3,
                                                    fontSize = 12.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 2. 审核动态通知（默认折叠，点击展开）
                        if (ws.reviewNotifications.isNotEmpty()) {
                            item {
                                var notifExpanded by remember { mutableStateOf(false) }
                                Surface(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    shape = RoundedCornerShape(14.dp),
                                    color = p.surface,
                                    border = BorderStroke(0.5.dp, p.line),
                                ) {
                                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth().clickable { notifExpanded = !notifExpanded },
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                        ) {
                                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                Text(HeikaLocale.t("审核动态通知"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                                AppTier3Badge(HeikaLocale.t("${ws.reviewNotifications.size} 条"), accent = p.gold)
                                            }
                                            Text(if (notifExpanded) HeikaLocale.t("收起 ▴") else HeikaLocale.t("展开 ▾"), color = p.ink3, fontSize = 11.5.sp)
                                        }
                                        com.heika.nativeapp.ui.HeikaExpandable(visible = notifExpanded) {
                                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                            ws.reviewNotifications.take(4).forEach { note ->
                                                Surface(
                                                    shape = RoundedCornerShape(12.dp),
                                                    color = p.surface2.copy(alpha = 0.6f),
                                                ) {
                                                    Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                            val approved = note.status == "approved"
                                                            AppTier3Badge(
                                                                text = if (approved) "已通过" else note.status,
                                                                accent = if (approved) p.jade else p.gold,
                                                            )
                                                            Text(note.appName, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                                            Text(HeikaLocale.t("修订 #${note.revisionNumber}"), color = p.ink3, fontSize = 11.sp)
                                                        }
                                                        note.reviewNote?.let {
                                                            Text(HeikaLocale.t("审核意见：$it"), color = p.ink2, fontSize = 12.sp)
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

                        // 4. 数据趋势与版本洞察（1:1 对标截图 6）
                        item {
                            val points = if (state.trendRange == 30) ws.series30d else ws.series7d
                            Surface(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                shape = RoundedCornerShape(14.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line),
                            ) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                        Text(HeikaLocale.t("数据趋势与版本洞察"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                                            Text(HeikaLocale.t("┄ 浏览"), color = p.ink3, fontSize = 11.sp)
                                            Text(HeikaLocale.t("━ 获取"), color = p.ink, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                                        }
                                    }
                                    HeikaLiquidSegmentedBar(
                                        labels = listOf(HeikaLocale.t("7 天"), HeikaLocale.t("30 天")),
                                        selectedIndex = if (state.trendRange == 30) 1 else 0,
                                        onSelect = { viewModel.setTrendRange(if (it == 1) 30 else 7) },
                                        hazeState = hazeState,
                                        modifier = Modifier.width(126.dp),
                                        height = 34.dp,
                                        fontSize = 11.sp,
                                    )
                                    if (points.isEmpty()) {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(p.surface2.copy(alpha = 0.5f))
                                                .padding(vertical = 18.dp, horizontal = 12.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(HeikaLocale.t("暂无数据"), color = p.ink3, fontSize = 12.sp)
                                        }
                                    } else {
                                        DevTrendChart(points = points, gold = p.gold, jade = p.jade, grid = p.line)
                                    }
                                }
                            }
                        }

                        // 5. 我的应用管理（默认折叠；展开后使用 LazyColumn 原生 items 虚拟化复用 + 触底哨兵懒加载，避免 400+ 应用一次全量渲染卡顿）
                        item(key = "my_apps_header") {
                            Surface(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                shape = RoundedCornerShape(16.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line),
                            ) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    // 顶部折叠标题栏（默认折叠）
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable { appsListOpen = !appsListOpen },
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Text(HeikaLocale.t("我的应用（${ws.apps.size}）"), color = p.ink, fontSize = 15.5.sp, fontWeight = FontWeight.Bold)
                                            val pubCount = ws.apps.count { it.status == "published" }
                                            AppTier3Badge(HeikaLocale.t("● $pubCount 已上架"), accent = p.jade)
                                        }
                                        Text(
                                            if (appsListOpen) HeikaLocale.t("收起 ▴") else HeikaLocale.t("展开管理 ▾"),
                                            color = p.ink3,
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                    }

                                    if (appsListOpen) {
                                        // 搜索框与「巡检外链」合并至同一行，避免按钮孤零零独占一行
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            Surface(
                                                modifier = Modifier.weight(1f),
                                                shape = RoundedCornerShape(10.dp),
                                                color = p.surface2.copy(alpha = 0.8f),
                                                border = BorderStroke(0.5.dp, p.line),
                                            ) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                ) {
                                                    Icon(HeikaIcons.Search, contentDescription = null, tint = p.ink3, modifier = Modifier.size(13.dp))
                                                    Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                                                        if (appSearchQuery.isEmpty()) {
                                                            Text(HeikaLocale.t("筛选应用名"), color = p.ink3, fontSize = 12.sp)
                                                        }
                                                        BasicTextField(
                                                            value = appSearchQuery,
                                                            onValueChange = { appSearchQuery = it },
                                                            singleLine = true,
                                                            textStyle = TextStyle(color = p.ink, fontSize = 12.sp, fontFamily = LocalTextStyle.current.fontFamily),
                                                            cursorBrush = SolidColor(p.gold),
                                                            modifier = Modifier.fillMaxWidth(),
                                                        )
                                                    }
                                                    if (appSearchQuery.isNotEmpty()) {
                                                        Text(
                                                            HeikaLocale.t("清除"),
                                                            color = p.ink3,
                                                            fontSize = 11.sp,
                                                            modifier = Modifier.clickable { appSearchQuery = "" },
                                                        )
                                                    }
                                                }
                                            }
                                            if (hasExternalChannels) {
                                                SmallActionChip(if (state.busy) "巡检中…" else "巡检外链", color = p.ink2) {
                                                    if (!state.busy) viewModel.checkChannelsHealth(null)
                                                }
                                            }
                                        }

                                        // 状态筛选条（对齐网页端：全部 / 已上架 / 待审核 / 草稿）
                                        Row(
                                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            listOf(
                                                "all" to HeikaLocale.t("全部"),
                                                "published" to HeikaLocale.t("已上架"),
                                                "pending_review" to HeikaLocale.t("待审核"),
                                                "draft" to HeikaLocale.t("草稿"),
                                            ).forEach { (key, label) ->
                                                AppFilterPill(
                                                    label = label,
                                                    selected = statusFilter == key,
                                                    onClick = { statusFilter = key },
                                                )
                                            }
                                        }

                                        if (filteredApps.isEmpty()) {
                                            Text(
                                                if (ws.apps.isEmpty()) HeikaLocale.t("暂无应用，点击右上角「+ 发布」提交你的第一个作品。") else "当前筛选下暂无应用。",
                                                color = p.ink2,
                                                fontSize = 12.sp,
                                                modifier = Modifier.padding(vertical = 8.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        if (appsListOpen && filteredApps.isNotEmpty()) {
                            items(shownApps, key = { it.id }) { item ->
                                val ctx = devCtx
                                val rev = item.latestRevision
                                val appTitle = rev?.name ?: item.slug
                                val latestVer = item.versions.firstOrNull { it.latest }?.name ?: item.versions.firstOrNull()?.name
                                val revStatusLabel = when (rev?.status) {
                                    "approved" -> HeikaLocale.t("已通过")
                                    "pending_review" -> HeikaLocale.t("审核中")
                                    "rejected" -> HeikaLocale.t("未通过")
                                    "changes_requested" -> HeikaLocale.t("需修改")
                                    else -> HeikaLocale.t("草稿")
                                }
                                val metaParts = buildList {
                                    add(HeikaLocale.t("修订 #${rev?.revisionNumber ?: 1} · $revStatusLabel"))
                                    add(HeikaLocale.t("${item.acquisitionCount} 次获取"))
                                    if (!latestVer.isNullOrBlank()) add("v$latestVer")
                                }.joinToString(" · ")
                                val moreOpen = expandedMoreAppId == item.id
                                val reviewNote = rev?.reviewNote?.takeIf { it.isNotBlank() }
                                val isRejected = rev?.status == "rejected" || rev?.status == "changes_requested"
                                val isApproved = rev?.status == "approved"
                                val reviewExpanded = expandedReviewAppId == item.id
                                val githubUrl = item.originalUrl?.takeIf { it.contains("github.com/") }
                                    ?: item.channels.firstOrNull { it.url?.contains("github.com/") == true }?.url

                                // 每款应用独立虚拟化子卡片（1:1 对齐网页端 dev-app-subcard）
                                Surface(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    shape = RoundedCornerShape(14.dp),
                                    color = p.surface,
                                    border = BorderStroke(0.5.dp, p.line),
                                ) {
                                                Column(
                                                    modifier = Modifier.fillMaxWidth().padding(12.dp),
                                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                                ) {
                                                    // 头部：图标 + 标题 + 状态胶囊（内嵌小绿点/小红点替代占位审核意见框）+ 元信息
                                                    Row(
                                                        modifier = Modifier.fillMaxWidth().clickable { onOpenAppDetail(item.slug) },
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                                    ) {
                                                        AppSquircleIcon(rev?.iconUrl, appTitle, size = 40.dp)
                                                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                                            Row(
                                                                verticalAlignment = Alignment.CenterVertically,
                                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                            ) {
                                                                Text(
                                                                    appTitle,
                                                                    color = p.ink,
                                                                    fontSize = 14.5.sp,
                                                                    fontWeight = FontWeight.Bold,
                                                                    maxLines = 1,
                                                                    overflow = TextOverflow.Ellipsis,
                                                                    modifier = Modifier.weight(1f, fill = false),
                                                                )
                                                                val statusAccent = when (item.status) {
                                                                    "published" -> p.jade
                                                                    "pending_review" -> p.gold
                                                                    "suspended", "rejected" -> p.danger
                                                                    else -> p.ink2
                                                                }
                                                                val statusText = when (item.status) {
                                                                    "published" -> HeikaLocale.t("已上架")
                                                                    "pending_review" -> HeikaLocale.t("审核中")
                                                                    "suspended" -> HeikaLocale.t("已下架")
                                                                    else -> HeikaLocale.t("草稿")
                                                                }
                                                                Surface(
                                                                    shape = RoundedCornerShape(999.dp),
                                                                    color = statusAccent.copy(alpha = 0.14f),
                                                                    modifier = if (reviewNote != null) {
                                                                        Modifier.clickable { expandedReviewAppId = if (reviewExpanded) null else item.id }
                                                                    } else {
                                                                        Modifier
                                                                    },
                                                                ) {
                                                                    Row(
                                                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                                                                        verticalAlignment = Alignment.CenterVertically,
                                                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                                                    ) {
                                                                        if (isApproved || isRejected) {
                                                                            Box(
                                                                                Modifier
                                                                                    .size(6.dp)
                                                                                    .clip(CircleShape)
                                                                                    .background(if (isRejected) p.danger else p.jade),
                                                                            )
                                                                        }
                                                                        Text(
                                                                            statusText,
                                                                            color = statusAccent,
                                                                            fontSize = 10.5.sp,
                                                                            lineHeight = 12.sp,
                                                                            fontWeight = FontWeight.SemiBold,
                                                                            style = TextStyle(fontFamily = LocalTextStyle.current.fontFamily, platformStyle = PlatformTextStyle(includeFontPadding = false)),
                                                                        )
                                                                    }
                                                                }
                                                            }
                                                            Text(
                                                                metaParts,
                                                                color = p.ink3,
                                                                fontSize = 11.5.sp,
                                                                maxLines = 1,
                                                                overflow = TextOverflow.Ellipsis,
                                                            )
                                                        }
                                                    }

                                                    // 仅被驳回时展示极简一行提醒；已通过仅在点击小绿点状态标签后按需展开
                                                    if (reviewNote != null && (isRejected || reviewExpanded)) {
                                                        val noteAccent = if (isRejected) p.danger else p.jade
                                                        Text(
                                                            text = if (isRejected) "审核未通过：$reviewNote" else "审核备注：$reviewNote",
                                                            color = noteAccent,
                                                            fontSize = 11.sp,
                                                            lineHeight = 15.sp,
                                                            modifier = Modifier
                                                                .fillMaxWidth()
                                                                .clip(RoundedCornerShape(8.dp))
                                                                .background(noteAccent.copy(alpha = 0.08f))
                                                                .clickable { expandedReviewAppId = null }
                                                                .padding(horizontal = 9.dp, vertical = 6.dp),
                                                        )
                                                    }

                                                    // 主操作行（1:1 对齐网页端：金色编辑修订 / 预览 / 传包 / ••• 更多）
                                                    Row(
                                                        modifier = Modifier.fillMaxWidth(),
                                                        verticalAlignment = Alignment.CenterVertically,
                                                        horizontalArrangement = Arrangement.spacedBy(7.dp),
                                                    ) {
                                                        Surface(
                                                            shape = RoundedCornerShape(9.dp),
                                                            color = p.gold,
                                                            modifier = Modifier.clickable { onOpenPublish(item.id) },
                                                        ) {
                                                            Text(
                                                                HeikaLocale.t("编辑修订"),
                                                                color = p.primaryInk,
                                                                fontSize = 12.sp,
                                                                fontWeight = FontWeight.SemiBold,
                                                                style = TextStyle(fontFamily = LocalTextStyle.current.fontFamily, platformStyle = PlatformTextStyle(includeFontPadding = false)),
                                                                modifier = Modifier.padding(horizontal = 13.dp, vertical = 7.dp),
                                                            )
                                                        }
                                                        SmallActionChip(HeikaLocale.t("预览")) { onOpenAppDetail(item.slug) }
                                                        SmallActionChip(HeikaLocale.t("传包")) { onOpenPublish(item.id) }
                                                        Spacer(Modifier.weight(1f))
                                                        Surface(
                                                            shape = RoundedCornerShape(9.dp),
                                                            color = if (moreOpen) p.gold.copy(alpha = 0.14f) else p.surface,
                                                            border = BorderStroke(0.5.dp, if (moreOpen) p.gold.copy(alpha = 0.45f) else p.lineStrong),
                                                            modifier = Modifier.clickable {
                                                                expandedMoreAppId = if (moreOpen) null else item.id
                                                            },
                                                        ) {
                                                            Text(
                                                                "•••",
                                                                color = if (moreOpen) p.gold else p.ink2,
                                                                fontSize = 12.sp,
                                                                fontWeight = FontWeight.Bold,
                                                                style = TextStyle(fontFamily = LocalTextStyle.current.fontFamily, platformStyle = PlatformTextStyle(includeFontPadding = false)),
                                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                                            )
                                                        }
                                                    }

                                                    // 展开的更多操作面板（统一轻快微 Q 弹展开，极速模式自动退化为淡入淡出）
                                                    HeikaJellyExpandMenu(
                                                        visible = moreOpen,
                                                        transformOrigin = TransformOrigin(0.94f, 0f),
                                                        hapticOnExpand = true,
                                                    ) {
                                                        Column(
                                                            modifier = Modifier
                                                                .fillMaxWidth()
                                                                .clip(RoundedCornerShape(10.dp))
                                                                .background(p.surface.copy(alpha = 0.9f))
                                                                .border(0.5.dp, p.line, RoundedCornerShape(10.dp))
                                                                .padding(8.dp),
                                                            verticalArrangement = Arrangement.spacedBy(7.dp),
                                                        ) {
                                                            Row(
                                                                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                            ) {
                                                                SmallActionChip(HeikaLocale.t("复制引用")) {
                                                                    val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                                                    val md = "[$appTitle](https://www.heika.top/apps/${item.slug})"
                                                                    cm?.setPrimaryClip(ClipData.newPlainText("app_ref", md))
                                                                    HeikaNoticeBus.show(HeikaLocale.t("已复制《$appTitle》文章引用链接"))
                                                                    expandedMoreAppId = null
                                                                }
                                                                if (rev?.status == "pending_review") {
                                                                    SmallActionChip(HeikaLocale.t("撤回审核"), color = p.gold) {
                                                                        viewModel.withdrawRevision(rev.id)
                                                                        expandedMoreAppId = null
                                                                    }
                                                                }
                                                                if (githubUrl != null) {
                                                                    SmallActionChip(HeikaLocale.t("同步新版"), color = p.jade) {
                                                                        viewModel.syncGithubRelease(
                                                                            appId = item.id,
                                                                            appName = appTitle,
                                                                            repoUrl = githubUrl,
                                                                            isPublished = item.status == "published",
                                                                        )
                                                                        expandedMoreAppId = null
                                                                    }
                                                                }
                                                                SmallActionChip(HeikaLocale.t("巡检外链"), color = p.jade) {
                                                                    viewModel.checkChannelsHealth(item.id)
                                                                    expandedMoreAppId = null
                                                                }
                                                            }
                                                            Row(
                                                                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                            ) {
                                                                if (item.status == "published") {
                                                                    SmallActionChip(HeikaLocale.t("推送更新"), color = p.gold) {
                                                                        viewModel.pushUpdateNotice(item.id, appTitle)
                                                                        expandedMoreAppId = null
                                                                    }
                                                                }
                                                                SmallActionChip(if (item.status == "published") "暂停上架" else "重新上架") {
                                                                    viewModel.toggleAppStatus(item.id)
                                                                    expandedMoreAppId = null
                                                                }
                                                                SmallActionChip(HeikaLocale.t("应用转让")) {
                                                                    viewModel.setTransferAppId(item.id)
                                                                    expandedMoreAppId = null
                                                                }
                                                                SmallActionChip(HeikaLocale.t("删除应用"), color = p.danger) {
                                                                    viewModel.deleteApp(item.id)
                                                                    expandedMoreAppId = null
                                                                }
                                                            }
                                                        }
                                                    }

                                                    // 底部渠道健康状态胶囊（对齐网页端：纵向轻量排列，小圆点清晰标识）
                                                    if (item.channels.isNotEmpty()) {
                                                        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                                            item.channels.forEach { ch ->
                                                                val dotColor = if (ch.available) p.jade else p.gold
                                                                val statusText = if (ch.available) "正常" else "待核查"
                                                                Surface(
                                                                    shape = RoundedCornerShape(7.dp),
                                                                    color = p.surface.copy(alpha = 0.72f),
                                                                    border = BorderStroke(0.5.dp, p.line),
                                                                ) {
                                                                    Row(
                                                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                                                        verticalAlignment = Alignment.CenterVertically,
                                                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                                    ) {
                                                                        Box(
                                                                            Modifier
                                                                                .size(6.dp)
                                                                                .clip(CircleShape)
                                                                                .background(dotColor),
                                                                        )
                                                                        Text(
                                                                            "${ch.label} · $statusText",
                                                                            color = p.ink2,
                                                                            fontSize = 10.5.sp,
                                                                            lineHeight = 13.sp,
                                                                            style = TextStyle(fontFamily = LocalTextStyle.current.fontFamily, platformStyle = PlatformTextStyle(includeFontPadding = false)),
                                                                            maxLines = 1,
                                                                            overflow = TextOverflow.Ellipsis,
                                                                        )
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                            }
                            if (remainingAppsCount > 0) {
                                item(key = "my_apps_load_more") {
                                    // 仅当用户真正滑动到底部哨兵 item 进入视口时才自动增量加载 15 条，彻底杜绝首屏连环全量渲染
                                    LaunchedEffect(visibleAppsLimit, filteredApps.size) {
                                        visibleAppsLimit = (visibleAppsLimit + 15).coerceAtMost(filteredApps.size)
                                    }
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable { visibleAppsLimit = (visibleAppsLimit + 15).coerceAtMost(filteredApps.size) }
                                            .padding(vertical = 10.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            HeikaLocale.t("继续下滑自动加载（剩余 $remainingAppsCount 款）"),
                                            color = p.ink3,
                                            fontSize = 11.5.sp,
                                        )
                                    }
                                }
                            }
                        }

                        // 6. 转让与认领处理
                        if (ws.transfers.isNotEmpty()) {
                            item {
                                Surface(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    shape = RoundedCornerShape(14.dp),
                                    color = p.surface,
                                    border = BorderStroke(0.5.dp, p.line),
                                ) {
                                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Text(HeikaLocale.t("应用转让与认领"), color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                        ws.transfers.forEach { tr ->
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = p.surface2,
                                                border = BorderStroke(0.6.dp, p.line),
                                            ) {
                                                Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                                        Text(tr.appName, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                                        AppTier3Badge(tr.status)
                                                    }
                                                    Text("${tr.fromNickname} → ${tr.toNickname}", color = p.ink2, fontSize = 12.sp)
                                                    if (tr.reason.isNotBlank()) Text(tr.reason, color = p.ink3, fontSize = 11.sp)
                                                    if (tr.status in listOf("pending_recipient", "pending_owner")) {
                                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                            SmallActionChip(HeikaLocale.t("同意"), color = p.jade) { viewModel.respondTransfer(tr.id, "accept") }
                                                            SmallActionChip(HeikaLocale.t("拒绝"), color = p.danger) { viewModel.respondTransfer(tr.id, "reject") }
                                                            SmallActionChip(HeikaLocale.t("撤回")) { viewModel.respondTransfer(tr.id, "cancel") }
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
            }
        }

        com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop(
            hazeState = hazeState,
            visible = devScrolled,
            baseColor = p.bg,
            height = statusBarTop + 76.dp,
            modifier = Modifier.align(Alignment.TopCenter).zIndex(1f),
        )
        AppsShellHeader(
            hazeState = hazeState,
            showSearchButton = true,
            onSearch = onOpenDiscover,
            onPublish = { onOpenPublish(null) },
            onOpenCollections = { viewModel.openCollections() },
            onBackToMain = onBackToMain,
            onOpenMall = onOpenMall,
            modifier = Modifier.align(Alignment.TopCenter).statusBarsPadding().zIndex(2f),
        )

        // 编辑开发者资料弹窗
        if (state.editProfileOpen && state.workspace?.developer != null) {
            val dev = state.workspace!!.developer!!
            var name by remember(dev) { mutableStateOf(dev.name) }
            var bio by remember(dev) { mutableStateOf(dev.bio) }
            var site by remember(dev) { mutableStateOf(dev.websiteUrl.orEmpty()) }
            var email by remember { mutableStateOf("") }
            AppsGlassModal(onDismissRequest = { viewModel.setEditProfileOpen(false) }, hazeState = hazeState) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(HeikaLocale.t("编辑开发者资料"), color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text(HeikaLocale.t("团队名称")) }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = bio, onValueChange = { bio = it }, label = { Text(HeikaLocale.t("简介")) }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = site, onValueChange = { site = it }, label = { Text(HeikaLocale.t("主页链接")) }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text(HeikaLocale.t("联系邮箱（选填）")) }, modifier = Modifier.fillMaxWidth())
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        Text(HeikaLocale.t("取消"), color = p.ink2, modifier = Modifier.clickable { viewModel.setEditProfileOpen(false) }.padding(10.dp))
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = p.gold,
                            modifier = Modifier.clickable(enabled = !state.busy && name.isNotBlank()) {
                                viewModel.registerDeveloper(name.trim(), bio.trim(), site.trim(), email.trim())
                            },
                        ) {
                            Text(HeikaLocale.t("保存"), color = Color(0xFF0B0C0F), fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp))
                        }
                    }
                }
            }
        }

        // 发起应用转让弹窗
        state.transferAppId?.let { appId ->
            var reason by remember { mutableStateOf("") }
            AppsGlassModal(onDismissRequest = { viewModel.setTransferAppId(null) }, hazeState = hazeState) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(HeikaLocale.t("发起应用所有权转让"), color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    OutlinedTextField(
                        value = state.transferUserQuery,
                        onValueChange = { viewModel.searchTransferUsers(it) },
                        label = { Text(HeikaLocale.t("搜索接收方用户昵称")) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = reason,
                        onValueChange = { reason = it },
                        label = { Text(HeikaLocale.t("转让说明（选填）")) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    state.transferSearchResults.take(5).forEach { (uid, nick) ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .clickable { viewModel.initiateTransfer(appId, uid, reason) }
                                .padding(10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(nick, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                            Text(HeikaLocale.t("发起转让 →"), color = p.gold, fontSize = 12.sp)
                        }
                    }
                }
            }
        }

        state.syncedPrompt?.let { prompt ->
            AppsGlassModal(onDismissRequest = { viewModel.dismissSyncedPrompt() }, hazeState = hazeState) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(HeikaLocale.t("同步成功 · 推送更新提醒"), color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    val verHint = if (prompt.previousVersion != null) "v${prompt.previousVersion} → v${prompt.versionName}" else "v${prompt.versionName}"
                    Text(
                        HeikaLocale.t("《${prompt.appName}》已更新至新版（$verHint）。${if (prompt.changelogPreview.isNotBlank()) "\n\n更新摘要：${prompt.changelogPreview}" else ""}\n\n是否顺便向订阅用户推送更新提醒？"),
                        color = p.ink2,
                        fontSize = 13.sp,
                        lineHeight = 19.sp,
                    )
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        Text(
                            HeikaLocale.t("暂不推送"),
                            color = p.ink2,
                            fontSize = 13.sp,
                            modifier = Modifier.clickable { viewModel.dismissSyncedPrompt() }.padding(horizontal = 12.dp, vertical = 9.dp),
                        )
                        Surface(
                            shape = RoundedCornerShape(9.dp),
                            color = p.gold,
                            modifier = Modifier.clickable {
                                viewModel.dismissSyncedPrompt()
                                viewModel.pushUpdateNotice(prompt.appId, prompt.appName)
                            },
                        ) {
                            Text(
                                HeikaLocale.t("立即推送"),
                                color = p.primaryInk,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp),
                            )
                        }
                    }
                }
            }
        }

        if (state.collectionsOpen) {
            AppsCollectionsDialog(
                hazeState = hazeState,
                collections = state.collections,
                busy = state.collectionsBusy,
                onDismiss = { viewModel.closeCollections() },
                onCreate = { viewModel.createCollection(it) },
                onToggleApp = { cid, s -> viewModel.toggleCollectionApp(cid, s) },
                onDelete = { viewModel.deleteCollection(it) },
                onOpenDiscover = onOpenDiscover,
            )
        }
    }
}

@Composable
private fun DeveloperOnboardingCard(
    busy: Boolean,
    onSubmit: (String, String, String, String) -> Unit,
) {
    val p = rememberAppsPalette()
    var name by remember { mutableStateOf("") }
    var bio by remember { mutableStateOf("") }
    var site by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    Surface(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        shape = RoundedCornerShape(14.dp),
        color = p.surface,
        border = BorderStroke(0.7.dp, p.goldLine),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(HeikaLocale.t("入驻黑卡开发者中心"), color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            Text(HeikaLocale.t("创建你的开发者主页后即可发布应用、上传安装包并查看数据洞察。"), color = p.ink2, fontSize = 12.sp)
            OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text(HeikaLocale.t("开发者 / 团队名称")) }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = bio, onValueChange = { bio = it }, label = { Text(HeikaLocale.t("一句话简介")) }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = site, onValueChange = { site = it }, label = { Text(HeikaLocale.t("官网或 GitHub（选填）")) }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text(HeikaLocale.t("联系邮箱（选填）")) }, modifier = Modifier.fillMaxWidth())
            Surface(
                modifier = Modifier.fillMaxWidth().clickable(enabled = !busy && name.isNotBlank()) {
                    onSubmit(name.trim(), bio.trim(), site.trim(), email.trim())
                },
                shape = RoundedCornerShape(8.dp),
                color = p.gold,
            ) {
                Box(modifier = Modifier.padding(vertical = 12.dp), contentAlignment = Alignment.Center) {
                    Text(HeikaLocale.t("立即入驻"), color = Color(0xFF0B0C0F), fontSize = 14.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
private fun DevStatCol(value: String, label: String, modifier: Modifier = Modifier) {
    val p = rememberAppsPalette()
    Column(modifier = modifier, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(value, color = p.ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
        Text(label, color = p.ink3, fontSize = 11.sp)
    }
}

@Composable
private fun SmallActionChip(label: String, color: Color? = null, onClick: () -> Unit) {
    val p = rememberAppsPalette()
    Surface(
        shape = RoundedCornerShape(6.dp),
        color = p.surface2,
        border = BorderStroke(0.6.dp, p.lineStrong),
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        Text(label, color = color ?: p.ink, fontSize = 11.sp, lineHeight = 13.sp, style = TextStyle(fontFamily = LocalTextStyle.current.fontFamily, platformStyle = PlatformTextStyle(includeFontPadding = false)), modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp))
    }
}

@Composable
private fun DevTrendChart(
    points: List<DevAnalyticsPoint>,
    gold: Color,
    jade: Color,
    grid: Color,
) {
    val p = rememberAppsPalette()
    if (points.isEmpty()) {
        Box(modifier = Modifier.fillMaxWidth().height(110.dp), contentAlignment = Alignment.Center) {
            Text(HeikaLocale.t("暂无趋势数据"), color = p.ink3, fontSize = 12.sp)
        }
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(120.dp),
        ) {
            val maxVal = points.maxOf { maxOf(it.views, it.acquisitions) }.coerceAtLeast(1)
            val w = size.width
            val h = size.height
            (0..2).forEach { i ->
                val y = h * (i / 2f)
                drawLine(grid, Offset(0f, y), Offset(w, y), strokeWidth = 1f)
            }
            val step = if (points.size > 1) w / (points.size - 1) else w
            val viewPath = Path()
            val acqPath = Path()
            points.forEachIndexed { idx, pt ->
                val x = idx * step
                val vy = h - (pt.views.toFloat() / maxVal) * (h * 0.88f) - 4f
                val ay = h - (pt.acquisitions.toFloat() / maxVal) * (h * 0.88f) - 4f
                if (idx == 0) {
                    viewPath.moveTo(x, vy)
                    acqPath.moveTo(x, ay)
                } else {
                    viewPath.lineTo(x, vy)
                    acqPath.lineTo(x, ay)
                }
            }
            drawPath(
                viewPath,
                color = p.ink3.copy(alpha = 0.72f),
                style = Stroke(
                    width = 3f,
                    cap = StrokeCap.Round,
                    pathEffect = androidx.compose.ui.graphics.PathEffect.dashPathEffect(floatArrayOf(10f, 8f), 0f),
                ),
            )
            drawPath(acqPath, color = p.ink, style = Stroke(width = 4f, cap = StrokeCap.Round))
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(points.first().date.takeLast(5), color = p.ink3, fontSize = 10.sp)
            Text(points[points.size / 2].date.takeLast(5), color = p.ink3, fontSize = 10.sp)
            Text(points.last().date.takeLast(5), color = p.ink3, fontSize = 10.sp)
        }
    }
}
