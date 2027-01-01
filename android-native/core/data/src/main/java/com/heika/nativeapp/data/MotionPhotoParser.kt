package com.heika.nativeapp.data

import android.Manifest
import android.content.ContentResolver
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.OpenableColumns
import androidx.core.content.ContextCompat
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.nio.charset.StandardCharsets
import java.util.UUID
import kotlin.math.abs
import kotlin.math.roundToInt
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
        val presentationTimestampUs: Long = 0L,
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
 * 1. Google Motion Photo v1/v2 (`GCamera:`, `Container:Directory`, GainMap / MPF, ExtendedXMP)
 * 2. OPPO / OnePlus / Realme ColorOS OLive (`olive:`, `oplus:`, `opCamera:`)
 * 3. vivo / iQOO OriginOS / FuntouchOS & Xiaomi (`vivo:`, `miui:`, `cam:`)
 * 4. HEIC / HEIF Live Photos (`heic`, `heix`, `hevc`, `hevx`, `mif1`, `msf1`) with trailing MP4/MOV
 * 5. Safe trailing ISO BMFF scan (trailing 45 MB, supports `moov+mdat` and fragmented `moof+mdat`,
 *    walks up to 256 top-level boxes, and trims trailing vendor footer garbage cleanly)
 * 6. Permission-guarded `MediaStore.Video.Media` sidecar pairing for dual-file saves
 * 7. Animated GIF (`GIF87a`/`GIF89a` >= 2 frames) & Animated WebP (`VP8X` bit `0x02` / `ANIM`)
 */
object MotionPhotoParser {
    private const val CACHE_DIR_NAME = "heika_live_photo"
    private const val MAX_SCAN_BYTES = 80L * 1024L * 1024L
    private const val MAX_MOTION_BYTES = 35L * 1024L * 1024L
    private const val MAX_XMP_SCAN_BYTES = 4L * 1024L * 1024L
    private const val MAX_EXT_XMP_BYTES = 2 * 1024 * 1024
    private const val TRAILING_SCAN_WINDOW_BYTES = 45L * 1024L * 1024L
    private const val STALE_TEMP_AGE_MS = 24L * 60L * 60L * 1000L
    private const val MAX_FTYP_BOX_SIZE = 256
    private const val MAX_ISO_BOX_COUNT = 256
    private const val EOI_SEARCH_WINDOW_BYTES = 64L * 1024L
    private const val COPY_BUFFER_SIZE = 64 * 1024
    private const val MIN_MEDIA_BYTES = 1024L
    private const val MAX_COVER_DIMENSION = 2560
    private const val HEIC_JPEG_QUALITY = 92
    private const val MAX_SIDECAR_DURATION_MS = 10_000L
    private const val SIDECAR_DATE_TOLERANCE_MS = 2_000L

    private val SUPPORTED_BRANDS = setOf(
        "mp41", "mp42", "isom", "qt  ", "avc1", "M4V ",
        "iso2", "iso3", "iso4", "iso5", "iso6", "iso7", "iso8",
        "hvc1", "hev1", "av01", "mp4v", "mmp4", "f4v ", "heix",
        "M4VP", "3gp4", "3gp5",
    )

    private val HEIF_IMAGE_BRANDS = setOf(
        "heic", "heix", "hevc", "hevx", "mif1", "msf1",
    )

    private val KNOWN_TOP_LEVEL_BOXES = setOf(
        "ftyp", "styp", "moov", "mdat", "moof", "mfra", "sidx", "ssix",
        "free", "skip", "wide", "uuid", "meta", "udta", "pdin", "prft",
        "emsg", "meco", "jp  ", "jP  ", "tapt",
    )

    private val MOTION_SEMANTICS = setOf("motionphoto", "microvideo", "video", "olivephoto")

    private val XMP_PREFIX_GROUP = """(?:olive|oplus|opCamera|vivo|miui|GCamera|cam)"""

