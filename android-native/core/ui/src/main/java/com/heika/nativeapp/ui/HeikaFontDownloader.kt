package com.heika.nativeapp.ui

import android.content.Context
import android.graphics.Typeface
import android.net.Uri
import android.provider.OpenableColumns
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

data class LocalCustomFontDescriptor(
    val id: String,
    val name: String,
    val fileName: String,
    val sizeBytes: Long,
    val importedAtMs: Long,
    val isVariable: Boolean = false,
) {
    val choiceId: String get() = "${HeikaFontDownloader.CUSTOM_FONT_PREFIX}$id"
}

data class RemoteFontDescriptor(
    val id: String,
    val name: String,
    val style: String,
    val badge: String,
    val description: String,
    val previewText: String,
    val license: String = "SIL OFL 1.1",
    val repoUrl: String,
    val recommendedScope: String = "all",
    val fileName: String,
    val available: Boolean = false,
    val status: String = "reserved",
    val sizeBytes: Long = 0L,
    val sha256: String? = null,
    val url: String? = null,
)

/**
 * On-demand downloader and local cache manager for SIL OFL 1.1 stylized fonts.
 * Fonts are never bundled inside the APK and are strictly fetched from heika.cloud.
 */
object HeikaFontDownloader {
    const val FONT_MANIFEST_URL = "https://heika.cloud/api/v1/fonts/manifest"
    const val MAX_FONT_BYTES = 40L * 1024L * 1024L
    const val MAX_IMPORT_FONT_BYTES = 50L * 1024L * 1024L
    const val CUSTOM_FONT_PREFIX = "custom_"
    private const val CUSTOM_FONTS_META_FILE = "custom_fonts.json"
    private const val MAX_CUSTOM_FONT_NAME_LEN = 48
    private const val ALLOWED_HOST = "heika.cloud"
    private const val MIN_FONT_BYTES = 1024L
    private const val BUFFER_BYTES = 16 * 1024
    private const val MAX_REDIRECTS = 2
    private val ALLOWED_IMPORT_EXTENSIONS = setOf("ttf", "otf", "ttc")
    private val CUSTOM_ID_REGEX = Regex("^[a-zA-Z0-9_-]{1,64}$")
    private val customMetaLock = Any()
    private val SUPPORTED_FONT_WEIGHTS = listOf(
        FontWeight.Light,
        FontWeight.Normal,
        FontWeight.Medium,
        FontWeight.SemiBold,
        FontWeight.Bold,
        FontWeight.ExtraBold,
    )

    val RESERVED_FONTS: List<RemoteFontDescriptor> = listOf(
        RemoteFontDescriptor(
            id = "lxgw_wenkai",
            name = "霞鹜文楷",
            style = "楷体",
            badge = "全能阅读",
            description = "温润清秀的开源楷体，兼具阅读清晰度与纸书气韵。",
            previewText = "落霞与孤鹜齐飞，秋水共长天一色。",
            license = "SIL OFL 1.1",
            repoUrl = "https://github.com/lxgw/LxgwWenKai",
            recommendedScope = "all",
            fileName = "lxgw_wenkai.ttf",
        ),
        RemoteFontDescriptor(
            id = "zhuque_fangsong",
            name = "朱雀仿宋",
            style = "宋体",
            badge = "民国活字",
            description = "复刻铅活字风骨的仿宋字体，长文排版雅致沉稳。",
            previewText = "旧时王谢堂前燕，飞入寻常百姓家。",
            license = "SIL OFL 1.1",
            repoUrl = "https://github.com/TrionesType/zhuque",
            recommendedScope = "all",
            fileName = "zhuque_fangsong.ttf",
        ),
        RemoteFontDescriptor(
            id = "zhi_mang_xing",
            name = "钟齐志莽行书",
            style = "连笔体",
            badge = "潇洒行草",
            description = "笔锋灵动的连笔行草，推荐仅应用于标题与金句。",
            previewText = "醉后不知天在水，满船清梦压星河。",
            license = "SIL OFL 1.1",
            repoUrl = "https://github.com/google/fonts/tree/main/ofl/zhimangxing",
            recommendedScope = "title",
            fileName = "zhi_mang_xing.ttf",
        ),
        RemoteFontDescriptor(
            id = "ma_shan_zheng",
            name = "马善政楷书",
            style = "书法体",
            badge = "刚劲毛笔",
            description = "骨力刚健的毛笔书法体，推荐仅应用于标题呈现气势。",
            previewText = "长风破浪会有时，直挂云帆济沧海。",
            license = "SIL OFL 1.1",
            repoUrl = "https://github.com/google/fonts/tree/main/ofl/mashanzheng",
            recommendedScope = "title",
            fileName = "ma_shan_zheng.ttf",
        ),
        RemoteFontDescriptor(
            id = "smiley_sans",
            name = "得意黑",
            style = "艺术体",
            badge = "潮酷斜体",
            description = "人文感与现代感兼备的微斜美术黑体，推荐仅标题使用。",
            previewText = "保持热爱，奔赴下一场山海与星光。",
            license = "SIL OFL 1.1",
            repoUrl = "https://github.com/atelier-anchor/smiley-sans",
            recommendedScope = "title",
            fileName = "smiley_sans.ttf",
        ),
        RemoteFontDescriptor(
            id = "yozai",
            name = "悠哉字体",
            style = "手写体",
            badge = "钢笔手账",
            description = "轻松温软的钢笔手写字形，适合日记、随笔与手账阅读。",
            previewText = "慢慢来，把每一天都写成温柔的小诗。",
            license = "SIL OFL 1.1",
            repoUrl = "https://github.com/lxgw/yozai-font",
            recommendedScope = "all",
            fileName = "yozai.ttf",
        ),
    )

