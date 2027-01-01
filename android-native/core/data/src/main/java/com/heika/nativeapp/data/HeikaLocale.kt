package com.heika.nativeapp.data

import android.content.Context
import java.util.Locale
import java.util.concurrent.CopyOnWriteArrayList
import org.json.JSONObject

/**
 * Process-wide localization store for HEIKA Android Native.
 * Pure Kotlin (no Compose dependency) so :core:data, ViewModels, and UI modules share one source of truth.
 * Backed by `assets/heika_en.json` plus compiled regex template rules for dynamic counts/sizes/durations.
 */
object HeikaLocale {
    const val MODE_SYSTEM = "system"
    const val MODE_ZH = "zh"
    const val MODE_EN = "en"
    const val ASSET_FILE = "heika_en.json"
    const val RULES_ASSET_FILE = "heika_en_rules.json"

    private val VALID_MODES = setOf(MODE_SYSTEM, MODE_ZH, MODE_EN)

    @Volatile
    var mode: String = MODE_SYSTEM
        private set

    @Volatile
    var resolvedLang: String = MODE_ZH
        private set

    @Volatile
    private var exactMap: Map<String, String> = emptyMap()

    @Volatile
    private var assetRules: List<TemplateRule> = emptyList()

    @Volatile
    private var initialized: Boolean = false

    @Volatile
    var reactiveLangReader: (() -> String)? = null

    private val listeners = CopyOnWriteArrayList<(String) -> Unit>()

    private data class TemplateRule(val regex: Regex, val transform: (MatchResult) -> String)

