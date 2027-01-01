package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.runtime.saveable.rememberSaveable

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedContentScope
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.EnterExitState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionLayout
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import org.json.JSONObject
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.zIndex
import androidx.hilt.navigation.compose.hiltViewModel
import com.heika.nativeapp.BuildConfig
import androidx.navigation.NamedNavArgument
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavController
import androidx.navigation.NavDeepLink
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.compose.navigation
import androidx.navigation.navArgument
import kotlinx.coroutines.delay
import coil3.ImageLoader
import com.heika.nativeapp.auth.AccountScreen
import com.heika.nativeapp.feature.navigation.DestinationResolver
import com.heika.nativeapp.feature.navigation.DestinationTarget
import com.heika.nativeapp.feature.navigation.HeikaDestination
import com.heika.nativeapp.feature.detail.PostDetailScreen
import com.heika.nativeapp.feature.detail.VideoFeedScreen
import com.heika.nativeapp.feature.detail.VideoFeedViewModel
import com.heika.nativeapp.feature.detail.HeikaVideoFeedEntry
import com.heika.nativeapp.feature.discovery.DiscoveryScreen
import com.heika.nativeapp.feature.discovery.AiResourceCenterScreen
import com.heika.nativeapp.feature.discovery.AiResourceResultsScreen
import com.heika.nativeapp.feature.home.HomeScreen
import com.heika.nativeapp.feature.messages.MessagesScreen
import com.heika.nativeapp.feature.notifications.NotificationsScreen
import com.heika.nativeapp.feature.notifications.ForegroundNoticeHost
import com.heika.nativeapp.data.HeikaAppItem
import com.heika.nativeapp.data.HeikaPost
import com.heika.nativeapp.data.HeikaCollection
import com.heika.nativeapp.feature.apps.AppDetailScreen
import com.heika.nativeapp.feature.apps.AppsAcquisitionsScreen
import com.heika.nativeapp.feature.apps.AppsCreatorStudioScreen
import com.heika.nativeapp.feature.apps.AppsDeveloperProfileScreen
import com.heika.nativeapp.feature.apps.AppsDeveloperScreen
import com.heika.nativeapp.feature.apps.GithubAppDetailScreen
import com.heika.nativeapp.feature.apps.AppsDiscoverScreen
import com.heika.nativeapp.feature.apps.AppsHomeScreen
import com.heika.nativeapp.feature.apps.AppsPublishScreen
import com.heika.nativeapp.feature.apps.AppsStoryScreen
import com.heika.nativeapp.feature.collection.CollectionScreen
import com.heika.nativeapp.feature.profile.ProfileScreen
import com.heika.nativeapp.feature.decor.DecorCenterScreen
import com.heika.nativeapp.feature.web.InAppBrowserScreen
import com.heika.nativeapp.feature.web.NativeWebScreen
import com.heika.nativeapp.feature.web.SignupWebViewModel
import com.heika.nativeapp.feature.web.WebContainerViewModel
import com.heika.nativeapp.ui.DecorViewModel
import com.heika.nativeapp.feature.profile.ProfileViewModel
import com.heika.nativeapp.feature.exploration.CoExploreScreen
import com.heika.nativeapp.feature.exploration.ExplorationCalendarScreen
import com.heika.nativeapp.feature.exploration.ExplorationCenterScreen
import com.heika.nativeapp.feature.exploration.ExplorationRecapScreen
import com.heika.nativeapp.feature.exploration.ExplorationDailyTasksScreen
import com.heika.nativeapp.feature.exploration.ExplorationRewardsScreen
import com.heika.nativeapp.feature.exploration.ExplorationEventsScreen
import com.heika.nativeapp.feature.exploration.ExplorationChainsViewModel
import com.heika.nativeapp.feature.exploration.StoryChainDetailScreen
import com.heika.nativeapp.feature.exploration.StoryChainListScreen
import com.heika.nativeapp.feature.profile.ManageWorksScreen
import com.heika.nativeapp.feature.profile.DraftBoxScreen
import com.heika.nativeapp.feature.profile.creator.CreatorCenterScreen
import com.heika.nativeapp.feature.publish.PublishScreen
import com.heika.nativeapp.feature.search.SearchScreen
import com.heika.nativeapp.feature.FeedbackScreen
import com.heika.nativeapp.feature.MembershipScreen
import com.heika.nativeapp.feature.MembershipRedeemScreen
import com.heika.nativeapp.feature.settings.AboutScreen
import com.heika.nativeapp.feature.settings.NetworkDiagnosticScreen
import com.heika.nativeapp.feature.settings.SettingsScreen
import com.heika.nativeapp.feature.settings.SettingsViewModel
import com.heika.nativeapp.feature.detail.BackgroundCenterScreen
import com.heika.nativeapp.feature.detail.ReadingBackgroundLayer
import com.heika.nativeapp.feature.detail.ReadingBackgroundScreen
import com.heika.nativeapp.ui.resolveEffectiveBackground
import com.heika.nativeapp.feature.settings.SettingsDetailScreen
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
fun HeikaNativeApp(
    imageLoader: ImageLoader,
    pageTransition: String = "shared",
    initialDeepLink: String? = null,
    onConsumeDeepLink: () -> Unit = {},
) {
    val rootSettingsVm: SettingsViewModel = hiltViewModel()
    val glassConfig by rootSettingsVm.liquidGlassConfig.collectAsState()
    val activeGlassPreset = LiquidGlassPreset.fromId(glassConfig.presetId)
    val floatingVideoController = rememberFloatingVideoController()
    val tourRegistry = remember { TourTargetRegistry() }
    val welcomeTourDone by rootSettingsVm.welcomeTourDone.collectAsState()
    val feedLayoutForTour by rootSettingsVm.feedLayout.collectAsState()
    var welcomeTourVisible by rememberSaveable { mutableStateOf(false) }
    var welcomeTourAutoChecked by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(welcomeTourDone) {
        if (!welcomeTourDone && !welcomeTourAutoChecked) {
            welcomeTourAutoChecked = true
            delay(900)
            welcomeTourVisible = true
        }
    }
    CompositionLocalProvider(
        LocalHeikaImageLoader provides imageLoader,
        LocalHeikaGlassPreset provides activeGlassPreset,
        LocalHeikaGlassConfig provides glassConfig,
        LocalFloatingVideoController provides floatingVideoController,
        LocalTourTargetRegistry provides tourRegistry,
    ) {
        val context = LocalContext.current
        // Motion 2.0：减少动态效果模式下把连续开关降级为中速叠化，
        // 标准/增强/精简模式完整保留现有共享元素动画（不修改其参数与曲线）。
        val motionSettings = LocalHeikaMotion.current
        val sharedEnabled = pageTransition == "shared" && motionSettings.mode != "reduce"
        val networkRegionNoticeViewModel: NetworkRegionNoticeViewModel = hiltViewModel()
        val networkNotice by networkRegionNoticeViewModel.notice.collectAsState()
        val appUpdateViewModel: AppUpdateViewModel = hiltViewModel()
        val decorViewModel: DecorViewModel = hiltViewModel()
        val appUpdate by appUpdateViewModel.update.collectAsState()
        val appUpdateDownload by appUpdateViewModel.downloadState.collectAsState()
        AnnouncementHost()
        val nav = rememberNavController()
        val smartDismissed by rootSettingsVm.smartDismissedKeys.collectAsState()
        val globalBg by rootSettingsVm.globalBackground.collectAsState()
        val homeBg by rootSettingsVm.homeBackground.collectAsState()
        val discoverBg by rootSettingsVm.discoverBackground.collectAsState()
        val readingBg by rootSettingsVm.readingBackground.collectAsState()
        val chatBg by rootSettingsVm.chatBackground.collectAsState()
        val effectiveHomeBg = resolveEffectiveBackground(homeBg, globalBg)
        val effectiveDiscoverBg = resolveEffectiveBackground(discoverBg, globalBg)
        val effectiveReadingBg = resolveEffectiveBackground(readingBg, globalBg)
        val effectiveChatBg = resolveEffectiveBackground(chatBg, globalBg)
        val lifecycleOwner = androidx.lifecycle.compose.LocalLifecycleOwner.current
        LaunchedEffect(Unit) {
            com.heika.nativeapp.ui.InAppBrowserBus.requests.collect { req ->
                nav.navigate("inapp-browser?url=${Uri.encode(req.url)}&title=${Uri.encode(req.title)}&warn=${if (req.requireExternalWarning) 1 else 0}") {
                    launchSingleTop = false
                }
            }
        }
        androidx.compose.runtime.DisposableEffect(lifecycleOwner, appUpdateViewModel) {
            val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
                if (event == androidx.lifecycle.Lifecycle.Event.ON_RESUME) {
                    appUpdateViewModel.checkForUpdate()
                }
            }
            lifecycleOwner.lifecycle.addObserver(observer)
            onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
        }
        LaunchedEffect(Unit) {
            // 延后约 2 秒在后台 IO 线程增量预拉取探索乐园全量资源，避免影响冷启动首帧速度
            androidx.compose.runtime.withFrameNanos { }
            delay(2_000L)
            com.heika.nativeapp.feature.web.ExploreAssetSyncManager.triggerSyncIfNeeded(context)
        }
        LaunchedEffect(Unit) {
            // 首帧与首屏请求优先：延后非首帧智能巡检，零功能削减
            androidx.compose.runtime.withFrameNanos { }
            delay(1_200L)
            com.heika.nativeapp.feature.web.HeikaWebViewPool.scheduleWarmUp(context)
            com.heika.nativeapp.feature.web.ExploreAssetSyncManager.init(context)
            rootSettingsVm.runStartupSmartChecks(context) { nav.navigate("settings/motion") }
            HeikaSmartAdvisor.checkPowerAndBattery(
                context = context,
                smartEnabled = motionSettings.smartPrompts,
                turboActive = motionSettings.turboPerformance,
                dismissed = smartDismissed,
                onEnableTurbo = {
                    rootSettingsVm.setTurboPerformance(true)
                    HeikaNoticeBus.show(HeikaLocale.t("已开启极速性能模式"), HeikaNoticeKind.SUCCESS)
                },
                onDismissForever = rootSettingsVm::dismissSmartPrompt,
            )
            HeikaSmartAdvisor.checkMeteredNetwork(
                context = context,
                smartEnabled = motionSettings.smartPrompts,
                dataSaverActive = motionSettings.dataSaver,
                dismissed = smartDismissed,
                onEnableDataSaver = {
                    rootSettingsVm.setDataSaver(true)
                    HeikaNoticeBus.show(HeikaLocale.t("已开启移动网络省流加载"), HeikaNoticeKind.SUCCESS)
                },
                onDismissForever = rootSettingsVm::dismissSmartPrompt,
            )
        }
        LaunchedEffect(globalBg.mode, globalBg.imagePath, globalBg.dimAlpha) {
            HeikaSmartAdvisor.checkBackgroundContrast(
                bg = globalBg,
                smartEnabled = motionSettings.smartPrompts,
                dismissed = smartDismissed,
                onOptimizeDim = {
                    rootSettingsVm.setGlobalBackground(globalBg.copy(dimAlpha = 0.48f))
                    HeikaNoticeBus.show(HeikaLocale.t("已优化背景遮罩对比度"), HeikaNoticeKind.SUCCESS)
                },
                onDismissForever = rootSettingsVm::dismissSmartPrompt,
            )
        }
        val windowInfo = androidx.compose.ui.platform.LocalWindowInfo.current
        // 占位：openSharedContent 在下方定义，这里通过延迟回调引用。
        var clipboardUrlHandler by remember { mutableStateOf<(String) -> Unit>({}) }
        LaunchedEffect(windowInfo.isWindowFocused, motionSettings.smartPrompts) {
            if (windowInfo.isWindowFocused) {
                delay(160)
                HeikaSmartAdvisor.checkClipboardQuickJump(
                    context = context,
                    smartEnabled = motionSettings.smartPrompts,
                    onOpenUrl = { rawUrl -> clipboardUrlHandler(rawUrl) },
                    onOpenRedeem = { _ -> nav.navigate("settings/certification") },
                )
            }
        }
        DisposableEffect(context, motionSettings.smartPrompts) {
            val cm = context.getSystemService(android.content.Context.CONNECTIVITY_SERVICE) as? android.net.ConnectivityManager
            var wasLost = false
            val callback = object : android.net.ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: android.net.Network) {
                    if (wasLost) {
                        wasLost = false
                        android.os.Handler(android.os.Looper.getMainLooper()).post {
                            HeikaSmartAdvisor.notifyNetworkRestored(motionSettings.smartPrompts) {
                                val route = nav.currentBackStackEntry?.destination?.route
                                if (route != null) {
                                    nav.navigate(route) { launchSingleTop = true }
                                }
                            }
                        }
                    }
                }
                override fun onLost(network: android.net.Network) {
                    wasLost = true
                }
            }
            runCatching { cm?.registerDefaultNetworkCallback(callback) }
            onDispose { runCatching { cm?.unregisterNetworkCallback(callback) } }
        }
    var platformTransition by remember { mutableStateOf(PlatformTransitionDirection.NONE) }
    var pendingPlatformAction by remember { mutableStateOf<(() -> Unit)?>(null) }
    fun isAppsTabRoute(r: String?): Boolean {
        val s = r.orEmpty()
        return s.startsWith("apps?") || s == "apps-home" || s.startsWith("apps-discover") || s == "apps-acquisitions" || s == "apps-developer"
    }
    fun isAnyAppsRoute(r: String?): Boolean {
        val s = r.orEmpty()
        return isAppsTabRoute(s) || s.startsWith("apps-detail") || s.startsWith("apps-publish") || s.startsWith("apps-developer-profile")
    }
    fun navigateAppsTab(targetRoute: String) {
        val current = nav.currentBackStackEntry?.destination?.route
        if (current == targetRoute) return
        val rootAppsDestId = nav.currentBackStack.value.firstOrNull { entry ->
            isAppsTabRoute(entry.destination.route)
        }?.destination?.id
        nav.navigate(targetRoute) {
            launchSingleTop = true
            restoreState = true
            if (rootAppsDestId != null) {
                popUpTo(rootAppsDestId) { saveState = true; inclusive = false }
            }
        }
    }
    fun popAllAppsRoutes() {
        val lastMainEntry = nav.currentBackStack.value.lastOrNull { entry ->
            val r = entry.destination.route
            !r.isNullOrBlank() && !isAnyAppsRoute(r)
        }
        val targetRoute = lastMainEntry?.destination?.route
        if (targetRoute != null) {
            nav.popBackStack(targetRoute, inclusive = false)
        } else {
            nav.navigate("home") {
                popUpTo(0) { inclusive = true }
            }
        }
    }
    fun navigateToAppsWithTransition(path: String = "/apps?app=1&from=app") {
        if (platformTransition != PlatformTransitionDirection.NONE) return
        pendingPlatformAction = { nav.navigate("apps?path=${Uri.encode(path)}") }
        platformTransition = PlatformTransitionDirection.TO_APPS
    }
    fun returnFromAppsWithTransition() {
        if (platformTransition != PlatformTransitionDirection.NONE) {
            popAllAppsRoutes()
            return
        }
        pendingPlatformAction = { popAllAppsRoutes() }
        platformTransition = PlatformTransitionDirection.TO_MAIN
    }
        val hazeState = rememberHazeState()
        val backStack by nav.currentBackStackEntryAsState()
        val route = backStack?.destination?.route.orEmpty()
        val sharedPosts = remember { mutableStateMapOf<String, HeikaPost>() }
        var chatConversationOpen by remember { mutableStateOf(false) }
        val selected = when (route) {
            "discovery" -> "discovery"
            "messages", "conversation/{conversationId}" -> "messages"
            "profile", "user/{userId}" -> "profile"
            else -> "home"
        }
        val topLevelRoute = route in setOf("home", "discovery", "messages", "profile")
        val mainTabRoutes = setOf("home", "discovery", "messages", "profile")
        var mainTabSwitchActive by remember { mutableStateOf(false) }
        LaunchedEffect(networkRegionNoticeViewModel) {
            androidx.compose.runtime.withFrameNanos { }
            delay(450L)
            networkRegionNoticeViewModel.checkNetworkNotice()
        }
        LaunchedEffect(appUpdateViewModel) {
            androidx.compose.runtime.withFrameNanos { }
            delay(1_800L)
            appUpdateViewModel.checkForUpdate()
        }
        LaunchedEffect(mainTabSwitchActive, route, motionSettings.mode, motionSettings.speed) {
            if (mainTabSwitchActive && route in mainTabRoutes) {
                val waitMs = HeikaMotion.scaled(HeikaMotion.transition, motionSettings.mode, motionSettings.speed) + 180
                delay(waitMs.toLong())
                mainTabSwitchActive = false
            }
        }
        val showBottomBar = topLevelRoute && !(route == "messages" && chatConversationOpen)
        val appsSelectedTab = remember(route, backStack) {
            when {
                route == "apps-home" -> "home"
                route.startsWith("apps-discover") -> "discover"
                route == "apps-acquisitions" -> "acquisitions"
                route == "apps-developer" -> "developer"
                route.startsWith("apps?") -> {
                    val raw = backStack?.arguments?.getString("path").orEmpty()
                    val segs = runCatching { Uri.parse(raw).pathSegments.orEmpty().filter { it.isNotBlank() } }.getOrDefault(emptyList())
                    val sub = if (segs.firstOrNull()?.equals("apps", ignoreCase = true) == true) segs.drop(1) else segs
                    when {
                        sub.isEmpty() -> "home"
                        sub[0] == "discover" -> "discover"
                        sub[0] == "acquisitions" -> "acquisitions"
                        sub[0] == "developer" && sub.getOrNull(1) != "publish" -> "developer"
                        else -> null
                    }
                }
                else -> null
            }
        }
        val openDestination: (HeikaDestination) -> Unit = remember(nav) {
            { destination ->
                when (val target = DestinationResolver.resolve(destination)) {
                    is DestinationTarget.Native -> nav.navigate(target.route) { launchSingleTop = true }
                    is DestinationTarget.Invalid -> nav.navigate("destination-error?message=${Uri.encode(target.message)}")
                }
            }
        }
        // 聊天内分享卡片：官方链接（/p/ID、/series/ID、/u/ID 与 ?post= 兼容形式）优先走原生详情；
        // 非官方域名一律不当作站内内容，交给导航错误页兜底。
        val openSharedContent: (String) -> Unit = remember(nav, openDestination) {
            { link ->
                when (val target = parseSharedContentLink(link)) {
                    null -> nav.navigate(HeikaLocale.t("destination-error?message=${Uri.encode("内容不可用")}"))
                    is SharedContentTarget.Post ->
                        if (target.clientId != null) openDestination(HeikaDestination.CommunityPost(id = target.clientId))
                        else openDestination(HeikaDestination.CommunityPost(id = 0, cloudId = target.id))
                    is SharedContentTarget.Video -> {
                        val qs = buildString {
                            append("videos?start=${Uri.encode(target.start)}")
                            if (!target.commentId.isNullOrBlank()) append("&comment=${Uri.encode(target.commentId)}")
                        }
                        nav.navigate(qs)
                    }
                    is SharedContentTarget.Profile -> openDestination(HeikaDestination.UserProfile(target.id))
                    is SharedContentTarget.Series -> nav.navigate("webpage?path=${Uri.encode(target.path)}")
                    is SharedContentTarget.Product -> nav.navigate("mall?path=${Uri.encode(target.path)}")
                    is SharedContentTarget.Apps -> nav.navigate("apps?path=${Uri.encode(target.path)}")
                }
            }
        }
        clipboardUrlHandler = { rawUrl ->
            if (parseSharedContentLink(rawUrl) != null) {
                openSharedContent(rawUrl)
            } else {
                val parsed = runCatching { Uri.parse(rawUrl) }.getOrNull()
                val path = parsed?.encodedPath.orEmpty() + (parsed?.encodedQuery?.let { "?$it" } ?: "")
                when {
                    path.startsWith("/apps") -> nav.navigate("apps?path=${Uri.encode(path)}")
                    path.startsWith("/posts/") -> {
                        val slug = path.removePrefix("/posts/").substringBefore("?").substringBefore("/")
                        slug.toIntOrNull()?.let { nav.navigate("post/$it") }
                            ?: nav.navigate("post/0?key=${Uri.encode(slug)}")
                    }
                    path.startsWith("/u/") -> {
                        val uid = path.removePrefix("/u/").substringBefore("?").substringBefore("/")
                        if (uid.isNotBlank()) nav.navigate("user/${Uri.encode(uid)}")
                    }
                }
            }
        }
        LaunchedEffect(initialDeepLink) {
            val link = initialDeepLink?.trim().orEmpty()
            if (link.isNotEmpty()) {
                if (parseSharedContentLink(link) != null) openSharedContent(link)
                onConsumeDeepLink()
            }
        }
        val openPost: (HeikaPost) -> Unit = remember(nav, sharedPosts) {
            { post ->
                val key = post.sharedImageKey()
                sharedPosts[key] = post
                if (sharedPosts.size > 80) sharedPosts.keys.firstOrNull { it != key }?.let(sharedPosts::remove)
                if (post.isVideoOnly && post.status !in setOf("draft", "pending_review")) {
                    val startKey = post.cloudId.ifBlank { post.id.toString() }
                    nav.navigate("videos?start=${Uri.encode(startKey)}")
                } else {
                    openDestination(post.destination())
                }
            }
        }
        // 方案C：所有页面内容都延伸到状态栏后面，外壳不再按路由切换顶部安全区，
        // 转场期间整页布局不会向上/向下跳动；各页面自己用 statusBarsPadding/statusBarTop 处理顶部留白
        // （普通页面顶栏下移状态栏高度，头图页从 0 开始由页面内部铺满）。
        var transitionScale by remember { mutableFloatStateOf(1f) }
        var transitionBlurDp by remember { mutableFloatStateOf(0f) }
        val pageSides = WindowInsetsSides.Horizontal
        val rootSheetPortal = remember { com.heika.nativeapp.ui.HeikaSheetPortal() }
        CompositionLocalProvider(com.heika.nativeapp.ui.LocalHeikaSheetPortal provides rootSheetPortal) {
        Box(
            Modifier.fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing.only(pageSides)),
        ) {
            ReadingBackgroundLayer(config = globalBg, modifier = Modifier.matchParentSize())
            Box(
                Modifier.fillMaxSize()
                    .graphicsLayer {
                        scaleX = transitionScale
                        scaleY = transitionScale
                    }
                    .then(if (transitionBlurDp > 0.5f) Modifier.heikaGaussianBlur(transitionBlurDp.dp, enabled = true) else Modifier)
                    .hazeSource(hazeState),
            ) {
                SharedTransitionLayout(Modifier.fillMaxSize()) {
                val sharedTransitionScope = this
                val navQuickMs = HeikaMotion.scaled(HeikaMotion.quick, motionSettings.mode, motionSettings.speed)
                val navControlMs = HeikaMotion.scaled(HeikaMotion.control, motionSettings.mode, motionSettings.speed)
                val navTransitionMs = HeikaMotion.scaled(HeikaMotion.transition, motionSettings.mode, motionSettings.speed)
                val navSpatialMs = HeikaMotion.scaled(HeikaMotion.spatial, motionSettings.mode, motionSettings.speed)
                val isReduceMode = HeikaMotion.normalizeMode(motionSettings.mode) == "reduce"
                val useDepthPush = !isReduceMode && !motionSettings.turboPerformance
                LaunchedEffect(Unit) {
                    androidx.compose.runtime.withFrameNanos { }
                    com.heika.nativeapp.ui.MotionLabStore.ensureLoaded(context)
                }
                val depthDurationMs = com.heika.nativeapp.ui.HeikaFinalPushTokens.DURATION_MS
                val depthEasing = com.heika.nativeapp.ui.HeikaFinalPushTokens.EASING
                val depthRetreatScale = com.heika.nativeapp.ui.HeikaFinalPushTokens.BACKDROP_RETREAT_SCALE
                val depthRetreatAlpha = com.heika.nativeapp.ui.HeikaFinalPushTokens.BACKDROP_RETREAT_ALPHA
                val latestSharedEnabled by rememberUpdatedState(sharedEnabled)
                var depthBlurActive by remember { mutableStateOf(false) }
                DisposableEffect(nav) {
                    var lastRoute: String? = nav.currentBackStackEntry?.destination?.route ?: "home"
                    val listener = NavController.OnDestinationChangedListener { _, dest, _ ->
                        val nextRoute = dest.route.orEmpty()
                        val prev = lastRoute.orEmpty()
                        val isAppsTabPair = isAppsTabRoute(prev) && isAppsTabRoute(nextRoute)
                        val isMainTabPair = prev in mainTabRoutes && nextRoute in mainTabRoutes
                        depthBlurActive = prev.isNotBlank() && prev != nextRoute && !isAppsTabPair && !isMainTabPair
                        lastRoute = nextRoute
                    }
                    nav.addOnDestinationChangedListener(listener)
                    onDispose { nav.removeOnDestinationChangedListener(listener) }
                }
                CompositionLocalProvider(
                    LocalHeikaDepthConfig provides HeikaNavDepthConfig(
                        blurEnabled = motionSettings.depthTransitionBlur && useDepthPush && depthBlurActive && android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.S,
                        durationMs = depthDurationMs,
                    ),
                ) {
                NavHost(
                    navController = nav,
                    startDestination = "home",
                    // 所有页面统一铺满到屏幕底部：页面背景/内容延伸到系统导航条区域，
                    // 底部安全区由各页滚动 contentPadding 与底部操作栏的 navigationBarsPadding 各自消化，
                    // 不再由壳层在底部留出一条纯色遮罩。
                    modifier = Modifier.fillMaxSize()
                        .imePadding(),
                    enterTransition = {
                        val from = initialState.destination.route.orEmpty()
                        val to = targetState.destination.route.orEmpty()
                        if (isAppsTabRoute(from) && isAppsTabRoute(to)) {
                            fadeIn(tween(navQuickMs, easing = HeikaMotion.openEasing))
                        } else if (from in mainTabRoutes && to in mainTabRoutes) {
                            fadeIn(tween(navTransitionMs, easing = HeikaMotion.openEasing))
                        } else if (useDepthPush) {
                            // 全量统一 iOS 深度推进（与 Shared Element 连贯动效分层并存：骨架右推 + 图标/标题在 overlay 飞跃）
                            slideInHorizontally(tween(depthDurationMs, easing = depthEasing)) { it } +
                                fadeIn(tween((depthDurationMs * (1f - com.heika.nativeapp.ui.HeikaFinalPushTokens.FADE_LEAD)).toInt(), easing = depthEasing))
                        } else {
                            fadeIn(tween(navTransitionMs, easing = HeikaMotion.openEasing))
                        }
                    },
                    exitTransition = {
                        val from = initialState.destination.route.orEmpty()
                        val to = targetState.destination.route.orEmpty()
                        if (isAppsTabRoute(from) && isAppsTabRoute(to)) {
                            fadeOut(tween(navQuickMs, easing = HeikaMotion.closeEasing))
                        } else if (from in mainTabRoutes && to in mainTabRoutes) {
                            fadeOut(tween(navControlMs, easing = HeikaMotion.closeEasing))
                        } else if (useDepthPush) {
                            // 原界面视差左退 + 景深微缩 + 轻微压暗（与共享元素并存）
                            slideOutHorizontally(tween(depthDurationMs, easing = depthEasing)) { -(it * 0.24f).toInt() } +
                                scaleOut(tween(depthDurationMs, easing = depthEasing), targetScale = depthRetreatScale) +
                                fadeOut(tween(depthDurationMs, easing = depthEasing), targetAlpha = depthRetreatAlpha)
                        } else {
                            fadeOut(tween(navControlMs, easing = HeikaMotion.closeEasing))
                        }
                    },
                    popEnterTransition = {
                        val from = initialState.destination.route.orEmpty()
                        val to = targetState.destination.route.orEmpty()
                        if (isAppsTabRoute(from) && isAppsTabRoute(to)) {
                            fadeIn(tween(navQuickMs, easing = HeikaMotion.openEasing))
                        } else if (from in mainTabRoutes && to in mainTabRoutes) {
                            fadeIn(tween(navControlMs, easing = HeikaMotion.openEasing))
                        } else if (useDepthPush) {
                            // 返回时原界面从左侧视差回位 + 景深放大还原
                            slideInHorizontally(tween(depthDurationMs, easing = depthEasing)) { -(it * 0.24f).toInt() } +
                                scaleIn(tween(depthDurationMs, easing = depthEasing), initialScale = depthRetreatScale) +
                                fadeIn(tween(depthDurationMs, easing = depthEasing), initialAlpha = depthRetreatAlpha)
                        } else {
                            fadeIn(tween(navControlMs, easing = HeikaMotion.openEasing))
                        }
                    },
                    popExitTransition = {
                        val from = initialState.destination.route.orEmpty()
                        val to = targetState.destination.route.orEmpty()
                        if (isAppsTabRoute(from) && isAppsTabRoute(to)) {
                            fadeOut(tween(navQuickMs, easing = HeikaMotion.closeEasing))
                        } else if (from in mainTabRoutes && to in mainTabRoutes) {
                            fadeOut(tween(navQuickMs, easing = HeikaMotion.closeEasing))
                        } else if (useDepthPush) {
                            // 返回时顶层页面向右滑出
                            slideOutHorizontally(tween(depthDurationMs, easing = HeikaMotion.closeEasing)) { it }
                        } else {
                            fadeOut(tween(navQuickMs, easing = HeikaMotion.closeEasing))
                        }
                    },
                ) {
                heikaDepthRoute("home") {
                    Box(Modifier.fillMaxSize()) {
                        ReadingBackgroundLayer(config = effectiveHomeBg, modifier = Modifier.matchParentSize())
                        HomeScreen(
                            onSearch = { openDestination(HeikaDestination.Search) },
                            onNotifications = { openDestination(HeikaDestination.Notifications) },
                            onOpenBackground = { nav.navigate("home-bg") },
                            onOpenApps = { openDestination(HeikaDestination.Apps) },
                            onOpenApp = { slug -> nav.navigate("apps-detail/${Uri.encode(slug)}") },
                            onPost = openPost,
                            onOpenPostById = { key -> nav.navigate("post/${Uri.encode(key)}") },
                            onOpenSeries = { id -> nav.navigate("collection/${Uri.encode(id)}") },
                            onPreviewActive = {},
                            sharedTransitionScope = sharedTransitionScope,
                            animatedVisibilityScope = this@heikaDepthRoute,
                            sharedElementsEnabled = sharedEnabled && !mainTabSwitchActive,
                        )
                    }
                }
                heikaDepthRoute("discovery") {
                    Box(Modifier.fillMaxSize()) {
                        ReadingBackgroundLayer(config = effectiveDiscoverBg, modifier = Modifier.matchParentSize())
                        DiscoveryScreen(
                            onSearch = { openDestination(HeikaDestination.Search) },
                            onNotifications = { openDestination(HeikaDestination.Notifications) },
                            onOpenBackground = { nav.navigate("discover-bg") },
                            onOpenTopicsHub = { tab -> nav.navigate("topics?tab=$tab") },
                            onAiResources = { nav.navigate("ai-resources") },
                            onOpenMall = { nav.navigate("mall") },
                            onOpenSeries = { id -> nav.navigate("collection/${Uri.encode(id)}") },
                            onOpenPostById = { key -> nav.navigate("post/${Uri.encode(key)}") },
                            onLogin = { nav.navigate("account") },
                            onPost = openPost,
                            hazeState = hazeState,
                            sharedTransitionScope = sharedTransitionScope,
                            animatedVisibilityScope = this@heikaDepthRoute,
                            sharedElementsEnabled = sharedEnabled && !mainTabSwitchActive,
                        )
                    }
                }
                heikaDepthRoute("messages") {
                    MessagesScreen(
                        onBack = { nav.popBackStack() },
                        onProfile = { id -> openDestination(HeikaDestination.UserProfile(id)) },
                        onLogin = { nav.navigate("account") },
                        onNotifications = { openDestination(HeikaDestination.Notifications) },
                        onOpenBackground = { nav.navigate("chat-bg") },
                        onConversationChange = { chatConversationOpen = it },
                        hazeState = hazeState,
                        onOpenContent = openSharedContent,
                        effectiveBackground = effectiveChatBg,
                    )
                }
                heikaDepthRoute("profile") {
                    val profileViewModel: ProfileViewModel = androidx.hilt.navigation.compose.hiltViewModel()
                    val visibleEntry by nav.currentBackStackEntryAsState()
                    LaunchedEffect(visibleEntry?.destination?.route) {
                        if (visibleEntry?.destination?.route == "profile") {
                            val profileEntry = runCatching { nav.getBackStackEntry("profile") }.getOrNull()
                            if (profileEntry?.savedStateHandle?.get<Boolean>("refreshProfileExploration") == true) {
                                profileEntry.savedStateHandle["refreshProfileExploration"] = false
                                profileViewModel.refreshExplorationSummary()
                            }
                        }
                    }
                    ProfileScreen(
                        userId = null,
                        onBack = { nav.popBackStack() },
                        onPost = openPost,
                        onDraft = { post -> nav.navigate("publish?channel=${post.channel}&draftId=${post.id}") },
                        onSettings = { openDestination(HeikaDestination.Settings) },
                        onOpenBackground = { nav.navigate("global-bg") },
                        onMembership = { openDestination(HeikaDestination.Membership) },
                        onMessage = { id -> openDestination(HeikaDestination.StartConversation(id)) },
                        onLogin = { nav.navigate("account") },
                        onEditProfile = { nav.navigate("edit-profile-web") },
                        // 今日任务保留原生快捷页；探索乐园与福利中心统一走网页端架构（预热复用池 + system.back）。
                        onExplore = { nav.navigate("web/explore-center") },
                        onDailyTasks = { nav.navigate("exploration/tasks") },
                        onWelfare = { nav.navigate("web/benefits") },
                        onCreatorCenter = { nav.navigate("creator-center") },
                        onManageWorks = { nav.navigate("manage-works") },
                        onDrafts = { nav.navigate("drafts") },
                        onCollection = { id -> nav.navigate("collection/${Uri.encode(id)}") },
                        onOpenAppsPath = { p -> navigateToAppsWithTransition(p) },
                        onOpenCuratedPlayback = { nav.navigate("apps?path=${Uri.encode("/?settings=curatedPlayback&app=1")}") },
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled && !mainTabSwitchActive,
                        viewModel = profileViewModel,
                    )
                }
                heikaDepthRoute("search") {
                    SearchScreen(
                        onBack = { nav.popBackStack() },
                        onPost = openPost,
                        onPostById = { key -> nav.navigate("post/${Uri.encode(key)}") },
                        onProfile = { id -> openDestination(HeikaDestination.UserProfile(id)) },
                        onSeries = { id -> nav.navigate("collection/${Uri.encode(id)}") },
                        onOpenApps = { navigateToAppsWithTransition() },
                        onOpenAppDetail = { slug -> nav.navigate("apps-detail/${Uri.encode(slug)}") },
                        onOpenGithubDetail = { owner, repo -> nav.navigate("apps-github/${Uri.encode(owner)}/${Uri.encode(repo)}") },
                        onOpenTopic = { name -> nav.navigate("topic/${Uri.encode(name)}") },
                        onOpenTopicsHub = { nav.navigate("topics?tab=hot") },
                        onOpenVideoFeed = { id -> nav.navigate("videos?start=${Uri.encode(id)}") },
                        onOpenSettingsSection = { section ->
                            when (section) {
                                "about" -> nav.navigate("about")
                                "motion" -> nav.navigate("liquid-glass-settings")
                                else -> nav.navigate("settings/$section")
                            }
                        },
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                    )
                }
                // HEIKA APPS 原生应用中心：100% Jetpack Compose 原生实现 + 液态玻璃材质。
                heikaDepthRoute(
                    route = "apps?path={path}",
                    arguments = listOf(
                        navArgument("path") { type = NavType.StringType; defaultValue = "/apps?app=1&from=app" },
                    ),
                ) { entry ->
                    val rawPath = entry.arguments?.getString("path").orEmpty().ifBlank { "/apps?app=1&from=app" }
                    AppsNativePathHost(
                        rawPath = rawPath,
                        onOpenHome = { navigateAppsTab("apps-home") },
                        onOpenDiscover = { q, cat, sort, os, ch ->
                            navigateAppsTab(
                                "apps-discover?q=${Uri.encode(q)}&category=${Uri.encode(cat)}&sort=${Uri.encode(sort)}&openSource=$os&channel=${Uri.encode(ch)}",
                            )
                        },
                        onOpenAppDetail = { slug -> nav.navigate("apps-detail/${Uri.encode(slug)}") },
                        onOpenAcquisitions = { navigateAppsTab("apps-acquisitions") },
                        onOpenDeveloper = { navigateAppsTab("apps-developer") },
                        onOpenPublish = { appId ->
                            val suffix = appId?.takeIf { it.isNotBlank() }?.let { "?appId=${Uri.encode(it)}" } ?: ""
                            nav.navigate("apps-publish$suffix")
                        },
                        onOpenDeveloperProfile = { slug -> nav.navigate("apps-developer-profile/${Uri.encode(slug)}") },
                        onOpenPost = { postKey -> nav.navigate("post/${Uri.encode(postKey)}") },
                        onShareApp = { app -> shareNativeApp(context, app) },
                        onBackToMain = { returnFromAppsWithTransition() },
                        onOpenMall = { nav.navigate("mall?path=${Uri.encode("/store?app=1")}") },
                        onOpenSearch = { nav.navigate("search") },
                        onOpenWebPublish = { webPath ->
                            nav.navigate("apps-web-publish?path=${Uri.encode(webPath)}")
                        },
                        onOpenStory = { key, cat ->
                            nav.navigate("apps-story/${Uri.encode(key)}?category=${Uri.encode(cat)}")
                        },
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                    )
                }
                heikaDepthRoute("apps-home") {
                    AppsHomeScreen(
                        onOpenDiscover = { q, cat, sort, os, ch ->
                            navigateAppsTab(
                                "apps-discover?q=${Uri.encode(q)}&category=${Uri.encode(cat)}&sort=${Uri.encode(sort)}&openSource=$os&channel=${Uri.encode(ch)}",
                            )
                        },
                        onOpenAppDetail = { slug -> nav.navigate("apps-detail/${Uri.encode(slug)}") },
                        onOpenAcquisitions = { navigateAppsTab("apps-acquisitions") },
                        onOpenDeveloper = { navigateAppsTab("apps-developer") },
                        onOpenPublish = { nav.navigate("apps-publish") },
                        onBackToMain = { returnFromAppsWithTransition() },
                        onOpenMall = { nav.navigate("mall?path=${Uri.encode("/store?app=1")}") },
                        onOpenSearch = { nav.navigate("search") },
                        onOpenStory = { key, cat ->
                            nav.navigate("apps-story/${Uri.encode(key)}?category=${Uri.encode(cat)}")
                        },
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                    )
                }
                heikaDepthRoute(
                    route = "apps-story/{key}?category={category}",
                    arguments = listOf(
                        navArgument("key") { type = NavType.StringType },
                        navArgument("category") { type = NavType.StringType; defaultValue = "" },
                    ),
                ) { entry ->
                    AppsStoryScreen(
                        storyKey = entry.arguments?.getString("key").orEmpty(),
                        category = entry.arguments?.getString("category").orEmpty(),
                        onBack = { nav.popBackStack() },
                        onOpenAppDetail = { slug -> nav.navigate("apps-detail/${Uri.encode(slug)}") },
                    )
                }
                heikaDepthRoute(
                    route = "inapp-browser?url={url}&title={title}&warn={warn}",
                    arguments = listOf(
                        navArgument("url") { type = NavType.StringType; defaultValue = "" },
                        navArgument("title") { type = NavType.StringType; defaultValue = "" },
                        navArgument("warn") { type = NavType.IntType; defaultValue = 1 },
                    ),
                ) { entry ->
                    InAppBrowserScreen(
                        initialUrl = entry.arguments?.getString("url").orEmpty(),
                        initialTitle = entry.arguments?.getString("title").orEmpty(),
                        requireExternalWarning = (entry.arguments?.getInt("warn") ?: 1) != 0,
                        onClose = { nav.popBackStack() },
                        onRecommendAsApp = { _ -> nav.navigate("apps-publish") },
                    )
                }
                heikaDepthRoute(
                    route = "apps-discover?q={q}&category={category}&sort={sort}&openSource={openSource}&channel={channel}",
                    arguments = listOf(
                        navArgument("q") { type = NavType.StringType; defaultValue = "" },
                        navArgument("category") { type = NavType.StringType; defaultValue = "" },
                        navArgument("sort") { type = NavType.StringType; defaultValue = "latest" },
                        navArgument("openSource") { type = NavType.BoolType; defaultValue = false },
                        navArgument("channel") { type = NavType.StringType; defaultValue = "" },
                    ),
                ) { entry ->
                    val args = entry.arguments
                    AppsDiscoverScreen(
                        initialQuery = args?.getString("q").orEmpty(),
                        initialCategory = args?.getString("category").orEmpty(),
                        initialSort = args?.getString("sort").orEmpty().ifBlank { "latest" },
                        initialOpenSource = args?.getBoolean("openSource") ?: false,
                        initialChannel = args?.getString("channel").orEmpty(),
                        onOpenHome = { navigateAppsTab("apps-home") },
                        onOpenAppDetail = { slug -> nav.navigate("apps-detail/${Uri.encode(slug)}") },
                        onOpenGithubDetail = { owner, repo -> nav.navigate("apps-github/${Uri.encode(owner)}/${Uri.encode(repo)}") },
                        onOpenAcquisitions = { navigateAppsTab("apps-acquisitions") },
                        onOpenDeveloper = { navigateAppsTab("apps-developer") },
                        onOpenPublish = { nav.navigate("apps-publish") },
                        onBackToMain = { returnFromAppsWithTransition() },
                        onOpenMall = { nav.navigate("mall?path=${Uri.encode("/store?app=1")}") },
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                    )
                }
                heikaDepthRoute(
                    route = "apps-detail/{slug}",
                    arguments = listOf(navArgument("slug") { type = NavType.StringType }),
                ) { entry ->
                    val slug = entry.arguments?.getString("slug").orEmpty()
                    AppDetailScreen(
                        slug = slug,
                        onBack = { nav.popBackStack() },
                        onOpenAppDetail = { nextSlug -> nav.navigate("apps-detail/${Uri.encode(nextSlug)}") },
                        onOpenDeveloperProfile = { devSlug -> nav.navigate("apps-developer-profile/${Uri.encode(devSlug)}") },
                        onOpenPost = { postKey -> nav.navigate("post/${Uri.encode(postKey)}") },
                        onShareApp = { app -> shareNativeApp(context, app) },
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                    )
                }
                heikaDepthRoute("apps-acquisitions") {
                    AppsAcquisitionsScreen(
                        onOpenHome = { navigateAppsTab("apps-home") },
                        onOpenDiscover = { navigateAppsTab("apps-discover?q=&category=&sort=latest&openSource=false&channel=") },
                        onOpenDeveloper = { navigateAppsTab("apps-developer") },
                        onOpenPublish = { nav.navigate("apps-publish") },
                        onOpenAppDetail = { slug -> nav.navigate("apps-detail/${Uri.encode(slug)}") },
                        onBackToMain = { returnFromAppsWithTransition() },
                        onOpenMall = { nav.navigate("mall?path=${Uri.encode("/store?app=1")}") },
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                    )
                }
                heikaDepthRoute("apps-developer") {
                    AppsDeveloperScreen(
                        onOpenHome = { navigateAppsTab("apps-home") },
                        onOpenDiscover = { navigateAppsTab("apps-discover?q=&category=&sort=latest&openSource=false&channel=") },
                        onOpenAcquisitions = { navigateAppsTab("apps-acquisitions") },
                        onOpenPublish = { appId ->
                            val suffix = appId?.takeIf { it.isNotBlank() }?.let { "?appId=${Uri.encode(it)}" } ?: ""
                            nav.navigate("apps-publish$suffix")
                        },
                        onOpenDeveloperProfile = { devSlug -> nav.navigate("apps-developer-profile/${Uri.encode(devSlug)}") },
                        onOpenAppDetail = { slug -> nav.navigate("apps-detail/${Uri.encode(slug)}") },
                        onOpenStudio = { nav.navigate("apps-studio") },
                        onBackToMain = { returnFromAppsWithTransition() },
                        onOpenMall = { nav.navigate("mall?path=${Uri.encode("/store?app=1")}") },
                    )
                }
                heikaDepthRoute("apps-studio") {
                    AppsCreatorStudioScreen(
                        onBack = { nav.popBackStack() },
                        onOpenDeveloper = { nav.navigate("apps-developer") { launchSingleTop = true } },
                        onOpenPublish = { nav.navigate("apps-publish") },
                        onOpenAppDetail = { slug -> nav.navigate("apps-detail/${Uri.encode(slug)}") },
                    )
                }
                heikaDepthRoute(
                    route = "apps-github/{owner}/{repo}",
                    arguments = listOf(
                        navArgument("owner") { type = NavType.StringType },
                        navArgument("repo") { type = NavType.StringType },
                    ),
                ) { entry ->
                    val ghOwner = entry.arguments?.getString("owner").orEmpty()
                    val ghRepo = entry.arguments?.getString("repo").orEmpty()
                    GithubAppDetailScreen(
                        owner = ghOwner,
                        repoName = ghRepo,
                        onBack = { nav.popBackStack() },
                        onOpenAppDetail = { slug ->
                            nav.navigate("apps-detail/${Uri.encode(slug)}") {
                                popUpTo("apps-github/{owner}/{repo}") { inclusive = true }
                            }
                        },
                        onOpenWebPublish = { webPath ->
                            nav.navigate("apps-web-publish?path=${Uri.encode(webPath)}")
                        },
                    )
                }
                heikaDepthRoute(
                    route = "apps-publish?appId={appId}",
                    arguments = listOf(navArgument("appId") { type = NavType.StringType; defaultValue = "" }),
                ) { entry ->
                    val appId = entry.arguments?.getString("appId")?.takeIf { it.isNotBlank() }
                    AppsPublishScreen(
                        editAppId = appId,
                        onBack = { nav.popBackStack() },
                        onSaved = {
                            nav.popBackStack()
                            nav.navigate("apps-developer") { launchSingleTop = true }
                        },
                        onOpenWebPublish = { webPath ->
                            nav.navigate("apps-web-publish?path=${Uri.encode(webPath)}")
                        },
                    )
                }
                heikaDepthRoute(
                    route = "apps-web-publish?path={path}",
                    arguments = listOf(
                        navArgument("path") {
                            type = NavType.StringType
                            defaultValue = "/apps/developer/publish?app=1&from=app"
                        },
                    ),
                ) { entry ->
                    val publishWebViewModel: WebContainerViewModel = hiltViewModel()
                    val publishWebState by publishWebViewModel.state.collectAsState()
                    val path = entry.arguments?.getString("path").orEmpty()
                        .ifBlank { "/apps/developer/publish?app=1&from=app" }
                    NativeWebScreen(
                        title = HeikaLocale.t("网页端发布应用"),
                        path = path,
                        sessionJson = publishWebState.sessionJson,
                        bridgeTicket = publishWebState.ticket,
                        sessionReady = publishWebState.ready,
                        stageText = webStageText(publishWebState.stage),
                        showHeader = true,
                        onBack = { nav.popBackStack() },
                        onEvent = { type, _ ->
                            if (type == "close") nav.popBackStack()
                        },
                    )
                }
                heikaDepthRoute(
                    route = "apps-developer-profile/{slug}",
                    arguments = listOf(navArgument("slug") { type = NavType.StringType }),
                ) { entry ->
                    val slug = entry.arguments?.getString("slug").orEmpty()
                    AppsDeveloperProfileScreen(
                        slug = slug,
                        onBack = { nav.popBackStack() },
                        onOpenAppDetail = { appSlug -> nav.navigate("apps-detail/${Uri.encode(appSlug)}") },
                    )
                }
                heikaDepthRoute(
                    route = "mall?path={path}",
                    arguments = listOf(
                        navArgument("path") { type = NavType.StringType; defaultValue = "/store?app=1" },
                    ),
                ) { entry ->
                    val storeWebViewModel: WebContainerViewModel = hiltViewModel()
                    val storeWebState by storeWebViewModel.state.collectAsState()
                    val path = entry.arguments?.getString("path").orEmpty().ifBlank { "/store?app=1" }
                    NativeWebScreen(
                        title = HeikaLocale.t("商城"),
                        path = path,
                        sessionJson = storeWebState.sessionJson,
                        bridgeTicket = storeWebState.ticket,
                        sessionReady = storeWebState.ready,
                        stageText = webStageText(storeWebState.stage),
                        showHeader = false,
                        onBack = { nav.popBackStack() },
                        onEvent = { type, _ ->
                            if (type == "close") nav.popBackStack()
                        },
                    )
                }
                heikaDepthRoute("ai-resources") {
                    AiResourceCenterScreen(
                        onBack = { nav.popBackStack() },
                        onSearch = {
                            com.heika.nativeapp.feature.search.SearchIntent.sendScope("ai")
                            openDestination(HeikaDestination.Search)
                        },
                        onSelectType = { type -> nav.navigate("ai-resources/type/$type") },
                    )
                }
                heikaDepthRoute(
                    route = "ai-resources/type/{type}",
                    arguments = listOf(navArgument("type") { type = NavType.StringType }),
                ) { entry ->
                    val type = entry.arguments?.getString("type")
                    AiResourceResultsScreen(
                        initialType = type,
                        isSearch = false,
                        onBack = { nav.popBackStack() },
                        onSearch = {
                            com.heika.nativeapp.feature.search.SearchIntent.sendScope("ai")
                            openDestination(HeikaDestination.Search)
                        },
                        onPost = openPost,
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                    )
                }
                heikaDepthRoute(
                    route = "ai-resources/search?type={type}",
                    arguments = listOf(navArgument("type") { type = NavType.StringType; defaultValue = "" }),
                ) { entry ->
                    AiResourceResultsScreen(
                        initialType = entry.arguments?.getString("type")?.takeIf(String::isNotBlank),
                        isSearch = true,
                        onBack = { nav.popBackStack() },
                        onSearch = {},
                        onPost = openPost,
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                    )
                }
                heikaDepthRoute(
                    route = "videos?start={start}&comment={comment}",
                    arguments = listOf(
                        navArgument("start") { type = NavType.StringType; defaultValue = "" },
                        navArgument("comment") { type = NavType.StringType; defaultValue = "" },
                    ),
                ) { entry ->
                    val startId = Uri.decode(entry.arguments?.getString("start").orEmpty())
                    val commentId = Uri.decode(entry.arguments?.getString("comment").orEmpty()).ifBlank { null }
                    val videoVm: VideoFeedViewModel = hiltViewModel()
                    val vState by videoVm.state.collectAsState()
                    LaunchedEffect(startId) {
                        videoVm.loadFeed(startId, BuildConfig.API_BASE_URL)
                    }
                    val seedPost = sharedPosts[startId]
                        ?: sharedPosts[startId.lowercase()]
                        ?: startId.toIntOrNull()?.let { cid -> sharedPosts.values.firstOrNull { it.id == cid } }
                        ?: sharedPosts.values.firstOrNull { it.cloudId.equals(startId, ignoreCase = true) }
                    VideoFeedScreen(
                        items = vState.items,
                        controller = floatingVideoController,
                        startIndex = vState.startIndex,
                        loading = vState.loading,
                        initialPosterUrl = seedPost?.thumbnail,
                        initialPostKey = startId,
                        initialCommentId = commentId,
                        viewerId = vState.viewerId,
                        likedIds = vState.likedIds,
                        likeDeltas = vState.likeDeltas,
                        savedIds = vState.savedIds,
                        saveDeltas = vState.saveDeltas,
                        followingAuthorIds = vState.followingAuthorIds,
                        commentsByPost = vState.commentsByPost,
                        commentDeltas = vState.commentDeltas,
                        commentsLoadingPostId = vState.commentsLoadingPostId,
                        commentSending = vState.commentSending,
                        shareContacts = vState.shareContacts,
                        contactsLoading = vState.contactsLoading,
                        streamPrefs = vState.streamPrefs,
                        streamAds = vState.streamAds,
                        onApplyStreamPrefs = videoVm::applyStreamPrefs,
                        onOpenAd = { link -> openSharedContent(link) },
                        onBack = { nav.popBackStack() },
                        onBackToDiscover = { navigateTopLevel(nav, "discovery") },
                        onOpenArticle = { video -> nav.navigate("post/${Uri.encode(video.id)}") },
                        onOpenAuthor = { id -> if (id.isNotBlank()) openDestination(HeikaDestination.UserProfile(id)) },
                        onOpenTopic = { name -> nav.navigate("topic/${Uri.encode(name)}") },
                        onOpenSeries = { sid -> nav.navigate("collection/${Uri.encode(sid)}") },
                        onOpenLinkedApp = { slug -> nav.navigate("apps-detail/${Uri.encode(slug)}") },
                        onLike = videoVm::toggleLike,
                        onBookmark = videoVm::toggleBookmark,
                        onToggleFollow = videoVm::toggleFollow,
                        onOpenComments = { video -> videoVm.loadComments(video.id) },
                        onSendComment = videoVm::sendComment,
                        onToggleCommentLike = videoVm::toggleCommentLike,
                        onDeleteComment = videoVm::deleteComment,
                        onTogglePinComment = videoVm::togglePinComment,
                        onOpenMore = { videoVm.loadShareContacts() },
                        onQuickShareContact = videoVm::quickSendToContact,
                        onQuickShareCommentToContact = videoVm::quickSendCommentToContact,
                        onShare = { video ->
                            val linkKey = if (video.clientId > 0) video.clientId.toString() else video.id
                            val shareUrl = "https://heika.cloud/videos?start=${Uri.encode(linkKey)}"
                            HeikaShareBus.open(
                                HeikaSharePayload(
                                    sheetTitle = "分享视频",
                                    title = video.title.ifBlank { HeikaLocale.t("黑卡视频") },
                                    subtitle = video.authorName,
                                    badge = HeikaLocale.t("黑卡 HEIKA · 视频"),
                                    thumbUrl = video.posterUrl,
                                    shareUrl = shareUrl,
                                    shareText = listOf(video.title, video.body.take(120), shareUrl).filter(String::isNotBlank).joinToString("\n"),
                                    resourceType = "post",
                                    resourceId = video.id,
                                ),
                            )
                        },
                    )
                }
                heikaDepthRoute(
                    route = postDetailRoute,
                    arguments = listOf(navArgument("postKey") { type = NavType.StringType }),
                ) { entry ->
                    val postKey = entry.arguments?.getString("postKey")
                    PostDetailScreen(
                        post = postKey?.let(sharedPosts::get),
                        postKey = postKey,
                        onBack = { nav.popBackStack() },
                        onAuthor = { id -> openDestination(HeikaDestination.UserProfile(id)) },
                        onLogin = { nav.navigate("account") },
                        onShare = { post -> shareNativePost(context, post) },
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                        onOpenCollection = { id -> nav.navigate("collection/${Uri.encode(id)}") },
                        onOpenChapter = { key -> nav.navigate("post/${Uri.encode(key)}") },
                        onOpenPostById = { id -> nav.navigate("post/${Uri.encode(id)}") },
                        onOpenTopic = { name ->
                            nav.navigate("topic/${Uri.encode(name)}")
                        },
                        onOpenAppLink = { link -> openSharedContent(link) },
                        effectiveBackground = effectiveReadingBg,
                    )
                }
                heikaDepthRoute(
                    route = "collection/{seriesId}",
                    arguments = listOf(navArgument("seriesId") { type = NavType.StringType }),
                ) { entry ->
                    val seriesId = entry.arguments?.getString("seriesId").orEmpty()
                    // 封面保存后网页会回调 cover-updated：只打标记不重复弹栈，
                    // 页面回来后按这个时间戳强制重拉一次，封面立即换成新的。
                    val coverTick by entry.savedStateHandle.getStateFlow("coverUpdated", 0L).collectAsState()
                    CollectionScreen(
                        seriesId = entry.arguments?.getString("seriesId"),
                        onBack = { nav.popBackStack() },
                        onOpenChapter = { chapter -> nav.navigate("post/${Uri.encode(chapter.id)}") },
                        onAuthor = { id -> openDestination(HeikaDestination.UserProfile(id)) },
                        onShare = { collection -> shareNativeCollection(context, collection) },
                        onOpenCover = {
                            if (seriesId.isNotBlank()) {
                                nav.navigate("webpage?path=" + Uri.encode("/series/$seriesId/cover?app=1&requireAuth=1"))
                            }
                        },
                        refreshKey = coverTick,
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                    )
                }
                heikaDepthRoute(
                    route = "user/{userId}",
                    arguments = listOf(navArgument("userId") { type = NavType.StringType }),
                ) { entry ->
                    ProfileScreen(
                        userId = entry.arguments?.getString("userId"),
                        onBack = { nav.popBackStack() },
                        onPost = openPost,
                        onDraft = { post -> nav.navigate("publish?channel=${post.channel}&draftId=${post.id}") },
                        onSettings = { openDestination(HeikaDestination.Settings) },
                        onOpenBackground = { nav.navigate("global-bg") },
                        onMembership = { openDestination(HeikaDestination.Membership) },
                        onMessage = { id -> openDestination(HeikaDestination.StartConversation(id)) },
                        onLogin = { nav.navigate("account") },
                        onCollection = { id -> nav.navigate("collection/${Uri.encode(id)}") },
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                    )
                }
                heikaDepthRoute(
                    route = "conversation/{conversationId}",
                    arguments = listOf(navArgument("conversationId") { type = NavType.StringType }),
                ) { entry ->
                    MessagesScreen(
                        initialConversationId = entry.arguments?.getString("conversationId"),
                        onBack = { nav.popBackStack() },
                        onProfile = { id -> openDestination(HeikaDestination.UserProfile(id)) },
                        onLogin = { nav.navigate("account") },
                        onOpenContent = openSharedContent,
                        effectiveBackground = effectiveChatBg,
                    )
                }
                heikaDepthRoute(
                    route = "new-conversation/{userId}",
                    arguments = listOf(navArgument("userId") { type = NavType.StringType }),
                ) { entry ->
                    MessagesScreen(
                        initialPeerId = entry.arguments?.getString("userId"),
                        onBack = { nav.popBackStack() },
                        onProfile = { id -> openDestination(HeikaDestination.UserProfile(id)) },
                        onLogin = { nav.navigate("account") },
                        onOpenContent = openSharedContent,
                        effectiveBackground = effectiveChatBg,
                    )
                }
                heikaDepthRoute(
                    route = "publish?channel={channel}&draftId={draftId}",
                    arguments = listOf(
                        navArgument("channel") { type = NavType.StringType; defaultValue = "community" },
                        navArgument("draftId") { type = NavType.StringType; defaultValue = "0" },
                    ),
                ) { entry ->
                    PublishScreen(
                        onBack = { nav.popBackStack() },
                        onLogin = { nav.navigate("account") },
                        draftId = entry.arguments?.getString("draftId")?.toIntOrNull()?.takeIf { it > 0 },
                        channel = entry.arguments?.getString("channel") ?: "community",
                        onPublished = { post ->
                            nav.popBackStack()
                            openPost(post)
                        },
                    )
                }
                heikaDepthRoute("feedback") {
                    FeedbackScreen(onBack = { nav.popBackStack() }, onLogin = { nav.navigate("account") })
                }
                heikaDepthRoute("membership") {
                    val membershipWebVm: WebContainerViewModel = hiltViewModel()
                    val webState by membershipWebVm.state.collectAsState()
                    NativeWebScreen(
                        title = HeikaLocale.t("会员中心"),
                        path = "/membership?app=1",
                        sessionJson = webState.sessionJson,
                        bridgeTicket = webState.ticket,
                        sessionReady = webState.ready,
                        stageText = webStageText(webState.stage),
                        onBack = { nav.popBackStack() },
                        onEvent = { type, _ -> if (type == "close") nav.popBackStack() },
                    )
                }
                heikaDepthRoute("support") {
                    val supportWebVm: WebContainerViewModel = hiltViewModel()
                    val webState by supportWebVm.state.collectAsState()
                    NativeWebScreen(
                        title = HeikaLocale.t("客服中心"),
                        path = "/support?app=1",
                        sessionJson = webState.sessionJson,
                        bridgeTicket = webState.ticket,
                        sessionReady = webState.ready,
                        stageText = webStageText(webState.stage),
                        onBack = { nav.popBackStack() },
                        onEvent = { type, _ -> if (type == "close") nav.popBackStack() },
                    )
                }
                heikaDepthRoute("membership-redeem") {
                    MembershipRedeemScreen(onBack = { nav.popBackStack() }, onLogin = { nav.navigate("account") })
                }
                heikaDepthRoute("notifications") {
                    NotificationsScreen(
                        onBack = { nav.popBackStack() },
                        onLogin = { nav.navigate("account") },
                        onContent = { id, isPost ->
                            if (isPost) openDestination(id.toIntOrNull()?.let(HeikaDestination::CommunityPost) ?: HeikaDestination.CommunityPost(0, id))
                            else openDestination(HeikaDestination.UserProfile(id))
                        },
                        onOpenAppPath = { p -> nav.navigate("apps?path=${Uri.encode(p)}") },
                        onOpenFeedback = { nav.navigate("feedback") },
                        onOpenSettingsSection = { section ->
                            when (section) {
                                "feedback" -> nav.navigate("feedback")
                                "notifications" -> openDestination(HeikaDestination.Notifications)
                                "membership" -> nav.navigate("membership")
                                else -> nav.navigate("settings/$section")
                            }
                        },
                        onOpenCreatorCenter = { _ -> nav.navigate("creator-center") },
                    )
                }
                val openSettingsSection: (String, String?) -> Unit = { section, focus ->
                    when (section) {
                        "welcome-tour" -> {
                            nav.popBackStack()
                            welcomeTourVisible = true
                        }
                        "about" -> nav.navigate("about")
                        "network-access" -> nav.navigate("network-diagnostic")
                        // 管理员中心统一指向网页端：APP 不再维护原生管理界面。
                        "admin" -> nav.navigate("admin/web")
                        // 需求 6.1：创意工坊与装扮编辑全部走原生页面，不再跳转网页。
                        "decor-bar", "decor-card", "decor-gallery" -> nav.navigate("decor-center/$section")
                        "decor-liquid-glass" -> nav.navigate("liquid-glass-settings")
                        "decor-bg-hub" -> nav.navigate("background-center")
                        "decor-global-bg" -> nav.navigate("global-bg")
                        "decor-home-bg" -> nav.navigate("home-bg")
                        "decor-discover-bg" -> nav.navigate("discover-bg")
                        "decor-reading-bg" -> nav.navigate("reading-bg")
                        "decor-chat-bg" -> nav.navigate("chat-bg")
                        "topics-followed" -> nav.navigate("topics?tab=followed")
                        else -> {
                            val suffix = focus?.takeIf { it.isNotBlank() }?.let { "?focus=${Uri.encode(it)}" }.orEmpty()
                            nav.navigate("settings/$section$suffix")
                        }
                    }
                }
                heikaDepthRoute("settings") {
                    SettingsScreen(
                        onBack = { nav.popBackStack() },
                        onSection = { section -> openSettingsSection(section, null) },
                        onSearchResult = { section, focus -> openSettingsSection(section, focus) },
                    )
                }
                heikaDepthRoute(
                    route = "topics?tab={tab}",
                    arguments = listOf(navArgument("tab") { type = NavType.StringType; defaultValue = "hot" }),
                ) { entry ->
                    val tab = entry.arguments?.getString("tab").orEmpty().ifBlank { "hot" }
                    com.heika.nativeapp.feature.topics.TopicsHubScreen(
                        initialTab = tab,
                        onBack = { nav.popBackStack() },
                        onOpenTopic = { name -> nav.navigate("topic/${Uri.encode(name)}") },
                    )
                }
                heikaDepthRoute(
                    route = "topic/{name}",
                    arguments = listOf(navArgument("name") { type = NavType.StringType }),
                ) { entry ->
                    val topicName = Uri.decode(entry.arguments?.getString("name").orEmpty())
                    com.heika.nativeapp.feature.topics.TopicDetailScreen(
                        topicName = topicName,
                        onBack = { nav.popBackStack() },
                        onOpenPost = openPost,
                        onOpenUser = { id -> openDestination(HeikaDestination.UserProfile(id)) },
                        onOpenTopic = { next -> nav.navigate("topic/${Uri.encode(next)}") },
                        onPublishWithTopic = {
                            nav.navigate("publish") { launchSingleTop = true }
                        },
                    )
                }
                heikaDepthRoute("network-diagnostic") {
                    NetworkDiagnosticScreen(
                        onBack = { nav.popBackStack() },
                        onOpenFeedback = { nav.navigate("feedback") },
                        viewModel = networkRegionNoticeViewModel,
                    )
                }
                heikaDepthRoute("liquid-glass-settings") {
                    val settingsVm: SettingsViewModel = hiltViewModel()
                    val glassCfg by settingsVm.liquidGlassConfig.collectAsState()
                    com.heika.nativeapp.feature.settings.LiquidGlassSettingsScreen(
                        config = glassCfg,
                        onUpdate = settingsVm::setLiquidGlassConfig,
                        onSelectPreset = settingsVm::setLiquidGlassPreset,
                        onToggleTurbo = settingsVm::setTurboPerformance,
                        onBack = { nav.popBackStack() },
                    )
                }
                heikaDepthRoute("background-center") {
                    val settingsVm: SettingsViewModel = hiltViewModel()
                    val globalBg by settingsVm.globalBackground.collectAsState()
                    val homeBg by settingsVm.homeBackground.collectAsState()
                    val discoverBg by settingsVm.discoverBackground.collectAsState()
                    val readingBg by settingsVm.readingBackground.collectAsState()
                    val chatBg by settingsVm.chatBackground.collectAsState()
                    BackgroundCenterScreen(
                        globalBg = globalBg,
                        homeBg = homeBg,
                        discoverBg = discoverBg,
                        readingBg = readingBg,
                        chatBg = chatBg,
                        onUpdateGlobal = settingsVm::setGlobalBackground,
                        onUpdateHome = settingsVm::setHomeBackground,
                        onUpdateDiscover = settingsVm::setDiscoverBackground,
                        onUpdateReading = settingsVm::setReadingBackground,
                        onUpdateChat = settingsVm::setChatBackground,
                        onBack = { nav.popBackStack() },
                    )
                }
                heikaDepthRoute("global-bg") {
                    val settingsVm: SettingsViewModel = hiltViewModel()
                    val globalBg by settingsVm.globalBackground.collectAsState()
                    ReadingBackgroundScreen(
                        config = globalBg,
                        onUpdate = settingsVm::setGlobalBackground,
                        onBack = { nav.popBackStack() },
                    )
                }
                heikaDepthRoute("home-bg") {
                    val settingsVm: SettingsViewModel = hiltViewModel()
                    val homeBg by settingsVm.homeBackground.collectAsState()
                    ReadingBackgroundScreen(
                        config = homeBg,
                        onUpdate = settingsVm::setHomeBackground,
                        onBack = { nav.popBackStack() },
                    )
                }
                heikaDepthRoute("discover-bg") {
                    val settingsVm: SettingsViewModel = hiltViewModel()
                    val discoverBg by settingsVm.discoverBackground.collectAsState()
                    ReadingBackgroundScreen(
                        config = discoverBg,
                        onUpdate = settingsVm::setDiscoverBackground,
                        onBack = { nav.popBackStack() },
                    )
                }
                heikaDepthRoute("reading-bg") {
                    val settingsVm: SettingsViewModel = hiltViewModel()
                    val readingBg by settingsVm.readingBackground.collectAsState()
                    ReadingBackgroundScreen(
                        config = readingBg,
                        onUpdate = settingsVm::setReadingBackground,
                        onBack = { nav.popBackStack() },
                    )
                }
                heikaDepthRoute("chat-bg") {
                    val settingsVm: SettingsViewModel = hiltViewModel()
                    val chatBg by settingsVm.chatBackground.collectAsState()
                    com.heika.nativeapp.feature.messages.ChatBackgroundSettingsScreen(
                        config = chatBg,
                        onUpdate = settingsVm::setChatBackground,
                        onBack = { nav.popBackStack() },
                    )
                }
                heikaDepthRoute(
                    route = "decor-center/{initial}",
                    arguments = listOf(navArgument("initial") { type = NavType.StringType }),
                ) { entry ->
                    val initial = entry.arguments?.getString("initial").orEmpty()
                    DecorCenterScreen(
                        initialTab = if (initial == "decor-gallery") "official" else "studio",
                        studioKind = if (initial == "decor-card") "card" else "bottom",
                        onBack = { nav.popBackStack() },
                    )
                }
                heikaDepthRoute(
                    route = "web/{feature}",
                    arguments = listOf(navArgument("feature") { type = NavType.StringType }),
                ) { entry ->
                    val webViewModel: WebContainerViewModel = hiltViewModel()
                    val webState by webViewModel.state.collectAsState()
                    val feature = entry.arguments?.getString("feature").orEmpty()
                    NativeWebScreen(
                        title = webTitle(feature),
                        path = webPath(feature),
                        sessionJson = webState.sessionJson,
                        bridgeTicket = webState.ticket,
                        sessionReady = webState.ready,
                        stageText = webStageText(webState.stage),
                        autoHideHeaderOnSubpaths = feature == "explore-center" || feature == "atlas",
                        decorSynced = decorViewModel.appliedTick,
                        onBack = { nav.popBackStack() },
                        onEvent = { type, _ ->
                            when (type) {
                                // 网页保存/应用装扮：native 侧失效缓存并强制重拉，完成后回执网页。
                                "decor-updated", "decor-applied" -> decorViewModel.syncFromWeb()
                                "close" -> nav.popBackStack()
                                "open-native" -> Unit
                            }
                        },
                    )
                }
                // 通用网页页：只给「明确的一个网页子路由」用（当前是合集封面编辑器）。
                // 页面自带完整顶栏，原生不再叠一层返回键；关闭与保存由桥接事件回传。
                heikaDepthRoute(
                    route = "webpage?path={path}",
                    arguments = listOf(
                        navArgument("path") { type = NavType.StringType; defaultValue = "/?app=1" },
                    ),
                ) { entry ->
                    val webViewModel: WebContainerViewModel = hiltViewModel()
                    val webState by webViewModel.state.collectAsState()
                    val path = entry.arguments?.getString("path").orEmpty().ifBlank { "/?app=1" }
                    NativeWebScreen(
                        title = HeikaLocale.t("封面设置"),
                        path = path,
                        sessionJson = webState.sessionJson,
                        bridgeTicket = webState.ticket,
                        onRequestFreshTicket = { webViewModel.refetchTicket() },
                        sessionReady = webState.ready,
                        stageText = webStageText(webState.stage),
                        showHeader = false,
                        onBack = { nav.popBackStack() },
                        onEvent = { type, _ ->
                            when (type) {
                                // 保存成功：给上一页打刷新标记后返回，原生封面立即更新。
                                // 网页自己也会 history.back()，这里只负责原生这一侧的收口。
                                "cover-updated" -> {
                                    nav.previousBackStackEntry?.savedStateHandle
                                        ?.set("coverUpdated", System.currentTimeMillis())
                                    if (nav.currentBackStackEntry?.destination?.route?.startsWith("webpage") == true) {
                                        nav.popBackStack()
                                    }
                                }
                                "close" -> nav.popBackStack()
                            }
                        },
                    )
                }
                heikaDepthRoute(
                    route = "settings/{section}?focus={focus}",
                    arguments = listOf(
                        navArgument("section") { type = NavType.StringType },
                        navArgument("focus") { type = NavType.StringType; defaultValue = "" },
                    ),
                ) { entry ->
                    SettingsDetailScreen(
                        section = entry.arguments?.getString("section").orEmpty(),
                        focusQuery = entry.arguments?.getString("focus").orEmpty(),
                        onBack = { nav.popBackStack() },
                        onAccount = { nav.navigate("account") },
                        onEditProfile = { nav.navigate("edit-profile-web") },
                        onMembership = { openDestination(HeikaDestination.Membership) },
                        onSupport = { nav.navigate("support") },
                        onAbout = { nav.navigate("about") },
                        onNotifications = { openDestination(HeikaDestination.Notifications) },
                        onSection = { section -> openSettingsSection(section, null) },
                    )
                }
                heikaDepthRoute("edit-profile") {
                    // 兼容旧深链：编辑资料统一直达网页全屏编辑页（与 edit-profile-web 同一实现），
                    // 不再进入内容受限的原生简版编辑页。
                    val webViewModel: WebContainerViewModel = hiltViewModel()
                    val webState by webViewModel.state.collectAsState()
                    val currentEntry by nav.currentBackStackEntryAsState()
                    val profileEntry = remember(currentEntry) { nav.getBackStackEntry("profile") }
                    val profileViewModel: ProfileViewModel = androidx.hilt.navigation.compose.hiltViewModel(profileEntry)
                    NativeWebScreen(
                        title = HeikaLocale.t("编辑个人资料"),
                        path = "/?app=1&mine=profile&requireAuth=1",
                        sessionJson = webState.sessionJson,
                        bridgeTicket = webState.ticket,
                        onRequestFreshTicket = { webViewModel.refetchTicket() },
                        sessionReady = webState.ready,
                        stageText = webStageText(webState.stage),
                        onBack = { nav.popBackStack() },
                        onEvent = { type, _ ->
                            when (type) {
                                "profile-updated" -> profileViewModel.load(null, force = true)
                                "close" -> nav.popBackStack()
                            }
                        },
                    )
                }
                heikaDepthRoute("edit-profile-web") {
                    val webViewModel: WebContainerViewModel = hiltViewModel()
                    val webState by webViewModel.state.collectAsState()
                    val currentEntry by nav.currentBackStackEntryAsState()
                    val profileEntry = remember(currentEntry) { nav.getBackStackEntry("profile") }
                    val profileViewModel: ProfileViewModel = androidx.hilt.navigation.compose.hiltViewModel(profileEntry)
                    NativeWebScreen(
                        title = HeikaLocale.t("编辑个人资料"),
                        path = "/?app=1&mine=profile&requireAuth=1",
                        sessionJson = webState.sessionJson,
                        bridgeTicket = webState.ticket,
                        onRequestFreshTicket = { webViewModel.refetchTicket() },
                        sessionReady = webState.ready,
                        stageText = webStageText(webState.stage),
                        onBack = { nav.popBackStack() },
                        onEvent = { type, _ ->
                            when (type) {
                                "profile-updated" -> profileViewModel.load(null, force = true)
                                "close" -> nav.popBackStack()
                            }
                        },
                    )
                }
                heikaDepthRoute("admin/web") {
                    // 网页版管理后台：与「编辑个人资料」同一套应用内网页容器，
                    // 会话通过桥接带入；若当前账号没有管理员权限，页面内会显示登录引导，
                    // 允许在网页里手动用管理员账号授权后继续，不需要退出重进 APP。
                    val webViewModel: WebContainerViewModel = hiltViewModel()
                    val webState by webViewModel.state.collectAsState()
                    NativeWebScreen(
                        title = HeikaLocale.t("管理后台"),
                        path = "/?app=1&admin=1&requireAuth=1",
                        sessionJson = webState.sessionJson,
                        bridgeTicket = webState.ticket,
                        onRequestFreshTicket = { webViewModel.refetchTicket() },
                        sessionReady = webState.ready,
                        stageText = webStageText(webState.stage),
                        // 网页管理后台自带顶栏（返回 + 刷新），原生不再叠一层头。
                        showHeader = false,
                        onBack = { nav.popBackStack() },
                        onEvent = { type, _ ->
                            if (type == "close") nav.popBackStack()
                        },
                    )
                }
                heikaDepthRoute("exploration") {
                    val openRecord: (com.heika.nativeapp.feature.exploration.CalendarRecord) -> Unit = { record ->
                        val post = record.post
                        if (post != null) openPost(post)
                        else if (record.channel == "ai") openDestination(HeikaDestination.AiResource(record.clientId, record.postId))
                        else openDestination(HeikaDestination.CommunityPost(record.clientId, record.postId))
                    }
                    ExplorationCenterScreen(
                        onBack = { nav.popBackStack() },
                        onTasks = { nav.navigate("exploration/tasks") },
                        onRewards = { nav.navigate("exploration/rewards") },
                        onEvents = { nav.navigate("exploration/events") },
                        onCalendar = { nav.navigate("exploration/calendar") },
                        onCoExplore = { nav.navigate("exploration/co-explore?inviteCode=") },
                        onStoryChains = { nav.navigate("exploration/chains-graph") },
                        onRecap = { nav.navigate("exploration/recap") },
                        onRecord = openRecord,
                        onWelfare = { nav.navigate("web/benefits") },
                    )
                }
                heikaDepthRoute("exploration/recap") {
                    ExplorationRecapScreen(
                        onBack = { nav.popBackStack() },
                        onRecord = { record ->
                            val post = record.post
                            if (post != null) openPost(post)
                            else if (record.channel == "ai") openDestination(HeikaDestination.AiResource(record.clientId, record.postId))
                            else openDestination(HeikaDestination.CommunityPost(record.clientId, record.postId))
                        },
                    )
                }
                heikaDepthRoute("exploration/tasks") {
                    ExplorationDailyTasksScreen(onBack = { nav.popBackStack() }, onCompleteMission = { missionKey ->
                        mainTabSwitchActive = true
                        navigateTopLevel(nav, if (missionKey == "flip_two") "home" else "discovery")
                    })
                }
                heikaDepthRoute("exploration/rewards") {
                    ExplorationRewardsScreen(onBack = { nav.popBackStack() })
                }
                heikaDepthRoute("exploration/events") {
                    ExplorationEventsScreen(onBack = { nav.popBackStack() })
                }
                heikaDepthRoute("exploration/calendar") {
                    ExplorationCalendarScreen(
                        onBack = { nav.popBackStack() },
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                        onPost = { record ->
                            val post = record.post
                            if (post != null) openPost(post)
                            else if (record.channel == "ai") openDestination(HeikaDestination.AiResource(record.clientId, record.postId))
                            else openDestination(HeikaDestination.CommunityPost(record.clientId, record.postId))
                        },
                    )
                }
                heikaDepthRoute(
                    route = "exploration/co-explore?inviteCode={inviteCode}",
                    arguments = listOf(navArgument("inviteCode") { type = NavType.StringType; defaultValue = "" }),
                ) { entry ->
                    CoExploreScreen(
                        onBack = { nav.popBackStack() },
                        onLogin = { nav.navigate("account") },
                        inviteCode = entry.arguments?.getString("inviteCode")?.takeIf(String::isNotBlank),
                        onPost = openPost,
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = this,
                        sharedElementsEnabled = sharedEnabled,
                    )
                }
                navigation(startDestination = "exploration/chains", route = "exploration/chains-graph") {
                    heikaDepthRoute("exploration/chains") { entry ->
                        val graphEntry = remember(entry) { nav.getBackStackEntry("exploration/chains-graph") }
                        val chainsViewModel: ExplorationChainsViewModel = hiltViewModel(graphEntry)
                        StoryChainListScreen(
                            onBack = { nav.popBackStack() },
                            onOpen = { id -> nav.navigate("exploration/chains/$id") },
                            viewModel = chainsViewModel,
                        )
                    }
                    heikaDepthRoute(
                        route = "exploration/chains/{chainId}",
                        arguments = listOf(navArgument("chainId") { type = NavType.StringType }),
                    ) { entry ->
                        val graphEntry = remember(entry) { nav.getBackStackEntry("exploration/chains-graph") }
                        val chainsViewModel: ExplorationChainsViewModel = hiltViewModel(graphEntry)
                        StoryChainDetailScreen(
                            chainId = entry.arguments?.getString("chainId").orEmpty(),
                            onBack = { nav.popBackStack() },
                            onSeedPost = { id -> openDestination(HeikaDestination.CommunityPost(0, id)) },
                            viewModel = chainsViewModel,
                        )
                    }
                }
                heikaDepthRoute("manage-works") {
                    val currentEntry by nav.currentBackStackEntryAsState()
                    val profileEntry = remember(currentEntry) { nav.getBackStackEntry("profile") }
                    val profileViewModel: ProfileViewModel = androidx.hilt.navigation.compose.hiltViewModel(profileEntry)
                    ManageWorksScreen(
                        onBack = { nav.popBackStack() },
                        onEdit = { post -> nav.navigate("publish?channel=${post.channel}&draftId=${post.id}") },
                        onOpenCollection = { id -> nav.navigate("collection/${Uri.encode(id)}") },
                        viewModel = profileViewModel,
                    )
                }
                heikaDepthRoute("drafts") {
                    val currentEntry by nav.currentBackStackEntryAsState()
                    val profileEntry = remember(currentEntry) { nav.getBackStackEntry("profile") }
                    val profileViewModel: ProfileViewModel = androidx.hilt.navigation.compose.hiltViewModel(profileEntry)
                    DraftBoxScreen(onBack = { nav.popBackStack() }, onEdit = { post -> nav.navigate("publish?channel=${post.channel}&draftId=${post.id}") }, viewModel = profileViewModel)
                }
                heikaDepthRoute("creator-center") {
                    CreatorCenterScreen(
                        onBack = { nav.popBackStack() },
                        onLogin = { nav.navigate("account") },
                        onPublish = { nav.navigate("publish?channel=community&draftId=0") },
                        onOpenPost = openPost,
                        onOpenPostById = { id -> nav.navigate("post/${Uri.encode(id)}") },
                        onEditPost = { id ->
                            val draftNum = id.toIntOrNull()
                            if (draftNum != null && draftNum > 0) {
                                nav.navigate("publish?channel=community&draftId=$draftNum")
                            } else {
                                nav.navigate("webpage?path=${Uri.encode("/?compose=1&edit=$id&app=1")}")
                            }
                        },
                        onDrafts = { nav.navigate("drafts") },
                        onManageWorks = { nav.navigate("manage-works") },
                        onSettings = { openDestination(HeikaDestination.Settings) },
                        onNotifications = { nav.navigate("notifications") },
                        onOpenWebPath = { rawPath ->
                            val normalized = if (rawPath.startsWith("/")) rawPath else "/$rawPath"
                            val withApp = if (normalized.contains("app=1")) {
                                normalized
                            } else if (normalized.contains("?")) {
                                "$normalized&app=1"
                            } else {
                                "$normalized?app=1"
                            }
                            when {
                                normalized.startsWith("/apps") -> navigateToAppsWithTransition(withApp)
                                normalized.startsWith("/benefits") -> nav.navigate("web/benefits")
                                normalized.startsWith("/explore") && !normalized.startsWith("/explore/poster") -> nav.navigate("web/explore-center")
                                else -> nav.navigate("webpage?path=${Uri.encode(withApp)}")
                            }
                        },
                    )
                }
                heikaDepthRoute("about") {
                    AboutScreen(onBack = { nav.popBackStack() }, onFeedback = { openDestination(HeikaDestination.Feedback) })
                }
                heikaDepthRoute("account") {
                    AccountScreen(
                        onBack = { nav.popBackStack() },
                        onSignedIn = { nav.popBackStack() },
                        // 邮箱注册教程：直接打开网页版帮助中心，保证与网页端内容一致
                        helpLauncher = { nav.navigate("help-register") },
                        // 注册统一走网页版：邮箱验证、人机验证与密码设置都在网页完成
                        onOpenSignupWeb = { nav.navigate("signup-web") },
                        // 用户协议与隐私政策：打开网页版同一份文本，保证两端一致
                        legalLauncher = { kind ->
                            nav.navigate(if (kind == "privacy") "legal-privacy" else "legal-terms")
                        },
                    )
                }
                heikaDepthRoute("legal-terms") {
                    val webViewModel: WebContainerViewModel = hiltViewModel()
                    val webState by webViewModel.state.collectAsState()
                    NativeWebScreen(
                        title = HeikaLocale.t("用户协议"),
                        path = "/legal/terms?app=1",
                        sessionJson = webState.sessionJson,
                        bridgeTicket = webState.ticket,
                        sessionReady = webState.ready,
                        stageText = webStageText(webState.stage),
                        onBack = { nav.popBackStack() },
                        onEvent = { type, _ -> if (type == "close") nav.popBackStack() },
                    )
                }
                heikaDepthRoute("legal-privacy") {
                    val webViewModel: WebContainerViewModel = hiltViewModel()
                    val webState by webViewModel.state.collectAsState()
                    NativeWebScreen(
                        title = HeikaLocale.t("隐私政策"),
                        path = "/legal/privacy?app=1",
                        sessionJson = webState.sessionJson,
                        bridgeTicket = webState.ticket,
                        sessionReady = webState.ready,
                        stageText = webStageText(webState.stage),
                        onBack = { nav.popBackStack() },
                        onEvent = { type, _ -> if (type == "close") nav.popBackStack() },
                    )
                }
                heikaDepthRoute("signup-web") {
                    val webViewModel: WebContainerViewModel = hiltViewModel()
                    val signupViewModel: SignupWebViewModel = hiltViewModel()
                    val webState by webViewModel.state.collectAsState()
                    val signupState by signupViewModel.state.collectAsState()
                    // 网页注册成功 → 票据换会话 → 回到主界面
                    LaunchedEffect(signupState.done) {
                        if (signupState.done) {
                            nav.popBackStack()
                            nav.popBackStack()
                        }
                    }
                    NativeWebScreen(
                        title = HeikaLocale.t("创建账号"),
                        path = "/?app=1&auth=signup",
                        sessionJson = webState.sessionJson,
                        bridgeTicket = webState.ticket,
                        sessionReady = webState.ready,
                        stageText = webStageText(webState.stage),
                        onBack = { nav.popBackStack() },
                        onEvent = { type, payload ->
                            when (type) {
                                "signed-up" -> {
                                    val ticket = payload.optString("ticket")
                                    signupViewModel.completeSignUp(ticket)
                                }
                                "close" -> nav.popBackStack()
                            }
                        },
                    )
                }
                heikaDepthRoute("help-register") {
                    val webViewModel: WebContainerViewModel = hiltViewModel()
                    val webState by webViewModel.state.collectAsState()
                    NativeWebScreen(
                        title = HeikaLocale.t("邮箱注册教程"),
                        path = "/help/register?app=1",
                        sessionJson = webState.sessionJson,
                        bridgeTicket = webState.ticket,
                        sessionReady = webState.ready,
                        stageText = webStageText(webState.stage),
                        onBack = { nav.popBackStack() },
                        onEvent = { type, _ -> if (type == "close") nav.popBackStack() },
                    )
                }
                heikaDepthRoute(
                    route = "destination-error?message={message}",
                    arguments = listOf(navArgument("message") { type = NavType.StringType; defaultValue = HeikaLocale.t("目标页面无法打开") }),
                ) { entry ->
                    Column(Modifier.fillMaxSize().background(androidx.compose.material3.MaterialTheme.colorScheme.background).statusBarsPadding()) {
                        BackHeader(HeikaLocale.t("页面无法打开"), { nav.popBackStack() })
                        androidx.compose.material3.Text(
                            entry.arguments?.getString("message") ?: "目标页面无法打开",
                            Modifier.padding(horizontal = 22.dp, vertical = 18.dp),
                            color = androidx.compose.material3.MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                }
                }
                }
            }
            // 底栏进出用淡入淡出 + 轻微下滑，而不是直接 if 掉：
            // 进详情时瞬间抽走会让人以为底栏被「抽」了一下，个人页尤其明显。
            AnimatedVisibility(
                visible = showBottomBar,
                modifier = Modifier.align(Alignment.BottomCenter),
                enter = fadeIn(tween(180, easing = HeikaMotion.standard)) +
                    slideInVertically(tween(200, easing = HeikaMotion.standard)) { it / 4 },
                exit = fadeOut(tween(140, easing = HeikaMotion.standard)) +
                    slideOutVertically(tween(160, easing = HeikaMotion.standard)) { it / 4 },
            ) {
                GlassNavigationBar(
                    selected = selected,
                    hazeState = hazeState,
                    onSelect = { target ->
                        mainTabSwitchActive = true
                        navigateTopLevel(nav, target)
                    },
                    onPublish = { openDestination(HeikaDestination.Publish) },
                    modifier = Modifier.navigationBarsPadding().padding(bottom = 8.dp),
                )
            }
            AnimatedVisibility(
                visible = appsSelectedTab != null,
                modifier = Modifier.align(Alignment.BottomCenter),
                enter = fadeIn(tween(140, easing = HeikaMotion.standard)),
                exit = fadeOut(tween(110, easing = HeikaMotion.standard)),
            ) {
                com.heika.nativeapp.feature.apps.AppsGlassBottomBar(
                    selectedTab = appsSelectedTab ?: "home",
                    hazeState = hazeState,
                    onSelect = { tab ->
                        when (tab) {
                            "home" -> navigateAppsTab("apps-home")
                            "discover" -> navigateAppsTab("apps-discover?q=&category=&sort=latest&openSource=false&channel=")
                            "acquisitions" -> navigateAppsTab("apps-acquisitions")
                            "developer" -> navigateAppsTab("apps-developer")
                        }
                    },
                    modifier = Modifier.navigationBarsPadding().padding(bottom = 8.dp),
                )
            }
            val noticeTopPadding = when {
                route?.startsWith("videos") == true || route?.startsWith("post/") == true -> 60.dp
                route == "messages" -> 58.dp
                appsSelectedTab == "home" -> 8.dp
                else -> 56.dp
            }
            ForegroundNoticeHost(
                // 避开顶栏胶囊与搜索区，确保通知胶囊不遮挡任何顶部操作按钮。
                modifier = Modifier.align(Alignment.TopCenter).zIndex(30f).statusBarsPadding().padding(top = noticeTopPadding, start = 16.dp, end = 16.dp),
                hazeState = hazeState,
                onOpen = { item ->
                    val action = item.actionUrl.orEmpty()
                    val postId = item.postId
                    val actorId = item.actorId
                    when {
                        action.startsWith("/apps") -> nav.navigate("apps?path=${Uri.encode(action)}")
                        action.startsWith("/topic/") -> {
                            val name = Uri.decode(action.removePrefix("/topic/").substringBefore('?').trim('/'))
                            if (name.isNotBlank()) nav.navigate("topic/${Uri.encode(name)}")
                        }
                        action.startsWith("/series/") -> {
                            val sid = action.removePrefix("/series/").substringBefore('?').trim('/')
                            if (sid.isNotBlank()) nav.navigate("collection/${Uri.encode(sid)}")
                        }
                        action.startsWith("/videos") -> {
                            val start = runCatching { Uri.parse(action).getQueryParameter("start") }.getOrNull().orEmpty()
                            nav.navigate(if (start.isNotBlank()) "videos?start=${Uri.encode(start)}" else "videos")
                        }
                        action.startsWith("/manage-works") || item.type in setOf("bgm_takedown", "bgm_restored", "audio_copyright") ->
                            nav.navigate("manage-works")
                        postId != null -> postId.toIntOrNull()?.let { openDestination(HeikaDestination.CommunityPost(it)) }
                            ?: openDestination(HeikaDestination.CommunityPost(0, postId))
                        actorId != null -> openDestination(HeikaDestination.UserProfile(actorId))
                    }
                },
            )
            var activeSharePayload by remember { mutableStateOf<HeikaSharePayload?>(null) }
            LaunchedEffect(Unit) {
                HeikaShareBus.events.collect { payload -> activeSharePayload = payload }
            }
            // 应用内可拖拽悬浮小窗播放（不断流复用根容器 ExoPlayer）
            FloatingVideoOverlayHost(
                controller = floatingVideoController,
                modifier = Modifier.zIndex(38f),
            )
            // 悬浮小窗点击「展开」时无缝回到全屏统一媒体查看器
            var expandedVideoToken by remember { mutableStateOf(0) }
            var expandedFullscreenOpen by remember { mutableStateOf(false) }
            LaunchedEffect(floatingVideoController.expandRequestToken) {
                if (floatingVideoController.expandRequestToken > expandedVideoToken && floatingVideoController.activeItem != null) {
                    expandedVideoToken = floatingVideoController.expandRequestToken
                    expandedFullscreenOpen = true
                }
            }
            if (expandedFullscreenOpen) {
                val activePip = floatingVideoController.activeItem
                if (activePip != null) {
                    val items = remember(activePip) {
                        if (activePip.playlistUrls.isNotEmpty() && activePip.playlistUrls.size == activePip.playlistIsVideo.size) {
                            activePip.playlistUrls.indices.map { i ->
                                com.heika.nativeapp.feature.detail.HeikaMediaItem(
                                    url = activePip.playlistUrls[i],
                                    isVideo = activePip.playlistIsVideo[i],
                                    title = activePip.playlistTitles.getOrNull(i).orEmpty(),
                                    posterUrl = activePip.playlistPosters.getOrNull(i),
                                    fileSizeBytes = if (activePip.playlistUrls[i] == activePip.url) activePip.fileSizeBytes else null,
                                    savedPercent = if (activePip.playlistUrls[i] == activePip.url) activePip.savedPercent else null,
                                )
                            }
                        } else {
                            listOf(
                                com.heika.nativeapp.feature.detail.HeikaMediaItem(
                                    url = activePip.url,
                                    isVideo = true,
                                    title = activePip.title,
                                    posterUrl = activePip.posterUrl,
                                    fileSizeBytes = activePip.fileSizeBytes,
                                    savedPercent = activePip.savedPercent,
                                ),
                            )
                        }
                    }
                    val initIdx = activePip.playlistIndex.coerceIn(0, (items.size - 1).coerceAtLeast(0))
                    Box(Modifier.fillMaxSize().zIndex(44f)) {
                        com.heika.nativeapp.feature.detail.MediaPreviewOverlay(
                            items = items,
                            initialIndex = initIdx,
                            onClose = { expandedFullscreenOpen = false },
                        )
                    }
                } else {
                    expandedFullscreenOpen = false
                }
            }
            activeSharePayload?.let { payload ->
                Box(Modifier.fillMaxSize().zIndex(45f)) {
                    NativeEntityShareSheet(
                        payload = payload,
                        onDismiss = { activeSharePayload = null },
                    )
                }
            }
            PlatformTransitionOverlay(
                direction = platformTransition,
                onMidpoint = {
                    val action = pendingPlatformAction
                    pendingPlatformAction = null
                    action?.invoke()
                },
                onFinished = {
                    transitionScale = 1f
                    transitionBlurDp = 0f
                    platformTransition = PlatformTransitionDirection.NONE
                },
                onContentTransform = { scale, blur ->
                    transitionScale = scale
                    transitionBlurDp = blur
                },
            )
            WelcomeTourOverlay(
                visible = welcomeTourVisible,
                registry = tourRegistry,
                feedLayout = feedLayoutForTour,
                onSetFeedLayout = rootSettingsVm::setFeedLayout,
                onNavigateRoute = { targetRoute ->
                    val current = nav.currentBackStackEntry?.destination?.route
                    if (current != targetRoute) {
                        when (targetRoute) {
                            "home", "discovery" -> {
                                mainTabSwitchActive = true
                                navigateTopLevel(nav, targetRoute)
                            }
                            else -> {
                                nav.navigate(targetRoute) { launchSingleTop = true }
                            }
                        }
                    }
                },
                onOpenWelfare = {
                    nav.navigate("web/benefits") { launchSingleTop = true }
                },
                onFinish = { goHome ->
                    welcomeTourVisible = false
                    rootSettingsVm.setWelcomeTourDone(true)
                    if (goHome) {
                        mainTabSwitchActive = true
                        navigateTopLevel(nav, "home")
                    }
                },
                modifier = Modifier.zIndex(48f),
            )
            com.heika.nativeapp.ui.HeikaSheetPortalHost(
                portal = rootSheetPortal,
                modifier = Modifier.fillMaxSize().zIndex(46f),
            )
            val networkMotionReduced = rememberMotionReduced()
            var lastNetworkNotice by remember { mutableStateOf<NetworkNoticeState?>(null) }
            LaunchedEffect(networkNotice) {
                if (networkNotice != null) lastNetworkNotice = networkNotice
            }
            val displayNetworkNotice = networkNotice ?: lastNetworkNotice
            AnimatedVisibility(
                visible = networkNotice != null && displayNetworkNotice != null,
                modifier = Modifier.fillMaxSize().zIndex(52f),
                enter = if (networkMotionReduced) {
                    fadeIn(tween(90))
                } else {
                    fadeIn(tween(220, easing = HeikaMotion.iosDecel))
                },
                exit = if (networkMotionReduced) {
                    fadeOut(tween(70))
                } else {
                    fadeOut(tween(170, easing = HeikaMotion.iosStandard))
                },
            ) {
                displayNetworkNotice?.let { notice ->
                    Box(Modifier.fillMaxSize()) {
                        Box(
                            Modifier
                                .fillMaxSize()
                                .background(Color.Black.copy(alpha = 0.56f))
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                    onClick = networkRegionNoticeViewModel::dismissForNow,
                                ),
                        )
                        Box(
                            Modifier
                                .align(Alignment.Center)
                                .padding(horizontal = 24.dp)
                                .then(
                                    if (networkMotionReduced) {
                                        Modifier
                                    } else {
                                        Modifier.animateEnterExit(
                                            enter = scaleIn(
                                                animationSpec = tween(240, easing = HeikaMotion.iosDecel),
                                                initialScale = 0.94f,
                                            ),
                                            exit = scaleOut(
                                                animationSpec = tween(170, easing = HeikaMotion.iosStandard),
                                                targetScale = 0.96f,
                                            ),
                                        )
                                    },
                                ),
                        ) {
                            NetworkAccessNoticeBanner(
                                state = notice,
                                onRecheck = networkRegionNoticeViewModel::recheck,
                                onOpenDiagnostic = {
                                    networkRegionNoticeViewModel.dismissForNow()
                                    nav.navigate("network-diagnostic")
                                },
                                onDismiss = networkRegionNoticeViewModel::dismissForNow,
                                onDisable = networkRegionNoticeViewModel::doNotRemind,
                            )
                        }
                    }
                }
            }
            appUpdate?.let { update ->
                val forced = update.isForced
                HeikaAlertDialog(
                    onDismissRequest = { if (!forced) appUpdateViewModel.snooze() },
                    properties = androidx.compose.ui.window.DialogProperties(
                        dismissOnBackPress = !forced,
                        dismissOnClickOutside = !forced,
                    ),
                    title = {
                        Text(if (forced) HeikaLocale.t("需要升级至最新版本 ${update.version}") else HeikaLocale.t("发现新版本 ${update.version}"))
                    },
                    text = {
                        Column(verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(8.dp)) {
                            Text(buildString {
                                if (forced) {
                                    append(HeikaLocale.t("当前版本 ${BuildConfig.VERSION_NAME} 已落后 ${update.versionsBehind} 个版本，为保障功能与安全，必须升级后才能继续使用。\n\n"))
                                } else {
                                    append(HeikaLocale.t("当前版本 ${BuildConfig.VERSION_NAME}，服务器已发布 ${update.version}。"))
                                }
                                if (update.notes.isNotEmpty()) {
                                    if (!forced) append("\n\n")
                                    append(update.notes.joinToString("\n") { "· $it" })
                                }
                            })
                            if (appUpdateDownload.downloading) {
                                androidx.compose.material3.LinearProgressIndicator(
                                    progress = { appUpdateDownload.progress },
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                Text(appUpdateDownload.statusText, fontSize = 11.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            appUpdateDownload.error?.let { errText ->
                                Text(errText, fontSize = 11.5.sp, color = Color(0xFFE0685F))
                            }
                        }
                    },
                    confirmButton = {
                        TextButton(
                            enabled = !appUpdateDownload.downloading,
                            onClick = {
                                if (appUpdateDownload.error != null) {
                                    appUpdateViewModel.openDownloadPage()
                                } else {
                                    appUpdateViewModel.startUpdateDownloadOrFallback()
                                }
                            },
                        ) {
                            Text(
                                when {
                                    appUpdateDownload.downloading -> HeikaLocale.t("下载中…")
                                    appUpdateDownload.error != null -> HeikaLocale.t("浏览器下载")
                                    forced -> HeikaLocale.t("立即升级")
                                    else -> HeikaLocale.t("立即更新")
                                },
                            )
                        }
                    },
                    dismissButton = {
                        if (forced) {
                            TextButton(onClick = {
                                (context as? android.app.Activity)?.finishAffinity()
                            }) { Text(HeikaLocale.t("退出应用"), color = Color(0xFFE0685F)) }
                        } else {
                            TextButton(onClick = appUpdateViewModel::snooze) { Text(HeikaLocale.t("稍后")) }
                        }
                    },
                )
            }
        }
        }
    }
}

private data class HeikaNavDepthConfig(
    val blurEnabled: Boolean = false,
    val durationMs: Int = 260,
)

private val LocalHeikaDepthConfig = staticCompositionLocalOf { HeikaNavDepthConfig() }

/**
 * 统一的二/三/四级推进路由封装：仅在非共享元素、非 Tab 切换的推进转场期间
 * 对处于 PostExit（退居底层）的页面施加 GPU 高斯模糊（Android 12+），
 * 静止与共享元素转场时 enabled = false，零额外渲染层开销。
 */
private fun NavGraphBuilder.heikaDepthRoute(
    route: String,
    arguments: List<NamedNavArgument> = emptyList(),
    deepLinks: List<NavDeepLink> = emptyList(),
    content: @Composable AnimatedContentScope.(NavBackStackEntry) -> Unit,
) {
    composable(route = route, arguments = arguments, deepLinks = deepLinks) { entry ->
        val scope = this
        val cfg = LocalHeikaDepthConfig.current
        val shouldBlur = cfg.blurEnabled && scope.transition.targetState == EnterExitState.PostExit
        val blurRadius by animateDpAsState(
            targetValue = if (shouldBlur) 7.dp else 0.dp,
            animationSpec = tween(cfg.durationMs, easing = HeikaMotion.spatialEasing),
            label = "nav_depth_blur",
        )
        Box(
            Modifier
                .fillMaxSize()
                .background(androidx.compose.material3.MaterialTheme.colorScheme.background)
                .clipToBounds()
                .heikaGaussianBlur(blurRadius, enabled = blurRadius > 0.1.dp),
        ) {
            scope.content(entry)
        }
    }
}

private const val postDetailRoute = "post/{postKey}"
private const val collectionDetailRoute = "collection/{seriesId}"
private const val appDetailRoute = "apps-detail/{slug}"
private val aiResourceRoutes = setOf("ai-resources", "ai-resources/type/{type}", "ai-resources/search?type={type}")
private val sharedCardSourceRoutes = setOf("home", "discovery", "profile", "user/{userId}", "search", "ai-resources/type/{type}", "ai-resources/search?type={type}", "exploration/calendar", "exploration/co-explore?inviteCode={inviteCode}")
private val sharedSeriesSourceRoutes = setOf("home", "discovery", "profile", "user/{userId}", "search")
private fun isSharedAppSourceRoute(route: String): Boolean =
    route.startsWith("apps?") || route == "apps-home" || route.startsWith("apps-discover") || route == "apps-acquisitions" || route == "apps-developer" || route == "search"
private fun isSharedForwardTransition(from: String, to: String): Boolean =
    (to == postDetailRoute && from in sharedCardSourceRoutes) ||
        (to == collectionDetailRoute && from in sharedSeriesSourceRoutes) ||
        (to == appDetailRoute && isSharedAppSourceRoute(from))
private fun isSharedPopTransition(from: String, to: String): Boolean =
    (from == postDetailRoute && to in sharedCardSourceRoutes) ||
        (from == collectionDetailRoute && to in sharedSeriesSourceRoutes) ||
        (from == appDetailRoute && isSharedAppSourceRoute(to))

private fun HeikaPost.destination(): HeikaDestination =
    if (channel == "ai") HeikaDestination.AiResource(id, cloudId)
    else HeikaDestination.CommunityPost(id, cloudId)

private fun shareNativeApp(context: android.content.Context, app: HeikaAppItem) {
    val url = "https://heika.cloud/apps/${Uri.encode(app.slug)}"
    val summary = app.tagline.ifBlank { app.description }.take(180)
    val text = listOf(app.name, summary, app.developer?.name?.takeIf { it.isNotBlank() }?.let { HeikaLocale.t("开发者：$it") }.orEmpty(), url).filter(String::isNotBlank).joinToString("\n")
    HeikaShareBus.open(
        HeikaSharePayload(
            sheetTitle = "分享应用",
            title = app.name,
            subtitle = app.developer?.name?.takeIf { it.isNotBlank() } ?: summary.ifBlank { HeikaLocale.t("黑卡应用中心") },
            badge = HeikaLocale.t("黑卡 HEIKA · 应用中心"),
            thumbUrl = app.iconUrl,
            shareUrl = url,
            shareText = text,
            resourceType = "app",
            resourceId = app.id.ifBlank { app.slug },
        ),
    )
}

@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
private fun AppsNativePathHost(
    rawPath: String,
    onOpenHome: () -> Unit,
    onOpenDiscover: (String, String, String, Boolean, String) -> Unit,
    onOpenAppDetail: (String) -> Unit,
    onOpenAcquisitions: () -> Unit,
    onOpenDeveloper: () -> Unit,
    onOpenPublish: (String?) -> Unit,
    onOpenDeveloperProfile: (String) -> Unit,
    onOpenPost: (String) -> Unit,
    onShareApp: (HeikaAppItem) -> Unit,
    onBackToMain: () -> Unit,
    onOpenMall: () -> Unit,
    onOpenSearch: () -> Unit = {},
    onOpenWebPublish: (String) -> Unit = {},
    onOpenStory: (key: String, category: String) -> Unit = { _, _ -> },
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = false,
) {
    val parsed = remember(rawPath) { runCatching { Uri.parse(rawPath) }.getOrNull() }
    val segs = remember(parsed) { parsed?.pathSegments.orEmpty().filter { it.isNotBlank() } }
    val sub = remember(segs) {
        if (segs.firstOrNull()?.equals("apps", ignoreCase = true) == true) segs.drop(1) else segs
    }
    when {
        sub.isEmpty() -> AppsHomeScreen(
            onOpenDiscover = onOpenDiscover,
            onOpenAppDetail = onOpenAppDetail,
            onOpenAcquisitions = onOpenAcquisitions,
            onOpenDeveloper = onOpenDeveloper,
            onOpenPublish = { onOpenPublish(null) },
            onBackToMain = onBackToMain,
            onOpenMall = onOpenMall,
            onOpenSearch = onOpenSearch,
            onOpenStory = onOpenStory,
            sharedTransitionScope = sharedTransitionScope,
            animatedVisibilityScope = animatedVisibilityScope,
            sharedElementsEnabled = sharedElementsEnabled,
        )
        sub[0] == "stories" && sub.size >= 2 -> AppsStoryScreen(
            storyKey = sub[1],
            category = parsed?.getQueryParameter("category").orEmpty(),
            onBack = onBackToMain,
            onOpenAppDetail = onOpenAppDetail,
        )
        sub[0] == "discover" -> AppsDiscoverScreen(
            initialQuery = parsed?.getQueryParameter("q").orEmpty(),
            initialCategory = parsed?.getQueryParameter("category").orEmpty(),
            initialSort = parsed?.getQueryParameter("sort").orEmpty().ifBlank { "latest" },
            initialOpenSource = parsed?.getQueryParameter("openSource") == "1" || parsed?.getQueryParameter("openSource") == "true",
            initialChannel = parsed?.getQueryParameter("channel").orEmpty(),
            onOpenHome = onOpenHome,
            onOpenAppDetail = onOpenAppDetail,
            onOpenAcquisitions = onOpenAcquisitions,
            onOpenDeveloper = onOpenDeveloper,
            onOpenPublish = { onOpenPublish(null) },
            onBackToMain = onBackToMain,
            onOpenMall = onOpenMall,
            sharedTransitionScope = sharedTransitionScope,
            animatedVisibilityScope = animatedVisibilityScope,
            sharedElementsEnabled = sharedElementsEnabled,
        )
        sub[0] == "acquisitions" -> AppsAcquisitionsScreen(
            onOpenHome = onOpenHome,
            onOpenDiscover = { onOpenDiscover("", "", "latest", false, "") },
            onOpenDeveloper = onOpenDeveloper,
            onOpenPublish = { onOpenPublish(null) },
            onOpenAppDetail = onOpenAppDetail,
            onBackToMain = onBackToMain,
            onOpenMall = onOpenMall,
            sharedTransitionScope = sharedTransitionScope,
            animatedVisibilityScope = animatedVisibilityScope,
            sharedElementsEnabled = sharedElementsEnabled,
        )
        sub[0] == "github" && sub.size >= 3 -> GithubAppDetailScreen(
            owner = sub[1],
            repoName = sub[2],
            onBack = onBackToMain,
            onOpenAppDetail = onOpenAppDetail,
            onOpenWebPublish = onOpenWebPublish,
        )
        sub[0] == "studio" -> AppsCreatorStudioScreen(
            onBack = onBackToMain,
            onOpenDeveloper = onOpenDeveloper,
            onOpenPublish = { onOpenPublish(null) },
            onOpenAppDetail = onOpenAppDetail,
        )
        sub[0] == "developer" && sub.getOrNull(1) == "publish" -> AppsPublishScreen(
            editAppId = parsed?.getQueryParameter("edit") ?: parsed?.getQueryParameter("appId"),
            onBack = onBackToMain,
            onSaved = onOpenDeveloper,
            onOpenWebPublish = onOpenWebPublish,
        )
        sub[0] == "developer" -> AppsDeveloperScreen(
            onOpenHome = onOpenHome,
            onOpenDiscover = { onOpenDiscover("", "", "latest", false, "") },
            onOpenAcquisitions = onOpenAcquisitions,
            onOpenPublish = onOpenPublish,
            onOpenDeveloperProfile = onOpenDeveloperProfile,
            onOpenAppDetail = onOpenAppDetail,
            onBackToMain = onBackToMain,
            onOpenMall = onOpenMall,
        )
        sub[0] == "developers" && sub.size >= 2 -> AppsDeveloperProfileScreen(
            slug = sub[1],
            onBack = onBackToMain,
            onOpenAppDetail = onOpenAppDetail,
        )
        else -> AppDetailScreen(
            slug = sub[0],
            onBack = onBackToMain,
            onOpenAppDetail = onOpenAppDetail,
            onOpenDeveloperProfile = onOpenDeveloperProfile,
            onOpenPost = onOpenPost,
            onShareApp = onShareApp,
            sharedTransitionScope = sharedTransitionScope,
            animatedVisibilityScope = animatedVisibilityScope,
            sharedElementsEnabled = sharedElementsEnabled,
        )
    }
}

private fun shareNativePost(context: android.content.Context, post: HeikaPost) {
    val url = if (post.channel == "ai") {
        "https://heika.cloud/?aiPost=${post.id}&cloudId=${Uri.encode(post.cloudId)}"
    } else {
        "https://heika.cloud/?post=${post.id}"
    }
    val summary = post.aiSummary ?: post.body.replace(Regex("[#>*_`\\[\\]()]"), " ").replace(Regex("\\s+"), " ").trim().take(180)
    val text = listOf(post.title, summary, HeikaLocale.t("作者：${post.author}"), url).filter(String::isNotBlank).joinToString("\n")
    HeikaShareBus.open(
        HeikaSharePayload(
            sheetTitle = "分享作品",
            title = post.title,
            subtitle = post.author,
            badge = if (post.channel == "ai") HeikaLocale.t("黑卡 HEIKA · AI 资源") else HeikaLocale.t("黑卡 HEIKA · 内容社区"),
            thumbUrl = post.thumbnail ?: post.images.firstOrNull(),
            shareUrl = url,
            shareText = text,
            resourceType = if (post.channel == "ai") "ai_resource" else "post",
            resourceId = post.cloudId,
        ),
    )
}

private fun shareNativeCollection(context: android.content.Context, collection: HeikaCollection) {
    val url = "https://heika.cloud/?series=${Uri.encode(collection.id)}"
    val summary = collection.description.take(180)
    val text = listOf(collection.title, HeikaLocale.t("${collection.kindLabel} · ${collection.statusLabel} · ${collection.publishedCount} 章"), summary, HeikaLocale.t("作者：${collection.creatorName}"), url)
        .filter(String::isNotBlank)
        .joinToString("\n")
    HeikaShareBus.open(
        HeikaSharePayload(
            sheetTitle = "分享合集",
            title = collection.title,
            subtitle = HeikaLocale.t("${collection.creatorName} · ${collection.publishedCount} 章"),
            badge = HeikaLocale.t("黑卡 HEIKA · ${collection.kindLabel}"),
            thumbUrl = collection.coverUrl,
            shareUrl = url,
            shareText = text,
            resourceType = "series",
            resourceId = collection.id,
        ),
    )
}

private fun navigateTopLevel(nav: androidx.navigation.NavHostController, target: String) {
    val destination = when (target) {
        "discovery" -> "discovery"
        "messages" -> "messages"
        "profile" -> "profile"
        else -> "home"
    }
    nav.navigate(destination) {
        popUpTo(nav.graph.startDestinationId) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}

/** APP 内网页容器的目标页：只直达功能子页，不经过网页首页。
 *  装扮与创意工坊已改原生（DecorCenterScreen），不再从这里进入。 */
private fun webStageText(stage: String): String = when (stage) {
    "restoring" -> HeikaLocale.t("正在恢复登录状态…")
    "ticket" -> HeikaLocale.t("正在同步网页登录态…")
    "finishing" -> HeikaLocale.t("正在准备网页…")
    else -> HeikaLocale.t("正在准备网页…")
}

private fun webTitle(feature: String): String = when (feature) {
    "missions" -> HeikaLocale.t("今日任务")
    "explore-center" -> HeikaLocale.t("探索乐园")
    "atlas" -> HeikaLocale.t("翻卡图鉴")
    "benefits" -> HeikaLocale.t("福利中心")
    else -> HeikaLocale.t("黑卡")
}

private fun webPath(feature: String): String = when (feature) {
    // 任务、探索乐园、图鉴与福利中心统一复用网页端实现。
    // requireAuth=1：依赖账号数据的入口在未登录时由网页直接弹登录门。
    "missions" -> "/?app=1&mine=missions&requireAuth=1"
    "explore-center" -> "/?app=1&mine=explore&requireAuth=1"
    "atlas" -> "/atlas?app=1"
    "benefits" -> "/benefits?app=1"
    else -> "/?app=1&requireAuth=1"
}

// ---------------------------------------------------------------------------
// 官方内容链接解析
// ---------------------------------------------------------------------------

/** 站内可直达的内容目标；无法识别时返回 null，由调用方走错误页。 */
private sealed interface SharedContentTarget {
    data class Post(val id: String, val clientId: Int?) : SharedContentTarget
    data class Video(val start: String, val commentId: String?) : SharedContentTarget
    data class Series(val id: String, val path: String) : SharedContentTarget
    data class Profile(val id: String) : SharedContentTarget
    data class Product(val id: String, val path: String) : SharedContentTarget
    data class Apps(val path: String) : SharedContentTarget
}

private val SHARED_UUID = Regex("(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

/**
 * 只认官方域名的 https 链接或站内相对路径：
 * /p/<uuid|数字>、/series/<uuid>、/u/<uuid>，兼容 /?post=、/?series=、/?profile=。
 * 仿冒域名、带凭据的 URL、非 https 一律不解析，避免把外部页面当成站内内容。
 */
private fun parseSharedContentLink(raw: String): SharedContentTarget? {
    val value = raw.trim()
    if (value.isEmpty() || value.length > 512) return null
    val uri = runCatching { Uri.parse(value) }.getOrNull() ?: return null
    val officialHost = runCatching { Uri.parse(BuildConfig.API_BASE_URL).host }.getOrNull().orEmpty()
    val host = uri.host
    if (uri.scheme?.lowercase() == "heika" && host?.lowercase() == "apps") {
        val segs = uri.pathSegments.orEmpty().filter { it.isNotBlank() }
        val p = if (segs.isEmpty()) "/apps?app=1&from=app" else "/apps/" + segs.joinToString("/") { Uri.encode(it) } + "?app=1&from=app"
        return SharedContentTarget.Apps(p)
    }
    if (host != null) {
        if (uri.scheme?.lowercase() != "https") return null
        if (uri.userInfo != null) return null
        val normalized = host.lowercase()
        if (officialHost.isBlank() || (normalized != officialHost.lowercase() && normalized != "www.${officialHost.lowercase()}")) return null
    }
    val segments = uri.pathSegments.orEmpty().filter { it.isNotBlank() }
    val query = uri.queryParameterNames.associateWith { uri.getQueryParameter(it).orEmpty() }

    fun postTarget(token: String): SharedContentTarget? {
        val clean = token.trim()
        if (SHARED_UUID.matches(clean)) return SharedContentTarget.Post(clean.lowercase(), null)
        val digits = clean.toIntOrNull() ?: return null
        return if (digits > 0) SharedContentTarget.Post(clean, digits) else null
    }

    fun profileTarget(token: String): SharedContentTarget? {
        val clean = token.trim()
        return if (SHARED_UUID.matches(clean)) SharedContentTarget.Profile(clean.lowercase()) else null
    }

    fun seriesTarget(token: String): SharedContentTarget? {
        val clean = token.trim()
        return if (SHARED_UUID.matches(clean)) SharedContentTarget.Series(clean.lowercase(), "/series/${clean.lowercase()}") else null
    }

    fun productTarget(token: String): SharedContentTarget? {
        val clean = token.trim()
        return if (SHARED_UUID.matches(clean)) SharedContentTarget.Product(clean.lowercase(), "/store/${clean.lowercase()}?app=1") else null
    }

    fun appTarget(token: String): SharedContentTarget? {
        val clean = token.trim()
        if (!clean.matches(Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$"))) return null
        return SharedContentTarget.Apps("/apps/$clean?app=1&from=app")
    }

    if (segments.size >= 2) {
        val id = segments[1]
        when (segments[0].lowercase()) {
            "p", "post", "posts" -> return postTarget(id)
            "series" -> return seriesTarget(id)
            "store" -> return productTarget(id)
            "apps", "app" -> {
                val tail = segments.drop(1).joinToString("/") { Uri.encode(it) }
                val rawQ = uri.encodedQuery?.takeIf { it.isNotBlank() }
                val q = when {
                    rawQ == null -> "?app=1&from=app"
                    rawQ.contains("from=app") -> "?$rawQ"
                    rawQ.contains("app=1") -> "?$rawQ&from=app"
                    else -> "?$rawQ&app=1&from=app"
                }
                return SharedContentTarget.Apps("/apps/$tail$q")
            }
            "u", "user", "users", "profile" -> return profileTarget(id)
        }
        return null
    }
    if (segments.size == 1 && segments[0].equals("apps", ignoreCase = true)) {
        return SharedContentTarget.Apps("/apps?app=1&from=app")
    }
    if (segments.size == 1 && segments[0].equals("videos", ignoreCase = true)) {
        val start = query["start"].orEmpty().trim()
        val comment = query["comment"].orEmpty().trim().takeIf { SHARED_UUID.matches(it) }
        if (start.isNotBlank()) return SharedContentTarget.Video(start, comment)
    }
    if (segments.isEmpty()) {
        query["post"]?.let { return postTarget(it) }
        query["series"]?.let { return seriesTarget(it) }
        query["profile"]?.let { return profileTarget(it) }
        query["user"]?.let { return profileTarget(it) }
        return null
    }
    // 只有一段的路径：可能是被复制时截断的链接，不做猜测。
    return null
}
