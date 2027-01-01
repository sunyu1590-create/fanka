package com.heika.nativeapp.feature.mall

import com.heika.nativeapp.data.HeikaLocale
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.data.StoreChannel
import com.heika.nativeapp.data.StoreCreatorData
import com.heika.nativeapp.data.StoreEntitlement
import com.heika.nativeapp.data.StoreHome
import com.heika.nativeapp.data.StoreOrder
import com.heika.nativeapp.data.StorePayoutAccount
import com.heika.nativeapp.data.StoreProduct
import com.heika.nativeapp.data.StoreProductDetail
import com.heika.nativeapp.data.StoreRecharge
import com.heika.nativeapp.data.StoreRepository
import com.heika.nativeapp.data.StoreWallet
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import dagger.hilt.android.lifecycle.HiltViewModel
import java.util.UUID
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class MallTab { Discover, Personal, Creator }

data class MallUiState(
    val tab: MallTab = MallTab.Discover,
    val loading: Boolean = true,
    val refreshing: Boolean = false,
    val error: String? = null,
    val signedIn: Boolean = false,
    val accountId: String? = null,
    val home: StoreHome? = null,
    val page: Int = 1,
    val loadingMore: Boolean = false,
    val query: String = "",
    val category: String = "all",
    val sort: String = "featured",
    val detail: StoreProductDetail? = null,
    val detailLoading: Boolean = false,
    val wallet: StoreWallet? = null,
    val orders: List<StoreOrder> = emptyList(),
    val entitlements: List<StoreEntitlement> = emptyList(),
    val recharges: List<StoreRecharge> = emptyList(),
    val channels: List<StoreChannel> = emptyList(),
    val favorites: List<StoreProduct> = emptyList(),
    val creator: StoreCreatorData? = null,
    val creatorLoading: Boolean = false,
    val personalLoaded: Boolean = false,
    val busy: Boolean = false,
    val busyLabel: String? = null,
    val notice: String? = null,
    val purchasedOrder: String? = null,
)