    private val MICRO_VIDEO_OFFSET_ATTR_REGEX = Regex(
        """(?:$XMP_PREFIX_GROUP\s*:\s*)?(?:MicroVideoOffset|MotionPhotoOffset|OLivePhotoOffset)\s*=\s*["'](\d+)["']""",
        RegexOption.IGNORE_CASE,
    )
    private val MICRO_VIDEO_OFFSET_ELEM_REGEX = Regex(
        """<\s*(?:$XMP_PREFIX_GROUP\s*:\s*)?(?:MicroVideoOffset|MotionPhotoOffset|OLivePhotoOffset)\s*>\s*(\d+)\s*<""",
        RegexOption.IGNORE_CASE,
    )
    private val VIDEO_LENGTH_ATTR_REGEX = Regex(
        """(?:$XMP_PREFIX_GROUP\s*:\s*)?(?:OliveVideoLength|MicroVideoLength|MotionPhotoLength|VideoLength)\s*=\s*["'](\d+)["']""",
        RegexOption.IGNORE_CASE,
    )
    private val VIDEO_LENGTH_ELEM_REGEX = Regex(
        """<\s*(?:$XMP_PREFIX_GROUP\s*:\s*)?(?:OliveVideoLength|MicroVideoLength|MotionPhotoLength|VideoLength)\s*>\s*(\d+)\s*<""",
        RegexOption.IGNORE_CASE,
    )
    private val PRESENTATION_TS_ATTR_REGEX = Regex(
        """(?:$XMP_PREFIX_GROUP\s*:\s*)?(?:MicroVideoPresentationTimestampUs|MotionPhotoPresentationTimestampUs)\s*=\s*["'](-?\d+)["']""",
        RegexOption.IGNORE_CASE,
    )
    private val PRESENTATION_TS_ELEM_REGEX = Regex(
        """<\s*(?:$XMP_PREFIX_GROUP\s*:\s*)?(?:MicroVideoPresentationTimestampUs|MotionPhotoPresentationTimestampUs)\s*>\s*(-?\d+)\s*<""",
        RegexOption.IGNORE_CASE,
    )
    private val MICRO_VIDEO_FLAG_ATTR_REGEX = Regex(
        """GCamera\s*:\s*MicroVideo\s*=\s*["']([01])["']""",
        RegexOption.IGNORE_CASE,
    )
    private val MICRO_VIDEO_FLAG_ELEM_REGEX = Regex(
        """<\s*GCamera\s*:\s*MicroVideo\s*>\s*([01])\s*<""",
        RegexOption.IGNORE_CASE,
    )
    private val DIRECTORY_BLOCK_REGEX = Regex(
        """<(?:Container|GContainer):Directory\b[\s\S]*?</(?:Container|GContainer):Directory>""",
        RegexOption.IGNORE_CASE,
    )
    private val RDF_LI_REGEX = Regex(
        """<rdf:li\b[\s\S]*?(?:/>|</rdf:li>)""",
        RegexOption.IGNORE_CASE,
    )
    private val ITEM_BLOCK_REGEX = Regex(
        """<(?:Container|GContainer):Item\b[^>]*?(?:/>|>[\s\S]*?</(?:Container|GContainer):Item>)""",
        RegexOption.IGNORE_CASE,
    )
    private val ITEM_MIME_REGEX = Regex("""Item:Mime\s*=\s*["']([^"']+)["']""", RegexOption.IGNORE_CASE)
    private val ITEM_MIME_ELEM_REGEX = Regex("""<Item:Mime[^>]*>\s*([^<]+?)\s*</Item:Mime>""", RegexOption.IGNORE_CASE)
    private val ITEM_SEMANTIC_REGEX = Regex("""Item:Semantic\s*=\s*["']([^"']+)["']""", RegexOption.IGNORE_CASE)
    private val ITEM_SEMANTIC_ELEM_REGEX = Regex("""<Item:Semantic[^>]*>\s*([^<]+?)\s*</Item:Semantic>""", RegexOption.IGNORE_CASE)
    private val ITEM_LENGTH_REGEX = Regex("""Item:Length\s*=\s*["'](\d+)["']""", RegexOption.IGNORE_CASE)
    private val ITEM_LENGTH_ELEM_REGEX = Regex("""<Item:Length[^>]*>\s*(\d+)\s*</Item:Length>""", RegexOption.IGNORE_CASE)
    private val ITEM_PADDING_REGEX = Regex("""Item:Padding\s*=\s*["'](\d+)["']""", RegexOption.IGNORE_CASE)
    private val ITEM_PADDING_ELEM_REGEX = Regex("""<Item:Padding[^>]*>\s*(\d+)\s*</Item:Padding>""", RegexOption.IGNORE_CASE)
    private val XMP_META_BLOCK_REGEX = Regex(
        """<x:xmpmeta\b[\s\S]*?</x:xmpmeta>""",
        RegexOption.IGNORE_CASE,
    )
    private val RDF_BLOCK_REGEX = Regex(
        """<rdf:RDF\b[\s\S]*?</rdf:RDF>""",
        RegexOption.IGNORE_CASE,
    )

    private val XMP_STD_PREFIX = "http://ns.adobe.com/xap/1.0/\u0000".toByteArray(StandardCharsets.US_ASCII)
    private val XMP_EXT_PREFIX = "http://ns.adobe.com/xmp/extension/\u0000".toByteArray(StandardCharsets.US_ASCII)

