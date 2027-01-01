@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)

package com.heika.nativeapp.feature.notifications

import com.heika.nativeapp.data.HeikaLocale
import android.Manifest
import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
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
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.HeikaNotification
import com.heika.nativeapp.data.HeikaRepository
import com.heika.nativeapp.data.toWebUrl
import com.heika.nativeapp.ui.HeikaAvatar
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidSwitch
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaShareBus
import com.heika.nativeapp.ui.HeikaSharePayload
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.LocalHeikaMotion
import dagger.hilt.android.lifecycle.HiltViewModel
import java.net.HttpURLConnection
import java.net.URL
import java.text.NumberFormat
import java.util.Locale
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

data class MilestonePosterRequest(
    val mode: String,
    val milestoneId: String? = null,
    val postId: String? = null,
    val metric: String? = null,
    val threshold: Int? = null,
    val fallbackTitle: String = "",
    val fallbackBody: String? = null,
    val fallbackPostTitle: String? = null,
    val fallbackCoverUrl: String? = null,
    val fallbackCreatorName: String = "黑卡创作者",
    val fallbackDate: String = "",
) {
    companion object {
        private val UUID_RE = Regex("(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

        fun fromNotification(item: HeikaNotification): MilestonePosterRequest {
            val rawMode = item.posterMode?.trim()?.lowercase()
                ?: item.posterParams["mode"]?.trim()?.lowercase()
            val inferredMode = when (rawMode) {
                "post", "post_milestone" -> "post_milestone"
                "fan", "fan_milestone" -> "fan_milestone"
                else -> if (item.type == "post_milestone") "post_milestone" else "fan_milestone"
            }
            val params = item.posterParams
            val rawMilestoneId = params["milestoneId"] ?: params["milestone_id"]
            val safeMilestoneId = rawMilestoneId?.trim()?.takeIf { UUID_RE.matches(it) }
            return MilestonePosterRequest(
                mode = inferredMode,
                milestoneId = safeMilestoneId,
                postId = params["postId"] ?: params["post_id"] ?: item.postId,
                metric = params["metric"],
                threshold = (params["threshold"] ?: params["value"])?.toIntOrNull(),
                fallbackTitle = item.title,
                fallbackBody = item.body,
                fallbackPostTitle = item.postTitle,
                fallbackCoverUrl = item.imageUrl,
                fallbackCreatorName = item.actorName.ifBlank { "黑卡创作者" },
                fallbackDate = (params["achievedAt"] ?: item.createdAt).take(10).replace('-', '.'),
            )
        }
    }
}

data class MilestonePosterData(
    val mode: String,
    val badgeLabel: String,
    val title: String,
    val subtitle: String,
    val metricLabel: String,
    val metricValue: String,
    val avgMultiplierLabel: String?,
    val maskedLabel: String,
    val nickname: String,
    val avatarUrl: String?,
    val postTitle: String?,
    val postCoverUrl: String?,
    val achievedDate: String,
    val serialLabel: String,
    val shareUrl: String,
)

private fun JSONObject.optClean(vararg keys: String): String? {
    for (key in keys) {
        if (!has(key) || isNull(key)) continue
        val v = optString(key).trim()
        if (v.isNotEmpty() && !v.equals("null", ignoreCase = true)) return v
    }
    return null
}

private fun formatPosterCount(raw: Long?): String {
    if (raw == null || raw <= 0L) return "已达成"
    return NumberFormat.getIntegerInstance(Locale.US).format(raw)
}

private fun buildPosterData(json: JSONObject, req: MilestonePosterRequest): MilestonePosterData {
    val resolvedMode = json.optClean("mode")?.lowercase() ?: req.mode.lowercase()
    val isPost = resolvedMode == "post_milestone" || resolvedMode == "post"
    val creatorObj = json.optJSONObject("author") ?: json.optJSONObject("creator") ?: json.optJSONObject("profile")
    val postObj = json.optJSONObject("post")
    val numericVal = sequenceOf("liveCount", "valueAtTrigger", "displayCount", "value", "count", "threshold", "metricValue")
        .mapNotNull { key ->
            if (!json.has(key) || json.isNull(key)) null
            else json.optLong(key, -1L).takeIf { it > 0L }
                ?: json.optString(key).replace(",", "").toLongOrNull()?.takeIf { it > 0L }
        }
        .firstOrNull()
        ?: req.threshold?.toLong()

    val badgeLabel = json.optClean("badgeLabel", "badge_label", "badge")
        ?: if (isPost) "作品里程碑战报" else "粉丝里程碑纪念"
    val metricKey = json.optClean("metric") ?: req.metric
    val metricLabel = json.optClean("metricLabel", "metric_label")
        ?: when (metricKey) {
            "followers" -> HeikaLocale.t("粉丝关注")
            "like", "likes" -> HeikaLocale.t("作品点赞")
            "save", "bookmarks", "saves" -> HeikaLocale.t("作品收藏")
            "views" -> HeikaLocale.t("累计阅读")
            "comments" -> HeikaLocale.t("累计评论")
            else -> if (isPost) "作品热度" else "粉丝关注"
        }
    val metricValue = json.optClean("displayValue", "display_value", "formattedValue")
        ?: formatPosterCount(numericVal)
    val avgMultiplierLabel = if (isPost && json.has("avgMultiplier") && !json.isNull("avgMultiplier")) {
        val mult = json.optDouble("avgMultiplier", Double.NaN)
        if (mult.isFinite() && mult >= 1.2) "超个人均线 ${String.format(Locale.US, "%.1f", mult)}×" else null
    } else null
    val postTitle = postObj?.optClean("title") ?: json.optClean("postTitle", "post_title") ?: req.fallbackPostTitle
    val postCover = (postObj?.optClean("coverUrl", "cover", "cover_url", "image_url", "image")
        ?: json.optClean("coverUrl", "cover_url", "imageUrl", "image_url")
        ?: req.fallbackCoverUrl)?.toWebUrl()
    val nickname = creatorObj?.optClean("nickname", "name")
        ?: json.optClean("nickname", "creatorName", "creator_name")
        ?: req.fallbackCreatorName
    val avatar = (creatorObj?.optClean("avatarUrl", "avatar_url", "avatar")
        ?: json.optClean("avatarUrl", "avatar_url"))?.toWebUrl()
    val achievedDate = (json.optClean("achievedAt", "achieved_at", "date", "createdAt")
        ?: req.fallbackDate)
        .take(10)
        .replace('-', '.')
        .ifBlank { "HEIKA ARCHIVE" }
    val title = json.optClean("title")
        ?: req.fallbackTitle.ifBlank { if (isPost) "作品达成新里程碑" else "粉丝突破新阶段" }
    val subtitle = json.optClean("subtitle", "description", "body")
        ?: req.fallbackBody
        ?: if (isPost) "每一份真诚创作，都被认真看见与收藏。" else "感谢每一位关注、停留与共鸣的读者。"
    val serial = json.optClean("serial", "edition", "rankLabel")
        ?: if (isPost) "POST REPORT" else "FAN MILESTONE"
    val shareUrl = json.optClean("shareUrl", "share_url", "url")
        ?: if (isPost && !req.postId.isNullOrBlank()) "https://heika.cloud/?post=${req.postId}"
        else "https://heika.cloud/creator"
    val maskedLabel = json.optClean("maskedLabel", "badgePhrase")
        ?: if (isPost) "精选成就已解锁" else "里程碑徽章已点亮"

    return MilestonePosterData(
        mode = if (isPost) "post_milestone" else "fan_milestone",
        badgeLabel = badgeLabel,
        title = title,
        subtitle = subtitle,
        metricLabel = metricLabel,
        metricValue = metricValue,
        avgMultiplierLabel = avgMultiplierLabel,
        maskedLabel = maskedLabel,
        nickname = nickname,
        avatarUrl = avatar,
        postTitle = postTitle,
        postCoverUrl = postCover,
        achievedDate = achievedDate,
        serialLabel = serial,
        shareUrl = shareUrl,
    )
}

@HiltViewModel
class MilestonePosterViewModel @Inject constructor(
    private val repository: HeikaRepository,
) : ViewModel() {
    data class UiState(
        val loading: Boolean = false,
        val data: MilestonePosterData? = null,
        val error: String? = null,
    )

    private val mutableState = MutableStateFlow(UiState())
    val state = mutableState.asStateFlow()

    fun load(request: MilestonePosterRequest) {
        val fallback = buildPosterData(JSONObject(), request)
        mutableState.value = UiState(loading = true, data = fallback, error = null)
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching {
                repository.fetchMilestonePoster(
                    mode = request.mode,
                    milestoneId = request.milestoneId,
                    postId = request.postId,
                    metric = request.metric,
                    threshold = request.threshold,
                )
            }
                .onSuccess { json ->
                    mutableState.value = UiState(loading = false, data = buildPosterData(json, request), error = null)
                }
                .onFailure { err ->
                    mutableState.value = UiState(
                        loading = false,
                        data = fallback,
                        error = err.message?.substringAfter("：")?.takeIf(String::isNotBlank) ?: HeikaLocale.t("海报详情同步失败，已使用本地摘要预览"),
                    )
                }
        }
    }
}

