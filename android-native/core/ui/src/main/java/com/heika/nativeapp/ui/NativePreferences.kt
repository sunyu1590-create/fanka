package com.heika.nativeapp.ui

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.heika.nativeapp.data.HeikaPost
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import org.json.JSONArray
import org.json.JSONObject

private val Context.userPrefs by preferencesDataStore("heika_native_preferences")
/** 高频/大体积 JSON 独立分库，避免阅读进度、轮播、搜索历史写入唤醒根主题/动效监听。 */
private val Context.userBlobPrefs by preferencesDataStore("heika_native_blobs")

data class ReadingBackgroundConfig(
    val mode: String = "default",
    val solidColorHex: String = "#121316",
    val imagePath: String = "",
    val blurDp: Float = 12f,
    val dimAlpha: Float = 0.46f,
)

/** 解析场景最终生效的背景配置：default / follow_global 自动回退到全局背景。 */
fun resolveEffectiveBackground(
    scene: ReadingBackgroundConfig,
    global: ReadingBackgroundConfig,
): ReadingBackgroundConfig =
    if (scene.mode == "default" || scene.mode == "follow_global") global else scene

/** 最近翻开的内容快照：只用于发现页「继续阅读」卡片，不参与任何推荐计算。 */
data class RecentOpenedPost(
    val key: String,
    val title: String,
    val tag: String,
    val author: String,
    val cover: String?,
    val excerpt: String,
    val date: String,
    val openedAt: Long,
)

data class ThemeScheduleConfig(
    val enabled: Boolean = false,
    val darkStartHour: Int = 22,
    val darkEndHour: Int = 7,
    val pairReadingBackground: Boolean = false,
)

@Singleton
class NativePreferences @Inject constructor(@ApplicationContext context: Context) {
    private val dataStore = context.userPrefs
    private val blobStore = context.userBlobPrefs
    private val themeKey = stringPreferencesKey("theme")
    private val appLanguageKey = stringPreferencesKey("app_language")
    private val imageCacheKey = intPreferencesKey("image_cache_mb")
    private val feedLayoutKey = stringPreferencesKey("feed_layout")
    private val readingModeKey = stringPreferencesKey("reading_mode")
    private val pageTransitionKey = stringPreferencesKey("page_transition")
    // Motion 2.0：四档模式 / 三档速度 / 玻璃材质 / 触觉反馈，与网页端 heika-motion-v2 对应。
    private val motionModeKey = stringPreferencesKey("motion_mode")
    private val motionSpeedKey = stringPreferencesKey("motion_speed")
    private val motionGlassKey = booleanPreferencesKey("motion_glass")
    private val motionHapticsKey = booleanPreferencesKey("motion_haptics")
    private val turboPerformanceKey = booleanPreferencesKey("turbo_performance_mode")
    private val depthTransitionBlurKey = booleanPreferencesKey("depth_transition_blur")
    private val smartPromptsKey = booleanPreferencesKey("smart_prompts_enabled")
    private val dataSaverKey = booleanPreferencesKey("data_saver_enabled")
    private val smartDismissedKey = stringPreferencesKey("smart_prompt_dismissed_keys")
    private val autoPerfCheckedKey = booleanPreferencesKey("auto_perf_checked")
    private val welcomeTourDoneKey = booleanPreferencesKey("welcome_tour_v1_done")
    private val fontChoiceKey = stringPreferencesKey("font_choice")
    private val fontScopeKey = stringPreferencesKey("font_scope")
    private val bodyTextSizeKey = stringPreferencesKey("body_text_size")
    private val titleTextSizeKey = stringPreferencesKey("title_text_size")
    // 无级字号：0.85–1.35 的倍率，旧的三档字符串只作为迁移来源保留读取。
    private val bodyTextScaleKey = floatPreferencesKey("body_text_scale")
    private val titleTextScaleKey = floatPreferencesKey("title_text_scale")
    private val readingProgressVisibleKey = booleanPreferencesKey("reading_progress_visible")
    private val searchHistoryKey = stringPreferencesKey("search_history")
    private val networkNoticeVersionKey = stringPreferencesKey("network_notice_seen_version")
    private val networkNoticeLastShownKey = longPreferencesKey("network_notice_last_shown_at")
    private val networkNoticeDisabledVersionKey = intPreferencesKey("network_notice_disabled_version")
    private val skippedUpdateCodeKey = intPreferencesKey("skipped_update_code")
    private val decorKey = stringPreferencesKey("decor_config")
    private val decorDraftKey = stringPreferencesKey("decor_working_draft")
    private val homeBannersKey = stringPreferencesKey("home_banners_payload")
    /** 轮播快照落盘时间：用于按服务端下发的 ttl 判断离线内容是否还有效。 */
    private val homeBannersSavedAtKey = longPreferencesKey("home_banners_saved_at")
    /** 阅读进度：{ "postId": {"u": userId, "f": 0.42, "t": 时间戳} }，按用户隔离。 */
    private val readingProgressKey = stringPreferencesKey("reading_progress")
    /** 最近翻开的内容：最多保留 12 条，按打开时间倒序。 */
    private val recentOpenedKey = stringPreferencesKey("recent_opened_posts")
    /** 聊天装扮：{ "userId": {"theme":..,"bubble":..,"scale":..} }，按账号隔离。 */
    private val chatDecorKey = stringPreferencesKey("chat_decor")
    private val readingBgKey = stringPreferencesKey("reading_bg_config")
    private val chatBgKey = stringPreferencesKey("chat_bg_config")
    private val globalBgKey = stringPreferencesKey("global_bg_config")
    private val homeBgKey = stringPreferencesKey("home_bg_config")
    private val discoverBgKey = stringPreferencesKey("discover_bg_config")
    private val liquidGlassPresetKey = stringPreferencesKey("liquid_glass_preset")
    private val liquidGlassConfigKey = stringPreferencesKey("liquid_glass_config")
    private val themeScheduleKey = stringPreferencesKey("theme_schedule_config")
    private val readingLineSpacingKey = floatPreferencesKey("reading_line_spacing_scale")
    private val offlineReadableKeysKey = stringPreferencesKey("offline_readable_post_keys")

