package com.heika.nativeapp.data

import com.heika.nativeapp.BuildConfig
import com.heika.nativeapp.auth.AuthRepository
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.ResponseBody
import org.json.JSONArray
import org.json.JSONObject
import retrofit2.Response

/**
 * HEIKA APPS 分发平台的 Android 原生数据层。
 *
 * 与网页端共用同一套接口（/api/v1/apps、/api/v1/apps/[slug]、/api/v1/apps/developer），
 * 字段严格对齐服务端 `publicAppDTO`，客户端不自行拼装价格、评分与下载地址；
 * 托管安装包的下载链接由服务端每次实时签发（300 秒有效），客户端只负责即时消费。
 */
@Singleton
class AppsRepository @Inject constructor(
    private val api: HeikaApi,
    private val auth: AuthRepository,
) {
    // ---------------------------------------------------------------- 列表

    suspend fun home(
        category: String = "all",
        sort: String = "latest",
        query: String = "",
        pricing: String = "",
        openSource: Boolean = false,
        page: Int = 1,
        limit: Int = 16,
    ): AppsFeed = withContext(Dispatchers.IO) {
        val path = buildString {
            append("/api/v1/apps?view=home&page=").append(page.coerceAtLeast(1))
            append("&limit=").append(limit.coerceIn(1, 30))
            if (category.isNotBlank() && category != "all") append("&category=").append(encode(category))
            if (sort.isNotBlank()) append("&sort=").append(encode(sort))
            if (query.isNotBlank()) append("&q=").append(encode(query))
            if (pricing.isNotBlank() && pricing != "all") append("&pricing=").append(encode(pricing))
            if (openSource) append("&openSource=1")
        }
        val data = request(path) ?: JSONObject()
        parseFeed(data)
    }

    suspend fun browse(
        category: String = "all",
        sort: String = "latest",
        query: String = "",
        pricing: String = "",
        openSource: Boolean = false,
        page: Int = 1,
        limit: Int = 16,
    ): AppsFeed = withContext(Dispatchers.IO) {
        val path = buildString {
            append("/api/v1/apps?view=browse&page=").append(page.coerceAtLeast(1))
            append("&limit=").append(limit.coerceIn(1, 30))
            if (category.isNotBlank() && category != "all") append("&category=").append(encode(category))
            if (sort.isNotBlank()) append("&sort=").append(encode(sort))
            if (query.isNotBlank()) append("&q=").append(encode(query))
            if (pricing.isNotBlank() && pricing != "all") append("&pricing=").append(encode(pricing))
            if (openSource) append("&openSource=1")
        }
        val data = request(path) ?: JSONObject()
        parseFeed(data)
    }

    private fun parseFeed(data: JSONObject): AppsFeed = AppsFeed(
        enabled = data.optBoolean("enabled", true),
        categories = data.optJSONArray("categories").jsonObjects().map(::category),
        sections = data.optJSONArray("sections").jsonObjects().map { row ->
            AppsSection(
                key = row.optString("section_key"),
                title = row.optString("title"),
                subtitle = row.optString("subtitle").takeIf(String::isNotBlank),
                items = row.optJSONArray("items").jsonObjects().map(::app),
            )
        },
        items = data.optJSONArray("items").jsonObjects().map(::app),
        total = data.optInt("total"),
        page = data.optInt("page", 1),
        limit = data.optInt("limit", 16),
    )

    // ---------------------------------------------------------------- 详情

    suspend fun detail(slugOrId: String): AppsDetail = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/${encodePath(slugOrId)}")
            ?: throw IOException("应用不存在或已下架")
        val app = data.optJSONObject("app")?.let(::app) ?: throw IOException("应用不存在或已下架")
        AppsDetail(
            app = app,
            redirectedFrom = data.optString("redirectedFrom").takeIf(String::isNotBlank),
            reviews = data.optJSONArray("reviews").jsonObjects().map(::review),
            ratingBreakdown = data.optJSONObject("ratingBreakdown")?.let { obj ->
                (1..5).associateWith { star -> obj.optInt(star.toString()) }
            }.orEmpty(),
            related = data.optJSONArray("relatedApps").jsonObjects().map(::relatedApp),
            myReview = data.optJSONObject("myReview")?.let(::review),
            linkedPosts = data.optJSONArray("linkedPosts").jsonObjects().map { row ->
                LinkedPost(
                    id = row.optString("id"),
                    clientId = row.optInt("client_id").takeIf { it > 0 },
                    title = row.optString("title"),
                    channel = row.optString("channel"),
                    createdAt = row.optString("created_at"),
                )
            },
            linkedProducts = data.optJSONArray("linkedProducts").jsonObjects().map { row ->
                LinkedProduct(
                    id = row.optString("id"),
                    title = row.optString("title").ifBlank { row.optString("name") },
                    pricePoints = row.optLong("pricePoints"),
                    productStatus = row.optString("productStatus"),
                )
            },
            favorited = data.optBoolean("favorited"),
            isTeam = data.optBoolean("isTeam"),
            hasPendingClaim = data.optJSONObject("myClaim") != null,
        )
    }

    // ---------------------------------------------------------------- 交互

    suspend fun setFavorite(slugOrId: String, value: Boolean): Pair<Boolean, Int> = withContext(Dispatchers.IO) {
        val data = post(slugPath(slugOrId), JSONObject().put("action", "favorite").put("value", value))
            ?: throw IOException("收藏失败，请稍后重试")
        data.optBoolean("favorited") to data.optInt("favoriteCount")
    }

    suspend fun saveReview(slugOrId: String, rating: Int, body: String, versionName: String? = null): AppsRating = withContext(Dispatchers.IO) {
        val payload = JSONObject()
            .put("action", "review")
            .put("rating", rating.coerceIn(1, 5))
            .put("body", body.trim())
        versionName?.takeIf(String::isNotBlank)?.let { payload.put("versionName", it) }
        val data = post(slugPath(slugOrId), payload) ?: throw IOException("评价提交失败")
        AppsRating(data.optDouble("ratingAverage", 0.0), data.optInt("ratingCount"))
    }

    suspend fun report(slugOrId: String, reason: String) = withContext(Dispatchers.IO) {
        post(slugPath(slugOrId), JSONObject().put("action", "report").put("reason", reason.trim()))
        Unit
    }

    /**
     * 获取应用：托管包返回 300 秒有效的签名地址，外链返回校验过的外部地址。
     * 付费或权益渠道的资格由服务端实时核验，客户端不预判。
     */
    suspend fun acquire(slugOrId: String, channelId: String): AppsAcquireResult = withContext(Dispatchers.IO) {
        val data = post(
            slugPath(slugOrId),
            JSONObject().put("action", "acquire").put("channelId", channelId).put("platform", "android"),
        ) ?: throw IOException("获取失败，请稍后重试")
        when (data.optString("mode")) {
            "download" -> AppsAcquireResult.Download(
                url = data.optString("url"),
                fileName = data.optString("fileName"),
                sizeBytes = data.optLong("sizeBytes"),
                sha256 = data.optString("sha256").takeIf(String::isNotBlank),
                expiresInSeconds = data.optInt("expiresInSeconds", 300),
            )
            "external" -> AppsAcquireResult.External(
                url = data.optString("url"),
                channelType = data.optString("channelType"),
            )
            else -> throw IOException("服务端返回了无法识别的获取方式")
        }
    }

    // ---------------------------------------------------------------- 我的

    /**
     * 我的应用：已获取、收藏与商城权益。
     * 服务端 `view=acquisitions` 一次性返回三组，客户端不另建本地存储。
     */
    suspend fun mine(): AppsMine = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/developer?view=acquisitions") ?: JSONObject()
        AppsMine(
            acquisitions = data.optJSONArray("acquisitions").jsonObjects().mapNotNull(::mineItem),
            favorites = data.optJSONArray("favorites").jsonObjects().mapNotNull(::mineItem),
            entitlements = data.optJSONArray("entitlements").jsonObjects().map { row ->
                AppsMineEntitlement(
                    id = row.optString("id"),
                    title = row.optJSONObject("store_products")?.optString("title").orEmpty(),
                    pricePoints = row.optJSONObject("store_products")?.optLong("price_points") ?: 0,
                    grantedAt = row.optString("granted_at"),
                )
            },
        )
    }

    private fun mineItem(row: JSONObject): AppsMineItem? {
        val app = row.optJSONObject("apps") ?: return null
        val slug = app.optString("slug")
        if (slug.isBlank()) return null
        return AppsMineItem(
            id = app.optString("id"),
            slug = slug,
            name = row.optString("appName").ifBlank { slug },
            iconUrl = row.optString("appIconUrl").takeIf(String::isNotBlank),
            createdAt = row.optString("created_at"),
            eventType = row.optString("event_type").takeIf(String::isNotBlank),
        )
    }

    // ---------------------------------------------------------------- 开发者写入

    /** 注册或更新开发者身份。返回 null 表示服务端未回传实体，UI 应提示刷新。 */
    suspend fun registerDeveloper(displayName: String, bio: String, websiteUrl: String?, contactEmail: String?): Boolean =
        withContext(Dispatchers.IO) {
            val payload = JSONObject()
                .put("action", "register_developer")
                .put("displayName", displayName.trim())
                .put("bio", bio.trim().take(500))
            websiteUrl?.takeIf(String::isNotBlank)?.let { payload.put("websiteUrl", it.trim()) }
            contactEmail?.takeIf(String::isNotBlank)?.let { payload.put("contactEmail", it.trim()) }
            post("/api/v1/apps/developer", payload) != null
        }

    /**
     * 新建或保存应用草稿 / 提交审核。
     *
     * 服务端在同一事务里处理应用、修订与渠道：同一应用若已有待审核修订会直接拒绝，
     * 因此这里必须把服务端错误原样抛给 UI，不做"看似成功"的本地乐观更新。
     */
    suspend fun saveApp(draft: AppDraft): String = withContext(Dispatchers.IO) {
        val payload = JSONObject()
            .put("action", "save_app")
            .put("name", draft.name.trim())
            .put("tagline", draft.tagline.trim().take(140))
            .put("description", draft.description.trim().take(20000))
            .put("isOpenSource", draft.isOpenSource)
            .put("pricingType", draft.pricingType)
            .put("submitForReview", draft.submitForReview)
            .put("privacySummary", draft.privacySummary.trim().take(1000))
            .put("features", JSONArray(draft.features))
            .put("permissionsSummary", JSONArray(draft.permissionsSummary))
            .put("screenshots", JSONArray(draft.screenshots))
        draft.appId?.takeIf(String::isNotBlank)?.let { payload.put("appId", it) }
        draft.categoryId?.takeIf { it > 0 }?.let { payload.put("categoryId", it) }
        draft.iconUrl?.takeIf(String::isNotBlank)?.let { payload.put("iconUrl", it) }
        draft.coverUrl?.takeIf(String::isNotBlank)?.let { payload.put("coverUrl", it) }
        draft.videoUrl?.takeIf(String::isNotBlank)?.let { payload.put("videoUrl", it) }
        draft.license?.takeIf(String::isNotBlank)?.let { payload.put("license", it) }
        val data = post("/api/v1/apps/developer", payload) ?: throw IOException("保存失败，服务端无响应")
        data.optString("appId").takeIf(String::isNotBlank) ?: throw IOException("保存失败，未返回应用编号")
    }

    suspend fun withdrawRevision(appId: String) = withContext(Dispatchers.IO) {
        post("/api/v1/apps/developer", JSONObject().put("action", "withdraw_revision").put("appId", appId))
        Unit
    }

    suspend fun toggleAppStatus(appId: String, status: String) = withContext(Dispatchers.IO) {
        post(
            "/api/v1/apps/developer",
            JSONObject().put("action", "toggle_app_status").put("appId", appId).put("status", status),
        )
        Unit
    }

    suspend fun deleteApp(appId: String) = withContext(Dispatchers.IO) {
        post("/api/v1/apps/developer", JSONObject().put("action", "delete_app").put("appId", appId))
        Unit
    }

    /** 图标 / 封面 / 截图走与内容一致的媒体通道：先 staging 上传，再把返回地址写进修订。 */
    suspend fun uploadAppImage(fileName: String, mimeType: String, bytes: ByteArray, heika: HeikaRepository): String =
        withContext(Dispatchers.IO) {
            val uploadId = java.util.UUID.randomUUID().toString()
            val data = heika.uploadImage(
                postId = null,
                uploadId = uploadId,
                fileName = fileName,
                mimeType = mimeType,
                bytes = bytes,
                sortOrder = 0,
            )
            data.optString("url").takeIf(String::isNotBlank)
                ?: throw IOException("图片已上传但未返回可用地址")
        }

    suspend fun addVersion(appId: String, versionName: String, changelog: String, minOs: String?): Boolean =
        withContext(Dispatchers.IO) {
            val payload = JSONObject()
                .put("action", "add_version")
                .put("appId", appId)
                .put("versionName", versionName.trim())
                .put("changelog", changelog.trim().take(2000))
            minOs?.takeIf(String::isNotBlank)?.let { payload.put("minOs", it.trim()) }
            post("/api/v1/apps/developer", payload) != null
        }

    // ---------------------------------------------------------------- 开发者

    suspend fun developer(): AppsDeveloperData = withContext(Dispatchers.IO) {
        val data = request("/api/v1/apps/developer") ?: JSONObject()
        AppsDeveloperData(
            enabled = data.optBoolean("enabled", true),
            developer = data.optJSONObject("developer")?.let { row ->
                NativeAppDeveloper(
                    id = row.optString("id"),
                    slug = row.optString("slug"),
                    displayName = row.optString("display_name").ifBlank { row.optString("displayName") },
                    bio = row.optString("bio"),
                    avatarUrl = row.optString("avatar_url").takeIf(String::isNotBlank),
                    websiteUrl = row.optString("website_url").takeIf(String::isNotBlank),
                    verified = row.optBoolean("verified"),
                )
            },
            role = data.optString("role").takeIf(String::isNotBlank),
            categories = data.optJSONArray("categories").jsonObjects().mapNotNull { row ->
                val id = row.optInt("id")
                if (id <= 0) null else NativeAppCategory(
                    id = id.toString(),
                    slug = row.optString("slug"),
                    name = row.optString("name"),
                    description = "",
                )
            },
            apps = data.optJSONArray("apps").jsonObjects().map(::developerApp),
            stats = data.optJSONObject("stats")?.let { row ->
                AppsDeveloperStats(
                    totalApps = row.optInt("totalApps"),
                    publishedApps = row.optInt("publishedApps"),
                    draftApps = row.optInt("draftApps"),
                    totalViews = row.optLong("totalViews"),
                    totalAcquisitions = row.optLong("totalAcquisitions"),
                    ratingAverage = row.optDouble("ratingAverage", 0.0),
                )
            },
        )
    }

    /** 工作台的 apps 是 apps 表原始行，名称/标语在 revisions 里，不能按公开 DTO 解析。 */
    private fun developerApp(row: JSONObject): DeveloperApp {
        val revisions = row.optJSONArray("revisions").jsonObjects()
        val latest = revisions.firstOrNull()
        val versions = row.optJSONArray("versions").jsonObjects()
        val channels = row.optJSONArray("channels").jsonObjects()
        val files = row.optJSONArray("files").jsonObjects()
        return DeveloperApp(
            id = row.optString("id"),
            slug = row.optString("slug"),
            status = row.optString("status"),
            name = latest?.optString("name").orEmpty().ifBlank { row.optString("slug") },
            tagline = latest?.optString("tagline").orEmpty(),
            iconUrl = latest?.optString("icon_url")?.takeIf(String::isNotBlank),
            categoryId = row.optInt("category_id").takeIf { it > 0 },
            pricingType = row.optString("pricing_type").ifBlank { "free" },
            isOpenSource = row.optBoolean("is_open_source"),
            license = row.optString("license").takeIf(String::isNotBlank),
            revisionStatus = latest?.optString("status").orEmpty(),
            revisionCount = revisions.size,
            versionCount = versions.size,
            latestVersion = versions.firstOrNull()?.optString("version_name").orEmpty(),
            viewCount = row.optLong("view_count"),
            acquisitionCount = row.optLong("acquisition_count"),
            updatedAt = row.optString("updated_at"),
            channels = channels.map { ch ->
                NativeAppChannel(
                    id = ch.optString("id"),
                    channelType = ch.optString("channel_type"),
                    label = ch.optString("label").ifBlank { channelLabel(ch.optString("channel_type")) },
                    url = ch.optString("url").takeIf(String::isNotBlank),
                    fileId = ch.optString("file_id").takeIf(String::isNotBlank),
                    targetPlatforms = ch.optJSONArray("target_platforms").stringList(),
                    requiresEntitlement = ch.optString("requires_entitlement_key").isNotBlank(),
                    isAvailable = ch.optBoolean("is_available", true),
                )
            },
            fileCount = files.count { !it.optBoolean("recalled") },
            latestRevisionId = latest?.optString("id")?.takeIf(String::isNotBlank),
        )
    }

    // ---------------------------------------------------------------- 解析

    private fun category(row: JSONObject) = NativeAppCategory(
        id = row.optString("id"),
        slug = row.optString("slug"),
        name = row.optString("name"),
        description = row.optString("description"),
    )

    private fun app(row: JSONObject) = NativeApp(
        id = row.optString("id"),
        slug = row.optString("slug"),
        name = row.optString("name").ifBlank { row.optString("slug") },
        tagline = row.optString("tagline"),
        description = row.optString("description"),
        iconUrl = row.optString("iconUrl").takeIf(String::isNotBlank),
        coverUrl = row.optString("coverUrl").takeIf(String::isNotBlank),
        screenshots = row.optJSONArray("screenshots").stringList(),
        videoUrl = row.optString("videoUrl").takeIf(String::isNotBlank),
        features = row.optJSONArray("features").stringList(),
        permissionsSummary = row.optJSONArray("permissionsSummary").stringList(),
        privacySummary = row.optString("privacySummary"),
        pricingType = row.optString("pricingType").ifBlank { "free" },
        priceCoins = row.optLong("priceCoins"),
        featured = row.optBoolean("featured"),
        isOpenSource = row.optBoolean("isOpenSource"),
        license = row.optString("license").takeIf(String::isNotBlank),
        sourceType = row.optString("sourceType").ifBlank { "original" },
        originalAuthor = row.optString("originalAuthor").takeIf(String::isNotBlank),
        originalUrl = row.optString("originalUrl").takeIf(String::isNotBlank),
        viewCount = row.optLong("viewCount"),
        acquisitionCount = row.optLong("acquisitionCount"),
        favoriteCount = row.optLong("favoriteCount"),
        ratingAverage = row.optDouble("ratingAverage", 0.0),
        ratingCount = row.optInt("ratingCount"),
        developer = row.optJSONObject("developer")?.let { dev ->
            NativeAppDeveloper(
                id = dev.optString("id"),
                slug = dev.optString("slug"),
                displayName = dev.optString("displayName").ifBlank { dev.optString("display_name") },
                bio = dev.optString("bio"),
                avatarUrl = dev.optString("avatarUrl").takeIf(String::isNotBlank),
                websiteUrl = dev.optString("websiteUrl").takeIf(String::isNotBlank),
                verified = dev.optBoolean("verified"),
            )
        },
        category = row.optJSONObject("category")?.let { cat ->
            NativeAppCategory(
                id = cat.optString("id"),
                slug = cat.optString("slug"),
                name = cat.optString("name"),
                description = "",
            )
        },
        channels = row.optJSONArray("channels").jsonObjects().map { ch ->
            NativeAppChannel(
                id = ch.optString("id"),
                channelType = ch.optString("channelType"),
                label = ch.optString("label").ifBlank { channelLabel(ch.optString("channelType")) },
                url = ch.optString("url").takeIf(String::isNotBlank),
                fileId = ch.optString("fileId").takeIf(String::isNotBlank),
                fileName = ch.optString("fileName").takeIf(String::isNotBlank),
                fileSizeBytes = ch.optLong("fileSizeBytes"),
                fileSha256 = ch.optString("fileSha256").takeIf(String::isNotBlank),
                targetPlatforms = ch.optJSONArray("targetPlatforms").stringList(),
                requiresEntitlement = ch.optString("requiresEntitlementKey").isNotBlank(),
                isAvailable = ch.optBoolean("isAvailable", true),
            )
        },
        versions = row.optJSONArray("versions").jsonObjects().map { v ->
            NativeAppVersion(
                id = v.optString("id"),
                versionName = v.optString("versionName"),
                versionCode = v.optInt("versionCode", 1),
                changelog = v.optString("changelog"),
                minOs = v.optString("minOs").takeIf(String::isNotBlank),
                architectures = v.optJSONArray("architectures").stringList(),
                isLatest = v.optBoolean("isLatest"),
            )
        },
        updatedAt = row.optString("updatedAt"),
    )

    private fun review(row: JSONObject) = NativeAppReview(
        id = row.optString("id"),
        userId = row.optString("user_id"),
        rating = row.optInt("rating"),
        body = row.optString("body"),
        versionName = row.optString("version_name").takeIf(String::isNotBlank),
        createdAt = row.optString("created_at"),
        nickname = row.optJSONObject("profiles")?.optString("nickname")?.takeIf(String::isNotBlank),
    )

    private fun relatedApp(row: JSONObject) = NativeApp(
        id = row.optString("id"),
        slug = row.optString("slug"),
        name = row.optString("name").ifBlank { row.optString("slug") },
        tagline = row.optString("tagline"),
        description = "",
        iconUrl = row.optString("iconUrl").takeIf(String::isNotBlank),
        coverUrl = null,
        screenshots = emptyList(),
        videoUrl = null,
        features = emptyList(),
        permissionsSummary = emptyList(),
        privacySummary = "",
        pricingType = row.optString("pricingType").ifBlank { "free" },
        priceCoins = 0,
        featured = false,
        isOpenSource = false,
        license = null,
        sourceType = "original",
        originalAuthor = null,
        originalUrl = null,
        viewCount = 0,
        acquisitionCount = 0,
        favoriteCount = 0,
        ratingAverage = 0.0,
        ratingCount = 0,
        developer = null,
        category = null,
        channels = emptyList(),
        versions = emptyList(),
        updatedAt = "",
    )

    // ---------------------------------------------------------------- 底层

    private fun slugPath(slugOrId: String) = "/api/v1/apps/${encodePath(slugOrId)}"

    private suspend fun request(path: String, method: String = "GET", body: JSONObject? = null): JSONObject? {
        val url = BuildConfig.API_BASE_URL + path
        var token = auth.currentToken()
        var response = send(url, method, body, token)
        if (response.code() == 401 && token != null) {
            response.body()?.close()
            response.errorBody()?.close()
            val refreshed = auth.retryAfterUnauthorized()
            if (refreshed != null) {
                token = refreshed
                response = send(url, method, body, token)
            }
        }
        val result = response
        val content = (if (result.isSuccessful) result.body() else result.errorBody())?.use { it.string() }.orEmpty()
        val root = if (content.isBlank()) JSONObject() else runCatching { JSONObject(content) }.getOrElse { JSONObject() }
        if (!result.isSuccessful) {
            val message = sequenceOf("error", "message", "details").map { root.optString(it) }.firstOrNull { it.isNotBlank() }
            throw IOException(message ?: "应用中心暂时不可用（HTTP ${result.code()}）")
        }
        val data = if (root.has("data") && !root.isNull("data")) root.opt("data") else root
        return data as? JSONObject
    }

    private suspend fun post(path: String, body: JSONObject): JSONObject? = request(path, "POST", body)

    private suspend fun send(url: String, method: String, body: JSONObject?, token: String?): Response<ResponseBody> {
        val authorization = token?.let { "Bearer $it" }
        return if (method == "POST") {
            api.post(url, authorization, (body ?: JSONObject()).toString().toRequestBody(JSON))
        } else {
            api.get(url, authorization)
        }
    }

    private fun encode(value: String): String = java.net.URLEncoder.encode(value, Charsets.UTF_8.name())

    /** 路径段编码：slug 里可能带空格或中文，斜杠必须转义以免越级到别的路由。 */
    private fun encodePath(value: String): String =
        java.net.URLEncoder.encode(value.trim(), Charsets.UTF_8.name()).replace("+", "%20")

    private fun channelLabel(type: String): String = when (type) {
        "heika_hosted" -> "黑卡托管安装包"
        "play_store" -> "Google Play"
        "app_store" -> "App Store"
        "github_release" -> "GitHub Releases"
        "web_app" -> "网页版"
        "external" -> "外部下载"
        else -> "获取渠道"
    }

    private companion object {
        val JSON = "application/json; charset=utf-8".toMediaType()
    }
}

