package com.heika.nativeapp.feature.detail

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import coil3.compose.AsyncImage
import com.heika.nativeapp.auth.AuthRepository
import com.heika.nativeapp.core.data.BuildConfig
import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaBottomSheetHost
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaNoticeBus
import com.heika.nativeapp.ui.HeikaNoticeKind
import com.heika.nativeapp.ui.LocalHeikaImageLoader
import com.heika.nativeapp.ui.heikaReadingPalette
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import java.net.URLEncoder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject

@EntryPoint
@InstallIn(SingletonComponent::class)
interface CommentReferencePickerEntryPoint {
    fun okHttpClient(): OkHttpClient
    fun authRepository(): AuthRepository
}

private data class ReferencePickerItem(
    val kind: String,
    val key: String,
    val title: String,
    val subtitle: String,
    val thumbUrl: String?,
)

private fun resolvePickerThumb(raw: String?): String? {
    val value = raw?.trim()?.takeIf { it.isNotBlank() && it != "null" } ?: return null
    return when {
        value.startsWith("http://", ignoreCase = true) || value.startsWith("https://", ignoreCase = true) -> value
        value.startsWith("//") -> "https:$value"
        value.startsWith("/") -> BuildConfig.API_BASE_URL.trimEnd('/') + value
        else -> value
    }
}

private suspend fun fetchCommentReferenceItems(
    context: Context,
    kind: String,
    scope: String,
    query: String,
): Result<List<ReferencePickerItem>> = withContext(Dispatchers.IO) {
    runCatching {
        val deps = EntryPointAccessors.fromApplication(
            context.applicationContext,
            CommentReferencePickerEntryPoint::class.java,
        )
        val client = deps.okHttpClient()
        val auth = deps.authRepository()
        val encodedQ = URLEncoder.encode(query.trim(), "UTF-8")
        val url = "${BuildConfig.API_BASE_URL.trimEnd('/')}/api/v1/comments/reference-picker" +
            "?kind=$kind&scope=$scope&q=$encodedQ&limit=15"

        var token = runCatching { auth.currentToken() }.getOrNull()
        fun buildReq(tok: String?): Request = Request.Builder()
            .url(url)
            .get()
            .apply {
                if (!tok.isNullOrBlank()) header("Authorization", "Bearer $tok")
            }
            .build()

        var response = client.newCall(buildReq(token)).execute()
        if (response.code == 401 && !token.isNullOrBlank()) {
            response.close()
            val refreshed = runCatching { auth.retryAfterUnauthorized() }.getOrNull()
            token = refreshed
            response = client.newCall(buildReq(refreshed)).execute()
        }

        response.use { res ->
            val raw = res.body?.string().orEmpty()
            if (res.code == 401 && scope == "mine" && kind == "posts") {
                error(HeikaLocale.t("请先登录后查看我发布的文章"))
            }
            if (!res.isSuccessful) {
                val msg = runCatching { JSONObject(raw).optString("error") }.getOrNull()?.takeIf(String::isNotBlank)
                error(msg ?: HeikaLocale.t("加载失败（HTTP ${res.code}）"))
            }
            val root = if (raw.isBlank()) JSONObject() else JSONObject(raw)
            val dataObj = root.optJSONObject("data")
            val itemsArr: JSONArray = dataObj?.optJSONArray("items")
                ?: root.optJSONArray("items")
                ?: root.optJSONArray("data")
                ?: JSONArray()
            buildList {
                for (i in 0 until itemsArr.length()) {
                    val obj = itemsArr.optJSONObject(i) ?: continue
                    if (kind == "apps") {
                        val slug = obj.optString("slug").takeIf(String::isNotBlank) ?: continue
                        val name = obj.optString("name").ifBlank { obj.optString("title") }.ifBlank { slug }
                        val subtitle = obj.optString("tagline")
                            .ifBlank { obj.optString("category") }
                            .ifBlank { obj.optString("developer_name") }
                        val thumb = resolvePickerThumb(
                            obj.optString("icon_url").ifBlank { obj.optString("iconUrl") },
                        )
                        add(ReferencePickerItem("app", slug, name, subtitle, thumb))
                    } else {
                        val id = obj.optString("id").takeIf { it.isNotBlank() && it != "null" }
                            ?: obj.optInt("client_id", 0).takeIf { it > 0 }?.toString()
                            ?: continue
                        val title = obj.optString("title").ifBlank { HeikaLocale.t("未命名内容") }
                        val author = obj.optString("author_name")
                            .ifBlank { obj.optJSONObject("author")?.optString("nickname").orEmpty() }
                        val tag = obj.optString("tag")
                        val date = obj.optString("created_at").ifBlank { obj.optString("date") }.take(10)
                        val subtitle = listOf(author, tag, date).filter(String::isNotBlank).joinToString(" · ")
                        val thumb = resolvePickerThumb(
                            obj.optString("thumbnail").ifBlank { obj.optString("cover_url") },
                        )
                        add(ReferencePickerItem("post", id, title, subtitle, thumb))
                    }
                }
            }
        }
    }
}

