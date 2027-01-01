package com.heika.nativeapp.feature.detail

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.statusBarsPadding
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.util.LruCache
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.ReadingBackgroundConfig
import com.heika.nativeapp.ui.heikaAuroraAmbientBackground
import com.heika.nativeapp.ui.heikaReadingPalette
import java.io.File
import java.io.FileOutputStream
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class ReadingSolidPreset(
    val name: String,
    val hex: String,
    val isLight: Boolean,
)

val ReadingSolidPresets = listOf(
    ReadingSolidPreset(HeikaLocale.t("深炭黑"), "#121316", isLight = false),
    ReadingSolidPreset(HeikaLocale.t("暖墨褐"), "#1C1713", isLight = false),
    ReadingSolidPreset(HeikaLocale.t("松石绿"), "#101B18", isLight = false),
    ReadingSolidPreset(HeikaLocale.t("午夜蓝"), "#111622", isLight = false),
    ReadingSolidPreset(HeikaLocale.t("暖纸白"), "#F6F2E9", isLight = true),
    ReadingSolidPreset(HeikaLocale.t("雾灰白"), "#F2F4F7", isLight = true),
)

private object ReadingBgBlurCache {
    private val cache = object : LruCache<String, Bitmap>(8 * 1024) {
        override fun sizeOf(key: String, value: Bitmap): Int =
            (value.allocationByteCount / 1024).coerceAtLeast(1)
    }

    fun get(key: String): Bitmap? = cache.get(key)
    fun put(key: String, bitmap: Bitmap) {
        cache.put(key, bitmap)
    }
}

