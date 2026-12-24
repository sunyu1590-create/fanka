package com.heika.nativeapp.feature.web

import androidx.compose.foundation.layout.statusBarsPadding
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.webkit.JavascriptInterface
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import android.widget.EditText
import android.widget.Toast
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.heika.nativeapp.core.data.BuildConfig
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
    decorSynced: kotlinx.coroutines.flow.Flow<String>? = null,
    // 登录态与票据是否已经准备好；未就绪时先显示同一张进度页，不在外层再插一个阻塞圆圈。
    sessionReady: Boolean = true,
    stageText: String? = null,
    // 网页自带完整顶栏时（如管理后台）隐藏原生头，避免同时出现两个返回键。
    showHeader: Boolean = true,
    onBack: () -> Unit,
    onEvent: (type: String, payload: JSONObject) -> Unit,
) {
    var progress by remember(path) { mutableFloatStateOf(0f) }
    var failed by remember(path) { mutableStateOf<String?>(null) }
    var reloadKey by remember(path) { mutableIntStateOf(0) }
    var webView by remember { mutableStateOf<WebView?>(null) }
    val isDarkTheme = LocalHeikaDark.current
    val themeName = if (isDarkTheme) "dark" else "light"
    val themeColorHex = if (isDarkTheme) "#101115" else "#F6F5F1"
    LaunchedEffect(isDarkTheme, webView) {
        webView?.evaluateJavascript(themeSyncJs(themeName, themeColorHex), null)
    }
    var canGoBack by remember(path) { mutableStateOf(false) }
    var lastBackUrl by remember(path) { mutableStateOf<String?>(null) }
    val entryPath = remember(path) { path.substringBefore("?").trimEnd('/').ifEmpty { "/" } }
    // 会话是异步恢复的：桥接对象在 factory 里创建一次，用 State 读取最新值，
    // 避免网页脚本拿到创建时还没准备好的空会话。
    val latestSession = rememberUpdatedState(sessionJson)
    val latestEvent = rememberUpdatedState(onEvent)

    // 需求五：APP 内网页的文件选择支持。网页 <input type="file"> 由系统选择器接管，
    // 选中的图片回传给 WebView；取消时必须回传 null，否则网页侧回调泄漏。
    // 系统返回键防卡死协议：若当前已处于入口路径或连续后退未发生 URL 变化（SPA/设置页重定向死循环），
    // 立即调用 onBack() 退回原生 APP，避免卡死在网页设置页。
    BackHandler(enabled = canGoBack) {
        val current = webView?.url.orEmpty()
        val currentPath = runCatching { Uri.parse(current).path.orEmpty().trimEnd('/').ifEmpty { "/" } }.getOrDefault("/")
        val atEntry = current.isBlank() || (currentPath == entryPath && !current.contains("settings="))
        if (atEntry || current == lastBackUrl) {
            lastBackUrl = null
            onBack()
        } else {
            lastBackUrl = current
            webView?.goBack()
        }
    }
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

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        if (showHeader) {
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
                            contentDescription = "刷新",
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
                    // 用 Activity 作为 WebView 的 context：原生 select 选择器与文件选择器
                    // 都是 Dialog，必须挂在 Activity 窗口上；Application context 会静默不弹。
                    WebView(context.findActivity() ?: context).apply {
                        layoutParams = android.view.ViewGroup.LayoutParams(
                            android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                            android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                        )
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.useWideViewPort = true
                        settings.loadWithOverviewMode = true
                        settings.builtInZoomControls = false
                        settings.displayZoomControls = false
                        settings.allowFileAccess = false
                        settings.allowContentAccess = true
                        settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW
                        settings.setSupportMultipleWindows(true)
                        setDownloadListener { url, _, _, _, _ ->
                            runCatching {
                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                            }
                        }
                        setBackgroundColor(android.graphics.Color.TRANSPARENT)
                        addJavascriptInterface(Bridge({ latestSession.value }, { type, payload -> latestEvent.value(type, payload) }), "HeikaNative")
                        webChromeClient = object : WebChromeClient() {
                            override fun onProgressChanged(view: WebView, newProgress: Int) {
                                progress = newProgress / 100f
                            }

                            override fun onCreateWindow(
                                view: WebView?,
                                isDialog: Boolean,
                                isUserGesture: Boolean,
                                resultMsg: android.os.Message?,
                            ): Boolean {
                                val href = view?.hitTestResult?.extra
                                if (!href.isNullOrBlank()) {
                                    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(href))) }
                                    return false
                                }
                                val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                                val temp = WebView(context).apply {
                                    webViewClient = object : WebViewClient() {
                                        override fun shouldOverrideUrlLoading(v: WebView?, req: WebResourceRequest?): Boolean {
                                            val u = req?.url ?: return true
                                            val trustedHost = Uri.parse(BuildConfig.API_BASE_URL).host
                                            if (u.scheme == "https" && u.host == trustedHost && u.path.orEmpty().startsWith("/apps")) {
                                                view?.loadUrl(u.toString())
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
                                    Toast.makeText(context, "没有可用的文件选择器", Toast.LENGTH_SHORT).show()
                                }
                                return false
                            }

                            override fun onJsAlert(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                                val host = view?.context ?: return false
                                AlertDialog.Builder(host)
                                    .setMessage(message.orEmpty())
                                    .setPositiveButton("确定") { _, _ -> result?.confirm() }
                                    .setOnCancelListener { result?.cancel() }
                                    .show()
                                return true
                            }

                            override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                                val host = view?.context ?: return false
                                AlertDialog.Builder(host)
                                    .setMessage(message.orEmpty())
                                    .setNegativeButton("取消") { _, _ -> result?.cancel() }
                                    .setPositiveButton("确定") { _, _ -> result?.confirm() }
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
                                    .setNegativeButton("取消") { _, _ -> result?.cancel() }
                                    .setPositiveButton("确定") { _, _ -> result?.confirm(input.text.toString()) }
                                    .setOnCancelListener { result?.cancel() }
                                    .show()
                                return true
                            }
                        }
                        webViewClient = object : WebViewClient() {
                            override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
                                super.doUpdateVisitedHistory(view, url, isReload)
                                canGoBack = view?.canGoBack() == true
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
                                    wvFixJs + themeSyncJs(themeName, themeColorHex),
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
                failed = null
                val normalizedPath = if (path.startsWith("/apps")) {
                    var p = path
                    if (!p.contains("app=1")) p += (if (p.contains("?")) "&" else "?") + "app=1"
                    if (!p.contains("from=app")) p += (if (p.contains("?")) "&" else "?") + "from=app"
                    p
                } else path
                val base = BuildConfig.API_BASE_URL.trimEnd('/') + normalizedPath
                val target = if (reloadKey == 0 && !bridgeTicket.isNullOrBlank()) {
                    base + (if (base.contains("?")) "&" else "?") + "bridge_ticket=" + Uri.encode(bridgeTicket)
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
            if ((progress < 1f || !sessionReady) && failed == null) {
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
                            text = if (!sessionReady) stageText ?: "正在同步网页登录态…" else "正在打开「$title」 ${(smoothProgress * 100).toInt()}%",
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
                        Text("可以重试，或返回上一页继续使用。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            TextButton(onClick = { reloadKey++ }) { Text("重试") }
                            TextButton(onClick = onBack) { Text("返回") }
                        }
                    }
                }
            }
        }
    }
    DisposableEffect(Unit) {
        onDispose {
            webView?.apply {
                stopLoading()
                removeJavascriptInterface("HeikaNative")
                destroy()
            }
            webView = null
        }
    }
}

/** 只暴露已定义的动作，令牌按需读取，不落到 URL 或页面源码里。 */
private class Bridge(
    private val session: () -> String?,
    private val onEvent: (String, JSONObject) -> Unit,
) {
    @JavascriptInterface
    fun session(): String = session().orEmpty()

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
