package com.heika.nativeapp.feature.mall

import com.heika.nativeapp.data.HeikaLocale
import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import coil3.compose.AsyncImage
import com.heika.nativeapp.data.StoreEntitlement
import com.heika.nativeapp.data.StoreFileRef
import com.heika.nativeapp.data.StoreOrder
import com.heika.nativeapp.data.StoreProduct
import com.heika.nativeapp.data.StoreRecharge
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.HeikaSpacing
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val Ink = Color(0xFF15171A)
private val Muted = Color(0xFF6E7278)
private val Hairline = Color(0xFFE4E1DA)
private val Paper = Color(0xFFF7F5F0)
private val Accent = Color(0xFF1D4ED8)

private fun points(value: Long) = String.format(Locale.CHINA, "%,d", value)
private fun yuan(cents: Long) = String.format(Locale.CHINA, "¥%.2f", cents / 100.0)

private fun shortDate(raw: String): String = runCatching {
    val parser = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US)
    val date = parser.parse(raw.take(19)) ?: return@runCatching raw.take(10)
    SimpleDateFormat("MM-dd", Locale.CHINA).format(date)
}.getOrDefault(raw.take(10))

private val ORDER_STATUS = mapOf(
    "paid" to HeikaLocale.t("已支付"), "delivered" to HeikaLocale.t("已交付"), "delivery_failed" to HeikaLocale.t("交付失败"),
    "refunding" to HeikaLocale.t("退款中"), "refunded" to HeikaLocale.t("已退款"), "canceled" to HeikaLocale.t("已取消"), "closed" to HeikaLocale.t("已关闭"),
)
private val RECHARGE_STATUS = mapOf(
    "pending" to HeikaLocale.t("待支付"), "submitted" to HeikaLocale.t("待核实"), "approved" to HeikaLocale.t("已到账"), "rejected" to HeikaLocale.t("已驳回"),
    "need_more" to HeikaLocale.t("需补充"), "amount_mismatch" to HeikaLocale.t("金额不符"), "refund_pending" to HeikaLocale.t("退款处理中"),
    "refunded" to HeikaLocale.t("已退款"), "canceled" to HeikaLocale.t("已取消"), "expired" to HeikaLocale.t("已过期"),
)
private val WITHDRAW_STATUS = mapOf(
    "pending" to HeikaLocale.t("待审核"), "approved" to HeikaLocale.t("已通过"), "paying" to HeikaLocale.t("付款中"), "paid" to HeikaLocale.t("已付款"),
    "rejected" to HeikaLocale.t("已拒绝"), "failed" to HeikaLocale.t("付款失败"), "canceled" to HeikaLocale.t("已取消"),
)

@Composable
fun MallScreen(onBack: () -> Unit, viewModel: MallViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current
    var searching by remember { mutableStateOf(false) }
    var searchDraft by remember { mutableStateOf("") }

    LaunchedEffect(Unit) { viewModel.start() }
    LaunchedEffect(state.notice) {
        state.notice?.let {
            val warn = listOf(HeikaLocale.t("失败"), HeikaLocale.t("不能"), HeikaLocale.t("不足"), HeikaLocale.t("请先"), HeikaLocale.t("无效")).any(it::contains)
            HeikaNoticeBus.show(it, if (warn) HeikaNoticeKind.WARNING else HeikaNoticeKind.INFO)
            viewModel.consumeNotice()
        }
    }

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().height(HeikaSpacing.headerHeight).padding(horizontal = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = { if (state.detail != null) viewModel.closeDetail() else onBack() }, modifier = Modifier.size(44.dp)) {
                    Icon(HeikaIcons.Back, HeikaLocale.t("返回"), Modifier.size(22.dp), tint = MaterialTheme.colorScheme.onBackground)
                }
                Column(Modifier.weight(1f)) {
                    Text("HEIKA STORE", color = MaterialTheme.colorScheme.onBackground, fontSize = 15.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.6.sp)
                    Text(HeikaLocale.t("创作者商店"), color = Muted, fontSize = 9.sp, letterSpacing = 1.2.sp)
                }
                state.wallet?.let { wallet ->
                    Row(
                        Modifier.clip(RoundedCornerShape(50)).background(MaterialTheme.colorScheme.primary.copy(alpha = .10f))
                            .clickable { viewModel.switchTab(MallTab.Personal) }.padding(horizontal = 11.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Icon(HeikaIcons.Bag, null, Modifier.size(13.dp), tint = MaterialTheme.colorScheme.primary)
                        Text(points(wallet.total), color = MaterialTheme.colorScheme.primary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                IconButton(onClick = { searching = !searching }, modifier = Modifier.size(44.dp)) {
                    Icon(HeikaIcons.Search, HeikaLocale.t("搜索商品"), Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }

            if (searching) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp)
                        .clip(RoundedCornerShape(12.dp)).background(Paper).padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(HeikaIcons.Search, null, Modifier.size(16.dp), tint = Muted)
                    Spacer(Modifier.width(8.dp))
                    Box(Modifier.weight(1f)) {
                        if (searchDraft.isBlank()) Text(HeikaLocale.t("搜索商品、作者或关键词"), color = Muted, fontSize = 13.sp)
                        BasicTextField(
                            value = searchDraft,
                            onValueChange = { searchDraft = it.take(40); viewModel.setQuery(it) },
                            singleLine = true,
                            textStyle = TextStyle(color = Ink, fontSize = 13.sp, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
                            cursorBrush = SolidColor(Accent),
                        )
                    }
                    if (searchDraft.isNotBlank()) TextButton(onClick = { searchDraft = ""; viewModel.setQuery(""); viewModel.submitSearch() }) { Text(HeikaLocale.t("清空"), fontSize = 12.sp) }
                    TextButton(onClick = { viewModel.submitSearch() }) { Text(HeikaLocale.t("搜索"), fontSize = 12.sp) }
                }
            }

            if (state.detail == null) MallTabs(state.tab) { viewModel.switchTab(it) }

            when {
                state.detail != null -> ProductDetailView(
                    state = state,
                    onBack = { viewModel.closeDetail() },
                    onPurchase = { viewModel.purchase() },
                    onFavorite = { viewModel.toggleFavorite() },
                    onDownload = { id, index -> viewModel.downloadUrl(id, index) { url -> openUrl(context, url) } },
                    onOpenProduct = { viewModel.openProduct(it) },
                )
                state.detailLoading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.primary)
                        Text(HeikaLocale.t("正在打开商品…"), color = Muted, fontSize = 12.sp)
                    }
                }
                state.tab == MallTab.Discover -> DiscoverView(state, viewModel)
                state.tab == MallTab.Personal -> PersonalView(state, viewModel, onOpenProduct = { viewModel.openProduct(it) })
                else -> CreatorView(state, viewModel)
            }
        }

        if (state.busy) {
            Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = .18f)), contentAlignment = Alignment.Center) {
                Row(
                    Modifier.clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surface).padding(horizontal = 18.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                    Text(state.busyLabel ?: HeikaLocale.t("处理中"), fontSize = 13.sp)
                }
            }
        }
    }
}

