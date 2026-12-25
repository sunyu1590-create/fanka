package com.heika.nativeapp.ui

import android.graphics.Bitmap
import android.graphics.Color
import android.util.Base64
import android.util.LruCache
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * 原生端 ThumbHash 超紧凑图像占位解码器（基于 Evan Wallace MIT 算法，零外部依赖）：
 * - ~28 字节 Base64 同步解码为柔和彩色 Bitmap 占位，零额外 HTTP 请求且消除图片加载前白块闪烁；
 * - 内置 120 条 Bitmap LruCache，列表快速滑动重组时 O(1) 命中。
 */
object ThumbHashDecoder {
    private val bitmapCache = LruCache<String, Bitmap>(120)

    fun approximateAspectRatio(base64: String?): Float? {
        val hash = decodeBase64(base64) ?: return null
        return approximateAspectRatio(hash)
    }

    fun approximateAspectRatio(hash: ByteArray): Float {
        if (hash.size < 5) return 1f
        val header = hash[3].toInt() and 0xFF
        val hasAlpha = (hash[2].toInt() and 0x80) != 0
        val isLandscape = (hash[4].toInt() and 0x80) != 0
        val lx = if (isLandscape) (if (hasAlpha) 5 else 7) else (header and 7)
        val ly = if (isLandscape) (header and 7) else (if (hasAlpha) 5 else 7)
        return lx.toFloat() / max(1, ly).toFloat()
    }

    fun decodeToBitmap(base64: String?): Bitmap? {
        val key = base64?.trim().orEmpty()
        if (key.isEmpty()) return null
        bitmapCache.get(key)?.let { if (!it.isRecycled) return it }

        val hash = decodeBase64(key) ?: return null
        val decoded = decodeRgba(hash)
        val pixels = IntArray(decoded.width * decoded.height)
        var p = 0
        var i = 0
        while (p < pixels.size) {
            val r = decoded.rgba[i].toInt() and 0xFF
            val g = decoded.rgba[i + 1].toInt() and 0xFF
            val b = decoded.rgba[i + 2].toInt() and 0xFF
            val a = decoded.rgba[i + 3].toInt() and 0xFF
            pixels[p] = Color.argb(a, r, g, b)
            p += 1
            i += 4
        }
        val bitmapConfig = if (decoded.hasAlpha) Bitmap.Config.ARGB_8888 else Bitmap.Config.RGB_565
        val bitmap = Bitmap.createBitmap(pixels, decoded.width, decoded.height, bitmapConfig)
        bitmapCache.put(key, bitmap)
        return bitmap
    }

    private fun decodeBase64(raw: String?): ByteArray? {
        val clean = raw?.trim().orEmpty()
        if (clean.isEmpty()) return null
        return runCatching {
            val bytes = Base64.decode(clean, Base64.DEFAULT)
            if (bytes.size >= 5) bytes else null
        }.getOrNull()
    }

    private data class DecodedRgba(val width: Int, val height: Int, val rgba: ByteArray, val hasAlpha: Boolean)

