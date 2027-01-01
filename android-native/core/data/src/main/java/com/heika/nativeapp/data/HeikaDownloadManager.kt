package com.heika.nativeapp.data

import android.app.DownloadManager
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.database.Cursor
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.MimeTypeMap
import android.webkit.URLUtil
import android.widget.Toast
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream
import java.net.URLDecoder
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONArray
import org.json.JSONObject

data class HeikaDownloadItem(
    val id: String,
    val downloadManagerId: Long? = null,
    val fileName: String,
    val mimeType: String,
    val sourceUrl: String,
    val pageTitle: String = "",
    val localUri: String? = null,
    val filePath: String? = null,
    val totalBytes: Long = -1L,
    val downloadedBytes: Long = 0L,
    val status: Status = Status.RUNNING,
    val errorMessage: String? = null,
    val createdAtMs: Long = System.currentTimeMillis(),
    val updatedAtMs: Long = System.currentTimeMillis(),
) {
    enum class Status {
        RUNNING,
        COMPLETED,
        FAILED,
        CANCELLED,
    }

    val isSplitApkBundle: Boolean
        get() {
            val lower = fileName.lowercase(Locale.US)
            return lower.endsWith(".apks") || lower.endsWith(".xapk") || lower.endsWith(".apkm")
        }

    val isApk: Boolean
        get() = !isSplitApkBundle && (
            mimeType.equals(APK_MIME, ignoreCase = true) ||
                fileName.endsWith(".apk", ignoreCase = true)
            )

    fun toJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("downloadManagerId", downloadManagerId ?: JSONObject.NULL)
        .put("fileName", fileName)
        .put("mimeType", mimeType)
        .put("sourceUrl", sourceUrl)
        .put("pageTitle", pageTitle)
        .put("localUri", localUri ?: JSONObject.NULL)
        .put("filePath", filePath ?: JSONObject.NULL)
        .put("totalBytes", totalBytes)
        .put("downloadedBytes", downloadedBytes)
        .put("status", status.name)
        .put("errorMessage", errorMessage ?: JSONObject.NULL)
        .put("createdAtMs", createdAtMs)
        .put("updatedAtMs", updatedAtMs)

    companion object {
        const val APK_MIME = "application/vnd.android.package-archive"

        fun fromJson(obj: JSONObject): HeikaDownloadItem? {
            val id = obj.optString("id").takeIf { it.isNotBlank() } ?: return null
            val fileName = obj.optString("fileName").takeIf { it.isNotBlank() } ?: return null
            val dmId = if (obj.isNull("downloadManagerId")) null else obj.optLong("downloadManagerId")
            val statusName = obj.optString("status", Status.FAILED.name)
            val status = runCatching { Status.valueOf(statusName) }.getOrDefault(Status.FAILED)
            return HeikaDownloadItem(
                id = id,
                downloadManagerId = dmId,
                fileName = fileName,
                mimeType = obj.optString("mimeType", "application/octet-stream"),
                sourceUrl = obj.optString("sourceUrl"),
                pageTitle = obj.optString("pageTitle"),
                localUri = if (obj.isNull("localUri")) null else obj.optString("localUri").takeIf { it.isNotBlank() },
                filePath = if (obj.isNull("filePath")) null else obj.optString("filePath").takeIf { it.isNotBlank() },
                totalBytes = obj.optLong("totalBytes", -1L),
                downloadedBytes = obj.optLong("downloadedBytes", 0L),
                status = status,
                errorMessage = if (obj.isNull("errorMessage")) null else obj.optString("errorMessage").takeIf { it.isNotBlank() },
                createdAtMs = obj.optLong("createdAtMs", System.currentTimeMillis()),
                updatedAtMs = obj.optLong("updatedAtMs", System.currentTimeMillis()),
            )
        }
    }
}

/**
 * HEIKA 统一原生下载引擎：
 * - HTTP/HTTPS 下载走系统 DownloadManager（携带 Cookie / User-Agent / Referer），保存到 `Download/HEIKA/`；
 * - `data:` 与 JS 抓取的 `blob:` 下载走 MediaStore.Downloads（Android 10+）或公共 Downloads 目录（API 26–28）；
 * - 任务记录线程安全持久化到 `filesDir/heika_downloads.json`，并通过 StateFlow 实时驱动设置页 UI；
 * - 打开文件时自动通过 FileProvider 授权 URI，APK 安装前检查 `canRequestPackageInstalls()` 权限。
 */
object HeikaDownloadManager {
    const val JS_BRIDGE_NAME = "HeikaDownloadBridge"
    private const val PREFS_NAME = "heika_downloads"
    private const val KEY_WIFI_ONLY = "wifi_only"
    private const val STORE_FILE_NAME = "heika_downloads.json"
    private const val RELATIVE_SUBDIR = "HEIKA"
    private const val MAX_HISTORY_ITEMS = 200
    private const val MAX_BASE64_CHARS = 36 * 1024 * 1024 // ~27MB decoded cap

    private val lock = Any()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val ioExecutor = Executors.newSingleThreadExecutor()

    @Volatile
    private var loaded = false