@Composable
private fun MallTabs(active: MallTab, onSelect: (MallTab) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(18.dp)) {
        listOf(MallTab.Discover to HeikaLocale.t("发现"), MallTab.Personal to HeikaLocale.t("我的"), MallTab.Creator to HeikaLocale.t("创作者")).forEach { (tab, label) ->
            Column(Modifier.clickable { onSelect(tab) }.padding(vertical = 7.dp)) {
                Text(
                    label,
                    color = if (active == tab) MaterialTheme.colorScheme.onBackground else Muted,
                    fontSize = 13.sp,
                    fontWeight = if (active == tab) FontWeight.SemiBold else FontWeight.Normal,
                )
                Spacer(Modifier.height(5.dp))
                Box(Modifier.width(16.dp).height(2.dp).background(if (active == tab) Ink else Color.Transparent))
            }
        }
    }
}

@Composable
private fun DiscoverView(state: MallUiState, viewModel: MallViewModel) {
    val home = state.home
    if (state.loading && home == null) {
        Column(Modifier.fillMaxSize().padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            repeat(3) { Box(Modifier.fillMaxWidth().height(if (it == 0) 150.dp else 86.dp).clip(RoundedCornerShape(14.dp)).background(Paper)) }
        }
        return
    }
    if (home == null && state.error != null) {
        Column(Modifier.fillMaxSize().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Text(HeikaLocale.t("商城暂时打不开"), fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
            Spacer(Modifier.height(8.dp))
            Text(state.error, color = Muted, fontSize = 12.sp, textAlign = TextAlign.Center)
            Spacer(Modifier.height(14.dp))
            TextButton(onClick = { viewModel.loadHome(force = true) }) { Text(HeikaLocale.t("重试")) }
        }
        return
    }
    val data = home ?: return

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 28.dp)) {
        item {
            LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                item { StoreChip(HeikaLocale.t("全部"), state.category == "all") { viewModel.selectCategory("all") } }
                items(data.categories, key = { it.id }) { category ->
                    StoreChip(category.name, state.category == category.slug) { viewModel.selectCategory(category.slug) }
                }
            }
        }
        if (data.featured.isNotEmpty()) {
            item { SectionHead(HeikaLocale.t("本期精选"), "EDITOR'S PICK") }
            item {
                val hero = data.featured.first()
                HeroCard(hero) { viewModel.openProduct(hero.id) }
            }
            if (data.featured.size > 1) {
                item {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        data.featured.drop(1).take(2).forEach { product ->
                            Column(Modifier.weight(1f)) {
                                StoreCover(product.coverUrl, product.kindLabel, Modifier.fillMaxWidth().height(96.dp), 12)
                                Spacer(Modifier.height(6.dp))
                                Text(product.title, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.Medium)
                                Text(if (product.isFree) HeikaLocale.t("免费") else HeikaLocale.t("${points(product.pricePoints)} 积分"), color = Muted, fontSize = 11.sp)
                            }
                        }
                    }
                }
            }
        }

        item {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(HeikaLocale.t("全部商品"), fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Text(HeikaLocale.t("${data.total} 件"), color = Muted, fontSize = 11.sp)
            }
        }
        item {
            LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("featured" to HeikaLocale.t("推荐"), "new" to HeikaLocale.t("最新"), "price_asc" to HeikaLocale.t("价格从低到高"), "price_desc" to HeikaLocale.t("价格从高到低")).forEach { (key, label) ->
                    item { StoreChip(label, state.sort == key, small = true) { viewModel.selectSort(key) } }
                }
            }
        }
        if (data.products.isEmpty()) {
            item {
                Column(Modifier.fillMaxWidth().padding(40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(HeikaIcons.Bag, null, Modifier.size(28.dp), tint = Muted)
                    Spacer(Modifier.height(10.dp))
                    Text(if (state.query.isBlank()) HeikaLocale.t("还没有上架的商品") else HeikaLocale.t("没有找到相关商品"), fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    Text(HeikaLocale.t("创作者上架并通过审核后会出现在这里。"), color = Muted, fontSize = 11.sp)
                }
            }
        } else {
            items(data.products.chunked(2), key = { it.joinToString("-") { p -> p.id } }) { row ->
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 7.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { product -> ProductCard(product, Modifier.weight(1f)) { viewModel.openProduct(product.id) } }
                    if (row.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
        if (data.hasMore) {
            item {
                Box(Modifier.fillMaxWidth().padding(vertical = 12.dp), contentAlignment = Alignment.Center) {
                    TextButton(onClick = { viewModel.loadMore() }) {
                        if (state.loadingMore) CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 2.dp) else Text(HeikaLocale.t("加载更多"))
                    }
                }
            }
        }
        item {
            Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp)) {
                Box(Modifier.fillMaxWidth().height(1.dp).background(Hairline))
                Spacer(Modifier.height(10.dp))
                Text(
                    if (data.settings?.testMode != false) HeikaLocale.t("当前为测试模式：积分与订单走完整账本，但不产生真实收款。充值需人工核实后入账。")
                    else "充值到账后积分可用于购买；创作者收益按结算周期转为可提现，提现由人工付款。",
                    color = Muted, fontSize = 10.sp, lineHeight = 16.sp,
                )
            }
        }
    }
}

@Composable
private fun SectionHead(title: String, latin: String) {
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 8.dp), verticalAlignment = Alignment.Bottom) {
        Text(title, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
        Text(latin, color = Muted, fontSize = 8.sp, letterSpacing = 1.2.sp)
    }
}

@Composable
private fun StoreChip(label: String, active: Boolean, small: Boolean = false, onClick: () -> Unit) {
    Text(
        label,
        Modifier.clip(RoundedCornerShape(50))
            .background(if (active) Ink else Color.Transparent)
            .border(.7.dp, if (active) Ink else Hairline, RoundedCornerShape(50))
            .clickable(onClick = onClick)
            .padding(horizontal = if (small) 11.dp else 13.dp, vertical = if (small) 5.dp else 7.dp),
        color = if (active) Color.White else Muted,
        fontSize = if (small) 10.sp else 12.sp,
    )
}