    val theme: Flow<String> = dataStore.data.map { it[themeKey] ?: "system" }.distinctUntilChanged()
    val appLanguage: Flow<String> = dataStore.data.map { com.heika.nativeapp.data.HeikaLocale.normalizeMode(it[appLanguageKey]) }.distinctUntilChanged()
    val imageCacheMb: Flow<Int> = dataStore.data.map { it[imageCacheKey] ?: 256 }.distinctUntilChanged()
    val feedLayout: Flow<String> = dataStore.data.map { it[feedLayoutKey] ?: "waterfall" }.distinctUntilChanged()
    val readingMode: Flow<String> = dataStore.data.map { it[readingModeKey] ?: "standard" }.distinctUntilChanged()
    val pageTransition: Flow<String> = dataStore.data.map { value ->
        HeikaPageTransitions.normalize(value[pageTransitionKey].orEmpty())
    }.distinctUntilChanged()
    val motionSettings: Flow<HeikaMotionSettings> = dataStore.data.map { value ->
        HeikaMotionSettings(
            mode = HeikaMotion.normalizeMode(value[motionModeKey].orEmpty()),
            speed = HeikaMotion.normalizeSpeed(value[motionSpeedKey].orEmpty()),
            glass = value[motionGlassKey] ?: true,
            haptics = value[motionHapticsKey] ?: true,
            turboPerformance = value[turboPerformanceKey] ?: false,
            smartPrompts = value[smartPromptsKey] ?: true,
            dataSaver = value[dataSaverKey] ?: false,
            depthTransitionBlur = value[depthTransitionBlurKey] ?: false,
        )
    }.distinctUntilChanged()
    val smartDismissedKeys: Flow<Set<String>> = dataStore.data.map { prefs ->
        runCatching {
            val arr = JSONArray(prefs[smartDismissedKey].orEmpty())
            buildSet { for (i in 0 until arr.length()) arr.optString(i).takeIf(String::isNotBlank)?.let(::add) }
        }.getOrDefault(emptySet())
    }.distinctUntilChanged()
    val autoPerfChecked: Flow<Boolean> = dataStore.data.map { it[autoPerfCheckedKey] ?: false }.distinctUntilChanged()
    /** Built-in fonts plus on-demand SIL OFL 1.1 font choices. */
    val fontChoice: Flow<String> = dataStore.data.map { value ->
        HeikaFontCatalog.normalize(value[fontChoiceKey].orEmpty())
    }.distinctUntilChanged()
    val fontScope: Flow<String> = dataStore.data.map { value ->
        HeikaFontCatalog.normalizeScope(value[fontScopeKey].orEmpty())
    }.distinctUntilChanged()
    val bodyTextScale: Flow<Float> = dataStore.data.map { value ->
        (value[bodyTextScaleKey] ?: legacyTextScale(value[bodyTextSizeKey], title = false)).coerceIn(0.85f, 1.35f)
    }.distinctUntilChanged()
    val titleTextScale: Flow<Float> = dataStore.data.map { value ->
        (value[titleTextScaleKey] ?: legacyTextScale(value[titleTextSizeKey], title = true)).coerceIn(0.85f, 1.3f)
    }.distinctUntilChanged()
    val recentOpened: Flow<List<RecentOpenedPost>> = blobStore.data.map { prefs ->
        val raw = prefs[recentOpenedKey] ?: dataStore.data.first()[recentOpenedKey].orEmpty()
        runCatching {
            val array = JSONArray(raw)
            (0 until array.length()).mapNotNull { index ->
                val row = array.optJSONObject(index) ?: return@mapNotNull null
                val key = row.optString("key")
                if (key.isBlank()) null else RecentOpenedPost(
                    key = key,
                    title = row.optString("title"),
                    tag = row.optString("tag"),
                    author = row.optString("author"),
                    cover = row.optString("cover").takeIf(String::isNotBlank),
                    excerpt = row.optString("excerpt"),
                    date = row.optString("date"),
                    openedAt = row.optLong("openedAt"),
                )
            }
        }.getOrDefault(emptyList())
    }.distinctUntilChanged()
    /** 阅读进度条默认关闭；关闭时不渲染，也不为它留出任何高度。 */
    val readingProgressVisible: Flow<Boolean> = dataStore.data.map { it[readingProgressVisibleKey] ?: false }.distinctUntilChanged()
    val readingLineSpacingScale: Flow<Float> = dataStore.data.map { (it[readingLineSpacingKey] ?: 1.0f).coerceIn(0.85f, 1.45f) }.distinctUntilChanged()
    val themeSchedule: Flow<ThemeScheduleConfig> = dataStore.data.map { prefs ->
        val raw = prefs[themeScheduleKey]
        if (raw.isNullOrBlank()) ThemeScheduleConfig()
        else runCatching {
            val obj = JSONObject(raw)
            ThemeScheduleConfig(
                enabled = obj.optBoolean("enabled", false),
                darkStartHour = obj.optInt("darkStartHour", 22).coerceIn(0, 23),
                darkEndHour = obj.optInt("darkEndHour", 7).coerceIn(0, 23),
                pairReadingBackground = obj.optBoolean("pairReadingBackground", false),
            )
        }.getOrDefault(ThemeScheduleConfig())
    }.distinctUntilChanged()
    val offlineReadableKeys: Flow<Set<String>> = blobStore.data.map { prefs ->
        val raw = prefs[offlineReadableKeysKey] ?: dataStore.data.first()[offlineReadableKeysKey].orEmpty()
        runCatching {
            val arr = JSONArray(raw)
            buildSet { for (i in 0 until arr.length()) arr.optString(i).takeIf(String::isNotBlank)?.let(::add) }
        }.getOrDefault(emptySet())
    }.distinctUntilChanged()
    val liquidGlassConfig: Flow<LiquidGlassConfig> = dataStore.data.map { prefs ->
        val raw = prefs[liquidGlassConfigKey]
        if (!raw.isNullOrBlank()) {
            runCatching {
                val obj = JSONObject(raw)
                val presetId = LiquidGlassPreset.fromId(obj.optString("presetId", prefs[liquidGlassPresetKey])).id
                val base = LiquidGlassPreset.fromId(presetId).defaultConfig
                LiquidGlassConfig(
                    presetId = presetId,
                    refractionStrength = obj.optDouble("refractionStrength", base.refractionStrength.toDouble()).toFloat(),
                    dispersionStrength = obj.optDouble("dispersionStrength", base.dispersionStrength.toDouble()).toFloat(),
                    blurRadiusDp = obj.optDouble("blurRadiusDp", base.blurRadiusDp.toDouble()).toFloat(),
                    tintAlpha = obj.optDouble("tintAlpha", base.tintAlpha.toDouble()).toFloat(),
                    rimBrightness = obj.optDouble("rimBrightness", base.rimBrightness.toDouble()).toFloat(),
                    jellyStrength = obj.optDouble("jellyStrength", base.jellyStrength.toDouble()).toFloat(),
                    pressBloomStrength = obj.optDouble("pressBloomStrength", base.pressBloomStrength.toDouble()).toFloat(),
                    shadersEnabled = obj.optBoolean("shadersEnabled", base.shadersEnabled),
                ).normalized()
            }.getOrElse { LiquidGlassPreset.fromId(prefs[liquidGlassPresetKey]).defaultConfig }
        } else {
            LiquidGlassPreset.fromId(prefs[liquidGlassPresetKey]).defaultConfig
        }
    }.distinctUntilChanged()
    val liquidGlassPreset: Flow<String> = liquidGlassConfig.map { it.presetId }.distinctUntilChanged()
    val globalBackground: Flow<ReadingBackgroundConfig> = dataStore.data.map { prefs ->
        parseBackgroundConfig(prefs[globalBgKey], defaultMode = "default")
    }.distinctUntilChanged()
    val homeBackground: Flow<ReadingBackgroundConfig> = dataStore.data.map { prefs ->
        parseBackgroundConfig(prefs[homeBgKey], defaultMode = "follow_global")
    }.distinctUntilChanged()
    val discoverBackground: Flow<ReadingBackgroundConfig> = dataStore.data.map { prefs ->
        parseBackgroundConfig(prefs[discoverBgKey], defaultMode = "follow_global")
    }.distinctUntilChanged()
    val readingBackground: Flow<ReadingBackgroundConfig> = dataStore.data.map { prefs ->
        parseBackgroundConfig(prefs[readingBgKey], defaultMode = "default")
    }.distinctUntilChanged()
    val chatBackground: Flow<ReadingBackgroundConfig> = dataStore.data.map { prefs ->
        parseBackgroundConfig(prefs[chatBgKey], defaultMode = "default")
    }.distinctUntilChanged()
    private fun parseBackgroundConfig(raw: String?, defaultMode: String = "default"): ReadingBackgroundConfig {
        if (raw.isNullOrBlank()) return ReadingBackgroundConfig(mode = defaultMode)
        return runCatching {
            val obj = JSONObject(raw)
            ReadingBackgroundConfig(
                mode = obj.optString("mode", defaultMode).takeIf { it in setOf("default", "follow_global", "ambient", "solid", "image") } ?: defaultMode,
                solidColorHex = obj.optString("solidColorHex", "#121316").ifBlank { "#121316" },
                imagePath = obj.optString("imagePath", ""),
                blurDp = obj.optDouble("blurDp", 12.0).toFloat().coerceIn(0f, 24f),
                dimAlpha = obj.optDouble("dimAlpha", 0.46).toFloat().coerceIn(0.10f, 0.78f),
            )
        }.getOrDefault(ReadingBackgroundConfig(mode = defaultMode))
    }
    val searchHistory: Flow<List<String>> = blobStore.data.map { values ->
        val raw = values[searchHistoryKey] ?: dataStore.data.first()[searchHistoryKey].orEmpty()
        runCatching {
            val saved = JSONArray(raw)
            buildList { for (index in 0 until saved.length()) add(saved.optString(index)) }
                .filter(String::isNotBlank).distinct().take(8)
        }.getOrDefault(emptyList())
    }.distinctUntilChanged()