    private data class DirItem(val mime: String, val semantic: String, val length: Long, val padding: Long)
    private data class MotionRangeCandidate(val startFromEnd: Long, val length: Long, val allowAbsolute: Boolean = false)
    private data class IsoBmffValidation(val brand: String, val validEndOffset: Long)
    private data class HeifInspection(val firstFtypSize: Int, val trailingVideoStart: Long?, val trailingVideoEnd: Long?, val trailingBrand: String?, val xmpChunks: List<String>)
    private data class ImageMediaMeta(val stem: String, val relativePath: String?, val bucketId: String?, val dateTakenMs: Long)
    private data class VideoCandidate(val id: Long, val mime: String, val size: Long, val score: Int, val dateDiffMs: Long)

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
     * Inspects [uri] on [Dispatchers.IO] without decoding images through Bitmap first.
     * Supports embedded JPEG/HEIC Live Photos, Animated GIF/WebP, and safe permission-guarded
     * dual-file `MediaStore.Video.Media` sidecar pairing.
     */
    suspend fun parse(
        context: Context,
        uri: Uri,
        enableSidecarLookup: Boolean = true,
    ): LivePhotoParseResult = withContext(Dispatchers.IO) {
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
            val totalBytes = copyBounded(resolver, uri, tempFile, MAX_SCAN_BYTES)
                ?: return@withContext LivePhotoParseResult.NotLivePhoto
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

                val isJpeg = isJpegHeader(header)
                val isHeif = !isJpeg && isHeifHeader(header)
                if (!isJpeg && !isHeif) {
                    return@withContext LivePhotoParseResult.NotLivePhoto
                }

                val xmpChunks: List<String>
                var videoStart: Long? = null
                var videoEnd: Long = totalBytes
                var videoBrand = ""
                var minTrailingStart = 256L

                if (isHeif) {
                    val heif = inspectHeifContainer(raf, totalBytes)
                    xmpChunks = heif.xmpChunks
                    minTrailingStart = maxOf(heif.firstFtypSize.toLong(), 256L)
                    if (heif.trailingVideoStart != null && heif.trailingVideoEnd != null && !heif.trailingBrand.isNullOrEmpty()) {
                        videoStart = heif.trailingVideoStart
                        videoEnd = heif.trailingVideoEnd
                        videoBrand = heif.trailingBrand
                    }
                } else {
                    xmpChunks = extractJpegXmp(raf, totalBytes)
                }

                val presentationTsUs = extractPresentationTimestampUs(xmpChunks)

                // Priority A/B: XMP Container:Directory (including GainMap / Padding) & OEM offset/length tags
                if (videoStart == null) {
                    val resolved = resolveFromXmp(raf, totalBytes, xmpChunks, minTrailingStart, rejectHeifMajorBrands = isHeif)
                    if (resolved != null) {
                        videoStart = resolved.first
                        videoEnd = resolved.second.validEndOffset
                        videoBrand = resolved.second.brand
                    }
                }

                // Priority C: Safe trailing 45 MB ISO BMFF box scan (supports moov+mdat, moof+mdat, footer trim)
                if (videoStart == null) {
                    val found = findTrailingIsoBmffStart(
                        raf = raf,
                        totalBytes = totalBytes,
                        minStart = minTrailingStart,
                        rejectHeifMajorBrands = isHeif,
                    )
                    if (found != null) {
                        videoStart = found.first
                        videoEnd = found.second.validEndOffset
                        videoBrand = found.second.brand
                    }
                }

                val splitAt = videoStart
                if (splitAt != null) {
                    val motionLen = videoEnd - splitAt
                    if (splitAt >= 256L && motionLen in MIN_MEDIA_BYTES..MAX_MOTION_BYTES) {
                        val coverEnd = if (isJpeg) {
                            findJpegEoiNear(raf, splitAt)?.takeIf { it >= 256L } ?: splitAt
                        } else {
                            splitAt
                        }
                        val resolvedBrand = videoBrand.ifEmpty { readFourCC(raf, splitAt + 8L) }
                        val motionMime = if (resolvedBrand == "qt  ") "video/quicktime" else "video/mp4"
                        val motionExt = if (motionMime == "video/quicktime") "mov" else "mp4"

                        val id = UUID.randomUUID().toString()
                        val coverFile = File(dir, "cover_$id.jpg")
                        val motionFile = File(dir, "motion_$id.$motionExt")
                        val rawHeicCover = if (isHeif) File(dir, "cover_raw_$id.heic") else null
                        try {
                            if (isHeif && rawHeicCover != null) {
                                copySlice(raf, 0L, coverEnd, rawHeicCover)
                                if (!transcodeHeicToJpeg(rawHeicCover, coverFile)) {
                                    cleanup(coverFile)
                                    return@withContext LivePhotoParseResult.NotLivePhoto
                                }
                            } else {
                                copySlice(raf, 0L, coverEnd, coverFile)
                            }
                            copySlice(raf, splitAt, motionLen, motionFile)
                        } catch (_: Throwable) {
                            cleanup(coverFile)
                            cleanup(motionFile)
                            return@withContext LivePhotoParseResult.NotLivePhoto
                        } finally {
                            cleanup(rawHeicCover)
                        }

                        return@withContext LivePhotoParseResult.MotionPhoto(
                            coverFile = coverFile,
                            coverMime = "image/jpeg",
                            motionFile = motionFile,
                            motionMime = motionMime,
                            presentationTimestampUs = presentationTsUs,
                        )
                    }
                }

                // Priority D: Permission-guarded dual-file MediaStore sidecar pairing (OriginOS / ColorOS)
                if (enableSidecarLookup) {
                    val sidecar = findAndExtractSidecarMotion(
                        context = context,
                        imageUri = uri,
                        rawImageFile = tempFile,
                        isHeif = isHeif,
                        dir = dir,
                        presentationTimestampUs = presentationTsUs,
                    )
                    if (sidecar != null) return@withContext sidecar
                }

                LivePhotoParseResult.NotLivePhoto
            }
        } catch (_: Throwable) {
            LivePhotoParseResult.NotLivePhoto
        } finally {
            cleanup(tempFile)
        }
    }

    private fun resolveFromXmp(
        raf: RandomAccessFile,
        totalBytes: Long,
        xmpChunks: List<String>,
        minStart: Long,
        rejectHeifMajorBrands: Boolean,
    ): Pair<Long, IsoBmffValidation>? {
        for (xmp in xmpChunks) {
            val candidates = parseXmpMotionCandidates(xmp)
            for (cand in candidates) {
                if (cand.startFromEnd in MIN_MEDIA_BYTES until (totalBytes - minStart + 1L)) {
                    val candidateStart = totalBytes - cand.startFromEnd
                    val maxEnd = if (cand.length >= MIN_MEDIA_BYTES) {
                        (candidateStart + cand.length).coerceAtMost(totalBytes)
                    } else {
                        totalBytes
                    }
                    if (candidateStart >= minStart && maxEnd > candidateStart) {
                        val valid = validateIsoBmff(raf, candidateStart, maxEnd, rejectHeifMajorBrands)
                            ?: if (maxEnd < totalBytes) validateIsoBmff(raf, candidateStart, totalBytes, rejectHeifMajorBrands) else null
                        if (valid != null) {
                            return candidateStart to valid
                        }
                    }
                }
                if (cand.allowAbsolute && cand.startFromEnd in minStart until (totalBytes - MIN_MEDIA_BYTES)) {
                    val valid = validateIsoBmff(raf, cand.startFromEnd, totalBytes, rejectHeifMajorBrands)
                    if (valid != null) {
                        return cand.startFromEnd to valid
                    }
                }
            }
        }
        return null
    }

    private fun copyBounded(
        resolver: ContentResolver,
        uri: Uri,
        dest: File,
        maxBytes: Long,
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
                    if (total > maxBytes) return null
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

    private fun isHeifHeader(h: ByteArray): Boolean {
        if (h.size < 12) return false
        val boxSize = readBeInt(h, 0)
        val tag = String(h, 4, 4, StandardCharsets.US_ASCII)
        val majorBrand = String(h, 8, 4, StandardCharsets.US_ASCII)
        return tag == "ftyp" && boxSize in 16..MAX_FTYP_BOX_SIZE && majorBrand in HEIF_IMAGE_BRANDS
    }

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
                0x3B -> break
                0x21 -> {
                    if (pos >= totalBytes) break
                    pos += 1L
                    pos = skipGifSubBlocks(raf, pos, totalBytes)
                }
                0x2C -> {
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
                    pos += 1L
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
        val extChunksByGuid = LinkedHashMap<String, MutableMap<Long, ByteArray>>()
        val extBytesByGuid = HashMap<String, Int>()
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
            if (marker == 0xDA || marker == 0xD9) break
            if (marker == 0x01 || marker in 0xD0..0xD7) {
                pos += 2L
                continue
            }
            val segLen = raf.readUnsignedShort()
            if (segLen < 2) break
            val payloadStart = pos + 4L
            val payloadLen = segLen - 2
            if (marker == 0xE1 && payloadLen > XMP_STD_PREFIX.size && payloadStart + payloadLen <= totalBytes) {
                val headLen = minOf(payloadLen, XMP_EXT_PREFIX.size)
                val head = ByteArray(headLen)
                raf.seek(payloadStart)
                raf.readFully(head)
                if (headLen >= XMP_STD_PREFIX.size && head.copyOfRange(0, XMP_STD_PREFIX.size).contentEquals(XMP_STD_PREFIX)) {
                    val xmlLen = payloadLen - XMP_STD_PREFIX.size
                    val xmlBytes = ByteArray(xmlLen)
                    raf.seek(payloadStart + XMP_STD_PREFIX.size)
                    raf.readFully(xmlBytes)
                    result.add(String(xmlBytes, StandardCharsets.UTF_8))
                } else if (headLen >= XMP_EXT_PREFIX.size && head.contentEquals(XMP_EXT_PREFIX) && payloadLen > XMP_EXT_PREFIX.size + 40) {
                    val extMeta = ByteArray(40)
                    raf.seek(payloadStart + XMP_EXT_PREFIX.size)
                    raf.readFully(extMeta)
                    val guid = String(extMeta, 0, 32, StandardCharsets.US_ASCII)
                    val chunkOffset = readBeUInt32FromBytes(extMeta, 36)
                    val chunkLen = payloadLen - XMP_EXT_PREFIX.size - 40
                    val accumulated = extBytesByGuid[guid] ?: 0
                    if (chunkLen > 0 && accumulated + chunkLen <= MAX_EXT_XMP_BYTES) {
                        val chunkData = ByteArray(chunkLen)
                        raf.readFully(chunkData)
                        extChunksByGuid.getOrPut(guid) { LinkedHashMap() }[chunkOffset] = chunkData
                        extBytesByGuid[guid] = accumulated + chunkLen
                    }
                }
            }
            pos = payloadStart + payloadLen
        }

        for ((_, chunks) in extChunksByGuid) {
            val sorted = chunks.entries.sortedBy { it.key }
            val totalLen = sorted.sumOf { it.value.size }
            if (totalLen in 1..MAX_EXT_XMP_BYTES) {
                val combined = ByteArray(totalLen)
                var cursor = 0
                for ((_, bytes) in sorted) {
                    System.arraycopy(bytes, 0, combined, cursor, bytes.size)
                    cursor += bytes.size
                }
                result.add(String(combined, StandardCharsets.UTF_8))
            }
        }
        return result
    }

    private fun inspectHeifContainer(raf: RandomAccessFile, totalBytes: Long): HeifInspection {
        raf.seek(0L)
        val firstFtypSize = readBeUInt32(raf).toInt().coerceIn(16, MAX_FTYP_BOX_SIZE)
        var pos = 0L
        var boxes = 0
        val xmpChunks = mutableListOf<String>()

        while (pos + 8L <= totalBytes && boxes < MAX_ISO_BOX_COUNT) {
            raf.seek(pos)
            val boxSizeU32 = readBeUInt32(raf)
            val tag = readFourCC(raf, pos + 4L)
            val headerLen: Long
            val actualSize: Long
            when (boxSizeU32) {
                0L -> {
                    headerLen = 8L
                    actualSize = totalBytes - pos
                }
                1L -> {
                    if (pos + 16L > totalBytes) break
                    raf.seek(pos + 8L)
                    actualSize = raf.readLong()
                    headerLen = 16L
                }
                else -> {
                    headerLen = 8L
                    actualSize = boxSizeU32
                }
            }
            if (actualSize < headerLen || actualSize > totalBytes - pos) break

            if (pos > 0L && pos >= firstFtypSize.toLong() && pos >= 256L && tag == "ftyp") {
                val valid = validateIsoBmff(raf, pos, totalBytes, rejectHeifMajorBrands = true)
                if (valid != null) {
                    return HeifInspection(
                        firstFtypSize = firstFtypSize,
                        trailingVideoStart = pos,
                        trailingVideoEnd = valid.validEndOffset,
                        trailingBrand = valid.brand,
                        xmpChunks = xmpChunks,
                    )
                }
            }

            if ((tag == "meta" || tag == "uuid") && actualSize > headerLen) {
                val scanSize = minOf(actualSize - headerLen, MAX_XMP_SCAN_BYTES).toInt()
                if (scanSize in 16..(2 * 1024 * 1024)) {
                    val payload = ByteArray(scanSize)
                    raf.seek(pos + headerLen)
                    raf.readFully(payload)
                    extractEmbeddedXmpFromBytes(payload, xmpChunks)
                }
            }

            if (boxSizeU32 == 0L) break
            pos += actualSize
            boxes += 1
        }

        return HeifInspection(firstFtypSize, null, null, null, xmpChunks)
    }

    private fun extractEmbeddedXmpFromBytes(bytes: ByteArray, out: MutableList<String>) {
        val text = String(bytes, StandardCharsets.ISO_8859_1)
        val xmpHits = XMP_META_BLOCK_REGEX.findAll(text).map { it.value }.toList()
        if (xmpHits.isNotEmpty()) {
            xmpHits.forEach { block ->
                val utf8 = String(block.toByteArray(StandardCharsets.ISO_8859_1), StandardCharsets.UTF_8)
                out.add(utf8)
            }
            return
        }
        RDF_BLOCK_REGEX.findAll(text).forEach { m ->
            val utf8 = String(m.value.toByteArray(StandardCharsets.ISO_8859_1), StandardCharsets.UTF_8)
            out.add(utf8)
        }
    }

    private fun parseXmpMotionCandidates(xmp: String): List<MotionRangeCandidate> {
        val candidates = mutableListOf<MotionRangeCandidate>()

        // 1) Container:Directory (Google v2 / Ultra HDR GainMap / OPPO / vivo / Xiaomi)
        val dirBlocks = DIRECTORY_BLOCK_REGEX.findAll(xmp).map { it.value }.toList().ifEmpty { listOf(xmp) }
        for (dirBlock in dirBlocks) {
            val itemMatches = ITEM_BLOCK_REGEX.findAll(dirBlock).map { it.value }.toList()
                .ifEmpty { RDF_LI_REGEX.findAll(dirBlock).map { it.value }.toList() }
            if (itemMatches.isEmpty()) continue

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
                val matchesVideo = item.semantic in MOTION_SEMANTICS || item.mime.startsWith("video/")
                val mimeOk = item.mime.isEmpty() || item.mime.startsWith("video/")
                matchesVideo && mimeOk && item.length >= MIN_MEDIA_BYTES
            }
            if (motionIdx >= 0) {
                val motionItem = items[motionIdx]
                val afterBytes = if (motionIdx + 1 < items.size) {
                    items.subList(motionIdx + 1, items.size).sumOf { it.length.coerceAtLeast(0L) + it.padding.coerceAtLeast(0L) }
                } else 0L
                val ownPadding = motionItem.padding.coerceAtLeast(0L)
                // Standard Google Container Directory spec includes Item:Padding of the motion item itself.
                candidates.add(MotionRangeCandidate(motionItem.length + ownPadding + afterBytes, motionItem.length))
                // Fallback for encoders that omit motion item's own padding from tail calculation.
                if (ownPadding > 0L) {
                    candidates.add(MotionRangeCandidate(motionItem.length + afterBytes, motionItem.length))
                }
            }
        }

        // 2) Offset & length attributes/elements (Google v1, OPPO olive/oplus/opCamera, vivo, miui, cam)
        val gcamFlag = MICRO_VIDEO_FLAG_ATTR_REGEX.find(xmp)?.groupValues?.getOrNull(1)
            ?: MICRO_VIDEO_FLAG_ELEM_REGEX.find(xmp)?.groupValues?.getOrNull(1)
        val hasOemHints = Regex("""(?:olive|oplus|opCamera|vivo)\s*:""", RegexOption.IGNORE_CASE).containsMatchIn(xmp)
        if (gcamFlag != "0" || hasOemHints) {
            for (m in MICRO_VIDEO_OFFSET_ATTR_REGEX.findAll(xmp)) {
                m.groupValues.getOrNull(1)?.toLongOrNull()?.takeIf { it >= MIN_MEDIA_BYTES }?.let {
                    candidates.add(MotionRangeCandidate(it, it, allowAbsolute = true))
                }
            }
            for (m in MICRO_VIDEO_OFFSET_ELEM_REGEX.findAll(xmp)) {
                m.groupValues.getOrNull(1)?.toLongOrNull()?.takeIf { it >= MIN_MEDIA_BYTES }?.let {
                    candidates.add(MotionRangeCandidate(it, it, allowAbsolute = true))
                }
            }
        }
        for (m in VIDEO_LENGTH_ATTR_REGEX.findAll(xmp)) {
            m.groupValues.getOrNull(1)?.toLongOrNull()?.takeIf { it >= MIN_MEDIA_BYTES }?.let {
                candidates.add(MotionRangeCandidate(it, it))
            }
        }
        for (m in VIDEO_LENGTH_ELEM_REGEX.findAll(xmp)) {
            m.groupValues.getOrNull(1)?.toLongOrNull()?.takeIf { it >= MIN_MEDIA_BYTES }?.let {
                candidates.add(MotionRangeCandidate(it, it))
            }
        }

        return candidates.distinct()
    }

    private fun extractPresentationTimestampUs(xmpChunks: List<String>): Long {
        for (xmp in xmpChunks) {
            val raw = PRESENTATION_TS_ATTR_REGEX.find(xmp)?.groupValues?.getOrNull(1)
                ?: PRESENTATION_TS_ELEM_REGEX.find(xmp)?.groupValues?.getOrNull(1)
            val parsed = raw?.toLongOrNull()
            if (parsed != null && parsed >= 0L) return parsed
        }
        return 0L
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

    private fun findTrailingIsoBmffStart(
        raf: RandomAccessFile,
        totalBytes: Long,
        minStart: Long,
        rejectHeifMajorBrands: Boolean,
    ): Pair<Long, IsoBmffValidation>? {
        val windowStart = maxOf(minStart, totalBytes - TRAILING_SCAN_WINDOW_BYTES)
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
                if (buffer[i + 4] == 0x66.toByte() &&
                    buffer[i + 5] == 0x74.toByte() &&
                    buffer[i + 6] == 0x79.toByte() &&
                    buffer[i + 7] == 0x70.toByte()
                ) {
                    val boxSize = readBeInt(buffer, i)
                    val brand = String(buffer, i + 8, 4, StandardCharsets.US_ASCII)
                    val brandAllowed = brand in SUPPORTED_BRANDS && (!rejectHeifMajorBrands || brand !in HEIF_IMAGE_BRANDS)
                    val absPos = pos + i
                    if (boxSize in 16..MAX_FTYP_BOX_SIZE && brandAllowed && absPos >= minStart) {
                        val valid = validateIsoBmff(raf, absPos, totalBytes, rejectHeifMajorBrands)
                        if (valid != null) {
                            return absPos to valid
                        }
                    }
                }
                i += 1
            }
            if (pos + read >= totalBytes) break
            pos += (read - 16).coerceAtLeast(1)
        }
        return null
    }

    /**
     * Walks up to [MAX_ISO_BOX_COUNT] top-level ISO BMFF boxes.
     * - Recognizes `moov+mdat` AND fragmented MP4 (`moof+mdat`).
     * - Stops cleanly before trailing non-box vendor footer garbage (`LIVE_PHOTO`, `VIVO`, `OPLUS`, etc.)
     *   and returns the exact `validEndOffset` of the last valid box.
     */
    private fun validateIsoBmff(
        raf: RandomAccessFile,
        start: Long,
        endOffset: Long,
        rejectHeifMajorBrands: Boolean = false,
    ): IsoBmffValidation? {
        if (start < 256L || start + 16L > endOffset) return null
        raf.seek(start)
        val head = ByteArray(12)
        raf.readFully(head)
        val ftypSize = readBeInt(head, 0)
        val ftypTag = String(head, 4, 4, StandardCharsets.US_ASCII)
        val brand = String(head, 8, 4, StandardCharsets.US_ASCII)
        if (ftypTag != "ftyp" || ftypSize !in 16..MAX_FTYP_BOX_SIZE || brand !in SUPPORTED_BRANDS) return null
        if (rejectHeifMajorBrands && brand in HEIF_IMAGE_BRANDS) return null
        if (start + ftypSize > endOffset) return null

        var pos = start
        var hasMoov = false
        var hasMoof = false
        var hasMdat = false
        var lastValidEnd = start
        var boxes = 0

        while (pos + 8L <= endOffset && boxes < MAX_ISO_BOX_COUNT) {
            val isComplete = (hasMoov || hasMoof) && hasMdat
            raf.seek(pos)
            val boxSizeU32 = readBeUInt32(raf)
            val tag = readFourCC(raf, pos + 4L)
            if (isComplete && tag !in KNOWN_TOP_LEVEL_BOXES) break
            if (!isComplete && !isPrintableFourCC(tag)) return null

            val headerLen: Long
            val actualSize: Long
            when (boxSizeU32) {
                0L -> {
                    // After completion, reject size=0 unless it is an mdat box so zero-padded vendor footers are trimmed.
                    if (isComplete && tag != "mdat") break
                    headerLen = 8L
                    actualSize = endOffset - pos
                }
                1L -> {
                    if (pos + 16L > endOffset) {
                        return if (isComplete) IsoBmffValidation(brand, lastValidEnd) else null
                    }
                    raf.seek(pos + 8L)
                    actualSize = raf.readLong()
                    headerLen = 16L
                }
                else -> {
                    headerLen = 8L
                    actualSize = boxSizeU32
                }
            }
            if (actualSize < headerLen || actualSize > endOffset - pos) {
                return if (isComplete) IsoBmffValidation(brand, lastValidEnd) else null
            }

            when (tag) {
                "moov" -> hasMoov = true
                "moof" -> hasMoof = true
                "mdat" -> hasMdat = true
            }
            pos += actualSize
            lastValidEnd = pos
            boxes += 1
            if (boxSizeU32 == 0L) break
        }

        return if ((hasMoov || hasMoof) && hasMdat) {
            IsoBmffValidation(brand = brand, validEndOffset = lastValidEnd)
        } else {
            null
        }
    }

    private fun isPrintableFourCC(tag: String): Boolean {
        if (tag.length != 4) return false
        for (ch in tag) {
            if (ch.code !in 0x20..0x7E) return false
        }
        return true
    }

    /**
     * Safely transcodes a HEIC/HEIF cover image to JPEG (quality 92, EXIF orientation applied,
     * max dimension <= 2560 px) using `ImageDecoder` on API 28+ with `BitmapFactory` fallback.
     */
    private fun transcodeHeicToJpeg(src: File, dest: File): Boolean {
        val bitmap = decodeScaledOrientedBitmap(src, MAX_COVER_DIMENSION) ?: return false
        return try {
            FileOutputStream(dest).use { out ->
                bitmap.compress(Bitmap.CompressFormat.JPEG, HEIC_JPEG_QUALITY, out)
            } && dest.isFile && dest.length() > 0L
        } catch (_: Throwable) {
            false
        } finally {
            bitmap.recycle()
        }
    }

    private fun decodeScaledOrientedBitmap(src: File, maxDim: Int): Bitmap? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val decoded = runCatching {
                val source = ImageDecoder.createSource(src)
                ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
                    decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                    val w = info.size.width
                    val h = info.size.height
                    val longest = maxOf(w, h)
                    if (longest > maxDim && w > 0 && h > 0) {
                        val scale = maxDim.toFloat() / longest.toFloat()
                        decoder.setTargetSize(
                            (w * scale).roundToInt().coerceAtLeast(1),
                            (h * scale).roundToInt().coerceAtLeast(1),
                        )
                    }
                }
            }.getOrNull()
            if (decoded != null) return decoded
        }

        // BitmapFactory fallback (API 26–27 or OEM ImageDecoder quirk)
        return runCatching {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(src.absolutePath, bounds)
            val rawW = bounds.outWidth
            val rawH = bounds.outHeight
            if (rawW <= 0 || rawH <= 0) return@runCatching null
            var sample = 1
            while (maxOf(rawW, rawH) / sample > maxDim) sample *= 2
            val raw = BitmapFactory.decodeFile(
                src.absolutePath,
                BitmapFactory.Options().apply { inSampleSize = sample },
            ) ?: return@runCatching null
            val oriented = applyExifOrientation(raw, readExifOrientation(src))
            val longest = maxOf(oriented.width, oriented.height)
            if (longest > maxDim) {
                val scale = maxDim.toFloat() / longest.toFloat()
                val scaled = Bitmap.createScaledBitmap(
                    oriented,
                    (oriented.width * scale).roundToInt().coerceAtLeast(1),
                    (oriented.height * scale).roundToInt().coerceAtLeast(1),
                    true,
                )
                if (scaled !== oriented) oriented.recycle()
                scaled
            } else {
                oriented
            }
        }.getOrNull()
    }

    private fun readExifOrientation(file: File): Int = runCatching {
        ExifInterface(file.absolutePath).getAttributeInt(
            ExifInterface.TAG_ORIENTATION,
            ExifInterface.ORIENTATION_NORMAL,
        )
    }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)

    private fun applyExifOrientation(bitmap: Bitmap, orientation: Int): Bitmap {
        val matrix = Matrix()
        when (orientation) {
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.setScale(-1f, 1f)
            ExifInterface.ORIENTATION_ROTATE_180 -> matrix.setRotate(180f)
            ExifInterface.ORIENTATION_FLIP_VERTICAL -> {
                matrix.setRotate(180f)
                matrix.postScale(-1f, 1f)
            }
            ExifInterface.ORIENTATION_TRANSPOSE -> {
                matrix.setRotate(90f)
                matrix.postScale(-1f, 1f)
            }
            ExifInterface.ORIENTATION_ROTATE_90 -> matrix.setRotate(90f)
            ExifInterface.ORIENTATION_TRANSVERSE -> {
                matrix.setRotate(-90f)
                matrix.postScale(-1f, 1f)
            }
            ExifInterface.ORIENTATION_ROTATE_270 -> matrix.setRotate(-90f)
            else -> return bitmap
        }
        return runCatching {
            val rotated = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
            if (rotated !== bitmap) bitmap.recycle()
            rotated
        }.getOrDefault(bitmap)
    }

    private fun hasVideoReadPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.READ_MEDIA_VIDEO) == PackageManager.PERMISSION_GRANTED ||
                ContextCompat.checkSelfPermission(context, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) == PackageManager.PERMISSION_GRANTED
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.READ_MEDIA_VIDEO) == PackageManager.PERMISSION_GRANTED
        } else {
            ContextCompat.checkSelfPermission(context, Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
        }
    }

    /**
     * Permission-guarded `MediaStore.Video.Media` sidecar lookup for OriginOS/ColorOS dual-file
     * Live Photo saves (`IMG_xxx.jpg` + `IMG_xxx.mp4` in the same folder/bucket).
     * Never requests permissions and fails silently to `null`.
     */
    private fun findAndExtractSidecarMotion(
        context: Context,
        imageUri: Uri,
        rawImageFile: File,
        isHeif: Boolean,
        dir: File,
        presentationTimestampUs: Long,
    ): LivePhotoParseResult.MotionPhoto? {
        if (!hasVideoReadPermission(context)) return null
        val resolver = context.contentResolver
        val meta = queryImageMediaMeta(resolver, imageUri) ?: return null
        if (meta.relativePath.isNullOrBlank() && meta.bucketId.isNullOrBlank()) return null
        if (meta.stem.isBlank() && meta.dateTakenMs <= 0L) return null

        val match = querySidecarVideoCandidate(resolver, meta) ?: return null
        val videoUri = ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, match.id)
        val ext = if (match.mime.equals("video/quicktime", ignoreCase = true)) "mov" else "mp4"
        val id = UUID.randomUUID().toString()
        val motionFile = File(dir, "motion_sidecar_$id.$ext")
        val coverFile = File(dir, "cover_sidecar_$id.jpg")
        try {
            val copiedBytes = copyBounded(resolver, videoUri, motionFile, MAX_MOTION_BYTES)
                ?: return null
            if (copiedBytes < MIN_MEDIA_BYTES) return null

            val trimmedLen = RandomAccessFile(motionFile, "r").use { raf ->
                validateIsoBmff(raf, 0L, copiedBytes)?.validEndOffset
            } ?: return null
            if (trimmedLen in MIN_MEDIA_BYTES until copiedBytes) {
                RandomAccessFile(motionFile, "rw").use { it.setLength(trimmedLen) }
            }

            if (isHeif) {
                if (!transcodeHeicToJpeg(rawImageFile, coverFile)) return null
            } else {
                rawImageFile.copyTo(coverFile, overwrite = true)
            }

            return LivePhotoParseResult.MotionPhoto(
                coverFile = coverFile,
                coverMime = "image/jpeg",
                motionFile = motionFile,
                motionMime = if (ext == "mov") "video/quicktime" else "video/mp4",
                presentationTimestampUs = presentationTimestampUs,
            )
        } catch (_: Throwable) {
            cleanup(coverFile)
            cleanup(motionFile)
            return null
        }
    }

    private fun queryImageMediaMeta(resolver: ContentResolver, uri: Uri): ImageMediaMeta? = runCatching {
        val projection = buildList {
            add(OpenableColumns.DISPLAY_NAME)
            add(MediaStore.Images.Media.BUCKET_ID)
            add(MediaStore.Images.Media.DATE_TAKEN)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                add(MediaStore.MediaColumns.RELATIVE_PATH)
            }
        }.toTypedArray()

        resolver.query(uri, projection, null, null, null)?.use { c ->
            if (!c.moveToFirst()) return@use null
            val nameIdx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            val bucketIdx = c.getColumnIndex(MediaStore.Images.Media.BUCKET_ID)
            val dateIdx = c.getColumnIndex(MediaStore.Images.Media.DATE_TAKEN)
            val relIdx = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                c.getColumnIndex(MediaStore.MediaColumns.RELATIVE_PATH)
            } else -1

            val displayName = if (nameIdx >= 0 && !c.isNull(nameIdx)) c.getString(nameIdx).orEmpty() else ""
            val stem = displayName.substringBeforeLast('.', "").trim()
            val bucketId = if (bucketIdx >= 0 && !c.isNull(bucketIdx)) c.getString(bucketIdx)?.takeIf(String::isNotBlank) else null
            val relPath = if (relIdx >= 0 && !c.isNull(relIdx)) c.getString(relIdx)?.takeIf(String::isNotBlank) else null
            val dateTaken = if (dateIdx >= 0 && !c.isNull(dateIdx)) c.getLong(dateIdx) else 0L
            ImageMediaMeta(stem = stem, relativePath = relPath, bucketId = bucketId, dateTakenMs = dateTaken)
        }
    }.getOrNull()

    private fun querySidecarVideoCandidate(resolver: ContentResolver, meta: ImageMediaMeta): VideoCandidate? = runCatching {
        val projection = buildList {
            add(MediaStore.Video.Media._ID)
            add(MediaStore.Video.Media.DISPLAY_NAME)
            add(MediaStore.Video.Media.DURATION)
            add(MediaStore.Video.Media.SIZE)
            add(MediaStore.Video.Media.MIME_TYPE)
            add(MediaStore.Video.Media.DATE_TAKEN)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                add(MediaStore.MediaColumns.RELATIVE_PATH)
            }
        }.toTypedArray()

        val useRelPath = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && !meta.relativePath.isNullOrBlank()
        val folderClause = if (useRelPath) {
            "${MediaStore.MediaColumns.RELATIVE_PATH} = ?"
        } else {
            "${MediaStore.Video.Media.BUCKET_ID} = ?"
        }
        val folderArg = if (useRelPath) meta.relativePath!! else meta.bucketId!!

        val selection = "$folderClause AND ${MediaStore.Video.Media.DURATION} > 0 AND ${MediaStore.Video.Media.DURATION} <= ? AND ${MediaStore.Video.Media.SIZE} >= ? AND ${MediaStore.Video.Media.SIZE} <= ?"
        val selectionArgs = arrayOf(
            folderArg,
            MAX_SIDECAR_DURATION_MS.toString(),
            MIN_MEDIA_BYTES.toString(),
            MAX_MOTION_BYTES.toString(),
        )

        var best: VideoCandidate? = null
        resolver.query(
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
            projection,
            selection,
            selectionArgs,
            "${MediaStore.Video.Media.DATE_MODIFIED} DESC",
        )?.use { c ->
            val idIdx = c.getColumnIndex(MediaStore.Video.Media._ID)
            val nameIdx = c.getColumnIndex(MediaStore.Video.Media.DISPLAY_NAME)
            val sizeIdx = c.getColumnIndex(MediaStore.Video.Media.SIZE)
            val mimeIdx = c.getColumnIndex(MediaStore.Video.Media.MIME_TYPE)
            val dateIdx = c.getColumnIndex(MediaStore.Video.Media.DATE_TAKEN)
            if (idIdx < 0) return@use

            while (c.moveToNext()) {
                val id = c.getLong(idIdx)
                val size = if (sizeIdx >= 0 && !c.isNull(sizeIdx)) c.getLong(sizeIdx) else 0L
                val mime = if (mimeIdx >= 0 && !c.isNull(mimeIdx)) c.getString(mimeIdx).orEmpty().lowercase() else "video/mp4"
                if (!mime.startsWith("video/")) continue
                val vName = if (nameIdx >= 0 && !c.isNull(nameIdx)) c.getString(nameIdx).orEmpty() else ""
                val vStem = vName.substringBeforeLast('.', "").trim()
                val vDate = if (dateIdx >= 0 && !c.isNull(dateIdx)) c.getLong(dateIdx) else 0L

                val stemMatched = meta.stem.isNotEmpty() && vStem.equals(meta.stem, ignoreCase = true)
                val dateDiff = if (meta.dateTakenMs > 0L && vDate > 0L) abs(vDate - meta.dateTakenMs) else Long.MAX_VALUE
                val dateMatched = dateDiff <= SIDECAR_DATE_TOLERANCE_MS

                val score = when {
                    stemMatched -> 2
                    dateMatched -> 1
                    else -> 0
                }
                if (score == 0) continue

                val candidate = VideoCandidate(id = id, mime = mime, size = size, score = score, dateDiffMs = dateDiff)
                if (best == null || candidate.score > best!!.score || (candidate.score == best!!.score && candidate.dateDiffMs < best!!.dateDiffMs)) {
                    best = candidate
                }
                if (stemMatched) break
            }
        }
        best
    }.getOrNull()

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

    private fun readBeUInt32FromBytes(bytes: ByteArray, offset: Int): Long =
        readBeInt(bytes, offset).toLong() and 0xFFFFFFFFL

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
