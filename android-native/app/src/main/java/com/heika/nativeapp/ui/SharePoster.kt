package com.heika.nativeapp.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.yield
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

data class SharePosterInput(
    val title: String,
    val blurb: String,
    val url: String,
    val author: String = "",
    val source: String = "黑卡 HEIKA",
    val coverUrl: String? = null,
    val aiSummary: String = "",
    val hasAiSummary: Boolean = false,
)

enum class SharePosterTemplate(val label: String) {
    Showcase("产品展示型"),
    Compact("紧凑交互型"),
    Fusion("内容融合型"),
}

data class SharePosterProgress(val percent: Int, val label: String)

/**
 * 原生分享海报：与网页端同一套三版式与分区预算。
 * 所有文字先用 StaticLayout 实测行高再推进游标，摘要行数按剩余高度动态收敛，
 * 因此标题再长也不会压到作者行或底部二维码。
 */
object SharePosterRenderer {
    private const val WIDTH = 1080
    private const val HEIGHT = 1440
    private const val MARGIN = 72f
    private const val FOOTER_TOP = 1128f
    private const val LINE_SPACING = 1.35f

    suspend fun render(
        context: Context,
        input: SharePosterInput,
        template: SharePosterTemplate,
        onProgress: suspend (SharePosterProgress) -> Unit,
    ): File = withContext(Dispatchers.Default) {
        onProgress(SharePosterProgress(8, "准备字体"))
        yield()
        val bold = Typeface.create("sans-serif", Typeface.BOLD)
        val regular = Typeface.create("sans-serif", Typeface.NORMAL)

        onProgress(SharePosterProgress(22, "读取封面"))
        yield()
        val cover = coroutineScope {
            var tick = 22
            val ticker = launch {
                while (isActive) {
                    delay(160)
                    tick = (tick + 1).coerceAtMost(36)
                    onProgress(SharePosterProgress(tick, "读取封面"))
                }
            }
            val loaded = loadCover(input.coverUrl)
            ticker.cancel()
            loaded
        }

        onProgress(SharePosterProgress(40, "排版文字"))
        yield()
        val bitmap = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)

        onProgress(SharePosterProgress(58, "绘制版式"))
        yield()
        when (template) {
            SharePosterTemplate.Showcase -> drawShowcase(canvas, input, cover, bold, regular, onProgress)
            SharePosterTemplate.Compact -> drawCompact(canvas, input, cover, bold, regular, onProgress)
            SharePosterTemplate.Fusion -> drawFusion(canvas, input, cover, bold, regular, onProgress)
        }

        onProgress(SharePosterProgress(96, "编码高清图片"))
        yield()
        val dir = File(context.cacheDir, "share-poster").apply { mkdirs() }
        val file = File(dir, "heika-share-${template.name.lowercase()}.png")
        FileOutputStream(file).use { out -> bitmap.compress(Bitmap.CompressFormat.PNG, 100, out) }
        bitmap.recycle()

