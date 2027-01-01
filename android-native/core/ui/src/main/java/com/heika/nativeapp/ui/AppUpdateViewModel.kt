package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.content.FileProvider
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.data.HeikaRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import java.security.MessageDigest
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request

data class AppUpdate(
    val version: String,
    val code: Int,
    val installedCode: Long,
    val versionsBehind: Long,
    val isForced: Boolean,
    val notes: List<String>,
    val sizeBytes: Long,
    val sha256: String,
    val pageUrl: String,
    val apkUrl: String?,
)

data class AppUpdateDownloadState(
    val downloading: Boolean = false,
    val progress: Float = 0f,
    val statusText: String = "",
    val error: String? = null,
)

/**
 * 启动与回前台时向服务端校验版本：
 * - 落后 1–3 个版本：可关闭/稍后提醒；
 * - 落后 ≥ 4 个版本（或低于 min_supported_code，且 force_update_enabled=true）：强制升级，不可跳过；
 * - 断网/接口异常绝不误杀锁死离线用户；
 * - 支持应用内下载 APK + SHA-256 校验 + FileProvider 直接拉起系统安装器（失败自动回退浏览器）。
 */
@HiltViewModel
class AppUpdateViewModel @Inject constructor(
    private val repository: HeikaRepository,
    private val preferences: NativePreferences,
    private val okHttpClient: OkHttpClient,
    @ApplicationContext private val context: Context,
) : ViewModel() {
    private val mutableUpdate = MutableStateFlow<AppUpdate?>(null)
    val update = mutableUpdate.asStateFlow()
    private val mutableDownload = MutableStateFlow(AppUpdateDownloadState())
    val downloadState = mutableDownload.asStateFlow()
    private val mutableChecking = MutableStateFlow(false)
    val checking = mutableChecking.asStateFlow()
    private val mutableManualMessage = MutableStateFlow<String?>(null)
    val manualMessage = mutableManualMessage.asStateFlow()

    private var lastCheckMs = 0L

    fun checkForUpdate(force: Boolean = false) {
        val now = System.currentTimeMillis()
        if (!force && lastCheckMs > 0L && now - lastCheckMs < 60_000L) return
        lastCheckMs = now
        if (force) {
            mutableChecking.value = true
            mutableManualMessage.value = null
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            val payload = runCatching { repository.appVersion() }.getOrNull()
            if (force) mutableChecking.value = false
            if (payload == null) {
                if (force) mutableManualMessage.value = "检查更新失败，请检查网络后重试"
                return@launch
            }
            val code = payload.optInt("code")
            val installedCode = runCatching {
                val info = context.packageManager.getPackageInfo(context.packageName, 0)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
            }.getOrDefault(BuildConfig.VERSION_CODE.toLong())
            if (code.toLong() <= installedCode) {
                mutableUpdate.value = null
                if (force) mutableManualMessage.value = "已是最新版本"
                return@launch
            }
            val minSupportedCode = payload.optInt("min_supported_code", 0).toLong()
            val forceUpdateEnabled = payload.optBoolean("force_update_enabled", true)
            val behind = (code.toLong() - installedCode).coerceAtLeast(0L)
            val forced = forceUpdateEnabled && (behind >= 4L || (minSupportedCode > 0L && installedCode < minSupportedCode))

            if (!force && !forced && runCatching { preferences.skippedUpdateCode() }.getOrDefault(0) == code) return@launch
            val notes = payload.optJSONArray("notes")?.let { array ->
                (0 until array.length()).mapNotNull { index -> array.optString(index).takeIf(String::isNotBlank) }
            } ?: emptyList()
            val apkUrl = payload.optString("apk").takeIf { it.startsWith("https://") }
            mutableUpdate.value = AppUpdate(
                version = payload.optString("version").ifBlank { "新版本" },
                code = code,
                installedCode = installedCode,
                versionsBehind = behind,
                isForced = forced,
                notes = notes,
                sizeBytes = payload.optLong("size"),
                sha256 = payload.optString("sha256").trim().lowercase(),
                pageUrl = payload.optString("page").ifBlank { "https://heika.cloud/download" },
                apkUrl = apkUrl,
            )
        }
    }

    fun consumeManualMessage() { mutableManualMessage.value = null }

    fun startUpdateDownloadOrFallback() {
        val current = mutableUpdate.value ?: return
        val apkUrl = current.apkUrl
        if (apkUrl.isNullOrBlank()) {
            openDownloadPage()
            return
        }
        if (mutableDownload.value.downloading) return
        mutableDownload.value = AppUpdateDownloadState(downloading = true, progress = 0f, statusText = "正在连接服务器…")
        viewModelScope.launch(HeikaCoroutineGuard) {
            val result = withContext(Dispatchers.IO) {
                runCatching {
                    val dir = File(context.cacheDir, "apk-updates").apply { mkdirs() }
                    dir.listFiles()?.forEach { old -> if (old.name != "heika-update-${current.code}.apk") old.delete() }
                    val dest = File(dir, "heika-update-${current.code}.apk")
                    val req = Request.Builder().url(apkUrl).build()
                    okHttpClient.newCall(req).execute().use { resp ->
                        if (!resp.isSuccessful) error(HeikaLocale.t("下载失败（HTTP ${resp.code}）"))
                        val body = resp.body ?: error(HeikaLocale.t("安装包响应为空"))
                        val total = body.contentLength().takeIf { it > 0 } ?: current.sizeBytes
                        val digest = MessageDigest.getInstance("SHA-256")
                        var copied = 0L
                        val buf = ByteArray(32 * 1024)
                        dest.outputStream().use { out ->
                            body.byteStream().use { input ->
                                while (true) {
                                    val read = input.read(buf)
                                    if (read <= 0) break
                                    out.write(buf, 0, read)
                                    digest.update(buf, 0, read)
                                    copied += read
                                    if (total > 0) {
                                        val frac = (copied.toFloat() / total.toFloat()).coerceIn(0f, 1f)
                                        mutableDownload.value = AppUpdateDownloadState(
                                            downloading = true,
                                            progress = frac,
                                            statusText = "正在下载 ${(frac * 100).toInt()}%",
                                        )
                                    }
                                }
                            }
                        }
                        if (current.sha256.length == 64) {
                            val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
                            if (actualSha != current.sha256) {
                                dest.delete()
                                error(HeikaLocale.t("安装包校验失败，请重试"))
                            }
                        }
                    }
                    dest
                }
            }
            result.onSuccess { file ->
                mutableDownload.value = AppUpdateDownloadState(downloading = false, progress = 1f, statusText = "校验通过，正在拉起安装器…")
                val launched = launchApkInstaller(file)
                if (!launched) {
                    mutableDownload.value = AppUpdateDownloadState(error = HeikaLocale.t("无法拉起安装器，请前往下载页安装"))
                }
            }.onFailure { err ->
                mutableDownload.value = AppUpdateDownloadState(error = err.message ?: HeikaLocale.t("下载失败，可点击改用浏览器下载"))
            }
        }
    }

    private fun launchApkInstaller(file: File): Boolean = runCatching {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(intent)
        true
    }.getOrDefault(false)

    fun openDownloadPage() {
        val current = mutableUpdate.value
        val target = current?.pageUrl ?: "https://heika.cloud/download"
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(target)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
        if (current?.isForced != true) {
            mutableUpdate.value = null
        }
    }

    fun snooze() {
        val current = mutableUpdate.value ?: return
        if (current.isForced) return
        mutableUpdate.value = null
        viewModelScope.launch(HeikaCoroutineGuard) { runCatching { preferences.markUpdateSkipped(current.code) } }
    }
}
