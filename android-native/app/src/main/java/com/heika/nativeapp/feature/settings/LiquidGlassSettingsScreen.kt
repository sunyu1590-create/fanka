package com.heika.nativeapp.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaPalette
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.LiquidGlassPreset
import com.heika.nativeapp.ui.LiquidGlassTier
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaGlassPreset
import com.heika.nativeapp.ui.heikaElasticPress
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState

@Composable
fun LiquidGlassSettingsScreen(
    presetId: String,
    onSelect: (String) -> Unit,
    onBack: () -> Unit,
) {
    val activePreset = LiquidGlassPreset.fromId(presetId)
    val dark = LocalHeikaDark.current
    val previewHaze = rememberHazeState()

    Column(Modifier.fillMaxSize()) {
        BackHeader("液态玻璃效果", onBack)
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // 双色实时预览卡：左半模拟纯白海报，右半模拟纯黑背景
            val previewShape = RoundedCornerShape(HeikaRadii.group)
            Box(
                Modifier
                    .fillMaxWidth()
                    .height(152.dp)
                    .clip(previewShape)
                    .border(0.75.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.28f), previewShape),
            ) {
                Row(Modifier.fillMaxSize().hazeSource(previewHaze)) {
                    Box(
                        Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .background(Color(0xFFF6F6F3)),
                    ) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("纯白海报", color = Color(0xFF181A20), fontSize = 14.sp, fontWeight = FontWeight.Bold)
                            Text("高对比文字与图像边缘穿透测试", color = Color(0xFF555963), fontSize = 11.sp)
                            Box(
                                Modifier
                                    .size(width = 76.dp, height = 22.dp)
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(Brush.horizontalGradient(listOf(Color(0xFF284D7A), Color(0xFFD6AE62)))),
                            )
                        }
                    }
                    Box(
                        Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .background(Color(0xFF0A0B0E)),
                    ) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("深色画布", color = Color(0xFFF4F5F7), fontSize = 14.sp, fontWeight = FontWeight.Bold)
                            Text("墨晶液态高光与图标辨识度预览", color = Color(0xFF9EA4B0), fontSize = 11.sp)
                            Box(
                                Modifier
                                    .size(width = 76.dp, height = 22.dp)
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(Brush.horizontalGradient(listOf(Color(0xFF7B68B8), Color(0xFF4B89A8)))),
                            )
                        }
                    }
                }

                CompositionLocalProvider(LocalHeikaGlassPreset provides activePreset) {
                    Row(
                        Modifier
                            .align(Alignment.Center)
                            .padding(horizontal = 18.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        HeikaLiquidGlassBox(
                            hazeState = previewHaze,
                            modifier = Modifier.weight(1f).height(52.dp),
                            tier = LiquidGlassTier.Navigation,
                            shape = RoundedCornerShape(26.dp),
                            contentPadding = PaddingValues(horizontal = 16.dp),
                            blurRadius = 20.dp,
                            refractionHeight = 6.dp,
                            refractionAmount = 7.dp,
                            shadowElevation = 7.dp,
                        ) {
                            Row(
                                Modifier.fillMaxSize(),
                                horizontalArrangement = Arrangement.SpaceEvenly,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(HeikaIcons.Home, null, tint = if (dark) Color.White else Color(0xFF181A20), modifier = Modifier.size(20.dp))
                                Icon(HeikaIcons.Discovery, null, tint = HeikaPalette.Gold, modifier = Modifier.size(20.dp))
                                Icon(HeikaIcons.Messages, null, tint = if (dark) Color.White else Color(0xFF181A20), modifier = Modifier.size(20.dp))
                                Icon(HeikaIcons.Profile, null, tint = if (dark) Color.White else Color(0xFF181A20), modifier = Modifier.size(20.dp))
                            }
                        }
                        HeikaLiquidGlassBox(
                            hazeState = previewHaze,
                            modifier = Modifier.size(52.dp),
                            tier = LiquidGlassTier.Navigation,
                            shape = CircleShape,
                            contentAlignment = Alignment.Center,
                            blurRadius = 20.dp,
                            refractionHeight = 5.dp,
                            refractionAmount = 6.dp,
                            shadowElevation = 7.dp,
                        ) {
                            Icon(HeikaIcons.Add, null, tint = if (dark) Color.White else Color(0xFF181A20), modifier = Modifier.size(22.dp))
                        }
                    }
                }
            }

            // 4 套风格预设
            LiquidGlassPreset.entries.forEach { preset ->
                val selected = preset == activePreset
                val interaction = remember(preset.id) { MutableInteractionSource() }
                val pressed by interaction.collectIsPressedAsState()
                val shape = RoundedCornerShape(14.dp)
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heikaElasticPress(pressed, pressedScale = 0.97f)
                        .clip(shape)
                        .background(
                            if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)
                            else MaterialTheme.colorScheme.surface,
                        )
                        .border(
                            width = if (selected) 1.dp else 0.7.dp,
                            color = if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.65f)
                            else MaterialTheme.colorScheme.outline.copy(alpha = 0.30f),
                            shape = shape,
                        )
                        .clickable(
                            interactionSource = interaction,
                            indication = null,
                            onClick = { onSelect(preset.id) },
                        )
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        preset.label,
                        color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                        fontSize = 14.5.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                    )
                    if (selected) {
                        Icon(
                            HeikaIcons.Check,
                            contentDescription = "已选中",
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }
        }
    }
}
