package com.heika.nativeapp.feature.web

import android.content.Context
import android.net.Uri
import android.util.Log
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject

/**
 * 探索乐园全量静态资源离线同步管理器：
 * - 从 `GET https://heika.cloud/api/v1/explore/asset-manifest` 拉取清单（尊重 ETag 与版本字段）；
 * - 使用有界并发（4 路）增量下载全量 `/images/explore/...` 资源至 `filesDir/explore-assets/`；
 * - 原子写入 `.tmp` -> `renameTo`，校验本地大小/哈希匹配时跳过，启动不阻塞、离线静默失败；
 * - `resolveLocalAsset` 强制校验规范化路径防止目录穿越，供 WebView `shouldInterceptRequest` 零网络秒开。
 */
object ExploreAssetSyncManager {
    private const val TAG = "ExploreAssetSync"
    private const val BASE_URL = "https://heika.cloud"
    private const val MANIFEST_URL = "$BASE_URL/api/v1/explore/asset-manifest"
    private const val PREFS_NAME = "heika_explore_assets"
    private const val KEY_ETAG = "manifest_etag"
    private const val KEY_VERSION = "manifest_version"
    private const val KEY_HASHES_JSON = "file_hashes_json"
    private const val ASSETS_DIR_NAME = "explore-assets"
    const val EXPLORE_PATH_PREFIX = "/images/explore/"
    private const val MAX_CONCURRENCY = 4
    private const val MIN_FREE_DISK_BYTES = 50L * 1024L * 1024L

    private val syncScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val syncInProgress = AtomicBoolean(false)

    @Volatile
    private var rootDir: File? = null

    @Volatile
    private var rootCanonicalPath: String? = null

    private val httpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(15, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build()
    }

    private data class ManifestEntry(
        val relativePath: String,
        val downloadUrl: String,
        val sizeBytes: Long,
        val expectedHash: String?,
    )

    /** 轻量初始化本地根目录引用，保证 WebView 在同步启动前也能立即命中已缓存文件。 */
    fun init(context: Context) {
        if (rootDir != null && rootCanonicalPath != null) return
        val appCtx = context.applicationContext
        val dir = File(appCtx.filesDir, ASSETS_DIR_NAME)
        rootDir = dir
        rootCanonicalPath = runCatching { dir.canonicalPath }.getOrNull()
    }

    /** 在后台线程触发一次增量同步（并发重入自动忽略，离线或异常静默跳过）。 */
    fun triggerSyncIfNeeded(context: Context) {
        val appCtx = context.applicationContext
        init(appCtx)
        if (!syncInProgress.compareAndSet(false, true)) return
        syncScope.launch {
            try {
                runSync(appCtx)
            } catch (t: Throwable) {
                Log.w(TAG, "Explore asset sync failed gracefully: ${t.message}")
            } finally {
                syncInProgress.set(false)
            }
        }
    }

    /**
     * 将 `/images/explore/...`（或完整内部 URL）映射为本地已缓存文件。
     * 严格校验路径归一化边界，禁止任何 `..`、反斜杠或越界符号链接逃逸。
     */
    fun resolveLocalAsset(path: String): File? {
        val dir = rootDir ?: return null
        val rootCanonical = rootCanonicalPath ?: return null
        val relative = extractSafeRelativePath(path) ?: return null
        val candidate = File(dir, relative)
        val canonical = runCatching { candidate.canonicalFile }.getOrNull() ?: return null
        val prefix = if (rootCanonical.endsWith(File.separator)) rootCanonical else rootCanonical + File.separator
        if (!canonical.path.startsWith(prefix)) return null
        return canonical.takeIf { it.isFile && it.length() > 0L }
    }

    /** 统一处理 WebView 对 `/images/explore/...` 的拦截逻辑；未命中或非目标请求返回 null。 */
    fun buildCacheResponseIfAvailable(path: String?): android.webkit.WebResourceResponse? {
        if (path.isNullOrBlank() || !path.startsWith(EXPLORE_PATH_PREFIX)) return null
        val file = resolveLocalAsset(path) ?: return null
        val mime = mimeTypeForPath(path)
        val stream = runCatching { FileInputStream(file) }.getOrNull() ?: return null
        val headers = mapOf(
            "Cache-Control" to "public, max-age=2592000",
            "X-Heika-Asset-Cache" to "disk",
        )
        return android.webkit.WebResourceResponse(mime, "UTF-8", 200, "OK", headers, stream)
    }

