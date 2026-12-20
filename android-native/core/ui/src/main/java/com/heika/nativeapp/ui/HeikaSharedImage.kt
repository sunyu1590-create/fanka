package com.heika.nativeapp.ui

import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.heika.nativeapp.data.HeikaPost

/**
 * 共享元素来源登记表（按内容类型记录最近一次点击的来源标签）。
 *
 * 列表页同屏可能出现同一条内容的多个副本（例如「最近翻开的卡」与下方「为你推荐」瀑布流、
 * 或应用中心「本周精选」与「常用应用」）。为不同槽位分配独立的 sourceTag key，
 * 并在跳转前登记本次点击来源，详情页只绑定到被点击的那个唯一 key，
 * 从根本上杜绝 Jetpack Compose SharedTransitionScope 同 key 冲突导致的灰块、跳闪与卡死。
 */
object HeikaSharedSourceTracker {
    private val postSources = mutableStateMapOf<String, String>()
    private val seriesSources = mutableStateMapOf<String, String>()
    private val appSources = mutableStateMapOf<String, String>()

    fun selectPost(postKey: String, sourceTag: String = "") {
        val k = postKey.trim().lowercase()
        if (k.isEmpty()) return
        if (sourceTag.isBlank()) postSources.remove(k) else postSources[k] = sourceTag
    }

    fun postSource(postKey: String): String = postSources[postKey.trim().lowercase()].orEmpty()

    fun selectSeries(seriesId: String, sourceTag: String = "") {
        val k = seriesId.trim().lowercase()
        if (k.isEmpty()) return
        if (sourceTag.isBlank()) seriesSources.remove(k) else seriesSources[k] = sourceTag
    }

    fun seriesSource(seriesId: String): String = seriesSources[seriesId.trim().lowercase()].orEmpty()

    fun selectApp(slug: String, sourceTag: String = "") {
        val k = slug.trim().lowercase()
        if (k.isEmpty()) return
        if (sourceTag.isBlank()) appSources.remove(k) else appSources[k] = sourceTag
    }

    fun appSource(slug: String): String = appSources[slug.trim().lowercase()].orEmpty()

    fun scopedKey(prefix: String, id: String, sourceTag: String): String {
        val cleanId = id.trim().lowercase()
        val cleanTag = sourceTag.trim().lowercase()
        return if (cleanTag.isEmpty()) "$prefix-$cleanId" else "$prefix-$cleanTag-$cleanId"
    }
}

/** Canonical key shared by every card source and its post detail destination. */
fun HeikaPost.sharedImageKey(): String = cloudId.ifBlank { "client-$id" }.lowercase()

/**
 * 卡片封面 -> 详情头图。
 *
 * sharedElement 本身没有淡入淡出参数，内容在整个飞行过程中始终可见；
 * 只要两端用同一个 key 注册，图片就是"长成"详情页头图而不是换一张图。
 */
@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
fun Modifier.heikaSharedPostImage(
    sharedTransitionScope: SharedTransitionScope,
    animatedVisibilityScope: AnimatedVisibilityScope,
    postKey: String,
    isDetail: Boolean,
    enabled: Boolean,
    sourceCornerRadius: Dp = HeikaRadii.feedCard,
    sourceTag: String = "",
): Modifier {
    if (!enabled || postKey.isBlank()) return this
    val resolvedTag = if (isDetail) HeikaSharedSourceTracker.postSource(postKey) else sourceTag
    val sharedKey = HeikaSharedSourceTracker.scopedKey("post-image", postKey, resolvedTag)
    val clip = remember(sharedKey, isDetail, sourceCornerRadius) { MorphingCardClip(isDetail, sourceCornerRadius) }
    // Motion 2.0：共享元素时长跟随速度档位，但曲线与空间关系完全保留原有实现。
    val motion = LocalHeikaMotion.current
    val morphMs = HeikaMotion.scaled(HeikaMotion.morph, motion.mode, motion.speed)
    return with(sharedTransitionScope) {
        this@heikaSharedPostImage.sharedElement(
            sharedContentState = rememberSharedContentState(sharedKey),
            animatedVisibilityScope = animatedVisibilityScope,
            boundsTransform = { initial, target ->
                clip.record(initial, target)
                tween(morphMs, easing = HeikaMotion.spatialEasing)
            },
            clipInOverlayDuringTransition = clip,
        )
    }
}

