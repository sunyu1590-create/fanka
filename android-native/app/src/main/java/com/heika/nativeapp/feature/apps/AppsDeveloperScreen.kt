package com.heika.nativeapp.feature.apps

import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heika.nativeapp.data.DevAnalyticsPoint
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidSegmentedBar
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource

@Composable
fun AppsDeveloperScreen(
    onOpenHome: () -> Unit,
    onOpenDiscover: () -> Unit,
    onOpenAcquisitions: () -> Unit,
    onOpenPublish: (appId: String?) -> Unit,
    onOpenDeveloperProfile: (String) -> Unit,
    onOpenAppDetail: (String) -> Unit,
    onBackToMain: () -> Unit,
    onOpenMall: () -> Unit,
    viewModel: AppsDeveloperViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()
    val hazeState = remember { HazeState() }

    LaunchedEffect(Unit) { viewModel.load() }

    Box(
        modifier = Modifier
            .fillMaxSize().statusBarsPadding()
            .background(p.bg),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
        // 顶部固定液态玻璃壳（不随内容滚动）
        AppsShellHeader(
            hazeState = hazeState,
            showSearchButton = true,
            onSearch = onOpenDiscover,
            onPublish = { onOpenPublish(null) },
            onOpenCollections = { viewModel.openCollections() },
            onBackToMain = onBackToMain,
            onOpenMall = onOpenMall,
        )
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .hazeSource(hazeState),
        ) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    top = 8.dp,
                    bottom = rememberAppsBottomContentPadding(),
                ),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                // 1. 顶栏标题 + 刷新 + 发布应用（1:1 对标截图 6）
                item {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("我的", color = p.ink, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line.copy(alpha = 0.45f)),
                                modifier = Modifier.clickable { viewModel.load() },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 11.dp, vertical = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Icon(HeikaIcons.Retry, contentDescription = null, tint = p.ink, modifier = Modifier.size(13.dp))
                                    Text("刷新", color = p.ink, fontSize = 12.sp)
                                }
                            }

                        }
                    }
                }

                when {
                    state.loading -> item {
                        Box(Modifier.fillMaxWidth().padding(vertical = 48.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = p.gold, modifier = Modifier.size(28.dp), strokeWidth = 2.5.dp)
                        }
                    }
                    state.error != null -> item {
                        AppsEmptyBlock(state.error ?: "加载失败", "请登录后重试", "重试") { viewModel.load() }
                    }
                    state.workspace?.registered != true -> item {
                        DeveloperOnboardingCard(busy = state.busy) { name, bio, site, email ->
                            viewModel.registerDeveloper(name, bio, site, email)
                        }
                    }
                    else -> {
                        val ws = state.workspace!!
                        val dev = ws.developer!!

                        // 2. 开发者身份与托管空间卡片（1:1 对标截图 6）
                        item {
                            Surface(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                shape = RoundedCornerShape(14.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line.copy(alpha = 0.45f)),
                            ) {
                                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            verticalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            Text(dev.name, color = p.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold, maxLines = 1)
                                            if (dev.verified) AppTier3Badge("✓ 官方认证", accent = p.gold)
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = p.surface2,
                                                border = BorderStroke(0.6.dp, p.line),
                                                modifier = Modifier.clickable { onOpenDeveloperProfile(dev.slug) },
                                            ) {
                                                Text("主页", color = p.ink, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp))
                                            }
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = p.surface2,
                                                border = BorderStroke(0.6.dp, p.line),
                                                modifier = Modifier.clickable { viewModel.setEditProfileOpen(true) },
                                            ) {
                                                Text("编辑", color = p.ink, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp))
                                            }
                                        }
                                    }
                                    HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                    Row(modifier = Modifier.fillMaxWidth()) {
                                        DevStatCol(ws.apps.size.toString(), "应用", Modifier.weight(1f))
                                        DevStatCol(ws.totalViews.toString(), "浏览", Modifier.weight(1f))
                                        DevStatCol(ws.totalAcquisitions.toString(), "获取", Modifier.weight(1f))
                                    }
                                    HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                    val usedMb = ws.storageUsedBytes / (1024f * 1024f)
                                    val quotaGb = (ws.storageQuotaBytes / (1024f * 1024f * 1024f)).coerceAtLeast(1f)
                                    val pct = (ws.storageUsedBytes.toFloat() / ws.storageQuotaBytes.coerceAtLeast(1L).toFloat()).coerceIn(0f, 1f)
                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                            Text("托管空间", color = p.ink2, fontSize = 12.sp)
                                            Text("${String.format("%.0f", usedMb)} MB / ${String.format("%.2f", quotaGb)} GB (${(pct * 100).toInt()}%)", color = p.ink2, fontSize = 12.sp)
                                        }
                                        LinearProgressIndicator(
                                            progress = { pct },
                                            color = p.gold,
                                            trackColor = p.surface3,
                                            gapSize = 0.dp,
                                            drawStopIndicator = {},
                                            modifier = Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(999.dp)),
                                        )
                                    }
                                }
                            }
                        }

                        // 3. 审核动态通知
                        if (ws.reviewNotifications.isNotEmpty()) {
                            item {
                                Surface(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    shape = RoundedCornerShape(14.dp),
                                    color = p.surface,
                                    border = BorderStroke(0.5.dp, p.line.copy(alpha = 0.45f)),
                                ) {
                                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text("审核动态通知", color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                        ws.reviewNotifications.take(4).forEach { note ->
                                            Surface(
                                                shape = RoundedCornerShape(14.dp),
                                                color = p.surface2.copy(alpha = 0.6f),
                                            ) {
                                                Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                        val approved = note.status == "approved"
                                                        AppTier3Badge(
                                                            text = if (approved) "已通过" else note.status,
                                                            accent = if (approved) p.jade else p.gold,
                                                        )
                                                        Text(note.appName, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                                        Text("修订 #${note.revisionNumber}", color = p.ink3, fontSize = 11.sp)
                                                    }
                                                    note.reviewNote?.let {
                                                        Text("审核意见：$it", color = p.ink2, fontSize = 12.sp)
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 4. 数据趋势与版本洞察（1:1 对标截图 6）
                        item {
                            val points = if (state.trendRange == 30) ws.series30d else ws.series7d
                            Surface(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                shape = RoundedCornerShape(14.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line.copy(alpha = 0.45f)),
                            ) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                        Text("数据趋势与版本洞察", color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                            Text("● 浏览", color = p.gold, fontSize = 11.sp)
                                            Text("● 获取", color = p.jade, fontSize = 11.sp)
                                        }
                                    }
                                    HeikaLiquidSegmentedBar(
                                        labels = listOf("7 天", "30 天"),
                                        selectedIndex = if (state.trendRange == 30) 1 else 0,
                                        onSelect = { viewModel.setTrendRange(if (it == 1) 30 else 7) },
                                        hazeState = hazeState,
                                        modifier = Modifier.width(126.dp),
                                        height = 34.dp,
                                        fontSize = 11.sp,
                                    )
                                    if (points.isEmpty() || points.all { it.views == 0 && it.acquisitions == 0 }) {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(p.surface2.copy(alpha = 0.5f))
                                                .padding(vertical = 18.dp, horizontal = 12.dp),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Text("暂无数据", color = p.ink3, fontSize = 12.sp)
                                        }
                                    } else {
                                        DevTrendChart(points = points, gold = p.gold, jade = p.jade, grid = p.line)
                                    }
                                }
                            }
                        }

                        // 5. 我的应用管理
                        item {
                            Surface(
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                shape = RoundedCornerShape(14.dp),
                                color = p.surface,
                                border = BorderStroke(0.5.dp, p.line.copy(alpha = 0.45f)),
                            ) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Text("我的应用 (${ws.apps.size})", color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                    if (ws.apps.isEmpty()) {
                                        Text("暂无应用，点击右上角「+ 发布应用」提交你的第一个作品。", color = p.ink2, fontSize = 12.sp)
                                    } else {
                                        ws.apps.forEachIndexed { idx, item ->
                                            if (idx > 0) HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                            val rev = item.latestRevision
                                            Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(vertical = 4.dp)) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth().clickable { onOpenAppDetail(item.slug) },
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                                ) {
                                                    AppSquircleIcon(rev?.iconUrl, rev?.name ?: item.slug, size = 44.dp)
                                                    Column(modifier = Modifier.weight(1f)) {
                                                        Text(rev?.name ?: item.slug, color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                                                        Text("浏览 ${item.viewCount} · 获取 ${item.acquisitionCount}", color = p.ink3, fontSize = 11.sp)
                                                    }
                                                    AppTier3Badge(
                                                        text = when (item.status) {
                                                            "published" -> "已上架"
                                                            "pending_review" -> "审核中"
                                                            else -> "草稿"
                                                        },
                                                        accent = if (item.status == "published") p.jade else p.gold,
                                                    )
                                                }
                                                Row(
                                                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                ) {
                                                    SmallActionChip("编辑") { onOpenPublish(item.id) }
                                                    if (!item.originalUrl.isNullOrBlank() && item.originalUrl.contains("github.com/")) {
                                                        SmallActionChip("同步新版", color = p.jade) {
                                                            viewModel.syncGithubRelease(rev?.name ?: item.slug, item.originalUrl)
                                                        }
                                                    }
                                                    SmallActionChip("巡检", color = p.jade) {
                                                        viewModel.checkChannelsHealth(item.id)
                                                    }
                                                    if (item.status == "published") {
                                                        SmallActionChip("推送更新", color = p.gold) {
                                                            viewModel.pushUpdateNotice(item.id, rev?.name ?: item.slug)
                                                        }
                                                    }
                                                    SmallActionChip(if (item.status == "published") "下架" else "上架") {
                                                        viewModel.toggleAppStatus(item.id)
                                                    }
                                                    SmallActionChip("转让") { viewModel.setTransferAppId(item.id) }
                                                    SmallActionChip("删除", color = p.danger) { viewModel.deleteApp(item.id) }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // 6. 转让与认领处理
                        if (ws.transfers.isNotEmpty()) {
                            item {
                                Surface(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                                    shape = RoundedCornerShape(14.dp),
                                    color = p.surface,
                                    border = BorderStroke(0.5.dp, p.line.copy(alpha = 0.45f)),
                                ) {
                                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Text("应用转让与认领", color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                        ws.transfers.forEach { tr ->
                                            Surface(
                                                shape = RoundedCornerShape(8.dp),
                                                color = p.surface2,
                                                border = BorderStroke(0.6.dp, p.line),
                                            ) {
                                                Column(modifier = Modifier.fillMaxWidth().padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                                        Text(tr.appName, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                                                        AppTier3Badge(tr.status)
                                                    }
                                                    Text("${tr.fromNickname} → ${tr.toNickname}", color = p.ink2, fontSize = 12.sp)
                                                    if (tr.reason.isNotBlank()) Text(tr.reason, color = p.ink3, fontSize = 11.sp)
                                                    if (tr.status in listOf("pending_recipient", "pending_owner")) {
                                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                            SmallActionChip("同意", color = p.jade) { viewModel.respondTransfer(tr.id, "accept") }
                                                            SmallActionChip("拒绝", color = p.danger) { viewModel.respondTransfer(tr.id, "reject") }
                                                            SmallActionChip("撤回") { viewModel.respondTransfer(tr.id, "cancel") }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        }

        // 编辑开发者资料弹窗
        if (state.editProfileOpen && state.workspace?.developer != null) {
            val dev = state.workspace!!.developer!!
            var name by remember(dev) { mutableStateOf(dev.name) }
            var bio by remember(dev) { mutableStateOf(dev.bio) }
            var site by remember(dev) { mutableStateOf(dev.websiteUrl.orEmpty()) }
            var email by remember { mutableStateOf("") }
            AppsGlassModal(onDismissRequest = { viewModel.setEditProfileOpen(false) }, hazeState = hazeState) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("编辑开发者资料", color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("团队名称") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = bio, onValueChange = { bio = it }, label = { Text("简介") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = site, onValueChange = { site = it }, label = { Text("主页链接") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("联系邮箱（选填）") }, modifier = Modifier.fillMaxWidth())
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        Text("取消", color = p.ink2, modifier = Modifier.clickable { viewModel.setEditProfileOpen(false) }.padding(10.dp))
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = p.gold,
                            modifier = Modifier.clickable(enabled = !state.busy && name.isNotBlank()) {
                                viewModel.registerDeveloper(name.trim(), bio.trim(), site.trim(), email.trim())
                            },
                        ) {
                            Text("保存", color = Color(0xFF0B0C0F), fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp))
                        }
                    }
                }
            }
        }

        // 发起应用转让弹窗
        state.transferAppId?.let { appId ->
            var reason by remember { mutableStateOf("") }
            AppsGlassModal(onDismissRequest = { viewModel.setTransferAppId(null) }, hazeState = hazeState) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("发起应用所有权转让", color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    OutlinedTextField(
                        value = state.transferUserQuery,
                        onValueChange = { viewModel.searchTransferUsers(it) },
                        label = { Text("搜索接收方用户昵称") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = reason,
                        onValueChange = { reason = it },
                        label = { Text("转让说明（选填）") },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    state.transferSearchResults.take(5).forEach { (uid, nick) ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .clickable { viewModel.initiateTransfer(appId, uid, reason) }
                                .padding(10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(nick, color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                            Text("发起转让 →", color = p.gold, fontSize = 12.sp)
                        }
                    }
                }
            }
        }

        if (state.collectionsOpen) {
            AppsCollectionsDialog(
                hazeState = hazeState,
                collections = state.collections,
                busy = state.collectionsBusy,
                onDismiss = { viewModel.closeCollections() },
                onCreate = { viewModel.createCollection(it) },
                onToggleApp = { cid, s -> viewModel.toggleCollectionApp(cid, s) },
                onDelete = { viewModel.deleteCollection(it) },
                onOpenDiscover = onOpenDiscover,
            )
        }
    }
}

@Composable
private fun DeveloperOnboardingCard(
    busy: Boolean,
    onSubmit: (String, String, String, String) -> Unit,
) {
    val p = rememberAppsPalette()
    var name by remember { mutableStateOf("") }
    var bio by remember { mutableStateOf("") }
    var site by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    Surface(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        shape = RoundedCornerShape(14.dp),
        color = p.surface,
        border = BorderStroke(0.7.dp, p.goldLine),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("入驻黑卡开发者中心", color = p.ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            Text("创建你的开发者主页后即可发布应用、上传安装包并查看数据洞察。", color = p.ink2, fontSize = 12.sp)
            OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("开发者 / 团队名称") }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = bio, onValueChange = { bio = it }, label = { Text("一句话简介") }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = site, onValueChange = { site = it }, label = { Text("官网或 GitHub（选填）") }, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("联系邮箱（选填）") }, modifier = Modifier.fillMaxWidth())
            Surface(
                modifier = Modifier.fillMaxWidth().clickable(enabled = !busy && name.isNotBlank()) {
                    onSubmit(name.trim(), bio.trim(), site.trim(), email.trim())
                },
                shape = RoundedCornerShape(8.dp),
                color = p.gold,
            ) {
                Box(modifier = Modifier.padding(vertical = 12.dp), contentAlignment = Alignment.Center) {
                    Text("立即入驻", color = Color(0xFF0B0C0F), fontSize = 14.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
private fun DevStatCol(value: String, label: String, modifier: Modifier = Modifier) {
    val p = rememberAppsPalette()
    Column(modifier = modifier, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(value, color = p.ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
        Text(label, color = p.ink3, fontSize = 11.sp)
    }
}

@Composable
private fun SmallActionChip(label: String, color: Color? = null, onClick: () -> Unit) {
    val p = rememberAppsPalette()
    Surface(
        shape = RoundedCornerShape(6.dp),
        color = p.surface2,
        border = BorderStroke(0.6.dp, p.lineStrong),
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        Text(label, color = color ?: p.ink, fontSize = 11.sp, modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp))
    }
}

@Composable
private fun DevTrendChart(
    points: List<DevAnalyticsPoint>,
    gold: Color,
    jade: Color,
    grid: Color,
) {
    val p = rememberAppsPalette()
    if (points.isEmpty()) {
        Box(modifier = Modifier.fillMaxWidth().height(110.dp), contentAlignment = Alignment.Center) {
            Text("暂无趋势数据", color = p.ink3, fontSize = 12.sp)
        }
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(120.dp),
        ) {
            val maxVal = points.maxOf { maxOf(it.views, it.acquisitions) }.coerceAtLeast(1)
            val w = size.width
            val h = size.height
            (0..2).forEach { i ->
                val y = h * (i / 2f)
                drawLine(grid, Offset(0f, y), Offset(w, y), strokeWidth = 1f)
            }
            val step = if (points.size > 1) w / (points.size - 1) else w
            val viewPath = Path()
            val acqPath = Path()
            points.forEachIndexed { idx, pt ->
                val x = idx * step
                val vy = h - (pt.views.toFloat() / maxVal) * (h * 0.88f) - 4f
                val ay = h - (pt.acquisitions.toFloat() / maxVal) * (h * 0.88f) - 4f
                if (idx == 0) {
                    viewPath.moveTo(x, vy)
                    acqPath.moveTo(x, ay)
                } else {
                    viewPath.lineTo(x, vy)
                    acqPath.lineTo(x, ay)
                }
            }
            drawPath(viewPath, color = gold, style = Stroke(width = 4f, cap = StrokeCap.Round))
            drawPath(acqPath, color = jade, style = Stroke(width = 4f, cap = StrokeCap.Round))
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(points.first().date.takeLast(5), color = p.ink3, fontSize = 10.sp)
            Text(points[points.size / 2].date.takeLast(5), color = p.ink3, fontSize = 10.sp)
            Text(points.last().date.takeLast(5), color = p.ink3, fontSize = 10.sp)
        }
    }
}