// -------------------------------------------------------------------- 模型

data class NativeAppCategory(
    val id: String,
    val slug: String,
    val name: String,
    val description: String = "",
)

data class NativeAppDeveloper(
    val id: String,
    val slug: String,
    val displayName: String,
    val bio: String = "",
    val avatarUrl: String? = null,
    val websiteUrl: String? = null,
    val verified: Boolean = false,
)

data class NativeAppChannel(
    val id: String,
    val channelType: String,
    val label: String,
    val url: String? = null,
    val fileId: String? = null,
    val fileName: String? = null,
    val fileSizeBytes: Long = 0,
    val fileSha256: String? = null,
    val targetPlatforms: List<String> = emptyList(),
    val requiresEntitlement: Boolean = false,
    val isAvailable: Boolean = true,
) {
    val isHosted: Boolean get() = channelType == "heika_hosted" || fileId != null
}

data class NativeAppVersion(
    val id: String,
    val versionName: String,
    val versionCode: Int,
    val changelog: String = "",
    val minOs: String? = null,
    val architectures: List<String> = emptyList(),
    val isLatest: Boolean = false,
)

data class NativeAppReview(
    val id: String,
    val userId: String,
    val rating: Int,
    val body: String,
    val versionName: String? = null,
    val createdAt: String,
    val nickname: String? = null,
)