@Composable
private fun StoreCover(url: String?, label: String, modifier: Modifier, radius: Int) {
    Box(modifier.clip(RoundedCornerShape(radius.dp)).background(Paper), contentAlignment = Alignment.Center) {
        if (!url.isNullOrBlank()) {
            AsyncImage(model = url, contentDescription = null, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        } else {
            Text(label.take(2), color = Muted, fontSize = 13.sp, letterSpacing = 1.sp)
        }
        Text(
            label,
            Modifier.align(Alignment.TopStart).padding(7.dp).clip(RoundedCornerShape(50)).background(Color.White.copy(alpha = .88f))
                .padding(horizontal = 7.dp, vertical = 3.dp),
            color = Ink, fontSize = 8.sp, letterSpacing = .6.sp,
        )
    }
}

@Composable
private fun HeroCard(product: StoreProduct, onClick: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp).clip(RoundedCornerShape(18.dp)).background(Ink).clickable(onClick = onClick)) {
        Box(Modifier.fillMaxWidth().height(168.dp)) {
            if (!product.coverUrl.isNullOrBlank()) AsyncImage(product.coverUrl, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            else Box(Modifier.fillMaxSize().background(Color(0xFF23262B)), contentAlignment = Alignment.Center) {
                Text("HEIKA", color = Color.White.copy(alpha = .35f), fontSize = 22.sp, letterSpacing = 5.sp)
            }
        }
        Column(Modifier.padding(16.dp)) {
            Text(product.kindLabel.uppercase(), color = Color(0xFFD0B571), fontSize = 8.sp, letterSpacing = 1.4.sp)
            Spacer(Modifier.height(6.dp))
            Text(product.title, color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.SemiBold, lineHeight = 25.sp)
            product.summary?.let {
                Spacer(Modifier.height(6.dp))
                Text(it, color = Color.White.copy(alpha = .62f), fontSize = 11.sp, lineHeight = 17.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(if (product.isFree) HeikaLocale.t("免费获取") else HeikaLocale.t("${points(product.pricePoints)} 积分"), color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(HeikaLocale.t("查看"), color = Color.White.copy(alpha = .8f), fontSize = 11.sp)
                    Icon(HeikaIcons.Forward, null, Modifier.size(13.dp), tint = Color.White.copy(alpha = .8f))
                }
            }
        }
    }
}

@Composable
private fun ProductCard(product: StoreProduct, modifier: Modifier, onClick: () -> Unit) {
    Column(modifier.clip(RoundedCornerShape(14.dp)).clickable(onClick = onClick)) {
        StoreCover(product.coverUrl, product.kindLabel, Modifier.fillMaxWidth().height(150.dp), 14)
        Spacer(Modifier.height(7.dp))
        Text(product.title, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis, lineHeight = 18.sp)
        Spacer(Modifier.height(3.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(if (product.isFree) HeikaLocale.t("免费") else HeikaLocale.t("${points(product.pricePoints)} 积分"), color = Accent, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            if (product.soldOut) {
                Spacer(Modifier.width(6.dp))
                Text(HeikaLocale.t("已售罄"), color = Muted, fontSize = 9.sp)
            }
        }
    }
}

@Composable
private fun ProductDetailView(
    state: MallUiState,
    onBack: () -> Unit,
    onPurchase: () -> Unit,
    onFavorite: () -> Unit,
    onDownload: (String, Int) -> Unit,
    onOpenProduct: (String) -> Unit,
) {
    val detail = state.detail ?: return
    val product = detail.product
    val context = LocalContext.current
    Box(Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 96.dp)) {
            item {
                Box(Modifier.fillMaxWidth().height(250.dp)) {
                    if (!product.coverUrl.isNullOrBlank()) AsyncImage(product.coverUrl, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                    else Box(Modifier.fillMaxSize().background(Paper), contentAlignment = Alignment.Center) {
                        Text("HEIKA STORE", color = Muted, fontSize = 18.sp, letterSpacing = 4.sp)
                    }
                    Row(Modifier.fillMaxWidth().padding(10.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        RoundIconButton(HeikaIcons.Back) { onBack() }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            RoundIconButton(if (detail.favorited) HeikaIcons.StarFilled else HeikaIcons.StarOutline) { onFavorite() }
                            RoundIconButton(HeikaIcons.Share) {
                                val link = "https://heika.cloud/store/${product.id}"
                                runCatching {
                                    context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                                        type = "text/plain"; putExtra(Intent.EXTRA_TEXT, "${product.title}\n$link")
                                    }, HeikaLocale.t("分享商品")))
                                }
                            }
                        }
                    }
                }
            }
            item {
                Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 16.dp)) {
                    Text(product.kindLabel.uppercase(), color = Muted, fontSize = 8.sp, letterSpacing = 1.4.sp)
                    Spacer(Modifier.height(7.dp))
                    Text(product.title, fontSize = 24.sp, fontWeight = FontWeight.SemiBold, lineHeight = 31.sp)
                    product.summary?.let {
                        Spacer(Modifier.height(8.dp))
                        Text(it, color = Muted, fontSize = 12.sp, lineHeight = 19.sp)
                    }
                    Spacer(Modifier.height(12.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            detail.creatorName.ifBlank { HeikaLocale.t("HEIKA 创作者") },
                            fontSize = 11.sp, color = Muted,
                            modifier = Modifier.clip(RoundedCornerShape(50)).background(Paper).padding(horizontal = 9.dp, vertical = 4.dp),
                        )
                        if (detail.creatorOfficial) {
                            Spacer(Modifier.width(5.dp))
                            Text(HeikaLocale.t("官方"), fontSize = 8.sp, color = Accent, modifier = Modifier.clip(RoundedCornerShape(50)).border(.7.dp, Accent.copy(alpha = .4f), RoundedCornerShape(50)).padding(horizontal = 6.dp, vertical = 2.dp))
                        }
                        Spacer(Modifier.weight(1f))
                        Text("v${product.version}", color = Muted, fontSize = 10.sp)
                    }
                }
            }
            item {
                Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp)) {
                    Box(Modifier.fillMaxWidth().height(1.dp).background(Hairline))
                    Row(Modifier.fillMaxWidth().padding(vertical = 13.dp), verticalAlignment = Alignment.Bottom) {
                        Text(if (product.isFree) HeikaLocale.t("免费") else points(product.pricePoints), fontSize = 26.sp, fontWeight = FontWeight.Bold, color = Ink)
                        if (!product.isFree) Text(HeikaLocale.t(" 积分"), fontSize = 12.sp, color = Muted, modifier = Modifier.padding(bottom = 4.dp))
                        Spacer(Modifier.weight(1f))
                        Text(HeikaLocale.t("约 ${yuan(product.pricePoints * 100L / (detail.settings?.pointsPerYuan ?: 100).coerceAtLeast(1))}"), color = Muted, fontSize = 11.sp)
                    }
                    Box(Modifier.fillMaxWidth().height(1.dp).background(Hairline))
                }
            }
            item {
                Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 14.dp)) {
                    Text(HeikaLocale.t("包含内容"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(8.dp))
                    MetaRow(HeikaLocale.t("交付方式"), when (product.deliveryType) { "file" -> "文件下载"; "link" -> "站内链接"; "membership" -> "会员权益"; "external" -> "外部交易"; else -> "站内正文" })
                    MetaRow(HeikaLocale.t("资源文件"), if (product.fileCount > 0) "${product.fileCount} 个文件" else "无附件")
                    MetaRow(HeikaLocale.t("限购"), HeikaLocale.t("${product.purchaseLimit} 份 / 人"))
                    MetaRow(HeikaLocale.t("上架时间"), product.publishedAt?.let(::shortDate) ?: HeikaLocale.t("未上架"))
                    product.stock?.let { MetaRow(HeikaLocale.t("剩余库存"), HeikaLocale.t("$it 份")) }
                }
            }
            val contentText = detail.content
            if (!contentText.isNullOrBlank()) {
                item {
                    Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 8.dp)) {
                        Text(HeikaLocale.t("已购内容"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(8.dp))
                        Text(contentText, fontSize = 13.sp, lineHeight = 21.sp)
                    }
                }
            }
            if (detail.files.isNotEmpty()) {
                item {
                    Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 8.dp)) {
                        Text(HeikaLocale.t("资源文件"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(8.dp))
                        detail.files.forEachIndexed { index, file ->
                            FileRow(file, owned = detail.owned) { detail.entitlementId?.let { onDownload(it, index) } }
                        }
                    }
                }
            }
            product.previewText?.let { preview ->
                item {
                    Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 10.dp)) {
                        Text(HeikaLocale.t("免费预览"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(8.dp))
                        Text(preview, fontSize = 12.sp, lineHeight = 20.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            item {
                Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 10.dp)) {
                    Text(HeikaLocale.t("商品介绍"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(8.dp))
                    Text(product.summary ?: HeikaLocale.t("创作者暂未填写详细介绍。"), fontSize = 12.sp, lineHeight = 20.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            product.license?.let {
                item {
                    Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 8.dp)) {
                        Text(HeikaLocale.t("使用授权"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(6.dp))
                        Text(it, fontSize = 11.sp, lineHeight = 18.sp, color = Muted)
                    }
                }
            }
            product.afterSales?.let {
                item {
                    Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 8.dp)) {
                        Text(HeikaLocale.t("售后说明"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(6.dp))
                        Text(it, fontSize = 11.sp, lineHeight = 18.sp, color = Muted)
                    }
                }
            }
            product.updateNotes?.let {
                item {
                    Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 8.dp)) {
                        Text(HeikaLocale.t("更新说明"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(6.dp))
                        Text(it, fontSize = 11.sp, lineHeight = 18.sp, color = Muted)
                    }
                }
            }
            if (detail.related.isNotEmpty()) {
                item {
                    Column(Modifier.fillMaxWidth().padding(top = 14.dp)) {
                        Text(HeikaLocale.t("相关推荐"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 18.dp))
                        Spacer(Modifier.height(8.dp))
                        LazyRow(contentPadding = PaddingValues(horizontal = 18.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            items(detail.related, key = { it.id }) { related ->
                                Column(Modifier.width(132.dp).clickable { onOpenProduct(related.id) }) {
                                    StoreCover(related.coverUrl, related.kindLabel, Modifier.fillMaxWidth().height(92.dp), 12)
                                    Spacer(Modifier.height(5.dp))
                                    Text(related.title, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(if (related.isFree) HeikaLocale.t("免费") else HeikaLocale.t("${points(related.pricePoints)} 积分"), color = Muted, fontSize = 10.sp)
                                }
                            }
                        }
                    }
                }
            }
            item {
                Text(
                    HeikaLocale.t("购买即表示同意《HEIKA 商城服务条款》。数字内容交付后除质量问题外不支持无理由退款；测试模式下不产生真实收款。"),
                    color = Muted, fontSize = 9.sp, lineHeight = 15.sp, modifier = Modifier.padding(18.dp),
                )
            }
        }

        Row(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(horizontal = 12.dp, vertical = 12.dp)
                .clip(RoundedCornerShape(18.dp)).background(MaterialTheme.colorScheme.surface).border(.7.dp, Hairline, RoundedCornerShape(18.dp))
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(if (product.isFree) HeikaLocale.t("免费") else HeikaLocale.t("${points(product.pricePoints)} 积分"), fontSize = 15.sp, fontWeight = FontWeight.Bold)
                Text(
                    when {
                        detail.owned -> HeikaLocale.t("已拥有，可在「我的」查看")
                        product.creatorId == state.accountId -> HeikaLocale.t("这是你发布的商品")
                        product.soldOut -> HeikaLocale.t("已售罄")
                        else -> HeikaLocale.t("购买后立即加入已购")
                    },
                    color = Muted, fontSize = 10.sp,
                )
            }
            val mine = product.creatorId == state.accountId
            val enabled = !state.busy && !detail.owned && !product.soldOut && !mine
            Text(
                when {
                    detail.owned -> HeikaLocale.t("查看已购")
                    mine -> HeikaLocale.t("管理商品")
                    product.soldOut -> HeikaLocale.t("已售罄")
                    product.isFree -> HeikaLocale.t("免费获取")
                    else -> HeikaLocale.t("积分购买")
                },
                Modifier.clip(RoundedCornerShape(12.dp))
                    .background(if (enabled || detail.owned || mine) Ink else Hairline)
                    .clickable(enabled = enabled || detail.owned || mine) {
                        when {
                            detail.owned -> HeikaNoticeBus.show(HeikaLocale.t("已购内容在「我的」中查看"))
                            mine -> HeikaNoticeBus.show(HeikaLocale.t("请到「创作者」中管理商品"))
                            else -> onPurchase()
                        }
                    }
                    .padding(horizontal = 18.dp, vertical = 11.dp),
                color = if (enabled || detail.owned || mine) Color.White else Muted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

@Composable
private fun RoundIconButton(icon: androidx.compose.ui.graphics.vector.ImageVector, onClick: () -> Unit) {
    Box(
        Modifier.size(38.dp).clip(CircleShape).background(Color.White.copy(alpha = .9f)).clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, null, Modifier.size(18.dp), tint = Ink) }
}

@Composable
private fun MetaRow(label: String, value: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        Text(label, color = Muted, fontSize = 11.sp, modifier = Modifier.width(76.dp))
        Text(value, fontSize = 11.sp)
    }
}

@Composable
private fun FileRow(file: StoreFileRef, owned: Boolean, onDownload: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 5.dp).clip(RoundedCornerShape(10.dp)).background(Paper)
            .clickable(enabled = owned, onClick = onDownload).padding(horizontal = 11.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(if (owned) HeikaIcons.Download else HeikaIcons.Locked, null, Modifier.size(15.dp), tint = if (owned) Accent else Muted)
        Spacer(Modifier.width(8.dp))
        Column(Modifier.weight(1f)) {
            Text(file.name, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(if (file.size > 0) "${file.size / 1024} KB" else HeikaLocale.t("资源文件"), color = Muted, fontSize = 9.sp)
        }
        Text(if (owned) HeikaLocale.t("下载") else HeikaLocale.t("购买后可用"), color = if (owned) Accent else Muted, fontSize = 10.sp)
    }
}

@Composable
private fun PersonalView(state: MallUiState, viewModel: MallViewModel, onOpenProduct: (String) -> Unit) {
    if (!state.signedIn) {
        EmptyState(HeikaLocale.t("登录后查看商城"), HeikaLocale.t("购物积分、已购资源与订单都会保存在账号里。"))
        return
    }
    var tab by remember { mutableStateOf("owned") }
    var rechargeOpen by remember { mutableStateOf(false) }
    var refundTarget by remember { mutableStateOf<StoreOrder?>(null) }
    var refundReason by remember { mutableStateOf("") }

    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 28.dp)) {
        item {
            Column(Modifier.fillMaxWidth().padding(16.dp).clip(RoundedCornerShape(18.dp)).background(Ink).padding(18.dp)) {
                Text(HeikaLocale.t("购物积分"), color = Color.White.copy(alpha = .55f), fontSize = 9.sp, letterSpacing = 1.2.sp)
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(points(state.wallet?.total ?: 0), color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.Bold)
                    Text(HeikaLocale.t(" 分"), color = Color.White.copy(alpha = .5f), fontSize = 12.sp, modifier = Modifier.padding(bottom = 6.dp))
                    Spacer(Modifier.weight(1f))
                    Text(HeikaLocale.t("约 ${yuan(((state.wallet?.total ?: 0) * 100L) / (state.wallet?.pointsPerYuan ?: 100).coerceAtLeast(1))}"), color = Color.White.copy(alpha = .7f), fontSize = 12.sp)
                }
                Spacer(Modifier.height(4.dp))
                Text(HeikaLocale.t("实付 ${points(state.wallet?.paid ?: 0)} · 赠送 ${points(state.wallet?.gift ?: 0)}"), color = Color.White.copy(alpha = .45f), fontSize = 10.sp)
                Spacer(Modifier.height(14.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(HeikaLocale.t("充值"), Modifier.clip(RoundedCornerShape(10.dp)).background(Color.White).clickable { rechargeOpen = true }.padding(horizontal = 16.dp, vertical = 8.dp), color = Ink, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                    Text(HeikaLocale.t("刷新"), Modifier.clip(RoundedCornerShape(10.dp)).border(.7.dp, Color.White.copy(alpha = .25f), RoundedCornerShape(10.dp)).clickable { viewModel.loadPersonal() }.padding(horizontal = 16.dp, vertical = 8.dp), color = Color.White.copy(alpha = .8f), fontSize = 11.sp)
                }
            }
        }
        item {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("owned" to HeikaLocale.t("已购"), "orders" to HeikaLocale.t("订单"), "recharges" to HeikaLocale.t("充值"), "favorites" to HeikaLocale.t("收藏")).forEach { (key, label) ->
                    StoreChip(label, tab == key, small = true) { tab = key }
                }
            }
        }
        when (tab) {
            "owned" -> {
                if (state.entitlements.isEmpty()) item { EmptyStateCompact(HeikaLocale.t("还没有已购资源"), HeikaLocale.t("购买成功后可在这里随时访问。")) }
                else items(state.entitlements, key = { it.id }) { item -> EntitlementCard(item, viewModel) }
            }
            "orders" -> {
                if (state.orders.isEmpty()) item { EmptyStateCompact(HeikaLocale.t("还没有订单"), HeikaLocale.t("购买记录会保存在这里。")) }
                else items(state.orders, key = { it.id }) { order -> OrderCard(order) { refundTarget = order; refundReason = "" } }
            }
            "recharges" -> {
                if (state.recharges.isEmpty()) item { EmptyStateCompact(HeikaLocale.t("还没有充值记录"), HeikaLocale.t("充值到账后积分可用于购买资源。")) }
                else items(state.recharges, key = { it.id }) { item -> RechargeCard(item) }
            }
            "favorites" -> {
                if (state.favorites.isEmpty()) item { EmptyStateCompact(HeikaLocale.t("还没有收藏"), HeikaLocale.t("在商品页点收藏，方便下次找到。")) }
                else items(state.favorites.chunked(2), key = { it.joinToString("-") { p -> p.id } }) { row ->
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        row.forEach { product -> ProductCard(product, Modifier.weight(1f)) { onOpenProduct(product.id) } }
                        if (row.size == 1) Spacer(Modifier.weight(1f))
                    }
                }
            }
        }
    }

    if (rechargeOpen) RechargeDialog(state, viewModel, onClose = { rechargeOpen = false })
    refundTarget?.let { order ->
        HeikaAlertDialog(
            onDismissRequest = { refundTarget = null },
            title = { Text(HeikaLocale.t("申请退款")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(HeikaLocale.t("订单 ${order.orderNo} · ${points(order.totalPoints)} 积分"), color = Muted, fontSize = 11.sp)
                    FieldBox(HeikaLocale.t("退款原因（至少 3 个字）"), refundReason) { refundReason = it.take(200) }
                    Text(HeikaLocale.t("提交后由人工审核；退款成功后权益会同时收回。"), color = Muted, fontSize = 10.sp, lineHeight = 15.sp)
                }
            },
            dismissButton = { TextButton(onClick = { refundTarget = null }) { Text(HeikaLocale.t("取消")) } },
            confirmButton = {
                TextButton(enabled = refundReason.trim().length >= 3, onClick = {
                    viewModel.requestRefund(order.id, refundReason); refundTarget = null
                }) { Text(HeikaLocale.t("提交申请")) }
            },
        )
    }
}

