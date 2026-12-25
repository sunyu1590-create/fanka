package com.heika.nativeapp.feature.notifications

import androidx.compose.foundation.layout.statusBarsPadding
import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.data.HeikaNotification
import com.heika.nativeapp.data.toWebUrl
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaPulsePage
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

private data class NotificationFilter(val key: String, val label: String)

private val NOTIFICATION_FILTERS = listOf(
    NotificationFilter("all", "全部"),
    NotificationFilter("social", "互动"),
    NotificationFilter("system", "官方公告"),
    NotificationFilter("moderation", "审核"),
    NotificationFilter("unread", "未读"),
)

private val SOCIAL_NOTIFICATION_TYPES = setOf(
    "comment", "reply", "mention", "like", "bookmark",
    "creator_post", "topic_post", "series_post", "app_linked", "topic_event",
    "pin_updated", "visibility_updated", "follow",
)
private val MODERATION_NOTIFICATION_TYPES = setOf(
    "moderation", "post_rejected", "appeal_result",
    "help_resolved", "help_expiring_24h", "help_expiring_2h", "help_expired",
    "bgm_takedown", "bgm_restored", "audio_copyright", "app_approved", "app_rejected", "app_flip",
)
private val GOLD = Color(0xFFD8BB70)

private fun HeikaNotification.matchesFilter(key: String): Boolean = when (key) {
    "social" -> type in SOCIAL_NOTIFICATION_TYPES
    "system" -> type == "system_announcement"
    "moderation" -> type in MODERATION_NOTIFICATION_TYPES
    "unread" -> readAt == null
    else -> true
}

private fun parseNotificationTime(raw: String): ZonedDateTime? {
    val zone = ZoneId.systemDefault()
    return runCatching { OffsetDateTime.parse(raw).atZoneSameInstant(zone) }.getOrNull()
        ?: runCatching { LocalDateTime.parse(raw).atZone(zone) }.getOrNull()
}

private fun notificationTimeLabel(raw: String): String {
    val time = parseNotificationTime(raw) ?: return raw.take(16).replace('T', ' ')
    val today = LocalDate.now()
    val date = time.toLocalDate()
    return when {
        date == today -> time.format(DateTimeFormatter.ofPattern("HH:mm"))
        date == today.minusDays(1) -> "昨天 " + time.format(DateTimeFormatter.ofPattern("HH:mm"))
        date.year == today.year -> time.format(DateTimeFormatter.ofPattern("M月d日"))
        else -> time.format(DateTimeFormatter.ofPattern("yyyy年M月d日"))
    }
}

private fun notificationDayLabel(raw: String): String {
    val time = parseNotificationTime(raw) ?: return "更早"
    val today = LocalDate.now()
    val date = time.toLocalDate()
    return when {
        date == today -> "今天"
        date == today.minusDays(1) -> "昨天"
        date.year == today.year -> date.format(DateTimeFormatter.ofPattern("M月d日"))
        else -> date.format(DateTimeFormatter.ofPattern("yyyy年M月d日"))
    }
}

private fun notificationActionLabel(item: HeikaNotification): String = when (item.type) {
    "system_announcement" -> "官方公告"
    "comment" -> "评论了你的作品"
    "reply" -> "回复了你的评论"
    "like" -> "赞了你的作品"
    "bookmark" -> "收藏了你的作品"
    "moderation" -> "内容审核结果"
    "post_rejected" -> "AI 质量审核"
    "appeal_result" -> "申诉处理结果"
    "help_resolved" -> "求助已解决"
    "help_expiring_24h", "help_expiring_2h" -> "求助到期提醒"
    "help_expired" -> "求助已归档"
    "app_linked" -> "应用已关联"
    "app_approved" -> "应用审核通过"
    "app_rejected" -> "应用审核未通过"
    "app_flip" -> "应用进入翻卡推荐"
    "bgm_takedown" -> "配乐已下架提醒"
    "bgm_restored" -> "配乐已恢复播放"
    "audio_copyright" -> "音频版权提醒"
    "topic_event" -> "话题共创活动动态"
    "follow" -> "关注了你"
    "pin_updated" -> "置顶状态已更新"
    "visibility_updated" -> "可见度设置已更新"
    "creator_post", "topic_post", "series_post" -> "发布了新内容"
    else -> item.title.ifBlank { "有一条新动态" }
}

