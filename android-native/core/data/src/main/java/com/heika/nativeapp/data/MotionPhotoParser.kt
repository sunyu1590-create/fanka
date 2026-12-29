package com.heika.nativeapp.data

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.nio.charset.StandardCharsets
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Result of inspecting raw media bytes for Live Photo / Motion Photo / Animated image support.
 */
sealed class LivePhotoParseResult {
    data class MotionPhoto(
        val coverFile: File,
        val coverMime: String,
        val motionFile: File,
        val motionMime: String,
    ) : LivePhotoParseResult()

    data class AnimatedImage(
        val mime: String,
    ) : LivePhotoParseResult()

    data object NotLivePhoto : LivePhotoParseResult()
}

/**
 * Multi-brand Android Motion Photo detector and splitter operating strictly on raw
 * `ContentResolver.openInputStream(uri)` bytes (never decodes through Bitmap first so
 * embedded XMP metadata and trailing MP4 payloads remain untouched).
 *
 * Supported formats:
 * 1. Google Motion Photo v1 (`GCamera:MicroVideoOffset` in XMP APP1)
 * 2. Google Motion Photo v2 / Ultra / OPPO / OnePlus / Realme / Xiaomi / vivo
 *    (`Container:Directory` `Item:Semantic="MotionPhoto"` / `Item:Mime="video/mp4"` + `Item:Length`)
 * 3. Safe trailing ISO BMFF scan (trailing 30 MB, validates `ftyp` + `moov`/`mdat` boxes)
 * 4. Animated GIF (`GIF87a`/`GIF89a` with >= 2 image descriptors) & Animated WebP (`VP8X` bit `0x02`)
 */
object MotionPhotoParser {
    private const val CACHE_DIR_NAME = "heika_live_photo"
    private const val MAX_SCAN_BYTES = 60L * 1024L * 1024L
    private const val MAX_MOTION_BYTES = 30L * 1024L * 1024L
    private const val MAX_XMP_SCAN_BYTES = 4L * 1024L * 1024L
    private const val TRAILING_SCAN_WINDOW_BYTES = 30L * 1024L * 1024L
    private const val STALE_TEMP_AGE_MS = 24L * 60L * 60L * 1000L
    private const val MAX_FTYP_BOX_SIZE = 256
    private const val EOI_SEARCH_WINDOW_BYTES = 64L * 1024L
    private const val COPY_BUFFER_SIZE = 64 * 1024

    private val SUPPORTED_BRANDS = setOf(
        "mp41", "mp42", "isom", "qt  ", "avc1", "M4V ",
        "iso2", "iso3", "iso4", "iso5", "iso6",
        "hvc1", "hev1", "M4VP", "3gp4", "3gp5",
    )

    private val MICRO_VIDEO_OFFSET_ATTR_REGEX = Regex(
        """(?:GCamera|opCamera|miui|vivo|cam)?\s*:?\s*(?:MicroVideoOffset|MotionPhotoOffset)\s*=\s*["'](\d+)["']""",
        RegexOption.IGNORE_CASE,
    )
    private val MICRO_VIDEO_OFFSET_ELEM_REGEX = Regex(
        """<\s*(?:[A-Za-z0-9_]+:)?(?:MicroVideoOffset|MotionPhotoOffset)\s*>\s*(\d+)\s*<""",
        RegexOption.IGNORE_CASE,
    )
    private val DIRECTORY_BLOCK_REGEX = Regex(
        """<Container:Directory[\s\S]*?</Container:Directory>""",
        RegexOption.IGNORE_CASE,
    )
    private val RDF_LI_REGEX = Regex(
        """<rdf:li\b[\s\S]*?(?:/>|</rdf:li>)""",
        RegexOption.IGNORE_CASE,
    )
    private val ITEM_SELF_REGEX = Regex(
        """<(?:Container|GContainer):Item\b[^>]*/>""",
        RegexOption.IGNORE_CASE,
    )
    private val ITEM_MIME_REGEX = Regex("""Item:Mime\s*=\s*["']([^"']+)["']""", RegexOption.IGNORE_CASE)
    private val ITEM_MIME_ELEM_REGEX = Regex("""<Item:Mime>\s*([^<]+?)\s*</Item:Mime>""", RegexOption.IGNORE_CASE)
    private val ITEM_SEMANTIC_REGEX = Regex("""Item:Semantic\s*=\s*["']([^"']+)["']""", RegexOption.IGNORE_CASE)
    private val ITEM_SEMANTIC_ELEM_REGEX = Regex("""<Item:Semantic>\s*([^<]+?)\s*</Item:Semantic>""", RegexOption.IGNORE_CASE)
    private val ITEM_LENGTH_REGEX = Regex("""Item:Length\s*=\s*["'](\d+)["']""", RegexOption.IGNORE_CASE)
    private val ITEM_LENGTH_ELEM_REGEX = Regex("""<Item:Length>\s*(\d+)\s*</Item:Length>""", RegexOption.IGNORE_CASE)
    private val ITEM_PADDING_REGEX = Regex("""Item:Padding\s*=\s*["'](\d+)["']""", RegexOption.IGNORE_CASE)
    private val ITEM_PADDING_ELEM_REGEX = Regex("""<Item:Padding>\s*(\d+)\s*</Item:Padding>""", RegexOption.IGNORE_CASE)

