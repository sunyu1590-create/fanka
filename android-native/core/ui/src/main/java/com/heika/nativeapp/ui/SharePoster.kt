package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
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
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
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
    Showcase(HeikaLocale.t("产品展示型")),
    Compact(HeikaLocale.t("紧凑交互型")),
    Fusion(HeikaLocale.t("内容融合型")),
}

data class SharePosterProgress(val percent: Int, val label: String)

/**
 * 原生分享海报：国际主义瑞士风三版式（4:5 比例 1080×1350）。
 * 统一去除顶部胶囊、外边框、正文卡片框与左侧竖线，改用严格网格与细水平线分隔；
 * 底部品牌区与二维码上下边缘精准齐平，消除二维码旁空行。
 */
object SharePosterRenderer {
    private const val WIDTH = 1080
    private const val HEIGHT = 1350
    private const val MARGIN = 72f
    private const val QR_SIZE = 156f
    private const val QR_PAD = 0f
    private const val FOOTER_BOTTOM = HEIGHT - 68f
    private const val QR_TOP = FOOTER_BOTTOM - QR_PAD - QR_SIZE
    private const val FOOTER_TOP = QR_TOP - 32f
    private const val LINE_SPACING = 1.42f

    suspend fun render(
        context: Context,
        input: SharePosterInput,
        template: SharePosterTemplate,
        onProgress: suspend (SharePosterProgress) -> Unit,
    ): File = withContext(Dispatchers.Default) {
        onProgress(SharePosterProgress(8, HeikaLocale.t("准备字体")))
        yield()
        val bold = Typeface.create("sans-serif", Typeface.BOLD)
        val regular = Typeface.create("sans-serif", Typeface.NORMAL)

        onProgress(SharePosterProgress(22, HeikaLocale.t("读取封面")))
        yield()
        val cover = coroutineScope {
            var tick = 22
            val ticker = launch {
                while (isActive) {
                    delay(160)
                    tick = (tick + 1).coerceAtMost(36)
                    onProgress(SharePosterProgress(tick, HeikaLocale.t("读取封面")))
                }
            }
            val loaded = loadCover(input.coverUrl)
            ticker.cancel()
            loaded
        }

        onProgress(SharePosterProgress(40, HeikaLocale.t("排版文字")))
        yield()
        val bitmap = Bitmap.createBitmap(WIDTH, HEIGHT, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)

        onProgress(SharePosterProgress(58, HeikaLocale.t("绘制版式")))
        yield()
        when (template) {
            SharePosterTemplate.Showcase -> drawShowcase(canvas, input, cover, bold, regular, onProgress)
            SharePosterTemplate.Compact -> drawCompact(canvas, input, cover, bold, regular, onProgress)
            SharePosterTemplate.Fusion -> drawFusion(canvas, input, cover, bold, regular, onProgress)
        }

        onProgress(SharePosterProgress(96, HeikaLocale.t("编码高清图片")))
        yield()
        val dir = File(context.cacheDir, "share-poster").apply { mkdirs() }
        val file = File(dir, "heika-share-${template.name.lowercase()}.png")
        FileOutputStream(file).use { out -> bitmap.compress(Bitmap.CompressFormat.PNG, 100, out) }
        bitmap.recycle()

        onProgress(SharePosterProgress(100, HeikaLocale.t("导出完成")))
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
            canvas.drawText(HeikaLocale.t("黑"), x + w / 2f, baseline, glyph)
        }
        canvas.restore()
    }

    private fun drawQr(canvas: Canvas, url: String, x: Float, y: Float, size: Float, fgColor: Int) {
        val hints = mapOf(
            EncodeHintType.MARGIN to 2,
            EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.Q,
            EncodeHintType.CHARACTER_SET to "UTF-8",
        )
        val matrix = runCatching {
            QRCodeWriter().encode(url, BarcodeFormat.QR_CODE, size.toInt(), size.toInt(), hints)
        }.getOrNull() ?: return
        val paint = Paint().apply {
            color = fgColor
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

    private fun drawHairline(canvas: Canvas, x1: Float, x2: Float, y: Float, color: Int, thickness: Float = 1.5f) {
        canvas.drawRect(x1, y, x2, y + thickness, fillPaint(color))
    }

    private fun drawSwissFooter(
        canvas: Canvas,
        input: SharePosterInput,
        bold: Typeface,
        regular: Typeface,
        kickerText: String,
        captionText: String,
        ruleColor: Int,
        kickerColor: Int,
        brandColor: Int,
        captionColor: Int,
        qrColor: Int,
    ) {
        val contentW = WIDTH - MARGIN * 2
        val textMaxW = contentW - QR_SIZE - QR_PAD * 2 - 48f
        drawHairline(canvas, MARGIN, WIDTH - MARGIN, FOOTER_TOP, ruleColor, 1.5f)

        // 左侧品牌信息与右侧二维码上下边缘严格对齐，不留底部空行。
        val qrOuterTop = QR_TOP - QR_PAD
        val qrOuterBottom = QR_TOP + QR_SIZE + QR_PAD
        drawText(
            canvas,
            kickerText,
            MARGIN,
            qrOuterTop + 2f,
            textMaxW,
            textPaint(19f, kickerColor, bold).apply { letterSpacing = 0.14f },
            1,
        )
        drawText(
            canvas,
            "黑卡 HEIKA",
            MARGIN,
            qrOuterTop + (qrOuterBottom - qrOuterTop) * 0.34f,
            textMaxW,
            textPaint(40f, brandColor, bold).apply { letterSpacing = 0.02f },
            1,
        )
        val captionPaint = textPaint(22f, captionColor, regular)
        val captionH = lineHeight(captionPaint) / LINE_SPACING
        drawText(
            canvas,
            captionText,
            MARGIN,
            qrOuterBottom - captionH - 4f,
            textMaxW,
            captionPaint,
            1,
        )
        drawQr(canvas, input.url, WIDTH - MARGIN - QR_SIZE - QR_PAD, QR_TOP, QR_SIZE, qrColor)
    }

    private fun metaLine(input: SharePosterInput): String =
        listOf(input.author, input.source.ifBlank { HeikaLocale.t("黑卡 HEIKA") }).filter { it.isNotBlank() }.joinToString(" · ")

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
        // 瑞士暗黑画册风：深炭黑底 + 细水平线 + 无框纯排版
        canvas.drawColor(0xFF0E0F11.toInt())

        val contentW = WIDTH - MARGIN * 2
        val headerY = 58f
        drawText(
            canvas,
            "HEIKA / CURATED",
            MARGIN,
            headerY,
            420f,
            textPaint(20f, 0xFFD4B77A.toInt(), bold).apply { letterSpacing = 0.16f },
            1,
        )
        val topMeta = listOf(input.tag, input.date).filter { it.isNotBlank() }.joinToString("  /  ")
        if (topMeta.isNotBlank()) {
            val rightPaint = textPaint(20f, 0xFF9C9E9F.toInt(), regular).apply {
                textAlign = Paint.Align.RIGHT
                letterSpacing = 0.06f
            }
            val fm = rightPaint.fontMetrics
            canvas.drawText(topMeta, WIDTH - MARGIN, headerY - fm.ascent - 1f, rightPaint)
        }
        drawHairline(canvas, MARGIN, WIDTH - MARGIN, 96f, 0x26FFFFFF, 1.5f)

        val coverTop = 122f
        val coverH = 500f
        drawCover(canvas, cover, MARGIN, coverTop, contentW, coverH, 6f, false)

        progress(SharePosterProgress(72, HeikaLocale.t("合成封面与文字")))
        yield()

        var cursor = coverTop + coverH + 40f
        val titlePaint = textPaint(58f, 0xFFF5F3EE.toInt(), bold)
        val titleH = drawText(canvas, input.title, MARGIN, cursor, contentW, titlePaint, 2)
        cursor += maxOf(titleH, 74f) + 18f

        val meta = metaLine(input)
        if (meta.isNotBlank()) {
            val metaH = drawText(canvas, meta, MARGIN, cursor, contentW, textPaint(24f, 0xFF8E9298.toInt(), regular), 1)
            cursor += metaH + 26f
        }

        drawHairline(canvas, MARGIN, WIDTH - MARGIN, cursor, 0x22FFFFFF, 1.2f)
        cursor += 28f

        val bodyText = resolveBodyExcerpt(input)
        if (bodyText.isNotBlank()) {
            val bodyPaint = textPaint(30f, 0xFFCFCFD2.toInt(), regular)
            val availH = (FOOTER_TOP - 30f - cursor).coerceAtLeast(60f)
            val maxLines = (availH / lineHeight(bodyPaint)).toInt().coerceIn(2, 6)
            drawText(canvas, bodyText, MARGIN, cursor, contentW, bodyPaint, maxLines)
        }

        progress(SharePosterProgress(86, HeikaLocale.t("生成二维码")))
        yield()
        drawSwissFooter(
            canvas = canvas,
            input = input,
            bold = bold,
            regular = regular,
            kickerText = "EDITORIAL / HEIKA",
            captionText = "长按或扫码阅读全文",
            ruleColor = 0x26FFFFFF,
            kickerColor = 0xFFD4B77A.toInt(),
            brandColor = 0xFFF5F3EE.toInt(),
            captionColor = 0xFF8E9298.toInt(),
            qrColor = 0xFFF5F2EB.toInt(),
        )
    }

    private suspend fun drawCompact(
        canvas: Canvas,
        input: SharePosterInput,
        cover: Bitmap?,
        bold: Typeface,
        regular: Typeface,
        progress: suspend (SharePosterProgress) -> Unit,
    ) {
        // 瑞士纸感期刊风：暖米白底、无外框、无内框、细黑线严格分栏
        val contentW = WIDTH - MARGIN * 2
        canvas.drawColor(0xFFF4F0E6.toInt())

        val headerY = 58f
        val leftKicker = (input.tag.ifBlank { "EXCERPT" }).uppercase()
        drawText(
            canvas,
            "HEIKA / $leftKicker",
            MARGIN,
            headerY,
            520f,
            textPaint(20f, 0xFF141414.toInt(), bold).apply { letterSpacing = 0.14f },
            1,
        )
        if (input.date.isNotBlank()) {
            val datePaint = textPaint(20f, 0xFF6B655B.toInt(), regular).apply {
                textAlign = Paint.Align.RIGHT
                letterSpacing = 0.08f
            }
            val fm = datePaint.fontMetrics
            canvas.drawText(input.date, WIDTH - MARGIN, headerY - fm.ascent - 1f, datePaint)
        }
        drawHairline(canvas, MARGIN, WIDTH - MARGIN, 96f, 0xFF141414.toInt(), 2f)

        val thumbSize = 200f
        val rowTop = 128f
        drawCover(canvas, cover, MARGIN, rowTop, thumbSize, thumbSize, 4f, true)

        progress(SharePosterProgress(72, HeikaLocale.t("合成封面与文字")))
        yield()

        val textX = MARGIN + thumbSize + 36f
        val textW = WIDTH - MARGIN - textX
        var metaCursor = rowTop + 4f
        val titleH = drawText(canvas, input.title, textX, metaCursor, textW, textPaint(46f, 0xFF141414.toInt(), bold), 3)
        metaCursor += maxOf(titleH, 60f) + 14f
        val meta = metaLine(input)
        if (meta.isNotBlank()) {
            drawText(canvas, meta, textX, metaCursor, textW, textPaint(23f, 0xFF6B655B.toInt(), regular), 1)
        }

        val dividerY = maxOf(metaCursor + 44f, rowTop + thumbSize) + 42f
        drawHairline(canvas, MARGIN, WIDTH - MARGIN, dividerY, 0x33141414, 1.5f)

        val bodyTop = dividerY + 42f
        val bodyText = resolveBodyExcerpt(input)
        if (bodyText.isNotBlank()) {
            val bodyPaint = textPaint(34f, 0xFF2B2722.toInt(), regular)
            val availH = (FOOTER_TOP - 84f - bodyTop).coerceAtLeast(80f)
            val maxLines = (availH / lineHeight(bodyPaint)).toInt().coerceIn(3, 10)
            drawText(canvas, bodyText, MARGIN, bodyTop, contentW, bodyPaint, maxLines)
        }

        val attribution = "— ${input.author.ifBlank { "黑卡创作者" }}"
        drawText(canvas, attribution, MARGIN, FOOTER_TOP - 54f, contentW, textPaint(22f, 0xFF6B655B.toInt(), regular), 1)

        progress(SharePosterProgress(86, HeikaLocale.t("生成二维码")))
        yield()
        drawSwissFooter(
            canvas = canvas,
            input = input,
            bold = bold,
            regular = regular,
            kickerText = "INDEX / PRINT",
            captionText = "扫码直达完整内容",
            ruleColor = 0xFF141414.toInt(),
            kickerColor = 0xFF9C7E41.toInt(),
            brandColor = 0xFF141414.toInt(),
            captionColor = 0xFF6B655B.toInt(),
            qrColor = 0xFF181B24.toInt(),
        )
    }

    private suspend fun drawFusion(
        canvas: Canvas,
        input: SharePosterInput,
        cover: Bitmap?,
        bold: Typeface,
        regular: Typeface,
        progress: suspend (SharePosterProgress) -> Unit,
    ) {
        // 瑞士全出血海报风：无左上角胶囊、无正文框线，强标题层级压于封面渐隐下沿
        canvas.drawColor(0xFF101014.toInt())

        val coverH = 660f
        drawCover(canvas, cover, 0f, 0f, WIDTH.toFloat(), coverH, 0f, false)
        val topScrim = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(
                0f, 0f, 0f, 180f,
                intArrayOf(0x99000000.toInt(), 0x00000000),
                floatArrayOf(0f, 1f),
                Shader.TileMode.CLAMP,
            )
        }
        canvas.drawRect(0f, 0f, WIDTH.toFloat(), 180f, topScrim)
        val scrim = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(
                0f, 300f, 0f, coverH,
                intArrayOf(0x00101014, 0xCC101014.toInt(), 0xFF101014.toInt()),
                floatArrayOf(0f, 0.62f, 1f),
                Shader.TileMode.CLAMP,
            )
        }
        canvas.drawRect(0f, 300f, WIDTH.toFloat(), coverH, scrim)

        progress(SharePosterProgress(72, HeikaLocale.t("合成封面与文字")))
        yield()

        val contentW = WIDTH - MARGIN * 2
        // 顶部无胶囊纯文字刊头 + 细白线
        val headerY = 56f
        val leftKicker = "HEIKA  ·  ${input.tag.ifBlank { "FEATURED" }}"
        drawText(
            canvas,
            leftKicker,
            MARGIN,
            headerY,
            560f,
            textPaint(20f, 0xFFF3EFE6.toInt(), bold).apply { letterSpacing = 0.14f },
            1,
        )
        if (input.date.isNotBlank()) {
            val datePaint = textPaint(20f, 0xFFD0CEC9.toInt(), regular).apply {
                textAlign = Paint.Align.RIGHT
                letterSpacing = 0.08f
            }
            val fm = datePaint.fontMetrics
            canvas.drawText(input.date, WIDTH - MARGIN, headerY - fm.ascent - 1f, datePaint)
        }
        drawHairline(canvas, MARGIN, WIDTH - MARGIN, 94f, 0x4DFFFFFF, 1.2f)

        var cursor = 456f
        val titleH = drawText(canvas, input.title, MARGIN, cursor, contentW, textPaint(62f, 0xFFFFFFFF.toInt(), bold), 2)
        cursor += maxOf(titleH, 80f) + 18f

        val meta = metaLine(input)
        if (meta.isNotBlank()) {
            val metaH = drawText(canvas, meta, MARGIN, cursor, contentW, textPaint(25f, 0xFFB8B6BE.toInt(), regular), 1)
            cursor += metaH
        }

        val dividerY = maxOf(cursor + 34f, coverH + 18f)
        drawHairline(canvas, MARGIN, WIDTH - MARGIN, dividerY, 0x26FFFFFF, 1.2f)

        val bodyTop = dividerY + 34f
        val bodyText = resolveBodyExcerpt(input)
        if (bodyText.isNotBlank()) {
            val bodyPaint = textPaint(31f, 0xFFD8D6DD.toInt(), regular)
            val availH = (FOOTER_TOP - 34f - bodyTop).coerceAtLeast(60f)
            val maxLines = (availH / lineHeight(bodyPaint)).toInt().coerceIn(2, 6)
            drawText(canvas, bodyText, MARGIN, bodyTop, contentW, bodyPaint, maxLines)
        }

        progress(SharePosterProgress(86, HeikaLocale.t("生成二维码")))
        yield()
        drawSwissFooter(
            canvas = canvas,
            input = input,
            bold = bold,
            regular = regular,
            kickerText = "POSTER / HEIKA",
            captionText = "长按或扫码阅读全文",
            ruleColor = 0x26FFFFFF,
            kickerColor = 0xFFD4B77A.toInt(),
            brandColor = 0xFFFFFFFF.toInt(),
            captionColor = 0xFF9A98A0.toInt(),
            qrColor = 0xFFF5F2EB.toInt(),
        )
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