    private val templateRules: List<TemplateRule> = listOf(
        // Storage & sizes
        TemplateRule(Regex("""^总计\s*(.+)$""")) { m -> "Total ${m.groupValues[1]}" },
        TemplateRule(Regex("""^已用\s*(.+?)\s*/\s*(.+)$""")) { m -> "Used ${m.groupValues[1]} / ${m.groupValues[2]}" },
        TemplateRule(Regex("""^可用\s*(.+)$""")) { m -> "${m.groupValues[1]} free" },
        TemplateRule(Regex("""^当前已保留\s*(.+?)\s*/\s*(.+?)\s*·\s*超出后按最久未看自动淘汰$""")) { m ->
            "Saved ${m.groupValues[1]} / ${m.groupValues[2]} · Auto-evicts least recently viewed"
        },
        TemplateRule(Regex("""^当前已保留\s*(.+?)\s*/\s*(.+)$""")) { m ->
            "Saved ${m.groupValues[1]} / ${m.groupValues[2]}"
        },
        TemplateRule(Regex("""^图片\s*(.+)$""")) { m -> "Images ${m.groupValues[1]}" },
        TemplateRule(Regex("""^视频\s*(.+)$""")) { m -> "Videos ${m.groupValues[1]}" },
        TemplateRule(Regex("""^字体\s*(.+)$""")) { m -> "Fonts ${m.groupValues[1]}" },
        TemplateRule(Regex("""^私聊\s*(.+)$""")) { m -> "DM ${m.groupValues[1]}" },
        TemplateRule(Regex("""^清理已下载字体；当前「(.+)」将恢复为 OPPO Sans 4\.0$""")) { m ->
            "Clear downloaded fonts; \"${t(m.groupValues[1])}\" will reset to OPPO Sans 4.0"
        },
        TemplateRule(Regex("""^同时清理图片、首页视频与云端字体缓存（共\s*(.+)）$""")) { m ->
            "Clear image, banner video & cloud font caches (${m.groupValues[1]} total)"
        },
        TemplateRule(Regex("""^释放\s*(.+)$""")) { m -> "Free ${m.groupValues[1]}" },
        TemplateRule(Regex("""^占用可用空间\s*(.+)$""")) { m -> "${m.groupValues[1]} of free space" },
        // Fonts
        TemplateRule(Regex("""^已应用字体：(.+)$""")) { m -> "Font applied: ${t(m.groupValues[1])}" },
        // Counts & selections
        TemplateRule(Regex("""^已选\s*(\d+)\s*人$""")) { m -> "${m.groupValues[1]} selected" },
        TemplateRule(Regex("""^发送给\s*(\d+)\s*人$""")) { m -> "Send to ${m.groupValues[1]}" },
        TemplateRule(Regex("""^(\d+)\s*条未读\s*·\s*共\s*(\d+)\s*条$""")) { m ->
            "${m.groupValues[1]} unread · ${m.groupValues[2]} total"
        },
        TemplateRule(Regex("""^(\d+)\s*条未读$""")) { m -> "${m.groupValues[1]} unread" },
        TemplateRule(Regex("""^共\s*(\d+)\s*条$""")) { m -> "${m.groupValues[1]} total" },
        TemplateRule(Regex("""^共\s*(\d+)\s*篇$""")) { m -> "${m.groupValues[1]} posts" },
        TemplateRule(Regex("""^(\d+)/(\d+)\s*项(.*)$""")) { m ->
            "${m.groupValues[1]}/${m.groupValues[2]} items${translateInlineCounts(m.groupValues[3])}"
        },
        TemplateRule(Regex("""^全部\s*(\d+)$""")) { m -> "All ${m.groupValues[1]}" },
        TemplateRule(Regex("""^图文\s*(\d+)$""")) { m -> "Posts ${m.groupValues[1]}" },
        TemplateRule(Regex("""^视频\s*(\d+)$""")) { m -> "Videos ${m.groupValues[1]}" },
        TemplateRule(Regex("""^应用\s*(\d+)$""")) { m -> "Apps ${m.groupValues[1]}" },
        TemplateRule(Regex("""^创作者\s*(\d+)$""")) { m -> "Creator ${m.groupValues[1]}" },
        TemplateRule(Regex("""^互动\s*(\d+)$""")) { m -> "Activity ${m.groupValues[1]}" },
        TemplateRule(Regex("""^系统\s*(\d+)$""")) { m -> "System ${m.groupValues[1]}" },
        TemplateRule(Regex("""^可用\s*(\d+)$""")) { m -> "Available ${m.groupValues[1]}" },
        TemplateRule(Regex("""^生效中\s*(\d+)$""")) { m -> "Active ${m.groupValues[1]}" },
        TemplateRule(Regex("""^已使用\s*(\d+)$""")) { m -> "Used ${m.groupValues[1]}" },
        TemplateRule(Regex("""^已过期\s*(\d+)$""")) { m -> "Expired ${m.groupValues[1]}" },
        TemplateRule(Regex("""^已挂载\s*(\d+)\s*款$""")) { m -> "${m.groupValues[1]} linked" },
        TemplateRule(Regex("""^已添加\s*(\d+)\s*个$""")) { m -> "${m.groupValues[1]} added" },
        TemplateRule(Regex("""^上传中\s*(\d+)%$""")) { m -> "Uploading ${m.groupValues[1]}%" },
        TemplateRule(Regex("""^正在生成\s*(\d+)%$""")) { m -> "Generating ${m.groupValues[1]}%" },
        TemplateRule(Regex("""^最多\s*(\d+)\s*个$""")) { m -> "Up to ${m.groupValues[1]}" },
        TemplateRule(Regex("""^最多\s*(\d+)\s*款$""")) { m -> "Up to ${m.groupValues[1]}" },
        TemplateRule(Regex("""^一篇内容最多添加\s*(\d+)\s*项媒体$""")) { m -> "Up to ${m.groupValues[1]} media items per post" },
        TemplateRule(Regex("""^最多添加\s*(\d+)\s*项媒体$""")) { m -> "Up to ${m.groupValues[1]} media items" },
        TemplateRule(Regex("""^重试清理已移除图片（(\d+)）$""")) { m -> "Retry removing ${m.groupValues[1]} image(s)" },
        // Profile / User / Creator
        TemplateRule(Regex("""^用户编号\s*·\s*(.+)$""")) { m -> "UID · ${m.groupValues[1]}" },
        TemplateRule(Regex("""^第\s*(\d+)\s*天$""")) { m -> "Day ${m.groupValues[1]}" },
        TemplateRule(Regex("""^已连签\s*(\d+)\s*天\s*·\s*距下张卡还差\s*(\d+)\s*天$""")) { m ->
            "${m.groupValues[1]}-day streak · ${m.groupValues[2]} day(s) to next card"
        },
        TemplateRule(Regex("""^已连签\s*(\d+)\s*天$""")) { m -> "${m.groupValues[1]}-day streak" },
        TemplateRule(Regex("""^再发\s*(\d+)\s*篇作品可再得流量卡（当前已发\s*(\d+)\s*篇）$""")) { m ->
            "Publish ${m.groupValues[1]} more for another boost card (${m.groupValues[2]} posted)"
        },
        TemplateRule(Regex("""^剩\s*(\d+)\s*天\s*(\d+)\s*小时$""")) { m ->
            "${m.groupValues[1]}d ${m.groupValues[2]}h left"
        },
        TemplateRule(Regex("""^(\d+)\s*天内有效$""")) { m -> "Valid for ${m.groupValues[1]} days" },
        TemplateRule(Regex("""^(\d+)\s*天有效期$""")) { m -> "${m.groupValues[1]}-day validity" },
        TemplateRule(Regex("""^曝光\s*(.+?)\s*·\s*赞\s*(.+?)\s*·\s*藏\s*(.+)$""")) { m ->
            "Views ${m.groupValues[1]} · Likes ${m.groupValues[2]} · Saves ${m.groupValues[3]}"
        },
        TemplateRule(Regex("""^曝光\s*(.+)$""")) { m -> "Views ${m.groupValues[1]}" },
        TemplateRule(Regex("""^(\d+)\s*分钟前$""")) { m -> "${m.groupValues[1]}m ago" },
        TemplateRule(Regex("""^(\d+)\s*小时前$""")) { m -> "${m.groupValues[1]}h ago" },
        TemplateRule(Regex("""^(\d+)\s*天前$""")) { m -> "${m.groupValues[1]}d ago" },
        TemplateRule(Regex("""^(\d+)\s*秒前$""")) { m -> "${m.groupValues[1]}s ago" },
        TemplateRule(Regex("""^分享到(.+)$""")) { m -> "Share to ${t(m.groupValues[1])}" },
        TemplateRule(Regex("""^已发送给\s*(\d+)\s*位联系人$""")) { m -> "Sent to ${m.groupValues[1]} contact(s)" },
        TemplateRule(Regex("""^成功\s*(\d+)\s*位，失败\s*(\d+)\s*位.*$""")) { m ->
            "Sent ${m.groupValues[1]}, failed ${m.groupValues[2]}"
        },
        TemplateRule(Regex("""^(.+?)\s*·\s*默认$""")) { m -> "${m.groupValues[1]} · Default" },
        TemplateRule(Regex("""^已添加：(.+)$""")) { m -> "Added: ${m.groupValues[1]}" },
        TemplateRule(Regex("""^♪\s*(.+?)（点击移除）$""")) { m -> "♪ ${m.groupValues[1]} (tap to remove)" },
        TemplateRule(Regex("""^实况动图短片不能超过\s*(\d+)\s*秒（当前约\s*(\d+)\s*秒）$""")) { m ->
            "Live Photo clip must be under ${m.groupValues[1]}s (got ~${m.groupValues[2]}s)"
        },
        TemplateRule(Regex("""^版本\s*(.+)$""")) { m -> "Version ${m.groupValues[1]}" },
        TemplateRule(Regex("""^评论\s*(\d+)$""")) { m -> "Comments ${m.groupValues[1]}" },
        TemplateRule(Regex("""^回复\s*(.+)$""")) { m -> "Reply to ${m.groupValues[1]}" },
        TemplateRule(Regex("""^展开\s*(\d+)\s*条回复$""")) { m -> "Show ${m.groupValues[1]} replies" },
        TemplateRule(Regex("""^(\d+)\s*粉丝$""")) { m -> "${m.groupValues[1]} followers" },
        TemplateRule(Regex("""^(\d+)\s*关注$""")) { m -> "${m.groupValues[1]} following" },
        TemplateRule(Regex("""^(\d+)\s*获赞$""")) { m -> "${m.groupValues[1]} likes" },
        TemplateRule(Regex("""^(.+?)\s*·\s*官方认证$""")) { m -> "${m.groupValues[1]} · Verified" },
        TemplateRule(Regex("""^(.+?)\s*·\s*已开通$""")) { m -> "${t(m.groupValues[1])} · Unlocked" },
        TemplateRule(Regex("""^约\s*(\d+)\s*分钟阅读$""")) { m -> "${m.groupValues[1]} min read" },
        TemplateRule(Regex("""^预计\s*(\d+)\s*秒$""")) { m -> "~${m.groupValues[1]}s" },
    )

