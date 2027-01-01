package com.heika.nativeapp.feature.notifications

import com.heika.nativeapp.data.HeikaLocale
import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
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
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaAnimatedNumber
import com.heika.nativeapp.ui.HeikaAnimatedRedDot
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassIconButton
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop
import com.heika.nativeapp.ui.HeikaPulsePage
import com.heika.nativeapp.ui.HeikaStackedDeck
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.heikaPressScale
import com.heika.nativeapp.ui.performHeikaHaptic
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
    NotificationFilter("all", HeikaLocale.t("全部")),
    NotificationFilter("system", HeikaLocale.t("系统")),
    NotificationFilter("interaction", HeikaLocale.t("互动")),
    NotificationFilter("creator", HeikaLocale.t("创作者")),
)

private val MILESTONE_NOTIFICATION_TYPES = setOf("fan_milestone", "post_milestone")
private val MODERATION_TYPES = setOf(
    "moderation",
    "post_rejected",
    "appeal_result",
    "help_resolved",
    "help_expiring_24h",
    "help_expiring_2h",
    "help_expired",
    "bgm_takedown",
    "bgm_restored",
    "audio_copyright",
    "app_approved",
    "app_rejected",
    "app_flip",
)
private val SECURITY_TYPES = setOf("security", "security_alert", "account_security")

private val GOLD = Color(0xFFD8BB70)
private val GOLD_LIGHT = Color(0xFF9A6B00)
private val CREATOR_BLUE = Color(0xFF4A86F7)
private val CREATOR_BLUE_LIGHT = Color(0xFF2563EB)
private val UNREAD_RED = Color(0xFFFE2C55)
private val EMERALD_DARK = Color(0xFF34D399)
private val EMERALD_LIGHT = Color(0xFF15803D)
private val WARN_AMBER = Color(0xFFD97757)

private val METRIC_CHIP_REGEX = Regex("\\+\\s*[\\d,.]+\\s*[kw万]?\\s*(?:曝光|阅读|赞|点赞|藏|收藏|评论|粉丝|积分|分)")

@Composable
private fun tightTextStyle(): TextStyle = LocalTextStyle.current.copy(
    platformStyle = PlatformTextStyle(includeFontPadding = false),
)

@Composable
private fun tightNumStyle(): TextStyle = LocalTextStyle.current.copy(
    platformStyle = PlatformTextStyle(includeFontPadding = false),
    fontFeatureSettings = "tnum",
)

private fun trimDisplayCopy(raw: String): String =
    raw.trim().trimEnd('。', '.', '！', '!', ' ', '\t', '\r', '\n')

private sealed interface NotificationDisplayRow {
    val key: String

    data class Single(val item: HeikaNotification) : NotificationDisplayRow {
        override val key: String = "single-${item.id}"
    }

    data class GroupedLikes(
        val groupKey: String,
        val items: List<HeikaNotification>,
    ) : NotificationDisplayRow {
        override val key: String = "likes-$groupKey"
    }

    data class FoldedRewards(
        val dayLabel: String,
        val items: List<HeikaNotification>,
    ) : NotificationDisplayRow {
        override val key: String = "fold-rewards-$dayLabel"
    }

    data class FoldedSystem(
        val groupKey: String,
        val title: String,
        val items: List<HeikaNotification>,
    ) : NotificationDisplayRow {
        override val key: String = "fold-system-$groupKey"
    }
}

private fun HeikaNotification.normalizedFoldTitle(): String =
    trimDisplayCopy(title)

private fun HeikaNotification.isFoldableSystemNotice(): Boolean =
    type in MODERATION_TYPES ||
        type == "support_reply" ||
        title.contains("已审核通过") ||
        title.contains("已上架")

private fun HeikaNotification.isMilestoneNotice(): Boolean =
    type in MILESTONE_NOTIFICATION_TYPES || !posterMode.isNullOrBlank()

private fun HeikaNotification.isCardGrantRewardNotice(): Boolean {
    if (type != "post_milestone" && type != "creator_incentive") return false
    val combined = "$title ${body.orEmpty()}"
    return combined.contains("已获赠") || combined.contains("累计发布")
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
        date == today.minusDays(1) -> HeikaLocale.t("昨天 ") + time.format(DateTimeFormatter.ofPattern("HH:mm"))
        date.year == today.year -> time.format(DateTimeFormatter.ofPattern(HeikaLocale.t("M月d日")))
        else -> time.format(DateTimeFormatter.ofPattern(HeikaLocale.t("yyyy年M月d日")))
    }
}

private fun notificationDayLabel(raw: String): String {
    val time = parseNotificationTime(raw) ?: return "更早"
    val today = LocalDate.now()
    val date = time.toLocalDate()
    return when {
        date == today -> HeikaLocale.t("今天")
        date == today.minusDays(1) -> HeikaLocale.t("昨天")
        date.year == today.year -> date.format(DateTimeFormatter.ofPattern(HeikaLocale.t("M月d日")))
        else -> date.format(DateTimeFormatter.ofPattern(HeikaLocale.t("yyyy年M月d日")))
    }
}

private fun extractMetricChips(item: HeikaNotification): List<String> {
    val text = "${item.title} ${item.body.orEmpty()}"
    return METRIC_CHIP_REGEX.findAll(text)
        .map { it.value.replace(Regex("\\s+"), " ").trim() }
        .distinct()
        .take(3)
        .toList()
}

private fun systemSemanticTag(item: HeikaNotification): Pair<String, String> = when {
    item.type == "support_reply" -> HeikaLocale.t("反馈") to "blue"
    item.type == "system_announcement" -> HeikaLocale.t("公告") to "gold"
    item.type in SECURITY_TYPES || item.title.contains("安全") || item.title.contains("登录") -> HeikaLocale.t("安全") to "red"
    item.type in setOf("moderation", "post_rejected", "appeal_result", "app_approved", "app_rejected", "audio_copyright") -> HeikaLocale.t("审核") to "amber"
    else -> HeikaLocale.t("提醒") to "blue"
}

private fun systemFallbackCta(item: HeikaNotification): String {
    val isApproved = item.type == "app_approved" ||
        item.title.contains("已审核通过") ||
        item.title.contains("已上架")
    val explicitLabel = item.actionLabel?.takeIf { it.isNotBlank() }
    if (explicitLabel != null && !(isApproved && explicitLabel == "去处理")) {
        return explicitLabel
    }
    return when {
        item.type == "app_approved" ||
            (item.title.contains("已上架") && (item.title.contains("应用") || item.actionUrl?.contains("/apps") == true)) ->
            HeikaLocale.t("查看应用")
        item.title.contains("已审核通过") || item.title.contains("已上架") ->
            HeikaLocale.t("查看作品")
        item.type == "support_reply" || item.type == "system_announcement" ->
            HeikaLocale.t("查看详情")
        else -> HeikaLocale.t("去处理")
    }
}

private fun creatorSemanticTag(item: HeikaNotification): Pair<String, String> {
    val combined = "${item.title} ${item.body.orEmpty()}"
    return when {
        item.type == "creator_daily" -> "日报" to "blue"
        combined.contains("战报") || combined.contains("加速") || combined.contains("投流") || combined.contains("曝光卡") -> "加速战报" to "blue"
        item.type == "creator_incentive" || combined.contains("激励") || combined.contains("获赠") || combined.contains("卡包") -> "激励入账" to "gold"
        else -> "里程碑" to "amber"
    }
}

