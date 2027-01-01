package com.heika.nativeapp.feature.web

import com.heika.nativeapp.data.HeikaLocale
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslCertificate
import android.os.SystemClock
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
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
import androidx.compose.runtime.mutableLongStateOf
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
import androidx.compose.ui.zIndex
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.HeikaDownloadManager
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaBottomSheetHost
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaSharePayload
import com.heika.nativeapp.ui.LinkWarningPage
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.NativeEntityShareSheet
import dagger.hilt.android.lifecycle.HiltViewModel
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request

@HiltViewModel
class InAppBrowserViewModel @Inject constructor(
    private val appsRepo: AppsRepository,
) : ViewModel() {
    fun submitReport(url: String, reason: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { appsRepo.submitLinkReport(url, reason) }
                .onSuccess { HeikaNoticeBus.show(HeikaLocale.t("已收到你的举报，我们会尽快核查"), HeikaNoticeKind.SUCCESS) }
                .onFailure { err -> HeikaNoticeBus.show(err.message ?: HeikaLocale.t("举报提交失败，请登录后重试"), HeikaNoticeKind.ERROR) }
        }
    }
}

private data class BrowserSecurityInfo(
    val host: String,
    val isHttps: Boolean,
    val tlsProtocol: String? = null,
    val rttMs: Long? = null,
    val probeError: String? = null,
)

private object BrowserSecurityProbe {
    private val cache = ConcurrentHashMap<String, BrowserSecurityInfo>()
    private val client: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(4, TimeUnit.SECONDS)
            .readTimeout(4, TimeUnit.SECONDS)
            .callTimeout(4, TimeUnit.SECONDS)
            .followRedirects(true)
            .build()
    }

    private fun formatTlsProtocol(raw: String?): String? = when (raw) {
        "TLSv1.3" -> "TLS 1.3"
        "TLSv1.2" -> "TLS 1.2"
        "TLSv1.1" -> "TLS 1.1"
        "TLSv1" -> "TLS 1.0"
        "SSLv3" -> "SSL 3.0"
        null, "" -> null
        else -> raw
    }

    suspend fun probe(url: String): BrowserSecurityInfo? {
        val parsed = runCatching { Uri.parse(url.trim()) }.getOrNull() ?: return null
        val scheme = parsed.scheme?.lowercase().orEmpty()
        if (scheme != "http" && scheme != "https") return null
        val host = parsed.host?.removePrefix("www.").orEmpty().ifBlank { return null }
        val portPart = if (parsed.port > 0) ":${parsed.port}" else ""
        val cacheKey = "$scheme://$host$portPart"
        cache[cacheKey]?.let { return it }
        val isHttps = scheme == "https"
        return withContext(Dispatchers.IO) {
            try {
                val startNs = System.nanoTime()
                val req = Request.Builder().url(url).head().build()
                client.newCall(req).execute().use { resp ->
                    val rttMs = ((System.nanoTime() - startNs) / 1_000_000L).coerceAtLeast(1L)
                    val info = BrowserSecurityInfo(
                        host = host,
                        isHttps = isHttps,
                        tlsProtocol = formatTlsProtocol(resp.handshake?.tlsVersion?.javaName),
                        rttMs = rttMs,
                    )
                    cache[cacheKey] = info
                    info
                }
            } catch (ce: CancellationException) {
                throw ce
            } catch (t: Throwable) {
                BrowserSecurityInfo(
                    host = host,
                    isHttps = isHttps,
                    probeError = t.message?.take(80),
                )
            }
        }
    }
}