    private fun decodeRgba(hash: ByteArray): DecodedRgba {
        val h24 = (hash[0].toInt() and 0xFF) or
            ((hash[1].toInt() and 0xFF) shl 8) or
            ((hash[2].toInt() and 0xFF) shl 16)
        val h16 = (hash[3].toInt() and 0xFF) or ((hash[4].toInt() and 0xFF) shl 8)

        val lDc = (h24 and 63) / 63.0
        val pDc = ((h24 shr 6) and 63) / 31.5 - 1.0
        val qDc = ((h24 shr 12) and 63) / 31.5 - 1.0
        val lScale = ((h24 shr 18) and 31) / 31.0
        val hasAlpha = (h24 shr 23) != 0
        val pScale = ((h16 shr 3) and 63) / 63.0
        val qScale = ((h16 shr 9) and 63) / 63.0
        val isLandscape = (h16 shr 15) != 0
        val lx = max(3, if (isLandscape) (if (hasAlpha) 5 else 7) else (h16 and 7))
        val ly = max(3, if (isLandscape) (h16 and 7) else (if (hasAlpha) 5 else 7))
        val aDc = if (hasAlpha && hash.size > 5) (hash[5].toInt() and 15) / 15.0 else 1.0
        val aScale = if (hasAlpha && hash.size > 5) ((hash[5].toInt() shr 4) and 15) / 15.0 else 1.0

        val acStart = if (hasAlpha) 6 else 5
        var acIndex = 0
        fun decodeChannel(nx: Int, ny: Int, scale: Double): DoubleArray {
            val list = ArrayList<Double>()
            for (cy in 0 until ny) {
                var cx = if (cy > 0) 0 else 1
                while (cx * ny < nx * (ny - cy)) {
                    val idx = acStart + (acIndex shr 1)
                    val byteVal = if (idx < hash.size) (hash[idx].toInt() and 0xFF) else 0
                    val nibble = (byteVal shr ((acIndex and 1) shl 2)) and 15
                    list.add((nibble / 7.5 - 1.0) * scale)
                    acIndex += 1
                    cx += 1
                }
            }
            return list.toDoubleArray()
        }

        val lAc = decodeChannel(lx, ly, lScale)
        val pAc = decodeChannel(3, 3, pScale * 1.25)
        val qAc = decodeChannel(3, 3, qScale * 1.25)
        val aAc = if (hasAlpha) decodeChannel(5, 5, aScale) else DoubleArray(0)

        val ratio = approximateAspectRatio(hash)
        val w = (if (ratio > 1f) 32f else 32f * ratio).roundToInt().coerceAtLeast(1)
        val h = (if (ratio > 1f) 32f / ratio else 32f).roundToInt().coerceAtLeast(1)
        val rgba = ByteArray(w * h * 4)
        val maxXBasis = max(lx, if (hasAlpha) 5 else 3)
        val maxYBasis = max(ly, if (hasAlpha) 5 else 3)
        // 预计算余弦基表：把嵌套像素循环里上万次 cos() 降到 ~400 次，输出位级一致。
        val cosX = Array(w) { x -> DoubleArray(maxXBasis) { cx -> cos((PI / w) * (x + 0.5) * cx) } }
        val cosY = Array(h) { y -> DoubleArray(maxYBasis) { cy -> cos((PI / h) * (y + 0.5) * cy) } }

        var out = 0
        for (y in 0 until h) {
            val fy = cosY[y]
            for (x in 0 until w) {
                val fx = cosX[x]
                var l = lDc
                var p = pDc
                var q = qDc
                var a = aDc

                var j = 0
                for (cy in 0 until ly) {
                    val fy2 = fy[cy] * 2.0
                    var cx = if (cy > 0) 0 else 1
                    while (cx * ly < lx * (ly - cy)) {
                        l += lAc[j] * fx[cx] * fy2
                        j += 1
                        cx += 1
                    }
                }
                j = 0
                for (cy in 0 until 3) {
                    val fy2 = fy[cy] * 2.0
                    var cx = if (cy > 0) 0 else 1
                    while (cx < 3 - cy) {
                        val f = fx[cx] * fy2
                        p += pAc[j] * f
                        q += qAc[j] * f
                        j += 1
                        cx += 1
                    }
                }
                if (hasAlpha) {
                    j = 0
                    for (cy in 0 until 5) {
                        val fy2 = fy[cy] * 2.0
                        var cx = if (cy > 0) 0 else 1
                        while (cx < 5 - cy) {
                            a += aAc[j] * fx[cx] * fy2
                            j += 1
                            cx += 1
                        }
                    }
                }

                val b = l - (2.0 / 3.0) * p
                val r = (3.0 * l - b + q) / 2.0
                val g = r - q
                rgba[out] = (max(0.0, min(1.0, r)) * 255.0).roundToInt().toByte()
                rgba[out + 1] = (max(0.0, min(1.0, g)) * 255.0).roundToInt().toByte()
                rgba[out + 2] = (max(0.0, min(1.0, b)) * 255.0).roundToInt().toByte()
                rgba[out + 3] = (max(0.0, min(1.0, a)) * 255.0).roundToInt().toByte()
                out += 4
            }
        }
        return DecodedRgba(w, h, rgba, hasAlpha)
    }
}