    /** 根界面聚合偏好：合并为单路 Flow + distinctUntilChanged，避免任意单项变化触发多轮整树重组。 */
    val rootUiPrefs: Flow<AppRootUiPrefs> = dataStore.data.map { value ->
        AppRootUiPrefs(
            theme = value[themeKey] ?: "system",
            appLanguage = com.heika.nativeapp.data.HeikaLocale.normalizeMode(value[appLanguageKey]),
            pageTransition = HeikaPageTransitions.normalize(value[pageTransitionKey].orEmpty()),
            fontChoice = HeikaFontCatalog.normalize(value[fontChoiceKey].orEmpty()),
            fontScope = HeikaFontCatalog.normalizeScope(value[fontScopeKey].orEmpty()),
            bodyTextScale = (value[bodyTextScaleKey] ?: legacyTextScale(value[bodyTextSizeKey], title = false)).coerceIn(0.85f, 1.35f),
            titleTextScale = (value[titleTextScaleKey] ?: legacyTextScale(value[titleTextSizeKey], title = true)).coerceIn(0.85f, 1.3f),
            motionSettings = HeikaMotionSettings(
                mode = HeikaMotion.normalizeMode(value[motionModeKey].orEmpty()),
                speed = HeikaMotion.normalizeSpeed(value[motionSpeedKey].orEmpty()),
                glass = value[motionGlassKey] ?: true,
                haptics = value[motionHapticsKey] ?: true,
                turboPerformance = value[turboPerformanceKey] ?: false,
                smartPrompts = value[smartPromptsKey] ?: true,
                dataSaver = value[dataSaverKey] ?: false,
                depthTransitionBlur = value[depthTransitionBlurKey] ?: false,
            ),
            themeSchedule = value[themeScheduleKey]?.let { raw ->
                runCatching {
                    val obj = JSONObject(raw)
                    ThemeScheduleConfig(
                        enabled = obj.optBoolean("enabled", false),
                        darkStartHour = obj.optInt("darkStartHour", 22).coerceIn(0, 23),
                        darkEndHour = obj.optInt("darkEndHour", 7).coerceIn(0, 23),
                        pairReadingBackground = obj.optBoolean("pairReadingBackground", false),
                    )
                }.getOrDefault(ThemeScheduleConfig())
            } ?: ThemeScheduleConfig(),
        )
    }.distinctUntilChanged()