private fun creatorCtaSpec(item: HeikaNotification): Pair<String, Boolean> {
    val combined = "${item.title} ${item.body.orEmpty()}"
    return when {
        combined.contains("已获赠") || combined.contains("卡包") || combined.contains("流量卡") || combined.contains("曝光卡") || combined.contains("加速卡") ->
            (item.actionLabel ?: HeikaLocale.t("去卡包使用")) to false
        item.isMilestoneNotice() ->
            (if (item.type == "post_milestone" || item.posterMode == "post_milestone") "生成纪念海报" else "生成纪念海报") to true
        combined.contains("战报") || combined.contains("加速") ->
            (item.actionLabel ?: HeikaLocale.t("查看战报")) to false
        item.type == "creator_daily" ->
            (item.actionLabel ?: HeikaLocale.t("查看日报")) to false
        else ->
            (item.actionLabel ?: HeikaLocale.t("前往创作中心")) to false
    }
}

private fun interactionActionVerb(item: HeikaNotification): String = when (item.type) {
    "like" -> HeikaLocale.t("赞了你的作品")
    "bookmark" -> HeikaLocale.t("收藏了你的作品")
    "comment" -> HeikaLocale.t("评论了你的作品")
    "reply" -> HeikaLocale.t("回复了你的评论")
    "mention" -> HeikaLocale.t("提到了你")
    "follow" -> HeikaLocale.t("关注了你")
    "creator_post", "topic_post", "series_post" -> HeikaLocale.t("发布了新内容")
    "app_linked" -> HeikaLocale.t("关联了应用")
    "topic_event" -> HeikaLocale.t("参与了话题活动")
    else -> item.title.ifBlank { "互动了你的内容" }
}

private fun buildDisplayRowsForDay(dayLabel: String, items: List<HeikaNotification>): List<NotificationDisplayRow> {
    // 1. Deduplicate identical actor + type + post on the same day for like/bookmark
    val seen = HashSet<String>()
    val deduped = items.filter { item ->
        if ((item.type == "like" || item.type == "bookmark") && !item.actorId.isNullOrBlank() && !item.postId.isNullOrBlank()) {
            seen.add("${item.type}:${item.actorId}:${item.postId}")
        } else {
            true
        }
    }

    // 2. Anti-spam folding: if >=2 card-grant/milestone reward notices occur on the same day, fold them into 1 card
    val rewardCandidates = deduped.filter { it.isCardGrantRewardNotice() }
    val shouldFoldRewards = rewardCandidates.size >= 2
    var foldInserted = false

    // 3. Fold repeated same-day system/moderation notices (same type + normalized title, count >= 2)
    val systemGroups = deduped
        .filter { !(shouldFoldRewards && it.isCardGrantRewardNotice()) && it.isFoldableSystemNotice() && it.normalizedFoldTitle().isNotBlank() }
        .groupBy { "${it.type}:${it.normalizedFoldTitle()}" }
        .filterValues { it.size >= 2 }
    val foldedSystemKeys = HashSet<String>()

    val result = mutableListOf<NotificationDisplayRow>()
    var idx = 0
    while (idx < deduped.size) {
        val current = deduped[idx]
        if (shouldFoldRewards && current.isCardGrantRewardNotice()) {
            if (!foldInserted) {
                foldInserted = true
                result += NotificationDisplayRow.FoldedRewards(dayLabel = dayLabel, items = rewardCandidates)
            }
            idx++
            continue
        }
        val sysKey = "${current.type}:${current.normalizedFoldTitle()}"
        val sysGroup = if (current.isFoldableSystemNotice()) systemGroups[sysKey] else null
        if (sysGroup != null) {
            if (foldedSystemKeys.add(sysKey)) {
                result += NotificationDisplayRow.FoldedSystem(
                    groupKey = "$dayLabel-$sysKey-${current.id}",
                    title = current.normalizedFoldTitle(),
                    items = sysGroup,
                )
            }
            idx++
            continue
        }
        // Group consecutive same-day same-post likes
        if (current.type == "like" && !current.postId.isNullOrBlank()) {
            val group = mutableListOf(current)
            var next = idx + 1
            while (next < deduped.size) {
                val cand = deduped[next]
                val candSysKey = "${cand.type}:${cand.normalizedFoldTitle()}"
                val candIsFolded = (shouldFoldRewards && cand.isCardGrantRewardNotice()) ||
                    (cand.isFoldableSystemNotice() && systemGroups.containsKey(candSysKey))
                if (cand.type == "like" && cand.postId == current.postId && !candIsFolded) {
                    group += cand
                    next++
                } else {
                    break
                }
            }
            if (group.size >= 2) {
                result += NotificationDisplayRow.GroupedLikes(
                    groupKey = "$dayLabel-${current.postId}-${current.id}",
                    items = group,
                )
            } else {
                result += NotificationDisplayRow.Single(current)
            }
            idx = next
            continue
        }
        result += NotificationDisplayRow.Single(current)
        idx++
    }
    return result
}

private fun formatCountBadge(count: Int): String = if (count > 99) "99+" else count.toString()

