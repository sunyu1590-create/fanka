package com.heika.nativeapp.feature.publish

import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import android.content.Context
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.HeikaCategory
import com.heika.nativeapp.data.AiResourceType
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.HeikaApi
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.LivePhotoParseResult
import com.heika.nativeapp.data.MediaUploadManager
import com.heika.nativeapp.data.MediaUploadTimeoutException
import com.heika.nativeapp.data.MotionPhotoParser
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.media.MediaMetadataRetriever
import android.os.Build
import android.os.SystemClock
import android.provider.OpenableColumns
import androidx.exifinterface.media.ExifInterface
import kotlin.math.roundToInt
import java.io.ByteArrayOutputStream
import java.io.InterruptedIOException
import java.net.SocketTimeoutException
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import com.heika.nativeapp.data.jsonObjects
import com.heika.nativeapp.data.stringList
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.IOException
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

enum class PendingMediaKind(val apiKind: String) {
    IMAGE("image"),
    LIVE_PHOTO("live_photo"),
    VIDEO("video"),
}

enum class PendingUploadStatus {
    QUEUED,
    UPLOADING,
    DONE,
    FAILED,
    TIMED_OUT,
}

data class PendingImage(
    val key: String,
    val preview: Any,
    val name: String,
    val path: String? = null,
    val progress: Boolean = false,
    /** 真实上传百分比（0–100）：由 OkHttp 逐字节回调，不依赖计时器。 */
    val progressPercent: Int? = null,
    val error: String? = null,
    val uploadId: String? = null,
    val mime: String? = null,
    val localFilePath: String? = null,
    val uploadedBySession: Boolean = false,
    val kind: PendingMediaKind = PendingMediaKind.IMAGE,
    val motionUrl: String? = null,
    val motionVideoPath: String? = null,
    val motionDurationMs: Int? = null,
    val motionHasAudio: Boolean = false,
    val localMotionFilePath: String? = null,
    val motionMime: String? = null,
    val sizeBytes: Long = 0L,
    val posterUrl: String? = null,
    val uploadStatus: PendingUploadStatus = when {
        path != null -> PendingUploadStatus.DONE
        error != null -> if (error.contains("超时")) PendingUploadStatus.TIMED_OUT else PendingUploadStatus.FAILED
        progress -> PendingUploadStatus.UPLOADING
        else -> PendingUploadStatus.QUEUED
    },
) {
    fun toMediaMetaJson(): JSONObject? {
        val cleanPath = path?.trim()?.takeIf(String::isNotBlank) ?: return null
        return JSONObject()
            .put("path", cleanPath)
            .put("kind", kind.apiKind)
            .apply {
                motionVideoPath?.takeIf(String::isNotBlank)?.let { put("motionVideoPath", it) }
                motionDurationMs?.takeIf { it > 0 }?.let { put("motionDurationMs", it) }
                put("motionHasAudio", motionHasAudio)
            }
    }
}

data class PublishLinkedApp(
    val id: String,
    val slug: String,
    val name: String,
    val tagline: String = "",
    val iconUrl: String? = null,
    val priceCoins: Int = 0,
)

data class PendingVideo(
    val key: String,
    val name: String,
    val mime: String,
    val sizeBytes: Long,
    val path: String? = null,
    val posterUrl: String? = null,
    val uploading: Boolean = false,
    val progressPercent: Int = 0,
    val error: String? = null,
    val localFilePath: String? = null,
    val uploadId: String? = null,
)

data class PublishState(
    val title: String = "", val body: String = "", val topicText: String = "", val topicSuggestions: List<String> = emptyList(), val categories: List<HeikaCategory> = emptyList(),
    val channel: String = "community", val contentType: String = "knowledge_article", val resourceData: Map<String, String> = emptyMap(),
    val usageScenarios: List<String> = emptyList(),
    val aiResourceTypes: List<AiResourceType> = emptyList(),
    val category: String = "", val images: List<PendingImage> = emptyList(), val mediaPaths: List<String> = emptyList(),
    val attachments: List<AttachmentDraft> = emptyList(), val attachmentBusy: Boolean = false,
    val attachmentProgress: Int? = null, val attachmentRetryAvailable: Boolean = false,
    val attachmentQuota: Int? = null, val attachmentQuotaUnlimited: Boolean = false,
    val attachmentQuotaLoading: Boolean = false, val attachmentQuotaFailed: Boolean = false,
    val attachmentError: String? = null,
    val pendingDeletePaths: List<String> = emptyList(),
    // 修订已发布作品时暂存的远端媒体删除列表：取消编辑不触达服务端，仅提交成功后清理。
    val stagedRemoteDeletes: Set<String> = emptySet(),
    val draftId: Int? = null, val draftCloudId: String? = null, val accountId: String? = null, val revisionMode: Boolean = false,
    // 创作与发布系统 2.0：显式的编辑模式，禁止用「是否存在标题/草稿」等隐式条件推断。
    val editorMode: String = "CREATE",
    val serverStatus: String = "draft",
    val loading: Boolean = true, val saving: Boolean = false, val publishing: Boolean = false,
    val routeReason: String = "", val routeChecking: Boolean = false, val routeKey: String = "", val routeSource: String = "",
    val error: String? = null, val notice: String? = null, val showLeaveDialog: Boolean = false,
    val submissionKey: String? = null, val submissionFingerprint: String? = null,
    val submissionStarted: Boolean = false, val outcome: PublishOutcome? = null,
    // 发布页唯一新增的轻量选项：是否加入自己的某个合集（非必填）。
    val seriesId: String = "",
    val seriesOptions: List<Pair<String, String>> = emptyList(),
    /** 求助帖开关（仅社区频道）：2 条有效评论即成功，成功 24h 删除，否则 72h 删除。 */
    val helpPost: Boolean = false,
    // 互动投票（仅社区频道）：问题 + 2~4 个选项。
    val pollQuestion: String = "",
    val pollOptions: List<String> = listOf("", ""),
    // 关联黑卡应用（最多 5 款）。
    val linkedApps: List<PublishLinkedApp> = emptyList(),
    // 话题搜索面板候选（服务端搜索结果）。
    val topicChoices: List<String> = emptyList(),
    // 视频 Beta 与视频附件（≤200 MB，上传后服务端压制至 40 MB 内并提取首帧封面）。
    val video: PendingVideo? = null,
    val videoBetaAllowed: Boolean = false,
    val videoBetaChecked: Boolean = false,
    val videoBetaBusy: Boolean = false,
    val videoBetaError: String? = null,
    val aiClassifyHint: String? = null,
    // 文章背景音乐（BGM，源 ≤200 MB / ≤10 分钟，上传严格 ≤15 MB，支持 SHA-256 秒传复用与服务端一次性版权声明）
    val bgmPath: String? = null,
    val bgmTitle: String? = null,
    val bgmDurationSec: Int? = null,
    val bgmBusy: Boolean = false,
    val bgmProgress: Int = 0,
    val bgmError: String? = null,
    val bgmConsentAccepted: Boolean = false,
    val bgmConsentAcceptedAt: String? = null,
    val bgmConsentChecked: Boolean = false,
    val bgmConsentReadOnlyOpen: Boolean = false,
    val showBgmReminder: Boolean = false,
    val skipBgmReminderForCurrentSubmit: Boolean = false,
)

data class PublishOutcome(
    val status: String,
    val message: String,
    val post: JSONObject? = null,
    val checking: Boolean = false,
)

/** 已上传到服务端的附件：name 只用于展示，path 是唯一凭据。 */
data class AttachmentDraft(val path: String, val name: String, val size: Long, val mime: String) {
    fun toJson(): JSONObject = JSONObject().put("path", path).put("name", name).put("size", size).put("mime", mime)
}
private data class RetryAttachment(val name: String, val mime: String, val bytes: ByteArray, val uploadId: String)

private fun attachmentsOf(json: JSONObject?): List<AttachmentDraft> {
    val array = json?.optJSONArray("attachments") ?: return emptyList()
    return buildList {
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            val path = item.optString("path")
            if (path.isBlank()) continue
            add(AttachmentDraft(path, item.optString("name").ifBlank { "附件" }, item.optLong("size"), item.optString("mime")))
        }
    }
}

private val AI_ARRAY_FIELDS = setOf("platforms", "environments", "use_cases", "variables")

private fun stringFields(json: JSONObject): Map<String, String> = buildMap {
    val keys = json.keys()
    while (keys.hasNext()) {
        val key = keys.next()
        val value = json.opt(key)
        val text = if (value is JSONArray) buildList { for (i in 0 until value.length()) add(value.optString(i)) }.joinToString("\n") else value?.takeUnless { it == JSONObject.NULL }?.toString().orEmpty()
        if (text.isNotBlank()) put(key, text)
    }
}

