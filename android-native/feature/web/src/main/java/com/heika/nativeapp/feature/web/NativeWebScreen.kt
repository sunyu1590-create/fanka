package com.heika.nativeapp.feature.web

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.statusBarsPadding
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.compose.BackHandler
import androidx.core.app.NotificationManagerCompat
import java.util.UUID
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.material3.Icon
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import kotlinx.coroutines.launch
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import android.widget.EditText
import android.widget.Toast
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.data.HeikaDownloadManager
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLoadingIndicator
import com.heika.nativeapp.ui.HeikaRadii
import org.json.JSONObject

/**
 * APP 内的网页容器：只用于明确指定的功能（装扮、工坊等），
 * 直接落到目标子页，不经过网页首页。
 *
 * 约定：
 * - 加载进度来自 WebChromeClient 的真实 progress，不人为增加等待；
 * - 失败可重试或返回，不会把用户困在白屏；
 * - 通过 [Bridge] 暴露受控动作给网页，令牌不进 URL；
 * - 网页侧以 `app=1` 隐藏重复的顶栏、底栏与下载入口。
 */
@Composable
fun NativeWebScreen(
    title: String,
    path: String,
    sessionJson: String?,
    bridgeTicket: String? = null,
    onRequestFreshTicket: (suspend () -> String?)? = null,
    decorSynced: kotlinx.coroutines.flow.Flow<String>? = null,
    // 登录态与票据是否已经准备好；未就绪时先显示同一张进度页，不在外层再插一个阻塞圆圈。
    sessionReady: Boolean = true,
    stageText: String? = null,
    // 网页自带完整顶栏时（如管理后台）隐藏原生头，避免同时出现两个返回键。
    showHeader: Boolean = true,
    // 探索乐园进入 /atlas 或 /explore/* 等自带紧凑返回栏的子空间时自动收起原生顶栏。
    autoHideHeaderOnSubpaths: Boolean = false,
    onBack: () -> Unit,
    onEvent: (type: String, payload: JSONObject) -> Unit,
) {
    val hostContext = LocalContext.current
    val mainHandler = remember { Handler(Looper.getMainLooper()) }
    var progress by remember(path) { mutableFloatStateOf(0f) }
    var committed by remember(path) { mutableStateOf(false) }
    var failed by remember(path) { mutableStateOf<String?>(null) }
    var reloadKey by remember(path) { mutableIntStateOf(0) }
    var syncConfirmed by remember(path) { mutableStateOf(false) }
    var pendingFreshTicket by remember(path) { mutableStateOf<String?>(null) }
    var syncingTicket by remember(path) { mutableStateOf(false) }
    var webView by remember { mutableStateOf<WebView?>(null) }
    val scope = rememberCoroutineScope()
    val isDarkTheme = LocalHeikaDark.current
    val themeName = if (isDarkTheme) "dark" else "light"
    val themeColorHex = if (isDarkTheme) "#101115" else "#F6F5F1"
    LaunchedEffect(isDarkTheme, webView) {
        webView?.let { wv ->
            HeikaWebViewPool.applyThemeBackground(wv, isDarkTheme, allowForceDark = false)
            wv.evaluateJavascript(themeSyncJs(themeName, themeColorHex), null)
        }
    }
    LaunchedEffect(path) {
        HeikaWebViewPool.preconnect(BuildConfig.API_BASE_URL)
    }
    var canGoBack by remember(path) { mutableStateOf(false) }
    var lastBackUrl by remember(path) { mutableStateOf<String?>(null) }
    var currentWebPath by remember(path) { mutableStateOf(path.substringBefore("?").trimEnd('/').ifEmpty { "/" }) }
    var bridgeActive by remember(path) { mutableStateOf(false) }
    var customFullscreenView by remember { mutableStateOf<View?>(null) }
    var customViewCallback by remember { mutableStateOf<WebChromeClient.CustomViewCallback?>(null) }
    val originalOrientation = remember { hostContext.findActivity()?.requestedOrientation ?: ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED }
    val pendingBackResults = remember { mutableMapOf<String, Runnable>() }
    val entryPath = remember(path) { path.substringBefore("?").trimEnd('/').ifEmpty { "/" } }
    // 会话是异步恢复的：桥接对象在 factory 里创建一次，用 State 读取最新值，
    // 避免网页脚本拿到创建时还没准备好的空会话。
    val latestSession = rememberUpdatedState(sessionJson)
    val latestEvent = rememberUpdatedState(onEvent)
    val latestOnBack = rememberUpdatedState(onBack)
    val latestLastBackUrl = rememberUpdatedState(lastBackUrl)
    val latestRequestFreshTicket = rememberUpdatedState(onRequestFreshTicket)

    val triggerFreshSync: () -> Unit = {
        val requester = latestRequestFreshTicket.value
        if (requester != null && !syncingTicket) {
            syncingTicket = true
            scope.launch {
                val fresh = runCatching { requester() }.getOrNull()
                syncingTicket = false
                if (!fresh.isNullOrBlank()) {
                    pendingFreshTicket = fresh
                    reloadKey++
                } else {
                    reloadKey++
                }
            }
        } else if (!syncingTicket) {
            reloadKey++
        }
    }

    val handleSessionEvent: (String, JSONObject) -> Boolean = { eventType, eventPayload ->
        when (eventType) {
            "session-synced" -> {
                syncConfirmed = true
                val uid = eventPayload.optString("userId").ifBlank {
                    runCatching { JSONObject(latestSession.value.orEmpty()).optString("user_id") }.getOrDefault("")
                }
                if (uid.isNotBlank()) {
                    WebSessionSyncTracker.lastSyncedUserId = uid
                }
                true
            }
            "session-sync-failed" -> {
                syncConfirmed = false
                WebSessionSyncTracker.lastSyncedUserId = null
                true
            }
            "request-session-sync" -> {
                syncConfirmed = false
                WebSessionSyncTracker.lastSyncedUserId = null
                triggerFreshSync()
                true
            }
            else -> false
        }
    }

    val hideCustomView: () -> Unit = {
        val cb = customViewCallback
        customViewCallback = null
        customFullscreenView = null
        runCatching { cb?.onCustomViewHidden() }
    }

    val nativeGoBackOrClose: () -> Unit = {
        val wv = webView
        val current = wv?.url.orEmpty()
        val currentPath = runCatching { Uri.parse(current).path.orEmpty().trimEnd('/').ifEmpty { "/" } }.getOrDefault("/")
        val atEntry = current.isBlank() || current == "about:blank" || (currentPath == entryPath && !current.contains("settings="))
        val prevIsBlank = wv?.let { view ->
            val list = view.copyBackForwardList()
            val prevIdx = list.currentIndex - 1
            prevIdx < 0 || list.getItemAtIndex(prevIdx)?.url == "about:blank"
        } ?: true
        if (atEntry || prevIsBlank || current == latestLastBackUrl.value || wv?.canGoBack() != true) {
            lastBackUrl = null
            latestOnBack.value()
        } else {
            lastBackUrl = current
            wv.goBack()
        }
    }

    val sendBridgeMessage: (JSONObject) -> Unit = { message ->
        val wv = webView
        if (wv != null) {
            val quoted = JSONObject.quote(message.toString())
            mainHandler.post {
                wv.evaluateJavascript(
                    "(function(){var b=window.HeikaNative;if(b&&typeof b.onmessage==='function'){b.onmessage(new MessageEvent('message',{data:$quoted}));return true;}return false;})();",
                    null,
                )
            }
        }
    }

    // 统一协议返回键：先问网页 explore-nav / 弹窗 / 横屏返回栈（system.back），
    // 网页未消费或超时 220ms 后再执行原生防卡死回退。
    BackHandler(enabled = true) {
        if (customFullscreenView != null) {
            hideCustomView()
            return@BackHandler
        }
        val wv = webView
        if (bridgeActive && wv != null) {
            val reqId = UUID.randomUUID().toString()
            val fallbackRunnable = Runnable {
                if (pendingBackResults.remove(reqId) != null) {
                    nativeGoBackOrClose()
                }
            }
            pendingBackResults[reqId] = fallbackRunnable
            mainHandler.postDelayed(fallbackRunnable, 220L)
            val eventJson = JSONObject()
                .put("version", 2)
                .put("id", reqId)
                .put("type", "event")
                .put("event", "system.back")
                .put("payload", JSONObject().put("requestId", reqId))
            val quoted = JSONObject.quote(eventJson.toString())
            wv.evaluateJavascript(
                "(function(){var b=window.HeikaNative;if(b&&typeof b.onmessage==='function'){b.onmessage(new MessageEvent('message',{data:$quoted}));return true;}return false;})();",
            ) { result ->
                if (result != "true") {
                    mainHandler.removeCallbacks(fallbackRunnable)
                    if (pendingBackResults.remove(reqId) != null) {
                        nativeGoBackOrClose()
                    }
                }
            }
        } else {
            nativeGoBackOrClose()
        }
    }

    val handleBridgeMessage: (String) -> Unit = { raw ->
        val msg = runCatching { JSONObject(raw) }.getOrNull()
        if (msg != null) {
            val type = msg.optString("type")
            val id = msg.optString("id")
            val payload = msg.optJSONObject("payload") ?: JSONObject()
            mainHandler.post {
                when (type) {
                    "bridge.ready" -> bridgeActive = true
                    "capabilities.get" -> {
                        bridgeActive = true
                        sendBridgeMessage(
                            JSONObject()
                                .put("version", 2)
                                .put("id", id)
                                .put("type", "result")
                                .put("requestType", type)
                                .put("ok", true)
                                .put("data", JSONObject().put("platform", "android").put("nativeShell", true)),
                        )
                    }
                    "page.state" -> {
                        bridgeActive = true
                        val reportedPath = payload.optString("path")
                        if (reportedPath.isNotBlank()) {
                            currentWebPath = reportedPath.substringBefore("?").trimEnd('/').ifEmpty { "/" }
                        }
                    }
                    "system.back.result" -> {
                        val reqId = payload.optString("requestId")
                        val consumed = payload.optBoolean("consumed", false)
                        val r = pendingBackResults.remove(reqId)
                        if (r != null) {
                            mainHandler.removeCallbacks(r)
                            if (!consumed) nativeGoBackOrClose()
                        }
                    }
                    "notifications.status" -> {
                        val enabled = runCatching { NotificationManagerCompat.from(hostContext).areNotificationsEnabled() }.getOrDefault(false)
                        sendBridgeMessage(
                            JSONObject()
                                .put("version", 2)
                                .put("id", id)
                                .put("type", "result")
                                .put("requestType", type)
                                .put("ok", true)
                                .put(
                                    "data",
                                    JSONObject()
                                        .put("granted", enabled)
                                        .put("enabled", enabled)
                                        .put("permission", if (enabled) "granted" else "denied"),
                                ),
                        )
                    }
                    "notifications.openSettings" -> {
                        val opened = runCatching {
                            val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                                putExtra(Settings.EXTRA_APP_PACKAGE, hostContext.packageName)
                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            }
                            hostContext.startActivity(intent)
                        }.isSuccess
                        sendBridgeMessage(
                            JSONObject()
                                .put("version", 2)
                                .put("id", id)
                                .put("type", "result")
                                .put("requestType", type)
                                .put("ok", opened)
                                .put("data", JSONObject().put("opened", opened)),
                        )
                    }
                    "theme.sync" -> {
                        sendBridgeMessage(
                            JSONObject()
                                .put("version", 2)
                                .put("id", id)
                                .put("type", "result")
                                .put("requestType", type)
                                .put("ok", true)
                                .put("data", JSONObject().put("applied", true)),
                        )
                    }
                    "system.share" -> {
                        val shareText = listOf(payload.optString("title"), payload.optString("text"), payload.optString("url"))
                            .filter { it.isNotBlank() }
                            .joinToString("\n")
                        val shared = shareText.isNotBlank() && runCatching {
                            val intent = Intent(Intent.ACTION_SEND).apply {
                                this.type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, shareText)
                            }
                            hostContext.startActivity(Intent.createChooser(intent, "分享"))
                        }.isSuccess
                        sendBridgeMessage(
                            JSONObject()
                                .put("version", 2)
                                .put("id", id)
                                .put("type", "result")
                                .put("requestType", type)
                                .put("ok", shared)
                                .put("data", JSONObject().put("shared", shared)),
                        )
                    }
                    "system.orientation" -> {
                        val mode = payload.optString("mode")
                        hostContext.findActivity()?.requestedOrientation = when (mode) {
                            "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                            "portrait" -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                            else -> originalOrientation
                        }
                    }
                    else -> {
                        // 兼容旧协议：直接把 {type, ...} 交给上层处理
                        if (type.isNotBlank()) latestEvent.value(type, msg)
                    }
                }
            }
        }
    }
    val latestBridgeMessage = rememberUpdatedState(handleBridgeMessage)
    val latestOnOrientation = rememberUpdatedState<(String) -> Unit> { mode ->
        mainHandler.post {
            hostContext.findActivity()?.requestedOrientation = when (mode) {
                "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                "portrait" -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                else -> originalOrientation
            }
        }
    }

    val isSubpageWithOwnHeader = autoHideHeaderOnSubpaths && (
        currentWebPath == "/atlas" ||
            currentWebPath.startsWith("/atlas/") ||
            currentWebPath.startsWith("/explore/")
        )
    val showEffectiveHeader = showHeader && !isSubpageWithOwnHeader && customFullscreenView == null
    var pendingFileChooser by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
    val fileChooserLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val callback = pendingFileChooser
        pendingFileChooser = null
        val data = result.data
        val uris: Array<Uri>? = when {
            result.resultCode != Activity.RESULT_OK -> null
            data?.clipData != null -> Array(data.clipData!!.itemCount) { index -> data.clipData!!.getItemAt(index).uri }
            data?.data != null -> arrayOf(data.data!!)
            else -> null
        }
        callback?.onReceiveValue(uris)
    }

    Column(
        Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .then(if (customFullscreenView == null) Modifier.statusBarsPadding().navigationBarsPadding() else Modifier),
    ) {
        if (showEffectiveHeader) {
            BackHeader(
                title = title,
                onBack = onBack,
                trailing = {
                    HeikaLiquidGlassIconButton(
                        onClick = {
                            failed = null
                            progress = 0.05f
                            val currentView = webView
                            if (currentView != null && !currentView.url.isNullOrBlank()) {
                                currentView.reload()
                            } else {
                                reloadKey++
                            }
                        },
                        hazeState = null,
                        size = 38.dp,
                    ) {
                        Icon(
                            imageVector = HeikaIcons.Retry,
                            contentDescription = HeikaLocale.t("刷新"),
                            tint = MaterialTheme.colorScheme.onBackground,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                },
            )
        }
        Box(Modifier.fillMaxSize()) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { context ->
                    // 从统一预热复用池取出站内 WebView（已动态切换至 live Activity Context，
                    // 原生 select 选择器、AlertDialog 与文件选择器均正常弹出）。
                    HeikaWebViewPool.acquireInternal(context, isDarkTheme).apply {
                        layoutParams = ViewGroup.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT,
                        )
                        setDownloadListener { dlUrl, userAgent, contentDisposition, mimeType, _ ->
                            val currentTitle = this.title?.takeIf { it.isNotBlank() } ?: title
                            if (dlUrl.startsWith("blob:", ignoreCase = true)) {
                                val guessedName = HeikaDownloadManager.guessCleanFileName(dlUrl, contentDisposition, mimeType)
                                evaluateJavascript(
                                    HeikaDownloadManager.buildTriggerBlobDownloadJs(dlUrl, guessedName, mimeType.orEmpty()),
                                    null,
                                )
                            } else {
                                HeikaDownloadManager.enqueueHttpDownload(
                                    context = context,
                                    url = dlUrl,
                                    userAgent = userAgent,
                                    contentDisposition = contentDisposition,
                                    mimeType = mimeType,
                                    pageTitle = currentTitle,
                                    referer = this.url,
                                )
                            }
                        }
                        addJavascriptInterface(
                            HeikaDownloadManager.createJsBridge(context) {
                                this.title?.takeIf { it.isNotBlank() } ?: title
                            },
                            HeikaDownloadManager.JS_BRIDGE_NAME,
                        )
                        addJavascriptInterface(
                            Bridge(
                                session = { latestSession.value },
                                onEvent = { type, payload ->
                                    mainHandler.post {
                                        if (!handleSessionEvent(type, payload)) {
                                            latestEvent.value(type, payload)
                                        }
                                    }
                                },
                                onPostMessage = { raw -> latestBridgeMessage.value(raw) },
                                onOrientation = { mode -> latestOnOrientation.value(mode) },
                            ),
                            "HeikaNative",
                        )
                        webChromeClient = object : WebChromeClient() {
                            override fun onProgressChanged(view: WebView, newProgress: Int) {
                                progress = newProgress / 100f
                                if (newProgress >= 85) committed = true
                            }

                            override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                                if (view == null) {
                                    callback?.onCustomViewHidden()
                                    return
                                }
                                customViewCallback?.onCustomViewHidden()
                                customFullscreenView = view
                                customViewCallback = callback
                            }

                            override fun onHideCustomView() {
                                hideCustomView()
                            }

                            override fun onCreateWindow(
                                view: WebView?,
                                isDialog: Boolean,
                                isUserGesture: Boolean,
                                resultMsg: android.os.Message?,
                            ): Boolean {
                                val href = view?.hitTestResult?.extra
                                if (!href.isNullOrBlank()) {
                                    if (HeikaDownloadManager.isLikelyDownloadUrl(href)) {
                                        val currentTitle = view.title?.takeIf { it.isNotBlank() } ?: title
                                        if (href.startsWith("blob:", ignoreCase = true)) {
                                            val guessedName = HeikaDownloadManager.guessCleanFileName(href, null, null)
                                            view.evaluateJavascript(
                                                HeikaDownloadManager.buildTriggerBlobDownloadJs(href, guessedName, ""),
                                                null,
                                            )
                                        } else {
                                            HeikaDownloadManager.enqueueHttpDownload(
                                                context = context,
                                                url = href,
                                                userAgent = view.settings.userAgentString,
                                                pageTitle = currentTitle,
                                                referer = view.url,
                                            )
                                        }
                                    } else {
                                        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(href))) }
                                    }
                                    return false
                                }
                                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                                val temp = WebView(context).apply {
                                    webViewClient = object : WebViewClient() {
                                        override fun shouldOverrideUrlLoading(v: WebView?, req: WebResourceRequest?): Boolean {
                                            val u = req?.url ?: return true
                                            val uStr = u.toString()
                                            val trustedHost = Uri.parse(BuildConfig.API_BASE_URL).host
                                            if (HeikaDownloadManager.isLikelyDownloadUrl(uStr)) {
                                                val currentTitle = view?.title?.takeIf { it.isNotBlank() } ?: title
                                                HeikaDownloadManager.enqueueHttpDownload(
                                                    context = context,
                                                    url = uStr,
                                                    userAgent = view?.settings?.userAgentString,
                                                    pageTitle = currentTitle,
                                                    referer = view?.url,
                                                )
                                            } else if (u.scheme == "https" && u.host == trustedHost && u.path.orEmpty().startsWith("/apps")) {
                                                view?.loadUrl(uStr)
                                            } else {
                                                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, u)) }
                                            }
                                            v?.destroy()
                                            return true
                                        }
                                    }
                                }
                                transport.webView = temp
                                resultMsg.sendToTarget()
                                return true
                            }

                            // 网页里的「选择图片/文件」必须真的弹出系统选择器：
                            // 先按网页声明的类型建 Intent，失败再退回通用选择器，最后才放弃。
                            override fun onShowFileChooser(
                                webView: WebView?,
                                filePathCallback: ValueCallback<Array<Uri>>?,
                                fileChooserParams: FileChooserParams?,
                            ): Boolean {
                                pendingFileChooser?.onReceiveValue(null)
                                pendingFileChooser = null
                                val declared = fileChooserParams?.acceptTypes
                                    ?.filter { it.isNotBlank() }
                                    ?.joinToString(",")
                                    ?.takeIf { it.isNotEmpty() }
                                val candidates = buildList {
                                    runCatching { fileChooserParams?.createIntent() }.getOrNull()?.let(::add)
                                    add(Intent(Intent.ACTION_GET_CONTENT).apply {
                                        addCategory(Intent.CATEGORY_OPENABLE)
                                        type = declared ?: "*/*"
                                    })
                                    add(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                                        addCategory(Intent.CATEGORY_OPENABLE)
                                        type = "*/*"
                                    })
                                }
                                pendingFileChooser = filePathCallback
                                for (intent in candidates) {
                                    val launched = runCatching { fileChooserLauncher.launch(intent) }.isSuccess
                                    if (launched) return true
                                }
                                pendingFileChooser = null
                                filePathCallback?.onReceiveValue(null)
                                runCatching {
                                    Toast.makeText(context, HeikaLocale.t("没有可用的文件选择器"), Toast.LENGTH_SHORT).show()
                                }
                                return false
                            }

                            override fun onJsAlert(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                                val host = view?.context ?: return false
                                AlertDialog.Builder(host)
                                    .setMessage(message.orEmpty())
                                    .setPositiveButton(HeikaLocale.t("确定")) { _, _ -> result?.confirm() }
                                    .setOnCancelListener { result?.cancel() }
                                    .show()
                                return true
                            }

                            override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                                val host = view?.context ?: return false
                                AlertDialog.Builder(host)
                                    .setMessage(message.orEmpty())
                                    .setNegativeButton(HeikaLocale.t("取消")) { _, _ -> result?.cancel() }
                                    .setPositiveButton(HeikaLocale.t("确定")) { _, _ -> result?.confirm() }
                                    .setOnCancelListener { result?.cancel() }
                                    .show()
                                return true
                            }

                            override fun onJsPrompt(
                                view: WebView?,
                                url: String?,
                                message: String?,
                                defaultValue: String?,
                                result: JsPromptResult?,
                            ): Boolean {
                                val host = view?.context ?: return false
                                val input = EditText(host).apply {
                                    setText(defaultValue.orEmpty())
                                    setSelection(text.length)
                                }
                                AlertDialog.Builder(host)
                                    .setMessage(message.orEmpty())
                                    .setView(input)
                                    .setNegativeButton(HeikaLocale.t("取消")) { _, _ -> result?.cancel() }
                                    .setPositiveButton(HeikaLocale.t("确定")) { _, _ -> result?.confirm(input.text.toString()) }
                                    .setOnCancelListener { result?.cancel() }
                                    .show()
                                return true
                            }
                        }
                        webViewClient = object : WebViewClient() {
                            override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? {
                                val reqUrl = request?.url
                                if (reqUrl != null && request.method.equals("GET", ignoreCase = true)) {
                                    val trustedHost = Uri.parse(BuildConfig.API_BASE_URL).host
                                    if (reqUrl.host.equals(trustedHost, ignoreCase = true)) {
                                        val reqPath = reqUrl.path.orEmpty()
                                        if (reqPath.startsWith(ExploreAssetSyncManager.EXPLORE_PATH_PREFIX)) {
                                            ExploreAssetSyncManager.buildCacheResponseIfAvailable(reqPath)?.let { return it }
                                        }
                                    }
                                }
                                return super.shouldInterceptRequest(view, request)
                            }

                            override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
                                super.doUpdateVisitedHistory(view, url, isReload)
                                canGoBack = view?.canGoBack() == true
                                if (!url.isNullOrBlank() && url != "about:blank") {
                                    currentWebPath = runCatching { Uri.parse(url).path.orEmpty().trimEnd('/').ifEmpty { "/" } }.getOrDefault(currentWebPath)
                                }
                            }

                            override fun onPageCommitVisible(view: WebView?, url: String?) {
                                super.onPageCommitVisible(view, url)
                                if (!url.isNullOrBlank() && url != "about:blank") {
                                    committed = true
                                }
                            }

                            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                                val target = request?.url ?: return false
                                val trustedHost = Uri.parse(BuildConfig.API_BASE_URL).host
                                if (target.scheme == "https" && target.host == trustedHost) {
                                    val targetPath = target.path.orEmpty()
                                    if (path.startsWith("/apps") && (targetPath == "/" || targetPath.isEmpty())) {
                                        latestEvent.value("switch_platform", JSONObject().put("target", "heika"))
                                        return true
                                    }
                                    if (path.startsWith("/apps") && targetPath.startsWith("/store")) {
                                        val storePath = targetPath + (target.query?.let { "?$it" } ?: "")
                                        latestEvent.value("open_mall", JSONObject().put("path", storePath))
                                        return true
                                    }
                                    return false
                                }
                                // 外部链接交由系统处理，防止携带 HeikaNative 桥接的 WebView 打开第三方页面。
                                runCatching {
                                    val ctx = view?.context ?: return true
                                    ctx.startActivity(Intent(Intent.ACTION_VIEW, target))
                                }
                                return true
                            }
                            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                                failed = null
                            }

                            override fun onPageFinished(view: WebView, url: String?) {
                                if (!url.isNullOrBlank() && url != "about:blank") {
                                    // 清除复用池过渡的 about:blank 首条历史，避免返回落在白页。
                                    val list = view.copyBackForwardList()
                                    if (list.size > 1 && list.getItemAtIndex(0)?.url == "about:blank") {
                                        view.clearHistory()
                                    }
                                    committed = true
                                }
                                progress = 1f
                                // 双保险：隐藏重复导航 + 修复部分 Android WebView 下 dvh 弹窗被压扁截断的问题
                                val wvFixJs = """
                                    try{
                                      document.documentElement.classList.add('heika-in-app');
                                      if(!document.getElementById('__heika_wv_fix')){
                                        var s=document.createElement('style');
                                        s.id='__heika_wv_fix';
                                        s.textContent='.wf-modal-mask{position:fixed!important;inset:0!important;width:100%!important;height:100%!important;}.wf-modal{max-height:min(82vh,82%,620px)!important;}.subscription-dialog{max-height:min(90vh,90%,760px)!important;}';
                                        (document.head||document.documentElement).appendChild(s);
                                      }
                                    }catch(e){};
                                """.trimIndent()
                                view.evaluateJavascript(
                                    wvFixJs + themeSyncJs(themeName, themeColorHex) + "\n" + HeikaDownloadManager.buildBlobInterceptJs(),
                                    null,
                                )
                            }

                            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                                if (request.isForMainFrame) failed = "页面加载失败，请检查网络后重试"
                            }
                        }
                        webView = this
                    }
                },
                update = { view -> webView = view },
            )
            var lastLoadedKey by remember { mutableStateOf<String?>(null) }
            LaunchedEffect(path, reloadKey, sessionReady) {
                // 等待登录态就绪后按 (path, reloadKey) 严格单次加载，避免重组或票据波动触发二次 loadUrl。
                if (!sessionReady) return@LaunchedEffect
                val loadKey = "$path#$reloadKey"
                if (lastLoadedKey == loadKey) return@LaunchedEffect
                lastLoadedKey = loadKey
                progress = 0f
                committed = false
                failed = null
                val normalizedPath = if (path.startsWith("/apps")) {
                    var p = path
                    if (!p.contains("app=1")) p += (if (p.contains("?")) "&" else "?") + "app=1"
                    if (!p.contains("from=app")) p += (if (p.contains("?")) "&" else "?") + "from=app"
                    p
                } else path
                val base = BuildConfig.API_BASE_URL.trimEnd('/') + normalizedPath
                val ticketToUse = when {
                    !pendingFreshTicket.isNullOrBlank() -> pendingFreshTicket.also { pendingFreshTicket = null }
                    reloadKey == 0 && !bridgeTicket.isNullOrBlank() -> bridgeTicket
                    else -> null
                }
                val target = if (!ticketToUse.isNullOrBlank()) {
                    base + (if (base.contains("?")) "&" else "?") + "bridge_ticket=" + Uri.encode(ticketToUse)
                } else base
                webView?.loadUrl(target)
            }
            // APP 完成装扮渲染后把配置版本回执给网页（4.3「APP 已应用」）。
            LaunchedEffect(Unit) {
                decorSynced?.collect { version ->
                    webView?.evaluateJavascript(
                        "window.__heikaDecorApplied && window.__heikaDecorApplied(" + JSONObject.quote(version) + ")",
                        null,
                    )
                }
            }
            // 过渡页：平滑插值进度 + 对应场景的暗金矢量图标，消除生硬跳变。
            val targetProgress = if (!sessionReady) 0.24f else maxOf(0.24f, progress.coerceIn(0f, 1f))
            val smoothProgress by animateFloatAsState(
                targetValue = targetProgress,
                animationSpec = tween(durationMillis = 260, easing = FastOutSlowInEasing),
                label = "heika-web-smooth-progress",
            )
            if ((!sessionReady || (!committed && progress < 1f)) && failed == null) {
                val lowerPath = path.lowercase()
                val stageIcon = when {
                    !sessionReady -> HeikaIcons.Shield
                    lowerPath.contains("support") || lowerPath.contains("help") -> HeikaIcons.Messages
                    lowerPath.contains("member") || lowerPath.contains("decor") || lowerPath.contains("vip") -> HeikaIcons.StarFilled
                    lowerPath.contains("download") -> HeikaIcons.Download
                    else -> HeikaIcons.Discovery
                }
                val goldAccent = Color(0xFFD8BA7A)
                Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background), contentAlignment = Alignment.Center) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(54.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(goldAccent.copy(alpha = 0.14f))
                                .border(1.dp, goldAccent.copy(alpha = 0.36f), RoundedCornerShape(16.dp)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = stageIcon,
                                contentDescription = null,
                                tint = goldAccent,
                                modifier = Modifier.size(24.dp),
                            )
                        }
                        HeikaLoadingIndicator(
                            text = if (!sessionReady) stageText ?: HeikaLocale.t("正在同步网页登录态…") else "正在打开「$title」 ${(smoothProgress * 100).toInt()}%",
                            progress = smoothProgress,
                            color = goldAccent,
                            barWidth = 176.dp,
                        )
                    }
                }
            }
            if (failed != null) {
                Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
                    Column(
                        Modifier.align(Alignment.Center).padding(28.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text(failed ?: "", color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp)
                        Text(HeikaLocale.t("可以重试，或返回上一页继续使用。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            TextButton(onClick = {
                                if (!syncConfirmed && latestRequestFreshTicket.value != null) {
                                    triggerFreshSync()
                                } else {
                                    reloadKey++
                                }
                            }) { Text(HeikaLocale.t("重试")) }
                            TextButton(onClick = onBack) { Text(HeikaLocale.t("返回")) }
                        }
                    }
                }
            }
            customFullscreenView?.let { fsView ->
                AndroidView(
                    modifier = Modifier.fillMaxSize().background(Color.Black),
                    factory = { ctx ->
                        FrameLayout(ctx).apply {
                            layoutParams = ViewGroup.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT,
                            )
                        }
                    },
                    update = { container ->
                        if (fsView.parent !== container) {
                            (fsView.parent as? ViewGroup)?.removeView(fsView)
                            container.removeAllViews()
                            container.addView(
                                fsView,
                                FrameLayout.LayoutParams(
                                    ViewGroup.LayoutParams.MATCH_PARENT,
                                    ViewGroup.LayoutParams.MATCH_PARENT,
                                ),
                            )
                        }
                    },
                )
            }
        }
    }
    DisposableEffect(hostContext) {
        onDispose {
            pendingBackResults.values.forEach { mainHandler.removeCallbacks(it) }
            pendingBackResults.clear()
            hideCustomView()
            hostContext.findActivity()?.requestedOrientation = originalOrientation
            webView?.let { wv ->
                HeikaWebViewPool.recycleInternal(hostContext, wv)
            }
            webView = null
        }
    }
}

