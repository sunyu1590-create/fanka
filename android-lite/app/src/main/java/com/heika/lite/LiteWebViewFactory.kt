package com.heika.lite

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.CookieManager
import android.webkit.ServiceWorkerController
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature
import java.io.File
import java.util.Locale
import java.util.concurrent.Executors

/** WebView 创建与安全基线，所有配置集中在此，避免页面各自调整。 */
object LiteWebViewFactory {

    private val cacheExecutor = Executors.newSingleThreadExecutor()

    /**
     * 按性能档位给出缓存预算上限，与网页端最新 4 层缓存架构协同：
     * - ULTRA_LIGHT：96 MB（低端机/内存紧张优先回收）
     * - BALANCED：192 MB（兼顾图片 SWR 与存储占用）
     * - FULL：320 MB（覆盖 SW 媒体缓存 + WebView HTTP 缓存）
     */
    fun budgetMbForMode(mode: PerformanceMode, userBudgetMb: Int): Int {
        val cap = when (mode) {
            PerformanceMode.ULTRA_LIGHT -> 96
            PerformanceMode.BALANCED -> 192
            PerformanceMode.FULL, PerformanceMode.AUTO -> 320
        }
        return minOf(cap, userBudgetMb.coerceIn(64, 512))
    }

    @SuppressLint("SetJavaScriptEnabled")
    fun create(context: Context, hardwareAccelerated: Boolean): WebView {
        val view = WebView(context)
        // 生产环境不开放远程调试。
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        view.isVerticalScrollBarEnabled = false
        view.isHorizontalScrollBarEnabled = false
        view.overScrollMode = WebView.OVER_SCROLL_NEVER
        view.setBackgroundColor(if (LiteRuntimeState.darkActive) 0xFF000000.toInt() else 0xFFFFFFFF.toInt())

        val settings: WebSettings = view.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        @Suppress("DEPRECATION")
        settings.databaseEnabled = true
        // 网页业务使用 localStorage/IndexedDB（heika-public-content-v2、heika-profile-cover-v1）保存草稿与状态。
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        @Suppress("DEPRECATION")
        settings.allowFileAccessFromFileURLs = false
        @Suppress("DEPRECATION")
        settings.allowUniversalAccessFromFileURLs = false
        settings.javaScriptCanOpenWindowsAutomatically = false
        settings.setSupportMultipleWindows(false)
        settings.mediaPlaybackRequiresUserGesture = true
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.loadsImagesAutomatically = true
        settings.blockNetworkImage = false
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.setSupportZoom(false)
        settings.textZoom = 100
        settings.offscreenPreRaster =
            hardwareAccelerated && LiteRuntimeState.effectiveMode == PerformanceMode.FULL

        // 允许网页端 Service Worker（public/sw.js）接管静态资源与图片 SWR，同时锁死本地文件/content 访问。
        runCatching {
            val swSettings = ServiceWorkerController.getInstance().serviceWorkerWebSettings
            swSettings.cacheMode = WebSettings.LOAD_DEFAULT
            swSettings.allowContentAccess = false
            swSettings.allowFileAccess = false
            swSettings.blockNetworkLoads = false
        }

        runCatching {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.SAFE_BROWSING_ENABLE)) {
                WebSettingsCompat.setSafeBrowsingEnabled(settings, true)
            }
        }
        runCatching {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
                // 网页自带深浅色体系，禁止系统二次反色。
                WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, false)
            }
        }

        val cookies = CookieManager.getInstance()
        cookies.setAcceptCookie(true)
        // 第三方 Cookie 在混合架构里没有业务需要。
        cookies.setAcceptThirdPartyCookies(view, false)

        return view
    }

    /**
     * 后台异步执行缓存预算巡检：统计私有 cacheDir（含 WebView HTTP 缓存），
     * 超出当前性能档位预算时自动回收 HTTP 缓存（保留登录态、SW 离线壳与草稿）。
     */
    fun applyCacheBudgetAsync(
        view: WebView,
        budgetMb: Int,
        cacheDir: File,
        onResult: ((beforeBytes: Long, evicted: Boolean) -> Unit)? = null
    ) {
        val budgetBytes = budgetMb.toLong() * 1024L * 1024L
        cacheExecutor.execute {
            val size = directorySize(cacheDir)
            if (size > budgetBytes) {
                view.post {
                    runCatching { view.clearCache(true) }
                    onResult?.invoke(size, true)
                }
            } else {
                onResult?.invoke(size, false)
            }
        }
    }

    fun splashCacheDir(context: Context): File = File(context.filesDir, "app_splash")

    fun directorySize(dir: File): Long {
        if (!dir.exists()) return 0L
        return runCatching {
            dir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
        }.getOrDefault(0L)
    }

    fun formatBytesMb(bytes: Long): String =
        String.format(Locale.US, "%.2f MB", bytes.coerceAtLeast(0L) / (1024.0 * 1024.0))

    /**
     * 清理网页缓存以适配最新 4 层缓存架构：
     * - 清理 WebView HTTP/磁盘缓存；
     * - 安全清理 Service Worker 的 heika-* CacheStorage 与旧版遗留 heika-public-content-v1；
     * - 严格保留 Cookie（登录态）与 localStorage 草稿。
     */
    fun clearWebCache(view: WebView, clearStorage: Boolean, onDone: (Boolean) -> Unit) {
        runCatching {
            view.clearCache(true)
            val clearSwAndLegacyDbJs = """
                (function(){
                  try {
                    if (typeof caches !== 'undefined' && caches.keys) {
                      caches.keys().then(function(keys){
                        keys.forEach(function(k){ if (k && k.indexOf('heika-') === 0) { caches.delete(k); } });
                      });
                    }
                    if (typeof indexedDB !== 'undefined' && indexedDB.deleteDatabase) {
                      indexedDB.deleteDatabase('heika-public-content-v1');
                    }
                  } catch (e) {}
                })();
            """.trimIndent()
            runCatching { view.evaluateJavascript(clearSwAndLegacyDbJs, null) }
            if (clearStorage) {
                runCatching { WebStorageBridge.clearLocalStorage() }
            }
            CookieManager.getInstance().flush()
        }.onSuccess { onDone(true) }.onFailure { onDone(false) }
    }
}

/** 隔离 localStorage 清理，避免误调用将草稿一起删除。 */
internal object WebStorageBridge {
    fun clearLocalStorage() {
        // 由网页端在收到清缓存指令后自行决定清理范围，原生侧不直接清空 localStorage，
        // 以免删掉未发布草稿。这里只做占位，真实清理由网页运行时完成。
    }
}
