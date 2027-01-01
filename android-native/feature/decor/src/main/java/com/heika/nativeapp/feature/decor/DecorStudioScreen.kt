package com.heika.nativeapp.feature.decor

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.data.BarPalette
import com.heika.nativeapp.data.CardPalette
import com.heika.nativeapp.data.DecorConfig
import com.heika.nativeapp.data.DecorIcon
import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.data.OfficialDecorPresets
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.tr

@Composable
internal fun decorTextureOptions(): List<Pair<String, String>> = listOf(
    "none" to tr("无", "None"),
    "linen" to tr("细斜线", "Linen"),
    "dots" to tr("稀疏点阵", "Dots"),
    "grid" to tr("精细方格", "Grid"),
    "paper" to tr("纸张颗粒", "Paper"),
    "noise" to tr("磨砂噪点", "Noise"),
    "rings" to tr("同心圆", "Rings"),
    "diamonds" to tr("几何菱形", "Diamonds"),
)

@Composable
internal fun decorPatternOptions(): List<Pair<String, String>> = listOf(
    "none" to tr("无", "None"),
    "monogram" to tr("字母 H", "Monogram"),
    "diamond" to tr("菱形", "Diamond"),
    "frame" to tr("内框", "Frame"),
)

private data class StudioPresetMeta(
    val slug: String,
    val titleZh: String,
    val titleEn: String,
)

private val STUDIO_PRESET_LIST = listOf(
    StudioPresetMeta("obsidian-native", "黑曜原生", "Obsidian"),
    StudioPresetMeta("mist-pine", "雾松漫游", "Mist Pine"),
    StudioPresetMeta("silver-archive", "银白档案", "Archive"),
    StudioPresetMeta("moon-radio", "月下电台", "Moon Radio"),
    StudioPresetMeta("letter-from-hills", "山野来信", "Hill Letter"),
    StudioPresetMeta("pixel-desk", "像素工作台", "Pixel Desk"),
    StudioPresetMeta("paper-notes", "手绘便签", "Paper Notes"),
)

/**
 * 装扮工作室：
 * - 顶部固定实时预览（支持折叠/展开、交互式底栏选槽、深浅/图文折射背景）；
 * - 顶部官方预设横向画廊；
 * - 底栏内置「显示导航文字」开关；卡片拆分为「卡背 / 内容面」子页签缩短滚动长度；
 * - 撤销 / 重做、深浅色一键适配、底部固定真实状态应用栏。
 */