@Composable
private fun EntitlementCard(item: StoreEntitlement, viewModel: MallViewModel) {
    val context = LocalContext.current
    var expanded by remember(item.id) { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).clip(RoundedCornerShape(14.dp)).border(.7.dp, Hairline, RoundedCornerShape(14.dp)).padding(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(44.dp).clip(RoundedCornerShape(10.dp)).background(Paper), contentAlignment = Alignment.Center) {
                val coverUrl = item.product?.coverUrl
                if (!coverUrl.isNullOrBlank()) AsyncImage(coverUrl, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                else Icon(HeikaIcons.Bag, null, Modifier.size(18.dp), tint = Muted)
            }
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(item.product?.title ?: HeikaLocale.t("已购资源"), fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(HeikaLocale.t("获得于 ${shortDate(item.grantedAt)} · ${item.files.size} 个文件"), color = Muted, fontSize = 10.sp)
            }
            if (item.content != null) TextButton(onClick = { expanded = !expanded }) { Text(if (expanded) HeikaLocale.t("收起") else HeikaLocale.t("查看"), fontSize = 11.sp) }
        }
        val itemContent = item.content
        if (expanded && itemContent != null) {
            Spacer(Modifier.height(8.dp))
            Text(itemContent, fontSize = 12.sp, lineHeight = 19.sp)
        }
        if (item.files.isNotEmpty()) {
            Spacer(Modifier.height(8.dp))
            item.files.forEachIndexed { index, file ->
                FileRow(file, owned = true) { viewModel.downloadUrl(item.id, index) { url -> openUrl(context, url) } }
            }
        }
    }
}

