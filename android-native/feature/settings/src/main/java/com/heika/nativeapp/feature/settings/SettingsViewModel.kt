package com.heika.nativeapp.feature.settings

import com.heika.nativeapp.data.HeikaLocale
import android.content.Context
import android.net.Uri
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaFontCatalog
import com.heika.nativeapp.ui.HeikaFontDownloader
import com.heika.nativeapp.ui.HeikaMotionSettings
import com.heika.nativeapp.ui.LocalCustomFontDescriptor
import com.heika.nativeapp.ui.RemoteFontDescriptor
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.ui.HeikaImageCache
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.NativePreferences
import com.heika.nativeapp.ui.ReadingBackgroundConfig
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@HiltViewModel
class SettingsViewModel @Inject constructor(
    @ApplicationContext private val appContext: Context,
    private val preferences: NativePreferences,
    private val imageCache: HeikaImageCache,
    private val bannerMediaCache: com.heika.nativeapp.ui.HeikaBannerMediaCache,
    private val auth: AuthRepository,
    private val repository: HeikaRepository,
) : ViewModel() {
    val theme = preferences.theme.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), "system")
    val appLanguage = preferences.appLanguage.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), com.heika.nativeapp.data.HeikaLocale.MODE_SYSTEM)
    val imageCacheMb = preferences.imageCacheMb.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 256)
    val feedLayout = preferences.feedLayout.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), "waterfall")
    val readingMode = preferences.readingMode.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), "standard")
    val pageTransition = preferences.pageTransition.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), "shared")
    val motionSettings = preferences.motionSettings.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), HeikaMotionSettings())
    val fontChoice = preferences.fontChoice.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), "oppo_sans")
    val fontScope = preferences.fontScope.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), "all")
    private val mutableFontManifest = MutableStateFlow(HeikaFontDownloader.RESERVED_FONTS)
    val fontManifest = mutableFontManifest.asStateFlow()
    private val mutableFontManifestLoading = MutableStateFlow(false)
    val fontManifestLoading = mutableFontManifestLoading.asStateFlow()
    private val mutableDownloadedFontIds = MutableStateFlow<Set<String>>(emptySet())
    val downloadedFontIds = mutableDownloadedFontIds.asStateFlow()
    private val mutableCustomFonts = MutableStateFlow<List<LocalCustomFontDescriptor>>(emptyList())
    val customFonts = mutableCustomFonts.asStateFlow()
    private val mutableFontImporting = MutableStateFlow(false)
    val fontImporting = mutableFontImporting.asStateFlow()
    private val mutableFontDownloadProgress = MutableStateFlow<Map<String, Float>>(emptyMap())
    val fontDownloadProgress = mutableFontDownloadProgress.asStateFlow()
    private val mutableFontCacheBytes = MutableStateFlow(0L)
    val fontCacheBytes = mutableFontCacheBytes.asStateFlow()
    private val mutableCloudFontCacheBytes = MutableStateFlow(0L)
    val cloudFontCacheBytes = mutableCloudFontCacheBytes.asStateFlow()
    private val mutableFontCacheClearing = MutableStateFlow(false)
    val fontCacheClearing = mutableFontCacheClearing.asStateFlow()
    private val mutableAllCacheClearing = MutableStateFlow(false)
    val allCacheClearing = mutableAllCacheClearing.asStateFlow()
    private val fontDownloadJobs = mutableMapOf<String, Job>()
    val bodyTextScale = preferences.bodyTextScale.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 1f)
    val titleTextScale = preferences.titleTextScale.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 1f)
    val readingProgressVisible = preferences.readingProgressVisible.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), false)
    val liquidGlassConfig = preferences.liquidGlassConfig.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), com.heika.nativeapp.ui.LiquidGlassPreset.Clear.defaultConfig)
    val liquidGlassPreset = preferences.liquidGlassPreset.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), "clear")
    val globalBackground = preferences.globalBackground.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ReadingBackgroundConfig())
    val homeBackground = preferences.homeBackground.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ReadingBackgroundConfig(mode = "follow_global"))
    val discoverBackground = preferences.discoverBackground.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ReadingBackgroundConfig(mode = "follow_global"))
    val readingBackground = preferences.readingBackground.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ReadingBackgroundConfig())
    val chatBackground = preferences.chatBackground.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), ReadingBackgroundConfig())
    val themeSchedule = preferences.themeSchedule.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), com.heika.nativeapp.ui.ThemeScheduleConfig())
    fun setLiquidGlassPreset(presetId: String) = viewModelScope.launch { preferences.setLiquidGlassPreset(presetId) }
    fun setLiquidGlassConfig(config: com.heika.nativeapp.ui.LiquidGlassConfig) = viewModelScope.launch { preferences.setLiquidGlassConfig(config) }
    fun setTurboPerformance(enabled: Boolean) = viewModelScope.launch { preferences.setTurboPerformance(enabled) }
    fun setDepthTransitionBlur(enabled: Boolean) = viewModelScope.launch { preferences.setDepthTransitionBlur(enabled) }
    fun setSmartPrompts(enabled: Boolean) = viewModelScope.launch { preferences.setSmartPrompts(enabled) }
    fun setDataSaver(enabled: Boolean) = viewModelScope.launch { preferences.setDataSaver(enabled) }
    fun dismissSmartPrompt(key: String) = viewModelScope.launch { preferences.dismissSmartPrompt(key) }
    fun resetSmartPrompts() = viewModelScope.launch { preferences.resetSmartPrompts() }
    fun runStartupSmartChecks(
        context: android.content.Context,
        onOpenMotionSettings: () -> Unit,
    ) = viewModelScope.launch(HeikaCoroutineGuard) {
        val motion = motionSettings.value
        val dismissed = smartDismissedKeys.value
        com.heika.nativeapp.ui.HeikaSmartAdvisor.checkDevicePerformanceOnStartup(
            context = context,
            preferences = preferences,
            alreadyChecked = autoPerfChecked.value,
            smartEnabled = motion.smartPrompts,
            dismissed = dismissed,
            onOpenMotionSettings = onOpenMotionSettings,
        )
        com.heika.nativeapp.ui.HeikaSmartAdvisor.checkImageCacheBloat(
            scope = viewModelScope,
            imageCache = imageCache,
            smartEnabled = motion.smartPrompts,
            dismissed = dismissed,
            onDismissForever = ::dismissSmartPrompt,
        )
    }
    val smartDismissedKeys = preferences.smartDismissedKeys.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptySet())
    val autoPerfChecked = preferences.autoPerfChecked.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), false)
    val welcomeTourDone = preferences.welcomeTourDone.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), true)
    fun setWelcomeTourDone(done: Boolean) = viewModelScope.launch { preferences.setWelcomeTourDone(done) }
    fun setGlobalBackground(config: ReadingBackgroundConfig) = viewModelScope.launch { preferences.setGlobalBackground(config) }
    fun setHomeBackground(config: ReadingBackgroundConfig) = viewModelScope.launch { preferences.setHomeBackground(config) }
    fun setDiscoverBackground(config: ReadingBackgroundConfig) = viewModelScope.launch { preferences.setDiscoverBackground(config) }
    fun setReadingBackground(config: ReadingBackgroundConfig) = viewModelScope.launch { preferences.setReadingBackground(config) }
    fun setChatBackground(config: ReadingBackgroundConfig) = viewModelScope.launch { preferences.setChatBackground(config) }
    fun setThemeSchedule(config: com.heika.nativeapp.ui.ThemeScheduleConfig) = viewModelScope.launch { preferences.setThemeSchedule(config) }
    private val mutableCommentsEnabled = kotlinx.coroutines.flow.MutableStateFlow<Boolean?>(null)
    val commentsEnabled = mutableCommentsEnabled.asStateFlow()
    private val mutableCreatorIncentiveEnabled = kotlinx.coroutines.flow.MutableStateFlow<Boolean?>(null)
    val creatorIncentiveEnabled = mutableCreatorIncentiveEnabled.asStateFlow()
    private val mutableCreatorMilestoneEnabled = kotlinx.coroutines.flow.MutableStateFlow<Boolean?>(null)
    val creatorMilestoneEnabled = mutableCreatorMilestoneEnabled.asStateFlow()
    private val mutableCreatorDailyMode = kotlinx.coroutines.flow.MutableStateFlow<String?>(null)
    val creatorDailyMode = mutableCreatorDailyMode.asStateFlow()
    private val mutableDailyAutoEligible = kotlinx.coroutines.flow.MutableStateFlow(false)
    val dailyAutoEligible = mutableDailyAutoEligible.asStateFlow()
    private val mutableDaily30dViews = kotlinx.coroutines.flow.MutableStateFlow(0)
    val daily30dViews = mutableDaily30dViews.asStateFlow()
    private val mutableNotificationsLoading = kotlinx.coroutines.flow.MutableStateFlow(false)
    val notificationsLoading = mutableNotificationsLoading.asStateFlow()
    private val mutableNotificationError = kotlinx.coroutines.flow.MutableStateFlow<String?>(null)
    val notificationError = mutableNotificationError.asStateFlow()
    private val mutableCacheClearing = kotlinx.coroutines.flow.MutableStateFlow(false)
    private val mutableBannerCacheBytes = kotlinx.coroutines.flow.MutableStateFlow(0L)
    val bannerCacheBytes = mutableBannerCacheBytes.asStateFlow()
    private val mutableBannerCacheClearing = kotlinx.coroutines.flow.MutableStateFlow(false)
    val bannerCacheClearing = mutableBannerCacheClearing.asStateFlow()
    val cacheClearing = mutableCacheClearing.asStateFlow()
    private val mutableCacheBytes = kotlinx.coroutines.flow.MutableStateFlow(0L)
    val cacheBytes = mutableCacheBytes.asStateFlow()
    private val mutableMessage = kotlinx.coroutines.flow.MutableStateFlow<String?>(null)
    val message = mutableMessage.asStateFlow()
    private val mutableBookmarksVisible = kotlinx.coroutines.flow.MutableStateFlow<Boolean?>(null)
    val bookmarksVisible = mutableBookmarksVisible.asStateFlow()
    private val mutablePrivacyLoading = kotlinx.coroutines.flow.MutableStateFlow(false)
    val privacyLoading = mutablePrivacyLoading.asStateFlow()
    private val mutablePrivacyError = kotlinx.coroutines.flow.MutableStateFlow<String?>(null)
    val privacyError = mutablePrivacyError.asStateFlow()
    private val mutablePrivacyData = kotlinx.coroutines.flow.MutableStateFlow<org.json.JSONObject?>(null)
    val privacyData = mutablePrivacyData.asStateFlow()
    private val mutableAdminAccess = kotlinx.coroutines.flow.MutableStateFlow<Boolean?>(null)
    val adminAccess = mutableAdminAccess.asStateFlow()
    private val mutablePhoneMasked = kotlinx.coroutines.flow.MutableStateFlow<String?>(null)
    val phoneMasked = mutablePhoneMasked.asStateFlow()
    private val mutablePhoneLoaded = kotlinx.coroutines.flow.MutableStateFlow(false)
    val phoneLoaded = mutablePhoneLoaded.asStateFlow()
    private val mutablePhoneBusy = kotlinx.coroutines.flow.MutableStateFlow(false)
    val phoneBusy = mutablePhoneBusy.asStateFlow()
    private val mutableRecoveryCodes = kotlinx.coroutines.flow.MutableStateFlow<List<String>>(emptyList())
    val recoveryCodes = mutableRecoveryCodes.asStateFlow()
    private val mutableRecoveryCodesLoading = kotlinx.coroutines.flow.MutableStateFlow(false)
    val recoveryCodesLoading = mutableRecoveryCodesLoading.asStateFlow()
    private val mutableRecoveryStepUpOpen = kotlinx.coroutines.flow.MutableStateFlow(false)
    val recoveryStepUpOpen = mutableRecoveryStepUpOpen.asStateFlow()
    private val mutableRecoveryStepUpHint = kotlinx.coroutines.flow.MutableStateFlow<String?>(null)
    val recoveryStepUpHint = mutableRecoveryStepUpHint.asStateFlow()
    private val mutableRecoveryStepUpError = kotlinx.coroutines.flow.MutableStateFlow<String?>(null)
    val recoveryStepUpError = mutableRecoveryStepUpError.asStateFlow()
    private val mutableSecurityData = kotlinx.coroutines.flow.MutableStateFlow<org.json.JSONObject?>(null)
    val securityData = mutableSecurityData.asStateFlow()
    private val mutableSecurityLoading = kotlinx.coroutines.flow.MutableStateFlow(false)
    val securityLoading = mutableSecurityLoading.asStateFlow()
    private val mutableSecurityBusy = kotlinx.coroutines.flow.MutableStateFlow(false)
    val securityBusy = mutableSecurityBusy.asStateFlow()
    private val mutableTotpSetup = kotlinx.coroutines.flow.MutableStateFlow<Pair<String, String>?>(null)
    val totpSetup = mutableTotpSetup.asStateFlow()
    private var activeUserId: String? = null
    private var notificationSettingsLoadedFor: String? = null
    private var privacySettingsLoadedFor: String? = null
    private var notificationRequestGeneration = 0L
    private var privacyRequestGeneration = 0L
    private var notificationRequestUserId: String? = null
    private var privacyRequestUserId: String? = null

    init {
        viewModelScope.launch(HeikaCoroutineGuard) {
            auth.session.collect { session ->
                if (session?.userId != activeUserId) {
                    activeUserId = session?.userId
                    notificationSettingsLoadedFor = null
                    privacySettingsLoadedFor = null
                    notificationRequestGeneration++
                    privacyRequestGeneration++
                    notificationRequestUserId = null
                    privacyRequestUserId = null
                    mutableNotificationsLoading.value = false
                    mutablePrivacyLoading.value = false
                    mutableCommentsEnabled.value = null
                    mutableCreatorIncentiveEnabled.value = null
                    mutableCreatorMilestoneEnabled.value = null
                    mutableCreatorDailyMode.value = null
                    mutableDailyAutoEligible.value = false
                    mutableDaily30dViews.value = 0
                    mutableBookmarksVisible.value = null
                    mutablePrivacyData.value = null
                    mutableNotificationError.value = null
                    mutablePrivacyError.value = null
                    mutableRecoveryCodes.value = emptyList()
                    mutableRecoveryCodesLoading.value = false
                    mutableRecoveryStepUpOpen.value = false
                    mutableRecoveryStepUpHint.value = null
                    mutableRecoveryStepUpError.value = null
                    mutableSecurityData.value = null
                    mutableAdminAccess.value = null
                    if (session != null) {
                        val userId = session.userId
                        // 先用上次的结果渲染，慢网络下管理员入口不会凭空消失。
                        cachedAdminAccess?.takeIf { it.first == userId }?.let { mutableAdminAccess.value = it.second }
                        viewModelScope.launch(HeikaCoroutineGuard) {
                            val allowed = runCatching { repository.adminOverview(); true }.getOrDefault(false)
                            if (auth.current()?.userId == userId) {
                                mutableAdminAccess.value = allowed
                                cachedAdminAccess = userId to allowed
                            }
                        }
                    }
                }
            }
        }
    }

    fun loadNotificationSettings(force: Boolean = false) = viewModelScope.launch(HeikaCoroutineGuard) {
        val userId = auth.restore()?.userId
        if (userId == null) { mutableNotificationError.value = "登录后同步站内通知偏好"; return@launch }
        if (!force && notificationSettingsLoadedFor == userId && mutableCommentsEnabled.value != null) return@launch
        if (mutableNotificationsLoading.value && notificationRequestUserId == userId) return@launch
        val requestId = ++notificationRequestGeneration
        notificationRequestUserId = userId
        mutableNotificationsLoading.value = true
        try {
            val settings = repository.notificationSettings()
            if (requestId == notificationRequestGeneration && auth.current()?.userId == userId) {
                mutableCommentsEnabled.value = settings.optBoolean("commentsEnabled", true)
                mutableCreatorIncentiveEnabled.value = settings.optBoolean("creatorIncentiveEnabled", true)
                mutableCreatorMilestoneEnabled.value = settings.optBoolean("creatorMilestoneEnabled", true)
                val rawDaily = settings.optString("creatorDailyMode", "auto").lowercase()
                mutableCreatorDailyMode.value = rawDaily.takeIf { it in setOf("auto", "on", "off") } ?: "auto"
                mutableDailyAutoEligible.value = settings.optBoolean("dailyAutoEligible", false)
                mutableDaily30dViews.value = settings.optInt("daily30dViews", 0).coerceAtLeast(0)
                notificationSettingsLoadedFor = userId
                mutableNotificationError.value = null
            }
        } catch (error: Exception) {
            if (requestId == notificationRequestGeneration && auth.current()?.userId == userId) {
                mutableNotificationError.value = error.message ?: HeikaLocale.t("通知偏好读取失败")
            }
        } finally {
            if (requestId == notificationRequestGeneration) {
                notificationRequestUserId = null
                mutableNotificationsLoading.value = false
            }
        }
    }

    fun loadPrivacySettings(force: Boolean = false) = viewModelScope.launch(HeikaCoroutineGuard) {
        val userId = auth.restore()?.userId
        if (userId == null) { mutablePrivacyError.value = "登录后管理账号隐私偏好"; return@launch }
        if (!force && privacySettingsLoadedFor == userId && mutableBookmarksVisible.value != null) return@launch
        if (mutablePrivacyLoading.value && privacyRequestUserId == userId) return@launch
        val requestId = ++privacyRequestGeneration
        privacyRequestUserId = userId
        mutablePrivacyLoading.value = true
        try {
            val data = repository.accountPrivacy()
            if (requestId == privacyRequestGeneration && auth.current()?.userId == userId) {
                mutablePrivacyData.value = data
                mutableBookmarksVisible.value = data.optBoolean("show_bookmarks")
                privacySettingsLoadedFor = userId
                mutablePrivacyError.value = null
            }
        } catch (error: Exception) {
            if (requestId == privacyRequestGeneration && auth.current()?.userId == userId) {
                mutablePrivacyError.value = error.message ?: HeikaLocale.t("隐私偏好读取失败")
            }
        } finally {
            if (requestId == privacyRequestGeneration) {
                privacyRequestUserId = null
                mutablePrivacyLoading.value = false
            }
        }
    }

    fun setBookmarksVisible(value: Boolean) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (auth.restore() == null) { mutablePrivacyError.value = "登录后管理账号隐私偏好"; return@launch }
        val previous = mutableBookmarksVisible.value ?: return@launch
        mutableBookmarksVisible.value = value
        mutablePrivacyData.value = org.json.JSONObject((mutablePrivacyData.value ?: org.json.JSONObject()).toString()).put("show_bookmarks", value)
        runCatching { repository.updateAccountPrivacy(org.json.JSONObject().put("show_bookmarks", value)) }
            .onSuccess { result ->
                mutableBookmarksVisible.value = result.optBoolean("show_bookmarks", value)
                mutablePrivacyError.value = null
                mutablePrivacyData.value = org.json.JSONObject((mutablePrivacyData.value ?: org.json.JSONObject()).toString()).put("show_bookmarks", result.optBoolean("show_bookmarks", value))
            }
            .onFailure { mutableBookmarksVisible.value = previous; mutablePrivacyData.value = mutablePrivacyData.value?.let { org.json.JSONObject(it.toString()).put("show_bookmarks", previous) }; mutablePrivacyError.value = "隐私偏好保存失败，请重试" }
    }

    fun setNotesPrivate(value: Boolean) = updatePrivacyValue("notes_private", value)
    fun setDmPermission(value: String) = updatePrivacyValue("dm_permission", value)
    fun setPrivacyFlag(key: String, value: Boolean) = updatePrivacyValue(key, value)

    fun loadPhoneStatus(force: Boolean = false) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (!force && mutablePhoneLoaded.value) return@launch
        if (auth.restore() == null) { mutablePhoneLoaded.value = true; return@launch }
        runCatching { repository.boundPhoneMasked() }
            .onSuccess { raw -> mutablePhoneMasked.value = raw?.takeIf { s -> s.isNotBlank() && !s.equals("null", ignoreCase = true) }; mutablePhoneLoaded.value = true }
            .onFailure { mutablePhoneLoaded.value = true }
    }

    fun bindPhone(phone: String, onDone: () -> Unit) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutablePhoneBusy.value) return@launch
        if (!Regex("^1[3-9]\\d{9}$").matches(phone.replace(" ", "").replace("-", ""))) {
            mutablePrivacyError.value = "请输入正确的 11 位手机号"
            return@launch
        }
        mutablePhoneBusy.value = true
        runCatching { repository.bindPhone(phone) }
            .onSuccess { masked ->
                mutablePhoneMasked.value = masked?.takeIf { s -> s.isNotBlank() && !s.equals("null", ignoreCase = true) }
                mutablePrivacyError.value = null
                HeikaNoticeBus.show(if (masked != null) HeikaLocale.t("已绑定手机号 $masked") else HeikaLocale.t("手机号已绑定"), com.heika.nativeapp.ui.HeikaNoticeKind.SUCCESS)
                onDone()
            }
            .onFailure { mutablePrivacyError.value = it.message?.substringAfter("：")?.takeIf(String::isNotBlank) ?: HeikaLocale.t("手机号绑定失败") }
        mutablePhoneBusy.value = false
    }

    private fun updatePrivacyValue(key: String, value: Any) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (auth.restore() == null) { mutablePrivacyError.value = "登录后管理账号隐私偏好"; return@launch }
        val before = mutablePrivacyData.value?.opt(key)
        mutablePrivacyData.value = org.json.JSONObject((mutablePrivacyData.value ?: org.json.JSONObject()).toString()).put(key, value)
        runCatching { repository.updateAccountPrivacy(org.json.JSONObject().put(key, value)) }
            .onSuccess { mutablePrivacyData.value = org.json.JSONObject((mutablePrivacyData.value ?: org.json.JSONObject()).toString()).put(key, value); mutablePrivacyError.value = null }
            .onFailure { if (before != null && before !== org.json.JSONObject.NULL) mutablePrivacyData.value = mutablePrivacyData.value?.let { org.json.JSONObject(it.toString()).put(key, before) }; mutablePrivacyError.value = "隐私偏好保存失败，请重试" }
    }

    fun unblockAccount(userId: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val current = mutablePrivacyData.value ?: return@launch
        val rows = current.optJSONArray("blocked") ?: org.json.JSONArray()
        val previous = current.toString()
        mutablePrivacyData.value = org.json.JSONObject(previous).put("blocked", org.json.JSONArray((0 until rows.length()).mapNotNull { rows.optJSONObject(it) }.filterNot { it.optString("id") == userId }))
        runCatching { repository.unblockAccount(userId) }
            .onFailure { mutablePrivacyData.value = org.json.JSONObject(previous); mutablePrivacyError.value = "解除屏蔽失败，请重试" }
            .onSuccess { mutablePrivacyError.value = null }
    }

    fun setCommentsEnabled(value: Boolean) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (auth.restore() == null) { mutableNotificationError.value = "登录后同步站内通知偏好"; return@launch }
        val previous = mutableCommentsEnabled.value ?: return@launch
        mutableCommentsEnabled.value = value
        runCatching { repository.updateNotificationSettings(commentsEnabled = value) }
            .onFailure { mutableCommentsEnabled.value = previous; mutableNotificationError.value = it.message ?: HeikaLocale.t("通知偏好保存失败") }
    }

    fun setCreatorIncentiveEnabled(value: Boolean) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (auth.restore() == null) { mutableNotificationError.value = "登录后同步站内通知偏好"; return@launch }
        val previous = mutableCreatorIncentiveEnabled.value ?: return@launch
        mutableCreatorIncentiveEnabled.value = value
        runCatching { repository.updateNotificationSettings(creatorIncentiveEnabled = value) }
            .onFailure { mutableCreatorIncentiveEnabled.value = previous; mutableNotificationError.value = it.message ?: HeikaLocale.t("通知偏好保存失败") }
    }

    fun setCreatorMilestoneEnabled(value: Boolean) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (auth.restore() == null) { mutableNotificationError.value = "登录后同步站内通知偏好"; return@launch }
        val previous = mutableCreatorMilestoneEnabled.value ?: return@launch
        mutableCreatorMilestoneEnabled.value = value
        runCatching { repository.updateNotificationSettings(creatorMilestoneEnabled = value) }
            .onFailure { mutableCreatorMilestoneEnabled.value = previous; mutableNotificationError.value = it.message ?: HeikaLocale.t("通知偏好保存失败") }
    }

    fun setCreatorDailyMode(mode: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (auth.restore() == null) { mutableNotificationError.value = "登录后同步站内通知偏好"; return@launch }
        val normalized = mode.lowercase().takeIf { it in setOf("auto", "on", "off") } ?: return@launch
        val previous = mutableCreatorDailyMode.value ?: return@launch
        mutableCreatorDailyMode.value = normalized
        runCatching { repository.updateNotificationSettings(creatorDailyMode = normalized) }
            .onSuccess { res ->
                if (res.has("dailyAutoEligible")) mutableDailyAutoEligible.value = res.optBoolean("dailyAutoEligible", mutableDailyAutoEligible.value)
                if (res.has("daily30dViews")) mutableDaily30dViews.value = res.optInt("daily30dViews", mutableDaily30dViews.value).coerceAtLeast(0)
            }
            .onFailure { mutableCreatorDailyMode.value = previous; mutableNotificationError.value = it.message ?: HeikaLocale.t("通知偏好保存失败") }
    }

    fun setTheme(value: String) = viewModelScope.launch(HeikaCoroutineGuard) { preferences.setTheme(value) }
    fun setAppLanguage(value: String) = viewModelScope.launch(HeikaCoroutineGuard) { preferences.setAppLanguage(value) }
    fun generateRecoveryCodes(
        stepUpBody: org.json.JSONObject? = null,
        fromStepUp: Boolean = false,
    ) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableRecoveryCodesLoading.value) return@launch
        if (auth.restore() == null) {
            val authMsg = HeikaLocale.t("登录后生成账号恢复码")
            if (fromStepUp) mutableRecoveryStepUpError.value = authMsg else mutablePrivacyError.value = authMsg
            return@launch
        }
        mutableRecoveryCodesLoading.value = true
        mutablePrivacyError.value = null
        mutableRecoveryStepUpError.value = null
        if (!fromStepUp) mutableRecoveryCodes.value = emptyList()
        try {
            mutableRecoveryCodes.value = repository.generateRecoveryCodes(stepUpBody)
            mutableRecoveryStepUpOpen.value = false
            mutableRecoveryStepUpHint.value = null
            mutableRecoveryStepUpError.value = null
            mutablePrivacyError.value = null
            loadSecurityCenter(silent = true)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (err: Exception) {
            val rawMsg = err.message?.trim().orEmpty()
            val msg = if (rawMsg.contains("返回 HTTP ") && rawMsg.contains("：")) {
                rawMsg.substringAfter("：").trim()
            } else {
                rawMsg
            }
            val isStepUpError = msg.contains("二次核验") ||
                msg.contains("认证器动态码") ||
                msg.contains("密保答案") ||
                msg.contains("当前密码") ||
                msg.contains("密保问题")
            if (isStepUpError) {
                if (!fromStepUp) {
                    mutableRecoveryStepUpHint.value = msg.ifBlank {
                        HeikaLocale.t("为保障账号安全，请先完成二次核验后再重新生成账号恢复码")
                    }
                    mutableRecoveryStepUpError.value = null
                    mutableRecoveryStepUpOpen.value = true
                    if (mutableSecurityData.value == null && !mutableSecurityLoading.value) {
                        loadSecurityCenter(silent = true)
                    }
                } else {
                    mutableRecoveryStepUpError.value = msg.ifBlank { HeikaLocale.t("核验失败，请检查后重试") }
                }
            } else {
                val fallbackMsg = msg.ifBlank { HeikaLocale.t("恢复码生成失败，请重试") }
                if (fromStepUp) mutableRecoveryStepUpError.value = fallbackMsg else mutablePrivacyError.value = fallbackMsg
            }
        } finally {
            mutableRecoveryCodesLoading.value = false
        }
    }
    fun dismissRecoveryStepUp() {
        if (mutableRecoveryCodesLoading.value) return
        mutableRecoveryStepUpOpen.value = false
        mutableRecoveryStepUpError.value = null
        mutableRecoveryStepUpHint.value = null
    }
    fun clearPrivacyError() { mutablePrivacyError.value = null }
    fun clearRecoveryCodes() { mutableRecoveryCodes.value = emptyList() }

    fun loadSecurityCenter(silent: Boolean = false) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (auth.restore() == null) return@launch
        if (!silent) mutableSecurityLoading.value = true
        runCatching { auth.getSecurityCenter() }
            .onSuccess { mutableSecurityData.value = it }
            .onFailure { err ->
                if (!silent) mutablePrivacyError.value = err.message ?: HeikaLocale.t("安全状态读取失败")
            }
        if (!silent) mutableSecurityLoading.value = false
    }

    private fun performSecurityAction(body: org.json.JSONObject, okMsg: String? = null, onData: ((org.json.JSONObject) -> Unit)? = null) =
        viewModelScope.launch(HeikaCoroutineGuard) {
            if (mutableSecurityBusy.value) return@launch
            mutableSecurityBusy.value = true
            runCatching { auth.postSecurityAction(body) }
                .onSuccess { data ->
                    val current = org.json.JSONObject((mutableSecurityData.value ?: org.json.JSONObject()).toString())
                    if (data.has("sessions")) current.put("sessions", data.optJSONArray("sessions"))
                    if (data.has("mfa")) current.put("mfa", data.optJSONObject("mfa"))
                    if (data.has("events")) current.put("events", data.optJSONArray("events"))
                    mutableSecurityData.value = current
                    onData?.invoke(data)
                    if (!okMsg.isNullOrBlank()) mutableMessage.value = okMsg
                }
                .onFailure { err -> mutableMessage.value = err.message ?: HeikaLocale.t("安全操作失败") }
            mutableSecurityBusy.value = false
        }

    fun revokeSecuritySession(sessionId: String) = performSecurityAction(
        org.json.JSONObject().put("action", "revoke_session").put("sessionId", sessionId),
        "已移除该设备并强制下线",
    )

    fun revokeOtherSecuritySessions() = performSecurityAction(
        org.json.JSONObject().put("action", "revoke_other_sessions"),
        "已下线其他全部设备",
    )

    fun renameSecuritySession(sessionId: String, alias: String) = performSecurityAction(
        org.json.JSONObject().put("action", "rename_session").put("sessionId", sessionId).put("alias", alias.trim()),
        if (alias.isBlank()) "已清除设备备注" else "已更新设备备注",
    )

    fun setLoginAlertEmail(enabled: Boolean) = performSecurityAction(
        org.json.JSONObject().put("action", "update_security_prefs").put("loginAlertEmail", enabled),
        if (enabled) "已开启新设备邮件提醒" else "已关闭新设备邮件提醒",
    )

    fun startTotpSetup() = performSecurityAction(org.json.JSONObject().put("action", "totp_setup")) { data ->
        val secret = data.optString("secret")
        val uri = data.optString("otpauthUri")
        if (secret.isNotBlank()) mutableTotpSetup.value = secret to uri
    }

    fun dismissTotpSetup() { mutableTotpSetup.value = null }

    fun confirmTotpSetup(code: String) = performSecurityAction(
        org.json.JSONObject().put("action", "totp_confirm").put("code", code.trim()),
        "认证器已绑定成功",
    ) { mutableTotpSetup.value = null }

    fun disableTotp() = performSecurityAction(
        org.json.JSONObject().put("action", "totp_disable"),
        "已解绑认证器",
    )

    fun saveSecurityQuestions(q1: String, a1: String, q2: String, a2: String) = performSecurityAction(
        org.json.JSONObject()
            .put("action", "save_security_questions")
            .put(
                "questions",
                org.json.JSONArray()
                    .put(org.json.JSONObject().put("question", q1.trim()).put("answer", a1.trim()))
                    .put(org.json.JSONObject().put("question", q2.trim()).put("answer", a2.trim())),
            ),
        "2 道密保已加密保存",
    )

    fun setMfaBetaEnabled(enabled: Boolean) = performSecurityAction(
        org.json.JSONObject()
            .put("action", "set_mfa_beta")
            .put("enabled", enabled)
            .put("betaRiskAccepted", true)
            .put("recoveryConfirmed", true),
        if (enabled) "已开启二级验证（Beta）" else "已关闭二级验证（Beta）",
    )

    fun toggleMfaMethod(key: String, enabled: Boolean) = performSecurityAction(
        org.json.JSONObject()
            .put("action", "update_mfa_methods")
            .put("methods", org.json.JSONObject().put(key, enabled)),
        "已更新二级验证方式",
    )
    fun setPageTransition(value: String) = viewModelScope.launch(HeikaCoroutineGuard) { preferences.setPageTransition(value) }

    fun setMotionMode(value: String) { viewModelScope.launch(HeikaCoroutineGuard) { preferences.setMotionMode(value) } }

    fun setMotionSpeed(value: String) { viewModelScope.launch(HeikaCoroutineGuard) { preferences.setMotionSpeed(value) } }

    fun setMotionGlass(value: Boolean) { viewModelScope.launch(HeikaCoroutineGuard) { preferences.setMotionGlass(value) } }

    fun setMotionHaptics(value: Boolean) { viewModelScope.launch(HeikaCoroutineGuard) { preferences.setMotionHaptics(value) } }

    fun resetMotionSettings() { viewModelScope.launch(HeikaCoroutineGuard) { preferences.resetMotionSettings() } }
    fun setFontChoice(value: String) = viewModelScope.launch(HeikaCoroutineGuard) { preferences.setFontChoice(value) }
    fun setFontScope(value: String) = viewModelScope.launch(HeikaCoroutineGuard) { preferences.setFontScope(value) }

    private suspend fun refreshFontSnapshot() {
        val snapshot = withContext(Dispatchers.IO) {
            listOf(
                HeikaFontDownloader.downloadedFontIds(appContext),
                HeikaFontDownloader.listCustomFonts(appContext),
                HeikaFontDownloader.downloadedCacheSizeBytes(appContext),
                HeikaFontDownloader.cloudDownloadedCacheSizeBytes(appContext),
            )
        }
        @Suppress("UNCHECKED_CAST")
        mutableDownloadedFontIds.value = snapshot[0] as Set<String>
        @Suppress("UNCHECKED_CAST")
        mutableCustomFonts.value = snapshot[1] as List<LocalCustomFontDescriptor>
        mutableFontCacheBytes.value = snapshot[2] as Long
        mutableCloudFontCacheBytes.value = snapshot[3] as Long
    }

    fun refreshFontState(fetchRemote: Boolean = true) = viewModelScope.launch(HeikaCoroutineGuard) {
        refreshFontSnapshot()
        if (fetchRemote && !mutableFontManifestLoading.value) {
            mutableFontManifestLoading.value = true
            try {
                mutableFontManifest.value = HeikaFontDownloader.fetchManifest()
            } finally {
                mutableFontManifestLoading.value = false
            }
        }
    }

    fun importLocalFont(
        uri: Uri,
        displayName: String? = null,
        onError: ((String) -> Unit)? = null,
    ) = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableFontImporting.value) return@launch
        mutableFontImporting.value = true
        try {
            val result = HeikaFontDownloader.importLocalFont(appContext, uri, displayName)
            result.onSuccess { descriptor ->
                refreshFontSnapshot()
                HeikaFontCatalog.reloadFont(appContext, descriptor.choiceId)
                preferences.setFontChoice(descriptor.choiceId)
                HeikaNoticeBus.show(HeikaLocale.t("已导入并应用「${descriptor.name}」"), HeikaNoticeKind.SUCCESS)
            }.onFailure { err ->
                if (err !is CancellationException) {
                    val msg = err.message ?: HeikaLocale.t("字体导入失败，请检查文件格式与大小")
                    HeikaNoticeBus.show(msg, HeikaNoticeKind.ERROR)
                    onError?.invoke(msg)
                }
            }
        } finally {
            mutableFontImporting.value = false
        }
    }

    fun renameCustomFont(id: String, newName: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val updated = withContext(Dispatchers.IO) {
            HeikaFontDownloader.renameCustomFont(appContext, id, newName)
        }
        if (updated != null) {
            HeikaFontCatalog.updateCustomFontName(updated.choiceId, updated.name)
            refreshFontSnapshot()
            HeikaNoticeBus.show(HeikaLocale.t("已重命名为「${updated.name}」"), HeikaNoticeKind.SUCCESS)
        } else {
            HeikaNoticeBus.show(HeikaLocale.t("重命名失败，请输入有效名称"), HeikaNoticeKind.ERROR)
        }
    }

    fun deleteCustomFont(id: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        val safeId = HeikaFontDownloader.normalizeCustomId(id) ?: return@launch
        val choiceId = "${HeikaFontDownloader.CUSTOM_FONT_PREFIX}$safeId"
        withContext(Dispatchers.IO) {
            HeikaFontDownloader.deleteCustomFont(appContext, safeId)
        }
        refreshFontSnapshot()
        HeikaFontCatalog.evictFont(choiceId)
        if (preferences.fontChoice.first() == choiceId) {
            preferences.setFontChoice("oppo_sans")
        }
        HeikaNoticeBus.show(HeikaLocale.t("已删除本地导入字体"), HeikaNoticeKind.INFO)
    }

    fun downloadFont(descriptor: RemoteFontDescriptor) {
        if (descriptor.id in fontDownloadJobs) return
        val job = viewModelScope.launch(HeikaCoroutineGuard) {
            val currentJob = coroutineContext[Job]
            mutableFontDownloadProgress.value = mutableFontDownloadProgress.value + (descriptor.id to 0f)
            try {
                val result = HeikaFontDownloader.downloadFont(appContext, descriptor) { progress ->
                    if (fontDownloadJobs[descriptor.id] === currentJob) {
                        mutableFontDownloadProgress.value = mutableFontDownloadProgress.value + (descriptor.id to progress)
                    }
                }
                result.onSuccess {
                    refreshFontSnapshot()
                    HeikaFontCatalog.reloadFont(appContext, descriptor.id)
                    preferences.setFontChoice(descriptor.id)
                    HeikaNoticeBus.show(HeikaLocale.t("已下载并应用「${descriptor.name}」"), HeikaNoticeKind.SUCCESS)
                }.onFailure { err ->
                    if (err !is CancellationException) {
                        HeikaNoticeBus.show(err.message ?: HeikaLocale.t("字体下载失败，请稍后重试"), HeikaNoticeKind.ERROR)
                    }
                }
            } finally {
                if (fontDownloadJobs[descriptor.id] === currentJob) {
                    fontDownloadJobs.remove(descriptor.id)
                    mutableFontDownloadProgress.value = mutableFontDownloadProgress.value - descriptor.id
                }
            }
        }
        fontDownloadJobs[descriptor.id] = job
    }

    fun cancelFontDownload(id: String) {
        val job = fontDownloadJobs.remove(id)
        mutableFontDownloadProgress.value = mutableFontDownloadProgress.value - id
        if (job != null) {
            job.cancel()
            HeikaNoticeBus.show(HeikaLocale.t("已取消字体下载"), HeikaNoticeKind.INFO)
        }
    }

    fun deleteDownloadedFont(id: String) = viewModelScope.launch(HeikaCoroutineGuard) {
        fontDownloadJobs.remove(id)?.cancel()
        mutableFontDownloadProgress.value = mutableFontDownloadProgress.value - id
        withContext(Dispatchers.IO) {
            HeikaFontDownloader.deleteFont(appContext, id)
        }
        refreshFontSnapshot()
        HeikaFontCatalog.evictFont(id)
        if (preferences.fontChoice.first() == id) {
            preferences.setFontChoice("oppo_sans")
        }
        HeikaNoticeBus.show(HeikaLocale.t("已删除本地字体文件"), HeikaNoticeKind.INFO)
    }

    fun clearAllDownloadedFonts() = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableFontCacheClearing.value) return@launch
        mutableFontCacheClearing.value = true
        try {
            fontDownloadJobs.values.forEach { it.cancel() }
            fontDownloadJobs.clear()
            mutableFontDownloadProgress.value = emptyMap()
            withContext(Dispatchers.IO) {
                HeikaFontDownloader.clearAllDownloadedFonts(appContext, includeCustomFonts = false)
            }
            refreshFontSnapshot()
            HeikaFontCatalog.evictAllDownloaded(includeCustomFonts = false)
            if (preferences.fontChoice.first() in HeikaFontCatalog.remoteChoices) {
                preferences.setFontChoice("oppo_sans")
            }
            mutableMessage.value = "已清理下载的云端字体缓存（本地导入字体已保留）"
            HeikaNoticeBus.show(HeikaLocale.t("已清理下载的云端字体缓存"), HeikaNoticeKind.SUCCESS)
        } catch (error: Exception) {
            mutableMessage.value = error.message ?: HeikaLocale.t("字体缓存清理失败")
        } finally {
            mutableFontCacheClearing.value = false
        }
    }

    fun clearAllCaches() = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableAllCacheClearing.value || mutableCacheClearing.value || mutableBannerCacheClearing.value || mutableFontCacheClearing.value) {
            return@launch
        }
        mutableAllCacheClearing.value = true
        mutableCacheClearing.value = true
        mutableBannerCacheClearing.value = true
        mutableFontCacheClearing.value = true
        try {
            fontDownloadJobs.values.forEach { it.cancel() }
            fontDownloadJobs.clear()
            mutableFontDownloadProgress.value = emptyMap()
            imageCache.clear()
            bannerMediaCache.cancelAllPreloads()
            bannerMediaCache.clear()
            withContext(Dispatchers.IO) {
                HeikaFontDownloader.clearAllDownloadedFonts(appContext, includeCustomFonts = false)
            }
            mutableCacheBytes.value = imageCache.sizeBytes()
            mutableBannerCacheBytes.value = bannerMediaCache.sizeBytes()
            refreshFontSnapshot()
            HeikaFontCatalog.evictAllDownloaded(includeCustomFonts = false)
            if (preferences.fontChoice.first() in HeikaFontCatalog.remoteChoices) {
                preferences.setFontChoice("oppo_sans")
            }
            mutableMessage.value = "已清理全部缓存"
            HeikaNoticeBus.show(HeikaLocale.t("已清理全部缓存"), HeikaNoticeKind.SUCCESS)
        } catch (error: Exception) {
            mutableMessage.value = error.message ?: HeikaLocale.t("缓存清理失败")
        } finally {
            mutableFontCacheClearing.value = false
            mutableBannerCacheClearing.value = false
            mutableCacheClearing.value = false
            mutableAllCacheClearing.value = false
        }
    }
    fun setFeedLayout(value: String) = viewModelScope.launch(HeikaCoroutineGuard) { preferences.setFeedLayout(value) }
    fun setReadingMode(value: String) = viewModelScope.launch(HeikaCoroutineGuard) { preferences.setReadingMode(value) }
    fun setBodyTextScale(value: Float) = viewModelScope.launch(HeikaCoroutineGuard) { preferences.setBodyTextScale(value) }
    fun setTitleTextScale(value: Float) = viewModelScope.launch(HeikaCoroutineGuard) { preferences.setTitleTextScale(value) }
    fun setReadingProgressVisible(value: Boolean) = viewModelScope.launch(HeikaCoroutineGuard) { preferences.setReadingProgressVisible(value) }
    fun setCacheCapacity(value: Int) = viewModelScope.launch(HeikaCoroutineGuard) { imageCache.resize(value) }
    fun refreshCacheUsage() = viewModelScope.launch(HeikaCoroutineGuard) {
        mutableCacheBytes.value = imageCache.sizeBytes()
        mutableBannerCacheBytes.value = bannerMediaCache.sizeBytes()
        refreshFontSnapshot()
    }

    /** 只清轮播视频缓存：不动图片缓存、不动账号与草稿。 */
    fun clearBannerCache() = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableBannerCacheClearing.value) return@launch
        mutableBannerCacheClearing.value = true
        try {
            bannerMediaCache.cancelAllPreloads()
            bannerMediaCache.clear()
            mutableBannerCacheBytes.value = bannerMediaCache.sizeBytes()
            mutableMessage.value = "已清理轮播视频缓存"
        } catch (error: Exception) {
            mutableMessage.value = error.message ?: HeikaLocale.t("轮播缓存清理失败")
        } finally {
            mutableBannerCacheClearing.value = false
        }
    }
    fun notifyMessage(text: String) { mutableMessage.value = text }

    fun clearImageCache() = viewModelScope.launch(HeikaCoroutineGuard) {
        if (mutableCacheClearing.value) return@launch
        mutableCacheClearing.value = true
        try { imageCache.clear(); mutableCacheBytes.value = imageCache.sizeBytes(); mutableMessage.value = "已清理可重新下载的图片缓存" }
        catch (error: Exception) { mutableMessage.value = error.message ?: HeikaLocale.t("缓存清理失败") }
        finally { mutableCacheClearing.value = false }
    }
    fun signOut(onDone: () -> Unit) = viewModelScope.launch(HeikaCoroutineGuard) {
        runCatching { auth.signOut() }
        cachedAdminAccess = null
        onDone()
    }

    private companion object {
        @Volatile private var cachedAdminAccess: Pair<String, Boolean>? = null
    }
}