    suspend fun setTheme(theme: String) { dataStore.edit { it[themeKey] = theme } }
    suspend fun setAppLanguage(mode: String) {
        val normalized = com.heika.nativeapp.data.HeikaLocale.normalizeMode(mode)
        dataStore.edit { it[appLanguageKey] = normalized }
        com.heika.nativeapp.ui.HeikaI18n.sync(normalized)
    }
    suspend fun setImageCacheMb(value: Int) { dataStore.edit { it[imageCacheKey] = value.coerceIn(256, 512) } }

    /** 上次成功同步到的装扮配置，冷启动时先读它，避免底栏闪回默认样式。 */
    suspend fun decorJson(): String? = dataStore.data.map { it[decorKey] }.first()

    suspend fun setDecorJson(value: String?) {
        dataStore.edit { prefs ->
            if (value.isNullOrBlank()) prefs.remove(decorKey) else prefs[decorKey] = value
        }
    }

    /** 装扮工作室里「还没点应用」的编辑态：退出页面不该丢，下次进来接着改。 */
    suspend fun decorDraftJson(): String? = dataStore.data.map { it[decorDraftKey] }.first()

    suspend fun setDecorDraftJson(value: String?) {
        dataStore.edit { prefs ->
            if (value.isNullOrBlank()) prefs.remove(decorDraftKey) else prefs[decorDraftKey] = value
        }
    }
    suspend fun setFeedLayout(value: String) { dataStore.edit { it[feedLayoutKey] = if (value == "single") "single" else "waterfall" } }
    suspend fun setReadingMode(value: String) { dataStore.edit { it[readingModeKey] = value.takeIf { it in setOf("standard", "focus", "night") } ?: "standard" } }
    suspend fun setPageTransition(value: String) { dataStore.edit { it[pageTransitionKey] = HeikaPageTransitions.normalize(value) } }
    suspend fun setMotionMode(value: String) { dataStore.edit { it[motionModeKey] = HeikaMotion.normalizeMode(value) } }
    suspend fun setMotionSpeed(value: String) { dataStore.edit { it[motionSpeedKey] = HeikaMotion.normalizeSpeed(value) } }
    suspend fun setMotionGlass(value: Boolean) { dataStore.edit { it[motionGlassKey] = value } }
    suspend fun setMotionHaptics(value: Boolean) { dataStore.edit { it[motionHapticsKey] = value } }
    suspend fun setTurboPerformance(value: Boolean) { dataStore.edit { it[turboPerformanceKey] = value } }
    suspend fun setDepthTransitionBlur(value: Boolean) { dataStore.edit { it[depthTransitionBlurKey] = value } }
    suspend fun setSmartPrompts(value: Boolean) { dataStore.edit { it[smartPromptsKey] = value } }
    suspend fun setDataSaver(value: Boolean) { dataStore.edit { it[dataSaverKey] = value } }
    suspend fun markAutoPerfChecked() { dataStore.edit { it[autoPerfCheckedKey] = true } }
    suspend fun dismissSmartPrompt(key: String) {
        val clean = key.trim()
        if (clean.isEmpty()) return
        dataStore.edit { prefs ->
            val current = runCatching {
                val arr = JSONArray(prefs[smartDismissedKey].orEmpty())
                buildSet { for (i in 0 until arr.length()) arr.optString(i).takeIf(String::isNotBlank)?.let(::add) }
            }.getOrDefault(emptySet())
            prefs[smartDismissedKey] = JSONArray((current + clean).toList()).toString()
        }
    }
    suspend fun resetSmartPrompts() { dataStore.edit { it.remove(smartDismissedKey) } }
    suspend fun resetMotionSettings() { dataStore.edit { prefs ->
        prefs.remove(motionModeKey); prefs.remove(motionSpeedKey); prefs.remove(motionGlassKey); prefs.remove(motionHapticsKey); prefs.remove(turboPerformanceKey); prefs.remove(depthTransitionBlurKey)
    } }
    suspend fun setFontChoice(value: String) { dataStore.edit { it[fontChoiceKey] = HeikaFontCatalog.normalize(value) } }
    suspend fun setFontScope(value: String) { dataStore.edit { it[fontScopeKey] = HeikaFontCatalog.normalizeScope(value) } }
    suspend fun setBodyTextScale(value: Float) { dataStore.edit { it[bodyTextScaleKey] = value.coerceIn(0.85f, 1.35f) } }
    suspend fun setTitleTextScale(value: Float) { dataStore.edit { it[titleTextScaleKey] = value.coerceIn(0.85f, 1.3f) } }
    suspend fun setReadingProgressVisible(value: Boolean) { dataStore.edit { it[readingProgressVisibleKey] = value } }
    suspend fun setReadingLineSpacingScale(value: Float) { dataStore.edit { it[readingLineSpacingKey] = value.coerceIn(0.85f, 1.45f) } }
    suspend fun setThemeSchedule(config: ThemeScheduleConfig) {
        dataStore.edit { prefs ->
            prefs[themeScheduleKey] = JSONObject()
                .put("enabled", config.enabled)
                .put("darkStartHour", config.darkStartHour.coerceIn(0, 23))
                .put("darkEndHour", config.darkEndHour.coerceIn(0, 23))
                .put("pairReadingBackground", config.pairReadingBackground)
                .toString()
        }
    }
    suspend fun markOfflineReadable(key: String) {
        val clean = key.trim()
        if (clean.isEmpty()) return
        val legacyRaw = dataStore.data.first()[offlineReadableKeysKey].orEmpty()
        blobStore.edit { prefs ->
            val current = runCatching {
                val arr = JSONArray(prefs[offlineReadableKeysKey] ?: legacyRaw)
                buildList { for (i in 0 until arr.length()) arr.optString(i).takeIf(String::isNotBlank)?.let(::add) }
            }.getOrDefault(emptyList())
            val next = (listOf(clean) + current.filterNot { it == clean }).take(20)
            prefs[offlineReadableKeysKey] = JSONArray(next).toString()
        }
    }
    suspend fun setLiquidGlassPreset(presetId: String) {
        val preset = LiquidGlassPreset.fromId(presetId)
        setLiquidGlassConfig(preset.defaultConfig)
    }
    suspend fun setLiquidGlassConfig(config: LiquidGlassConfig) {
        val clean = config.normalized()
        dataStore.edit { prefs ->
            if (clean.shadersEnabled && clean.presetId != "lite") {
                prefs[turboPerformanceKey] = false
            }
            prefs[liquidGlassPresetKey] = clean.presetId
            prefs[liquidGlassConfigKey] = JSONObject()
                .put("presetId", clean.presetId)
                .put("refractionStrength", clean.refractionStrength.toDouble())
                .put("dispersionStrength", clean.dispersionStrength.toDouble())
                .put("blurRadiusDp", clean.blurRadiusDp.toDouble())
                .put("tintAlpha", clean.tintAlpha.toDouble())
                .put("rimBrightness", clean.rimBrightness.toDouble())
                .put("jellyStrength", clean.jellyStrength.toDouble())
                .put("pressBloomStrength", clean.pressBloomStrength.toDouble())
                .put("shadersEnabled", clean.shadersEnabled)
                .toString()
        }
    }
    suspend fun setGlobalBackground(config: ReadingBackgroundConfig) = saveBackgroundConfig(globalBgKey, config)
    suspend fun setHomeBackground(config: ReadingBackgroundConfig) = saveBackgroundConfig(homeBgKey, config)
    suspend fun setDiscoverBackground(config: ReadingBackgroundConfig) = saveBackgroundConfig(discoverBgKey, config)
    suspend fun setReadingBackground(config: ReadingBackgroundConfig) = saveBackgroundConfig(readingBgKey, config)
    suspend fun setChatBackground(config: ReadingBackgroundConfig) = saveBackgroundConfig(chatBgKey, config)
    private suspend fun saveBackgroundConfig(key: androidx.datastore.preferences.core.Preferences.Key<String>, config: ReadingBackgroundConfig) {
        dataStore.edit { prefs ->
            prefs[key] = serializeBackgroundConfig(config)
        }
    }
    private fun serializeBackgroundConfig(config: ReadingBackgroundConfig): String = JSONObject()
        .put("mode", config.mode)
        .put("solidColorHex", config.solidColorHex)
        .put("imagePath", config.imagePath)
        .put("blurDp", config.blurDp.coerceIn(0f, 24f).toDouble())
        .put("dimAlpha", config.dimAlpha.coerceIn(0.10f, 0.78f).toDouble())
        .toString()
    /** 兼容旧版三档字符串；新安装直接读 1.0。 */
    private fun legacyTextScale(value: String?, title: Boolean): Float = when (value) {
        "slightly-large" -> if (title) 1.12f else 1.14f
        "large" -> if (title) 1.24f else 1.29f
        else -> 1f
    }
    suspend fun addRecentSearch(value: String) {
        val term = value.trim().take(60)
        if (term.isBlank()) return
        val legacyRaw = dataStore.data.first()[searchHistoryKey].orEmpty()
        blobStore.edit { values ->
            val previous = runCatching {
                val saved = JSONArray(values[searchHistoryKey] ?: legacyRaw)
                buildList { for (index in 0 until saved.length()) add(saved.optString(index)) }
            }.getOrDefault(emptyList())
            values[searchHistoryKey] = JSONArray((listOf(term) + previous.filterNot { it.equals(term, ignoreCase = true) }).take(8)).toString()
        }
    }
    /** 删除单条搜索历史：只影响这一条，其余顺序保持不变。 */
    suspend fun removeRecentSearch(value: String) {
        val term = value.trim()
        if (term.isBlank()) return
        val legacyRaw = dataStore.data.first()[searchHistoryKey].orEmpty()
        blobStore.edit { values ->
            val previous = runCatching {
                val saved = JSONArray(values[searchHistoryKey] ?: legacyRaw)
                buildList { for (index in 0 until saved.length()) add(saved.optString(index)) }
            }.getOrDefault(emptyList())
            values[searchHistoryKey] = JSONArray(previous.filterNot { it.equals(term, ignoreCase = true) }).toString()
        }
    }
    suspend fun clearRecentSearches() {
        blobStore.edit { it.remove(searchHistoryKey) }
        dataStore.edit { it.remove(searchHistoryKey) }
    }