@Composable
fun ReadingBackgroundLayer(
    config: ReadingBackgroundConfig,
    modifier: Modifier = Modifier,
) {
    val dark = LocalHeikaDark.current
    val blurDp = config.blurDp.coerceIn(0f, 24f)
    if (config.mode == "ambient") {
        Box(modifier.fillMaxSize().heikaAuroraAmbientBackground())
        return
    }
    val palette = heikaReadingPalette(config)
    val baseFill = if (config.mode == "default" || config.mode == "follow_global") {
        if (dark) Color.Black else Color.White
    } else {
        palette.page
    }
    Box(modifier.fillMaxSize().background(baseFill)) {
        if (config.mode == "image" && config.imagePath.isNotBlank()) {
            val file = remember(config.imagePath) { File(config.imagePath) }
            if (file.exists()) {
                val context = LocalContext.current
                val req = remember(config.imagePath, file.lastModified()) {
                    ImageRequest.Builder(context)
                        .data(file)
                        .memoryCacheKey("reading-bg-${file.lastModified()}")
                        .build()
                }
                if (blurDp > 0.5f) {
                    val blurBucket = (blurDp * 2f).roundToInt()
                    val cacheKey = "${file.absolutePath}:${file.lastModified()}:$blurBucket"
                    var blurredBitmap by remember(config.imagePath, file.lastModified()) {
                        mutableStateOf(ReadingBgBlurCache.get(cacheKey))
                    }
                    LaunchedEffect(cacheKey) {
                        val cached = ReadingBgBlurCache.get(cacheKey)
                        if (cached != null) {
                            blurredBitmap = cached
                        } else {
                            val generated = withContext(Dispatchers.IO) {
                                buildCompatBlurredBitmap(file, blurDp)
                            }
                            if (generated != null) {
                                ReadingBgBlurCache.put(cacheKey, generated)
                                blurredBitmap = generated
                            }
                        }
                    }
                    val bmp = blurredBitmap
                    if (bmp != null) {
                        Image(
                            bitmap = bmp.asImageBitmap(),
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    } else {
                        AsyncImage(
                            model = req,
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }
                } else {
                    AsyncImage(
                        model = req,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
                val scrimColor = if (dark) Color.Black else Color.White
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(scrimColor.copy(alpha = config.dimAlpha.coerceIn(0f, 0.85f))),
                )
            }
        }
    }
}

@Composable
fun BackgroundCenterScreen(
    globalBg: ReadingBackgroundConfig,
    homeBg: ReadingBackgroundConfig,
    discoverBg: ReadingBackgroundConfig,
    readingBg: ReadingBackgroundConfig,
    chatBg: ReadingBackgroundConfig,
    onUpdateGlobal: (ReadingBackgroundConfig) -> Unit,
    onUpdateHome: (ReadingBackgroundConfig) -> Unit,
    onUpdateDiscover: (ReadingBackgroundConfig) -> Unit,
    onUpdateReading: (ReadingBackgroundConfig) -> Unit,
    onUpdateChat: (ReadingBackgroundConfig) -> Unit,
    onBack: () -> Unit,
) {
    var sceneIdx by remember { mutableIntStateOf(0) }
    val sceneLabels = remember { listOf(HeikaLocale.t("全局"), HeikaLocale.t("主页"), HeikaLocale.t("卡片"), HeikaLocale.t("阅读"), HeikaLocale.t("私聊")) }
    val activeConfig = when (sceneIdx) {
        0 -> globalBg
        1 -> homeBg
        2 -> discoverBg
        3 -> readingBg
        else -> chatBg
    }
    val activeUpdater: (ReadingBackgroundConfig) -> Unit = when (sceneIdx) {
        0 -> onUpdateGlobal
        1 -> onUpdateHome
        2 -> onUpdateDiscover
        3 -> onUpdateReading
        else -> onUpdateChat
    }
    val previewPalette = heikaReadingPalette(activeConfig)
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        BackHeader(HeikaLocale.t("背景装扮"), onBack)
        com.heika.nativeapp.ui.HeikaLiquidSegmentedBar(
            labels = sceneLabels,
            selectedIndex = sceneIdx,
            onSelect = { sceneIdx = it },
            height = 36.dp,
            fontSize = 11.5.sp,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
        )
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                HeikaLocale.t("默认/跟随全局的页面会自动同步全局背景"),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 11.sp,
                modifier = Modifier.padding(horizontal = 2.dp),
            )
            val previewShape = RoundedCornerShape(HeikaRadii.group)
            val isChatScene = sceneIdx == 4
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(if (isChatScene) 186.dp else 142.dp)
                    .clip(previewShape)
                    .border(.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = .35f), previewShape),
            ) {
                ReadingBackgroundLayer(config = activeConfig)
                if (isChatScene) {
                    val isFollowingGlobal = activeConfig.mode == "default" || activeConfig.mode == "follow_global"
                    val incomingBg = previewPalette.panel.copy(alpha = 0.88f)
                    val outgoingBg = previewPalette.accent.copy(alpha = 0.24f)
                    Column(
                        Modifier.fillMaxSize().padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(7.dp),
                    ) {
                        Text(
                            if (isFollowingGlobal) HeikaLocale.t("私聊背景预览 · 跟随全局") else HeikaLocale.t("私聊背景预览"),
                            color = previewPalette.muted,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Start) {
                            Box(
                                Modifier
                                    .clip(RoundedCornerShape(topStart = 4.dp, topEnd = 12.dp, bottomEnd = 12.dp, bottomStart = 12.dp))
                                    .background(incomingBg)
                                    .border(0.5.dp, previewPalette.line.copy(alpha = 0.65f), RoundedCornerShape(topStart = 4.dp, topEnd = 12.dp, bottomEnd = 12.dp, bottomStart = 12.dp))
                                    .padding(horizontal = 10.dp, vertical = 6.dp),
                            ) {
                                Text(
                                    HeikaLocale.t("这张背景的模糊度刚刚好"),
                                    color = previewPalette.body,
                                    fontSize = 11.5.sp,
                                )
                            }
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                            Box(
                                Modifier
                                    .clip(RoundedCornerShape(topStart = 12.dp, topEnd = 4.dp, bottomEnd = 12.dp, bottomStart = 12.dp))
                                    .background(outgoingBg)
                                    .border(0.5.dp, previewPalette.accent.copy(alpha = 0.45f), RoundedCornerShape(topStart = 12.dp, topEnd = 4.dp, bottomEnd = 12.dp, bottomStart = 12.dp))
                                    .padding(horizontal = 10.dp, vertical = 6.dp),
                            ) {
                                Text(
                                    HeikaLocale.t("文字和气泡对比度很清晰"),
                                    color = previewPalette.title,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }
                        Row(
                            Modifier
                                .fillMaxWidth(0.84f)
                                .clip(RoundedCornerShape(12.dp))
                                .background(incomingBg)
                                .border(0.6.dp, previewPalette.line.copy(alpha = 0.72f), RoundedCornerShape(12.dp))
                                .padding(horizontal = 9.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                Modifier
                                    .size(34.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(previewPalette.accent.copy(alpha = 0.22f)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    HeikaIcons.Image,
                                    contentDescription = null,
                                    tint = previewPalette.accent,
                                    modifier = Modifier.size(16.dp),
                                )
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    HeikaLocale.t("设计中的留白与克制"),
                                    color = previewPalette.title,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                )
                                Text(
                                    HeikaLocale.t("黑卡 HEIKA · 分享卡片"),
                                    color = previewPalette.muted,
                                    fontSize = 9.5.sp,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                } else {
                    Column(
                        Modifier.fillMaxSize().padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            HeikaLocale.t("${sceneLabels[sceneIdx]}背景预览"),
                            color = previewPalette.muted,
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Text(
                            if ((activeConfig.mode == "default" || activeConfig.mode == "follow_global") && sceneIdx != 0) "当前跟随全局背景" else "审美是一种生产力",
                            color = previewPalette.title,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            HeikaLocale.t("黑卡自动适配正文、标题与气泡对比度，确保任何配色下都清晰锐利。"),
                            color = previewPalette.body,
                            fontSize = 12.sp,
                            lineHeight = 18.sp,
                            maxLines = 2,
                        )
                    }
                }
            }
            ReadingBackgroundEditorContent(
                config = activeConfig,
                onUpdate = activeUpdater,
                onDone = {},
            )
        }
    }
}

@Composable
fun ReadingBackgroundScreen(
    config: ReadingBackgroundConfig,
    onUpdate: (ReadingBackgroundConfig) -> Unit,
    onBack: () -> Unit,
) {
    val previewPalette = heikaReadingPalette(config)
    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        BackHeader(HeikaLocale.t("阅读背景"), onBack)
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // 实时文章预览卡
            val previewShape = RoundedCornerShape(HeikaRadii.group)
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(176.dp)
                    .clip(previewShape)
                    .border(.8.dp, MaterialTheme.colorScheme.outline.copy(alpha = .35f), previewShape),
            ) {
                ReadingBackgroundLayer(config = config)
                Column(
                    Modifier.fillMaxSize().padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        HeikaLocale.t("黑卡阅读预览"),
                        color = previewPalette.muted,
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    Text(
                        HeikaLocale.t("当阅读回到安静与克制"),
                        color = previewPalette.title,
                        fontSize = 17.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        HeikaLocale.t("你可以选择克制的纯色底色，或上传喜爱的图片自由裁切并调节柔焦模糊度与压暗强度，深浅模式均会自动适配文字对比度。"),
                        color = previewPalette.body,
                        fontSize = 12.5.sp,
                        lineHeight = 20.sp,
                    )
                }
            }
            ReadingBackgroundEditorContent(config = config, onUpdate = onUpdate)
        }
    }
}

@Composable
fun ReadingBackgroundEditorContent(
    config: ReadingBackgroundConfig,
    onUpdate: (ReadingBackgroundConfig) -> Unit,
    onDone: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var pendingCropUri by remember { mutableStateOf<Uri?>(null) }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) pendingCropUri = uri
    }

    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        // 模式分段选择（含极光微彩氛围渐变官方预设）
        val modes = listOf("default" to HeikaLocale.t("纯色默认"), "ambient" to HeikaLocale.t("极光氛围"), "solid" to HeikaLocale.t("自定义纯色"), "image" to HeikaLocale.t("自定义图片"))
        Row(
            Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(13.dp))
                .background(MaterialTheme.colorScheme.surface)
                .border(.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = .30f), RoundedCornerShape(13.dp))
                .padding(3.dp),
            horizontalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            modes.forEach { (key, label) ->
                val active = config.mode == key || (key == "default" && config.mode == "follow_global")
                Box(
                    Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (active) MaterialTheme.colorScheme.primary.copy(alpha = .16f) else Color.Transparent)
                        .clickable { onUpdate(config.copy(mode = key)) }
                        .padding(vertical = 8.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        label,
                        color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.sp,
                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                    )
                }
            }
        }

        if (config.mode == "solid") {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(HeikaRadii.group))
                    .background(MaterialTheme.colorScheme.surface)
                    .border(.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = .30f), RoundedCornerShape(HeikaRadii.group))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(HeikaLocale.t("精选纯色底色"), color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    ReadingSolidPresets.forEach { preset ->
                        val swatchColor = runCatching { Color(android.graphics.Color.parseColor(preset.hex)) }.getOrDefault(Color(0xFF121316))
                        val selected = config.solidColorHex.equals(preset.hex, ignoreCase = true)
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(5.dp),
                            modifier = Modifier.clickable {
                                onUpdate(config.copy(mode = "solid", solidColorHex = preset.hex))
                            },
                        ) {
                            Box(
                                Modifier
                                    .size(38.dp)
                                    .clip(CircleShape)
                                    .background(swatchColor)
                                    .border(
                                        width = if (selected) 2.2.dp else 1.dp,
                                        color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline.copy(alpha = .45f),
                                        shape = CircleShape,
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                if (selected) {
                                    Icon(
                                        HeikaIcons.Check,
                                        contentDescription = HeikaLocale.t("已选中"),
                                        tint = if (preset.isLight) Color(0xFF171717) else Color.White,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                            }
                            Text(preset.name, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                        }
                    }
                }
            }
        }

        if (config.mode == "image") {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(HeikaRadii.group))
                    .background(MaterialTheme.colorScheme.surface)
                    .border(.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = .30f), RoundedCornerShape(HeikaRadii.group))
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = { imagePicker.launch("image/*") },
                        modifier = Modifier.weight(1f).height(40.dp),
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MaterialTheme.colorScheme.primary,
                            contentColor = MaterialTheme.colorScheme.onPrimary,
                        ),
                    ) {
                        Icon(HeikaIcons.Image, null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.size(6.dp))
                        Text(if (config.imagePath.isBlank()) HeikaLocale.t("选择图片并裁切") else HeikaLocale.t("更换图片并重新裁切"), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            HeikaLocale.t("模糊程度"),
                            color = MaterialTheme.colorScheme.onBackground,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            "${config.blurDp.coerceIn(0f, 24f).roundToInt()} dp",
                            color = MaterialTheme.colorScheme.primary,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    Slider(
                        value = config.blurDp.coerceIn(0f, 24f),
                        onValueChange = { onUpdate(config.copy(blurDp = it.coerceIn(0f, 24f))) },
                        valueRange = 0f..24f,
                        colors = SliderDefaults.colors(thumbColor = MaterialTheme.colorScheme.primary, activeTrackColor = MaterialTheme.colorScheme.primary),
                    )
                }
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(HeikaLocale.t("护眼遮罩强度"), color = MaterialTheme.colorScheme.onBackground, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                        Text("${(config.dimAlpha * 100f).roundToInt()}%", color = MaterialTheme.colorScheme.primary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Slider(
                        value = config.dimAlpha,
                        onValueChange = { onUpdate(config.copy(dimAlpha = it.coerceIn(0.05f, 0.80f))) },
                        valueRange = 0.05f..0.80f,
                        colors = SliderDefaults.colors(thumbColor = MaterialTheme.colorScheme.primary, activeTrackColor = MaterialTheme.colorScheme.primary),
                    )
                }
            }
        }

        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                onClick = {
                    onUpdate(ReadingBackgroundConfig())
                    HeikaNoticeBus.show(HeikaLocale.t("已恢复默认阅读背景"), HeikaNoticeKind.SUCCESS)
                },
                modifier = Modifier.weight(1f).height(40.dp),
                shape = RoundedCornerShape(12.dp),
            ) {
                Text(HeikaLocale.t("恢复默认"), fontSize = 12.5.sp)
            }
            if (onDone != null) {
                Button(
                    onClick = onDone,
                    modifier = Modifier.weight(1f).height(40.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary,
                    ),
                ) {
                    Text(HeikaLocale.t("完成"), fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    pendingCropUri?.let { uri ->
        ReadingImageCropDialog(
            uri = uri,
            onDismiss = { pendingCropUri = null },
            onConfirmCrop = { scale, offsetX, offsetY, frameW, frameH ->
                scope.launch {
                    val savedPath = saveCroppedReadingBitmap(context, uri, scale, offsetX, offsetY, frameW, frameH)
                    pendingCropUri = null
                    if (savedPath != null) {
                        onUpdate(config.copy(mode = "image", imagePath = savedPath))
                        HeikaNoticeBus.show(HeikaLocale.t("已保存裁切后的阅读背景"), HeikaNoticeKind.SUCCESS)
                    } else {
                        HeikaNoticeBus.show(HeikaLocale.t("图片裁切失败，请换一张图片重试"), HeikaNoticeKind.ERROR)
                    }
                }
            },
        )
    }
}

@Composable
private fun ReadingImageCropDialog(
    uri: Uri,
    onDismiss: () -> Unit,
    onConfirmCrop: (scale: Float, offsetX: Float, offsetY: Float, frameW: Float, frameH: Float) -> Unit,
) {
    val context = LocalContext.current
    var bitmap by remember(uri) { mutableStateOf<Bitmap?>(null) }
    var scale by remember(uri) { mutableFloatStateOf(1f) }
    var offset by remember(uri) { mutableStateOf(Offset.Zero) }
    var frameWidth by remember { mutableFloatStateOf(0f) }
    var frameHeight by remember { mutableFloatStateOf(0f) }

    LaunchedEffect(uri) {
        bitmap = withContext(Dispatchers.IO) {
            decodeSampledOrientedBitmap(context, uri, maxDim = 1600)
        }
    }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Column(
            Modifier
                .fillMaxSize()
                .background(Color(0xFF0A0B0E))
                .padding(horizontal = 18.dp, vertical = 20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = onDismiss) { Text(HeikaLocale.t("取消"), color = Color.White.copy(alpha = .78f)) }
                Text(
                    HeikaLocale.t("裁切阅读背景（双指缩放 / 拖拽）"),
                    color = Color.White,
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                )
                Button(
                    onClick = { onConfirmCrop(scale, offset.x, offset.y, frameWidth, frameHeight) },
                    enabled = bitmap != null && frameWidth > 0f,
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                ) {
                    Text(HeikaLocale.t("确认裁切"), fontSize = 12.sp)
                }
            }

            BoxWithConstraints(
                Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentAlignment = Alignment.Center,
            ) {
                Box(
                    Modifier
                        .fillMaxWidth(0.76f)
                        .aspectRatio(9f / 16f)
                        .clip(RoundedCornerShape(16.dp))
                        .clipToBounds()
                        .background(Color(0xFF14161A))
                        .pointerInput(Unit) {
                            detectTransformGestures { _, pan, zoom, _ ->
                                val nextScale = (scale * zoom).coerceIn(1f, 4f)
                                scale = nextScale
                                offset = Offset(offset.x + pan.x, offset.y + pan.y)
                            }
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Canvas(Modifier.fillMaxSize()) {
                        frameWidth = size.width
                        frameHeight = size.height
                    }
                    bitmap?.let { bmp ->
                        Image(
                            bitmap = bmp.asImageBitmap(),
                            contentDescription = HeikaLocale.t("待裁切背景图"),
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .fillMaxSize()
                                .graphicsLayer {
                                    scaleX = scale
                                    scaleY = scale
                                    translationX = offset.x
                                    translationY = offset.y
                                },
                        )
                    }
                    Canvas(Modifier.fillMaxSize()) {
                        drawRect(
                            color = Color.White.copy(alpha = .75f),
                            style = Stroke(width = 1.5.dp.toPx()),
                        )
                        val thirdW = size.width / 3f
                        val thirdH = size.height / 3f
                        for (i in 1..2) {
                            drawLine(Color.White.copy(alpha = .24f), Offset(thirdW * i, 0f), Offset(thirdW * i, size.height), strokeWidth = 0.8.dp.toPx())
                            drawLine(Color.White.copy(alpha = .24f), Offset(0f, thirdH * i), Offset(size.width, thirdH * i), strokeWidth = 0.8.dp.toPx())
                        }
                    }
                }
            }
        }
    }
}

private suspend fun saveCroppedReadingBitmap(
    context: Context,
    uri: Uri,
    scale: Float,
    offsetX: Float,
    offsetY: Float,
    frameW: Float,
    frameH: Float,
): String? = withContext(Dispatchers.IO) {
    runCatching {
        val raw = decodeSampledOrientedBitmap(context, uri, maxDim = 2160) ?: return@runCatching null
        val outW = 1080
        val outH = 1920
        val result = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888)
        val canvas = android.graphics.Canvas(result)
        val baseScale = maxOf(outW.toFloat() / raw.width, outH.toFloat() / raw.height)
        val finalScale = baseScale * scale
        val drawW = raw.width * finalScale
        val drawH = raw.height * finalScale
        val ratioX = if (frameW > 0f) outW / frameW else 1f
        val ratioY = if (frameH > 0f) outH / frameH else 1f
        val left = (outW - drawW) / 2f + offsetX * ratioX
        val top = (outH - drawH) / 2f + offsetY * ratioY
        val dst = android.graphics.RectF(left, top, left + drawW, top + drawH)
        canvas.drawBitmap(raw, null, dst, android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG))
        val target = File(context.filesDir, "heika_reading_bg_${System.currentTimeMillis()}.jpg")
        context.filesDir.listFiles()?.filter { it.name.startsWith("heika_reading_bg_") && it != target }?.forEach { it.delete() }
        FileOutputStream(target).use { fos ->
            result.compress(Bitmap.CompressFormat.JPEG, 90, fos)
        }
        raw.recycle()
        result.recycle()
        target.absolutePath
    }.getOrNull()
}