@Composable
fun CommentReferencePickerSheet(
    visible: Boolean,
    currentCount: Int,
    onSelectToken: (String) -> Unit,
    onDismiss: () -> Unit,
    darkSurface: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val reading = heikaReadingPalette()
    val panelColor = if (darkSurface) Color(0xFF151820) else reading.panel
    val titleColor = if (darkSurface) Color.White else reading.title
    val secondaryColor = if (darkSurface) Color.White.copy(alpha = 0.68f) else reading.secondary
    val mutedColor = if (darkSurface) Color.White.copy(alpha = 0.48f) else reading.muted
    val lineColor = if (darkSurface) Color.White.copy(alpha = 0.12f) else reading.line
    val fieldColor = if (darkSurface) Color.White.copy(alpha = 0.08f) else reading.field
    val accentColor = if (darkSurface) Color(0xFFD8BA7A) else reading.accent

    var kind by remember { mutableStateOf("posts") }
    var scope by remember { mutableStateOf("mine") }
    var query by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var items by remember { mutableStateOf<List<ReferencePickerItem>>(emptyList()) }
    var retryTick by remember { mutableIntStateOf(0) }

    LaunchedEffect(visible, kind, scope, query, retryTick) {
        if (!visible) return@LaunchedEffect
        loading = true
        error = null
        if (query.isNotBlank()) delay(280L)
        val result = fetchCommentReferenceItems(
            context = context,
            kind = kind,
            scope = if (kind == "posts") scope else "all",
            query = query,
        )
        loading = false
        result.onSuccess { list ->
            items = list
            error = null
        }.onFailure { err ->
            items = emptyList()
            error = err.message ?: HeikaLocale.t("加载失败，请重试")
        }
    }

    if (visible) {
        BackHandler(enabled = true) { onDismiss() }
    }
    HeikaBottomSheetHost(
        visible = visible,
        onDismiss = onDismiss,
        scrimAlpha = 0.42f,
        modifier = modifier.zIndex(70f),
    ) { requestDismiss ->
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 300.dp, max = 468.dp)
                .clip(RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp))
                .background(panelColor)
                .border(0.6.dp, lineColor, RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp))
                .imePadding()
                .navigationBarsPadding()
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {},
        ) {
            Box(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 4.dp), contentAlignment = Alignment.Center) {
                Box(Modifier.width(36.dp).height(4.dp).clip(RoundedCornerShape(999.dp)).background(lineColor))
            }
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    HeikaLocale.t("引用内容"),
                    color = titleColor,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(accentColor.copy(alpha = 0.14f))
                        .padding(horizontal = 7.dp, vertical = 2.dp),
                ) {
                    Text(
                        "$currentCount / $MAX_COMMENT_REFERENCES",
                        color = accentColor,
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.Medium,
                    )
                }
                Spacer(Modifier.weight(1f))
                Box(
                    modifier = Modifier
                        .size(30.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .clickable(onClick = requestDismiss),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(HeikaIcons.Close, contentDescription = HeikaLocale.t("关闭"), tint = mutedColor, modifier = Modifier.size(16.dp))
                }
            }

            // Primary Tabs: 文章 / 应用 + optional scope switch for posts
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                listOf("posts" to HeikaLocale.t("文章"), "apps" to HeikaLocale.t("应用")).forEach { (key, label) ->
                    val active = kind == key
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (active) accentColor.copy(alpha = 0.18f) else fieldColor)
                            .border(0.7.dp, if (active) accentColor.copy(alpha = 0.50f) else Color.Transparent, RoundedCornerShape(999.dp))
                            .clickable { kind = key }
                            .padding(horizontal = 13.dp, vertical = 5.5.dp),
                    ) {
                        Text(
                            label,
                            color = if (active) accentColor else secondaryColor,
                            fontSize = 12.sp,
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                        )
                    }
                }
                if (kind == "posts") {
                    Spacer(Modifier.weight(1f))
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(fieldColor)
                            .padding(2.dp),
                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        listOf("mine" to HeikaLocale.t("我发布的"), "all" to HeikaLocale.t("全站公开")).forEach { (sc, label) ->
                            val active = scope == sc
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (active) panelColor else Color.Transparent)
                                    .clickable { scope = sc }
                                    .padding(horizontal = 9.dp, vertical = 3.5.dp),
                            ) {
                                Text(
                                    label,
                                    color = if (active) titleColor else mutedColor,
                                    fontSize = 11.sp,
                                    fontWeight = if (active) FontWeight.Medium else FontWeight.Normal,
                                )
                            }
                        }
                    }
                }
            }

            // Debounced search box (no autofocus)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 8.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(fieldColor)
                    .padding(horizontal = 11.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(HeikaIcons.Search, contentDescription = null, tint = mutedColor, modifier = Modifier.size(15.dp))
                Box(Modifier.weight(1f)) {
                    if (query.isEmpty()) {
                        Text(
                            if (kind == "posts") HeikaLocale.t("搜索文章标题…") else HeikaLocale.t("搜索应用名称…"),
                            color = mutedColor,
                            fontSize = 13.sp,
                        )
                    }
                    BasicTextField(
                        value = query,
                        onValueChange = { query = it.take(60) },
                        singleLine = true,
                        cursorBrush = SolidColor(accentColor),
                        textStyle = TextStyle(
                            color = titleColor,
                            fontSize = 13.sp,
                            fontFamily = LocalTextStyle.current.fontFamily,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (query.isNotEmpty()) {
                    Icon(
                        HeikaIcons.Close,
                        contentDescription = HeikaLocale.t("清空搜索"),
                        tint = mutedColor,
                        modifier = Modifier
                            .size(14.dp)
                            .clickable { query = "" },
                    )
                }
            }

            Box(Modifier.fillMaxWidth().height(0.8.dp).background(lineColor))

            Box(Modifier.weight(1f).fillMaxWidth()) {
                when {
                    loading -> {
                        Box(Modifier.fillMaxWidth().padding(vertical = 36.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = accentColor)
                        }
                    }
                    error != null -> {
                        Column(
                            Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 28.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(error.orEmpty(), color = secondaryColor, fontSize = 12.5.sp)
                            TextButton(onClick = { retryTick += 1 }) {
                                Text(HeikaLocale.t("重试"), color = accentColor, fontSize = 12.5.sp)
                            }
                        }
                    }
                    items.isEmpty() -> {
                        Box(Modifier.fillMaxWidth().padding(vertical = 36.dp), contentAlignment = Alignment.Center) {
                            Text(
                                if (kind == "posts" && scope == "mine" && query.isBlank()) {
                                    HeikaLocale.t("你还没有已发布的文章，可切换到「全站公开」")
                                } else {
                                    HeikaLocale.t("没有找到匹配的内容")
                                },
                                color = mutedColor,
                                fontSize = 12.5.sp,
                            )
                        }
                    }
                    else -> {
                        val imageLoader = LocalHeikaImageLoader.current
                        LazyColumn(
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            items(items, key = { "${it.kind}:${it.key}" }) { item ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .clickable {
                                            if (currentCount >= MAX_COMMENT_REFERENCES) {
                                                HeikaNoticeBus.show(
                                                    HeikaLocale.t("每条评论最多引用 $MAX_COMMENT_REFERENCES 个内容"),
                                                    HeikaNoticeKind.WARNING,
                                                )
                                            } else {
                                                val token = formatCommentReferenceToken(item.kind, item.key, item.title)
                                                onSelectToken(token)
                                                requestDismiss()
                                            }
                                        }
                                        .padding(horizontal = 8.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(36.dp)
                                            .clip(RoundedCornerShape(9.dp))
                                            .background(fieldColor),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        if (!item.thumbUrl.isNullOrBlank()) {
                                            AsyncImage(
                                                model = item.thumbUrl,
                                                imageLoader = imageLoader,
                                                contentDescription = item.title,
                                                contentScale = ContentScale.Crop,
                                                modifier = Modifier.size(36.dp),
                                            )
                                        } else {
                                            Icon(
                                                if (item.kind == "app") HeikaIcons.Blocks else HeikaIcons.Content,
                                                contentDescription = null,
                                                tint = accentColor,
                                                modifier = Modifier.size(17.dp),
                                            )
                                        }
                                    }
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(
                                            item.title,
                                            color = titleColor,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Medium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        if (item.subtitle.isNotBlank()) {
                                            Text(
                                                item.subtitle,
                                                color = mutedColor,
                                                fontSize = 11.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                    Icon(
                                        HeikaIcons.Add,
                                        contentDescription = HeikaLocale.t("插入引用"),
                                        tint = accentColor,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
