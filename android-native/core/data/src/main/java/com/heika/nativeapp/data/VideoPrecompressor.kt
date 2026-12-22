package com.heika.nativeapp.data

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import java.io.File
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/**
 * Android 端 Media3 Transformer 硬件视频预压缩。
 *
 * - 对 >8MB 或高码率/高分辨率视频在上传前使用本机 MediaCodec 硬编为 H.264/AAC ≤720p 短边 MP4；
 * - 服务端收到后自动命中 zero-reencode 快速通道，极大减轻服务端 CPU 负担；
 * - 若视频本身已足够紧凑，或压缩失败/体积未明显缩小，无缝回退原文件，不阻断上传。
 */
@UnstableApi
internal object VideoPrecompressor {
    private const val MIN_BYTES_TO_COMPRESS = 8L * 1024L * 1024L // 8 MB
    private const val MAX_SHORT_SIDE = 720
    private const val MAX_COMPACT_LONG_EDGE = 1280
    private const val MAX_COMPACT_BITRATE = 2_100_000L
    private const val TARGET_BITRATE = 1_500_000

    data class Output(
        val file: File,
        val shouldDeleteAfterUpload: Boolean,
    )

    suspend fun precompressIfNeeded(
        context: Context,
        inputFile: File,
        onProgress: (Int) -> Unit = {},
    ): Output {
        val originalBytes = inputFile.length()
        if (originalBytes < MIN_BYTES_TO_COMPRESS) {
            return Output(inputFile, shouldDeleteAfterUpload = false)
        }

        // 读取基础元信息：若已是 ≤1280px 且码率 ≤2.1Mbps 的 MP4，直接走原片上传
        var width = 0
        var height = 0
        var bitrate = 0L
        var mime = ""
        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(inputFile.absolutePath)
            width = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
            height = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
            bitrate = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE)?.toLongOrNull() ?: 0L
            mime = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_MIMETYPE).orEmpty().lowercase()
        } catch (_: Throwable) {
            // 读取失败继续尝试 Transformer
        } finally {
            runCatching { retriever.release() }
        }

        val longEdge = maxOf(width, height)
        val shortSide = minOf(width, height)
        if (
            mime.contains("mp4") &&
            longEdge in 1..MAX_COMPACT_LONG_EDGE &&
            bitrate in 1..MAX_COMPACT_BITRATE
        ) {
            return Output(inputFile, shouldDeleteAfterUpload = false)
        }

        val outFile = File(context.cacheDir, "heika_vpre_${System.currentTimeMillis()}.mp4")
        val targetHeight = if (height > MAX_SHORT_SIDE && width >= height) {
            MAX_SHORT_SIDE
        } else if (width > MAX_SHORT_SIDE && height > width) {
            // 竖屏按短边 720p 等比计算高度（且保持偶数）
            val scaledH = ((height.toLong() * MAX_SHORT_SIDE) / width).toInt().coerceAtMost(MAX_COMPACT_LONG_EDGE)
            if (scaledH % 2 == 0) scaledH else scaledH - 1
        } else {
            0
        }
        val ok = runCatching {
            runTransformer(context, inputFile, outFile, targetHeight, onProgress)
        }.getOrDefault(false)

        if (ok && outFile.exists() && outFile.length() > 0L && outFile.length() < (originalBytes * 0.92).toLong()) {
            return Output(outFile, shouldDeleteAfterUpload = true)
        }
        runCatching { outFile.delete() }
        return Output(inputFile, shouldDeleteAfterUpload = false)
    }

    private suspend fun runTransformer(
        context: Context,
        inputFile: File,
        outputFile: File,
        targetHeight: Int,
        onProgress: (Int) -> Unit,
    ): Boolean = suspendCancellableCoroutine { cont ->
        val mainHandler = Handler(Looper.getMainLooper())
        var transformerRef: Transformer? = null
        var stopped = false

        val progressHolder = ProgressHolder()
        val pollRunnable = object : Runnable {
            override fun run() {
                if (stopped) return
                val t = transformerRef ?: return
                val state = runCatching { t.getProgress(progressHolder) }.getOrDefault(Transformer.PROGRESS_STATE_NOT_STARTED)
                if (state == Transformer.PROGRESS_STATE_AVAILABLE) {
                    onProgress(progressHolder.progress.coerceIn(0, 100))
                }
                mainHandler.postDelayed(this, 250L)
            }
        }

        mainHandler.post {
            try {
                val encoderFactory = DefaultEncoderFactory.Builder(context)
                    .setRequestedVideoEncoderSettings(
                        VideoEncoderSettings.Builder()
                            .setBitrate(TARGET_BITRATE)
                            .build()
                    )
                    .setEnableFallback(true)
                    .build()

                val transformer = Transformer.Builder(context)
                    .setVideoMimeType(MimeTypes.VIDEO_H264)
                    .setAudioMimeType(MimeTypes.AUDIO_AAC)
                    .setEncoderFactory(encoderFactory)
                    .addListener(object : Transformer.Listener {
                        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                            stopped = true
                            mainHandler.removeCallbacks(pollRunnable)
                            onProgress(100)
                            if (cont.isActive) cont.resume(true)
                        }

                        override fun onError(
                            composition: Composition,
                            exportResult: ExportResult,
                            exportException: ExportException,
                        ) {
                            stopped = true
                            mainHandler.removeCallbacks(pollRunnable)
                            if (cont.isActive) cont.resume(false)
                        }
                    })
                    .build()

                transformerRef = transformer

                val videoEffects: List<Effect> = if (targetHeight > 0) {
                    listOf(Presentation.createForHeight(targetHeight))
                } else {
                    emptyList()
                }

                val editedItem = EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(inputFile)))
                    .setEffects(Effects(emptyList(), videoEffects))
                    .build()

                transformer.start(editedItem, outputFile.absolutePath)
                mainHandler.postDelayed(pollRunnable, 250L)
            } catch (_: Throwable) {
                stopped = true
                mainHandler.removeCallbacks(pollRunnable)
                if (cont.isActive) cont.resume(false)
            }
        }

        cont.invokeOnCancellation {
            stopped = true
            mainHandler.post {
                mainHandler.removeCallbacks(pollRunnable)
                runCatching { transformerRef?.cancel() }
                runCatching { outputFile.delete() }
            }
        }
    }
}