private fun notificationExcerpt(item: HeikaNotification): String? {
    if (item.type == "system_announcement") return item.body ?: item.title
    return item.body ?: item.postTitle ?: item.title.takeIf(String::isNotBlank)
}

@Composable
fun NotificationsScreen(
    onBack: () -> Unit,
    onLogin: () -> Unit,
    onContent: (String, Boolean) -> Unit,
    onOpenAppPath: (String) -> Unit = {},
    onOpenFeedback: () -> Unit = {},
    onOpenSettingsSection: (String) -> Unit = {},
    viewModel: NotificationsViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val state by viewModel.state.collectAsStateWithLifecycle()
    var permissionRefresh by remember { mutableIntStateOf(0) }
    var selectedFilter by remember { mutableStateOf("all") }
    var selectedNotice by remember { mutableStateOf<HeikaNotification?>(null) }
    val uriHandler = LocalUriHandler.current
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        permissionRefresh++
        if (!granted) openNotificationSettings(context)
    }

    val dedupedItems = remember(state.items) {
        val seen = HashSet<String>()
        state.items.filter { item ->
            if ((item.type == "like" || item.type == "bookmark") && !item.actorId.isNullOrBlank() && !item.postId.isNullOrBlank()) {
                val key = "${item.type}:${item.actorId}:${item.postId}:${notificationDayLabel(item.createdAt)}"
                seen.add(key)
            } else {
                true
            }
        }
    }
    val filteredItems = remember(dedupedItems, selectedFilter) {
        dedupedItems.filter { it.matchesFilter(selectedFilter) }
    }
    val groupedItems = remember(filteredItems) {
        val groups = LinkedHashMap<String, MutableList<HeikaNotification>>()
        filteredItems.forEach { item ->
            groups.getOrPut(notificationDayLabel(item.createdAt)) { mutableListOf() }.add(item)
        }
        groups.entries.map { it.key to it.value }
    }
    val counts = remember(dedupedItems) {
        NOTIFICATION_FILTERS.associate { filter ->
            filter.key to dedupedItems.count { it.matchesFilter(filter.key) }
        }
    }

    fun openInAppTarget(raw: String): Boolean {
        var target = raw.trim()
        if (target.isEmpty()) return false
        if (target.startsWith("http://", ignoreCase = true) || target.startsWith("https://", ignoreCase = true)) {
            val officialHost = runCatching { android.net.Uri.parse(BuildConfig.API_BASE_URL).host }.getOrNull().orEmpty()
            val parsed = runCatching { android.net.Uri.parse(target) }.getOrNull()
            val host = parsed?.host.orEmpty()
            if (officialHost.isNotBlank() && (host.equals(officialHost, ignoreCase = true) || host.equals("www.$officialHost", ignoreCase = true))) {
                target = (parsed?.encodedPath.orEmpty().ifBlank { "/" }) + (parsed?.encodedQuery?.let { "?$it" } ?: "")
            } else return false
        }
        val appsIndex = target.indexOf("/apps")
        if (appsIndex >= 0) {
            onOpenAppPath(target.substring(appsIndex))
            return true
        }
        val internal = target.startsWith("/") && !target.startsWith("//")
        if (!internal) return false
        val settings = runCatching { android.net.Uri.parse(target).getQueryParameter("settings") }.getOrNull().orEmpty()
        if (settings == "feedback") {
            onOpenFeedback()
            return true
        }
        if (settings == "notifications") {
            onOpenSettingsSection("notifications")
            return true
        }
        if (settings.isNotBlank()) {
            onOpenSettingsSection(settings)
            return true
        }
        if (target.startsWith("/u/")) {
            val userId = target.removePrefix("/u/").substringBefore("?").trim('/')
            if (userId.isNotBlank()) {
                onContent(userId, false)
                return true
            }
        }
        return false
    }

    fun openNoticeAction(item: HeikaNotification) {
        val target = item.actionUrl
        if (target.isNullOrBlank()) return
        if (openInAppTarget(target)) return
        if (target.startsWith("https://", ignoreCase = true) || (target.startsWith("/") && !target.startsWith("//"))) {
            runCatching { uriHandler.openUri(target.toWebUrl()) }
        }
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) permissionRefresh++ }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(Unit) { viewModel.load() }
    val hazeState = rememberHazeState()
    val listState = rememberLazyListState()
    val notifScrolled = listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 28

    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Box(Modifier.fillMaxSize().hazeSource(hazeState)) {
            when {
                state.loading && state.items.isEmpty() -> HeikaPulsePage(Modifier.padding(top = 96.dp), cards = 4, cardHeight = 78.dp, horizontalPadding = 18.dp)
                !state.signedIn -> Column(Modifier.fillMaxWidth().padding(top = 112.dp, start = 30.dp, end = 30.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("登录后查看评论、回复和官方通知。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
                    Text("登录 / 注册", Modifier.clickable(onClick = onLogin).padding(8.dp), color = MaterialTheme.colorScheme.primary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                }
                else -> LazyColumn(
                    Modifier.fillMaxSize(),
                    state = listState,
                    contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 96.dp, bottom = 40.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                item(key = "summary") {
                    Row(Modifier.fillMaxWidth().padding(top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("通知消息", color = MaterialTheme.colorScheme.onBackground, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                if (state.unread > 0) "${state.unread} 条未读 · 共 ${state.total.coerceAtLeast(state.items.size)} 条" else "全部已读 · 共 ${state.total.coerceAtLeast(state.items.size)} 条",
                                Modifier.padding(top = 3.dp),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.sp,
                            )
                        }
                        if (state.unread > 0) {
                            Text(
                                "全部已读",
                                Modifier.clip(RoundedCornerShape(999.dp))
                                    .background(MaterialTheme.colorScheme.primary.copy(alpha = .13f))
                                    .clickable(onClick = viewModel::markAllRead)
                                    .padding(horizontal = 12.dp, vertical = 7.dp),
                                color = MaterialTheme.colorScheme.primary,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
                item(key = "filters") {
                    Row(
                        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(7.dp),
                    ) {
                        NOTIFICATION_FILTERS.forEach { filter ->
                            val selected = selectedFilter == filter.key
                            val count = counts[filter.key] ?: 0
                            Row(
                                Modifier.clip(RoundedCornerShape(999.dp))
                                    .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .16f) else MaterialTheme.colorScheme.surface.copy(alpha = .58f))
                                    .border(
                                        1.dp,
                                        if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .50f) else MaterialTheme.colorScheme.outline.copy(alpha = .32f),
                                        RoundedCornerShape(999.dp),
                                    )
                                    .clickable {
                                        if (selectedFilter != filter.key) selectedFilter = filter.key
                                    }
                                    .padding(horizontal = 13.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    filter.label,
                                    color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 12.sp,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                                )
                                if (count > 0 && filter.key != "all") {
                                    Text(
                                        " $count",
                                        color = if (selected) MaterialTheme.colorScheme.primary.copy(alpha = .82f) else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .65f),
                                        fontSize = 10.sp,
                                    )
                                }
                            }
                        }
                    }
                }
                item(key = "permission") {
                    SystemPermissionNotice(context = context, refreshKey = permissionRefresh, onRequest = {
                        val alreadyGranted = Build.VERSION.SDK_INT >= 33 &&
                            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
                        if (Build.VERSION.SDK_INT >= 33 && !alreadyGranted) permissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                        else openNotificationSettings(context)
                    })
                }
                state.error?.let { message ->
                    item(key = "error") {
                        Text(message, Modifier.fillMaxWidth().padding(vertical = 4.dp), color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
                    }
                }
                when {
                    state.items.isEmpty() -> item(key = "empty") {
                        Column(Modifier.fillMaxWidth().padding(vertical = 46.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Box(Modifier.size(54.dp).clip(RoundedCornerShape(18.dp)).background(MaterialTheme.colorScheme.surface), contentAlignment = Alignment.Center) {
                                Icon(HeikaIcons.Notifications, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(24.dp))
                            }
                            Text("暂时没有新通知", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
                            Text("评论、审核结果与官方公告会显示在这里", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f), fontSize = 10.5.sp)
                        }
                    }
                    filteredItems.isEmpty() -> item(key = "filtered-empty") {
                        Text(
                            if (selectedFilter == "unread") "没有未读通知" else "该分类暂无通知",
                            Modifier.fillMaxWidth().padding(vertical = 42.dp),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 13.sp,
                        )
                    }
                    else -> groupedItems.forEachIndexed { groupIndex, (label, rows) ->
                        item(key = "group-$groupIndex-$label") {
                            Text(
                                label,
                                Modifier.padding(start = 4.dp, top = if (groupIndex == 0) 4.dp else 10.dp, bottom = 1.dp),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                        items(rows, key = { it.id }, contentType = { "notification" }) { item ->
                            NotificationCard(item, onClick = {
                                if (item.readAt == null) viewModel.markRead(item.id)
                                val actionTarget = item.actionUrl
                                val postId = item.postId
                                val actorId = item.actorId
                                when {
                                    !actionTarget.isNullOrBlank() && actionTarget.contains("/apps") -> onOpenAppPath(actionTarget.substring(actionTarget.indexOf("/apps")))
                                    item.type == "moderation" && (item.title.contains("应用") || item.title.contains("转让") || item.title.contains("认领")) -> onOpenAppPath("/apps/developer")
                                    item.type == "system_announcement" -> selectedNotice = item.copy(readAt = item.readAt ?: "pending")
                                    item.type in MODERATION_NOTIFICATION_TYPES && !postId.isNullOrBlank() -> onContent(postId, true)
                                    !postId.isNullOrBlank() -> onContent(postId, true)
                                    !actorId.isNullOrBlank() -> onContent(actorId, false)
                                    item.type == "system_announcement" -> selectedNotice = item
                                    else -> Unit
                                }
                            })
                        }
                    }
                }
            }
        }
        }
        HeikaProgressiveTopBackdrop(
            hazeState = hazeState,
            visible = notifScrolled,
            height = 148.dp,
            modifier = Modifier.align(Alignment.TopCenter).zIndex(1.5f),
        )
        BackHeader(
            "通知中心",
            onBack,
            hazeState = hazeState,
            modifier = Modifier.align(Alignment.TopCenter).zIndex(2f).statusBarsPadding(),
        ) {
            HeikaLiquidGlassIconButton(onClick = { if (!state.refreshing) viewModel.load(force = true) }, hazeState = hazeState, size = 38.dp) {
                Icon(HeikaIcons.Retry, contentDescription = "刷新", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
            }
        }
    }

    selectedNotice?.let { notice ->
        val target = notice.actionUrl
        val hasAction = !target.isNullOrBlank() &&
            (target.startsWith("https://", ignoreCase = true) || (target.startsWith("/") && !target.startsWith("//")))
        HeikaAlertDialog(
            onDismissRequest = { selectedNotice = null },
            title = { Text(notice.title) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Box(Modifier.clip(RoundedCornerShape(999.dp)).background(GOLD.copy(alpha = .16f)).padding(horizontal = 8.dp, vertical = 3.dp)) {
                            Text("官方公告", color = GOLD, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Text(notificationTimeLabel(notice.createdAt), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                    }
                    notice.imageUrl?.let { image ->
                        AsyncImage(
                            model = image,
                            contentDescription = notice.title,
                            imageLoader = com.heika.nativeapp.ui.LocalHeikaImageLoader.current,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxWidth().heightIn(max = 220.dp).clip(RoundedCornerShape(14.dp)),
                        )
                    }
                    Text(notice.body ?: notice.title, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp, lineHeight = 21.sp)
                }
            },
            confirmButton = {
                if (hasAction) {
                    TextButton(onClick = {
                        openNoticeAction(notice)
                        selectedNotice = null
                    }) { Text(notice.actionLabel ?: "查看详情", fontWeight = FontWeight.SemiBold) }
                } else TextButton(onClick = { selectedNotice = null }) { Text("关闭", fontWeight = FontWeight.SemiBold) }
            },
            dismissButton = if (hasAction) ({ TextButton(onClick = { selectedNotice = null }) { Text("关闭") } }) else null,
        )
    }
}

private fun openNotificationSettings(context: Context) {
    val intent = android.content.Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
        .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, context.packageName)
    runCatching { context.startActivity(intent) }.onFailure {
        runCatching {
            context.startActivity(android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:${context.packageName}")))
        }
    }
}

@Composable
fun SystemPermissionNotice(context: Context, refreshKey: Int = 0, onRequest: () -> Unit) {
    val enabled = remember(context, refreshKey) { NotificationManagerCompat.from(context).areNotificationsEnabled() }
    val channelEnabled = remember(context, refreshKey) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.getSystemService(NotificationManager::class.java).getNotificationChannel("heika-activity")?.importance != NotificationManager.IMPORTANCE_NONE
        } else true
    }
    if (!enabled || !channelEnabled) {
        Row(
            Modifier.fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(MaterialTheme.colorScheme.surface.copy(alpha = .72f))
                .border(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = .34f), RoundedCornerShape(14.dp))
                .clickable(onClick = onRequest)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(30.dp).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = .14f)), contentAlignment = Alignment.Center) {
                Icon(HeikaIcons.Notifications, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(16.dp))
            }
            Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                Text("系统通知未开启", color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                Text("点击前往系统设置开启通知权限", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.padding(top = 1.dp))
            }
            Text("去设置", color = MaterialTheme.colorScheme.primary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun NotificationCard(item: HeikaNotification, onClick: () -> Unit) {
    val isUnread = item.readAt == null
    val isSystem = item.type == "system_announcement"
    val isModeration = item.type in MODERATION_NOTIFICATION_TYPES
    val shape = RoundedCornerShape(16.dp)
    val borderColor = if (isUnread) MaterialTheme.colorScheme.primary.copy(alpha = .30f) else MaterialTheme.colorScheme.outline.copy(alpha = .32f)
    val background = if (isUnread) {
        Brush.linearGradient(listOf(MaterialTheme.colorScheme.primary.copy(alpha = .11f), MaterialTheme.colorScheme.surface.copy(alpha = .92f)))
    } else {
        Brush.linearGradient(listOf(MaterialTheme.colorScheme.surface.copy(alpha = .80f), MaterialTheme.colorScheme.surface.copy(alpha = .80f)))
    }
    Row(
        Modifier.fillMaxWidth()
            .clip(shape)
            .background(background)
            .border(1.dp, borderColor, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 13.dp),
        horizontalArrangement = Arrangement.spacedBy(11.dp),
        verticalAlignment = Alignment.Top,
    ) {
        if (isSystem || isModeration || item.actorAvatar.isNullOrBlank()) {
            val tint = when {
                isSystem -> GOLD
                isModeration -> Color(0xFFD97757)
                else -> MaterialTheme.colorScheme.primary
            }
            Box(
                Modifier.size(38.dp).clip(RoundedCornerShape(12.dp)).background(tint.copy(alpha = .13f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(if (isSystem) HeikaIcons.Megaphone else if (isModeration) HeikaIcons.Shield else HeikaIcons.Notifications, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
            }
        } else {
            HeikaAvatar(item.actorAvatar, item.actorName, 38.dp, contentDescription = "${item.actorName}头像")
        }
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    item.actorName,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Text(
                    notificationActionLabel(item),
                    Modifier.clip(RoundedCornerShape(999.dp))
                        .background(if (isSystem) GOLD.copy(alpha = .15f) else MaterialTheme.colorScheme.onBackground.copy(alpha = .06f))
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                    color = if (isSystem) GOLD else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 9.5.sp,
                    maxLines = 1,
                    softWrap = false,
                )
                Spacer(Modifier.weight(1f))
                Text(notificationTimeLabel(item.createdAt), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .72f), fontSize = 10.sp, maxLines = 1, softWrap = false)
            }
            Text(
                item.title.ifBlank { notificationActionLabel(item) },
                Modifier.padding(top = 6.dp, end = if (isUnread) 12.dp else 0.dp),
                color = MaterialTheme.colorScheme.onBackground,
                fontSize = 13.5.sp,
                lineHeight = 19.sp,
                fontWeight = if (isUnread) FontWeight.SemiBold else FontWeight.Medium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            notificationExcerpt(item)?.takeIf { it.isNotBlank() && it != item.title }?.let { excerpt ->
                Text(
                    excerpt,
                    Modifier.padding(top = 4.dp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 11.5.sp,
                    lineHeight = 17.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (isUnread) {
            Box(Modifier.padding(top = 4.dp).size(7.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary))
        }
    }
}