private val POSTER_BG = Color(0xFF0B0C10)
private val POSTER_PANEL = Color(0xFF13151B)
private val POSTER_GOLD = Color(0xFFD8BB70)
private val POSTER_GOLD_SOFT = Color(0xFFEBD79E)
private val POSTER_TEXT = Color(0xFFF5F6F8)
private val POSTER_MUTED = Color(0xFF949AA8)
private val POSTER_LINE = Color(0x2AD8BB70)

@Composable
fun CreatorMilestonePosterSheet(
    request: MilestonePosterRequest,
    onDismiss: () -> Unit,
    viewModel: MilestonePosterViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val state by viewModel.state.collectAsStateWithLifecycle()
    val motion = LocalHeikaMotion.current
    val reduceMotion = motion.turboPerformance || motion.mode == "reduce"

    var hideNumbers by remember(request) { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }

    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val enterScale = remember(request) { Animatable(if (reduceMotion) 1f else 0.93f) }
    val enterAlpha = remember(request) { Animatable(if (reduceMotion) 1f else 0f) }
    val enterOffset = remember(request) { Animatable(if (reduceMotion) 0f else 36f) }
    val sheenProgress = remember(request) { Animatable(if (reduceMotion) 2f else -0.6f) }

    LaunchedEffect(request) {
        viewModel.load(request)
        if (!reduceMotion) {
            launch { enterScale.animateTo(1f, tween(340, easing = FastOutSlowInEasing)) }
            launch { enterAlpha.animateTo(1f, tween(280, easing = FastOutSlowInEasing)) }
            launch { enterOffset.animateTo(0f, tween(340, easing = FastOutSlowInEasing)) }
            launch { sheenProgress.animateTo(1.8f, tween(950, delayMillis = 220, easing = FastOutSlowInEasing)) }
        }
    }

    val posterData = state.data ?: remember(request) { buildPosterData(JSONObject(), request) }

    fun executeSave() {
        if (saving) return
        saving = true
        scope.launch {
            val saved = saveMilestonePosterToGallery(context, posterData, hideNumbers)
            saving = false
            if (saved) {
                HeikaNoticeBus.show(HeikaLocale.t("已保存至相册（Pictures/HEIKA）"), HeikaNoticeKind.SUCCESS)
            } else {
                HeikaNoticeBus.show(HeikaLocale.t("保存相册失败，请稍后重试"), HeikaNoticeKind.ERROR)
            }
        }
    }

    val legacyPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) executeSave()
        else HeikaNoticeBus.show(HeikaLocale.t("需要存储权限才能保存海报到相册"), HeikaNoticeKind.WARNING)
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = Color(0xFF101116),
        scrimColor = Color.Black.copy(alpha = 0.72f),
        dragHandle = {
            Box(
                modifier = Modifier
                    .padding(top = 10.dp, bottom = 6.dp)
                    .size(width = 36.dp, height = 4.dp)
                    .clip(CircleShape)
                    .background(Color.White.copy(alpha = 0.18f)),
            )
        },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 6.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // Header
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        if (posterData.mode == "post_milestone") HeikaLocale.t("作品战报海报") else "里程碑纪念海报",
                        color = POSTER_TEXT,
                        fontSize = 16.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        HeikaLocale.t("Swiss 黑金典藏版 · 1080×1440 高清导出"),
                        color = POSTER_MUTED,
                        fontSize = 11.sp,
                    )
                }
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(CircleShape)
                        .background(Color.White.copy(alpha = 0.08f))
                        .clickable(onClick = onDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭"), tint = POSTER_MUTED, modifier = Modifier.size(16.dp))
                }
            }

            // Preview card with entrance animation + subtle diagonal sheen
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .graphicsLayer {
                        scaleX = enterScale.value
                        scaleY = enterScale.value
                        alpha = enterAlpha.value
                        translationY = enterOffset.value
                    }
                    .aspectRatio(0.75f)
                    .clip(RoundedCornerShape(16.dp))
                    .background(POSTER_BG)
                    .border(1.dp, POSTER_GOLD.copy(alpha = 0.36f), RoundedCornerShape(16.dp)),
            ) {
                MilestonePosterPreview(
                    data = posterData,
                    hideNumbers = hideNumbers,
                    loading = state.loading,
                )
                    Canvas(modifier = Modifier.fillMaxSize()) {
                        val p = sheenProgress.value
                        if (p in -0.5f..1.75f) {
                            val bandW = size.width * 0.34f
                            val cx = size.width * p
                            drawRect(
                                brush = Brush.linearGradient(
                                    colors = listOf(
                                        Color.Transparent,
                                        POSTER_GOLD_SOFT.copy(alpha = 0.14f),
                                        Color.White.copy(alpha = 0.10f),
                                        Color.Transparent,
                                    ),
                                    start = Offset(cx - bandW, 0f),
                                    end = Offset(cx + bandW, size.height),
                                ),
                            )
                        }
                    }
            }

            if (!state.error.isNullOrBlank()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color.White.copy(alpha = 0.06f))
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        state.error.orEmpty(),
                        color = POSTER_MUTED,
                        fontSize = 11.sp,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        HeikaLocale.t("重试"),
                        color = POSTER_GOLD,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .clickable { viewModel.load(request) }
                            .padding(start = 10.dp),
                    )
                }
            }

            // Privacy toggle (Enhancement #2)
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = Color(0xFF171920),
                border = BorderStroke(0.6.dp, Color.White.copy(alpha = 0.08f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { hideNumbers = !hideNumbers }
                        .padding(horizontal = 14.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Icon(HeikaIcons.Shield, contentDescription = null, tint = POSTER_GOLD, modifier = Modifier.size(18.dp))
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            HeikaLocale.t("隐藏具体数字 / 仅展示徽章"),
                            color = POSTER_TEXT,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        Text(
                            if (hideNumbers) HeikaLocale.t("已开启：海报与导出图片仅展示成就徽章") else HeikaLocale.t("开启后可保护账号隐私，隐藏具体粉丝或曝光数值"),
                            color = POSTER_MUTED,
                            fontSize = 10.5.sp,
                        )
                    }
                    HeikaLiquidSwitch(
                        checked = hideNumbers,
                        onCheckedChange = { hideNumbers = it },
                    )
                }
            }

            // Actions: Save to Gallery + Share in-app
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = Color.White,
                    modifier = Modifier
                        .weight(1f)
                        .height(46.dp)
                        .clickable(enabled = !saving) {
                            val needsLegacy = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q &&
                                ContextCompat.checkSelfPermission(context, Manifest.permission.WRITE_EXTERNAL_STORAGE) != android.content.pm.PackageManager.PERMISSION_GRANTED
                            if (needsLegacy) legacyPermissionLauncher.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                            else executeSave()
                        },
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        if (saving) {
                            CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = Color(0xFF0A0B0E))
                            Spacer(Modifier.width(7.dp))
                            Text(HeikaLocale.t("导出中…"), color = Color(0xFF0A0B0E), fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                        } else {
                            Icon(HeikaIcons.Download, contentDescription = null, tint = Color(0xFF0A0B0E), modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(HeikaLocale.t("保存相册"), color = Color(0xFF0A0B0E), fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = POSTER_GOLD,
                    modifier = Modifier
                        .weight(1f)
                        .height(46.dp)
                        .clickable {
                            HeikaShareBus.open(
                                HeikaSharePayload(
                                    sheetTitle = if (posterData.mode == "post_milestone") "分享作品战报" else "分享里程碑纪念",
                                    title = posterData.title,
                                    subtitle = if (hideNumbers) "${posterData.badgeLabel} · ${posterData.nickname}"
                                    else "${posterData.metricLabel} ${posterData.metricValue} · ${posterData.nickname}",
                                    badge = posterData.badgeLabel,
                                    thumbUrl = posterData.postCoverUrl ?: posterData.avatarUrl,
                                    shareUrl = posterData.shareUrl,
                                    shareText = if (hideNumbers) "${posterData.title} · 已解锁「${posterData.badgeLabel}」"
                                    else "${posterData.title}（${posterData.metricLabel} ${posterData.metricValue}）",
                                    resourceType = if (posterData.mode == "post_milestone" && !request.postId.isNullOrBlank()) "post" else "profile",
                                    resourceId = request.postId?.takeIf { posterData.mode == "post_milestone" }
                                        ?: request.milestoneId
                                        ?: "milestone",
                                ),
                            )
                            onDismiss()
                        },
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(HeikaIcons.Share, contentDescription = null, tint = Color(0xFF14110A), modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(HeikaLocale.t("站内分享"), color = Color(0xFF14110A), fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
private fun MilestonePosterPreview(
    data: MilestonePosterData,
    hideNumbers: Boolean,
    loading: Boolean,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(14.dp)
            .border(0.8.dp, POSTER_LINE, RoundedCornerShape(10.dp))
            .background(POSTER_PANEL, RoundedCornerShape(10.dp))
            .padding(18.dp),
    ) {
        Column(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            // Top bar
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(modifier = Modifier.size(8.dp).clip(CircleShape).background(POSTER_GOLD))
                    Text(HeikaLocale.t("HEIKA · 黑卡"), color = POSTER_TEXT, fontSize = 11.5.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.6.sp)
                }
                Box(
                    modifier = Modifier
                        .border(0.7.dp, POSTER_GOLD.copy(alpha = 0.5f), RoundedCornerShape(4.dp))
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                ) {
                    Text(data.serialLabel, color = POSTER_GOLD, fontSize = 9.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.8.sp)
                }
            }

            // Center hero block
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (data.mode == "post_milestone" && !data.postCoverUrl.isNullOrBlank()) {
                    AsyncImage(
                        model = data.postCoverUrl,
                        contentDescription = data.postTitle ?: data.title,
                        imageLoader = LocalHeikaImageLoader.current,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .fillMaxWidth(0.68f)
                            .height(104.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .border(0.7.dp, POSTER_GOLD.copy(alpha = 0.35f), RoundedCornerShape(10.dp)),
                    )
                } else {
                    Box(
                        modifier = Modifier.size(68.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Canvas(modifier = Modifier.fillMaxSize()) {
                            drawCircle(color = POSTER_GOLD.copy(alpha = 0.14f))
                            drawCircle(color = POSTER_GOLD.copy(alpha = 0.72f), style = Stroke(width = 1.5.dp.toPx()))
                            drawCircle(
                                color = POSTER_GOLD.copy(alpha = 0.35f),
                                radius = size.minDimension * 0.37f,
                                style = Stroke(width = 0.8.dp.toPx()),
                            )
                        }
                        Icon(
                            if (data.mode == "post_milestone") HeikaIcons.StarFilled else HeikaIcons.Medal,
                            contentDescription = null,
                            tint = POSTER_GOLD,
                            modifier = Modifier.size(28.dp),
                        )
                    }
                }

                Text(
                    text = data.badgeLabel,
                    color = POSTER_GOLD,
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = 1.8.sp,
                )

                if (hideNumbers) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(
                            text = data.maskedLabel,
                            color = POSTER_TEXT,
                            fontSize = 24.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 1.sp,
                            textAlign = TextAlign.Center,
                        )
                        Text(
                            text = HeikaLocale.t("成就认证 · 数字已隐去"),
                            color = POSTER_MUTED,
                            fontSize = 10.5.sp,
                        )
                    }
                } else {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = data.metricValue,
                            color = POSTER_TEXT,
                            fontSize = 38.sp,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = (-0.5).sp,
                            maxLines = 1,
                        )
                        Text(
                            text = data.metricLabel,
                            color = POSTER_MUTED,
                            fontSize = 11.sp,
                            letterSpacing = 1.2.sp,
                        )
                        if (!data.avgMultiplierLabel.isNullOrBlank()) {
                            Text(
                                text = data.avgMultiplierLabel,
                                color = POSTER_GOLD,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }

                Text(
                    text = data.title,
                    color = POSTER_TEXT,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )

                if (!data.postTitle.isNullOrBlank() && data.mode == "post_milestone" && data.postTitle != data.title) {
                    Text(
                        text = "《${data.postTitle}》",
                        color = POSTER_GOLD_SOFT,
                        fontSize = 11.5.sp,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Text(
                    text = data.subtitle,
                    color = POSTER_MUTED,
                    fontSize = 11.sp,
                    lineHeight = 16.sp,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(horizontal = 8.dp),
                )
            }

            // Footer
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                HorizontalDivider(color = POSTER_LINE, thickness = 0.7.dp)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        HeikaAvatar(data.avatarUrl, data.nickname, 26.dp, contentDescription = data.nickname)
                        Column {
                            Text(data.nickname, color = POSTER_TEXT, fontSize = 11.5.sp, fontWeight = FontWeight.Medium, maxLines = 1)
                            Text(data.achievedDate, color = POSTER_MUTED, fontSize = 9.5.sp)
                        }
                    }
                    Text(
                        text = if (loading) HeikaLocale.t("同步中…") else "heika.cloud",
                        color = POSTER_GOLD.copy(alpha = 0.85f),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium,
                        letterSpacing = 0.6.sp,
                    )
                }
            }
        }
    }
}

private suspend fun saveMilestonePosterToGallery(
    context: Context,
    data: MilestonePosterData,
    hideNumbers: Boolean,
): Boolean = withContext(Dispatchers.IO) {
    val coverBitmap = data.postCoverUrl?.takeIf { data.mode == "post_milestone" }?.let { loadRemoteBitmap(it) }
    val avatarBitmap = data.avatarUrl?.let { loadRemoteBitmap(it) }
    val bitmap = renderMilestonePosterBitmap(data, hideNumbers, coverBitmap, avatarBitmap)
    try {
        val resolver = context.contentResolver
        val fileName = "HEIKA_milestone_${data.mode}_${System.currentTimeMillis()}.png"
        val values = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, fileName)
            put(MediaStore.Images.Media.MIME_TYPE, "image/png")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/HEIKA")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
        }
        val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return@withContext false
        val compressed = resolver.openOutputStream(uri)?.use { out ->
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
        } ?: false
        if (!compressed) return@withContext false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            values.clear()
            values.put(MediaStore.Images.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
        }
        true
    } catch (_: Exception) {
        false
    } finally {
        coverBitmap?.recycle()
        avatarBitmap?.recycle()
        bitmap.recycle()
    }
}