/** 只暴露已定义的动作，令牌按需读取，不落到 URL 或页面源码里。 */
private class Bridge(
    private val session: () -> String?,
    private val onEvent: (String, JSONObject) -> Unit,
    private val onPostMessage: (String) -> Unit,
    private val onOrientation: (String) -> Unit,
) {
    @JavascriptInterface
    fun session(): String = session().orEmpty()

    @JavascriptInterface
    fun postMessage(message: String) {
        onPostMessage(message)
    }

    @JavascriptInterface
    fun post(message: String) {
        val payload = runCatching { JSONObject(message) }.getOrNull() ?: return
        val type = payload.optString("type")
        if (type.isBlank()) return
        onEvent(type, payload)
    }

    /**
     * 合集封面保存成功后的回执。
     *
     * 网页侧按 `HeikaNative.coverUpdated?.(seriesId)` 调用，
     * 这里转成统一事件，原生列表据此立即重拉封面，不必等用户手动刷新。
     */
    @JavascriptInterface
    fun coverUpdated(seriesId: String) {
        onEvent("cover-updated", JSONObject().put("seriesId", seriesId))
    }

    /** 网页主动关闭容器的统一出口。 */
    @JavascriptInterface
    fun close() {
        onEvent("close", JSONObject())
    }

    /** 网页触发轻量触感反馈。 */
    @JavascriptInterface
    fun haptic(style: String) {
        onEvent("haptic", JSONObject().put("style", style))
    }

    /** 探索乐园横屏小游戏申请切换屏幕方向。 */
    @JavascriptInterface
    fun setOrientation(mode: String) {
        onOrientation(mode)
    }
}

private fun Context.findActivity(): Activity? {
    var current: Context = this
    while (current is ContextWrapper) {
        if (current is Activity) return current
        current = current.baseContext
    }
    return null
}

private fun themeSyncJs(themeName: String, themeColorHex: String): String =
    """
    (function(){
      try {
        document.documentElement.classList.add('heika-native-app');
        document.documentElement.dataset.theme = '$themeName';
        document.documentElement.dataset.themeMode = '$themeName';
        try { localStorage.setItem('heika-theme', '$themeName'); } catch(e) {}
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', '$themeColorHex');
        window.dispatchEvent(new CustomEvent('heika:theme-change', { detail: { theme: '$themeName' } }));
      } catch (e) {}
    })();
    """.trimIndent()
