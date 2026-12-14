package com.heika.nativeapp.feature.apps

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.AppsAcquireResult
import com.heika.nativeapp.data.AppsDetail
import com.heika.nativeapp.data.NativeApp
import com.heika.nativeapp.data.NativeAppChannel
import com.heika.nativeapp.data.NativeAppReview
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidGlassBox
import com.heika.nativeapp.ui.HeikaPalette
import com.heika.nativeapp.ui.HeikaRadii
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import dev.chrisbanes.haze.HazeState
import kotlin.math.roundToInt

@Composable
internal fun AppDetailScreen(
    detail: AppsDetail,
    loading: Boolean,
    busyLabel: String?,
    contentTopInset: Dp = 0.dp,
    hazeState: HazeState? = null,
    onBack: () -> Unit,
    onFavorite: () -> Unit,
    onAcquire: (String) -> Unit,
    onReview: (Int, String) -> Unit,
    onOpenApp: (String) -> Unit,
    onOpenPost: (Int, String?) -> Unit,
    onOpenDeveloper: (String) -> Unit,
    onShare: (NativeApp) -> Unit,
    onReport: () -> Unit,
) {
    val app = detail.app
    var ratingDraft by remember(app.id) { mutableStateOf(detail.myReview?.rating ?: 0) }
    var reviewDraft by remember(app.id) { mutableStateOf(detail.myReview?.body.orEmpty()) }
    var composing by remember(app.id) { mutableStateOf(false) }

    LazyColumn(
        contentPadding = PaddingValues(top = contentTopInset, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        modifier = Modifier.fillMaxSize(),
    ) {
        // 封面
        item {
            AppHero(app = app, favorited = detail.favorited, hazeState = hazeState, onFavorite = onFavorite, onShare = { onShare(app) })
        }

        // 标题区 + 获取
        item {
            Column(Modifier.padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
                Text(
                    app.name,
                    color = MaterialTheme.colorScheme.onSurface,
                    fontSize = 20.sp,
                    lineHeight = 25.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                if (app.tagline.isNotBlank()) {
                    Text(app.tagline, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 17.sp)
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    AppsRatingInline(app)
                    Dot()
                    Text(app.priceLabel, color = if (app.pricingType == "paid") AppsTone.Gold else MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                    Dot()
                    Text("${compact(app.acquisitionCount)} 次获取", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp)
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    app.category?.let { AppsTagPill(it.name, AppsTone.Sky, solid = true) }
                    if (app.isOpenSource) AppsTagPill("开源", AppsTone.Jade, solid = true)
                    if (app.featured) AppsTagPill("精选", AppsTone.Gold, solid = true)
                    if (app.sourceType != "original") AppsTagPill("转载", AppsTone.Violet)
                }
                app.developer?.let { dev ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(HeikaRadii.surface))
                            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .55f))
                            .clickable { onOpenDeveloper(dev.slug) }
                            .padding(horizontal = 11.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                    ) {
                        AppsIconTile(dev.avatarUrl, dev.displayName, size = 32, radius = 16)
                        Column(Modifier.weight(1f)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(dev.displayName, color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1)
                                if (dev.verified) Icon(HeikaIcons.Check, "认证", tint = AppsTone.Gold, modifier = Modifier.size(10.dp))
                            }
                            Text(dev.bio.ifBlank { "HEIKA 开发者" }, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        Icon(HeikaIcons.Forward, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(14.dp))
                    }
                }
            }
        }

        // 获取渠道
        item {
            Column(Modifier.padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (app.channels.isEmpty()) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(HeikaRadii.group))
                            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .6f))
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                    ) {
                        Icon(HeikaIcons.Info, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
                        Text("暂未配置获取渠道，开发者正在准备发布。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                    }
                } else {
                    app.channels.filter { it.isAvailable }.forEach { channel ->
                        AcquireRow(channel = channel, app = app, busy = busyLabel != null) { onAcquire(channel.id) }
                    }
                }
            }
        }

        // 截图
        if (app.screenshots.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    AppsSectionHeader("应用截图", "${app.screenshots.size} 张", null)
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                        contentPadding = PaddingValues(horizontal = 18.dp),
                    ) {
                        items(app.screenshots, key = { it }) { shot ->
                            AsyncImage(
                                model = shot,
                                contentDescription = "应用截图",
                                contentScale = ContentScale.Crop,
                                imageLoader = LocalHeikaImageLoader.current,
                                modifier = Modifier
                                    .width(148.dp)
                                    .aspectRatio(0.56f)
                                    .clip(RoundedCornerShape(HeikaRadii.control))
                                    .border(0.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = .55f), RoundedCornerShape(HeikaRadii.control)),
                            )
                        }
                    }
                }
            }
        }

        // 简介
        if (app.description.isNotBlank()) {
            item {
                Column(Modifier.padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    Text("关于这个应用", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        app.description,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.sp,
                        lineHeight = 19.sp,
                    )
                }
            }
        }

        if (app.features.isNotEmpty()) {
            item {
                Column(Modifier.padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("功能亮点", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    app.features.take(8).forEach { feature ->
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("·", color = AppsTone.Gold, fontSize = 12.sp)
                            Text(feature, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
                        }
                    }
                }
            }
        }

        // 版本
        val latest = app.versions.firstOrNull { it.isLatest } ?: app.versions.firstOrNull()
        if (latest != null) {
            item {
                Column(Modifier.padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    Text("版本信息", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(HeikaRadii.surface))
                            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .55f))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("v${latest.versionName}", color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            Text("构建 ${latest.versionCode}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
                            if (latest.isLatest) AppsTagPill("最新", AppsTone.Jade)
                        }
                        if (latest.changelog.isNotBlank()) {
                            Text(latest.changelog, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp)
                        }
                        val meta = buildList {
                            latest.minOs?.let { add("最低 ${it}") }
                            if (latest.architectures.isNotEmpty()) add(latest.architectures.joinToString("/"))
                            if (app.license != null) add(app.license)
                        }
                        if (meta.isNotEmpty()) {
                            Text(meta.joinToString(" · "), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f), fontSize = 9.sp)
                        }
                    }
                }
            }
        }

        // 权限与隐私
        if (app.permissionsSummary.isNotEmpty() || app.privacySummary.isNotBlank()) {
            item {
                Column(Modifier.padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    Text("权限与隐私", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(HeikaRadii.surface))
                            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .55f))
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        if (app.permissionsSummary.isNotEmpty()) {
                            Text("申请权限", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                            Text(app.permissionsSummary.joinToString("、"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp)
                        }
                        if (app.privacySummary.isNotBlank()) {
                            Text("隐私说明", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                            Text(app.privacySummary, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp)
                        }
                    }
                }
            }
        }

        // 评分
        item {
            Column(Modifier.padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("评价", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    if (detail.myReview != null) {
                        TextButton(onClick = { composing = !composing; ratingDraft = detail.myReview.rating; reviewDraft = detail.myReview.body }) {
                            Text(if (composing) "收起" else "修改评价", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    } else {
                        TextButton(onClick = { composing = !composing }) {
                            Text(if (composing) "收起" else "写评价", fontSize = 11.sp, color = AppsTone.Gold)
                        }
                    }
                }
                RatingSummary(app, detail.ratingBreakdown)
                if (composing) {
                    ReviewComposer(
                        rating = ratingDraft,
                        body = reviewDraft,
                        onRating = { ratingDraft = it },
                        onBody = { reviewDraft = it.take(400) },
                        onSubmit = {
                            onReview(ratingDraft, reviewDraft)
                            composing = false
                        },
                    )
                }
                if (detail.reviews.isEmpty()) {
                    Text("还没有评价，获取后欢迎说出真实体验。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                } else {
                    detail.reviews.take(6).forEach { review -> ReviewRow(review) }
                }
            }
        }

        // 关联作品
        if (detail.linkedPosts.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    AppsSectionHeader("相关作品", "创作者聊过这个应用的帖子", null)
                    Column(Modifier.padding(horizontal = 18.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                        detail.linkedPosts.forEach { post ->
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(HeikaRadii.control))
                                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .5f))
                                    .clickable { onOpenPost(post.clientId ?: 0, post.id) }
                                    .padding(horizontal = 11.dp, vertical = 9.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Icon(HeikaIcons.Content, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(14.dp))
                                Text(
                                    post.title.ifBlank { "未命名作品" },
                                    color = MaterialTheme.colorScheme.onSurface.copy(alpha = .9f),
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                Icon(HeikaIcons.Forward, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(12.dp))
                            }
                        }
                    }
                }
            }
        }

        // 相似应用
        if (detail.related.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    AppsSectionHeader("同开发者与相似应用", null, null)
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                        contentPadding = PaddingValues(horizontal = 18.dp),
                    ) {
                        items(detail.related, key = { it.id }) { related ->
                            Column(
                                Modifier
                                    .width(132.dp)
                                    .clip(RoundedCornerShape(HeikaRadii.surface))
                                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .6f))
                                    .clickable { onOpenApp(related.slug) }
                                    .padding(10.dp),
                                verticalArrangement = Arrangement.spacedBy(7.dp),
                            ) {
                                AppsIconTile(related.iconUrl, related.name, size = 42, radius = 11)
                                Text(related.name, color = MaterialTheme.colorScheme.onSurface, fontSize = 11.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(related.tagline.ifBlank { related.priceLabel }, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                }
            }
        }

        // 举报
        item {
            Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp), horizontalArrangement = Arrangement.Center) {
                Text(
                    "内容违规？点这里举报",
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f),
                    fontSize = 10.sp,
                    modifier = Modifier
                        .clip(RoundedCornerShape(50))
                        .clickable(onClick = onReport)
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                )
            }
        }

        if (loading) {
            item { AppsLoadingBlock("正在刷新应用信息…") }
        }
    }
}

