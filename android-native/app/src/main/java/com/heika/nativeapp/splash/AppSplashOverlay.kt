package com.heika.nativeapp.splash

import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.view.ViewGroup
import androidx.annotation.OptIn
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import kotlinx.coroutines.delay
import kotlin.math.ceil

@OptIn(UnstableApi::class)
@Composable
fun AppSplashOverlay(
    splash: ReadySplash,
    onContentReady: () -> Unit = {},
    onExitStart: () -> Unit = {},
    onDismiss: () -> Unit,
    onNavigateTarget: (String) -> Unit,
) {
    val context = LocalContext.current
    var exiting by remember { mutableStateOf(false) }
    var remainingMs by remember(splash) { mutableLongStateOf(splash.durationMs) }
    var muted by remember(splash) { mutableStateOf(splash.videoMutedDefault) }
    var firstFrameRendered by remember(splash) { mutableStateOf(false) }

    val triggerDismiss: () -> Unit = remember(onDismiss, onExitStart) {
        {
            if (!exiting) {
                exiting = true
                onExitStart()
            }
        }
    }

    val liftEasing = remember { CubicBezierEasing(0.32f, 0f, 0.18f, 1f) }
    val exitProgress by animateFloatAsState(
        targetValue = if (exiting) 1f else 0f,
        animationSpec = tween(durationMillis = 360, easing = liftEasing),
        label = "splashLiftExit",
    )

    LaunchedEffect(exiting) {
        if (exiting) {
            delay(380L)
            onDismiss()
        }
    }

    // 倒计时兜底（图片到点退场；视频以最长时长作为上限，防止异常卡住）
    LaunchedEffect(splash) {
        AppSplashStore.markShown(context)
        val step = 100L
        while (remainingMs > 0L && !exiting) {
            delay(step)
            remainingMs = (remainingMs - step).coerceAtLeast(0L)
        }
        triggerDismiss()
    }

    val staticBitmap = remember(splash.mediaFile, splash.posterFile, splash.mediaType) {
        val targetFile = if (splash.mediaType == "video") splash.posterFile else splash.mediaFile
        targetFile?.takeIf { it.exists() }?.let { file ->
            runCatching { BitmapFactory.decodeFile(file.absolutePath)?.asImageBitmap() }.getOrNull()
        }
    }

    var readyNotified by remember(splash) { mutableStateOf(false) }
    val contentVisualReady = if (splash.mediaType == "video") {
        staticBitmap != null || firstFrameRendered
    } else {
        true
    }
    if (contentVisualReady && !readyNotified) {
        SideEffect {
            if (!readyNotified) {
                readyNotified = true
                onContentReady()
            }
        }
    }

    var entered by remember(splash) { mutableStateOf(false) }
    LaunchedEffect(splash) {
        entered = true
    }
    val enterAlpha by animateFloatAsState(
        targetValue = if (entered) 1f else 0f,
        animationSpec = tween(durationMillis = 260),
        label = "splashFadeEnter",
    )

    val exitCornerDp = (26f * (exitProgress * 2.2f).coerceIn(0f, 1f)).dp
    val exitBlurDp = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && exitProgress > 0.01f) {
        (exitProgress * 10f).dp
    } else 0.dp
    val exitTailAlpha = 1f - ((exitProgress - 0.55f) / 0.45f).coerceIn(0f, 1f)

    Box(
        modifier = Modifier
            .fillMaxSize()
            .graphicsLayer {
                translationY = -size.height * 1.04f * exitProgress
                scaleX = 1f - 0.03f * exitProgress
                scaleY = 1f - 0.02f * exitProgress
                alpha = enterAlpha * exitTailAlpha
            }
            .let { m -> if (exitCornerDp > 0.dp) m.clip(RoundedCornerShape(exitCornerDp)) else m }
            .let { m -> if (exitBlurDp > 0.dp) m.blur(exitBlurDp) else m }
            .background(Color(0xFF0D0F13))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
            ) {
                val target = splash.targetUrl
                if (!target.isNullOrBlank()) {
                    onNavigateTarget(target)
                    triggerDismiss()
                }
            },
    ) {
        if (splash.mediaType == "video") {
            val player = remember(splash.mediaFile) {
                val audioAttrs = AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                    .build()
                ExoPlayer.Builder(context)
                    // 绝不抢占系统音频焦点，避免打断用户正在听的音乐
                    .setAudioAttributes(audioAttrs, false)
                    .build()
                    .apply {
                        setMediaItem(MediaItem.fromUri(Uri.fromFile(splash.mediaFile)))
                        volume = if (splash.videoMutedDefault) 0f else 1f
                        repeatMode = if (splash.videoPlayUntilEnd) Player.REPEAT_MODE_OFF else Player.REPEAT_MODE_ONE
                        playWhenReady = true
                        prepare()
                    }
            }

            LaunchedEffect(muted, player) {
                player.volume = if (muted) 0f else 1f
            }

            DisposableEffect(player) {
                val listener = object : Player.Listener {
                    override fun onRenderedFirstFrame() {
                        firstFrameRendered = true
                    }

                    override fun onPlaybackStateChanged(playbackState: Int) {
                        if (playbackState == Player.STATE_ENDED && splash.videoPlayUntilEnd) {
                            triggerDismiss()
                        }
                    }

                    override fun onPlayerError(error: PlaybackException) {
                        triggerDismiss()
                    }
                }
                player.addListener(listener)
                onDispose {
                    player.removeListener(listener)
                    player.release()
                }
            }

            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx ->
                    PlayerView(ctx).apply {
                        useController = false
                        resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                        layoutParams = ViewGroup.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT,
                        )
                        setShutterBackgroundColor(android.graphics.Color.TRANSPARENT)
                        this.player = player
                    }
                },
                update = { view ->
                    if (view.player !== player) view.player = player
                },
            )

            // 首帧静图垫底：第 0ms 立即展示，ExoPlayer 渲染出真实第一帧瞬间无缝隐去，彻底消除黑屏闪烁
            if (staticBitmap != null && !firstFrameRendered) {
                Image(
                    bitmap = staticBitmap,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            }

            // 左上角轻量化静音切换胶囊
            Box(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .statusBarsPadding()
                    .padding(start = 16.dp, top = 12.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color.Black.copy(alpha = 0.44f))
                    .border(0.8.dp, Color.White.copy(alpha = 0.18f), RoundedCornerShape(999.dp))
                    .clickable { muted = !muted }
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            ) {
                Text(
                    text = if (muted) "静音" else "有声",
                    color = Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                )
            }
        } else if (staticBitmap != null) {
            Image(
                bitmap = staticBitmap,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        }

        if (splash.skipEnabled) {
            val sec = ceil(remainingMs / 1000.0).toInt().coerceAtLeast(1)
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .statusBarsPadding()
                    .padding(end = 16.dp, top = 12.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color.Black.copy(alpha = 0.48f))
                    .border(0.8.dp, Color.White.copy(alpha = 0.20f), RoundedCornerShape(999.dp))
                    .clickable { triggerDismiss() }
                    .padding(horizontal = 13.dp, vertical = 6.dp),
            ) {
                Text(
                    text = "跳过 ${sec}s",
                    color = Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.alpha(0.95f),
                )
            }
        }
    }
}
