package com.heika.nativeapp.ui

import com.heika.nativeapp.data.HeikaLocale
import android.app.ActivityManager
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import androidx.core.content.getSystemService
import java.util.Calendar
import java.util.Collections
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * 全站智能提示与智能选择协调器（10 大场景）。
 * 统一通过 HeikaNoticeBus.showSmart 发出带特殊色彩氛围的顶部通知胶囊，
 * 内置会话去重与冷却机制，避免打扰用户。
 */
object HeikaSmartAdvisor {
    private val shownThisSession = Collections.synchronizedSet(mutableSetOf<String>())
    private var lastClipboardText: String? = null
    private var jankStreakCount = 0
    private var lastJankWindowStartMs = 0L

    fun isLowPerformanceDevice(context: Context): Boolean {
        val am = context.getSystemService<ActivityManager>()
        val memInfo = ActivityManager.MemoryInfo()
        am?.getMemoryInfo(memInfo)
        val totalGb = memInfo.totalMem / (1024.0 * 1024.0 * 1024.0)
        val lowRam = am?.isLowRamDevice == true
        val memClass = am?.memoryClass ?: 256
        val oldApi = Build.VERSION.SDK_INT < Build.VERSION_CODES.S
        return lowRam || totalGb in 0.1..4.2 || memClass <= 192 || oldApi
    }

    fun preferredDeviceAbi(): String =
        Build.SUPPORTED_ABIS.firstOrNull().orEmpty().ifBlank { "arm64-v8a" }

    fun isChannelMatchingDevice(channelText: String): Boolean {
        val lower = channelText.lowercase()
        val abi = preferredDeviceAbi().lowercase()
        return when {
            abi.contains("arm64") -> lower.contains("arm64") || lower.contains("v8a") || lower.contains("aarch64")
            abi.contains("armeabi") -> lower.contains("armeabi") || lower.contains("v7a")
            abi.contains("x86_64") -> lower.contains("x86_64") || lower.contains("x64")
            else -> false
        }
    }

    /** 1. 冷启动智能识别手机性能状态并给出推荐档位（默认动效标准 + 速度舒适，关闭极速性能）。 */
    suspend fun checkDevicePerformanceOnStartup(
        context: Context,
        preferences: NativePreferences,
        alreadyChecked: Boolean,
        smartEnabled: Boolean,
        dismissed: Set<String>,
        onOpenMotionSettings: () -> Unit,
    ) {
        if (alreadyChecked) return
        preferences.markAutoPerfChecked()
        if (isLowPerformanceDevice(context)) {
            preferences.setTurboPerformance(true)
            preferences.setMotionMode("reduce")
            preferences.setMotionSpeed("fast")
            if (smartEnabled && "smart_low_perf_device" !in dismissed && shownThisSession.add("smart_low_perf_device")) {
                HeikaNoticeBus.showSmart(
                    message = HeikaLocale.t("检测到设备配置偏轻，已自动切换为极速性能档"),
                    smartKey = "smart_low_perf_device",
                    actionLabel = HeikaLocale.t("去调整"),
                    onAction = onOpenMotionSettings,
                )
            }
        } else {
            preferences.setTurboPerformance(false)
            preferences.setMotionMode("standard")
            preferences.setMotionSpeed("calm")
        }
    }

