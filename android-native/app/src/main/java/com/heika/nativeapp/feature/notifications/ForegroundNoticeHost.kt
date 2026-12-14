package com.heika.nativeapp.feature.notifications

import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaNotice
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.LocalHeikaDark
import androidx.compose.animation.EnterExitState
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.core.animateDp
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.chrisbanes.haze.HazeState
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import com.heika.nativeapp.data.HeikaNotification
import kotlinx.coroutines.delay

@Composable
fun ForegroundNoticeHost(
    modifier: Modifier = Modifier,
    hazeState: HazeState? = null,
    onVisibleChanged: (Boolean) -> Unit = {},
    onOpen: (HeikaNotification) -> Unit,
    viewModel: ForegroundNotificationsViewModel = hiltViewModel(),
) {
    val lifecycleOwner = LocalLifecycleOwner.current
    val state by viewModel.state.collectAsStateWithLifecycle()
    val transientQueue = remember { mutableStateListOf<HeikaNotice>() }
    val transient = transientQueue.firstOrNull()
    val foreground = if (transient == null) state.current else null
    val visible = transient != null || foreground != null
    LaunchedEffect(visible) { onVisibleChanged(visible) }

    LaunchedEffect(lifecycleOwner) {
        lifecycleOwner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                viewModel.pollForeground()
                delay(POLL_INTERVAL_MS)
            }
        }
    }
    LaunchedEffect(Unit) {
        HeikaNoticeBus.events.collect { event ->
            if (event.kind == HeikaNoticeKind.SELECTION) {
                // Replace a pending selection message instead of replaying stale filter choices.
                transientQueue.removeAll { it.kind == HeikaNoticeKind.SELECTION }
            }
            if (transientQueue.none { it.id == event.id }) {
                transientQueue.add(event)
                if (transientQueue.size > 4) transientQueue.removeAt(1.coerceAtMost(transientQueue.lastIndex))
            }
        }
    }
    LaunchedEffect(transient?.id, foreground?.id) {
        if (transient != null) {
            delay(if (transient.kind == HeikaNoticeKind.SELECTION) SELECTION_DISMISS_MS else TRANSIENT_DISMISS_MS)
            transientQueue.removeAll { it.id == transient.id }
        } else if (foreground != null) {
            delay(AUTO_DISMISS_MS)
            viewModel.dismiss(foreground.id)
        }
    }

    AnimatedVisibility(
        visible = visible,
        modifier = modifier,
        enter = slideInVertically(tween(220)) { -it / 2 } + fadeIn(tween(200)),
        exit = slideOutVertically(tween(180)) { -it / 2 } + fadeOut(tween(160)),
    ) {
        val blurRadius by transition.animateDp(label = "notice-blur") { state -> if (state == EnterExitState.Visible) 16.dp else 0.dp }
        val surfaceAlpha by transition.animateFloat(label = "notice-glass-alpha") { state -> if (state == EnterExitState.Visible) 1f else 0f }
        val isDark = LocalHeikaDark.current
        val isSelection = transient?.kind == HeikaNoticeKind.SELECTION
        val shape = if (transient != null) CircleShape else RoundedCornerShape(20.dp)
        val surface = if (isDark) com.heika.nativeapp.ui.HeikaAppleGlass.DarkSurface else com.heika.nativeapp.ui.HeikaAppleGlass.LightSurface
        HeikaLiquidGlassBox(
            hazeState = hazeState,
            modifier = Modifier
                .wrapContentWidth()
                .widthIn(max = if (foreground != null) 332.dp else 290.dp)
                .graphicsLayer { alpha = surfaceAlpha },
            tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
            shape = shape,
            glassColor = surface,
            tintAlpha = if (isDark) .68f else .82f,
            blurRadius = blurRadius,
            refractionHeight = 5.dp,
            refractionAmount = 6.dp,
            dispersionAmount = 0.8.dp,
            vibrancy = 1.10f,
            shadowElevation = 6.dp,
        ) {
            transient?.let { item ->
                val icon = when (item.kind) {
                    HeikaNoticeKind.SUCCESS -> HeikaIcons.Check
                    HeikaNoticeKind.SELECTION -> HeikaIcons.Check
                    HeikaNoticeKind.ERROR -> HeikaIcons.Warning
                    HeikaNoticeKind.WARNING -> HeikaIcons.Warning
                    HeikaNoticeKind.INFO -> HeikaIcons.Notifications
                }
                val iconTint = if (item.kind == HeikaNoticeKind.ERROR) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onBackground
                Row(
                    Modifier.padding(
                        start = 12.dp,
                        end = if (isSelection) 14.dp else 6.dp,
                        top = 7.dp,
                        bottom = 7.dp,
                    ),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(icon, null, tint = iconTint, modifier = Modifier.size(15.dp))
                    Text(
                        item.message,
                        Modifier.padding(start = 7.dp),
                        color = MaterialTheme.colorScheme.onSurface,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (!isSelection) {
                        IconButton(onClick = { transientQueue.removeAll { it.id == item.id } }, modifier = Modifier.padding(start = 2.dp).size(26.dp)) {
                            Icon(HeikaIcons.Close, contentDescription = "关闭通知", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(13.dp))
                        }
                    }
                }
            }
            foreground?.let { item ->
                Row(
                    Modifier
                        .widthIn(min = 220.dp)
                        .clickable {
                            viewModel.markReadAndDismiss(item.id)
                            onOpen(item)
                        }
                        .padding(start = 13.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(HeikaIcons.Notifications, contentDescription = null, tint = MaterialTheme.colorScheme.onBackground, modifier = Modifier.size(17.dp))
                    Column(Modifier.weight(1f, fill = false).padding(horizontal = 9.dp)) {
                        Text(item.title.ifBlank { noticeTitle(item.type) }, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        val body = listOfNotNull(item.actorName.takeIf(String::isNotBlank), item.postTitle).joinToString(" · ").ifBlank { "黑卡有一条新动态" }
                        Text(body, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 1.dp))
                    }
                    IconButton(onClick = { viewModel.dismiss(item.id) }, modifier = Modifier.size(28.dp)) {
                        Icon(HeikaIcons.Close, contentDescription = "关闭通知", tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(14.dp))
                    }
                }
            }
        }
    }
}

private fun noticeTitle(type: String): String = when (type) {
    "comment" -> "收到一条评论"
    "reply" -> "收到一条回复"
    "like" -> "收到一个赞"
    "follow" -> "新增关注"
    "message" -> "收到一条私信"
    else -> "HEIKA 有新动态"
}

private const val POLL_INTERVAL_MS = 30_000L
private const val AUTO_DISMISS_MS = 5_500L
private const val TRANSIENT_DISMISS_MS = 2_800L
private const val SELECTION_DISMISS_MS = 1_500L
