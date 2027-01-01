package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.AppCategory
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.DevAppItem
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaNoticeBus
import dagger.hilt.android.lifecycle.HiltViewModel
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

data class PublishChannelDraft(
    val type: String,
    val label: String,
    val url: String,
)

data class PublishPrecheckItem(
    val id: String,
    val title: String,
    val detail: String,
    val status: String, // "pass" | "warn" | "fail"
    val step: Int,
)

data class AppsPublishState(
    val loading: Boolean = true,
    val saving: Boolean = false,
    val uploadingImage: Boolean = false,
    val uploadingPackage: Boolean = false,
    val syncingGithub: Boolean = false,
    val syncingDraftToWeb: Boolean = false,
    val showChooser: Boolean = true,
    val viewMode: String = "step", // "step" | "all"
    val currentStep: Int = 1,
    val previewModalOpen: Boolean = false,
    val developerName: String = "黑卡开发者",
    val categories: List<AppCategory> = emptyList(),
    val existingApps: List<DevAppItem> = emptyList(),
    val hasLocalDraft: Boolean = false,
    val localDraftName: String = "",
    val localDraftTime: String = "",
    // Step 1: 定位
    val appId: String? = null,
    val name: String = "",
    val tagline: String = "",
    val categoryId: String = "",
    val tags: List<String> = emptyList(),
    val openSourceMode: String = "closed", // "closed" | "osi" | "custom"
    val license: String = "MIT",
    // Step 2: 视觉
    val iconUrl: String? = null,
    val coverUrl: String? = null,
    val screenshots: List<String> = emptyList(),
    val description: String = "",
    val features: List<String> = emptyList(),
    val privacySummary: String = "",
    // Step 3: 渠道与版本
    val channels: List<PublishChannelDraft> = listOf(
        PublishChannelDraft("web_app", HeikaLocale.t("Web 在线体验"), ""),
    ),
    val githubRepoUrl: String = "",
    val versionName: String = "1.0.0",
    val targetPlatforms: String = "Web / 跨平台",
    val minOs: String = "",
    val changelog: String = "",
    val pricingType: String = "free",
    val priceCoins: Int = 0,
    val videoUrl: String = "",
    val packageFileId: String? = null,
    val packageFileName: String? = null,
    val iconCandidates: List<String> = emptyList(),
    val lastImageCompressInfo: String? = null,
) {
    val isOpenSource: Boolean get() = openSourceMode != "closed"

    fun computePrecheck(): Pair<Int, List<PublishPrecheckItem>> {
        var score = 100
        val items = mutableListOf<PublishPrecheckItem>()

        val nameOk = name.trim().length >= 2 && tagline.trim().length >= 6
        if (!nameOk) score -= 22
        items += PublishPrecheckItem(
            id = "basic",
            title = HeikaLocale.t("名称与一句话简介"),
            detail = if (nameOk) HeikaLocale.t("名称与亮点描述完整清晰") else HeikaLocale.t("应用名称至少 2 字，简介至少 6 字"),
            status = if (nameOk) "pass" else "fail",
            step = 1,
        )

        val sensitiveWords = listOf(HeikaLocale.t("破解"), HeikaLocale.t("外挂"), HeikaLocale.t("盗版"), HeikaLocale.t("色情"), HeikaLocale.t("赌博"))
        val fullText = "$name $tagline $description"
        val hit = sensitiveWords.firstOrNull { fullText.contains(it, ignoreCase = true) }
        if (hit != null) score -= 35
        items += PublishPrecheckItem(
            id = "compliance",
            title = HeikaLocale.t("合规与敏感词检测"),
            detail = if (hit == null) HeikaLocale.t("未命中违禁与高风险关键词") else HeikaLocale.t("检测到敏感词：$hit"),
            status = if (hit == null) "pass" else "fail",
            step = 1,
        )

        val visualOk = !iconUrl.isNullOrBlank() || screenshots.isNotEmpty() || !coverUrl.isNullOrBlank()
        if (!visualOk) score -= 18
        items += PublishPrecheckItem(
            id = "visual",
            title = HeikaLocale.t("图标与多图预览"),
            detail = if (visualOk) HeikaLocale.t("已配置应用视觉素材") else HeikaLocale.t("缺少应用图标或展示截图"),
            status = if (visualOk) "pass" else "fail",
            step = 2,
        )

        val validChannels = channels.count { it.url.trim().startsWith("http") } + if (packageFileId != null) 1 else 0
        if (validChannels == 0) score -= 18
        items += PublishPrecheckItem(
            id = "channel",
            title = HeikaLocale.t("分发渠道与链接校验"),
            detail = if (validChannels > 0) HeikaLocale.t("已校验 $validChannels 个安全分发入口") else "请至少填写 1 个有效分发地址或上传托管包",
            status = if (validChannels > 0) "pass" else "fail",
            step = 3,
        )

        val hasExt = channels.any { it.url.trim().isNotBlank() } && packageFileId == null
        if (hasExt) score -= 8
        items += PublishPrecheckItem(
            id = "integrity",
            title = HeikaLocale.t("包体安全与完整性"),
            detail = if (!hasExt) HeikaLocale.t("包体或官方托管校验通过") else HeikaLocale.t("外链分发建议补充演示视频或托管安装包以便用户核验"),
            status = if (!hasExt) "pass" else "warn",
            step = 3,
        )

        return score.coerceIn(0, 100) to items
    }
}