data class NativeApp(
    val id: String,
    val slug: String,
    val name: String,
    val tagline: String,
    val description: String,
    val iconUrl: String?,
    val coverUrl: String?,
    val screenshots: List<String>,
    val videoUrl: String?,
    val features: List<String>,
    val permissionsSummary: List<String>,
    val privacySummary: String,
    val pricingType: String,
    val priceCoins: Long,
    val featured: Boolean,
    val isOpenSource: Boolean,
    val license: String?,
    val sourceType: String,
    val originalAuthor: String?,
    val originalUrl: String?,
    val viewCount: Long,
    val acquisitionCount: Long,
    val favoriteCount: Long,
    val ratingAverage: Double,
    val ratingCount: Int,
    val developer: NativeAppDeveloper?,
    val category: NativeAppCategory?,
    val channels: List<NativeAppChannel>,
    val versions: List<NativeAppVersion>,
    val updatedAt: String,
) {
    /** 价格文案：付费应用显示黑卡币，其余按定价类型给语义标签，不臆造金额。 */
    val priceLabel: String
        get() = when {
            pricingType == "paid" && priceCoins > 0 -> "$priceCoins 黑卡币"
            pricingType == "paid" -> "付费"
            pricingType == "freemium" -> "免费 + 内购"
            else -> "免费"
        }

    val ratingLabel: String get() = if (ratingCount > 0) String.format("%.1f", ratingAverage) else "—"
}