/** 合集封面 -> 合集详情竖版封面（支持圆角平滑渐变与单源防冲突）。 */
@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
fun Modifier.heikaSharedSeriesCover(
    sharedTransitionScope: SharedTransitionScope?,
    animatedVisibilityScope: AnimatedVisibilityScope?,
    seriesId: String,
    isDetail: Boolean,
    enabled: Boolean,
    sourceCornerRadius: Dp = 9.dp,
    sourceTag: String = "",
): Modifier {
    if (!enabled || sharedTransitionScope == null || animatedVisibilityScope == null || seriesId.isBlank()) return this
    val resolvedTag = if (isDetail) HeikaSharedSourceTracker.seriesSource(seriesId) else sourceTag
    val sharedKey = HeikaSharedSourceTracker.scopedKey("series-cover", seriesId, resolvedTag)
    val clip = remember(sharedKey, isDetail, sourceCornerRadius) {
        MorphingCornerClip(
            fromRadius = if (isDetail) 14.dp else sourceCornerRadius,
            toRadius = if (isDetail) sourceCornerRadius else 14.dp,
        )
    }
    val motion = LocalHeikaMotion.current
    val morphMs = HeikaMotion.scaled(HeikaMotion.morph, motion.mode, motion.speed)
    return with(sharedTransitionScope) {
        this@heikaSharedSeriesCover.sharedElement(
            sharedContentState = rememberSharedContentState(sharedKey),
            animatedVisibilityScope = animatedVisibilityScope,
            boundsTransform = { initial, target ->
                clip.record(initial, target)
                tween(morphMs, easing = HeikaMotion.spatialEasing)
            },
            clipInOverlayDuringTransition = clip,
        )
    }
}

/** 应用图标 -> 应用详情图标（支持圆角平滑变形与单源防冲突）。 */
@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
fun Modifier.heikaSharedAppIcon(
    sharedTransitionScope: SharedTransitionScope?,
    animatedVisibilityScope: AnimatedVisibilityScope?,
    slug: String,
    isDetail: Boolean,
    enabled: Boolean,
    sourceCornerRadius: Dp = 10.dp,
    targetCornerRadius: Dp = 16.dp,
    sourceTag: String = "",
): Modifier {
    if (!enabled || sharedTransitionScope == null || animatedVisibilityScope == null || slug.isBlank()) return this
    val resolvedTag = if (isDetail) HeikaSharedSourceTracker.appSource(slug) else sourceTag
    val sharedKey = HeikaSharedSourceTracker.scopedKey("app-icon", slug, resolvedTag)
    val clip = remember(sharedKey, isDetail, sourceCornerRadius, targetCornerRadius) {
        MorphingCornerClip(
            fromRadius = if (isDetail) targetCornerRadius else sourceCornerRadius,
            toRadius = if (isDetail) sourceCornerRadius else targetCornerRadius,
        )
    }
    val motion = LocalHeikaMotion.current
    val morphMs = HeikaMotion.scaled(HeikaMotion.morph, motion.mode, motion.speed)
    return with(sharedTransitionScope) {
        this@heikaSharedAppIcon.sharedElement(
            sharedContentState = rememberSharedContentState(sharedKey),
            animatedVisibilityScope = animatedVisibilityScope,
            boundsTransform = { initial, target ->
                clip.record(initial, target)
                tween(morphMs, easing = HeikaMotion.spatialEasing)
            },
            clipInOverlayDuringTransition = clip,
        )
    }
}

/** 应用标题 / 副标题 -> 应用详情对应文字（用 sharedBounds 做等比平滑过渡）。 */
@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
fun Modifier.heikaSharedAppText(
    sharedTransitionScope: SharedTransitionScope?,
    animatedVisibilityScope: AnimatedVisibilityScope?,
    slug: String,
    part: String,
    isDetail: Boolean,
    enabled: Boolean,
    sourceTag: String = "",
): Modifier {
    if (!enabled || sharedTransitionScope == null || animatedVisibilityScope == null || slug.isBlank()) return this
    val resolvedTag = if (isDetail) HeikaSharedSourceTracker.appSource(slug) else sourceTag
    val sharedKey = HeikaSharedSourceTracker.scopedKey("app-$part", slug, resolvedTag)
    val motion = LocalHeikaMotion.current
    val morphMs = HeikaMotion.scaled(HeikaMotion.morph, motion.mode, motion.speed)
    return with(sharedTransitionScope) {
        this@heikaSharedAppText.sharedBounds(
            sharedContentState = rememberSharedContentState(sharedKey),
            animatedVisibilityScope = animatedVisibilityScope,
            boundsTransform = { _, _ -> tween(morphMs, easing = HeikaMotion.spatialEasing) },
            zIndexInOverlay = 0.6f,
        )
    }
}

/**
 * 卡片上的标签 / 评分 / 作者名 -> 详情页对应文字。
 *
 * 这几类元素两端**字号几乎一致**（9–13sp），内容也完全相同，所以用 sharedElement 做等比位移即可，
 * 不需要 sharedBounds 重新排版——标题那种 15sp 长到 22sp 的重排会在中途出现字号跳变，
 * 这也是标题共享被撤掉的原因。
 *
 * enter/exit 固定为 None：默认的 fadeIn/fadeOut 会让文字在飞行途中淡出淡入，看起来像"换了一处文字"。
 */