/**
 * 安全解码相册图片：先按目标分辨率计算 inSampleSize 防止高像素原图 OOM，
 * 再读取 EXIF 方向信息旋转纠偏，确保竖拍照片方向始终正确。
 */
fun decodeSampledOrientedBitmap(context: Context, uri: Uri, maxDim: Int): Bitmap? = runCatching {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    val rawW = bounds.outWidth
    val rawH = bounds.outHeight
    if (rawW <= 0 || rawH <= 0) return@runCatching null
    var sample = 1
    while (maxOf(rawW / sample, rawH / sample) > maxDim) {
        sample *= 2
    }
    val opts = BitmapFactory.Options().apply {
        inSampleSize = sample
        inPreferredConfig = Bitmap.Config.ARGB_8888
    }
    val decoded = context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
        ?: return@runCatching null
    val orientation = runCatching {
        context.contentResolver.openInputStream(uri)?.use {
            ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
        }
    }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)
    val matrix = Matrix()
    when (orientation) {
        ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
        ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
        ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
        ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
        ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
        ExifInterface.ORIENTATION_TRANSPOSE -> { matrix.postRotate(90f); matrix.postScale(-1f, 1f) }
        ExifInterface.ORIENTATION_TRANSVERSE -> { matrix.postRotate(270f); matrix.postScale(-1f, 1f) }
        else -> return@runCatching decoded
    }
    val rotated = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
    if (rotated !== decoded) decoded.recycle()
    rotated
}.getOrNull()