data class AppsSection(
    val key: String,
    val title: String,
    val subtitle: String?,
    val items: List<NativeApp>,
)

data class AppsFeed(
    val enabled: Boolean = true,
    val categories: List<NativeAppCategory> = emptyList(),
    val sections: List<AppsSection> = emptyList(),
    val items: List<NativeApp> = emptyList(),
    val total: Int = 0,
    val page: Int = 1,
    val limit: Int = 16,
) {
    val isEmpty: Boolean get() = items.isEmpty() && sections.all { it.items.isEmpty() }
}

data class LinkedPost(
    val id: String,
    val clientId: Int?,
    val title: String,
    val channel: String,
    val createdAt: String,
)

data class LinkedProduct(
    val id: String,
    val title: String,
    val pricePoints: Long,
    val productStatus: String,
)

data class AppsRating(val average: Double, val count: Int)

data class AppsDetail(
    val app: NativeApp,
    val redirectedFrom: String? = null,
    val reviews: List<NativeAppReview> = emptyList(),
    val ratingBreakdown: Map<Int, Int> = emptyMap(),
    val related: List<NativeApp> = emptyList(),
    val myReview: NativeAppReview? = null,
    val linkedPosts: List<LinkedPost> = emptyList(),
    val linkedProducts: List<LinkedProduct> = emptyList(),
    val favorited: Boolean = false,
    val isTeam: Boolean = false,
    val hasPendingClaim: Boolean = false,
)