/**
 * 深度优化版微信风格沉浸式端内浏览器：
 * 1. 使用 HeikaWebViewPool 预热复用 WebView + 轻量 DNS 预热，大幅降低冷启动延迟；
 * 2. 彻底解耦 WebView 与实时 hazeSource GPU 截屏采样，滑动流畅不掉帧；
 * 3. 首帧（onPageCommitVisible）前铺设深浅主题底色与轻盈骨架，告别刺眼大白屏；
 * 4. 支持主帧失败 / 慢加载超时友好兜底（重试 / 外部浏览器打开）；
 * 5. 顶栏永久固定展示页面标题、TLS 加密协议与往返延迟；下滑仅收起底部迷你导航胶囊（后退 / 前进 / 刷新），上滑即时唤出；
 * 6. 点击「分享」拉起站内统一分享面板；点击「浏览器打开」真正离开黑卡时才弹出新版外部链接风险提示页。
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
    var canGoBack by remember(initialUrl) { mutableStateOf(false) }
    var canGoForward by remember(initialUrl) { mutableStateOf(false) }
    var needClearHistory by remember(initialUrl) { mutableStateOf(true) }
    var barsVisible by remember { mutableStateOf(true) }
    var moreOpen by remember { mutableStateOf(false) }
    var reportDialogOpen by remember { mutableStateOf(false) }
    var reportReason by remember { mutableStateOf("") }
    var externalWarningUrl by remember { mutableStateOf<String?>(null) }
    var sharePayload by remember { mutableStateOf<HeikaSharePayload?>(null) }
    var pendingSharePayload by remember { mutableStateOf<HeikaSharePayload?>(null) }
    var securityDialogOpen by remember { mutableStateOf(false) }
    var securityInfo by remember { mutableStateOf<BrowserSecurityInfo?>(null) }
    var sslCert by remember { mutableStateOf<SslCertificate?>(null) }
    var pageLoadStartMs by remember { mutableLongStateOf(0L) }
    var firstPaintMs by remember { mutableStateOf<Long?>(null) }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }

    val hostLabel = remember(currentUrl) {
        runCatching { Uri.parse(currentUrl).host?.removePrefix("www.").orEmpty() }.getOrDefault(currentUrl)
    }
    val isHttps = remember(currentUrl) { currentUrl.startsWith("https://", ignoreCase = true) }

    LaunchedEffect(currentUrl) {
        securityInfo = BrowserSecurityProbe.probe(currentUrl)
    }

    val activeProtocolLabel = when {
        !isHttps -> HeikaLocale.t("HTTP 未加密")
        securityInfo?.host == hostLabel && !securityInfo?.tlsProtocol.isNullOrBlank() -> securityInfo?.tlsProtocol.orEmpty()
        else -> "HTTPS"
    }
    val latencyLabelMs = securityInfo?.takeIf { it.host == hostLabel }?.rttMs ?: firstPaintMs
    val securitySubtitle = remember(isHttps, activeProtocolLabel, hostLabel, latencyLabelMs) {
        buildString {
            append(activeProtocolLabel)
            if (hostLabel.isNotBlank()) append(" · ").append(hostLabel)
            if (latencyLabelMs != null) append(" · ").append(latencyLabelMs).append("ms")
        }
    }

    fun launchSystemBrowser(url: String) {
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }.onFailure {
            HeikaNoticeBus.show(HeikaLocale.t("没有可用的系统浏览器"), HeikaNoticeKind.ERROR)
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

    LaunchedEffect(pendingSharePayload, moreOpen) {
        val pending = pendingSharePayload ?: return@LaunchedEffect
        if (!moreOpen) {
            delay(40L)
            sharePayload = pending
            pendingSharePayload = null
        }
    }

    BackHandler {
        val wv = webViewRef
        when {
            externalWarningUrl != null -> externalWarningUrl = null
            sharePayload != null -> sharePayload = null
            pendingSharePayload != null -> pendingSharePayload = null
            securityDialogOpen -> securityDialogOpen = false
            moreOpen -> moreOpen = false
            !needClearHistory && wv != null && wv.canGoBack() -> wv.goBack()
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

    val barBg = if (dark) Color(0xFF0C0F14) else Color(0xFFF8F7F4)
    val barInk = if (dark) Color(0xFFF2F4F7) else Color(0xFF16181C)
    val subInk = if (dark) Color.White.copy(alpha = 0.50f) else Color(0xFF16181C).copy(alpha = 0.52f)
    val capsuleBg = if (dark) Color(0xFF171B22).copy(alpha = 0.84f) else Color.White.copy(alpha = 0.88f)
    val capsuleBorder = if (dark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.10f)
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

    Box(Modifier.fillMaxSize().background(barBg)) {
        // 1. 网页主体层（完全脱离 hazeSource，保障 WebView 硬件渲染零掉帧）
        AndroidView(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .padding(top = 50.dp)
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
                    setDownloadListener { dlUrl, userAgent, contentDisposition, mimeType, _ ->
                        val currentTitle = pageTitle.ifBlank { this.title.orEmpty() }
                        if (dlUrl.startsWith("blob:", ignoreCase = true)) {
                            val guessedName = HeikaDownloadManager.guessCleanFileName(dlUrl, contentDisposition, mimeType)
                            evaluateJavascript(
                                HeikaDownloadManager.buildTriggerBlobDownloadJs(dlUrl, guessedName, mimeType.orEmpty()),
                                null,
                            )
                        } else {
                            HeikaDownloadManager.enqueueHttpDownload(
                                context = ctx,
                                url = dlUrl,
                                userAgent = userAgent,
                                contentDisposition = contentDisposition,
                                mimeType = mimeType,
                                pageTitle = currentTitle,
                                referer = currentUrl.ifBlank { this.url },
                            )
                        }
                    }
                    addJavascriptInterface(
                        HeikaDownloadManager.createJsBridge(ctx) { pageTitle },
                        HeikaDownloadManager.JS_BRIDGE_NAME,
                    )
                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView?, newProgress: Int) {
                            progress = newProgress
                            if (newProgress >= 85) pageCommitted = true
                            canGoBack = !needClearHistory && view?.canGoBack() == true
                            canGoForward = !needClearHistory && view?.canGoForward() == true
                        }

                        override fun onReceivedTitle(view: WebView?, title: String?) {
                            if (!title.isNullOrBlank()) pageTitle = title.take(60)
                        }
                    }
                    webViewClient = object : WebViewClient() {
                        override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                            if (!url.isNullOrBlank()) currentUrl = url
                            pageLoadStartMs = SystemClock.elapsedRealtime()
                            firstPaintMs = null
                            sslCert = view?.certificate
                            loadError = null
                            slowLoadHint = false
                            pageCommitted = false
                            barsVisible = true
                            canGoBack = !needClearHistory && view?.canGoBack() == true
                            canGoForward = !needClearHistory && view?.canGoForward() == true
                        }

                        override fun onPageCommitVisible(view: WebView?, url: String?) {
                            if (pageLoadStartMs > 0L && firstPaintMs == null) {
                                firstPaintMs = (SystemClock.elapsedRealtime() - pageLoadStartMs).coerceAtLeast(1L)
                            }
                            sslCert = view?.certificate
                            pageCommitted = true
                            canGoBack = !needClearHistory && view?.canGoBack() == true
                            canGoForward = !needClearHistory && view?.canGoForward() == true
                        }

                        override fun onPageFinished(view: WebView?, url: String?) {
                            if (!url.isNullOrBlank() && url != "about:blank" && view != null) {
                                if (needClearHistory) {
                                    view.clearHistory()
                                    needClearHistory = false
                                } else {
                                    val list = view.copyBackForwardList()
                                    if (list.size > 1 && list.getItemAtIndex(0)?.url == "about:blank") {
                                        view.clearHistory()
                                    }
                                }
                            }
                            sslCert = view?.certificate
                            pageCommitted = true
                            progress = 100
                            canGoBack = !needClearHistory && view?.canGoBack() == true
                            canGoForward = !needClearHistory && view?.canGoForward() == true
                            view?.evaluateJavascript(HeikaDownloadManager.buildBlobInterceptJs(), null)
                        }

                        override fun onReceivedError(
                            view: WebView?,
                            request: WebResourceRequest?,
                            error: WebResourceError?,
                        ) {
                            if (request?.isForMainFrame == true) {
                                loadError = error?.description?.toString()?.takeIf(String::isNotBlank) ?: HeikaLocale.t("网页加载失败，请检查网络或用外部浏览器打开")
                            }
                        }

                        override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                            val next = request?.url ?: return false
                            val scheme = next.scheme?.lowercase().orEmpty()
                            val nextStr = next.toString()
                            return when (scheme) {
                                "http", "https" -> false
                                "data" -> {
                                    HeikaDownloadManager.saveDataUrl(
                                        context = ctx,
                                        dataUrl = nextStr,
                                        fileName = HeikaDownloadManager.guessCleanFileName(nextStr, null, null),
                                        pageTitle = pageTitle,
                                    )
                                    true
                                }
                                "blob" -> {
                                    val guessedName = HeikaDownloadManager.guessCleanFileName(nextStr, null, null)
                                    view?.evaluateJavascript(
                                        HeikaDownloadManager.buildTriggerBlobDownloadJs(nextStr, guessedName, ""),
                                        null,
                                    )
                                    true
                                }
                                else -> {
                                    requestOpenExternal(nextStr)
                                    true
                                }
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
                .padding(top = 50.dp),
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
                    .padding(top = 50.dp, start = 24.dp, end = 24.dp),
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
                    Text(HeikaLocale.t("网页暂时打不开"), color = barInk, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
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
                            Text(HeikaLocale.t("重试"), color = barBg, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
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
                            Text(HeikaLocale.t("浏览器打开"), color = barInk, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
        }

        // 4. 永久固定的精致顶部标题栏（克制标题 + 完整安全锁 · 域名为主 · TLS 与延迟弱化展示）
        Column(
            Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .background(barBg.copy(alpha = if (dark) 0.96f else 0.98f))
                .statusBarsPadding(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
                    .padding(start = 15.dp, end = 100.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        text = pageTitle.ifBlank { hostLabel.ifBlank { HeikaLocale.t("网页") } },
                        color = barInk,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.Medium,
                        letterSpacing = (-0.1).sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .clickable { securityDialogOpen = true }
                            .padding(end = 6.dp, top = 1.dp, bottom = 1.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(
                            imageVector = if (isHttps) HeikaIcons.Locked else HeikaIcons.Warning,
                            contentDescription = if (isHttps) HeikaLocale.t("加密连接详情") else HeikaLocale.t("非加密连接详情"),
                            tint = if (isHttps) Color(0xFF34D399).copy(alpha = 0.90f) else Color(0xFFF59E0B),
                            modifier = Modifier.size(10.5.dp),
                        )
                        if (hostLabel.isNotBlank()) {
                            Text(
                                text = hostLabel,
                                color = if (isHttps) barInk.copy(alpha = 0.72f) else Color(0xFFF59E0B),
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                        }
                        val secondarySecurity = buildString {
                            if (hostLabel.isNotBlank()) append(" · ")
                            append(activeProtocolLabel)
                            if (latencyLabelMs != null) append(" · ").append(latencyLabelMs).append("ms")
                        }
                        Text(
                            text = secondarySecurity,
                            color = if (isHttps) subInk.copy(alpha = 0.80f) else Color(0xFFF59E0B).copy(alpha = 0.82f),
                            fontSize = 9.5.sp,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
            }
            if (progress in 1..99) {
                Box(Modifier.fillMaxWidth().height(1.5.dp).background(Color.Transparent)) {
                    Box(
                        Modifier
                            .fillMaxWidth(smoothProgress)
                            .fillMaxHeight()
                            .background(
                                Brush.horizontalGradient(
                                    listOf(
                                        barInk.copy(alpha = 0.35f),
                                        barInk.copy(alpha = 0.86f),
                                    ),
                                ),
                            ),
                    )
                }
            } else {
                HorizontalDivider(color = capsuleBorder.copy(alpha = 0.45f), thickness = 0.5.dp)
            }
        }

        // 5. 常驻右上角微信式悬浮胶囊 [ ••• | ✕ ]（统一磨砂质感与细腻描边）
        Row(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .statusBarsPadding()
                .padding(top = 10.dp, end = 12.dp)
                .height(30.dp)
                .clip(CircleShape)
                .background(capsuleBg)
                .border(0.6.dp, capsuleBorder, CircleShape),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier
                    .width(38.dp)
                    .height(30.dp)
                    .clickable { moreOpen = true },
                contentAlignment = Alignment.Center,
            ) {
                Icon(HeikaIcons.More, contentDescription = HeikaLocale.t("更多操作"), tint = barInk.copy(alpha = 0.90f), modifier = Modifier.size(16.dp))
            }
            Box(
                modifier = Modifier
                    .width(0.6.dp)
                    .height(14.dp)
                    .background(capsuleBorder),
            )
            Box(
                modifier = Modifier
                    .width(38.dp)
                    .height(30.dp)
                    .clickable(onClick = onClose),
                contentAlignment = Alignment.Center,
            ) {
                Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭网页"), tint = barInk.copy(alpha = 0.90f), modifier = Modifier.size(14.5.dp))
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
                MiniNavIcon(HeikaIcons.Back, HeikaLocale.t("后退"), enabled = canGoBack, tint = barInk) { webViewRef?.goBack() }
                MiniNavIcon(HeikaIcons.Forward, HeikaLocale.t("前进"), enabled = canGoForward, tint = barInk) { webViewRef?.goForward() }
                Box(Modifier.width(0.6.dp).height(16.dp).background(capsuleBorder))
                MiniNavIcon(HeikaIcons.Retry, HeikaLocale.t("刷新"), enabled = true, tint = barInk) { webViewRef?.reload() }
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
                        hostLabel.ifBlank { HeikaLocale.t("网页操作") },
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        BrowserActionTile(HeikaIcons.Share, HeikaLocale.t("分享"), Modifier.weight(1f)) {
                            val rawTitle = pageTitle.trim()
                            val isErrorTitle = loadError != null ||
                                rawTitle.isBlank() ||
                                rawTitle.equals("about:blank", ignoreCase = true) ||
                                rawTitle.contains("网页无法打开") ||
                                rawTitle.contains("网页暂时打不开") ||
                                rawTitle.contains("Webpage not available", ignoreCase = true) ||
                                rawTitle.contains("ERR_")
                            val cleanTitle = if (isErrorTitle) {
                                hostLabel.ifBlank { HeikaLocale.t("网页链接") }
                            } else {
                                rawTitle
                            }
                            val urlToShare = currentUrl.trim()
                            pendingSharePayload = HeikaSharePayload(
                                sheetTitle = "分享网页",
                                title = cleanTitle,
                                subtitle = hostLabel.ifBlank { urlToShare },
                                badge = if (isHttps) HeikaLocale.t("$activeProtocolLabel · 端内浏览器") else HeikaLocale.t("网页链接 · 端内浏览器"),
                                thumbUrl = null,
                                shareUrl = urlToShare,
                                shareText = if (cleanTitle == urlToShare) urlToShare else "$cleanTitle\n$urlToShare",
                                resourceType = "link",
                                resourceId = urlToShare,
                            )
                            requestDismiss()
                        }
                        BrowserActionTile(HeikaIcons.Copy, HeikaLocale.t("复制链接"), Modifier.weight(1f)) {
                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            cm.setPrimaryClip(ClipData.newPlainText(HeikaLocale.t("网页链接"), currentUrl))
                            requestDismiss()
                            HeikaNoticeBus.show(HeikaLocale.t("已复制链接"), HeikaNoticeKind.SUCCESS)
                        }
                        BrowserActionTile(HeikaIcons.Retry, HeikaLocale.t("刷新"), Modifier.weight(1f)) {
                            webViewRef?.reload()
                            requestDismiss()
                            HeikaNoticeBus.show(HeikaLocale.t("正在刷新网页"), HeikaNoticeKind.INFO)
                        }
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        BrowserActionTile(HeikaIcons.Upload, HeikaLocale.t("推荐为应用"), Modifier.weight(1f)) {
                            requestDismiss()
                            onRecommendAsApp(currentUrl)
                        }
                        BrowserActionTile(HeikaIcons.Warning, HeikaLocale.t("举报此链接"), Modifier.weight(1f)) {
                            requestDismiss()
                            reportDialogOpen = true
                        }
                        BrowserActionTile(HeikaIcons.OpenInNew, HeikaLocale.t("浏览器打开"), Modifier.weight(1f)) {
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
                title = { Text(HeikaLocale.t("举报此链接")) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(hostLabel, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                        OutlinedTextField(
                            value = reportReason,
                            onValueChange = { reportReason = it.take(300) },
                            placeholder = { Text(HeikaLocale.t("请描述问题（如欺诈、钓鱼、色情低俗）")) },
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
                    ) { Text(HeikaLocale.t("提交举报")) }
                },
                dismissButton = {
                    TextButton(onClick = { reportDialogOpen = false }) { Text(HeikaLocale.t("取消")) }
                },
            )
        }

        if (securityDialogOpen) {
            val activeInfo = securityInfo?.takeIf { it.host == hostLabel }
            val cert = sslCert
            val issuerText = cert?.issuedBy?.let { d ->
                listOfNotNull(d.cName?.takeIf(String::isNotBlank), d.oName?.takeIf(String::isNotBlank))
                    .distinct()
                    .joinToString(" · ")
                    .ifBlank { null }
            }
            val validUntilText = cert?.validNotAfterDate?.let { date ->
                runCatching { SimpleDateFormat("yyyy-MM-dd", Locale.getDefault()).format(date) }.getOrNull()
            }
            HeikaAlertDialog(
                onDismissRequest = { securityDialogOpen = false },
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(
                            imageVector = if (isHttps) HeikaIcons.Locked else HeikaIcons.Warning,
                            contentDescription = null,
                            tint = if (isHttps) Color(0xFF34D399) else Color(0xFFF59E0B),
                            modifier = Modifier.size(18.dp),
                        )
                        Text(if (isHttps) HeikaLocale.t("安全连接信息") else HeikaLocale.t("连接未加密"))
                    }
                },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        SecurityInfoRow(
                            label = HeikaLocale.t("加密协议"),
                            value = if (isHttps) {
                                activeInfo?.tlsProtocol?.let { "$it (HTTPS)" } ?: "HTTPS"
                            } else {
                                "HTTP（明文传输）"
                            },
                            valueColor = if (isHttps) Color(0xFF34D399) else Color(0xFFF59E0B),
                        )
                        SecurityInfoRow(label = HeikaLocale.t("主机域名"), value = hostLabel.ifBlank { currentUrl })
                        if (isHttps) {
                            SecurityInfoRow(
                                label = HeikaLocale.t("证书颁发者"),
                                value = issuerText ?: if (cert != null) "已由系统信任根校验" else "等待网页证书信息",
                            )
                            if (!validUntilText.isNullOrBlank()) {
                                SecurityInfoRow(label = HeikaLocale.t("有效期至"), value = validUntilText)
                            }
                        }
                        SecurityInfoRow(
                            label = HeikaLocale.t("往返延迟 (RTT)"),
                            value = activeInfo?.rttMs?.let { "${it} ms" } ?: if (activeInfo != null) "探测不可用" else "探测中…",
                        )
                        SecurityInfoRow(
                            label = HeikaLocale.t("首屏渲染耗时"),
                            value = firstPaintMs?.let { "${it} ms" } ?: HeikaLocale.t("加载中…"),
                        )
                    }
                },
                confirmButton = {
                    TextButton(onClick = { securityDialogOpen = false }) { Text(HeikaLocale.t("知道了")) }
                },
            )
        }

        sharePayload?.let { payload ->
            Box(Modifier.fillMaxSize().zIndex(50f)) {
                NativeEntityShareSheet(
                    payload = payload,
                    onDismiss = { sharePayload = null },
                )
            }
        }

        externalWarningUrl?.let { targetUrl ->
            Box(Modifier.fillMaxSize().zIndex(60f)) {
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
            if (slowHint) HeikaLocale.t("「$hostLabel」响应较慢，可继续等待或切换系统浏览器") else HeikaLocale.t("正在安全加载 $hostLabel…"),
            color = ink,
            fontSize = 12.sp,
        )
        if (slowHint) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    HeikaLocale.t("刷新重试"),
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
                    HeikaLocale.t("外部浏览器打开"),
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
private fun SecurityInfoRow(
    label: String,
    value: String,
    valueColor: Color = MaterialTheme.colorScheme.onBackground,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            text = label,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 12.sp,
            modifier = Modifier.width(88.dp),
        )
        Text(
            text = value,
            color = valueColor,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            modifier = Modifier.weight(1f),
        )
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
