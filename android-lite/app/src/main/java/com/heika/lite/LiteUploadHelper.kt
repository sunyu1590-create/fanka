package com.heika.lite

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.MediaStore
import android.webkit.WebChromeClient
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.Executors

/**
 * 便携版文件上传辅助：
 * 1. 支持「直接拍照 + 系统文件选择」组合选择器；
 * 2. 对超过 1.5 MB 或长边 > 2048px 的图片做端侧轻压缩，避免低内存机型 WebView 上传 OOM。
 */
internal object LiteUploadHelper {

    private const val MAX_BYTES_BEFORE_COMPRESS = 1_500_000L
    private const val MAX_DIMENSION_PX = 2048
    private const val JPEG_QUALITY = 85

    private val executor = Executors.newSingleThreadExecutor()

    data class PickerRequest(
        val chooserIntent: Intent,
        val cameraOutputUri: Uri?
    )

    fun buildPickerIntent(
        context: Context,
        params: WebChromeClient.FileChooserParams,
        mimeTypes: Array<String>
    ): PickerRequest {
        val accepts = params.acceptTypes.filter { it.isNotBlank() }
        val wantsImage = accepts.isEmpty() || accepts.any {
            it.contains("image", ignoreCase = true) || it == "*/*"
        }

        val docIntent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            if (mimeTypes.isNotEmpty()) {
                putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes)
            }
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }

        if (!wantsImage) {
            return PickerRequest(docIntent, null)
        }

        val cameraUri = createCameraTempUri(context)
        val cameraIntent = if (cameraUri != null) {
            Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, cameraUri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        } else null

        if (cameraIntent != null && cameraIntent.resolveActivity(context.packageManager) != null) {
            val chooser = Intent.createChooser(docIntent, "选择文件或拍照").apply {
                putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(cameraIntent))
            }
            return PickerRequest(chooser, cameraUri)
        }

        return PickerRequest(docIntent, null)
    }

    fun processSelectedUrisAsync(
        context: Context,
        uris: List<Uri>,
        onDone: (Array<Uri>) -> Unit
    ) {
        val appContext = context.applicationContext
        executor.execute {
            val processed = uris.map { uri -> compressImageIfNeeded(appContext, uri) }.toTypedArray()
            android.os.Handler(android.os.Looper.getMainLooper()).post {
                onDone(processed)
            }
        }
    }

    private fun createCameraTempUri(context: Context): Uri? = runCatching {
        val dir = File(context.cacheDir, "camera").apply { mkdirs() }
        cleanupOldFiles(dir, maxFiles = 6)
        val photo = File(dir, "capture_${System.currentTimeMillis()}.jpg")
        FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", photo)
    }.getOrNull()

    private fun compressImageIfNeeded(context: Context, uri: Uri): Uri {
        val mime = context.contentResolver.getType(uri) ?: ""
        if (!mime.startsWith("image/") || mime.contains("gif", ignoreCase = true)) {
            return uri
        }

        val size = runCatching {
            context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length } ?: -1L
        }.getOrDefault(-1L)

        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        runCatching {
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, bounds)
            }
        }
        val maxSide = maxOf(bounds.outWidth, bounds.outHeight)
        if (maxSide <= 0) return uri
        if (size in 1..MAX_BYTES_BEFORE_COMPRESS && maxSide <= MAX_DIMENSION_PX) {
            return uri
        }

        var sampleSize = 1
        while (maxSide / sampleSize > MAX_DIMENSION_PX * 2) {
            sampleSize *= 2
        }

        val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
        val decoded = runCatching {
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, decodeOpts)
            }
        }.getOrNull() ?: return uri

        val scaled = scaleDownIfNeeded(decoded, MAX_DIMENSION_PX)
        if (scaled !== decoded) decoded.recycle()

        return runCatching {
            val outDir = File(context.cacheDir, "upload_compressed").apply { mkdirs() }
            cleanupOldFiles(outDir, maxFiles = 10)
            val outFile = File(outDir, "img_${UUID.randomUUID().toString().take(8)}.jpg")
            FileOutputStream(outFile).use { fos ->
                scaled.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, fos)
            }
            scaled.recycle()
            FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", outFile)
        }.getOrElse {
            scaled.recycle()
            uri
        }
    }

    private fun scaleDownIfNeeded(bitmap: Bitmap, maxEdge: Int): Bitmap {
        val w = bitmap.width
        val h = bitmap.height
        val longest = maxOf(w, h)
        if (longest <= maxEdge) return bitmap
        val ratio = maxEdge.toFloat() / longest.toFloat()
        val nw = (w * ratio).toInt().coerceAtLeast(1)
        val nh = (h * ratio).toInt().coerceAtLeast(1)
        return Bitmap.createScaledBitmap(bitmap, nw, nh, true)
    }

    private fun cleanupOldFiles(dir: File, maxFiles: Int) {
        val files = dir.listFiles()?.sortedByDescending { it.lastModified() } ?: return
        if (files.size <= maxFiles) return
        files.drop(maxFiles).forEach { runCatching { it.delete() } }
    }
}