@OptIn(ExperimentalSharedTransitionApi::class)
@Composable
fun Modifier.heikaSharedPostMeta(
    sharedTransitionScope: SharedTransitionScope,
    animatedVisibilityScope: AnimatedVisibilityScope,
    sharedKey: String,
    enabled: Boolean = true,
): Modifier {
    if (!enabled) return this
    val motion = LocalHeikaMotion.current
    val morphMs = HeikaMotion.scaled(HeikaMotion.morph, motion.mode, motion.speed)
    return with(sharedTransitionScope) {
        this@heikaSharedPostMeta.sharedElement(
            sharedContentState = rememberSharedContentState(sharedKey),
            animatedVisibilityScope = animatedVisibilityScope,
            boundsTransform = { _, _ -> tween(morphMs, easing = HeikaMotion.spatialEasing) },
            // 压在封面图之上，避免文字飞到一半被图片盖住。
            zIndexInOverlay = 0.5f,
        )
    }
}

/** 标签、评分、作者名各自独立的共享 key，同一张卡片上互不干扰。 */
fun HeikaPost.sharedTagKey(): String = "post-tag-${sharedImageKey()}"

fun HeikaPost.sharedRatingKey(): String = "post-rating-${sharedImageKey()}"

fun HeikaPost.sharedAuthorKey(): String = "post-author-${sharedImageKey()}"

@OptIn(ExperimentalSharedTransitionApi::class)
private class MorphingCardClip(
    private val isDetail: Boolean,
    private val sourceCornerRadius: Dp,
) : SharedTransitionScope.OverlayClip {
    private var initialBounds: Rect? = null
    private var targetBounds: Rect? = null

    fun record(initial: Rect, target: Rect) {
        initialBounds = initial
        targetBounds = target
    }

    override fun getClipPath(
        sharedContentState: SharedTransitionScope.SharedContentState,
        bounds: Rect,
        layoutDirection: LayoutDirection,
        density: Density,
    ): Path {
        val start = initialBounds
        val end = targetBounds
        val fraction = if (start == null || end == null) 1f else {
            val dx = end.center.x - start.center.x
            val dy = end.center.y - start.center.y
            val dw = end.width - start.width
            val dh = end.height - start.height
            val currentX = bounds.center.x - start.center.x
            val currentY = bounds.center.y - start.center.y
            val currentW = bounds.width - start.width
            val currentH = bounds.height - start.height
            val denominator = dx * dx + dy * dy + dw * dw + dh * dh
            if (denominator <= 1f) 1f else ((currentX * dx + currentY * dy + currentW * dw + currentH * dh) / denominator).coerceIn(0f, 1f)
        }
        val cardRadius = with(density) { sourceCornerRadius.toPx() }
        // The outgoing element owns the overlay clip: feed -> detail shrinks the radius,
        // while detail -> feed grows it back from the square detail image.
        val radius = if (isDetail) cardRadius * fraction else cardRadius * (1f - fraction)
        return Path().apply {
            addRoundRect(RoundRect(bounds, CornerRadius(radius, radius)))
        }
    }
}

@OptIn(ExperimentalSharedTransitionApi::class)
private class MorphingCornerClip(
    private val fromRadius: Dp,
    private val toRadius: Dp,
) : SharedTransitionScope.OverlayClip {
    private var initialBounds: Rect? = null
    private var targetBounds: Rect? = null

    fun record(initial: Rect, target: Rect) {
        initialBounds = initial
        targetBounds = target
    }

    override fun getClipPath(
        sharedContentState: SharedTransitionScope.SharedContentState,
        bounds: Rect,
        layoutDirection: LayoutDirection,
        density: Density,
    ): Path {
        val start = initialBounds
        val end = targetBounds
        val fraction = if (start == null || end == null) 1f else {
            val dx = end.center.x - start.center.x
            val dy = end.center.y - start.center.y
            val dw = end.width - start.width
            val dh = end.height - start.height
            val currentX = bounds.center.x - start.center.x
            val currentY = bounds.center.y - start.center.y
            val currentW = bounds.width - start.width
            val currentH = bounds.height - start.height
            val denominator = dx * dx + dy * dy + dw * dw + dh * dh
            if (denominator <= 1f) 1f else ((currentX * dx + currentY * dy + currentW * dw + currentH * dh) / denominator).coerceIn(0f, 1f)
        }
        val r0 = with(density) { fromRadius.toPx() }
        val r1 = with(density) { toRadius.toPx() }
        val radius = r0 + (r1 - r0) * fraction
        return Path().apply {
            addRoundRect(RoundRect(bounds, CornerRadius(radius, radius)))
        }
    }
}