private fun loadRemoteBitmap(url: String): Bitmap? = runCatching {
    val conn = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = 5000
        readTimeout = 6000
        instanceFollowRedirects = true
    }
    try {
        if (conn.responseCode in 200..299) {
            conn.inputStream.use { BitmapFactory.decodeStream(it) }
        } else null
    } finally {
        conn.disconnect()
    }
}.getOrNull()

private fun renderMilestonePosterBitmap(
    data: MilestonePosterData,
    hideNumbers: Boolean,
    coverBitmap: Bitmap?,
    avatarBitmap: Bitmap?,
): Bitmap {
    val w = 1080
    val h = 1440
    val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val canvas = AndroidCanvas(bitmap)

    val bgColor = android.graphics.Color.parseColor("#0B0C10")
    val panelColor = android.graphics.Color.parseColor("#13151B")
    val goldColor = android.graphics.Color.parseColor("#D8BB70")
    val goldSoftColor = android.graphics.Color.parseColor("#EBD79E")
    val goldLineColor = android.graphics.Color.argb(72, 216, 187, 112)
    val whiteColor = android.graphics.Color.parseColor("#F5F6F8")
    val mutedColor = android.graphics.Color.parseColor("#949AA8")

    canvas.drawColor(bgColor)

    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    val frameRect = RectF(56f, 56f, w - 56f, h - 56f)
    paint.color = panelColor
    paint.style = Paint.Style.FILL
    canvas.drawRoundRect(frameRect, 32f, 32f, paint)

    paint.color = goldLineColor
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = 2.5f
    canvas.drawRoundRect(frameRect, 32f, 32f, paint)

    // Corner Swiss ticks
    val tick = 32f
    paint.color = goldColor
    paint.strokeWidth = 4f
    canvas.drawLine(frameRect.left + 20f, frameRect.top + 20f, frameRect.left + 20f + tick, frameRect.top + 20f, paint)
    canvas.drawLine(frameRect.left + 20f, frameRect.top + 20f, frameRect.left + 20f, frameRect.top + 20f + tick, paint)
    canvas.drawLine(frameRect.right - 20f - tick, frameRect.top + 20f, frameRect.right - 20f, frameRect.top + 20f, paint)
    canvas.drawLine(frameRect.right - 20f, frameRect.top + 20f, frameRect.right - 20f, frameRect.top + 20f + tick, paint)

    // Header brand
    paint.style = Paint.Style.FILL
    paint.color = goldColor
    canvas.drawCircle(124f, 146f, 12f, paint)

    paint.color = whiteColor
    paint.textSize = 32f
    paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    paint.letterSpacing = 0.14f
    canvas.drawText(HeikaLocale.t("HEIKA · 黑卡"), 154f, 157f, paint)

    paint.letterSpacing = 0.08f
    paint.textSize = 22f
    val serialW = paint.measureText(data.serialLabel)
    val badgeRect = RectF(w - 116f - serialW - 36f, 122f, w - 116f, 170f)
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = 2f
    paint.color = android.graphics.Color.argb(140, 216, 187, 112)
    canvas.drawRoundRect(badgeRect, 10f, 10f, paint)
    paint.style = Paint.Style.FILL
    paint.color = goldColor
    canvas.drawText(data.serialLabel, badgeRect.left + 18f, 154f, paint)

    // Center visual (cover or emblem ring)
    var cursorY = 390f
    if (data.mode == "post_milestone" && coverBitmap != null) {
        val targetW = 680f
        val targetH = 360f
        val rect = RectF((w - targetW) / 2f, 250f, (w + targetW) / 2f, 250f + targetH)
        val clipPath = Path().apply { addRoundRect(rect, 24f, 24f, Path.Direction.CW) }
        canvas.save()
        canvas.clipPath(clipPath)
        val scale = maxOf(targetW / coverBitmap.width, targetH / coverBitmap.height)
        val drawW = coverBitmap.width * scale
        val drawH = coverBitmap.height * scale
        val dx = rect.centerX() - drawW / 2f
        val dy = rect.centerY() - drawH / 2f
        canvas.drawBitmap(coverBitmap, null, RectF(dx, dy, dx + drawW, dy + drawH), paint)
        canvas.restore()
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 2f
        paint.color = android.graphics.Color.argb(110, 216, 187, 112)
        canvas.drawRoundRect(rect, 24f, 24f, paint)
        cursorY = rect.bottom + 88f
    } else {
        val cx = w / 2f
        val cy = 415f
        paint.style = Paint.Style.FILL
        paint.color = android.graphics.Color.argb(34, 216, 187, 112)
        canvas.drawCircle(cx, cy, 104f, paint)
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 4f
        paint.color = goldColor
        canvas.drawCircle(cx, cy, 104f, paint)
        paint.strokeWidth = 2f
        paint.color = android.graphics.Color.argb(105, 216, 187, 112)
        canvas.drawCircle(cx, cy, 80f, paint)
        // Minimal 4-point star emblem
        val star = Path().apply {
            moveTo(cx, cy - 42f)
            lineTo(cx + 12f, cy - 12f)
            lineTo(cx + 42f, cy)
            lineTo(cx + 12f, cy + 12f)
            lineTo(cx, cy + 42f)
            lineTo(cx - 12f, cy + 12f)
            lineTo(cx - 42f, cy)
            lineTo(cx - 12f, cy - 12f)
            close()
        }
        paint.style = Paint.Style.FILL
        paint.color = goldColor
        canvas.drawPath(star, paint)
        cursorY = 610f
    }

    // Badge label
    paint.style = Paint.Style.FILL
    paint.textAlign = Paint.Align.CENTER
    paint.color = goldColor
    paint.textSize = 28f
    paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    paint.letterSpacing = 0.16f
    canvas.drawText(data.badgeLabel, w / 2f, cursorY, paint)
    cursorY += 126f

    // Hero stat or masked phrase
    paint.letterSpacing = 0f
    if (hideNumbers) {
        paint.color = whiteColor
        paint.textSize = 68f
        paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        canvas.drawText(data.maskedLabel, w / 2f, cursorY - 12f, paint)
        cursorY += 54f
        paint.color = mutedColor
        paint.textSize = 28f
        paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
        canvas.drawText(HeikaLocale.t("成就认证 · 具体数字已隐去"), w / 2f, cursorY, paint)
    } else {
        paint.color = whiteColor
        paint.textSize = 124f
        paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        canvas.drawText(data.metricValue, w / 2f, cursorY, paint)
        cursorY += 58f
        paint.color = mutedColor
        paint.textSize = 30f
        paint.letterSpacing = 0.1f
        paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
        canvas.drawText(data.metricLabel, w / 2f, cursorY, paint)
        paint.letterSpacing = 0f
        if (!data.avgMultiplierLabel.isNullOrBlank()) {
            cursorY += 42f
            paint.color = goldColor
            paint.textSize = 26f
            paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            canvas.drawText(data.avgMultiplierLabel, w / 2f, cursorY, paint)
        }
    }

    cursorY += 108f
    paint.color = whiteColor
    paint.textSize = 46f
    paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    cursorY = drawCenteredWrappedText(canvas, data.title, w / 2f, cursorY, 820f, 60f, 2, paint)

    if (!data.postTitle.isNullOrBlank() && data.mode == "post_milestone" && data.postTitle != data.title) {
        cursorY += 18f
        paint.color = goldSoftColor
        paint.textSize = 30f
        paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
        cursorY = drawCenteredWrappedText(canvas, "《${data.postTitle}》", w / 2f, cursorY, 820f, 42f, 1, paint)
    }

    cursorY += 28f
    paint.color = mutedColor
    paint.textSize = 29f
    paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
    drawCenteredWrappedText(canvas, data.subtitle, w / 2f, cursorY, 780f, 44f, 2, paint)

    // Footer divider
    paint.textAlign = Paint.Align.LEFT
    paint.color = goldLineColor
    paint.strokeWidth = 2f
    canvas.drawLine(116f, h - 220f, w - 116f, h - 220f, paint)

    // Creator avatar + name + date
    val avatarCx = 154f
    val avatarCy = h - 146f
    if (avatarBitmap != null) {
        val avatarRect = RectF(avatarCx - 36f, avatarCy - 36f, avatarCx + 36f, avatarCy + 36f)
        val circlePath = Path().apply { addOval(avatarRect, Path.Direction.CW) }
        canvas.save()
        canvas.clipPath(circlePath)
        canvas.drawBitmap(avatarBitmap, null, avatarRect, paint)
        canvas.restore()
    } else {
        paint.style = Paint.Style.FILL
        paint.color = android.graphics.Color.argb(46, 216, 187, 112)
        canvas.drawCircle(avatarCx, avatarCy, 36f, paint)
        paint.color = goldColor
        paint.textSize = 30f
        paint.textAlign = Paint.Align.CENTER
        paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        canvas.drawText(data.nickname.take(1), avatarCx, avatarCy + 11f, paint)
        paint.textAlign = Paint.Align.LEFT
    }

    paint.style = Paint.Style.FILL
    paint.color = whiteColor
    paint.textSize = 31f
    paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    canvas.drawText(data.nickname.take(18), 210f, h - 150f, paint)

    paint.color = mutedColor
    paint.textSize = 24f
    paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
    canvas.drawText(data.achievedDate, 210f, h - 116f, paint)

    paint.textAlign = Paint.Align.RIGHT
    paint.color = goldColor
    paint.textSize = 28f
    paint.letterSpacing = 0.06f
    paint.typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    canvas.drawText("heika.cloud", w - 116f, h - 134f, paint)

    return bitmap
}

private fun drawCenteredWrappedText(
    canvas: AndroidCanvas,
    text: String,
    centerX: Float,
    startY: Float,
    maxWidth: Float,
    lineHeight: Float,
    maxLines: Int,
    paint: Paint,
): Float {
    val lines = mutableListOf<String>()
    var remaining = text.trim()
    while (remaining.isNotEmpty() && lines.size < maxLines) {
        val count = paint.breakText(remaining, true, maxWidth, null).coerceAtLeast(1)
        if (count >= remaining.length) {
            lines.add(remaining)
            remaining = ""
        } else if (lines.size == maxLines - 1) {
            lines.add(remaining.take((count - 1).coerceAtLeast(1)) + "…")
            remaining = ""
        } else {
            lines.add(remaining.take(count))
            remaining = remaining.drop(count).trimStart()
        }
    }
    var y = startY
    lines.forEach { line ->
        canvas.drawText(line, centerX, y, paint)
        y += lineHeight
    }
    return y
}