@HiltViewModel
class PublishViewModel @Inject constructor(
    private val repository: HeikaRepository,
    private val appsRepository: AppsRepository,
    private val uploads: MediaUploadManager,
    private val auth: AuthRepository,
    private val api: HeikaApi,
    @ApplicationContext private val context: Context,
) : ViewModel() {
    private val retryAttachments = mutableListOf<RetryAttachment>()
    private val mutableState = MutableStateFlow(PublishState())
    val state = mutableState.asStateFlow()
    private var saveJob: Job? = null
    private var snapshotJob: Job? = null
    private var draftLoaded = false
    private val saveMutex = Mutex()
    private val publishMutex = Mutex()
    private val uploadJobs = ConcurrentHashMap<String, Job>()
    // 严格 1 路 FIFO 顺序上传：弱网下不抢占上行带宽，单项超时/失败自动跳过继续下一项。
    private val uploadSlots = Semaphore(1)
    private var needsServerSync = false

    init {
        viewModelScope.launch(HeikaCoroutineGuard) {
            auth.session.collect { session ->
                val owner = mutableState.value.accountId
                if (owner != null && owner != session?.userId) {
                    uploads.cancelAll()
                    uploadJobs.clear()
                    mutableState.value = PublishState(
                        accountId = session?.userId,
                        loading = false,
                        error = HeikaLocale.t("账号已切换，请返回后重新打开发布页"),
                    )
                }
            }
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            val session = runCatching { auth.current() }.getOrNull()
            if (session == null) {
                mutableState.update { it.copy(loading = false, error = HeikaLocale.t("登录后可以发布内容")) }
                return@launch
            }
            mutableState.update { it.copy(accountId = session.userId) }
            mutableState.update { it.copy(loading = false) }
            refreshAudioConsent()
        }
    }

    suspend fun configureChannel(channel: String) {
        val target = if (channel == "ai") "ai" else "community"
        if (mutableState.value.channel == target && mutableState.value.categories.isNotEmpty()) return
        mutableState.update { it.copy(channel = target, loading = true, category = "", error = null) }
        val categories = runCatching { repository.loadCategories(target, "category") }.getOrDefault(emptyList())
        val aiTypes = if (target == "ai") runCatching { repository.loadAiResourceTypes() }.getOrDefault(emptyList()) else emptyList()
        mutableState.update { current -> current.copy(
            channel = target,
            categories = categories,
            aiResourceTypes = aiTypes,
            category = current.category.takeIf { value -> categories.any { it.name == value } } ?: categories.firstOrNull()?.name.orEmpty(),
            loading = false,
            error = if (categories.isEmpty()) HeikaLocale.t("$target 分类暂不可用，请重试") else current.error,
        ) }
        if (target == "community") loadSeriesOptions()
    }

    /** 社区频道的轻量「加入合集」候选：只列自己的合集，不额外要求填写任何字段。 */
    fun loadSeriesOptions() = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.channel == "ai") return@launch
        val items = runCatching { repository.creatorCollections() }.getOrDefault(emptyList())
        mutableState.update { current ->
            current.copy(
                seriesOptions = items.map { it.id to it.title },
                seriesId = current.seriesId.takeIf { id -> items.any { it.id == id } } ?: "",
            )
        }
    }

    fun editSeries(seriesId: String) {
        needsServerSync = true
        mutableState.update { it.copy(seriesId = seriesId, error = null) }
        scheduleSave()
    }

    fun setHelpPost(enabled: Boolean) {
        needsServerSync = true
        mutableState.update { it.copy(helpPost = enabled, error = null) }
        scheduleSave(); scheduleSnapshot()
    }

    /** 话题选择面板：按关键词搜索已有话题，也用于展示默认列表。 */
    fun searchTopicChoices(query: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val topics = runCatching {
            val array = repository.searchTopics(query = query.trim().takeIf(String::isNotBlank))
            buildList { for (index in 0 until array.length()) array.optJSONObject(index)?.optString("name")?.takeIf(String::isNotBlank)?.let { add(it) } }
        }.getOrDefault(emptyList())
        mutableState.update { it.copy(topicChoices = topics.distinct().take(30)) }
    }

    fun editPoll(question: String = mutableState.value.pollQuestion, options: List<String> = mutableState.value.pollOptions) {
        val safeOptions = options.take(4).map { it.take(80) }.let { if (it.size >= 2) it else it + List(2 - it.size) { "" } }
        mutableState.update { it.copy(pollQuestion = question.take(180), pollOptions = safeOptions, error = null) }
        needsServerSync = true
        scheduleSave(); scheduleSnapshot()
    }

    fun clearPoll() {
        mutableState.update { it.copy(pollQuestion = "", pollOptions = listOf("", ""), error = null) }
        needsServerSync = true
        scheduleSave(); scheduleSnapshot()
    }

    private var videoUploadJob: Job? = null

    fun checkVideoBeta() = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableState.value.videoBetaChecked) return@launch
        runCatching { repository.videoBetaStatus() }
            .onSuccess { res ->
                mutableState.update {
                    it.copy(videoBetaAllowed = res.optBoolean("allowed", false), videoBetaChecked = true, videoBetaError = null)
                }
            }
            .onFailure {
                mutableState.update { it.copy(videoBetaChecked = true) }
            }
    }

    fun redeemVideoBeta(code: String, onSuccess: () -> Unit = {}) {
        val clean = code.trim().uppercase()
        if (clean.length < 4 || mutableState.value.videoBetaBusy) return
        mutableState.update { it.copy(videoBetaBusy = true, videoBetaError = null) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.redeemVideoBetaCode(clean) }
                .onSuccess {
                    mutableState.update {
                        it.copy(videoBetaAllowed = true, videoBetaChecked = true, videoBetaBusy = false, videoBetaError = null)
                    }
                    HeikaNoticeBus.show(HeikaLocale.t("已解锁视频发布 Beta 权限"), HeikaNoticeKind.SUCCESS)
                    onSuccess()
                }
                .onFailure { err ->
                    val msg = err.message ?: HeikaLocale.t("邀请码无效或已失效")
                    mutableState.update { it.copy(videoBetaBusy = false, videoBetaError = msg) }
                    HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
                }
        }
    }

    fun addVideo(uri: android.net.Uri, baseUrl: String) {
        if (mutableState.value.images.size >= MAX_MEDIA_ITEMS) {
            val msg = "一篇内容最多添加 $MAX_MEDIA_ITEMS 项媒体（图片 / 实况 / 视频混排）"
            mutableState.update { it.copy(error = msg) }
            HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
            return
        }
        val uploadId = UUID.randomUUID().toString()
        val key = "vid-$uploadId"
        val pendingItem = PendingImage(
            key = key,
            preview = "",
            name = "视频文件",
            progress = false,
            progressPercent = 0,
            uploadId = uploadId,
            mime = "video/mp4",
            kind = PendingMediaKind.VIDEO,
            uploadStatus = PendingUploadStatus.QUEUED,
        )
        mutableState.update {
            it.copy(
                images = it.images + pendingItem,
                mediaPaths = it.images.mapNotNull(PendingImage::path),
                video = null,
                error = null,
            )
        }
        needsServerSync = true
        viewModelScope.launch(HeikaCoroutineGuard) {
            val accountId = mutableState.value.accountId ?: runCatching { auth.current()?.userId }.getOrNull()
            if (accountId == null) {
                mutableState.update { cur -> cur.copy(images = cur.images.filterNot { it.key == key }, error = HeikaLocale.t("登录状态已失效，请重新登录")) }
                return@launch
            }
            val copyResult = withContext(Dispatchers.IO) {
                runCatching {
                    val resolver = context.contentResolver
                    val mime = resolver.getType(uri)?.takeIf { it.equals("video/webm", ignoreCase = true) } ?: "video/mp4"
                    val ext = if (mime.equals("video/webm", ignoreCase = true)) "webm" else "mp4"
                    var displayName = "video.$ext"
                    resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                        if (c.moveToFirst()) {
                            val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                            if (idx >= 0) c.getString(idx)?.takeIf(String::isNotBlank)?.let { displayName = it }
                        }
                    }
                    val dir = File(accountDraftDirectory(accountId), "videos").apply { mkdirs() }
                    val dest = File(dir, "$uploadId.$ext")
                    val maxBytes = 200L * 1024L * 1024L
                    var total = 0L
                    resolver.openInputStream(uri)?.use { input ->
                        dest.outputStream().use { out ->
                            val buf = ByteArray(64 * 1024)
                            while (true) {
                                val read = input.read(buf)
                                if (read <= 0) break
                                total += read
                                if (total > maxBytes) {
                                    dest.delete()
                                    error(HeikaLocale.t("视频不能超过 200 MB"))
                                }
                                out.write(buf, 0, read)
                            }
                        }
                    } ?: error(HeikaLocale.t("无法读取所选视频"))
                    if (total <= 0L) {
                        dest.delete()
                        error(HeikaLocale.t("视频文件为空"))
                    }
                    Triple(displayName, mime, dest)
                }
            }
            val (fileName, mime, localFile) = copyResult.getOrElse { err ->
                val msg = err.message ?: HeikaLocale.t("无法读取所选视频")
                mutableState.update { cur -> cur.copy(images = cur.images.filterNot { it.key == key }, error = msg) }
                HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
                return@launch
            }
            mutableState.update { cur ->
                cur.copy(
                    accountId = accountId,
                    images = cur.images.map {
                        if (it.key == key) it.copy(
                            name = fileName,
                            mime = mime,
                            sizeBytes = localFile.length(),
                            localFilePath = localFile.absolutePath,
                            progressPercent = 4,
                        ) else it
                    },
                )
            }
            persistLocalSnapshot()
            enqueueVideoItemUpload(key, baseUrl)
        }
    }

    fun retryVideoUpload(baseUrl: String) {
        val target = mutableState.value.images.firstOrNull { it.kind == PendingMediaKind.VIDEO && it.error != null } ?: return
        enqueueVideoItemUpload(target.key, baseUrl)
    }

    private fun enqueueVideoItemUpload(key: String, baseUrl: String) {
        val item = mutableState.value.images.firstOrNull { it.key == key } ?: return
        val localPath = item.localFilePath ?: return
        val localFile = File(localPath)
        if (!localFile.exists()) {
            HeikaNoticeBus.show(HeikaLocale.t("本地视频副本已清理，请重新选择"), HeikaNoticeKind.ERROR)
            return
        }
        val uploadId = item.uploadId ?: UUID.randomUUID().toString()
        mutableState.update { cur ->
            cur.copy(images = cur.images.map {
                if (it.key == key) it.copy(
                    progress = false,
                    progressPercent = 0,
                    error = null,
                    uploadStatus = PendingUploadStatus.QUEUED,
                ) else it
            })
        }
        uploads.enqueue(
            key = key,
            maxAttempts = 1,
            onFinalFailure = { err ->
                val timedOut = isTimeoutError(err)
                val msg = if (timedOut) HeikaLocale.t("视频上传超时，已跳过") else (err.message ?: HeikaLocale.t("视频上传失败，点击重试"))
                mutableState.update { cur ->
                    cur.copy(images = cur.images.map {
                        if (it.key == key) it.copy(
                            progress = false,
                            progressPercent = null,
                            error = msg,
                            uploadStatus = if (timedOut) PendingUploadStatus.TIMED_OUT else PendingUploadStatus.FAILED,
                        ) else it
                    })
                }
                HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
            },
        ) {
            uploadPendingVideo(key, baseUrl, uploadId, item.name, item.mime ?: "video/mp4", localFile)
        }
    }

    private suspend fun uploadPendingVideo(
        key: String,
        baseUrl: String,
        uploadId: String,
        fileName: String,
        mime: String,
        localFile: File,
    ) {
        try {
            ensureSameAccount(mutableState.value.accountId)
            val data = uploadSlots.withPermit {
                mutableState.update { cur ->
                    cur.copy(images = cur.images.map {
                        if (it.key == key) it.copy(
                            progress = true,
                            progressPercent = 0,
                            error = null,
                            uploadStatus = PendingUploadStatus.UPLOADING,
                        ) else it
                    })
                }
                repository.uploadVideo(uploadId, fileName, mime, localFile) { pct ->
                    mutableState.update { cur ->
                        cur.copy(images = cur.images.map { if (it.key == key && it.progress) it.copy(progressPercent = pct.coerceIn(0, 100)) else it })
                    }
                }
            }
            val path = data.optString("path").takeIf(String::isNotBlank) ?: throw IOException("服务端未返回视频路径")
            val rawPoster = data.optString("poster_url").takeIf { it.isNotBlank() && it != "null" }
            val posterAbs = rawPoster?.let { u -> if (u.startsWith("http")) u else "${baseUrl.trimEnd('/')}$u" }
            val compressedBytes = data.optLong("byte_size", localFile.length())
            mutableState.update { cur ->
                val nextImages = cur.images.map {
                    if (it.key == key) it.copy(
                        path = path,
                        posterUrl = posterAbs,
                        preview = posterAbs ?: it.preview,
                        sizeBytes = compressedBytes,
                        progress = false,
                        progressPercent = 100,
                        error = null,
                        uploadedBySession = true,
                        uploadStatus = PendingUploadStatus.DONE,
                    ) else it
                }
                cur.copy(images = nextImages, mediaPaths = nextImages.mapNotNull(PendingImage::path), error = null)
            }
            needsServerSync = true
            persistLocalSnapshot()
            HeikaNoticeBus.show(HeikaLocale.t("视频上传完成"), HeikaNoticeKind.SUCCESS)
            runAutoClassifyForVideo(fileName)
        } catch (error: Exception) {
            if (error is CancellationException) throw error
            val timedOut = isTimeoutError(error)
            val msg = if (timedOut) HeikaLocale.t("视频上传超时，已跳过") else (error.message ?: HeikaLocale.t("视频上传失败"))
            mutableState.update { cur ->
                cur.copy(images = cur.images.map {
                    if (it.key == key) it.copy(
                        progress = false,
                        progressPercent = null,
                        error = msg,
                        uploadStatus = if (timedOut) PendingUploadStatus.TIMED_OUT else PendingUploadStatus.FAILED,
                    ) else it
                })
            }
            persistLocalSnapshot()
        }
    }

    private fun runAutoClassifyForVideo(fileName: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutableState.value
        val cats = current.categories.map { it.name }
        runCatching {
            repository.autoClassifyPost(current.title, current.body, fileName, cats)
        }.onSuccess { res ->
            val suggested = res.optString("category").takeIf { it.isNotBlank() && it != "null" }
            if (suggested != null && cats.contains(suggested)) {
                val topicsArr = res.optJSONArray("topics")
                val suggestedTopics = buildList {
                    if (topicsArr != null) for (i in 0 until topicsArr.length()) {
                        topicsArr.optString(i).takeIf(String::isNotBlank)?.let(::add)
                    }
                }
                mutableState.update { cur ->
                    val nextTopicText = if (cur.topicText.isBlank() && suggestedTopics.isNotEmpty()) {
                        suggestedTopics.joinToString(" ")
                    } else cur.topicText
                    cur.copy(
                        category = suggested,
                        topicText = nextTopicText,
                        aiClassifyHint = "AI 已建议分类：$suggested",
                    )
                }
            }
        }
    }

    private fun isVideoPath(path: String): Boolean {
        val clean = path.substringBefore('?').substringBefore('#').lowercase()
        val ext = clean.substringAfterLast('.', "")
        return ext in VIDEO_EXTENSIONS
    }

    private fun inferVideoMime(path: String): String {
        val clean = path.substringBefore('?').substringBefore('#').lowercase()
        return when (clean.substringAfterLast('.', "")) {
            "webm" -> "video/webm"
            "mov" -> "video/quicktime"
            "m4v" -> "video/x-m4v"
            "m3u8" -> "application/x-mpegURL"
            else -> "video/mp4"
        }
    }

    fun removeVideo() {
        videoUploadJob?.cancel()
        videoUploadJob = null
        val current = mutableState.value
        val v = current.video
        if (v != null) {
            uploads.cancel(v.key)
            if (v.localFilePath != null) runCatching { java.io.File(v.localFilePath).delete() }
        }
        val remoteVideoPath = v?.path?.takeIf { it.isNotBlank() && v.uploadId == null }
        val stageForDelete = current.revisionMode && remoteVideoPath != null
        mutableState.update {
            it.copy(
                video = null,
                aiClassifyHint = null,
                stagedRemoteDeletes = if (stageForDelete) it.stagedRemoteDeletes + remoteVideoPath!! else it.stagedRemoteDeletes,
            )
        }
        if (stageForDelete) {
            needsServerSync = true
            scheduleSnapshot()
        }
    }

    fun setLinkedApps(apps: List<PublishLinkedApp>) {
        val unique = apps.distinctBy { it.id }.take(5)
        mutableState.update { it.copy(linkedApps = unique, error = null) }
        needsServerSync = true
        scheduleSave(); scheduleSnapshot()
    }

    suspend fun searchLinkedApps(query: String): List<PublishLinkedApp> = runCatching {
        appsRepository.list(view = "discover", query = query.trim()).items.take(8).map { app ->
            PublishLinkedApp(
                id = app.id,
                slug = app.slug,
                name = app.name,
                tagline = app.tagline,
                iconUrl = app.iconUrl,
                priceCoins = app.priceCoins,
            )
        }
    }.getOrDefault(emptyList())

    /** 热门话题：只做候选提示，用户也可以直接输入自己的话题。 */
    fun loadTopicSuggestions() = viewModelScope.launch(HeikaCoroutineGuard) {
        val topics = runCatching {
            val array = repository.searchTopics(featured = true)
            buildList { for (index in 0 until array.length()) array.optJSONObject(index)?.optString("name")?.takeIf(String::isNotBlank)?.let { add(it) } }
        }.getOrDefault(emptyList())
        mutableState.update { it.copy(topicSuggestions = topics.take(16)) }
    }

    fun addTopic(raw: String) {
        val name = raw.trim().trimStart('#').take(24)
        if (name.isBlank()) return
        val current = mutableState.value
        val existing = parseTopics(current.topicText)
        if (existing.size >= 5) {
            mutableState.update { it.copy(notice = HeikaLocale.t("最多选择 5 个话题")) }
            return
        }
        if (existing.any { it.equals(name, ignoreCase = true) }) return
        mutableState.update { it.copy(topicText = (existing + name).joinToString(" "), error = null) }
    }

    fun removeTopic(name: String) {
        val remaining = parseTopics(mutableState.value.topicText).filterNot { it == name }
        mutableState.update { it.copy(topicText = remaining.joinToString(" ")) }
    }

    fun currentTopics(): List<String> = parseTopics(mutableState.value.topicText)

    /**
     * 软切换频道：只改去向与分类，不重建 state。
     * 原来 switchChannel 会清空标题正文，AI 判断在作者写作过程中触发时会把草稿弄丢。
     */
    private suspend fun applyRoute(channel: String, category: String, contentType: String) {
        val current = mutableState.value
        val target = if (channel == "ai") "ai" else "community"
        val categories = if (current.channel == target && current.categories.isNotEmpty()) current.categories
            else runCatching { repository.loadCategories(target, "category") }.getOrDefault(emptyList())
        val aiTypes = if (target == "ai" && current.aiResourceTypes.isEmpty()) runCatching { repository.loadAiResourceTypes() }.getOrDefault(emptyList()) else current.aiResourceTypes
        mutableState.update {
            it.copy(
                channel = target,
                categories = categories,
                aiResourceTypes = aiTypes,
                category = category.takeIf { name -> categories.any { item -> item.name == name } } ?: categories.firstOrNull()?.name ?: it.category,
                contentType = if (target == "ai") contentType else "knowledge_article",
            )
        }
    }

    /**
     * 发布分类与内容类型判断。只在用户点击发布后调用一次，编辑阶段不请求模型。
     * 返回是否得到可用结果；失败时保留规则兜底，不阻断发布。
     */
    private suspend fun resolveRoute(current: PublishState, force: Boolean = false): Boolean {
        val key = current.title.trim() + "\u0000" + current.body.trim()
        if (!force && current.routeKey == key && current.routeReason.isNotBlank()) return true
        mutableState.update { it.copy(routeChecking = true) }
        return try {
            val community = runCatching { repository.loadCategories("community", "category") }.getOrDefault(emptyList()).map { it.name }
            val ai = runCatching { repository.loadCategories("ai", "category") }.getOrDefault(emptyList()).map { it.name }
            val route = repository.composerRoute(current.title, current.body, community, ai)
            val channel = route.optString("channel").ifBlank { "community" }
            val contentType = route.optString("contentType").ifBlank { "knowledge_article" }
            val category = route.optString("category")
            val reason = route.optString("reason").take(90)
            val source = route.optString("source")
            applyRoute(channel, category, contentType)
            mutableState.update { it.copy(routeReason = reason, routeChecking = false, routeKey = key, routeSource = source) }
            true
        } catch (error: Exception) {
            mutableState.update { it.copy(routeChecking = false, routeReason = it.routeReason.ifBlank { "暂时无法判断，已按内容主题放入社区精选" }) }
            false
        }
    }

    /** 仅用于「发布失败后重试」等明确场景；编辑过程中不会调用。 */
    fun detectRoute(force: Boolean = false) = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutableState.value
        if (current.revisionMode || current.publishing || current.loading) return@launch
        if (current.title.isBlank() && current.body.isBlank()) return@launch
        resolveRoute(current, force)
    }

    fun switchChannel(channel: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val target = if (channel == "ai") "ai" else "community"
        val current = mutableState.value
        if (current.channel == target || current.publishing || current.images.any(PendingImage::progress)) return@launch
        persistLocalSnapshot()
        saveDraftInternal()
        val accountId = current.accountId
        mutableState.value = PublishState(channel = target, accountId = accountId, loading = true)
        draftLoaded = false
        configureChannel(target)
        // 切换频道属于当前创作的生命周期延续，不是新创作；保持空白状态即可。
    }

    /**
     * 创作与发布系统 2.0：普通发布入口（requestedId == null）永远是空白编辑器。
     * 只有用户主动从草稿箱/作品编辑带入明确 draftId 时，才读取指定草稿。
     * 绝不因为本机存在快照就自动填充——这是「每次进入都恢复上次草稿」的根因。
     */
    fun resumeDraft(requestedId: Int? = null) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (draftLoaded) return@launch
        draftLoaded = true
        val session = runCatching { auth.current() }.getOrNull() ?: run {
            mutableState.update { it.copy(loading = false, error = HeikaLocale.t("登录后可以发布内容")) }
            return@launch
        }
        mutableState.update { it.copy(accountId = session.userId, editorMode = if (requestedId == null) "CREATE" else "DRAFT_EDIT") }

        if (requestedId == null) {
            // 普通新建保持空白；只有曾发出网络提交的快照用于恢复未知结果，避免重复发布。
            val pending = runCatching { repository.localPublishSnapshot(session.userId, mutableState.value.channel) }.getOrNull()
            if (pending != null && (pending.optBoolean("submissionStarted") || pending.optString("outcomeStatus").isNotBlank())) {
                restoreLocalSnapshot(pending)
                if (pending.optBoolean("submissionStarted")) {
                    mutableState.update { it.copy(outcome = PublishOutcome("UNKNOWN", HeikaLocale.t("正在确认服务器是否已收到这次提交。"))) }
                    checkPublishOutcome()
                }
            }
            return@launch
        }
        val local = runCatching { repository.localPublishSnapshot(session.userId, mutableState.value.channel) }.getOrNull()
        val localMatchesRequested = local?.optInt("draftId", -1) == requestedId
        if (local != null && localMatchesRequested) {
            restoreLocalSnapshot(local)
        }

        // New drafts are local-only. Read server data only when opening an
        // explicitly selected legacy draft or an existing published work for edit.
        if (!localMatchesRequested) {
            runCatching { repository.myLibraryState() }.onSuccess { profile ->
                val remote = profile.optJSONArray("own").jsonObjects().firstOrNull {
                    it.optInt("id") == requestedId &&
                        it.optString("channel").ifBlank { "community" } == mutableState.value.channel &&
                        it.optString("status") in setOf("draft", "pending_review", "published")
                }
                if (remote == null) {
                    mutableState.update { it.copy(error = HeikaLocale.t("内容暂不可用")) }
                } else {
                    restoreRemote(remote)
                    persistLocalSnapshot()
                }
            }.onFailure { error ->
                if (local == null) mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("暂时无法读取内容")) }
                else mutableState.update { it.copy(notice = HeikaLocale.t("已恢复本机内容")) }
            }
        }
    }

    private fun restoreRemote(post: JSONObject) {
        val pending = post.optJSONObject("pendingRevision")
        val pendingPayload = pending?.optJSONObject("payload")?.takeIf { pending.optString("status") == "pending" }
        val source = pendingPayload ?: post
        val rawMediaItems = (source.optJSONArray("mediaItems") ?: source.optJSONArray("media_items")
            ?: post.optJSONArray("mediaItems") ?: post.optJSONArray("media_items")).jsonObjects()
        val rawMediaMeta = (source.optJSONArray("mediaMeta") ?: source.optJSONArray("media_meta")
            ?: post.optJSONArray("mediaMeta") ?: post.optJSONArray("media_meta")).jsonObjects()
        val itemByPath = rawMediaItems.mapNotNull { m ->
            val p = m.optString("storagePath").ifBlank { m.optString("path").ifBlank { m.optString("storage_path") } }
            if (p.isBlank()) null else p to m
        }.toMap()
        val metaByPath = rawMediaMeta.mapNotNull { m ->
            val p = m.optString("path").ifBlank { m.optString("storagePath") }
            if (p.isBlank()) null else p to m
        }.toMap()

        val paths = source.stringList("mediaPaths").ifEmpty {
            rawMediaItems.mapNotNull { m ->
                m.optString("storagePath").ifBlank { m.optString("path").ifBlank { m.optString("storage_path") } }.takeIf(String::isNotBlank)
            }
        }
        val previews = source.stringList("thumbnailImages").ifEmpty { source.stringList("images") }
        val originalRemotePaths = post.stringList("mediaPaths")
        val revisionMode = post.optString("status") == "published"
        val isVideoPostType = source.optString("postType").equals("video", ignoreCase = true) ||
            post.optString("postType").equals("video", ignoreCase = true)

        val restoredQueue = paths.mapIndexed { origIndex, path ->
            val mItem = itemByPath[path]
            val mMeta = metaByPath[path]
            val kindStr = (mItem?.optString("kind")?.takeIf(String::isNotBlank)
                ?: mMeta?.optString("kind")?.takeIf(String::isNotBlank)
                ?: if (isVideoPath(path)) "video" else "image").lowercase()
            val kind = when (kindStr) {
                "live_photo" -> PendingMediaKind.LIVE_PHOTO
                "video" -> PendingMediaKind.VIDEO
                else -> PendingMediaKind.IMAGE
            }
            val thumbUrl = mItem?.optString("thumbnailUrl")?.takeIf { it.isNotBlank() && it != "null" }
                ?: mItem?.optString("thumbnail_url")?.takeIf { it.isNotBlank() && it != "null" }
                ?: previews.getOrNull(origIndex)?.takeUnless(::isVideoPath)
                ?: if (kind == PendingMediaKind.VIDEO) {
                    source.optString("posterUrl").takeIf(String::isNotBlank)
                        ?: post.optString("posterUrl").takeIf(String::isNotBlank)
                } else null
            val itemUrl = mItem?.optString("url")?.takeIf { it.isNotBlank() && it != "null" }
            val motionVideoPath = mItem?.optString("motionVideoPath")?.takeIf { it.isNotBlank() && it != "null" }
                ?: mItem?.optString("motion_video_path")?.takeIf { it.isNotBlank() && it != "null" }
                ?: mMeta?.optString("motionVideoPath")?.takeIf { it.isNotBlank() && it != "null" }
                ?: mMeta?.optString("motion_video_path")?.takeIf { it.isNotBlank() && it != "null" }
            val motionUrl = mItem?.optString("motionUrl")?.takeIf { it.isNotBlank() && it != "null" }
                ?: mItem?.optString("motion_url")?.takeIf { it.isNotBlank() && it != "null" }
            val motionDurationMs = (mItem?.optInt("motionDurationMs", 0)?.takeIf { it > 0 }
                ?: mItem?.optInt("motion_duration_ms", 0)?.takeIf { it > 0 }
                ?: mMeta?.optInt("motionDurationMs", 0)?.takeIf { it > 0 }
                ?: mMeta?.optInt("motion_duration_ms", 0)?.takeIf { it > 0 })
            val motionHasAudio = mItem?.optBoolean("motionHasAudio", mItem.optBoolean("motion_has_audio", false))
                ?: mMeta?.optBoolean("motionHasAudio", mMeta.optBoolean("motion_has_audio", false))
                ?: false
            PendingImage(
                key = "remote:$path",
                preview = thumbUrl ?: itemUrl ?: path,
                name = path.substringBefore('?').substringAfterLast('/').ifBlank {
                    when (kind) {
                        PendingMediaKind.LIVE_PHOTO -> HeikaLocale.t("实况动图")
                        PendingMediaKind.VIDEO -> HeikaLocale.t("视频")
                        else -> HeikaLocale.t("图片")
                    }
                },
                path = path,
                mime = if (kind == PendingMediaKind.VIDEO) inferVideoMime(path) else null,
                uploadedBySession = revisionMode && path !in originalRemotePaths,
                kind = kind,
                motionUrl = motionUrl,
                motionVideoPath = motionVideoPath,
                motionDurationMs = motionDurationMs,
                motionHasAudio = motionHasAudio,
                posterUrl = if (kind == PendingMediaKind.VIDEO) thumbUrl else null,
            )
        }.toMutableList()

        // Legacy single-video post fallback if not present in mediaPaths
        if (isVideoPostType && restoredQueue.none { it.kind == PendingMediaKind.VIDEO }) {
            val legacyVp = source.optString("videoPath").takeIf(String::isNotBlank)
                ?: post.optString("videoPath").takeIf(String::isNotBlank)
            if (legacyVp != null && restoredQueue.size < MAX_MEDIA_ITEMS) {
                val poster = source.optString("posterUrl").takeIf(String::isNotBlank)
                    ?: post.optString("posterUrl").takeIf(String::isNotBlank)
                restoredQueue.add(
                    PendingImage(
                        key = "remote:$legacyVp",
                        preview = poster ?: legacyVp,
                        name = legacyVp.substringBefore('?').substringAfterLast('/').ifBlank { "视频" },
                        path = legacyVp,
                        mime = inferVideoMime(legacyVp),
                        kind = PendingMediaKind.VIDEO,
                        posterUrl = poster,
                    ),
                )
            }
        }
        val finalQueue = restoredQueue.take(MAX_MEDIA_ITEMS)
        mutableState.update { current ->
            current.copy(
                draftId = post.optInt("id").takeIf { it > 0 },
                draftCloudId = post.optString("cloudId").takeIf(String::isNotBlank),
                revisionMode = revisionMode,
                serverStatus = post.optString("status").ifBlank { "draft" },
                title = source.optString("title"), body = source.optString("body"),
                contentType = source.optString("contentType").ifBlank { current.contentType },
                resourceData = source.optJSONObject("resourceData")?.let(::stringFields).orEmpty().ifEmpty { current.resourceData },
                attachments = attachmentsOf(source.optJSONObject("resourceData")),
                usageScenarios = source.stringList("usageScenarios").ifEmpty { source.stringList("usage_scenarios") },
                category = source.optString("tag").ifBlank { current.category },
                seriesId = (source.optString("seriesId").takeIf(String::isNotBlank) ?: source.optString("series_id").takeIf(String::isNotBlank)).orEmpty(),
                helpPost = post.optString("postKind") == "help" || source.optString("postKind") == "help",
                topicText = source.optJSONArray("topics")?.let { arr -> buildList { for (i in 0 until arr.length()) add(arr.optString(i)) }.joinToString(" ") } ?: "",
                pollQuestion = source.optJSONObject("poll")?.optString("question").orEmpty(),
                pollOptions = source.optJSONObject("poll")?.optJSONArray("options")?.let { arr -> buildList { for (i in 0 until arr.length()) add(arr.optString(i)) } }.orEmpty().let { if (it.size >= 2) it else listOf("", "") },
                mediaPaths = finalQueue.mapNotNull(PendingImage::path),
                images = finalQueue,
                video = null,
                stagedRemoteDeletes = emptySet(),
                showBgmReminder = false,
                skipBgmReminderForCurrentSubmit = false,
                notice = if (revisionMode) HeikaLocale.t("正在编辑已发布作品；提交后将按网站规则送审") else HeikaLocale.t("旧草稿已导入此设备"),
                error = null,
            )
        }
        needsServerSync = false
    }

    private suspend fun restoreLocalSnapshot(snapshot: JSONObject) {
        val filesRoot = withContext(Dispatchers.IO) { accountDraftDirectory(mutableState.value.accountId.orEmpty()).canonicalPath }
        val images = withContext(Dispatchers.IO) {
            snapshot.optJSONArray("images").jsonObjects().mapNotNull { item ->
                val filePath = item.optString("localFilePath").takeIf(String::isNotBlank)
                val localFilePath = filePath?.let { path ->
                    runCatching { File(path).canonicalFile.takeIf { it.path.startsWith("$filesRoot/") }?.path }.getOrNull()
                }
                val motionPathRaw = item.optString("localMotionFilePath").takeIf(String::isNotBlank)
                val localMotionFilePath = motionPathRaw?.let { path ->
                    runCatching { File(path).canonicalFile.takeIf { it.path.startsWith("$filesRoot/") }?.path }.getOrNull()
                }
                val localFile = localFilePath?.let(::File)?.takeIf(File::isFile)
                val path = item.optString("path").takeIf(String::isNotBlank)
                val posterUrl = item.optString("posterUrl").takeIf(String::isNotBlank)
                val preview = posterUrl
                    ?: localFile?.let { Uri.fromFile(it) }
                    ?: path
                    ?: item.optString("preview").takeIf(String::isNotBlank)
                    ?: item.optString("name").ifBlank { "图片" }
                val kind = when (item.optString("kind").lowercase()) {
                    "live_photo" -> PendingMediaKind.LIVE_PHOTO
                    "video" -> PendingMediaKind.VIDEO
                    else -> PendingMediaKind.IMAGE
                }
                val restoredError = when {
                    path != null -> null
                    localFile == null && localFilePath != null -> HeikaLocale.t("本机媒体副本已丢失，请移除后重新选择")
                    localFile != null -> item.optString("error").takeIf(String::isNotBlank)
                        ?: HeikaLocale.t("上次未完成上传，点按重试")
                    else -> item.optString("error").takeIf(String::isNotBlank)
                }
                val rawStatus = item.optString("uploadStatus").takeIf(String::isNotBlank)
                val restoredStatus = when {
                    path != null -> PendingUploadStatus.DONE
                    restoredError?.contains("超时") == true || rawStatus == PendingUploadStatus.TIMED_OUT.name -> PendingUploadStatus.TIMED_OUT
                    else -> PendingUploadStatus.FAILED
                }
                if (localFilePath == null && path == null && item.optString("preview").isBlank()) null else PendingImage(
                    key = item.optString("key").ifBlank { UUID.randomUUID().toString() },
                    preview = preview,
                    name = item.optString("name").ifBlank { path?.substringAfterLast('/') ?: "图片" },
                    path = path,
                    uploadId = item.optString("uploadId").takeIf(String::isNotBlank),
                    mime = item.optString("mime").takeIf(String::isNotBlank),
                    localFilePath = localFile?.absolutePath,
                    uploadedBySession = item.optBoolean("uploadedBySession"),
                    kind = kind,
                    motionUrl = item.optString("motionUrl").takeIf(String::isNotBlank),
                    motionVideoPath = item.optString("motionVideoPath").takeIf(String::isNotBlank),
                    motionDurationMs = item.optInt("motionDurationMs", 0).takeIf { it > 0 },
                    motionHasAudio = item.optBoolean("motionHasAudio", false),
                    localMotionFilePath = localMotionFilePath?.let(::File)?.takeIf(File::isFile)?.absolutePath,
                    motionMime = item.optString("motionMime").takeIf(String::isNotBlank),
                    sizeBytes = item.optLong("sizeBytes", 0L),
                    posterUrl = posterUrl,
                    error = restoredError,
                    uploadStatus = restoredStatus,
                )
            }
        }.toMutableList()
        // Migrate any legacy single-video field into the unified 9-slot queue.
        snapshot.optJSONObject("video")?.let { vj ->
            val vPath = vj.optString("path").takeIf(String::isNotBlank)
            if (vPath != null && images.size < MAX_MEDIA_ITEMS && images.none { it.path == vPath }) {
                val poster = vj.optString("posterUrl").takeIf(String::isNotBlank)
                images.add(
                    PendingImage(
                        key = vj.optString("key").ifBlank { "remote:$vPath" },
                        preview = poster ?: vPath,
                        name = vj.optString("name").ifBlank { vPath.substringBefore('?').substringAfterLast('/') },
                        path = vPath,
                        mime = vj.optString("mime").ifBlank { inferVideoMime(vPath) },
                        sizeBytes = vj.optLong("sizeBytes", 0L),
                        posterUrl = poster,
                        uploadId = vj.optString("uploadId").takeIf(String::isNotBlank),
                        kind = PendingMediaKind.VIDEO,
                    ),
                )
            }
        }
        val finalImages = images.take(MAX_MEDIA_ITEMS)
        mutableState.update { current -> current.copy(
            draftId = snapshot.optInt("draftId", -1).takeIf { it > 0 },
            draftCloudId = snapshot.optString("draftCloudId").takeIf(String::isNotBlank),
            revisionMode = snapshot.optBoolean("revisionMode"),
            serverStatus = snapshot.optString("serverStatus").ifBlank { "draft" },
            title = snapshot.optString("title"), body = snapshot.optString("body"), topicText = snapshot.optString("topicText"),
            contentType = snapshot.optString("contentType").ifBlank { current.contentType },
            resourceData = snapshot.optJSONObject("resourceData")?.let(::stringFields).orEmpty(),
            attachments = attachmentsOf(snapshot),
            usageScenarios = snapshot.stringList("usageScenarios").filter { it in AiResourceRules.usageScenarios.map { option -> option.first } },
            category = snapshot.optString("category").ifBlank { current.category },
            seriesId = snapshot.optString("seriesId"),
            helpPost = snapshot.optBoolean("helpPost"),
            pollQuestion = snapshot.optString("pollQuestion"),
            pollOptions = snapshot.optJSONArray("pollOptions")?.let { array -> buildList { for (i in 0 until array.length()) add(array.optString(i)) } }.orEmpty().let { if (it.size >= 2) it else listOf("", "") },
            linkedApps = snapshot.optJSONArray("linkedApps")?.let { array ->
                buildList {
                    for (i in 0 until array.length()) {
                        val item = array.optJSONObject(i) ?: continue
                        val id = item.optString("id").takeIf(String::isNotBlank) ?: continue
                        add(PublishLinkedApp(id, item.optString("slug"), item.optString("name").ifBlank { "应用" }, item.optString("tagline"), item.optString("iconUrl").takeIf(String::isNotBlank), item.optInt("priceCoins")))
                    }
                }
            }.orEmpty(),
            submissionKey = snapshot.optString("submissionKey").takeIf(String::isNotBlank),
            submissionFingerprint = snapshot.optString("submissionFingerprint").takeIf(String::isNotBlank),
            submissionStarted = snapshot.optBoolean("submissionStarted"),
            outcome = snapshot.optString("outcomeStatus").takeIf(String::isNotBlank)?.let { status ->
                PublishOutcome(status, snapshot.optString("outcomeMessage"))
            },
            images = finalImages, mediaPaths = finalImages.mapNotNull(PendingImage::path),
            video = null,
            pendingDeletePaths = snapshot.optJSONArray("pendingDeletePaths")?.let { array -> buildList { for (i in 0 until array.length()) add(array.optString(i)) } }.orEmpty(),
            stagedRemoteDeletes = snapshot.optJSONArray("stagedRemoteDeletes")?.let { array -> buildSet { for (i in 0 until array.length()) array.optString(i).takeIf(String::isNotBlank)?.let(::add) } }.orEmpty(),
            showBgmReminder = false,
            skipBgmReminderForCurrentSubmit = false,
            notice = HeikaLocale.t("已恢复本机草稿"), error = null,
        ) }
        needsServerSync = snapshot.optBoolean("needsServerSync", true)
    }

    fun edit(title: String = mutableState.value.title, body: String = mutableState.value.body, topicText: String = mutableState.value.topicText, category: String = mutableState.value.category) {
        needsServerSync = true
        mutableState.update { it.copy(title = title.take(80), body = body.take(5000), topicText = topicText.take(200), category = category, error = null) }
        scheduleSave()
        scheduleSnapshot()
    }

    fun setAiContentType(contentType: String) {
        if (contentType !in AiResourceRules.contentTypes) return
        mutableState.update { it.copy(contentType = contentType, error = null) }
        needsServerSync = true
        scheduleSave(); scheduleSnapshot()
    }

    fun reportError(message: String) = mutableState.update { it.copy(error = message) }

    private fun scheduleSave() {
        val current = mutableState.value
        if (current.title.isBlank() && current.body.isBlank() && current.images.isEmpty() && current.attachments.isEmpty()) return
        saveJob?.cancel()
        saveJob = viewModelScope.launch(HeikaCoroutineGuard) {
            delay(900)
            saveDraftInternal()
        }
    }

    private fun scheduleSnapshot() {
        snapshotJob?.cancel()
        snapshotJob = viewModelScope.launch(HeikaCoroutineGuard) {
            delay(120)
            persistLocalSnapshot()
        }
    }

    private suspend fun persistLocalSnapshot(): Boolean {
        val current = mutableState.value
        val accountId = current.accountId ?: return false
        val images = JSONArray().apply {
            current.images.forEach { image -> put(JSONObject()
                .put("key", image.key).put("name", image.name).put("path", image.path)
                .put("preview", if (image.preview is Uri && image.preview.scheme != "file") "" else image.preview.toString())
                .put("uploadId", image.uploadId).put("mime", image.mime)
                .put("localFilePath", image.localFilePath).put("uploadedBySession", image.uploadedBySession)
                .put("kind", image.kind.apiKind)
                .put("motionUrl", image.motionUrl)
                .put("motionVideoPath", image.motionVideoPath)
                .put("motionDurationMs", image.motionDurationMs)
                .put("motionHasAudio", image.motionHasAudio)
                .put("localMotionFilePath", image.localMotionFilePath)
                .put("motionMime", image.motionMime)
                .put("sizeBytes", image.sizeBytes)
                .put("posterUrl", image.posterUrl)
                .put("uploadStatus", image.uploadStatus.name)
                .put("error", image.error))
            }
        }
        val snapshot = JSONObject()
            .put("draftId", current.draftId).put("draftCloudId", current.draftCloudId)
            .put("revisionMode", current.revisionMode).put("serverStatus", current.serverStatus).put("title", current.title).put("body", current.body)
            .put("topicText", current.topicText).put("category", current.category).put("channel", current.channel).put("seriesId", current.seriesId)
            .put("helpPost", current.helpPost)
            .put("pollQuestion", current.pollQuestion)
            .put("pollOptions", JSONArray(current.pollOptions))
            .put("linkedApps", JSONArray().apply {
                current.linkedApps.forEach { app ->
                    put(JSONObject().put("id", app.id).put("slug", app.slug).put("name", app.name)
                        .put("tagline", app.tagline).put("iconUrl", app.iconUrl).put("priceCoins", app.priceCoins))
                }
            })
            .put("contentType", current.contentType).put("resourceData", JSONObject(current.resourceData))
            .put("attachments", JSONArray().apply { current.attachments.forEach { put(it.toJson()) } })
            .put("usageScenarios", JSONArray(current.usageScenarios)).put("images", images)
            .put("video", current.video?.takeIf { !it.path.isNullOrBlank() }?.let { v ->
                JSONObject()
                    .put("key", v.key)
                    .put("name", v.name)
                    .put("mime", v.mime)
                    .put("sizeBytes", v.sizeBytes)
                    .put("path", v.path)
                    .put("posterUrl", v.posterUrl)
                    .put("uploadId", v.uploadId)
            })
            .put("submissionKey", current.submissionKey).put("submissionFingerprint", current.submissionFingerprint)
            .put("submissionStarted", current.submissionStarted)
            .put("outcomeStatus", current.outcome?.status.orEmpty()).put("outcomeMessage", current.outcome?.message.orEmpty())
            .put("pendingDeletePaths", JSONArray(current.pendingDeletePaths))
            .put("stagedRemoteDeletes", JSONArray(current.stagedRemoteDeletes.toList()))
            .put("needsServerSync", needsServerSync).put("savedAt", System.currentTimeMillis())
        return runCatching { repository.saveLocalPublishSnapshot(accountId, snapshot, current.channel) }
            .fold(
                onSuccess = { true },
                onFailure = { error ->
                    mutableState.update { it.copy(error = HeikaLocale.t("本机草稿保存失败：${error.message ?: "存储不可用"}")) }
                    false
                },
            )
    }

    private fun accountDraftDirectory(accountId: String): File {
        require(accountId.matches(Regex("[0-9a-fA-F-]{36}"))) { "账号状态无效" }
        return File(context.filesDir, "heika-drafts/$accountId").apply { mkdirs() }
    }

    /**
     * Picks an image from the gallery: runs [MotionPhotoParser.parse] FIRST on raw bytes!
     * - Motion Photo or Animated GIF/WebP -> automatically uploads as Live Photo (no beta gate!).
     * - Static image -> falls back to normal static image upload.
     */
    suspend fun addImageOrLivePhoto(uri: Uri) {
        if (mutableState.value.images.size >= MAX_MEDIA_ITEMS) {
            val msg = "一篇内容最多添加 $MAX_MEDIA_ITEMS 项媒体"
            mutableState.update { it.copy(error = msg) }
            HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
            return
        }
        val parseResult = MotionPhotoParser.parse(context, uri)
        when (parseResult) {
            is LivePhotoParseResult.MotionPhoto -> {
                try {
                    val added = enqueueSplitLivePhoto(
                        displayName = queryDisplayName(uri) ?: "live-photo.jpg",
                        coverFile = parseResult.coverFile,
                        coverMime = parseResult.coverMime,
                        motionFile = parseResult.motionFile,
                        motionMime = parseResult.motionMime,
                        presentationTimestampUs = parseResult.presentationTimestampUs,
                    )
                    if (added) {
                        HeikaNoticeBus.show(HeikaLocale.t("已识别为实况动图"), HeikaNoticeKind.SUCCESS)
                    }
                } finally {
                    MotionPhotoParser.cleanup(parseResult.coverFile)
                    MotionPhotoParser.cleanup(parseResult.motionFile)
                }
            }
            is LivePhotoParseResult.AnimatedImage -> {
                val added = enqueueSingleLivePhotoFromUri(uri, parseResult.mime)
                if (added) {
                    HeikaNoticeBus.show(HeikaLocale.t("已识别为实况动图"), HeikaNoticeKind.SUCCESS)
                }
            }
            LivePhotoParseResult.NotLivePhoto -> {
                val prepared = runCatching { prepareStaticImageFromUri(uri) }
                prepared.onSuccess { (name, mime, bytes) ->
                    addImage(name, mime, bytes)
                }.onFailure { err ->
                    reportError(err.message ?: HeikaLocale.t("无法读取所选图片"))
                }
            }
        }
    }

    /**
     * Explicit 「动图」 picker handler (OPEN to ALL users, no `video_beta` gate).
     * Accepts Motion Photo JPEG, animated GIF (<= 20 MB), animated WebP, or short video (<= 10s / <= 30 MB).
     */
    suspend fun addLivePhotoFromMedia(uri: Uri) {
        if (mutableState.value.images.size >= MAX_MEDIA_ITEMS) {
            val msg = "一篇内容最多添加 $MAX_MEDIA_ITEMS 项媒体"
            mutableState.update { it.copy(error = msg) }
            HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
            return
        }
        val rawMime = context.contentResolver.getType(uri)?.lowercase().orEmpty()
        if (rawMime.startsWith("video/")) {
            val durationMs = readVideoDurationMs(uri)
            if (durationMs > MAX_LIVE_DURATION_MS) {
                val secText = String.format(java.util.Locale.US, "%.1f", durationMs / 1000f)
                val msg = "实况动图短片不能超过 10 秒（当前约 ${secText} 秒）"
                mutableState.update { it.copy(error = msg) }
                HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
                return
            }
            val added = enqueueSingleLivePhotoFromUri(uri, rawMime)
            if (added) HeikaNoticeBus.show(HeikaLocale.t("正在转为实况动图…"), HeikaNoticeKind.SUCCESS)
            return
        }
        val parseResult = MotionPhotoParser.parse(context, uri)
        when (parseResult) {
            is LivePhotoParseResult.MotionPhoto -> {
                try {
                    val added = enqueueSplitLivePhoto(
                        displayName = queryDisplayName(uri) ?: "live-photo.jpg",
                        coverFile = parseResult.coverFile,
                        coverMime = parseResult.coverMime,
                        motionFile = parseResult.motionFile,
                        motionMime = parseResult.motionMime,
                        presentationTimestampUs = parseResult.presentationTimestampUs,
                    )
                    if (added) HeikaNoticeBus.show(HeikaLocale.t("已识别为实况动图"), HeikaNoticeKind.SUCCESS)
                } finally {
                    MotionPhotoParser.cleanup(parseResult.coverFile)
                    MotionPhotoParser.cleanup(parseResult.motionFile)
                }
            }
            is LivePhotoParseResult.AnimatedImage -> {
                val added = enqueueSingleLivePhotoFromUri(uri, parseResult.mime)
                if (added) HeikaNoticeBus.show(HeikaLocale.t("已识别为实况动图"), HeikaNoticeKind.SUCCESS)
            }
            LivePhotoParseResult.NotLivePhoto -> {
                val msg = "未检测到动态帧，可用「静图 + 短片合成实况」"
                mutableState.update { it.copy(notice = msg) }
                HeikaNoticeBus.show(msg)
            }
        }
    }

    /**
     * Composes a Live Photo from 1 static image + 1 short video (<= 10s / <= 30 MB). Open to ALL users.
     */
    suspend fun addComposedLivePhoto(coverUri: Uri, motionUri: Uri) {
        if (mutableState.value.images.size >= MAX_MEDIA_ITEMS) {
            val msg = "一篇内容最多添加 $MAX_MEDIA_ITEMS 项媒体"
            mutableState.update { it.copy(error = msg) }
            HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
            return
        }
        val accountId = mutableState.value.accountId ?: runCatching { auth.current()?.userId }.getOrNull()
        if (accountId == null) {
            mutableState.update { it.copy(error = HeikaLocale.t("登录状态已失效，请重新登录")) }
            return
        }
        val durationMs = readVideoDurationMs(motionUri)
        if (durationMs > MAX_LIVE_DURATION_MS) {
            val secText = String.format(java.util.Locale.US, "%.1f", durationMs / 1000f)
            val msg = "实况短片不能超过 10 秒（当前约 ${secText} 秒）"
            mutableState.update { it.copy(error = msg) }
            HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
            return
        }
        val preparedCover = runCatching { prepareStaticImageFromUri(coverUri) }.getOrElse { err ->
            val msg = err.message ?: HeikaLocale.t("无法读取封面图")
            mutableState.update { it.copy(error = msg) }
            HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
            return
        }
        val motionMime = context.contentResolver.getType(motionUri)?.takeIf { it.startsWith("video/") } ?: "video/mp4"
        val motionExt = extFromMime(motionMime)
        val coverExt = extFromMime(preparedCover.second)
        val uploadId = UUID.randomUUID().toString()
        val key = UUID.randomUUID().toString()
        val dir = withContext(Dispatchers.IO) { File(accountDraftDirectory(accountId), "live").apply { mkdirs() } }
        val localCover = File(dir, "${uploadId}_cover.$coverExt")
        val localMotion = File(dir, "${uploadId}_motion.$motionExt")
        val ok = withContext(Dispatchers.IO) {
            runCatching {
                localCover.writeBytes(preparedCover.third)
                copyUriBounded(motionUri, localMotion, MAX_LIVE_VIDEO_BYTES)
                true
            }.getOrElse { err ->
                localCover.delete()
                localMotion.delete()
                val msg = err.message ?: HeikaLocale.t("实况文件准备失败")
                mutableState.update { it.copy(error = msg) }
                HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
                false
            }
        }
        if (!ok) return
        val item = PendingImage(
            key = key,
            preview = Uri.fromFile(localCover),
            name = preparedCover.first,
            uploadId = uploadId,
            mime = preparedCover.second,
            localFilePath = localCover.absolutePath,
            kind = PendingMediaKind.LIVE_PHOTO,
            motionDurationMs = durationMs.toInt().takeIf { it > 0 },
            localMotionFilePath = localMotion.absolutePath,
            motionMime = motionMime,
            sizeBytes = localCover.length() + localMotion.length(),
            uploadStatus = PendingUploadStatus.QUEUED,
        )
        mutableState.update { it.copy(accountId = accountId, images = it.images + item, error = null) }
        needsServerSync = true
        persistLocalSnapshot()
        HeikaNoticeBus.show(HeikaLocale.t("已加入上传队列（实况动图）"), HeikaNoticeKind.SUCCESS)
        enqueueLivePhotoUpload(key)
    }

    private suspend fun enqueueSplitLivePhoto(
        displayName: String,
        coverFile: File,
        coverMime: String,
        motionFile: File,
        motionMime: String,
        presentationTimestampUs: Long = 0L,
    ): Boolean {
        val accountId = mutableState.value.accountId ?: runCatching { auth.current()?.userId }.getOrNull() ?: run {
            mutableState.update { it.copy(error = HeikaLocale.t("登录状态已失效，请重新登录")) }
            return false
        }
        val uploadId = UUID.randomUUID().toString()
        val key = UUID.randomUUID().toString()
        val dir = withContext(Dispatchers.IO) { File(accountDraftDirectory(accountId), "live").apply { mkdirs() } }
        val localMotion = File(dir, "${uploadId}_motion.${extFromMime(motionMime)}")
        val preparedCover = withContext(Dispatchers.IO) {
            runCatching {
                val normalized = normalizeLiveCoverFile(coverFile, coverMime, dir, uploadId)
                    ?: throw IOException(HeikaLocale.t("实况封面处理失败"))
                // Keep extracted motion video bytes completely untouched.
                motionFile.copyTo(localMotion, overwrite = true)
                normalized
            }.getOrElse {
                localMotion.delete()
                File(dir, "${uploadId}_cover.${extFromMime(coverMime)}").delete()
                File(dir, "${uploadId}_cover.jpg").delete()
                null
            }
        }
        if (preparedCover == null) {
            mutableState.update { it.copy(error = HeikaLocale.t("实况动图副本保存失败")) }
            return false
        }
        val (localCover, effectiveCoverMime) = preparedCover
        val effectiveDisplayName = if (effectiveCoverMime == "image/jpeg" && !displayName.endsWith(".jpg", ignoreCase = true) && !displayName.endsWith(".jpeg", ignoreCase = true)) {
            displayName.substringBeforeLast('.') + ".jpg"
        } else {
            displayName
        }
        @Suppress("UNUSED_VARIABLE")
        val _ptsUs = presentationTimestampUs
        val item = PendingImage(
            key = key,
            preview = Uri.fromFile(localCover),
            name = effectiveDisplayName,
            uploadId = uploadId,
            mime = effectiveCoverMime,
            localFilePath = localCover.absolutePath,
            kind = PendingMediaKind.LIVE_PHOTO,
            motionDurationMs = runCatching {
                val mmr = MediaMetadataRetriever()
                try {
                    mmr.setDataSource(localMotion.absolutePath)
                    mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toIntOrNull()?.takeIf { it > 0 }
                } finally {
                    mmr.release()
                }
            }.getOrNull(),
            localMotionFilePath = localMotion.absolutePath,
            motionMime = motionMime,
            sizeBytes = localCover.length() + localMotion.length(),
            uploadStatus = PendingUploadStatus.QUEUED,
        )
        mutableState.update { it.copy(accountId = accountId, images = it.images + item, error = null) }
        needsServerSync = true
        persistLocalSnapshot()
        enqueueLivePhotoUpload(key)
        return true
    }

    /**
     * Normalizes extracted Live Photo covers from 50MP/200MP vivo/OPPO devices:
     * respects EXIF orientation, caps dimensions to <= 2560px, and keeps JPEG <= 4 MB.
     * Copies already-normalized JPEGs losslessly without re-encoding.
     */
    private fun normalizeLiveCoverFile(
        source: File,
        sourceMime: String,
        destDir: File,
        uploadId: String,
    ): Pair<File, String>? {
        val lowerMime = sourceMime.lowercase()
        val isJpeg = lowerMime == "image/jpeg" || lowerMime == "image/jpg"
        val isHeif = lowerMime == "image/heic" || lowerMime == "image/heif"
        val orientation = runCatching {
            ExifInterface(source.absolutePath).getAttributeInt(
                ExifInterface.TAG_ORIENTATION,
                ExifInterface.ORIENTATION_NORMAL,
            )
        }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)
        val needsRotation = orientation != ExifInterface.ORIENTATION_NORMAL &&
            orientation != ExifInterface.ORIENTATION_UNDEFINED

        if (isJpeg && !needsRotation && source.length() in 1L..MAX_LIVE_COVER_BYTES) {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(source.absolutePath, bounds)
            val maxDim = maxOf(bounds.outWidth, bounds.outHeight)
            if (maxDim in 1..MAX_LIVE_COVER_DIMENSION) {
                val dest = File(destDir, "${uploadId}_cover.jpg")
                source.copyTo(dest, overwrite = true)
                return dest to "image/jpeg"
            }
        }

        val decoded = decodeNormalizedCoverBitmap(source, MAX_LIVE_COVER_DIMENSION, isHeif) ?: run {
            if (!isHeif && source.length() in 1L..MAX_LIVE_COVER_BYTES) {
                val fallbackDest = File(destDir, "${uploadId}_cover.${extFromMime(sourceMime)}")
                source.copyTo(fallbackDest, overwrite = true)
                return fallbackDest to sourceMime
            }
            return null
        }

        val dest = File(destDir, "${uploadId}_cover.jpg")
        try {
            var current = decoded
            var encoded = compressJpegWithinBudget(current, intArrayOf(92, 86, 80, 74, 68, 60))
            if (encoded.size.toLong() > MAX_LIVE_COVER_BYTES && maxOf(current.width, current.height) > 1920) {
                val scale = 1920f / maxOf(current.width, current.height).toFloat()
                val smaller = Bitmap.createScaledBitmap(
                    current,
                    (current.width * scale).roundToInt().coerceAtLeast(1),
                    (current.height * scale).roundToInt().coerceAtLeast(1),
                    true,
                )
                if (smaller !== current) {
                    current.recycle()
                    current = smaller
                }
                encoded = compressJpegWithinBudget(current, intArrayOf(84, 76, 68, 60))
            }
            if (current !== decoded) current.recycle()
            if (encoded.isEmpty() || encoded.size.toLong() > MAX_LIVE_COVER_BYTES) return null
            FileOutputStream(dest).use { out ->
                out.write(encoded)
                out.fd.sync()
            }
            return dest to "image/jpeg"
        } finally {
            if (!decoded.isRecycled) decoded.recycle()
        }
    }

    private fun compressJpegWithinBudget(bitmap: Bitmap, qualities: IntArray): ByteArray {
        var result = ByteArray(0)
        for (q in qualities) {
            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.JPEG, q, out)
            result = out.toByteArray()
            if (result.size.toLong() <= MAX_LIVE_COVER_BYTES) break
        }
        return result
    }

    private fun decodeNormalizedCoverBitmap(source: File, maxDim: Int, isHeif: Boolean): Bitmap? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val decoded = runCatching {
                ImageDecoder.decodeBitmap(ImageDecoder.createSource(source)) { decoder, info, _ ->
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
        if (isHeif) return null
        return runCatching {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(source.absolutePath, bounds)
            val rawW = bounds.outWidth
            val rawH = bounds.outHeight
            if (rawW <= 0 || rawH <= 0) return@runCatching null
            var sample = 1
            while (maxOf(rawW, rawH) / sample > maxDim) sample *= 2
            val raw = BitmapFactory.decodeFile(
                source.absolutePath,
                BitmapFactory.Options().apply { inSampleSize = sample },
            ) ?: return@runCatching null
            val orientation = runCatching {
                ExifInterface(source.absolutePath).getAttributeInt(
                    ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_NORMAL,
                )
            }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)
            val rotated = applyCoverExifMatrix(raw, orientation)
            val longest = maxOf(rotated.width, rotated.height)
            if (longest > maxDim) {
                val scale = maxDim.toFloat() / longest.toFloat()
                val scaled = Bitmap.createScaledBitmap(
                    rotated,
                    (rotated.width * scale).roundToInt().coerceAtLeast(1),
                    (rotated.height * scale).roundToInt().coerceAtLeast(1),
                    true,
                )
                if (scaled !== rotated) rotated.recycle()
                scaled
            } else {
                rotated
            }
        }.getOrNull()
    }

    private fun applyCoverExifMatrix(bitmap: Bitmap, orientation: Int): Bitmap {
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
            val out = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
            if (out !== bitmap) bitmap.recycle()
            out
        }.getOrDefault(bitmap)
    }

    private suspend fun enqueueSingleLivePhotoFromUri(uri: Uri, mime: String): Boolean {
        val accountId = mutableState.value.accountId ?: runCatching { auth.current()?.userId }.getOrNull() ?: run {
            mutableState.update { it.copy(error = HeikaLocale.t("登录状态已失效，请重新登录")) }
            return false
        }
        val isGif = mime.equals("image/gif", ignoreCase = true)
        val limit = if (isGif) MAX_LIVE_GIF_BYTES else MAX_LIVE_VIDEO_BYTES
        val uploadId = UUID.randomUUID().toString()
        val key = UUID.randomUUID().toString()
        val ext = extFromMime(mime)
        val displayName = queryDisplayName(uri) ?: "live.$ext"
        val dir = withContext(Dispatchers.IO) { File(accountDraftDirectory(accountId), "live").apply { mkdirs() } }
        val localFile = File(dir, "$uploadId.$ext")
        val copied = withContext(Dispatchers.IO) {
            runCatching {
                copyUriBounded(uri, localFile, limit)
                true
            }.getOrElse { err ->
                localFile.delete()
                val msg = err.message ?: HeikaLocale.t("动图读取失败")
                mutableState.update { it.copy(error = msg) }
                HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
                false
            }
        }
        if (!copied) return false
        val item = PendingImage(
            key = key,
            preview = if (mime.startsWith("video/")) "" else Uri.fromFile(localFile),
            name = displayName,
            uploadId = uploadId,
            mime = mime,
            localFilePath = localFile.absolutePath,
            kind = PendingMediaKind.LIVE_PHOTO,
            motionDurationMs = if (mime.startsWith("video/")) {
                runCatching {
                    val mmr = MediaMetadataRetriever()
                    try {
                        mmr.setDataSource(localFile.absolutePath)
                        mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toIntOrNull()?.takeIf { it > 0 }
                    } finally {
                        mmr.release()
                    }
                }.getOrNull()
            } else null,
            sizeBytes = localFile.length(),
            uploadStatus = PendingUploadStatus.QUEUED,
        )
        mutableState.update { it.copy(accountId = accountId, images = it.images + item, error = null) }
        needsServerSync = true
        persistLocalSnapshot()
        enqueueLivePhotoUpload(key)
        return true
    }

    private fun enqueueLivePhotoUpload(key: String) {
        mutableState.update { state ->
            state.copy(
                images = state.images.map {
                    if (it.key == key) it.copy(
                        progress = false,
                        progressPercent = 0,
                        error = null,
                        uploadStatus = PendingUploadStatus.QUEUED,
                    ) else it
                },
            )
        }
        uploads.enqueue(
            key = key,
            maxAttempts = 1,
            onFinalFailure = { err ->
                val timedOut = isTimeoutError(err)
                val msg = if (timedOut) HeikaLocale.t("上传超时，已跳过") else (err.message ?: HeikaLocale.t("实况上传失败，点击重试"))
                mutableState.update { state ->
                    state.copy(
                        images = state.images.map {
                            if (it.key == key) it.copy(
                                progress = false,
                                progressPercent = null,
                                error = msg,
                                uploadStatus = if (timedOut) PendingUploadStatus.TIMED_OUT else PendingUploadStatus.FAILED,
                            ) else it
                        },
                    )
                }
            },
        ) { uploadPendingLivePhoto(key) }
    }

    private suspend fun uploadPendingLivePhoto(key: String) {
        val item = mutableState.value.images.firstOrNull { it.key == key } ?: return
        try {
            ensureSameAccount(mutableState.value.accountId)
            val primaryFile = item.localFilePath?.let(::File) ?: throw IllegalStateException(HeikaLocale.t("实况本地文件不存在"))
            if (!primaryFile.isFile) throw IllegalStateException(HeikaLocale.t("实况本地副本已丢失，请重新选择"))
            val motionFile = item.localMotionFilePath?.let(::File)?.takeIf(File::isFile)
            val order = mutableState.value.images.indexOfFirst { it.key == key }.coerceAtLeast(0)
            var reported = -1
            val result = uploadSlots.withPermit {
                mutableState.update { state ->
                    state.copy(images = state.images.map {
                        if (it.key == key) it.copy(
                            progress = true,
                            progressPercent = 0,
                            error = null,
                            uploadStatus = PendingUploadStatus.UPLOADING,
                        ) else it
                    })
                }
                runWithUploadGuard(LIVE_PHOTO_UPLOAD_TIMEOUT_MS) { markProgress ->
                    if (motionFile != null) {
                        repository.uploadLivePhoto(
                            coverFile = primaryFile,
                            coverMime = item.mime ?: "image/jpeg",
                            motionFile = motionFile,
                            motionMime = item.motionMime ?: "video/mp4",
                            uploadId = item.uploadId ?: UUID.randomUUID().toString(),
                            sortOrder = order,
                            onProgress = { pct ->
                                markProgress()
                                val clamped = pct.coerceIn(0, 100)
                                if (clamped != reported) {
                                    reported = clamped
                                    mutableState.update { st ->
                                        st.copy(images = st.images.map { if (it.key == key && it.progress) it.copy(progressPercent = clamped) else it })
                                    }
                                }
                            },
                        )
                    } else {
                        repository.uploadLivePhoto(
                            singleFile = primaryFile,
                            singleMime = item.mime ?: "image/gif",
                            uploadId = item.uploadId ?: UUID.randomUUID().toString(),
                            sortOrder = order,
                            onProgress = { pct ->
                                markProgress()
                                val clamped = pct.coerceIn(0, 100)
                                if (clamped != reported) {
                                    reported = clamped
                                    mutableState.update { st ->
                                        st.copy(images = st.images.map { if (it.key == key && it.progress) it.copy(progressPercent = clamped) else it })
                                    }
                                }
                            },
                        )
                    }
                }
            }
            val path = result.optString("path").takeIf(String::isNotBlank) ?: throw IllegalStateException("服务端未返回实况封面路径")
            val motionVideoPath = result.optString("motion_video_path").takeIf { it.isNotBlank() && it != "null" }
                ?: result.optString("motionVideoPath").takeIf { it.isNotBlank() && it != "null" }
            val motionUrl = result.optString("motion_url").takeIf { it.isNotBlank() && it != "null" }
                ?: result.optString("motionUrl").takeIf { it.isNotBlank() && it != "null" }
            val coverUrl = result.optString("url").takeIf { it.isNotBlank() && it != "null" }
            val motionDurationMs = result.optInt("motion_duration_ms", result.optInt("motionDurationMs", 0)).takeIf { it > 0 }
            val motionHasAudio = result.optBoolean("motion_has_audio", result.optBoolean("motionHasAudio", false))
            if (mutableState.value.images.none { it.key == key }) {
                runCatching { repository.deleteUploadedImage(null, path) }
                motionVideoPath?.let { flushStagedRemoteDeletes(null, setOf(it)) }
                return
            }
            mutableState.update { state ->
                val updated = state.images.map {
                    if (it.key == key) it.copy(
                        path = path,
                        progress = false,
                        progressPercent = 100,
                        error = null,
                        preview = if (it.mime?.startsWith("video/") == true && coverUrl != null) coverUrl else Uri.fromFile(primaryFile),
                        motionUrl = motionUrl,
                        motionVideoPath = motionVideoPath,
                        motionDurationMs = motionDurationMs ?: it.motionDurationMs,
                        motionHasAudio = motionHasAudio,
                        uploadedBySession = true,
                        uploadStatus = PendingUploadStatus.DONE,
                    ) else it
                }
                state.copy(images = updated, mediaPaths = updated.mapNotNull(PendingImage::path), error = null)
            }
            needsServerSync = true
            persistLocalSnapshot()
        } catch (error: Exception) {
            if (error is CancellationException) throw error
            val timedOut = isTimeoutError(error)
            val msg = if (timedOut) {
                if (error is MediaUploadTimeoutException && error.message?.contains("停滞") == true) {
                    HeikaLocale.t("上传停滞超时，已跳过")
                } else {
                    HeikaLocale.t("上传超时，已跳过")
                }
            } else {
                error.message ?: HeikaLocale.t("实况上传失败")
            }
            mutableState.update { state ->
                state.copy(
                    images = state.images.map {
                        if (it.key == key) it.copy(
                            progress = false,
                            progressPercent = null,
                            error = msg,
                            uploadStatus = if (timedOut) PendingUploadStatus.TIMED_OUT else PendingUploadStatus.FAILED,
                        ) else it
                    },
                )
            }
            persistLocalSnapshot()
        }
    }

    private fun queryDisplayName(uri: Uri): String? = runCatching {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0)?.takeIf(String::isNotBlank) else null
        }
    }.getOrNull()

    private suspend fun readVideoDurationMs(uri: Uri): Long = withContext(Dispatchers.IO) {
        runCatching {
            val mmr = MediaMetadataRetriever()
            try {
                mmr.setDataSource(context, uri)
                mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            } finally {
                mmr.release()
            }
        }.getOrDefault(0L)
    }

    private fun copyUriBounded(uri: Uri, dest: File, maxBytes: Long) {
        val input = context.contentResolver.openInputStream(uri) ?: throw IOException(HeikaLocale.t("无法读取所选文件"))
        input.use { stream ->
            FileOutputStream(dest).use { out ->
                val buf = ByteArray(64 * 1024)
                var total = 0L
                while (true) {
                    val read = stream.read(buf)
                    if (read <= 0) break
                    total += read
                    if (total > maxBytes) {
                        dest.delete()
                        throw IOException(HeikaLocale.t("文件超过 ${maxBytes / (1024L * 1024L)} MB 上限"))
                    }
                    out.write(buf, 0, read)
                }
                if (total <= 0L) {
                    dest.delete()
                    throw IOException(HeikaLocale.t("所选文件为空"))
                }
                out.fd.sync()
            }
        }
    }

    private suspend fun prepareStaticImageFromUri(uri: Uri): Triple<String, String, ByteArray> = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        val mime = resolver.getType(uri) ?: "image/jpeg"
        require(mime in setOf("image/jpeg", "image/png", "image/webp", "image/gif")) { "仅支持 JPG、PNG、WebP、GIF 图片" }
        val name = queryDisplayName(uri) ?: "heika-image.jpg"
        val source = resolver.openInputStream(uri)?.use { stream ->
            val output = ByteArrayOutputStream()
            val buffer = ByteArray(32 * 1024)
            while (output.size() <= 4 * 1024 * 1024) {
                val read = stream.read(buffer, 0, minOf(buffer.size, 4 * 1024 * 1024 + 1 - output.size()))
                if (read < 0) break
                output.write(buffer, 0, read)
            }
            output.toByteArray()
        } ?: error(HeikaLocale.t("无法读取图片"))
        if (mime == "image/gif") {
            require(source.size <= 4 * 1024 * 1024) { "GIF 超过 4 MB，请压缩后再上传" }
            return@withContext Triple(name, "image/gif", source)
        }
        if (source.size <= 4 * 1024 * 1024) return@withContext Triple(name, mime, source)
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 2200) sample *= 2
        val bitmap = resolver.openInputStream(uri)?.use {
            BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
        } ?: error(HeikaLocale.t("图片解码失败"))
        var result = ByteArray(0)
        try {
            for (quality in listOf(90, 84, 78, 72, 66)) {
                val output = ByteArrayOutputStream()
                bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output)
                result = output.toByteArray()
                if (result.size <= 4 * 1024 * 1024) break
            }
        } finally {
            bitmap.recycle()
        }
        require(result.size <= 4 * 1024 * 1024) { "图片压缩后仍超过 4 MB，请选择较小的图片" }
        Triple(name.substringBeforeLast('.') + ".jpg", "image/jpeg", result)
    }

    private fun extFromMime(mime: String): String = when (mime.lowercase()) {
        "image/png" -> "png"
        "image/webp" -> "webp"
        "image/gif" -> "gif"
        "image/heic" -> "heic"
        "image/heif" -> "heif"
        "video/webm" -> "webm"
        "video/quicktime" -> "mov"
        "video/x-m4v" -> "m4v"
        "video/3gpp" -> "3gp"
        "video/x-matroska" -> "mkv"
        "video/x-msvideo" -> "avi"
        "video/mp4" -> "mp4"
        else -> "jpg"
    }

    suspend fun addImage(name: String, mime: String, bytes: ByteArray) {
        if (mutableState.value.images.size >= MAX_MEDIA_ITEMS) {
            mutableState.update { it.copy(error = HeikaLocale.t("一篇内容最多添加 $MAX_MEDIA_ITEMS 项媒体")) }
            return
        }
        if (bytes.size !in 1..(4 * 1024 * 1024) || mime !in setOf("image/jpeg", "image/png", "image/webp", "image/gif")) {
            mutableState.update { it.copy(error = HeikaLocale.t("图片须为 4 MB 以内的 JPG、PNG、WebP 或 GIF")) }
            return
        }
        val accountId = mutableState.value.accountId ?: runCatching { auth.current()?.userId }.getOrNull()
        if (accountId == null) {
            mutableState.update { it.copy(error = HeikaLocale.t("登录状态已失效，请重新登录")) }
            return
        }
        val key = UUID.randomUUID().toString()
        val uploadId = UUID.randomUUID().toString()
        val extension = when (mime) { "image/jpeg" -> "jpg"; "image/png" -> "png"; "image/gif" -> "gif"; else -> "webp" }
        val localFile = withContext(Dispatchers.IO) { File(accountDraftDirectory(accountId), "$uploadId.$extension") }
        val temporaryFile = File(localFile.parentFile, "$uploadId.part")
        try {
            withContext(Dispatchers.IO) {
                FileOutputStream(temporaryFile).use { output ->
                    output.write(bytes)
                    output.fd.sync()
                }
                if (!temporaryFile.renameTo(localFile)) throw IOException(HeikaLocale.t("图片本地保存失败"))
            }
        } catch (error: Exception) {
            withContext(Dispatchers.IO) { temporaryFile.delete(); localFile.delete() }
            if (error is CancellationException) throw error
            mutableState.update { it.copy(error = error.message ?: HeikaLocale.t("图片准备失败")) }
            return
        }
        val image = PendingImage(
            key = key,
            preview = Uri.fromFile(localFile),
            name = name,
            progress = false,
            progressPercent = 0,
            uploadId = uploadId,
            mime = mime,
            localFilePath = localFile.absolutePath,
            sizeBytes = localFile.length(),
            uploadStatus = PendingUploadStatus.QUEUED,
        )
        mutableState.update { it.copy(accountId = accountId, images = it.images + image, error = null) }
        needsServerSync = true
        if (!persistLocalSnapshot()) {
            mutableState.update { state ->
                state.copy(images = state.images.map {
                    if (it.key == key) it.copy(
                        progress = false,
                        error = HeikaLocale.t("本机草稿快照未能保存"),
                        uploadStatus = PendingUploadStatus.FAILED,
                    ) else it
                })
            }
            return
        }
        // 严格顺序上传队列：一次只传 1 项，失败/超时自动跳过并继续下一项。
        enqueueImageUpload(key)
    }

    private fun enqueueImageUpload(key: String) {
        mutableState.update { state ->
            state.copy(images = state.images.map {
                if (it.key == key) it.copy(
                    progress = false,
                    progressPercent = 0,
                    error = null,
                    uploadStatus = PendingUploadStatus.QUEUED,
                ) else it
            })
        }
        uploads.enqueue(
            key = key,
            maxAttempts = 1,
            onFinalFailure = { error ->
                val timedOut = isTimeoutError(error)
                val msg = if (timedOut) HeikaLocale.t("上传超时，已跳过") else (error.message ?: HeikaLocale.t("图片上传失败，请重试"))
                mutableState.update { state ->
                    state.copy(images = state.images.map {
                        if (it.key == key) it.copy(
                            progress = false,
                            progressPercent = null,
                            error = msg,
                            uploadStatus = if (timedOut) PendingUploadStatus.TIMED_OUT else PendingUploadStatus.FAILED,
                        ) else it
                    })
                }
            },
        ) { uploadPendingImage(key) }
    }

    fun retryUpload(key: String) {
        val item = mutableState.value.images.firstOrNull { it.key == key } ?: return
        if (item.progress || item.path != null || item.localFilePath == null) return
        when (item.kind) {
            PendingMediaKind.LIVE_PHOTO -> enqueueLivePhotoUpload(key)
            PendingMediaKind.VIDEO -> enqueueVideoItemUpload(key, com.heika.nativeapp.core.data.BuildConfig.API_BASE_URL)
            PendingMediaKind.IMAGE -> {
                if (item.uploadId == null || item.mime == null) return
                enqueueImageUpload(key)
            }
        }
    }

    fun retryAllFailedUploads() {
        val retryable = mutableState.value.images.filter {
            it.path == null &&
                it.localFilePath != null &&
                !it.progress &&
                (it.uploadStatus == PendingUploadStatus.FAILED || it.uploadStatus == PendingUploadStatus.TIMED_OUT || it.error != null)
        }
        if (retryable.isEmpty()) return
        retryable.forEach { retryUpload(it.key) }
        HeikaNoticeBus.show(HeikaLocale.t("已将 ${retryable.size} 项失败媒体加入重试队列"), HeikaNoticeKind.INFO)
    }

    suspend fun uploadInlineImage(fileName: String, mimeType: String, bytes: ByteArray): String =
        appsRepository.uploadAppImage(fileName, mimeType, bytes)

    private suspend fun uploadPendingImage(key: String) {
        val image = mutableState.value.images.firstOrNull { it.key == key } ?: return
        try {
            ensureSameAccount(mutableState.value.accountId)
            val localPath = image.localFilePath?.let(::File) ?: throw IllegalStateException(HeikaLocale.t("图片本地副本不存在，无法重试"))
            if (!localPath.isFile) throw IllegalStateException(HeikaLocale.t("图片本地副本已丢失，请重新选择"))
            val current = mutableState.value
            val bytes = withContext(Dispatchers.IO) { localPath.readBytes() }
            val order = mutableState.value.images.indexOfFirst { it.key == key }.coerceAtLeast(0)
            var reported = -1
            val result = uploadSlots.withPermit {
                mutableState.update { state ->
                    state.copy(images = state.images.map {
                        if (it.key == key) it.copy(
                            progress = true,
                            progressPercent = 0,
                            error = null,
                            uploadStatus = PendingUploadStatus.UPLOADING,
                        ) else it
                    })
                }
                runWithUploadGuard(IMAGE_UPLOAD_TIMEOUT_MS) { markProgress ->
                    repository.uploadImage(
                        postId = current.draftCloudId.takeIf { current.revisionMode },
                        uploadId = image.uploadId!!,
                        fileName = image.name,
                        mimeType = image.mime!!,
                        bytes = bytes,
                        sortOrder = order,
                        revisionMode = current.revisionMode,
                        onProgress = { percent ->
                            markProgress()
                            val clamped = percent.coerceIn(0, 100)
                            if (clamped != reported) {
                                reported = clamped
                                mutableState.update { state ->
                                    state.copy(images = state.images.map { if (it.key == key && it.progress) it.copy(progressPercent = clamped) else it })
                                }
                            }
                        },
                    )
                }
            }
            val path = result.optString("path").takeIf(String::isNotBlank) ?: throw IllegalStateException("服务端未返回图片路径")
            if (mutableState.value.images.none { it.key == key }) {
                runCatching { repository.deleteUploadedImage(null, path) }
                withContext(Dispatchers.IO) { localPath.delete() }
                return
            }
            mutableState.update { state ->
                val images = state.images.map {
                    if (it.key == key) it.copy(
                        path = path,
                        progress = false,
                        progressPercent = 100,
                        error = null,
                        preview = Uri.fromFile(localPath),
                        uploadedBySession = true,
                        uploadStatus = PendingUploadStatus.DONE,
                    ) else it
                }
                state.copy(images = images, mediaPaths = images.mapNotNull(PendingImage::path), error = null)
            }
            needsServerSync = true
            persistLocalSnapshot()
        } catch (error: Exception) {
            if (error is CancellationException) throw error
            val timedOut = isTimeoutError(error)
            val msg = if (timedOut) {
                if (error is MediaUploadTimeoutException && error.message?.contains("停滞") == true) {
                    HeikaLocale.t("上传停滞超时，已跳过")
                } else {
                    HeikaLocale.t("上传超时，已跳过")
                }
            } else {
                error.message ?: HeikaLocale.t("上传失败")
            }
            mutableState.update { state ->
                state.copy(images = state.images.map {
                    if (it.key == key) it.copy(
                        progress = false,
                        progressPercent = null,
                        error = msg,
                        uploadStatus = if (timedOut) PendingUploadStatus.TIMED_OUT else PendingUploadStatus.FAILED,
                    ) else it
                })
            }
            persistLocalSnapshot()
        }
    }

    private suspend fun <T> runWithUploadGuard(
        totalTimeoutMs: Long,
        stallTimeoutMs: Long = UPLOAD_STALL_TIMEOUT_MS,
        block: suspend (markProgress: () -> Unit) -> T,
    ): T = coroutineScope {
        val lastProgressAt = AtomicLong(SystemClock.uptimeMillis())
        val timedOutKind = AtomicReference<String?>(null)
        val work = async {
            block { lastProgressAt.set(SystemClock.uptimeMillis()) }
        }
        val watchdog = launch {
            val startedAt = SystemClock.uptimeMillis()
            while (work.isActive) {
                delay(500L)
                val now = SystemClock.uptimeMillis()
                if (now - startedAt >= totalTimeoutMs) {
                    timedOutKind.compareAndSet(null, "total")
                    work.cancel(CancellationException("upload_total_timeout"))
                    break
                }
                if (now - lastProgressAt.get() >= stallTimeoutMs) {
                    timedOutKind.compareAndSet(null, "stall")
                    work.cancel(CancellationException("upload_stall_timeout"))
                    break
                }
            }
        }
        try {
            work.await()
        } catch (cancel: CancellationException) {
            when (timedOutKind.get()) {
                "stall" -> throw MediaUploadTimeoutException(HeikaLocale.t("上传停滞超时，已跳过"))
                "total" -> throw MediaUploadTimeoutException(HeikaLocale.t("上传超时，已跳过"))
                else -> throw cancel
            }
        } finally {
            watchdog.cancel()
        }
    }

    private fun isTimeoutError(error: Throwable): Boolean = when (error) {
        is MediaUploadTimeoutException -> true
        is SocketTimeoutException -> true
        is InterruptedIOException -> true
        else -> {
            val msg = error.message.orEmpty()
            msg.contains("超时") || msg.contains("timeout", ignoreCase = true)
        }
    }

    fun removeImage(key: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutableState.value
        val removed = current.images.firstOrNull { it.key == key }
        uploads.cancel(key)
        val uploadJob = uploadJobs[key]
        uploadJob?.cancel()
        val isExistingRemoteInRevision = current.revisionMode &&
            removed?.path != null &&
            removed.uploadId == null &&
            !removed.uploadedBySession
        mutableState.update { state ->
            val images = state.images.filterNot { it.key == key }
            state.copy(
                images = images,
                mediaPaths = images.mapNotNull(PendingImage::path),
                stagedRemoteDeletes = if (isExistingRemoteInRevision) {
                    state.stagedRemoteDeletes + listOfNotNull(removed!!.path, removed.motionVideoPath)
                } else {
                    state.stagedRemoteDeletes
                },
            )
        }
        needsServerSync = true
        // Let an in-flight upload finish before deleting its deterministic path.
        // If the response arrives after removal, uploadPendingImage also cleans
        // the returned path; this retry covers a lost HTTP reply.
        uploadJob?.join()
        if (uploadJobs[key] === uploadJob) uploadJobs.remove(key)
        removed?.localFilePath?.let { path -> withContext(Dispatchers.IO) { File(path).delete() } }
        removed?.localMotionFilePath?.let { path -> withContext(Dispatchers.IO) { File(path).delete() } }
        if (isExistingRemoteInRevision) {
            // 修订已发布作品时仅暂存待删远端路径，取消编辑不影响已发布内容。
            persistLocalSnapshot()
            return@launch
        }
        val latest = mutableState.value
        val ext = when (removed?.mime) { "image/jpeg" -> "jpg"; "image/png" -> "png"; "image/webp" -> "webp"; else -> null }
        val orphanRetryPath = if (removed?.uploadId != null && ext != null && latest.accountId != null) "${latest.accountId}/${removed.uploadId}.$ext" else null
        val remotePath = removed?.path ?: orphanRetryPath
        // Locally selected images have a unique uploadId before their first
        // submit. Cleanup by that id also covers an upload interrupted mid-request.
        val isStagedUpload = removed?.uploadId != null && remotePath != null
        val canDeleteRemote = !isStagedUpload && remotePath != null && latest.draftCloudId != null &&
            (!latest.revisionMode || removed?.uploadId != null || removed?.uploadedBySession == true)
        if (isStagedUpload) runCatching { repository.deleteUploadedImage(null, remotePath!!) }
        removed?.motionVideoPath?.trim()?.takeIf(String::isNotBlank)?.let { motionPath ->
            if (isStagedUpload || canDeleteRemote || removed.uploadedBySession) {
                flushStagedRemoteDeletes(latest.draftCloudId.takeIf { !isStagedUpload }, setOf(motionPath))
            }
        }
        if (canDeleteRemote) {
            mutableState.update { state -> state.copy(pendingDeletePaths = (state.pendingDeletePaths + remotePath!!).distinct()) }
            retryPendingDeletes()
        }
        persistLocalSnapshot()
        if (!current.revisionMode) saveDraftInternal()
    }

    fun moveImage(key: String, delta: Int) {
        mutableState.update { state ->
            val currentIndex = state.images.indexOfFirst { it.key == key }
            val targetIndex = currentIndex + delta
            if (currentIndex < 0 || targetIndex !in state.images.indices) state else {
                val images = state.images.toMutableList().apply { add(targetIndex, removeAt(currentIndex)) }
                state.copy(images = images, mediaPaths = images.mapNotNull(PendingImage::path))
            }
        }
        needsServerSync = true
        scheduleSave()
        scheduleSnapshot()
    }

    fun setCover(key: String) {
        val current = mutableState.value
        val index = current.images.indexOfFirst { it.key == key }
        if (index <= 0) return
        mutableState.update { state ->
            val images = state.images.toMutableList().apply { add(0, removeAt(index)) }
            state.copy(images = images, mediaPaths = images.mapNotNull(PendingImage::path))
        }
        needsServerSync = true
        scheduleSave()
        scheduleSnapshot()
    }

    fun saveDraft(onDone: (() -> Unit)? = null) = viewModelScope.launch(HeikaCoroutineGuard) {
        saveJob?.cancel()
        val saved = saveDraftInternal(announce = true)
        if (saved) onDone?.invoke() else mutableState.update {
            it.copy(showLeaveDialog = false, notice = HeikaLocale.t("本机保存失败，请重试"))
        }
    }

    fun deleteLocalDraft() = viewModelScope.launch(HeikaCoroutineGuard) {
        saveJob?.cancel()
        snapshotJob?.cancel()
        uploadJobs.values.forEach(Job::cancel)
        uploadJobs.clear()
        val current = mutableState.value
        current.images.forEach { uploads.cancel(it.key) }
        // Only delete app-created, unattached staging objects. Never touch gallery
        // originals, existing published media, or legacy server-owned assets.
        current.images.filter { it.uploadId != null && it.mime != null }.forEach { image ->
            val extension = when (image.mime) { "image/jpeg" -> "jpg"; "image/png" -> "png"; "image/webp" -> "webp"; else -> null }
            val stagedPath = extension?.let { ext -> current.accountId?.let { "$it/${image.uploadId}.$ext" } }
            if (stagedPath != null) runCatching { repository.deleteUploadedImage(null, stagedPath) }
        }
        current.images.mapNotNull { it.motionVideoPath?.trim()?.takeIf(String::isNotBlank) }.toSet().takeIf { it.isNotEmpty() }?.let { motionPaths ->
            flushStagedRemoteDeletes(null, motionPaths)
        }
        clearLocalFiles(current.images)
        current.accountId?.let { repository.clearLocalPublishSnapshot(it, current.channel) }
        needsServerSync = false
        mutableState.update {
            PublishState(
                categories = it.categories,
                channel = it.channel,
                accountId = it.accountId,
                category = it.categories.firstOrNull()?.name.orEmpty(),
                loading = false,
                notice = HeikaLocale.t("草稿已删除"),
            )
        }
    }

    fun continueEditing() = mutableState.update { it.copy(showLeaveDialog = false) }

    fun leaveWithLocalCopy(onLeave: () -> Unit) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (!persistLocalSnapshot()) return@launch
        mutableState.update { it.copy(showLeaveDialog = false) }
        onLeave()
    }

    private suspend fun submitContent(current: PublishState, submissionKey: String?): JSONObject {
        val topics = parseTopics(current.topicText)
        val stagedDeletes = current.stagedRemoteDeletes
        val activeItems = current.images.filter { item ->
            val p = item.path?.trim()
            !p.isNullOrBlank() && p !in stagedDeletes
        }
        val legacyVideoPath = current.video?.path?.trim()?.takeIf { it.isNotBlank() && it !in stagedDeletes }
        val mergedMediaPaths = (activeItems.map { it.path!!.trim() } + listOfNotNull(legacyVideoPath)).distinct()
        val mediaMetaList = activeItems.mapNotNull { it.toMediaMetaJson() }
        val hasReadyVideo = activeItems.any { it.kind == PendingMediaKind.VIDEO || it.kind == PendingMediaKind.LIVE_PHOTO } || legacyVideoPath != null
        val effectiveBody = if (current.body.isBlank() && hasReadyVideo) current.title.trim() else current.body
        return if (current.channel == "ai") {
            val resource = JSONObject()
            current.resourceData.forEach { (key, value) ->
                if (value.isBlank()) return@forEach
                if (key in AI_ARRAY_FIELDS) resource.put(key, JSONArray(value.lines().map(String::trim).filter(String::isNotBlank)))
                else resource.put(key, value.trim())
            }
            repository.mutateAiResource(
                action = "submit",
                id = current.draftCloudId,
                title = current.title,
                body = effectiveBody,
                category = current.category,
                contentType = current.contentType,
                resourceData = resource,
                usageScenarios = current.usageScenarios,
                topics = topics,
                mediaPaths = mergedMediaPaths,
                attachments = current.attachments.map { it.toJson() },
                routeConfirmed = current.routeSource == "ai",
                submissionKey = submissionKey.takeIf { current.draftCloudId.isNullOrBlank() },
                appIds = current.linkedApps.map { it.id },
                mediaMeta = mediaMetaList,
            )
        } else {
            val poll = if (current.pollQuestion.isNotBlank()) JSONObject()
                .put("question", current.pollQuestion.trim())
                .put("options", JSONArray(current.pollOptions.map(String::trim).filter(String::isNotBlank)))
            else null
            repository.publishDraft(
                current.draftId, current.title, effectiveBody, current.category, topics, mergedMediaPaths,
                current.attachments.map { it.toJson() }, current.seriesId.takeIf(String::isNotBlank),
                routeConfirmed = current.routeSource == "ai",
                submissionKey = submissionKey.takeIf { current.draftId == null },
                postKind = if (current.helpPost) "help" else "normal",
                poll = poll,
                appIds = current.linkedApps.map { it.id },
                bgmPath = current.bgmPath,
                bgmTitle = current.bgmTitle,
                bgmDurationSec = current.bgmDurationSec,
                mediaMeta = mediaMetaList,
            )
        }
    }

    private suspend fun saveDraftInternal(announce: Boolean = false): Boolean = saveMutex.withLock {
        mutableState.update { it.copy(saving = true, error = null) }
        val saved = persistLocalSnapshot()
        mutableState.update { it.copy(
            saving = false,
            error = if (saved) null else HeikaLocale.t("本机草稿保存失败，请重试"),
            notice = if (announce) if (saved) HeikaLocale.t("草稿已保存在此设备") else HeikaLocale.t("本机草稿保存失败，请重试") else it.notice,
        ) }
        saved
    }

    private suspend fun retryPendingDeletes() {
        val current = mutableState.value
        val postId = current.draftCloudId ?: return
        if (current.pendingDeletePaths.isEmpty()) return
        ensureSameAccount(current.accountId)
        var remaining = current.pendingDeletePaths
        var lastError: String? = null
        for (path in current.pendingDeletePaths) {
            try {
                repository.deleteUploadedImage(postId, path)
                remaining = remaining - path
            } catch (error: Exception) {
                if (error is CancellationException) throw error
                lastError = error.message
            }
        }
        mutableState.update { it.copy(pendingDeletePaths = remaining, notice = if (remaining.isNotEmpty()) HeikaLocale.t("图片已从编辑列表移除，服务器文件清理待重试：${lastError.orEmpty()}") else it.notice) }
        persistLocalSnapshot()
    }

    fun retryRemovedImageCleanup() = viewModelScope.launch(HeikaCoroutineGuard) { retryPendingDeletes() }

    /** 上传一个附件到服务端，成功后进入草稿列表。 */
    suspend fun addAttachment(name: String, mime: String, bytes: ByteArray, retrying: Boolean = false, uploadId: String = UUID.randomUUID().toString()) {
        val current = mutableState.value
        if (current.attachmentBusy) return
        val reservedRetries = retryAttachments.filterNot { retrying && it.bytes === bytes }
        if (current.attachments.size + reservedRetries.size >= 3) {
            mutableState.update { it.copy(attachmentError = "最多上传 3 个附件") }
            return
        }
        if (bytes.size > 30 * 1024 * 1024) {
            mutableState.update { it.copy(attachmentError = "单个附件不能超过 30 MB") }
            return
        }
        if (current.attachments.sumOf { it.size } + reservedRetries.sumOf { it.bytes.size.toLong() } + bytes.size > 50L * 1024 * 1024) {
            mutableState.update { it.copy(attachmentError = "附件合计不能超过 50 MB") }
            return
        }
        mutableState.update { it.copy(attachmentBusy = true, attachmentProgress = 0, attachmentError = null) }
        runCatching { repository.uploadAttachment(name, mime, bytes, uploadId) { progress -> mutableState.update { state -> state.copy(attachmentProgress = progress) } } }
            .onSuccess { data ->
                val path = data.optString("path")
                val unlimited = data.optBoolean("is_unlimited", false) || (data.has("remaining") && data.isNull("remaining"))
                val remaining = if (unlimited) -1 else data.optInt("remaining", -1)
                mutableState.update { state ->
                    state.copy(
                        attachmentBusy = false,
                        attachmentProgress = null,
                        attachmentRetryAvailable = false,
                        attachments = state.attachments + AttachmentDraft(
                            path = path,
                            name = data.optString("name").ifBlank { name },
                            size = data.optLong("size", bytes.size.toLong()),
                            mime = data.optString("mime").ifBlank { mime },
                        ),
                        attachmentQuota = if (unlimited) null else if (remaining >= 0) remaining else state.attachmentQuota,
                        attachmentQuotaUnlimited = unlimited || state.attachmentQuotaUnlimited,
                        attachmentQuotaFailed = false,
                    )
                }
                retryAttachments.removeAll { it.bytes === bytes }
                mutableState.update { it.copy(attachmentRetryAvailable = retryAttachments.isNotEmpty()) }
                persistLocalSnapshot()
            }
            .onFailure { error ->
                if (retryAttachments.none { it.bytes === bytes }) retryAttachments += RetryAttachment(name, mime, bytes, uploadId)
                mutableState.update { it.copy(attachmentBusy = false, attachmentProgress = null, attachmentRetryAvailable = true, attachmentError = error.message ?: HeikaLocale.t("附件上传失败")) }
            }
    }

    fun retryAttachmentUpload() = viewModelScope.launch(HeikaCoroutineGuard) {
        val pending = retryAttachments.firstOrNull() ?: return@launch
        addAttachment(pending.name, pending.mime, pending.bytes, retrying = true, uploadId = pending.uploadId)
    }

    fun clearAttachmentRetry() {
        retryAttachments.clear()
        mutableState.update { it.copy(attachmentRetryAvailable = false) }
    }

    fun removeAttachment(path: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val previous = mutableState.value.attachments
        mutableState.update { it.copy(attachments = it.attachments.filterNot { item -> item.path == path }) }
        runCatching { repository.deleteAttachment(path) }
            .onFailure {
                mutableState.update { state -> state.copy(attachments = previous, attachmentError = "移除失败，请稍后重试") }
            }
        refreshAttachmentQuota()
    }

    suspend fun attachmentPreviewUrl(item: AttachmentDraft): String = repository.attachmentUrl(item.path, item.name)

    fun refreshAttachmentQuota() = viewModelScope.launch(HeikaCoroutineGuard) {
        mutableState.update { it.copy(attachmentQuotaLoading = true, attachmentQuotaFailed = false) }
        val info = repository.attachmentQuota()
        if (info == null) {
            mutableState.update { it.copy(attachmentQuotaLoading = false, attachmentQuotaFailed = true) }
            return@launch
        }
        val unlimited = info.optBoolean("is_unlimited", false) || (info.has("remaining") && info.isNull("remaining"))
        val remaining = if (unlimited) null else info.optInt("remaining", 0).coerceAtLeast(0)
        mutableState.update {
            it.copy(
                attachmentQuotaLoading = false,
                attachmentQuotaFailed = false,
                attachmentQuotaUnlimited = unlimited,
                attachmentQuota = remaining,
            )
        }
    }

    fun clearAttachmentError() = mutableState.update { it.copy(attachmentError = null) }

    suspend fun generateAiWorkbench(mode: String, prompt: String, messages: List<Pair<String, String>>): String {
        val current = mutableState.value
        ensureSameAccount(current.accountId)
        return repository.aiWorkbench(mode, current.title, current.body, current.category, prompt, messages)
    }

    /** 点击发布后直接建立前台发布会话，不再将上传任务交给全局浮窗。 */
    fun requestPublish() = requestPublishInternal(skipBgmReminder = false)

    fun dismissBgmReminder() {
        mutableState.update { it.copy(showBgmReminder = false) }
    }

    fun confirmPublishWithoutBgm() {
        mutableState.update { it.copy(showBgmReminder = false, skipBgmReminderForCurrentSubmit = true) }
        requestPublishInternal(skipBgmReminder = true)
    }

    private fun shouldRemindBgm(current: PublishState): Boolean {
        if (current.channel == "ai") return false
        if (!current.bgmPath.isNullOrBlank() || current.bgmBusy) return false
        val activeItems = current.images.filter { item ->
            val p = item.path?.trim()
            p.isNullOrBlank() || p !in current.stagedRemoteDeletes
        }
        val hasImageOrLive = activeItems.any {
            it.kind == PendingMediaKind.IMAGE || it.kind == PendingMediaKind.LIVE_PHOTO
        }
        val hasLegacyVideo = current.video?.let { v ->
            val vp = v.path?.trim()
            v.uploading || (!vp.isNullOrBlank() && vp !in current.stagedRemoteDeletes) || !v.localFilePath.isNullOrBlank()
        } == true
        val hasFormalVideo = hasLegacyVideo || activeItems.any { it.kind == PendingMediaKind.VIDEO }
        return hasImageOrLive && !hasFormalVideo
    }

    private fun validateBeforePublish(current: PublishState): String? {
        val hasReadyVideo = current.video?.path != null || current.images.any { (it.kind == PendingMediaKind.VIDEO || it.kind == PendingMediaKind.LIVE_PHOTO) && it.path != null }
        val hasUploadingVideo = current.video?.uploading == true || current.images.any {
            it.kind == PendingMediaKind.VIDEO && (it.progress || it.uploadStatus == PendingUploadStatus.UPLOADING || it.uploadStatus == PendingUploadStatus.QUEUED)
        }
        val hasActiveMediaQueue = current.images.any {
            it.path == null && (it.progress || it.uploadStatus == PendingUploadStatus.UPLOADING || it.uploadStatus == PendingUploadStatus.QUEUED)
        }
        val unrecoverableError = current.images.any { it.error != null && it.localFilePath == null }
        val failedCount = current.images.count {
            it.path == null && (it.error != null || it.uploadStatus == PendingUploadStatus.FAILED || it.uploadStatus == PendingUploadStatus.TIMED_OUT)
        }
        return when {
            current.title.isBlank() -> HeikaLocale.t("标题不能为空")
            current.body.isBlank() && !hasReadyVideo -> HeikaLocale.t("正文内容不能为空")
            hasUploadingVideo -> HeikaLocale.t("视频正在上传中，请稍候")
            hasActiveMediaQueue -> HeikaLocale.t("仍有媒体正在上传队列中，请等待完成后再发布")
            current.category.isBlank() -> HeikaLocale.t("请选择内容分类")
            unrecoverableError -> HeikaLocale.t("请移除无法读取的媒体后重试")
            failedCount > 0 -> HeikaLocale.t("有 $failedCount 项媒体上传失败或超时，请重试或移除后再发布")
            current.channel == "community" && (current.pollQuestion.isNotBlank() || current.pollOptions.any { it.isNotBlank() }) &&
                (current.pollQuestion.isBlank() || current.pollOptions.map(String::trim).filter(String::isNotBlank).let { it.size < 2 || it.size > 4 }) -> HeikaLocale.t("投票需要填写问题，并设置 2–4 个选项")
            else -> null
        }
    }

    private fun requestPublishInternal(skipBgmReminder: Boolean) = viewModelScope.launch(HeikaCoroutineGuard) {
        var current = mutableState.value
        if (current.publishing || current.saving || current.attachmentBusy) return@launch
        val problem = validateBeforePublish(current)
        if (problem != null) {
            mutableState.update { it.copy(error = problem) }
            HeikaNoticeBus.show(problem, HeikaNoticeKind.ERROR)
            return@launch
        }
        if (!skipBgmReminder && !current.skipBgmReminderForCurrentSubmit && shouldRemindBgm(current)) {
            mutableState.update { it.copy(showBgmReminder = true, error = null) }
            return@launch
        }
        mutableState.update { it.copy(publishing = true, showBgmReminder = false, error = null, notice = null) }
        if (!current.revisionMode) resolveRoute(current)
        current = mutableState.value
        val routedProblem = validateBeforePublish(current)
        if (routedProblem != null) {
            mutableState.update { it.copy(publishing = false, error = routedProblem) }
            HeikaNoticeBus.show(routedProblem, HeikaNoticeKind.ERROR)
            return@launch
        }
        val fingerprint = publishFingerprint(current)
        val key = current.submissionKey.takeIf { current.submissionFingerprint == fingerprint } ?: UUID.randomUUID().toString()
        mutableState.update { it.copy(
            submissionKey = key,
            submissionFingerprint = fingerprint,
            submissionStarted = current.submissionStarted,
            outcome = null,
            publishing = true,
            error = null,
            notice = null,
        ) }
        current = mutableState.value
        if (!persistLocalSnapshot()) {
            mutableState.update { it.copy(publishing = false, error = HeikaLocale.t("本机草稿保存失败，请重试")) }
            return@launch
        }
        doPublish()
    }

    private fun doPublish() = viewModelScope.launch(HeikaCoroutineGuard) {
        if (!publishMutex.tryLock()) return@launch
        try {
            val current = mutableState.value
            saveJob?.cancel()
            if (current.pendingDeletePaths.isNotEmpty()) {
                retryPendingDeletes()
                if (mutableState.value.pendingDeletePaths.isNotEmpty()) {
                    mutableState.update { it.copy(error = HeikaLocale.t("已移除图片的服务器清理尚未确认，请联网重试后再提交")) }
                    return@launch
                }
            }
            when {
                current.title.isBlank() -> {
                    mutableState.update { it.copy(error = HeikaLocale.t("标题不能为空")) }
                    return@launch
                }
                current.body.isBlank() && current.video?.path == null && current.images.none { (it.kind == PendingMediaKind.VIDEO || it.kind == PendingMediaKind.LIVE_PHOTO) && it.path != null } -> {
                    mutableState.update { it.copy(error = HeikaLocale.t("正文内容不能为空")) }
                    return@launch
                }
                current.category.isBlank() -> {
                    mutableState.update { it.copy(error = HeikaLocale.t("请选择内容分类")) }
                    return@launch
                }
            }
            if (current.images.any { it.error != null && it.localFilePath == null }) {
                mutableState.update { it.copy(error = HeikaLocale.t("请移除无法读取的图片后重试")) }
                return@launch
            }
            mutableState.update { it.copy(publishing = true, error = null, notice = null) }
            val taskKey = PublishTaskCoordinator.start(current.title.ifBlank { "未命名作品" })
            var submissionAttempted = false
            runCatching {
                ensureSameAccount(current.accountId)
                val waiting = mutableState.value.images.count { it.path == null }
                PublishTaskCoordinator.stage(
                    if (waiting > 0) "等待图片上传（$waiting 张）" else "图片已就绪",
                    totalImages = current.images.size,
                    readyImages = current.images.count { it.path != null },
                    taskKey = taskKey,
                )
                val reporter = launch { reportPublishProgress(taskKey) }
                try {
                    current.images.filter { it.path == null }.forEach { image ->
                        val activeUpload = uploads.active(image.key)
                        if (activeUpload?.isActive == true) activeUpload.join()
                        val latestItem = mutableState.value.images.firstOrNull { it.key == image.key }
                        if (latestItem != null && latestItem.path == null) {
                            when (latestItem.kind) {
                                PendingMediaKind.LIVE_PHOTO -> uploadPendingLivePhoto(latestItem.key)
                                PendingMediaKind.VIDEO -> {
                                    val lf = latestItem.localFilePath?.let(::File)
                                    if (lf != null && lf.isFile) {
                                        uploadPendingVideo(
                                            latestItem.key,
                                            com.heika.nativeapp.core.data.BuildConfig.API_BASE_URL,
                                            latestItem.uploadId ?: UUID.randomUUID().toString(),
                                            latestItem.name,
                                            latestItem.mime ?: "video/mp4",
                                            lf,
                                        )
                                    }
                                }
                                PendingMediaKind.IMAGE -> uploadPendingImage(latestItem.key)
                            }
                        }
                    }
                } finally {
                    reporter.cancel()
                }
                PublishTaskCoordinator.stage(HeikaLocale.t("正在校验媒体"), readyImages = mutableState.value.images.count { it.path != null }, taskKey = taskKey)
                val latest = mutableState.value
                if (latest.images.any { it.path == null }) throw IOException(HeikaLocale.t("图片上传未完成，请检查网络后重试"))
                PublishTaskCoordinator.stage(HeikaLocale.t("正在提交内容"), percent = 92, taskKey = taskKey)
                val submissionKey = latest.submissionKey ?: throw IOException(HeikaLocale.t("提交编号未能保存，请重试"))
                mutableState.update { it.copy(submissionStarted = true) }
                if (!persistLocalSnapshot()) {
                    mutableState.update { it.copy(submissionStarted = false) }
                    throw IOException(HeikaLocale.t("提交状态未能保存在此设备，请检查存储空间后重试"))
                }
                submissionAttempted = true
                submitContent(mutableState.value, submissionKey)
            }
                .onSuccess { result ->
                    val stagedDeletesToFlush = mutableState.value.stagedRemoteDeletes
                    val postCloudId = mutableState.value.draftCloudId
                    if (stagedDeletesToFlush.isNotEmpty()) {
                        // 提交成功后再向服务端尽力清理暂存删除的远端图片/视频（待审修订仍引用旧文件时服务端可能返回 409，不阻塞成功态）
                        flushStagedRemoteDeletes(postCloudId, stagedDeletesToFlush)
                    }
                    clearLocalFiles(mutableState.value.images)
                    current.accountId?.let { repository.clearLocalPublishSnapshot(it, current.channel) }
                    needsServerSync = false
                    val serverStatus = result.optString("status").ifBlank { if (current.revisionMode) "published" else "pending_review" }
                    val reviewMode = result.optString("reviewMode").ifBlank { result.optString("review_mode") }
                    PublishTaskCoordinator.succeed(underReview = serverStatus == "pending_review" || result.has("pendingRevision"), taskKey = taskKey)
                    // 发布结果采用独立页面状态，避免把失败或审核中误认为成功。
                    val outcomeStatus = when {
                        result.has("pendingRevision") -> "PENDING_REVIEW"
                        serverStatus == "published" -> "PUBLISHED"
                        serverStatus == "rejected" || serverStatus == "hidden" -> "REJECTED"
                        else -> "PENDING_REVIEW"
                    }
                    mutableState.update { it.copy(
                        publishing = false,
                        serverStatus = serverStatus,
                        submissionStarted = false,
                        stagedRemoteDeletes = emptySet(),
                        notice = null,
                        outcome = PublishOutcome(outcomeStatus, outcomeMessage(outcomeStatus, reviewMode), result),
                    ) }
                }
                .onFailure { error ->
                    PublishTaskCoordinator.fail(error.message ?: HeikaLocale.t("提交失败，请重试"), taskKey = taskKey)
                    mutableState.update { it.copy(
                        publishing = false,
                        error = null,
                        submissionStarted = submissionAttempted,
                        outcome = PublishOutcome(
                            if (submissionAttempted) "UNKNOWN" else "FAILED",
                            if (submissionAttempted) "提交结果暂时无法确认，请先查询服务器状态。" else (error.message ?: HeikaLocale.t("提交失败，请检查网络后重试")),
                        ),
                    ) }
                    persistLocalSnapshot()
                    if (submissionAttempted) viewModelScope.launch(HeikaCoroutineGuard) { reconcilePublishOutcome(error) }
                }
        } finally {
            publishMutex.unlock()
        }
    }

    /** 发布结果页：关闭提示或清空编辑区，回到可继续创作的状态。 */
    fun consumePublishedOutcome(reset: Boolean) {
        val current = mutableState.value
        if (reset) viewModelScope.launch(HeikaCoroutineGuard) {
            clearLocalFiles(current.images)
            current.accountId?.let { repository.clearLocalPublishSnapshot(it, current.channel) }
        }
        mutableState.update { state ->
            if (reset) PublishState(
                accountId = state.accountId,
                categories = state.categories,
                aiResourceTypes = state.aiResourceTypes,
                seriesOptions = state.seriesOptions,
                category = state.categories.firstOrNull()?.name.orEmpty(),
                loading = false,
            ) else state.copy(outcome = null)
        }
    }

    fun returnToEditor() {
        mutableState.update { state ->
            if (state.outcome?.status !in setOf("FAILED", "REJECTED")) return@update state
            state.copy(
                outcome = null,
                submissionStarted = false,
                submissionKey = null,
                submissionFingerprint = null,
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) { persistLocalSnapshot() }
    }

    fun retryPublish() {
        mutableState.update { it.copy(outcome = null) }
        requestPublishInternal(skipBgmReminder = true)
    }

    fun checkPublishOutcome() = viewModelScope.launch(HeikaCoroutineGuard) {
        mutableState.update { current -> current.copy(outcome = current.outcome?.copy(checking = true)) }
        reconcilePublishOutcome(null)
    }

    private suspend fun reconcilePublishOutcome(cause: Throwable?) {
        val key = mutableState.value.submissionKey ?: return
        try {
            val result = repository.publishSubmissionStatus(key)
            val post = result.optJSONObject("post")
            if (post != null) {
                if (cause?.message?.contains("提交编号对应的内容已变化") == true) {
                    mutableState.update { it.copy(
                        publishing = false,
                        submissionStarted = false,
                        outcome = PublishOutcome("FAILED", HeikaLocale.t("服务器发现这次内容与已有提交不同。返回编辑后重新提交即可。")),
                    ) }
                    persistLocalSnapshot()
                    return
                }
                val status = when (post.optString("status")) {
                    "published" -> "PUBLISHED"
                    "rejected", "hidden" -> "REJECTED"
                    else -> "PENDING_REVIEW"
                }
                val reviewMode = post.optString("reviewMode")
                    .ifBlank { post.optString("review_mode") }
                    .ifBlank { result.optString("reviewMode") }
                    .ifBlank { result.optString("review_mode") }
                mutableState.update { it.copy(
                    publishing = false,
                    serverStatus = post.optString("status"),
                    submissionStarted = true,
                    outcome = PublishOutcome(status, outcomeMessage(status, reviewMode), post),
                ) }
            } else if (result.optString("status") == "processing") {
                mutableState.update { it.copy(
                    publishing = false,
                    submissionStarted = true,
                    outcome = PublishOutcome("UNKNOWN", HeikaLocale.t("服务器正在处理这次提交。可以安全重试，系统会继续同一条提交。")),
                ) }
            } else if (cause != null && isDefinitiveClientRejection(cause)) {
                mutableState.update { it.copy(
                    publishing = false,
                    submissionStarted = false,
                    outcome = PublishOutcome("FAILED", cause.message ?: HeikaLocale.t("服务器未接受这次提交，请修改后重试")),
                ) }
                persistLocalSnapshot()
            } else {
                mutableState.update { it.copy(
                    publishing = false,
                    submissionStarted = true,
                    outcome = PublishOutcome("UNKNOWN", HeikaLocale.t("暂未查到已完成的作品。可以查询或使用同一提交编号安全重试。")),
                ) }
            }
        } catch (_: Exception) {
            mutableState.update { it.copy(
                publishing = false,
                submissionStarted = true,
                outcome = PublishOutcome("UNKNOWN", HeikaLocale.t("网络暂时不可用，服务器结果尚未确认。请稍后查询或安全重试。")),
            ) }
        }
    }

    private fun isDefinitiveClientRejection(error: Throwable): Boolean {
        val code = Regex("HTTP (\\d{3})").find(error.message.orEmpty())?.groupValues?.getOrNull(1)?.toIntOrNull() ?: return false
        return code in 400..499 && code !in setOf(408, 425, 429)
    }

    private fun publishFingerprint(state: PublishState): String {
        val images = JSONArray().apply { state.images.forEach { put(JSONArray().put(it.key).put(it.name).put(it.kind.apiKind)) } }
        val attachments = JSONArray().apply { state.attachments.forEach { put(JSONArray().put(it.name).put(it.size).put(it.mime)) } }
        val canonical = JSONArray()
            .put(state.channel).put(state.title).put(state.body).put(state.category)
            .put(JSONArray(parseTopics(state.topicText))).put(state.seriesId).put(state.helpPost)
            .put(state.pollQuestion).put(JSONArray(state.pollOptions)).put(JSONArray(state.linkedApps.map { it.id }))
            .put(state.contentType).put(JSONObject(state.resourceData.toSortedMap()))
            .put(JSONArray(state.usageScenarios)).put(images).put(attachments)
        return MessageDigest.getInstance("SHA-256").digest(canonical.toString().toByteArray())
            .joinToString("") { "%02x".format(it) }
    }

    private fun outcomeMessage(status: String, reviewMode: String = ""): String = when {
        reviewMode == "manual" && status != "REJECTED" && status != "PUBLISHED" -> HeikaLocale.t("已提交管理员审核，通过后公开")
        status == "PUBLISHED" -> HeikaLocale.t("作品已公开展示。")
        status == "REJECTED" -> HeikaLocale.t("这篇内容未通过审核，可返回编辑后再次提交。")
        else -> HeikaLocale.t("内容已提交审核，通过后会按审核结果展示。")
    }

    /**
     * 发布进度上报：真实字节（图片本地文件大小 × 已上传比例），
     * 每 400ms 采样一次，同时算出瞬时速度。不制造假进度。
     */
    private suspend fun reportPublishProgress(taskKey: String) {
        var lastBytes = 0L
        var lastAt = System.currentTimeMillis()
        var speed = 0L
        while (true) {
            val images = mutableState.value.images
            var sent = 0L
            var total = 0L
            var ready = 0
            var failed = 0
            val rows = images.map { image ->
                val size = withContext(Dispatchers.IO) {
                    (image.localFilePath?.let { File(it).length() } ?: 0L) +
                        (image.localMotionFilePath?.let { File(it).length() } ?: 0L)
                }
                total += size
                when {
                    image.path != null -> { sent += size; ready += 1 }
                    image.error != null -> failed += 1
                    else -> sent += size * (image.progressPercent ?: 0) / 100
                }
                PublishTaskImageUi(
                    key = image.key,
                    name = image.name,
                    percent = image.progressPercent ?: if (image.path != null) 100 else 0,
                    state = when {
                        image.path != null || image.uploadStatus == PendingUploadStatus.DONE -> HeikaLocale.t("已完成")
                        image.uploadStatus == PendingUploadStatus.TIMED_OUT -> HeikaLocale.t("上传超时")
                        image.error != null || image.uploadStatus == PendingUploadStatus.FAILED -> HeikaLocale.t("上传失败")
                        image.progress || image.uploadStatus == PendingUploadStatus.UPLOADING -> HeikaLocale.t("上传中 ${image.progressPercent ?: 0}%")
                        else -> HeikaLocale.t("等待中")
                    },
                    failed = image.error != null || image.uploadStatus == PendingUploadStatus.FAILED || image.uploadStatus == PendingUploadStatus.TIMED_OUT,
                )
            }
            val now = System.currentTimeMillis()
            val elapsed = (now - lastAt).coerceAtLeast(1)
            if (sent >= lastBytes) speed = ((sent - lastBytes) * 1000 / elapsed + speed) / 2
            lastBytes = sent
            lastAt = now
            PublishTaskCoordinator.progress(
                sentBytes = sent,
                totalBytes = total,
                speedBps = speed,
                readyImages = ready,
                failedImages = failed,
                images = rows,
                taskKey = taskKey,
            )
            delay(400)
        }
    }

    private suspend fun clearLocalFiles(images: List<PendingImage>) = withContext(Dispatchers.IO) {
        val draftRoot = context.filesDir.canonicalPath + "/heika-drafts/"
        images.forEach { item ->
            listOfNotNull(item.localFilePath, item.localMotionFilePath).forEach { path ->
                val file = File(path)
                runCatching { if (file.canonicalPath.startsWith(draftRoot)) file.delete() }
            }
        }
    }

    private suspend fun ensureSameAccount(ownerId: String?) {
        val activeUserId = auth.current()?.userId
        if (ownerId == null || activeUserId != ownerId) throw IOException(HeikaLocale.t("账号已切换，请返回后重新打开发布页"))
    }

    data class PendingBgmPick(
        val uri: Uri,
        val fileName: String,
        val originalBytes: Long,
        val durationSec: Int,
        val originalSha256: String,
    )

    fun setBgmConsentReadOnlyOpen(open: Boolean) {
        mutableState.update { it.copy(bgmConsentReadOnlyOpen = open) }
    }

    fun refreshAudioConsent(onResult: ((Boolean) -> Unit)? = null) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            val accepted = fetchAudioConsentSync()
            onResult?.invoke(accepted)
        }
    }

    private suspend fun fetchAudioConsentSync(): Boolean {
        val status = runCatching { repository.audioConsentStatus() }.getOrNull()
        if (status != null) {
            val accepted = status.optBoolean("accepted", false) ||
                status.optBoolean("consented", false) ||
                status.optBoolean("signed", false)
            val acceptedAt = sequenceOf("accepted_at", "acceptedAt", "consented_at", "signed_at")
                .map { status.optString(it) }
                .firstOrNull { it.isNotBlank() && it != "null" }
            mutableState.update {
                it.copy(
                    bgmConsentAccepted = accepted,
                    bgmConsentAcceptedAt = acceptedAt,
                    bgmConsentChecked = true,
                )
            }
            return accepted
        }
        mutableState.update { it.copy(bgmConsentChecked = true) }
        return mutableState.value.bgmConsentAccepted
    }

    fun clearBgm() {
        mutableState.update { it.copy(bgmPath = null, bgmTitle = null, bgmDurationSec = null, bgmError = null, bgmProgress = 0) }
    }

    /** 选中音频后：流式 64KB 计算 SHA-256（不整包入内存）；若已签署版权声明直接走秒传校验，否则交由 UI 弹一次性声明框。 */
    fun preparePickedBgm(
        uri: Uri,
        onNeedConsent: (PendingBgmPick) -> Unit,
    ) {
        if (mutableState.value.bgmBusy) return
        mutableState.update { it.copy(bgmBusy = true, bgmProgress = 2, bgmError = null) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            val probed = runCatching {
                withContext(Dispatchers.IO) {
                    val cr = context.contentResolver
                    var displayName = "bgm.m4a"
                    var declaredSize = 0L
                    cr.query(
                        uri,
                        arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                        null,
                        null,
                        null,
                    )?.use { c ->
                        if (c.moveToFirst()) {
                            c.getString(0)?.takeIf(String::isNotBlank)?.let { displayName = it }
                            if (!c.isNull(1)) declaredSize = c.getLong(1)
                        }
                    }
                    if (declaredSize > com.heika.nativeapp.data.UploadedAudioResult.MAX_SOURCE_BYTES) {
                        error(HeikaLocale.t("原始音频不能超过 200 MB"))
                    }
                    val durationSec = runCatching {
                        val mmr = MediaMetadataRetriever()
                        try {
                            mmr.setDataSource(context, uri)
                            val ms = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
                            (ms / 1000L).toInt()
                        } finally {
                            mmr.release()
                        }
                    }.getOrDefault(0)
                    if (durationSec > com.heika.nativeapp.data.UploadedAudioResult.MAX_DURATION_SEC) {
                        error(HeikaLocale.t("音频时长不能超过 10 分钟"))
                    }
                    val digest = MessageDigest.getInstance("SHA-256")
                    val buf = ByteArray(65_536)
                    var totalBytes = 0L
                    cr.openInputStream(uri)?.use { input ->
                        while (true) {
                            val read = input.read(buf)
                            if (read <= 0) break
                            totalBytes += read
                            if (totalBytes > com.heika.nativeapp.data.UploadedAudioResult.MAX_SOURCE_BYTES) {
                                error(HeikaLocale.t("原始音频不能超过 200 MB"))
                            }
                            digest.update(buf, 0, read)
                        }
                    } ?: error(HeikaLocale.t("无法读取音频文件"))
                    if (totalBytes <= 0L) {
                        error(HeikaLocale.t("无法读取音频文件"))
                    }
                    val sha256 = digest.digest().joinToString("") { "%02x".format(it) }
                    PendingBgmPick(
                        uri = uri,
                        fileName = displayName,
                        originalBytes = if (declaredSize > 0L) declaredSize else totalBytes,
                        durationSec = durationSec,
                        originalSha256 = sha256,
                    )
                }
            }
            probed.onFailure { err ->
                val msg = err.message ?: HeikaLocale.t("无法读取所选音频")
                mutableState.update { it.copy(bgmBusy = false, bgmProgress = 0, bgmError = msg) }
                HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
            }.onSuccess { pick ->
                val alreadyAccepted = if (mutableState.value.bgmConsentChecked) {
                    mutableState.value.bgmConsentAccepted
                } else {
                    fetchAudioConsentSync()
                }
                if (alreadyAccepted) {
                    checkAndUploadBgmInternal(pick, consentText = null)
                } else {
                    mutableState.update { it.copy(bgmBusy = false, bgmProgress = 0) }
                    onNeedConsent(pick)
                }
            }
        }
    }

    /** 先走 SHA-256 秒传去重校验；未命中再校验 ≤15 MB 并流式读取上传。 */
    fun checkAndUploadBgm(
        pick: PendingBgmPick,
        consentText: String?,
    ) {
        if (mutableState.value.bgmBusy) return
        val cleanConsent = consentText?.trim()?.takeIf(String::isNotEmpty)
        if (cleanConsent != null && cleanConsent != com.heika.nativeapp.data.UploadedAudioResult.CONSENT_PHRASE) {
            val msg = "请手动输入「${com.heika.nativeapp.data.UploadedAudioResult.CONSENT_PHRASE}」"
            mutableState.update { it.copy(bgmError = msg) }
            HeikaNoticeBus.show(HeikaLocale.t(msg), HeikaNoticeKind.ERROR)
            return
        }
        mutableState.update { it.copy(bgmBusy = true, bgmProgress = 5, bgmError = null) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            checkAndUploadBgmInternal(pick, consentText = cleanConsent)
        }
    }

    private suspend fun checkAndUploadBgmInternal(
        pick: PendingBgmPick,
        consentText: String?,
    ) {
        runCatching {
            val reused = repository.checkAudioReuse(
                originalSha256 = pick.originalSha256,
                fileName = pick.fileName,
                fileSize = pick.originalBytes,
                durationSec = pick.durationSec,
                consentText = consentText,
                termsVersion = com.heika.nativeapp.data.UploadedAudioResult.TERMS_VERSION,
            )
            if (reused != null) {
                return@runCatching reused.copy(reused = true)
            }
            if (pick.originalBytes > com.heika.nativeapp.data.UploadedAudioResult.MAX_UPLOAD_BYTES) {
                error(HeikaLocale.t("音频体积超过 15 MB 上限，请先压缩为 MP3/M4A 后重试"))
            }
            mutableState.update { it.copy(bgmProgress = 12) }
            val bytes = withContext(Dispatchers.IO) {
                val maxBytes = com.heika.nativeapp.data.UploadedAudioResult.MAX_UPLOAD_BYTES
                val out = ByteArrayOutputStream()
                val buf = ByteArray(65_536)
                var total = 0L
                context.contentResolver.openInputStream(pick.uri)?.use { input ->
                    while (true) {
                        val read = input.read(buf)
                        if (read <= 0) break
                        total += read
                        if (total > maxBytes) {
                            error(HeikaLocale.t("音频体积超过 15 MB 上限，请先压缩为 MP3/M4A 后重试"))
                        }
                        out.write(buf, 0, read)
                    }
                } ?: error(HeikaLocale.t("无法读取音频文件"))
                out.toByteArray()
            }
            repository.uploadAudio(
                fileName = pick.fileName,
                bytes = bytes,
                originalBytes = pick.originalBytes,
                durationSec = pick.durationSec,
                originalSha256 = pick.originalSha256,
                consentText = consentText,
                termsVersion = com.heika.nativeapp.data.UploadedAudioResult.TERMS_VERSION,
                onProgress = { pct -> mutableState.update { it.copy(bgmProgress = pct) } },
            )
        }.onSuccess { res ->
            val msg = if (res.reused) {
                HeikaLocale.t("已复用相同音频，秒添加 ✓")
            } else {
                HeikaLocale.t("配乐已添加：${res.title}")
            }
            mutableState.update {
                it.copy(
                    bgmBusy = false,
                    bgmProgress = 100,
                    bgmPath = res.path,
                    bgmTitle = res.title.ifBlank { pick.fileName.substringBeforeLast('.') },
                    bgmDurationSec = res.durationSec,
                    bgmError = null,
                    bgmConsentAccepted = true,
                    bgmConsentChecked = true,
                    notice = msg,
                )
            }
            HeikaNoticeBus.show(msg, HeikaNoticeKind.SUCCESS)
        }.onFailure { err ->
            val msg = err.message ?: HeikaLocale.t("音频上传失败")
            mutableState.update {
                it.copy(
                    bgmBusy = false,
                    bgmProgress = 0,
                    bgmError = msg,
                )
            }
            HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
        }
    }

    fun uploadBgm(
        fileName: String,
        bytes: ByteArray,
        originalBytes: Long,
        durationSec: Int,
        consentText: String?,
        originalSha256: String? = null,
    ) {
        if (mutableState.value.bgmBusy) return
        val cleanConsent = consentText?.trim()?.takeIf(String::isNotEmpty)
        if (cleanConsent != null && cleanConsent != com.heika.nativeapp.data.UploadedAudioResult.CONSENT_PHRASE) {
            mutableState.update { it.copy(bgmError = "请手动输入「${com.heika.nativeapp.data.UploadedAudioResult.CONSENT_PHRASE}」") }
            return
        }
        if (originalBytes > com.heika.nativeapp.data.UploadedAudioResult.MAX_SOURCE_BYTES) {
            mutableState.update { it.copy(bgmError = "原始音频不能超过 200 MB") }
            return
        }
        if (bytes.size.toLong() > com.heika.nativeapp.data.UploadedAudioResult.MAX_UPLOAD_BYTES) {
            mutableState.update { it.copy(bgmError = "音频体积超过 15 MB 上限，请先压缩为 MP3/M4A 后重试") }
            return
        }
        if (durationSec > com.heika.nativeapp.data.UploadedAudioResult.MAX_DURATION_SEC) {
            mutableState.update { it.copy(bgmError = "音频时长不能超过 10 分钟") }
            return
        }
        mutableState.update { it.copy(bgmBusy = true, bgmProgress = 5, bgmError = null) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching {
                repository.uploadAudio(
                    fileName = fileName,
                    bytes = bytes,
                    originalBytes = originalBytes,
                    durationSec = durationSec,
                    originalSha256 = originalSha256,
                    consentText = cleanConsent,
                    termsVersion = com.heika.nativeapp.data.UploadedAudioResult.TERMS_VERSION,
                    onProgress = { pct -> mutableState.update { it.copy(bgmProgress = pct) } },
                )
            }.onSuccess { res ->
                val msg = if (res.reused) {
                    HeikaLocale.t("已复用相同音频，秒添加 ✓")
                } else {
                    HeikaLocale.t("配乐已添加：${res.title}")
                }
                mutableState.update {
                    it.copy(
                        bgmBusy = false,
                        bgmProgress = 100,
                        bgmPath = res.path,
                        bgmTitle = res.title.ifBlank { fileName.substringBeforeLast('.') },
                        bgmDurationSec = res.durationSec,
                        bgmError = null,
                        bgmConsentAccepted = true,
                        bgmConsentChecked = true,
                        notice = msg,
                    )
                }
            }.onFailure { err ->
                val msg = err.message ?: HeikaLocale.t("音频上传失败")
                mutableState.update {
                    it.copy(
                        bgmBusy = false,
                        bgmProgress = 0,
                        bgmError = msg,
                    )
                }
            }
        }
    }

    private suspend fun flushStagedRemoteDeletes(postId: String?, paths: Set<String>) = withContext(Dispatchers.IO) {
        val token = auth.currentToken()?.takeIf(String::isNotBlank) ?: return@withContext
        val jsonMediaType = "application/json; charset=utf-8".toMediaType()
        for (rawPath in paths) {
            runCatching {
                val cleanPath = rawPath.substringBefore('?').substringBefore('#')
                val fileName = cleanPath.substringAfterLast('/')
                val rawName = fileName.substringBeforeLast('.')
                val uploadId = rawName.removeSuffix("-motion").removeSuffix("-poster").removeSuffix("-960").removeSuffix("-480")
                val ext = fileName.substringAfterLast('.', "").lowercase()
                val mime = when (ext) {
                    "jpg", "jpeg" -> "image/jpeg"
                    "png" -> "image/png"
                    "webp" -> "image/webp"
                    "gif" -> "image/gif"
                    "mp4", "m4v", "mov" -> "video/mp4"
                    "webm" -> "video/webm"
                    else -> null
                } ?: return@runCatching
                val payload = JSONObject()
                    .put("upload_id", uploadId)
                    .put("file_type", mime)
                postId?.takeIf(String::isNotBlank)?.let { payload.put("post_id", it) }
                api.delete(
                    url = "${com.heika.nativeapp.core.data.BuildConfig.API_BASE_URL}/api/v1/media",
                    authorization = "Bearer $token",
                    body = payload.toString().toRequestBody(jsonMediaType),
                )
            }
        }
    }

    private fun parseTopics(raw: String): List<String> = raw.split(Regex("[\\s,，#]+" )).map(String::trim).filter(String::isNotBlank).distinct().take(5)

    private companion object {
        const val MAX_MEDIA_ITEMS = 9
        const val MAX_LIVE_DURATION_MS = 10_000L
        const val IMAGE_UPLOAD_TIMEOUT_MS = 45_000L
        const val LIVE_PHOTO_UPLOAD_TIMEOUT_MS = 60_000L
        const val UPLOAD_STALL_TIMEOUT_MS = 25_000L
        const val MAX_LIVE_VIDEO_BYTES = 30L * 1024L * 1024L
        const val MAX_LIVE_GIF_BYTES = 20L * 1024L * 1024L
        const val MAX_LIVE_COVER_DIMENSION = 2560
        const val MAX_LIVE_COVER_BYTES = 4L * 1024L * 1024L
        val VIDEO_EXTENSIONS = setOf("mp4", "webm", "mov", "m4v", "m3u8")
    }
}