    /** 聊天装扮按账号隔离读取；未设置过返回 null，由调用方使用默认主题。 */
    suspend fun chatDecorJson(userId: String): String? {
        if (userId.isBlank()) return null
        return dataStore.data.map { prefs ->
            val raw = prefs[chatDecorKey] ?: return@map null
            runCatching { JSONObject(raw).optJSONObject(userId)?.toString() }.getOrNull()
        }.first()
    }

    suspend fun setChatDecorJson(userId: String, theme: String, bubble: String, scale: Float) {
        if (userId.isBlank()) return
        dataStore.edit { prefs ->
            val root = prefs[chatDecorKey]
                ?.let { raw -> runCatching { JSONObject(raw) }.getOrDefault(JSONObject()) }
                ?: JSONObject()
            root.put(userId, JSONObject()
                .put("theme", theme)
                .put("bubble", bubble)
                .put("scale", scale.coerceIn(0.85f, 1.25f).toDouble()))
            prefs[chatDecorKey] = root.toString()
        }
    }
    suspend fun hasSeenNetworkNotice(version: String): Boolean = dataStore.data.map { it[networkNoticeVersionKey] == version }.first()
    suspend fun markNetworkNoticeSeen(version: String) { dataStore.edit { it[networkNoticeVersionKey] = version } }
    suspend fun networkNoticePreferences(): NetworkNoticePreferences = dataStore.data.map { values ->
        NetworkNoticePreferences(values[networkNoticeLastShownKey] ?: 0L, values[networkNoticeDisabledVersionKey] ?: 0)
    }.first()
    suspend fun markNetworkNoticeSeen(version: Int, at: Long) {
        dataStore.edit { values ->
            values[networkNoticeLastShownKey] = at
            values[networkNoticeVersionKey] = version.toString()
        }
    }
    suspend fun disableNetworkNotice(version: Int, at: Long) {
        dataStore.edit { values ->
            values[networkNoticeDisabledVersionKey] = version
            values[networkNoticeLastShownKey] = at
            values[networkNoticeVersionKey] = version.toString()
        }
    }

