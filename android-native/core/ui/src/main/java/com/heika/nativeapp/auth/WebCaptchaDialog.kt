package com.heika.nativeapp.auth

import android.annotation.SuppressLint
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.LocalHeikaDark

private const val CAPTCHA_EMBED_BASE_URL = "https://heika.cloud/auth/captcha-embed"

/**
 * 复用网页端全新人机验证滑块（/auth/captcha-embed），通过 JS Bridge 回传一次性 captcha_ticket。
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun WebCaptchaDialog(
    purpose: String = "login",
    onVerified: (ticket: String) -> Unit,
    onDismiss: () -> Unit,
) {
    val isDark = LocalHeikaDark.current
    val mainHandler = remember { Handler(Looper.getMainLooper()) }
    var loading by remember { mutableStateOf(true) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var reloadNonce by remember { mutableStateOf(0) }

    val embedUrl = remember(purpose, isDark, reloadNonce) {
        val safePurpose = if (purpose in setOf("login", "signup", "reset")) purpose else "login"
        val theme = if (isDark) "dark" else "light"
        "$CAPTCHA_EMBED_BASE_URL?purpose=$safePurpose&theme=$theme&_r=$reloadNonce"
    }

    DisposableEffect(Unit) {
        onDispose {
            webViewRef?.let { wv ->
                runCatching {
                    wv.removeJavascriptInterface("HeikaCaptchaBridge")
                    wv.stopLoading()
                    wv.destroy()
                }
            }
            webViewRef = null
        }
    }

    val cardBg = if (isDark) Color(0xFF17181B) else Color(0xFFFFFFFF)
    val borderColor = if (isDark) Color.White.copy(alpha = 0.12f) else Color.Black.copy(alpha = 0.08f)

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(
            dismissOnBackPress = true,
            dismissOnClickOutside = true,
            usePlatformDefaultWidth = false,
        ),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp),
            shape = RoundedCornerShape(22.dp),
            color = cardBg,
            tonalElevation = 0.dp,
            shadowElevation = 18.dp,
            border = androidx.compose.foundation.BorderStroke(0.75.dp, borderColor),
        ) {
            Column(
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 18.dp, end = 14.dp, top = 14.dp, bottom = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = HeikaLocale.t("安全验证"),
                            color = MaterialTheme.colorScheme.onSurface,
                            fontSize = 15.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = HeikaLocale.t("拖动滑块完成拼图后自动发送验证码"),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 11.5.sp,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(30.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
                            .clickable(onClick = onDismiss),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            HeikaIcons.Close,
                            contentDescription = HeikaLocale.t("关闭"),
                            modifier = Modifier.size(16.dp),
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(332.dp)
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    if (loadError != null) {
                        Column(
                            modifier = Modifier.padding(18.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Text(
                                text = loadError ?: HeikaLocale.t("验证组件加载失败"),
                                color = MaterialTheme.colorScheme.error,
                                fontSize = 13.sp,
                            )
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(MaterialTheme.colorScheme.primary)
                                    .clickable {
                                        loadError = null
                                        loading = true
                                        reloadNonce += 1
                                    }
                                    .padding(horizontal = 18.dp, vertical = 8.dp),
                            ) {
                                Text(
                                    text = HeikaLocale.t("重试"),
                                    color = MaterialTheme.colorScheme.onPrimary,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    } else {
                        AndroidView(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(320.dp),
                            factory = { ctx ->
                                WebView(ctx).apply {
                                    setBackgroundColor(android.graphics.Color.TRANSPARENT)
                                    overScrollMode = WebView.OVER_SCROLL_NEVER
                                    isVerticalScrollBarEnabled = false
                                    isHorizontalScrollBarEnabled = false
                                    settings.apply {
                                        javaScriptEnabled = true
                                        domStorageEnabled = true
                                        cacheMode = WebSettings.LOAD_NO_CACHE
                                        useWideViewPort = true
                                        loadWithOverviewMode = true
                                        mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                                    }
                                    addJavascriptInterface(
                                        object {
                                            @JavascriptInterface
                                            fun onVerified(ticket: String) {
                                                val clean = ticket.trim()
                                                if (clean.isNotEmpty()) {
                                                    mainHandler.post { onVerified(clean) }
                                                }
                                            }

                                            @JavascriptInterface
                                            fun onCancel() {
                                                mainHandler.post { onDismiss() }
                                            }
                                        },
                                        "HeikaCaptchaBridge",
                                    )
                                    webViewClient = object : WebViewClient() {
                                        override fun onPageFinished(view: WebView?, url: String?) {
                                            loading = false
                                        }

                                        override fun onReceivedError(
                                            view: WebView?,
                                            request: WebResourceRequest?,
                                            error: WebResourceError?,
                                        ) {
                                            if (request?.isForMainFrame == true) {
                                                loading = false
                                                loadError = HeikaLocale.t("网络连接异常，请检查网络后重试")
                                            }
                                        }
                                    }
                                    webViewRef = this
                                    loadUrl(embedUrl)
                                }
                            },
                            update = { wv ->
                                if (wv.url != embedUrl && loadError == null) {
                                    wv.loadUrl(embedUrl)
                                }
                            },
                        )

                        if (loading) {
                            Box(
                                modifier = Modifier
                                    .matchParentSize()
                                    .background(cardBg),
                                contentAlignment = Alignment.Center,
                            ) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(26.dp),
                                    strokeWidth = 2.4.dp,
                                    color = MaterialTheme.colorScheme.primary,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