    /** 2. 省电模式或低电量提示。 */
    fun checkPowerAndBattery(
        context: Context,
        smartEnabled: Boolean,
        turboActive: Boolean,
        dismissed: Set<String>,
        onEnableTurbo: () -> Unit,
        onDismissForever: (String) -> Unit,
    ) {
        val key = "smart_power_save"
        if (!smartEnabled || turboActive || key in dismissed || key in shownThisSession) return
        val pm = context.getSystemService<PowerManager>()
        val isPowerSave = pm?.isPowerSaveMode == true
        val batteryIntent = runCatching { context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) }.getOrNull()
        val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val status = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
        val pct = if (level >= 0 && scale > 0) (level * 100) / scale else 100
        if (isPowerSave || (!isCharging && pct <= 15)) {
            if (shownThisSession.add(key)) {
                HeikaNoticeBus.showSmart(
                    message = if (isPowerSave) HeikaLocale.t("系统已开启省电模式，建议启用极速性能模式") else HeikaLocale.t("当前电量 ${pct}%，建议开启极速性能模式续航"),
                    smartKey = key,
                    actionLabel = HeikaLocale.t("立即开启"),
                    onAction = onEnableTurbo,
                    onDismissForever = { onDismissForever(key) },
                )
            }
        }
    }

    /** 3. 瀑布流连续掉帧智能提示。 */
    fun reportScrollFrameDuration(
        frameMs: Long,
        smartEnabled: Boolean,
        turboActive: Boolean,
        dismissed: Set<String>,
        onEnableTurbo: () -> Unit,
        onDismissForever: (String) -> Unit,
    ) {
        val key = "smart_scroll_jank"
        if (!smartEnabled || turboActive || key in dismissed || key in shownThisSession) return
        val now = System.currentTimeMillis()
        if (now - lastJankWindowStartMs > 3_500L) {
            lastJankWindowStartMs = now
            jankStreakCount = 0
        }
        if (frameMs >= 34L) {
            jankStreakCount++
            if (jankStreakCount >= 8 && shownThisSession.add(key)) {
                HeikaNoticeBus.showSmart(
                    message = HeikaLocale.t("检测到列表滑动掉帧，建议开启极速性能模式"),
                    smartKey = key,
                    actionLabel = HeikaLocale.t("开启"),
                    onAction = onEnableTurbo,
                    onDismissForever = { onDismissForever(key) },
                )
            }
        }
    }

    /** 4. 移动网络省流提示。 */
    fun checkMeteredNetwork(
        context: Context,
        smartEnabled: Boolean,
        dataSaverActive: Boolean,
        dismissed: Set<String>,
        onEnableDataSaver: () -> Unit,
        onDismissForever: (String) -> Unit,
    ) {
        val key = "smart_network_data_saver"
        if (!smartEnabled || dataSaverActive || key in dismissed || key in shownThisSession) return
        val cm = context.getSystemService<ConnectivityManager>() ?: return
        val caps = cm.getNetworkCapabilities(cm.activeNetwork ?: return) ?: return
        val isCellular = caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) &&
            !caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
        if (isCellular && shownThisSession.add(key)) {
            HeikaNoticeBus.showSmart(
                message = HeikaLocale.t("当前使用移动网络，可开启省流低图加载"),
                smartKey = key,
                actionLabel = HeikaLocale.t("开启省流"),
                onAction = onEnableDataSaver,
                onDismissForever = { onDismissForever(key) },
            )
        }
    }

    /** 4b. 断网恢复提示。 */
    fun notifyNetworkRestored(smartEnabled: Boolean, onRefresh: () -> Unit) {
        if (!smartEnabled) return
        HeikaNoticeBus.showSmart(
            message = HeikaLocale.t("网络已恢复连接"),
            smartKey = "smart_network_restored",
            actionLabel = HeikaLocale.t("刷新"),
            onAction = onRefresh,
        )
    }

    /** 5. 自定义背景反差偏低智能校准。 */
    fun checkBackgroundContrast(
        bg: ReadingBackgroundConfig,
        smartEnabled: Boolean,
        dismissed: Set<String>,
        onOptimizeDim: () -> Unit,
        onDismissForever: (String) -> Unit,
    ) {
        val key = "smart_bg_contrast"
        if (!smartEnabled || key in dismissed || key in shownThisSession) return
        if (bg.mode == "image" && bg.imagePath.isNotBlank() && bg.dimAlpha < 0.28f) {
            if (shownThisSession.add(key)) {
                HeikaNoticeBus.showSmart(
                    message = HeikaLocale.t("自定义背景压暗偏低，可能影响文字清晰度"),
                    smartKey = key,
                    actionLabel = HeikaLocale.t("一键优化"),
                    onAction = onOptimizeDim,
                    onDismissForever = { onDismissForever(key) },
                )
            }
        }
    }

    /** 6. 检测到未提交的应用中心草稿断点续写。 */
    fun checkPendingAppDraft(
        context: Context,
        smartEnabled: Boolean,
        dismissed: Set<String>,
        onResumeDraft: () -> Unit,
        onDismissForever: (String) -> Unit,
    ) {
        val key = "smart_draft_resume"
        if (!smartEnabled || key in dismissed || key in shownThisSession) return
        val prefs = context.getSharedPreferences("heika_apps_publish_draft_v1", Context.MODE_PRIVATE)
        val raw = prefs.getString("draft_json", null).orEmpty()
        if (raw.contains("\"name\"") && !raw.contains("\"name\":\"\"") && shownThisSession.add(key)) {
            HeikaNoticeBus.showSmart(
                message = HeikaLocale.t("发现未提交的应用发布草稿"),
                smartKey = key,
                actionLabel = HeikaLocale.t("继续编辑"),
                onAction = onResumeDraft,
                onDismissForever = { onDismissForever(key) },
            )
        }
    }

    /** 7a. 长文阅读进度恢复提示。 */
    fun checkReadingProgressResume(
        postKey: String,
        progressFraction: Float,
        smartEnabled: Boolean,
        onJumpToSaved: () -> Unit,
    ) {
        val key = "smart_read_resume_$postKey"
        if (!smartEnabled || progressFraction < 0.15f || progressFraction > 0.94f) return
        if (shownThisSession.add(key)) {
            val pct = (progressFraction * 100f).toInt().coerceIn(15, 95)
            HeikaNoticeBus.showSmart(
                message = HeikaLocale.t("上次读到第 ${pct}%"),
                smartKey = key,
                actionLabel = HeikaLocale.t("一键定位"),
                onAction = onJumpToSaved,
            )
        }
    }

    /** 7b. 深夜浅色模式长文阅读护眼提示。 */
    fun checkLateNightEyeCare(
        isDark: Boolean,
        smartEnabled: Boolean,
        dismissed: Set<String>,
        onSwitchDark: () -> Unit,
        onDismissForever: (String) -> Unit,
    ) {
        val key = "smart_late_night_eye"
        if (!smartEnabled || isDark || key in dismissed || key in shownThisSession) return
        val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        if ((hour >= 23 || hour < 6) && shownThisSession.add(key)) {
            HeikaNoticeBus.showSmart(
                message = HeikaLocale.t("夜深了，可切换深色模式护眼阅读"),
                smartKey = key,
                actionLabel = HeikaLocale.t("切换深色"),
                onAction = onSwitchDark,
                onDismissForever = { onDismissForever(key) },
            )
        }
    }

    /** 8. 应用中心已获取应用更新提醒 & 架构推荐。 */
    fun notifyAppCenterUpdates(
        updateCount: Int,
        smartEnabled: Boolean,
        onOpenAcquisitions: () -> Unit,
    ) {
        val key = "smart_app_update"
        if (!smartEnabled || updateCount <= 0 || key in shownThisSession) return
        if (shownThisSession.add(key)) {
            HeikaNoticeBus.showSmart(
                message = HeikaLocale.t("已获取应用中有 $updateCount 项可更新版本"),
                smartKey = key,
                actionLabel = HeikaLocale.t("查看"),
                onAction = onOpenAcquisitions,
            )
        }
    }

    /** 9. 剪贴板黑卡链接或认证兑换码智能直达。 */
    fun checkClipboardQuickJump(
        context: Context,
        smartEnabled: Boolean,
        onOpenUrl: (String) -> Unit,
        onOpenRedeem: (String) -> Unit,
    ) {
        if (!smartEnabled) return
        val cm = context.getSystemService<ClipboardManager>() ?: return
        val text = runCatching {
            cm.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(context)?.toString()?.trim()
        }.getOrNull().orEmpty()
        if (text.isBlank() || text == lastClipboardText) return
        lastClipboardText = text

        val redeemMatch = Regex("\\bHEIKA-[A-Z0-9]{4,16}\\b", RegexOption.IGNORE_CASE).find(text)
        if (redeemMatch != null) {
            val code = redeemMatch.value.uppercase()
            HeikaNoticeBus.showSmart(
                message = HeikaLocale.t("检测到剪贴板认证码 $code"),
                smartKey = "smart_clip_$code",
                actionLabel = HeikaLocale.t("去兑换"),
                onAction = { onOpenRedeem(code) },
            )
            return
        }

        val urlMatch = Regex("https?://[^\\s]+", RegexOption.IGNORE_CASE).find(text)
        if (urlMatch != null) {
            val rawUrl = urlMatch.value.trimEnd('.', ',', ';', ')', ']', '>', '"', '\'', '。', '，', '）')
            val lower = rawUrl.lowercase()
            val isHeikaHost = lower.contains("heika.cloud") || lower.contains("heika")
            val hasHeikaPath = Regex("/(?:posts|p|apps|u|series|mall|store|collection)/?", RegexOption.IGNORE_CASE).containsMatchIn(lower)
            if (isHeikaHost || hasHeikaPath) {
                HeikaNoticeBus.showSmart(
                    message = HeikaLocale.t("检测到剪贴板中的黑卡站内链接"),
                    smartKey = "smart_clip_${rawUrl.hashCode()}",
                    actionLabel = HeikaLocale.t("立即直达"),
                    onAction = { onOpenUrl(rawUrl) },
                )
            }
        }
    }

    /** 10. 图片缓存膨胀清理提醒（> 300MB）。 */
    fun checkImageCacheBloat(
        scope: CoroutineScope,
        imageCache: HeikaImageCache,
        smartEnabled: Boolean,
        dismissed: Set<String>,
        onDismissForever: (String) -> Unit,
    ) {
        val key = "smart_cache_bloat"
        if (!smartEnabled || key in dismissed || key in shownThisSession) return
        scope.launch(HeikaCoroutineGuard) {
            val bytes = imageCache.sizeBytes()
            val mb = bytes / (1024L * 1024L)
            if (mb >= 300 && shownThisSession.add(key)) {
                withContext(Dispatchers.Main) {
                    HeikaNoticeBus.showSmart(
                        message = HeikaLocale.t("图片缓存已占用 ${mb} MB，可一键清理释放空间"),
                        smartKey = key,
                        actionLabel = HeikaLocale.t("立即清理"),
                        onAction = {
                            scope.launch(HeikaCoroutineGuard) {
                                imageCache.clear()
                                withContext(Dispatchers.Main) {
                                    HeikaNoticeBus.show(HeikaLocale.t("已清理 ${mb} MB 图片缓存"), HeikaNoticeKind.SUCCESS)
                                }
                            }
                        },
                        onDismissForever = { onDismissForever(key) },
                    )
                }
            }
        }
    }
}