sealed interface AppsAcquireResult {
    data class Download(
        val url: String,
        val fileName: String,
        val sizeBytes: Long,
        val sha256: String?,
        val expiresInSeconds: Int,
    ) : AppsAcquireResult

    data class External(val url: String, val channelType: String) : AppsAcquireResult
}

data class AppsMineItem(
    val id: String,
    val slug: String,
    val name: String,
    val iconUrl: String?,
    val createdAt: String,
    val eventType: String? = null,
)

data class AppsMineEntitlement(
    val id: String,
    val title: String,
    val pricePoints: Long,
    val grantedAt: String,
)

data class AppsMine(
    val acquisitions: List<AppsMineItem> = emptyList(),
    val favorites: List<AppsMineItem> = emptyList(),
    val entitlements: List<AppsMineEntitlement> = emptyList(),
) {
    val isEmpty: Boolean get() = acquisitions.isEmpty() && favorites.isEmpty()
}

data class AppsDeveloperStats(
    val totalApps: Int = 0,
    val publishedApps: Int = 0,
    val draftApps: Int = 0,
    val totalViews: Long = 0,
    val totalAcquisitions: Long = 0,
    val ratingAverage: Double = 0.0,
)

data class AppsDeveloperData(
    val enabled: Boolean = true,
    val developer: NativeAppDeveloper? = null,
    val role: String? = null,
    val categories: List<NativeAppCategory> = emptyList(),
    val apps: List<DeveloperApp> = emptyList(),
    val stats: AppsDeveloperStats? = null,
)

