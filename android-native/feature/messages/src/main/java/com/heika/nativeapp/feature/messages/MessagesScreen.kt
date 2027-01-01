package com.heika.nativeapp.feature.messages

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.provider.OpenableColumns
import androidx.core.content.FileProvider
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.material3.Surface
import androidx.compose.ui.text.input.KeyboardType
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.ui.graphics.lerp
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import com.heika.nativeapp.ui.HeikaJellyExpandMenu
import com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.heika.nativeapp.feature.detail.ReadingBackgroundLayer
import com.heika.nativeapp.feature.detail.ImagePreviewOverlay
import com.heika.nativeapp.ui.ImageLocalHideStore
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.heikaElasticPress
import com.heika.nativeapp.ui.performHeikaHaptic
import com.heika.nativeapp.ui.rememberMotionReduced
import androidx.compose.ui.platform.LocalHapticFeedback
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import com.heika.nativeapp.ui.heikaReadingPalette
import androidx.compose.ui.zIndex
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaSpacing
import com.heika.nativeapp.ui.HeikaType
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaGlassSurface
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.HeikaPulseDot
import com.heika.nativeapp.ui.HeikaPulsePage
import com.heika.nativeapp.ui.HeikaPulseLines
import com.heika.nativeapp.ui.LinkWarningPage
import coil3.compose.AsyncImage

private enum class ChatOverlay { Settings, Media, Requests, Favorites, Search, Privacy, Forward }