    @Volatile
    private var wifiOnlyLoaded = false

    private val itemsState = MutableStateFlow<List<HeikaDownloadItem>>(emptyList())
    val downloads: StateFlow<List<HeikaDownloadItem>> = itemsState.asStateFlow()

    private val wifiOnlyState = MutableStateFlow(false)
    val wifiOnly: StateFlow<Boolean> = wifiOnlyState.asStateFlow()

    private val directFileExtensions = setOf(
        "apk", "apks", "xapk", "apkm", "aab",
        "zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz",
        "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "epub", "mobi",
        "exe", "msi", "msix", "msixbundle", "appx", "dmg", "pkg", "deb", "rpm", "flatpak", "snap", "ipa", "hap", "appimage",
        "mp3", "m4a", "flac", "wav", "ogg", "aac",
        "mp4", "mkv", "mov", "webm", "avi",
        "csv", "json", "xml", "txt", "md", "srt", "ass",
        "png", "jpg", "jpeg", "webp", "gif", "svg", "psd", "ai", "fig",
    )

    fun ensureLoaded(context: Context) {
        val appContext = context.applicationContext
        if (!wifiOnlyLoaded) {
            synchronized(lock) {
                if (!wifiOnlyLoaded) {
                    val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    wifiOnlyState.value = prefs.getBoolean(KEY_WIFI_ONLY, false)
                    wifiOnlyLoaded = true
                }
            }
        }
        if (loaded) return
        synchronized(lock) {
            if (loaded) return
            val file = File(appContext.filesDir, STORE_FILE_NAME)
            val parsed = if (file.exists()) {
                runCatching {
                    val arr = JSONArray(file.readText(Charsets.UTF_8))
                    buildList {
                        for (i in 0 until arr.length()) {
                            arr.optJSONObject(i)?.let(HeikaDownloadItem::fromJson)?.let(::add)
                        }
                    }.sortedByDescending { it.createdAtMs }
                }.getOrDefault(emptyList())
            } else {
                emptyList()
            }
            itemsState.value = parsed
            loaded = true
        }
    }

    fun isWifiOnly(context: Context): Boolean {
        ensureLoaded(context)
        return wifiOnlyState.value
    }