@Composable
private fun OrderCard(order: StoreOrder, onRefund: () -> Unit) {
    var expanded by remember(order.id) { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).clip(RoundedCornerShape(14.dp)).background(Paper).padding(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(order.orderNo, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                Text(HeikaLocale.t("${shortDate(order.createdAt)} · ${points(order.totalPoints)} 积分"), color = Muted, fontSize = 10.sp)
            }
            Text(ORDER_STATUS[order.status] ?: order.status, fontSize = 10.sp, color = if (order.status == "refunded") Muted else Accent)
        }
        com.heika.nativeapp.ui.HeikaExpandable(visible = expanded) {
            Column {
                Spacer(Modifier.height(8.dp))
                order.items.forEach { item ->
                    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
                        Text(item.title, fontSize = 11.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${item.pricePoints} × ${item.quantity}", color = Muted, fontSize = 10.sp)
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = { expanded = !expanded }) { Text(if (expanded) HeikaLocale.t("收起明细") else HeikaLocale.t("查看明细"), fontSize = 10.sp) }
            Spacer(Modifier.weight(1f))
            if (listOf("paid", "delivered", "delivery_failed").contains(order.status)) {
                TextButton(onClick = onRefund) { Text(HeikaLocale.t("申请退款"), fontSize = 10.sp) }
            }
        }
    }
}

@Composable
private fun RechargeCard(item: StoreRecharge) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).clip(RoundedCornerShape(14.dp)).border(.7.dp, Hairline, RoundedCornerShape(14.dp)).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(item.orderNo, fontSize = 11.sp, fontWeight = FontWeight.Medium)
            Text(HeikaLocale.t("${yuan(item.amountCents)} · +${points(item.points)} 积分"), color = Muted, fontSize = 10.sp)
            item.reviewNote?.let { Text(it, color = Muted, fontSize = 9.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
        Text(RECHARGE_STATUS[item.status] ?: item.status, fontSize = 10.sp, color = if (item.status == "approved") Accent else Muted)
    }
}

