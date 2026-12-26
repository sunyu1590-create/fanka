package com.heika.nativeapp.feature.web

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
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
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import javax.inject.Inject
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
 * 微信风格端内浏览器：
 * - 右上角半透明小胶囊 [ ••• | ✕ ]：点 ✕ 直回上一页，点 ••• 弹出液态玻璃菜单
 * - 左侧展示域名安全标识（HTTPS 加密 / 非加密警示）+ 页面标题 + 加载细进度条
 * - 菜单支持：分享（接统一通知）、举报链接、复制链接、刷新、收录为应用/草稿、外部浏览器打开
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun InAppBrowserScreen(
    initialUrl: String,
    initialTitle: String = "",
    onClose: () -> Unit,
    onRecommendAsApp: (String) -> Unit = {},
    viewModel: InAppBrowserViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val dark = LocalHeikaDark.current
    val hazeState = remember { HazeState() }

    var currentUrl by remember(initialUrl) { mutableStateOf(initialUrl.trim()) }
    var pageTitle by remember(initialUrl, initialTitle) {
        mutableStateOf(initialTitle.ifBlank { runCatching { Uri.parse(initialUrl).host.orEmpty() }.getOrDefault("") })
    }
    var progress by remember { mutableIntStateOf(0) }
    var moreOpen by remember { mutableStateOf(false) }
    var reportDialogOpen by remember { mutableStateOf(false) }
    var reportReason by remember { mutableStateOf("") }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }

    val hostLabel = remember(currentUrl) {
        runCatching { Uri.parse(currentUrl).host?.removePrefix("www.").orEmpty() }.getOrDefault(currentUrl)
    }
    val isHttps = remember(currentUrl) { currentUrl.startsWith("https://", ignoreCase = true) }

    BackHandler {
        val wv = webViewRef
        if (moreOpen) {
            moreOpen = false
        } else if (wv != null && wv.canGoBack()) {
            wv.goBack()
        } else {
            onClose()
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            runCatching {
                webViewRef?.stopLoading()
                webViewRef?.destroy()
                webViewRef = null
            }
        }
    }

    val barBg = if (dark) Color(0xFF0E1014) else Color(0xFFF6F4EF)
    val barInk = if (dark) Color(0xFFF6F4EF) else Color(0xFF16181C)
    val subInk = if (dark) Color.White.copy(alpha = 0.56f) else Color(0xFF16181C).copy(alpha = 0.55f)
    val capsuleBg = if (dark) Color.White.copy(alpha = 0.12f) else Color.Black.copy(alpha = 0.06f)
    val capsuleBorder = if (dark) Color.White.copy(alpha = 0.22f) else Color.Black.copy(alpha = 0.14f)

    Box(Modifier.fillMaxSize().background(barBg)) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .hazeSource(hazeState),
        ) {
            // 顶部导航栏：安全锁标 + 标题/域名 + 微信式右上角胶囊 [ ••• | ✕ ]
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(barBg)
                    .statusBarsPadding()
                    .height(52.dp)
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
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
                            tint = if (isHttps) Color(0xFF34D399) else Color(0xFFFBBF24),
                            modifier = Modifier.size(11.dp),
                        )
                        Text(
                            text = if (isHttps) hostLabel else "非加密 · $hostLabel",
                            color = if (isHttps) subInk else Color(0xFFFBBF24),
                            fontSize = 10.5.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                // 微信式右上角小胶囊 [ ••• | ✕ ]
                Row(
                    modifier = Modifier
                        .height(32.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(capsuleBg)
                        .border(0.75.dp, capsuleBorder, RoundedCornerShape(999.dp)),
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
            }

            if (progress in 1..99) {
                LinearProgressIndicator(
                    progress = { progress / 100f },
                    color = Color(0xFFD4AF37),
                    trackColor = Color.Transparent,
                    modifier = Modifier.fillMaxWidth().height(2.dp),
                )
            } else {
                HorizontalDivider(color = capsuleBorder.copy(alpha = 0.5f), thickness = 0.5.dp)
            }

            AndroidView(
                modifier = Modifier.fillMaxWidth().weight(1f).navigationBarsPadding(),
                factory = { ctx ->
                    WebView(ctx).apply {
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.allowFileAccess = false
                        settings.allowContentAccess = false
                        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                        settings.useWideViewPort = true
                        settings.loadWithOverviewMode = true
                        settings.setSupportZoom(true)
                        settings.builtInZoomControls = true
                        settings.displayZoomControls = false
                        webChromeClient = object : WebChromeClient() {
                            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                                progress = newProgress
                            }
                            override fun onReceivedTitle(view: WebView?, title: String?) {
                                if (!title.isNullOrBlank()) pageTitle = title.take(60)
                            }
                        }
                        webViewClient = object : WebViewClient() {
                            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                                if (!url.isNullOrBlank()) currentUrl = url
                            }
                            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                                val next = request?.url ?: return false
                                val scheme = next.scheme?.lowercase().orEmpty()
                                return if (scheme == "http" || scheme == "https") {
                                    currentUrl = next.toString()
                                    false
                                } else {
                                    runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, next)) }
                                    true
                                }
                            }
                        }
                        loadUrl(initialUrl)
                        webViewRef = this
                    }
                },
            )
        }

        HeikaBottomSheetHost(visible = moreOpen, onDismiss = { moreOpen = false }) { requestDismiss ->
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                tier = LiquidGlassTier.Menu,
                shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
                tintAlpha = if (dark) 0.82f else 0.92f,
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
                            runCatching {
                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(currentUrl)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                            }.onFailure {
                                HeikaNoticeBus.show("没有可用的系统浏览器", HeikaNoticeKind.ERROR)
                            }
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
