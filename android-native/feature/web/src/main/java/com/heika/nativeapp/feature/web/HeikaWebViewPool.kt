package com.heika.nativeapp.feature.web

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.MutableContextWrapper
import android.net.Uri
import android.os.Build
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import com.heika.nativeapp.data.HeikaDownloadManager
import java.net.InetAddress
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * 端内浏览器 & 站内混排容器统一预热复用池 + 轻量 DNS 预热器：
 * - 启动空闲时在主线程 IdleHandler 预创建至多 1 个热身 WebView（挂载 MutableContextWrapper(appContext)，
 *   空闲态零 Activity 泄漏，站内取出时动态切到当前 Activity 以保证 <select> / Dialog / 文件选择器正常弹出）；
 * - 严格安全隔离：归还与外链复用时一律移除 `HeikaNative` JS 桥、清空客户回调与历史并切换权限配置，
 *   防止第三方外链接触到站内登录态桥接；
 * - 站内页面关闭 `FORCE_DARK` 避免双重反转破坏网页深浅色与 3D 切图配色。
 */
object HeikaWebViewPool {
    private const val DARK_BG_EXTERNAL = 0xFF0E1014.toInt()
    private const val LIGHT_BG_EXTERNAL = 0xFFF6F4EF.toInt()
    private const val DARK_BG_INTERNAL = 0xFF101115.toInt()
    private const val LIGHT_BG_INTERNAL = 0xFFF6F5F1.toInt()

    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val preconnectedHosts = ConcurrentHashMap<String, Long>()
    @Volatile
    private var warmWebView: WebView? = null
    @Volatile
    private var warmScheduled = false

    fun scheduleWarmUp(context: Context) {
        val appContext = context.applicationContext
        if (warmWebView != null || warmScheduled) return
        warmScheduled = true
        Looper.getMainLooper().queue.addIdleHandler {
            if (warmWebView == null) {
                runCatching {
                    warmWebView = createBase(appContext).also {
                        configureExternal(it, dark = true)
                    }
                }
            }
            warmScheduled = false
            false
        }
    }

    /** 提前做极轻量 DNS 预热，避免用户点开外链或站内子页后干等握手。 */
    fun preconnect(url: String) {
        val host = runCatching { Uri.parse(url.trim()).host?.lowercase() }.getOrNull() ?: return
        if (host.isBlank()) return
        val now = System.currentTimeMillis()
        val last = preconnectedHosts[host] ?: 0L
        if (now - last < 60_000L) return
        preconnectedHosts[host] = now
        ioScope.launch {
            runCatching { InetAddress.getByName(host) }
        }
    }

    /** 第三方外链专用取出：强制无桥接、禁 content 访问、开启安全浏览与缩放。 */
    fun acquire(context: Context, dark: Boolean): WebView {
        val appContext = context.applicationContext
        val wv = takeOrCreate(appContext)
        (wv.context as? MutableContextWrapper)?.baseContext = appContext
        stripBridgeAndCallbacks(wv)
        configureExternal(wv, dark)
        wv.onResume()
        wv.resumeTimers()
        return wv
    }

    /** 站内自有页专用取出（探索乐园 / 福利中心 / 商城 / 会员等）：挂载 live Activity Context。 */
    fun acquireInternal(context: Context, dark: Boolean): WebView {
        val appContext = context.applicationContext
        ExploreAssetSyncManager.init(appContext)
        val wv = takeOrCreate(appContext)
        val activity = context.findActivity()
        (wv.context as? MutableContextWrapper)?.baseContext = activity ?: appContext
        stripBridgeAndCallbacks(wv)
        configureInternal(wv, dark)
        wv.onResume()
        wv.resumeTimers()
        return wv
    }

    fun recycle(context: Context, webView: WebView) {
        recycleCommon(context.applicationContext, webView)
    }

    fun recycleInternal(context: Context, webView: WebView) {
        recycleCommon(context.applicationContext, webView)
    }

    fun clear() {
        val wv = warmWebView
        warmWebView = null
        if (wv != null) {
            runCatching {
                stripBridgeAndCallbacks(wv)
                wv.stopLoading()
                wv.destroy()
            }
        }
    }

    fun applyThemeBackground(
        webView: WebView,
        dark: Boolean,
        allowForceDark: Boolean = true,
    ) {
        val bg = when {
            allowForceDark && dark -> DARK_BG_EXTERNAL
            allowForceDark -> LIGHT_BG_EXTERNAL
            dark -> DARK_BG_INTERNAL
            else -> LIGHT_BG_INTERNAL
        }
        webView.setBackgroundColor(bg)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            runCatching {
                @Suppress("DEPRECATION")
                webView.settings.forceDark = if (allowForceDark && dark) {
                    WebSettings.FORCE_DARK_ON
                } else {
                    WebSettings.FORCE_DARK_OFF
                }
            }
        }
    }

    private fun takeOrCreate(appContext: Context): WebView {
        val existing = warmWebView
        warmWebView = null
        return existing ?: createBase(appContext)
    }

    private fun recycleCommon(appContext: Context, webView: WebView) {
        runCatching {
            (webView.parent as? ViewGroup)?.removeView(webView)
            stripBridgeAndCallbacks(webView)
            webView.stopLoading()
            webView.clearHistory()
            // 等待 about:blank 真正提交后再二次清历史，彻底避免复用 WebView 时残留上一条链接的后退栈
            webView.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    runCatching { view?.clearHistory() }
                    runCatching { view?.webViewClient = WebViewClient() }
                }
            }
            webView.loadUrl("about:blank")
            webView.removeAllViews()
            (webView.context as? MutableContextWrapper)?.baseContext = appContext
            if (warmWebView == null) {
                configureExternal(webView, dark = true)
                warmWebView = webView
            } else {
                webView.destroy()
            }
        }.onFailure {
            runCatching { webView.destroy() }
        }
        if (warmWebView == null) scheduleWarmUp(appContext)
    }

    private fun stripBridgeAndCallbacks(webView: WebView) {
        runCatching { webView.removeJavascriptInterface("HeikaNative") }
        runCatching { webView.removeJavascriptInterface(HeikaDownloadManager.JS_BRIDGE_NAME) }
        runCatching { webView.setOnScrollChangeListener(null) }
        runCatching { webView.setDownloadListener(null) }
        runCatching { webView.webViewClient = WebViewClient() }
        runCatching { webView.webChromeClient = null }
    }

    private fun createBase(appContext: Context): WebView =
        WebView(MutableContextWrapper(appContext)).apply {
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_IF_CONTENT_SCROLLS
            runCatching {
                CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
            }
        }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureExternal(webView: WebView, dark: Boolean) {
        applyThemeBackground(webView, dark, allowForceDark = true)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(true)
            builtInZoomControls = true
            displayZoomControls = false
            mediaPlaybackRequiresUserGesture = false
            offscreenPreRaster = true
            safeBrowsingEnabled = true
            setSupportMultipleWindows(false)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureInternal(webView: WebView, dark: Boolean) {
        applyThemeBackground(webView, dark, allowForceDark = false)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            mediaPlaybackRequiresUserGesture = false
            offscreenPreRaster = true
            safeBrowsingEnabled = true
            setSupportMultipleWindows(true)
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
}
