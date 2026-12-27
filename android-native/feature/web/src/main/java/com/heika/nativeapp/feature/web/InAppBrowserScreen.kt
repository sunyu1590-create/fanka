package com.heika.nativeapp.feature.web

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaBottomSheetHost
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.LinkWarningPage
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import javax.inject.Inject
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@HiltViewModel
class InAppBrowserViewModel @Inject constructor(
    private val appsRepo: AppsRepository,
) : ViewModel() {
    fun submitReport(url: String, reason: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { appsRepo.submitLinkReport(url, reason) }
                .onSuccess { HeikaNoticeBus.show("已收到你的举报，我们会尽快核查", HeikaNoticeKind.SUCCESS) }
                .onFailure { err -> HeikaNoticeBus.show(err.message ?: "举报提交失败，请登录后重试", HeikaNoticeKind.ERROR) }
        }
    }
}

/**
 * 深度优化版微信风格沉浸式端内浏览器：
 * 1. 使用 HeikaWebViewPool 预热复用 WebView + 轻量 DNS 预热，大幅降低冷启动延迟；
 * 2. 彻底解耦 WebView 与实时 hazeSource GPU 截屏采样，滑动流畅不掉帧；
 * 3. 首帧（onPageCommitVisible）前铺设深浅主题底色与轻盈骨架，告别刺眼大白屏；
 * 4. 支持主帧失败 / 慢加载超时友好兜底（重试 / 外部浏览器打开）；
 * 5. 下滑网页自动收起顶栏与底部迷你导航胶囊（后退 / 前进 / 刷新），上滑即时唤出；
 * 6. 点击「浏览器打开」真正离开黑卡时才弹出新版外部链接风险提示页。
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun InAppBrowserScreen(
    initialUrl: String,
    initialTitle: String = "",
    requireExternalWarning: Boolean = true,
    onClose: () -> Unit,
    onRecommendAsApp: (String) -> Unit = {},
    viewModel: InAppBrowserViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val dark = LocalHeikaDark.current

    var currentUrl by remember(initialUrl) { mutableStateOf(initialUrl.trim()) }
    var pageTitle by remember(initialUrl, initialTitle) {
        mutableStateOf(initialTitle.ifBlank { runCatching { Uri.parse(initialUrl).host.orEmpty() }.getOrDefault("") })
    }
    var progress by remember { mutableIntStateOf(0) }
    var pageCommitted by remember(initialUrl) { mutableStateOf(false) }
    var loadError by remember(initialUrl) { mutableStateOf<String?>(null) }
    var slowLoadHint by remember(initialUrl) { mutableStateOf(false) }
    var canGoBack by remember { mutableStateOf(false) }
    var canGoForward by remember { mutableStateOf(false) }
    var barsVisible by remember { mutableStateOf(true) }
    var moreOpen by remember { mutableStateOf(false) }
    var reportDialogOpen by remember { mutableStateOf(false) }
    var reportReason by remember { mutableStateOf("") }
    var externalWarningUrl by remember { mutableStateOf<String?>(null) }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }

    val hostLabel = remember(currentUrl) {
        runCatching { Uri.parse(currentUrl).host?.removePrefix("www.").orEmpty() }.getOrDefault(currentUrl)
    }
    val isHttps = remember(currentUrl) { currentUrl.startsWith("https://", ignoreCase = true) }

    fun launchSystemBrowser(url: String) {
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }.onFailure {
            HeikaNoticeBus.show("没有可用的系统浏览器", HeikaNoticeKind.ERROR)
        }
    }

    fun requestOpenExternal(url: String) {
        if (requireExternalWarning) {
            externalWarningUrl = url
        } else {
            launchSystemBrowser(url)
        }
    }

    LaunchedEffect(initialUrl) {
        HeikaWebViewPool.preconnect(initialUrl)
    }

    LaunchedEffect(progress, pageCommitted, loadError, currentUrl) {
        slowLoadHint = false
        if (!pageCommitted && loadError == null && progress < 85) {
            delay(10_000L)
            if (!pageCommitted && loadError == null) {
                slowLoadHint = true
            }
        }
    }

    BackHandler {
        val wv = webViewRef
        when {
            externalWarningUrl != null -> externalWarningUrl = null
            moreOpen -> moreOpen = false
            wv != null && wv.canGoBack() -> wv.goBack()
            else -> onClose()
        }
    }

    DisposableEffect(context) {
        onDispose {
            webViewRef?.let { wv ->
                HeikaWebViewPool.recycle(context, wv)
                webViewRef = null
            }
        }
    }

    val barBg = if (dark) Color(0xFF0E1014) else Color(0xFFF6F4EF)
    val barInk = if (dark) Color(0xFFF6F4EF) else Color(0xFF16181C)
    val subInk = if (dark) Color.White.copy(alpha = 0.56f) else Color(0xFF16181C).copy(alpha = 0.55f)
    val capsuleBg = if (dark) Color(0xFF1A1E26).copy(alpha = 0.78f) else Color.White.copy(alpha = 0.84f)
    val capsuleBorder = if (dark) Color.White.copy(alpha = 0.18f) else Color.Black.copy(alpha = 0.11f)
    val smoothProgress by animateFloatAsState(
        targetValue = (progress / 100f).coerceIn(0f, 1f),
        animationSpec = tween(durationMillis = 180, easing = LinearEasing),
        label = "browser_progress",
    )
    val webAlpha by animateFloatAsState(
        targetValue = if (pageCommitted || progress >= 72) 1f else 0f,
        animationSpec = tween(durationMillis = 220),
        label = "browser_web_fade",
    )
    val topBarInset by animateDpAsState(
        targetValue = if (barsVisible) 52.dp else 0.dp,
        animationSpec = tween(durationMillis = 210),
        label = "browser_top_collapse",
    )

    Box(Modifier.fillMaxSize().background(barBg)) {
        // 1. 网页主体层（完全脱离 hazeSource，保障 WebView 硬件渲染零掉帧）
        AndroidView(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .padding(top = topBarInset)
                .alpha(webAlpha),
            factory = { ctx ->
                HeikaWebViewPool.acquire(ctx, dark).apply {
                    setOnScrollChangeListener { _, _, scrollY, _, oldScrollY ->
                        val dy = scrollY - oldScrollY
                        if (scrollY <= 24) {
                            barsVisible = true
                        } else if (dy > 26 && barsVisible) {
                            barsVisible = false
                        } else if (dy < -16 && !barsVisible) {
                            barsVisible = true
                        }
                    }
                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView?, newProgress: Int) {
                            progress = newProgress
                            if (newProgress >= 85) pageCommitted = true
                            canGoBack = view?.canGoBack() == true
                            canGoForward = view?.canGoForward() == true
                        }

                        override fun onReceivedTitle(view: WebView?, title: String?) {
                            if (!title.isNullOrBlank()) pageTitle = title.take(60)
                        }
                    }
                    webViewClient = object : WebViewClient() {
                        override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                            if (!url.isNullOrBlank()) currentUrl = url
                            loadError = null
                            slowLoadHint = false
                            pageCommitted = false
                            barsVisible = true
                            canGoBack = view?.canGoBack() == true
                            canGoForward = view?.canGoForward() == true
                        }

                        override fun onPageCommitVisible(view: WebView?, url: String?) {
                            pageCommitted = true
                            canGoBack = view?.canGoBack() == true
                            canGoForward = view?.canGoForward() == true
                        }

                        override fun onPageFinished(view: WebView?, url: String?) {
                            if (!url.isNullOrBlank() && url != "about:blank" && view != null) {
                                val list = view.copyBackForwardList()
                                if (list.size > 1 && list.getItemAtIndex(0)?.url == "about:blank") {
                                    view.clearHistory()
                                }
                            }
                            pageCommitted = true
                            progress = 100
                            canGoBack = view?.canGoBack() == true
                            canGoForward = view?.canGoForward() == true
                        }

                        override fun onReceivedError(
                            view: WebView?,
                            request: WebResourceRequest?,
                            error: WebResourceError?,
                        ) {
                            if (request?.isForMainFrame == true) {
                                loadError = error?.description?.toString()?.takeIf(String::isNotBlank) ?: "网页加载失败，请检查网络或用外部浏览器打开"
                            }
                        }

                        override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                            val next = request?.url ?: return false
                            val scheme = next.scheme?.lowercase().orEmpty()
                            return if (scheme == "http" || scheme == "https") {
                                false
                            } else {
                                requestOpenExternal(next.toString())
                                true
                            }
                        }
                    }
                    loadUrl(initialUrl)
                    webViewRef = this
                }
            },
            update = { wv ->
                HeikaWebViewPool.applyThemeBackground(wv, dark)
            },
        )

        // 2. 首帧前主题匹配骨架占位，彻底消除深色模式大白屏闪烁
        AnimatedVisibility(
            visible = !pageCommitted && loadError == null && progress < 72,
            enter = fadeIn(tween(120)),
            exit = fadeOut(tween(220)),
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .padding(top = 52.dp),
        ) {
            BrowserLoadingSkeleton(
                dark = dark,
                hostLabel = hostLabel,
                slowHint = slowLoadHint,
                onRetry = {
                    loadError = null
                    slowLoadHint = false
                    webViewRef?.reload()
                },
                onOpenExternal = { requestOpenExternal(currentUrl) },
            )
        }

        // 3. 主帧加载失败友好兜底卡
        if (loadError != null) {
            Box(
                Modifier
                    .fillMaxSize()
                    .background(barBg)
                    .statusBarsPadding()
                    .padding(top = 52.dp, start = 24.dp, end = 24.dp),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(20.dp))
                        .background(if (dark) Color(0xFF151921) else Color.White)
                        .border(0.75.dp, capsuleBorder, RoundedCornerShape(20.dp))
                        .padding(horizontal = 22.dp, vertical = 24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Icon(HeikaIcons.Warning, null, tint = Color(0xFFF59E0B), modifier = Modifier.size(28.dp))
                    Text("网页暂时打不开", color = barInk, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        loadError.orEmpty(),
                        color = subInk,
                        fontSize = 12.5.sp,
                        lineHeight = 18.sp,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Box(
                            Modifier
                                .weight(1f)
                                .height(42.dp)
                                .clip(CircleShape)
                                .background(barInk)
                                .clickable {
                                    loadError = null
                                    webViewRef?.reload()
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("重试", color = barBg, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Box(
                            Modifier
                                .weight(1f)
                                .height(42.dp)
                                .clip(CircleShape)
                                .border(0.75.dp, capsuleBorder, CircleShape)
                                .clickable { requestOpenExternal(currentUrl) },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("浏览器打开", color = barInk, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
        }

        // 4. 可自动收起的沉浸式顶部标题栏
        AnimatedVisibility(
            visible = barsVisible,
            enter = slideInVertically(tween(200)) { -it } + fadeIn(tween(180)),
            exit = slideOutVertically(tween(180)) { -it } + fadeOut(tween(140)),
            modifier = Modifier.align(Alignment.TopCenter),
        ) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .background(barBg.copy(alpha = if (dark) 0.94f else 0.96f))
                    .statusBarsPadding(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(52.dp)
                        .padding(start = 14.dp, end = 104.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                        Text(
                            text = pageTitle.ifBlank { hostLabel.ifBlank { "网页" } },
                            color = barInk,
                            fontSize = 14.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(
                                imageVector = if (isHttps) HeikaIcons.Locked else HeikaIcons.Warning,
                                contentDescription = if (isHttps) "HTTPS 加密" else "非加密连接",
                                tint = if (isHttps) Color(0xFF34D399) else Color(0xFFF59E0B),
                                modifier = Modifier.size(11.dp),
                            )
                            Text(
                                text = if (isHttps) hostLabel else "非加密 · $hostLabel",
                                color = if (isHttps) subInk else Color(0xFFF59E0B),
                                fontSize = 10.5.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
                if (progress in 1..99) {
                    Box(Modifier.fillMaxWidth().height(2.dp).background(Color.Transparent)) {
                        Box(
                            Modifier
                                .fillMaxWidth(smoothProgress)
                                .fillMaxHeight()
                                .background(
                                    Brush.horizontalGradient(
                                        listOf(
                                            barInk.copy(alpha = 0.45f),
                                            barInk.copy(alpha = 0.92f),
                                        ),
                                    ),
                                ),
                        )
                    }
                } else {
                    HorizontalDivider(color = capsuleBorder.copy(alpha = 0.5f), thickness = 0.5.dp)
                }
            }
        }

        // 5. 常驻右上角微信式悬浮胶囊 [ ••• | ✕ ]（即便顶栏自动收起也随时可点）
        Row(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .statusBarsPadding()
                .padding(top = 10.dp, end = 12.dp)
                .height(32.dp)
                .clip(CircleShape)
                .background(capsuleBg)
                .border(0.75.dp, capsuleBorder, CircleShape),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .width(40.dp)
                    .height(32.dp)
                    .clickable { moreOpen = true },
                contentAlignment = Alignment.Center,
            ) {
                Icon(HeikaIcons.More, contentDescription = "更多操作", tint = barInk, modifier = Modifier.size(18.dp))
            }
            Box(
                modifier = Modifier
                    .width(0.75.dp)
                    .height(16.dp)
                    .background(capsuleBorder),
            )
            Box(
                modifier = Modifier
                    .width(40.dp)
                    .height(32.dp)
                    .clickable(onClick = onClose),
                contentAlignment = Alignment.Center,
            ) {
                Icon(HeikaIcons.Close, contentDescription = "关闭网页", tint = barInk, modifier = Modifier.size(16.dp))
            }
        }

        // 6. 多页浏览时自动浮现的底部沉浸导航小胶囊（下滑自动隐藏）
        AnimatedVisibility(
            visible = barsVisible && (canGoBack || canGoForward),
            enter = slideInVertically(tween(200)) { it } + fadeIn(tween(180)),
            exit = slideOutVertically(tween(180)) { it } + fadeOut(tween(140)),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(bottom = 14.dp),
        ) {
            Row(
                modifier = Modifier
                    .height(42.dp)
                    .clip(CircleShape)
                    .background(capsuleBg)
                    .border(0.75.dp, capsuleBorder, CircleShape)
                    .padding(horizontal = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                MiniNavIcon(HeikaIcons.Back, "后退", enabled = canGoBack, tint = barInk) { webViewRef?.goBack() }
                MiniNavIcon(HeikaIcons.Forward, "前进", enabled = canGoForward, tint = barInk) { webViewRef?.goForward() }
                Box(Modifier.width(0.6.dp).height(16.dp).background(capsuleBorder))
                MiniNavIcon(HeikaIcons.Retry, "刷新", enabled = true, tint = barInk) { webViewRef?.reload() }
            }
        }

        // 7. 「•••」液态玻璃操作面板
        HeikaBottomSheetHost(visible = moreOpen, onDismiss = { moreOpen = false }) { requestDismiss ->
            HeikaLiquidGlassBox(
                hazeState = null,
                tier = LiquidGlassTier.Menu,
                shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
                tintAlpha = if (dark) 0.88f else 0.94f,
                modifier = Modifier.fillMaxWidth().navigationBarsPadding(),
                contentPadding = PaddingValues(horizontal = 18.dp, vertical = 18.dp),
            ) {
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        hostLabel.ifBlank { "网页操作" },
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        BrowserActionTile(HeikaIcons.Share, "分享", Modifier.weight(1f)) {
                            requestDismiss()
                            val send = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, "$pageTitle\n$currentUrl")
                            }
                            runCatching { context.startActivity(Intent.createChooser(send, "分享链接")) }
                                .onSuccess { HeikaNoticeBus.show("已唤起系统分享", HeikaNoticeKind.SUCCESS) }
                                .onFailure { HeikaNoticeBus.show("分享失败，已复制链接", HeikaNoticeKind.INFO) }
                        }
                        BrowserActionTile(HeikaIcons.Copy, "复制链接", Modifier.weight(1f)) {
                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            cm.setPrimaryClip(ClipData.newPlainText("网页链接", currentUrl))
                            requestDismiss()
                            HeikaNoticeBus.show("已复制链接", HeikaNoticeKind.SUCCESS)
                        }
                        BrowserActionTile(HeikaIcons.Retry, "刷新", Modifier.weight(1f)) {
                            webViewRef?.reload()
                            requestDismiss()
                            HeikaNoticeBus.show("正在刷新网页", HeikaNoticeKind.INFO)
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        BrowserActionTile(HeikaIcons.Upload, "推荐为应用", Modifier.weight(1f)) {
                            requestDismiss()
                            onRecommendAsApp(currentUrl)
                        }
                        BrowserActionTile(HeikaIcons.Warning, "举报此链接", Modifier.weight(1f)) {
                            requestDismiss()
                            reportDialogOpen = true
                        }
                        BrowserActionTile(HeikaIcons.OpenInNew, "浏览器打开", Modifier.weight(1f)) {
                            requestDismiss()
                            requestOpenExternal(currentUrl)
                        }
                    }
                    Spacer(Modifier.height(4.dp))
                }
            }
        }

        if (reportDialogOpen) {
            HeikaAlertDialog(
                onDismissRequest = { reportDialogOpen = false },
                title = { Text("举报此链接") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(hostLabel, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                        OutlinedTextField(
                            value = reportReason,
                            onValueChange = { reportReason = it.take(300) },
                            placeholder = { Text("请描述问题（如欺诈、钓鱼、色情低俗）") },
                            minLines = 2,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                },
                confirmButton = {
                    TextButton(
                        enabled = reportReason.trim().length >= 2,
                        onClick = {
                            val r = reportReason.trim()
                            reportReason = ""
                            reportDialogOpen = false
                            viewModel.submitReport(currentUrl, r)
                        },
                    ) { Text("提交举报") }
                },
                dismissButton = {
                    TextButton(onClick = { reportDialogOpen = false }) { Text("取消") }
                },
            )
        }

        externalWarningUrl?.let { targetUrl ->
            LinkWarningPage(
                url = targetUrl,
                onDismiss = { externalWarningUrl = null },
                confirmActionLabel = "继续用浏览器打开",
                dismissActionLabel = "留在黑卡",
                onConfirmOpenExternal = { launchSystemBrowser(targetUrl) },
            )
        }
    }
}

@Composable
private fun BrowserLoadingSkeleton(
    dark: Boolean,
    hostLabel: String,
    slowHint: Boolean,
    onRetry: () -> Unit,
    onOpenExternal: () -> Unit,
) {
    val bg = if (dark) Color(0xFF0E1014) else Color(0xFFF6F4EF)
    val base = if (dark) Color.White.copy(alpha = 0.06f) else Color.Black.copy(alpha = 0.05f)
    val highlight = if (dark) Color.White.copy(alpha = 0.13f) else Color.Black.copy(alpha = 0.10f)
    val ink = if (dark) Color.White.copy(alpha = 0.62f) else Color(0xFF16181C).copy(alpha = 0.56f)
    val transition = rememberInfiniteTransition(label = "browser_skeleton")
    val shimmer by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(1100, easing = LinearEasing), RepeatMode.Reverse),
        label = "browser_shimmer",
    )
    val barColor = androidx.compose.ui.graphics.lerp(base, highlight, shimmer)
    Column(
        Modifier
            .fillMaxSize()
            .background(bg)
            .padding(horizontal = 20.dp, vertical = 22.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Box(Modifier.fillMaxWidth(0.56f).height(22.dp).clip(RoundedCornerShape(8.dp)).background(barColor))
        Box(Modifier.fillMaxWidth(0.88f).height(14.dp).clip(RoundedCornerShape(7.dp)).background(barColor))
        Box(Modifier.fillMaxWidth(0.72f).height(14.dp).clip(RoundedCornerShape(7.dp)).background(barColor))
        Spacer(Modifier.height(6.dp))
        Box(Modifier.fillMaxWidth().height(168.dp).clip(RoundedCornerShape(16.dp)).background(barColor))
        Box(Modifier.fillMaxWidth(0.92f).height(14.dp).clip(RoundedCornerShape(7.dp)).background(barColor))
        Box(Modifier.fillMaxWidth(0.78f).height(14.dp).clip(RoundedCornerShape(7.dp)).background(barColor))
        Spacer(Modifier.height(10.dp))
        Text(
            if (slowHint) "「$hostLabel」响应较慢，可继续等待或切换系统浏览器" else "正在安全加载 $hostLabel…",
            color = ink,
            fontSize = 12.sp,
        )
        if (slowHint) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "刷新重试",
                    color = if (dark) Color(0xFF0E1014) else Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(if (dark) Color(0xFFF6F4EF) else Color(0xFF16181C))
                        .clickable(onClick = onRetry)
                        .padding(horizontal = 14.dp, vertical = 7.dp),
                )
                Text(
                    "外部浏览器打开",
                    color = ink,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier
                        .clip(CircleShape)
                        .border(0.75.dp, ink.copy(alpha = 0.35f), CircleShape)
                        .clickable(onClick = onOpenExternal)
                        .padding(horizontal = 14.dp, vertical = 7.dp),
                )
            }
        }
    }
}

@Composable
private fun MiniNavIcon(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    description: String,
    enabled: Boolean,
    tint: Color,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .size(34.dp)
            .clip(CircleShape)
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, description, tint = tint.copy(alpha = if (enabled) 1f else 0.32f), modifier = Modifier.size(16.dp))
    }
}

@Composable
private fun BrowserActionTile(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(if (dark) Color.White.copy(alpha = 0.07f) else Color.Black.copy(alpha = 0.05f))
            .border(0.6.dp, if (dark) Color.White.copy(alpha = 0.12f) else Color.Black.copy(alpha = 0.08f), RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp, horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Icon(icon, contentDescription = label, tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(19.dp))
        Text(label, color = MaterialTheme.colorScheme.onBackground, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
