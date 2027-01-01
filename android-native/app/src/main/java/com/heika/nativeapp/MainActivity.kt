package com.heika.nativeapp

import android.content.Intent
import android.os.Bundle
import android.os.SystemClock
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.runtime.mutableStateOf
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.heika.nativeapp.splash.AppSplashOverlay
import com.heika.nativeapp.splash.AppSplashStore
import kotlinx.coroutines.delay
import androidx.core.view.WindowCompat
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.hilt.navigation.compose.hiltViewModel
import com.heika.nativeapp.ui.DecorViewModel
import com.heika.nativeapp.ui.HeikaImageCache
import com.heika.nativeapp.ui.HeikaNativeApp
import com.heika.nativeapp.ui.HeikaMotionSettings
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.LocalDecor
import com.heika.nativeapp.ui.HeikaTheme
import com.heika.nativeapp.ui.NativePreferences
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    @Inject lateinit var imageCache: HeikaImageCache
    @Inject lateinit var preferences: NativePreferences
    private val pendingDeepLink = mutableStateOf<String?>(null)

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        pendingDeepLink.value = intent.dataString
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        val splashScreen = installSplashScreen()
        val createStartUptimeMs = SystemClock.uptimeMillis()
        var splashContentReady = false
        super.onCreate(savedInstanceState)
        com.heika.nativeapp.ui.HeikaFontCatalog.init(applicationContext)
        // Native 3.0 draws edge-to-edge and applies safe drawing insets once at
        // the Compose root. This keeps page content below status icons/cutouts.
        WindowCompat.setDecorFitsSystemWindows(window, false)
        pendingDeepLink.value = intent?.dataString
        val initialSplash = if (savedInstanceState == null) {
            AppSplashStore.readReadySplashSync(applicationContext)
        } else null
        val maxKeepMs = if (initialSplash != null) 360L else 320L
        splashScreen.setKeepOnScreenCondition {
            !splashContentReady && (SystemClock.uptimeMillis() - createStartUptimeMs) < maxKeepMs
        }
        val splashExitDurationMs = if (initialSplash != null) 160L else 220L
        splashScreen.setOnExitAnimationListener { splashViewProvider ->
            // 精致小尺寸原生徽标利落渐出，与自定义开屏图/视频形成丝滑无缝衔接
            val splashView = splashViewProvider.view
            splashView.animate()
                .alpha(0f)
                .setDuration(splashExitDurationMs)
                .setInterpolator(android.view.animation.AccelerateDecelerateInterpolator())
                .withEndAction { runCatching { splashViewProvider.remove() } }
                .start()
        }
        setContent {
            var activeSplash by remember { mutableStateOf(initialSplash) }
            var splashExiting by remember { mutableStateOf(false) }
            if (initialSplash == null) {
                SideEffect {
                    splashContentReady = true
                }
            }
            LaunchedEffect(Unit) {
                // 错峰 3 秒后台静默拉取最新开屏配置与预下载素材，绝不抢占首屏核心带宽
                delay(3000L)
                AppSplashStore.syncInBackground(applicationContext, BuildConfig.API_BASE_URL)
            }
            val rootPrefs by preferences.rootUiPrefs.collectAsState(initial = com.heika.nativeapp.ui.AppRootUiPrefs())
            val loader by imageCache.loader.collectAsState()
            val theme = rootPrefs.theme
            val appLanguage = rootPrefs.appLanguage
            LaunchedEffect(appLanguage) {
                com.heika.nativeapp.ui.HeikaI18n.sync(appLanguage)
            }
            val resolvedLang = com.heika.nativeapp.ui.HeikaI18n.lang
            val pageTransition = rootPrefs.pageTransition
            val fontChoice = rootPrefs.fontChoice
            val fontScope = rootPrefs.fontScope
            val bodyTextScale = rootPrefs.bodyTextScale
            val titleTextScale = rootPrefs.titleTextScale
            val motionSettings = rootPrefs.motionSettings
            val themeSchedule = rootPrefs.themeSchedule
            LaunchedEffect(Unit) {
                androidx.compose.runtime.withFrameNanos { }
                runCatching { reportFullyDrawn() }
                android.util.Log.i("HEIKA_PERF", "TTID_MS=${SystemClock.uptimeMillis() - createStartUptimeMs}")
            }
            HeikaTheme(theme, fontChoice, bodyTextScale, titleTextScale, themeSchedule, fontScope) {
                val lightSystemBars = !com.heika.nativeapp.ui.LocalHeikaDark.current
                SideEffect {
                    window.statusBarColor = android.graphics.Color.TRANSPARENT
                    window.navigationBarColor = android.graphics.Color.TRANSPARENT
                    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                        window.navigationBarDividerColor = android.graphics.Color.TRANSPARENT
                    }
                    if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
                        window.isStatusBarContrastEnforced = false
                        window.isNavigationBarContrastEnforced = false
                    }
                    val controller = WindowCompat.getInsetsController(window, window.decorView)
                    controller.isAppearanceLightStatusBars = lightSystemBars
                    controller.isAppearanceLightNavigationBars = lightSystemBars
                }
                // 装扮属于账号设置：冷启动先读缓存，再回前台时静默对齐一次，
                // 这样网页端应用的新主题能在 App 里自然生效，而不会闪回默认。
                val decorViewModel: DecorViewModel = hiltViewModel()
                val decor by decorViewModel.config.collectAsState()
                LaunchedEffect(decorViewModel) {
                    androidx.compose.runtime.withFrameNanos { }
                    delay(280L)
                    decorViewModel.start()
                }
                val lifecycleOwner = LocalLifecycleOwner.current
                DisposableEffect(lifecycleOwner) {
                    val observer = LifecycleEventObserver { _, event ->
                        if (event == Lifecycle.Event.ON_RESUME) decorViewModel.refresh()
                    }
                    lifecycleOwner.lifecycle.addObserver(observer)
                    onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
                }
                CompositionLocalProvider(
                    LocalDecor provides decor,
                    LocalHeikaMotion provides motionSettings,
                    com.heika.nativeapp.ui.LocalHeikaLang provides resolvedLang,
                ) {
                    val splashCovering = activeSplash != null && !splashExiting
                    val splashDissolveEasing = remember { CubicBezierEasing(0.22f, 1f, 0.36f, 1f) }
                    val homeScale by animateFloatAsState(
                        targetValue = if (splashCovering) 0.96f else 1f,
                        animationSpec = tween(durationMillis = 350, easing = splashDissolveEasing),
                        label = "homeSplashScale",
                    )
                    val homeScrimAlpha by animateFloatAsState(
                        targetValue = if (splashCovering) 0.20f else 0f,
                        animationSpec = tween(durationMillis = 350, easing = splashDissolveEasing),
                        label = "homeSplashScrim",
                    )
                    Box(modifier = Modifier.fillMaxSize().background(Color(0xFF0D0F13))) {
                        // 底层主页从 T=0ms 即开始并行初始化与加载首屏资源，并在开屏淡出放大溶解时同步轻柔落位承接
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .graphicsLayer {
                                    scaleX = homeScale
                                    scaleY = homeScale
                                },
                        ) {
                            HeikaNativeApp(imageLoader = loader, pageTransition = pageTransition, initialDeepLink = pendingDeepLink.value, onConsumeDeepLink = { pendingDeepLink.value = null })
                            if (homeScrimAlpha > 0.005f) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .background(Color.Black.copy(alpha = homeScrimAlpha)),
                                )
                            }
                        }
                        activeSplash?.let { splash ->
                            AppSplashOverlay(
                                splash = splash,
                                onContentReady = { splashContentReady = true },
                                onExitStart = { splashExiting = true },
                                onDismiss = {
                                    splashExiting = false
                                    activeSplash = null
                                },
                                onNavigateTarget = { rawTarget ->
                                    val resolved = if (rawTarget.startsWith("/")) {
                                        "${BuildConfig.API_BASE_URL.trimEnd('/')}$rawTarget"
                                    } else rawTarget
                                    pendingDeepLink.value = resolved
                                },
                            )
                        }
                    }
                }
            }
        }
    }
}
