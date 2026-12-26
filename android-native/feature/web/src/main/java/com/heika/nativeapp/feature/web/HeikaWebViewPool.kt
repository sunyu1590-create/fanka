package com.heika.nativeapp.feature.web

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebSettings
import android.webkit.WebView
import java.net.InetAddress
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * 端内浏览器极速复用池 & 轻量 DNS 预热器：
 * - 启动空闲时在主线程 IdleHandler 预创建至多 1 个热身 WebView，消除首次打开 400–900ms 冷启动卡顿；
 * - 统一开启缓存、DOM Storage、安全浏览、离屏预栅格化与硬件层加速；
 * - 归还时清理历史与画面并回收复用，系统内存紧张时可调用 clear() 立即释放。
 */
object HeikaWebViewPool {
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
                    warmWebView = createConfigured(appContext, dark = true)
                }
            }
            warmScheduled = false
            false
        }
    }

    /** 提前做极轻量 DNS 预热，避免用户点开外链后干等握手。 */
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

    fun acquire(context: Context, dark: Boolean): WebView {
        val existing = warmWebView
        warmWebView = null
        val wv = if (existing != null) {
            existing.also { applyThemeBackground(it, dark) }
        } else {
            createConfigured(context.applicationContext, dark)
        }
        wv.onResume()
        wv.resumeTimers()
        return wv
    }

    fun recycle(context: Context, webView: WebView) {
        runCatching {
            (webView.parent as? ViewGroup)?.removeView(webView)
            webView.stopLoading()
            webView.setOnScrollChangeListener(null)
            webView.loadUrl("about:blank")
            webView.clearHistory()
            webView.removeAllViews()
            if (warmWebView == null) {
                warmWebView = webView
            } else {
                webView.destroy()
            }
        }.onFailure {
            runCatching { webView.destroy() }
        }
        // 确保归还后若池为空，下个空闲周期补位。
        if (warmWebView == null) scheduleWarmUp(context)
    }

    fun clear() {
        val wv = warmWebView
        warmWebView = null
        if (wv != null) {
            runCatching {
                wv.stopLoading()
                wv.destroy()
            }
        }
    }

    fun applyThemeBackground(webView: WebView, dark: Boolean) {
        webView.setBackgroundColor(if (dark) 0xFF0E1014.toInt() else 0xFFF6F4EF.toInt())
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            runCatching {
                @Suppress("DEPRECATION")
                webView.settings.forceDark = if (dark) WebSettings.FORCE_DARK_ON else WebSettings.FORCE_DARK_OFF
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createConfigured(context: Context, dark: Boolean): WebView =
        WebView(context).apply {
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_IF_CONTENT_SCROLLS
            applyThemeBackground(this, dark)
            settings.apply {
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
            runCatching {
                CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
            }
        }
}