    private val RESERVED_BY_ID = RESERVED_FONTS.associateBy { it.id }

    private fun validateFontId(id: String): String? =
        id.takeIf { it in RESERVED_BY_ID }

    internal fun resolveSafeFontUrl(rawUrl: String?): String? {
        val trimmed = rawUrl?.trim().orEmpty()
        if (trimmed.isEmpty() || trimmed.startsWith("//")) return null
        val candidate = if (trimmed.startsWith("/")) {
            "https://$ALLOWED_HOST$trimmed"
        } else {
            trimmed
        }
        return runCatching {
            val uri = URI(candidate)
            val scheme = uri.scheme?.lowercase(Locale.US) ?: return null
            val host = uri.host?.lowercase(Locale.US) ?: return null
            val path = uri.rawPath.orEmpty()
            if (scheme != "https") return null
            if (host != ALLOWED_HOST && !host.endsWith(".$ALLOWED_HOST")) return null
            if (path.isBlank() || path.contains("..") || path.contains("\\")) return null
            uri.normalize().toString()
        }.getOrNull()
    }

    fun fontDir(context: Context): File =
        File(context.filesDir, "fonts").apply {
            if (!exists()) mkdirs()
        }

    fun fontFile(context: Context, id: String): File? {
        val safeId = validateFontId(id) ?: return null
        return File(fontDir(context), "$safeId.ttf")
    }

    fun isDownloaded(context: Context, id: String): Boolean {
        val file = fontFile(context, id) ?: return false
        return file.exists() && file.isFile && file.length() > MIN_FONT_BYTES
    }

    fun downloadedFontIds(context: Context): Set<String> =
        RESERVED_BY_ID.keys.filterTo(mutableSetOf()) { isDownloaded(context, it) }

    fun downloadedCacheSizeBytes(context: Context): Long {
        val dir = File(context.filesDir, "fonts")
        if (!dir.exists() || !dir.isDirectory) return 0L
        return dir.listFiles()?.sumOf { file ->
            if (file.isFile && file.name != CUSTOM_FONTS_META_FILE && !file.name.endsWith(".tmp")) {
                file.length()
            } else {
                0L
            }
        } ?: 0L
    }

    fun cloudDownloadedCacheSizeBytes(context: Context): Long {
        val dir = File(context.filesDir, "fonts")
        if (!dir.exists() || !dir.isDirectory) return 0L
        return RESERVED_BY_ID.keys.sumOf { id ->
            val file = File(dir, "$id.ttf")
            if (file.exists() && file.isFile) file.length() else 0L
        }
    }