@Composable
fun DecorStudioContent(viewModel: DecorCenterViewModel, initialKind: String = "bottom") {
    val working by viewModel.working.collectAsState()
    val applied by viewModel.applied.collectAsState()
    val dirty by viewModel.dirty.collectAsState()
    val savePhase by viewModel.savePhase.collectAsState()
    val busy by viewModel.busy.collectAsState()
    val canUndo by viewModel.canUndo.collectAsState()
    val canRedo by viewModel.canRedo.collectAsState()
    val context = LocalContext.current
    val appDark = LocalHeikaDark.current

    var studioKind by remember { mutableStateOf(if (initialKind == "card") "card" else "bottom") }
    var cardPartTab by remember { mutableStateOf("back") }
    var previewDark by remember { mutableStateOf(appDark) }
    var previewExpanded by remember { mutableStateOf(true) }
    var previewSlot by remember { mutableStateOf("home") }
    var backdropMode by remember(previewDark) { mutableStateOf(if (previewDark) "dark" else "light") }
    var advancedOpen by remember { mutableStateOf(false) }
    var selectedPresetSlug by remember { mutableStateOf<String?>(null) }

    var uploadTarget by remember { mutableStateOf<String?>(null) }
    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        val target = uploadTarget
        uploadTarget = null
        if (uri == null || target == null) return@rememberLauncherForActivityResult
        runCatching { prepareDecorImage(context, uri, target) }
            .onSuccess { (name, mime, bytes) ->
                val kind = when {
                    target.startsWith("icon:") -> "icon"
                    target == "publishIcon" -> "publish-icon"
                    target == "backImage" -> "card-back"
                    else -> "content-image"
                }
                viewModel.uploadAsset(bytes, name, mime, kind) { url ->
                    when {
                        target.startsWith("icon:") -> {
                            val parts = target.removePrefix("icon:").split(":")
                            val slot = parts.getOrNull(0) ?: return@uploadAsset
                            val state = parts.getOrNull(1) ?: "normal"
                            viewModel.updateBarSkin(forceUndo = true) { skin ->
                                val existing = skin.icons[slot] ?: DecorIcon(null, null, true, 1f, false)
                                val updated = if (state == "active") existing.copy(active = url) else existing.copy(normal = url)
                                skin.copy(icons = skin.icons + (slot to updated))
                            }
                        }
                        target == "publishIcon" -> viewModel.updateBarSkin(forceUndo = true) { it.copy(publishIconUrl = url) }
                        target == "backImage" -> viewModel.updateCardPalette(previewDark) { it.copy(backImage = url) }
                        target == "contentImage" -> viewModel.updateCardPalette(previewDark) { it.copy(contentImage = url) }
                    }
                }
            }
            .onFailure { error ->
                HeikaNoticeBus.show(
                    error.message?.takeIf { it.isNotBlank() }
                        ?: HeikaLocale.pick("图片读取失败，请换一张图片重试", "Could not read image. Please try another file."),
                    HeikaNoticeKind.ERROR,
                )
            }
    }

    Column(Modifier.fillMaxSize()) {
        // 1. 固定置顶实时预览区（不随编辑项滚走）
        Column(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 6.dp)
                .clip(RoundedCornerShape(18.dp))
                .background(MaterialTheme.colorScheme.surface)
                .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.25f), RoundedCornerShape(18.dp))
                .animateContentSize()
                .padding(horizontal = 10.dp, vertical = 9.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            // 预览顶栏：深浅色 + 底栏/卡片 + 撤销/重做 + 展开收起
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                DecorModeToggle(dark = previewDark, onChange = { previewDark = it })
                Row(
                    Modifier
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                        .padding(3.dp),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    KindChip(tr("底栏", "Bar"), studioKind == "bottom") { studioKind = "bottom" }
                    KindChip(tr("卡片", "Card"), studioKind == "card") { studioKind = "card" }
                }
                Spacer(Modifier.weight(1f))
                StudioIconAction(
                    enabled = canUndo,
                    onClick = { viewModel.undo() },
                ) { tint -> UndoRedoGlyph(isRedo = false, tint = tint) }
                StudioIconAction(
                    enabled = canRedo,
                    onClick = { viewModel.redo() },
                ) { tint -> UndoRedoGlyph(isRedo = true, tint = tint) }
                StudioIconAction(
                    enabled = true,
                    onClick = { previewExpanded = !previewExpanded },
                ) { tint -> ChevronVerticalGlyph(expanded = previewExpanded, tint = tint) }
            }

            AnimatedVisibility(
                visible = previewExpanded,
                enter = expandVertically() + fadeIn(),
                exit = shrinkVertically() + fadeOut(),
            ) {
                if (studioKind == "bottom") {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        DecorBarPreview(
                            config = working,
                            dark = previewDark,
                            selectedSlot = previewSlot,
                            onSelectSlot = { previewSlot = it },
                            backdropMode = backdropMode,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        // 折射背景微开关（深 / 浅 / 图文）
                        Row(
                            Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                tr("点按图标可切换预览选中态", "Tap preview icons to switch active tab"),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 10.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                listOf(
                                    "dark" to tr("深底", "Dark"),
                                    "light" to tr("浅底", "Light"),
                                    "photo" to tr("图文", "Photo"),
                                ).forEach { (mode, text) ->
                                    val active = backdropMode == mode
                                    Box(
                                        Modifier
                                            .clip(CircleShape)
                                            .background(if (active) MaterialTheme.colorScheme.primary.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surfaceVariant)
                                            .clickable { backdropMode = mode }
                                            .padding(horizontal = 8.dp, vertical = 3.dp),
                                    ) {
                                        Text(
                                            text,
                                            color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                            fontSize = 10.sp,
                                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                }
                            }
                        }
                    }
                } else {
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 2.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        DecorCardBackPreview(working, previewDark, Modifier.height(164.dp))
                        DecorCardContentPreview(working, previewDark, Modifier.height(164.dp))
                    }
                }
            }

            if (!previewExpanded) {
                // 收起状态仍保留超紧凑色条实时反馈
                CollapsedPreviewStrip(working = working, studioKind = studioKind, dark = previewDark, onExpand = { previewExpanded = true })
            }

            // 真实状态行（LocalOnly 为可点击琥珀重试横幅）
            if (savePhase == DecorSavePhase.LocalOnly) {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color(0x26D97706))
                        .border(0.75.dp, Color(0x66D97706), RoundedCornerShape(10.dp))
                        .clickable(enabled = !busy) { viewModel.retryCloudSync() }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(Modifier.size(6.dp).clip(CircleShape).background(Color(0xFFD9932B)))
                    Text(
                        tr("已应用到本机 · 云端同步失败，点此重试", "Applied locally · Cloud sync failed, tap to retry"),
                        color = Color(0xFFD9932B),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            } else {
                val (statusText, statusColor) = when {
                    savePhase == DecorSavePhase.Error -> tr("保存失败 · 预览已保留，可重试", "Save failed · Preview kept, retry") to MaterialTheme.colorScheme.error
                    savePhase == DecorSavePhase.Success -> tr("已同步到账户与本机", "Synced to account & device") to Color(0xFF3E9E68)
                    savePhase == DecorSavePhase.Loading -> tr("正在保存到账户…", "Saving to account…") to MaterialTheme.colorScheme.primary
                    dirty -> tr("预览中 · 有未应用改动", "Previewing · Unsaved changes") to MaterialTheme.colorScheme.primary
                    working.syncVersion.isNotBlank() && applied.syncVersion == working.syncVersion -> tr("已同步 · 版本 ${applied.syncVersion}", "Synced · v${applied.syncVersion}") to MaterialTheme.colorScheme.onSurfaceVariant
                    else -> tr("已与当前生效装扮一致", "Matches active look") to MaterialTheme.colorScheme.onSurfaceVariant
                }
                Row(
                    Modifier.padding(horizontal = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(Modifier.size(5.5.dp).clip(CircleShape).background(statusColor))
                    Text(statusText, color = statusColor, fontSize = 11.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }

        // 2. 可滚动编辑区
        Column(
            Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 14.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // 官方预设横向画廊
            OfficialPresetStrip(
                dark = previewDark,
                selectedSlug = selectedPresetSlug,
                onPickPreset = { meta, presetConfig ->
                    selectedPresetSlug = meta.slug
                    viewModel.applyPreset(
                        presetConfig = presetConfig,
                        title = HeikaLocale.pick(meta.titleZh, meta.titleEn),
                    )
                },
            )

            if (studioKind == "bottom") {
                BarEditor(
                    working = working,
                    darkSide = previewDark,
                    viewModel = viewModel,
                    advancedOpen = advancedOpen,
                    onAdvancedToggle = { advancedOpen = !advancedOpen },
                    onPickImage = { target -> uploadTarget = target; imagePicker.launch("image/*") },
                )
            } else {
                CardEditor(
                    working = working,
                    darkSide = previewDark,
                    partTab = cardPartTab,
                    onPartTabChange = { cardPartTab = it },
                    viewModel = viewModel,
                    onPickImage = { target -> uploadTarget = target; imagePicker.launch("image/*") },
                )
            }
            Spacer(Modifier.height(10.dp))
        }

        // 3. 底部固定真实状态应用栏
        StickyStudioActionBar(
            dirty = dirty,
            busy = busy,
            savePhase = savePhase,
            onApply = { viewModel.saveWorking() },
            onRetryCloud = { viewModel.retryCloudSync() },
        )
    }
}

@Composable
private fun CollapsedPreviewStrip(
    working: DecorConfig,
    studioKind: String,
    dark: Boolean,
    onExpand: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .height(34.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f))
            .clickable(onClick = onExpand)
            .padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (studioKind == "bottom") {
            val p = working.bar.palette(dark)
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                listOf(p.bg, p.activeIcon, p.activePill, working.bar.publishBg).forEach { c ->
                    Box(Modifier.size(16.dp).clip(CircleShape).background(c).border(0.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.35f), CircleShape))
                }
            }
        } else {
            val p = working.card.palette(dark)
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                listOf(p.backBg, p.backBorder, p.contentBg, p.accent, p.actionBg).forEach { c ->
                    Box(Modifier.size(16.dp).clip(RoundedCornerShape(4.dp)).background(c).border(0.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.35f), RoundedCornerShape(4.dp)))
                }
            }
        }
        Text(
            tr("预览已收起 · 点此展开", "Preview collapsed · Tap to expand"),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 11.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun StudioIconAction(
    enabled: Boolean,
    onClick: () -> Unit,
    content: @Composable (Color) -> Unit,
) {
    val tint = if (enabled) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.32f)
    Box(
        Modifier
            .size(28.dp)
            .clip(CircleShape)
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = if (enabled) 0.9f else 0.4f))
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        content(tint)
    }
}