    fun mimeTypeForPath(path: String): String {
        val clean = path.substringBefore('?').substringBefore('#').lowercase()
        return when (clean.substringAfterLast('.', "")) {
            "webp" -> "image/webp"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "svg" -> "image/svg+xml"
            "gif" -> "image/gif"
            "avif" -> "image/avif"
            else -> "application/octet-stream"
        }
    }

    private suspend fun runSync(context: Context) {
        val dir = rootDir ?: File(context.filesDir, ASSETS_DIR_NAME).also {
            rootDir = it
            rootCanonicalPath = runCatching { it.canonicalPath }.getOrNull()
        }
        if (!dir.exists() && !dir.mkdirs()) {
            Log.w(TAG, "Cannot create explore-assets directory")
            return
        }
        val rootCanonical = rootCanonicalPath ?: dir.canonicalPath.also { rootCanonicalPath = it }
        if (dir.usableSpace < MIN_FREE_DISK_BYTES) {
            Log.w(TAG, "Skipping explore asset sync due to low disk space: ${dir.usableSpace}")
            return
        }

        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val storedEtag = prefs.getString(KEY_ETAG, null)?.takeIf(String::isNotBlank)
        val storedVersion = prefs.getString(KEY_VERSION, null)?.takeIf(String::isNotBlank)

        val requestBuilder = Request.Builder().url(MANIFEST_URL).get()
        if (storedEtag != null) {
            requestBuilder.header("If-None-Match", storedEtag)
        }

        val manifestResult = runCatching {
            httpClient.newCall(requestBuilder.build()).execute().use { resp ->
                if (resp.code == 304) {
                    return@use Triple(304, null as String?, storedEtag)
                }
                if (!resp.isSuccessful) {
                    Log.w(TAG, "Manifest fetch HTTP ${resp.code}")
                    return@use Triple(resp.code, null as String?, storedEtag)
                }
                val newEtag = resp.header("ETag")?.takeIf(String::isNotBlank)
                Triple(resp.code, resp.body?.string(), newEtag)
            }
        }.getOrElse { err ->
            Log.w(TAG, "Manifest request error (offline?): ${err.message}")
            return
        }

        val (statusCode, bodyText, responseEtag) = manifestResult
        if (statusCode == 304) {
            return
        }
        if (statusCode !in 200..299 || bodyText.isNullOrBlank()) {
            return
        }

        val rootJson = runCatching { JSONObject(bodyText) }.getOrNull() ?: return
        val payload = rootJson.optJSONObject("data") ?: rootJson
        val manifestVersion = payload.optString("version").ifBlank {
            payload.optString("hash").ifBlank { payload.optString("etag") }
        }.takeIf(String::isNotBlank)

        val entries = parseEntries(payload)
        if (entries.isEmpty()) return

        // 如果版本未变且本地抽样均完整，跳过多余哈希校验；仍保留缺失文件快速补全。
        val storedHashes = loadStoredHashes(prefs.getString(KEY_HASHES_JSON, null))
        val updatedHashes = HashMap(storedHashes)
        val pendingEntries = ArrayList<ManifestEntry>(entries.size)
        val rootPrefix = if (rootCanonical.endsWith(File.separator)) rootCanonical else rootCanonical + File.separator

        for (entry in entries) {
            val target = resolveSafeTarget(dir, rootPrefix, entry.relativePath) ?: continue
            val localOk = if (target.isFile && target.length() > 0L) {
                val sizeOk = entry.sizeBytes <= 0L || target.length() == entry.sizeBytes
                val hashOk = when {
                    entry.expectedHash.isNullOrBlank() -> true
                    storedHashes[entry.relativePath].equals(entry.expectedHash, ignoreCase = true) -> true
                    manifestVersion != null && manifestVersion == storedVersion && sizeOk -> true
                    else -> {
                        val computed = computeDigest(target, entry.expectedHash)
                        val match = computed != null && computed.equals(entry.expectedHash, ignoreCase = true)
                        if (match) updatedHashes[entry.relativePath] = entry.expectedHash
                        match
                    }
                }
                sizeOk && hashOk
            } else {
                false
            }
            if (!localOk) {
                pendingEntries.add(entry)
            }
        }

        if (pendingEntries.isEmpty()) {
            persistMeta(prefs, responseEtag, manifestVersion, updatedHashes)
            return
        }

        val semaphore = Semaphore(MAX_CONCURRENCY)
        val failures = java.util.concurrent.atomic.AtomicInteger(0)
        val newHashes = java.util.concurrent.ConcurrentHashMap<String, String>()

        coroutineScope {
            pendingEntries.map { entry ->
                async(Dispatchers.IO) {
                    semaphore.withPermit {
                        if (dir.usableSpace < MIN_FREE_DISK_BYTES) {
                            failures.incrementAndGet()
                            return@withPermit
                        }
                        val target = resolveSafeTarget(dir, rootPrefix, entry.relativePath) ?: return@withPermit
                        val ok = downloadAtomically(entry, target)
                        if (ok) {
                            if (!entry.expectedHash.isNullOrBlank()) {
                                newHashes[entry.relativePath] = entry.expectedHash
                            }
                        } else {
                            failures.incrementAndGet()
                        }
                    }
                }
            }.awaitAll()
        }

        updatedHashes.putAll(newHashes)
        if (failures.get() == 0) {
            persistMeta(prefs, responseEtag, manifestVersion, updatedHashes)
        } else {
            // 部分失败时不写入新 ETag/version，保证下次启动可自动增量补齐剩余文件。
            prefs.edit().putString(KEY_HASHES_JSON, JSONObject(updatedHashes as Map<*, *>).toString()).apply()
            Log.w(TAG, "Explore asset sync completed with ${failures.get()} missing files")
        }
    }