    /** 用户点过「稍后」的版本号，避免同一版本反复提示。 */
    suspend fun skippedUpdateCode(): Int = dataStore.data.map { it[skippedUpdateCodeKey] ?: 0 }.first()
    suspend fun markUpdateSkipped(code: Int) {
        dataStore.edit { it[skippedUpdateCodeKey] = code }
    }


    /** 新人 7 步实景导览是否已完成或跳过。 */
    val welcomeTourDone: Flow<Boolean> = dataStore.data.map { it[welcomeTourDoneKey] ?: false }

    suspend fun setWelcomeTourDone(done: Boolean) {
        dataStore.edit { it[welcomeTourDoneKey] = done }
    }

    /** 首页推荐位的最近一次有效配置：网络异常时用它兜底，避免首页出现空洞。 */
    val homeBanners: Flow<String?> = blobStore.data.map { it[homeBannersKey] ?: dataStore.data.first()[homeBannersKey] }.distinctUntilChanged()
    val homeBannersSavedAt: Flow<Long> = blobStore.data.map { it[homeBannersSavedAtKey] ?: dataStore.data.first()[homeBannersSavedAtKey] ?: 0L }.distinctUntilChanged()

    suspend fun saveHomeBanners(payload: String) {
        blobStore.edit {
            it[homeBannersKey] = payload
            it[homeBannersSavedAtKey] = System.currentTimeMillis()
        }
    }

