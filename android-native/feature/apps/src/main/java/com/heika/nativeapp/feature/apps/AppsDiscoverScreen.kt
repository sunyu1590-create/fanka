@file:OptIn(androidx.compose.animation.ExperimentalSharedTransitionApi::class)

package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.exponentialDecay
import androidx.compose.animation.core.spring
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.input.pointer.util.VelocityTracker
import com.heika.nativeapp.ui.HeikaSharedSourceTracker
import com.heika.nativeapp.ui.heikaSharedAppIcon
import com.heika.nativeapp.ui.heikaSharedAppText
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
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
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heika.nativeapp.data.HeikaAppItem
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.LiquidGlassTier
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource

private val ANDROID_PLATFORM_OPTIONS = listOf(
    "web" to "Web",
    "android" to "Android",
    "ios" to "iOS",
    "macos" to "macOS",
    "windows" to "Windows",
    "linux" to "Linux",
)

private val ANDROID_CHANNEL_OPTIONS = listOf(
    "heika_hosted" to HeikaLocale.t("黑卡托管"),
    "web_app" to HeikaLocale.t("Web 应用"),
    "github" to "GitHub",
    "wechat_miniprogram" to HeikaLocale.t("微信小程序"),
    "agent_platform" to HeikaLocale.t("Agent 平台"),
)