@Composable
private fun AppHero(app: NativeApp, favorited: Boolean, hazeState: HazeState?, onFavorite: () -> Unit, onShare: () -> Unit) {
    var failed by remember(app.id) { mutableStateOf(false) }
    val image = app.coverUrl ?: app.screenshots.firstOrNull()
    Box(
        Modifier
            .fillMaxWidth()
            .height(196.dp)
            .background(com.heika.nativeapp.ui.HeikaPalette.DailyCardMiddle),
    ) {
        if (!image.isNullOrBlank() && !failed) {
            AsyncImage(
                model = image,
                contentDescription = app.name,
                contentScale = ContentScale.Crop,
                imageLoader = LocalHeikaImageLoader.current,
                modifier = Modifier.fillMaxSize(),
                onError = { failed = true },
            )
        } else {
            // 没有封面/截图时用墨色渐变兜底：顶部按钮是白字，底色必须走深。
            Box(
                Modifier
                    .fillMaxSize()
                    .background(
                        Brush.linearGradient(
                            listOf(HeikaPalette.DailyCardStart, HeikaPalette.DailyCardMiddle, HeikaPalette.DailyCardEnd),
                            start = Offset.Zero,
                            end = Offset(800f, 700f),
                        ),
                    ),
            )
        }
        // 底部渐变融入页面底色，不做黑色压暗蒙版
        Box(
            Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        0.45f to Color.Transparent,
                        1f to MaterialTheme.colorScheme.background,
                    ),
                ),
        )
        Row(
            Modifier
                .align(Alignment.TopEnd)
                .padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                shape = RoundedCornerShape(50),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 7.dp),
                tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
                shadowElevation = 2.dp,
                modifier = Modifier.glassPress { onShare() },
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Icon(HeikaIcons.Share, "分享", tint = Color.White, modifier = Modifier.size(13.dp))
                    Text("分享", color = Color.White, fontSize = 10.sp)
                }
            }
            HeikaLiquidGlassBox(
                hazeState = hazeState,
                shape = RoundedCornerShape(50),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 7.dp),
                tier = com.heika.nativeapp.ui.LiquidGlassTier.Navigation,
                shadowElevation = 2.dp,
                modifier = Modifier.glassPress { onFavorite() },
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Icon(
                        if (favorited) HeikaIcons.StarFilled else HeikaIcons.StarOutline,
                        if (favorited) "取消收藏" else "收藏",
                        tint = if (favorited) AppsTone.Gold else Color.White,
                        modifier = Modifier.size(13.dp),
                    )
                    Text(if (favorited) "已收藏" else "收藏", color = if (favorited) AppsTone.Gold else Color.White, fontSize = 10.sp)
                }
            }
        }
    }
}

