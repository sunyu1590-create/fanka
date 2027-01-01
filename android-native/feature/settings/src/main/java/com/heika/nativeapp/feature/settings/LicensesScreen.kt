package com.heika.nativeapp.feature.settings

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.core.ui.R
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.LocalHeikaDark

private val ChampagneGold = Color(0xFFC8A86B)

private enum class LicenseCategory(val label: String) {
    ALL("全部"),
    UI_FRAMEWORK("UI 与框架"),
    MEDIA_GRAPHICS("媒体与图形"),
    NETWORK_DATA("网络与数据"),
    ALGO_ICONS("算法与图标"),
    FONTS_PROTOCOLS("字体与协议"),
}

private data class OpenSourceEntry(
    val id: String,
    val name: String,
    val version: String,
    val author: String,
    val license: String,
    val category: LicenseCategory,
    val usage: String,
    val url: String,
    val rawLicenseRes: Int? = null,
    val rawLicenseTitle: String? = null,
    val isApache2Fallback: Boolean = false,
)

private val OPEN_SOURCE_ENTRIES = listOf(
    // UI 与框架
    OpenSourceEntry(
        id = "compose-bom",
        name = "Jetpack Compose BOM",
        version = "2025.05.01",
        author = "Google / AndroidX",
        license = "Apache 2.0",
        category = LicenseCategory.UI_FRAMEWORK,
        usage = "声明式 UI 引擎、共享元素转场与动画系统版本清单。",
        url = "https://developer.android.com/jetpack/compose",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "material3",
        name = "Material 3 (Compose)",
        version = "BOM 2025.05.01",
        author = "Google / AndroidX",
        license = "Apache 2.0",
        category = LicenseCategory.UI_FRAMEWORK,
        usage = "提供基础色彩体系、弹窗、底栏面板与无障碍交互组件。",
        url = "https://m3.material.io/",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "navigation-compose",
        name = "Navigation Compose",
        version = "2.9.0",
        author = "Google / AndroidX",
        license = "Apache 2.0",
        category = LicenseCategory.UI_FRAMEWORK,
        usage = "单 Activity 多页面路由管理、深链解析与返回栈转场。",
        url = "https://developer.android.com/jetpack/androidx/releases/navigation",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "activity-compose",
        name = "Activity Compose",
        version = "1.10.1",
        author = "Google / AndroidX",
        license = "Apache 2.0",
        category = LicenseCategory.UI_FRAMEWORK,
        usage = "Edge-to-Edge 全面屏适配、系统返回手势与结果回调。",
        url = "https://developer.android.com/jetpack/androidx/releases/activity",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "lifecycle",
        name = "AndroidX Lifecycle",
        version = "2.9.0",
        author = "Google / AndroidX",
        license = "Apache 2.0",
        category = LicenseCategory.UI_FRAMEWORK,
        usage = "ViewModel、生命周期感知 Flow 收集与状态托管。",
        url = "https://developer.android.com/jetpack/androidx/releases/lifecycle",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "core-ktx",
        name = "AndroidX Core KTX",
        version = "1.16.0",
        author = "Google / AndroidX",
        license = "Apache 2.0",
        category = LicenseCategory.UI_FRAMEWORK,
        usage = "Android 系统 API 的 Kotlin 扩展与兼容性封装。",
        url = "https://developer.android.com/jetpack/androidx/releases/core",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "core-splashscreen",
        name = "AndroidX Core Splashscreen",
        version = "1.0.1",
        author = "Google / AndroidX",
        license = "Apache 2.0",
        category = LicenseCategory.UI_FRAMEWORK,
        usage = "冷启动原生闪屏兼容层，衔接黑卡品牌启动动画。",
        url = "https://developer.android.com/develop/ui/views/launch/splash-screen",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "hilt",
        name = "Dagger Hilt",
        version = "2.56.2",
        author = "Google",
        license = "Apache 2.0",
        category = LicenseCategory.UI_FRAMEWORK,
        usage = "全模块化编译期依赖注入框架与 Compose ViewModel 注入。",
        url = "https://dagger.dev/hilt/",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "konsta-ui",
        name = "Konsta UI（交互规范致谢）",
        version = "Design Reference",
        author = "Vladimir Kharlampidi / Konsta UI",
        license = "MIT",
        category = LicenseCategory.UI_FRAMEWORK,
        usage = "参考其纯净扁平 iOS HIG 开关、列表与按钮触感反馈规范。",
        url = "https://github.com/konstaui/konsta",
    ),

    // 媒体与图形
    OpenSourceEntry(
        id = "coil3",
        name = "Coil 3",
        version = "3.2.0",
        author = "Coil Contributors",
        license = "Apache 2.0",
        category = LicenseCategory.MEDIA_GRAPHICS,
        usage = "异步图片加载、多级内存/磁盘缓存与 OkHttp 网络集成。",
        url = "https://github.com/coil-kt/coil",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "media3",
        name = "AndroidX Media3 / ExoPlayer",
        version = "1.4.1",
        author = "Google / AndroidX",
        license = "Apache 2.0",
        category = LicenseCategory.MEDIA_GRAPHICS,
        usage = "视频流、开屏视频、HLS 播放、缓存数据源与媒体转码管线。",
        url = "https://github.com/androidx/media",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "haze",
        name = "Haze",
        version = "1.6.10",
        author = "Chris Banes",
        license = "Apache 2.0",
        category = LicenseCategory.MEDIA_GRAPHICS,
        usage = "实时背景高斯模糊与顶栏渐进式模糊（Progressive Blur）。",
        url = "https://github.com/chrisbanes/haze",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "liquid-glass",
        name = "AndroidLiquidGlass（算法致谢）",
        version = "AGSL SDF",
        author = "Kyant0",
        license = "Apache 2.0",
        category = LicenseCategory.MEDIA_GRAPHICS,
        usage = "圆角矩形 SDF 折射、色散偏移与液态玻璃高光数学模型参考。",
        url = "https://github.com/Kyant0/AndroidLiquidGlass",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "exifinterface",
        name = "AndroidX ExifInterface",
        version = "1.3.7",
        author = "Google / AndroidX",
        license = "Apache 2.0",
        category = LicenseCategory.MEDIA_GRAPHICS,
        usage = "读取图片 EXIF 旋转方向与拍摄元数据，保障上传成像准确。",
        url = "https://developer.android.com/jetpack/androidx/releases/exifinterface",
        isApache2Fallback = true,
    ),

    // 网络与数据
    OpenSourceEntry(
        id = "room",
        name = "AndroidX Room",
        version = "2.7.1",
        author = "Google / AndroidX",
        license = "Apache 2.0",
        category = LicenseCategory.NETWORK_DATA,
        usage = "SQLite 本地离线缓存数据库与协程响应式查询支持。",
        url = "https://developer.android.com/jetpack/androidx/releases/room",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "paging3",
        name = "AndroidX Paging 3",
        version = "3.3.6",
        author = "Google / AndroidX",
        license = "Apache 2.0",
        category = LicenseCategory.NETWORK_DATA,
        usage = "信息流、搜索与列表的增量分页加载和状态管理。",
        url = "https://developer.android.com/jetpack/androidx/releases/paging",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "datastore",
        name = "DataStore Preferences",
        version = "1.1.7",
        author = "Google / AndroidX",
        license = "Apache 2.0",
        category = LicenseCategory.NETWORK_DATA,
        usage = "异步安全的本地偏好配置存储（主题、动效、阅读字号等）。",
        url = "https://developer.android.com/jetpack/androidx/releases/datastore",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "retrofit",
        name = "Retrofit",
        version = "2.11.0",
        author = "Square",
        license = "Apache 2.0",
        category = LicenseCategory.NETWORK_DATA,
        usage = "REST API 声明式接口层与服务端数据通信支撑。",
        url = "https://github.com/square/retrofit",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "okhttp",
        name = "OkHttp",
        version = "4.12.0",
        author = "Square",
        license = "Apache 2.0",
        category = LicenseCategory.NETWORK_DATA,
        usage = "底层 HTTP/2 连接池、鉴权拦截、图片下载与 APK 更新传输。",
        url = "https://github.com/square/okhttp",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "coroutines",
        name = "Kotlin Coroutines",
        version = "1.10.2",
        author = "JetBrains",
        license = "Apache 2.0",
        category = LicenseCategory.NETWORK_DATA,
        usage = "结构化并发、StateFlow / SharedFlow 状态流与后台异步调度。",
        url = "https://github.com/Kotlin/kotlinx.coroutines",
        isApache2Fallback = true,
    ),

    // 算法与图标
    OpenSourceEntry(
        id = "zxing",
        name = "ZXing Core",
        version = "3.5.3",
        author = "ZXing Authors",
        license = "Apache 2.0",
        category = LicenseCategory.ALGO_ICONS,
        usage = "纯 Kotlin/Java 离线二维码矩阵生成，用于分享海报与扫码名片。",
        url = "https://github.com/zxing/zxing",
        isApache2Fallback = true,
    ),
    OpenSourceEntry(
        id = "lucide",
        name = "Lucide Icons",
        version = "Bundled Vectors",
        author = "Lucide Contributors & Cole Bemis (Feather)",
        license = "ISC / MIT",
        category = LicenseCategory.ALGO_ICONS,
        usage = "黑卡核心界面统一使用的极简线性矢量图标系统。",
        url = "https://lucide.dev/",
        rawLicenseRes = R.raw.lucide_license,
        rawLicenseTitle = "Lucide Icons License (ISC / MIT)",
    ),
    OpenSourceEntry(
        id = "iconpark",
        name = "IconPark",
        version = "Bundled Vectors",
        author = "ByteDance / IconPark",
        license = "Apache 2.0",
        category = LicenseCategory.ALGO_ICONS,
        usage = "部分功能提示与反馈场景使用的矢量图标资源。",
        url = "https://github.com/bytedance/IconPark",
        rawLicenseRes = R.raw.iconpark_license,
        rawLicenseTitle = "IconPark License (Apache 2.0)",
    ),

    // 字体与协议
    OpenSourceEntry(
        id = "oppo-sans",
        name = "OPPO Sans 4.0",
        version = "4.0",
        author = "Guangdong OPPO Mobile Telecommunications Corp., Ltd.",
        license = "OPPO Sans License",
        category = LicenseCategory.FONTS_PROTOCOLS,
        usage = "黑卡内置中文字体资源，未经修改随应用打包并保留完整声明。",
        url = "https://open.oppomobile.com/new/developmentDoc/info?id=13223",
        rawLicenseRes = R.raw.oppo_sans_4_0_license,
        rawLicenseTitle = "OPPO Sans 4.0 Fonts License Agreement",
    ),
    OpenSourceEntry(
        id = "lxgw-wenkai",
        name = "霞鹜文楷 / LXGW WenKai",
        version = "On-Demand",
        author = "LXGW (落霞孤鹜)",
        license = "SIL OFL 1.1",
        category = LicenseCategory.FONTS_PROTOCOLS,
        usage = "可选云端艺术字体（楷体 · 全能阅读），仅按需云端下载至本地，不随 APK 打包。",
        url = "https://github.com/lxgw/LxgwWenKai",
    ),
    OpenSourceEntry(
        id = "zhuque-fangsong",
        name = "朱雀仿宋 / Zhuque Fangsong",
        version = "On-Demand",
        author = "TrionesType",
        license = "SIL OFL 1.1",
        category = LicenseCategory.FONTS_PROTOCOLS,
        usage = "可选云端艺术字体（宋体 · 民国活字），仅按需云端下载至本地，不随 APK 打包。",
        url = "https://github.com/TrionesType/zhuque",
    ),
    OpenSourceEntry(
        id = "zhi-mang-xing",
        name = "钟齐志莽行书 / Zhi Mang Xing",
        version = "On-Demand",
        author = "Wei Huang / Zhongqi",
        license = "SIL OFL 1.1",
        category = LicenseCategory.FONTS_PROTOCOLS,
        usage = "可选云端艺术字体（连笔体 · 潇洒行草），推荐仅标题使用；按需云端下载，不随 APK 打包。",
        url = "https://github.com/google/fonts/tree/main/ofl/zhimangxing",
    ),
    OpenSourceEntry(
        id = "ma-shan-zheng",
        name = "马善政楷书 / Ma Shan Zheng",
        version = "On-Demand",
        author = "Zheng Ma",
        license = "SIL OFL 1.1",
        category = LicenseCategory.FONTS_PROTOCOLS,
        usage = "可选云端艺术字体（书法体 · 刚劲毛笔），推荐仅标题使用；按需云端下载，不随 APK 打包。",
        url = "https://github.com/google/fonts/tree/main/ofl/mashanzheng",
    ),
    OpenSourceEntry(
        id = "smiley-sans",
        name = "得意黑 / Smiley Sans",
        version = "On-Demand",
        author = "atelier-anchor",
        license = "SIL OFL 1.1",
        category = LicenseCategory.FONTS_PROTOCOLS,
        usage = "可选云端艺术字体（艺术体 · 潮酷斜体），推荐仅标题使用；按需云端下载，不随 APK 打包。",
        url = "https://github.com/atelier-anchor/smiley-sans",
    ),
    OpenSourceEntry(
        id = "yozai",
        name = "悠哉字体 / Yozai Font",
        version = "On-Demand",
        author = "LXGW (落霞孤鹜)",
        license = "SIL OFL 1.1",
        category = LicenseCategory.FONTS_PROTOCOLS,
        usage = "可选云端艺术字体（手写体 · 钢笔手账），仅按需云端下载至本地，不随 APK 打包。",
        url = "https://github.com/lxgw/yozai-font",
    ),
    OpenSourceEntry(
        id = "apache-2-0",
        name = "Apache License 2.0",
        version = "January 2004",
        author = "Apache Software Foundation",
        license = "Apache 2.0",
        category = LicenseCategory.FONTS_PROTOCOLS,
        usage = "上述 Compose、AndroidX、Coil、Media3、Haze、Hilt 等组件的统一许可全文。",
        url = "https://www.apache.org/licenses/LICENSE-2.0",
        rawLicenseRes = R.raw.iconpark_license,
        rawLicenseTitle = "Apache License, Version 2.0（全文）",
    ),
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LicensesScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    val dark = LocalHeikaDark.current

    BackHandler(onBack = onBack)

    var query by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf(LicenseCategory.ALL) }
    var activeEntry by remember { mutableStateOf<OpenSourceEntry?>(null) }

    val bg = if (dark) Color(0xFF0A0B0E) else Color(0xFFF5F4F0)
    val cardBg = if (dark) Color(0xFF14161B) else Color(0xFFFFFFFF)
    val raisedBg = if (dark) Color(0xFF1C1F26) else Color(0xFFEDEAE3)
    val onBg = if (dark) Color(0xFFF2F0EC) else Color(0xFF1E1F22)
    val muted = if (dark) Color(0xFF9C9DA4) else Color(0xFF6B6D73)
    val hairline = if (dark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.07f)
    val gold = ChampagneGold
    val goldTint = if (dark) gold.copy(alpha = 0.14f) else gold.copy(alpha = 0.13f)
    val goldStroke = if (dark) gold.copy(alpha = 0.34f) else gold.copy(alpha = 0.42f)

    val filtered = remember(query, selectedCategory) {
        val needle = query.trim().lowercase()
        OPEN_SOURCE_ENTRIES.filter { entry ->
            val catOk = selectedCategory == LicenseCategory.ALL || entry.category == selectedCategory
            val qOk = needle.isEmpty() ||
                entry.name.lowercase().contains(needle) ||
                entry.author.lowercase().contains(needle) ||
                entry.license.lowercase().contains(needle) ||
                entry.usage.lowercase().contains(needle) ||
                entry.version.lowercase().contains(needle)
            catOk && qOk
        }
    }

    val categoryCounts = remember {
        buildMap {
            put(LicenseCategory.ALL, OPEN_SOURCE_ENTRIES.size)
            LicenseCategory.entries.filter { it != LicenseCategory.ALL }.forEach { cat ->
                put(cat, OPEN_SOURCE_ENTRIES.count { it.category == cat })
            }
        }
    }

    val grouped = remember(filtered, selectedCategory) {
        if (selectedCategory == LicenseCategory.ALL) {
            LicenseCategory.entries
                .filter { it != LicenseCategory.ALL }
                .mapNotNull { cat ->
                    val list = filtered.filter { it.category == cat }
                    if (list.isEmpty()) null else cat to list
                }
        } else {
            if (filtered.isEmpty()) emptyList() else listOf(selectedCategory to filtered)
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(bg)
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        Column(Modifier.fillMaxSize()) {
            BackHeader("开源致谢与许可", onBack)

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // 致谢摘要卡
                item(key = "hero") {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(HeikaRadii.group))
                            .background(cardBg)
                            .border(0.6.dp, hairline, RoundedCornerShape(HeikaRadii.group))
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(38.dp)
                                    .clip(RoundedCornerShape(11.dp))
                                    .background(goldTint)
                                    .border(0.6.dp, goldStroke, RoundedCornerShape(11.dp)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = HeikaIcons.Sparkles,
                                    contentDescription = null,
                                    tint = gold,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(
                                    text = "感谢每一位开源作者",
                                    color = onBg,
                                    fontSize = 15.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    text = "黑卡 Android 原生端基于以下优秀开源项目与字体构建",
                                    color = muted,
                                    fontSize = 11.5.sp,
                                )
                            }
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            SummaryPill("${OPEN_SOURCE_ENTRIES.size} 项组件", gold, goldTint, goldStroke, Modifier.weight(1f))
                            SummaryPill("Apache 2.0", onBg.copy(alpha = 0.85f), raisedBg, hairline, Modifier.weight(1f))
                            SummaryPill("MIT / ISC / OFL", onBg.copy(alpha = 0.85f), raisedBg, hairline, Modifier.weight(1f))
                        }
                    }
                }

                // 搜索框
                item(key = "search") {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(44.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(cardBg)
                            .border(0.6.dp, hairline, RoundedCornerShape(14.dp))
                            .padding(horizontal = 13.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(
                            imageVector = HeikaIcons.Search,
                            contentDescription = "搜索",
                            tint = muted,
                            modifier = Modifier.size(16.dp),
                        )
                        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                            if (query.isEmpty()) {
                                Text(
                                    text = "搜索组件、作者或协议类型…",
                                    color = muted,
                                    fontSize = 13.sp,
                                )
                            }
                            BasicTextField(
                                value = query,
                                onValueChange = { query = it },
                                singleLine = true,
                                textStyle = TextStyle(color = onBg, fontSize = 13.sp, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                                cursorBrush = SolidColor(gold),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        if (query.isNotEmpty()) {
                            Box(
                                modifier = Modifier
                                    .size(22.dp)
                                    .clip(CircleShape)
                                    .background(raisedBg)
                                    .clickable { query = "" },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = HeikaIcons.Close,
                                    contentDescription = "清除",
                                    tint = muted,
                                    modifier = Modifier.size(12.dp),
                                )
                            }
                        }
                    }
                }

                // 分类筛选胶囊
                item(key = "categories") {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        contentPadding = PaddingValues(vertical = 2.dp),
                    ) {
                        items(LicenseCategory.entries, key = { it.name }) { category ->
                            val selected = category == selectedCategory
                            val count = categoryCounts[category] ?: 0
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (selected) goldTint else cardBg)
                                    .border(
                                        width = if (selected) 0.8.dp else 0.6.dp,
                                        color = if (selected) goldStroke else hairline,
                                        shape = RoundedCornerShape(999.dp),
                                    )
                                    .clickable { selectedCategory = category }
                                    .padding(horizontal = 12.dp, vertical = 7.dp),
                            ) {
                                Text(
                                    text = "${category.label} · $count",
                                    color = if (selected) gold else muted,
                                    fontSize = 12.sp,
                                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                }

                if (grouped.isEmpty()) {
                    item(key = "empty") {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(HeikaRadii.group))
                                .background(cardBg)
                                .border(0.6.dp, hairline, RoundedCornerShape(HeikaRadii.group))
                                .padding(vertical = 42.dp, horizontal = 20.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(HeikaIcons.Search, contentDescription = null, tint = muted, modifier = Modifier.size(26.dp))
                            Text("没有匹配的开源组件", color = onBg, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text("换个关键词或切换分类试试", color = muted, fontSize = 12.sp)
                        }
                    }
                } else {
                    grouped.forEach { (category, list) ->
                        item(key = "group_${category.name}") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 4.dp, vertical = 2.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Text(
                                        text = category.label,
                                        color = gold,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        letterSpacing = 0.4.sp,
                                    )
                                    Text(
                                        text = "${list.size}",
                                        color = muted,
                                        fontSize = 11.sp,
                                    )
                                }
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(HeikaRadii.group))
                                        .background(cardBg)
                                        .border(0.6.dp, hairline, RoundedCornerShape(HeikaRadii.group)),
                                ) {
                                    list.forEachIndexed { idx, entry ->
                                        LicenseEntryRow(
                                            entry = entry,
                                            onBg = onBg,
                                            muted = muted,
                                            raisedBg = raisedBg,
                                            hairline = hairline,
                                            gold = gold,
                                            goldTint = goldTint,
                                            onClick = { activeEntry = entry },
                                        )
                                        if (idx < list.lastIndex) {
                                            HorizontalDivider(
                                                modifier = Modifier.padding(start = 16.dp, end = 16.dp),
                                                thickness = 0.5.dp,
                                                color = hairline,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                item(key = "footer") {
                    Text(
                        text = "点击任意组件可查看用途说明、项目主页与许可全文（含 res/raw 内置协议原文）。",
                        color = muted.copy(alpha = 0.85f),
                        fontSize = 11.sp,
                        lineHeight = 16.sp,
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 8.dp),
                    )
                }
            }
        }
    }

    activeEntry?.let { entry ->
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        var showRawFullText by remember(entry.id) { mutableStateOf(entry.rawLicenseRes != null) }
        val licenseText = remember(entry.id, showRawFullText) {
            when {
                entry.rawLicenseRes != null -> readRawLicense(context, entry.rawLicenseRes)
                showRawFullText && entry.isApache2Fallback -> readRawLicense(context, R.raw.iconpark_license)
                else -> null
            }
        }
        ModalBottomSheet(
            onDismissRequest = { activeEntry = null },
            sheetState = sheetState,
            containerColor = cardBg,
            contentColor = onBg,
            shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
            dragHandle = {
                Box(
                    modifier = Modifier
                        .padding(top = 10.dp, bottom = 6.dp)
                        .size(width = 36.dp, height = 4.dp)
                        .clip(CircleShape)
                        .background(if (dark) Color.White.copy(alpha = 0.2f) else Color.Black.copy(alpha = 0.16f)),
                )
            },
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 20.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(entry.name, color = onBg, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        Text(entry.author, color = muted, fontSize = 12.5.sp)
                    }
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(goldTint)
                            .border(0.6.dp, goldStroke, RoundedCornerShape(999.dp))
                            .padding(horizontal = 10.dp, vertical = 4.dp),
                    ) {
                        Text(entry.license, color = gold, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MetaTag("版本 ${entry.version}", raisedBg, onBg.copy(alpha = 0.85f), hairline)
                    MetaTag(entry.category.label, raisedBg, muted, hairline)
                }

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(raisedBg)
                        .border(0.5.dp, hairline, RoundedCornerShape(14.dp))
                        .padding(13.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text("在黑卡中的用途", color = gold, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                    Text(entry.usage, color = onBg, fontSize = 13.sp, lineHeight = 19.sp)
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(gold)
                            .clickable {
                                runCatching {
                                    context.startActivity(
                                        Intent(Intent.ACTION_VIEW, Uri.parse(entry.url))
                                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                                    )
                                }.onFailure {
                                    HeikaNoticeBus.show("无法打开外部链接")
                                }
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(HeikaIcons.OpenInNew, contentDescription = null, tint = Color(0xFF14120E), modifier = Modifier.size(14.dp))
                            Text("访问主页", color = Color(0xFF14120E), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(raisedBg)
                            .border(0.6.dp, hairline, RoundedCornerShape(12.dp))
                            .clickable {
                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                cm?.setPrimaryClip(ClipData.newPlainText(entry.name, entry.url))
                                HeikaNoticeBus.show("已复制项目链接")
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(HeikaIcons.Copy, contentDescription = null, tint = onBg, modifier = Modifier.size(14.dp))
                            Text("复制链接", color = onBg, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }

                // 协议全文展开区（直接读取 res/raw/*.txt）
                if (entry.rawLicenseRes != null || entry.isApache2Fallback) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (dark) Color(0xFF0E1014) else Color(0xFFF6F5F1))
                            .border(0.6.dp, hairline, RoundedCornerShape(14.dp)),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { showRawFullText = !showRawFullText }
                                .padding(horizontal = 13.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(HeikaIcons.Shield, contentDescription = null, tint = gold, modifier = Modifier.size(14.dp))
                                Text(
                                    text = entry.rawLicenseTitle ?: "Apache License 2.0 许可全文",
                                    color = onBg,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Text(
                                text = if (showRawFullText) "收起" else "展开全文",
                                color = gold,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Medium,
                            )
                        }
                        AnimatedVisibility(
                            visible = showRawFullText && licenseText != null,
                            enter = fadeIn(tween(180)) + expandVertically(tween(220)),
                            exit = fadeOut(tween(150)) + shrinkVertically(tween(180)),
                        ) {
                            Column {
                                HorizontalDivider(thickness = 0.5.dp, color = hairline)
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(max = 260.dp)
                                        .verticalScroll(rememberScrollState())
                                        .padding(13.dp),
                                ) {
                                    Text(
                                        text = licenseText.orEmpty(),
                                        color = muted,
                                        fontSize = 10.5.sp,
                                        lineHeight = 15.sp,
                                        fontFamily = FontFamily.Monospace,
                                    )
                                }
                            }
                        }
                    }
                } else {
                    Text(
                        text = if (entry.license == "SIL OFL 1.1") {
                            "本字体遵循 SIL OFL 1.1 开源协议，仅在用户主动选择后按需下载，不随 APK 打包。点击上方「访问主页」查看官方仓库与完整许可声明。"
                        } else {
                            "本项为设计/交互规范致谢（${entry.license}），点击上方「访问主页」查看完整许可声明。"
                        },
                        color = muted,
                        fontSize = 11.5.sp,
                        lineHeight = 17.sp,
                    )
                }

                Spacer(Modifier.height(4.dp))
            }
        }
    }
}

@Composable
private fun SummaryPill(
    label: String,
    textColor: Color,
    bg: Color,
    border: Color,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(bg)
            .border(0.6.dp, border, RoundedCornerShape(10.dp))
            .padding(vertical = 7.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = label,
            color = textColor,
            fontSize = 11.5.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
        )
    }
}

@Composable
private fun MetaTag(label: String, bg: Color, textColor: Color, border: Color) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .background(bg)
            .border(0.5.dp, border, RoundedCornerShape(8.dp))
            .padding(horizontal = 9.dp, vertical = 4.dp),
    ) {
        Text(label, color = textColor, fontSize = 11.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun LicenseEntryRow(
    entry: OpenSourceEntry,
    onBg: Color,
    muted: Color,
    raisedBg: Color,
    hairline: Color,
    gold: Color,
    goldTint: Color,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Text(
                    text = entry.name,
                    color = onBg,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(if (entry.rawLicenseRes != null) goldTint else raisedBg)
                        .border(0.5.dp, hairline, RoundedCornerShape(6.dp))
                        .padding(horizontal = 6.dp, vertical = 1.5.dp),
                ) {
                    Text(
                        text = entry.license,
                        color = if (entry.rawLicenseRes != null) gold else muted,
                        fontSize = 9.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                    )
                }
            }
            Text(
                text = "${entry.version}  ·  ${entry.author}",
                color = muted,
                fontSize = 11.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = entry.usage,
                color = muted.copy(alpha = 0.88f),
                fontSize = 11.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Icon(
            imageVector = HeikaIcons.ChevronRight,
            contentDescription = null,
            tint = muted.copy(alpha = 0.65f),
            modifier = Modifier.size(16.dp),
        )
    }
}

private fun readRawLicense(context: Context, resId: Int): String = runCatching {
    context.resources.openRawResource(resId).bufferedReader().use { it.readText() }.trim()
}.getOrDefault("许可原文读取失败，请点击上方链接查阅。")