@Composable
private fun RechargeDialog(state: MallUiState, viewModel: MallViewModel, onClose: () -> Unit) {
    val settings = state.home?.settings
    val preset = listOf(5L, 10L, 20L, 30L, 50L, 100L)
    var amount by remember { mutableStateOf(10L) }
    var custom by remember { mutableStateOf("") }
    var channelId by remember { mutableStateOf(state.channels.firstOrNull()?.id ?: "") }
    var created by remember { mutableStateOf<StoreRecharge?>(null) }
    var txn by remember { mutableStateOf("") }

    HeikaAlertDialog(
        onDismissRequest = onClose,
        title = { Text(if (created == null) HeikaLocale.t("充值积分") else HeikaLocale.t("提交付款凭证")) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                val order = created
                if (order == null) {
                    Text(HeikaLocale.t("1 元 = ${settings?.pointsPerYuan ?: 100} 积分。测试模式下不会产生真实收款。"), color = Muted, fontSize = 10.sp, lineHeight = 16.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        preset.take(3).forEach { value -> StoreChip("¥$value", amount == value && custom.isBlank(), small = true) { amount = value; custom = "" } }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        preset.drop(3).forEach { value -> StoreChip("¥$value", amount == value && custom.isBlank(), small = true) { amount = value; custom = "" } }
                    }
                    FieldBox(HeikaLocale.t("自定义金额（元）"), custom) { custom = it.filter { c -> c.isDigit() || c == '.' }.take(8) }
                    Text(HeikaLocale.t("支付方式"), fontSize = 11.sp, fontWeight = FontWeight.Medium)
                    if (state.channels.isEmpty()) {
                        Text(HeikaLocale.t("暂未配置支付渠道，请联系管理员。"), color = Muted, fontSize = 10.sp)
                    } else {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            state.channels.take(3).forEach { channel -> StoreChip(channel.name, channelId == channel.id, small = true) { channelId = channel.id } }
                        }
                        val selected = state.channels.find { it.id == channelId }
                        selected?.instructions?.let { Text(it, color = Muted, fontSize = 9.sp, lineHeight = 14.sp) }
                        selected?.accountInfo?.let { Text(HeikaLocale.t("收款信息：$it"), color = Muted, fontSize = 9.sp) }
                    }
                } else {
                    Text(HeikaLocale.t("充值单 ${order.orderNo}"), fontSize = 11.sp, fontWeight = FontWeight.Medium)
                    Text(HeikaLocale.t("应付 ${yuan(order.amountCents)}，到账 ${points(order.points)} 积分。"), color = Muted, fontSize = 10.sp)
                    Text(HeikaLocale.t("完成转账后填写外部交易号，管理员核实后入账。"), color = Muted, fontSize = 10.sp, lineHeight = 15.sp)
                    FieldBox(HeikaLocale.t("外部交易号"), txn) { txn = it.take(60) }
                }
            }
        },
        dismissButton = { TextButton(onClick = onClose) { Text(HeikaLocale.t("关闭")) } },
        confirmButton = {
            val order = created
            if (order == null) {
                TextButton(
                    enabled = channelId.isNotBlank() && !state.busy,
                    onClick = {
                        val cents = custom.toDoubleOrNull()?.let { (it * 100).toLong() } ?: (amount * 100)
                        viewModel.createRecharge(cents, channelId) { created = it }
                    },
                ) { Text(HeikaLocale.t("创建充值单")) }
            } else {
                TextButton(enabled = txn.trim().length >= 3, onClick = { viewModel.submitRecharge(order.id, txn); onClose() }) { Text(HeikaLocale.t("提交核实")) }
            }
        },
    )
}