    private fun cacheDir(context: Context): File =
        File(context.applicationContext.cacheDir, CACHE_DIR_NAME).apply { mkdirs() }

    private fun sweepStaleTempFiles(dir: File) {
        val cutoff = System.currentTimeMillis() - STALE_TEMP_AGE_MS
        runCatching {
            dir.listFiles()?.forEach { file ->
                if (file.isFile && file.lastModified() in 1L until cutoff) {
                    file.delete()
                }
            }
        }
    }

    /**
     * Safely deletes a split temporary file produced by [parse].
     */
    fun cleanup(file: File?) {
        if (file == null) return
        runCatching {
            if (file.exists()) file.delete()
        }
    }

    /**
     * Inspects [uri] on [Dispatchers.IO] without decoding images through Bitmap.
     */
    suspend fun parse(context: Context, uri: Uri): LivePhotoParseResult = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        val declaredSize = runCatching {
            resolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst() && !c.isNull(0)) c.getLong(0) else -1L
            } ?: -1L
        }.getOrDefault(-1L)
        if (declaredSize > MAX_SCAN_BYTES) return@withContext LivePhotoParseResult.NotLivePhoto

        val dir = cacheDir(context)
        sweepStaleTempFiles(dir)
        val tempFile = File(dir, "raw_${UUID.randomUUID()}.bin")
        try {
            val totalBytes = copyBounded(resolver, uri, tempFile) ?: return@withContext LivePhotoParseResult.NotLivePhoto
            if (totalBytes < 16L) return@withContext LivePhotoParseResult.NotLivePhoto

            RandomAccessFile(tempFile, "r").use { raf ->
                val headerLen = minOf(totalBytes, 32L).toInt()
                val header = ByteArray(headerLen)
                raf.seek(0L)
                raf.readFully(header)

                // 1) Animated GIF detection
                if (isGifHeader(header)) {
                    return@withContext if (isAnimatedGif(raf, totalBytes)) {
                        LivePhotoParseResult.AnimatedImage("image/gif")
                    } else {
                        LivePhotoParseResult.NotLivePhoto
                    }
                }

                // 2) Animated WebP detection
                if (isWebpHeader(header)) {
                    return@withContext if (isAnimatedWebp(raf, totalBytes)) {
                        LivePhotoParseResult.AnimatedImage("image/webp")
                    } else {
                        LivePhotoParseResult.NotLivePhoto
                    }
                }

                // 3) JPEG Motion Photo detection & split
                if (!isJpegHeader(header)) {
                    return@withContext LivePhotoParseResult.NotLivePhoto
                }

                val xmpChunks = extractJpegXmp(raf, totalBytes)
                var videoStart: Long? = null
                var videoEnd: Long = totalBytes

                // Priority A: Google Motion Photo v2 / Ultra / OEM Container:Directory
                for (xmp in xmpChunks) {
                    val v2Range = parseMotionPhotoV2Range(xmp)
                    if (v2Range != null && v2Range.startFromEnd > 1024L && v2Range.startFromEnd < totalBytes - 1024L) {
                        val candidateStart = totalBytes - v2Range.startFromEnd
                        val candidateEnd = (candidateStart + v2Range.length).coerceAtMost(totalBytes)
                        if (isValidIsoBmffStart(raf, candidateStart, candidateEnd)) {
                            videoStart = candidateStart
                            videoEnd = candidateEnd
                            break
                        }
                    }
                }

                // Priority B: Google Motion Photo v1 GCamera:MicroVideoOffset (and OEM offset attrs)
                if (videoStart == null) {
                    for (xmp in xmpChunks) {
                        val v1Offset = parseMicroVideoOffset(xmp)
                        if (v1Offset != null && v1Offset > 1024L && v1Offset < totalBytes - 1024L) {
                            val candidate = totalBytes - v1Offset
                            if (isValidIsoBmffStart(raf, candidate, totalBytes)) {
                                videoStart = candidate
                                videoEnd = totalBytes
                                break
                            }
                        }
                    }
                }

                // Priority C: Safe trailing 30 MB ISO BMFF box scan (vivo/iQOO/Huawei/Honor exports)
                if (videoStart == null) {
                    videoStart = findTrailingIsoBmffStart(raf, totalBytes)
                    videoEnd = totalBytes
                }

                val splitAt = videoStart ?: return@withContext LivePhotoParseResult.NotLivePhoto
                val motionLen = videoEnd - splitAt
                if (splitAt < 256L || motionLen < 1024L || motionLen > MAX_MOTION_BYTES) {
                    return@withContext LivePhotoParseResult.NotLivePhoto
                }
                val coverEnd = findJpegEoiNear(raf, splitAt)?.takeIf { it >= 256L } ?: splitAt

                val motionBrand = readFourCC(raf, splitAt + 8L)
                val motionMime = if (motionBrand == "qt  ") "video/quicktime" else "video/mp4"
                val motionExt = if (motionMime == "video/quicktime") "mov" else "mp4"

                val id = UUID.randomUUID().toString()
                val coverFile = File(dir, "cover_$id.jpg")
                val motionFile = File(dir, "motion_$id.$motionExt")
                try {
                    copySlice(raf, 0L, coverEnd, coverFile)
                    copySlice(raf, splitAt, motionLen, motionFile)
                } catch (_: Throwable) {
                    cleanup(coverFile)
                    cleanup(motionFile)
                    return@withContext LivePhotoParseResult.NotLivePhoto
                }

                LivePhotoParseResult.MotionPhoto(
                    coverFile = coverFile,
                    coverMime = "image/jpeg",
                    motionFile = motionFile,
                    motionMime = motionMime,
                )
            }
        } catch (_: Throwable) {
            LivePhotoParseResult.NotLivePhoto
        } finally {
            cleanup(tempFile)
        }
    }

    private fun copyBounded(
        resolver: android.content.ContentResolver,
        uri: Uri,
        dest: File,
    ): Long? {
        val stream = resolver.openInputStream(uri) ?: return null
        stream.use { input ->
            FileOutputStream(dest).use { out ->
                val buf = ByteArray(COPY_BUFFER_SIZE)
                var total = 0L
                while (true) {
                    val read = input.read(buf)
                    if (read <= 0) break
                    total += read
                    if (total > MAX_SCAN_BYTES) return null
                    out.write(buf, 0, read)
                }
                return total
            }
        }
    }

    private fun copySlice(raf: RandomAccessFile, start: Long, length: Long, dest: File) {
        raf.seek(start)
        FileOutputStream(dest).use { out ->
            val buf = ByteArray(COPY_BUFFER_SIZE)
            var remaining = length
            while (remaining > 0L) {
                val toRead = minOf(remaining, buf.size.toLong()).toInt()
                val read = raf.read(buf, 0, toRead)
                if (read <= 0) break
                out.write(buf, 0, read)
                remaining -= read
            }
        }
    }

    private fun isJpegHeader(h: ByteArray): Boolean =
        h.size >= 3 && (h[0].toInt() and 0xFF) == 0xFF && (h[1].toInt() and 0xFF) == 0xD8 && (h[2].toInt() and 0xFF) == 0xFF

    private fun isGifHeader(h: ByteArray): Boolean {
        if (h.size < 6) return false
        val sig = String(h, 0, 6, StandardCharsets.US_ASCII)
        return sig == "GIF87a" || sig == "GIF89a"
    }

    private fun isWebpHeader(h: ByteArray): Boolean {
        if (h.size < 12) return false
        val riff = String(h, 0, 4, StandardCharsets.US_ASCII)
        val webp = String(h, 8, 4, StandardCharsets.US_ASCII)
        return riff == "RIFF" && webp == "WEBP"
    }

    private fun isAnimatedGif(raf: RandomAccessFile, totalBytes: Long): Boolean {
        if (totalBytes < 14L) return false
        raf.seek(10L)
        val packed = raf.readUnsignedByte()
        var pos = 13L
        if ((packed and 0x80) != 0) {
            val gctSize = 3L * (1L shl ((packed and 0x07) + 1))
            pos += gctSize
        }
        var frameCount = 0
        while (pos < totalBytes) {
            raf.seek(pos)
            val introducer = raf.readUnsignedByte()
            pos += 1L
            when (introducer) {
                0x3B -> break // Trailer
                0x21 -> {
                    // Extension block: label + sub-blocks
                    if (pos >= totalBytes) break
                    pos += 1L // Skip extension label
                    pos = skipGifSubBlocks(raf, pos, totalBytes)
                }
                0x2C -> {
                    // Image descriptor (9 bytes left after introducer)
                    if (pos + 9L > totalBytes) break
                    frameCount += 1
                    if (frameCount >= 2) return true
                    raf.seek(pos + 8L)
                    val imgPacked = raf.readUnsignedByte()
                    pos += 9L
                    if ((imgPacked and 0x80) != 0) {
                        val lctSize = 3L * (1L shl ((imgPacked and 0x07) + 1))
                        pos += lctSize
                    }
                    if (pos >= totalBytes) break
                    pos += 1L // LZW minimum code size
                    pos = skipGifSubBlocks(raf, pos, totalBytes)
                }
                else -> break
            }
        }
        return frameCount >= 2
    }

    private fun skipGifSubBlocks(raf: RandomAccessFile, startPos: Long, totalBytes: Long): Long {
        var pos = startPos
        while (pos < totalBytes) {
            raf.seek(pos)
            val blockSize = raf.readUnsignedByte()
            pos += 1L
            if (blockSize == 0) return pos
            pos += blockSize.toLong()
        }
        return totalBytes
    }

    private fun isAnimatedWebp(raf: RandomAccessFile, totalBytes: Long): Boolean {
        var pos = 12L
        val fourCc = ByteArray(4)
        while (pos + 8L <= totalBytes) {
            raf.seek(pos)
            raf.readFully(fourCc)
            val tag = String(fourCc, StandardCharsets.US_ASCII)
            val chunkSize = readLeUInt32(raf)
            val payloadStart = pos + 8L
            if (tag == "VP8X" && chunkSize >= 1L && payloadStart < totalBytes) {
                raf.seek(payloadStart)
                val flags = raf.readUnsignedByte()
                if ((flags and 0x02) != 0) return true
            }
            if (tag == "ANIM" || tag == "ANMF") return true
            val padded = chunkSize + (chunkSize and 1L)
            pos = payloadStart + padded
            if (padded < 0L || pos <= payloadStart) break
        }
        return false
    }

    private fun extractJpegXmp(raf: RandomAccessFile, totalBytes: Long): List<String> {
        val result = mutableListOf<String>()
        val xmpPrefix = "http://ns.adobe.com/xap/1.0/\u0000".toByteArray(StandardCharsets.US_ASCII)
        val scanLimit = minOf(totalBytes, MAX_XMP_SCAN_BYTES)
        var pos = 2L
        while (pos + 4L <= scanLimit) {
            raf.seek(pos)
            val markerPrefix = raf.readUnsignedByte()
            if (markerPrefix != 0xFF) break
            var marker = raf.readUnsignedByte()
            while (marker == 0xFF && pos + 2L < scanLimit) {
                pos += 1L
                marker = raf.readUnsignedByte()
            }
            // SOS or EOI terminates JPEG header metadata scan
            if (marker == 0xDA || marker == 0xD9) break
            // Standalone markers without length
            if (marker == 0x01 || marker in 0xD0..0xD7) {
                pos += 2L
                continue
            }
            val segLen = raf.readUnsignedShort()
            if (segLen < 2) break
            val payloadStart = pos + 4L
            val payloadLen = segLen - 2
            if (marker == 0xE1 && payloadLen > xmpPrefix.size && payloadStart + payloadLen <= totalBytes) {
                val head = ByteArray(xmpPrefix.size)
                raf.seek(payloadStart)
                raf.readFully(head)
                if (head.contentEquals(xmpPrefix)) {
                    val xmlLen = payloadLen - xmpPrefix.size
                    val xmlBytes = ByteArray(xmlLen)
                    raf.readFully(xmlBytes)
                    result.add(String(xmlBytes, StandardCharsets.UTF_8))
                }
            }
            pos = payloadStart + payloadLen
        }
        return result
    }

    private fun parseMicroVideoOffset(xmp: String): Long? {
        MICRO_VIDEO_OFFSET_ATTR_REGEX.find(xmp)?.groupValues?.getOrNull(1)?.toLongOrNull()?.let {
            if (it > 0L) return it
        }
        MICRO_VIDEO_OFFSET_ELEM_REGEX.find(xmp)?.groupValues?.getOrNull(1)?.toLongOrNull()?.let {
            if (it > 0L) return it
        }
        return null
    }

    private data class DirItem(val mime: String, val semantic: String, val length: Long, val padding: Long)
    private data class MotionV2Range(val startFromEnd: Long, val length: Long)

    private fun parseMotionPhotoV2Range(xmp: String): MotionV2Range? {
        val dirBlock = DIRECTORY_BLOCK_REGEX.find(xmp)?.value ?: xmp
        val itemMatches = ITEM_SELF_REGEX.findAll(dirBlock).map { it.value }.toList()
            .ifEmpty { RDF_LI_REGEX.findAll(dirBlock).map { it.value }.toList() }
        if (itemMatches.isEmpty()) return null

        val items = itemMatches.mapNotNull { block ->
            val mime = (ITEM_MIME_REGEX.find(block)?.groupValues?.getOrNull(1)
                ?: ITEM_MIME_ELEM_REGEX.find(block)?.groupValues?.getOrNull(1)).orEmpty().trim().lowercase()
            val semantic = (ITEM_SEMANTIC_REGEX.find(block)?.groupValues?.getOrNull(1)
                ?: ITEM_SEMANTIC_ELEM_REGEX.find(block)?.groupValues?.getOrNull(1)).orEmpty().trim().lowercase()
            val length = (ITEM_LENGTH_REGEX.find(block)?.groupValues?.getOrNull(1)
                ?: ITEM_LENGTH_ELEM_REGEX.find(block)?.groupValues?.getOrNull(1))?.toLongOrNull() ?: 0L
            val padding = (ITEM_PADDING_REGEX.find(block)?.groupValues?.getOrNull(1)
                ?: ITEM_PADDING_ELEM_REGEX.find(block)?.groupValues?.getOrNull(1))?.toLongOrNull() ?: 0L
            if (mime.isEmpty() && semantic.isEmpty() && length == 0L) null
            else DirItem(mime = mime, semantic = semantic, length = length, padding = padding)
        }
        val motionIdx = items.indexOfFirst { item ->
            (item.semantic == "motionphoto" || item.semantic == "microvideo" || item.mime.startsWith("video/")) &&
                item.length >= 1024L
        }
        if (motionIdx < 0) return null
        val motionItem = items[motionIdx]
        // Match Web lib/motion-photo.ts: include both Item:Length and Item:Padding for trailing items.
        val trailingBytes = if (motionIdx + 1 < items.size) {
            items.subList(motionIdx + 1, items.size).sumOf { it.length.coerceAtLeast(0L) + it.padding.coerceAtLeast(0L) }
        } else 0L
        return MotionV2Range(
            startFromEnd = motionItem.length + trailingBytes,
            length = motionItem.length,
        )
    }

    private fun findJpegEoiNear(raf: RandomAccessFile, splitAt: Long): Long? {
        if (splitAt < 2L) return null
        val start = maxOf(0L, splitAt - EOI_SEARCH_WINDOW_BYTES)
        val len = (splitAt - start).toInt()
        if (len < 2) return null
        val buf = ByteArray(len)
        raf.seek(start)
        raf.readFully(buf)
        var i = len - 2
        while (i >= 0) {
            if ((buf[i].toInt() and 0xFF) == 0xFF && (buf[i + 1].toInt() and 0xFF) == 0xD9) {
                return start + i + 2L
            }
            i -= 1
        }
        return null
    }

    private fun findTrailingIsoBmffStart(raf: RandomAccessFile, totalBytes: Long): Long? {
        val windowStart = maxOf(1024L, totalBytes - TRAILING_SCAN_WINDOW_BYTES)
        val buffer = ByteArray(COPY_BUFFER_SIZE + 16)
        var pos = windowStart
        while (pos < totalBytes - 16L) {
            val toRead = minOf(buffer.size.toLong(), totalBytes - pos).toInt()
            raf.seek(pos)
            val read = raf.read(buffer, 0, toRead)
            if (read < 16) break
            val maxI = read - 16
            var i = 0
            while (i <= maxI) {
                // Match 'f''t''y''p' at i + 4
                if (buffer[i + 4] == 0x66.toByte() &&
                    buffer[i + 5] == 0x74.toByte() &&
                    buffer[i + 6] == 0x79.toByte() &&
                    buffer[i + 7] == 0x70.toByte()
                ) {
                    val boxSize = readBeInt(buffer, i)
                    val brand = String(buffer, i + 8, 4, StandardCharsets.US_ASCII)
                    val absPos = pos + i
                    if (boxSize in 16..MAX_FTYP_BOX_SIZE && brand in SUPPORTED_BRANDS && isValidIsoBmffStart(raf, absPos, totalBytes)) {
                        return absPos
                    }
                }
                i += 1
            }
            if (pos + read >= totalBytes) break
            pos += (read - 16).coerceAtLeast(1)
        }
        return null
    }

    private fun isValidIsoBmffStart(raf: RandomAccessFile, start: Long, endOffset: Long): Boolean {
        if (start < 256L || start + 16L > endOffset) return false
        raf.seek(start)
        val head = ByteArray(12)
        raf.readFully(head)
        val ftypSize = readBeInt(head, 0)
        val ftypTag = String(head, 4, 4, StandardCharsets.US_ASCII)
        val brand = String(head, 8, 4, StandardCharsets.US_ASCII)
        if (ftypTag != "ftyp" || ftypSize !in 16..MAX_FTYP_BOX_SIZE || brand !in SUPPORTED_BRANDS) return false
        if (start + ftypSize > endOffset) return false

        var pos = start
        var hasMoov = false
        var hasMdat = false
        var boxes = 0
        while (pos + 8L <= endOffset && boxes < 64) {
            raf.seek(pos)
            val boxSizeU32 = readBeUInt32(raf)
            val tag = readFourCC(raf, pos + 4L)
            val actualSize = when (boxSizeU32) {
                0L -> endOffset - pos
                1L -> {
                    if (pos + 16L > endOffset) return false
                    raf.seek(pos + 8L)
                    raf.readLong()
                }
                else -> boxSizeU32
            }
            if (actualSize < 8L || pos + actualSize > endOffset) return false
            if (tag == "moov") hasMoov = true
            if (tag == "mdat") hasMdat = true
            boxes += 1
            pos += actualSize
            if (hasMoov && hasMdat) return true
        }
        return hasMoov && hasMdat
    }

    private fun readFourCC(raf: RandomAccessFile, offset: Long): String {
        val bytes = ByteArray(4)
        raf.seek(offset)
        raf.readFully(bytes)
        return String(bytes, StandardCharsets.US_ASCII)
    }

    private fun readBeInt(bytes: ByteArray, offset: Int): Int =
        ((bytes[offset].toInt() and 0xFF) shl 24) or
            ((bytes[offset + 1].toInt() and 0xFF) shl 16) or
            ((bytes[offset + 2].toInt() and 0xFF) shl 8) or
            (bytes[offset + 3].toInt() and 0xFF)

    private fun readBeUInt32(raf: RandomAccessFile): Long =
        raf.readInt().toLong() and 0xFFFFFFFFL

    private fun readLeUInt32(raf: RandomAccessFile): Long {
        val b0 = raf.readUnsignedByte().toLong()
        val b1 = raf.readUnsignedByte().toLong()
        val b2 = raf.readUnsignedByte().toLong()
        val b3 = raf.readUnsignedByte().toLong()
        return b0 or (b1 shl 8) or (b2 shl 16) or (b3 shl 24)
    }
}
