package com.heika.nativeapp.feature.decor

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.BarPalette
import com.heika.nativeapp.data.BarSkin
import com.heika.nativeapp.data.CardPalette
import com.heika.nativeapp.data.CardSkin
import com.heika.nativeapp.data.DecorConfig
import com.heika.nativeapp.data.DecorRepository
import com.heika.nativeapp.data.DecorThemeItem
import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.data.toJson
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** 主题列表的加载状态。 */
data class DecorThemeListState(
    val loading: Boolean = true,
    val items: List<DecorThemeItem> = emptyList(),
    val error: String? = null,
)

/**
 * 工作室保存状态机：
 * - Idle: 空闲
 * - Loading: 正在写入本地并同步云端
 * - Success: 本地与云端均已成功
 * - LocalOnly: 已应用到本机，但云端同步失败（需显著琥珀提示并支持一键重试）
 * - Error: 本地保存也失败
 */
enum class DecorSavePhase { Idle, Loading, Success, LocalOnly, Error }

/**
 * 创意工坊 ViewModel：官方预设 / 玩家工坊 / 我的装扮 / 我的投稿 / 工作室。
 * 提供 Undo / Redo 历史栈、深浅色一键智能适配、严格区分本地/云端保存状态。
 */
@HiltViewModel
class DecorCenterViewModel @Inject constructor(
    private val repository: DecorRepository,
    private val auth: AuthRepository,
) : ViewModel() {

    private companion object {
        const val MAX_UNDO_STEPS = 20
        const val UNDO_COALESCE_MS = 450L
    }

    /** 当前账号已应用的装扮（渲染层读取的也是它）。 */
    val applied: StateFlow<DecorConfig> = repository.config

    private val _official = MutableStateFlow(DecorThemeListState())
    val official: StateFlow<DecorThemeListState> = _official.asStateFlow()
    private val _community = MutableStateFlow(DecorThemeListState())
    val community: StateFlow<DecorThemeListState> = _community.asStateFlow()
    private val _mine = MutableStateFlow(DecorThemeListState())
    val mine: StateFlow<DecorThemeListState> = _mine.asStateFlow()
    private val _favorites = MutableStateFlow(DecorThemeListState())
    val favorites: StateFlow<DecorThemeListState> = _favorites.asStateFlow()

    /** 工作室编辑中的配置（预览中）。 */
    private val _working = MutableStateFlow(DecorConfig.DEFAULT)
    val working: StateFlow<DecorConfig> = _working.asStateFlow()

    /** 预览中尚未保存到账号。 */
    private val _dirty = MutableStateFlow(false)
    val dirty: StateFlow<Boolean> = _dirty.asStateFlow()

    private val _savePhase = MutableStateFlow(DecorSavePhase.Idle)
    val savePhase: StateFlow<DecorSavePhase> = _savePhase.asStateFlow()

    private val _busy = MutableStateFlow(false)
    val busy: StateFlow<Boolean> = _busy.asStateFlow()

    private val _canUndo = MutableStateFlow(false)
    val canUndo: StateFlow<Boolean> = _canUndo.asStateFlow()

    private val _canRedo = MutableStateFlow(false)
    val canRedo: StateFlow<Boolean> = _canRedo.asStateFlow()

    private val _notice = MutableSharedFlow<String>(extraBufferCapacity = 8)
    val notice: SharedFlow<String> = _notice.asSharedFlow()

    private val loaded = mutableSetOf<String>()
    private val undoStack = ArrayDeque<DecorConfig>()
    private val redoStack = ArrayDeque<DecorConfig>()
    private var lastUndoPushAt = 0L
    private var resetSuccessJob: Job? = null

    init {
        _working.value = repository.config.value
        viewModelScope.launch {
            repository.restoreWorkingDraft()?.let { draft ->
                _working.value = draft
                _dirty.value = true
            }
        }
    }

    private fun persistDraft() {
        val snapshot = _working.value
        viewModelScope.launch { repository.saveWorkingDraft(snapshot) }
    }

    private fun say(message: String) {
        _notice.tryEmit(message)
    }

    private fun syncHistoryFlags() {
        _canUndo.value = undoStack.isNotEmpty()
        _canRedo.value = redoStack.isNotEmpty()
    }

    private fun recordUndo(before: DecorConfig, force: Boolean = false) {
        val now = System.currentTimeMillis()
        if (force || now - lastUndoPushAt > UNDO_COALESCE_MS) {
            if (undoStack.lastOrNull() != before) {
                if (undoStack.size >= MAX_UNDO_STEPS) undoStack.removeFirst()
                undoStack.addLast(before)
            }
            lastUndoPushAt = now
        }
        redoStack.clear()
        syncHistoryFlags()
    }

    private fun applyWorkingEdit(next: DecorConfig, forceUndo: Boolean = false) {
        val before = _working.value
        if (before == next) return
        recordUndo(before, force = forceUndo)
        _working.value = next
        _dirty.value = true
        if (_savePhase.value == DecorSavePhase.Success || _savePhase.value == DecorSavePhase.Error) {
            resetSuccessJob?.cancel()
            _savePhase.value = DecorSavePhase.Idle
        }
        persistDraft()
    }

    fun undo() {
        val previous = undoStack.removeLastOrNull() ?: return
        if (redoStack.size >= MAX_UNDO_STEPS) redoStack.removeFirst()
        redoStack.addLast(_working.value)
        _working.value = previous
        _dirty.value = previous != repository.config.value
        if (_savePhase.value == DecorSavePhase.Success || _savePhase.value == DecorSavePhase.Error) {
            resetSuccessJob?.cancel()
            _savePhase.value = DecorSavePhase.Idle
        }
        syncHistoryFlags()
        persistDraft()
    }

    fun redo() {
        val next = redoStack.removeLastOrNull() ?: return
        if (undoStack.size >= MAX_UNDO_STEPS) undoStack.removeFirst()
        undoStack.addLast(_working.value)
        _working.value = next
        _dirty.value = next != repository.config.value
        if (_savePhase.value == DecorSavePhase.Success || _savePhase.value == DecorSavePhase.Error) {
            resetSuccessJob?.cancel()
            _savePhase.value = DecorSavePhase.Idle
        }
        syncHistoryFlags()
        persistDraft()
    }

    fun load(scope: String, force: Boolean = false) {
        if (!force && scope in loaded) return
        loaded += scope
        val state = when (scope) {
            "community" -> _community
            "mine" -> _mine
            "favorites" -> _favorites
            else -> _official
        }
        viewModelScope.launch {
            state.value = state.value.copy(loading = true, error = null)
            try {
                val items = repository.listThemes(scope)
                state.value = DecorThemeListState(loading = false, items = items)
            } catch (cause: Exception) {
                state.value = DecorThemeListState(loading = false, items = emptyList(), error = cause.message ?: HeikaLocale.t("加载失败"))
            }
        }
    }

    /** 应用主题：本地立即生效，云端同步单独执行并如实反馈结果。 */
    fun applyTheme(theme: DecorThemeItem) {
        if (_busy.value) return
        viewModelScope.launch {
            _busy.value = true
            try {
                val rawCfg = theme.config
                val configJson = when {
                    rawCfg.optJSONObject("bottomBar") != null || rawCfg.optJSONObject("card") != null -> rawCfg
                    rawCfg.has("preset") -> com.heika.nativeapp.data.OfficialDecorPresets.resolveToJson(rawCfg.optString("preset")) ?: rawCfg
                    else -> rawCfg
                }
                val barJson = if (theme.kind != "card") configJson.optJSONObject("bottomBar") else null
                val cardJson = if (theme.kind != "bottom") configJson.optJSONObject("card") else null
                val current = repository.config.value
                val settingsJson = JSONObject().apply {
                    put("bottomBar", barJson ?: current.bar.toJson())
                    put("card", cardJson ?: current.card.toJson())
                    if (theme.kind != "card") put("bottomBarThemeId", theme.id)
                    if (theme.kind != "bottom") put("cardThemeId", theme.id)
                }
                val newConfig = DecorConfig.fromSettings(settingsJson)
                repository.applyLocal(newConfig)
                repository.clearWorkingDraft()
                _working.value = newConfig
                _dirty.value = false
                undoStack.clear()
                redoStack.clear()
                syncHistoryFlags()

                val cloudOk = repository.saveSettings(
                    bottomBar = barJson,
                    card = cardJson,
                    bottomBarThemeId = if (theme.kind != "card") theme.id else null,
                    cardThemeId = if (theme.kind != "bottom") theme.id else null,
                )
                if (cloudOk) {
                    _savePhase.value = DecorSavePhase.Success
                    say(HeikaLocale.t("已应用「${theme.title}」· 已同步到账户"))
                    scheduleResetSuccess()
                } else {
                    _savePhase.value = DecorSavePhase.LocalOnly
                    say(HeikaLocale.t("已应用到本机 · 云端同步失败，点此重试"))
                }
            } catch (cause: Exception) {
                _savePhase.value = DecorSavePhase.Error
                say(cause.message ?: HeikaLocale.t("应用主题失败，请重试"))
            } finally {
                _busy.value = false
            }
        }
    }

    /** 收藏切换：同时更新 official / community / mine / favorites 四条流（取消收藏时立即从收藏列表移除）。 */
    fun toggleFavorite(item: DecorThemeItem) {
        viewModelScope.launch {
            val result = repository.toggleFavorite(item.id, !item.favorite) ?: return@launch say(HeikaLocale.t("收藏操作失败"))
            val (favorite, count) = result
            val patch: (DecorThemeListState) -> DecorThemeListState = { state ->
                state.copy(
                    items = state.items.map {
                        if (it.id == item.id) it.copy(favorite = favorite, favoriteCount = count) else it
                    },
                )
            }
            _official.value = patch(_official.value)
            _community.value = patch(_community.value)
            _mine.value = patch(_mine.value)
            _favorites.value = if (!favorite) {
                _favorites.value.copy(items = _favorites.value.items.filterNot { it.id == item.id })
            } else {
                patch(_favorites.value)
            }
        }
    }

    /** 撤回未上架投稿。 */
    fun withdraw(item: DecorThemeItem) {
        if (_busy.value) return
        viewModelScope.launch {
            _busy.value = true
            val ok = repository.deleteTheme(item.id)
            _busy.value = false
            if (ok) {
                say(HeikaLocale.t("已撤回「${item.title}」"))
                load("mine", force = true)
            } else {
                say(HeikaLocale.t("撤回失败：已上架过的主题需要提交下架申请"))
            }
        }
    }

    /* ---------------- 工作室编辑 ---------------- */

    fun updateBarSkin(forceUndo: Boolean = false, transform: (BarSkin) -> BarSkin) {
        applyWorkingEdit(_working.value.copy(bar = transform(_working.value.bar)), forceUndo = forceUndo)
    }

    fun updateCardSkin(forceUndo: Boolean = false, transform: (CardSkin) -> CardSkin) {
        applyWorkingEdit(_working.value.copy(card = transform(_working.value.card)), forceUndo = forceUndo)
    }

    fun updateBarPalette(darkSide: Boolean, transform: (BarPalette) -> BarPalette) = updateBarSkin { skin ->
        if (darkSide) skin.copy(dark = transform(skin.dark)) else skin.copy(light = transform(skin.light))
    }

    fun updateCardPalette(darkSide: Boolean, transform: (CardPalette) -> CardPalette) = updateCardSkin { skin ->
        if (darkSide) skin.copy(dark = transform(skin.dark)) else skin.copy(light = transform(skin.light))
    }

    /** 套用官方预设到当前工作区（可一键撤销）。 */
    fun applyPreset(presetConfig: DecorConfig, title: String = "", scope: String = "all") {
        val current = _working.value
        val next = when (scope) {
            "bottom" -> current.copy(bar = presetConfig.bar, barThemeId = null)
            "card" -> current.copy(card = presetConfig.card, cardThemeId = null)
            else -> current.copy(bar = presetConfig.bar, card = presetConfig.card, barThemeId = null, cardThemeId = null)
        }
        applyWorkingEdit(next, forceUndo = true)
        if (title.isNotBlank()) {
            say(HeikaLocale.pick("已载入预设「$title」（预览中，可撤销）", "Loaded preset \"$title\" (previewing, undoable)"))
        }
    }

    /** 恢复某一部分的默认配置（底栏或卡片整组）。 */
    fun restoreDefaultWorking(kind: String) {
        val current = _working.value
        val next = if (kind == "card") {
            current.copy(card = DecorConfig.DEFAULT.card, cardThemeId = null)
        } else {
            current.copy(bar = DecorConfig.DEFAULT.bar, barThemeId = null)
        }
        applyWorkingEdit(next, forceUndo = true)
        say(
            if (kind == "card") HeikaLocale.pick("卡片已恢复默认（预览中，点击应用后保存）", "Card reset to defaults (previewing)")
            else HeikaLocale.pick("底栏已恢复默认（预览中，点击应用后保存）", "Bottom bar reset to defaults (previewing)"),
        )
    }

    /** 仅恢复卡背 / 仅恢复内容面 / 全部恢复默认。 */
    fun restoreCardPart(part: CardPart, darkSide: Boolean) {
        val defaults = if (darkSide) DecorConfig.DARK_CARD else DecorConfig.LIGHT_CARD
        updateCardSkin(forceUndo = true) { skin ->
            val source = if (darkSide) skin.dark else skin.light
            val updated = when (part) {
                CardPart.Back -> source.copy(
                    backBg = defaults.backBg, backImage = null, texture = defaults.texture, pattern = defaults.pattern,
                    backBorder = defaults.backBorder, numberColor = defaults.numberColor, hintColor = defaults.hintColor,
                    actionBg = defaults.actionBg, actionText = defaults.actionText,
                )
                CardPart.Content -> source.copy(
                    contentBg = defaults.contentBg, contentBorder = defaults.contentBorder, contentImage = null,
                    contentTexture = defaults.contentTexture, contentScrim = defaults.contentScrim,
                    titleColor = defaults.titleColor, bodyColor = defaults.bodyColor,
                    chipBg = defaults.chipBg, chipBorder = defaults.chipBorder, accent = defaults.accent,
                )
                CardPart.All -> defaults
            }
            if (darkSide) skin.copy(dark = updated) else skin.copy(light = updated)
        }
        say(
            when (part) {
                CardPart.Back -> HeikaLocale.t("卡背已恢复默认（预览中，点击应用后保存）")
                CardPart.Content -> HeikaLocale.t("内容面已恢复默认（预览中，点击应用后保存）")
                CardPart.All -> HeikaLocale.t("卡片已恢复默认（预览中，点击应用后保存）")
            },
        )
    }

    enum class CardPart { Back, Content, All }

    /**
     * 深浅色智能适配：保留色相与品牌调性，自动翻转明度并保证可读对比度。
     * @param kind "bottom" 或 "card"
     * @param fromDark true 表示从深色套生成浅色套；false 表示从浅色套生成深色套
     */
    fun adaptPaletteToOppositeMode(kind: String, fromDark: Boolean) {
        if (kind == "card") {
            updateCardSkin(forceUndo = true) { skin ->
                val src = if (fromDark) skin.dark else skin.light
                val adapted = adaptCardPalette(src, toLight = fromDark)
                if (fromDark) skin.copy(split = true, light = adapted) else skin.copy(split = true, dark = adapted)
            }
        } else {
            updateBarSkin(forceUndo = true) { skin ->
                val src = if (fromDark) skin.dark else skin.light
                val adapted = adaptBarPalette(src, toLight = fromDark)
                if (fromDark) skin.copy(split = true, light = adapted) else skin.copy(split = true, dark = adapted)
            }
        }
        say(
            if (fromDark) HeikaLocale.pick("已从深色适配到浅色（预览中）", "Adapted dark palette to light (previewing)")
            else HeikaLocale.pick("已从浅色适配到深色（预览中）", "Adapted light palette to dark (previewing)"),
        )
    }

    private fun shiftForMode(color: Color, targetSatCap: Float, targetVal: Float): Color {
        val hsv = FloatArray(3)
        android.graphics.Color.colorToHSV(color.toArgb(), hsv)
        hsv[1] = hsv[1].coerceAtMost(targetSatCap)
        hsv[2] = targetVal.coerceIn(0f, 1f)
        return Color(android.graphics.Color.HSVToColor(hsv))
    }

    private fun adaptBarPalette(src: BarPalette, toLight: Boolean): BarPalette {
        return if (toLight) {
            BarPalette(
                bg = shiftForMode(src.bg, targetSatCap = 0.08f, targetVal = 0.96f),
                bgOpacity = src.bgOpacity.coerceIn(0.88f, 0.97f),
                border = shiftForMode(src.border, targetSatCap = 0.14f, targetVal = 0.34f),
                borderOpacity = src.borderOpacity.coerceIn(0.10f, 0.28f),
                icon = shiftForMode(src.icon, targetSatCap = 0.16f, targetVal = 0.44f),
                activeIcon = shiftForMode(src.activeIcon, targetSatCap = 0.65f, targetVal = if (src.activeIcon.luminance() > 0.5f) 0.42f else 0.38f),
                label = shiftForMode(src.label, targetSatCap = 0.16f, targetVal = 0.44f),
                activeLabel = shiftForMode(src.activeLabel, targetSatCap = 0.68f, targetVal = 0.36f),
                activePill = shiftForMode(src.activePill, targetSatCap = 0.55f, targetVal = 0.62f),
                activePillOpacity = src.activePillOpacity.coerceIn(0.12f, 0.22f),
            )
        } else {
            BarPalette(
                bg = shiftForMode(src.bg, targetSatCap = 0.24f, targetVal = 0.11f),
                bgOpacity = src.bgOpacity.coerceIn(0.86f, 0.96f),
                border = shiftForMode(src.border, targetSatCap = 0.20f, targetVal = 0.48f),
                borderOpacity = src.borderOpacity.coerceIn(0.14f, 0.34f),
                icon = shiftForMode(src.icon, targetSatCap = 0.18f, targetVal = 0.66f),
                activeIcon = shiftForMode(src.activeIcon, targetSatCap = 0.42f, targetVal = 0.88f),
                label = shiftForMode(src.label, targetSatCap = 0.18f, targetVal = 0.66f),
                activeLabel = shiftForMode(src.activeLabel, targetSatCap = 0.35f, targetVal = 0.92f),
                activePill = shiftForMode(src.activePill, targetSatCap = 0.45f, targetVal = 0.72f),
                activePillOpacity = src.activePillOpacity.coerceIn(0.12f, 0.24f),
            )
        }
    }

    private fun adaptCardPalette(src: CardPalette, toLight: Boolean): CardPalette {
        val adaptedAccent = if (toLight) {
            shiftForMode(src.accent, targetSatCap = 0.65f, targetVal = 0.46f)
        } else {
            shiftForMode(src.accent, targetSatCap = 0.42f, targetVal = 0.84f)
        }
        return if (toLight) {
            src.copy(
                backBg = shiftForMode(src.backBg, targetSatCap = 0.10f, targetVal = 0.92f),
                backBorder = shiftForMode(src.backBorder, targetSatCap = 0.16f, targetVal = 0.74f),
                numberColor = shiftForMode(src.numberColor, targetSatCap = 0.22f, targetVal = 0.28f),
                hintColor = shiftForMode(src.hintColor, targetSatCap = 0.16f, targetVal = 0.46f),
                actionBg = shiftForMode(src.actionBg, targetSatCap = 0.32f, targetVal = 0.22f),
                actionText = Color(0xFFF7F5EF),
                contentBg = shiftForMode(src.contentBg, targetSatCap = 0.04f, targetVal = 0.98f),
                contentBorder = shiftForMode(src.contentBorder, targetSatCap = 0.08f, targetVal = 0.87f),
                contentScrim = src.contentScrim.coerceIn(0f, 0.26f),
                titleColor = Color(0xFF1B1C1E),
                bodyColor = Color(0xFF565A62),
                chipBg = shiftForMode(src.chipBg, targetSatCap = 0.08f, targetVal = 0.94f),
                chipBorder = shiftForMode(src.chipBorder, targetSatCap = 0.10f, targetVal = 0.84f),
                accent = adaptedAccent,
            )
        } else {
            src.copy(
                backBg = shiftForMode(src.backBg, targetSatCap = 0.26f, targetVal = 0.14f),
                backBorder = shiftForMode(src.backBorder, targetSatCap = 0.24f, targetVal = 0.34f),
                numberColor = shiftForMode(src.numberColor, targetSatCap = 0.20f, targetVal = 0.86f),
                hintColor = shiftForMode(src.hintColor, targetSatCap = 0.16f, targetVal = 0.62f),
                actionBg = adaptedAccent,
                actionText = Color(0xFF17130A),
                contentBg = shiftForMode(src.contentBg, targetSatCap = 0.22f, targetVal = 0.10f),
                contentBorder = shiftForMode(src.contentBorder, targetSatCap = 0.20f, targetVal = 0.22f),
                contentScrim = src.contentScrim.coerceIn(0.22f, 0.45f),
                titleColor = Color(0xFFF2F0EA),
                bodyColor = Color(0xFFB4B9C2),
                chipBg = shiftForMode(src.chipBg, targetSatCap = 0.22f, targetVal = 0.15f),
                chipBorder = shiftForMode(src.chipBorder, targetSatCap = 0.20f, targetVal = 0.26f),
                accent = adaptedAccent,
            )
        }
    }

    /** 上传装扮资源：图标（保留透明度）或底图（自动压缩）。返回 URL，失败时通知原因。 */
    fun uploadAsset(bytes: ByteArray, fileName: String, mimeType: String, kind: String, onDone: (String) -> Unit) {
        viewModelScope.launch {
            _busy.value = true
            try {
                val url = withContext(Dispatchers.IO) {
                    repository.uploadAsset(bytes, fileName, mimeType, kind)
                }
                onDone(url)
                say(HeikaLocale.t("资源已上传，记得点击应用保存"))
            } catch (cause: Exception) {
                say(cause.message ?: HeikaLocale.t("资源上传失败"))
            } finally {
                _busy.value = false
            }
        }
    }

    /**
     * 应用工作区配置：严格区分「本地已应用」与「云端已同步」：
     * 绝不在云端回包前提前置为 Success；云端失败时停留在 LocalOnly 供一键重试。
     */
    fun saveWorking() {
        if (_busy.value) return
        viewModelScope.launch {
            resetSuccessJob?.cancel()
            _busy.value = true
            _savePhase.value = DecorSavePhase.Loading
            val workingConfig = _working.value
            try {
                repository.applyLocal(workingConfig)
                repository.clearWorkingDraft()
                _dirty.value = false
            } catch (cause: Exception) {
                _savePhase.value = DecorSavePhase.Error
                _busy.value = false
                say(cause.message ?: HeikaLocale.t("保存失败，请重试"))
                return@launch
            }
            val cloudOk = repository.saveSettings(
                bottomBar = workingConfig.bar.toJson(),
                card = workingConfig.card.toJson(),
                clearBottomTheme = true,
                clearCardTheme = true,
            )
            _busy.value = false
            if (cloudOk) {
                _savePhase.value = DecorSavePhase.Success
                say(HeikaLocale.t("已保存到账户 · 当前客户端已应用"))
                scheduleResetSuccess()
            } else {
                _savePhase.value = DecorSavePhase.LocalOnly
                say(HeikaLocale.pick("已应用到本机 · 云端同步失败，点此重试", "Applied locally · Cloud sync failed, tap to retry"))
            }
        }
    }

    /** 当保存停留在 LocalOnly 时，单独重试云端同步。 */
    fun retryCloudSync() {
        if (_busy.value) return
        viewModelScope.launch {
            resetSuccessJob?.cancel()
            _busy.value = true
            _savePhase.value = DecorSavePhase.Loading
            val current = repository.config.value
            val cloudOk = repository.saveSettings(
                bottomBar = current.bar.toJson(),
                card = current.card.toJson(),
                clearBottomTheme = current.barThemeId == null,
                clearCardTheme = current.cardThemeId == null,
                bottomBarThemeId = current.barThemeId,
                cardThemeId = current.cardThemeId,
            )
            _busy.value = false
            if (cloudOk) {
                _savePhase.value = DecorSavePhase.Success
                say(HeikaLocale.t("已保存到账户 · 当前客户端已应用"))
                scheduleResetSuccess()
            } else {
                _savePhase.value = DecorSavePhase.LocalOnly
                say(HeikaLocale.pick("云端同步失败，请检查网络后重试", "Cloud sync failed, please retry"))
            }
        }
    }

    private fun scheduleResetSuccess() {
        resetSuccessJob?.cancel()
        resetSuccessJob = viewModelScope.launch {
            delay(2000)
            if (_savePhase.value == DecorSavePhase.Success) _savePhase.value = DecorSavePhase.Idle
        }
    }

    /** 投稿当前方案。 */
    fun submit(title: String, description: String, tags: List<String>, kind: String, onDone: (Boolean) -> Unit) {
        if (_busy.value) return
        viewModelScope.launch {
            _busy.value = true
            try {
                val config = JSONObject()
                    .put("bottomBar", _working.value.bar.toJson())
                    .put("card", _working.value.card.toJson())
                repository.submitTheme(title, description, tags, kind, config)
                say(HeikaLocale.t("已提交审核，通过后其他用户就能使用"))
                load("mine", force = true)
                onDone(true)
            } catch (cause: Exception) {
                say(cause.message ?: HeikaLocale.t("投稿失败，请重试"))
                onDone(false)
            } finally {
                _busy.value = false
            }
        }
    }

    /** 放弃未保存草稿并恢复为当前已应用配置。 */
    fun discardWorkingChanges() {
        resetSuccessJob?.cancel()
        _working.value = repository.config.value
        _dirty.value = false
        _savePhase.value = DecorSavePhase.Idle
        undoStack.clear()
        redoStack.clear()
        syncHistoryFlags()
        viewModelScope.launch { repository.clearWorkingDraft() }
    }

    /** 兼容旧调用名。 */
    fun resetWorkingFromApplied() = discardWorkingChanges()
}