@Composable
private fun AcquireRow(
    channel: NativeAppChannel,
    app: NativeApp,
    busy: Boolean,
    onClick: () -> Unit,
) {
    val needsEntitlement = channel.requiresEntitlement || app.pricingType == "paid"
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(HeikaRadii.group))
            .background(
                if (needsEntitlement) AppsTone.Gold.copy(alpha = .10f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .78f),
            )
            .border(
                0.5.dp,
                if (needsEntitlement) AppsTone.Gold.copy(alpha = .28f) else MaterialTheme.colorScheme.outline.copy(alpha = .45f),
                RoundedCornerShape(HeikaRadii.group),
            )
            .glassPress { if (!busy) onClick() }
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(
            when {
                channel.isHosted -> HeikaIcons.Download
                channel.channelType == "web_app" -> HeikaIcons.Globe
                else -> HeikaIcons.OpenExternal
            },
            contentDescription = null,
            tint = if (needsEntitlement) AppsTone.Gold else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(17.dp),
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                channel.label,
                color = if (needsEntitlement) AppsTone.Gold else MaterialTheme.colorScheme.onSurface,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
            )
            val sub = buildString {
                if (channel.isHosted && channel.fileSizeBytes > 0) append(sizeText(channel.fileSizeBytes))
                if (channel.targetPlatforms.isNotEmpty()) {
                    if (isNotEmpty()) append(" · ")
                    append(channel.targetPlatforms.joinToString("/"))
                }
                if (needsEntitlement) {
                    if (isNotEmpty()) append(" · ")
                    append("需要商城权益")
                }
            }
            if (sub.isNotBlank()) Text(sub, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Text(
            when {
                busy -> "处理中"
                needsEntitlement -> "去获取"
                channel.isHosted -> "下载"
                else -> "打开发"
            },
            color = if (needsEntitlement) AppsTone.Gold else MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 10.sp,
            fontWeight = FontWeight.Medium,
        )
    }
}