@Composable
private fun CreatorView(state: MallUiState, viewModel: MallViewModel) {
    if (!state.signedIn) {
        EmptyState(HeikaLocale.t("登录后成为创作者"), HeikaLocale.t("发布数字资源，按成交获得收益。"))
        return
    }
    val data = state.creator
    if (data == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            if (state.creatorLoading) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
            else Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(HeikaLocale.t("创作者中心加载失败"), fontSize = 13.sp)
                TextButton(onClick = { viewModel.loadCreator(force = true) }) { Text(HeikaLocale.t("重试")) }
            }
        }
        return
    }
    var applyOpen by remember { mutableStateOf(false) }
    var applyName by remember { mutableStateOf("") }
    var applyBio by remember { mutableStateOf("") }
    var withdrawOpen by remember { mutableStateOf(false) }
    var withdrawPoints by remember { mutableStateOf("1000") }
    var accountOpen by remember { mutableStateOf(false) }
    var accountKind by remember { mutableStateOf("wechat") }
    var accountName by remember { mutableStateOf("") }
    var accountNo by remember { mutableStateOf("") }

    if (data.creator.status != "approved") {
        Column(Modifier.fillMaxSize().padding(16.dp)) {
            Text("CREATOR", color = Muted, fontSize = 8.sp, letterSpacing = 1.6.sp)
            Text(HeikaLocale.t("创作者中心"), fontSize = 24.sp, fontWeight = FontWeight.SemiBold)
            Text(HeikaLocale.t("未入驻：提交申请并通过人工审核后即可发布商品。"), color = Muted, fontSize = 11.sp, modifier = Modifier.padding(top = 6.dp))
            Spacer(Modifier.height(16.dp))
            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Paper).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(HeikaLocale.t("入驻说明"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Text(
                    HeikaLocale.t("· 只接受原创或已获授权的数字资源\n· 商品需经人工审核后上架\n· 平台按 ${(data.settings?.platformFeeBps ?: 1000) / 100.0}% 收取服务费\n· 收益 ${data.settings?.settlementDays ?: 7} 天后转为可提现"),
                    color = Muted, fontSize = 11.sp, lineHeight = 19.sp,
                )
                Text(HeikaLocale.t("提交入驻申请"), Modifier.clip(RoundedCornerShape(10.dp)).background(Ink).clickable { applyOpen = true }.padding(horizontal = 16.dp, vertical = 9.dp), color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    } else {
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 28.dp)) {
            item {
                Column(Modifier.fillMaxWidth().padding(16.dp)) {
                    Text("CREATOR", color = Muted, fontSize = 8.sp, letterSpacing = 1.6.sp)
                    Text(HeikaLocale.t("创作者中心"), fontSize = 24.sp, fontWeight = FontWeight.SemiBold)
                    Text(HeikaLocale.t("已入驻 · ${data.creator.displayName ?: "未命名"}"), color = Muted, fontSize = 11.sp, modifier = Modifier.padding(top = 6.dp))
                }
            }
            item {
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Metric(HeikaLocale.t("可结算"), points(data.availablePoints), Modifier.weight(1f))
                    Metric(HeikaLocale.t("待结算"), points(data.pendingPoints), Modifier.weight(1f))
                    Metric(HeikaLocale.t("已提现"), points(data.paidPoints), Modifier.weight(1f))
                }
            }
            item {
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(HeikaLocale.t("商品 ${data.products.size}"), fontSize = 11.sp, color = Muted, modifier = Modifier.weight(1f))
                    Text(HeikaLocale.t("成交 ${data.sales}"), fontSize = 11.sp, color = Muted)
                }
            }
            item {
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(HeikaLocale.t("提现"), Modifier.weight(1f).clip(RoundedCornerShape(10.dp)).background(Ink).clickable { withdrawOpen = true }.padding(vertical = 10.dp), color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
                    Text(HeikaLocale.t("收款账户"), Modifier.weight(1f).clip(RoundedCornerShape(10.dp)).border(.7.dp, Hairline, RoundedCornerShape(10.dp)).clickable { accountOpen = true }.padding(vertical = 10.dp), fontSize = 11.sp, textAlign = TextAlign.Center)
                    Text(HeikaLocale.t("刷新"), Modifier.clip(RoundedCornerShape(10.dp)).border(.7.dp, Hairline, RoundedCornerShape(10.dp)).clickable { viewModel.loadCreator(force = true) }.padding(horizontal = 14.dp, vertical = 10.dp), fontSize = 11.sp)
                }
            }
            if (data.products.isEmpty()) {
                item { EmptyStateCompact(HeikaLocale.t("还没有商品"), HeikaLocale.t("网页端创作者中心可创建与编辑商品；APP 端支持提交审核与下架。")) }
            } else {
                items(data.products, key = { it.id }) { product ->
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp).clip(RoundedCornerShape(12.dp)).border(.7.dp, Hairline, RoundedCornerShape(12.dp)).padding(11.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(product.title, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(HeikaLocale.t("${points(product.pricePoints)} 积分 · ${statusLabel(product.status)}"), color = Muted, fontSize = 9.sp)
                        }
                        when (product.status) {
                            "draft" -> TextButton(onClick = { viewModel.submitProduct(product.id) }) { Text(HeikaLocale.t("提交审核"), fontSize = 10.sp) }
                            "pending" -> Text(HeikaLocale.t("审核中"), color = Muted, fontSize = 10.sp)
                            "on_sale" -> TextButton(onClick = { viewModel.offlineProduct(product.id) }) { Text(HeikaLocale.t("下架"), fontSize = 10.sp) }
                            else -> TextButton(onClick = { viewModel.submitProduct(product.id) }) { Text(HeikaLocale.t("重新提交"), fontSize = 10.sp) }
                        }
                    }
                }
            }
            if (data.withdrawals.isNotEmpty()) {
                item { SectionHead(HeikaLocale.t("提现记录"), "WITHDRAWALS") }
                items(data.withdrawals, key = { it.id }) { row ->
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(row.withdrawalNo, fontSize = 10.sp, fontWeight = FontWeight.Medium)
                            Text(HeikaLocale.t("${points(row.points)} 积分 · 手续费 ${points(row.feePoints)} · 到账 ${yuan(row.cnyCents)}"), color = Muted, fontSize = 9.sp)
                        }
                        Text(WITHDRAW_STATUS[row.status] ?: row.status, fontSize = 10.sp, color = Muted)
                    }
                }
            }
            item {
                Text(
                    HeikaLocale.t("收益 = 成交积分 − 平台服务费。提现由人工核对收款账户后付款；虚假交易会被撤销收益并冻结账号。"),
                    color = Muted, fontSize = 9.sp, lineHeight = 15.sp, modifier = Modifier.padding(16.dp),
                )
            }
        }
    }

    if (applyOpen) {
        HeikaAlertDialog(
            onDismissRequest = { applyOpen = false },
            title = { Text(HeikaLocale.t("申请成为创作者")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    FieldBox(HeikaLocale.t("创作者名称（2-24 字）"), applyName) { applyName = it.take(24) }
                    FieldBox(HeikaLocale.t("简介（可选）"), applyBio) { applyBio = it.take(200) }
                    Text(HeikaLocale.t("提交后人工审核，通常需要 1-2 个工作日。"), color = Muted, fontSize = 10.sp)
                }
            },
            dismissButton = { TextButton(onClick = { applyOpen = false }) { Text(HeikaLocale.t("取消")) } },
            confirmButton = { TextButton(enabled = applyName.trim().length >= 2, onClick = { viewModel.applyCreator(applyName, applyBio); applyOpen = false }) { Text(HeikaLocale.t("提交申请")) } },
        )
    }
    if (accountOpen) {
        HeikaAlertDialog(
            onDismissRequest = { accountOpen = false },
            title = { Text(HeikaLocale.t("收款账户")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("wechat" to HeikaLocale.t("微信"), "alipay" to HeikaLocale.t("支付宝"), "bank" to HeikaLocale.t("银行卡")).forEach { (key, label) ->
                            StoreChip(label, accountKind == key, small = true) { accountKind = key }
                        }
                    }
                    FieldBox(HeikaLocale.t("收款人姓名"), accountName) { accountName = it.take(40) }
                    FieldBox(HeikaLocale.t("收款账号"), accountNo) { accountNo = it.take(80) }
                    if (data.accounts.isNotEmpty()) {
                        Text(HeikaLocale.t("已绑定：") + data.accounts.joinToString("、") { "${it.masked}（${it.accountName}）" }, color = Muted, fontSize = 9.sp, lineHeight = 14.sp)
                    }
                    Text(HeikaLocale.t("账号仅用于人工付款，服务端加密保存，界面只显示掩码。"), color = Muted, fontSize = 9.sp, lineHeight = 14.sp)
                }
            },
            dismissButton = { TextButton(onClick = { accountOpen = false }) { Text(HeikaLocale.t("取消")) } },
            confirmButton = { TextButton(enabled = accountName.trim().length >= 2 && accountNo.trim().length >= 4, onClick = { viewModel.savePayoutAccount(accountKind, accountName, accountNo); accountOpen = false }) { Text(HeikaLocale.t("保存")) } },
        )
    }
    if (withdrawOpen) {
        HeikaAlertDialog(
            onDismissRequest = { withdrawOpen = false },
            title = { Text(HeikaLocale.t("申请提现")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                    Text(HeikaLocale.t("可结算 ${points(data.availablePoints)} 积分 · 最低 ${points(data.settings?.minWithdrawPoints ?: 1000)} 积分"), color = Muted, fontSize = 10.sp)
                    FieldBox(HeikaLocale.t("提现积分"), withdrawPoints) { withdrawPoints = it.filter(Char::isDigit).take(9) }
                    Text(
                        "预计到账 ¥${String.format(Locale.CHINA, "%.2f", (withdrawPoints.toLongOrNull() ?: 0) * 100.0 / (data.settings?.pointsPerYuan ?: 100))}，手续费按 ${(data.settings?.platformFeeBps ?: 1000) / 100.0}% 从积分中扣除。",
                        color = Muted, fontSize = 9.sp, lineHeight = 14.sp,
                    )
                    if (data.accounts.isEmpty()) Text(HeikaLocale.t("请先绑定收款账户。"), color = Color(0xFFB45309), fontSize = 10.sp)
                }
            },
            dismissButton = { TextButton(onClick = { withdrawOpen = false }) { Text(HeikaLocale.t("取消")) } },
            confirmButton = {
                val amount = withdrawPoints.toLongOrNull() ?: 0
                TextButton(
                    enabled = amount >= (data.settings?.minWithdrawPoints ?: 1000) && data.accounts.isNotEmpty() && amount <= data.availablePoints,
                    onClick = { data.accounts.firstOrNull()?.let { viewModel.requestWithdraw(amount, it.id) }; withdrawOpen = false },
                ) { Text(HeikaLocale.t("提交")) }
            },
        )
    }
}

