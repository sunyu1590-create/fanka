package com.heika.lite

import android.Manifest
import android.app.Activity
import android.app.DownloadManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import android.net.http.SslError
import org.json.JSONObject
import java.util.UUID

class MainActivity : ComponentActivity(), LiteBridge.Callbacks {

    private val prefs by lazy { (application as HeikaLiteApp).prefs }
    private val diagnostics by lazy { (application as HeikaLiteApp).diagnostics }
    private val mainHandler = Handler(Looper.getMainLooper())

    private var outerRoot: FrameLayout? = null
    private var root: FrameLayout? = null
    private var webView: WebView? = null
    private var bridge: LiteBridge? = null
    private var recoveryOverlay: View? = null
    private var loadingOverlay: View? = null
    private var splashOverlay: LiteSplashOverlay? = null
    private var offlineBanner: TextView? = null
    private var lastTopInsetPx: Int = 0
    private var lastNavBottomPx: Int = 0

    private var webContentVisible = false
    private var lastSafePath: String = "/"
    private var pendingBackRequestId: String? = null
    private var backTimeout: Runnable? = null
    private var pendingFileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingCameraUri: Uri? = null
    private var pendingPermissionRequestId: String? = null

    private var rendererRestartCount = 0
    private var rendererRestartWindowStart = 0L
    private var currentDownloadRequestId: String? = null