    fun setWifiOnly(context: Context, enabled: Boolean) {
        val appContext = context.applicationContext
        ensureLoaded(appContext)
        synchronized(lock) {
            appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_WIFI_ONLY, enabled)
                .apply()
            wifiOnlyState.value = enabled
        }
    }

    fun isLikelyDownloadUrl(url: String): Boolean {
        val trimmed = url.trim()
        if (trimmed.isEmpty()) return false
        val lower = trimmed.lowercase(Locale.US)
        if (lower.startsWith("data:") || lower.startsWith("blob:")) return true
        val uri = runCatching { Uri.parse(trimmed) }.getOrNull() ?: return false
        val path = uri.path.orEmpty().lowercase(Locale.US)
        if (path.matches(Regex("^/api/v\\d+/apps/[^/]+/download/?$"))) return true
        if (path.endsWith("/download") || path.contains("/downloads/")) return true
        val lastSegment = path.substringAfterLast('/', "")
        val ext = lastSegment.substringAfterLast('.', "")
        if (ext.isNotEmpty() && ext != lastSegment && ext in directFileExtensions) return true
        val dlParam = uri.getQueryParameter("download")?.lowercase(Locale.US)
        if (dlParam == "1" || dlParam == "true") return true
        val rcd = uri.getQueryParameter("response-content-disposition")?.lowercase(Locale.US)
        if (rcd != null && rcd.contains("attachment")) return true
        return false
    }

    fun enqueueHttpDownload(
        context: Context,
        url: String,
        userAgent: String? = null,
        contentDisposition: String? = null,
        mimeType: String? = null,
        pageTitle: String = "",
        referer: String? = null,
        replaceItemId: String? = null,
    ): Result<HeikaDownloadItem> {
        val appContext = context.applicationContext
        ensureLoaded(appContext)
        val trimmedUrl = url.trim()
        if (trimmedUrl.isBlank()) {
            showToast(appContext, "下载链接为空")
            return Result.failure(IllegalArgumentException(HeikaLocale.t("下载链接为空")))
        }
        if (trimmedUrl.startsWith("data:", ignoreCase = true)) {
            return saveDataUrl(
                context = appContext,
                dataUrl = trimmedUrl,
                fileName = guessCleanFileName(trimmedUrl, contentDisposition, mimeType),
                mimeType = mimeType,
                sourceUrl = "",
                pageTitle = pageTitle,
            )
        }
        if (trimmedUrl.startsWith("blob:", ignoreCase = true)) {
            showToast(appContext, "正在准备保存文件…")
            return Result.failure(IllegalStateException(HeikaLocale.t("blob URL 需通过页面脚本读取")))
        }

        val fileName = guessCleanFileName(trimmedUrl, contentDisposition, mimeType)
        val resolvedMime = normalizeMimeType(fileName, mimeType)
        val wifiOnlyNow = isWifiOnly(appContext)

        return try {
            val uri = Uri.parse(trimmedUrl)
            val scheme = uri.scheme?.lowercase(Locale.US).orEmpty()
            if (scheme != "http" && scheme != "https") {
                throw IllegalArgumentException(HeikaLocale.t("不支持的下载协议: $scheme"))
            }

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                val dir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    RELATIVE_SUBDIR,
                )
                if (!dir.exists()) runCatching { dir.mkdirs() }
            }

            val request = DownloadManager.Request(uri).apply {
                setMimeType(resolvedMime)
                setTitle(fileName)
                setDescription(pageTitle.ifBlank { uri.host.orEmpty().ifBlank { "HEIKA 下载" } })
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "$RELATIVE_SUBDIR/$fileName")
                val networkTypes = if (wifiOnlyNow) {
                    DownloadManager.Request.NETWORK_WIFI
                } else {
                    DownloadManager.Request.NETWORK_WIFI or DownloadManager.Request.NETWORK_MOBILE
                }
                setAllowedNetworkTypes(networkTypes)
                setAllowedOverMetered(!wifiOnlyNow)
                setAllowedOverRoaming(true)

                val cookie = runCatching { CookieManager.getInstance().getCookie(trimmedUrl) }.getOrNull()
                if (!cookie.isNullOrBlank()) addRequestHeader("Cookie", cookie)
                if (!userAgent.isNullOrBlank()) addRequestHeader("User-Agent", userAgent)
                val effectiveReferer = referer?.takeIf { it.isNotBlank() }
                    ?: runCatching { "${uri.scheme}://${uri.authority}/" }.getOrNull()
                if (!effectiveReferer.isNullOrBlank()) addRequestHeader("Referer", effectiveReferer)
            }

            val dm = appContext.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            val dmId = dm.enqueue(request)
            val now = System.currentTimeMillis()
            val item = HeikaDownloadItem(
                id = replaceItemId ?: UUID.randomUUID().toString(),
                downloadManagerId = dmId,
                fileName = fileName,
                mimeType = resolvedMime,
                sourceUrl = trimmedUrl,
                pageTitle = pageTitle,
                localUri = null,
                filePath = null,
                totalBytes = -1L,
                downloadedBytes = 0L,
                status = HeikaDownloadItem.Status.RUNNING,
                errorMessage = null,
                createdAtMs = now,
                updatedAtMs = now,
            )
            upsertItem(appContext, item)
            showToast(appContext, "开始下载：$fileName")
            Result.success(item)
        } catch (err: Throwable) {
            val fallbackOpened = runCatching {
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(trimmedUrl)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                appContext.startActivity(intent)
            }.isSuccess
            if (fallbackOpened) {
                showToast(appContext, "已转交系统处理：$fileName")
            } else {
                val now = System.currentTimeMillis()
                val failedItem = HeikaDownloadItem(
                    id = replaceItemId ?: UUID.randomUUID().toString(),
                    downloadManagerId = null,
                    fileName = fileName,
                    mimeType = resolvedMime,
                    sourceUrl = trimmedUrl,
                    pageTitle = pageTitle,
                    status = HeikaDownloadItem.Status.FAILED,
                    errorMessage = err.message ?: HeikaLocale.t("无法创建下载任务"),
                    createdAtMs = now,
                    updatedAtMs = now,
                )
                upsertItem(appContext, failedItem)
                showToast(appContext, HeikaLocale.t("下载失败：${err.message ?: "无可用下载器"}"))
            }
            Result.failure(err)
        }
    }

    fun saveDataUrl(
        context: Context,
        dataUrl: String,
        fileName: String,
        mimeType: String? = null,
        sourceUrl: String = "",
        pageTitle: String = "",
    ): Result<HeikaDownloadItem> {
        val appContext = context.applicationContext
        ensureLoaded(appContext)
        val trimmed = dataUrl.trim()
        if (!trimmed.startsWith("data:", ignoreCase = true)) {
            return saveBase64File(appContext, trimmed, fileName, mimeType, sourceUrl, pageTitle)
        }
        val commaIdx = trimmed.indexOf(',')
        if (commaIdx <= 5) {
            showToast(appContext, "保存失败：数据格式无效")
            return Result.failure(IllegalArgumentException(HeikaLocale.t("无效的 data URL")))
        }
        val header = trimmed.substring(5, commaIdx)
        val payload = trimmed.substring(commaIdx + 1)
        val isBase64 = header.endsWith(";base64", ignoreCase = true)
        val headerMime = header.substringBefore(';').trim().takeIf { it.contains('/') }
        val resolvedMime = mimeType?.takeIf { it.isNotBlank() && it != "application/octet-stream" }
            ?: headerMime
            ?: "application/octet-stream"
        val resolvedName = sanitizeFileName(fileName, resolvedMime)

        return if (isBase64) {
            saveBase64File(appContext, payload, resolvedName, resolvedMime, sourceUrl, pageTitle)
        } else {
            val bytes = runCatching {
                URLDecoder.decode(payload, "UTF-8").toByteArray(Charsets.UTF_8)
            }.getOrElse { payload.toByteArray(Charsets.UTF_8) }
            saveRawBytes(appContext, bytes, resolvedName, resolvedMime, sourceUrl, pageTitle)
        }
    }

    fun saveBase64File(
        context: Context,
        base64Data: String,
        fileName: String,
        mimeType: String? = null,
        sourceUrl: String = "",
        pageTitle: String = "",
    ): Result<HeikaDownloadItem> {
        val appContext = context.applicationContext
        ensureLoaded(appContext)
        val raw = base64Data.trim()
        val payload = if (raw.startsWith("data:", ignoreCase = true) && raw.contains(",")) {
            raw.substringAfter(",")
        } else {
            raw
        }
        if (payload.isEmpty()) {
            showToast(appContext, "保存失败：文件内容为空")
            return Result.failure(IllegalArgumentException(HeikaLocale.t("文件内容为空")))
        }
        if (payload.length > MAX_BASE64_CHARS) {
            showToast(appContext, "文件过大，无法在页内直接保存")
            return Result.failure(IllegalArgumentException(HeikaLocale.t("文件超出页内保存上限")))
        }
        val bytes = try {
            Base64.decode(payload, Base64.DEFAULT)
        } catch (err: Throwable) {
            showToast(appContext, "保存失败：编码解析出错")
            return Result.failure(err)
        }
        val resolvedMime = normalizeMimeType(fileName, mimeType)
        val resolvedName = sanitizeFileName(fileName, resolvedMime)
        return saveRawBytes(appContext, bytes, resolvedName, resolvedMime, sourceUrl, pageTitle)
    }

    private fun saveRawBytes(
        appContext: Context,
        bytes: ByteArray,
        fileName: String,
        mimeType: String,
        sourceUrl: String,
        pageTitle: String,
    ): Result<HeikaDownloadItem> {
        return try {
            val savedUri: String
            val savedPath: String?
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val resolver = appContext.contentResolver
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                    put(MediaStore.Downloads.MIME_TYPE, mimeType)
                    put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/$RELATIVE_SUBDIR")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: error(HeikaLocale.t("无法写入系统下载目录"))
                try {
                    resolver.openOutputStream(uri)?.use { it.write(bytes) }
                        ?: error(HeikaLocale.t("无法打开下载文件输出流"))
                    values.clear()
                    values.put(MediaStore.Downloads.IS_PENDING, 0)
                    resolver.update(uri, values, null, null)
                } catch (err: Throwable) {
                    runCatching { resolver.delete(uri, null, null) }
                    throw err
                }
                savedUri = uri.toString()
                savedPath = null
            } else {
                val dir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    RELATIVE_SUBDIR,
                )
                if (!dir.exists() && !dir.mkdirs()) {
                    error(HeikaLocale.t("无法创建下载目录"))
                }
                val target = resolveUniqueFile(dir, fileName)
                FileOutputStream(target).use { it.write(bytes) }
                runCatching {
                    MediaScannerConnection.scanFile(
                        appContext,
                        arrayOf(target.absolutePath),
                        arrayOf(mimeType),
                        null,
                    )
                }
                savedUri = Uri.fromFile(target).toString()
                savedPath = target.absolutePath
            }

            val now = System.currentTimeMillis()
            val item = HeikaDownloadItem(
                id = UUID.randomUUID().toString(),
                downloadManagerId = null,
                fileName = fileName,
                mimeType = mimeType,
                sourceUrl = sourceUrl,
                pageTitle = pageTitle,
                localUri = savedUri,
                filePath = savedPath,
                totalBytes = bytes.size.toLong(),
                downloadedBytes = bytes.size.toLong(),
                status = HeikaDownloadItem.Status.COMPLETED,
                errorMessage = null,
                createdAtMs = now,
                updatedAtMs = now,
            )
            upsertItem(appContext, item)
            showToast(appContext, "已保存：$fileName")
            Result.success(item)
        } catch (err: Throwable) {
            showToast(appContext, HeikaLocale.t("保存失败：${err.message ?: "请检查存储权限"}"))
            Result.failure(err)
        }
    }

    fun refreshActiveStatuses(context: Context) {
        val appContext = context.applicationContext
        ensureLoaded(appContext)
        val activeDmIds = synchronized(lock) {
            itemsState.value
                .filter { it.status == HeikaDownloadItem.Status.RUNNING && it.downloadManagerId != null }
                .mapNotNull { it.downloadManagerId }
                .distinct()
        }
        if (activeDmIds.isEmpty()) return

        val dm = appContext.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        val query = DownloadManager.Query().setFilterById(*activeDmIds.toLongArray())
        val found = mutableMapOf<Long, DmSnapshot>()
        runCatching {
            dm.query(query)?.use { cursor ->
                val idIdx = cursor.getColumnIndex(DownloadManager.COLUMN_ID)
                val statusIdx = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS)
                val reasonIdx = cursor.getColumnIndex(DownloadManager.COLUMN_REASON)
                val downloadedIdx = cursor.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)
                val totalIdx = cursor.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)
                val uriIdx = cursor.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI)
                val mimeIdx = cursor.getColumnIndex(DownloadManager.COLUMN_MEDIA_TYPE)
                while (cursor.moveToNext()) {
                    if (idIdx < 0) continue
                    val id = cursor.getLong(idIdx)
                    val dmStatus = if (statusIdx >= 0) cursor.getInt(statusIdx) else DownloadManager.STATUS_RUNNING
                    val reason = if (reasonIdx >= 0) cursor.getInt(reasonIdx) else 0
                    val downloaded = if (downloadedIdx >= 0) cursor.getLong(downloadedIdx) else 0L
                    val total = if (totalIdx >= 0) cursor.getLong(totalIdx) else -1L
                    val localUri = if (uriIdx >= 0) cursor.getString(uriIdx) else null
                    val mime = if (mimeIdx >= 0) cursor.getString(mimeIdx) else null
                    found[id] = DmSnapshot(dmStatus, reason, downloaded, total, localUri, mime)
                }
            }
        }

        val now = System.currentTimeMillis()
        var changed = false
        synchronized(lock) {
            val updated = itemsState.value.map { item ->
                val dmId = item.downloadManagerId
                if (item.status != HeikaDownloadItem.Status.RUNNING || dmId == null) {
                    item
                } else {
                    val snap = found[dmId]
                    if (snap == null) {
                        changed = true
                        item.copy(
                            status = HeikaDownloadItem.Status.FAILED,
                            errorMessage = "系统下载任务已移除",
                            updatedAtMs = now,
                        )
                    } else {
                        val newStatus = when (snap.status) {
                            DownloadManager.STATUS_SUCCESSFUL -> HeikaDownloadItem.Status.COMPLETED
                            DownloadManager.STATUS_FAILED -> HeikaDownloadItem.Status.FAILED
                            else -> HeikaDownloadItem.Status.RUNNING
                        }
                        val newError = when (snap.status) {
                            DownloadManager.STATUS_FAILED -> mapDownloadErrorReason(snap.reason)
                            DownloadManager.STATUS_PAUSED -> mapPausedReason(snap.reason)
                            else -> null
                        }
                        val newUri = snap.localUri?.takeIf { it.isNotBlank() } ?: item.localUri
                        val newPath = newUri?.let(::extractFilePathIfFileUri) ?: item.filePath
                        val newMime = snap.mime?.takeIf { it.isNotBlank() } ?: item.mimeType
                        val newTotal = if (snap.totalBytes > 0) snap.totalBytes else item.totalBytes
                        val newDownloaded = snap.downloadedBytes.coerceAtLeast(item.downloadedBytes)
                        val modified = newStatus != item.status ||
                            newError != item.errorMessage ||
                            newUri != item.localUri ||
                            newTotal != item.totalBytes ||
                            newDownloaded != item.downloadedBytes
                        if (modified) {
                            changed = true
                            item.copy(
                                status = newStatus,
                                errorMessage = newError,
                                localUri = newUri,
                                filePath = newPath,
                                mimeType = newMime,
                                totalBytes = newTotal,
                                downloadedBytes = if (newStatus == HeikaDownloadItem.Status.COMPLETED && newTotal > 0) newTotal else newDownloaded,
                                updatedAtMs = now,
                            )
                        } else {
                            item
                        }
                    }
                }
            }
            if (changed) {
                itemsState.value = updated
                persistLocked(appContext, updated)
            }
        }
    }

    fun cancelDownload(context: Context, id: String) {
        val appContext = context.applicationContext
        ensureLoaded(appContext)
        val dm = appContext.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        var targetDmId: Long? = null
        synchronized(lock) {
            val now = System.currentTimeMillis()
            val updated = itemsState.value.map { item ->
                if (item.id == id && item.status == HeikaDownloadItem.Status.RUNNING) {
                    targetDmId = item.downloadManagerId
                    item.copy(
                        status = HeikaDownloadItem.Status.CANCELLED,
                        errorMessage = "已取消",
                        updatedAtMs = now,
                    )
                } else {
                    item
                }
            }
            itemsState.value = updated
            persistLocked(appContext, updated)
        }
        targetDmId?.let { dmId ->
            runCatching { dm.remove(dmId) }
        }
        showToast(appContext, "已取消下载")
    }

    fun retryDownload(context: Context, id: String): Result<HeikaDownloadItem> {
        val appContext = context.applicationContext
        ensureLoaded(appContext)
        val existing = synchronized(lock) { itemsState.value.firstOrNull { it.id == id } }
            ?: return Result.failure(IllegalArgumentException(HeikaLocale.t("任务不存在")))
        if (!existing.sourceUrl.startsWith("http://", ignoreCase = true) &&
            !existing.sourceUrl.startsWith("https://", ignoreCase = true)
        ) {
            showToast(appContext, "该文件来源不支持重试下载")
            return Result.failure(IllegalStateException(HeikaLocale.t("不支持重试的来源")))
        }
        existing.downloadManagerId?.let { dmId ->
            runCatching {
                val dm = appContext.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                dm.remove(dmId)
            }
        }
        return enqueueHttpDownload(
            context = appContext,
            url = existing.sourceUrl,
            mimeType = existing.mimeType,
            pageTitle = existing.pageTitle,
            replaceItemId = existing.id,
        )
    }

    fun deleteItem(context: Context, id: String, deleteFile: Boolean) {
        val appContext = context.applicationContext
        ensureLoaded(appContext)
        val removed: HeikaDownloadItem?
        synchronized(lock) {
            removed = itemsState.value.firstOrNull { it.id == id }
            if (removed != null) {
                val updated = itemsState.value.filterNot { it.id == id }
                itemsState.value = updated
                persistLocked(appContext, updated)
            }
        }
        if (removed == null) return
        if (removed.status == HeikaDownloadItem.Status.RUNNING || deleteFile) {
            removed.downloadManagerId?.let { dmId ->
                runCatching {
                    val dm = appContext.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                    dm.remove(dmId)
                }
            }
        }
        if (deleteFile) {
            removed.localUri?.let { raw ->
                val uri = runCatching { Uri.parse(raw) }.getOrNull()
                if (uri != null && uri.scheme == "content") {
                    runCatching { appContext.contentResolver.delete(uri, null, null) }
                }
            }
            removed.filePath?.let { path ->
                runCatching {
                    val f = File(path)
                    if (f.exists()) f.delete()
                }
            }
        }
    }

    fun clearCompleted(context: Context) {
        val appContext = context.applicationContext
        ensureLoaded(appContext)
        synchronized(lock) {
            val updated = itemsState.value.filterNot { it.status == HeikaDownloadItem.Status.COMPLETED }
            itemsState.value = updated
            persistLocked(appContext, updated)
        }
    }

    fun openFile(context: Context, item: HeikaDownloadItem): Boolean {
        val appContext = context.applicationContext
        if (item.isSplitApkBundle) {
            val safeUri = resolveShareableUri(appContext, item)
            if (safeUri == null) {
                showToast(appContext, "文件已被移动或删除")
                return false
            }
            showToast(appContext, "这是拆分安装包（.apks/.xapk），请使用 SAI 或系统拆分安装器打开安装")
            val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(safeUri, "application/octet-stream")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val chooser = Intent.createChooser(viewIntent, HeikaLocale.t("选择拆分安装器打开")).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val opened = runCatching { context.startActivity(chooser) }.isSuccess
            if (!opened) {
                val fallback = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(safeUri, "*/*")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                return runCatching { context.startActivity(fallback) }.isSuccess
            }
            return true
        }
        if (item.isApk && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val canInstall = runCatching { appContext.packageManager.canRequestPackageInstalls() }.getOrDefault(false)
            if (!canInstall) {
                runCatching {
                    val settingsIntent = Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:${appContext.packageName}"),
                    ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                    context.startActivity(settingsIntent)
                }
                showToast(appContext, "请先允许安装未知应用，返回后再次点击安装")
                return false
            }
        }

        val safeUri = resolveShareableUri(appContext, item)
        if (safeUri == null) {
            showToast(appContext, "文件已被移动或删除")
            return false
        }

        val mime = normalizeMimeType(item.fileName, item.mimeType)
        val primary = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(safeUri, mime)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val opened = runCatching { context.startActivity(primary) }.isSuccess
        if (opened) return true

        val fallback = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(safeUri, "*/*")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val fallbackOpened = runCatching { context.startActivity(fallback) }.isSuccess
        if (!fallbackOpened) {
            showToast(appContext, "没有找到可打开此文件的应用")
        }
        return fallbackOpened
    }

    fun shareFile(context: Context, item: HeikaDownloadItem): Boolean {
        val appContext = context.applicationContext
        val safeUri = resolveShareableUri(appContext, item)
        if (safeUri == null) {
            showToast(appContext, "文件已被移动或删除")
            return false
        }
        val mime = normalizeMimeType(item.fileName, item.mimeType)
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
            type = mime
            putExtra(Intent.EXTRA_STREAM, safeUri)
            clipData = ClipData.newRawUri(item.fileName, safeUri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(shareIntent, "分享文件").apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val ok = runCatching { context.startActivity(chooser) }.isSuccess
        if (!ok) {
            showToast(appContext, "没有可用的分享目标")
        }
        return ok
    }

    fun buildBlobInterceptJs(): String = """
        (function(){
          if(window.__heikaDownloadHooked) return;
          window.__heikaDownloadHooked = true;
          function forwardDataUrl(dataUrl, name, mime){
            try{
              if(window.$JS_BRIDGE_NAME && typeof window.$JS_BRIDGE_NAME.saveDataUrl === 'function'){
                window.$JS_BRIDGE_NAME.saveDataUrl(dataUrl, name || '', mime || '');
                return true;
              }
            }catch(e){}
            return false;
          }
          function fetchBlobAndSave(href, name, mime){
            try{
              fetch(href).then(function(r){ return r.blob(); }).then(function(b){
                var reader = new FileReader();
                reader.onloadend = function(){
                  if(typeof reader.result === 'string'){
                    forwardDataUrl(reader.result, name, mime || b.type || '');
                  }
                };
                reader.readAsDataURL(b);
              }).catch(function(){});
            }catch(e){}
          }
          window.__heikaFetchBlob = fetchBlobAndSave;
          document.addEventListener('click', function(e){
            try{
              var el = e.target;
              while(el && el.tagName !== 'A') el = el.parentElement;
              if(!el) return;
              var href = el.getAttribute('href') || '';
              if(!href) return;
              var lower = href.toLowerCase();
              if(lower.indexOf('blob:') === 0){
                e.preventDefault();
                fetchBlobAndSave(href, el.getAttribute('download') || '', '');
              } else if(lower.indexOf('data:') === 0 && (el.hasAttribute('download') || lower.indexOf('base64,') > 0)){
                e.preventDefault();
                forwardDataUrl(href, el.getAttribute('download') || '', '');
              }
            }catch(err){}
          }, true);
        })();
    """.trimIndent()

    fun buildTriggerBlobDownloadJs(blobUrl: String, fileName: String, mimeType: String): String {
        val qUrl = JSONObject.quote(blobUrl)
        val qName = JSONObject.quote(fileName)
        val qMime = JSONObject.quote(mimeType)
        return "(function(){if(window.__heikaFetchBlob){window.__heikaFetchBlob($qUrl,$qName,$qMime);}else{fetch($qUrl).then(function(r){return r.blob();}).then(function(b){var fr=new FileReader();fr.onloadend=function(){if(typeof fr.result==='string'&&window.$JS_BRIDGE_NAME){window.$JS_BRIDGE_NAME.saveDataUrl(fr.result,$qName,$qMime||b.type||'');}};fr.readAsDataURL(b);}).catch(function(){});}})();"
    }

    fun createJsBridge(context: Context, pageTitleProvider: () -> String = { "" }): HeikaDownloadBridge =
        HeikaDownloadBridge(context.applicationContext, pageTitleProvider)

    fun guessCleanFileName(url: String, contentDisposition: String?, mimeType: String?): String {
        val cdName = extractContentDispositionFileName(contentDisposition)
        val raw = if (!cdName.isNullOrBlank()) {
            cdName
        } else {
            runCatching { URLUtil.guessFileName(url, contentDisposition, mimeType) }.getOrNull().orEmpty()
        }
        return sanitizeFileName(raw, mimeType)
    }

    fun sanitizeFileName(raw: String, fallbackMime: String? = null): String {
        val cleaned = raw
            .replace('\\', '_')
            .replace('/', '_')
            .replace(Regex("[\\u0000-\\u001F:*?\"<>|]"), "_")
            .trim()
            .trim('.')
        val extFromMime = fallbackMime
            ?.takeIf { it.contains('/') && it != "application/octet-stream" }
            ?.let { MimeTypeMap.getSingleton().getExtensionFromMimeType(it.lowercase(Locale.US)) }
            ?.takeIf { it.isNotBlank() }

        val baseName = if (cleaned.isBlank() || cleaned.equals("downloadfile.bin", ignoreCase = true)) {
            val ext = extFromMime ?: "bin"
            "heika_${System.currentTimeMillis()}.$ext"
        } else {
            cleaned
        }

        val withExt = if (!baseName.contains('.') && !extFromMime.isNullOrBlank()) {
            "$baseName.$extFromMime"
        } else {
            baseName
        }

        return if (withExt.length <= 120) {
            withExt
        } else {
            val ext = withExt.substringAfterLast('.', "").take(12)
            val stem = withExt.substringBeforeLast('.').take(120 - ext.length - 1)
            if (ext.isNotEmpty()) "$stem.$ext" else withExt.take(120)
        }
    }

    private fun extractContentDispositionFileName(cd: String?): String? {
        if (cd.isNullOrBlank()) return null
        val utf8Match = Regex("filename\\*\\s*=\\s*UTF-8''([^;]+)", RegexOption.IGNORE_CASE).find(cd)
        if (utf8Match != null) {
            val encoded = utf8Match.groupValues[1].trim().trim('"')
            return runCatching { URLDecoder.decode(encoded, "UTF-8") }.getOrDefault(encoded)
        }
        val plainMatch = Regex("filename\\s*=\\s*\"?([^\";]+)\"?", RegexOption.IGNORE_CASE).find(cd)
        return plainMatch?.groupValues?.getOrNull(1)?.trim()
    }

    private fun normalizeMimeType(fileName: String, mimeType: String?): String {
        val ext = fileName.substringAfterLast('.', "").lowercase(Locale.US)
        if (ext == "apk") return HeikaDownloadItem.APK_MIME
        if (ext == "apks" || ext == "xapk" || ext == "apkm") return "application/octet-stream"
        val cleaned = mimeType?.substringBefore(';')?.trim()?.lowercase(Locale.US)
        if (!cleaned.isNullOrBlank() && cleaned != "application/octet-stream" && cleaned != "binary/octet-stream") {
            return cleaned
        }
        return MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
    }

    private fun resolveShareableUri(appContext: Context, item: HeikaDownloadItem): Uri? {
        item.localUri?.takeIf { it.isNotBlank() }?.let { raw ->
            val parsed = runCatching { Uri.parse(raw) }.getOrNull()
            if (parsed != null && parsed.scheme == "content") {
                return parsed
            }
            if (parsed != null && parsed.scheme == "file") {
                val f = parsed.path?.let(::File)
                if (f != null && f.exists()) {
                    return runCatching {
                        FileProvider.getUriForFile(appContext, "${appContext.packageName}.fileprovider", f)
                    }.getOrNull()
                }
            }
        }
        item.filePath?.let { path ->
            val f = File(path)
            if (f.exists()) {
                return runCatching {
                    FileProvider.getUriForFile(appContext, "${appContext.packageName}.fileprovider", f)
                }.getOrNull()
            }
        }
        item.downloadManagerId?.let { dmId ->
            runCatching {
                val dm = appContext.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                dm.getUriForDownloadedFile(dmId)
            }.getOrNull()?.let { return it }
        }
        return null
    }

    private fun extractFilePathIfFileUri(uriStr: String): String? {
        val uri = runCatching { Uri.parse(uriStr) }.getOrNull() ?: return null
        return if (uri.scheme == "file") uri.path else null
    }

    private fun resolveUniqueFile(dir: File, fileName: String): File {
        var candidate = File(dir, fileName)
        if (!candidate.exists()) return candidate
        val dot = fileName.lastIndexOf('.')
        val stem = if (dot > 0) fileName.substring(0, dot) else fileName
        val ext = if (dot > 0) fileName.substring(dot) else ""
        var index = 1
        while (candidate.exists() && index < 1000) {
            candidate = File(dir, "$stem ($index)$ext")
            index++
        }
        return candidate
    }

    private fun upsertItem(appContext: Context, item: HeikaDownloadItem) {
        synchronized(lock) {
            val filtered = itemsState.value.filterNot { it.id == item.id }
            val updated = (listOf(item) + filtered).take(MAX_HISTORY_ITEMS)
            itemsState.value = updated
            persistLocked(appContext, updated)
        }
    }

    private fun persistLocked(appContext: Context, items: List<HeikaDownloadItem>) {
        runCatching {
            val arr = JSONArray()
            items.forEach { arr.put(it.toJson()) }
            val target = File(appContext.filesDir, STORE_FILE_NAME)
            val tmp = File(appContext.filesDir, "$STORE_FILE_NAME.tmp")
            tmp.writeText(arr.toString(), Charsets.UTF_8)
            if (!tmp.renameTo(target)) {
                target.writeText(arr.toString(), Charsets.UTF_8)
                tmp.delete()
            }
        }
    }

    private fun mapDownloadErrorReason(reason: Int): String = when (reason) {
        DownloadManager.ERROR_CANNOT_RESUME -> "无法断点续传"
        DownloadManager.ERROR_DEVICE_NOT_FOUND -> "未找到存储设备"
        DownloadManager.ERROR_FILE_ALREADY_EXISTS -> "同名文件已存在"
        DownloadManager.ERROR_FILE_ERROR -> "文件写入失败"
        DownloadManager.ERROR_HTTP_DATA_ERROR -> "网络传输异常"
        DownloadManager.ERROR_INSUFFICIENT_SPACE -> "存储空间不足"
        DownloadManager.ERROR_TOO_MANY_REDIRECTS -> "重定向次数过多"
        DownloadManager.ERROR_UNHANDLED_HTTP_CODE -> "服务器响应异常"
        in 400..599 -> "服务器返回 HTTP $reason"
        else -> "下载失败"
    }

    private fun mapPausedReason(reason: Int): String? = when (reason) {
        DownloadManager.PAUSED_WAITING_FOR_NETWORK -> "等待网络连接"
        DownloadManager.PAUSED_WAITING_TO_RETRY -> "网络波动，等待重试"
        DownloadManager.PAUSED_QUEUED_FOR_WIFI -> "等待 Wi-Fi 网络"
        else -> null
    }

    internal fun showToast(context: Context, message: String) {
        mainHandler.post {
            runCatching {
                Toast.makeText(context.applicationContext, message, Toast.LENGTH_SHORT).show()
            }
        }
    }

    internal fun runInBackground(block: () -> Unit) {
        ioExecutor.execute(block)
    }

    private data class DmSnapshot(
        val status: Int,
        val reason: Int,
        val downloadedBytes: Long,
        val totalBytes: Long,
        val localUri: String?,
        val mime: String?,
    )
}

/**
 * 轻量下载桥接：只暴露 `saveDataUrl`，不触碰登录态令牌或任何原生控制命令。
 */
class HeikaDownloadBridge internal constructor(
    private val appContext: Context,
    private val pageTitleProvider: () -> String,
) {
    @JavascriptInterface
    fun saveDataUrl(dataUrl: String, fileName: String, mimeType: String) {
        val title = runCatching { pageTitleProvider() }.getOrDefault("")
        HeikaDownloadManager.runInBackground {
            HeikaDownloadManager.saveDataUrl(
                context = appContext,
                dataUrl = dataUrl,
                fileName = fileName,
                mimeType = mimeType.takeIf { it.isNotBlank() },
                sourceUrl = "",
                pageTitle = title,
            )
        }
    }
}