    /**
     * 读取上一篇作品的进度。账号不同就当作没有记录，避免换号后跳到别人的位置。
     * 只存相对进度（0–1），正文改版导致长度变化时仍然落在合理位置。
     */
    suspend fun readingProgress(postId: String, userId: String?): Float? {
        val raw = blobStore.data.map { it[readingProgressKey] }.first()
            ?: dataStore.data.map { it[readingProgressKey] }.first()
            ?: return null
        val entry = runCatching { JSONObject(raw).optJSONObject(postId) }.getOrNull() ?: return null
        if (entry.optString("u") != (userId ?: "")) return null
        val fraction = entry.optDouble("f", -1.0)
        return fraction.takeIf { it in 0.02..0.985 }?.toFloat()
    }

    /** 写入阅读进度：节流由调用方负责，这里只做容量控制，避免无限增长。 */
    /** 记录最近翻开的内容；同一篇再次打开只更新时间并置顶。 */
    suspend fun recordRecentOpened(post: HeikaPost) {
        val key = post.cloudId.ifBlank { post.id.toString() }
        if (key.isBlank() || key == "0") return
        val excerpt = post.body.replace(Regex("[#>*_`\\[\\]()]"), " ").replace(Regex("\\s+"), " ").trim().take(92)
        val legacyRaw = dataStore.data.first()[recentOpenedKey].orEmpty()
        blobStore.edit { prefs ->
            val previous = runCatching {
                val saved = JSONArray(prefs[recentOpenedKey] ?: legacyRaw)
                (0 until saved.length()).mapNotNull { saved.optJSONObject(it) }
            }.getOrDefault(emptyList())
            val merged = listOf(
                JSONObject()
                    .put("key", key)
                    .put("title", post.title)
                    .put("tag", post.tag)
                    .put("author", post.author)
                    .put("cover", post.thumbnail.orEmpty())
                    .put("excerpt", excerpt)
                    .put("date", post.date)
                    .put("openedAt", System.currentTimeMillis()),
            ) + previous.filterNot { it.optString("key") == key }
            prefs[recentOpenedKey] = JSONArray(merged.take(12)).toString()
        }
    }

