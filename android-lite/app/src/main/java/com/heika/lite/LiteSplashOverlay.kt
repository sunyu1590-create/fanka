package com.heika.lite

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Outline
import android.graphics.SurfaceTexture
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.view.ViewOutlineProvider
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import java.io.File
import kotlin.math.ceil

/**
 * 轻量版全屏开屏视图（零第三方依赖）：
 * - 图片模式：ImageView CENTER_CROP 秒开；
 * - 视频模式：TextureView + 系统 MediaPlayer（静音不抢音频焦点、封面垫底防黑屏、等比居中裁切）；
 * - 复刻原生版上滑 + 微缩 + 动态圆角 + 淡出退场动画。
 */
@SuppressLint("ViewConstructor")
internal class LiteSplashOverlay(
    context: Context,
    private val splash: LiteReadySplash,
    initialTopInsetPx: Int,
    private val onNavigateTarget: (String) -> Unit,
    private val onFinished: () -> Unit,
) : FrameLayout(context) {

    private val density = resources.displayMetrics.density
    private val mainHandler = Handler(Looper.getMainLooper())
    private val liftInterpolator = PathInterpolator(0.32f, 0f, 0.18f, 1f)

    private var topInsetPx: Int = initialTopInsetPx
    private var remainingMs: Long = splash.durationMs
    private var muted: Boolean = splash.videoMutedDefault
    private var exiting: Boolean = false
    private var released: Boolean = false
    private var hostPaused: Boolean = false
    private var firstFrameShown: Boolean = false

    private var mediaPlayer: MediaPlayer? = null
    private var mediaPrepared: Boolean = false
    private var videoSurface: Surface? = null
    private var textureView: TextureView? = null
    private var posterView: ImageView? = null
    private var muteButton: TextView? = null
    private var skipButton: TextView? = null
    private var exitAnimator: ValueAnimator? = null
    private var cornerRadiusPx: Float = 0f
    private var videoWidth: Int = 0
    private var videoHeight: Int = 0
    private var decodedBitmap: Bitmap? = null

    private val tickRunnable = object : Runnable {
        override fun run() {
            if (exiting || released || hostPaused) return
            remainingMs = (remainingMs - TICK_MS).coerceAtLeast(0L)
            updateSkipText()
            if (remainingMs <= 0L) {
                triggerDismiss()
            } else {
                mainHandler.postDelayed(this, TICK_MS)
            }
        }
    }

    private val posterFallbackRunnable = Runnable {
        hidePosterSafely()
    }

    init {
        isClickable = true
        isFocusable = true
        alpha = 0f
        setBackgroundColor(Color.parseColor("#0D0F13"))
        outlineProvider = object : ViewOutlineProvider() {
            override fun getOutline(view: View, outline: Outline) {
                outline.setRoundRect(0, 0, view.width, view.height, cornerRadiusPx)
            }
        }
        clipToOutline = false

        setOnClickListener {
            val target = splash.targetUrl
            if (!target.isNullOrBlank() && !exiting) {
                onNavigateTarget(target)
                triggerDismiss()
            } else if (!exiting) {
                triggerDismiss()
            }
        }

        val ready = if (splash.mediaType == "video") {
            setupVideoContent()
        } else {
            setupImageContent()
        }

        if (ready) {
            if (splash.skipEnabled) setupSkipButton()
            LiteSplashStore.markShown(context, itemId = splash.itemId)
            animate().alpha(1f).setDuration(260L).start()
            mainHandler.postDelayed(tickRunnable, TICK_MS)
        } else {
            mainHandler.post { finishImmediately() }
        }
    }

    fun applyTopInset(topPx: Int) {
        if (topInsetPx == topPx) return
        topInsetPx = topPx
        val marginTop = topInsetPx + dp(12)
        (muteButton?.layoutParams as? LayoutParams)?.let { lp ->
            lp.topMargin = marginTop
            muteButton?.layoutParams = lp
        }
        (skipButton?.layoutParams as? LayoutParams)?.let { lp ->
            lp.topMargin = marginTop
            skipButton?.layoutParams = lp
        }
    }

    fun onHostPause() {
        hostPaused = true
        mainHandler.removeCallbacks(tickRunnable)
        runCatching {
            val player = mediaPlayer
            if (player != null && player.isPlaying) {
                player.pause()
            }
        }
    }

    fun onHostResume() {
        if (!hostPaused) return
        hostPaused = false
        if (exiting || released) return
        if (mediaPrepared) {
            runCatching {
                mediaPlayer?.let { player ->
                    if (!player.isPlaying) player.start()
                }
            }
        }
        mainHandler.removeCallbacks(tickRunnable)
        mainHandler.postDelayed(tickRunnable, TICK_MS)
    }

    fun release() {
        if (released) return
        released = true
        mainHandler.removeCallbacks(tickRunnable)
        mainHandler.removeCallbacks(posterFallbackRunnable)
        exitAnimator?.cancel()
        exitAnimator = null
        animate().cancel()
        releasePlayer()
        posterView?.setImageDrawable(null)
        posterView = null
        decodedBitmap?.let { bmp ->
            if (!bmp.isRecycled) runCatching { bmp.recycle() }
        }
        decodedBitmap = null
    }

    private fun setupImageContent(): Boolean {
        val bmp = decodeSampledBitmap(splash.mediaFile) ?: return false
        decodedBitmap = bmp
        val img = ImageView(context).apply {
            scaleType = ImageView.ScaleType.CENTER_CROP
            setImageBitmap(bmp)
        }
        addView(img, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        posterView = img
        return true
    }

    private fun setupVideoContent(): Boolean {
        if (!splash.mediaFile.exists() || splash.mediaFile.length() <= 0L) return false

        val tv = TextureView(context).apply {
            isOpaque = true
            surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
                    startVideoPlayback(surface)
                }

                override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
                    applyCenterCropMatrix()
                }

                override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
                    releasePlayer()
                    return true
                }

                override fun onSurfaceTextureUpdated(surface: SurfaceTexture) = Unit
            }
        }
        textureView = tv
        addView(tv, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))

        // 首帧封面垫底：第 0ms 立即可见，首帧渲染后平滑淡出，杜绝黑屏闪烁
        val posterFile = splash.posterFile
        if (posterFile != null && posterFile.exists()) {
            val bmp = decodeSampledBitmap(posterFile)
            if (bmp != null) {
                decodedBitmap = bmp
                val iv = ImageView(context).apply {
                    scaleType = ImageView.ScaleType.CENTER_CROP
                    setImageBitmap(bmp)
                }
                addView(iv, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
                posterView = iv
            }
        }

        setupMuteButton()
        return true
    }

    private fun startVideoPlayback(surfaceTexture: SurfaceTexture) {
        if (released || exiting) return
        releasePlayer()
        val surface = Surface(surfaceTexture)
        videoSurface = surface
        val player = MediaPlayer()
        mediaPlayer = player

        val started = runCatching {
            player.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE)
                    .build()
            )
            player.setDataSource(splash.mediaFile.absolutePath)
            player.setSurface(surface)
            val vol = if (muted) 0f else 1f
            player.setVolume(vol, vol)
            player.isLooping = !splash.videoPlayUntilEnd

            player.setOnVideoSizeChangedListener { _, width, height ->
                videoWidth = width
                videoHeight = height
                applyCenterCropMatrix()
            }
            player.setOnInfoListener { _, what, _ ->
                if (what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) {
                    firstFrameShown = true
                    mainHandler.removeCallbacks(posterFallbackRunnable)
                    hidePosterSafely()
                }
                false
            }
            player.setOnCompletionListener {
                if (splash.videoPlayUntilEnd) {
                    mainHandler.post { triggerDismiss() }
                }
            }
            player.setOnErrorListener { _, _, _ ->
                mainHandler.post { triggerDismiss() }
                true
            }
            player.setOnPreparedListener { mp ->
                if (released || exiting) return@setOnPreparedListener
                mediaPrepared = true
                videoWidth = mp.videoWidth
                videoHeight = mp.videoHeight
                applyCenterCropMatrix()
                val currentVol = if (muted) 0f else 1f
                mp.setVolume(currentVol, currentVol)
                mp.isLooping = !splash.videoPlayUntilEnd
                if (!hostPaused) {
                    runCatching { mp.start() }
                    if (!firstFrameShown) {
                        // 兜底：部分机型可能不回调 MEDIA_INFO_VIDEO_RENDERING_START
                        mainHandler.postDelayed(posterFallbackRunnable, 280L)
                    }
                }
            }
            player.prepareAsync()
        }.isSuccess

        if (!started) {
            releasePlayer()
            triggerDismiss()
        }
    }

    private fun hidePosterSafely() {
        val iv = posterView ?: return
        if (iv.visibility != View.VISIBLE) return
        iv.animate()
            .alpha(0f)
            .setDuration(140L)
            .withEndAction { iv.visibility = View.GONE }
            .start()
    }

    private fun applyCenterCropMatrix() {
        val tv = textureView ?: return
        val viewW = tv.width
        val viewH = tv.height
        if (viewW <= 0 || viewH <= 0 || videoWidth <= 0 || videoHeight <= 0) return

        val viewRatio = viewW.toFloat() / viewH.toFloat()
        val videoRatio = videoWidth.toFloat() / videoHeight.toFloat()
        val scaleX: Float
        val scaleY: Float
        if (videoRatio > viewRatio) {
            scaleX = videoRatio / viewRatio
            scaleY = 1f
        } else {
            scaleX = 1f
            scaleY = viewRatio / videoRatio
        }
        val matrix = Matrix().apply {
            setScale(scaleX, scaleY, viewW / 2f, viewH / 2f)
        }
        tv.setTransform(matrix)
    }

    private fun releasePlayer() {
        mediaPrepared = false
        val player = mediaPlayer
        mediaPlayer = null
        if (player != null) {
            runCatching {
                player.setOnPreparedListener(null)
                player.setOnCompletionListener(null)
                player.setOnErrorListener(null)
                player.setOnInfoListener(null)
                player.setOnVideoSizeChangedListener(null)
                if (player.isPlaying) player.stop()
            }
            runCatching { player.reset() }
            runCatching { player.release() }
        }
        val surface = videoSurface
        videoSurface = null
        if (surface != null) {
            runCatching { surface.release() }
        }
    }

    private fun setupMuteButton() {
        val pill = TextView(context).apply {
            text = if (muted) "静音" else "有声"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            includeFontPadding = false
            setPadding(dp(12), dp(6), dp(12), dp(6))
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 999f
                setColor(Color.parseColor("#70000000"))
                setStroke(dp(1).coerceAtLeast(1), Color.parseColor("#2EFFFFFF"))
            }
            setOnClickListener {
                muted = !muted
                text = if (muted) "静音" else "有声"
                val vol = if (muted) 0f else 1f
                runCatching { mediaPlayer?.setVolume(vol, vol) }
            }
        }
        val params = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply {
            gravity = Gravity.TOP or Gravity.START
            marginStart = dp(16)
            topMargin = topInsetPx + dp(12)
        }
        addView(pill, params)
        muteButton = pill
    }

    private fun setupSkipButton() {
        val pill = TextView(context).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            includeFontPadding = false
            alpha = 0.95f
            setPadding(dp(13), dp(6), dp(13), dp(6))
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 999f
                setColor(Color.parseColor("#7A000000"))
                setStroke(dp(1).coerceAtLeast(1), Color.parseColor("#33FFFFFF"))
            }
            setOnClickListener { triggerDismiss() }
        }
        val params = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply {
            gravity = Gravity.TOP or Gravity.END
            marginEnd = dp(16)
            topMargin = topInsetPx + dp(12)
        }
        addView(pill, params)
        skipButton = pill
        updateSkipText()
    }

    private fun updateSkipText() {
        val sec = ceil(remainingMs / 1000.0).toInt().coerceAtLeast(1)
        skipButton?.text = "跳过 ${sec}s"
    }

    private fun triggerDismiss() {
        if (exiting || released) return
        exiting = true
        mainHandler.removeCallbacks(tickRunnable)
        mainHandler.removeCallbacks(posterFallbackRunnable)
        animate().cancel()

        val startAlpha = alpha.coerceIn(0f, 1f)
        val viewHeight = height.takeIf { it > 0 } ?: resources.displayMetrics.heightPixels
        val maxCornerPx = 26f * density
        clipToOutline = true

        exitAnimator = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 360L
            interpolator = liftInterpolator
            addUpdateListener { anim ->
                val p = anim.animatedValue as Float
                translationY = -viewHeight * 1.04f * p
                scaleX = 1f - 0.03f * p
                scaleY = 1f - 0.02f * p
                cornerRadiusPx = maxCornerPx * (p * 2.2f).coerceIn(0f, 1f)
                invalidateOutline()
                val tailAlpha = 1f - ((p - 0.55f) / 0.45f).coerceIn(0f, 1f)
                alpha = startAlpha * tailAlpha
                if (p >= 1f) {
                    finishImmediately()
                }
            }
            start()
        }
    }

    private fun finishImmediately() {
        if (released) return
        release()
        onFinished()
    }

    private fun decodeSampledBitmap(file: File): Bitmap? = runCatching {
        if (!file.exists() || file.length() <= 0L) return@runCatching null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, bounds)
        val maxW = resources.displayMetrics.widthPixels.coerceAtLeast(720) * 2
        val maxH = resources.displayMetrics.heightPixels.coerceAtLeast(1280) * 2
        var sample = 1
        while (bounds.outWidth / sample > maxW || bounds.outHeight / sample > maxH) {
            sample *= 2
        }
        val opts = BitmapFactory.Options().apply { inSampleSize = sample }
        BitmapFactory.decodeFile(file.absolutePath, opts)
    }.getOrNull()

    private fun dp(value: Int): Int = (value * density).toInt()

    private companion object {
        const val TICK_MS = 100L
    }
}
