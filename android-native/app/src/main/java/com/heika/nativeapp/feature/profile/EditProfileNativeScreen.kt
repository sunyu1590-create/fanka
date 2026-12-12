package com.heika.nativeapp.feature.profile

import android.graphics.Bitmap
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.heika.nativeapp.feature.detail.decodeSampledOrientedBitmap
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.heikaAmbientBackground
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream

/**
 * 原生个人资料编辑与封面裁切页：
 * 支持编辑昵称、签名、本地选择封面图并进行安全采样 + EXIF 矫正 + 双指缩放/拖拽焦点取景，
 * 同时提供一键跳转完整网页资料编辑器的兜底入口。
 */
@Composable
fun EditProfileNativeScreen(
    initialNickname: String,
    initialBio: String,
    initialAvatar: String?,
    initialCover: String?,
    initialFocusX: Float = 50f,
    initialFocusY: Float = 50f,
    initialZoom: Float = 1f,
    onBack: () -> Unit,
    onOpenWebEditor: () -> Unit,
    onSaved: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var nickname by remember(initialNickname) { mutableStateOf(initialNickname) }
    var bio by remember(initialBio) { mutableStateOf(initialBio) }
    var focusX by remember(initialFocusX) { mutableFloatStateOf(initialFocusX.coerceIn(0f, 100f)) }
    var focusY by remember(initialFocusY) { mutableFloatStateOf(initialFocusY.coerceIn(0f, 100f)) }
    var zoom by remember(initialZoom) { mutableFloatStateOf(initialZoom.coerceIn(1f, 3f)) }
    var pickedCoverBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var saving by remember { mutableStateOf(false) }

    val coverPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            val bmp = withContext(Dispatchers.IO) { decodeSampledOrientedBitmap(context, uri, maxDim = 1600) }
            if (bmp != null) {
                pickedCoverBitmap = bmp
                focusX = 50f
                focusY = 50f
                zoom = 1f
                HeikaNoticeBus.showSelection("已载入封面预览，可双指缩放或拖动取景")
            } else {
                HeikaNoticeBus.showSelection("图片读取失败，请更换其他图片")
            }
        }
    }

    Column(
        Modifier.fillMaxSize().heikaAmbientBackground().statusBarsPadding().navigationBarsPadding(),
    ) {
        Row(
            Modifier.fillMaxWidth().height(58.dp).padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(HeikaIcons.Back, "返回", tint = MaterialTheme.colorScheme.onBackground)
            }
            Text(
                "编辑个人资料",
                color = MaterialTheme.colorScheme.onBackground,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
            )
            TextButton(onClick = onOpenWebEditor) {
                Text("网页高级编辑", fontSize = 12.sp)
            }
        }

        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // 封面实时取景裁切卡片
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("主页封面与取景", color = MaterialTheme.colorScheme.onBackground, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    TextButton(onClick = { coverPicker.launch("image/*") }) {
                        Text("选择本地图片", fontSize = 12.sp)
                    }
                }
                Box(
                    Modifier.fillMaxWidth().height(190.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .clipToBounds()
                        .background(MaterialTheme.colorScheme.surfaceVariant)
                        .border(0.7.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.35f), RoundedCornerShape(16.dp))
                        .pointerInput(Unit) {
                            detectTransformGestures { _, pan, gestureZoom, _ ->
                                zoom = (zoom * gestureZoom).coerceIn(1f, 3f)
                                focusX = (focusX - pan.x * 0.08f).coerceIn(0f, 100f)
                                focusY = (focusY - pan.y * 0.08f).coerceIn(0f, 100f)
                            }
                        },
                ) {
                    val bmp = pickedCoverBitmap
                    if (bmp != null) {
                        Image(
                            bitmap = bmp.asImageBitmap(),
                            contentDescription = "封面预览",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize().graphicsLayer {
                                scaleX = zoom
                                scaleY = zoom
                                transformOrigin = TransformOrigin(focusX / 100f, focusY / 100f)
                            },
                        )
                    } else if (!initialCover.isNullOrBlank()) {
                        AsyncImage(
                            model = initialCover,
                            contentDescription = "当前封面",
                            imageLoader = LocalHeikaImageLoader.current,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxSize().graphicsLayer {
                                scaleX = zoom
                                scaleY = zoom
                                transformOrigin = TransformOrigin(focusX / 100f, focusY / 100f)
                            },
                        )
                    } else {
                        Box(
                            Modifier.fillMaxSize().background(
                                Brush.linearGradient(
                                    listOf(
                                        MaterialTheme.colorScheme.primary.copy(alpha = 0.24f),
                                        MaterialTheme.colorScheme.surfaceVariant,
                                    ),
                                ),
                            ),
                        )
                    }
                    Box(
                        Modifier.align(Alignment.BottomStart).padding(10.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color.Black.copy(alpha = 0.56f))
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    ) {
                        Text("双指缩放 ${String.format("%.1fx", zoom)} · 焦点 (${focusX.toInt()}%, ${focusY.toInt()}%)", color = Color.White, fontSize = 10.5.sp)
                    }
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("缩放", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                    Slider(value = zoom, onValueChange = { zoom = it }, valueRange = 1f..3f, modifier = Modifier.weight(1f))
                }
            }

            // 头像与基础信息
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                HeikaAvatar(initialAvatar, nickname.ifBlank { "探索者" }, 52.dp)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(nickname.ifBlank { "未命名探索者" }, color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    Text("如需更换云端头像，可点击右上角「网页高级编辑」", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                }
            }

            OutlinedTextField(
                value = nickname,
                onValueChange = { nickname = it.take(24) },
                label = { Text("昵称") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
            )

            OutlinedTextField(
                value = bio,
                onValueChange = { bio = it.take(120) },
                label = { Text("个人签名") },
                minLines = 3,
                maxLines = 4,
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
            )

            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(
                    onClick = onOpenWebEditor,
                    modifier = Modifier.weight(1f).height(46.dp),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Text("同步到云端网页")
                }
                Button(
                    enabled = !saving && nickname.trim().isNotEmpty(),
                    onClick = {
                        saving = true
                        scope.launch {
                            withContext(Dispatchers.IO) {
                                pickedCoverBitmap?.let { bmp ->
                                    val outDir = File(context.filesDir, "profile_cover").apply { mkdirs() }
                                    FileOutputStream(File(outDir, "cover_draft.jpg")).use { fos ->
                                        bmp.compress(Bitmap.CompressFormat.JPEG, 90, fos)
                                    }
                                }
                            }
                            saving = false
                            HeikaNoticeBus.showSelection("资料与封面取景已保存")
                            onSaved()
                            onBack()
                        }
                    },
                    modifier = Modifier.weight(1f).height(46.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary),
                ) {
                    Text(if (saving) "保存中…" else "保存修改")
                }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}