@Composable
@OptIn(ExperimentalFoundationApi::class, ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
fun MessagesScreen(
    initialConversationId: String? = null,
    initialPeerId: String? = null,
    onBack: () -> Unit,
    onProfile: (String) -> Unit,
    onLogin: () -> Unit,
    onNotifications: () -> Unit = {},
    onOpenBackground: () -> Unit = {},
    onConversationChange: (Boolean) -> Unit = {},
    hazeState: HazeState? = null,
    onOpenContent: (String) -> Unit = {},
    onReport: (String) -> Unit = {},
    effectiveBackground: com.heika.nativeapp.ui.ReadingBackgroundConfig? = null,
    viewModel: MessagesViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val chatBackground by viewModel.chatBackground.collectAsStateWithLifecycle()
    val activeChatBackground = effectiveBackground ?: chatBackground
    val lifecycleOwner = LocalLifecycleOwner.current
    val inboxListState = rememberLazyListState()
    val peopleListState = rememberLazyListState()
    val conversationListState = rememberLazyListState()
    var peopleMode by remember { mutableStateOf(false) }
    var unreadOnly by remember { mutableStateOf(false) }
    var overlay by remember { mutableStateOf<ChatOverlay?>(null) }
    var overlayQuery by remember { mutableStateOf("") }
    var searchScope by remember { mutableStateOf<String?>(null) }
    var forwardSourceId by remember { mutableStateOf<String?>(null) }
    var conversationActionTarget by remember { mutableStateOf<NativeConversation?>(null) }
    var reportTargetId by remember { mutableStateOf<String?>(null) }
    var reportReason by remember { mutableStateOf("") }
    var linkWarning by remember(state.activeId) { mutableStateOf<String?>(null) }
    // 收到对方新消息且判定为 L2/L3 时立即弹窗提醒（只对打开会话后新到达的消息触发，避免历史轰炸）。
    var incomingRisk by remember(state.activeId) { mutableStateOf<NativeMessage?>(null) }
    var lastSeenTailId by remember(state.activeId) { mutableStateOf<String?>(null) }
    LaunchedEffect(state.activeId, state.messages) {
        if (state.activeId == null) {
            lastSeenTailId = null
            incomingRisk = null
            return@LaunchedEffect
        }
        val tail = state.messages.lastOrNull { it.conversationId == state.activeId }
        if (lastSeenTailId == null) {
            lastSeenTailId = tail?.id
            return@LaunchedEffect
        }
        if (tail != null && tail.id != lastSeenTailId) {
            lastSeenTailId = tail.id
            val mine = tail.senderId == state.userId
            if (!mine && !tail.recalled && tail.riskLevel >= 2) incomingRisk = tail
        }
    }
    LaunchedEffect(initialConversationId, initialPeerId) {
        if (!initialPeerId.isNullOrBlank()) {
            viewModel.load()
            viewModel.startWithPeer(initialPeerId)
        } else viewModel.load(initialConversationId)
    }
    LaunchedEffect(state.activeId, overlay) {
        onConversationChange(state.activeId != null || overlay != null)
    }
    LaunchedEffect(state.activeId) {
        // 归档等设置可能让会话从当前页消失，二级页要一起退出。
        if (state.activeId == null) overlay = null
    }
    LaunchedEffect(state.userId) {
        if (state.userId != null) viewModel.loadPrivacy()
    }
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_START) {
                viewModel.startForegroundSync()
                viewModel.loadPrivacy()
            }
            if (event == Lifecycle.Event.ON_STOP) viewModel.stopForegroundSync()
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer); viewModel.stopForegroundSync() }
    }
    BackHandler(enabled = true) {
        when {
            overlay != null -> overlay = null
            state.activeId != null -> viewModel.closeConversation()
            else -> onBack()
        }
    }
    var chatImagePreview by remember { mutableStateOf<String?>(null) }
    val hiddenChatImages by ImageLocalHideStore.hidden.collectAsStateWithLifecycle()
    val chatImageUrls = remember(state.messages, hiddenChatImages) {
        state.messages.mapNotNull { it.mediaUrl?.takeIf { url -> url.isNotBlank() } }
            .filterNot { it in hiddenChatImages }
            .distinct()
    }
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        chatImagePreview?.let { previewUrl ->
            val previewUrls = if (chatImageUrls.isEmpty()) listOf(previewUrl) else chatImageUrls
            val previewIndex = previewUrls.indexOf(previewUrl).coerceAtLeast(0)
            androidx.compose.ui.window.Dialog(
                onDismissRequest = { chatImagePreview = null },
                properties = androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth = false),
            ) {
                Box(Modifier.fillMaxSize().background(Color.Transparent)) {
                    ImagePreviewOverlay(
                        urls = previewUrls,
                        initialIndex = previewIndex,
                        onClose = { chatImagePreview = null },
                    )
                }
            }
        }
        val chatMotionSettings = LocalHeikaMotion.current
        val chatDepthMs = HeikaMotion.scaled(260, chatMotionSettings.mode, chatMotionSettings.speed).coerceIn(110, 420)
        val chatQuickMs = HeikaMotion.scaled(HeikaMotion.quick, chatMotionSettings.mode, chatMotionSettings.speed)
        val chatUseDepthPush = HeikaMotion.normalizeMode(chatMotionSettings.mode) != "reduce" && !chatMotionSettings.turboPerformance
        val chatPaneKey = when {
            overlay != null -> "overlay:${overlay!!.name}"
            state.activeId != null -> "chat:${state.activeId}"
            else -> "inbox"
        }
        fun chatPaneRank(k: String): Int = when {
            k.startsWith("overlay:") -> 2
            k.startsWith("chat:") -> 1
            else -> 0
        }
        AnimatedContent(
            targetState = chatPaneKey,
            modifier = Modifier.weight(1f).fillMaxWidth().clipToBounds(),
            transitionSpec = {
                val forward = chatPaneRank(targetState) >= chatPaneRank(initialState)
                val spec = if (!chatUseDepthPush) {
                    fadeIn(tween(chatQuickMs, easing = HeikaMotion.openEasing)) togetherWith
                        fadeOut(tween(chatQuickMs, easing = HeikaMotion.closeEasing))
                } else if (forward) {
                    slideInHorizontally(tween(chatDepthMs, easing = HeikaMotion.openEasing)) { it } togetherWith
                        (slideOutHorizontally(tween(chatDepthMs, easing = HeikaMotion.spatialEasing)) { -(it * 0.24f).toInt() } +
                            scaleOut(tween(chatDepthMs, easing = HeikaMotion.spatialEasing), targetScale = 0.94f) +
                            fadeOut(tween(chatDepthMs, easing = HeikaMotion.spatialEasing), targetAlpha = 0.78f))
                } else {
                    (slideInHorizontally(tween(chatDepthMs, easing = HeikaMotion.spatialEasing)) { -(it * 0.24f).toInt() } +
                        scaleIn(tween(chatDepthMs, easing = HeikaMotion.spatialEasing), initialScale = 0.94f) +
                        fadeIn(tween(chatDepthMs, easing = HeikaMotion.spatialEasing), initialAlpha = 0.78f)) togetherWith
                        slideOutHorizontally(tween(chatDepthMs, easing = HeikaMotion.closeEasing)) { it }
                }
                spec.apply { targetContentZIndex = if (forward) 1f else -1f }
            },
            label = "chat_depth_pane",
        ) { paneKey ->
        Box(Modifier.fillMaxSize().then(if (paneKey.startsWith("overlay:")) Modifier.statusBarsPadding() else Modifier)) {
        if (paneKey.startsWith("overlay:")) {
            val activeOverlay = runCatching { ChatOverlay.valueOf(paneKey.removePrefix("overlay:")) }.getOrNull() ?: overlay
            when (activeOverlay) {
                ChatOverlay.Settings -> ChatSettingsScreen(
                    state = state,
                    onBack = { overlay = null },
                    onOpenMedia = { overlay = ChatOverlay.Media },
                    onOpenRequests = { overlay = ChatOverlay.Requests },
                    onOpenFavorites = { overlay = ChatOverlay.Favorites },
                    onOpenPrivacy = { overlay = ChatOverlay.Privacy },
                    viewModel = viewModel,
                )
                ChatOverlay.Media -> ChatMediaLibraryScreen(state, { overlay = null }, viewModel)
                ChatOverlay.Requests -> ChatRequestsScreen(state, { overlay = null }, viewModel) { viewModel.openConversationById(it) }
                ChatOverlay.Favorites -> ChatFavoritesScreen(state, { overlay = null }, viewModel) { viewModel.openConversationById(it) }
                ChatOverlay.Privacy -> ChatPrivacyScreen(state, { overlay = null }, viewModel)
                ChatOverlay.Search -> ChatSearchScreen(
                    state = state, onBack = { overlay = null }, initialQuery = overlayQuery,
                    scopeConversationId = searchScope, viewModel = viewModel,
                    onOpenConversation = { viewModel.openConversationById(it) },
                )
                ChatOverlay.Forward -> ForwardPicker(state, { overlay = null }) { target ->
                    val ids = if (state.selectedIds.isNotEmpty()) state.selectedIds.toList()
                        else forwardSourceId?.let { listOf(it) }.orEmpty()
                    viewModel.forwardMessages(target, ids)
                    overlay = null
                }
                null -> Unit
            }
        } else if (paneKey == "inbox") {
            val inboxHazeState = rememberHazeState()
            val showInboxChrome = state.error?.contains("登录") != true
            val inboxStatusBarTop = androidx.compose.foundation.layout.WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
            val floatingHeaderHeight = (if (showInboxChrome) 166.dp else 64.dp) + inboxStatusBarTop
            Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
                // 底层可滚动内容区：挂载 hazeSource，使会话列表滚入顶部「消息」胶囊与搜索栏后方时产生实时液态玻璃折射。
                Box(Modifier.fillMaxSize().hazeSource(inboxHazeState)) {
                    if (!showInboxChrome) {
                        Column(
                            Modifier.fillMaxWidth().padding(top = floatingHeaderHeight + 20.dp, start = 26.dp, end = 26.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Text(state.error!!, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Button(onClick = onLogin) { Text(HeikaLocale.t("登录")) }
                        }
                    } else if (peopleMode && state.query.length >= 2 && state.people.isNotEmpty()) {
                        LazyColumn(
                            state = peopleListState,
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = floatingHeaderHeight + 6.dp, bottom = 128.dp),
                        ) {
                            item(key = "people-header") {
                                Text(HeikaLocale.t("用户"), Modifier.padding(start = 5.dp, bottom = 5.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                            }
                            items(state.people.distinctBy { it.id }, key = { it.id }, contentType = { "peer" }) { peer -> PeerRow(peer) { viewModel.openPeer(peer) } }
                        }
                    } else if (peopleMode && state.query.length >= 2 && state.searchingPeople) {
                        HeikaPulseLines(Modifier.fillMaxWidth().padding(start = 18.dp, end = 18.dp, top = floatingHeaderHeight + 12.dp), lines = 4, lineHeight = 12.dp)
                    } else if (!peopleMode && state.loading && state.conversations.isEmpty()) {
                        HeikaPulsePage(Modifier.fillMaxSize().padding(top = floatingHeaderHeight), cards = 4, cardHeight = 64.dp, horizontalPadding = 16.dp)
                    } else if (peopleMode && state.query.length < 2) {
                        Text(HeikaLocale.t("搜索昵称，发现新朋友"), Modifier.fillMaxWidth().padding(start = 24.dp, end = 24.dp, top = floatingHeaderHeight + 18.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else if (peopleMode && state.query.length >= 2 && state.people.isEmpty() && !state.searchingPeople) {
                        Text(HeikaLocale.t("没有找到用户"), Modifier.fillMaxWidth().padding(start = 24.dp, end = 24.dp, top = floatingHeaderHeight + 18.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else if (!peopleMode && state.conversations.isEmpty()) {
                        Column(
                            Modifier.fillMaxWidth().padding(start = 30.dp, end = 30.dp, top = floatingHeaderHeight + 24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(HeikaLocale.t("暂无会话"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
                        }
                    } else {
                        PullToRefreshBox(
                            isRefreshing = state.loading && state.conversations.isNotEmpty(),
                            onRefresh = { viewModel.load() },
                            modifier = Modifier.fillMaxSize(),
                        ) {
                            LazyColumn(
                                state = inboxListState,
                                modifier = Modifier.fillMaxSize(),
                                contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = floatingHeaderHeight + 4.dp, bottom = 128.dp),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                        val query = state.query.trim().lowercase()
                        val conversations = state.conversations.filter { item ->
                            (!unreadOnly || item.unread > 0 || item.manualUnread) &&
                                (query.isEmpty() || item.peer.name.lowercase().contains(query) || item.latest.lowercase().contains(query))
                        }.distinctBy { it.id }
                        // 「系统通知」固定入口：官方公告的未读并入未读 tab；
                        // 未读 tab 里没有未读时隐藏，其余情况都显示，点击进通知中心。
                        val showSystemRow = query.isEmpty() && (!unreadOnly || state.notificationUnread > 0)
                        if (conversations.isEmpty() && !showSystemRow) {
                            item(key = "filtered-empty") {
                                Column(
                                    Modifier.fillMaxWidth().padding(top = 24.dp)
                                        .clip(RoundedCornerShape(16.dp))
                                        .background(MaterialTheme.colorScheme.surface)
                                        .border(.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = .28f), RoundedCornerShape(16.dp))
                                        .padding(horizontal = 20.dp, vertical = 24.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Text(if (unreadOnly) HeikaLocale.t("暂无未读消息") else HeikaLocale.t("没有匹配的会话"), color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                                    Text(HeikaLocale.t("你可以切换到「找人」搜索好友开启新对话"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.5.sp)
                                }
                            }
                        } else {
                            if (showSystemRow) {
                                item(key = "system-notifications") {
                                    Box(Modifier.animateItem()) {
                                        SystemNotificationRow(
                                            unread = state.notificationUnread,
                                            latestTitle = state.notificationLatestTitle,
                                            onClick = onNotifications,
                                        )
                                    }
                                }
                            }
                            items(conversations, key = { it.id }, contentType = { "conversation" }) { item ->
                                Box(Modifier.animateItem()) {
                                    ConversationRow(item, onClick = { viewModel.openConversation(item) }, onLongClick = { conversationActionTarget = item })
                                }
                            }
                        }
                            }
                        }
                    }
                }

                // 顶层悬浮液态玻璃顶栏：去掉「私信与官方通知」副标题，为「消息」胶囊与搜索/分段条启用实时液态玻璃与滚动感知渐进模糊。
                val inboxScrolled = if (peopleMode && state.query.length >= 2) {
                    peopleListState.firstVisibleItemIndex > 0 || peopleListState.firstVisibleItemScrollOffset > 36
                } else {
                    inboxListState.firstVisibleItemIndex > 0 || inboxListState.firstVisibleItemScrollOffset > 36
                }
                HeikaProgressiveTopBackdrop(
                    hazeState = inboxHazeState,
                    visible = inboxScrolled,
                    height = floatingHeaderHeight + 40.dp,
                    modifier = Modifier.align(Alignment.TopCenter).zIndex(1f),
                )
                Column(
                    Modifier
                        .align(Alignment.TopCenter)
                        .zIndex(2f)
                        .fillMaxWidth()
                        .statusBarsPadding()
                        .padding(bottom = 6.dp),
                ) {
                    Row(
                        Modifier.fillMaxWidth().height(HeikaSpacing.headerHeight).padding(horizontal = HeikaSpacing.pageHorizontal),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                    ) {
                        HeikaLiquidGlassBox(
                            hazeState = inboxHazeState,
                            tier = LiquidGlassTier.Navigation,
                            shape = CircleShape,
                            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 7.dp),
                            refractionHeight = 8.dp,
                            refractionAmount = 12.dp,
                            dispersionAmount = 2.2.dp,
                            shadowElevation = 6.dp,
                        ) {
                            Text(
                                HeikaLocale.t("消息"),
                                color = MaterialTheme.colorScheme.onBackground,
                                fontSize = 17.sp,
                                fontWeight = FontWeight.SemiBold,
                                letterSpacing = .4.sp,
                            )
                        }
                        Spacer(Modifier.weight(1f))
                        Box {
                            HeikaLiquidGlassIconButton(onClick = onNotifications, hazeState = inboxHazeState, size = 36.dp) {
                                Icon(HeikaIcons.Notifications, HeikaLocale.t("通知"), tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(18.dp))
                            }
                            if (state.notificationUnread > 0) {
                                Box(Modifier.padding(top = 4.dp, end = 4.dp).size(7.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary).align(Alignment.TopEnd))
                            }
                        }
                        var moreMenuOpen by remember { mutableStateOf(false) }
                        Box {
                            HeikaLiquidGlassIconButton(onClick = { moreMenuOpen = !moreMenuOpen }, hazeState = inboxHazeState, size = 36.dp) {
                                Icon(HeikaIcons.More, HeikaLocale.t("更多"), tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(18.dp))
                            }
                            if (state.pendingRequestCount > 0 || state.notificationUnread > 0) {
                                Box(Modifier.padding(top = 4.dp, end = 4.dp).size(7.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary).align(Alignment.TopEnd))
                            }
                            if (moreMenuOpen) {
                                Popup(
                                    alignment = Alignment.TopEnd,
                                    offset = androidx.compose.ui.unit.IntOffset(0, 0),
                                    onDismissRequest = { moreMenuOpen = false },
                                    properties = PopupProperties(focusable = true),
                                ) {
                                    HeikaJellyExpandMenu(
                                        visible = moreMenuOpen,
                                        transformOrigin = TransformOrigin(1f, 0f),
                                    ) {
                                        HeikaLiquidGlassBox(
                                            hazeState = inboxHazeState,
                                            tier = com.heika.nativeapp.ui.LiquidGlassTier.Menu,
                                            shape = RoundedCornerShape(16.dp),
                                            contentPadding = PaddingValues(vertical = 4.dp),
                                            shadowElevation = 12.dp,
                                            modifier = Modifier.width(196.dp),
                                        ) {
                                            Column {
                                                @androidx.compose.runtime.Composable
                                                fun menuRow(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
                                                    com.heika.nativeapp.ui.HeikaGlassMenuRow(
                                                        onClick = onClick,
                                                        leading = {
                                                            Icon(icon, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onBackground)
                                                        },
                                                    ) {
                                                        Text(label, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurface)
                                                    }
                                                }
                                                menuRow(HeikaIcons.UserSearch, HeikaLocale.t("消息请求${if (state.pendingRequestCount > 0) " · ${state.pendingRequestCount} 条待处理" else ""}")) { moreMenuOpen = false; overlay = ChatOverlay.Requests }
                                                menuRow(HeikaIcons.Retry, HeikaLocale.t("刷新消息")) { moreMenuOpen = false; viewModel.load() }
                                                menuRow(HeikaIcons.Settings, HeikaLocale.t("聊天设置")) { moreMenuOpen = false; overlay = ChatOverlay.Settings }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if (showInboxChrome) {
                        HeikaLiquidGlassBox(
                            hazeState = inboxHazeState,
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                            tier = LiquidGlassTier.Navigation,
                            shape = RoundedCornerShape(16.dp),
                            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 11.dp),
                            refractionHeight = 7.dp,
                            refractionAmount = 10.dp,
                            dispersionAmount = 1.6.dp,
                            shadowElevation = 4.dp,
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                                Icon(if (peopleMode) HeikaIcons.Profile else HeikaIcons.Search, null, modifier = Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                Box(Modifier.weight(1f)) {
                                    if (state.query.isBlank()) Text(
                                        if (peopleMode) HeikaLocale.t("搜索昵称，发现新朋友") else HeikaLocale.t("搜索会话昵称或最近消息"),
                                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .78f),
                                        fontSize = 13.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    BasicTextField(
                                        value = state.query,
                                        onValueChange = { if (peopleMode) viewModel.search(it) else viewModel.setQuery(it) },
                                        modifier = Modifier.fillMaxWidth(),
                                        singleLine = true,
                                        textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                                        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                                    )
                                }
                                if (state.query.isNotBlank()) {
                                    Icon(
                                        HeikaIcons.Close,
                                        "清空搜索",
                                        modifier = Modifier.size(15.dp).clickable { viewModel.setQuery("") },
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                        val unreadCount = state.conversations.sumOf { it.unread } + state.notificationUnread
                        val tabLabels = remember(unreadCount) {
                            listOf(HeikaLocale.t("全部消息"), if (unreadCount > 0) HeikaLocale.t("未读 $unreadCount") else HeikaLocale.t("未读"), HeikaLocale.t("找人"))
                        }
                        val selectedTabIndex = when {
                            peopleMode -> 2
                            unreadOnly -> 1
                            else -> 0
                        }
                        com.heika.nativeapp.ui.HeikaLiquidSegmentedBar(
                            labels = tabLabels,
                            selectedIndex = selectedTabIndex,
                            onSelect = { idx ->
                                when (idx) {
                                    0 -> { peopleMode = false; unreadOnly = false }
                                    1 -> { peopleMode = false; unreadOnly = true }
                                    else -> { peopleMode = true }
                                }
                                viewModel.setQuery("")
                            },
                            hazeState = inboxHazeState,
                            height = 38.dp,
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 5.dp),
                        )
                        if (!peopleMode && state.query.trim().length >= 2) {
                            Row(
                                Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 4.dp)
                                    .clip(RoundedCornerShape(11.dp))
                                    .background(MaterialTheme.colorScheme.primary.copy(alpha = .12f))
                                    .clickable { overlayQuery = state.query.trim(); searchScope = null; overlay = ChatOverlay.Search }
                                    .padding(horizontal = 12.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(HeikaIcons.Search, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                                Text(HeikaLocale.t("在聊天记录中搜索「${state.query.trim()}」"), Modifier.weight(1f), color = MaterialTheme.colorScheme.primary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Icon(HeikaIcons.Forward, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.primary)
                            }
                        }
                        state.error?.let { message ->
                            Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 12.dp, top = 3.dp, bottom = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(message, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, fontSize = 11.sp)
                                TextButton(onClick = {
                                    if (state.query.trim().length >= 2) viewModel.search(state.query) else viewModel.load()
                                }) { Text(HeikaLocale.t("重试")) }
                            }
                        }
                    }
                }
            }
        } else {
            val peer = state.activePeer
            val context = LocalContext.current
            var actionTarget by remember(state.activeId) { mutableStateOf<SpotlightActionTarget?>(null) }
            var pendingActionTarget by remember(state.activeId) { mutableStateOf<PendingActionTarget?>(null) }
            var rootOffsetInRoot by remember(state.activeId) { mutableStateOf(Offset.Zero) }
            var bottomBarHeightPx by remember(state.activeId) { mutableIntStateOf(0) }
            var didInitialScroll by remember(state.activeId) { mutableStateOf(false) }
            var pendingScrollToBottom by remember(state.activeId) { mutableStateOf(0) }
            var pinnedToBottom by remember(state.activeId) { mutableStateOf(true) }
            val activePending = remember(state.pendingMessages, state.activeId) {
                state.pendingMessages.filter { it.conversationId == state.activeId }
            }
            val initialMessageIds = remember(state.activeId) { mutableSetOf<String>() }
            var initialIdsCaptured by remember(state.activeId) { mutableStateOf(false) }
            LaunchedEffect(state.activeId, state.loading, state.messages) {
                if (!initialIdsCaptured && state.activeId != null && (!state.loading || state.messages.isNotEmpty())) {
                    initialMessageIds.addAll(state.messages.map { it.id })
                    initialIdsCaptured = true
                }
            }
            val chatDensity = LocalDensity.current
            val isListDragged by conversationListState.interactionSource.collectIsDraggedAsState()
            val nearBottomSlackPx = with(chatDensity) { 24.dp.toPx() }
            LaunchedEffect(state.activeId, conversationListState, nearBottomSlackPx) {
                if (state.activeId == null) return@LaunchedEffect
                var prevUsableHeight = -1
                snapshotFlow {
                    val info = conversationListState.layoutInfo
                    val total = info.totalItemsCount
                    val usableHeight = (info.viewportEndOffset - info.viewportStartOffset) -
                        info.beforeContentPadding - info.afterContentPadding
                    val lastVisible = info.visibleItemsInfo.lastOrNull()
                    val atBottom = total == 0 || !conversationListState.canScrollForward || (
                        lastVisible != null &&
                            lastVisible.index >= total - 1 &&
                            lastVisible.offset + lastVisible.size <=
                            info.viewportEndOffset - info.afterContentPadding + nearBottomSlackPx
                        )
                    // Include drag state so manual scroll gestures immediately update pinning.
                    val dragged = isListDragged
                    listOf(usableHeight, total, if (atBottom) 1 else 0, if (dragged) 1 else 0)
                }.collect { snapshot ->
                    val usableHeight = snapshot[0]
                    val total = snapshot[1]
                    val atBottom = snapshot[2] == 1
                    val dragged = snapshot[3] == 1
                    if (!didInitialScroll || total == 0) {
                        if (usableHeight > 0) prevUsableHeight = usableHeight
                        return@collect
                    }
                    val shrunk = prevUsableHeight > 0 && usableHeight in 1 until prevUsableHeight
                    if (shrunk && pinnedToBottom) {
                        conversationListState.scrollToItem(total - 1)
                    } else if (dragged || (!conversationListState.isScrollInProgress && usableHeight == prevUsableHeight)) {
                        pinnedToBottom = atBottom
                    }
                    if (usableHeight > 0) prevUsableHeight = usableHeight
                }
            }
            LaunchedEffect(
                state.activeId,
                state.messages.lastOrNull()?.id,
                state.messages.size,
                activePending.size,
                activePending.lastOrNull()?.nonce,
                pendingScrollToBottom,
            ) {
                if (state.activeId != null && (state.messages.isNotEmpty() || activePending.isNotEmpty())) {
                    if (!didInitialScroll) {
                        withFrameNanos { }
                        val total = conversationListState.layoutInfo.totalItemsCount
                        val lastIndex = if (total > 0) {
                            total - 1
                        } else {
                            (
                                (if (state.sending && activePending.isEmpty()) 1 else 0) +
                                    (if (state.historyHasMore) 1 else 0) +
                                    state.messages.size +
                                    state.uploadTasks.count { it.conversationId == state.activeId } +
                                    activePending.size
                                ).coerceAtLeast(0)
                        }
                        pinnedToBottom = true
                        conversationListState.scrollToItem(lastIndex)
                        didInitialScroll = true
                        pendingScrollToBottom = 0
                    } else if (pendingScrollToBottom > 0) {
                        pinnedToBottom = true
                        withFrameNanos { }
                        val updatedTotal = conversationListState.layoutInfo.totalItemsCount
                        if (updatedTotal > 0) {
                            conversationListState.animateScrollToItem(updatedTotal - 1)
                        }
                        pendingScrollToBottom = 0
                    } else {
                        val total = conversationListState.layoutInfo.totalItemsCount
                        val lastIndex = (total - 1).coerceAtLeast(0)
                        val visibleLast = conversationListState.layoutInfo.visibleItemsInfo.maxOfOrNull { it.index } ?: -1
                        if (total > 0 && (pinnedToBottom || visibleLast >= lastIndex - 3)) {
                            conversationListState.animateScrollToItem(lastIndex)
                        }
                    }
                }
            }
            val chatThemeBackground = chatDecorationColors(state.decoration.theme, state.decoration.bubble).first
            val chatHaze = rememberHazeState()
            val chatGlassActive = com.heika.nativeapp.ui.rememberHeikaLiquidGlassEnabled()
            val customChatBgActive = activeChatBackground.mode != "default" && activeChatBackground.mode != "follow_global"
            val customChatPalette = heikaReadingPalette(activeChatBackground)
            val chatDark = LocalHeikaDark.current
            val chatGlassBg = if (customChatBgActive) {
                customChatPalette.panel
            } else if (chatDark) {
                com.heika.nativeapp.ui.HeikaAppleGlass.DarkSurface
            } else {
                com.heika.nativeapp.ui.HeikaAppleGlass.LightSurface
            }
            val chatChromeTintAlpha: Float? = if (customChatBgActive) 0.90f else null
            val chatMotion = LocalHeikaMotion.current
            val motionReduced = rememberMotionReduced()
            val haptics = LocalHapticFeedback.current
            val density = LocalDensity.current
            val spotlightActive = actionTarget != null || pendingActionTarget != null
            val spotlightBlurRadius by animateDpAsState(
                targetValue = if (spotlightActive && !motionReduced) 12.dp else 0.dp,
                animationSpec = tween(if (motionReduced) 0 else 200),
                label = "chat-spotlight-blur",
            )
            // L1 提醒按事件去重：只有该 eventKey 的第一条消息展示，避免连续消息刷屏。
            val firstRiskEventIds = remember(state.messages) {
                val seen = HashSet<String>()
                val ids = HashSet<String>()
                state.messages.forEach { item ->
                    if (item.riskLevel == 1) {
                        val key = item.riskEventId ?: item.id
                        if (seen.add(key)) ids.add(item.id)
                    }
                }
                ids
            }
            // 会话级敏感风险提醒：按 conversationId 持久化已忽略快照，仅针对新增的对方 L1/L2/L3 消息重新提醒。
            val activeConvId = state.activeId.orEmpty()
            var riskDismissSnapshot by remember(activeConvId) {
                mutableStateOf(ChatRiskDismissStore.load(context, activeConvId))
            }
            val peerRiskyAll = remember(state.messages, activeConvId, state.userId) {
                state.messages.filter { msg ->
                    msg.conversationId == activeConvId &&
                        !msg.recalled &&
                        (state.userId == null || msg.senderId != state.userId) &&
                        msg.riskLevel > 0
                }
            }
            val unseenRisky = remember(peerRiskyAll, riskDismissSnapshot) {
                peerRiskyAll.filter { it.id !in riskDismissSnapshot.seenRiskIds }
            }
            val sessionRisk = remember(unseenRisky) {
                if (unseenRisky.isNotEmpty()) {
                    val level = unseenRisky.maxOf { it.riskLevel }
                    val categories = unseenRisky.flatMap { it.riskCategories }.distinct().take(4)
                    val key = unseenRisky.joinToString("|") { it.id }
                    SessionRiskInfo(level, unseenRisky.size, key, categories)
                } else null
            }
            var sessionRiskOpen by remember(state.activeId, sessionRisk?.key) { mutableStateOf(false) }
            // 私信对话根容器：背景与消息列表从顶到底全屏贯通，顶栏与底栏悬浮采样（消除硬切色块断层）
            val chatStatusBarTop = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
            val chatNavBarBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
            val chatImeBottom = WindowInsets.ime.asPaddingValues().calculateBottomPadding()
            // NavHost 已应用 imePadding() 收缩视口；此处只保留未被键盘覆盖的导航栏高度，避免重复垫出键盘高度的空白。
            val remainingNavBarBottom = (chatNavBarBottom - chatImeBottom).coerceAtLeast(0.dp)
            val measuredBottomBarDp = if (bottomBarHeightPx > 0) with(density) { bottomBarHeightPx.toDp() } else 64.dp
            // 底部 1dp 锚点叠加 spacedBy(5.dp) 已提供 6dp 间距，此处留 10dp 与原先 16dp 呼吸留白一致。
            val listBottomPadding = measuredBottomBarDp + remainingNavBarBottom + 10.dp
            Box(
                Modifier
                    .fillMaxSize()
                    .imePadding()
                    .onGloballyPositioned { rootOffsetInRoot = it.positionInRoot() },
            ) {
            Box(
                Modifier
                    .fillMaxSize()
                    .hazeSource(chatHaze)
                    .then(if (spotlightBlurRadius > 0.dp) Modifier.blur(spotlightBlurRadius) else Modifier),
            ) {
            if (customChatBgActive) {
                ReadingBackgroundLayer(config = activeChatBackground, modifier = Modifier.matchParentSize())
            } else {
                Box(Modifier.matchParentSize().background(chatThemeBackground))
            }
            LazyColumn(
                state = conversationListState,
                modifier = Modifier.fillMaxSize(),
                reverseLayout = false,
                contentPadding = PaddingValues(start = 14.dp, top = chatStatusBarTop + 66.dp, end = 14.dp, bottom = listBottomPadding),
                verticalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                if (state.sending && activePending.isEmpty()) {
                    item(key = "scan-capsule") {
                        Row(
                            Modifier.fillMaxWidth().padding(vertical = 5.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            CircularProgressIndicator(Modifier.size(11.dp), strokeWidth = 1.4.dp, color = MaterialTheme.colorScheme.primary)
                            Spacer(Modifier.size(6.dp))
                            Text(HeikaLocale.t("安全检测中…"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                        }
                    }
                }
                if (state.historyHasMore) item {
                    Box(Modifier.fillMaxWidth().padding(vertical = 4.dp), contentAlignment = Alignment.Center) {
                        Text(
                            if (state.loadingHistory) HeikaLocale.t("正在加载…") else HeikaLocale.t("加载更早消息"),
                            Modifier.clip(RoundedCornerShape(12.dp))
                                .then(
                                    if (customChatBgActive) {
                                        Modifier
                                            .background(customChatPalette.panel.copy(alpha = 0.88f))
                                            .border(0.6.dp, customChatPalette.line.copy(alpha = 0.6f), RoundedCornerShape(12.dp))
                                    } else Modifier,
                                )
                                .clickable(enabled = !state.loadingHistory) { viewModel.loadOlderMessages() }
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                            color = if (customChatBgActive) customChatPalette.title else MaterialTheme.colorScheme.primary,
                            fontSize = 11.sp,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
                itemsIndexed(state.messages, key = { index, it -> if (it.id.isBlank()) "blank-$index" else it.id }) { index, message ->
                    val mine = message.senderId == state.userId
                    val day = message.createdAt.take(10)
                    val previousDay = state.messages.getOrNull(index - 1)?.createdAt?.take(10)
                    val original = message.replyTo?.let { id -> state.messages.firstOrNull { it.id == id } }
                    val replyPreview = original?.let { o ->
                        val who = if (o.senderId == state.userId) "我" else (peer?.name ?: HeikaLocale.t("对方"))
                        "回复 $who：${o.body.take(60)}"
                    }
                    val animateIncoming = !motionReduced && initialIdsCaptured && !mine && message.id.isNotBlank() && message.id !in initialMessageIds
                    val incomingProgress = remember(message.id) { Animatable(if (animateIncoming) 0f else 1f) }
                    LaunchedEffect(message.id, animateIncoming) {
                        if (animateIncoming && incomingProgress.value < 1f) {
                            incomingProgress.animateTo(
                                targetValue = 1f,
                                animationSpec = spring(dampingRatio = 0.78f, stiffness = 360f),
                            )
                        } else if (!animateIncoming) {
                            incomingProgress.snapTo(1f)
                        }
                    }
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .animateItem(
                                fadeInSpec = null,
                                placementSpec = if (motionReduced) null else spring(dampingRatio = 0.84f, stiffness = 380f),
                            )
                            .graphicsLayer {
                                val p = incomingProgress.value
                                if (p < 1f) {
                                    val s = 0.92f + 0.08f * p
                                    scaleX = s
                                    scaleY = s
                                    translationY = with(density) { 20.dp.toPx() } * (1f - p)
                                    alpha = (0.4f + 0.6f * p).coerceIn(0f, 1f)
                                    transformOrigin = TransformOrigin(0.10f, 1.0f)
                                }
                            },
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        if (day != previousDay) {
                            val dayTint = if (customChatBgActive) {
                                lerp(customChatPalette.muted, customChatPalette.title, 0.35f).copy(alpha = 0.92f)
                            } else {
                                lerp(MaterialTheme.colorScheme.onSurfaceVariant, MaterialTheme.colorScheme.onSurface, 0.22f).copy(alpha = 0.92f)
                            }
                            Text(messageDay(day), Modifier.fillMaxWidth().padding(vertical = 8.dp), color = dayTint, fontSize = 11.sp, textAlign = TextAlign.Center)
                        }
                        MessageBubble(
                            message = message,
                            mine = mine,
                            peer = peer,
                            myAvatar = state.currentUserAvatarUrl,
                            scale = state.decoration.scale,
                            bubbleTint = chatDecorationColors(state.decoration.theme, state.decoration.bubble).second,
                            customPalette = if (customChatBgActive) customChatPalette else null,
                            localKeepVersion = state.localKeepVersion,
                            multiSelect = state.multiSelect,
                            selected = message.id in state.selectedIds,
                            replyPreview = replyPreview,
                            favorited = message.id in state.favoriteIds,
                            onToggleSelection = { viewModel.toggleMessageSelection(message.id) },
                            onLongClickWithBounds = { bounds ->
                                actionTarget = SpotlightActionTarget(message = message, boundsInRoot = bounds)
                            },
                            onReaction = { viewModel.reactMessage(message.id, it) },
                            onOpenContent = { onOpenContent(it) },
                            linkProtection = state.privacy?.linkProtection != false,
                            onOpenExternalLink = { linkWarning = it },
                            isFirstRiskEvent = message.id in firstRiskEventIds,
                            onReportRisk = { reportTargetId = message.id; reportReason = "" },
                            onBlockPeer = peer?.let { target -> { viewModel.blockPeer(target.id) } },
                            onDownloadFile = { path, name, messageId ->
                                viewModel.requestAttachment(messageId, path, name) { url, _ ->
                                    runCatching {
                                        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                        context.startActivity(intent)
                                    }
                                }
                            },
                            onPreviewImage = { chatImagePreview = it },
                        )
                    }
                }
                items(state.uploadTasks.filter { it.conversationId == state.activeId }, key = { "upload-${it.nonce}" }, contentType = { "upload-task" }) { task ->
                    UploadTaskBubble(
                        task = task,
                        onRetry = { viewModel.retryUpload(task.nonce) },
                        onCancel = { viewModel.cancelUpload(task.nonce) },
                    )
                }
                items(activePending, key = { "pending-${it.nonce}" }, contentType = { "pending-msg" }) { pending ->
                    PendingMessageBubble(
                        pending = pending,
                        myAvatar = state.currentUserAvatarUrl,
                        scale = state.decoration.scale,
                        bubbleTint = chatDecorationColors(state.decoration.theme, state.decoration.bubble).second,
                        customPalette = if (customChatBgActive) customChatPalette else null,
                        onRetry = {
                            pendingScrollToBottom++
                            viewModel.retryMessage(pending.nonce)
                        },
                        onLongClickWithBounds = { bounds ->
                            pendingActionTarget = PendingActionTarget(pending = pending, boundsInRoot = bounds)
                        },
                        modifier = Modifier.animateItem(
                            fadeInSpec = null,
                            placementSpec = if (motionReduced) null else spring(dampingRatio = 0.82f, stiffness = 380f),
                        ),
                    )
                }
                if (state.messages.isEmpty() && activePending.isEmpty() && !state.loading) item { Text(HeikaLocale.t("发送第一条消息，开始交流。"), Modifier.fillMaxWidth().padding(vertical = 20.dp), color = if (customChatBgActive) customChatPalette.muted else MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp) }
                item(key = "bottom-anchor") { Spacer(Modifier.height(1.dp)) }
            }
            } // closes hazeSource(chatHaze) Box
            // 底部悬浮覆盖层：与消息列表共享同一背景与离屏采样源，彻底消除色块硬切横线
            Column(
                Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .imePadding(),
            ) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .onSizeChanged { bottomBarHeightPx = it.height },
            ) {
            if (state.multiSelect) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    TextButton(onClick = { viewModel.toggleMultiSelect() }) { Text(HeikaLocale.t("取消")) }
                    Text(HeikaLocale.t("已选 ${state.selectedIds.size} 条"), Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, textAlign = TextAlign.Center)
                    TextButton(onClick = { viewModel.favoriteSelected() }, enabled = state.selectedIds.isNotEmpty()) { Text(HeikaLocale.t("收藏")) }
                    Button(onClick = { overlay = ChatOverlay.Forward }, enabled = state.selectedIds.isNotEmpty()) { Text(HeikaLocale.t("转发")) }
                }
            }
            state.replyTo?.let { target ->
                val replyBarShape = RoundedCornerShape(11.dp)
                val replyBarBg = if (customChatBgActive) customChatPalette.panel.copy(alpha = 0.90f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .6f)
                val replyBarFg = if (customChatBgActive) customChatPalette.title else MaterialTheme.colorScheme.onSurfaceVariant
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 4.dp).clip(replyBarShape)
                        .background(replyBarBg)
                        .then(if (customChatBgActive) Modifier.border(0.6.dp, customChatPalette.line.copy(alpha = 0.65f), replyBarShape) else Modifier)
                        .padding(horizontal = 11.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(HeikaLocale.t("回复 ${if (target.senderId == state.userId) "我" else (peer?.name ?: "对方")}：${target.body.take(50)}"), Modifier.weight(1f), color = replyBarFg, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    IconButton(onClick = { viewModel.setReplyTo(null) }, modifier = Modifier.size(28.dp)) { Icon(HeikaIcons.Close, HeikaLocale.t("取消引用"), Modifier.size(15.dp), tint = if (customChatBgActive) customChatPalette.muted else MaterialTheme.colorScheme.onSurfaceVariant) }
                }
            }
            state.editing?.let { target ->
                var editText by remember(target.id) { mutableStateOf(target.body) }
                Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 4.dp), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                    TextField(value = editText, onValueChange = { editText = it.take(2000) }, modifier = Modifier.weight(1f).heightIn(max = 110.dp), label = { Text(HeikaLocale.t("编辑消息")) })
                    TextButton(onClick = { viewModel.cancelEdit() }) { Text(HeikaLocale.t("取消")) }
                    Button(onClick = { viewModel.submitEdit(editText) }, enabled = editText.isNotBlank()) { Text(HeikaLocale.t("保存")) }
                }
            }
            val imageScope = rememberCoroutineScope()
            val sendPickedImage: (Uri, Boolean) -> Unit = { uri, camera ->
                imageScope.launch(HeikaCoroutineGuard) {
                    runCatching { prepareChatImage(context, uri) }
                        .onSuccess { (name, mime, bytes) ->
                            viewModel.sendImageBytes(bytes, mime, name, camera = camera)
                        }
                        .onFailure { viewModel.reportError(it.message ?: HeikaLocale.t("图片读取失败，请重新选择")) }
                }
            }
            var cameraUri by remember { mutableStateOf<Uri?>(null) }
            val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
                if (uri != null) sendPickedImage(uri, false)
            }
            val cameraLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { captured ->
                val uri = cameraUri
                cameraUri = null
                if (captured && uri != null) sendPickedImage(uri, true)
            }
            var pendingCellularUpload by remember(state.activeId) { mutableStateOf<PendingCellularUpload?>(null) }
            val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
                if (uri != null) {
                    val meta = queryPickedFileMeta(context, uri)
                    when {
                        meta.size > 300L * 1024 * 1024 -> {
                            viewModel.reportError(HeikaLocale.t("文件超过 300 MB 上限（免费 100 MB · Plus 200 MB · Pro 300 MB）"))
                        }
                        meta.size > 50L * 1024 * 1024 && isCellularActiveNetwork(context) -> {
                            pendingCellularUpload = meta
                        }
                        else -> {
                            viewModel.sendFileUri(meta.uri, meta.mime, meta.name, meta.size)
                        }
                    }
                }
            }
            pendingCellularUpload?.let { pending ->
                val approxMb = maxOf(1L, Math.round(pending.size / (1024.0 * 1024.0)))
                HeikaAlertDialog(
                    onDismissRequest = { pendingCellularUpload = null },
                    title = { Text(HeikaLocale.t("移动网络发送确认")) },
                    text = {
                        Text(
                            HeikaLocale.t("当前使用移动网络，发送约 $approxMb MB 文件将消耗流量，是否继续？"),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 13.sp,
                            lineHeight = 20.sp,
                        )
                    },
                    confirmButton = {
                        TextButton(onClick = {
                            pendingCellularUpload = null
                            viewModel.sendFileUri(pending.uri, pending.mime, pending.name, pending.size)
                        }) {
                            Text(HeikaLocale.t("继续发送"), fontWeight = FontWeight.SemiBold)
                        }
                    },
                    dismissButton = {
                        TextButton(onClick = { pendingCellularUpload = null }) {
                            Text(HeikaLocale.t("取消"))
                        }
                    },
                )
            }
            var emojiOpen by remember(state.activeId) { mutableStateOf(false) }
            if (state.toolsOpen) {
                ComposerToolsPanel(
                    state = state,
                    onClose = { viewModel.closeTools() },
                    onBack = { viewModel.backFromPicker() },
                    onPickImage = { imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    onCamera = {
                        runCatching {
                            val dir = File(context.cacheDir, "chat-camera").apply { mkdirs() }
                            val file = File(dir, "camera-${System.currentTimeMillis()}.jpg")
                            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
                            cameraUri = uri
                            cameraLauncher.launch(uri)
                        }.onFailure { viewModel.reportError(HeikaLocale.t("无法打开相机：${it.message ?: "请稍后重试"}")) }
                    },
                    onPickFile = { filePicker.launch("*/*") },
                    onOpenPicker = { viewModel.openPicker(it) },
                    onToggle = { viewModel.togglePickerItem(it) },
                    onSend = { note -> viewModel.sendPicked(note) },
                    onLoadMore = { viewModel.loadMorePicker() },
                    onSearch = { viewModel.searchPicker(it) },
                    onRetry = { viewModel.retryPicker() },
                    onClearSelection = { viewModel.clearPickerSelection() },
                    hazeState = chatHaze,
                    glassColor = chatGlassBg,
                    dark = chatDark,
                )
            }
            if (emojiOpen && !state.toolsOpen) {
                androidx.compose.foundation.layout.FlowRow(
                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    listOf("😀", "😄", "😂", "😊", "😍", "🤔", "😮", "😢", "👍", "🙏", "❤️", "🔥", "✨", "🎉", "✅", "📌").forEach { emoji ->
                        Text(emoji, Modifier.clip(RoundedCornerShape(7.dp)).clickable { viewModel.setDraft((state.draft + emoji).take(2000)); emojiOpen = false }.padding(6.dp), fontSize = 18.sp)
                    }
                }
            }
            // 悬浮分体式液态玻璃输入栏：左 + 圆钮 | 中单层输入框 | 右发送圆钮 严格等高 44dp，图标 19dp（约占直径 43%）。
            val sendReady = state.draft.isNotBlank() && !state.sending && state.editing == null && !state.multiSelect
            val addInteraction = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
            val addPressed by addInteraction.collectIsPressedAsState()
            val sendInteraction = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
            val sendPressed by sendInteraction.collectIsPressedAsState()
            val controlSize = 44.dp
            val inputCapsuleShape = RoundedCornerShape(22.dp)
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.Bottom,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                // 左：独立圆形液态玻璃加号按钮（44dp，图标 19dp）
                HeikaLiquidGlassBox(
                    hazeState = chatHaze,
                    modifier = Modifier
                        .size(controlSize)
                        .heikaElasticPress(addPressed, pressedScale = 0.90f)
                        .clip(CircleShape)
                        .clickable(
                            interactionSource = addInteraction,
                            indication = null,
                            onClick = {
                                if (chatMotion.haptics) performHeikaHaptic(haptics, true)
                                viewModel.toggleTools()
                                emojiOpen = false
                            },
                        ),
                    tier = LiquidGlassTier.Navigation,
                    shape = CircleShape,
                    contentAlignment = Alignment.Center,
                    glassColor = chatGlassBg,
                    tintAlpha = chatChromeTintAlpha,
                    refractionHeight = 7.dp,
                    refractionAmount = 9.dp,
                    shadowElevation = 5.dp,
                ) {
                    Icon(
                        HeikaIcons.Add,
                        "更多发送方式",
                        Modifier.size(19.dp),
                        tint = if (customChatBgActive) customChatPalette.title else if (chatDark) Color.White else Color(0xFF181A20),
                    )
                }

                // 中：单层干净液态玻璃输入框胶囊（最小高度严格 44dp，无嵌套内边框）
                HeikaLiquidGlassBox(
                    hazeState = chatHaze,
                    modifier = Modifier.weight(1f).heightIn(min = controlSize),
                    tier = LiquidGlassTier.Navigation,
                    shape = inputCapsuleShape,
                    contentPadding = PaddingValues(start = 15.dp, end = 6.dp, top = 5.dp, bottom = 5.dp),
                    glassColor = chatGlassBg,
                    tintAlpha = chatChromeTintAlpha,
                    refractionHeight = 7.dp,
                    refractionAmount = 9.dp,
                    shadowElevation = 5.dp,
                ) {
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 34.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        BasicTextField(
                            value = state.draft,
                            onValueChange = viewModel::setDraft,
                            modifier = Modifier.weight(1f).heightIn(min = 24.dp, max = 112.dp).padding(vertical = 4.dp),
                            textStyle = TextStyle(
                                color = if (customChatBgActive) customChatPalette.title else MaterialTheme.colorScheme.onSurface,
                                fontSize = 15.sp,
                                lineHeight = 20.sp,
                                fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily,
                            ),
                            cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                            maxLines = 5,
                            decorationBox = { inner ->
                                Box {
                                    if (state.draft.isBlank()) {
                                        Text(
                                            HeikaLocale.t("发送消息"),
                                            color = if (customChatBgActive) customChatPalette.muted else MaterialTheme.colorScheme.onSurfaceVariant,
                                            fontSize = 15.sp,
                                        )
                                    }
                                    inner()
                                }
                            },
                        )
                        IconButton(
                            onClick = { emojiOpen = !emojiOpen; if (emojiOpen) viewModel.closeTools() },
                            modifier = Modifier.size(34.dp),
                        ) {
                            Icon(
                                HeikaIcons.Smile,
                                "表情",
                                Modifier.size(19.dp),
                                tint = if (customChatBgActive) customChatPalette.muted else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }

                // 右：独立圆形发送按钮（44dp，图标 19dp），空态液态玻璃 / 可发送态香槟金
                Box(
                    Modifier
                        .size(controlSize)
                        .heikaElasticPress(sendPressed, pressedScale = 0.90f),
                    contentAlignment = Alignment.Center,
                ) {
                    if (state.sending) {
                        CircularProgressIndicator(
                            Modifier.size(controlSize),
                            strokeWidth = 1.6.dp,
                            color = MaterialTheme.colorScheme.primary.copy(alpha = .75f),
                        )
                    }
                    if (sendReady || state.sending) {
                        val activeSendBg = if (chatDark) Color(0xFFD4AF37) else com.heika.nativeapp.ui.HeikaAppleGlass.LightInk
                        val activeSendTint = if (chatDark) Color(0xFF000000) else Color.White
                        Box(
                            Modifier
                                .size(controlSize)
                                .heikaElasticPress(sendPressed, pressedScale = 0.89f)
                                .clip(CircleShape)
                                .background(activeSendBg)
                                .clickable(
                                    interactionSource = sendInteraction,
                                    indication = null,
                                    enabled = sendReady,
                                    onClick = {
                                        if (chatMotion.haptics) performHeikaHaptic(haptics, true)
                                        pendingScrollToBottom++
                                        viewModel.send()
                                    },
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (state.sending) {
                                HeikaPulseDot(size = 14.dp, color = activeSendTint)
                            } else {
                                Icon(HeikaIcons.ArrowUp, contentDescription = HeikaLocale.t("发送"), tint = activeSendTint, modifier = Modifier.size(19.dp))
                            }
                        }
                    } else {
                        HeikaLiquidGlassBox(
                            hazeState = chatHaze,
                            modifier = Modifier.size(controlSize),
                            tier = LiquidGlassTier.Navigation,
                            shape = CircleShape,
                            contentAlignment = Alignment.Center,
                            glassColor = chatGlassBg,
                            tintAlpha = chatChromeTintAlpha,
                            refractionHeight = 7.dp,
                            refractionAmount = 9.dp,
                            shadowElevation = 5.dp,
                        ) {
                            Icon(
                                HeikaIcons.ArrowUp,
                                contentDescription = HeikaLocale.t("发送"),
                                tint = (if (customChatBgActive) customChatPalette.muted else if (chatDark) Color.White else Color(0xFF181A20)).copy(alpha = 0.72f),
                                modifier = Modifier.size(19.dp),
                            )
                        }
                    }
                }
            }
            } // closes inner input bar measurement Column
            } // closes floating bottom overlay Column
            val chatScrolled = conversationListState.firstVisibleItemIndex > 0 || conversationListState.firstVisibleItemScrollOffset > 28
            HeikaProgressiveTopBackdrop(
                hazeState = chatHaze,
                visible = chatScrolled,
                height = maxOf(chatStatusBarTop + 104.dp, 144.dp),
                modifier = Modifier.align(Alignment.TopCenter).zIndex(1.5f),
            )
            Column(Modifier.align(Alignment.TopCenter).fillMaxWidth().zIndex(2f).statusBarsPadding()) {
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(58.dp)
                        .padding(horizontal = 12.dp),
                ) {
                    Box(Modifier.align(Alignment.CenterStart)) {
                        HeikaLiquidGlassIconButton(onClick = { viewModel.closeConversation() }, hazeState = chatHaze, size = 38.dp, tintAlpha = chatChromeTintAlpha, glassEnabled = chatGlassActive) {
                            Icon(HeikaIcons.Back, HeikaLocale.t("返回会话列表"), modifier = Modifier.size(19.dp), tint = if (customChatBgActive) customChatPalette.title else MaterialTheme.colorScheme.onBackground)
                        }
                    }
                    HeikaLiquidGlassBox(
                        hazeState = chatHaze,
                        modifier = Modifier
                            .align(Alignment.Center)
                            .padding(horizontal = 92.dp)
                            .height(38.dp),
                        shape = RoundedCornerShape(999.dp),
                        tier = LiquidGlassTier.Navigation,
                        glassColor = chatGlassBg,
                        tintAlpha = chatChromeTintAlpha,
                        shadowElevation = 6.dp,
                        rimWidth = 0.7.dp,
                    ) {
                        Row(
                            Modifier
                                .fillMaxHeight()
                                .clickable(enabled = peer != null) { peer?.let { onProfile(it.id) } }
                                .padding(horizontal = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Text(
                                peer?.name ?: HeikaLocale.t("私信"),
                                color = if (customChatBgActive) customChatPalette.title else MaterialTheme.colorScheme.onBackground,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                            BadgeMarks(peer?.badges.orEmpty())
                            if (state.activeSettings?.muted == true) Icon(HeikaIcons.VolumeOff, HeikaLocale.t("免打扰"), Modifier.size(13.dp), tint = if (customChatBgActive) customChatPalette.muted else MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    Row(
                        Modifier.align(Alignment.CenterEnd),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        HeikaLiquidGlassIconButton(onClick = { overlayQuery = ""; searchScope = state.activeId; overlay = ChatOverlay.Search }, hazeState = chatHaze, size = 38.dp, tintAlpha = chatChromeTintAlpha, glassEnabled = chatGlassActive) {
                            Icon(HeikaIcons.Search, HeikaLocale.t("搜索聊天记录"), modifier = Modifier.size(18.dp), tint = if (customChatBgActive) customChatPalette.title else MaterialTheme.colorScheme.onBackground)
                        }
                        HeikaLiquidGlassIconButton(onClick = { overlay = ChatOverlay.Settings }, hazeState = chatHaze, size = 38.dp, tintAlpha = chatChromeTintAlpha, glassEnabled = chatGlassActive) {
                            Icon(HeikaIcons.More, HeikaLocale.t("会话设置"), modifier = Modifier.size(18.dp), tint = if (customChatBgActive) customChatPalette.title else MaterialTheme.colorScheme.onBackground)
                        }
                    }
                }
                if (sessionRisk != null) {
                    Box(Modifier.padding(horizontal = 12.dp).padding(bottom = 4.dp)) {
                        SessionRiskBanner(
                            hazeState = chatHaze,
                            level = sessionRisk.level,
                            count = sessionRisk.count,
                            categories = sessionRisk.categories,
                            expanded = sessionRiskOpen,
                            onToggle = { sessionRiskOpen = !sessionRiskOpen },
                            onDismiss = {
                                val mergedIds = riskDismissSnapshot.seenRiskIds + peerRiskyAll.map { it.id }
                                riskDismissSnapshot = ChatRiskDismissStore.save(
                                    context = context,
                                    conversationId = activeConvId,
                                    seenRiskIds = mergedIds,
                                    riskCount = peerRiskyAll.size,
                                )
                            },
                        )
                    }
                }
                state.error?.let { Text(it, Modifier.padding(horizontal = 16.dp, vertical = 5.dp), color = MaterialTheme.colorScheme.error, fontSize = 11.sp) }
            }
            actionTarget?.let { spotlight ->
                val target = spotlight.message
                val mine = state.userId != null && target.senderId == state.userId
                val original = target.replyTo?.let { id -> state.messages.firstOrNull { it.id == id } }
                val replyPreview = original?.let { o ->
                    val who = if (o.senderId == state.userId) "我" else (peer?.name ?: HeikaLocale.t("对方"))
                    "回复 $who：${o.body.take(60)}"
                }
                val linkProtection = state.privacy?.linkProtection != false
                MessageSpotlightOverlay(
                    target = spotlight,
                    rootOffsetInRoot = rootOffsetInRoot,
                    mine = mine,
                    peer = peer,
                    myAvatar = state.currentUserAvatarUrl,
                    scale = state.decoration.scale,
                    bubbleTint = chatDecorationColors(state.decoration.theme, state.decoration.bubble).second,
                    customPalette = if (customChatBgActive) customChatPalette else null,
                    replyPreview = replyPreview,
                    linkProtection = linkProtection,
                    onOpenLink = { url ->
                        openChatLink(
                            context = context,
                            url = url,
                            linkProtection = linkProtection,
                            onOpenContent = onOpenContent,
                            onOpenExternalLink = { linkWarning = it },
                        )
                    },
                    onReaction = { emoji -> viewModel.reactMessage(target.id, emoji) },
                    onReply = { viewModel.setReplyTo(target) },
                    onCopyText = { copyToClipboard(context, HeikaLocale.t("消息"), target.body) },
                    onCopyLink = { url -> copyToClipboard(context, HeikaLocale.t("链接"), url) },
                    onForward = { forwardSourceId = target.id; overlay = ChatOverlay.Forward },
                    onFavorite = { viewModel.favoriteMessage(target.id) },
                    onEdit = { viewModel.startEdit(target) },
                    onMultiSelect = {
                        viewModel.toggleMultiSelect()
                        viewModel.toggleMessageSelection(target.id)
                    },
                    onReport = { reportTargetId = target.id; reportReason = "" },
                    onRecall = { viewModel.recallMessage(target.id) },
                    onDismiss = { actionTarget = null },
                )
            }
            pendingActionTarget?.let { spotlight ->
                PendingSpotlightOverlay(
                    target = spotlight,
                    rootOffsetInRoot = rootOffsetInRoot,
                    scale = state.decoration.scale,
                    bubbleTint = chatDecorationColors(state.decoration.theme, state.decoration.bubble).second,
                    customPalette = if (customChatBgActive) customChatPalette else null,
                    canSendRequest = peer != null,
                    onRetry = {
                        pendingScrollToBottom++
                        viewModel.retryMessage(spotlight.pending.nonce)
                    },
                    onSendRequest = {
                        peer?.let { viewModel.sendRequest(it.id, spotlight.pending.body) }
                    },
                    onCopyText = { copyToClipboard(context, HeikaLocale.t("消息"), spotlight.pending.body) },
                    onDelete = { viewModel.dismissPendingMessage(spotlight.pending.nonce) },
                    onDismiss = { pendingActionTarget = null },
                )
            }
            } // closes edge-to-edge root Box
            state.scanPrompt?.let { prompt ->
                val level = prompt.level.coerceIn(1, 3)
                val titleText = when {
                    prompt.severity >= 3 -> HeikaLocale.t("检测到敏感凭证")
                    prompt.title.isNotBlank() -> prompt.title
                    level >= 3 -> HeikaLocale.t("高度风险提醒")
                    level == 2 -> HeikaLocale.t("中度风险提醒")
                    else -> HeikaLocale.t("安全提醒")
                }
                val tint = when {
                    level >= 3 -> MaterialTheme.colorScheme.error
                    level == 2 -> Color(0xFFE08A2E)
                    else -> Color(0xFFD8A13A)
                }
                val categoryText = riskCategoryLabel(prompt.categories, 3)
                HeikaAlertDialog(
                    onDismissRequest = { viewModel.dismissScanPrompt() },
                    title = { Text(titleText, color = tint) },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                            Text(
                                prompt.body.ifBlank {
                                    "这条消息涉及${categoryText.ifBlank { "敏感信息" }}，请注意保护个人信息与财产安全。"
                                },
                                color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, lineHeight = 18.sp,
                            )
                            if (categoryText.isNotBlank()) {
                                Text(HeikaLocale.t("风险类型：$categoryText"), color = tint, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                            }
                            if (prompt.redacted != prompt.text) {
                                Text(HeikaLocale.t("脱敏预览"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                                Text(prompt.redacted, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, lineHeight = 18.sp, maxLines = 6, overflow = TextOverflow.Ellipsis)
                            }
                            if (prompt.labels.isNotEmpty()) {
                                Text(HeikaLocale.t("检测到：${prompt.labels.joinToString("、")}。原文不会写入日志，也不会发给第三方。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, lineHeight = 15.sp)
                            }
                        }
                    },
                    dismissButton = { TextButton(onClick = { viewModel.dismissScanPrompt() }) { Text(HeikaLocale.t("返回修改")) } },
                    confirmButton = {
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            if (prompt.redacted != prompt.text) TextButton(onClick = { pendingScrollToBottom++; viewModel.sendRedacted() }) { Text(HeikaLocale.t("发送脱敏版")) }
                            TextButton(onClick = { pendingScrollToBottom++; viewModel.sendConfirmed() }) { Text(if (level >= 3) HeikaLocale.t("仍然发送") else HeikaLocale.t("继续发送")) }
                        }
                    },
                )
            }
            incomingRisk?.let { risk ->
                val level = risk.riskLevel.coerceIn(2, 3)
                val categories = riskCategoryLabel(risk.riskCategories, 3)
                val tint = if (level >= 3) MaterialTheme.colorScheme.error else Color(0xFFE08A2E)
                HeikaAlertDialog(
                    onDismissRequest = { incomingRisk = null },
                    title = { Text(if (level >= 3) HeikaLocale.t("高度风险提醒") else HeikaLocale.t("中度风险提醒"), color = tint) },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                            Text(
                                HeikaLocale.t("对方发来一条${if (level >= 3) "高风险" else "风险"}消息，涉及${categories.ifBlank { "敏感内容" }}。请谨慎对待，不要转账或提供验证码、身份证等个人信息。"),
                                color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, lineHeight = 18.sp,
                            )
                            Text(HeikaLocale.t("可长按该消息举报或屏蔽对方。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                        }
                    },
                    confirmButton = {
                        TextButton(onClick = { incomingRisk = null }) { Text(HeikaLocale.t("我知道了")) }
                    },
                )
            }
        }
        }
        } // end AnimatedContent(chat_depth_pane)
    }
    conversationActionTarget?.let { item ->
        ModalBottomSheet(
            onDismissRequest = { conversationActionTarget = null },
            containerColor = MaterialTheme.colorScheme.surface,
            contentColor = MaterialTheme.colorScheme.onSurface,
        ) {
            Column(
                Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PeerAvatar(item.peer)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(item.peer.name, color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(HeikaLocale.t("会话快捷操作 · 设置自动同步多端"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ConversationQuickActionChip(
                        icon = HeikaIcons.SaveFilled,
                        label = if (item.pinned) HeikaLocale.t("取消置顶") else HeikaLocale.t("置顶会话"),
                        active = item.pinned,
                        modifier = Modifier.weight(1f),
                        onClick = { viewModel.togglePin(item.id); conversationActionTarget = null },
                    )
                    ConversationQuickActionChip(
                        icon = HeikaIcons.VolumeOff,
                        label = if (item.muted) HeikaLocale.t("恢复提醒") else HeikaLocale.t("消息免打扰"),
                        active = item.muted,
                        modifier = Modifier.weight(1f),
                        onClick = { viewModel.setMuted(item.id, !item.muted); conversationActionTarget = null },
                    )
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    ConversationQuickActionChip(
                        icon = HeikaIcons.Notifications,
                        label = if (item.manualUnread) HeikaLocale.t("标为已读") else HeikaLocale.t("标为未读"),
                        active = item.manualUnread,
                        modifier = Modifier.weight(1f),
                        onClick = { viewModel.markUnread(item.id, !item.manualUnread); conversationActionTarget = null },
                    )
                    ConversationQuickActionChip(
                        icon = HeikaIcons.Delete,
                        label = HeikaLocale.t("归档会话"),
                        active = false,
                        modifier = Modifier.weight(1f),
                        onClick = { viewModel.setArchived(item.id, true); conversationActionTarget = null },
                    )
                }
                Spacer(Modifier.height(14.dp))
            }
        }
    }
    linkWarning?.let { url ->
        LinkWarningPage(url = url, onDismiss = { linkWarning = null })
    }
    reportTargetId?.let { targetId ->
        HeikaAlertDialog(
            onDismissRequest = { reportTargetId = null },
            title = { Text(HeikaLocale.t("举报消息")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(HeikaLocale.t("请说明举报原因（至少 3 个字），管理员会结合原消息上下文处理。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
                    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.surfaceVariant).padding(horizontal = 12.dp, vertical = 10.dp)) {
                        if (reportReason.isBlank()) Text(HeikaLocale.t("输入举报原因"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
                        BasicTextField(value = reportReason, onValueChange = { reportReason = it.take(500) }, singleLine = false, maxLines = 4,
                            textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                            cursorBrush = androidx.compose.ui.graphics.SolidColor(MaterialTheme.colorScheme.primary), modifier = Modifier.fillMaxWidth())
                    }
                }
            },
            confirmButton = {
                TextButton(enabled = reportReason.trim().length >= 3, onClick = {
                    viewModel.reportMessage(targetId, reportReason)
                    reportTargetId = null
                }) { Text(HeikaLocale.t("提交举报")) }
            },
            dismissButton = { TextButton(onClick = { reportTargetId = null }) { Text(HeikaLocale.t("取消")) } },
        )
    }
}

@Composable
private fun ForwardPicker(state: MessagesState, onBack: () -> Unit, onPick: (String) -> Unit) {
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        ChatSubHeader(HeikaLocale.t("转发到会话"), onBack)
        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp)) {
            items(state.conversations.filter { it.id != state.activeId }, key = { it.id }, contentType = { "forward-conv" }) { item ->
                Row(Modifier.fillMaxWidth().clickable { onPick(item.id) }.padding(horizontal = 6.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
                    PeerAvatar(item.peer)
                    Text(item.peer.name, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (state.conversations.size <= 1) item { Text(HeikaLocale.t("还没有其他可以转发的会话"), Modifier.fillMaxWidth().padding(24.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp) }
        }
    }
}

/**
 * 会话级风险提醒：默认只给一行结论，展开后说明处置建议。
 * 不使用红色大片警示，避免把正常会话渲染成事故现场。
 */
@Composable
private fun SessionRiskBanner(
    hazeState: HazeState,
    level: Int,
    count: Int,
    categories: List<String>,
    expanded: Boolean,
    onToggle: () -> Unit,
    onDismiss: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val accent = if (level >= 3) {
        if (dark) Color(0xFFE58A7E) else Color(0xFFB44234)
    } else {
        if (dark) Color(0xFFD6B77A) else Color(0xFF8A6C2E)
    }
    val textColor = if (dark) Color.White.copy(alpha = 0.84f) else Color(0xFF23262E)
    val muted = if (dark) Color.White.copy(alpha = 0.56f) else Color(0xFF5D626E)
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = Modifier.fillMaxWidth(),
        tier = LiquidGlassTier.Navigation,
        shape = RoundedCornerShape(14.dp),
        glassColor = if (dark) Color(0xFF14161C) else Color(0xFFF6F4EF),
        tintAlpha = if (dark) 0.78f else 0.86f,
        borderColor = accent.copy(alpha = 0.24f),
        rimWidth = 0.6.dp,
        shadowElevation = 4.dp,
    ) {
        Column(Modifier.fillMaxWidth()) {
            Row(
                Modifier.fillMaxWidth().padding(start = 11.dp, end = 6.dp, top = 7.dp, bottom = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Icon(
                    if (level >= 3) HeikaIcons.Warning else HeikaIcons.Shield,
                    null,
                    Modifier.size(13.5.dp),
                    tint = accent,
                )
                Text(
                    HeikaLocale.t("检测到 $count 处隐私风险"),
                    Modifier.weight(1f),
                    color = textColor,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    if (expanded) HeikaLocale.t("收起") else HeikaLocale.t("详情"),
                    color = accent,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(accent.copy(alpha = 0.11f))
                        .clickable(onClick = onToggle)
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                )
                Icon(
                    HeikaIcons.Close,
                    "关闭提醒",
                    Modifier.size(24.dp).clip(CircleShape).clickable(onClick = onDismiss).padding(5.dp),
                    tint = muted,
                )
            }
            if (expanded) {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 11.dp)
                        .padding(bottom = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    HorizontalDivider(color = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f), thickness = 0.5.dp)
                    androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        (categories.ifEmpty { listOf(HeikaLocale.t("综合风险")) }).forEach { category ->
                            Text(
                                riskCategoryLabel(category),
                                color = accent,
                                fontSize = 10.5.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(accent.copy(alpha = 0.10f))
                                    .padding(horizontal = 8.dp, vertical = 3.dp),
                            )
                        }
                    }
                    Text(
                        HeikaLocale.t("提示由服务端安全检测生成，核实为误报后会自动清除。"),
                        color = muted,
                        fontSize = 10.5.sp,
                        lineHeight = 15.sp,
                    )
                }
            }
        }
    }
}

private data class SessionRiskInfo(val level: Int, val count: Int, val key: String, val categories: List<String>)

private fun riskCategoryLabel(category: String): String = when (category) {
    "phishing" -> HeikaLocale.t("疑似外部/仿冒链接")
    "secret_leak" -> HeikaLocale.t("密码或密钥明文外泄")
    "offsite_contact" -> HeikaLocale.t("站外联系方式引流")
    "privacy_leak" -> HeikaLocale.t("隐私信息外泄")
    "credential_request" -> HeikaLocale.t("索要敏感凭证")
    "harassment" -> HeikaLocale.t("辱骂与骚扰")
    "extortion" -> HeikaLocale.t("威胁与勒索")
    "scam" -> HeikaLocale.t("疑似诈骗")
    "offsite_payment" -> HeikaLocale.t("诱导站外交易")
    "impersonation" -> HeikaLocale.t("冒充官方身份")
    "dangerous_attachment" -> HeikaLocale.t("危险附件")
    "minor_safety" -> HeikaLocale.t("涉及未成年人安全")
    "spam" -> HeikaLocale.t("垃圾推广")
    "account_anomaly" -> HeikaLocale.t("账号行为异常")
    else -> HeikaLocale.t("综合风险")
}

/** 私聊上传中的附件气泡：进度条 + 速度 + 预计剩余时间，支持取消与失败重试。 */
@Composable
private fun UploadTaskBubble(
    task: PendingUpload,
    onRetry: () -> Unit,
    onCancel: () -> Unit,
) {
    val shape = RoundedCornerShape(18.dp)
    val metaTint = MaterialTheme.colorScheme.onSurfaceVariant
    val badge = when (task.kind) {
        "image" -> "IMG"
        "video" -> "VID"
        "audio" -> "AUD"
        "pdf" -> "PDF"
        "word" -> "DOC"
        "archive" -> "ZIP"
        else -> "FILE"
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
        Column(
            horizontalAlignment = Alignment.End,
            modifier = Modifier.widthIn(max = 276.dp),
        ) {
            Box(
                Modifier
                    .clip(shape)
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .92f))
                    .padding(horizontal = 13.dp, vertical = 10.dp),
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                        Box(
                            Modifier.size(38.dp).clip(RoundedCornerShape(12.dp))
                                .background(MaterialTheme.colorScheme.primary.copy(alpha = .14f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(badge, color = MaterialTheme.colorScheme.primary, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                        }
                        Column(Modifier.weight(1f, fill = false)) {
                            Text(task.name, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                "${formatUploadBytes(task.size)} · ${task.kind.uppercase()}",
                                color = metaTint,
                                fontSize = 10.5.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    if (task.status == "uploading" && task.total <= 0L) {
                        LinearProgressIndicator(
                            modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(999.dp)),
                            color = MaterialTheme.colorScheme.primary,
                            trackColor = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .16f),
                        )
                    } else {
                        Box(
                            Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(999.dp))
                                .background(MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .16f)),
                        ) {
                            Box(
                                Modifier.fillMaxWidth(task.percent.coerceIn(0, 100) / 100f).height(4.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (task.status == "failed") MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary),
                            )
                        }
                    }
                    if (task.status == "failed") {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(task.error ?: HeikaLocale.t("上传失败"), color = MaterialTheme.colorScheme.error, fontSize = 10.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                            Text(
                                HeikaLocale.t("取消"),
                                color = metaTint,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .clickable(onClick = onCancel)
                                    .padding(horizontal = 6.dp, vertical = 3.dp),
                            )
                            Text(
                                HeikaLocale.t("重试"),
                                color = MaterialTheme.colorScheme.primary,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .clickable(onClick = onRetry)
                                    .padding(horizontal = 6.dp, vertical = 3.dp),
                            )
                        }
                    } else {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                if (task.status == "sending") {
                                    HeikaLocale.t("已上传，正在发送…")
                                } else if (task.total <= 0L) {
                                    "${formatUploadBytes(task.loaded)} · ${formatUploadSpeed(task.speed)}"
                                } else {
                                    "${task.percent}% · ${formatUploadSpeed(task.speed)} · ${formatUploadEta(task.etaSeconds)}"
                                },
                                color = metaTint,
                                fontSize = 10.5.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                HeikaLocale.t("取消"),
                                color = MaterialTheme.colorScheme.error,
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(MaterialTheme.colorScheme.surface.copy(alpha = 0.65f))
                                    .border(0.6.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.35f), RoundedCornerShape(8.dp))
                                    .clickable(onClick = onCancel)
                                    .padding(horizontal = 8.dp, vertical = 2.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
@OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)
private fun MessageBubble(
    message: NativeMessage,
    mine: Boolean,
    peer: NativePeer?,
    myAvatar: String?,
    scale: Float,
    bubbleTint: Color,
    customPalette: com.heika.nativeapp.ui.HeikaReadingPalette? = null,
    multiSelect: Boolean,
    selected: Boolean,
    replyPreview: String?,
    favorited: Boolean,
    onToggleSelection: () -> Unit,
    onLongClickWithBounds: (Rect?) -> Unit,
    onReaction: (String) -> Unit,
    onOpenContent: (String) -> Unit,
    linkProtection: Boolean = true,
    onOpenExternalLink: (String) -> Unit = onOpenContent,
    isFirstRiskEvent: Boolean = false,
    onReportRisk: (() -> Unit)? = null,
    onBlockPeer: (() -> Unit)? = null,
    onDownloadFile: ((String, String, String) -> Unit)? = null,
    onPreviewImage: (String) -> Unit = {},
    localKeepVersion: Int = 0,
) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val bubbleMaxWidth = maxWidth * .76f
        Row(Modifier.fillMaxWidth(), horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start, verticalAlignment = Alignment.Top) {
            if (multiSelect) {
                Checkbox(checked = selected, onCheckedChange = { onToggleSelection() }, modifier = Modifier.align(Alignment.CenterVertically))
            }
            if (!mine && peer != null) HeikaAvatar(peer.avatar, peer.name, 32.dp, modifier = Modifier.padding(top = 17.dp, end = 7.dp))
            Column(horizontalAlignment = if (mine) Alignment.End else Alignment.Start, modifier = Modifier.widthIn(max = bubbleMaxWidth)) {
                val metaTint = customPalette?.muted ?: MaterialTheme.colorScheme.onSurfaceVariant
                val timeTint = if (customPalette != null) {
                    lerp(customPalette.muted, customPalette.title, 0.38f).copy(alpha = 0.95f)
                } else {
                    lerp(MaterialTheme.colorScheme.onSurfaceVariant, MaterialTheme.colorScheme.onSurface, 0.25f).copy(alpha = 0.92f)
                }
                val bodyTint = customPalette?.title ?: MaterialTheme.colorScheme.onSurface
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp), modifier = Modifier.padding(horizontal = 3.dp, vertical = 2.dp)) {
                    Text(messageTime(message.createdAt), color = timeTint, fontSize = 10.5.sp)
                    if (message.editCount > 0) Text(HeikaLocale.t("已编辑"), color = timeTint, fontSize = 9.5.sp)
                    if (favorited) Icon(HeikaIcons.SaveFilled, HeikaLocale.t("已收藏"), Modifier.size(11.dp), tint = MaterialTheme.colorScheme.primary)
                }
                if (!replyPreview.isNullOrBlank()) {
                    val replyShape = RoundedCornerShape(9.dp)
                    val replyBg = customPalette?.panel?.copy(alpha = .88f) ?: MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .08f)
                    Text(
                        replyPreview,
                        Modifier.fillMaxWidth().clip(replyShape)
                            .background(replyBg)
                            .then(if (customPalette != null) Modifier.border(0.5.dp, customPalette.line.copy(alpha = 0.6f), replyShape) else Modifier)
                            .padding(horizontal = 8.dp, vertical = 5.dp),
                        color = metaTint,
                        fontSize = 11.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                val interaction = remember { MutableInteractionSource() }
                val pressed by interaction.collectIsPressedAsState()
                val bubbleScale by animateFloatAsState(if (pressed) .975f else 1f, tween(chatMotionMs(HeikaMotion.quick)), label = "bubble-press")
                var bubbleBounds by remember(message.id) { mutableStateOf<Rect?>(null) }
                val fireLongClick: () -> Unit = { onLongClickWithBounds(bubbleBounds) }
                val shape = RoundedCornerShape(18.dp)
                val isDarkTheme = LocalHeikaDark.current
                val background = when {
                    mine && customPalette != null -> lerp(customPalette.panel, bubbleTint, if (isDarkTheme) 0.28f else 0.20f).copy(alpha = .90f)
                    mine -> bubbleTint.copy(alpha = .20f)
                    customPalette != null -> customPalette.panel.copy(alpha = .92f)
                    else -> MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .92f)
                }
                val bubbleBorderColor = when {
                    mine && customPalette != null -> bubbleTint.copy(alpha = 0.55f)
                    customPalette != null -> customPalette.line.copy(alpha = 0.65f)
                    else -> null
                }
                val bubbleModifier = Modifier
                    .onGloballyPositioned { bubbleBounds = it.boundsInRoot() }
                    .graphicsLayer { scaleX = bubbleScale; scaleY = bubbleScale }
                    .clip(shape)
                    .combinedClickable(interactionSource = interaction, indication = LocalIndication.current, onClick = {}, onLongClick = fireLongClick)
                    .background(background)
                    .then(if (bubbleBorderColor != null) Modifier.border(0.6.dp, bubbleBorderColor, shape) else Modifier)
                    .padding(horizontal = 13.dp, vertical = 10.dp)
                val shareCard = message.metadata?.optJSONObject("share")
                val isImageMessage = message.messageType == "image" || (message.mediaPath != null && message.mediaUrl != null)
                if (isImageMessage) {
                    val imageUrl = message.mediaUrl
                    val localContext = androidx.compose.ui.platform.LocalContext.current
                    val localKept = remember(message.id, localKeepVersion) { DmLocalKeep.localFile(localContext, message.id) }
                    val expired = message.mediaExpiredAt != null
                    val localHidden by ImageLocalHideStore.hidden.collectAsStateWithLifecycle()
                    var imageFailed by remember(imageUrl) { mutableStateOf(false) }
                    val previewInteraction = remember { MutableInteractionSource() }
                    val imagePressed by previewInteraction.collectIsPressedAsState()
                    val imageScale by animateFloatAsState(if (imagePressed) .975f else 1f, tween(chatMotionMs(HeikaMotion.quick)), label = "image-bubble-press")
                    val imageModifier = Modifier
                        .onGloballyPositioned { bubbleBounds = it.boundsInRoot() }
                        .graphicsLayer { scaleX = imageScale; scaleY = imageScale }
                        .clip(RoundedCornerShape(14.dp))
                        .combinedClickable(
                            interactionSource = previewInteraction,
                            indication = LocalIndication.current,
                            onClick = {
                                val target = localKept?.let { Uri.fromFile(it).toString() } ?: imageUrl
                                if (!target.isNullOrBlank()) onPreviewImage(target)
                            },
                            onLongClick = fireLongClick,
                        )
                        .background(background)
                    if (localKept != null && (expired || imageUrl.isNullOrBlank() || imageFailed)) {
                        Box(contentAlignment = Alignment.BottomStart) {
                            AsyncImage(
                                model = localKept,
                                contentDescription = HeikaLocale.t("本机保留的聊天图片"),
                                contentScale = ContentScale.Crop,
                                modifier = imageModifier.widthIn(min = 120.dp, max = 210.dp).heightIn(min = 96.dp, max = 260.dp),
                            )
                            Text(
                                HeikaLocale.t("本机保留 · 原图已过期"),
                                color = Color.White,
                                fontSize = 9.sp,
                                modifier = Modifier.padding(6.dp).clip(RoundedCornerShape(999.dp))
                                    .background(Color.Black.copy(alpha = .55f)).padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    } else if (imageUrl.isNullOrBlank() || imageFailed || (imageUrl != null && imageUrl in localHidden) || expired) {
                        Box(imageModifier.padding(horizontal = 16.dp, vertical = 20.dp), contentAlignment = Alignment.Center) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Icon(HeikaIcons.Image, null, Modifier.size(22.dp), tint = metaTint)
                                Text(
                                    when {
                                        expired -> HeikaLocale.t("图片已过期并已自动清理")
                                        imageUrl != null && imageUrl in localHidden -> HeikaLocale.t("图片已在本设备隐藏")
                                        imageFailed -> HeikaLocale.t("图片加载失败")
                                        else -> HeikaLocale.t("图片链接已过期")
                                    },
                                    color = metaTint,
                                    fontSize = 11.sp,
                                )
                                if (expired && message.mediaExpiredAt != null) {
                                    Text(message.mediaExpiredAt.take(10), color = metaTint, fontSize = 9.sp)
                                }
                            }
                        }
                    } else {
                        Box(contentAlignment = Alignment.TopEnd) {
                            AsyncImage(
                                model = coil3.request.ImageRequest.Builder(localContext)
                                    .data(imageUrl)
                                    // 聊天气泡显示上限约 210dp，限尺寸解码避免原图全尺寸占用内存与带宽。
                                    .size(630, 780)
                                    .memoryCacheKey("chat-img:${message.id}")
                                    .diskCacheKey("chat-img:${message.id}")
                                    .build(),
                                contentDescription = HeikaLocale.t("聊天图片"),
                                contentScale = ContentScale.Crop,
                                onError = { imageFailed = true },
                                imageLoader = com.heika.nativeapp.ui.LocalHeikaImageLoader.current,
                                modifier = imageModifier.widthIn(min = 120.dp, max = 210.dp).heightIn(min = 96.dp, max = 260.dp),
                            )
                            chatRetentionBadge(message.mediaExpiresAt)?.let { badge ->
                                Text(
                                    badge,
                                    color = Color.White,
                                    fontSize = 9.sp,
                                    modifier = Modifier.padding(6.dp).clip(RoundedCornerShape(999.dp))
                                        .background(Color.Black.copy(alpha = .55f)).padding(horizontal = 6.dp, vertical = 2.dp),
                                )
                            }
                        }
                    }
                } else if (shareCard != null) {
                    // 结构化分享：服务端快照优先，正文只作为附言展示；带评论信息时附加引用上下文卡。
                    val commentContext = remember(shareCard) { resolveCommentShareContext(shareCard) }
                    val openShareTarget: (String) -> Unit = { fallbackTarget ->
                        if (commentContext != null) onOpenContent(commentContext.targetUrl)
                        else onOpenContent(fallbackTarget)
                    }
                    Column(
                        Modifier
                            .widthIn(max = bubbleMaxWidth)
                            .onGloballyPositioned { bubbleBounds = it.boundsInRoot() },
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        DmShareCardView(
                            share = shareCard,
                            highContrastBackdrop = customPalette != null,
                            customPalette = customPalette,
                            onOpen = openShareTarget,
                        )
                        if (commentContext != null) {
                            DmCommentContextCard(
                                context = commentContext,
                                customPalette = customPalette,
                                fallbackBg = background,
                                fallbackBorder = bubbleBorderColor,
                                titleColor = bodyTint,
                                mutedColor = metaTint,
                                onClick = { onOpenContent(commentContext.targetUrl) },
                            )
                        }
                        if (message.body.isNotBlank() && message.metadata?.optBoolean("caption_fallback") != true) {
                            Text(
                                message.body,
                                color = bodyTint,
                                fontSize = (15f * scale).sp,
                                lineHeight = (21f * scale).sp,
                                modifier = if (customPalette != null) {
                                    Modifier
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(background)
                                        .then(if (bubbleBorderColor != null) Modifier.border(0.6.dp, bubbleBorderColor, RoundedCornerShape(12.dp)) else Modifier)
                                        .padding(horizontal = 10.dp, vertical = 6.dp)
                                } else Modifier,
                            )
                        }
                    }
                } else if (message.messageType == "file" && message.metadata?.optJSONObject("file") != null) {
                    val file = message.metadata!!.optJSONObject("file")!!
                    val path = file.optString("path").takeIf { it.isNotBlank() && it != "null" } ?: ""
                    val name = file.optString("name").ifBlank { "附件" }
                    val bytes = file.optLong("size")
                    val localContext = androidx.compose.ui.platform.LocalContext.current
                    val localKept = remember(message.id, localKeepVersion) { DmLocalKeep.localFile(localContext, message.id) }
                    val expired = message.mediaExpiredAt != null || file.optBoolean("expired")
                    val ext = name.substringAfterLast('.', "").lowercase()
                    val kind = file.optString("kind").ifBlank {
                        when (ext) {
                            "jpg", "jpeg", "png", "webp", "gif" -> "image"
                            "mp4", "mov", "avi", "mkv", "webm", "m4v", "flv", "wmv" -> "video"
                            "mp3", "wav", "ogg", "m4a", "flac", "aac", "amr", "wma" -> "audio"
                            "pdf" -> "pdf"
                            "doc", "docx" -> "word"
                            "zip", "rar", "7z", "tar", "gz", "bz2", "xz", "apk", "ipa" -> "archive"
                            else -> "file"
                        }
                    }
                    val label = file.optString("label").ifBlank {
                        when (kind) {
                            "pdf" -> "PDF"; "word" -> "Word"; "image" -> HeikaLocale.t("图片")
                            "video" -> HeikaLocale.t("视频"); "audio" -> HeikaLocale.t("音频"); "archive" -> HeikaLocale.t("压缩包")
                            else -> HeikaLocale.t("文件")
                        }
                    }
                    val badgeColor = when (kind) {
                        "pdf" -> Color(0xFFEF4444); "word" -> Color(0xFF3B82F6); "image" -> Color(0xFF10B981)
                        "video" -> Color(0xFFA855F7); "audio" -> Color(0xFF0EA5E9); "archive" -> Color(0xFFF59E0B)
                        else -> MaterialTheme.colorScheme.primary
                    }
                    val badgeLetter = when (kind) {
                        "pdf" -> "PDF"; "word" -> "DOC"; "image" -> "IMG"
                        "video" -> "VID"; "audio" -> "AUD"; "archive" -> "ZIP"
                        else -> "FILE"
                    }
                    val sizeLabel = when {
                        bytes >= 1024 * 1024 -> String.format("%.1f MB", bytes / 1024.0 / 1024.0)
                        bytes >= 1024 -> String.format("%.1f KB", bytes / 1024.0)
                        else -> "$bytes B"
                    }
                    val retention = when {
                        expired -> HeikaLocale.t("文件已过期并已自动清理") + (message.mediaExpiredAt?.let { " · ${it.take(10)}" } ?: "")
                        localKept != null -> HeikaLocale.t("$label · $sizeLabel · 本机已保留")
                        else -> "$label · $sizeLabel · " + (chatRetentionBadge(message.mediaExpiresAt) ?: HeikaLocale.t("到期自动清理"))
                    }
                    Column(bubbleModifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(Modifier.size(34.dp).clip(RoundedCornerShape(9.dp)).background(badgeColor.copy(alpha = .14f)), contentAlignment = Alignment.Center) {
                                Text(badgeLetter, color = if (expired) badgeColor.copy(alpha = .55f) else badgeColor, fontSize = 9.sp, fontWeight = FontWeight.Bold)
                            }
                            Column(Modifier.weight(1f)) {
                                Text(name, color = if (expired) MaterialTheme.colorScheme.onSurface.copy(alpha = .55f) else MaterialTheme.colorScheme.onSurface, fontSize = (13f * scale).sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(retention, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, maxLines = 2)
                            }
                        }
                        if (!expired) {
                            Text(
                                if (localKept != null) HeikaLocale.t("打开本地文件") else HeikaLocale.t("下载文件"),
                                color = MaterialTheme.colorScheme.primary,
                                fontSize = 11.sp,
                                modifier = Modifier.clickable(enabled = path.isNotBlank()) { onDownloadFile?.invoke(path, name, message.id) },
                            )
                        }
                    }
                } else if (message.messageType in setOf("work", "collection", "video", "file", "ai_resource", "profile", "profile_share", "collection_share")) {
                    val title = message.metadata?.optString("title")?.takeIf(String::isNotBlank) ?: message.body
                    val label = when (message.messageType) {
                        "work" -> HeikaLocale.t("黑卡作品"); "collection" -> HeikaLocale.t("作品合集"); "ai_resource" -> HeikaLocale.t("AI 资源")
                        "profile", "profile_share" -> HeikaLocale.t("用户名片"); "image" -> HeikaLocale.t("图片"); "video" -> HeikaLocale.t("视频"); "file" -> HeikaLocale.t("文件")
                        else -> HeikaLocale.t("分享内容")
                    }
                    val link = message.metadata?.optString("id")?.takeIf(String::isNotBlank)
                        ?: message.metadata?.optString("url")?.takeIf(String::isNotBlank)
                    Column(bubbleModifier, verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                            Icon(if (message.messageType == "collection") HeikaIcons.Album else HeikaIcons.Bag, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
                            Text(title, color = MaterialTheme.colorScheme.onSurface, fontSize = (13f * scale).sp, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                        Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                        if (!link.isNullOrBlank()) {
                            Text(HeikaLocale.t("查看$label ›"), color = MaterialTheme.colorScheme.primary, fontSize = 11.sp, modifier = Modifier.clickable { onOpenContent(link) })
                        }
                    }
                } else if (message.messageType == "app_transfer" || message.metadata?.optJSONObject("app_transfer") != null) {
                    val tr = message.metadata?.optJSONObject("app_transfer") ?: JSONObject()
                    val appName = tr.optString("appName").ifBlank { tr.optString("title").ifBlank { "应用所有权转让" } }
                    val statusText = tr.optString("status").ifBlank { "待处理" }
                    Column(bubbleModifier, verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                            Icon(HeikaIcons.Blocks, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
                            Text(appName, color = MaterialTheme.colorScheme.onSurface, fontSize = (13.5f * scale).sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                        Text(HeikaLocale.t("应用转让 · $statusText"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                        Text(HeikaLocale.t("前往工作台处理 ›"), color = MaterialTheme.colorScheme.primary, fontSize = 11.5.sp, fontWeight = FontWeight.Medium, modifier = Modifier.clickable { onOpenContent("/apps/developer") })
                    }
                } else {
                    val context = LocalContext.current
                    val markdownParsed = remember(message.body) { parseMarkdownChatLinks(message.body) }
                    val displayBody = markdownParsed.first
                    val links = remember(message.body) { extractMessageLinks(message.body) }
                    val linkTint = if (customPalette != null) customPalette.accent else Color(0xFF3898FF)
                    val openChatUrl: (String) -> Unit = { url ->
                        openChatLink(
                            context = context,
                            url = url,
                            linkProtection = linkProtection,
                            onOpenContent = onOpenContent,
                            onOpenExternalLink = onOpenExternalLink,
                        )
                    }
                    val wholeLink = links.size == 1 && displayBody.trim() == displayBody.substring(links[0].start, links[0].end).trim()
                    if (wholeLink) {
                        val link = links[0]
                        Column(bubbleModifier, verticalArrangement = Arrangement.spacedBy(7.dp)) {
                            WeChatChatLinkCard(
                                url = link.url,
                                label = displayBody.substring(link.start, link.end),
                                titleColor = bodyTint,
                                mutedColor = metaTint,
                                onClick = { openChatUrl(link.url) },
                            )
                            if (message.reactions.isNotEmpty()) {
                                TelegramReactionsRow(
                                    reactions = message.reactions,
                                    accentColor = linkTint,
                                    textColor = bodyTint,
                                    onReaction = onReaction,
                                )
                            }
                        }
                    } else {
                        val previewLink = remember(links) { links.distinctBy { it.url }.firstOrNull() }
                        val annotated = remember(displayBody, links, bodyTint, linkTint) {
                            buildAnnotatedString {
                                append(displayBody)
                                links.forEach { span ->
                                    addLink(
                                        LinkAnnotation.Clickable(
                                            tag = span.url,
                                            styles = TextLinkStyles(
                                                style = SpanStyle(
                                                    color = linkTint,
                                                    textDecoration = TextDecoration.Underline,
                                                ),
                                            ),
                                            linkInteractionListener = { openChatUrl(span.url) },
                                        ),
                                        span.start,
                                        span.end,
                                    )
                                }
                            }
                        }
                        Column(
                            modifier = Modifier.widthIn(max = bubbleMaxWidth),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Column(bubbleModifier, verticalArrangement = Arrangement.spacedBy(7.dp)) {
                                Text(annotated, color = bodyTint, fontSize = (15f * scale).sp, lineHeight = (21f * scale).sp)
                                if (message.reactions.isNotEmpty() && previewLink == null) {
                                    TelegramReactionsRow(
                                        reactions = message.reactions,
                                        accentColor = linkTint,
                                        textColor = bodyTint,
                                        onReaction = onReaction,
                                    )
                                }
                            }
                            if (previewLink != null) {
                                val rawPreviewLabel = displayBody.substring(previewLink.start, previewLink.end)
                                val cardShape = RoundedCornerShape(12.dp)
                                Box(
                                    modifier = Modifier
                                        .clip(cardShape)
                                        .background(background)
                                        .then(
                                            if (bubbleBorderColor != null) Modifier.border(0.6.dp, bubbleBorderColor, cardShape)
                                            else Modifier.border(0.6.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.24f), cardShape),
                                        )
                                        .padding(horizontal = 10.dp, vertical = 8.dp),
                                ) {
                                    WeChatChatLinkCard(
                                        url = previewLink.url,
                                        label = rawPreviewLabel,
                                        titleColor = bodyTint,
                                        mutedColor = metaTint,
                                        compact = true,
                                        onClick = { openChatUrl(previewLink.url) },
                                    )
                                }
                                if (message.reactions.isNotEmpty()) {
                                    TelegramReactionsRow(
                                        reactions = message.reactions,
                                        accentColor = linkTint,
                                        textColor = bodyTint,
                                        onReaction = onReaction,
                                    )
                                }
                            }
                        }
                    }
                }
                // 风险提醒只提示、不拦截：L1 同事件只出现一次，L2/L3 始终展示并给处置入口。
                if (!message.recalled) {
                    val level = if (message.riskLevel > 0) message.riskLevel else if (message.safetyFlag != null) 1 else 0
                    if (level > 0 && (level > 1 || isFirstRiskEvent)) {
                        RiskNotice(
                            level = level,
                            categories = message.riskCategories,
                            eventKey = message.riskEventId,
                            onReport = onReportRisk,
                            onBlock = if (!mine) onBlockPeer else null,
                        )
                    }
                }
                if (message.reactions.isNotEmpty() && message.messageType != "text") {
                    TelegramReactionsRow(
                        reactions = message.reactions,
                        accentColor = if (customPalette != null) customPalette.accent else Color(0xFF3898FF),
                        textColor = bodyTint,
                        onReaction = onReaction,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }
            }
            if (mine) HeikaAvatar(myAvatar, HeikaLocale.t("我"), 32.dp, modifier = Modifier.padding(top = 17.dp, start = 7.dp))
        }
    }
}

@Composable
private fun ConversationRow(item: NativeConversation, onClick: () -> Unit, onLongClick: () -> Unit) {
    val unread = item.unread > 0
    val showDot = item.manualUnread && !unread
    val cardShape = RoundedCornerShape(14.dp)
    Column(Modifier.fillMaxWidth()) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 70.dp)
            .clip(cardShape)
            .background(if (item.pinned) MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.22f) else Color.Transparent)
            .pointerInput(item.id) {
                var dragX = 0f
                detectHorizontalDragGestures(
                    onDragEnd = {
                        if (dragX < -64f) onLongClick()
                        dragX = 0f
                    },
                    onDragCancel = { dragX = 0f },
                    onHorizontalDrag = { _, dragAmount ->
                        if (dragAmount < 0f) dragX += dragAmount
                    },
                )
            }
            .combinedClickable(onClick = onClick, onLongClick = onLongClick)
            .padding(horizontal = 12.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        PeerAvatar(item.peer)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                if (item.pinned) Icon(HeikaIcons.SaveFilled, HeikaLocale.t("已置顶"), Modifier.size(12.dp), tint = MaterialTheme.colorScheme.primary)
                Text(
                    item.peer.name,
                    Modifier.weight(1f, fill = false),
                    color = MaterialTheme.colorScheme.onBackground,
                    fontSize = 14.5.sp,
                    fontWeight = if (unread || showDot || item.pinned) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                BadgeMarks(item.peer.badges)
                if (item.muted) Icon(HeikaIcons.VolumeOff, HeikaLocale.t("免打扰"), Modifier.size(12.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Text(
                item.latest.ifBlank { HeikaLocale.t("开启一段新的交流") },
                color = if (unread) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                lineHeight = 16.sp,
            )
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(messageDate(item.createdAt), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .85f), fontSize = 10.sp, maxLines = 1)
            if (unread) Text(
                item.unread.coerceAtMost(99).toString(),
                Modifier.clip(RoundedCornerShape(999.dp)).background(MaterialTheme.colorScheme.primary).padding(horizontal = 6.5.dp, vertical = 2.dp),
                color = MaterialTheme.colorScheme.onPrimary,
                fontSize = 9.5.sp,
                fontWeight = FontWeight.SemiBold,
                lineHeight = 11.sp,
            )
            else if (showDot) Box(Modifier.size(7.5.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary))
        }
    }
    val dark = LocalHeikaDark.current
    HorizontalDivider(
        modifier = Modifier.padding(start = 68.dp, end = 10.dp),
        thickness = 0.6.dp,
        color = if (dark) Color.White.copy(alpha = 0.13f) else Color.Black.copy(alpha = 0.10f),
    )
    }
}

/**
 * 「系统通知」固定入口行：官方公告并入消息列表，未读数与铃铛红点同源。
 * 点击进入通知中心（[onClick]）。
 */
@Composable
private fun SystemNotificationRow(
    unread: Int,
    latestTitle: String?,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val cardShape = RoundedCornerShape(14.dp)
    Column(Modifier.fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 70.dp)
                .clip(cardShape)
                .clickable(onClick = onClick)
                .padding(horizontal = 12.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                Modifier.size(44.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceVariant),
                contentAlignment = Alignment.Center,
            ) {
                Icon(HeikaIcons.Notifications, HeikaLocale.t("系统通知"), tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    HeikaLocale.t("系统通知"),
                    color = MaterialTheme.colorScheme.onBackground,
                    fontSize = 14.5.sp,
                    fontWeight = if (unread > 0) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1,
                )
                Text(
                    latestTitle?.takeIf { it.isNotBlank() } ?: HeikaLocale.t("官方公告与系统提醒"),
                    color = if (unread > 0) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    lineHeight = 16.sp,
                )
            }
            if (unread > 0) Text(
                unread.coerceAtMost(99).toString(),
                Modifier.clip(RoundedCornerShape(999.dp)).background(MaterialTheme.colorScheme.primary).padding(horizontal = 6.5.dp, vertical = 2.dp),
                color = MaterialTheme.colorScheme.onPrimary,
                fontSize = 9.5.sp,
                fontWeight = FontWeight.SemiBold,
                lineHeight = 11.sp,
            )
        }
        HorizontalDivider(
            modifier = Modifier.padding(start = 68.dp, end = 10.dp),
            thickness = 0.6.dp,
            color = if (dark) Color.White.copy(alpha = 0.13f) else Color.Black.copy(alpha = 0.10f),
        )
    }
}

internal fun messageDate(value: String): String = runCatching {
    java.time.Instant.parse(value).atZone(java.time.ZoneId.systemDefault()).format(java.time.format.DateTimeFormatter.ofPattern("M/d"))
}.getOrElse { value.take(10) }

private fun messageTime(value: String): String = runCatching {
    java.time.Instant.parse(value).atZone(java.time.ZoneId.systemDefault()).format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))
}.getOrElse { value.takeLast(8).take(5) }

private fun messageDay(value: String): String = value.take(10).split('-').takeIf { it.size == 3 }
    ?.let { "${it[0]}年${it[1]}月${it[2]}日" } ?: value.take(10)

@Composable
private fun PeerRow(peer: NativePeer, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 6.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PeerAvatar(peer)
        Column {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(peer.name, maxLines = 1, overflow = TextOverflow.Ellipsis, color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                BadgeMarks(peer.badges)
            }
            if (peer.bio.isNotBlank()) Text(peer.bio, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, maxLines = 1)
        }
    }
}

@Composable
private fun BadgeMarks(badges: List<com.heika.nativeapp.feature.profile.NativeBadge>) {
    if (badges.isEmpty()) return
    Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        badges.take(3).forEach { badge ->
            val badgeTint = runCatching { Color(android.graphics.Color.parseColor(badge.color)) }.getOrDefault(MaterialTheme.colorScheme.primary)
            Icon(HeikaIcons.Shield, contentDescription = HeikaLocale.t("${badge.label}认证"), tint = badgeTint, modifier = Modifier.size(13.dp))
        }
        if (badges.size > 3) Text("+${badges.size - 3}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
    }
}

@Composable
private fun PeerAvatar(peer: NativePeer) {
    HeikaAvatar(peer.avatar, peer.name, 48.dp)
}

/** 读取 content:// 文件：带真实大小上限，避免把超大文件读进内存。 */
/** 聊天图片统一压缩为 ≤4MB 的 JPEG：相册与全分辨率拍照都走这里，避免大图被静默丢弃。 */
private fun prepareChatImage(context: Context, uri: Uri): Triple<String, String, ByteArray> {
    val resolver = context.contentResolver
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    require(bounds.outWidth > 0 && bounds.outHeight > 0) { "无法解码所选图片" }
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 2200) sample *= 2
    val bitmap = resolver.openInputStream(uri)?.use {
        BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
    } ?: error(HeikaLocale.t("图片解码失败"))
    var result = ByteArray(0)
    try {
        for (quality in listOf(90, 84, 78, 72, 64, 56, 48)) {
            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.JPEG, quality, out)
            result = out.toByteArray()
            if (result.size <= 4 * 1024 * 1024) break
        }
    } finally {
        bitmap.recycle()
    }
    require(result.size <= 4 * 1024 * 1024) { "图片压缩后仍超过 4 MB，请选择较小的图片" }
    return Triple("chat-${System.currentTimeMillis()}.jpg", "image/jpeg", result)
}

private data class PendingCellularUpload(
    val uri: Uri,
    val mime: String,
    val name: String,
    val size: Long,
)

private fun queryPickedFileMeta(context: Context, uri: Uri): PendingCellularUpload {
    val resolver = context.contentResolver
    var name = HeikaLocale.t("文件")
    var size = -1L
    runCatching {
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (nameIndex >= 0 && !cursor.isNull(nameIndex)) {
                    name = cursor.getString(nameIndex)?.takeIf { it.isNotBlank() } ?: name
                }
                val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) {
                    size = cursor.getLong(sizeIndex)
                }
            }
        }
    }
    if (size <= 0L) {
        size = runCatching {
            resolver.openAssetFileDescriptor(uri, "r")?.use { it.length } ?: -1L
        }.getOrDefault(-1L)
    }
    val mime = resolver.getType(uri) ?: "application/octet-stream"
    return PendingCellularUpload(uri = uri, mime = mime, name = name, size = size)
}

private fun isCellularActiveNetwork(context: Context): Boolean {
    val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
    val network = cm.activeNetwork ?: return false
    val caps = cm.getNetworkCapabilities(network) ?: return false
    return caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) &&
        !caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ComposerToolsPanel(
    state: MessagesState,
    onClose: () -> Unit,
    onBack: () -> Unit,
    onPickImage: () -> Unit,
    onCamera: () -> Unit,
    onPickFile: () -> Unit,
    onOpenPicker: (String) -> Unit,
    onToggle: (ChatPickerItem) -> Unit,
    onSend: (String) -> Unit,
    onLoadMore: () -> Unit,
    onSearch: (String) -> Unit,
    onRetry: () -> Unit,
    onClearSelection: () -> Unit,
    hazeState: HazeState? = null,
    glassColor: Color = com.heika.nativeapp.ui.HeikaAppleGlass.DarkSurface,
    dark: Boolean = false,
) {
    var note by remember(state.pickerCategory) { mutableStateOf("") }
    var query by remember(state.pickerCategory) { mutableStateOf(state.pickerQuery) }
    LaunchedEffect(query, state.pickerCategory) {
        if (state.pickerCategory != null && query != state.pickerQuery) {
            delay(320)
            onSearch(query)
        }
    }
    val tools = listOf(
        Triple(HeikaLocale.t("相册"), HeikaIcons.Image, onPickImage),
        Triple(HeikaLocale.t("拍摄"), HeikaIcons.Camera, onCamera),
        Triple(HeikaLocale.t("文件"), HeikaIcons.Content, onPickFile),
        Triple(HeikaLocale.t("作品"), HeikaIcons.Bag, { onOpenPicker("works") }),
        Triple(HeikaLocale.t("收藏"), HeikaIcons.SaveOutline, { onOpenPicker("bookmarks") }),
        Triple(HeikaLocale.t("点赞"), HeikaIcons.LikeOutline, { onOpenPicker("likes") }),
        Triple(HeikaLocale.t("合集"), HeikaIcons.List, { onOpenPicker("series") }),
        Triple(HeikaLocale.t("AI 资源"), HeikaIcons.Sparkles, { onOpenPicker("ai") }),
        Triple(HeikaLocale.t("应用"), HeikaIcons.Blocks, { onOpenPicker("apps") }),
    )
    // 与输入栏同材质的悬浮液态玻璃面板，九宫格 3×3 等分，消除 4+4+1 的孤行。
    HeikaLiquidGlassBox(
        hazeState = hazeState,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
        tier = LiquidGlassTier.Navigation,
        shape = RoundedCornerShape(24.dp),
        contentPadding = PaddingValues(0.dp),
        glassColor = glassColor,
        tintAlpha = if (dark) 0.82f else 0.90f,
        blurRadius = 26.dp,
        refractionHeight = 8.dp,
        refractionAmount = 10.dp,
        dispersionAmount = 1.4.dp,
        shadowElevation = 8.dp,
    ) {
        BoxWithConstraints(Modifier.fillMaxWidth()) {
        val listMaxHeight = if (maxHeight.value.isFinite()) (maxHeight - 232.dp).coerceIn(88.dp, 320.dp) else 210.dp
        Column(Modifier.fillMaxWidth().heightIn(max = if (state.pickerCategory != null) 580.dp else 430.dp).padding(horizontal = 10.dp, vertical = 8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (state.pickerCategory != null) {
                    IconButton(onClick = onBack, modifier = Modifier.size(34.dp)) { Icon(HeikaIcons.Back, HeikaLocale.t("返回更多发送方式"), Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurface) }
                    Text(HeikaLocale.t("选择要分享的内容"), Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurface, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                } else {
                    Text(HeikaLocale.t("发送更多内容"), Modifier.weight(1f).padding(start = 4.dp), color = MaterialTheme.colorScheme.onSurface, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                }
                IconButton(onClick = onClose, modifier = Modifier.size(34.dp)) { Icon(HeikaIcons.Close, HeikaLocale.t("收起"), Modifier.size(17.dp), tint = MaterialTheme.colorScheme.onSurface) }
            }
            HorizontalDivider(
                modifier = Modifier.padding(top = 4.dp, bottom = 6.dp),
                thickness = 0.7.dp,
                color = MaterialTheme.colorScheme.outline.copy(alpha = 0.22f),
            )
            if (state.pickerCategory == null) {
                Column(Modifier.fillMaxWidth()) {
                    for (row in tools.chunked(3)) {
                        Row(Modifier.fillMaxWidth()) {
                            row.forEach { (label, icon, action) ->
                                Column(
                                    Modifier.weight(1f).clip(RoundedCornerShape(16.dp)).clickable { action() }.padding(vertical = 8.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                ) {
                                    Box(
                                        Modifier.size(46.dp).clip(RoundedCornerShape(15.dp))
                                            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = if (dark) 0.62f else 0.85f))
                                            .border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = if (dark) 0.42f else 0.32f), RoundedCornerShape(15.dp)),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(icon, null, Modifier.size(21.dp), tint = MaterialTheme.colorScheme.onSurface)
                                    }
                                    Text(label, Modifier.padding(top = 6.dp), fontSize = 11.5.sp, fontWeight = FontWeight.Medium, color = MaterialTheme.colorScheme.onSurface.copy(alpha = if (dark) 0.88f else 0.86f))
                                }
                            }
                            // 行不足 3 个时用空位补齐，保持网格列宽一致。
                            repeat(3 - row.size) { androidx.compose.foundation.layout.Spacer(Modifier.weight(1f)) }
                        }
                    }
                    Text(
                        HeikaLocale.t("支持图片、文档与常用文件 · 保留 7 / 16 / 30 天（免费 / Plus / Pro）\n单文件上限 100 / 200 / 300 MB，到期自动清理。"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .90f),
                        fontSize = 10.5.sp,
                        lineHeight = 15.sp,
                        modifier = Modifier.padding(top = 4.dp, bottom = 2.dp, start = 4.dp, end = 4.dp),
                    )
                }
            } else {
                val categories = listOf("works" to HeikaLocale.t("我的作品"), "bookmarks" to HeikaLocale.t("收藏"), "likes" to HeikaLocale.t("点赞"), "history" to HeikaLocale.t("历史"), "series" to HeikaLocale.t("合集"), "ai" to HeikaLocale.t("AI 资源"), "apps" to HeikaLocale.t("应用"))
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    categories.forEach { (id, label) ->
                        Column(Modifier.clip(RoundedCornerShape(5.dp)).clickable { onOpenPicker(id) }.padding(horizontal = 2.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(label, color = if (state.pickerCategory == id) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, modifier = Modifier.padding(vertical = 8.dp))
                            Box(Modifier.width(20.dp).height(2.dp).background(if (state.pickerCategory == id) MaterialTheme.colorScheme.primary else Color.Transparent))
                        }
                    }
                }
                CompactPickerInput(value = query, onValueChange = { query = it.take(40) }, placeholder = HeikaLocale.t("搜索标题"), clearable = true, modifier = Modifier.fillMaxWidth().padding(top = 4.dp))
                if (state.pickerError != null) Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(state.pickerError, Modifier.weight(1f), color = MaterialTheme.colorScheme.error, fontSize = 11.sp)
                    TextButton(onClick = onRetry) { Text(HeikaLocale.t("重试"), fontSize = 11.sp) }
                }
                LazyColumn(Modifier.fillMaxWidth().weight(1f, fill = false).heightIn(max = listMaxHeight)) {
                    items(state.pickerItems, key = { it.key }, contentType = { "picker-item" }) { item ->
                        val checked = item.key in state.pickerSelected
                        val result = state.pickerResults[item.key]
                        Row(
                            Modifier.fillMaxWidth().clickable { onToggle(item) }.padding(vertical = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Box(Modifier.size(52.dp).clip(RoundedCornerShape(8.dp)).background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .55f)), contentAlignment = Alignment.Center) {
                                if (!item.cover.isNullOrBlank()) AsyncImage(model = item.cover, contentDescription = null, modifier = Modifier.fillMaxSize(), contentScale = androidx.compose.ui.layout.ContentScale.Crop)
                                else Text(item.title.take(1), fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Column(Modifier.weight(1f)) {
                                Text(item.title, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                Text(
                                    when {
                                        result == null -> item.subtitle ?: if (item.type == "series") "合集" else if (item.type == "ai_resource") "AI 资源" else "作品"
                                        result.isEmpty() -> HeikaLocale.t("已发送")
                                        else -> result
                                    },
                                    color = if (result != null && result.isNotEmpty()) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Box(Modifier.size(44.dp).clip(CircleShape).clickable { onToggle(item) }, contentAlignment = Alignment.Center) {
                                Box(Modifier.size(22.dp).border(1.dp, if (checked) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline, CircleShape).background(if (checked) MaterialTheme.colorScheme.primary else Color.Transparent, CircleShape), contentAlignment = Alignment.Center) {
                                    if (checked) Icon(HeikaIcons.Check, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.onPrimary)
                                }
                            }
                        }
                    }
                    if (!state.pickerLoading && state.pickerItems.isEmpty() && state.pickerError == null) item { Text(HeikaLocale.t("没有找到可分享的内容"), Modifier.fillMaxWidth().padding(vertical = 24.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, textAlign = TextAlign.Center) }
                    if (state.pickerLoading && state.pickerItems.isEmpty()) item { CircularProgressIndicator(Modifier.padding(20.dp).size(20.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.primary) }
                    if (state.pickerHasMore) item {
                        TextButton(onClick = onLoadMore, modifier = Modifier.fillMaxWidth()) { Text(if (state.pickerLoading) HeikaLocale.t("加载中…") else HeikaLocale.t("加载更多"), fontSize = 11.sp) }
                    }
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    CompactPickerInput(value = note, onValueChange = { note = it.take(200) }, placeholder = HeikaLocale.t("添加留言（可选）"), modifier = Modifier.weight(1f))
                    Text(HeikaLocale.t("${state.pickerSelected.size} 项"), fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    TextButton(onClick = onClearSelection, enabled = state.pickerSelected.isNotEmpty()) { Text(HeikaLocale.t("清空"), fontSize = 11.sp) }
                    Button(onClick = { onSend(note) }, enabled = state.pickerSelected.isNotEmpty() && !state.uploading) {
                        Text(if (state.uploading) HeikaLocale.t("发送中") else HeikaLocale.t("发送"), fontSize = 12.sp)
                    }
                }
                Text(HeikaLocale.t("接收方看不到资源来自你的哪个私人列表。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.padding(top = 3.dp))
            }
        }
        }
    }
}

@Composable
private fun CompactPickerInput(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    clearable: Boolean = false,
) {
    Row(
        modifier.height(42.dp).clip(RoundedCornerShape(9.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .48f))
            .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = .55f), RoundedCornerShape(9.dp))
            .padding(start = 10.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
            if (value.isEmpty()) Text(placeholder, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            BasicTextField(
                value = value,
                onValueChange = onValueChange,
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
            )
        }
        if (clearable && value.isNotEmpty()) IconButton(onClick = { onValueChange("") }, modifier = Modifier.size(34.dp)) {
            Icon(HeikaIcons.Close, HeikaLocale.t("清空搜索"), Modifier.size(14.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}


@Composable
private fun ConversationQuickActionChip(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    active: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(13.dp))
            .background(if (active) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f))
            .border(
                0.7.dp,
                if (active) MaterialTheme.colorScheme.primary.copy(alpha = 0.45f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.25f),
                RoundedCornerShape(13.dp),
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(
            icon,
            contentDescription = null,
            tint = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(16.dp),
        )
        Text(
            label,
            color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

internal data class ChatLinkSpan(val url: String, val start: Int, val end: Int)

private data class DmCommentShareContext(
    val commentId: String?,
    val commentAuthor: String?,
    val commentSnippet: String?,
    val thumbUrl: String?,
    val targetUrl: String,
)

private fun JSONObject.cleanShareStr(vararg keys: String): String? {
    for (key in keys) {
        if (!has(key) || isNull(key)) continue
        val v = optString(key).trim()
        if (v.isNotEmpty() && !v.equals("null", ignoreCase = true)) return v
    }
    return null
}

private fun resolveCommentShareContext(share: JSONObject): DmCommentShareContext? {
    val snapshot = share.optJSONObject("snapshot") ?: JSONObject()
    val commentId = share.cleanShareStr("commentId", "comment_id")
        ?: snapshot.cleanShareStr("commentId", "comment_id")
    val commentSnippet = share.cleanShareStr("commentSnippet", "comment_snippet", "commentBody", "comment_body")
        ?: snapshot.cleanShareStr("commentSnippet", "comment_snippet", "commentBody", "comment_body")
    if (commentId == null && commentSnippet == null) return null
    val commentAuthor = share.cleanShareStr("commentAuthor", "comment_author")
        ?: snapshot.cleanShareStr("commentAuthor", "comment_author")
        ?: snapshot.cleanShareStr("author")
    val thumbUrl = snapshot.cleanShareStr("cover", "thumb", "thumbnail")
        ?: share.cleanShareStr("cover", "thumb", "thumbnail")
    val rawUrl = share.cleanShareStr("url").orEmpty()
    val resourceId = share.cleanShareStr("resourceId", "resource_id", "videoId", "video_id").orEmpty()
    val startFromUrl = runCatching { Uri.parse(rawUrl).getQueryParameter("start") }.getOrNull()
        ?.takeIf(String::isNotBlank)
    val start = share.cleanShareStr("videoId", "video_id", "start") ?: startFromUrl ?: resourceId
    val targetUrl = when {
        rawUrl.contains("/videos", ignoreCase = true) && rawUrl.contains("start=") -> {
            if (!commentId.isNullOrBlank() && !rawUrl.contains("comment=")) {
                "$rawUrl&comment=${Uri.encode(commentId)}"
            } else rawUrl
        }
        start.isNotBlank() && !commentId.isNullOrBlank() ->
            "/videos?start=${Uri.encode(start)}&comment=${Uri.encode(commentId)}"
        start.isNotBlank() ->
            "/videos?start=${Uri.encode(start)}"
        rawUrl.isNotBlank() -> rawUrl
        else -> resourceId
    }
    if (targetUrl.isBlank()) return null
    return DmCommentShareContext(
        commentId = commentId,
        commentAuthor = commentAuthor,
        commentSnippet = commentSnippet,
        thumbUrl = thumbUrl,
        targetUrl = targetUrl,
    )
}

@Composable
private fun DmCommentContextCard(
    context: DmCommentShareContext,
    customPalette: com.heika.nativeapp.ui.HeikaReadingPalette?,
    fallbackBg: Color,
    fallbackBorder: Color?,
    titleColor: Color,
    mutedColor: Color,
    onClick: () -> Unit,
) {
    val isDark = LocalHeikaDark.current
    val accent = customPalette?.accent ?: if (isDark) Color(0xFFD8BB70) else Color(0xFF9A7B2F)
    val bg = customPalette?.panel?.copy(alpha = 0.92f) ?: fallbackBg
    val border = fallbackBorder ?: MaterialTheme.colorScheme.outline.copy(alpha = 0.28f)
    val shape = RoundedCornerShape(11.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .widthIn(min = 200.dp, max = 300.dp)
            .clip(shape)
            .background(bg)
            .border(0.6.dp, border, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Box(
            modifier = Modifier
                .width(2.5.dp)
                .height(34.dp)
                .clip(CircleShape)
                .background(accent),
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    context.commentAuthor?.ifBlank { HeikaLocale.t("评论") } ?: HeikaLocale.t("引用评论"),
                    color = accent,
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Text(HeikaLocale.t("· 定位评论"), color = mutedColor, fontSize = 9.5.sp, maxLines = 1)
            }
            Text(
                context.commentSnippet ?: HeikaLocale.t("点击查看该条视频评论上下文"),
                color = titleColor.copy(alpha = 0.92f),
                fontSize = 12.sp,
                lineHeight = 16.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        if (!context.thumbUrl.isNullOrBlank()) {
            Box(
                modifier = Modifier
                    .size(width = 38.dp, height = 48.dp)
                    .clip(RoundedCornerShape(7.dp))
                    .background(Color.Black.copy(alpha = 0.2f)),
                contentAlignment = Alignment.Center,
            ) {
                AsyncImage(
                    model = context.thumbUrl,
                    contentDescription = HeikaLocale.t("视频缩略图"),
                    imageLoader = LocalHeikaImageLoader.current,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
                Box(
                    modifier = Modifier
                        .size(18.dp)
                        .clip(CircleShape)
                        .background(Color.Black.copy(alpha = 0.56f)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.Play, contentDescription = null, tint = Color.White, modifier = Modifier.size(10.dp))
                }
            }
        }
    }
}

private const val KNOWN_TLDS =
    "com|cn|net|org|io|app|cloud|dev|ai|me|co|cc|tv|gg|xyz|top|info|biz|pro|site|club|tech|studio|design|shop|store|vip|ink|life|fun|live|blog|wiki|edu|gov"

private val REDEMPTION_CODE_REGEX = Regex(
    "^[A-Z]{2,6}(?:-[A-Z0-9]{2,8}){2,}$",
    RegexOption.IGNORE_CASE,
)

private val VERSION_ONLY_REGEX = Regex(
    "^v?\\d+(?:\\.\\d+)+$",
    RegexOption.IGNORE_CASE,
)

private val FILE_EXTENSION_ONLY_REGEX = Regex(
    "\\.(?:png|jpe?g|webp|gif|svg|bmp|ico|pdf|docx?|xlsx?|pptx?|zip|rar|7z|tar|gz|mp3|mp4|mov|wav|flac|m4a|apk|ipa|json|xml|csv|txt|md|kt|java|ts|tsx|js|jsx|py|go|rs|exe|dmg|pkg|bin|iso|log)(?:[?#].*)?$",
    RegexOption.IGNORE_CASE,
)

private val CHAT_URL_REGEX = Regex(
    "(?:https?://[^\\s<>\\]\"'\\u4e00-\\u9fa5]+" +
        "|(?<![\\w/:-])/(?:p|posts|apps|ai|series)(?:/[^\\s<>\\]\"'\\u4e00-\\u9fa5]*|\\?[^\\s<>\\]\"'\\u4e00-\\u9fa5]*)" +
        "|(?<![\\w/:-])/videos(?:/[^\\s<>\\]\"'\\u4e00-\\u9fa5]*|\\?[^\\s<>\\]\"'\\u4e00-\\u9fa5]*|(?=[\\s,.;!?。，、）)】》]|$))" +
        "|(?<![\\w/:-])/\\?(?:post|aiPost|series)=[^\\s<>\\]\"'\\u4e00-\\u9fa5]+" +
        "|(?<![@.\\w/:-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:$KNOWN_TLDS)" +
        "(?![a-z0-9_-]|\\.[a-z0-9])(?:/[^\\s<>\\]\"'\\u4e00-\\u9fa5]*)?)",
    RegexOption.IGNORE_CASE,
)

private fun normalizeChatUrl(raw: String): String = when {
    raw.startsWith("http://", ignoreCase = true) -> raw
    raw.startsWith("https://", ignoreCase = true) -> raw
    raw.startsWith("/") -> raw
    else -> "https://$raw"
}

internal fun extractChatLinks(text: String): List<ChatLinkSpan> {
    if (text.isBlank()) return emptyList()
    return CHAT_URL_REGEX.findAll(text).mapNotNull { match ->
        var raw = match.value
        var end = match.range.last + 1
        while (raw.isNotEmpty() && raw.last() in charArrayOf('.', ',', ')', ']', '>', ';', '!', '?', '。', '，', '）', '】', '》')) {
            raw = raw.dropLast(1)
            end -= 1
        }
        val normalized = normalizeChatUrl(raw)
        val pathPart = runCatching { Uri.parse(normalized).path.orEmpty() }.getOrDefault("")
        val isBareDomain = !raw.startsWith("http", ignoreCase = true) && !raw.startsWith("/")
        when {
            raw.length < 4 -> null
            REDEMPTION_CODE_REGEX.matches(raw) -> null
            isBareDomain && FILE_EXTENSION_ONLY_REGEX.containsMatchIn(raw) && !raw.contains('/') -> null
            isBareDomain && VERSION_ONLY_REGEX.matches(raw) -> null
            pathPart.isBlank() && isBareDomain && raw.count { it == '.' } == 0 -> null
            else -> ChatLinkSpan(normalized, match.range.first, end)
        }
    }.toList()
}

internal fun extractMessageLinks(body: String): List<ChatLinkSpan> {
    if (body.isBlank()) return emptyList()
    val (displayBody, marked) = parseMarkdownChatLinks(body)
    val plain = extractChatLinks(displayBody).filter { span ->
        marked.none { span.start < it.end && span.end > it.start }
    }
    return (marked + plain).sortedBy { it.start }
}

internal fun openChatLink(
    context: Context,
    url: String,
    linkProtection: Boolean,
    onOpenContent: (String) -> Unit,
    onOpenExternalLink: (String) -> Unit,
) {
    if (isHeikaInternalLink(url)) {
        onOpenContent(url)
    } else {
        // 默认先在端内浏览器打开（未离开黑卡）；真正点「浏览器打开」时才弹出站外风险提示。
        if (!com.heika.nativeapp.ui.InAppBrowserBus.open(url, requireExternalWarning = linkProtection)) {
            if (linkProtection) {
                onOpenExternalLink(url)
            } else {
                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
            }
        }
    }
}

internal fun isHeikaInternalLink(url: String): Boolean {
    if (url.startsWith("/")) return true
    val host = runCatching { Uri.parse(normalizeChatUrl(url)).host?.lowercase() }.getOrNull().orEmpty()
    return host == "heika.cloud" || host.endsWith(".heika.cloud")
}

/** 把 Markdown 链接 [文字](url) 归一成"文字 + 可点击区间"；纯链接时整条消息就是一张卡片。 */
internal fun parseMarkdownChatLinks(body: String): Pair<String, List<ChatLinkSpan>> {
    val regex = Regex("\\[([^\\]\\n]{1,80})]\\s*\\((https?://[^\\s)]+|/(?:p|posts|apps|ai|series|videos)(?:/|\\?)[^\\s)]*)\\)")
    val spans = mutableListOf<ChatLinkSpan>()
    val out = StringBuilder()
    var cursor = 0
    for (match in regex.findAll(body)) {
        out.append(body, cursor, match.range.first)
        val label = match.groupValues[1].trim()
        val start = out.length
        out.append(label)
        spans.add(ChatLinkSpan(match.groupValues[2], start, out.length))
        cursor = match.range.last + 1
    }
    out.append(body, cursor, body.length)
    return out.toString() to spans
}

internal fun classifyChatLink(url: String, label: String): Triple<String, String, Boolean> {
    val normalized = normalizeChatUrl(url)
    val uri = runCatching { Uri.parse(normalized) }.getOrNull()
    val isHeika = isHeikaInternalLink(normalized)
    val path = uri?.path.orEmpty()
    val hostLabel = uri?.host?.removePrefix("www.").orEmpty()
    val siteLabel = when {
        uri?.getQueryParameter("aiPost") != null || path.startsWith("/ai") -> HeikaLocale.t("黑卡 · AI 资源")
        uri?.getQueryParameter("series") != null || path.startsWith("/series") -> HeikaLocale.t("黑卡 · 连载合集")
        uri?.getQueryParameter("post") != null || path.startsWith("/posts") || path.startsWith("/p/") -> HeikaLocale.t("黑卡 · 精选作品")
        path.startsWith("/apps") -> HeikaLocale.t("黑卡 · 应用中心")
        path.startsWith("/videos") -> HeikaLocale.t("黑卡 · 视频")
        isHeika -> hostLabel.ifBlank { "黑卡 HEIKA" }
        else -> hostLabel.ifBlank { "网页链接" }
    }
    val looksLikeRawUrl = label.isBlank() ||
        label.startsWith("http", ignoreCase = true) ||
        label.equals(url.removePrefix("https://").removePrefix("http://"), ignoreCase = true) ||
        Regex("^[a-z0-9.-]+\\.[a-z]{2,}(?:/.*)?$", RegexOption.IGNORE_CASE).matches(label.trim())
    val headline = label.trim().takeIf { !looksLikeRawUrl }?.take(48) ?: when {
        path.startsWith("/apps/") -> HeikaLocale.t("应用 ${path.removePrefix("/apps/").substringBefore("/")}")
        uri?.getQueryParameter("series") != null -> HeikaLocale.t("查看连载合集")
        uri?.getQueryParameter("aiPost") != null -> HeikaLocale.t("查看 AI 资源")
        uri?.getQueryParameter("post") != null || path.startsWith("/p/") || path.startsWith("/posts/") -> HeikaLocale.t("查看精选作品")
        path.startsWith("/videos") -> HeikaLocale.t("打开站内视频")
        isHeika -> HeikaLocale.t("打开站内内容")
        else -> {
            val cleanPath = path.takeIf { it.isNotBlank() && it != "/" }?.take(28).orEmpty()
            (hostLabel + cleanPath).ifBlank { normalized.removePrefix("https://").removePrefix("http://") }.take(52)
        }
    }
    return Triple(siteLabel, headline, isHeika)
}

@Composable
internal fun WeChatChatLinkCard(
    url: String,
    label: String,
    titleColor: Color,
    mutedColor: Color,
    compact: Boolean = false,
    onClick: () -> Unit,
) {
    val (siteLabel, headline, isHeika) = remember(url, label) { classifyChatLink(url, label) }
    val isDark = LocalHeikaDark.current
    val thumbBg = if (isDark) Color.White.copy(alpha = 0.09f) else Color.Black.copy(alpha = 0.06f)
    val badgeBg = if (isHeika) {
        if (isDark) Color(0xFFD8BB70).copy(alpha = 0.16f) else Color(0xFF9A7B2F).copy(alpha = 0.12f)
    } else {
        thumbBg
    }
    val badgeFg = if (isHeika) {
        if (isDark) Color(0xFFD8BB70) else Color(0xFF8C6D23)
    } else mutedColor
    Row(
        modifier = Modifier
            .widthIn(min = if (compact) 196.dp else 220.dp, max = 300.dp)
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(if (compact) 3.dp else 4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(4.dp))
                        .background(badgeBg)
                        .padding(horizontal = 5.dp, vertical = 1.5.dp),
                ) {
                    Text(
                        if (isHeika) HeikaLocale.t("站内") else HeikaLocale.t("外链"),
                        color = badgeFg,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                    )
                }
                Text(
                    siteLabel,
                    color = mutedColor,
                    fontSize = 10.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
            }
            Text(
                headline,
                color = titleColor,
                fontSize = if (compact) 12.5.sp else 13.5.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = if (compact) 1 else 2,
                overflow = TextOverflow.Ellipsis,
                lineHeight = if (compact) 16.sp else 19.sp,
            )
        }
        Box(
            Modifier.size(if (compact) 34.dp else 44.dp).clip(RoundedCornerShape(if (compact) 8.dp else 10.dp)).background(thumbBg),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                if (isHeika) HeikaIcons.ArrowUpRight else HeikaIcons.OpenExternal,
                contentDescription = if (isHeika) HeikaLocale.t("打开站内链接") else HeikaLocale.t("打开外部链接"),
                tint = badgeFg.copy(alpha = 0.90f),
                modifier = Modifier.size(if (compact) 15.dp else 18.dp),
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TelegramReactionsRow(
    reactions: List<MessageReaction>,
    accentColor: Color,
    textColor: Color,
    onReaction: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val isDark = LocalHeikaDark.current
    FlowRow(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        reactions.forEach { reaction ->
            val bg = when {
                reaction.mine -> accentColor.copy(alpha = if (isDark) 0.24f else 0.16f)
                isDark -> Color.White.copy(alpha = 0.10f)
                else -> Color.Black.copy(alpha = 0.06f)
            }
            val borderColor = if (reaction.mine) accentColor.copy(alpha = 0.65f) else Color.Transparent
            Row(
                Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(bg)
                    .then(if (reaction.mine) Modifier.border(0.7.dp, borderColor, RoundedCornerShape(999.dp)) else Modifier)
                    .clickable { onReaction(reaction.emoji) }
                    .padding(horizontal = 8.dp, vertical = 3.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Text(reaction.emoji, fontSize = 12.sp)
                Text("${reaction.count}", color = if (reaction.mine) accentColor else textColor.copy(alpha = 0.85f), fontSize = 11.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}

@Composable
private fun MessageGlassActionRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    tint: Color,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
        Text(label, color = tint, fontSize = 14.sp, fontWeight = FontWeight.Medium)
    }
}

/** 剩余保留天数角标：只在 3 天内展示，文案与网页端保持一致。 */
private fun chatRetentionBadge(expiresAt: String?): String? {
    if (expiresAt.isNullOrBlank()) return null
    return runCatching {
        val target = java.time.Instant.parse(expiresAt)
        val millis = target.toEpochMilli() - System.currentTimeMillis()
        if (millis <= 0) return@runCatching "即将过期"
        val days = kotlin.math.ceil(millis / (24.0 * 3600 * 1000)).toInt()
        if (days > 3) return@runCatching null
        "还剩 $days 天后过期"
    }.getOrNull()
}