@Composable
internal fun AppsAcquireSheet(
    result: AppsAcquireResult,
    appName: String,
    onDismiss: () -> Unit,
) {
    androidx.compose.ui.window.Dialog(onDismissRequest = onDismiss) {
        com.heika.nativeapp.ui.HeikaGlassSurface(
            hazeState = null,
            shape = RoundedCornerShape(HeikaRadii.dialog),
            contentPadding = PaddingValues(18.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(11.dp)) {
            Text("获取 $appName", color = MaterialTheme.colorScheme.onSurface, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            when (result) {
                is AppsAcquireResult.Download -> {
                    Text(
                        "安装包已就绪，下载链接 ${result.expiresInSeconds} 秒内有效。",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.sp,
                        lineHeight = 16.sp,
                    )
                    Text(result.fileName, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(
                        buildString {
                            if (result.sizeBytes > 0) append(sizeText(result.sizeBytes))
                            result.sha256?.let {
                                if (isNotEmpty()) append(" · ")
                                append("SHA256 ${it.take(12)}…")
                            }
                        },
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 9.sp,
                    )
                }
                is AppsAcquireResult.External -> {
                    Text(
                        "该应用通过外部渠道分发，确认后将离开黑卡打开对应页面。",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.sp,
                        lineHeight = 16.sp,
                    )
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = onDismiss) { Text("知道了", fontSize = 12.sp) }
            }
            }
        }
    }
}

@Composable
private fun RatingSummary(app: NativeApp, breakdown: Map<Int, Int>) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(HeikaRadii.surface))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .55f))
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                app.ratingLabel,
                color = if (app.ratingCount > 0) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 26.sp,
                fontWeight = FontWeight.SemiBold,
            )
            Text("${app.ratingCount} 条评价", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
        }
        val total = breakdown.values.sum().coerceAtLeast(1)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            (5 downTo 1).forEach { star ->
                val count = breakdown[star] ?: 0
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("$star", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 9.sp)
                    Box(
                        Modifier
                            .weight(1f)
                            .height(3.dp)
                            .clip(RoundedCornerShape(50))
                            .background(MaterialTheme.colorScheme.outline.copy(alpha = .45f)),
                    ) {
                        Box(
                            Modifier
                                .fillMaxWidth(count.toFloat() / total)
                                .height(3.dp)
                                .clip(RoundedCornerShape(50))
                                .background(if (count > 0) AppsTone.Gold.copy(alpha = .8f) else Color.Transparent),
                        )
                    }
                    Text("$count", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f), fontSize = 9.sp, modifier = Modifier.width(18.dp))
                }
            }
        }
    }
}

