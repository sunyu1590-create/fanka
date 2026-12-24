package com.heika.nativeapp.feature.apps

import android.net.Uri
import android.view.LayoutInflater
import androidx.annotation.OptIn
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.heika.nativeapp.core.ui.R as CoreUiR

private val VIDEO_EXT_REGEX = Regex("\\.(mp4|webm|m4v|mov)(?:[?&#]|$)", RegexOption.IGNORE_CASE)

/** 判断应用截图/媒体地址是否为静态 MP4/WebM 动图视频（兼容直链与 /api/v1/media?path=...）。 */
internal fun isAppVideoUrl(url: String?): Boolean {
    val trimmed = url?.trim().orEmpty()
    if (trimmed.isEmpty()) return false
    if (VIDEO_EXT_REGEX.containsMatchIn(trimmed)) return true
    return runCatching {
        val uri = Uri.parse(trimmed)
        val pathParam = uri.getQueryParameter("path").orEmpty()
        val decoded = Uri.decode(pathParam)
        VIDEO_EXT_REGEX.containsMatchIn(decoded) || VIDEO_EXT_REGEX.containsMatchIn(uri.path.orEmpty())
    }.getOrDefault(false)
}

/** 详情页画廊内嵌静音循环动图播放器（仅当前可见项播放，滑走或退后台自动暂停，TextureView 保留圆角裁切）。 */
@OptIn(UnstableApi::class)
@Composable
internal fun AnimatedScreenshotPlayer(
    url: String,
    isActive: Boolean,
    onAspectRatio: (Float) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var failed by remember(url) { mutableStateOf(false) }

    val player = remember(url) {
        runCatching {
            ExoPlayer.Builder(context).build().apply {
                setMediaItem(MediaItem.fromUri(url))
                repeatMode = Player.REPEAT_MODE_ONE
                volume = 0f
                playWhenReady = false
                prepare()
            }
        }.getOrNull()
    }

    DisposableEffect(player) {
        if (player == null) {
            failed = true
            return@DisposableEffect onDispose { }
        }
        val listener = object : Player.Listener {
            override fun onVideoSizeChanged(videoSize: VideoSize) {
                if (videoSize.width > 0 && videoSize.height > 0) {
                    val ratio = (videoSize.width.toFloat() / videoSize.height.toFloat()).coerceIn(0.45f, 2.2f)
                    onAspectRatio(ratio)
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                failed = true
            }
        }
        player.addListener(listener)
        onDispose {
            player.removeListener(listener)
            player.release()
        }
    }

    LaunchedEffect(player, isActive, failed) {
        if (player == null || failed) return@LaunchedEffect
        player.volume = 0f
        if (isActive) {
            runCatching { player.play() }.onFailure { failed = true }
        } else {
            player.pause()
        }
    }

    DisposableEffect(lifecycleOwner, player, isActive) {
        if (player == null) return@DisposableEffect onDispose { }
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_PAUSE, Lifecycle.Event.ON_STOP -> player.pause()
                Lifecycle.Event.ON_RESUME -> if (isActive && !failed) runCatching { player.play() }
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    if (player == null || failed) {
        Box(modifier = modifier.fillMaxSize().background(Color(0xEB0E1015)))
        return
    }

    AndroidView(
        modifier = modifier.fillMaxSize(),
        factory = { ctx ->
            val view = LayoutInflater.from(ctx)
                .inflate(CoreUiR.layout.view_banner_player, null) as PlayerView
            view.useController = false
            view.setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER)
            view.resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
            view.player = player
            view
        },
        update = { view ->
            if (view.player !== player) view.player = player
            view.resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
        },
    )
}
