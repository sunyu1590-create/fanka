package com.heika.nativeapp.data

import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.auth.AuthRepository
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import retrofit2.Response
import okhttp3.ResponseBody

/**
 * HEIKA STORE 2.0 的 Android 数据层。
 *
 * 与服务端共用同一套接口：商品、订单、钱包、权益、充值、创作者收益与提现。
 * 客户端不计算价格、不写余额；所有金额与积分都由服务端返回，购买走幂等键。
 */
@Singleton
class StoreRepository @Inject constructor(
    private val api: HeikaApi,
    private val auth: AuthRepository,
) {
    suspend fun home(query: String = "", category: String = "all", sort: String = "featured", page: Int = 1): StoreHome = withContext(Dispatchers.IO) {
        val params = buildString {
            append("/api/v1/store?view=home&page=").append(page)
            if (query.isNotBlank()) append("&q=").append(encode(query))
            if (category != "all") append("&category=").append(encode(category))
            append("&sort=").append(encode(sort))
        }
        val data = request(params) ?: JSONObject()
        val products = data.optJSONObject("products") ?: JSONObject()
        StoreHome(
            categories = data.optJSONArray("categories").jsonObjects().map(::category),
            featured = data.optJSONArray("featured").jsonObjects().map(::product),
            products = products.optJSONArray("items").jsonObjects().map(::product),
            total = products.optInt("total"),
            hasMore = products.optBoolean("hasMore"),
            wallet = data.optJSONObject("wallet")?.let(::wallet),
            settings = data.optJSONObject("settings")?.let(::settings),
        )
    }

    suspend fun product(id: String): StoreProductDetail = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store?view=product&id=${encode(id)}") ?: JSONObject()
        val product = data.optJSONObject("product")?.let(::product) ?: throw IOException("商品不存在")
        val entitlement = data.optJSONObject("entitlement")
        StoreProductDetail(
            product = product,
            creatorName = data.optJSONObject("creator")?.optString("nickname").orEmpty(),
            creatorOfficial = data.optJSONObject("creator")?.optBoolean("official") == true,
            owned = data.optBoolean("owned"),
            favorited = data.optBoolean("favorited"),
            content = data.optString("content").takeIf { data.optBoolean("owned") && it.isNotBlank() },
            files = data.optJSONArray("files").jsonObjects().map(::fileRef),
            entitlementId = entitlement?.optString("id"),
            related = data.optJSONArray("related").jsonObjects().map(::product),
            settings = data.optJSONObject("settings")?.let(::settings),
        )
    }

    suspend fun wallet(): StoreWallet? = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store?view=wallet") ?: return@withContext null
        data.optJSONObject("wallet")?.let(::wallet)
    }

    suspend fun orders(): List<StoreOrder> = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store?view=orders") ?: JSONObject()
        data.optJSONArray("items").jsonObjects().map { row ->
            StoreOrder(
                id = row.optString("id"),
                orderNo = row.optString("orderNo"),
                status = row.optString("status"),
                totalPoints = row.optLong("totalPoints"),
                createdAt = row.optString("createdAt"),
                items = row.optJSONArray("items").jsonObjects().map { item ->
                    StoreOrderItem(
                        id = item.optString("id"),
                        title = item.optString("title"),
                        pricePoints = item.optLong("pricePoints"),
                        quantity = item.optInt("quantity", 1),
                    )
                },
            )
        }
    }

    suspend fun entitlements(): List<StoreEntitlement> = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store?view=entitlements") ?: JSONObject()
        data.optJSONArray("items").jsonObjects().map { row ->
            StoreEntitlement(
                id = row.optString("id"),
                grantedAt = row.optString("grantedAt"),
                product = row.optJSONObject("product")?.let(::product),
                content = row.optString("content").takeIf { it.isNotBlank() },
                files = row.optJSONArray("files").jsonObjects().map(::fileRef),
            )
        }
    }

    suspend fun recharges(): Pair<List<StoreRecharge>, List<StoreChannel>> = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store?view=recharges") ?: JSONObject()
        val items = data.optJSONArray("items").jsonObjects().map { row ->
            StoreRecharge(
                id = row.optString("id"),
                orderNo = row.optString("order_no"),
                amountCents = row.optLong("amount_cents"),
                points = row.optLong("points"),
                status = row.optString("status"),
                createdAt = row.optString("created_at"),
                reviewNote = row.optString("review_note").takeIf { it.isNotBlank() },
            )
        }
        val channels = data.optJSONArray("channels").jsonObjects().map { row ->
            StoreChannel(
                id = row.optString("id"),
                name = row.optString("name"),
                kind = row.optString("kind"),
                qrUrl = row.optString("qrUrl").takeIf { it.isNotBlank() },
                accountInfo = row.optString("accountInfo").takeIf { it.isNotBlank() },
                instructions = row.optString("instructions").takeIf { it.isNotBlank() },
                minCents = row.optLong("minCents", 500),
                maxCents = row.optLong("maxCents", 100000),
            )
        }
        items to channels
    }

    suspend fun favorites(): List<StoreProduct> = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store?view=favorites") ?: JSONObject()
        data.optJSONArray("items").jsonObjects().mapNotNull { it.optJSONObject("product")?.let(::product) }
    }

    suspend fun creator(): StoreCreatorData = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store?view=creator") ?: JSONObject()
        val creatorRow = data.optJSONObject("creator")
        val earnings = data.optJSONObject("earnings")
        StoreCreatorData(
            creator = StoreCreator(
                status = creatorRow?.optString("status").orEmpty().ifBlank { "none" },
                displayName = creatorRow?.optString("display_name")?.takeIf { it.isNotBlank() && it != "null" },
                bio = creatorRow?.optString("bio")?.takeIf { it.isNotBlank() && it != "null" },
            ),
            products = data.optJSONArray("products").jsonObjects().map(::product),
            pendingPoints = earnings?.optLong("pending") ?: 0,
            availablePoints = earnings?.optLong("available") ?: 0,
            paidPoints = earnings?.optLong("paid") ?: 0,
            frozenPoints = earnings?.optLong("frozen") ?: 0,
            sales = data.optInt("sales"),
            withdrawals = data.optJSONArray("withdrawals").jsonObjects().map { row ->
                StoreWithdrawal(
                    id = row.optString("id"),
                    withdrawalNo = row.optString("withdrawal_no"),
                    points = row.optLong("points"),
                    feePoints = row.optLong("fee_points"),
                    netPoints = row.optLong("net_points"),
                    cnyCents = row.optLong("cny_cents"),
                    status = row.optString("status"),
                    createdAt = row.optString("created_at"),
                    reviewNote = row.optString("review_note").takeIf { it.isNotBlank() },
                )
            },
            accounts = data.optJSONArray("accounts").jsonObjects().map { row ->
                StorePayoutAccount(
                    id = row.optString("id"),
                    kind = row.optString("kind"),
                    accountName = row.optString("account_name"),
                    masked = row.optString("account_masked"),
                )
            },
            settings = data.optJSONObject("settings")?.let(::settings),
        )
    }

    suspend fun purchase(productId: String, idempotencyKey: String): StoreWallet? = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store", "POST", JSONObject().apply {
            put("action", "purchase"); put("productId", productId); put("idempotencyKey", idempotencyKey)
        }) ?: return@withContext null
        data.optJSONObject("wallet")?.let(::wallet)
    }

    suspend fun setFavorite(productId: String, value: Boolean): Boolean = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store", "POST", JSONObject().apply {
            put("action", "favorite"); put("productId", productId); put("value", value)
        })
        data?.optBoolean("favorited") == true
    }

    suspend fun requestRefund(orderId: String, reason: String) = withContext(Dispatchers.IO) {
        request("/api/v1/store", "POST", JSONObject().apply {
            put("action", "refund_request"); put("orderId", orderId); put("reason", reason)
        })
        Unit
    }

    suspend fun applyCreator(displayName: String, bio: String) = withContext(Dispatchers.IO) {
        request("/api/v1/store", "POST", JSONObject().apply {
            put("action", "creator_apply"); put("displayName", displayName); put("bio", bio)
        })
        Unit
    }

    suspend fun saveProduct(payload: JSONObject): String? = withContext(Dispatchers.IO) {
        request("/api/v1/store", "POST", payload)?.optString("id")
    }

    suspend fun submitProduct(id: String) = withContext(Dispatchers.IO) {
        request("/api/v1/store", "POST", JSONObject().apply { put("action", "product_submit"); put("id", id) })
        Unit
    }

    suspend fun offlineProduct(id: String) = withContext(Dispatchers.IO) {
        request("/api/v1/store", "POST", JSONObject().apply { put("action", "product_offline"); put("id", id) })
        Unit
    }

    suspend fun savePayoutAccount(kind: String, accountName: String, accountNo: String): StorePayoutAccount? = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store", "POST", JSONObject().apply {
            put("action", "payout_account_save"); put("kind", kind); put("accountName", accountName); put("accountNo", accountNo)
        })
        data?.optJSONObject("account")?.let { row ->
            StorePayoutAccount(row.optString("id"), row.optString("kind"), row.optString("account_name"), row.optString("account_masked"))
        }
    }

    suspend fun requestWithdraw(points: Long, accountId: String, idempotencyKey: String): String? = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store", "POST", JSONObject().apply {
            put("action", "withdraw_request"); put("points", points); put("accountId", accountId); put("idempotencyKey", idempotencyKey)
        })
        data?.optString("withdrawalId")
    }

    suspend fun createRecharge(amountCents: Long, channelId: String): StoreRecharge = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store", "POST", JSONObject().apply {
            put("action", "recharge_create"); put("amountCents", amountCents); put("channelId", channelId)
        }) ?: JSONObject()
        val row = data.optJSONObject("recharge") ?: JSONObject()
        StoreRecharge(
            id = row.optString("id"),
            orderNo = row.optString("order_no"),
            amountCents = row.optLong("amount_cents"),
            points = row.optLong("points"),
            status = row.optString("status"),
            createdAt = row.optString("created_at"),
            reviewNote = null,
        )
    }

    suspend fun submitRecharge(id: String, externalTxnId: String) = withContext(Dispatchers.IO) {
        request("/api/v1/store", "POST", JSONObject().apply {
            put("action", "recharge_submit"); put("id", id); put("externalTxnId", externalTxnId)
        })
        Unit
    }

    /** 下载地址有效期 60 秒；调用方应立即交给系统下载器或浏览器。 */
    suspend fun downloadUrl(entitlementId: String, index: Int): String? = withContext(Dispatchers.IO) {
        val data = request("/api/v1/store/download?entitlement=${encode(entitlementId)}&index=$index")
        data?.optString("url")?.takeIf { it.isNotBlank() }
    }

    // ---------- 解析 ----------

    private fun product(row: JSONObject): StoreProduct = StoreProduct(
        id = row.optString("id"),
        creatorId = row.optString("creatorId"),
        categoryId = row.optString("categoryId").takeIf { it.isNotBlank() && it != "null" },
        title = row.optString("title"),
        summary = row.optString("summary").takeIf { it.isNotBlank() && it != "null" },
        coverUrl = row.optString("coverUrl").takeIf { it.isNotBlank() && it != "null" },
        kind = row.optString("kind"),
        pricePoints = row.optLong("pricePoints"),
        comparePoints = row.optLong("comparePoints").takeIf { it > 0 },
        deliveryType = row.optString("deliveryType"),
        status = row.optString("status"),
        featured = row.optBoolean("featured"),
        stock = if (row.isNull("stock")) null else row.optInt("stock"),
        purchaseLimit = row.optInt("purchaseLimit", 1),
        version = row.optInt("version", 1),
        license = row.optString("license").takeIf { it.isNotBlank() && it != "null" },
        afterSales = row.optString("afterSales").takeIf { it.isNotBlank() && it != "null" },
        updateNotes = row.optString("updateNotes").takeIf { it.isNotBlank() && it != "null" },
        previewText = row.optJSONObject("preview")?.optString("text")?.takeIf { it.isNotBlank() },
        fileCount = row.optInt("fileCount"),
        createdAt = row.optString("createdAt"),
        publishedAt = row.optString("publishedAt").takeIf { it.isNotBlank() && it != "null" },
    )

    private fun category(row: JSONObject) = StoreCategory(
        id = row.optString("id"), slug = row.optString("slug"), name = row.optString("name"),
        description = row.optString("description").takeIf { it.isNotBlank() && it != "null" }, sort = row.optInt("sort"),
    )

    private fun wallet(row: JSONObject) = StoreWallet(
        paid = row.optLong("paid"), gift = row.optLong("gift"), total = row.optLong("total"),
        pointsPerYuan = row.optInt("pointsPerYuan", 100).coerceAtLeast(1),
    )

    private fun settings(row: JSONObject) = StoreSettings(
        mode = row.optString("mode", "test"),
        realFundsEnabled = row.optBoolean("realFundsEnabled"),
        pointsPerYuan = row.optInt("pointsPerYuan", 100).coerceAtLeast(1),
        platformFeeBps = row.optInt("platformFeeBps", 1000),
        settlementDays = row.optInt("settlementDays", 7),
        minWithdrawPoints = row.optLong("minWithdrawPoints", 1000),
        minRechargeCents = row.optLong("minRechargeCents", 500),
        maxRechargeCents = row.optLong("maxRechargeCents", 100000),
    )

    private fun fileRef(row: JSONObject) = StoreFileRef(
        name = row.optString("name").ifBlank { "资源文件" },
        size = row.optLong("size"),
        mime = row.optString("mime"),
    )

    // ---------- 请求 ----------

    private suspend fun request(path: String, method: String = "GET", body: JSONObject? = null): JSONObject? {
        val upperMethod = method.uppercase()
        suspend fun execute(): JSONObject? {
            val url = BuildConfig.API_BASE_URL + path
            var token = auth.currentToken()
            var response = send(url, upperMethod, body, token)
            if (response.code() == 401 && token != null) {
                response.body()?.close(); response.errorBody()?.close()
                val refreshed = auth.retryAfterUnauthorized()
                if (refreshed != null) {
                    token = refreshed
                    response = send(url, upperMethod, body, token)
                }
            }
            val result = response
            val content = (if (result.isSuccessful) result.body() else result.errorBody())?.use { it.string() }.orEmpty()
            val root = if (content.isBlank()) JSONObject() else runCatching { JSONObject(content) }.getOrElse { JSONObject() }
            if (!result.isSuccessful) {
                val message = sequenceOf("error", "message", "details").map { root.optString(it) }.firstOrNull { it.isNotBlank() }
                throw IOException(message ?: HeikaLocale.t("商城服务暂时不可用（HTTP ${result.code()}）"))
            }
            if (upperMethod != "GET") {
                NativeSwrCache.invalidatePrefix("/api/v1/store")
            }
            val data = if (root.has("data") && !root.isNull("data")) root.opt("data") else root
            return data as? JSONObject
        }
        if (upperMethod == "GET") {
            val userScope = auth.current()?.userId ?: "anon"
            return NativeSwrCache.dedupeInflight("store:GET:$userScope:$path") { execute() }
        }
        return execute()
    }

    private suspend fun send(url: String, method: String, body: JSONObject?, token: String?): Response<ResponseBody> {
        val authorization = token?.let { "Bearer $it" }
        val payload = (body ?: JSONObject()).toString().toRequestBody(JSON)
        return if (method == "POST") api.post(url, authorization, payload) else api.get(url, authorization)
    }

    private fun encode(value: String): String = java.net.URLEncoder.encode(value, Charsets.UTF_8.name())

    private companion object {
        val JSON = "application/json; charset=utf-8".toMediaType()
    }
}