@Composable
private fun OfficialPresetStrip(
    dark: Boolean,
    selectedSlug: String?,
    onPickPreset: (StudioPresetMeta, DecorConfig) -> Unit,
) {
    val presets = remember {
        STUDIO_PRESET_LIST.mapNotNull { meta ->
            OfficialDecorPresets.resolve(meta.slug)?.let { meta to it }
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        DecorGroupTitle(tr("官方预设", "Official presets"), tr("一键载入，可撤销", "One-tap load"))
        Row(
            Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            presets.forEach { (meta, cfg) ->
                val active = meta.slug == selectedSlug
                val barP = cfg.bar.palette(dark)
                val cardP = cfg.card.palette(dark)
                val shape = RoundedCornerShape(13.dp)
                Column(
                    Modifier
                        .width(92.dp)
                        .clip(shape)
                        .background(MaterialTheme.colorScheme.surface)
                        .border(
                            width = if (active) 1.5.dp else 0.75.dp,
                            color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = 0.24f),
                            shape = shape,
                        )
                        .clickable { onPickPreset(meta, cfg) }
                        .padding(7.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .height(26.dp)
                            .clip(RoundedCornerShape(7.dp))
                            .border(0.6.dp, cardP.backBorder.copy(alpha = 0.45f), RoundedCornerShape(7.dp)),
                    ) {
                        Box(Modifier.weight(1f).fillMaxHeight().background(cardP.backBg)) {
                            Box(
                                Modifier
                                    .align(Alignment.Center)
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(cardP.accent),
                            )
                        }
                        Box(Modifier.weight(1f).fillMaxHeight().background(barP.bg)) {
                            Box(
                                Modifier
                                    .align(Alignment.Center)
                                    .width(16.dp)
                                    .height(6.dp)
                                    .clip(CircleShape)
                                    .background(barP.activeIcon),
                            )
                        }
                    }
                    Text(
                        tr(meta.titleZh, meta.titleEn),
                        color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onBackground,
                        fontSize = 11.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@Composable
private fun StickyStudioActionBar(
    dirty: Boolean,
    busy: Boolean,
    savePhase: DecorSavePhase,
    onApply: () -> Unit,
    onRetryCloud: () -> Unit,
) {
    val (label, bg, fg, enabled, action) = when (savePhase) {
        DecorSavePhase.Loading -> ActionState(tr("保存中…", "Saving…"), MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.onPrimary, false, onApply)
        DecorSavePhase.Success -> ActionState(tr("已同步到账户", "Synced to account"), Color(0xFF2F7D4F), Color.White, false, onApply)
        DecorSavePhase.LocalOnly -> ActionState(tr("仅本机生效 · 重试", "Local only · Retry"), Color(0xFFD97706), Color.White, !busy, onRetryCloud)
        DecorSavePhase.Error -> ActionState(tr("保存失败 · 重试", "Failed · Retry"), MaterialTheme.colorScheme.error, Color.White, !busy, onApply)
        DecorSavePhase.Idle -> if (dirty) {
            ActionState(tr("应用装扮", "Apply look"), MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.onPrimary, !busy, onApply)
        } else {
            ActionState(tr("已应用", "Applied"), MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.onSurfaceVariant, false, onApply)
        }
    }

    Box(
        Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.background)
            .border(0.6.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.22f))
            .navigationBarsPadding()
            .padding(horizontal = 14.dp, vertical = 10.dp),
    ) {
        Row(
            Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    when {
                        savePhase == DecorSavePhase.LocalOnly -> tr("待云端同步", "Pending cloud sync")
                        dirty -> tr("草稿已实时保存", "Draft saved locally")
                        else -> tr("当前装扮已生效", "Active look applied")
                    },
                    color = MaterialTheme.colorScheme.onBackground,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    when {
                        savePhase == DecorSavePhase.LocalOnly -> tr("网络恢复后可一键重试", "Tap retry when online")
                        dirty -> tr("点右侧按钮同步到账户", "Apply to sync account")
                        else -> tr("与网页共用同一配置", "Synced with web app")
                    },
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 10.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Box(
                Modifier
                    .height(42.dp)
                    .clip(CircleShape)
                    .background(bg)
                    .clickable(enabled = enabled, onClick = action)
                    .padding(horizontal = 22.dp),
                contentAlignment = Alignment.Center,
            ) {
                if (savePhase == DecorSavePhase.Loading) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                        CircularProgressIndicator(Modifier.size(14.dp), color = fg, strokeWidth = 2.dp)
                        Text(label, color = fg, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, softWrap = false)
                    }
                } else {
                    Text(label, color = fg, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, softWrap = false)
                }
            }
        }
    }
}

private data class ActionState(
    val label: String,
    val bg: Color,
    val fg: Color,
    val enabled: Boolean,
    val action: () -> Unit,
)

@Composable
private fun KindChip(label: String, active: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .clip(CircleShape)
            .background(if (active) MaterialTheme.colorScheme.surface else Color.Transparent)
            .clickable(onClick = onClick)
            .padding(horizontal = 9.dp, vertical = 5.dp),
    ) {
        Text(
            label,
            color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 11.sp,
            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
private fun AdvancedToggle(open: Boolean, onToggle: () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    Row(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(MaterialTheme.colorScheme.surface)
            .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.25f), shape)
            .clickable(onClick = onToggle)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            tr("高级选项（边框、文字色、发布按钮、自定义图标）", "Advanced (border, labels, publish, icons)"),
            color = MaterialTheme.colorScheme.onBackground,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Spacer(Modifier.width(8.dp))
        Text(
            if (open) tr("收起", "Hide") else tr("展开", "Show"),
            color = MaterialTheme.colorScheme.primary,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            softWrap = false,
        )
    }
}

@Composable
private fun AdaptModeButton(fromDark: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f))
            .border(0.75.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.32f), RoundedCornerShape(10.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 9.dp, horizontal = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            if (fromDark) tr("从深色适配到浅色", "Adapt dark to light") else tr("从浅色适配到深色", "Adapt light to dark"),
            color = MaterialTheme.colorScheme.primary,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            softWrap = false,
        )
    }
}