        onProgress(SharePosterProgress(100, "导出完成"))
        file
    }

    private fun fillPaint(color: Int): Paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color }

    private fun textPaint(size: Float, color: Int, typeface: Typeface): TextPaint =
        TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = size
            this.color = color
            this.typeface = typeface
        }

    private fun lineHeight(paint: TextPaint): Float {
        val fm = paint.fontMetrics
        return (fm.descent - fm.ascent) * LINE_SPACING
    }

    private fun drawText(
        canvas: Canvas,
        text: String,
        x: Float,
        y: Float,
        width: Float,
        paint: TextPaint,
        maxLines: Int,
    ): Float {
        val clean = text.trim()
        if (clean.isEmpty() || maxLines <= 0) return 0f
        val layout = StaticLayout.Builder.obtain(clean, 0, clean.length, paint, width.toInt().coerceAtLeast(1))
            .setAlignment(Layout.Alignment.ALIGN_NORMAL)
            .setIncludePad(false)
            .setLineSpacing(0f, LINE_SPACING)
            .setMaxLines(maxLines)
            .setEllipsize(TextUtils.TruncateAt.END)
            .build()
        canvas.save()
        canvas.translate(x, y)
        layout.draw(canvas)
        canvas.restore()
        return layout.height.toFloat()
    }

    private fun drawCover(canvas: Canvas, bitmap: Bitmap?, x: Float, y: Float, w: Float, h: Float, radius: Float, light: Boolean) {
        canvas.save()
        val clip = Path().apply { addRoundRect(x, y, x + w, y + h, radius, radius, Path.Direction.CW) }
        canvas.clipPath(clip)
        if (bitmap != null && bitmap.width > 0 && bitmap.height > 0) {
            val scale = maxOf(w / bitmap.width, h / bitmap.height)
            val sw = w / scale
            val sh = h / scale
            val sx = (bitmap.width - sw) / 2f
            val sy = (bitmap.height - sh) / 2f
            val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
            val src = Rect(sx.toInt(), sy.toInt(), (sx + sw).toInt().coerceAtMost(bitmap.width), (sy + sh).toInt().coerceAtMost(bitmap.height))
            canvas.drawBitmap(bitmap, src, RectF(x, y, x + w, y + h), paint)
        } else {
            val start = if (light) 0xFFE8E2D5.toInt() else 0xFF232733.toInt()
            val end = if (light) 0xFFD8D0BE.toInt() else 0xFF14171D.toInt()
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                shader = LinearGradient(x, y, x + w, y + h, start, end, Shader.TileMode.CLAMP)
            }
            canvas.drawRect(x, y, x + w, y + h, paint)
            val glyph = textPaint(minOf(w, h) * 0.32f, if (light) 0x29171717 else 0x1FFFFFFF, Typeface.create("sans-serif", Typeface.BOLD)).apply {
                textAlign = Paint.Align.CENTER
            }
            val fm = glyph.fontMetrics
            val baseline = y + h / 2f - (fm.ascent + fm.descent) / 2f
            canvas.drawText("黑", x + w / 2f, baseline, glyph)
        }
        canvas.restore()
    }

    private fun drawQr(canvas: Canvas, url: String, x: Float, y: Float, size: Float) {
        val hints = mapOf(
            EncodeHintType.MARGIN to 2,
            EncodeHintType.CHARACTER_SET to "UTF-8",
        )
        val matrix = runCatching {
            QRCodeWriter().encode(url, BarcodeFormat.QR_CODE, size.toInt(), size.toInt(), hints)
        }.getOrNull() ?: return
        canvas.drawRoundRect(x - 12f, y - 12f, x + size + 12f, y + size + 12f, 24f, 24f, fillPaint(Color.WHITE))
        val paint = Paint().apply {
            color = 0xFF111316.toInt()
            isAntiAlias = false
        }
        val cell = size / maxOf(matrix.width, matrix.height)
        for (row in 0 until matrix.height) {
            for (col in 0 until matrix.width) {
                if (matrix.get(col, row)) {
                    canvas.drawRect(x + col * cell, y + row * cell, x + (col + 1) * cell, y + (row + 1) * cell, paint)
                }
            }
        }
    }

    private fun metaLine(input: SharePosterInput): String =
        listOf(input.author, input.source.ifBlank { "黑卡 HEIKA" }).filter { it.isNotBlank() }.joinToString(" · ")

    private suspend fun drawShowcase(
        canvas: Canvas,
        input: SharePosterInput,
        cover: Bitmap?,
        bold: Typeface,
        regular: Typeface,
        progress: suspend (SharePosterProgress) -> Unit,
    ) {
        val bg = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(
                0f, 0f, 0f, HEIGHT.toFloat(),
                intArrayOf(0xFF191C21.toInt(), 0xFF111316.toInt(), 0xFF0E1013.toInt()),
                floatArrayOf(0f, 0.45f, 1f),
                Shader.TileMode.CLAMP,
            )
        }
        canvas.drawRect(0f, 0f, WIDTH.toFloat(), HEIGHT.toFloat(), bg)

        val contentW = WIDTH - MARGIN * 2
        val coverH = 540f
        drawCover(canvas, cover, MARGIN, 144f, contentW, coverH, 30f, false)

        progress(SharePosterProgress(72, "合成封面与文字"))
        yield()

        var cursor = 144f + coverH + 66f
        val titlePaint = textPaint(60f, 0xFFF4F1EA.toInt(), bold)
        val titleH = drawText(canvas, input.title, MARGIN, cursor, contentW, titlePaint, 2)
        cursor += maxOf(titleH, 84f) + 27f

        val metaPaint = textPaint(33f, 0xFF9AA0A6.toInt(), regular)
        val meta = metaLine(input)
        if (meta.isNotBlank()) {
            val metaH = drawText(canvas, meta, MARGIN, cursor, contentW, metaPaint, 1)
            cursor += metaH + 30f
        }

        // 中部 AI 总结 / 导读摘要卡片：自然填充封面与二维码之间的视觉空间，超长自动截断。
        val summaryText = input.aiSummary.trim().ifBlank { input.blurb.trim() }
        val availableH = FOOTER_TOP - 32f - cursor
        if (summaryText.isNotBlank() && availableH >= 96f) {
            val boxTop = cursor + 4f
            val boxBottom = (FOOTER_TOP - 30f).coerceAtMost(boxTop + 260f)
            val boxBg = fillPaint(0xFF171A21.toInt())
            val boxBorder = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeWidth = 1.8f
                color = 0x42C5A665
            }
            canvas.drawRoundRect(MARGIN, boxTop, WIDTH - MARGIN, boxBottom, 22f, 22f, boxBg)
            canvas.drawRoundRect(MARGIN, boxTop, WIDTH - MARGIN, boxBottom, 22f, 22f, boxBorder)
            // 左侧暗金细竖条
            canvas.drawRoundRect(MARGIN + 22f, boxTop + 24f, MARGIN + 28f, boxBottom - 24f, 3f, 3f, fillPaint(0xFFD8BA7A.toInt()))

            val labelText = if (input.hasAiSummary) "AI 总结" else "内容导读"
            val labelPaint = textPaint(24f, 0xFFD8BA7A.toInt(), bold)
            drawText(canvas, labelText, MARGIN + 48f, boxTop + 24f, contentW - 76f, labelPaint, 1)

            val summaryPaint = textPaint(30f, 0xFFD2D5DC.toInt(), regular)
            val textTop = boxTop + 66f
            val textBudget = (boxBottom - 20f - textTop).coerceAtLeast(0f)
            val maxLines = (textBudget / lineHeight(summaryPaint)).toInt().coerceIn(1, 4)
            drawText(canvas, summaryText, MARGIN + 48f, textTop, contentW - 76f, summaryPaint, maxLines)
        }

        canvas.drawRect(MARGIN, FOOTER_TOP, WIDTH - MARGIN, FOOTER_TOP + 2.2f, fillPaint(0x1FFFFFFF))
        drawText(canvas, "黑卡 HEIKA", MARGIN, 1173f, contentW - 255f, textPaint(33f, 0xFFF4F1EA.toInt(), bold), 1)
        drawText(canvas, "扫码阅读全文", MARGIN, 1227f, contentW - 255f, textPaint(27f, 0xFF8B867B.toInt(), regular), 1)

        progress(SharePosterProgress(86, "生成二维码"))
        yield()
        drawQr(canvas, input.url, WIDTH - MARGIN - 198f, 1158f, 198f)
    }

    private suspend fun drawCompact(
        canvas: Canvas,
        input: SharePosterInput,
        cover: Bitmap?,
        bold: Typeface,
        regular: Typeface,
        progress: suspend (SharePosterProgress) -> Unit,
    ) {
        val margin = 84f
        canvas.drawColor(0xFFF6F3EC.toInt())
        val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = 0xFFDED8CA.toInt()
            style = Paint.Style.STROKE
            strokeWidth = 3f
        }
        canvas.drawRoundRect(36f, 36f, WIDTH - 36f, HEIGHT - 36f, 42f, 42f, borderPaint)

        val textX = margin + 198f + 42f
        val textW = WIDTH - margin - textX
        drawCover(canvas, cover, margin, 102f, 198f, 198f, 27f, true)

        progress(SharePosterProgress(72, "合成封面与文字"))
        yield()

        var cursor = 102f
        val titlePaint = textPaint(51f, 0xFF171717.toInt(), bold)
        val titleH = drawText(canvas, input.title, textX, cursor, textW, titlePaint, 3)
        cursor += maxOf(titleH, 69f) + 18f

        val metaPaint = textPaint(30f, 0xFF78716C.toInt(), regular)
        val meta = metaLine(input)
        if (meta.isNotBlank()) {
            val metaH = drawText(canvas, meta, textX, cursor, textW, metaPaint, 1)
            cursor += metaH
        }

        val blurbTop = maxOf(cursor, 102f + 198f) + 54f
        val blurbPaint = textPaint(36f, 0xFF57534E.toInt(), regular)
        val blurbBudget = FOOTER_TOP - 42f - blurbTop
        val blurbMax = (blurbBudget / lineHeight(blurbPaint)).toInt().coerceIn(0, 4)
        drawText(canvas, input.blurb, margin, blurbTop, WIDTH - margin * 2, blurbPaint, blurbMax)

        canvas.drawRect(margin, FOOTER_TOP, WIDTH - margin, FOOTER_TOP + 2.2f, fillPaint(0xFFDED8CA.toInt()))
        drawText(canvas, "黑卡 HEIKA", margin, 1173f, WIDTH - margin * 2 - 270f, textPaint(33f, 0xFF171717.toInt(), bold), 1)
        drawText(canvas, "扫码直达完整内容", margin, 1227f, WIDTH - margin * 2 - 270f, textPaint(27f, 0xFF78716C.toInt(), regular), 1)

        progress(SharePosterProgress(86, "生成二维码"))
        yield()
        drawQr(canvas, input.url, WIDTH - margin - 192f, 1149f, 192f)
    }

    private suspend fun drawFusion(
        canvas: Canvas,
        input: SharePosterInput,
        cover: Bitmap?,
        bold: Typeface,
        regular: Typeface,
        progress: suspend (SharePosterProgress) -> Unit,
    ) {
        val bg = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(
                0f, 0f, WIDTH.toFloat(), HEIGHT.toFloat(),
                intArrayOf(0xFF17151D.toInt(), 0xFF1D1926.toInt(), 0xFF272033.toInt()),
                floatArrayOf(0f, 0.55f, 1f),
                Shader.TileMode.CLAMP,
            )
        }
        canvas.drawRect(0f, 0f, WIDTH.toFloat(), HEIGHT.toFloat(), bg)

        drawCover(canvas, cover, 0f, 0f, WIDTH.toFloat(), 780f, 0f, false)
        val scrim = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(
                0f, 420f, 0f, 840f,
                intArrayOf(0x0017151D, 0xDB17151D.toInt(), 0xFF1B1723.toInt()),
                floatArrayOf(0f, 0.62f, 1f),
                Shader.TileMode.CLAMP,
            )
        }
        canvas.drawRect(0f, 420f, WIDTH.toFloat(), 840f, scrim)

        progress(SharePosterProgress(72, "合成封面与文字"))
        yield()

        val contentW = WIDTH - MARGIN * 2
        var cursor = 504f
        val titlePaint = textPaint(63f, 0xFFFAF7FF.toInt(), bold)
        val titleH = drawText(canvas, input.title, MARGIN, cursor, contentW, titlePaint, 2)
        cursor += maxOf(titleH, 88f) + 18f

        val metaPaint = textPaint(33f, 0xFFC9C2D8.toInt(), regular)
        val meta = metaLine(input)
        if (meta.isNotBlank()) {
            drawText(canvas, meta, MARGIN, cursor, contentW, metaPaint, 1)
        }

        val blurbTop = 780f + 45f
        val blurbPaint = textPaint(34f, 0xFFB6AFC4.toInt(), regular)
        val blurbBudget = FOOTER_TOP - 30f - blurbTop
        val blurbMax = (blurbBudget / lineHeight(blurbPaint)).toInt().coerceIn(0, 3)
        drawText(canvas, input.blurb, MARGIN, blurbTop, contentW, blurbPaint, blurbMax)

        canvas.drawRect(MARGIN, FOOTER_TOP, WIDTH - MARGIN, FOOTER_TOP + 2.2f, fillPaint(0x24FFFFFF))
        drawText(canvas, "黑卡 HEIKA", MARGIN, 1173f, contentW - 255f, textPaint(33f, 0xFFFAF7FF.toInt(), bold), 1)
        drawText(canvas, "精选内容 · 扫码阅读", MARGIN, 1227f, contentW - 255f, textPaint(27f, 0xFF9A92AB.toInt(), regular), 1)

        progress(SharePosterProgress(86, "生成二维码"))
        yield()
        drawQr(canvas, input.url, WIDTH - MARGIN - 198f, 1158f, 198f)
    }

    private suspend fun loadCover(url: String?): Bitmap? {
        if (url.isNullOrBlank()) return null
        return withContext(Dispatchers.IO) {
            runCatching {
                val connection = (URL(url).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 6000
                    readTimeout = 8000
                    instanceFollowRedirects = true
                }
                connection.inputStream.use { stream -> BitmapFactory.decodeStream(stream) }
            }.getOrNull()
        }
    }
}
