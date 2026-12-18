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
    val excerpt: String = "",
    val tag: String = "",
    val date: String = "",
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

    private fun resolveBodyExcerpt(input: SharePosterInput): String =
        input.excerpt.trim().ifBlank { input.blurb.trim() }.ifBlank { input.aiSummary.trim() }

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
        // 顶部刊头与分类/日期胶囊
        drawText(canvas, "HEIKA CURATED", MARGIN, 46f, 360f, textPaint(20f, 0xFFC5A665.toInt(), bold), 1)
        val topMeta = listOf(input.tag, input.date).filter { it.isNotBlank() }.joinToString(" · ")
        if (topMeta.isNotBlank()) {
            val pillPaint = textPaint(21f, 0xFFD8BA7A.toInt(), regular)
            val pillW = (pillPaint.measureText(topMeta) + 36f).coerceIn(110f, 400f)
            val pillLeft = WIDTH - MARGIN - pillW
            canvas.drawRoundRect(pillLeft, 36f, WIDTH - MARGIN, 78f, 21f, 21f, fillPaint(0x20C5A665))
            canvas.drawRoundRect(
                pillLeft, 36f, WIDTH - MARGIN, 78f, 21f, 21f,
                Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 1.5f; color = 0x56C5A665 },
            )
            drawText(canvas, topMeta, pillLeft + 18f, 44f, pillW - 36f, pillPaint, 1)
        }

        val coverH = 490f
        drawCover(canvas, cover, MARGIN, 102f, contentW, coverH, 30f, false)

        progress(SharePosterProgress(72, "合成封面与文字"))
        yield()

        var cursor = 102f + coverH + 44f
        val titlePaint = textPaint(54f, 0xFFF4F1EA.toInt(), bold)
        val titleH = drawText(canvas, input.title, MARGIN, cursor, contentW, titlePaint, 2)
        cursor += maxOf(titleH, 72f) + 16f

        val metaPaint = textPaint(29f, 0xFF9AA0A6.toInt(), regular)
        val meta = metaLine(input)
        if (meta.isNotBlank()) {
            val metaH = drawText(canvas, meta, MARGIN, cursor, contentW, metaPaint, 1)
            cursor += metaH + 26f
        }

        val footerTop = 1152f
        val bodyText = resolveBodyExcerpt(input)
        val boxTop = cursor
        val boxBottom = footerTop - 32f
        if (boxBottom - boxTop >= 120f) {
            canvas.drawRoundRect(MARGIN, boxTop, WIDTH - MARGIN, boxBottom, 24f, 24f, fillPaint(0xFF161920.toInt()))
            canvas.drawRoundRect(
                MARGIN, boxTop, WIDTH - MARGIN, boxBottom, 24f, 24f,
                Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 1.8f; color = 0x42C5A665 },
            )
            canvas.drawRoundRect(MARGIN + 24f, boxTop + 26f, MARGIN + 30f, boxBottom - 26f, 3f, 3f, fillPaint(0xFFD8BA7A.toInt()))
            drawText(canvas, "正文节选", MARGIN + 48f, boxTop + 24f, contentW - 76f, textPaint(22f, 0xFFD8BA7A.toInt(), bold), 1)
            if (bodyText.isNotBlank()) {
                val bodyPaint = textPaint(30f, 0xFFD4D7DE.toInt(), regular)
                val textTop = boxTop + 66f
                val maxLines = ((boxBottom - 24f - textTop) / lineHeight(bodyPaint)).toInt().coerceIn(1, 5)
                drawText(canvas, bodyText, MARGIN + 48f, textTop, contentW - 76f, bodyPaint, maxLines)
            }
        }

        canvas.drawRect(MARGIN, footerTop, WIDTH - MARGIN, footerTop + 2.2f, fillPaint(0x38C5A665))
        drawText(canvas, "HEIKA · 黑卡内容社区", MARGIN, 1178f, contentW - 255f, textPaint(20f, 0xFFC5A665.toInt(), bold), 1)
        drawText(canvas, "黑卡 HEIKA", MARGIN, 1214f, contentW - 255f, textPaint(33f, 0xFFF4F1EA.toInt(), bold), 1)
        drawText(canvas, "长按或扫码阅读全文", MARGIN, 1264f, contentW - 255f, textPaint(24f, 0xFF8B867B.toInt(), regular), 1)

        progress(SharePosterProgress(86, "生成二维码"))
        yield()
        drawQr(canvas, input.url, WIDTH - MARGIN - 190f, 1176f, 190f)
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
        val contentW = WIDTH - margin * 2
        val footerTop = 1152f
        canvas.drawColor(0xFFF6F3EC.toInt())
        val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = 0xFFDED8CA.toInt()
            style = Paint.Style.STROKE
            strokeWidth = 3f
        }
        canvas.drawRoundRect(36f, 36f, WIDTH - 36f, HEIGHT - 36f, 42f, 42f, borderPaint)

        val kicker = listOf(input.tag.ifBlank { "精选摘录" }, input.date).filter { it.isNotBlank() }.joinToString(" · ")
        drawText(canvas, kicker, margin, 66f, contentW, textPaint(21f, 0xFF9C7E41.toInt(), bold), 1)

        val textX = margin + 198f + 40f
        val textW = WIDTH - margin - textX
        drawCover(canvas, cover, margin, 116f, 198f, 198f, 27f, true)

        progress(SharePosterProgress(72, "合成封面与文字"))
        yield()

        var cursor = 120f
        val titlePaint = textPaint(48f, 0xFF171717.toInt(), bold)
        val titleH = drawText(canvas, input.title, textX, cursor, textW, titlePaint, 3)
        cursor += maxOf(titleH, 64f) + 14f

        val metaPaint = textPaint(27f, 0xFF78716C.toInt(), regular)
        val meta = metaLine(input)
        if (meta.isNotBlank()) {
            val metaH = drawText(canvas, meta, textX, cursor, textW, metaPaint, 1)
            cursor += metaH
        }

        val cardTop = maxOf(cursor, 116f + 198f) + 38f
        val cardBottom = footerTop - 38f
        canvas.drawRoundRect(margin, cardTop, WIDTH - margin, cardBottom, 26f, 26f, fillPaint(0xFFEFEAE0.toInt()))
        canvas.drawRoundRect(
            margin, cardTop, WIDTH - margin, cardBottom, 26f, 26f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 1.8f; color = 0xFFDFD8C8.toInt() },
        )
        canvas.drawRoundRect(margin + 32f, cardTop + 34f, margin + 74f, cardTop + 39f, 2.5f, 2.5f, fillPaint(0xFFB8954D.toInt()))
        drawText(canvas, "正文节选", margin + 88f, cardTop + 22f, contentW - 120f, textPaint(22f, 0xFF9C7E41.toInt(), bold), 1)

        val bodyText = resolveBodyExcerpt(input)
        val bodyPaint = textPaint(33f, 0xFF3F3A34.toInt(), regular)
        val textTop = cardTop + 76f
        val maxLines = ((cardBottom - 66f - textTop) / lineHeight(bodyPaint)).toInt().coerceIn(2, 9)
        drawText(canvas, bodyText, margin + 32f, textTop, contentW - 64f, bodyPaint, maxLines)

        val footNote = "—— ${input.author.ifBlank { "黑卡创作者" }} · 摘自黑卡 HEIKA"
        drawText(canvas, footNote, margin + 32f, cardBottom - 50f, contentW - 64f, textPaint(21f, 0xFF8C8376.toInt(), regular), 1)

        canvas.drawRect(margin, footerTop, WIDTH - margin, footerTop + 2.2f, fillPaint(0xFFDED8CA.toInt()))
        drawText(canvas, "HEIKA · 纸质书摘", margin, 1178f, contentW - 260f, textPaint(20f, 0xFF9C7E41.toInt(), bold), 1)
        drawText(canvas, "黑卡 HEIKA", margin, 1214f, contentW - 260f, textPaint(33f, 0xFF171717.toInt(), bold), 1)
        drawText(canvas, "扫码直达完整内容", margin, 1264f, contentW - 260f, textPaint(24f, 0xFF78716C.toInt(), regular), 1)

        progress(SharePosterProgress(86, "生成二维码"))
        yield()
        drawQr(canvas, input.url, WIDTH - margin - 186f, 1174f, 186f)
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

        drawCover(canvas, cover, 0f, 0f, WIDTH.toFloat(), 720f, 0f, false)
        val scrim = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(
                0f, 340f, 0f, 720f,
                intArrayOf(0x0017151D, 0xDB17151D.toInt(), 0xFF1B1723.toInt()),
                floatArrayOf(0f, 0.64f, 1f),
                Shader.TileMode.CLAMP,
            )
        }
        canvas.drawRect(0f, 340f, WIDTH.toFloat(), 720f, scrim)

        progress(SharePosterProgress(72, "合成封面与文字"))
        yield()

        val contentW = WIDTH - MARGIN * 2
        val badgeText = listOf(input.tag.ifBlank { "精选内容" }, input.date).filter { it.isNotBlank() }.joinToString(" · ")
        val badgePaint = textPaint(21f, 0xFFF3E7C9.toInt(), bold)
        val badgeW = (badgePaint.measureText(badgeText) + 40f).coerceIn(120f, 420f)
        canvas.drawRoundRect(MARGIN, 50f, MARGIN + badgeW, 96f, 23f, 23f, fillPaint(0x940F1116.toInt()))
        canvas.drawRoundRect(
            MARGIN, 50f, MARGIN + badgeW, 96f, 23f, 23f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 1.5f; color = 0x34FFFFFF },
        )
        drawText(canvas, badgeText, MARGIN + 20f, 59f, badgeW - 40f, badgePaint, 1)

        var cursor = 456f
        val titlePaint = textPaint(60f, 0xFFFAF7FF.toInt(), bold)
        val titleH = drawText(canvas, input.title, MARGIN, cursor, contentW, titlePaint, 2)
        cursor += maxOf(titleH, 80f) + 16f

        val metaPaint = textPaint(30f, 0xFFD1CBE0.toInt(), regular)
        val meta = metaLine(input)
        if (meta.isNotBlank()) {
            drawText(canvas, meta, MARGIN, cursor, contentW, metaPaint, 1)
        }

        val footerTop = 1152f
        val boxTop = 744f
        val boxBottom = footerTop - 32f
        canvas.drawRoundRect(MARGIN, boxTop, WIDTH - MARGIN, boxBottom, 26f, 26f, fillPaint(0x0EFFFFFF))
        canvas.drawRoundRect(
            MARGIN, boxTop, WIDTH - MARGIN, boxBottom, 26f, 26f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 1.5f; color = 0x22FFFFFF },
        )
        canvas.drawRoundRect(MARGIN + 26f, boxTop + 28f, MARGIN + 32f, boxBottom - 28f, 3f, 3f, fillPaint(0xFFD8BA7A.toInt()))
        drawText(canvas, "正文节选", MARGIN + 50f, boxTop + 26f, contentW - 78f, textPaint(22f, 0xFFD8BA7A.toInt(), bold), 1)

        val bodyText = resolveBodyExcerpt(input)
        val bodyPaint = textPaint(31f, 0xFFDFDBE8.toInt(), regular)
        val textTop = boxTop + 70f
        val maxLines = ((boxBottom - 26f - textTop) / lineHeight(bodyPaint)).toInt().coerceIn(2, 5)
        drawText(canvas, bodyText, MARGIN + 50f, textTop, contentW - 78f, bodyPaint, maxLines)

        canvas.drawRect(MARGIN, footerTop, WIDTH - MARGIN, footerTop + 2.2f, fillPaint(0x24FFFFFF))
        drawText(canvas, "HEIKA · 沉浸阅读", MARGIN, 1178f, contentW - 255f, textPaint(20f, 0xFFD8BA7A.toInt(), bold), 1)
        drawText(canvas, "黑卡 HEIKA", MARGIN, 1214f, contentW - 255f, textPaint(33f, 0xFFFAF7FF.toInt(), bold), 1)
        drawText(canvas, "精选内容 · 扫码阅读", MARGIN, 1264f, contentW - 255f, textPaint(24f, 0xFF9A92AB.toInt(), regular), 1)

        progress(SharePosterProgress(86, "生成二维码"))
        yield()
        drawQr(canvas, input.url, WIDTH - MARGIN - 190f, 1176f, 190f)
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