@Composable
private fun ReviewComposer(
    rating: Int,
    body: String,
    onRating: (Int) -> Unit,
    onBody: (String) -> Unit,
    onSubmit: () -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(HeikaRadii.surface))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .7f))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            (1..5).forEach { star ->
                Icon(
                    if (star <= rating) HeikaIcons.StarFilled else HeikaIcons.StarOutline,
                    contentDescription = "$star 星",
                    tint = if (star <= rating) AppsTone.Gold else MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.size(22.dp).clickable { onRating(star) },
                )
            }
        }
        Box(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 68.dp)
                .clip(RoundedCornerShape(HeikaRadii.control))
                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .45f))
                .padding(9.dp),
        ) {
            if (body.isBlank()) {
                Text("说说这个应用实际用起来怎么样（至少 2 个字）", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .8f), fontSize = 11.sp)
            }
            BasicTextField(
                value = body,
                onValueChange = onBody,
                textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, lineHeight = 17.sp),
                cursorBrush = SolidColor(AppsTone.Gold),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            TextButton(onClick = onSubmit, enabled = rating in 1..5 && body.trim().length >= 2) {
                Text("提交评价", fontSize = 12.sp, color = if (rating in 1..5 && body.trim().length >= 2) AppsTone.Gold else MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun ReviewRow(review: NativeAppReview) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(HeikaRadii.control))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = .45f))
            .padding(10.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                review.nickname ?: "黑卡用户",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontSize = 10.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                modifier = Modifier.weight(1f),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(1.dp)) {
                (1..5).forEach { star ->
                    Icon(
                        if (star <= review.rating) HeikaIcons.StarFilled else HeikaIcons.StarOutline,
                        null,
                        tint = if (star <= review.rating) AppsTone.Gold else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .4f),
                        modifier = Modifier.size(9.dp),
                    )
                }
            }
        }
        if (review.body.isNotBlank()) {
            Text(review.body, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(review.createdAt.take(10), color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f), fontSize = 9.sp)
            review.versionName?.let { Text("v$it", color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .7f), fontSize = 9.sp) }
        }
    }
}

@Composable
private fun Dot() {
    Box(Modifier.size(2.dp).clip(RoundedCornerShape(50)).background(MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .5f)))
}

internal fun compact(value: Long): String = when {
    value >= 10_000 -> "${(value / 1000.0).roundToInt() / 10.0}万"
    else -> value.toString()
}

internal fun sizeText(bytes: Long): String = when {
    bytes >= 1024L * 1024 * 1024 -> String.format("%.1f GB", bytes / 1024.0 / 1024 / 1024)
    bytes >= 1024L * 1024 -> String.format("%.1f MB", bytes / 1024.0 / 1024)
    bytes >= 1024 -> "${bytes / 1024} KB"
    else -> "$bytes B"
}