    private fun translateInlineCounts(suffix: String): String =
        suffix
            .replace("实况", "Live")
            .replace("视频", "Video")
            .replace("图片", "Photo")

    fun normalizeMode(raw: String?): String =
        raw?.trim()?.lowercase(Locale.US)?.takeIf { it in VALID_MODES } ?: MODE_SYSTEM

    fun resolveLang(rawMode: String?, systemLocale: Locale = Locale.getDefault()): String =
        when (normalizeMode(rawMode)) {
            MODE_ZH -> MODE_ZH
            MODE_EN -> MODE_EN
            else -> if (systemLocale.language.equals("zh", ignoreCase = true)) MODE_ZH else MODE_EN
        }

    fun isEnglish(): Boolean = (reactiveLangReader?.invoke() ?: resolvedLang) == MODE_EN

    fun init(context: Context, initialMode: String = MODE_SYSTEM) {
        if (!initialized) {
            initialized = true
            runCatching {
                val jsonText = context.applicationContext.assets.open(ASSET_FILE)
                    .bufferedReader(Charsets.UTF_8)
                    .use { it.readText() }
                val obj = JSONObject(jsonText)
                val map = HashMap<String, String>(obj.length() + 16)
                val keys = obj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val v = obj.optString(k)
                    if (k.isNotEmpty() && v.isNotEmpty()) map[k] = v
                }
                exactMap = map
            }
            runCatching {
                val rulesText = context.applicationContext.assets.open(RULES_ASSET_FILE)
                    .bufferedReader(Charsets.UTF_8)
                    .use { it.readText() }
                val arr = org.json.JSONArray(rulesText)
                val compiled = ArrayList<TemplateRule>(arr.length())
                val backRefRegex = Regex("""\$(\d+)""")
                for (i in 0 until arr.length()) {
                    val item = arr.optJSONObject(i) ?: continue
                    val pat = item.optString("pattern")
                    val rep = item.optString("replacement")
                    if (pat.isNotEmpty() && rep.isNotEmpty()) {
                        runCatching {
                            val rx = Regex(pat)
                            compiled.add(TemplateRule(rx) { m ->
                                backRefRegex.replace(rep) { ref ->
                                    val idx = ref.groupValues[1].toIntOrNull()
                                    if (idx != null && idx in 1 until m.groupValues.size) m.groupValues[idx] else ref.value
                                }
                            })
                        }
                    }
                }
                assetRules = compiled
            }
        }
        setMode(initialMode, notify = false)
    }

    fun addListener(listener: (String) -> Unit): () -> Unit {
        listeners.add(listener)
        return { listeners.remove(listener) }
    }

    fun setMode(rawMode: String, notify: Boolean = true) {
        val nextMode = normalizeMode(rawMode)
        val nextLang = resolveLang(nextMode)
        val changed = nextMode != mode || nextLang != resolvedLang
        mode = nextMode
        resolvedLang = nextLang
        if (notify && changed) {
            listeners.forEach { runCatching { it(nextLang) } }
        }
    }

    fun modeLabel(rawMode: String): String = when (normalizeMode(rawMode)) {
        MODE_ZH -> "简体中文"
        MODE_EN -> "English"
        else -> pick("跟随系统", "System default")
    }

    fun pick(zh: String, en: String): String = if (isEnglish()) en else zh

    fun t(zh: String): String {
        val currentLang = reactiveLangReader?.invoke() ?: resolvedLang
        if (currentLang != MODE_EN || zh.isEmpty()) return zh
        exactMap[zh]?.let { return it }
        val trimmed = zh.trim()
        if (trimmed.isEmpty()) return zh
        if (trimmed != zh) {
            val lead = zh.substringBefore(trimmed)
            val tail = zh.substringAfterLast(trimmed)
            return lead + t(trimmed) + tail
        }
        // Check stripped trailing ellipsis / colon variations
        if (trimmed.endsWith("…")) {
            val base = trimmed.dropLast(1)
            exactMap[base]?.let { return "$it…" }
        }
        if (trimmed.endsWith("...")) {
            val base = trimmed.dropLast(3)
            exactMap[base]?.let { return "$it..." }
        }
        for (rule in templateRules) {
            val match = rule.regex.matchEntire(trimmed)
            if (match != null) return rule.transform(match)
        }
        for (rule in assetRules) {
            val match = rule.regex.matchEntire(trimmed)
            if (match != null) return rule.transform(match)
        }
        return zh
    }

    fun containsCjk(text: String): Boolean {
        for (ch in text) {
            if (ch in '\u4e00'..'\u9fff') return true
        }
        return false
    }
}

fun trText(zh: String): String = HeikaLocale.t(zh)
fun trPick(zh: String, en: String): String = HeikaLocale.pick(zh, en)