    suspend fun saveReadingProgress(postId: String, userId: String?, fraction: Float) {
        if (postId.isBlank()) return
        val legacyRaw = dataStore.data.first()[readingProgressKey].orEmpty()
        blobStore.edit { prefs ->
            val root = runCatching { JSONObject(prefs[readingProgressKey] ?: legacyRaw) }.getOrDefault(JSONObject())
            root.put(postId, JSONObject().put("u", userId ?: "").put("f", fraction.toDouble()).put("t", System.currentTimeMillis()))
            if (root.length() > 200) {
                val keep = root.keys().asSequence().sortedByDescending { root.optJSONObject(it)?.optLong("t") ?: 0L }.take(120).toList()
                val trimmed = JSONObject()
                keep.forEach { key -> root.optJSONObject(key)?.let { trimmed.put(key, it) } }
                prefs[readingProgressKey] = trimmed.toString()
            } else {
                prefs[readingProgressKey] = root.toString()
            }
        }
    }

}

data class AppRootUiPrefs(
    val theme: String = "system",
    val appLanguage: String = com.heika.nativeapp.data.HeikaLocale.MODE_SYSTEM,
    val pageTransition: String = "shared",
    val fontChoice: String = "oppo_sans",
    val fontScope: String = "all",
    val bodyTextScale: Float = 1f,
    val titleTextScale: Float = 1f,
    val motionSettings: HeikaMotionSettings = HeikaMotionSettings(),
    val themeSchedule: ThemeScheduleConfig = ThemeScheduleConfig(),
)

data class NetworkNoticePreferences(val lastShownAt: Long = 0L, val disabledVersion: Int = 0)
