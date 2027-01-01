package com.heika.nativeapp.feature.apps

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaIcons
import dev.chrisbanes.haze.HazeState

private fun formatGhStars(n: Int): String = when {
    n >= 10000 -> String.format("%.1fw", n / 10000.0)
    n >= 1000 -> String.format("%.1fk", n / 1000.0)
    else -> n.toString()
}

@Composable
internal fun GithubLiveDiscoverSection(
    state: AppsDiscoverState,
    hazeState: HazeState,
    p: AppsPalette,
    onOpenAppDetail: (slug: String) -> Unit,
    onOpenGithubDetail: (owner: String, repo: String) -> Unit,
    onOpenDeveloper: () -> Unit,
    onRefresh: () -> Unit,
    onStartGithubBind: () -> Unit,
) {
    val quota = state.githubQuota
    val conn = state.githubConnection
    val isBound = quota?.tier == "authed_bound" || conn?.connected == true
    val quotaLabel = when {
        isBound -> HeikaLocale.t("已授权 @${conn?.githubLogin ?: "GitHub"}")
        quota?.tier == "authed_unbound" -> HeikaLocale.t("剩余体验 ${quota.remaining ?: 0}/${quota.limit ?: 2} 次")
        quota?.tier == "guest" -> HeikaLocale.t("游客剩余 ${quota.remaining ?: 0}/${quota.limit ?: 3} 次")
        else -> ""
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .padding(top = 10.dp, bottom = 12.dp)
            .animateContentSize(animationSpec = tween(220)),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // 分区标题头：</> GitHub 实时探索 + 授权胶囊 + 刷新
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.weight(1f),
            ) {
                Icon(HeikaIcons.Terminal, contentDescription = null, tint = p.ink2, modifier = Modifier.size(15.dp))
                Text(
                    text = HeikaLocale.t("GitHub 实时探索"),
                    color = p.ink,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                )
                if (quotaLabel.isNotBlank()) {
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = if (isBound) p.gold.copy(alpha = 0.14f) else p.surface2,
                        border = BorderStroke(0.5.dp, if (isBound) p.gold.copy(alpha = 0.45f) else p.line),
                        modifier = Modifier.clickable {
                            if (isBound) onOpenDeveloper() else onStartGithubBind()
                        },
                    ) {
                        Text(
                            text = quotaLabel,
                            color = if (isBound) p.gold else p.ink2,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp),
                        )
                    }
                }
            }
            if (!state.githubLoading) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = p.surface2,
                    border = BorderStroke(0.5.dp, p.line),
                    modifier = Modifier.size(28.dp).clickable(onClick = onRefresh),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(HeikaIcons.Retry, contentDescription = HeikaLocale.t("刷新"), tint = p.ink2, modifier = Modifier.size(13.dp))
                    }
                }
            }
        }

        // 平滑非玻璃加载条（去除外圈玻璃盒，列表继续加载时过渡自然）
        if (state.githubLoading) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                LinearProgressIndicator(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(3.dp)
                        .clip(RoundedCornerShape(999.dp)),
                    color = p.gold,
                    trackColor = p.surface2,
                    strokeCap = StrokeCap.Round,
                )
                Text(
                    HeikaLocale.t("正在实时检索 GitHub 开源项目…"),
                    color = p.ink3,
                    fontSize = 12.sp,
                )
            }
        }

        when {
            state.githubError != null && !state.githubLoading -> {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = p.surface,
                    border = BorderStroke(0.5.dp, p.line),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text(state.githubError, color = p.ink2, fontSize = 12.5.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (state.githubQuota?.requireGithubAuth == true || state.githubErrorCode == "GITHUB_AUTH_REQUIRED") {
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = p.gold,
                                    modifier = Modifier.clickable(enabled = !state.githubAuthBusy, onClick = onStartGithubBind),
                                ) {
                                    Text(
                                        if (state.githubAuthBusy) HeikaLocale.t("跳转中…") else HeikaLocale.t("一键授权 GitHub"),
                                        color = p.primaryInk,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.padding(horizontal = 13.dp, vertical = 6.dp),
                                    )
                                }
                            }
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = p.surface2,
                                border = BorderStroke(0.5.dp, p.line),
                                modifier = Modifier.clickable(onClick = onRefresh),
                            ) {
                                Text(
                                    HeikaLocale.t("重试"),
                                    color = p.ink,
                                    fontSize = 12.sp,
                                    modifier = Modifier.padding(horizontal = 13.dp, vertical = 6.dp),
                                )
                            }
                        }
                    }
                }
            }

            state.githubItems.isEmpty() && !state.githubLoading -> {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = p.surface,
                    border = BorderStroke(0.5.dp, p.line),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        HeikaLocale.t("未在 GitHub 找到相关开源项目"),
                        color = p.ink3,
                        fontSize = 12.5.sp,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 14.dp),
                    )
                }
            }

            state.githubItems.isNotEmpty() -> {
                // 严格 1:1 对齐上方本地应用行规格：44.dp 图标(圆角11)、11.dp 间距、9.dp 垂直内边距、2.5.dp 文字间距
                Column(modifier = Modifier.fillMaxWidth()) {
                    state.githubItems.forEachIndexed { idx, item ->
                        val title = item.aiTitle?.ifBlank { null } ?: item.repoName
                        val subtitle = item.aiTagline?.ifBlank { null } ?: item.description
                        val promoted = item.promotedSlug
                        val openAction = {
                            if (!promoted.isNullOrBlank()) {
                                onOpenAppDetail(promoted)
                            } else {
                                onOpenGithubDetail(item.owner, item.repoName)
                            }
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable(onClick = openAction)
                                .padding(vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(11.dp),
                        ) {
                            AppSquircleIcon(
                                iconUrl = item.owner.takeIf { it.isNotBlank() }?.let { "https://github.com/$it.png?size=96" },
                                name = title,
                                size = 44.dp,
                                cornerRadius = 11.dp,
                            )

                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(2.5.dp),
                            ) {
                                Text(
                                    text = title,
                                    color = p.ink,
                                    fontSize = 14.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (subtitle.isNotBlank()) {
                                    Text(
                                        text = subtitle,
                                        color = p.ink2,
                                        fontSize = 12.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(4.dp),
                                        color = p.surface2,
                                        border = BorderStroke(0.5.dp, p.line),
                                        modifier = Modifier.height(17.dp),
                                    ) {
                                        Box(
                                            contentAlignment = Alignment.Center,
                                            modifier = Modifier.padding(horizontal = 5.dp),
                                        ) {
                                            Text(
                                                text = HeikaLocale.t("开源"),
                                                color = p.ink2,
                                                fontSize = 10.sp,
                                                lineHeight = 12.sp,
                                            )
                                        }
                                    }
                                    val lang = item.language
                                    if (!lang.isNullOrBlank()) {
                                        Surface(
                                            shape = RoundedCornerShape(4.dp),
                                            color = p.surface2,
                                            border = BorderStroke(0.5.dp, p.line),
                                            modifier = Modifier.height(17.dp),
                                        ) {
                                            Box(
                                                contentAlignment = Alignment.Center,
                                                modifier = Modifier.padding(horizontal = 5.dp),
                                            ) {
                                                Text(
                                                    text = lang,
                                                    color = p.ink2,
                                                    fontSize = 10.sp,
                                                    lineHeight = 12.sp,
                                                )
                                            }
                                        }
                                    }
                                    Text(
                                        text = "★ ${formatGhStars(item.stars)}",
                                        color = p.ink3,
                                        fontSize = 11.sp,
                                    )
                                }
                            }

                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = if (!promoted.isNullOrBlank()) p.surface2 else p.gold,
                                border = if (!promoted.isNullOrBlank()) BorderStroke(0.5.dp, p.lineStrong) else null,
                                modifier = Modifier.clickable(onClick = openAction),
                            ) {
                                Text(
                                    text = if (!promoted.isNullOrBlank()) HeikaLocale.t("打开") else HeikaLocale.t("查看"),
                                    color = if (!promoted.isNullOrBlank()) p.ink else p.primaryInk,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                                )
                            }
                        }
                        if (idx < state.githubItems.lastIndex) {
                            HorizontalDivider(
                                color = p.line.copy(alpha = 0.65f),
                                thickness = 0.5.dp,
                                modifier = Modifier.padding(start = 55.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}