/** 开发者工作台里的一个应用：状态、修订、渠道与文件数量，字段来自 apps 表原始行。 */
data class DeveloperApp(
    val id: String,
    val slug: String,
    val status: String,
    val name: String,
    val tagline: String = "",
    val iconUrl: String? = null,
    val categoryId: Int? = null,
    val pricingType: String = "free",
    val isOpenSource: Boolean = false,
    val license: String? = null,
    val revisionStatus: String = "",
    val revisionCount: Int = 0,
    val versionCount: Int = 0,
    val latestVersion: String = "",
    val viewCount: Long = 0,
    val acquisitionCount: Long = 0,
    val updatedAt: String = "",
    val channels: List<NativeAppChannel> = emptyList(),
    val fileCount: Int = 0,
    val latestRevisionId: String? = null,
) {
    val statusLabel: String
        get() = when (status) {
            "published" -> "已发布"
            "pending_review" -> "审核中"
            "draft" -> "草稿"
            "rejected" -> "已驳回"
            "changes_requested" -> "需修改"
            "suspended" -> "已下架"
            "unlisted" -> "已隐藏"
            else -> status
        }

    val isLive: Boolean get() = status == "published"
}

/** 发布表单的草稿模型：只承载用户输入，不改写服务端字段名。 */
data class AppDraft(
    val appId: String? = null,
    val name: String = "",
    val tagline: String = "",
    val description: String = "",
    val categoryId: Int? = null,
    val isOpenSource: Boolean = false,
    val license: String? = null,
    val pricingType: String = "free",
    val iconUrl: String? = null,
    val coverUrl: String? = null,
    val videoUrl: String? = null,
    val screenshots: List<String> = emptyList(),
    val features: List<String> = emptyList(),
    val privacySummary: String = "",
    val permissionsSummary: List<String> = emptyList(),
    val submitForReview: Boolean = false,
)

// -------------------------------------------------------------------- 工具

internal fun JSONArray?.stringList(): List<String> {
    val array = this ?: return emptyList()
    return buildList(array.length()) {
        for (index in 0 until array.length()) {
            val value = array.optString(index)
            if (value.isNotBlank()) add(value)
        }
    }
}