@HiltViewModel
class AppsPublishViewModel @Inject constructor(
    private val repo: AppsRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(AppsPublishState())
    val state: StateFlow<AppsPublishState> = _state.asStateFlow()

    private val draftPrefsName = "heika_apps_publish_draft_v1"
    private val draftJsonKey = "draft_json"

    fun init(editAppId: String?, context: Context) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(loading = true, appId = editAppId) }
            val prefs = context.getSharedPreferences(draftPrefsName, Context.MODE_PRIVATE)
            val savedRaw = prefs.getString(draftJsonKey, null)
            val localObj = savedRaw?.let { runCatching { JSONObject(it) }.getOrNull() }
            val cloudObj = runCatching { repo.getCloudDraft() }.getOrNull()
            val localTs = localObj?.optLong("updatedAtMs", 0L) ?: 0L
            val cloudTs = cloudObj?.optLong("updatedAtMs", 0L) ?: 0L
            val savedObj = when {
                cloudObj != null && hasDraftContent(cloudObj) && (localObj == null || !hasDraftContent(localObj) || cloudTs > localTs) -> {
                    val normalized = normalizeDraftForLocal(cloudObj, cloudTs)
                    prefs.edit().putString(draftJsonKey, normalized.toString()).apply()
                    normalized
                }
                localObj != null && hasDraftContent(localObj) -> {
                    if (cloudObj == null || localTs > cloudTs) {
                        val ts = if (localTs > 0L) localTs else System.currentTimeMillis()
                        runCatching { repo.saveCloudDraft(localObj, ts) }
                    }
                    localObj
                }
                else -> localObj ?: cloudObj
            }
            val hasDraft = savedObj != null && hasDraftContent(savedObj)

            runCatching { repo.workspaceData() }.onSuccess { ws ->
                val existing = editAppId?.let { id -> ws.apps.firstOrNull { it.id == id } }
                _state.update { s ->
                    val base = s.copy(
                        loading = false,
                        developerName = ws.developer?.name?.ifBlank { "黑卡开发者" } ?: HeikaLocale.t("黑卡开发者"),
                        categories = ws.categories,
                        existingApps = ws.apps,
                        hasLocalDraft = hasDraft,
                        localDraftName = savedObj?.optString("name").orEmpty().ifBlank { savedObj?.optString("appName").orEmpty().ifBlank { "未命名草稿" } },
                        localDraftTime = savedObj?.optString("savedAt").orEmpty().ifBlank { formatDraftTime(savedObj?.optLong("updatedAtMs", 0L) ?: 0L) },
                        showChooser = editAppId.isNullOrBlank(),
                    )
                    if (existing != null) applyExistingToState(base, existing) else base.copy(
                        categoryId = ws.categories.firstOrNull()?.id.orEmpty(),
                    )
                }
            }.onFailure {
                _state.update {
                    it.copy(
                        loading = false,
                        hasLocalDraft = hasDraft,
                        localDraftName = savedObj?.optString("name").orEmpty().ifBlank { savedObj?.optString("appName").orEmpty().ifBlank { "未命名草稿" } },
                        localDraftTime = savedObj?.optString("savedAt").orEmpty().ifBlank { formatDraftTime(savedObj?.optLong("updatedAtMs", 0L) ?: 0L) },
                        showChooser = editAppId.isNullOrBlank(),
                    )
                }
            }
        }
    }

    private fun applyExistingToState(base: AppsPublishState, app: DevAppItem): AppsPublishState {
        val rev = app.latestRevision
        val ver = app.versions.firstOrNull { it.latest } ?: app.versions.firstOrNull()
        val chs = app.channels.map {
            PublishChannelDraft(
                type = it.type,
                label = it.label.ifBlank { defaultChannelLabel(it.type) },
                url = it.url.orEmpty(),
            )
        }.ifEmpty { listOf(PublishChannelDraft("web_app", HeikaLocale.t("Web 在线体验"), "")) }

        return base.copy(
            showChooser = false,
            appId = app.id,
            name = rev?.name.orEmpty(),
            tagline = rev?.tagline.orEmpty(),
            description = rev?.description.orEmpty(),
            categoryId = app.categoryId ?: base.categories.firstOrNull()?.id.orEmpty(),
            pricingType = app.pricingType,
            openSourceMode = if (!app.isOpenSource) "closed" else if (app.license in listOf("MIT", "Apache-2.0", "GPL-3.0")) "osi" else "custom",
            license = app.license ?: "MIT",
            iconUrl = rev?.iconUrl,
            coverUrl = rev?.coverUrl,
            channels = chs,
            versionName = ver?.name ?: "1.0.0",
            changelog = ver?.changelog.orEmpty(),
        )
    }

    fun update(block: (AppsPublishState) -> AppsPublishState) = _state.update(block)

    fun startBlank() {
        _state.update {
            AppsPublishState(
                loading = false,
                showChooser = false,
                developerName = it.developerName,
                categories = it.categories,
                existingApps = it.existingApps,
                hasLocalDraft = it.hasLocalDraft,
                localDraftName = it.localDraftName,
                localDraftTime = it.localDraftTime,
                categoryId = it.categories.firstOrNull()?.id.orEmpty(),
            )
        }
    }

    fun editExisting(app: DevAppItem) {
        _state.update { applyExistingToState(it, app) }
    }

    fun applyDemoTemplate() {
        _state.update {
            it.copy(
                showChooser = false,
                currentStep = 1,
                name = "墨匣笔记 · 示例",
                tagline = "本地优先的双向链接与极简 Markdown 工作台",
                tags = listOf(HeikaLocale.t("效率工具"), HeikaLocale.t("本地优先"), HeikaLocale.t("开源免费")),
                openSourceMode = "osi",
                license = "MIT",
                description = HeikaLocale.t("## 核心工作流\n- 本地文件直读直写，离线可用\n- 双向链接与毫秒级全文检索\n- 支持一键导出整洁排版与静态站点"),
                features = listOf(HeikaLocale.t("纯本地 Markdown 存储"), HeikaLocale.t("实时大纲导航与双链图谱"), HeikaLocale.t("暗夜画廊沉浸阅读")),
                privacySummary = HeikaLocale.t("全部笔记数据默认存储在用户本地设备，不上传云端。"),
                channels = listOf(
                    PublishChannelDraft("web_app", HeikaLocale.t("Web 在线体验"), "https://heika.cloud/apps"),
                    PublishChannelDraft("github", HeikaLocale.t("GitHub 开源仓库"), "https://github.com/heika-dev/inkbox"),
                ),
                versionName = "1.0.0",
                changelog = "首发版本，支持本地文档读写、双链检索与暗夜画廊主题。",
            )
        }
        HeikaNoticeBus.show(HeikaLocale.t("已填入示范模板"))
    }

    fun restoreLocalDraft(context: Context) {
        val prefs = context.getSharedPreferences(draftPrefsName, Context.MODE_PRIVATE)
        val raw = prefs.getString(draftJsonKey, null) ?: return
        val obj = runCatching { JSONObject(raw) }.getOrNull() ?: return
        val tagsArr = obj.optJSONArray("tags")
        val featsArr = obj.optJSONArray("features")
        val shotsArr = obj.optJSONArray("screenshots")
        val chArr = obj.optJSONArray("channels")
        val tags = buildList {
            if (tagsArr != null) for (i in 0 until tagsArr.length()) add(tagsArr.optString(i))
        }.filter { it.isNotBlank() }
        val features = buildList {
            if (featsArr != null) for (i in 0 until featsArr.length()) add(featsArr.optString(i))
        }.filter { it.isNotBlank() }
        val shots = buildList {
            if (shotsArr != null) for (i in 0 until shotsArr.length()) add(shotsArr.optString(i))
        }.filter { it.isNotBlank() }
        val channels = buildList {
            if (chArr != null) {
                for (i in 0 until chArr.length()) {
                    val c = chArr.optJSONObject(i) ?: continue
                    add(PublishChannelDraft(c.optString("type"), c.optString("label"), c.optString("url")))
                }
            }
        }.ifEmpty { listOf(PublishChannelDraft("web_app", HeikaLocale.t("Web 在线体验"), "")) }

        _state.update {
            it.copy(
                showChooser = false,
                name = obj.optString("name"),
                tagline = obj.optString("tagline"),
                categoryId = obj.optString("categoryId").ifBlank { it.categoryId },
                tags = tags,
                openSourceMode = obj.optString("openSourceMode", "closed"),
                license = obj.optString("license", "MIT"),
                iconUrl = obj.optString("iconUrl").takeIf { v -> v.isNotBlank() },
                coverUrl = obj.optString("coverUrl").takeIf { v -> v.isNotBlank() },
                screenshots = shots,
                description = obj.optString("description"),
                features = features,
                privacySummary = obj.optString("privacySummary"),
                channels = channels,
                versionName = obj.optString("versionName", "1.0.0"),
                targetPlatforms = obj.optString("targetPlatforms", "Web / 跨平台"),
                minOs = obj.optString("minOs"),
                changelog = obj.optString("changelog"),
                pricingType = obj.optString("pricingType", "free"),
                videoUrl = obj.optString("videoUrl"),
            )
        }
        HeikaNoticeBus.show(HeikaLocale.t("已恢复本机草稿"))
    }

    private fun hasDraftContent(obj: JSONObject): Boolean {
        val name = obj.optString("name").ifBlank { obj.optString("appName") }
        val tagline = obj.optString("tagline").ifBlank { obj.optString("appTagline") }
        val desc = obj.optString("description").ifBlank { obj.optString("appDesc") }
        return name.isNotBlank() || tagline.isNotBlank() || desc.isNotBlank()
    }

    private fun formatDraftTime(ts: Long): String {
        if (ts <= 0L) return ""
        return SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(ts))
    }

    private fun normalizeDraftForLocal(raw: JSONObject, updatedAtMs: Long): JSONObject {
        val ts = if (updatedAtMs > 0L) updatedAtMs else raw.optLong("updatedAtMs", System.currentTimeMillis())
        val name = raw.optString("name").ifBlank { raw.optString("appName") }
        val tagline = raw.optString("tagline").ifBlank { raw.optString("appTagline") }
        val description = raw.optString("description").ifBlank { raw.optString("appDesc") }
        val iconUrl = raw.optString("iconUrl").ifBlank { raw.optString("appIconUrl") }
        val coverUrl = raw.optString("coverUrl").ifBlank { raw.optString("appCoverUrl") }
        val videoUrl = raw.optString("videoUrl").ifBlank { raw.optString("appVideoUrl") }
        val categoryId = raw.optString("categoryId").ifBlank { raw.optString("appCategoryId") }
        val pricingType = raw.optString("pricingType").ifBlank { raw.optString("appPricing", "free") }
        val license = raw.optString("license").ifBlank { raw.optString("appLicense", "MIT") }
        val versionName = raw.optString("versionName").ifBlank { raw.optString("appVersionName", "1.0.0") }
        val changelog = raw.optString("changelog").ifBlank { raw.optString("appChangelog") }
        val privacySummary = raw.optString("privacySummary").ifBlank { raw.optString("appPrivacySummary") }
        val savedAt = raw.optString("savedAt").ifBlank { formatDraftTime(ts) }
        val out = JSONObject(raw.toString())
        out.put("updatedAtMs", ts)
        out.put("savedAt", savedAt)
        out.put("name", name)
        out.put("tagline", tagline)
        out.put("description", description)
        out.put("iconUrl", iconUrl)
        out.put("coverUrl", coverUrl)
        out.put("videoUrl", videoUrl)
        out.put("categoryId", categoryId)
        out.put("pricingType", pricingType)
        out.put("license", license)
        out.put("versionName", versionName)
        out.put("changelog", changelog)
        out.put("privacySummary", privacySummary)
        return out
    }

    fun prepareWebPublish(context: Context, webPath: String, onReady: (String) -> Unit) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(syncingDraftToWeb = true) }
            try {
                val prefs = context.getSharedPreferences(draftPrefsName, Context.MODE_PRIVATE)
                val savedRaw = prefs.getString(draftJsonKey, null)
                val localObj = savedRaw?.let { runCatching { JSONObject(it) }.getOrNull() }
                if (localObj != null && hasDraftContent(localObj)) {
                    val ts = localObj.optLong("updatedAtMs", 0L).takeIf { it > 0L } ?: System.currentTimeMillis()
                    localObj.put("updatedAtMs", ts)
                    runCatching { repo.saveCloudDraft(localObj, ts) }
                }
            } finally {
                _state.update { it.copy(syncingDraftToWeb = false) }
            }
            onReady(webPath)
        }
    }

    fun saveLocalDraft(context: Context) {
        val s = _state.value
        val nowMs = System.currentTimeMillis()
        val nowStr = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(nowMs))
        val obj = JSONObject()
            .put("updatedAtMs", nowMs)
            .put("savedAt", nowStr)
            .put("name", s.name)
            .put("tagline", s.tagline)
            .put("categoryId", s.categoryId)
            .put("tags", JSONArray(s.tags))
            .put("openSourceMode", s.openSourceMode)
            .put("license", s.license)
            .put("iconUrl", s.iconUrl ?: "")
            .put("coverUrl", s.coverUrl ?: "")
            .put("screenshots", JSONArray(s.screenshots))
            .put("description", s.description)
            .put("features", JSONArray(s.features))
            .put("privacySummary", s.privacySummary)
            .put("channels", JSONArray().apply {
                s.channels.forEach { ch ->
                    put(JSONObject().put("type", ch.type).put("label", ch.label).put("url", ch.url))
                }
            })
            .put("versionName", s.versionName)
            .put("targetPlatforms", s.targetPlatforms)
            .put("minOs", s.minOs)
            .put("changelog", s.changelog)
            .put("pricingType", s.pricingType)
            .put("videoUrl", s.videoUrl)

        context.getSharedPreferences(draftPrefsName, Context.MODE_PRIVATE)
            .edit()
            .putString(draftJsonKey, obj.toString())
            .apply()
        _state.update {
            it.copy(
                hasLocalDraft = s.name.isNotBlank(),
                localDraftName = s.name,
                localDraftTime = nowStr,
            )
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.saveCloudDraft(obj, nowMs) }
        }
        HeikaNoticeBus.show(HeikaLocale.t("草稿已同步保存 ($nowStr)"))
    }

    fun uploadImage(
        target: String,
        fileName: String,
        mimeType: String,
        bytes: ByteArray,
        compressNote: String? = null,
    ) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(uploadingImage = true, lastImageCompressInfo = compressNote ?: it.lastImageCompressInfo) }
            runCatching { repo.uploadAppImage(fileName, mimeType, bytes) }
                .onSuccess { url ->
                    _state.update { s ->
                        when (target) {
                            "icon" -> s.copy(uploadingImage = false, iconUrl = url, lastImageCompressInfo = compressNote ?: s.lastImageCompressInfo)
                            "cover" -> s.copy(uploadingImage = false, coverUrl = url, lastImageCompressInfo = compressNote ?: s.lastImageCompressInfo)
                            else -> s.copy(
                                uploadingImage = false,
                                screenshots = (s.screenshots + url).distinct().take(8),
                                lastImageCompressInfo = compressNote ?: s.lastImageCompressInfo,
                            )
                        }
                    }
                    val suffix = if (!compressNote.isNullOrBlank()) "（$compressNote）" else ""
                    HeikaNoticeBus.show(
                        when (target) {
                            "icon" -> HeikaLocale.t("图标上传成功$suffix")
                            "cover" -> HeikaLocale.t("封面上传成功$suffix")
                            else -> HeikaLocale.t("展示截图已添加$suffix")
                        },
                    )
                }
                .onFailure { err ->
                    _state.update { it.copy(uploadingImage = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("图片上传失败"))
                }
        }
    }

    fun uploadMotionShot(
        context: Context,
        uri: android.net.Uri,
        fileName: String,
        mimeType: String,
    ) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(uploadingImage = true, lastImageCompressInfo = "正在转码压缩为轻量动图 MP4…") }
            HeikaNoticeBus.show(HeikaLocale.t("正在压缩并转码为轻量循环 MP4…"))
            runCatching { repo.uploadAppMotionMedia(context, uri, fileName, mimeType) }
                .onSuccess { (url, note) ->
                    _state.update { s ->
                        s.copy(
                            uploadingImage = false,
                            screenshots = (s.screenshots + url).distinct().take(8),
                            lastImageCompressInfo = note,
                        )
                    }
                    HeikaNoticeBus.show(HeikaLocale.t("动图展示已添加（$note）"))
                }
                .onFailure { err ->
                    _state.update { it.copy(uploadingImage = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("动图/视频上传失败"))
                }
        }
    }

    fun selectIconCandidate(url: String) {
        if (url.isBlank()) return
        _state.update { it.copy(iconUrl = url) }
        HeikaNoticeBus.show(HeikaLocale.t("已设为应用图标"))
    }

    fun uploadPackage(fileName: String, mimeType: String, bytes: ByteArray) {
        val currentAppId = _state.value.appId
        if (currentAppId.isNullOrBlank()) {
            HeikaNoticeBus.show(HeikaLocale.t("请先点击底部「存草稿」生成应用记录，再上传托管安装包"))
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(uploadingPackage = true) }
            runCatching { repo.uploadAppPackage(currentAppId, null, fileName, mimeType, bytes) }
                .onSuccess { json ->
                    val fileId = json.optString("id").ifBlank { json.optString("fileId") }
                    _state.update {
                        it.copy(
                            uploadingPackage = false,
                            packageFileId = fileId.ifBlank { "uploaded" },
                            packageFileName = fileName,
                        )
                    }
                    HeikaNoticeBus.show(HeikaLocale.t("托管安装包上传成功"))
                }
                .onFailure { err ->
                    _state.update { it.copy(uploadingPackage = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("安装包上传失败"))
                }
        }
    }


    /**
     * 智能粘贴识别自动填表：
     * - GitHub 仓库链接沿用原有 GitHub AI 导入流程；
     * - 普通官网链接调用 `POST /api/v1/apps/inspect-url`，仅填充当前为空的字段（不覆盖手填内容），
     *   并保留 `iconCandidates`（最多 6 个）供用户点选图标。
     */
    fun inspectSmartUrl(useAi: Boolean = true, mirrorImages: Boolean = false) {
        val raw = _state.value.githubRepoUrl.trim()
        if (raw.isBlank() || (!raw.startsWith("http://", true) && !raw.startsWith("https://", true))) {
            HeikaNoticeBus.show(HeikaLocale.t("请输入有效的 http/https 链接"))
            return
        }
        val isGithub = Regex("github\\.com/([^/\\s]+)/([^/\\s?#]+)", RegexOption.IGNORE_CASE).containsMatchIn(raw)
        if (isGithub) {
            syncGithubRepo(useAi = useAi, mirrorImages = mirrorImages)
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(syncingGithub = true) }
            runCatching { repo.inspectAppUrl(raw) }
                .onSuccess { obj ->
                    val name = obj.optString("name").takeIf { it.isNotBlank() && it != "null" }
                    val tagline = obj.optString("tagline").takeIf { it.isNotBlank() && it != "null" }
                    val lic = obj.optString("license").takeIf { it.isNotBlank() && it != "null" }
                    val versionName = obj.optString("versionName").takeIf { it.isNotBlank() && it != "null" }
                    val coverUrl = obj.optString("coverUrl").takeIf { it.isNotBlank() && it != "null" }
                    val tagsArr = obj.optJSONArray("tags")
                    val tags = if (tagsArr != null) {
                        (0 until tagsArr.length()).mapNotNull { tagsArr.optString(it).takeIf { s -> s.isNotBlank() } }.take(6)
                    } else emptyList()
                    val iconsArr = obj.optJSONArray("iconCandidates")
                    val icons = if (iconsArr != null) {
                        (0 until iconsArr.length())
                            .mapNotNull { iconsArr.optString(it).takeIf { s -> s.startsWith("http", true) } }
                            .distinct()
                            .take(6)
                    } else emptyList()
                    val chArr = obj.optJSONArray("channels")
                    val parsedChannels = if (chArr != null) {
                        (0 until chArr.length()).mapNotNull { idx ->
                            val c = chArr.optJSONObject(idx) ?: return@mapNotNull null
                            val url = c.optString("url").trim()
                            if (url.isBlank()) null else PublishChannelDraft(
                                type = c.optString("channelType", "web_app").ifBlank { "web_app" },
                                label = c.optString("label", "官方网站").ifBlank { "官方网站" },
                                url = url,
                            )
                        }
                    } else emptyList()

                    var filledCount = 0
                    _state.update { s ->
                        val nextName = if (s.name.isBlank() && name != null) { filledCount++; name } else s.name
                        val nextTagline = if (s.tagline.isBlank() && tagline != null) { filledCount++; tagline } else s.tagline
                        val nextVersion = if ((s.versionName.isBlank() || s.versionName == "1.0.0") && versionName != null) { filledCount++; versionName } else s.versionName
                        val nextLic = if (lic != null && s.openSourceMode == "closed") { filledCount++; lic } else s.license
                        val nextOpenSource = if (lic != null && s.openSourceMode == "closed") {
                            if (lic in listOf("MIT", "Apache-2.0", "GPL-3.0", "BSD-3-Clause")) "osi" else "custom"
                        } else s.openSourceMode
                        val nextTags = if (s.tags.isEmpty() && tags.isNotEmpty()) { filledCount++; tags } else s.tags
                        val nextCover = if (s.coverUrl.isNullOrBlank() && coverUrl != null) { filledCount++; coverUrl } else s.coverUrl
                        val allChannelsEmpty = s.channels.all { it.url.isBlank() }
                        val nextChannels = if (allChannelsEmpty && parsedChannels.isNotEmpty()) {
                            filledCount++
                            parsedChannels
                        } else {
                            val existingUrls = s.channels.map { it.url.trim() }.toSet()
                            val toAdd = parsedChannels.filter { it.url.trim() !in existingUrls }
                            if (allChannelsEmpty && toAdd.isNotEmpty()) {
                                filledCount++
                                toAdd
                            } else s.channels
                        }
                        s.copy(
                            syncingGithub = false,
                            name = nextName,
                            tagline = nextTagline,
                            versionName = nextVersion,
                            license = nextLic,
                            openSourceMode = nextOpenSource,
                            tags = nextTags,
                            coverUrl = nextCover,
                            channels = nextChannels,
                            iconCandidates = icons,
                        )
                    }
                    val iconHint = if (icons.isNotEmpty()) "，发现 ${icons.size} 个候选图标" else ""
                    HeikaNoticeBus.show(
                        if (filledCount > 0) HeikaLocale.t("已自动填入 $filledCount 项空字段$iconHint")
                        else if (icons.isNotEmpty()) "未改动已有内容$iconHint"
                        else "识别完成，未发现可自动填入的新字段",
                    )
                }
                .onFailure { err ->
                    _state.update { it.copy(syncingGithub = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("网页链接识别失败"))
                }
        }
    }

    fun syncGithubRepo(useAi: Boolean = true, mirrorImages: Boolean = true) {
        val raw = _state.value.githubRepoUrl.trim()
        val match = Regex("github\\.com/([^/\\s]+)/([^/\\s?#]+)").find(raw)
        if (match == null) {
            HeikaNoticeBus.show(HeikaLocale.t("请输入有效的 GitHub 仓库地址"))
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(syncingGithub = true) }
            runCatching { repo.aiRepostGithub(raw, useAi = useAi, mirrorImages = mirrorImages) }
                .onSuccess { obj ->
                    val name = obj.optString("name").takeIf { it.isNotBlank() }
                    val tagline = obj.optString("tagline").takeIf { it.isNotBlank() }
                    val desc = obj.optString("description").takeIf { it.isNotBlank() }
                    val lic = obj.optString("license").takeIf { it.isNotBlank() && it != "null" }
                    val iconUrl = obj.optString("iconUrl").takeIf { it.isNotBlank() && it != "null" }
                    val coverUrl = obj.optString("coverUrl").takeIf { it.isNotBlank() && it != "null" }
                    val versionName = obj.optString("versionName").takeIf { it.isNotBlank() }
                    val changelog = obj.optString("changelog").takeIf { it.isNotBlank() }
                    val categoryId = obj.optString("categoryId").takeIf { it.isNotBlank() && it != "null" }
                    val privacySummary = obj.optString("privacySummary").takeIf { it.isNotBlank() && it != "null" }
                    val aiEnriched = obj.optBoolean("aiEnriched", false)
                    val mirrored = obj.optInt("mirroredImages", 0)
                    val dupSlug = obj.optJSONObject("duplicate")?.optString("slug").orEmpty()
                    val tagsArr = obj.optJSONArray("tags")
                    val tags = if (tagsArr != null) {
                        (0 until tagsArr.length()).mapNotNull { tagsArr.optString(it).takeIf { s -> s.isNotBlank() } }.take(8)
                    } else emptyList()
                    val shotsArr = obj.optJSONArray("screenshots")
                    val shots = if (shotsArr != null) {
                        (0 until shotsArr.length()).mapNotNull { shotsArr.optString(it).takeIf { s -> s.isNotBlank() } }.take(8)
                    } else emptyList()
                    val featsArr = obj.optJSONArray("features")
                    val feats = if (featsArr != null) {
                        (0 until featsArr.length()).mapNotNull { featsArr.optString(it).takeIf { s -> s.isNotBlank() } }.take(8)
                    } else emptyList()
                    val chArr = obj.optJSONArray("channels")
                    val channels = if (chArr != null) {
                        (0 until chArr.length()).mapNotNull { idx ->
                            val c = chArr.optJSONObject(idx) ?: return@mapNotNull null
                            val url = c.optString("url")
                            if (url.isBlank()) null else PublishChannelDraft(
                                type = c.optString("channelType", "github"),
                                label = c.optString("label", "GitHub"),
                                url = url,
                            )
                        }
                    } else emptyList()
                    _state.update { s ->
                        s.copy(
                            syncingGithub = false,
                            name = name ?: s.name,
                            tagline = tagline ?: s.tagline,
                            description = desc ?: s.description,
                            openSourceMode = if (lic != null) {
                                if (lic in listOf("MIT", "Apache-2.0", "GPL-3.0", "BSD-3-Clause")) "osi" else "custom"
                            } else s.openSourceMode,
                            license = lic ?: s.license,
                            tags = if (tags.isNotEmpty()) tags else s.tags,
                            iconUrl = iconUrl ?: s.iconUrl,
                            coverUrl = coverUrl ?: s.coverUrl,
                            screenshots = if (shots.isNotEmpty()) shots else s.screenshots,
                            features = if (feats.isNotEmpty()) feats else s.features,
                            channels = if (channels.isNotEmpty()) channels else s.channels,
                            categoryId = categoryId ?: s.categoryId,
                            privacySummary = privacySummary ?: s.privacySummary,
                            versionName = versionName ?: s.versionName,
                            changelog = changelog ?: s.changelog,
                        )
                    }
                    val suffix = buildString {
                        if (aiEnriched) append(HeikaLocale.t(" · AI 已精编"))
                        if (mirrored > 0) append(HeikaLocale.t(" · 已转存 $mirrored 图"))
                        if (dupSlug.isNotBlank()) append(HeikaLocale.t(" · 疑似已收录:$dupSlug"))
                    }
                    HeikaNoticeBus.show(HeikaLocale.t("已导入 ${name ?: "仓库"}$suffix"))
                }
                .onFailure { err ->
                    _state.update { it.copy(syncingGithub = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("GitHub 一键导入失败"))
                }
        }
    }

    fun syncGithubRelease() {
        val raw = _state.value.githubRepoUrl.trim()
        val match = Regex("github\\.com/([^/\\s]+)/([^/\\s?#]+)").find(raw)
        if (match == null) {
            HeikaNoticeBus.show(HeikaLocale.t("请输入有效的 GitHub 仓库地址"))
            return
        }
        val owner = match.groupValues[1]
        val repoName = match.groupValues[2].removeSuffix(".git")
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(syncingGithub = true) }
            runCatching {
                withContext(Dispatchers.IO) {
                    val conn = (URL("https://api.github.com/repos/$owner/$repoName/releases/latest").openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        connectTimeout = 8000
                        readTimeout = 8000
                        setRequestProperty("Accept", "application/vnd.github+json")
                    }
                    val text = conn.inputStream.bufferedReader().use { it.readText() }
                    JSONObject(text)
                }
            }.onSuccess { obj ->
                val tag = obj.optString("tag_name").removePrefix("v").ifBlank { "1.0.0" }
                val body = obj.optString("body").take(500)
                _state.update {
                    it.copy(
                        syncingGithub = false,
                        versionName = tag,
                        changelog = body.ifBlank { it.changelog },
                    )
                }
                HeikaNoticeBus.show(HeikaLocale.t("已同步 GitHub Release v$tag"))
            }.onFailure {
                _state.update { it.copy(syncingGithub = false) }
                HeikaNoticeBus.show(HeikaLocale.t("未检测到公开 Release 或请求受限"))
            }
        }
    }

    fun submit(submitForReview: Boolean, context: Context, onDone: () -> Unit) {
        val s = _state.value
        if (s.name.trim().length < 2) {
            HeikaNoticeBus.show(HeikaLocale.t("请填写至少 2 个字的应用名称"))
            _state.update { it.copy(currentStep = 1) }
            return
        }
        if (s.tagline.trim().length < 4) {
            HeikaNoticeBus.show(HeikaLocale.t("请填写至少 4 个字的一句话亮点"))
            _state.update { it.copy(currentStep = 1) }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(saving = true) }
            val channels = JSONArray()
            s.channels.filter { it.url.trim().isNotBlank() }.forEach { ch ->
                channels.put(
                    JSONObject()
                        .put("channelType", ch.type)
                        .put("label", ch.label.ifBlank { defaultChannelLabel(ch.type) })
                        .put("url", ch.url.trim())
                        .put("targetPlatforms", JSONArray().put("android").put("web")),
                )
            }
            val body = JSONObject()
                .put("action", "save_app")
                .put("name", s.name.trim())
                .put("tagline", s.tagline.trim())
                .put("description", s.description.trim().ifBlank { s.tagline.trim() })
                .put("categoryId", s.categoryId)
                .put("pricingType", s.pricingType)
                .put("priceCoins", if (s.pricingType == "paid") s.priceCoins else 0)
                .put("isOpenSource", s.isOpenSource)
                .put("license", if (s.isOpenSource) s.license.trim() else JSONObject.NULL)
                .put("iconUrl", s.iconUrl ?: JSONObject.NULL)
                .put("coverUrl", s.coverUrl ?: JSONObject.NULL)
                .put("screenshots", JSONArray(s.screenshots))
                .put("tags", JSONArray(s.tags))
                .put("features", JSONArray(s.features))
                .put("privacySummary", s.privacySummary.trim())
                .put("videoUrl", s.videoUrl.trim().ifBlank { JSONObject.NULL })
                .put("versionName", s.versionName.trim().ifBlank { "1.0.0" })
                .put("changelog", s.changelog.trim())
                .put("submitForReview", submitForReview)
                .put("channels", channels)
            if (!s.appId.isNullOrBlank()) body.put("appId", s.appId)

            runCatching { repo.developerAction(body) }
                .onSuccess { res ->
                    val newId = res.optString("appId").ifBlank { res.optJSONObject("app")?.optString("id").orEmpty() }
                    _state.update {
                        it.copy(
                            saving = false,
                            appId = newId.ifBlank { it.appId },
                        )
                    }
                    if (!submitForReview) {
                        saveLocalDraft(context)
                        HeikaNoticeBus.show(HeikaLocale.t("云端草稿已保存"))
                    } else {
                        runCatching { repo.clearCloudDraft() }
                        HeikaNoticeBus.show(HeikaLocale.t("已提交审核"))
                        onDone()
                    }
                }
                .onFailure { err ->
                    _state.update { it.copy(saving = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("提交失败"))
                }
        }
    }
}

fun defaultChannelLabel(type: String): String = when (type) {
    "web_app" -> HeikaLocale.t("Web 在线体验")
    "github" -> HeikaLocale.t("GitHub 仓库")
    "official_site" -> HeikaLocale.t("官方网站下载")
    "miniprogram" -> HeikaLocale.t("微信小程序")
    "agent_platform" -> HeikaLocale.t("Agent 平台")
    else -> HeikaLocale.t("在线访问")
}