data class StoreProduct(
    val id: String,
    val creatorId: String,
    val categoryId: String?,
    val title: String,
    val summary: String?,
    val coverUrl: String?,
    val kind: String,
    val pricePoints: Long,
    val comparePoints: Long?,
    val deliveryType: String,
    val status: String,
    val featured: Boolean,
    val stock: Int?,
    val purchaseLimit: Int,
    val version: Int,
    val license: String?,
    val afterSales: String?,
    val updateNotes: String?,
    val previewText: String?,
    val fileCount: Int,
    val createdAt: String,
    val publishedAt: String?,
) {
    val isFree: Boolean get() = pricePoints <= 0L
    val soldOut: Boolean get() = stock != null && stock <= 0
    val kindLabel: String
        get() = when (kind) {
            "tool" -> "工具"
            "membership" -> "会员"
            "free" -> "免费"
            "third_party" -> "外部"
            else -> "数字资源"
        }
}

data class StoreCategory(val id: String, val slug: String, val name: String, val description: String?, val sort: Int)

data class StoreWallet(val paid: Long, val gift: Long, val total: Long, val pointsPerYuan: Int) {
    val yuan: Double get() = total.toDouble() / pointsPerYuan
}

data class StoreSettings(
    val mode: String,
    val realFundsEnabled: Boolean,
    val pointsPerYuan: Int,
    val platformFeeBps: Int,
    val settlementDays: Int,
    val minWithdrawPoints: Long,
    val minRechargeCents: Long,
    val maxRechargeCents: Long,
) {
    val testMode: Boolean get() = mode == "test" || !realFundsEnabled
}