/**
 * 离屏降采样静态盒式模糊（全 Android 版本统一使用，零实时 GPU 着色器开销）：
 * 先将背景图缩放到低分辨率，再执行两遍 O(W*H) 滑动窗口水平/垂直盒式模糊。
 */
private fun buildCompatBlurredBitmap(file: File, blurDp: Float): Bitmap? = runCatching {
    val opts = BitmapFactory.Options().apply { inSampleSize = 4 }
    val base = BitmapFactory.decodeFile(file.absolutePath, opts) ?: return@runCatching null
    val scaledW = (base.width / 2).coerceAtLeast(32)
    val scaledH = (base.height / 2).coerceAtLeast(32)
    val work = Bitmap.createScaledBitmap(base, scaledW, scaledH, true)
    if (work !== base) base.recycle()
    val w = work.width
    val h = work.height
    if (w < 2 || h < 2) return@runCatching work
    val radius = (blurDp / 1.8f).toInt().coerceIn(1, minOf(16, minOf(w, h) - 1))
    val window = radius * 2 + 1
    val pixels = IntArray(w * h)
    val temp = IntArray(w * h)
    work.getPixels(pixels, 0, w, 0, 0, w, h)
    repeat(2) {
        for (y in 0 until h) {
            val row = y * w
            var rSum = 0; var gSum = 0; var bSum = 0
            for (i in -radius..radius) {
                val c = pixels[row + i.coerceIn(0, w - 1)]
                rSum += (c ushr 16) and 0xFF
                gSum += (c ushr 8) and 0xFF
                bSum += c and 0xFF
            }
            for (x in 0 until w) {
                temp[row + x] = (0xFF shl 24) or
                    ((rSum / window) shl 16) or
                    ((gSum / window) shl 8) or
                    (bSum / window)
                val oldC = pixels[row + (x - radius).coerceIn(0, w - 1)]
                val newC = pixels[row + (x + radius + 1).coerceIn(0, w - 1)]
                rSum += ((newC ushr 16) and 0xFF) - ((oldC ushr 16) and 0xFF)
                gSum += ((newC ushr 8) and 0xFF) - ((oldC ushr 8) and 0xFF)
                bSum += (newC and 0xFF) - (oldC and 0xFF)
            }
        }
        for (x in 0 until w) {
            var rSum = 0; var gSum = 0; var bSum = 0
            for (i in -radius..radius) {
                val c = temp[i.coerceIn(0, h - 1) * w + x]
                rSum += (c ushr 16) and 0xFF
                gSum += (c ushr 8) and 0xFF
                bSum += c and 0xFF
            }
            for (y in 0 until h) {
                pixels[y * w + x] = (0xFF shl 24) or
                    ((rSum / window) shl 16) or
                    ((gSum / window) shl 8) or
                    (bSum / window)
                val oldC = temp[(y - radius).coerceIn(0, h - 1) * w + x]
                val newC = temp[(y + radius + 1).coerceIn(0, h - 1) * w + x]
                rSum += ((newC ushr 16) and 0xFF) - ((oldC ushr 16) and 0xFF)
                gSum += ((newC ushr 8) and 0xFF) - ((oldC ushr 8) and 0xFF)
                bSum += (newC and 0xFF) - (oldC and 0xFF)
            }
        }
    }
    work.setPixels(pixels, 0, w, 0, 0, w, h)
    work
}.getOrNull()