    private val trustedScheme = "https"
    private val trustedHosts = BuildConfig.WEB_APP_HOSTS.split(',').map { it.trim().lowercase() }
    private val trustedPort = 443
    private val homeUrl = BuildConfig.WEB_APP_URL

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val requestId = pendingPermissionRequestId
        pendingPermissionRequestId = null
        if (requestId != null) {
            val enabled = areNotificationsEnabled()
            bridge?.completePermissionRequest(requestId, granted, enabled)
            bridge?.emit("notifications.changed", JSONObject()
                .put("granted", granted).put("enabled", enabled))
        }
    }

    private val filePickerLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = pendingFileCallback
        val cameraUri = pendingCameraUri
        pendingFileCallback = null
        pendingCameraUri = null
        if (callback == null) return@registerForActivityResult
        if (result.resultCode != Activity.RESULT_OK) {
            callback.onReceiveValue(null)
            return@registerForActivityResult
        }
        val data = result.data
        val uris = if (data != null) collectUris(data) else emptyList()
        val resolved = if (uris.isNotEmpty()) {
            uris.forEach { uri ->
                runCatching {
                    contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
            }
            uris
        } else if (cameraUri != null) {
            listOf(cameraUri)
        } else {
            emptyList()
        }
        if (resolved.isEmpty()) {
            callback.onReceiveValue(null)
        } else {
            LiteUploadHelper.processSelectedUrisAsync(this, resolved) { processed ->
                callback.onReceiveValue(processed)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        LiteRuntimeState.restore(this)
        prefs.clearLegacyLastRoute()
        diagnostics.record("activity_create")

        val outer = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(MATCH, MATCH)
            setBackgroundColor(backgroundColorForTheme())
        }
        val webHost = FrameLayout(this).apply {
            layoutParams = FrameLayout.LayoutParams(MATCH, MATCH)
            setBackgroundColor(backgroundColorForTheme())
        }
        outer.addView(webHost)
        outerRoot = outer
        root = webHost
        setContentView(outer)
        applySystemBarPadding(outer, webHost)

        registerBackCallback()
        val hasCustomSplash = maybeShowCustomSplash(savedInstanceState)
        createWebView(showFallbackLoading = !hasCustomSplash)
        // 确保自定义开屏始终盖在 WebView 之上
        splashOverlay?.bringToFront()
        observeNetwork()
        mainHandler.postDelayed({
            if (!isFinishing && !isDestroyed) {
                LiteSplashStore.syncInBackground(this, BuildConfig.WEB_APP_ORIGIN, diagnostics)
            }
        }, 1500L)
    }

    // ---------- WebView ----------

    private fun createWebView(showFallbackLoading: Boolean) {
        val container = root ?: return
        val accelerated = LiteRuntimeState.effectiveMode != PerformanceMode.ULTRA_LIGHT
        val view = LiteWebViewFactory.create(this, accelerated)
        webView = view
        webContentVisible = false

        val origin = Uri.parse(BuildConfig.WEB_APP_ORIGIN)
        val newBridge = LiteBridge(
            webView = view,
            trustedScheme = trustedScheme,
            trustedHosts = trustedHosts,
            trustedPort = trustedPort,
            diagnostics = diagnostics,
            deviceInfoProvider = { deviceSnapshot() },
            callbacks = this
        )
        bridge = newBridge
        newBridge.install()

        view.webViewClient = createWebViewClient()
        view.webChromeClient = createChromeClient()
        view.setDownloadListener { url, _, contentDisposition, mimeType, _ ->
            handleDownload(url, mimeType, contentDisposition)
        }
        view.setOnLongClickListener { handleWebLongClick(view) }

        container.addView(view, FrameLayout.LayoutParams(MATCH, MATCH))
        if (showFallbackLoading) {
            showLoadingOverlay()
        }

        // 取消上次路由与 WebView 历史栈恢复：冷启动默认直达首页，仅响应快捷入口或可信深链。
        val target = safeStartUrl()
        view.loadUrl(target)

        val budgetMb = currentCacheBudgetMb()
        LiteWebViewFactory.applyCacheBudgetAsync(view, budgetMb, cacheDir) { beforeBytes, evicted ->
            if (evicted) {
                diagnostics.record("cache_budget_evicted_mb", beforeBytes / (1024L * 1024L))
            }
        }
        diagnostics.record(if (accelerated) "webview_accelerated" else "webview_lite_rendering")
    }

    private fun currentCacheBudgetMb(): Int =
        LiteWebViewFactory.budgetMbForMode(LiteRuntimeState.effectiveMode, prefs.cacheBudgetMb)

    private fun safeStartUrl(): String {
        val shortcutRoute = intent?.getStringExtra("heika_route")?.trim()
        if (!shortcutRoute.isNullOrEmpty() && shortcutRoute.startsWith("/") && !shortcutRoute.startsWith("//")) {
            return homeUrl.trimEnd('/') + shortcutRoute
        }
        val deepLink = intent?.data
        if (deepLink != null && isTrustedUrl(deepLink)) {
            val path = deepLink.encodedPath ?: "/"
            if (path.startsWith("/")) return homeUrl.trimEnd('/') + path + (deepLink.encodedQuery?.let { "?$it" } ?: "")
        }
        return homeUrl
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val route = intent.getStringExtra("heika_route")?.trim()
        if (!route.isNullOrEmpty() && route.startsWith("/") && !route.startsWith("//")) {
            webView?.loadUrl(homeUrl.trimEnd('/') + route)
            return
        }
        val deepLink = intent.data
        if (deepLink != null && isTrustedUrl(deepLink)) {
            webView?.loadUrl(deepLink.toString())
        }
    }

    private fun createWebViewClient(): WebViewClient = object : WebViewClient() {

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            if (isTrustedUrl(url)) return false
            // 外部链接一律交给系统浏览器，外部页面永远拿不到敏感 Bridge。
            openExternal(url)
            return true
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
            val uri = runCatching { Uri.parse(url) }.getOrNull()
            webContentVisible = false
            if (uri != null && isTrustedUrl(uri)) {
                val path = (uri.encodedPath ?: "/") + (uri.encodedQuery?.let { "?$it" } ?: "")
                lastSafePath = path
            }
        }

        override fun onPageCommitVisible(view: WebView, url: String?) {
            webContentVisible = true
            hideLoadingOverlay()
            hideRecoveryOverlay()
            injectSafeAreaBridge(view)
            diagnostics.record("web_content_visible")
        }

        override fun onPageFinished(view: WebView, url: String?) {
            diagnostics.record("web_page_finished")
            injectSafeAreaBridge(view)
            mainHandler.postDelayed({ webView?.let { injectSafeAreaBridge(it) } }, 600L)
            if (!webContentVisible) hideLoadingOverlay()
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (!request.isForMainFrame) {
                diagnostics.record("web_resource_error", error.errorCode.toLong())
                return
            }
            if (error.errorCode == ERROR_HOST_LOOKUP || error.errorCode == ERROR_CONNECT ||
                error.errorCode == ERROR_TIMEOUT
            ) {
                diagnostics.record("web_main_frame_error", error.errorCode.toLong())
                if (webContentVisible) {
                    showOfflineBanner()
                } else {
                    showRecoveryOverlay(kind = RecoveryKind.OFFLINE)
                }
            }
        }

        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError?) {
            // 证书错误绝不放过。
            handler.cancel()
            diagnostics.record("web_ssl_error")
            showRecoveryOverlay(kind = RecoveryKind.SECURITY)
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail?): Boolean {
            diagnostics.record("web_renderer_gone", if (detail?.didCrash() == true) 1 else 0)
            handleRendererGone(view, detail?.didCrash() == true)
            return true
        }

        override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
            bridge?.emit("navigation.changed", JSONObject()
                .put("canGoBack", view.canGoBack())
                .put("path", lastSafePath))
        }
    }

    private fun createChromeClient(): WebChromeClient = object : WebChromeClient() {

        override fun onShowFileChooser(
            view: WebView,
            callback: ValueCallback<Array<Uri>>,
            params: FileChooserParams
        ): Boolean {
            pendingFileCallback?.onReceiveValue(null)
            pendingFileCallback = callback
            val accepts = params.acceptTypes.filter { it.isNotBlank() }
            return try {
                val request = LiteUploadHelper.buildPickerIntent(
                    context = this@MainActivity,
                    params = params,
                    mimeTypes = if (accepts.isNotEmpty()) expandMimeTypes(accepts) else emptyArray()
                )
                pendingCameraUri = request.cameraOutputUri
                filePickerLauncher.launch(request.chooserIntent)
                true
            } catch (t: Throwable) {
                diagnostics.record("file_picker_failed")
                pendingFileCallback = null
                pendingCameraUri = null
                callback.onReceiveValue(null)
                false
            }
        }

        override fun onConsoleMessage(message: android.webkit.ConsoleMessage): Boolean {
            if (message.messageLevel() == android.webkit.ConsoleMessage.MessageLevel.ERROR) {
                diagnostics.record("web_console_error")
            }
            return true
        }
    }

    private fun expandMimeTypes(accepts: List<String>): Array<String> {
        val out = LinkedHashSet<String>()
        accepts.forEach { raw ->
            raw.split(',').forEach { piece ->
                val value = piece.trim().lowercase()
                if (value.isEmpty() || value.startsWith(".")) return@forEach
                when (value) {
                    "image/*" -> {
                        out.add("image/png"); out.add("image/jpeg"); out.add("image/webp")
                        out.add("image/gif"); out.add("image/heic")
                    }
                    "video/*" -> {
                        out.add("video/mp4"); out.add("video/webm"); out.add("video/quicktime")
                    }
                    "audio/*" -> {
                        out.add("audio/mpeg"); out.add("audio/mp4")
                    }
                    else -> out.add(value)
                }
            }
        }
        if (out.isEmpty()) out.add("*/*")
        return out.toTypedArray()
    }

    private fun collectUris(data: Intent): List<Uri> {
        val out = ArrayList<Uri>()
        val clip = data.clipData
        if (clip != null) {
            for (i in 0 until clip.itemCount) {
                clip.getItemAt(i).uri?.let { out.add(it) }
            }
        } else {
            data.data?.let { out.add(it) }
        }
        return out
    }

    // ---------- 返回键 ----------

    private fun registerBackCallback() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = handleBack()
        })
    }

    private fun handleBack() {
        val view = webView
        if (view == null) {
            finish()
            return
        }
        if (pendingBackRequestId != null) return

        val requestId = newId("back")
        pendingBackRequestId = requestId
        bridge?.emit("system.back", JSONObject().put("requestId", requestId))

        val timeout = Runnable {
            pendingBackRequestId?.let { id ->
                if (id == requestId) {
                    pendingBackRequestId = null
                    performNativeBack()
                }
            }
        }
        backTimeout = timeout
        mainHandler.postDelayed(timeout, BACK_GRACE_MS)
    }

    private fun performNativeBack() {
        val view = webView ?: run { finish(); return }
        if (view.canGoBack()) {
            view.goBack()
        } else if (lastSafePath != "/" && lastSafePath.isNotBlank()) {
            view.loadUrl(homeUrl)
        } else {
            finish()
        }
    }

    override fun onBackResult(requestId: String, consumed: Boolean) {
        if (pendingBackRequestId != requestId) return
        pendingBackRequestId = null
        backTimeout?.let { mainHandler.removeCallbacks(it) }
        backTimeout = null
        if (!consumed) performNativeBack()
    }

    // ---------- LiteBridge.Callbacks ----------

    override fun onWebReady() {
        diagnostics.record("bridge_ready")
        hideLoadingOverlay()
        LiteSplashStore.syncInBackground(this, BuildConfig.WEB_APP_ORIGIN, diagnostics)
    }

    override fun onPerformanceChange(mode: PerformanceMode) {
        LiteRuntimeState.setPreference(this, mode)
        applyPerformanceModeToWebView()
        bridge?.emit("performance.changed", JSONObject()
            .put("mode", LiteRuntimeState.effectiveMode.wire)
            .put("preference", LiteRuntimeState.preference.wire))
    }

    override fun onAutoDegradeChange(enabled: Boolean) {
        LiteRuntimeState.setAutoDegrade(this, enabled)
    }

    override fun onThemeChange(mode: ThemeMode, dark: Boolean) {
        LiteRuntimeState.setTheme(this, mode, dark)
        applyTheme(dark)
    }

    override fun onNotificationPermissionRequest(requestId: String) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            bridge?.completePermissionRequest(requestId, areNotificationsEnabled(), areNotificationsEnabled())
            return
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            bridge?.completePermissionRequest(requestId, true, areNotificationsEnabled())
            return
        }
        pendingPermissionRequestId = requestId
        notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    override fun onNotificationStatusRequest(requestId: String) {
        val state = when {
            !areNotificationsEnabled() -> "disabled"
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED -> "denied"
            else -> "granted"
        }
        bridge?.completeStatusRequest(requestId, state)
    }

    override fun onNotificationSettingsRequest(requestId: String) {
        val opened = runCatching {
            startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            })
            true
        }.getOrDefault(false)
        bridge?.completeSettingsRequest(requestId, opened)
    }

    override fun onShareRequest(requestId: String, payload: JSONObject) {
        val title = payload.optString("title", "黑卡 HEIKA Lite")
        val text = payload.optString("text")
        val url = payload.optString("url")
        val body = listOf(text, url).filter { it.isNotBlank() }.joinToString("\n")
        if (body.isBlank()) {
            bridge?.emit("share.result", JSONObject().put("requestId", requestId).put("ok", false))
            return
        }
        runCatching {
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, title)
                putExtra(Intent.EXTRA_TEXT, body)
            }
            startActivity(Intent.createChooser(send, title))
        }.onFailure {
            bridge?.emit("share.result", JSONObject().put("requestId", requestId).put("ok", false))
        }
    }

    override fun onAboutOpenRequest(requestId: String) {
        bridge?.emit("app.about", JSONObject()
            .put("clientType", LiteBridge.CLIENT_TYPE)
            .put("clientVersion", BuildInfo.VERSION_NAME)
            .put("clientVersionCode", BuildInfo.VERSION_CODE.toLong())
            .put("protocolVersion", BuildInfo.PROTOCOL_VERSION.toLong())
            .put("packageName", packageName))
        mainHandler.post { openDiagnosticsPanel() }
    }

    override fun onPageState(path: String) {
        lastSafePath = path
    }

    override fun onNavigationAck(requestId: String, accepted: Boolean) {
        // 网页已确认导航，无需额外动作。
    }

    override fun onCardTransition(requestId: String, requestType: String, payload: JSONObject) {
        // Lite 默认不承担卡片过渡的原生动画，网页侧自行处理。
        bridge?.emit("card.transition.skipped", JSONObject().put("requestId", requestId))
    }

    override fun onDownloadRequest(requestId: String, url: String, fileName: String?) {
        currentDownloadRequestId = requestId
        val ok = enqueueDownload(url, fileName, mimeType = null)
        currentDownloadRequestId = null
        bridge?.completeDownloadRequest(requestId, ok, if (ok) null else "download_failed")
    }

    override fun onWebCacheClearRequest(requestId: String) {
        val view = webView
        if (view == null) {
            bridge?.completeCacheClear(requestId, false)
            return
        }
        LiteWebViewFactory.clearWebCache(view, clearStorage = false) { ok ->
            bridge?.completeCacheClear(requestId, ok)
        }
    }

    override fun onOpenExternalRequest(requestId: String, url: String) {
        val uri = runCatching { Uri.parse(url) }.getOrNull()
        if (uri != null) openExternal(uri)
    }

    override fun onEnvironmentRequest(): JSONObject {
        val metrics = currentWindowMetrics()
        return LiteRuntimeState.environment(this, metrics.first, metrics.second, resources.displayMetrics.density)
    }

    // ---------- 下载 ----------

    private fun handleDownload(url: String, mimeType: String?, contentDisposition: String?) {
        val name = parseFileName(contentDisposition) ?: parseFileName(url)
        val ok = enqueueDownload(url, name, mimeType)
        bridge?.emit("download.result", JSONObject().put("ok", ok).put("url", url.take(2048)))
    }

    private fun enqueueDownload(url: String, fileName: String?, mimeType: String?): Boolean {
        if (!url.startsWith("https://")) {
            diagnostics.record("download_reject_scheme")
            return false
        }
        return runCatching {
            val request = DownloadManager.Request(Uri.parse(url)).apply {
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setTitle(fileName ?: "黑卡下载")
                setAllowedOverMetered(true)
                setAllowedOverRoaming(false)
                if (!mimeType.isNullOrBlank()) setMimeType(mimeType)
            }
            val cookie = CookieManager.getInstance().getCookie(url)
            if (!cookie.isNullOrBlank()) request.addRequestHeader("Cookie", cookie)
            val manager = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            manager.enqueue(request)
            diagnostics.record("download_enqueued")
            true
        }.getOrElse {
            diagnostics.record("download_failed")
            false
        }
    }

    private fun parseFileName(raw: String?): String? {
        if (raw.isNullOrBlank()) return null
        val patterns = listOf(
            Regex("filename\\*=UTF-8''([^;]+)", RegexOption.IGNORE_CASE),
            Regex("filename=\"?([^\";]+)\"?", RegexOption.IGNORE_CASE)
        )
        patterns.forEach { regex ->
            val match = regex.find(raw) ?: return@forEach
            val value = runCatching { Uri.decode(match.groupValues[1].trim()) }.getOrNull()
            if (!value.isNullOrBlank() && !value.contains('/') && !value.contains('\\')) return value
        }
        val last = raw.substringAfterLast('/', "").substringBefore('?').trim()
        return last.ifBlank { "heika-download" }.take(120)
    }

    // ---------- 外部跳转 ----------

    private fun openExternal(uri: Uri) {
        val raw = uri.toString()
        val scheme = uri.scheme?.lowercase() ?: return
        if (scheme == "javascript" || scheme == "data" || scheme == "file" || scheme == "content") return

        if (scheme == "intent") {
            runCatching {
                val intent = Intent.parseUri(raw, Intent.URI_INTENT_SCHEME)
                if (intent.resolveActivity(packageManager) != null) {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    startActivity(intent)
                } else {
                    val fallback = intent.getStringExtra("browser_fallback_url")
                    if (!fallback.isNullOrBlank() && fallback.startsWith("https://")) {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(fallback)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    } else {
                        Toast.makeText(this, "未安装对应应用，无法打开", Toast.LENGTH_SHORT).show()
                    }
                }
            }.onFailure {
                Toast.makeText(this, "无法解析外部跳转链接", Toast.LENGTH_SHORT).show()
            }
            return
        }

        if (scheme != "https" && scheme != "http" && scheme !in ALLOWED_APP_SCHEMES) return
        runCatching {
            startActivity(Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }.onFailure {
            if (it is ActivityNotFoundException) {
                val msg = if (scheme == "https" || scheme == "http") "没有可打开该链接的应用" else "未安装对应应用，无法打开"
                Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun isTrustedUrl(uri: Uri): Boolean {
        if (!uri.scheme.equals(trustedScheme, ignoreCase = true)) return false
        val host = uri.host?.lowercase() ?: return false
        if (trustedHosts.none { it == host }) return false
        val port = if (uri.port > 0) uri.port else 443
        return port == trustedPort
    }

    // ---------- 渲染进程异常 ----------

    private fun handleRendererGone(view: WebView, didCrash: Boolean) {
        val now = SystemClock.elapsedRealtime()
        if (now - rendererRestartWindowStart > RENDERER_WINDOW_MS) {
            rendererRestartWindowStart = now
            rendererRestartCount = 0
        }
        rendererRestartCount += 1

        runCatching { (view.parent as? ViewGroup)?.removeView(view) }
        runCatching { view.destroy() }
        webView = null
        bridge = null

        if (rendererRestartCount > MAX_RENDERER_RESTARTS) {
            showRecoveryOverlay(kind = RecoveryKind.RENDERER)
            return
        }
        // 低内存设备遭遇渲染进程回收时，主动降到极致轻量再重建。
        if (LiteRuntimeState.effectiveMode != PerformanceMode.ULTRA_LIGHT) {
            LiteRuntimeState.applyDegrade(PerformanceMode.ULTRA_LIGHT)
        }
        diagnostics.record("webview_recreated", rendererRestartCount.toLong())
        createWebView(showFallbackLoading = false)
        showRecoveryOverlay(kind = RecoveryKind.RENDERER)
    }

    // ---------- 主题与系统栏 ----------

    private fun backgroundColorForTheme(): Int =
        if (LiteRuntimeState.darkActive) Color.BLACK else Color.WHITE

    private fun applyTheme(dark: Boolean) {
        val bg = backgroundColorForTheme()
        outerRoot?.setBackgroundColor(bg)
        root?.setBackgroundColor(bg)
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
            window.isStatusBarContrastEnforced = false
        }
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = !dark
        controller.isAppearanceLightNavigationBars = !dark
    }

    private fun applyPerformanceModeToWebView() {
        val view = webView ?: return
        val accelerated = LiteRuntimeState.effectiveMode != PerformanceMode.ULTRA_LIGHT
        runCatching { view.setLayerType(if (accelerated) View.LAYER_TYPE_HARDWARE else View.LAYER_TYPE_NONE, null) }
    }

    private fun applySystemBarPadding(outer: FrameLayout, webHost: FrameLayout) {
        ViewCompat.setOnApplyWindowInsetsListener(outer) { _, insets ->
            // 恢复物理全屏 Edge-to-Edge（与 Edge PWA 一致），不在外层硬推 paddingTop，
            // 避免私聊/视频/应用详情页顶部出现纯黑断层；底部仅响应软键盘高度，
            // 状态栏与挖孔安全高度通过 injectSafeAreaBridge() 注入网页（仅在 env() 返回 0 时生效）。
            val status = insets.getInsets(WindowInsetsCompat.Type.statusBars())
            val cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
            val topInset = maxOf(status.top, cutout.top)
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val nav = insets.getInsets(WindowInsetsCompat.Type.navigationBars())
            val imeBottom = (ime.bottom - nav.bottom).coerceAtLeast(0)
            val changed = (topInset != lastTopInsetPx || nav.bottom != lastNavBottomPx)
            lastTopInsetPx = topInset
            lastNavBottomPx = nav.bottom
            webHost.setPadding(0, 0, 0, imeBottom)
            splashOverlay?.applyTopInset(topInset)
            if (changed) {
                webView?.let { injectSafeAreaBridge(it) }
            }
            insets
        }
        ViewCompat.requestApplyInsets(outer)
    }

    private fun injectSafeAreaBridge(view: WebView) {
        val density = resources.displayMetrics.density.takeIf { it > 0f } ?: 1f
        val topDp = (lastTopInsetPx / density).toInt().coerceAtLeast(0)
        val bottomDp = (lastNavBottomPx / density).toInt().coerceAtLeast(0)
        val js = """
            (function(){
              try {
                var root = document.documentElement;
                if (!root) return;
                root.style.setProperty('--heika-lite-safe-top', '${topDp}px');
                root.style.setProperty('--heika-lite-safe-bottom', '${bottomDp}px');
                var safeTop = 'max(env(safe-area-inset-top, 0px), var(--heika-lite-safe-top, 0px))';
                var styleId = '__heika_lite_safe_area__';
                var existing = document.getElementById(styleId);
                if (${topDp} <= 0) {
                  if (existing) existing.remove();
                  return;
                }
                // 无论 WebView 是否返回 env(safe-area-inset-top)，均使用 max() 防双倍叠加：
                // - .app .topline（首页/发现/消息/我的/二级页）与 .detail-header 网页端未写 safe-area，此处无条件补齐；
                // - .page.mine-page 封面同步上提至屏幕顶端，避免留出黑带，操作按钮同步下移；
                // - .chat-screen / .composer-topbar / .official-inbox-page 与 env() 取最大值，保持通顶不双倍。
                var css = [
                  '.app .topline, .app .topline.mine-topline, .app .topline.is-discover-topline, .app .topline.secondary-topline { height: calc(var(--topbar-h, 58px) + ' + safeTop + ') !important; min-height: calc(var(--topbar-h, 58px) + ' + safeTop + ') !important; padding-top: ' + safeTop + ' !important; box-sizing: border-box !important; }',
                  '@media (max-width: 1023px) { .page.mine-page { margin-top: calc(-1 * (var(--topbar-h, 58px) + ' + safeTop + ')) !important; padding-top: 0 !important; } .page.mine-page .profile-hero-cover-actions { top: calc(var(--topbar-h, 58px) + ' + safeTop + ' + 10px) !important; } }',
                  '.chat-screen { padding-top: 0 !important; }',
                  '.chat-screen .chat-topbar { min-height: calc(56px + ' + safeTop + ') !important; padding-top: ' + safeTop + ' !important; box-sizing: border-box !important; }',
                  '.detail-header { height: calc(54px + ' + safeTop + ') !important; padding-top: ' + safeTop + ' !important; box-sizing: border-box !important; }',
                  '.composer-topbar { min-height: calc(66px + ' + safeTop + ') !important; padding-top: ' + safeTop + ' !important; box-sizing: border-box !important; }',
                  '.apps-detail-topbar { padding-top: calc(' + safeTop + ' + 8px) !important; }',
                  '.official-inbox-page { padding-top: ' + safeTop + ' !important; }',
                  '.toast { top: max(64px, calc(' + safeTop + ' + 64px)) !important; }'
                ].join('\n');
                if (!existing) {
                  existing = document.createElement('style');
                  existing.id = styleId;
                  (document.head || root).appendChild(existing);
                }
                if (existing.textContent !== css) existing.textContent = css;
              } catch (e) {}
            })();
        """.trimIndent()
        view.post { runCatching { view.evaluateJavascript(js, null) } }
    }

    private fun maybeShowCustomSplash(savedInstanceState: Bundle?): Boolean {
        if (savedInstanceState != null) return false
        val outer = outerRoot ?: return false
        val ready = LiteSplashStore.readReadySplashSync(this) ?: return false
        if (lastTopInsetPx == 0) {
            val existing = ViewCompat.getRootWindowInsets(outer)
            if (existing != null) {
                val status = existing.getInsets(WindowInsetsCompat.Type.statusBars())
                val cutout = existing.getInsets(WindowInsetsCompat.Type.displayCutout())
                lastTopInsetPx = maxOf(status.top, cutout.top)
            }
        }
        diagnostics.record("splash_show", ready.version.toLong())
        val overlay = LiteSplashOverlay(
            context = this,
            splash = ready,
            initialTopInsetPx = lastTopInsetPx,
            onNavigateTarget = { target -> handleSplashTarget(target) },
            onExitStart = {
                // 同步原生版方案 A：底层主页同步从 0.96 轻柔落位至 1.0（350ms 减速曲线）
                root?.let { host ->
                    host.animate().cancel()
                    host.animate()
                        .scaleX(1f)
                        .scaleY(1f)
                        .setDuration(350L)
                        .setInterpolator(android.view.animation.PathInterpolator(0.22f, 1f, 0.36f, 1f))
                        .start()
                }
            },
            onFinished = { removeSplashOverlay() }
        )
        root?.let { host ->
            host.scaleX = 0.96f
            host.scaleY = 0.96f
        }
        outer.addView(overlay, FrameLayout.LayoutParams(MATCH, MATCH))
        splashOverlay = overlay
        return true
    }

    private fun removeSplashOverlay() {
        val overlay = splashOverlay ?: return
        splashOverlay = null
        root?.let { host ->
            host.animate().cancel()
            host.scaleX = 1f
            host.scaleY = 1f
        }
        overlay.release()
        runCatching { (overlay.parent as? ViewGroup)?.removeView(overlay) }
    }

    private fun handleSplashTarget(rawTarget: String) {
        val target = rawTarget.trim()
        if (target.isEmpty()) return
        if (target.startsWith("/") && !target.startsWith("//")) {
            webView?.loadUrl(homeUrl.trimEnd('/') + target)
            return
        }
        val uri = runCatching { Uri.parse(target) }.getOrNull() ?: return
        if (isTrustedUrl(uri)) {
            webView?.loadUrl(uri.toString())
        } else if (uri.scheme.equals("https", ignoreCase = true)) {
            openExternal(uri)
        }
    }

    // ---------- 覆盖层 ----------

    private fun showLoadingOverlay() {
        val container = root ?: return
        if (loadingOverlay != null) return
        val density = resources.displayMetrics.density
        val overlay = FrameLayout(this).apply {
            setBackgroundColor(backgroundColorForTheme())
            layoutParams = FrameLayout.LayoutParams(MATCH, MATCH)
        }
        val stack = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
        }
        val logo = android.widget.ImageView(this).apply {
            setImageResource(R.drawable.ic_heika_lite_mark)
            scaleType = android.widget.ImageView.ScaleType.FIT_CENTER
            val size = (48f * density).toInt()
            layoutParams = LinearLayout.LayoutParams(size, size).apply {
                gravity = Gravity.CENTER_HORIZONTAL
            }
        }
        val title = TextView(this).apply {
            text = getString(R.string.app_name_en)
            setTextColor(if (LiteRuntimeState.darkActive) Color.WHITE else Color.parseColor("#1C1C1E"))
            textSize = 16f
            gravity = Gravity.CENTER
            setPadding(0, (12f * density).toInt(), 0, (4f * density).toInt())
        }
        val label = TextView(this).apply {
            text = getString(R.string.loading)
            setTextColor(if (LiteRuntimeState.darkActive) Color.parseColor("#8E8E93") else Color.parseColor("#6E6E73"))
            textSize = 12f
            gravity = Gravity.CENTER
        }
        stack.addView(logo)
        stack.addView(title)
        stack.addView(label)
        overlay.addView(stack, FrameLayout.LayoutParams(WRAP, WRAP).apply { gravity = Gravity.CENTER })
        container.addView(overlay)
        loadingOverlay = overlay
    }

    private fun hideLoadingOverlay() {
        val overlay = loadingOverlay ?: return
        loadingOverlay = null
        overlay.animate().alpha(0f).setDuration(180).withEndAction {
            runCatching { (overlay.parent as? ViewGroup)?.removeView(overlay) }
        }.start()
    }

    private enum class RecoveryKind { OFFLINE, RENDERER, SECURITY }

    private fun showRecoveryOverlay(kind: RecoveryKind) {
        val container = root ?: return
        hideLoadingOverlay()
        hideRecoveryOverlay()

        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(48, 48, 48, 48)
            setBackgroundColor(backgroundColorForTheme())
        }
        val title = TextView(this).apply {
            text = when (kind) {
                RecoveryKind.OFFLINE -> getString(R.string.offline_title)
                RecoveryKind.RENDERER -> getString(R.string.renderer_failed_title)
                RecoveryKind.SECURITY -> "页面安全校验失败"
            }
            textSize = 18f
            gravity = Gravity.CENTER
            setTextColor(if (LiteRuntimeState.darkActive) Color.parseColor("#E8E3DA") else Color.parseColor("#1F1F1F"))
        }
        val desc = TextView(this).apply {
            text = when (kind) {
                RecoveryKind.OFFLINE -> getString(R.string.offline_desc)
                RecoveryKind.RENDERER -> getString(R.string.renderer_failed_desc)
                RecoveryKind.SECURITY -> "服务器证书不受信任，已阻止继续加载以保护账号安全。"
            }
            textSize = 13f
            gravity = Gravity.CENTER
            setPadding(0, 16, 0, 32)
            setTextColor(if (LiteRuntimeState.darkActive) Color.parseColor("#B9B3A8") else Color.parseColor("#5A5A5A"))
        }
        panel.addView(title, LinearLayout.LayoutParams(MATCH, WRAP))
        panel.addView(desc, LinearLayout.LayoutParams(MATCH, WRAP))

        panel.addView(actionButton(getString(R.string.retry)) {
            hideRecoveryOverlay()
            showLoadingOverlay()
            webView?.reload() ?: run {
                createWebView(showFallbackLoading = true)
            }
        })
        if (LiteRuntimeState.effectiveMode != PerformanceMode.ULTRA_LIGHT) {
            panel.addView(actionButton(getString(R.string.switch_lite)) {
                LiteRuntimeState.setPreference(this, PerformanceMode.ULTRA_LIGHT)
                hideRecoveryOverlay()
                recreateWebViewForMode()
            })
        }
        panel.addView(actionButton(getString(R.string.clear_cache)) {
            webView?.let { LiteWebViewFactory.clearWebCache(it, clearStorage = false) { _ -> } }
            hideRecoveryOverlay()
            showLoadingOverlay()
            webView?.reload() ?: createWebView(showFallbackLoading = true)
        })
        panel.addView(actionButton(getString(R.string.diagnose)) {
            openDiagnosticsPanel()
        })

        container.addView(panel, FrameLayout.LayoutParams(MATCH, MATCH))
        recoveryOverlay = panel
    }

    private fun actionButton(label: String, onClick: () -> Unit): Button =
        Button(this).apply {
            text = label
            setOnClickListener { onClick() }
            layoutParams = LinearLayout.LayoutParams(WRAP, WRAP).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                topMargin = 24
            }
        }

    private fun hideRecoveryOverlay() {
        val overlay = recoveryOverlay ?: return
        runCatching { (overlay.parent as? ViewGroup)?.removeView(overlay) }
        recoveryOverlay = null
    }

    private fun recreateWebViewForMode() {
        val old = webView
        if (old != null) {
            runCatching { (old.parent as? ViewGroup)?.removeView(old) }
            runCatching { old.destroy() }
        }
        webView = null
        bridge = null
        createWebView(showFallbackLoading = true)
    }

    // ---------- 网络监听 ----------

    private fun observeNetwork() {
        val manager = getSystemService(ConnectivityManager::class.java) ?: return
        runCatching {
            manager.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) = reportNetwork(true)
                override fun onLost(network: Network) = reportNetwork(false)
                override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                    val metered = !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
                    bridge?.emit("network.metered", JSONObject().put("metered", metered))
                }
            })
        }
    }

    private fun reportNetwork(online: Boolean) {
        bridge?.emit("network.change", JSONObject().put("online", online))
        mainHandler.post {
            if (online) {
                val hadBanner = offlineBanner != null
                hideOfflineBanner()
                if (recoveryOverlay != null) {
                    diagnostics.record("network_restored")
                    hideRecoveryOverlay()
                    showLoadingOverlay()
                    webView?.reload()
                } else if (hadBanner) {
                    diagnostics.record("network_restored_banner")
                    webView?.reload()
                }
            } else if (webContentVisible) {
                showOfflineBanner()
            }
        }
    }

    private fun showOfflineBanner() {
        val container = root ?: return
        if (offlineBanner != null) return
        val density = resources.displayMetrics.density
        val banner = TextView(this).apply {
            text = "网络已断开，恢复后将自动重连"
            textSize = 12f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            setPadding((16f * density).toInt(), (8f * density).toInt(), (16f * density).toInt(), (8f * density).toInt())
            background = android.graphics.drawable.GradientDrawable().apply {
                shape = android.graphics.drawable.GradientDrawable.RECTANGLE
                cornerRadius = 999f
                setColor(Color.parseColor("#E6B83B2E"))
            }
            elevation = 10f * density
        }
        val params = FrameLayout.LayoutParams(WRAP, WRAP).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            topMargin = lastTopInsetPx + (10f * density).toInt()
        }
        container.addView(banner, params)
        offlineBanner = banner
    }

    private fun hideOfflineBanner() {
        val banner = offlineBanner ?: return
        offlineBanner = null
        runCatching { (banner.parent as? ViewGroup)?.removeView(banner) }
    }

    private fun openDiagnosticsPanel() {
        LiteDiagnosticsDialog.show(
            activity = this,
            webView = webView,
            diagnostics = diagnostics,
            budgetMb = currentCacheBudgetMb(),
            onModeChanged = { newMode ->
                LiteRuntimeState.setPreference(this, newMode)
                recreateWebViewForMode()
            },
            onClearCache = {
                webView?.let { LiteWebViewFactory.clearWebCache(it, clearStorage = false) { _ -> } }
            }
        )
    }

    private fun handleWebLongClick(view: WebView): Boolean {
        val hit = view.hitTestResult
        val extra = hit.extra?.trim() ?: return false
        if (!extra.startsWith("https://")) return false
        val isImage = hit.type == WebView.HitTestResult.IMAGE_TYPE ||
            hit.type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE
        val isLink = hit.type == WebView.HitTestResult.SRC_ANCHOR_TYPE
        if (!isImage && !isLink) return false

        val items = if (isImage) {
            arrayOf("保存图片", "分享图片链接", "复制图片地址")
        } else {
            arrayOf("复制链接地址", "在系统浏览器中打开")
        }

        android.app.AlertDialog.Builder(this)
            .setItems(items) { _, which ->
                if (isImage) {
                    when (which) {
                        0 -> enqueueDownload(extra, parseFileName(extra), "image/*")
                        1 -> {
                            val share = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, extra)
                            }
                            startActivity(Intent.createChooser(share, "分享图片"))
                        }
                        2 -> copyToClipboard(extra)
                    }
                } else {
                    when (which) {
                        0 -> copyToClipboard(extra)
                        1 -> openExternal(Uri.parse(extra))
                    }
                }
            }
            .show()
        return true
    }

    private fun copyToClipboard(text: String) {
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
        cm.setPrimaryClip(android.content.ClipData.newPlainText("HEIKA Link", text))
        Toast.makeText(this, "已复制到剪贴板", Toast.LENGTH_SHORT).show()
    }

    // ---------- 生命周期 ----------

    override fun onResume() {
        super.onResume()
        splashOverlay?.onHostResume()
        webView?.onResume()
        webView?.resumeTimers()
        bridge?.emit("lifecycle.change", JSONObject().put("state", "resumed"))
    }

    override fun onPause() {
        splashOverlay?.onHostPause()
        webView?.onPause()
        webView?.pauseTimers()
        bridge?.emit("lifecycle.change", JSONObject().put("state", "paused"))
        super.onPause()
    }

    override fun onStart() {
        super.onStart()
        applyTheme(LiteRuntimeState.darkActive)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        // 不保存 WebView 历史栈，避免进程重建或刷新后被拉回过期登录页。
        super.onSaveInstanceState(outState)
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        val metrics = currentWindowMetrics()
        val dark = LiteRuntimeState.darkActive
        applyTheme(dark)
        bridge?.emit(
            "window.change",
            JSONObject()
                .put("widthDp", metrics.first)
                .put("heightDp", metrics.second)
                .put("windowClass", LiteRuntimeState.windowClass(metrics.first))
                .put("density", resources.displayMetrics.density.toDouble())
        )
    }

    @Suppress("DEPRECATION")
    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        diagnostics.record("trim_memory", level.toLong())
        val pressure = when {
            level >= android.content.ComponentCallbacks2.TRIM_MEMORY_BACKGROUND -> "background"
            level >= android.content.ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN -> "ui_hidden"
            level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL &&
                level < android.content.ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN -> "critical"
            level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW &&
                level < android.content.ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN -> "low"
            else -> return
        }
        bridge?.emit("memory.pressure", JSONObject().put("level", pressure).put("code", level))
        // 仅在内存真正吃紧（background 或前台 critical）时回收内存缓存（不删登录态/磁盘/草稿），
        // 避免把正常的退后台（TRIM_MEMORY_UI_HIDDEN）误判为崩溃而强制降档。
        if (pressure == "background" || pressure == "critical") {
            webView?.post { runCatching { webView?.clearCache(false) } }
        }
        if (!LiteRuntimeState.autoDegrade) return
        when (pressure) {
            "critical" -> {
                LiteRuntimeState.applyDegrade(PerformanceMode.ULTRA_LIGHT)
                bridge?.emit("performance.degraded", JSONObject()
                    .put("mode", LiteRuntimeState.effectiveMode.wire)
                    .put("reason", "memory_critical"))
            }
            "low" -> {
                if (LiteRuntimeState.effectiveMode == PerformanceMode.FULL) {
                    LiteRuntimeState.applyDegrade(PerformanceMode.BALANCED)
                    bridge?.emit("performance.degraded", JSONObject()
                        .put("mode", LiteRuntimeState.effectiveMode.wire)
                        .put("reason", "memory_low"))
                }
            }
        }
    }

    override fun onDestroy() {
        removeSplashOverlay()
        hideLoadingOverlay()
        hideRecoveryOverlay()
        val view = webView
        webView = null
        bridge = null
        if (view != null) {
            runCatching { (view.parent as? ViewGroup)?.removeView(view) }
            runCatching {
                view.stopLoading()
                view.webChromeClient = null
                view.webViewClient = WebViewClient()
                view.destroy()
            }
        }
        diagnostics.record("activity_destroy")
        super.onDestroy()
    }

    // ---------- 工具 ----------

    private fun areNotificationsEnabled(): Boolean =
        androidx.core.app.NotificationManagerCompat.from(this).areNotificationsEnabled()

    private fun currentWindowMetrics(): Pair<Int, Int> {
        val metrics = resources.displayMetrics
        val density = if (metrics.density <= 0f) 1f else metrics.density
        val widthDp = (metrics.widthPixels / density).toInt()
        val heightDp = (metrics.heightPixels / density).toInt()
        return widthDp to heightDp
    }

    private fun deviceSnapshot(): JSONObject {
        val metrics = currentWindowMetrics()
        return DeviceProfile.snapshot(this, metrics.first, metrics.second, resources.displayMetrics.density)
    }

    private fun newId(prefix: String): String =
        prefix + "-" + UUID.randomUUID().toString().replace("-", "").take(16)

    private companion object {
        const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
        const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT
        const val BACK_GRACE_MS = 350L
        const val RENDERER_WINDOW_MS = 60_000L
        const val MAX_RENDERER_RESTARTS = 3
        val ALLOWED_APP_SCHEMES = setOf("weixin", "alipays", "mailto", "tel", "sms")
    }
}