@HiltViewModel
class MallViewModel @Inject constructor(
    private val repository: StoreRepository,
    private val auth: AuthRepository,
) : ViewModel() {
    private val mutableState = MutableStateFlow(MallUiState())
    val state = mutableState.asStateFlow()
    private var homeJob: Job? = null
    private var personalJob: Job? = null
    private var purchaseKey: String? = null
    private var purchaseProduct: String? = null

    fun start() {
        val session = auth.session.value
        mutableState.update { it.copy(signedIn = session != null, accountId = session?.userId) }
        if (mutableState.value.home == null) loadHome()
    }

    fun loadHome(force: Boolean = false) {
        if (homeJob?.isActive == true && !force) return
        homeJob = viewModelScope.launch(HeikaCoroutineGuard) {
            val current = mutableState.value
            mutableState.update { it.copy(loading = it.home == null, refreshing = it.home != null, error = null) }
            runCatching {
                repository.home(current.query, current.category, current.sort, 1)
            }.onSuccess { home ->
                mutableState.update {
                    it.copy(loading = false, refreshing = false, home = home, page = 1, wallet = home.wallet ?: it.wallet, error = null)
                }
            }.onFailure { cause ->
                mutableState.update { it.copy(loading = false, refreshing = false, error = cause.message ?: HeikaLocale.t("商城加载失败")) }
            }
        }
    }

    fun loadMore() {
        val current = mutableState.value
        val home = current.home ?: return
        if (!home.hasMore || current.loadingMore || homeJob?.isActive == true) return
        homeJob = viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(loadingMore = true) }
            runCatching { repository.home(current.query, current.category, current.sort, current.page + 1) }
                .onSuccess { next ->
                    mutableState.update {
                        val merged = it.home?.copy(
                            products = it.home.products + next.products,
                            hasMore = next.hasMore,
                            total = next.total,
                        ) ?: next
                        it.copy(loadingMore = false, home = merged, page = it.page + 1)
                    }
                }
                .onFailure { cause ->
                    mutableState.update { it.copy(loadingMore = false, notice = cause.message ?: HeikaLocale.t("加载更多失败")) }
                }
        }
    }

    fun setQuery(value: String) {
        mutableState.update { it.copy(query = value.take(40)) }
    }

    fun submitSearch() = loadHome(force = true)

    fun selectCategory(slug: String) {
        mutableState.update { it.copy(category = slug) }
        loadHome(force = true)
    }

    fun selectSort(value: String) {
        mutableState.update { it.copy(sort = value) }
        loadHome(force = true)
    }

    fun openProduct(id: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(detailLoading = true, detail = null) }
            runCatching { repository.product(id) }
                .onSuccess { detail -> mutableState.update { it.copy(detail = detail, detailLoading = false) } }
                .onFailure { cause ->
                    mutableState.update { it.copy(detailLoading = false, notice = cause.message ?: HeikaLocale.t("商品打开失败")) }
                }
        }
    }

    fun closeDetail() = mutableState.update { it.copy(detail = null, detailLoading = false) }

    fun purchase() {
        val detail = mutableState.value.detail ?: return
        val product = detail.product
        if (!mutableState.value.signedIn) {
            mutableState.update { it.copy(notice = HeikaLocale.t("请先登录后再购买")) }
            return
        }
        if (detail.owned) return
        if (product.creatorId == mutableState.value.accountId) {
            mutableState.update { it.copy(notice = HeikaLocale.t("不能购买自己发布的商品")) }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            if (purchaseProduct != product.id) {
                purchaseProduct = product.id
                purchaseKey = "and-" + UUID.randomUUID().toString()
            }
            mutableState.update { it.copy(busy = true, busyLabel = "正在购买") }
            runCatching { repository.purchase(product.id, purchaseKey ?: UUID.randomUUID().toString()) }
                .onSuccess { wallet ->
                    purchaseKey = null; purchaseProduct = null
                    mutableState.update { it.copy(busy = false, busyLabel = null, wallet = wallet ?: it.wallet, notice = HeikaLocale.t("购买成功，已加入「已购」"), purchasedOrder = product.id) }
                    refreshDetail(product.id)
                    loadPersonal(silent = true)
                }
                .onFailure { cause ->
                    mutableState.update { it.copy(busy = false, busyLabel = null, notice = cause.message ?: HeikaLocale.t("购买失败")) }
                }
        }
    }

    private fun refreshDetail(id: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.product(id) }.onSuccess { detail ->
                if (mutableState.value.detail?.product?.id == id) mutableState.update { it.copy(detail = detail) }
            }
        }
    }

    fun toggleFavorite() {
        val detail = mutableState.value.detail ?: return
        if (!mutableState.value.signedIn) {
            mutableState.update { it.copy(notice = HeikaLocale.t("请先登录后再收藏")) }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.setFavorite(detail.product.id, !detail.favorited) }
                .onSuccess { favorited -> mutableState.update { it.copy(detail = it.detail?.copy(favorited = favorited)) } }
                .onFailure { cause -> mutableState.update { it.copy(notice = cause.message ?: HeikaLocale.t("收藏失败")) } }
        }
    }

    fun loadPersonal(silent: Boolean = false) {
        if (!mutableState.value.signedIn) return
        if (personalJob?.isActive == true) return
        personalJob = viewModelScope.launch(HeikaCoroutineGuard) {
            if (!silent) mutableState.update { it.copy(loading = it.entitlements.isEmpty() && it.orders.isEmpty(), error = null) }
            runCatching {
                val orders = repository.orders()
                val entitlements = repository.entitlements()
                val (recharges, channels) = repository.recharges()
                val favorites = repository.favorites()
                val wallet = repository.wallet()
                PersonalSnapshot(orders, entitlements, recharges, channels, favorites, wallet)
            }.onSuccess { snapshot ->
                mutableState.update {
                    it.copy(
                        loading = false, personalLoaded = true, orders = snapshot.orders, entitlements = snapshot.entitlements,
                        recharges = snapshot.recharges, channels = snapshot.channels, favorites = snapshot.favorites,
                        wallet = snapshot.wallet ?: it.wallet, error = null,
                    )
                }
            }.onFailure { cause ->
                mutableState.update { it.copy(loading = false, error = cause.message ?: HeikaLocale.t("加载失败")) }
            }
        }
    }

    fun switchTab(tab: MallTab) {
        mutableState.update { it.copy(tab = tab, notice = null) }
        when (tab) {
            MallTab.Personal -> loadPersonal()
            MallTab.Creator -> loadCreator()
            MallTab.Discover -> if (mutableState.value.home == null) loadHome()
        }
    }

    fun loadCreator(force: Boolean = false) {
        if (!mutableState.value.signedIn) return
        if (mutableState.value.creatorLoading && !force) return
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(creatorLoading = true) }
            runCatching { repository.creator() }
                .onSuccess { data -> mutableState.update { it.copy(creator = data, creatorLoading = false) } }
                .onFailure { cause -> mutableState.update { it.copy(creatorLoading = false, notice = cause.message ?: HeikaLocale.t("创作者中心加载失败")) } }
        }
    }

    fun applyCreator(displayName: String, bio: String) {
        if (displayName.trim().length < 2) return
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(busy = true, busyLabel = "提交申请") }
            runCatching { repository.applyCreator(displayName.trim(), bio.trim()) }
                .onSuccess {
                    mutableState.update { it.copy(busy = false, busyLabel = null, notice = HeikaLocale.t("入驻申请已提交，等待人工审核")) }
                    loadCreator(force = true)
                }
                .onFailure { cause -> mutableState.update { it.copy(busy = false, busyLabel = null, notice = cause.message ?: HeikaLocale.t("提交失败")) } }
        }
    }

    fun submitProduct(id: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(busy = true, busyLabel = "提交审核") }
            runCatching { repository.submitProduct(id) }
                .onSuccess { mutableState.update { it.copy(busy = false, busyLabel = null, notice = HeikaLocale.t("已提交审核")) }; loadCreator(force = true) }
                .onFailure { cause -> mutableState.update { it.copy(busy = false, busyLabel = null, notice = cause.message ?: HeikaLocale.t("提交失败")) } }
        }
    }

    fun offlineProduct(id: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(busy = true, busyLabel = "下架") }
            runCatching { repository.offlineProduct(id) }
                .onSuccess { mutableState.update { it.copy(busy = false, busyLabel = null, notice = HeikaLocale.t("已下架")) }; loadCreator(force = true) }
                .onFailure { cause -> mutableState.update { it.copy(busy = false, busyLabel = null, notice = cause.message ?: HeikaLocale.t("下架失败")) } }
        }
    }

    fun savePayoutAccount(kind: String, name: String, no: String) {
        if (name.trim().length < 2 || no.trim().length < 4) {
            mutableState.update { it.copy(notice = HeikaLocale.t("请填写完整的收款人姓名与账号")) }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(busy = true, busyLabel = "保存账户") }
            runCatching { repository.savePayoutAccount(kind, name.trim(), no.trim()) }
                .onSuccess { account ->
                    mutableState.update { it.copy(busy = false, busyLabel = null, notice = account?.let { acc -> HeikaLocale.t("已绑定 ${acc.masked}") } ?: HeikaLocale.t("已保存")) }
                    loadCreator(force = true)
                }
                .onFailure { cause -> mutableState.update { it.copy(busy = false, busyLabel = null, notice = cause.message ?: HeikaLocale.t("保存失败")) } }
        }
    }

    fun requestWithdraw(points: Long, accountId: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(busy = true, busyLabel = "提交提现") }
            runCatching { repository.requestWithdraw(points, accountId, "and-wd-" + UUID.randomUUID().toString()) }
                .onSuccess {
                    mutableState.update { it.copy(busy = false, busyLabel = null, notice = HeikaLocale.t("提现申请已提交，等待人工付款")) }
                    loadCreator(force = true)
                }
                .onFailure { cause -> mutableState.update { it.copy(busy = false, busyLabel = null, notice = cause.message ?: HeikaLocale.t("提现失败")) } }
        }
    }

    fun createRecharge(amountCents: Long, channelId: String, onCreated: (StoreRecharge) -> Unit) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(busy = true, busyLabel = "创建充值单") }
            runCatching { repository.createRecharge(amountCents, channelId) }
                .onSuccess { recharge ->
                    mutableState.update { it.copy(busy = false, busyLabel = null) }
                    onCreated(recharge)
                }
                .onFailure { cause -> mutableState.update { it.copy(busy = false, busyLabel = null, notice = cause.message ?: HeikaLocale.t("创建充值单失败")) } }
        }
    }

    fun submitRecharge(id: String, txn: String) {
        if (txn.trim().length < 3) {
            mutableState.update { it.copy(notice = HeikaLocale.t("请填写外部交易号")) }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(busy = true, busyLabel = "提交核实") }
            runCatching { repository.submitRecharge(id, txn.trim()) }
                .onSuccess {
                    mutableState.update { it.copy(busy = false, busyLabel = null, notice = HeikaLocale.t("已提交，等待人工核实到账")) }
                    loadPersonal(silent = true)
                }
                .onFailure { cause -> mutableState.update { it.copy(busy = false, busyLabel = null, notice = cause.message ?: HeikaLocale.t("提交失败")) } }
        }
    }

    fun requestRefund(orderId: String, reason: String) {
        if (reason.trim().length < 3) {
            mutableState.update { it.copy(notice = HeikaLocale.t("退款原因至少 3 个字")) }
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            mutableState.update { it.copy(busy = true, busyLabel = "提交退款") }
            runCatching { repository.requestRefund(orderId, reason.trim()) }
                .onSuccess {
                    mutableState.update { it.copy(busy = false, busyLabel = null, notice = HeikaLocale.t("退款申请已提交，等待人工处理")) }
                    loadPersonal(silent = true)
                }
                .onFailure { cause -> mutableState.update { it.copy(busy = false, busyLabel = null, notice = cause.message ?: HeikaLocale.t("退款申请失败")) } }
        }
    }

    fun downloadUrl(entitlementId: String, index: Int, onReady: (String) -> Unit) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repository.downloadUrl(entitlementId, index) }
                .onSuccess { url -> if (url != null) onReady(url) else mutableState.update { it.copy(notice = HeikaLocale.t("下载地址生成失败")) } }
                .onFailure { cause -> mutableState.update { it.copy(notice = cause.message ?: HeikaLocale.t("下载失败")) } }
        }
    }

    fun consumeNotice() = mutableState.update { it.copy(notice = null) }

    fun clearPurchased() = mutableState.update { it.copy(purchasedOrder = null) }
}

private data class PersonalSnapshot(
    val orders: List<StoreOrder>,
    val entitlements: List<StoreEntitlement>,
    val recharges: List<StoreRecharge>,
    val channels: List<StoreChannel>,
    val favorites: List<StoreProduct>,
    val wallet: StoreWallet?,
)
