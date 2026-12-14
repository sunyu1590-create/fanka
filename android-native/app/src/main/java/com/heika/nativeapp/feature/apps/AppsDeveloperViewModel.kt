package com.heika.nativeapp.feature.apps

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.AppDraft
import com.heika.nativeapp.data.AppsDeveloperData
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.DeveloperApp
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AppsDevUiState(
    val loading: Boolean = true,
    val error: String? = null,
    val data: AppsDeveloperData? = null,
    val draft: AppDraft? = null,
    val saving: Boolean = false,
    val uploading: String? = null,
    val busyLabel: String? = null,
    val notice: String? = null,
) {
    val registered: Boolean get() = data?.developer != null
    val editing: Boolean get() = draft != null
}

@HiltViewModel
class AppsDeveloperViewModel @Inject constructor(
    private val repository: AppsRepository,
    private val heika: HeikaRepository,
    private val auth: AuthRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(AppsDevUiState())
    val state = mutableState.asStateFlow()

    fun load() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(loading = it.data == null, error = null) }
            runCatching { repository.developer() }
                .onSuccess { data ->
                    mutableState.update { it.copy(data = data, loading = false, error = null) }
                }
                .onFailure { error ->
                    mutableState.update { it.copy(loading = false, error = error.readable()) }
                }
        }
    }

    fun register(displayName: String, bio: String, website: String, email: String) {
        if (displayName.trim().length < 2) {
            mutableState.update { it.copy(notice = "开发者名称至少 2 个字") }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(busyLabel = "正在提交…") }
            runCatching { repository.registerDeveloper(displayName, bio, website, email) }
                .onSuccess {
                    mutableState.update { it.copy(busyLabel = null, notice = "开发者身份已就绪") }
                    load()
                }
                .onFailure { error -> mutableState.update { it.copy(busyLabel = null, notice = error.readable()) } }
        }
    }

    fun startCreate() {
        mutableState.update {
            it.copy(
                draft = AppDraft(
                    categoryId = it.data?.categories?.firstOrNull()?.id?.toIntOrNull(),
                ),
            )
        }
    }

    fun startEdit(app: DeveloperApp) {
        // 编辑只带入应用级字段；名称/标语等正文来自最新修订，服务端在保存时会重建修订。
        mutableState.update {
            it.copy(
                draft = AppDraft(
                    appId = app.id,
                    name = app.name,
                    tagline = app.tagline,
                    categoryId = app.categoryId,
                    isOpenSource = app.isOpenSource,
                    license = app.license,
                    pricingType = app.pricingType,
                    iconUrl = app.iconUrl,
                ),
            )
        }
    }

    fun closeDraft() {
        mutableState.update { it.copy(draft = null) }
    }

    fun updateDraft(transform: (AppDraft) -> AppDraft) {
        mutableState.update { state ->
            val draft = state.draft ?: return@update state
            state.copy(draft = transform(draft))
        }
    }

    /** 图片上传走媒体通道，成功后直接把地址写回草稿对应字段。 */
    fun uploadImage(kind: String, fileName: String, mimeType: String, bytes: ByteArray) {
        if (bytes.isEmpty()) {
            mutableState.update { it.copy(notice = "图片内容为空，请重新选择") }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(uploading = kind) }
            runCatching { repository.uploadAppImage(fileName, mimeType, bytes, heika) }
                .onSuccess { url ->
                    updateDraft { draft ->
                        when (kind) {
                            "icon" -> draft.copy(iconUrl = url)
                            "cover" -> draft.copy(coverUrl = url)
                            else -> draft.copy(screenshots = (draft.screenshots + url).take(8))
                        }
                    }
                    mutableState.update { it.copy(uploading = null, notice = "图片已上传") }
                }
                .onFailure { error ->
                    mutableState.update { it.copy(uploading = null, notice = error.readable()) }
                }
        }
    }

    fun removeScreenshot(url: String) {
        updateDraft { it.copy(screenshots = it.screenshots - url) }
    }

    fun save(submitForReview: Boolean) {
        val draft = mutableState.value.draft ?: return
        if (draft.name.trim().length < 1) {
            mutableState.update { it.copy(notice = "应用名称必填") }
            return
        }
        if (submitForReview && draft.description.trim().length < 10) {
            mutableState.update { it.copy(notice = "提交审核前请把简介写到 10 个字以上") }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(saving = true, notice = null) }
            runCatching { repository.saveApp(draft.copy(submitForReview = submitForReview)) }
                .onSuccess {
                    mutableState.update {
                        it.copy(
                            saving = false,
                            draft = null,
                            notice = if (submitForReview) "已提交审核，审核结果会以通知形式送达" else "草稿已保存",
                        )
                    }
                    load()
                }
                .onFailure { error ->
                    mutableState.update { it.copy(saving = false, notice = error.readable()) }
                }
        }
    }

    fun withdraw(app: DeveloperApp) {
        runAction("正在撤回审核…") { repository.withdrawRevision(app.id) }
    }

    fun toggleStatus(app: DeveloperApp) {
        val next = if (app.isLive) "unlisted" else "published"
        runAction(if (app.isLive) "正在隐藏…" else "正在上架…") { repository.toggleAppStatus(app.id, next) }
    }

    fun delete(app: DeveloperApp) {
        runAction("正在删除…") { repository.deleteApp(app.id) }
    }

    private fun runAction(label: String, block: suspend () -> Unit) {
        if (auth.session.value == null) {
            mutableState.update { it.copy(notice = "请先登录") }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(busyLabel = label) }
            runCatching { block() }
                .onSuccess {
                    mutableState.update { it.copy(busyLabel = null, notice = "操作完成") }
                    load()
                }
                .onFailure { error -> mutableState.update { it.copy(busyLabel = null, notice = error.readable()) } }
        }
    }

    fun consumeNotice() {
        mutableState.update { it.copy(notice = null) }
    }

    private fun Throwable.readable(): String =
        (message ?: "").ifBlank { "操作失败，请稍后重试" }.take(90)
}