@Composable
private fun Metric(label: String, value: String, modifier: Modifier) {
    Column(modifier.clip(RoundedCornerShape(12.dp)).background(Paper).padding(11.dp)) {
        Text(label, color = Muted, fontSize = 9.sp)
        Spacer(Modifier.height(3.dp))
        Text(value, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun EmptyState(title: String, subtitle: String) {
    Column(Modifier.fillMaxSize().padding(32.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Icon(HeikaIcons.Bag, null, Modifier.size(30.dp), tint = Muted)
        Spacer(Modifier.height(12.dp))
        Text(title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(6.dp))
        Text(subtitle, color = Muted, fontSize = 11.sp, textAlign = TextAlign.Center, lineHeight = 17.sp)
    }
}

@Composable
private fun EmptyStateCompact(title: String, subtitle: String) {
    Column(Modifier.fillMaxWidth().padding(30.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(title, fontSize = 12.sp, fontWeight = FontWeight.Medium)
        Text(subtitle, color = Muted, fontSize = 10.sp, textAlign = TextAlign.Center, lineHeight = 15.sp)
    }
}

@Composable
private fun FieldBox(placeholder: String, value: String, onChange: (String) -> Unit) {
    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).border(.7.dp, Hairline, RoundedCornerShape(10.dp)).padding(horizontal = 11.dp, vertical = 9.dp)) {
        if (value.isBlank()) Text(placeholder, color = Muted, fontSize = 11.sp)
        BasicTextField(
            value = value,
            onValueChange = onChange,
            modifier = Modifier.fillMaxWidth().heightIn(min = 18.dp),
            textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, lineHeight = 18.sp, fontFamily = androidx.compose.material3.LocalTextStyle.current.fontFamily),
            cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
            maxLines = 4,
        )
    }
}

private fun statusLabel(status: String) = when (status) {
    "draft" -> HeikaLocale.t("草稿")
    "pending" -> HeikaLocale.t("待审核")
    "on_sale" -> HeikaLocale.t("已上架")
    "off_sale" -> HeikaLocale.t("已下架")
    "rejected" -> HeikaLocale.t("已驳回")
    else -> status
}

private fun openUrl(context: android.content.Context, url: String) {
    if (!com.heika.nativeapp.ui.InAppBrowserBus.open(url)) {
        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
            .onFailure { HeikaNoticeBus.show(HeikaLocale.t("无法打开链接，请稍后重试"), HeikaNoticeKind.ERROR) }
    }
}