/* ================= 底栏编辑 ================= */

@Composable
private fun BarEditor(
    working: DecorConfig,
    darkSide: Boolean,
    viewModel: DecorCenterViewModel,
    advancedOpen: Boolean,
    onAdvancedToggle: () -> Unit,
    onPickImage: (String) -> Unit,
) {
    val skin = working.bar
    val palette = if (darkSide) skin.dark else skin.light
    val defaults = if (darkSide) DecorConfig.DARK_BAR else DecorConfig.LIGHT_BAR
    val update: ((BarPalette) -> BarPalette) -> Unit =
        { transform -> viewModel.updateBarPalette(darkSide, transform) }

    DecorGroupTitle(tr("基础外观", "Basics"), tr("点选色行即可精调", "Tap a row to pick"))
    DecorSettingsCard {
        DecorSwitchRow(
            label = tr("显示导航文字", "Show navigation labels"),
            subtitle = tr("关闭后仅显示图标，更简洁克制", "Hide tab captions for a cleaner bar"),
            checked = skin.showLabel,
            onCheckedChange = { checked -> viewModel.updateBarSkin(forceUndo = true) { s -> s.copy(showLabel = checked) } },
        )
        ColorEditRow(tr("背景色", "Background"), palette.bg, { update { p -> p.copy(bg = it) } }, defaultValue = defaults.bg, onReset = { update { p -> p.copy(bg = defaults.bg) } })
        OpacityEditRow(tr("背景透明度", "Background opacity"), palette.bgOpacity, { update { p -> p.copy(bgOpacity = it) } }, onReset = { update { p -> p.copy(bgOpacity = defaults.bgOpacity) } })
        ColorEditRow(tr("图标色", "Icon color"), palette.icon, { update { p -> p.copy(icon = it) } }, defaultValue = defaults.icon, contrastAgainst = palette.bg, minContrast = 3.0f, onReset = { update { p -> p.copy(icon = defaults.icon) } })
        ColorEditRow(tr("选中图标色", "Active icon"), palette.activeIcon, { update { p -> p.copy(activeIcon = it) } }, defaultValue = defaults.activeIcon, contrastAgainst = if (palette.activePillOpacity > 0.35f) palette.activePill else palette.bg, minContrast = 3.0f, onReset = { update { p -> p.copy(activeIcon = defaults.activeIcon) } })
        ColorEditRow(tr("选中底色", "Active pill"), palette.activePill, { update { p -> p.copy(activePill = it) } }, defaultValue = defaults.activePill, onReset = { update { p -> p.copy(activePill = defaults.activePill) } })
    }

    DecorGroupTitle(tr("配色模式", "Color mode"))
    DecorSettingsCard {
        SelectEditRow(
            tr("深浅分色", "Mode"),
            listOf("follow" to tr("统一一套", "Unified"), "split" to tr("深浅分色", "Split")),
            if (skin.split) "split" else "follow",
        ) { value ->
            viewModel.updateBarSkin(forceUndo = true) { s ->
                if (value == "split") {
                    if (!s.split) s.copy(split = true, light = s.dark) else s.copy(split = true)
                } else {
                    s.copy(split = false)
                }
            }
        }
        if (skin.split) {
            DecorSectionHint(
                if (darkSide) tr("当前编辑深色套；切到浅色预览可独立调整。", "Editing dark palette; switch preview to edit light.")
                else tr("当前编辑浅色套；切到深色预览可独立调整。", "Editing light palette; switch preview to edit dark."),
            )
            AdaptModeButton(fromDark = darkSide) {
                viewModel.adaptPaletteToOppositeMode("bottom", fromDark = darkSide)
            }
        }
    }

    AdvancedToggle(advancedOpen, onAdvancedToggle)
    if (advancedOpen) {
        DecorSettingsCard {
            ColorEditRow(tr("边框色", "Border color"), palette.border, { update { p -> p.copy(border = it) } }, defaultValue = defaults.border, onReset = { update { p -> p.copy(border = defaults.border) } })
            OpacityEditRow(tr("边框透明度", "Border opacity"), palette.borderOpacity, { update { p -> p.copy(borderOpacity = it) } }, onReset = { update { p -> p.copy(borderOpacity = defaults.borderOpacity) } })
            ColorEditRow(tr("标签色", "Label color"), palette.label, { update { p -> p.copy(label = it) } }, defaultValue = defaults.label, contrastAgainst = palette.bg, minContrast = 4.5f, onReset = { update { p -> p.copy(label = defaults.label) } })
            ColorEditRow(tr("选中标签色", "Active label"), palette.activeLabel, { update { p -> p.copy(activeLabel = it) } }, defaultValue = defaults.activeLabel, contrastAgainst = palette.bg, minContrast = 4.5f, onReset = { update { p -> p.copy(activeLabel = defaults.activeLabel) } })
            OpacityEditRow(tr("选中底色透明度", "Active pill opacity"), palette.activePillOpacity, { update { p -> p.copy(activePillOpacity = it) } }, onReset = { update { p -> p.copy(activePillOpacity = defaults.activePillOpacity) } })
        }

        DecorGroupTitle(tr("发布按钮", "Publish button"))
        DecorSettingsCard {
            ColorEditRow(tr("按钮背景", "Button bg"), skin.publishBg, { viewModel.updateBarSkin { s -> s.copy(publishBg = it) } }, defaultValue = DecorConfig.DEFAULT.bar.publishBg)
            ColorEditRow(tr("按钮图标", "Button icon"), skin.publishIcon, { viewModel.updateBarSkin { s -> s.copy(publishIcon = it) } }, defaultValue = DecorConfig.DEFAULT.bar.publishIcon, contrastAgainst = skin.publishBg, minContrast = 3.0f)
            ImageEditRow(tr("按钮图标图片", "Button icon image"), skin.publishIconUrl, onPick = { onPickImage("publishIcon") }, onRemove = { viewModel.updateBarSkin(forceUndo = true) { s -> s.copy(publishIconUrl = null) } })
        }

        DecorGroupTitle(tr("自定义图标", "Custom icons"), tr("可分别替换普通与选中态", "Normal & active states"))
        DecorSettingsCard {
            listOf(
                "home" to tr("首页", "Home"),
                "discover" to tr("发现", "Discover"),
                "messages" to tr("消息", "Inbox"),
                "mine" to tr("我的", "Profile"),
            ).forEach { (slot, slotLabel) ->
                val icon = skin.icons[slot]
                Text("$slotLabel", color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                ImageEditRow(
                    label = "$slotLabel · ${tr("普通态", "Normal")}",
                    url = icon?.normal,
                    onPick = { onPickImage("icon:$slot:normal") },
                    onRemove = icon?.normal?.let {
                        {
                            viewModel.updateBarSkin(forceUndo = true) { s ->
                                val cur = s.icons[slot] ?: return@updateBarSkin s
                                s.copy(icons = s.icons + (slot to cur.copy(normal = null)))
                            }
                        }
                    },
                )
                ImageEditRow(
                    label = "$slotLabel · ${tr("选中态", "Active")}",
                    url = icon?.active,
                    onPick = { onPickImage("icon:$slot:active") },
                    onRemove = icon?.active?.let {
                        {
                            viewModel.updateBarSkin(forceUndo = true) { s ->
                                val cur = s.icons[slot] ?: return@updateBarSkin s
                                s.copy(icons = s.icons + (slot to cur.copy(active = null)))
                            }
                        }
                    },
                )
            }
        }

        TextButton(onClick = { viewModel.restoreDefaultWorking("bottom") }) {
            Text(tr("恢复底栏全部默认", "Reset bottom bar to defaults"), color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
        }
    }
}

/* ================= 卡片编辑（卡背 / 内容面双子页签） ================= */

@Composable
private fun CardEditor(
    working: DecorConfig,
    darkSide: Boolean,
    partTab: String,
    onPartTabChange: (String) -> Unit,
    viewModel: DecorCenterViewModel,
    onPickImage: (String) -> Unit,
) {
    val skin = working.card
    val palette = if (darkSide) skin.dark else skin.light
    val defaults = if (darkSide) DecorConfig.DARK_CARD else DecorConfig.LIGHT_CARD
    val textures = decorTextureOptions()
    val patterns = decorPatternOptions()
    val update: ((CardPalette) -> CardPalette) -> Unit =
        { transform -> viewModel.updateCardPalette(darkSide, transform) }

    // 子页签：卡背 / 内容面（大幅缩短滚动高度）
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        listOf("back" to tr("卡背", "Card Back"), "content" to tr("内容面", "Content Face")).forEach { (key, label) ->
            val active = partTab == key
            Box(
                Modifier
                    .weight(1f)
                    .height(34.dp)
                    .clip(RoundedCornerShape(9.dp))
                    .background(if (active) MaterialTheme.colorScheme.surface else Color.Transparent)
                    .clickable { onPartTabChange(key) },
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label,
                    color = if (active) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 12.5.sp,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    }

    if (partTab == "back") {
        DecorGroupTitle(tr("卡背纹理与图案", "Texture & pattern"), tr("左右滑动选择", "Swipe horizontally"))
        DecorSettingsCard {
            TextureSelectRow(
                label = tr("卡背纹理", "Back texture"),
                options = textures,
                value = palette.texture,
                baseColor = palette.backBg,
                strokeColor = palette.backBorder,
                onChange = { value -> update { p -> p.copy(texture = value) } },
            )
            PatternSelectRow(
                label = tr("卡背图案", "Back pattern"),
                options = patterns,
                value = palette.pattern,
                baseColor = palette.backBg,
                strokeColor = palette.backBorder,
                onChange = { value -> update { p -> p.copy(pattern = value) } },
            )
            ImageEditRow(
                label = tr("卡背背景图", "Back image"),
                url = palette.backImage,
                onPick = { onPickImage("backImage") },
                onRemove = { update { p -> p.copy(backImage = null) } },
                hint = tr("自动压缩并修正方向，可与纹理叠加", "Auto-compressed; layers cleanly with textures"),
            )
        }

        DecorGroupTitle(tr("卡背配色", "Back colors"))
        DecorSettingsCard {
            ColorEditRow(tr("卡背背景色", "Back bg"), palette.backBg, { update { p -> p.copy(backBg = it) } }, defaultValue = defaults.backBg, onReset = { update { p -> p.copy(backBg = defaults.backBg) } })
            ColorEditRow(tr("卡背描边", "Back border"), palette.backBorder, { update { p -> p.copy(backBorder = it) } }, defaultValue = defaults.backBorder, onReset = { update { p -> p.copy(backBorder = defaults.backBorder) } })
            ColorEditRow(tr("编号色", "Number color"), palette.numberColor, { update { p -> p.copy(numberColor = it) } }, defaultValue = defaults.numberColor, contrastAgainst = palette.backBg, minContrast = 3.0f, onReset = { update { p -> p.copy(numberColor = defaults.numberColor) } })
            ColorEditRow(tr("提示色", "Hint color"), palette.hintColor, { update { p -> p.copy(hintColor = it) } }, defaultValue = defaults.hintColor, contrastAgainst = palette.backBg, minContrast = 3.0f, onReset = { update { p -> p.copy(hintColor = defaults.hintColor) } })
            ColorEditRow(tr("按钮背景", "Action bg"), palette.actionBg, { update { p -> p.copy(actionBg = it) } }, defaultValue = defaults.actionBg, onReset = { update { p -> p.copy(actionBg = defaults.actionBg) } })
            ColorEditRow(tr("按钮文字", "Action text"), palette.actionText, { update { p -> p.copy(actionText = it) } }, defaultValue = defaults.actionText, contrastAgainst = palette.actionBg, minContrast = 4.5f, onReset = { update { p -> p.copy(actionText = defaults.actionText) } })
            TextButton(onClick = { viewModel.restoreCardPart(DecorCenterViewModel.CardPart.Back, darkSide) }) {
                Text(tr("恢复卡背默认", "Reset card back"), color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
            }
        }
    } else {
        DecorGroupTitle(tr("内容面质感", "Surface texture & image"), tr("不替换作者封面", "Keeps post covers"))
        DecorSettingsCard {
            TextureSelectRow(
                label = tr("内容面纹理", "Content texture"),
                options = textures,
                value = palette.contentTexture,
                baseColor = palette.contentBg,
                strokeColor = palette.contentBorder,
                onChange = { value -> update { p -> p.copy(contentTexture = value) } },
            )
            ImageEditRow(
                label = tr("内容面背景图", "Content image"),
                url = palette.contentImage,
                onPick = { onPickImage("contentImage") },
                onRemove = { update { p -> p.copy(contentImage = null) } },
            )
            OpacityEditRow(
                label = tr("内容区域遮罩", "Content scrim"),
                value = palette.contentScrim,
                minValue = 0f,
                maxValue = 0.6f,
                onChange = { update { p -> p.copy(contentScrim = it.coerceIn(0f, 0.6f)) } },
                onReset = { update { p -> p.copy(contentScrim = defaults.contentScrim) } },
            )
            DecorSectionHint(tr("遮罩（0–60%）仅压暗装饰底图，确保标题摘要清晰可读", "Scrim (0–60%) dims background art without affecting text"))
        }

        DecorGroupTitle(tr("内容面配色", "Content colors"))
        DecorSettingsCard {
            ColorEditRow(tr("内容背景色", "Content bg"), palette.contentBg, { update { p -> p.copy(contentBg = it) } }, defaultValue = defaults.contentBg, onReset = { update { p -> p.copy(contentBg = defaults.contentBg) } })
            ColorEditRow(tr("内容描边", "Content border"), palette.contentBorder, { update { p -> p.copy(contentBorder = it) } }, defaultValue = defaults.contentBorder, onReset = { update { p -> p.copy(contentBorder = defaults.contentBorder) } })
            ColorEditRow(tr("标题色", "Title color"), palette.titleColor, { update { p -> p.copy(titleColor = it) } }, defaultValue = defaults.titleColor, contrastAgainst = palette.contentBg, minContrast = 4.5f, onReset = { update { p -> p.copy(titleColor = defaults.titleColor) } })
            ColorEditRow(tr("正文色", "Body color"), palette.bodyColor, { update { p -> p.copy(bodyColor = it) } }, defaultValue = defaults.bodyColor, contrastAgainst = palette.contentBg, minContrast = 4.5f, onReset = { update { p -> p.copy(bodyColor = defaults.bodyColor) } })
            ColorEditRow(tr("强调色", "Accent color"), palette.accent, { update { p -> p.copy(accent = it) } }, defaultValue = defaults.accent, contrastAgainst = palette.contentBg, minContrast = 2.5f, onReset = { update { p -> p.copy(accent = defaults.accent) } })
            ColorEditRow(tr("分类标签背景", "Chip bg"), palette.chipBg, { update { p -> p.copy(chipBg = it) } }, defaultValue = defaults.chipBg, onReset = { update { p -> p.copy(chipBg = defaults.chipBg) } })
            ColorEditRow(tr("分类标签描边", "Chip border"), palette.chipBorder, { update { p -> p.copy(chipBorder = it) } }, defaultValue = defaults.chipBorder, onReset = { update { p -> p.copy(chipBorder = defaults.chipBorder) } })
            TextButton(onClick = { viewModel.restoreCardPart(DecorCenterViewModel.CardPart.Content, darkSide) }) {
                Text(tr("恢复内容面默认", "Reset content face"), color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
            }
        }
    }

    DecorGroupTitle(tr("配色模式", "Color mode"))
    DecorSettingsCard {
        SelectEditRow(
            tr("深浅分色", "Mode"),
            listOf("follow" to tr("统一一套", "Unified"), "split" to tr("深浅分色", "Split")),
            if (skin.split) "split" else "follow",
        ) { value ->
            viewModel.updateCardSkin(forceUndo = true) { s ->
                if (value == "split") {
                    if (!s.split) s.copy(split = true, light = s.dark) else s.copy(split = true)
                } else {
                    s.copy(split = false)
                }
            }
        }
        if (skin.split) {
            DecorSectionHint(
                if (darkSide) tr("当前编辑深色套；切到浅色预览可独立调整。", "Editing dark palette; switch preview to edit light.")
                else tr("当前编辑浅色套；切到深色预览可独立调整。", "Editing light palette; switch preview to edit dark."),
            )
            AdaptModeButton(fromDark = darkSide) {
                viewModel.adaptPaletteToOppositeMode("card", fromDark = darkSide)
            }
        }
        TextButton(onClick = { viewModel.restoreDefaultWorking("card") }) {
            Text(tr("恢复卡片全部默认", "Reset card to defaults"), color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
        }
    }
}

/** 无自定义图标时使用内置占位。 */
internal fun decorIconPlaceholder(slot: String): String = when (slot) {
    "home" -> HeikaLocale.t("首页")
    "discover" -> HeikaLocale.t("发现")
    "messages" -> HeikaLocale.t("消息")
    "mine" -> HeikaLocale.t("我的")
    else -> slot
}

/**
 * 读取并压缩待上传图片：
 * - 图标：保留透明度，输出 PNG，最长边 256；
 * - 底图：最长边 1280，JPEG 85（含透明通道时输出 PNG）。
 */
private fun prepareDecorImage(context: android.content.Context, uri: Uri, target: String): Triple<String, String, ByteArray> {
    val resolver = context.contentResolver
    val mime = resolver.getType(uri) ?: "image/jpeg"
    require(mime in setOf("image/jpeg", "image/png", "image/webp")) {
        HeikaLocale.pick("仅支持 JPG、PNG、WebP 图片", "Only JPG, PNG, and WebP images are supported")
    }
    val isIcon = target.startsWith("icon:") || target == "publishIcon"

    val rotation = runCatching {
        val stream = resolver.openInputStream(uri) ?: return@runCatching 0f
        stream.use {
            val exif = androidx.exifinterface.media.ExifInterface(it)
            when (exif.getAttributeInt(androidx.exifinterface.media.ExifInterface.TAG_ORIENTATION, androidx.exifinterface.media.ExifInterface.ORIENTATION_NORMAL)) {
                androidx.exifinterface.media.ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                androidx.exifinterface.media.ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                androidx.exifinterface.media.ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                else -> 0f
            }
        }
    }.getOrDefault(0f)

    val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { android.graphics.BitmapFactory.decodeStream(it, null, bounds) }
    require(bounds.outWidth > 0 && bounds.outHeight > 0) {
        HeikaLocale.pick("图片无法解码，请换一张试试", "Image could not be decoded. Please try another.")
    }
    val maxSide = if (isIcon) 256 else 1280
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / sample > maxSide * 2) sample *= 2
    val decoded = resolver.openInputStream(uri)?.use {
        android.graphics.BitmapFactory.decodeStream(it, null, android.graphics.BitmapFactory.Options().apply { inSampleSize = sample })
    } ?: error(HeikaLocale.pick("图片无法解码", "Image could not be decoded"))

    val scaled = runCatching {
        val w = decoded.width.toFloat()
        val h = decoded.height.toFloat()
        val scale = minOf(maxSide / maxOf(w, h), 1f)
        val matrix = android.graphics.Matrix().apply {
            postScale(scale, scale)
            if (rotation != 0f) postRotate(rotation)
        }
        android.graphics.Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
    }.getOrElse { decoded }
    if (scaled !== decoded) decoded.recycle()

    val output = java.io.ByteArrayOutputStream()
    val hasAlpha = scaled.hasAlpha()
    return try {
        if (isIcon || hasAlpha) {
            scaled.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, output)
            Triple("decor-icon.png", "image/png", output.toByteArray())
        } else {
            var bytes = ByteArray(0)
            for (quality in listOf(85, 78, 70)) {
                output.reset()
                scaled.compress(android.graphics.Bitmap.CompressFormat.JPEG, quality, output)
                bytes = output.toByteArray()
                if (bytes.size <= 3_500_000) break
            }
            require(bytes.size <= 4 * 1024 * 1024) {
                HeikaLocale.pick("图片压缩后仍超过 4 MB，请选择较小的图片", "Image exceeds 4 MB after compression")
            }
            Triple("decor-backdrop.jpg", "image/jpeg", bytes)
        }
    } finally {
        scaled.recycle()
    }
}
