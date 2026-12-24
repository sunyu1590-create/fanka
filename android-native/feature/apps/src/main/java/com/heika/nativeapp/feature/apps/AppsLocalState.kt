package com.heika.nativeapp.feature.apps

import android.content.Context
import androidx.core.content.edit
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton
import org.json.JSONArray
import org.json.JSONObject

data class SavedFilterPreset(
    val id: String,
    val label: String,
    val category: String,
    val pricing: String,
    val openSource: Boolean,
    val platforms: Set<String>,
    val channels: Set<String>,
)

data class ContinuityAppRecord(
    val slug: String,
    val name: String,
    val tagline: String,
    val iconUrl: String?,
    val categoryName: String,
    val isLater: Boolean = false,
)

@Singleton
class AppsLocalState @Inject constructor(
    @ApplicationContext private val appContext: Context,
) {
    private val prefs = appContext.getSharedPreferences("heika_apps_local_v1", Context.MODE_PRIVATE)
    private val cacheDir: java.io.File by lazy {
        java.io.File(appContext.filesDir, "heika_apps_cache_v1").apply { mkdirs() }
    }

    private fun cacheFile(key: String): java.io.File {
        val safe = key.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(80).ifBlank { "default" }
        return java.io.File(cacheDir, "$safe.json")
    }

    /** 读取本地持久化 JSON 缓存（Stale-While-Revalidate 秒开）。 */
    fun readCachedJson(key: String): String? = runCatching {
        val f = cacheFile(key)
        if (f.exists() && f.length() in 2L..4_000_000L) f.readText(Charsets.UTF_8) else null
    }.getOrNull()

    /** 写入本地持久化 JSON 缓存（原子替换避免读到半截文件）。 */
    fun writeCachedJson(key: String, rawJson: String) {
        if (rawJson.isBlank()) return
        runCatching {
            val target = cacheFile(key)
            val tmp = java.io.File(cacheDir, "${target.name}.tmp")
            tmp.writeText(rawJson, Charsets.UTF_8)
            if (!tmp.renameTo(target)) {
                target.writeText(rawJson, Charsets.UTF_8)
                tmp.delete()
            }
        }
    }

    fun exploreBannerSeen(): Boolean = prefs.getBoolean("explore_seen", false)
    fun markExploreBannerSeen() = prefs.edit { putBoolean("explore_seen", true) }

    fun recentSearches(): List<String> {
        val raw = prefs.getString("recent_searches", null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { arr.optString(it).takeIf(String::isNotBlank) }.take(6)
        }.getOrDefault(emptyList())
    }

    fun addRecentSearch(query: String) {
        val clean = query.trim()
        if (clean.isBlank()) return
        val next = listOf(clean) + recentSearches().filterNot { it.equals(clean, ignoreCase = true) }
        prefs.edit { putString("recent_searches", JSONArray(next.take(8)).toString()) }
    }

    fun removeRecentSearch(query: String) {
        val next = recentSearches().filterNot { it == query }
        prefs.edit { putString("recent_searches", JSONArray(next).toString()) }
    }

    fun clearRecentSearches() = prefs.edit { remove("recent_searches") }

    fun savedFilterPresets(): List<SavedFilterPreset> {
        val raw = prefs.getString("filter_presets_v1", null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { i ->
                val o = arr.optJSONObject(i) ?: return@mapNotNull null
                val id = o.optString("id")
                val label = o.optString("label")
                if (id.isBlank() || label.isBlank()) return@mapNotNull null
                val plats = o.optJSONArray("platforms")?.let { a -> (0 until a.length()).mapNotNull { a.optString(it).takeIf(String::isNotBlank) }.toSet() } ?: emptySet()
                val chs = o.optJSONArray("channels")?.let { a -> (0 until a.length()).mapNotNull { a.optString(it).takeIf(String::isNotBlank) }.toSet() } ?: emptySet()
                SavedFilterPreset(
                    id = id,
                    label = label,
                    category = o.optString("category", "all").ifBlank { "all" },
                    pricing = o.optString("pricing", "all").ifBlank { "all" },
                    openSource = o.optBoolean("openSource", false),
                    platforms = plats,
                    channels = chs,
                )
            }.take(4)
        }.getOrDefault(emptyList())
    }

    fun saveFilterPreset(preset: SavedFilterPreset): List<SavedFilterPreset> {
        val next = (listOf(preset) + savedFilterPresets().filterNot { it.id == preset.id }).take(4)
        val arr = JSONArray()
        next.forEach { p ->
            arr.put(
                JSONObject()
                    .put("id", p.id)
                    .put("label", p.label)
                    .put("category", p.category)
                    .put("pricing", p.pricing)
                    .put("openSource", p.openSource)
                    .put("platforms", JSONArray(p.platforms.toList()))
                    .put("channels", JSONArray(p.channels.toList())),
            )
        }
        prefs.edit { putString("filter_presets_v1", arr.toString()) }
        return next
    }

    fun deleteFilterPreset(id: String): List<SavedFilterPreset> {
        val next = savedFilterPresets().filterNot { it.id == id }
        val arr = JSONArray()
        next.forEach { p ->
            arr.put(
                JSONObject()
                    .put("id", p.id)
                    .put("label", p.label)
                    .put("category", p.category)
                    .put("pricing", p.pricing)
                    .put("openSource", p.openSource)
                    .put("platforms", JSONArray(p.platforms.toList()))
                    .put("channels", JSONArray(p.channels.toList())),
            )
        }
        prefs.edit { putString("filter_presets_v1", arr.toString()) }
        return next
    }

    fun acquiredSlugs(): Set<String> = prefs.getStringSet("acquired_slugs", emptySet()) ?: emptySet()

    fun markAcquired(slug: String) {
        if (slug.isBlank()) return
        val next = acquiredSlugs() + slug
        prefs.edit { putStringSet("acquired_slugs", next) }
    }

    fun installLaterSlugs(): Set<String> = prefs.getStringSet("install_later_slugs", emptySet()) ?: emptySet()

    fun toggleInstallLater(slug: String, name: String, tagline: String, iconUrl: String?): Boolean {
        val current = installLaterSlugs()
        val adding = slug !in current
        val next = if (adding) current + slug else current - slug
        prefs.edit { putStringSet("install_later_slugs", next) }
        recordViewed(slug, name, tagline, iconUrl, if (adding) "稍后安装" else "最近查看")
        return adding
    }

    fun recordViewed(slug: String, name: String, tagline: String, iconUrl: String?, categoryName: String) {
        if (slug.isBlank()) return
        val existing = continuityApps().filterNot { it.slug == slug }
        val arr = JSONArray()
        arr.put(
            JSONObject()
                .put("slug", slug)
                .put("name", name)
                .put("tagline", tagline)
                .put("iconUrl", iconUrl ?: "")
                .put("categoryName", categoryName),
        )
        existing.take(9).forEach {
            arr.put(
                JSONObject()
                    .put("slug", it.slug)
                    .put("name", it.name)
                    .put("tagline", it.tagline)
                    .put("iconUrl", it.iconUrl ?: "")
                    .put("categoryName", it.categoryName),
            )
        }
        prefs.edit { putString("recent_viewed", arr.toString()) }
    }

    fun continuityApps(): List<ContinuityAppRecord> {
        val later = installLaterSlugs()
        val raw = prefs.getString("recent_viewed", null)
        val viewed = runCatching {
            val arr = JSONArray(raw ?: "[]")
            (0 until arr.length()).mapNotNull { idx ->
                val obj = arr.optJSONObject(idx) ?: return@mapNotNull null
                val slug = obj.optString("slug")
                if (slug.isBlank()) return@mapNotNull null
                ContinuityAppRecord(
                    slug = slug,
                    name = obj.optString("name").ifBlank { slug },
                    tagline = obj.optString("tagline"),
                    iconUrl = obj.optString("iconUrl").takeIf { it.isNotBlank() },
                    categoryName = if (slug in later) "稍后安装" else obj.optString("categoryName").ifBlank { "最近查看" },
                    isLater = slug in later,
                )
            }
        }.getOrDefault(emptyList())
        return viewed.sortedByDescending { it.isLater }
    }
}