data class StoreHome(
    val categories: List<StoreCategory>,
    val featured: List<StoreProduct>,
    val products: List<StoreProduct>,
    val total: Int,
    val hasMore: Boolean,
    val wallet: StoreWallet?,
    val settings: StoreSettings?,
)

data class StoreFileRef(val name: String, val size: Long, val mime: String)

data class StoreProductDetail(
    val product: StoreProduct,
    val creatorName: String,
    val creatorOfficial: Boolean,
    val owned: Boolean,
    val favorited: Boolean,
    val content: String?,
    val files: List<StoreFileRef>,
    val entitlementId: String?,
    val related: List<StoreProduct>,
    val settings: StoreSettings?,
)

data class StoreOrderItem(val id: String, val title: String, val pricePoints: Long, val quantity: Int)

data class StoreOrder(
    val id: String,
    val orderNo: String,
    val status: String,
    val totalPoints: Long,
    val createdAt: String,
    val items: List<StoreOrderItem>,
)

data class StoreEntitlement(
    val id: String,
    val grantedAt: String,
    val product: StoreProduct?,
    val content: String?,
    val files: List<StoreFileRef>,
)

data class StoreRecharge(
    val id: String,
    val orderNo: String,
    val amountCents: Long,
    val points: Long,
    val status: String,
    val createdAt: String,
    val reviewNote: String?,
)

data class StoreChannel(
    val id: String,
    val name: String,
    val kind: String,
    val qrUrl: String?,
    val accountInfo: String?,
    val instructions: String?,
    val minCents: Long,
    val maxCents: Long,
)

data class StoreCreator(val status: String, val displayName: String?, val bio: String?)

data class StoreWithdrawal(
    val id: String,
    val withdrawalNo: String,
    val points: Long,
    val feePoints: Long,
    val netPoints: Long,
    val cnyCents: Long,
    val status: String,
    val createdAt: String,
    val reviewNote: String?,
)

data class StorePayoutAccount(val id: String, val kind: String, val accountName: String, val masked: String)

data class StoreCreatorData(
    val creator: StoreCreator,
    val products: List<StoreProduct>,
    val pendingPoints: Long,
    val availablePoints: Long,
    val paidPoints: Long,
    val frozenPoints: Long,
    val sales: Int,
    val withdrawals: List<StoreWithdrawal>,
    val accounts: List<StorePayoutAccount>,
    val settings: StoreSettings?,
)