private fun buildHighlightedAnnotated(text: String, term: String, highlightColor: Color) = buildAnnotatedString {
    val clean = term.trim()
    if (clean.isEmpty() || text.isEmpty()) {
        append(text)
        return@buildAnnotatedString
    }
    val lower = text.lowercase()
    val needle = clean.lowercase()
    var cursor = 0
    while (cursor < text.length) {
        val idx = lower.indexOf(needle, startIndex = cursor)
        if (idx < 0) {
            append(text.substring(cursor))
            break
        }
        if (idx > cursor) append(text.substring(cursor, idx))
        withStyle(SpanStyle(color = highlightColor, fontWeight = FontWeight.Bold, background = highlightColor.copy(alpha = 0.18f))) {
            append(text.substring(idx, idx + needle.length))
        }
        cursor = idx + needle.length
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AppsDiscoverScreen(
    initialQuery: String = "",
    initialCategory: String = "",
    initialSort: String = "latest",
    initialOpenSource: Boolean = false,
    initialChannel: String = "",
    onOpenHome: () -> Unit,
    onOpenAppDetail: (slug: String) -> Unit,
    onOpenGithubDetail: (owner: String, repo: String) -> Unit = { _, _ -> },
    onOpenAcquisitions: () -> Unit,
    onOpenDeveloper: () -> Unit,
    onOpenPublish: () -> Unit,
    onBackToMain: () -> Unit,
    onOpenMall: () -> Unit,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = true,
    viewModel: AppsDiscoverViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()
    val hazeState = remember { HazeState() }
    val focusManager = LocalFocusManager.current
    val motion = com.heika.nativeapp.ui.LocalHeikaMotion.current
    val discoverListState = androidx.compose.foundation.lazy.rememberLazyListState()

    LaunchedEffect(state.notice) {
        val msg = state.notice ?: return@LaunchedEffect
        com.heika.nativeapp.ui.HeikaNoticeBus.show(msg, com.heika.nativeapp.ui.HeikaNoticeKind.INFO)
        viewModel.clearNotice()
    }

    LaunchedEffect(discoverListState.isScrollInProgress, motion.turboPerformance, motion.smartPrompts) {
        if (discoverListState.isScrollInProgress && !motion.turboPerformance && motion.smartPrompts) {
            var lastFrameMs = androidx.compose.runtime.withFrameMillis { it }
            while (discoverListState.isScrollInProgress) {
                val nowMs = androidx.compose.runtime.withFrameMillis { it }
                com.heika.nativeapp.ui.HeikaSmartAdvisor.reportScrollFrameDuration(
                    frameMs = (nowMs - lastFrameMs).coerceAtLeast(0L),
                    smartEnabled = motion.smartPrompts,
                    turboActive = motion.turboPerformance,
                    dismissed = emptySet(),
                    onEnableTurbo = {
                        com.heika.nativeapp.ui.HeikaNoticeBus.show(HeikaLocale.t("请在「设置 -> 动效与材质」中确认极速性能模式"), com.heika.nativeapp.ui.HeikaNoticeKind.INFO)
                    },
                    onDismissForever = {},
                )
                lastFrameMs = nowMs
            }
        }
    }

    LaunchedEffect(initialQuery, initialCategory, initialSort, initialOpenSource, initialChannel) {
        viewModel.initParams(initialQuery, initialCategory, initialSort, initialOpenSource, initialChannel)
    }

    val activeCategoryName = remember(state.category, state.categories) {
        if (state.category == "all") null else state.categories.firstOrNull { it.slug == state.category }?.name ?: state.category
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .background(p.bg),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            AppsShellHeader(
                hazeState = hazeState,
                showSearchButton = false,
                onPublish = onOpenPublish,
                onOpenCollections = { viewModel.openCollections(null) },
                onBackToMain = onBackToMain,
                onOpenMall = onOpenMall,
            )

            // 固定搜索 + 两级筛选 + 排序 Tab
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(p.bg)
                    .padding(horizontal = 16.dp)
                    .padding(top = 4.dp, bottom = 2.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .height(40.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(p.surface)
                            .border(
                                width = 1.dp,
                                color = if (state.searchFocused) p.gold.copy(alpha = 0.55f) else Color.Transparent,
                                shape = RoundedCornerShape(10.dp),
                            )
                            .padding(horizontal = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(HeikaIcons.Search, contentDescription = null, tint = if (state.searchFocused) p.gold else p.ink3, modifier = Modifier.size(16.dp))
                        BasicTextField(
                            value = state.query,
                            onValueChange = { viewModel.updateQuery(it) },
                            singleLine = true,
                            cursorBrush = SolidColor(p.gold),
                            textStyle = TextStyle(color = p.ink, fontSize = 14.sp, fontFamily = LocalTextStyle.current.fontFamily),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                            keyboardActions = KeyboardActions(
                                onSearch = {
                                    focusManager.clearFocus()
                                    viewModel.submitSearch()
                                },
                            ),
                            decorationBox = { inner ->
                                if (state.query.isEmpty()) Text(HeikaLocale.t("搜索应用、拼音、开发者或关键词"), color = p.ink3, fontSize = 13.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                inner()
                            },
                            modifier = Modifier
                                .weight(1f)
                                .onFocusChanged { viewModel.setSearchFocused(it.isFocused) },
                        )
                        if (state.query.isNotEmpty()) {
                            Icon(
                                imageVector = HeikaIcons.Close,
                                contentDescription = HeikaLocale.t("清空"),
                                tint = p.ink3,
                                modifier = Modifier
                                    .size(15.dp)
                                    .clickable { viewModel.clearQuery() },
                            )
                        }
                    }

                    if (state.searchFocused) {
                        Text(
                            text = HeikaLocale.t("取消"),
                            color = p.ink2,
                            fontSize = 13.sp,
                            modifier = Modifier
                                .clickable {
                                    focusManager.clearFocus()
                                    viewModel.setSearchFocused(false)
                                }
                                .padding(horizontal = 4.dp, vertical = 6.dp),
                        )
                    } else {
                        Box(modifier = Modifier.size(40.dp)) {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(p.surface)
                                    .border(
                                        width = 0.8.dp,
                                        color = if (state.activeFilterCount > 0) p.gold.copy(alpha = 0.5f) else Color.Transparent,
                                        shape = RoundedCornerShape(10.dp),
                                    )
                                    .clickable { viewModel.setFilterSheetOpen(true) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    HeikaIcons.Filter,
                                    contentDescription = HeikaLocale.t("多维筛选"),
                                    tint = if (state.activeFilterCount > 0) p.gold else p.ink,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            if (state.activeFilterCount > 0) {
                                Box(
                                    modifier = Modifier
                                        .align(Alignment.TopEnd)
                                        .offset(x = 4.dp, y = (-4).dp)
                                        .size(17.dp)
                                        .clip(CircleShape)
                                        .background(p.gold),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        text = "${state.activeFilterCount}",
                                        color = Color(0xFF0B0C0F),
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                            }
                        }
                    }
                }

                // 聚焦展开：三态搜索建议面板（零态历史+热搜+分类 / 输入态应用直达+联想词）
                if (state.searchFocused) {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        color = p.surface,
                        border = BorderStroke(0.6.dp, p.line),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            if (state.query.isNotBlank()) {
                                if (state.suggest.directApps.isNotEmpty()) {
                                    Text(HeikaLocale.t("应用直达"), color = p.ink3, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        state.suggest.directApps.forEach { app ->
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .clip(RoundedCornerShape(9.dp))
                                                    .background(p.surface2)
                                                    .clickable {
                                                        focusManager.clearFocus()
                                                        viewModel.setSearchFocused(false)
                                                        onOpenAppDetail(app.slug)
                                                    }
                                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                                            ) {
                                                AppSquircleIcon(app.iconUrl, app.name, size = 32.dp, cornerRadius = 8.dp)
                                                Column(modifier = Modifier.weight(1f)) {
                                                    Text(
                                                        text = buildHighlightedAnnotated(app.name, state.query, p.gold),
                                                        color = p.ink,
                                                        fontSize = 13.sp,
                                                        fontWeight = FontWeight.SemiBold,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    Text(
                                                        text = app.tagline.ifBlank { app.categoryName ?: HeikaLocale.t("直达详情") },
                                                        color = p.ink3,
                                                        fontSize = 11.sp,
                                                        maxLines = 1,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                }
                                                Text(HeikaLocale.t("直达 →"), color = p.gold, fontSize = 11.5.sp)
                                            }
                                        }
                                    }
                                }
                                if (state.suggest.keywords.isNotEmpty()) {
                                    Text(HeikaLocale.t("相关联想"), color = p.ink3, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        state.suggest.keywords.forEach { kw ->
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = p.surface2,
                                                border = BorderStroke(0.5.dp, p.line),
                                                modifier = Modifier.clickable {
                                                    focusManager.clearFocus()
                                                    viewModel.submitSearch(kw)
                                                },
                                            ) {
                                                Text(
                                                    text = buildHighlightedAnnotated(kw, state.query, p.gold),
                                                    color = p.ink,
                                                    fontSize = 12.sp,
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                                Surface(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable {
                                            focusManager.clearFocus()
                                            viewModel.submitSearch()
                                        },
                                    shape = RoundedCornerShape(8.dp),
                                    color = p.gold.copy(alpha = 0.12f),
                                    border = BorderStroke(0.6.dp, p.gold.copy(alpha = 0.35f)),
                                ) {
                                    Text(
                                        text = HeikaLocale.t("搜索「${state.query.trim()}」全部结果 →"),
                                        color = p.gold,
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        textAlign = TextAlign.Center,
                                        modifier = Modifier.padding(vertical = 8.dp),
                                    )
                                }
                            } else {
                                if (state.recentSearches.isNotEmpty()) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(HeikaLocale.t("最近搜索"), color = p.ink3, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                                        Text(
                                            HeikaLocale.t("清空"),
                                            color = p.ink3,
                                            fontSize = 11.5.sp,
                                            modifier = Modifier.clickable { viewModel.clearRecentSearches() },
                                        )
                                    }
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        state.recentSearches.forEach { word ->
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = p.surface2,
                                                border = BorderStroke(0.5.dp, p.line),
                                            ) {
                                                Row(
                                                    modifier = Modifier.padding(start = 10.dp, end = 6.dp, top = 5.dp, bottom = 5.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                                ) {
                                                    Text(
                                                        word,
                                                        color = p.ink,
                                                        fontSize = 12.sp,
                                                        modifier = Modifier.clickable {
                                                            focusManager.clearFocus()
                                                            viewModel.submitSearch(word)
                                                        },
                                                    )
                                                    Icon(
                                                        HeikaIcons.Close,
                                                        contentDescription = HeikaLocale.t("删除"),
                                                        tint = p.ink3,
                                                        modifier = Modifier
                                                            .size(12.dp)
                                                            .clickable { viewModel.removeRecentSearch(word) },
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                                if (state.suggest.hotKeywords.isNotEmpty()) {
                                    Text(HeikaLocale.t("大家都在搜"), color = p.ink3, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        state.suggest.hotKeywords.forEach { kw ->
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = p.surface2,
                                                border = BorderStroke(0.5.dp, p.gold.copy(alpha = 0.25f)),
                                                modifier = Modifier.clickable {
                                                    focusManager.clearFocus()
                                                    viewModel.submitSearch(kw)
                                                },
                                            ) {
                                                Text(
                                                    kw,
                                                    color = p.ink,
                                                    fontSize = 12.sp,
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                                if (state.suggest.hotCategories.isNotEmpty()) {
                                    Text(HeikaLocale.t("热门分类"), color = p.ink3, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        state.suggest.hotCategories.forEach { cat ->
                                            val active = state.category == cat.slug
                                            Surface(
                                                shape = RoundedCornerShape(999.dp),
                                                color = if (active) p.gold.copy(alpha = 0.16f) else p.surface2,
                                                border = BorderStroke(0.5.dp, if (active) p.gold else p.line),
                                                modifier = Modifier.clickable {
                                                    focusManager.clearFocus()
                                                    viewModel.selectCategory(cat.slug)
                                                },
                                            ) {
                                                Text(
                                                    "${cat.name} ${cat.count}",
                                                    color = if (active) p.gold else p.ink,
                                                    fontSize = 12.sp,
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                // 排序 Tab + 计数 + 视图切换（与顶部品牌栏、搜索筛选一起保留固定；底下的分类与快筛芯片随信息流划走）
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(36.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    LazyRow(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        val sorts = buildList {
                            if (state.appliedQuery.isNotBlank()) add("relevance" to HeikaLocale.t("综合相关"))
                            add("latest" to HeikaLocale.t("最新"))
                            add("popular" to HeikaLocale.t("最多获取"))
                            add("rating" to HeikaLocale.t("最高评分"))
                            add("featured" to HeikaLocale.t("精选"))
                        }
                        items(sorts, key = { it.first }) { (key, label) ->
                            val active = state.sort == key
                            Column(
                                modifier = Modifier
                                    .fillMaxHeight()
                                    .clickable { viewModel.selectSort(key) },
                                verticalArrangement = Arrangement.Center,
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Text(label, color = if (active) p.ink else p.ink3, fontSize = 13.sp, fontWeight = if (active) FontWeight.Bold else FontWeight.Normal, maxLines = 1)
                                Spacer(Modifier.height(4.dp))
                                Box(Modifier.width(14.dp).height(2.dp).clip(RoundedCornerShape(1.dp)).background(if (active) p.gold else Color.Transparent))
                            }
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(HeikaLocale.t("共 ${state.total} 款"), color = p.ink3, fontSize = 11.5.sp, maxLines = 1)
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .background(p.surface)
                                .padding(2.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(width = 28.dp, height = 26.dp)
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(if (state.viewMode != "card") p.surface3 else Color.Transparent)
                                    .clickable { viewModel.setViewMode("list") },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = HeikaIcons.List,
                                    contentDescription = HeikaLocale.t("列表视图"),
                                    tint = if (state.viewMode != "card") p.gold else p.ink3,
                                    modifier = Modifier.size(14.dp),
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .size(width = 28.dp, height = 26.dp)
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(if (state.viewMode == "card") p.surface3 else Color.Transparent)
                                    .clickable { viewModel.setViewMode("card") },
                                contentAlignment = Alignment.Center,
                            ) {
                                AppHoneycombViewIcon(
                                    tint = if (state.viewMode == "card") p.gold else p.ink3,
                                    modifier = Modifier.size(15.dp),
                                )
                            }
                        }
                    }
                }
            }

            // 分类与快筛芯片条（列表视图放进 LazyColumn 顶部随信息流划走；蜂窝视图保留在画布上方）
            val quickFilterStrips: @Composable () -> Unit = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                        .padding(top = 4.dp, bottom = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        item {
                            val active = "android" in state.platforms
                            val cnt = state.facets.platform["android"]
                            QuickFilterChip(
                                label = if (cnt != null) HeikaLocale.t("适配 Android $cnt") else HeikaLocale.t("适配 Android"),
                                active = active,
                                onClick = { viewModel.togglePlatform("android") },
                            )
                        }
                        item {
                            QuickFilterChip(
                                label = if (state.facets.openSource > 0) HeikaLocale.t("开源 ${state.facets.openSource}") else HeikaLocale.t("开源"),
                                active = state.openSource,
                                onClick = { viewModel.toggleOpenSource() },
                            )
                        }
                        item {
                            val active = "web_app" in state.channels
                            val cnt = state.facets.channel["web_app"]
                            QuickFilterChip(
                                label = if (cnt != null) HeikaLocale.t("即开即用 $cnt") else HeikaLocale.t("即开即用"),
                                active = active,
                                onClick = { viewModel.toggleChannel("web_app") },
                            )
                        }
                        item {
                            val active = state.pricing == "free"
                            val cnt = state.facets.pricing["free"]
                            QuickFilterChip(
                                label = if (cnt != null) HeikaLocale.t("免费 $cnt") else HeikaLocale.t("免费"),
                                active = active,
                                onClick = { viewModel.toggleFreeOnly() },
                            )
                        }
                        item {
                            QuickFilterChip(
                                label = activeCategoryName?.let { HeikaLocale.t("分类：$it") } ?: HeikaLocale.t("全部分类 ▾"),
                                active = state.category != "all",
                                onClick = { viewModel.setFilterSheetOpen(true) },
                            )
                        }
                        items(state.savedPresets, key = { it.id }) { preset ->
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = p.surface,
                                border = BorderStroke(0.6.dp, p.gold.copy(alpha = 0.35f)),
                            ) {
                                Row(
                                    modifier = Modifier.padding(start = 10.dp, end = 6.dp, top = 5.dp, bottom = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Text(
                                        "★ ${preset.label}",
                                        color = p.gold,
                                        fontSize = 12.sp,
                                        modifier = Modifier.clickable { viewModel.applyPreset(preset) },
                                    )
                                    Icon(
                                        HeikaIcons.Close,
                                        contentDescription = HeikaLocale.t("删除预设"),
                                        tint = p.ink3,
                                        modifier = Modifier
                                            .size(12.dp)
                                            .clickable { viewModel.deletePreset(preset.id) },
                                    )
                                }
                            }
                        }
                        if (state.activeFilterCount > 0) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = p.gold.copy(alpha = 0.1f),
                                    border = BorderStroke(0.6.dp, p.gold.copy(alpha = 0.4f)),
                                    modifier = Modifier.clickable { viewModel.saveCurrentPreset() },
                                ) {
                                    Text(
                                        HeikaLocale.t("+ 存为常用"),
                                        color = p.gold,
                                        fontSize = 12.sp,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                    )
                                }
                            }
                        }
                    }

                    if (state.activeFilterCount > 0) {
                        LazyRow(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (state.category != "all") {
                                item {
                                    ActiveConditionChip(activeCategoryName ?: state.category) { viewModel.selectCategory("all") }
                                }
                            }
                            if (state.pricing != "all") {
                                val prLabel = when (state.pricing) {
                                    "free" -> HeikaLocale.t("免费")
                                    "freemium" -> HeikaLocale.t("免费+增值")
                                    else -> HeikaLocale.t("付费")
                                }
                                item {
                                    ActiveConditionChip(prLabel) { viewModel.selectPricing("all") }
                                }
                            }
                            if (state.openSource) {
                                item { ActiveConditionChip(HeikaLocale.t("仅看开源")) { viewModel.toggleOpenSource() } }
                            }
                            items(state.platforms.toList(), key = { "plat:$it" }) { plat ->
                                val lbl = ANDROID_PLATFORM_OPTIONS.firstOrNull { it.first == plat }?.second ?: plat
                                ActiveConditionChip(lbl) { viewModel.togglePlatform(plat) }
                            }
                            items(state.channels.toList(), key = { "ch:$it" }) { ch ->
                                val lbl = ANDROID_CHANNEL_OPTIONS.firstOrNull { it.first == ch }?.second ?: ch
                                ActiveConditionChip(lbl) { viewModel.toggleChannel(ch) }
                            }
                            item {
                                Text(
                                    HeikaLocale.t("清空筛选"),
                                    color = p.ink3,
                                    fontSize = 11.5.sp,
                                    modifier = Modifier
                                        .clickable { viewModel.clearFiltersOnly() }
                                        .padding(horizontal = 4.dp, vertical = 2.dp),
                                )
                            }
                        }
                    }
                }
            }

            if (state.viewMode == "card" && !state.loading && state.error == null && state.items.isNotEmpty()) {
                quickFilterStrips()
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f)
                    .hazeSource(hazeState),
            ) {
                if (state.viewMode == "card" && !state.loading && state.error == null && state.items.isNotEmpty()) {
                    // 蜂窝流体网格：初始若不足 48 款且还有更多，自动预加载一页让蜂窝更丰满
                    LaunchedEffect(state.items.size, state.hasMore, state.loadingMore) {
                        if (state.items.size < 48 && state.hasMore && !state.loadingMore) {
                            viewModel.loadMore()
                        }
                    }
                    HoneycombAppsView(
                        items = state.items,
                        acquiredSlugs = state.acquiredSlugs,
                        hazeState = hazeState,
                        hasMore = state.hasMore,
                        loadingMore = state.loadingMore,
                        onLoadMore = { viewModel.loadMore() },
                        onOpenAppDetail = onOpenAppDetail,
                        onBookmark = { viewModel.openCollections(it) },
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = animatedVisibilityScope,
                        sharedElementsEnabled = sharedElementsEnabled,
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    // 滑动接近底部自动加载下一页，无需手动点击
                    LaunchedEffect(discoverListState, state.items.size, state.hasMore, state.loadingMore, state.loading) {
                        if (state.loading || !state.hasMore) return@LaunchedEffect
                        snapshotFlow {
                            val info = discoverListState.layoutInfo
                            val lastIdx = info.visibleItemsInfo.lastOrNull()?.index ?: -1
                            lastIdx to info.totalItemsCount
                        }.collect { (lastIdx, totalCount) ->
                            if (totalCount > 0 && lastIdx >= totalCount - 4 && state.hasMore && !state.loadingMore) {
                                viewModel.loadMore()
                            }
                        }
                    }
                    LazyColumn(
                        state = discoverListState,
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(
                            top = 0.dp,
                            bottom = rememberAppsBottomContentPadding(),
                        ),
                        verticalArrangement = Arrangement.spacedBy(0.dp),
                    ) {
                        item(key = "discover-quick-filters") {
                            quickFilterStrips()
                        }
                        when {
                            state.loading -> items(6) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 16.dp)
                                        .height(64.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Box(Modifier.size(44.dp).clip(RoundedCornerShape(10.dp)).background(p.surface))
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Box(Modifier.fillMaxWidth(0.42f).height(12.dp).clip(RoundedCornerShape(4.dp)).background(p.surface))
                                        Box(Modifier.fillMaxWidth(0.68f).height(10.dp).clip(RoundedCornerShape(4.dp)).background(p.surface))
                                    }
                                }
                            }

                            state.error != null -> item {
                                AppsEmptyBlock(state.error ?: HeikaLocale.t("加载失败"), HeikaLocale.t("点击重试"), actionLabel = HeikaLocale.t("重试")) { viewModel.load() }
                            }

                            state.items.isEmpty() -> item {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 24.dp, vertical = 48.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Text(
                                        text = if (state.appliedQuery.isNotBlank()) "未找到与「${state.appliedQuery}」匹配的应用" else "当前筛选条件下暂无应用",
                                        color = p.ink,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        textAlign = TextAlign.Center,
                                    )
                                    state.didYouMean?.let { suggestion ->
                                        Surface(
                                            shape = RoundedCornerShape(999.dp),
                                            color = p.gold.copy(alpha = 0.12f),
                                            border = BorderStroke(0.6.dp, p.gold.copy(alpha = 0.4f)),
                                            modifier = Modifier.clickable { viewModel.submitSearch(suggestion) },
                                        ) {
                                            Text(
                                                HeikaLocale.t("你是不是想搜：$suggestion ？"),
                                                color = p.gold,
                                                fontSize = 12.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp),
                                            )
                                        }
                                    }
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        if (state.activeFilterCount > 0 && state.unfilteredQueryTotal > 0) {
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = p.gold,
                                                modifier = Modifier.clickable { viewModel.clearFiltersOnly() },
                                            ) {
                                                Text(
                                                    HeikaLocale.t("移除筛选，查看 ${state.unfilteredQueryTotal} 款"),
                                                    color = p.primaryInk,
                                                    fontSize = 12.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                                )
                                            }
                                        } else {
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = p.surface,
                                                border = BorderStroke(0.5.dp, p.gold.copy(alpha = 0.35f)),
                                                modifier = Modifier.clickable { viewModel.resetFilters() },
                                            ) {
                                                Text(HeikaLocale.t("重置筛选"), color = p.gold, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp))
                                            }
                                        }
                                        Surface(
                                            shape = RoundedCornerShape(8.dp),
                                            color = p.surface,
                                            border = BorderStroke(0.5.dp, p.line),
                                            modifier = Modifier.clickable { onOpenPublish() },
                                        ) {
                                            Text(HeikaLocale.t("去发布 / 求收录"), color = p.ink2, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp))
                                        }
                                    }
                                }
                            }

                            else -> {
                                items(state.items, key = { it.id }) { app ->
                                    Column(Modifier.padding(horizontal = 16.dp)) {
                                        DiscoverListRow(
                                            app = app,
                                            highlightQuery = state.appliedQuery,
                                            acquired = app.slug in state.acquiredSlugs,
                                            comparing = state.compareItems.any { it.id == app.id },
                                            compareModeActive = state.compareItems.isNotEmpty(),
                                            onClick = {
                                                HeikaSharedSourceTracker.selectApp(app.slug, "discover-list")
                                                onOpenAppDetail(app.slug)
                                            },
                                            onBookmark = { viewModel.openCollections(app) },
                                            onCompare = { viewModel.toggleCompare(app) },
                                            sharedTransitionScope = sharedTransitionScope,
                                            animatedVisibilityScope = animatedVisibilityScope,
                                            sharedElementsEnabled = sharedElementsEnabled,
                                        )
                                    }
                                }
                                if (state.loadingMore) {
                                    item(key = "discover_loading_more") {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(vertical = 16.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(HeikaLocale.t("正在加载更多应用…"), color = p.ink3, fontSize = 12.sp)
                                        }
                                    }
                                } else if (!state.hasMore && state.items.size >= 24) {
                                    item(key = "discover_end") {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(vertical = 14.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text(HeikaLocale.t("已展示全部 ${state.items.size} 款应用"), color = p.ink3, fontSize = 11.5.sp)
                                        }
                                    }
                                }
                            }
                        }

                        // GitHub 实时探索（紧凑衔接，无大段空白，原生液态玻璃卡片）
                        if (state.appliedQuery.isNotBlank()) {
                            item(key = "discover_github_live") {
                                val ctx = androidx.compose.ui.platform.LocalContext.current
                                GithubLiveDiscoverSection(
                                    state = state,
                                    hazeState = hazeState,
                                    p = p,
                                    onOpenAppDetail = onOpenAppDetail,
                                    onOpenGithubDetail = onOpenGithubDetail,
                                    onOpenDeveloper = onOpenDeveloper,
                                    onRefresh = { viewModel.refreshGithubLive() },
                                    onStartGithubBind = {
                                        viewModel.startGithubBind { url ->
                                            runCatching {
                                                ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)))
                                            }
                                        }
                                    },
                                )
                            }
                        }
                    }
                }

                // 可拖拽液态玻璃多选 / 对比栏（选中 ≥ 1 款时出现，支持自由拖动防遮挡）
                if (state.compareItems.isNotEmpty()) {
                    var dragOffsetX by remember { mutableFloatStateOf(0f) }
                    var dragOffsetY by remember { mutableFloatStateOf(0f) }
                    HeikaLiquidGlassBox(
                        hazeState = hazeState,
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .navigationBarsPadding()
                            .offset { IntOffset(dragOffsetX.roundToInt(), dragOffsetY.roundToInt()) }
                            .pointerInput(Unit) {
                                detectDragGestures { change, dragAmount ->
                                    change.consume()
                                    dragOffsetX = (dragOffsetX + dragAmount.x).coerceIn(-220f, 220f)
                                    dragOffsetY = (dragOffsetY + dragAmount.y).coerceIn(-1200f, 180f)
                                }
                            }
                            .padding(horizontal = 16.dp, vertical = 78.dp)
                            .fillMaxWidth(),
                        tier = LiquidGlassTier.Navigation,
                        shape = RoundedCornerShape(20.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = "⋮⋮",
                                color = p.ink3,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(end = 2.dp),
                            )
                            Text(
                                text = HeikaLocale.t("已选 ${state.compareItems.size}/3 款"),
                                color = p.ink,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.weight(1f),
                                maxLines = 1,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = HeikaLocale.t("清空"),
                                    color = p.ink2,
                                    fontSize = 12.sp,
                                    modifier = Modifier.clickable {
                                        dragOffsetX = 0f
                                        dragOffsetY = 0f
                                        viewModel.clearCompare()
                                    },
                                )
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = p.gold,
                                    modifier = Modifier.clickable(enabled = state.compareItems.size >= 2) {
                                        viewModel.setCompareOpen(true)
                                    },
                                ) {
                                    Text(
                                        text = if (state.compareItems.size >= 2) "开始对比" else "再选 1 款",
                                        color = Color(0xFF0B0C0F),
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                    )
                                }
                            }
                        }
                    }
                }

                // 全维分面筛选弹窗（与 Web 100% 对齐，含实时分面计数）
                if (state.filterSheetOpen) {
                    AppsGlassModal(onDismissRequest = { viewModel.setFilterSheetOpen(false) }, hazeState = hazeState) {
                        Column(
                            modifier = Modifier
                                .padding(18.dp)
                                .verticalScroll(rememberScrollState()),
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(HeikaLocale.t("多维筛选"), color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                Text(HeikaLocale.t("重置"), color = p.gold, fontSize = 12.sp, modifier = Modifier.clickable { viewModel.clearFiltersOnly() })
                            }

                            if (state.categories.isNotEmpty()) {
                                Text(HeikaLocale.t("分类"), color = p.ink2, fontSize = 12.sp)
                                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    AppFilterPill(HeikaLocale.t("全部"), state.category == "all") { viewModel.selectCategory("all") }
                                    state.categories.forEach { cat ->
                                        val cnt = state.facets.category[cat.slug] ?: 0
                                        val active = state.category == cat.slug
                                        Box(modifier = Modifier.alpha(if (!active && cnt == 0) 0.42f else 1f)) {
                                            AppFilterPill("${cat.name} $cnt", active) { viewModel.selectCategory(cat.slug) }
                                        }
                                    }
                                }
                            }

                            Text(HeikaLocale.t("定价与开源"), color = p.ink2, fontSize = 12.sp)
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                listOf("all" to HeikaLocale.t("全部"), "free" to HeikaLocale.t("免费"), "freemium" to HeikaLocale.t("免费+增值"), "paid" to HeikaLocale.t("付费")).forEach { (k, label) ->
                                    val cnt = if (k == "all") null else (state.facets.pricing[k] ?: 0)
                                    val active = state.pricing == k
                                    Box(modifier = Modifier.alpha(if (!active && cnt == 0) 0.42f else 1f)) {
                                        AppFilterPill(if (cnt != null) "$label $cnt" else label, active) { viewModel.selectPricing(k) }
                                    }
                                }
                                val osCnt = state.facets.openSource
                                Box(modifier = Modifier.alpha(if (!state.openSource && osCnt == 0) 0.42f else 1f)) {
                                    AppFilterPill(HeikaLocale.t("仅看开源 $osCnt"), state.openSource) { viewModel.toggleOpenSource() }
                                }
                            }

                            Text(HeikaLocale.t("支持平台"), color = p.ink2, fontSize = 12.sp)
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                ANDROID_PLATFORM_OPTIONS.forEach { (k, label) ->
                                    val cnt = state.facets.platform[k] ?: 0
                                    val active = k in state.platforms
                                    Box(modifier = Modifier.alpha(if (!active && cnt == 0) 0.42f else 1f)) {
                                        AppFilterPill("$label $cnt", active) { viewModel.togglePlatform(k) }
                                    }
                                }
                            }

                            Text(HeikaLocale.t("分发渠道"), color = p.ink2, fontSize = 12.sp)
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                ANDROID_CHANNEL_OPTIONS.forEach { (k, label) ->
                                    val cnt = state.facets.channel[k] ?: 0
                                    val active = k in state.channels
                                    Box(modifier = Modifier.alpha(if (!active && cnt == 0) 0.42f else 1f)) {
                                        AppFilterPill("$label $cnt", active) { viewModel.toggleChannel(k) }
                                    }
                                }
                            }

                            Surface(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { viewModel.setFilterSheetOpen(false) },
                                shape = RoundedCornerShape(10.dp),
                                color = p.gold,
                            ) {
                                Box(modifier = Modifier.padding(vertical = 11.dp), contentAlignment = Alignment.Center) {
                                    Text(HeikaLocale.t("查看 ${state.total} 款应用"), color = Color(0xFF0B0C0F), fontSize = 13.5.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }

                // 应用对比弹窗
                if (state.compareOpen && state.compareItems.size >= 2) {
                    AppsGlassModal(onDismissRequest = { viewModel.setCompareOpen(false) }, hazeState = hazeState) {
                        Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(HeikaLocale.t("应用多维对比"), color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                                Icon(
                                    imageVector = HeikaIcons.Close,
                                    contentDescription = HeikaLocale.t("关闭"),
                                    tint = p.ink2,
                                    modifier = Modifier
                                        .size(18.dp)
                                        .clickable { viewModel.setCompareOpen(false) },
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                                state.compareItems.forEach { item ->
                                    Column(
                                        modifier = Modifier.weight(1f),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        AppSquircleIcon(item.iconUrl, item.name, size = 44.dp)
                                        Text(item.name, color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                }
                            }
                            HorizontalDivider(color = p.line, thickness = 0.5.dp)
                            CompareMetricRow(HeikaLocale.t("评分"), state.compareItems.map { if (it.ratingCount > 0) "★ ${String.format("%.1f", it.rating)}" else "★ 5.0" })
                            CompareMetricRow(HeikaLocale.t("获取数"), state.compareItems.map { "${it.acquisitions}" })
                            CompareMetricRow(HeikaLocale.t("定价"), state.compareItems.map { if (it.priceCoins > 0) "${it.priceCoins} 币" else "免费" })
                            CompareMetricRow(HeikaLocale.t("开源"), state.compareItems.map { if (it.openSource) "开源" else "闭源" })
                            CompareMetricRow(HeikaLocale.t("分类"), state.compareItems.map { it.category?.name ?: HeikaLocale.t("工具") })
                        }
                    }
                }

                if (state.collectionsOpen) {
                    AppsCollectionsDialog(
                        hazeState = hazeState,
                        collections = state.collections,
                        targetApp = state.bookmarkTargetApp,
                        busy = state.collectionsBusy,
                        onDismiss = { viewModel.closeCollections() },
                        onCreate = { viewModel.createCollection(it) },
                        onToggleApp = { cid, slug -> viewModel.toggleCollectionApp(cid, slug) },
                        onDelete = { viewModel.deleteCollection(it) },
                        onOpenDiscover = { viewModel.closeCollections() },
                    )
                }
            }
        }
    }
}

@Composable
private fun QuickFilterChip(
    label: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    val p = rememberAppsPalette()
    Surface(
        shape = RoundedCornerShape(999.dp),
        color = if (active) p.gold.copy(alpha = 0.16f) else p.surface,
        border = BorderStroke(0.6.dp, if (active) p.gold.copy(alpha = 0.6f) else p.line),
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        Text(
            text = label,
            color = if (active) p.gold else p.ink2,
            fontSize = 12.sp,
            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
        )
    }
}

@Composable
private fun ActiveConditionChip(
    label: String,
    onRemove: () -> Unit,
) {
    val p = rememberAppsPalette()
    Surface(
        shape = RoundedCornerShape(999.dp),
        color = p.gold.copy(alpha = 0.14f),
        border = BorderStroke(0.6.dp, p.gold.copy(alpha = 0.45f)),
        modifier = Modifier.clickable(onClick = onRemove),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(label, color = p.gold, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
            Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("移除"), tint = p.gold, modifier = Modifier.size(11.dp))
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun DiscoverListRow(
    app: HeikaAppItem,
    highlightQuery: String,
    acquired: Boolean,
    comparing: Boolean,
    compareModeActive: Boolean,
    onClick: () -> Unit,
    onBookmark: () -> Unit,
    onCompare: () -> Unit,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = true,
) {
    val p = rememberAppsPalette()
    val haptics = LocalHapticFeedback.current
    val motion = com.heika.nativeapp.ui.LocalHeikaMotion.current
    val snippet = app.matchMeta?.snippet?.takeIf { highlightQuery.isNotBlank() && app.matchMeta?.field != "name" }
    val rawPlatforms = remember(app.channels) {
        app.channels.flatMap { ch ->
            when {
                ch.platforms.isNotEmpty() -> ch.platforms.map { it.lowercase() }
                ch.type == "web_app" || ch.type == "wechat_miniprogram" -> listOf("web")
                else -> emptyList()
            }
        }.distinct()
    }
    val shortPlat: (String) -> String = { k ->
        when (k) {
            "windows" -> "Win"
            "macos" -> "Mac"
            "linux" -> "Lin"
            "android" -> "And"
            "ios" -> "iOS"
            "web" -> "Web"
            else -> k.take(3)
        }
    }
    val licText = remember(app.license, app.openSource) {
        val clean = app.license?.trim().orEmpty()
        when {
            clean.isNotEmpty() -> clean.take(12)
            app.openSource -> HeikaLocale.t("开源")
            else -> null
        }
    }
    val statText = remember(app.ratingCount, app.rating, app.acquisitions, app.category) {
        val parts = buildList {
            if (app.ratingCount > 0) add("★ ${String.format("%.1f", app.rating)}")
            if (app.acquisitions > 0) {
                add(if (app.acquisitions >= 1000) "${String.format("%.1f", app.acquisitions / 1000.0)}k 获取" else "${app.acquisitions} 获取")
            }
        }
        if (parts.isNotEmpty()) parts.joinToString(" · ") else app.category?.name ?: HeikaLocale.t("独立软件")
    }
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(if (comparing) p.gold.copy(alpha = 0.08f) else Color.Transparent)
                .combinedClickable(
                    onClick = { if (compareModeActive) onCompare() else onClick() },
                    onLongClick = {
                        if (motion.haptics) com.heika.nativeapp.ui.performHeikaHaptic(haptics, true)
                        onCompare()
                    },
                )
                .padding(vertical = 9.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(11.dp),
        ) {
            Box {
                Box(
                    modifier = Modifier.heikaSharedAppIcon(
                        sharedTransitionScope = sharedTransitionScope,
                        animatedVisibilityScope = animatedVisibilityScope,
                        slug = app.slug,
                        isDetail = false,
                        enabled = sharedElementsEnabled,
                        sourceCornerRadius = 11.dp,
                        targetCornerRadius = 22.dp,
                        sourceTag = "discover-list",
                    ),
                ) {
                    AppSquircleIcon(app.iconUrl, app.name, size = 44.dp, cornerRadius = 11.dp)
                }
                if (comparing) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .offset(x = 3.dp, y = (-3).dp)
                            .size(16.dp)
                            .clip(CircleShape)
                            .background(p.gold),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(HeikaIcons.Check, contentDescription = HeikaLocale.t("已选对比"), tint = p.primaryInk, modifier = Modifier.size(10.dp))
                    }
                }
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.5.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        text = buildHighlightedAnnotated(app.name, highlightQuery, p.gold),
                        color = p.ink,
                        fontSize = 14.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        style = TextStyle(fontFamily = LocalTextStyle.current.fontFamily, platformStyle = PlatformTextStyle(includeFontPadding = false)),
                        modifier = Modifier
                            .weight(1f, fill = false)
                            .heikaSharedAppText(
                                sharedTransitionScope = sharedTransitionScope,
                                animatedVisibilityScope = animatedVisibilityScope,
                                slug = app.slug,
                                part = "name",
                                isDetail = false,
                                enabled = sharedElementsEnabled,
                                sourceTag = "discover-list",
                            ),
                    )
                    if (app.featured || app.developer?.verified == true) {
                        AppCertifiedSealBadge(
                            tint = if (app.featured) p.gold else Color(0xFFA8ADB8),
                            modifier = Modifier.size(13.5.dp),
                        )
                    }
                }
                val subText = snippet ?: app.tagline.ifBlank { app.category?.name.orEmpty() }
                if (subText.isNotBlank()) {
                    Text(
                        text = if (snippet != null) {
                            buildHighlightedAnnotated(snippet, app.matchMeta?.highlightTerm ?: highlightQuery, p.gold)
                        } else {
                            androidx.compose.ui.text.AnnotatedString(subText)
                        },
                        color = p.ink2,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        style = TextStyle(fontFamily = LocalTextStyle.current.fontFamily, platformStyle = PlatformTextStyle(includeFontPadding = false)),
                        modifier = if (snippet == null) {
                            Modifier.heikaSharedAppText(
                                sharedTransitionScope = sharedTransitionScope,
                                animatedVisibilityScope = animatedVisibilityScope,
                                slug = app.slug,
                                part = "tagline",
                                isDetail = false,
                                enabled = sharedElementsEnabled,
                                sourceTag = "discover-list",
                            )
                        } else {
                            Modifier
                        },
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.5.dp),
                ) {
                    if (licText != null) {
                        Box(
                            modifier = Modifier
                                .height(17.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .background(p.ink.copy(alpha = 0.06f))
                                .border(0.5.dp, p.ink.copy(alpha = 0.12f), RoundedCornerShape(4.dp))
                                .padding(horizontal = 4.5.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = licText,
                                color = p.ink2,
                                fontSize = 9.5.sp,
                                maxLines = 1,
                                style = TextStyle(fontFamily = LocalTextStyle.current.fontFamily, platformStyle = PlatformTextStyle(includeFontPadding = false)),
                            )
                        }
                    }
                    rawPlatforms.take(3).forEach { pk ->
                        Box(
                            modifier = Modifier
                                .height(17.dp)
                                .clip(RoundedCornerShape(3.5.dp))
                                .background(p.ink.copy(alpha = 0.045f))
                                .padding(horizontal = 4.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = shortPlat(pk),
                                color = p.ink3,
                                fontSize = 9.sp,
                                maxLines = 1,
                                style = TextStyle(fontFamily = LocalTextStyle.current.fontFamily, platformStyle = PlatformTextStyle(includeFontPadding = false)),
                            )
                        }
                    }
                    if (rawPlatforms.size > 3) {
                        Text("+${rawPlatforms.size - 3}", color = p.ink3, fontSize = 9.sp)
                    }
                    Text(
                        text = statText,
                        color = p.ink3,
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        style = TextStyle(fontFamily = LocalTextStyle.current.fontFamily, platformStyle = PlatformTextStyle(includeFontPadding = false)),
                    )
                }
            }
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .clip(CircleShape)
                    .background(p.surface)
                    .border(0.5.dp, p.line, CircleShape)
                    .clickable(onClick = onBookmark),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = HeikaIcons.SaveOutline,
                    contentDescription = HeikaLocale.t("加入装机清单"),
                    tint = p.ink2,
                    modifier = Modifier.size(13.5.dp),
                )
            }
            Box(
                modifier = Modifier
                    .height(28.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(if (acquired) p.surface3 else p.gold)
                    .clickable(onClick = onClick)
                    .padding(horizontal = 12.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = if (acquired) HeikaLocale.t("打开") else if (app.priceCoins > 0) "${app.priceCoins} 币" else "获取",
                    color = if (acquired) p.gold else p.primaryInk,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    style = TextStyle(fontFamily = LocalTextStyle.current.fontFamily, platformStyle = PlatformTextStyle(includeFontPadding = false)),
                )
            }
        }
        HorizontalDivider(color = p.line, thickness = 0.5.dp)
    }
}

/**
 * 方向 A：Apple Watch 蜂窝流体网格 + 底部液态玻璃中心焦点信息栏。
 * 同心螺旋六边形排布 + 2D 自由拖拽/双指缩放 + 径向鱼眼放大 + 焦点切换触觉震动。
 */
private fun buildHexSpiralCoords(count: Int): List<Pair<Int, Int>> {
    if (count <= 0) return emptyList()
    val result = ArrayList<Pair<Int, Int>>(count)
    result.add(0 to 0)
    val dirs = arrayOf(
        1 to 0,
        0 to 1,
        -1 to 1,
        -1 to 0,
        0 to -1,
        1 to -1,
    )
    var ring = 1
    while (result.size < count) {
        var q = ring
        var r = -ring
        for (side in 0 until 6) {
            val (dq, dr) = dirs[(side + 1) % 6]
            for (step in 0 until ring) {
                if (result.size >= count) break
                result.add(q to r)
                q += dq
                r += dr
            }
        }
        ring++
    }
    return result
}

/**
 * 基于 blakesanie/React-Bubble-UI 三区同心圆角矩形距离场 + 边缘向心压缩算法：
 * Center（满尺寸呼吸间距）→ Fringe（线性平滑缩放）→ Outer（向心回折收拢），正圆气泡绝不互相压盖。
 */
private data class BubbleTransform(
    val x: Float,
    val y: Float,
    val scale: Float,
    val alpha: Float,
)

private fun solveReactBubbleTransform(
    rawX: Float,
    rawY: Float,
    centerX: Float,
    centerY: Float,
    xRadius: Float,
    yRadius: Float,
    cornerRadius: Float,
    fringeWidth: Float,
    minScale: Float = 0.42f,
): BubbleTransform {
    val dx = rawX - centerX
    val dy = rawY - centerY
    val ax = abs(dx)
    val ay = abs(dy)
    val innerX = (xRadius - cornerRadius).coerceAtLeast(0f)
    val innerY = (yRadius - cornerRadius).coerceAtLeast(0f)

    // 有符号距离场：<=0 在中心满尺寸区，(0, fringeWidth) 在过渡缩放带，>=fringeWidth 在外缘收拢区
    val distToEdge = if (ax > innerX && ay > innerY) {
        hypot(ax - innerX, ay - innerY) - cornerRadius
    } else {
        max(ax - xRadius, ay - yRadius)
    }

    val t = (distToEdge / fringeWidth).coerceIn(0f, 1f)
    val smooth = t * t * (3f - 2f * t)
    val scale = 1f - (1f - minScale) * smooth
    val alpha = (1f - 0.52f * smooth).coerceIn(0.45f, 1f)

    // 边缘向心压缩回折（Boundary Compaction），让外圈缩小气泡向中心收拢呈现球面弧度
    val radialDist = hypot(dx, dy)
    val pull = if (radialDist > 1f && scale < 0.999f) {
        val compact = (1f - scale) * 0.30f * min(radialDist, fringeWidth * 1.35f)
        compact / radialDist
    } else {
        0f
    }

    return BubbleTransform(
        x = rawX - dx * pull,
        y = rawY - dy * pull,
        scale = scale,
        alpha = alpha,
    )
}

private fun iosRubberBand(over: Float, dimension: Float): Float {
    if (over == 0f || dimension <= 0f) return 0f
    val a = abs(over)
    val c = 0.55f
    val damped = (1f - 1f / (a * c / dimension + 1f)) * dimension
    return if (over > 0f) damped else -damped
}

private fun applyIosBound(raw: Float, minVal: Float, maxVal: Float, dimension: Float): Float = when {
    raw < minVal -> minVal + iosRubberBand(raw - minVal, dimension)
    raw > maxVal -> maxVal + iosRubberBand(raw - maxVal, dimension)
    else -> raw
}

@Composable
private fun HoneycombAppsView(
    items: List<HeikaAppItem>,
    acquiredSlugs: Set<String>,
    hazeState: HazeState,
    hasMore: Boolean,
    loadingMore: Boolean,
    onLoadMore: () -> Unit,
    onOpenAppDetail: (slug: String) -> Unit,
    onBookmark: (HeikaAppItem) -> Unit,
    sharedTransitionScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
    sharedElementsEnabled: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val p = rememberAppsPalette()
    val density = LocalDensity.current
    val haptics = LocalHapticFeedback.current
    val motion = com.heika.nativeapp.ui.LocalHeikaMotion.current
    val scope = rememberCoroutineScope()

    val coords = remember(items.size) { buildHexSpiralCoords(items.size) }
    // 正圆气泡 62.dp + 14.dp 呼吸安全间距 = 76.dp 轴距，任何位置都不互相压盖
    val baseIconDp = 62.dp
    val baseIconPx = with(density) { baseIconDp.toPx() }
    val hexSpacingPx = with(density) { 76.dp.toPx() }
    val sqrt3 = remember { sqrt(3f) }

    val panX = remember { Animatable(0f) }
    val panY = remember { Animatable(0f) }
    val zoom = remember { Animatable(1f) }
    val minZoom = 0.72f
    val maxZoom = 1.38f
    var lastFocusedId by remember { mutableStateOf<String?>(null) }

    val worldPositions = remember(coords, hexSpacingPx) {
        coords.map { (q, r) ->
            val wx = hexSpacingPx * (q + r * 0.5f)
            val wy = hexSpacingPx * (r * sqrt3 * 0.5f)
            wx to wy
        }
    }
    val maxWorldRadius = remember(worldPositions) {
        (worldPositions.maxOfOrNull { (wx, wy) -> hypot(wx, wy) } ?: hexSpacingPx) + hexSpacingPx * 0.6f
    }

    val z = zoom.value
    val focusedIndex = remember(items, worldPositions, panX.value, panY.value, z) {
        if (items.isEmpty()) -1
        else {
            var bestIdx = 0
            var bestDist = Float.MAX_VALUE
            val safeZ = z.coerceAtLeast(0.4f)
            val cx = -panX.value / safeZ
            val cy = -panY.value / safeZ
            for (i in worldPositions.indices) {
                val (wx, wy) = worldPositions[i]
                val d = hypot(wx - cx, wy - cy)
                if (d < bestDist) {
                    bestDist = d
                    bestIdx = i
                }
            }
            bestIdx
        }
    }
    val focusedApp = items.getOrNull(focusedIndex)

    LaunchedEffect(focusedApp?.id) {
        val fid = focusedApp?.id
        if (fid != null && lastFocusedId != null && fid != lastFocusedId && motion.haptics) {
            com.heika.nativeapp.ui.performHeikaHaptic(haptics, false)
        }
        lastFocusedId = fid
    }

    // 拖拽接近外圈边缘时自动加载更多应用
    LaunchedEffect(panX.value, panY.value, z, hasMore, loadingMore, maxWorldRadius) {
        if (!hasMore || loadingMore) return@LaunchedEffect
        val panDist = hypot(panX.value, panY.value) / z.coerceAtLeast(0.4f)
        if (panDist > maxWorldRadius * 0.52f) {
            onLoadMore()
        }
    }

    BoxWithConstraints(
        modifier = modifier
            .clipToBounds()
            .pointerInput(maxWorldRadius) {
                val tracker = VelocityTracker()
                val rubberDim = max(size.width, size.height).toFloat().coerceAtLeast(320f) * 0.36f
                awaitEachGesture {
                    val firstDown = awaitFirstDown(requireUnconsumed = false)
                    tracker.resetTracking()
                    scope.launch {
                        panX.stop()
                        panY.stop()
                        zoom.stop()
                    }
                    var didMultiTouch = false
                    var movedEnough = false
                    var rawPanX = panX.value
                    var rawPanY = panY.value
                    var rawZoom = zoom.value
                    val cx = size.width / 2f
                    val cy = (size.height - with(density) { 156.dp.toPx() }).coerceAtLeast(size.height * 0.5f) / 2f
                    val touchSlop = viewConfiguration.touchSlop

                    while (true) {
                        val event = awaitPointerEvent()
                        val pressed = event.changes.filter { it.pressed }
                        if (pressed.isEmpty()) break

                        val zoomChange = event.calculateZoom()
                        val panChange = event.calculatePan()
                        val centroid = event.calculateCentroid(useCurrent = true)
                        val isMulti = pressed.size >= 2

                        if (!movedEnough) {
                            val dist = hypot(panChange.x, panChange.y)
                            if (isMulti || dist > touchSlop * 0.45f || abs(zoomChange - 1f) > 0.01f) {
                                movedEnough = true
                            }
                        }

                        if (movedEnough) {
                            if (isMulti) {
                                didMultiTouch = true
                                val prevZoom = zoom.value
                                rawZoom = (rawZoom * zoomChange).coerceIn(0.45f, 1.9f)
                                val dampedZoom = applyIosBound(rawZoom, minZoom, maxZoom, 0.35f)
                                val scaleRatio = if (prevZoom > 0.01f) dampedZoom / prevZoom else 1f
                                // 以双指中心为锚点缩放 + 跟手平移
                                val anchorDx = centroid.x - cx
                                val anchorDy = centroid.y - cy
                                rawPanX = (rawPanX - anchorDx) * scaleRatio + anchorDx + panChange.x
                                rawPanY = (rawPanY - anchorDy) * scaleRatio + anchorDy + panChange.y
                                val limit = maxWorldRadius * dampedZoom
                                val dampedX = applyIosBound(rawPanX, -limit, limit, rubberDim)
                                val dampedY = applyIosBound(rawPanY, -limit, limit, rubberDim)
                                scope.launch {
                                    zoom.snapTo(dampedZoom)
                                    panX.snapTo(dampedX)
                                    panY.snapTo(dampedY)
                                }
                            } else if (!didMultiTouch) {
                                val ch = pressed.first()
                                tracker.addPosition(ch.uptimeMillis, ch.position)
                                rawPanX += panChange.x
                                rawPanY += panChange.y
                                val limit = maxWorldRadius * zoom.value
                                val dampedX = applyIosBound(rawPanX, -limit, limit, rubberDim)
                                val dampedY = applyIosBound(rawPanY, -limit, limit, rubberDim)
                                scope.launch {
                                    panX.snapTo(dampedX)
                                    panY.snapTo(dampedY)
                                }
                            }
                            event.changes.forEach { if (it.positionChanged()) it.consume() }
                        }
                    }

                    if (movedEnough) {
                        val targetZoom = zoom.value.coerceIn(minZoom, maxZoom)
                        val limit = maxWorldRadius * targetZoom
                        val bounceSpring = spring<Float>(
                            dampingRatio = 0.80f,
                            stiffness = Spring.StiffnessMediumLow,
                        )
                        if (abs(zoom.value - targetZoom) > 0.002f) {
                            scope.launch { zoom.animateTo(targetZoom, bounceSpring) }
                        }
                        if (didMultiTouch) {
                            val clampedX = panX.value.coerceIn(-limit, limit)
                            val clampedY = panY.value.coerceIn(-limit, limit)
                            if (abs(panX.value - clampedX) > 1f) {
                                scope.launch { panX.animateTo(clampedX, bounceSpring) }
                            }
                            if (abs(panY.value - clampedY) > 1f) {
                                scope.launch { panY.animateTo(clampedY, bounceSpring) }
                            }
                        } else {
                            val vel = tracker.calculateVelocity()
                            val decay = exponentialDecay<Float>(frictionMultiplier = 1.65f)
                            scope.launch {
                                val outOfBoundX = panX.value < -limit || panX.value > limit
                                if (outOfBoundX) {
                                    panX.animateTo(panX.value.coerceIn(-limit, limit), bounceSpring)
                                } else {
                                    panX.updateBounds(lowerBound = -limit, upperBound = limit)
                                    panX.animateDecay(vel.x, decay)
                                    panX.updateBounds(lowerBound = null, upperBound = null)
                                }
                            }
                            scope.launch {
                                val outOfBoundY = panY.value < -limit || panY.value > limit
                                if (outOfBoundY) {
                                    panY.animateTo(panY.value.coerceIn(-limit, limit), bounceSpring)
                                } else {
                                    panY.updateBounds(lowerBound = -limit, upperBound = limit)
                                    panY.animateDecay(vel.y, decay)
                                    panY.updateBounds(lowerBound = null, upperBound = null)
                                }
                            }
                        }
                    }
                    firstDown.uptimeMillis
                }
            },
    ) {
        val viewportW = constraints.maxWidth.toFloat()
        val viewportH = constraints.maxHeight.toFloat()
        val bottomReservedPx = with(density) { 156.dp.toPx() }
        val activeH = (viewportH - bottomReservedPx).coerceAtLeast(viewportH * 0.5f)
        val centerX = viewportW / 2f
        val centerY = activeH / 2f + with(density) { 8.dp.toPx() }

        // React-Bubble-UI 三区半径参数
        val xRadius = viewportW * 0.27f
        val yRadius = activeH * 0.24f
        val cornerRadius = min(xRadius, yRadius) * 0.72f
        val fringeWidth = with(density) { 112.dp.toPx() }
        val curZoom = zoom.value

        items.forEachIndexed { idx, app ->
            val (wx, wy) = worldPositions[idx]
            val rawX = centerX + wx * curZoom + panX.value
            val rawY = centerY + wy * curZoom + panY.value
            // 快速剔除视口外节点
            if (rawX < -baseIconPx * 1.6f || rawX > viewportW + baseIconPx * 1.6f || rawY < -baseIconPx * 1.6f || rawY > viewportH + baseIconPx) {
                return@forEachIndexed
            }
            val tf = solveReactBubbleTransform(
                rawX = rawX,
                rawY = rawY,
                centerX = centerX,
                centerY = centerY,
                xRadius = xRadius,
                yRadius = yRadius,
                cornerRadius = cornerRadius,
                fringeWidth = fringeWidth,
            )
            val isFocused = idx == focusedIndex
            val visualScale = (tf.scale * curZoom).coerceIn(0.32f, 1.48f)

            Box(
                modifier = Modifier
                    .offset {
                        IntOffset(
                            (tf.x - baseIconPx / 2f).roundToInt(),
                            (tf.y - baseIconPx / 2f).roundToInt(),
                        )
                    }
                    .size(baseIconDp)
                    .graphicsLayer {
                        scaleX = visualScale
                        scaleY = visualScale
                        alpha = tf.alpha
                    }
                    .clip(CircleShape)
                    .background(p.surface2)
                    .border(
                        width = if (isFocused) 1.5.dp else 0.75.dp,
                        color = if (isFocused) p.gold.copy(alpha = 0.85f) else Color.White.copy(alpha = 0.14f),
                        shape = CircleShape,
                    )
                    .clickable {
                        if (isFocused) {
                            HeikaSharedSourceTracker.selectApp(app.slug, "discover-honeycomb")
                            onOpenAppDetail(app.slug)
                        } else {
                            scope.launch {
                                launch { panX.animateTo(-wx * curZoom, spring(stiffness = Spring.StiffnessMediumLow, dampingRatio = 0.82f)) }
                                launch { panY.animateTo(-wy * curZoom, spring(stiffness = Spring.StiffnessMediumLow, dampingRatio = 0.82f)) }
                            }
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                AppSquircleIcon(app.iconUrl, app.name, size = baseIconDp, cornerRadius = baseIconDp / 2f)
            }
        }

        // 顶部柔和渐隐羽化遮罩，气泡滑入筛选栏下方时自然淡出
        Box(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .height(26.dp)
                .background(
                    Brush.verticalGradient(
                        listOf(p.bg.copy(alpha = 0.92f), Color.Transparent),
                    ),
                ),
        )
        // 底部柔和渐隐羽化遮罩，减少底部焦点信息栏后方的视觉噪点
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .height(150.dp)
                .background(
                    Brush.verticalGradient(
                        listOf(Color.Transparent, p.bg.copy(alpha = 0.82f), p.bg),
                    ),
                ),
        )

        // 右上角轻量控制：加载中 / 一键回中（同时重置缩放与位移）
        Row(
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(top = 8.dp, end = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (loadingMore) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = p.surface.copy(alpha = 0.90f),
                    border = BorderStroke(0.5.dp, p.line),
                ) {
                    Text(
                        HeikaLocale.t("加载中…"),
                        color = p.ink3,
                        fontSize = 10.5.sp,
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                    )
                }
            }
            if (hypot(panX.value, panY.value) > 24f || abs(curZoom - 1f) > 0.04f) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = p.surface.copy(alpha = 0.92f),
                    border = BorderStroke(0.5.dp, p.gold.copy(alpha = 0.4f)),
                    modifier = Modifier.clickable {
                        val sp = spring<Float>(dampingRatio = 0.82f, stiffness = Spring.StiffnessMediumLow)
                        scope.launch {
                            launch { panX.animateTo(0f, sp) }
                            launch { panY.animateTo(0f, sp) }
                            launch { zoom.animateTo(1f, sp) }
                        }
                    },
                ) {
                    Text(
                        HeikaLocale.t("回中"),
                        color = p.gold,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
        }

        // 底部高可读性液态玻璃中心焦点信息栏（深色磨砂底隔绝透字，接入连贯共享元素转场）
        if (focusedApp != null) {
            val isAcquired = focusedApp.slug in acquiredSlugs
            val licText = focusedApp.license?.trim()?.takeIf { it.isNotEmpty() }?.take(12)
                ?: if (focusedApp.openSource) "开源" else null
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(horizontal = 16.dp)
                    .padding(bottom = rememberAppsBottomContentPadding(extra = 76.dp))
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(p.surface.copy(alpha = 0.88f))
                    .clickable {
                        HeikaSharedSourceTracker.selectApp(focusedApp.slug, "discover-honeycomb")
                        onOpenAppDetail(focusedApp.slug)
                    },
                tier = LiquidGlassTier.Navigation,
                shape = RoundedCornerShape(20.dp),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(
                        modifier = Modifier.heikaSharedAppIcon(
                            sharedTransitionScope = sharedTransitionScope,
                            animatedVisibilityScope = animatedVisibilityScope,
                            slug = focusedApp.slug,
                            isDetail = false,
                            enabled = sharedElementsEnabled,
                            sourceCornerRadius = 10.dp,
                            targetCornerRadius = 22.dp,
                            sourceTag = "discover-honeycomb",
                        ),
                    ) {
                        AppSquircleIcon(focusedApp.iconUrl, focusedApp.name, size = 40.dp, cornerRadius = 10.dp)
                    }
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = focusedApp.name,
                                color = p.ink,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier
                                    .weight(1f, fill = false)
                                    .heikaSharedAppText(
                                        sharedTransitionScope = sharedTransitionScope,
                                        animatedVisibilityScope = animatedVisibilityScope,
                                        slug = focusedApp.slug,
                                        part = "name",
                                        isDetail = false,
                                        enabled = sharedElementsEnabled,
                                        sourceTag = "discover-honeycomb",
                                    ),
                            )
                            if (focusedApp.featured || focusedApp.developer?.verified == true) {
                                AppCertifiedSealBadge(
                                    tint = if (focusedApp.featured) p.gold else Color(0xFFA8ADB8),
                                    modifier = Modifier.size(13.dp),
                                )
                            }
                            if (licText != null) {
                                Box(
                                    modifier = Modifier
                                        .height(16.dp)
                                        .clip(RoundedCornerShape(4.dp))
                                        .background(p.ink.copy(alpha = 0.08f))
                                        .padding(horizontal = 4.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(licText, color = p.ink2, fontSize = 9.sp, maxLines = 1)
                                }
                            }
                        }
                        Text(
                            text = focusedApp.tagline.ifBlank { focusedApp.category?.name ?: HeikaLocale.t("点击查看应用详情") },
                            color = p.ink2,
                            fontSize = 11.5.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.heikaSharedAppText(
                                sharedTransitionScope = sharedTransitionScope,
                                animatedVisibilityScope = animatedVisibilityScope,
                                slug = focusedApp.slug,
                                part = "tagline",
                                isDetail = false,
                                enabled = sharedElementsEnabled,
                                sourceTag = "discover-honeycomb",
                            ),
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(28.dp)
                            .clip(CircleShape)
                            .background(p.surface2)
                            .border(0.5.dp, p.line, CircleShape)
                            .clickable { onBookmark(focusedApp) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(HeikaIcons.SaveOutline, contentDescription = HeikaLocale.t("收藏"), tint = p.ink2, modifier = Modifier.size(13.dp))
                    }
                    Box(
                        modifier = Modifier
                            .height(28.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (isAcquired) p.surface3 else p.gold)
                            .clickable {
                                HeikaSharedSourceTracker.selectApp(focusedApp.slug, "discover-honeycomb")
                                onOpenAppDetail(focusedApp.slug)
                            }
                            .padding(horizontal = 12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = if (isAcquired) HeikaLocale.t("打开") else if (focusedApp.priceCoins > 0) "${focusedApp.priceCoins} 币" else "获取",
                            color = if (isAcquired) p.gold else p.primaryInk,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun CompareMetricRow(label: String, values: List<String>) {
    val p = rememberAppsPalette()
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = p.ink3, fontSize = 12.sp, modifier = Modifier.width(54.dp))
        values.forEach { v ->
            Text(v, color = p.ink, fontSize = 12.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
