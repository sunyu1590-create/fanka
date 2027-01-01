package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.AppStoryDetail
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.HeikaAppItem
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AppsStoryState(
    val loading: Boolean = true,
    val story: AppStoryDetail? = null,
    val acquiredSlugs: Set<String> = emptySet(),
    val error: String? = null,
)

@HiltViewModel
class AppsStoryViewModel @Inject constructor(
    private val repo: AppsRepository,
    private val local: AppsLocalState,
) : ViewModel() {
    private val _state = MutableStateFlow(AppsStoryState())
    val state: StateFlow<AppsStoryState> = _state.asStateFlow()

    fun load(storyKey: String, category: String) {
        _state.update { it.copy(loading = true, error = null, acquiredSlugs = local.acquiredSlugs()) }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repo.storyDetail(storyKey, category) }
                .onSuccess { detail ->
                    _state.update { it.copy(loading = false, story = detail, error = null) }
                }
                .onFailure { err ->
                    _state.update { it.copy(loading = false, error = err.message ?: HeikaLocale.t("专题加载失败")) }
                }
        }
    }

    fun trackAcquire(storyKey: String, app: HeikaAppItem) {
        local.markAcquired(app.slug)
        _state.update { it.copy(acquiredSlugs = local.acquiredSlugs()) }
        viewModelScope.launch(HeikaCoroutineGuard) { repo.trackStoryEvent(storyKey, "acquire") }
    }
}

internal fun parseHexColorOrFallback(hex: String, fallback: Color = Color(0xFFD4AF37)): Color {
    return runCatching {
        Color(android.graphics.Color.parseColor(hex.trim()))
    }.getOrDefault(fallback)
}

@Composable
fun AppsStoryScreen(
    storyKey: String,
    category: String = "",
    onBack: () -> Unit,
    onOpenAppDetail: (String) -> Unit,
    viewModel: AppsStoryViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()

    LaunchedEffect(storyKey, category) {
        viewModel.load(storyKey, category)
    }

    val story = state.story
    val accent = remember(story?.accent) {
        parseHexColorOrFallback(story?.accent ?: "#D4AF37", p.gold)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(p.bg)
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp)
                .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(p.surface2)
                    .border(0.6.dp, p.lineStrong, CircleShape)
                    .clickable(onClick = onBack),
                contentAlignment = Alignment.Center,
            ) {
                Icon(HeikaIcons.Back, contentDescription = HeikaLocale.t("返回应用中心"), tint = p.ink, modifier = Modifier.size(18.dp))
            }
            Text(
                text = story?.kicker ?: HeikaLocale.t("精选专题"),
                color = p.ink,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
        }

        when {
            state.loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                AppsHomeSkeleton(p)
            }
            state.error != null || story == null -> Box(Modifier.fillMaxSize().padding(20.dp), contentAlignment = Alignment.Center) {
                AppsEmptyBlock(state.error ?: HeikaLocale.t("未找到该专题"), HeikaLocale.t("点击重试重新加载"), actionLabel = HeikaLocale.t("重试")) {
                    viewModel.load(storyKey, category)
                }
            }
            else -> LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item(key = "story-hero") {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(22.dp))
                            .background(Color(0xFF14161A))
                            .border(0.8.dp, Color.White.copy(alpha = 0.09f), RoundedCornerShape(22.dp)),
                    ) {
                        if (!story.coverUrl.isNullOrBlank()) {
                            AsyncImage(
                                model = story.coverUrl,
                                imageLoader = LocalHeikaImageLoader.current,
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.matchParentSize().alpha(0.32f),
                            )
                            Box(
                                modifier = Modifier
                                    .matchParentSize()
                                    .background(
                                        Brush.verticalGradient(
                                            listOf(
                                                Color(0x88101216),
                                                Color(0xCC101216),
                                                Color(0xF50E1014),
                                            ),
                                        ),
                                    ),
                            )
                        }
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(20.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = story.kicker,
                                color = Color(0xFFF4F4F5).copy(alpha = 0.62f),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                letterSpacing = 0.8.sp,
                            )
                            Text(
                                story.title,
                                color = Color(0xFFF8F8F9),
                                fontSize = 22.sp,
                                lineHeight = 28.sp,
                                fontWeight = FontWeight.Bold,
                            )
                            if (story.subtitle.isNotBlank()) {
                                Text(
                                    story.subtitle,
                                    color = Color(0xFFF4F4F5).copy(alpha = 0.68f),
                                    fontSize = 13.sp,
                                    lineHeight = 19.sp,
                                )
                            }
                            Text(
                                HeikaLocale.t("共收录 ${story.items.size} 款应用"),
                                color = Color(0xFFF4F4F5).copy(alpha = 0.48f),
                                fontSize = 11.5.sp,
                            )
                        }
                    }
                }

                item(key = "story-list-container") {
                    Surface(
                        shape = RoundedCornerShape(18.dp),
                        color = p.surface,
                        border = BorderStroke(0.6.dp, p.line),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(Modifier.fillMaxWidth()) {
                            story.items.forEachIndexed { idx, app ->
                                if (idx > 0) HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                val acquired = app.slug in state.acquiredSlugs
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable { onOpenAppDetail(app.slug) }
                                        .padding(horizontal = 14.dp, vertical = 13.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(11.dp),
                                ) {
                                    Text(
                                        text = String.format("%02d", idx + 1),
                                        color = if (idx < 3) p.ink else p.ink3,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.width(20.dp),
                                    )
                                    AppSquircleIcon(app.iconUrl, app.name, size = 48.dp, cornerRadius = 12.dp)
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                            Text(
                                                app.name,
                                                color = p.ink,
                                                fontSize = 14.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                            if (app.openSource) AppTier3Badge(HeikaLocale.t("开源"))
                                        }
                                        Text(
                                            app.tagline.ifBlank { app.category?.name ?: HeikaLocale.t("黑卡精选应用") },
                                            color = p.ink2,
                                            fontSize = 12.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        val meta = buildString {
                                            append(app.category?.name ?: app.developer?.name ?: HeikaLocale.t("独立应用"))
                                            if (app.ratingCount > 0) append(" · ★ ${String.format("%.1f", app.rating)}")
                                            append(if (app.acquisitions > 0) " · ${app.acquisitions} 获取" else " · 新作")
                                        }
                                        Text(meta, color = p.ink3, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                    Box(
                                        modifier = Modifier
                                            .height(30.dp)
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(if (acquired) p.surface3 else Color.White.copy(alpha = 0.12f))
                                            .border(0.6.dp, Color.White.copy(alpha = if (acquired) 0.08f else 0.18f), RoundedCornerShape(999.dp))
                                            .clickable {
                                                viewModel.trackAcquire(storyKey, app)
                                                onOpenAppDetail(app.slug)
                                            }
                                            .padding(horizontal = 13.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = if (acquired) HeikaLocale.t("打开") else if (app.priceCoins > 0) "${app.priceCoins} 币" else "获取",
                                            color = if (acquired) p.ink2 else Color(0xFFF4F4F5),
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
                item { Spacer(Modifier.height(18.dp)) }
            }
        }
    }
}
