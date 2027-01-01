package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.AppCollectionItem
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.DeveloperWorkspaceData
import com.heika.nativeapp.data.GithubConnectionPublic
import com.heika.nativeapp.data.GithubSearchQuotaInfo
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaNoticeBus
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONObject

data class SyncedReleasePrompt(
    val appId: String,
    val appName: String,
    val versionName: String,
    val previousVersion: String?,
    val changelogPreview: String,
)

data class AppsDeveloperState(
    val loading: Boolean = true,
    val workspace: DeveloperWorkspaceData? = null,
    val trendRange: Int = 7,
    val busy: Boolean = false,
    val editProfileOpen: Boolean = false,
    val transferAppId: String? = null,
    val transferUserQuery: String = "",
    val transferSearchResults: List<Pair<String, String>> = emptyList(),
    val collectionsOpen: Boolean = false,
    val collections: List<AppCollectionItem> = emptyList(),
    val collectionsBusy: Boolean = false,
    val syncedPrompt: SyncedReleasePrompt? = null,
    val githubConnection: GithubConnectionPublic? = null,
    val githubQuota: GithubSearchQuotaInfo? = null,
    val githubOauthConfigured: Boolean = true,
    val githubBusy: Boolean = false,
    val error: String? = null,
)

@HiltViewModel
class AppsDeveloperViewModel @Inject constructor(
    private val repo: AppsRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(AppsDeveloperState())
    val state: StateFlow<AppsDeveloperState> = _state.asStateFlow()

    init {
        load()
    }

    fun setTrendRange(days: Int) = _state.update { it.copy(trendRange = days) }
    fun setEditProfileOpen(open: Boolean) = _state.update { it.copy(editProfileOpen = open) }
    fun setTransferAppId(appId: String?) = _state.update { it.copy(transferAppId = appId, transferUserQuery = "", transferSearchResults = emptyList()) }
    fun dismissSyncedPrompt() = _state.update { it.copy(syncedPrompt = null) }

    fun load() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(loading = true, error = null) }
            runCatching { repo.workspaceData() }
                .onSuccess { ws -> _state.update { it.copy(loading = false, workspace = ws) } }
                .onFailure { err -> _state.update { it.copy(loading = false, error = err.message ?: HeikaLocale.t("工作台加载失败")) } }
        }
        loadGithubStatus()
    }

    fun loadGithubStatus() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.githubStatus() }
                .onSuccess { (conn, quota, configured) ->
                    _state.update {
                        it.copy(
                            githubConnection = conn,
                            githubQuota = quota,
                            githubOauthConfigured = configured,
                        )
                    }
                }
        }
    }

    fun startGithubBind(onAuthorizeUrl: (String) -> Unit) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(githubBusy = true) }
            runCatching { repo.githubStartAuth("/apps/developer") }
                .onSuccess { url ->
                    _state.update { it.copy(githubBusy = false) }
                    onAuthorizeUrl(url)
                }
                .onFailure { err ->
                    _state.update { it.copy(githubBusy = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("发起 GitHub 授权失败"))
                }
        }
    }

    fun unbindGithub() {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(githubBusy = true) }
            runCatching { repo.githubUnbind() }
                .onSuccess {
                    _state.update { it.copy(githubBusy = false) }
                    HeikaNoticeBus.show(HeikaLocale.t("已解除 GitHub 账号绑定"))
                    loadGithubStatus()
                }
                .onFailure { err ->
                    _state.update { it.copy(githubBusy = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("解绑失败"))
                }
        }
    }

    fun registerDeveloper(displayName: String, bio: String, websiteUrl: String, contactEmail: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(busy = true) }
            runCatching { repo.registerDeveloper(displayName, bio, websiteUrl, contactEmail) }
                .onSuccess {
                    _state.update { it.copy(busy = false, editProfileOpen = false) }
                    HeikaNoticeBus.show(HeikaLocale.t("开发者资料已保存"))
                    load()
                }
                .onFailure { err ->
                    _state.update { it.copy(busy = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("保存失败"))
                }
        }
    }

    fun syncGithubRelease(appId: String, appName: String, repoUrl: String, isPublished: Boolean) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(busy = true) }
            runCatching { repo.syncGithubRelease(repoUrl, appId) }
                .onSuccess { res ->
                    _state.update { it.copy(busy = false) }
                    val ver = res.optString("versionName").ifBlank { "最新" }
                    val prev = res.optString("previousVersion").takeIf { it.isNotBlank() && it != "null" }
                    val updated = res.optBoolean("updated", false)
                    val preview = res.optString("changelog")
                        .lineSequence()
                        .map { it.trim() }
                        .filter { it.isNotEmpty() }
                        .take(2)
                        .joinToString(" / ")
                        .take(96)
                    if (updated) {
                        val verHint = if (prev != null) "v$prev → v$ver" else "v$ver"
                        HeikaNoticeBus.show(HeikaLocale.t("《$appName》已同步至新版（$verHint）"))
                        load()
                        if (isPublished) {
                            _state.update {
                                it.copy(
                                    syncedPrompt = SyncedReleasePrompt(
                                        appId = appId,
                                        appName = appName,
                                        versionName = ver,
                                        previousVersion = prev,
                                        changelogPreview = preview,
                                    ),
                                )
                            }
                        }
                    } else {
                        HeikaNoticeBus.show(HeikaLocale.t("《$appName》当前已是最新上游版本 v$ver"))
                    }
                }
                .onFailure { err ->
                    _state.update { it.copy(busy = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("同步 GitHub 新版本失败"))
                }
        }
    }

    fun checkChannelsHealth(appId: String? = null) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(busy = true) }
            runCatching { repo.checkChannelsHealth(appId) }
                .onSuccess { res ->
                    _state.update { it.copy(busy = false) }
                    val cnt = res.optInt("checkedCount", 0)
                    HeikaNoticeBus.show(HeikaLocale.t("已完成 $cnt 条外链渠道巡检"))
                    load()
                }
                .onFailure { err ->
                    _state.update { it.copy(busy = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("外链巡检失败"))
                }
        }
    }

    fun pushUpdateNotice(appId: String, appName: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(busy = true) }
            runCatching { repo.pushUpdateNotice(appId, "") }
                .onSuccess { res ->
                    _state.update { it.copy(busy = false) }
                    val count = res.optInt("notifiedCount", 0)
                    HeikaNoticeBus.show(if (count > 0) HeikaLocale.t("已向《$appName》的 $count 位订阅用户推送更新") else HeikaLocale.t("已记录推送（暂无其他订阅用户）"))
                }
                .onFailure { err ->
                    _state.update { it.copy(busy = false) }
                    HeikaNoticeBus.show(err.message ?: HeikaLocale.t("推送更新失败"))
                }
        }
    }

    fun withdrawRevision(revisionId: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(busy = true) }
            runCatching { repo.developerAction(JSONObject().put("action", "withdraw_revision").put("revisionId", revisionId)) }
                .onSuccess {
                    _state.update { it.copy(busy = false) }
                    HeikaNoticeBus.show(HeikaLocale.t("已撤回该修订审核"))
                    load()
                }
                .onFailure {
                    _state.update { it.copy(busy = false) }
                    HeikaNoticeBus.show(it.message ?: HeikaLocale.t("撤回审核失败"))
                }
        }
    }

    fun toggleAppStatus(appId: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.developerAction(JSONObject().put("action", "toggle_app_status").put("appId", appId)) }
                .onSuccess {
                    HeikaNoticeBus.show(HeikaLocale.t("应用状态已更新"))
                    load()
                }
                .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("操作失败")) }
        }
    }

    fun deleteApp(appId: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.developerAction(JSONObject().put("action", "delete_app").put("appId", appId)) }
                .onSuccess {
                    HeikaNoticeBus.show(HeikaLocale.t("应用已移除"))
                    load()
                }
                .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("删除失败")) }
        }
    }

    fun respondTransfer(transferId: String, decision: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.respondTransfer(transferId, decision) }
                .onSuccess {
                    HeikaNoticeBus.show(HeikaLocale.t("已处理应用转让"))
                    load()
                }
                .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("处理失败")) }
        }
    }

    fun searchTransferUsers(query: String) {
        _state.update { it.copy(transferUserQuery = query) }
        if (query.trim().isEmpty()) {
            _state.update { it.copy(transferSearchResults = emptyList()) }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.searchUsers(query.trim()) }.onSuccess { list ->
                _state.update { it.copy(transferSearchResults = list) }
            }
        }
    }

    fun initiateTransfer(appId: String, targetUserId: String, reason: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.initiateTransfer(appId, targetUserId, reason) }
                .onSuccess {
                    _state.update { it.copy(transferAppId = null) }
                    HeikaNoticeBus.show(HeikaLocale.t("转让邀请已发送"))
                    load()
                }
                .onFailure { HeikaNoticeBus.show(it.message ?: HeikaLocale.t("发起失败")) }
        }
    }

    fun openCollections() {
        _state.update { it.copy(collectionsOpen = true) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.collections() }.onSuccess { list ->
                _state.update { it.copy(collections = list) }
            }
        }
    }

    fun closeCollections() = _state.update { it.copy(collectionsOpen = false) }

    fun createCollection(title: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(collectionsBusy = true) }
            runCatching { repo.createCollection(title) }
                .onSuccess { list -> _state.update { it.copy(collections = list, collectionsBusy = false) } }
                .onFailure { _state.update { it.copy(collectionsBusy = false) } }
        }
    }

    fun deleteCollection(id: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(collectionsBusy = true) }
            runCatching { repo.deleteCollection(id) }
                .onSuccess { list -> _state.update { it.copy(collections = list, collectionsBusy = false) } }
                .onFailure { _state.update { it.copy(collectionsBusy = false) } }
        }
    }

    fun toggleCollectionApp(collectionId: String, slug: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(collectionsBusy = true) }
            runCatching { repo.toggleCollectionApp(collectionId, slug) }
                .onSuccess { list -> _state.update { it.copy(collections = list, collectionsBusy = false) } }
                .onFailure { _state.update { it.copy(collectionsBusy = false) } }
        }
    }
}