@Composable
fun NotificationsScreen(
    onBack: () -> Unit,
    onLogin: () -> Unit,
    onContent: (String, Boolean) -> Unit,
    onOpenAppPath: (String) -> Unit = {},
    onOpenFeedback: () -> Unit = {},
    onOpenSettingsSection: (String) -> Unit = {},
    onOpenCreatorCenter: (String) -> Unit = {},
    viewModel: NotificationsViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val state by viewModel.state.collectAsStateWithLifecycle()
    val motion = LocalHeikaMotion.current
    val reduceMotion = motion.turboPerformance || motion.mode == "reduce"
    val haptics = LocalHapticFeedback.current
    var permissionRefresh by remember { mutableIntStateOf(0) }
    val selectedFilter = state.activeTab
    var selectedNotice by remember { mutableStateOf<HeikaNotification?>(null) }
    var activePosterRequest by remember { mutableStateOf<MilestonePosterRequest?>(null) }
    var expandedFoldKeys by remember { mutableStateOf<Set<String>>(emptySet()) }
    var unreadOnly by remember { mutableStateOf(false) }
    var hasLoadedOnce by remember { mutableStateOf(false) }
    LaunchedEffect(state.loading, state.items.size, state.signedIn) {
        if (!state.loading || state.items.isNotEmpty() || !state.signedIn) {
            hasLoadedOnce = true
        }
    }
    val uriHandler = LocalUriHandler.current
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        permissionRefresh++
        if (!granted) openNotificationSettings(context)
    }

    val visibleItems = remember(state.items, unreadOnly) {
        if (unreadOnly) state.items.filter { it.readAt == null } else state.items
    }

    val groupedDayRows = remember(visibleItems) {
        val groups = LinkedHashMap<String, MutableList<HeikaNotification>>()
        visibleItems.forEach { item ->
            groups.getOrPut(notificationDayLabel(item.createdAt)) { mutableListOf() }.add(item)
        }
        groups.entries.map { (dayLabel, rows) ->
            dayLabel to buildDisplayRowsForDay(dayLabel, rows)
        }
    }

    val activeTabUnread = state.unreadCounts.forTab(selectedFilter)
    val markReadButtonLabel = if (selectedFilter == "all") "全部已读" else "本栏已读"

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
        if (target.startsWith("/creator", ignoreCase = true) || target.startsWith("creator", ignoreCase = true)) {
            onOpenCreatorCenter(target)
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

    fun handleNotificationClick(item: HeikaNotification, preferPoster: Boolean = false) {
        if (item.readAt == null) {
            performHeikaHaptic(haptics, motion.haptics)
            viewModel.markRead(item.id)
        }
        if (preferPoster && item.isMilestoneNotice()) {
            activePosterRequest = MilestonePosterRequest.fromNotification(item)
            return
        }
        val combined = "${item.title} ${item.body.orEmpty()}"
        val actionTarget = item.actionUrl
        val postId = item.postId
        val actorId = item.actorId
        when {
            combined.contains("已获赠") || combined.contains("卡包") || combined.contains("流量卡") || combined.contains("曝光卡") -> {
                val target = actionTarget?.takeIf { it.startsWith("/creator") } ?: "/creator?tab=analytics&sub=boost"
                onOpenCreatorCenter(target)
            }
            item.isMilestoneNotice() -> activePosterRequest = MilestonePosterRequest.fromNotification(item)
            item.type == "creator_incentive" || item.type == "creator_daily" -> {
                if (!actionTarget.isNullOrBlank()) {
                    if (!openInAppTarget(actionTarget)) onOpenCreatorCenter(actionTarget)
                } else {
                    onOpenCreatorCenter(if (item.type == "creator_incentive") "/creator?tab=analytics&sub=rewards" else "/creator?tab=analytics")
                }
            }
            !actionTarget.isNullOrBlank() && actionTarget.contains("/apps") -> onOpenAppPath(actionTarget.substring(actionTarget.indexOf("/apps")))
            !actionTarget.isNullOrBlank() && actionTarget.startsWith("/creator") -> onOpenCreatorCenter(actionTarget)
            item.type == "moderation" && (item.title.contains("应用") || item.title.contains("转让") || item.title.contains("认领")) -> onOpenAppPath("/apps/developer")
            item.type == "system_announcement" -> selectedNotice = item.copy(readAt = item.readAt ?: "pending")
            item.type in MODERATION_TYPES && !postId.isNullOrBlank() -> onContent(postId, true)
            !postId.isNullOrBlank() -> onContent(postId, true)
            !actorId.isNullOrBlank() -> onContent(actorId, false)
            !actionTarget.isNullOrBlank() -> openNoticeAction(item)
            else -> selectedNotice = item.copy(readAt = item.readAt ?: "pending")
        }
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) permissionRefresh++ }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(Unit) { viewModel.load() }
    val hazeState = rememberHazeState()
    val listStates = remember { mutableMapOf<String, LazyListState>() }
    val activeListState = listStates.getOrPut(selectedFilter) { LazyListState() }
    val notifScrolled = activeListState.firstVisibleItemIndex > 0 || activeListState.firstVisibleItemScrollOffset > 28
    val bodyMode = when {
        !hasLoadedOnce && state.loading && state.items.isEmpty() -> "loading"
        !state.signedIn -> "signed_out"
        else -> "content"
    }

    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Box(Modifier.fillMaxSize().hazeSource(hazeState)) {
            Crossfade(
                targetState = bodyMode,
                animationSpec = tween(
                    durationMillis = if (reduceMotion) 0 else HeikaMotion.control,
                    easing = FastOutSlowInEasing,
                ),
                label = "notif-body-crossfade",
            ) { mode ->
                when (mode) {
                    "loading" -> HeikaPulsePage(
                        Modifier.padding(top = 96.dp),
                        cards = 4,
                        cardHeight = 78.dp,
                        horizontalPadding = 18.dp,
                    )
                    "signed_out" -> Column(
                        Modifier.fillMaxWidth().padding(top = 112.dp, start = 30.dp, end = 30.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text(HeikaLocale.t("登录后查看评论、回复和官方通知。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
                        Text(HeikaLocale.t("登录 / 注册"), Modifier.clickable(onClick = onLogin).padding(8.dp), color = MaterialTheme.colorScheme.primary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                    else -> Column(Modifier.fillMaxSize()) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .statusBarsPadding()
                                .padding(start = 16.dp, end = 16.dp, top = 56.dp, bottom = 8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Row(
                                Modifier.fillMaxWidth().padding(horizontal = 2.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Row(
                                    modifier = Modifier.weight(1f).padding(end = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                                ) {
                                    when {
                                        selectedFilter == "all" && state.unreadCounts.all > 0 -> {
                                            HeikaAnimatedNumber(
                                                value = state.unreadCounts.all,
                                                color = MaterialTheme.colorScheme.onBackground,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                style = tightNumStyle(),
                                            )
                                            Text(
                                                HeikaLocale.t("条未读 · 系统"),
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 10.5.sp,
                                                maxLines = 1,
                                                softWrap = false,
                                                style = tightTextStyle(),
                                            )
                                            HeikaAnimatedNumber(
                                                value = state.unreadCounts.system,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 10.5.sp,
                                                style = tightNumStyle(),
                                            )
                                            Text(
                                                HeikaLocale.t("· 互动"),
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 10.5.sp,
                                                maxLines = 1,
                                                softWrap = false,
                                                style = tightTextStyle(),
                                            )
                                            HeikaAnimatedNumber(
                                                value = state.unreadCounts.interaction,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 10.5.sp,
                                                style = tightNumStyle(),
                                            )
                                            Text(
                                                HeikaLocale.t("· 创作者"),
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 10.5.sp,
                                                maxLines = 1,
                                                softWrap = false,
                                                style = tightTextStyle(),
                                            )
                                            HeikaAnimatedNumber(
                                                value = state.unreadCounts.creator,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 10.5.sp,
                                                style = tightNumStyle(),
                                            )
                                        }
                                        selectedFilter != "all" && activeTabUnread > 0 -> {
                                            Text(
                                                HeikaLocale.t("本栏"),
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 10.5.sp,
                                                maxLines = 1,
                                                softWrap = false,
                                                style = tightTextStyle(),
                                            )
                                            HeikaAnimatedNumber(
                                                value = activeTabUnread,
                                                color = MaterialTheme.colorScheme.onBackground,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                style = tightNumStyle(),
                                            )
                                            Text(
                                                HeikaLocale.t("条未读 · 共 ${state.total.coerceAtLeast(state.items.size)} 条"),
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 10.5.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                style = tightNumStyle(),
                                            )
                                        }
                                        state.unreadCounts.all == 0 -> {
                                            Text(
                                                HeikaLocale.t("全部已读 · 共 ${state.total.coerceAtLeast(state.items.size)} 条"),
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 10.5.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                style = tightNumStyle(),
                                            )
                                        }
                                        else -> {
                                            Text(
                                                HeikaLocale.t("本栏已读 · 全站剩"),
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 10.5.sp,
                                                maxLines = 1,
                                                softWrap = false,
                                                style = tightTextStyle(),
                                            )
                                            HeikaAnimatedNumber(
                                                value = state.unreadCounts.all,
                                                color = MaterialTheme.colorScheme.onBackground,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                style = tightNumStyle(),
                                            )
                                            Text(
                                                HeikaLocale.t("条未读"),
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 10.5.sp,
                                                maxLines = 1,
                                                softWrap = false,
                                                style = tightTextStyle(),
                                            )
                                        }
                                    }
                                }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    val unreadFilterInteraction = remember { MutableInteractionSource() }
                                    Box(
                                        modifier = Modifier
                                            .heikaPressScale(unreadFilterInteraction)
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(
                                                if (unreadOnly) MaterialTheme.colorScheme.primary.copy(alpha = 0.16f)
                                                else MaterialTheme.colorScheme.surface.copy(alpha = 0.86f),
                                            )
                                            .border(
                                                0.7.dp,
                                                if (unreadOnly) MaterialTheme.colorScheme.primary.copy(alpha = 0.44f)
                                                else MaterialTheme.colorScheme.outline.copy(alpha = 0.30f),
                                                RoundedCornerShape(999.dp),
                                            )
                                            .clickable(
                                                interactionSource = unreadFilterInteraction,
                                                indication = null,
                                            ) {
                                                performHeikaHaptic(haptics, motion.haptics)
                                                unreadOnly = !unreadOnly
                                            }
                                            .padding(horizontal = 9.dp, vertical = 4.5.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = HeikaLocale.t("只看未读"),
                                            color = if (unreadOnly) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                            fontSize = 10.5.sp,
                                            fontWeight = if (unreadOnly) FontWeight.SemiBold else FontWeight.Medium,
                                            maxLines = 1,
                                            softWrap = false,
                                            style = tightTextStyle(),
                                        )
                                    }
                                    AnimatedVisibility(
                                        visible = activeTabUnread > 0,
                                        enter = if (reduceMotion) fadeIn(tween(0)) else fadeIn(tween(HeikaMotion.quick)) + scaleIn(tween(HeikaMotion.quick), initialScale = 0.88f),
                                        exit = if (reduceMotion) fadeOut(tween(0)) else fadeOut(tween(HeikaMotion.quick)) + scaleOut(tween(HeikaMotion.quick), targetScale = 0.88f),
                                    ) {
                                        val markAllInteraction = remember { MutableInteractionSource() }
                                        Box(
                                            modifier = Modifier
                                                .heikaPressScale(markAllInteraction)
                                                .clip(RoundedCornerShape(999.dp))
                                                .background(MaterialTheme.colorScheme.primary.copy(alpha = .13f))
                                                .border(0.7.dp, MaterialTheme.colorScheme.primary.copy(alpha = .32f), RoundedCornerShape(999.dp))
                                                .clickable(
                                                    interactionSource = markAllInteraction,
                                                    indication = null,
                                                ) {
                                                    performHeikaHaptic(haptics, motion.haptics)
                                                    viewModel.markAllRead(selectedFilter)
                                                }
                                                .padding(horizontal = 9.dp, vertical = 4.5.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(
                                                HeikaLocale.t(markReadButtonLabel),
                                                color = MaterialTheme.colorScheme.primary,
                                                fontSize = 10.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1,
                                                softWrap = false,
                                                style = tightTextStyle(),
                                            )
                                        }
                                    }
                                }
                            }
                            NotificationLayeredTabs(
                                filters = NOTIFICATION_FILTERS,
                                selectedKey = selectedFilter,
                                unreadCounts = state.unreadCounts,
                                reduceMotion = reduceMotion,
                                onSelect = { tabKey ->
                                    if (tabKey != selectedFilter) {
                                        performHeikaHaptic(haptics, motion.haptics)
                                    }
                                    viewModel.selectTab(tabKey)
                                },
                            )
                        }

                        AnimatedContent(
                            targetState = selectedFilter,
                            modifier = Modifier.weight(1f),
                            transitionSpec = {
                                if (reduceMotion) {
                                    fadeIn(tween(0)) togetherWith fadeOut(tween(0))
                                } else {
                                    val fromIdx = NOTIFICATION_FILTERS.indexOfFirst { it.key == initialState }.coerceAtLeast(0)
                                    val toIdx = NOTIFICATION_FILTERS.indexOfFirst { it.key == targetState }.coerceAtLeast(0)
                                    val forward = toIdx >= fromIdx
                                    (slideInHorizontally(tween(HeikaMotion.control, easing = FastOutSlowInEasing)) { w ->
                                        if (forward) w / 16 else -w / 16
                                    } + fadeIn(tween(HeikaMotion.control, easing = FastOutSlowInEasing))) togetherWith
                                        (slideOutHorizontally(tween(HeikaMotion.control, easing = FastOutSlowInEasing)) { w ->
                                            if (forward) -w / 20 else w / 20
                                        } + fadeOut(tween(160, easing = FastOutSlowInEasing)))
                                }
                            },
                            label = "notif-tab-content",
                        ) { activeTab ->
                            val tabListState = listStates.getOrPut(activeTab) { LazyListState() }
                            LazyColumn(
                                Modifier.fillMaxSize(),
                                state = tabListState,
                                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 2.dp, bottom = 40.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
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
                                    state.loading && state.items.isEmpty() -> item(key = "tab-loading") {
                                        HeikaPulsePage(
                                            Modifier.padding(top = 4.dp),
                                            cards = 3,
                                            cardHeight = 76.dp,
                                            horizontalPadding = 0.dp,
                                        )
                                    }
                                    visibleItems.isEmpty() -> item(key = "empty") {
                                        Column(
                                            Modifier.fillMaxWidth().padding(vertical = 48.dp),
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                            verticalArrangement = Arrangement.spacedBy(10.dp),
                                        ) {
                                            Box(
                                                Modifier.size(54.dp).clip(RoundedCornerShape(18.dp)).background(MaterialTheme.colorScheme.surface),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Icon(
                                                    if (unreadOnly) HeikaIcons.Check else HeikaIcons.Notifications,
                                                    contentDescription = null,
                                                    tint = if (unreadOnly) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                                    modifier = Modifier.size(24.dp),
                                                )
                                            }
                                            Text(
                                                when {
                                                    unreadOnly -> HeikaLocale.t("太棒了，没有未读通知")
                                                    activeTab == "all" -> HeikaLocale.t("暂时没有新通知")
                                                    else -> HeikaLocale.t("该分类暂无通知")
                                                },
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.Medium,
                                            )
                                            Text(
                                                if (unreadOnly) HeikaLocale.t("关闭「只看未读」可浏览全部历史通知")
                                                else HeikaLocale.t("系统公告、互动提醒与创作战报会显示在这里"),
                                                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .72f),
                                                fontSize = 10.5.sp,
                                            )
                                            if (unreadOnly) {
                                                Text(
                                                    HeikaLocale.t("查看全部"),
                                                    color = MaterialTheme.colorScheme.primary,
                                                    fontSize = 12.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    modifier = Modifier
                                                        .clip(RoundedCornerShape(999.dp))
                                                        .clickable { unreadOnly = false }
                                                        .padding(horizontal = 12.dp, vertical = 5.dp),
                                                )
                                            }
                                        }
                                    }
                                    else -> groupedDayRows.forEachIndexed { groupIndex, (dayLabel, rows) ->
                                        item(key = "day-$groupIndex-$dayLabel") {
                                            Text(
                                                dayLabel,
                                                Modifier
                                                    .animateItem()
                                                    .padding(start = 4.dp, top = if (groupIndex == 0) 4.dp else 10.dp, bottom = 1.dp),
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Medium,
                                            )
                                        }
                                        items(rows, key = { it.key }) { row ->
                                            Box(modifier = Modifier.animateItem()) {
                                                when (row) {
                                                    is NotificationDisplayRow.Single -> {
                                                        val item = row.item
                                                        when (notificationBucketFor(item)) {
                                                            "system" -> SystemNotificationCard(
                                                                item = item,
                                                                onClick = { handleNotificationClick(item) },
                                                            )
                                                            "creator" -> CreatorNotificationCard(
                                                                item = item,
                                                                onClick = { handleNotificationClick(item, preferPoster = false) },
                                                                onPoster = { handleNotificationClick(item, preferPoster = true) },
                                                            )
                                                            else -> InteractionNotificationCard(
                                                                item = item,
                                                                onClick = { handleNotificationClick(item) },
                                                            )
                                                        }
                                                    }
                                                    is NotificationDisplayRow.GroupedLikes -> {
                                                        GroupedLikesNotificationCard(
                                                            items = row.items,
                                                            onClick = {
                                                                val unreadIds = row.items.filter { it.readAt == null }.map { it.id }
                                                                if (unreadIds.isNotEmpty()) {
                                                                    performHeikaHaptic(haptics, motion.haptics)
                                                                    viewModel.markReadMany(unreadIds)
                                                                }
                                                                val postId = row.items.firstOrNull()?.postId
                                                                if (!postId.isNullOrBlank()) onContent(postId, true)
                                                            },
                                                        )
                                                    }
                                                    is NotificationDisplayRow.FoldedRewards -> {
                                                        val expanded = row.key in expandedFoldKeys
                                                        FoldedRewardsCard(
                                                            items = row.items,
                                                            expanded = expanded,
                                                            reduceMotion = reduceMotion,
                                                            onToggleExpand = {
                                                                performHeikaHaptic(haptics, motion.haptics)
                                                                expandedFoldKeys = if (expanded) expandedFoldKeys - row.key else expandedFoldKeys + row.key
                                                            },
                                                            onOpenItem = { item -> handleNotificationClick(item, preferPoster = false) },
                                                            onPosterItem = { item -> handleNotificationClick(item, preferPoster = true) },
                                                        )
                                                    }
                                                    is NotificationDisplayRow.FoldedSystem -> {
                                                        val expanded = row.key in expandedFoldKeys
                                                        FoldedSystemCard(
                                                            title = row.title,
                                                            items = row.items,
                                                            expanded = expanded,
                                                            reduceMotion = reduceMotion,
                                                            onToggleExpand = {
                                                                performHeikaHaptic(haptics, motion.haptics)
                                                                expandedFoldKeys = if (expanded) expandedFoldKeys - row.key else expandedFoldKeys + row.key
                                                            },
                                                            onOpenItem = { item -> handleNotificationClick(item) },
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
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
            HeikaLocale.t("通知中心"),
            onBack,
            hazeState = hazeState,
            modifier = Modifier.align(Alignment.TopCenter).zIndex(2f).statusBarsPadding(),
        ) {
            HeikaLiquidGlassIconButton(
                onClick = { if (!state.refreshing) viewModel.load(force = true, tab = selectedFilter) },
                hazeState = hazeState,
                size = 38.dp,
            ) {
                Icon(HeikaIcons.Retry, contentDescription = HeikaLocale.t("刷新"), tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
            }
        }
    }

    selectedNotice?.let { notice ->
        val target = notice.actionUrl
        val hasAction = !target.isNullOrBlank() &&
            (target.startsWith("https://", ignoreCase = true) || (target.startsWith("/") && !target.startsWith("//")))
        val (tagLabel, _) = systemSemanticTag(notice)
        HeikaAlertDialog(
            onDismissRequest = { selectedNotice = null },
            title = { Text(notice.title) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        CompactSemanticPill(
                            label = tagLabel,
                            textColor = if (LocalHeikaDark.current) GOLD else GOLD_LIGHT,
                            bgColor = (if (LocalHeikaDark.current) GOLD else GOLD_LIGHT).copy(alpha = 0.14f),
                        )
                        Text(notificationTimeLabel(notice.createdAt), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                    }
                    notice.imageUrl?.let { image ->
                        AsyncImage(
                            model = image,
                            contentDescription = notice.title,
                            imageLoader = LocalHeikaImageLoader.current,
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
                    }) { Text(notice.actionLabel ?: HeikaLocale.t("查看详情"), fontWeight = FontWeight.SemiBold) }
                } else {
                    TextButton(onClick = { selectedNotice = null }) { Text(HeikaLocale.t("关闭"), fontWeight = FontWeight.SemiBold) }
                }
            },
            dismissButton = if (hasAction) ({ TextButton(onClick = { selectedNotice = null }) { Text(HeikaLocale.t("关闭")) } }) else null,
        )
    }

    activePosterRequest?.let { req ->
        CreatorMilestonePosterSheet(
            request = req,
            onDismiss = { activePosterRequest = null },
        )
    }
}

@Composable
private fun NotificationLayeredTabs(
    filters: List<NotificationFilter>,
    selectedKey: String,
    unreadCounts: NotificationUnreadCounts,
    reduceMotion: Boolean,
    onSelect: (String) -> Unit,
) {
    val selectedIndex = filters.indexOfFirst { it.key == selectedKey }.coerceAtLeast(0)
    val trackShape = RoundedCornerShape(12.dp)
    BoxWithConstraints(
        modifier = Modifier
            .fillMaxWidth()
            .height(40.dp)
            .clip(trackShape)
            .background(MaterialTheme.colorScheme.surface.copy(alpha = 0.86f))
            .border(0.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), trackShape)
            .padding(3.dp),
    ) {
        val segmentWidth = maxWidth / filters.size.coerceAtLeast(1)
        val pillOffset by animateDpAsState(
            targetValue = segmentWidth * selectedIndex,
            animationSpec = tween(durationMillis = if (reduceMotion) 0 else 210, easing = FastOutSlowInEasing),
            label = "notif-tab-pill",
        )
        Box(
            modifier = Modifier
                .offset(x = pillOffset)
                .width(segmentWidth)
                .fillMaxHeight()
                .clip(RoundedCornerShape(9.dp))
                .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f))
                .border(0.7.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.36f), RoundedCornerShape(9.dp)),
        )
        Row(modifier = Modifier.fillMaxSize()) {
            filters.forEach { filter ->
                val selected = filter.key == selectedKey
                val unreadCount = unreadCounts.forTab(filter.key)
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(9.dp))
                        .clickable { onSelect(filter.key) },
                    contentAlignment = Alignment.Center,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Text(
                            text = filter.label,
                            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                            maxLines = 1,
                            softWrap = false,
                            style = tightTextStyle(),
                        )
                        HeikaAnimatedRedDot(
                            visible = unreadCount > 0,
                            color = UNREAD_RED,
                            size = 5.dp,
                        )
                        AnimatedVisibility(
                            visible = unreadCount > 0,
                            enter = if (reduceMotion) fadeIn(tween(0)) else fadeIn(tween(HeikaMotion.quick)) + scaleIn(tween(HeikaMotion.quick), initialScale = 0.7f),
                            exit = if (reduceMotion) fadeOut(tween(0)) else fadeOut(tween(HeikaMotion.quick)) + scaleOut(tween(HeikaMotion.quick), targetScale = 0.7f),
                        ) {
                            HeikaAnimatedNumber(
                                value = unreadCount,
                                color = if (selected) UNREAD_RED else UNREAD_RED.copy(alpha = 0.90f),
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                                style = tightNumStyle(),
                                formatter = ::formatCountBadge,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun UnreadTrailingDot(visible: Boolean) {
    AnimatedVisibility(
        visible = visible,
        enter = fadeIn(tween(HeikaMotion.quick)) + scaleIn(tween(HeikaMotion.quick), initialScale = 0.35f),
        exit = fadeOut(tween(120)) + scaleOut(tween(120), targetScale = 0.35f),
    ) {
        Box(
            modifier = Modifier
                .padding(start = 5.dp)
                .size(6.dp)
                .clip(CircleShape)
                .background(UNREAD_RED),
        )
    }
}

@Composable
private fun CompactSemanticPill(
    label: String,
    textColor: Color,
    bgColor: Color,
    borderColor: Color? = null,
) {
    val shape = RoundedCornerShape(5.dp)
    Box(
        modifier = Modifier
            .height(19.dp)
            .clip(shape)
            .background(bgColor)
            .then(if (borderColor != null) Modifier.border(0.6.dp, borderColor, shape) else Modifier)
            .padding(horizontal = 6.5.dp, vertical = 2.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            color = textColor,
            maxLines = 1,
            softWrap = false,
            style = LocalTextStyle.current.copy(
                fontSize = 10.sp,
                lineHeight = 11.sp,
                fontWeight = FontWeight.SemiBold,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
                fontFeatureSettings = "tnum",
            ),
        )
    }
}

/* ==================== Template 1: System Notice Card ==================== */

@Composable
private fun SystemNotificationCard(
    item: HeikaNotification,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val isUnread = item.readAt == null
    val (tagLabel, tone) = systemSemanticTag(item)
    val accent = when (tone) {
        "red" -> UNREAD_RED
        "amber" -> WARN_AMBER
        "blue" -> if (dark) CREATOR_BLUE else CREATOR_BLUE_LIGHT
        else -> if (dark) GOLD else GOLD_LIGHT
    }
    val shape = RoundedCornerShape(14.dp)
    val borderColor = if (isUnread) accent.copy(alpha = 0.36f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.24f)

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(0.8.dp, borderColor, shape)
            .clickable(onClick = onClick),
        verticalAlignment = Alignment.Top,
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(horizontal = 12.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier.weight(1f).padding(end = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    CompactSemanticPill(
                        label = tagLabel,
                        textColor = accent,
                        bgColor = accent.copy(alpha = 0.14f),
                        borderColor = accent.copy(alpha = 0.28f),
                    )
                    Text(
                        text = item.actorName.ifBlank { HeikaLocale.t("黑卡 HEIKA") },
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = notificationTimeLabel(item.createdAt),
                        color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f),
                        fontSize = 10.sp,
                        maxLines = 1,
                        softWrap = false,
                        style = tightNumStyle(),
                    )
                    UnreadTrailingDot(visible = isUnread)
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        text = trimDisplayCopy(item.title).ifBlank { HeikaLocale.t("系统通知") },
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 14.sp,
                        lineHeight = 19.sp,
                        fontWeight = if (isUnread) FontWeight.SemiBold else FontWeight.Medium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    item.body?.takeIf { it.isNotBlank() && it != item.title }?.let { bodyText ->
                        Text(
                            text = trimDisplayCopy(bodyText),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                            lineHeight = 17.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                item.imageUrl?.takeIf { it.isNotBlank() }?.let { image ->
                    AsyncImage(
                        model = image,
                        contentDescription = null,
                        imageLoader = LocalHeikaImageLoader.current,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(52.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant),
                    )
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Text(
                    text = systemFallbackCta(item),
                    color = accent,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    style = tightTextStyle(),
                )
                Icon(HeikaIcons.Forward, contentDescription = null, tint = accent, modifier = Modifier.size(12.dp))
            }
        }
    }
}

/* ==================== Template 2: Interaction Social Row ==================== */

@Composable
private fun InteractionNotificationCard(
    item: HeikaNotification,
    onClick: () -> Unit,
) {
    val isUnread = item.readAt == null
    val shape = RoundedCornerShape(14.dp)
    val thumbUrl = item.postCoverUrl ?: item.imageUrl
    val preview = item.body?.takeIf { it.isNotBlank() && it != item.title }
        ?: item.postTitle?.takeIf { it.isNotBlank() && item.type != "comment" && item.type != "reply" }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(
                width = 0.8.dp,
                color = if (isUnread) MaterialTheme.colorScheme.primary.copy(alpha = 0.28f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.22f),
                shape = shape,
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 11.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box {
            HeikaAvatar(
                imageUrl = item.actorAvatar,
                label = item.actorName,
                size = 38.dp,
                contentDescription = HeikaLocale.t("${item.actorName}头像"),
            )
            HeikaAnimatedRedDot(
                visible = isUnread,
                color = UNREAD_RED,
                size = 7.dp,
                borderColor = MaterialTheme.colorScheme.surface,
                borderWidth = 1.dp,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .offset(x = 1.dp, y = (-1).dp),
            )
        }
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier.weight(1f).padding(end = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Text(
                        text = item.actorName,
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    Text(
                        text = interactionActionVerb(item),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
                Text(
                    text = notificationTimeLabel(item.createdAt),
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.76f),
                    fontSize = 10.sp,
                    maxLines = 1,
                    softWrap = false,
                    style = tightNumStyle(),
                )
            }
            if (!preview.isNullOrBlank()) {
                Text(
                    text = trimDisplayCopy(preview),
                    color = if (item.type == "comment" || item.type == "reply") MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 12.sp,
                    lineHeight = 16.5.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (!thumbUrl.isNullOrBlank()) {
            AsyncImage(
                model = thumbUrl,
                contentDescription = item.postTitle,
                imageLoader = LocalHeikaImageLoader.current,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .size(48.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant),
            )
        } else if (!item.postId.isNullOrBlank()) {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f))
                    .padding(5.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = item.postTitle?.take(6).orEmpty().ifBlank { HeikaLocale.t("作品") },
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 9.sp,
                    lineHeight = 11.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun GroupedLikesNotificationCard(
    items: List<HeikaNotification>,
    onClick: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val first = items.first()
    val hasUnread = items.any { it.readAt == null }
    val distinctNames = items.map { it.actorName }.distinct()
    val headline = "${first.actorName} 等 ${distinctNames.size.coerceAtLeast(items.size)} 人赞了你的作品"
    val thumbUrl = items.firstNotNullOfOrNull { it.postCoverUrl ?: it.imageUrl }
    val postTitle = items.firstNotNullOfOrNull { it.postTitle?.takeIf(String::isNotBlank) }
    val shape = RoundedCornerShape(14.dp)
    val backColor = if (dark) Color(0xFF20222E) else Color(0xFFF1F2F6)
    val backBorderColor = if (hasUnread) {
        MaterialTheme.colorScheme.primary.copy(alpha = 0.22f)
    } else {
        MaterialTheme.colorScheme.outline.copy(alpha = 0.18f)
    }

    HeikaStackedDeck(
        items = items,
        expanded = false,
        backCardColor = backColor,
        backCardBorderColor = backBorderColor,
        cornerRadius = 14.dp,
        frontContent = { count ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(shape)
                    .background(MaterialTheme.colorScheme.surface)
                    .border(
                        width = 0.8.dp,
                        color = if (hasUnread) MaterialTheme.colorScheme.primary.copy(alpha = 0.28f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.22f),
                        shape = shape,
                    )
                    .clickable(onClick = onClick)
                    .padding(horizontal = 12.dp, vertical = 11.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(modifier = Modifier.width(42.dp).height(38.dp)) {
                    if (items.size >= 2) {
                        HeikaAvatar(
                            imageUrl = items[1].actorAvatar,
                            label = items[1].actorName,
                            size = 26.dp,
                            modifier = Modifier.align(Alignment.BottomEnd),
                        )
                    }
                    HeikaAvatar(
                        imageUrl = first.actorAvatar,
                        label = first.actorName,
                        size = 30.dp,
                        modifier = Modifier
                            .align(Alignment.TopStart)
                            .border(1.2.dp, MaterialTheme.colorScheme.surface, CircleShape),
                    )
                    HeikaAnimatedRedDot(
                        visible = hasUnread,
                        color = UNREAD_RED,
                        size = 7.dp,
                        borderColor = MaterialTheme.colorScheme.surface,
                        borderWidth = 1.dp,
                        modifier = Modifier.align(Alignment.TopEnd),
                    )
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(
                        text = headline,
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 13.sp,
                        fontWeight = if (hasUnread) FontWeight.SemiBold else FontWeight.Medium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Row(
                            modifier = Modifier.weight(1f).padding(end = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            CompactSemanticPill(
                                label = HeikaLocale.t("$count 条合并"),
                                textColor = MaterialTheme.colorScheme.onSurfaceVariant,
                                bgColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f),
                            )
                            if (!postTitle.isNullOrBlank()) {
                                Text(
                                    text = trimDisplayCopy(postTitle),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                        Text(
                            text = notificationTimeLabel(first.createdAt),
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.76f),
                            fontSize = 10.sp,
                            maxLines = 1,
                            softWrap = false,
                            style = tightNumStyle(),
                        )
                    }
                }
                if (!thumbUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = thumbUrl,
                        contentDescription = postTitle,
                        imageLoader = LocalHeikaImageLoader.current,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(48.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant),
                    )
                }
            }
        },
        expandedItemContent = { _, _ -> },
    )
}

/* ==================== Template 3: Creator Data-Driven Matte Card ==================== */

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CreatorNotificationCard(
    item: HeikaNotification,
    onClick: () -> Unit,
    onPoster: () -> Unit,
) {
    val dark = LocalHeikaDark.current
    val isUnread = item.readAt == null
    val (typeLabel, tone) = creatorSemanticTag(item)
    val accent = when (tone) {
        "blue" -> if (dark) CREATOR_BLUE else CREATOR_BLUE_LIGHT
        "amber" -> WARN_AMBER
        else -> if (dark) GOLD else GOLD_LIGHT
    }
    val metrics = remember(item.title, item.body) { extractMetricChips(item) }
    val (ctaLabel, isPosterCta) = creatorCtaSpec(item)
    val shape = RoundedCornerShape(14.dp)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(
                width = 0.8.dp,
                color = if (isUnread) accent.copy(alpha = 0.36f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.24f),
                shape = shape,
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                modifier = Modifier.weight(1f).padding(end = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                CompactSemanticPill(
                    label = typeLabel,
                    textColor = accent,
                    bgColor = accent.copy(alpha = 0.14f),
                    borderColor = accent.copy(alpha = 0.28f),
                )
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = notificationTimeLabel(item.createdAt),
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f),
                    fontSize = 10.sp,
                    maxLines = 1,
                    softWrap = false,
                    style = tightNumStyle(),
                )
                UnreadTrailingDot(visible = isUnread)
            }
        }
        Text(
            text = trimDisplayCopy(item.title).ifBlank { typeLabel },
            color = MaterialTheme.colorScheme.onBackground,
            fontSize = 14.sp,
            lineHeight = 19.sp,
            fontWeight = if (isUnread) FontWeight.SemiBold else FontWeight.Medium,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        item.body?.takeIf { it.isNotBlank() && it != item.title }?.let { bodyText ->
            Text(
                text = trimDisplayCopy(bodyText),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 11.5.sp,
                lineHeight = 16.5.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        if (metrics.isNotEmpty()) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                val emerald = if (dark) EMERALD_DARK else EMERALD_LIGHT
                metrics.forEach { chip ->
                    CompactSemanticPill(
                        label = chip,
                        textColor = emerald,
                        bgColor = emerald.copy(alpha = 0.12f),
                    )
                }
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(7.dp))
                    .background(accent.copy(alpha = 0.13f))
                    .border(0.6.dp, accent.copy(alpha = 0.34f), RoundedCornerShape(7.dp))
                    .clickable(onClick = if (isPosterCta) onPoster else onClick)
                    .padding(horizontal = 8.dp, vertical = 3.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                if (isPosterCta) {
                    Icon(HeikaIcons.Sparkles, contentDescription = null, tint = accent, modifier = Modifier.size(11.dp))
                }
                Text(
                    text = ctaLabel,
                    color = accent,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    style = tightTextStyle(),
                )
                if (!isPosterCta) {
                    Icon(HeikaIcons.Forward, contentDescription = null, tint = accent, modifier = Modifier.size(11.dp))
                }
            }
        }
    }
}

/* ==================== Anti-Spam Folded Reward Card ==================== */

@Composable
private fun NotificationChevronDownIcon(
    color: Color,
    size: Dp = 13.dp,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val path = Path().apply {
            moveTo(w * 0.22f, h * 0.36f)
            lineTo(w * 0.50f, h * 0.66f)
            lineTo(w * 0.78f, h * 0.36f)
        }
        drawPath(
            path = path,
            color = color,
            style = Stroke(width = (w * 0.12f).coerceAtLeast(1.4f), cap = StrokeCap.Round, join = StrokeJoin.Round),
        )
    }
}

@Composable
private fun FoldedRewardsCard(
    items: List<HeikaNotification>,
    expanded: Boolean,
    reduceMotion: Boolean,
    onToggleExpand: () -> Unit,
    onOpenItem: (HeikaNotification) -> Unit,
    onPosterItem: (HeikaNotification) -> Unit,
) {
    val dark = LocalHeikaDark.current
    val hasUnread = items.any { it.readAt == null }
    val gold = if (dark) GOLD else GOLD_LIGHT
    val shape = RoundedCornerShape(14.dp)
    val backColor = if (dark) Color(0xFF20222E) else Color(0xFFF1F2F6)
    val backBorderColor = gold.copy(alpha = if (hasUnread) 0.30f else 0.20f)
    val chevronRotation by animateFloatAsState(
        targetValue = if (expanded) 180f else 0f,
        animationSpec = if (reduceMotion) tween(0) else tween(HeikaMotion.quick, easing = FastOutSlowInEasing),
        label = "notif-fold-chevron",
    )

    HeikaStackedDeck(
        items = items,
        expanded = expanded,
        backCardColor = backColor,
        backCardBorderColor = backBorderColor,
        cornerRadius = 14.dp,
        itemSpacing = 8.dp,
        frontContent = { count ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(shape)
                    .background(MaterialTheme.colorScheme.surface)
                    .border(
                        width = 0.8.dp,
                        color = if (hasUnread) gold.copy(alpha = 0.42f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.24f),
                        shape = shape,
                    )
                    .clickable(onClick = onToggleExpand)
                    .padding(horizontal = 12.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(RoundedCornerShape(9.dp))
                        .background(gold.copy(alpha = 0.14f)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.Sparkles, contentDescription = null, tint = gold, modifier = Modifier.size(16.dp))
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        CompactSemanticPill(
                            label = HeikaLocale.t("奖励折叠"),
                            textColor = gold,
                            bgColor = gold.copy(alpha = 0.14f),
                        )
                        HeikaAnimatedRedDot(
                            visible = hasUnread,
                            color = UNREAD_RED,
                            size = 6.dp,
                        )
                    }
                    Text(
                        text = HeikaLocale.t("当日连获 $count 项发文/卡包奖励"),
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text(
                        text = if (expanded) HeikaLocale.t("收起") else HeikaLocale.t("展开"),
                        color = gold,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        style = tightTextStyle(),
                    )
                    NotificationChevronDownIcon(
                        color = gold,
                        size = 13.dp,
                        modifier = Modifier.graphicsLayer { rotationZ = chevronRotation },
                    )
                }
            }
        },
        expandedItemContent = { _, child ->
            CreatorNotificationCard(
                item = child,
                onClick = { onOpenItem(child) },
                onPoster = { onPosterItem(child) },
            )
        },
    )
}

/* ==================== Anti-Spam Folded System/Moderation Card ==================== */

@Composable
private fun FoldedSystemCard(
    title: String,
    items: List<HeikaNotification>,
    expanded: Boolean,
    reduceMotion: Boolean,
    onToggleExpand: () -> Unit,
    onOpenItem: (HeikaNotification) -> Unit,
) {
    val dark = LocalHeikaDark.current
    val first = items.first()
    val hasUnread = items.any { it.readAt == null }
    val (tagLabel, tone) = systemSemanticTag(first)
    val accent = when (tone) {
        "red" -> UNREAD_RED
        "amber" -> WARN_AMBER
        "blue" -> if (dark) CREATOR_BLUE else CREATOR_BLUE_LIGHT
        else -> if (dark) GOLD else GOLD_LIGHT
    }
    val shape = RoundedCornerShape(14.dp)
    val backColor = if (dark) Color(0xFF20222E) else Color(0xFFF1F2F6)
    val backBorderColor = accent.copy(alpha = if (hasUnread) 0.30f else 0.20f)
    val chevronRotation by animateFloatAsState(
        targetValue = if (expanded) 180f else 0f,
        animationSpec = if (reduceMotion) tween(0) else tween(HeikaMotion.quick, easing = FastOutSlowInEasing),
        label = "notif-sys-fold-chevron",
    )

    HeikaStackedDeck(
        items = items,
        expanded = expanded,
        backCardColor = backColor,
        backCardBorderColor = backBorderColor,
        cornerRadius = 14.dp,
        itemSpacing = 8.dp,
        frontContent = { count ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(shape)
                    .background(MaterialTheme.colorScheme.surface)
                    .border(
                        width = 0.8.dp,
                        color = if (hasUnread) accent.copy(alpha = 0.38f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.24f),
                        shape = shape,
                    )
                    .clickable(onClick = onToggleExpand)
                    .padding(horizontal = 12.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        modifier = Modifier.weight(1f).padding(end = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        CompactSemanticPill(
                            label = tagLabel,
                            textColor = accent,
                            bgColor = accent.copy(alpha = 0.14f),
                            borderColor = accent.copy(alpha = 0.28f),
                        )
                        CompactSemanticPill(
                            label = HeikaLocale.t("$count 条合并"),
                            textColor = MaterialTheme.colorScheme.onSurfaceVariant,
                            bgColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.72f),
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = notificationTimeLabel(first.createdAt),
                            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f),
                            fontSize = 10.sp,
                            maxLines = 1,
                            softWrap = false,
                            style = tightNumStyle(),
                        )
                        UnreadTrailingDot(visible = hasUnread)
                    }
                }
                Text(
                    text = title.ifBlank { HeikaLocale.t("系统通知") },
                    color = MaterialTheme.colorScheme.onBackground,
                    fontSize = 14.sp,
                    lineHeight = 19.sp,
                    fontWeight = if (hasUnread) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = HeikaLocale.t("当日收到 $count 条同类通知"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f).padding(end = 8.dp),
                    )
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Text(
                            text = if (expanded) HeikaLocale.t("收起") else HeikaLocale.t("展开"),
                            color = accent,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            style = tightTextStyle(),
                        )
                        NotificationChevronDownIcon(
                            color = accent,
                            size = 13.dp,
                            modifier = Modifier.graphicsLayer { rotationZ = chevronRotation },
                        )
                    }
                }
            }
        },
        expandedItemContent = { _, child ->
            SystemNotificationCard(
                item = child,
                onClick = { onOpenItem(child) },
            )
        },
    )
}

private fun openNotificationSettings(context: Context) {
    val intent = android.content.Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
        .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, context.packageName)
    runCatching { context.startActivity(intent) }.onFailure {
        runCatching {
            context.startActivity(
                android.content.Intent(
                    android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    android.net.Uri.parse("package:${context.packageName}"),
                ),
            )
        }
    }
}

@Composable
fun SystemPermissionNotice(context: Context, refreshKey: Int = 0, onRequest: () -> Unit) {
    val enabled = remember(context, refreshKey) { NotificationManagerCompat.from(context).areNotificationsEnabled() }
    val channelEnabled = remember(context, refreshKey) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.getSystemService(NotificationManager::class.java).getNotificationChannel("heika-activity")?.importance != NotificationManager.IMPORTANCE_NONE
        } else {
            true
        }
    }
    if (!enabled || !channelEnabled) {
        Row(
            Modifier.fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(MaterialTheme.colorScheme.surface.copy(alpha = .82f))
                .border(0.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = .32f), RoundedCornerShape(14.dp))
                .clickable(onClick = onRequest)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier.size(30.dp).clip(RoundedCornerShape(9.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = .14f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(HeikaIcons.Notifications, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(16.dp))
            }
            Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                Text(HeikaLocale.t("系统通知未开启"), color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                Text(HeikaLocale.t("点击前往系统设置开启通知权限"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, modifier = Modifier.padding(top = 1.dp))
            }
            Text(HeikaLocale.t("去设置"), color = MaterialTheme.colorScheme.primary, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}