    fun customFontsSizeBytes(context: Context): Long {
        val dir = File(context.filesDir, "fonts")
        if (!dir.exists() || !dir.isDirectory) return 0L
        return dir.listFiles()?.sumOf { file ->
            if (file.isFile && file.name.startsWith(CUSTOM_FONT_PREFIX) && file.name != CUSTOM_FONTS_META_FILE && !file.name.endsWith(".tmp")) {
                file.length()
            } else {
                0L
            }
        } ?: 0L
    }

    fun normalizeCustomId(rawId: String): String? {
        val stripped = rawId.trim().removePrefix(CUSTOM_FONT_PREFIX)
        return stripped.takeIf { CUSTOM_ID_REGEX.matches(it) }
    }

    fun listCustomFonts(context: Context): List<LocalCustomFontDescriptor> = synchronized(customMetaLock) {
        val metaFile = File(fontDir(context), CUSTOM_FONTS_META_FILE)
        if (!metaFile.exists() || !metaFile.isFile) return@synchronized emptyList()
        runCatching {
            val raw = metaFile.readText(Charsets.UTF_8)
            val arr = JSONArray(raw)
            val dir = fontDir(context)
            buildList {
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val id = normalizeCustomId(obj.optString("id")) ?: continue
                    val fileName = obj.optString("fileName").trim()
                    if (!isSafeCustomFileName(id, fileName)) continue
                    val file = File(dir, fileName)
                    if (!file.exists() || !file.isFile || file.length() <= MIN_FONT_BYTES) continue
                    val name = obj.optString("name").trim().ifBlank { "自定义字体" }.take(MAX_CUSTOM_FONT_NAME_LEN)
                    add(
                        LocalCustomFontDescriptor(
                            id = id,
                            name = name,
                            fileName = fileName,
                            sizeBytes = obj.optLong("sizeBytes", file.length()).coerceAtLeast(file.length()),
                            importedAtMs = obj.optLong("importedAtMs", file.lastModified()).coerceAtLeast(0L),
                            isVariable = obj.optBoolean("isVariable", false),
                        ),
                    )
                }
            }.sortedByDescending { it.importedAtMs }
        }.getOrDefault(emptyList())
    }

    fun getCustomFont(context: Context, idOrChoice: String): LocalCustomFontDescriptor? {
        val id = normalizeCustomId(idOrChoice) ?: return null
        return listCustomFonts(context).firstOrNull { it.id == id }
    }

    fun customFontFile(context: Context, id: String): File? {
        val safeId = normalizeCustomId(id) ?: return null
        val dir = fontDir(context)
        val meta = synchronized(customMetaLock) {
            listCustomFonts(context).firstOrNull { it.id == safeId }
        }
        if (meta != null) {
            val file = File(dir, meta.fileName)
            if (file.exists() && file.isFile && file.length() > MIN_FONT_BYTES) return file
        }
        for (ext in ALLOWED_IMPORT_EXTENSIONS) {
            val candidate = File(dir, "${CUSTOM_FONT_PREFIX}${safeId}.$ext")
            if (candidate.exists() && candidate.isFile && candidate.length() > MIN_FONT_BYTES) {
                return candidate
            }
        }
        return null
    }

    private fun isSafeCustomFileName(id: String, fileName: String): Boolean {
        if (fileName.contains('/') || fileName.contains('\\') || fileName.contains("..")) return false
        val prefix = "${CUSTOM_FONT_PREFIX}${id}."
        if (!fileName.startsWith(prefix)) return false
        val ext = fileName.removePrefix(prefix).lowercase(Locale.US)
        return ext in ALLOWED_IMPORT_EXTENSIONS
    }

    private fun saveCustomFontsMeta(context: Context, items: List<LocalCustomFontDescriptor>) {
        val dir = fontDir(context)
        val target = File(dir, CUSTOM_FONTS_META_FILE)
        val tmp = File(dir, "$CUSTOM_FONTS_META_FILE.tmp")
        val arr = JSONArray()
        items.forEach { item ->
            arr.put(
                JSONObject()
                    .put("id", item.id)
                    .put("name", item.name)
                    .put("fileName", item.fileName)
                    .put("sizeBytes", item.sizeBytes)
                    .put("importedAtMs", item.importedAtMs)
                    .put("isVariable", item.isVariable),
            )
        }
        FileOutputStream(tmp).use { out ->
            out.write(arr.toString().toByteArray(Charsets.UTF_8))
            out.fd.sync()
        }
        if (!tmp.renameTo(target)) {
            if (target.exists()) target.delete()
            if (!tmp.renameTo(target)) {
                tmp.copyTo(target, overwrite = true)
                tmp.delete()
            }
        }
    }

    private fun cleanDisplayName(rawName: String?): String {
        val base = rawName?.trim().orEmpty()
            .substringAfterLast('/')
            .substringAfterLast('\\')
        val withoutExt = base.substringBeforeLast('.', missingDelimiterValue = base).trim()
        return withoutExt.ifBlank { "自定义字体" }.take(MAX_CUSTOM_FONT_NAME_LEN)
    }

    private fun detectFontExtension(header: ByteArray, sourceFileName: String?): String? {
        val nameExt = sourceFileName?.substringAfterLast('.', missingDelimiterValue = "")
            ?.lowercase(Locale.US)
            ?.takeIf { it in ALLOWED_IMPORT_EXTENSIONS }
        if (!isValidSfntHeader(header)) return null
        val b0 = header[0].toInt() and 0xFF
        val b1 = header[1].toInt() and 0xFF
        val b2 = header[2].toInt() and 0xFF
        val b3 = header[3].toInt() and 0xFF
        val isTtcf = b0 == 0x74 && b1 == 0x74 && b2 == 0x63 && b3 == 0x66
        val isOtto = b0 == 0x4F && b1 == 0x54 && b2 == 0x54 && b3 == 0x4F
        return when {
            isTtcf -> "ttc"
            isOtto -> "otf"
            nameExt == "otf" -> "otf"
            else -> "ttf"
        }
    }

    suspend fun importLocalFont(
        context: Context,
        uri: Uri,
        displayName: String? = null,
    ): Result<LocalCustomFontDescriptor> = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        var queriedName: String? = null
        var queriedSize = -1L
        runCatching {
            resolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                null,
                null,
                null,
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (nameIdx >= 0 && !cursor.isNull(nameIdx)) {
                        queriedName = cursor.getString(nameIdx)
                    }
                    val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                    if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                        queriedSize = cursor.getLong(sizeIdx)
                    }
                }
            }
        }
        if (queriedSize > MAX_IMPORT_FONT_BYTES) {
            return@withContext Result.failure(IllegalStateException("字体文件超过 50 MB 上限"))
        }

        val effectiveSourceName = displayName?.takeIf { it.isNotBlank() } ?: queriedName
        val id = "${System.currentTimeMillis().toString(36)}_${UUID.randomUUID().toString().replace("-", "").take(8)}"
        val dir = fontDir(context)
        val tmp = File(dir, "import_${id}.tmp")
        try {
            val inputStream = resolver.openInputStream(uri)
                ?: return@withContext Result.failure(IllegalStateException("无法读取所选字体文件"))
            var totalBytes = 0L
            val header = ByteArray(4)
            var headerLen = 0
            val buf = ByteArray(BUFFER_BYTES)

            BufferedInputStream(inputStream).use { input ->
                FileOutputStream(tmp).use { output ->
                    while (true) {
                        currentCoroutineContext().ensureActive()
                        val read = input.read(buf)
                        if (read <= 0) break
                        totalBytes += read
                        if (totalBytes > MAX_IMPORT_FONT_BYTES) {
                            throw IllegalStateException("字体文件超过 50 MB 上限")
                        }
                        if (headerLen < 4) {
                            val toCopy = (4 - headerLen).coerceAtMost(read)
                            System.arraycopy(buf, 0, header, headerLen, toCopy)
                            headerLen += toCopy
                        }
                        output.write(buf, 0, read)
                    }
                    output.fd.sync()
                }
            }

            if (totalBytes <= MIN_FONT_BYTES || headerLen < 4) {
                return@withContext Result.failure(IllegalStateException("文件过小或不是有效的字体文件"))
            }
            val ext = detectFontExtension(header, effectiveSourceName)
                ?: return@withContext Result.failure(IllegalStateException("仅支持有效的 .ttf / .otf / .ttc 字体文件"))

            val validatedTypeface = runCatching { Typeface.createFromFile(tmp) }.getOrNull()
            if (validatedTypeface == null || validatedTypeface === Typeface.DEFAULT) {
                return@withContext Result.failure(IllegalStateException("无法加载该字体文件，可能已损坏或不受系统支持"))
            }

            val isVariable = isVariableFontFile(tmp)
            val fileName = "${CUSTOM_FONT_PREFIX}${id}.$ext"
            val target = File(dir, fileName)
            val moved = tmp.renameTo(target)
            if (!moved) {
                if (target.exists()) target.delete()
                if (!tmp.renameTo(target)) {
                    tmp.copyTo(target, overwrite = true)
                    tmp.delete()
                }
            }

            val descriptor = LocalCustomFontDescriptor(
                id = id,
                name = cleanDisplayName(effectiveSourceName),
                fileName = fileName,
                sizeBytes = totalBytes,
                importedAtMs = System.currentTimeMillis(),
                isVariable = isVariable,
            )
            synchronized(customMetaLock) {
                val updated = listCustomFonts(context).filterNot { it.id == id } + descriptor
                saveCustomFontsMeta(context, updated.sortedByDescending { it.importedAtMs })
            }
            Result.success(descriptor)
        } catch (err: Exception) {
            Result.failure(err)
        } finally {
            if (tmp.exists()) {
                runCatching { tmp.delete() }
            }
        }
    }

    fun renameCustomFont(context: Context, id: String, newName: String): LocalCustomFontDescriptor? {
        val safeId = normalizeCustomId(id) ?: return null
        val cleaned = newName.trim().take(MAX_CUSTOM_FONT_NAME_LEN)
        if (cleaned.isEmpty()) return null
        return synchronized(customMetaLock) {
            val current = listCustomFonts(context)
            var updatedItem: LocalCustomFontDescriptor? = null
            val next = current.map { item ->
                if (item.id == safeId) {
                    item.copy(name = cleaned).also { updatedItem = it }
                } else {
                    item
                }
            }
            if (updatedItem != null) {
                saveCustomFontsMeta(context, next)
            }
            updatedItem
        }
    }

    fun deleteCustomFont(context: Context, id: String): Boolean {
        val safeId = normalizeCustomId(id) ?: return false
        val dir = fontDir(context)
        var deletedFile = true
        synchronized(customMetaLock) {
            val current = listCustomFonts(context)
            val targetItem = current.firstOrNull { it.id == safeId }
            if (targetItem != null && isSafeCustomFileName(safeId, targetItem.fileName)) {
                val file = File(dir, targetItem.fileName)
                if (file.exists() && !file.delete()) {
                    deletedFile = false
                }
            }
            for (ext in ALLOWED_IMPORT_EXTENSIONS) {
                val file = File(dir, "${CUSTOM_FONT_PREFIX}${safeId}.$ext")
                if (file.exists() && !file.delete()) {
                    deletedFile = false
                }
            }
            val next = current.filterNot { it.id == safeId }
            if (next.size != current.size) {
                saveCustomFontsMeta(context, next)
            }
        }
        return deletedFile
    }

    @OptIn(ExperimentalTextApi::class)
    fun loadCustomFontFamily(context: Context, id: String): FontFamily? {
        val file = customFontFile(context, id) ?: return null
        if (!file.exists() || !file.isFile || file.length() <= MIN_FONT_BYTES) return null
        return buildFontFamilyFromFile(file)
    }

    @OptIn(ExperimentalTextApi::class)
    private fun buildFontFamilyFromFile(file: File): FontFamily? {
        if (isVariableFontFile(file)) {
            val variableFamily = runCatching {
                FontFamily(
                    SUPPORTED_FONT_WEIGHTS.map { w ->
                        Font(
                            file = file,
                            weight = w,
                            style = FontStyle.Normal,
                            variationSettings = FontVariation.Settings(FontVariation.weight(w.weight)),
                        )
                    },
                )
            }.getOrNull()
            if (variableFamily != null) return variableFamily
        }
        val staticFamily = runCatching {
            FontFamily(
                SUPPORTED_FONT_WEIGHTS.map { w ->
                    Font(
                        file = file,
                        weight = w,
                        style = FontStyle.Normal,
                    )
                },
            )
        }.getOrNull()
        if (staticFamily != null) return staticFamily
        return runCatching {
            val typeface = Typeface.createFromFile(file)
            if (typeface == null || typeface === Typeface.DEFAULT) null else FontFamily(typeface)
        }.getOrNull()
    }

    fun isVariableFontFile(file: File): Boolean {
        if (!file.exists() || !file.isFile || file.length() < 12L) return false
        return runCatching {
            RandomAccessFile(file, "r").use { raf ->
                val header = ByteArray(4)
                if (raf.read(header) != 4) return@use false
                val baseOffset = if (
                    header[0] == 0x74.toByte() &&
                    header[1] == 0x74.toByte() &&
                    header[2] == 0x63.toByte() &&
                    header[3] == 0x66.toByte()
                ) {
                    if (raf.length() < 16L) return@use false
                    raf.seek(8L)
                    val numFonts = raf.readInt()
                    if (numFonts <= 0) return@use false
                    raf.readInt().toLong() and 0xFFFFFFFFL
                } else if (isValidSfntHeader(header)) {
                    0L
                } else {
                    return@use false
                }
                if (baseOffset + 12L > raf.length()) return@use false
                raf.seek(baseOffset + 4L)
                val numTables = raf.readUnsignedShort()
                if (numTables !in 1..1024) return@use false
                raf.seek(baseOffset + 12L)
                val entry = ByteArray(16)
                for (i in 0 until numTables) {
                    if (raf.read(entry) != 16) return@use false
                    if (
                        entry[0] == 0x66.toByte() &&
                        entry[1] == 0x76.toByte() &&
                        entry[2] == 0x61.toByte() &&
                        entry[3] == 0x72.toByte()
                    ) {
                        return@use true
                    }
                }
                false
            }
        }.getOrDefault(false)
    }

    @OptIn(ExperimentalTextApi::class)
    fun loadDownloadedFontFamily(context: Context, id: String): FontFamily? {
        val file = fontFile(context, id) ?: return null
        if (!file.exists() || !file.isFile || file.length() <= MIN_FONT_BYTES) return null
        return buildFontFamilyFromFile(file)
    }

    fun deleteFont(context: Context, id: String): Boolean {
        val safeId = validateFontId(id) ?: return false
        val dir = fontDir(context)
        val tmp = File(dir, "$safeId.ttf.tmp")
        val target = File(dir, "$safeId.ttf")
        if (tmp.exists()) tmp.delete()
        return !target.exists() || target.delete()
    }

    fun clearAllDownloadedFonts(context: Context, includeCustomFonts: Boolean = false): Boolean {
        val dir = File(context.filesDir, "fonts")
        if (!dir.exists()) return true
        var ok = true
        dir.listFiles()?.forEach { file ->
            if (!file.isFile) return@forEach
            val isCustom = file.name.startsWith(CUSTOM_FONT_PREFIX) || file.name == CUSTOM_FONTS_META_FILE
            if (!includeCustomFonts && isCustom) return@forEach
            if (!file.delete()) {
                ok = false
            }
        }
        return ok
    }

    fun formatFontSize(bytes: Long): String {
        if (bytes <= 0L) return "0 KB"
        return if (bytes >= 1024L * 1024L) {
            String.format(Locale.US, "%.1f MB", bytes / 1048576.0)
        } else {
            String.format(Locale.US, "%.0f KB", (bytes / 1024.0).coerceAtLeast(1.0))
        }
    }

    suspend fun fetchManifest(manifestUrl: String = FONT_MANIFEST_URL): List<RemoteFontDescriptor> =
        withContext(Dispatchers.IO) {
            runCatching {
                val safeUrl = resolveSafeFontUrl(manifestUrl) ?: return@withContext RESERVED_FONTS
                val conn = (URL(safeUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    instanceFollowRedirects = false
                    connectTimeout = 8_000
                    readTimeout = 10_000
                    setRequestProperty("Accept", "application/json")
                }
                try {
                    if (conn.responseCode !in 200..299) return@withContext RESERVED_FONTS
                    val raw = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                    val root = JSONObject(raw)
                    val arr = root.optJSONObject("data")?.optJSONArray("fonts")
                        ?: root.optJSONArray("fonts")
                        ?: return@withContext RESERVED_FONTS
                    val overrides = mutableMapOf<String, RemoteFontDescriptor>()
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val id = obj.optString("id").trim()
                        val base = RESERVED_BY_ID[id] ?: continue
                        val rawDownloadUrl = obj.optString("downloadUrl").takeIf { it.isNotBlank() && it != "null" }
                        val rawUrlField = obj.optString("url").takeIf { it.isNotBlank() && it != "null" }
                        val safeDownloadUrl = resolveSafeFontUrl(rawDownloadUrl) ?: resolveSafeFontUrl(rawUrlField)
                        val declaredAvailable = obj.optBoolean("available", false) && safeDownloadUrl != null
                        val sizeBytes = if (obj.isNull("sizeBytes")) 0L else obj.optLong("sizeBytes", 0L).coerceAtLeast(0L)
                        val sha256 = obj.optString("sha256").trim().takeIf { it.isNotBlank() && it != "null" }
                        val rawScope = obj.optString("recommendedScope", base.recommendedScope)
                        val parsedStyle = obj.optString("style").takeIf { it.isNotBlank() && it != "null" }
                            ?: obj.optString("category").takeIf { it.isNotBlank() && it != "null" }
                            ?: base.style
                        val parsedBadge = obj.optString("badge").takeIf { it.isNotBlank() && it != "null" }
                            ?: obj.optString("tag").takeIf { it.isNotBlank() && it != "null" }
                            ?: base.badge
                        overrides[id] = base.copy(
                            name = obj.optString("name").ifBlank { base.name },
                            style = parsedStyle,
                            badge = parsedBadge,
                            description = obj.optString("description").ifBlank { base.description },
                            previewText = obj.optString("previewText").ifBlank { base.previewText },
                            license = obj.optString("license").ifBlank { base.license },
                            repoUrl = obj.optString("repoUrl").ifBlank { base.repoUrl },
                            recommendedScope = HeikaFontCatalog.normalizeScope(rawScope),
                            fileName = obj.optString("fileName").ifBlank { base.fileName },
                            available = declaredAvailable && sizeBytes <= MAX_FONT_BYTES,
                            status = obj.optString("status").ifBlank { if (declaredAvailable) "available" else "reserved" },
                            sizeBytes = sizeBytes,
                            sha256 = sha256,
                            url = safeDownloadUrl,
                        )
                    }
                    RESERVED_FONTS.map { overrides[it.id] ?: it }
                } finally {
                    conn.disconnect()
                }
            }.getOrDefault(RESERVED_FONTS)
        }

    suspend fun downloadFont(
        context: Context,
        descriptor: RemoteFontDescriptor,
        onProgress: (Float) -> Unit = {},
    ): Result<File> = withContext(Dispatchers.IO) {
        val safeId = validateFontId(descriptor.id)
            ?: return@withContext Result.failure(IllegalArgumentException("不支持的字体标识"))
        val initialUrl = resolveSafeFontUrl(descriptor.url)
            ?: return@withContext Result.failure(SecurityException("非法的字体下载地址"))
        if (descriptor.sizeBytes > MAX_FONT_BYTES) {
            return@withContext Result.failure(IllegalStateException("字体文件超过安全大小限制"))
        }

        val dir = fontDir(context)
        val target = File(dir, "$safeId.ttf")
        val tmp = File(dir, "$safeId.ttf.tmp")
        var conn: HttpURLConnection? = null
        try {
            var currentUrl = initialUrl
            var redirects = 0
            while (true) {
                conn?.disconnect()
                val nextConn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    instanceFollowRedirects = false
                    connectTimeout = 10_000
                    readTimeout = 30_000
                }
                conn = nextConn
                val code = nextConn.responseCode
                if (code in setOf(301, 302, 303, 307, 308)) {
                    if (++redirects > MAX_REDIRECTS) {
                        return@withContext Result.failure(IllegalStateException("字体下载重定向次数过多"))
                    }
                    val location = nextConn.getHeaderField("Location")
                    currentUrl = resolveSafeFontUrl(location)
                        ?: return@withContext Result.failure(SecurityException("拒绝跳转到非信任域名的字体地址"))
                    continue
                }
                if (code !in 200..299) {
                    return@withContext Result.failure(IllegalStateException("字体下载失败（HTTP $code）"))
                }
                break
            }

            val activeConn = conn ?: return@withContext Result.failure(IllegalStateException("无法建立下载连接"))
            val contentLength = activeConn.contentLengthLong
            if (contentLength > MAX_FONT_BYTES) {
                return@withContext Result.failure(IllegalStateException("字体文件超过 40MB 限制"))
            }
            val expectedSize = when {
                contentLength > 0L -> contentLength
                descriptor.sizeBytes > 0L -> descriptor.sizeBytes
                else -> -1L
            }

            if (tmp.exists()) tmp.delete()
            val digest = MessageDigest.getInstance("SHA-256")
            var totalBytes = 0L
            var lastReported = -1
            val header = ByteArray(4)
            var headerLen = 0
            val buf = ByteArray(BUFFER_BYTES)

            BufferedInputStream(activeConn.inputStream).use { input ->
                FileOutputStream(tmp).use { output ->
                    while (true) {
                        currentCoroutineContext().ensureActive()
                        val read = input.read(buf)
                        if (read <= 0) break
                        totalBytes += read
                        if (totalBytes > MAX_FONT_BYTES) {
                            throw IllegalStateException("字体文件超过 40MB 安全限制")
                        }
                        if (headerLen < 4) {
                            val toCopy = (4 - headerLen).coerceAtMost(read)
                            System.arraycopy(buf, 0, header, headerLen, toCopy)
                            headerLen += toCopy
                        }
                        digest.update(buf, 0, read)
                        output.write(buf, 0, read)
                        if (expectedSize > 0L) {
                            val pct = ((totalBytes * 100L) / expectedSize).toInt().coerceIn(0, 99)
                            if (pct != lastReported) {
                                lastReported = pct
                                onProgress(pct / 100f)
                            }
                        }
                    }
                    output.fd.sync()
                }
            }

            if (totalBytes <= MIN_FONT_BYTES || headerLen < 4 || !isValidSfntHeader(header)) {
                return@withContext Result.failure(IllegalStateException("下载的字体文件校验无效"))
            }
            val expectedSha256 = descriptor.sha256?.trim()?.takeIf { it.isNotBlank() }
                ?: activeConn.getHeaderField("x-heika-font-sha256")?.trim()?.takeIf { it.isNotBlank() }
            if (expectedSha256 != null) {
                val actualHex = digest.digest().joinToString("") { "%02x".format(it) }
                if (!actualHex.equals(expectedSha256, ignoreCase = true)) {
                    return@withContext Result.failure(IllegalStateException("字体文件完整性校验失败"))
                }
            }

            val renamed = tmp.renameTo(target)
            if (!renamed) {
                if (target.exists()) target.delete()
                if (!tmp.renameTo(target)) {
                    tmp.copyTo(target, overwrite = true)
                    tmp.delete()
                }
            }
            onProgress(1f)
            Result.success(target)
        } catch (err: Exception) {
            Result.failure(err)
        } finally {
            conn?.disconnect()
            if (tmp.exists()) {
                runCatching { tmp.delete() }
            }
        }
    }

    private fun isValidSfntHeader(header: ByteArray): Boolean {
        if (header.size < 4) return false
        val b0 = header[0].toInt() and 0xFF
        val b1 = header[1].toInt() and 0xFF
        val b2 = header[2].toInt() and 0xFF
        val b3 = header[3].toInt() and 0xFF
        val isTtf = b0 == 0x00 && b1 == 0x01 && b2 == 0x00 && b3 == 0x00
        val isOtf = b0 == 0x4F && b1 == 0x54 && b2 == 0x54 && b3 == 0x4F
        val isTrue = b0 == 0x74 && b1 == 0x72 && b2 == 0x75 && b3 == 0x65
        val isTtcf = b0 == 0x74 && b1 == 0x74 && b2 == 0x63 && b3 == 0x66
        return isTtf || isOtf || isTrue || isTtcf
    }
}