    private fun downloadAtomically(entry: ManifestEntry, target: File): Boolean {
        val parent = target.parentFile ?: return false
        if (!parent.exists() && !parent.mkdirs()) return false
        val tmp = File(parent, ".${target.name}.${System.nanoTime()}.tmp")
        return try {
            val req = Request.Builder().url(entry.downloadUrl).get().build()
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return false
                val body = resp.body ?: return false
                FileOutputStream(tmp).use { out ->
                    body.byteStream().copyTo(out, bufferSize = 16 * 1024)
                    out.flush()
                }
            }
            if (!tmp.isFile || tmp.length() <= 0L) return false
            if (entry.sizeBytes > 0L && tmp.length() != entry.sizeBytes) return false
            if (!entry.expectedHash.isNullOrBlank()) {
                val digest = computeDigest(tmp, entry.expectedHash)
                if (digest == null || !digest.equals(entry.expectedHash, ignoreCase = true)) {
                    return false
                }
            }
            if (target.exists() && !target.delete()) {
                // Android 同目录 renameTo 一般可覆盖，失败时先尝试删除再重命名
                if (!tmp.renameTo(target)) return false
                return true
            }
            tmp.renameTo(target)
        } catch (_: Throwable) {
            false
        } finally {
            if (tmp.exists()) runCatching { tmp.delete() }
        }
    }

    private fun parseEntries(payload: JSONObject): List<ManifestEntry> {
        val basePrefix = payload.optString("baseUrl").ifBlank { BASE_URL }.trimEnd('/')
        val array: JSONArray = payload.optJSONArray("files")
            ?: payload.optJSONArray("assets")
            ?: payload.optJSONArray("items")
            ?: return emptyList()
        val out = ArrayList<ManifestEntry>(array.length())
        for (i in 0 until array.length()) {
            val rawItem = array.opt(i) ?: continue
            val rawPath: String
            val rawUrl: String?
            val sizeBytes: Long
            val hash: String?
            when (rawItem) {
                is JSONObject -> {
                    rawPath = rawItem.optString("path").ifBlank { rawItem.optString("url") }
                    rawUrl = rawItem.optString("url").takeIf(String::isNotBlank)
                    sizeBytes = rawItem.optLong("size", rawItem.optLong("bytes", -1L))
                    hash = rawItem.optString("sha256")
                        .ifBlank { rawItem.optString("hash") }
                        .ifBlank { rawItem.optString("md5") }
                        .takeIf(String::isNotBlank)
                }
                is String -> {
                    rawPath = rawItem
                    rawUrl = null
                    sizeBytes = -1L
                    hash = null
                }
                else -> continue
            }
            val rel = extractSafeRelativePath(rawPath) ?: continue
            val url = when {
                rawUrl != null && (rawUrl.startsWith("https://") || rawUrl.startsWith("http://")) -> rawUrl
                rawUrl != null && rawUrl.startsWith("/") -> "$basePrefix$rawUrl"
                else -> "$BASE_URL$EXPLORE_PATH_PREFIX$rel"
            }
            out.add(ManifestEntry(relativePath = rel, downloadUrl = url, sizeBytes = sizeBytes, expectedHash = hash))
        }
        return out
    }

    private fun extractSafeRelativePath(input: String): String? {
        val stripped = if (input.startsWith("http://") || input.startsWith("https://")) {
            runCatching { Uri.parse(input).path.orEmpty() }.getOrDefault("")
        } else {
            input.substringBefore('?').substringBefore('#')
        }
        if (stripped.isBlank() || stripped.contains('\u0000') || stripped.contains('\\')) return null
        val rel = when {
            stripped.startsWith(EXPLORE_PATH_PREFIX) -> stripped.removePrefix(EXPLORE_PATH_PREFIX)
            stripped.startsWith("images/explore/") -> stripped.removePrefix("images/explore/")
            !stripped.startsWith("/") -> stripped
            else -> return null
        }.trimStart('/')
        if (rel.isBlank()) return null
        val segments = rel.split('/')
        if (segments.any { it.isBlank() || it == "." || it == ".." }) return null
        return rel
    }

    private fun resolveSafeTarget(root: File, rootPrefix: String, relativePath: String): File? {
        val candidate = File(root, relativePath)
        val canonical = runCatching { candidate.canonicalFile }.getOrNull() ?: return null
        return canonical.takeIf { it.path.startsWith(rootPrefix) }
    }

    private fun computeDigest(file: File, expectedHash: String): String? {
        val algorithm = when (expectedHash.length) {
            32 -> "MD5"
            40 -> "SHA-1"
            64 -> "SHA-256"
            else -> return null
        }
        return runCatching {
            val md = MessageDigest.getInstance(algorithm)
            FileInputStream(file).use { input ->
                val buf = ByteArray(16 * 1024)
                while (true) {
                    val read = input.read(buf)
                    if (read <= 0) break
                    md.update(buf, 0, read)
                }
            }
            val bytes = md.digest()
            val sb = StringBuilder(bytes.size * 2)
            for (b in bytes) {
                val v = b.toInt() and 0xFF
                sb.append("0123456789abcdef"[v ushr 4])
                sb.append("0123456789abcdef"[v and 0x0F])
            }
            sb.toString()
        }.getOrNull()
    }

    private fun loadStoredHashes(raw: String?): Map<String, String> {
        if (raw.isNullOrBlank()) return emptyMap()
        val obj = runCatching { JSONObject(raw) }.getOrNull() ?: return emptyMap()
        val map = HashMap<String, String>(obj.length())
        val keys = obj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val v = obj.optString(k)
            if (k.isNotBlank() && v.isNotBlank()) map[k] = v
        }
        return map
    }

    private fun persistMeta(
        prefs: android.content.SharedPreferences,
        etag: String?,
        version: String?,
        hashes: Map<String, String>,
    ) {
        prefs.edit().apply {
            if (!etag.isNullOrBlank()) putString(KEY_ETAG, etag)
            if (!version.isNullOrBlank()) putString(KEY_VERSION, version)
            putString(KEY_HASHES_JSON, JSONObject(hashes as Map<*, *>).toString())
        }.apply()
    }
}
