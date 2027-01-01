package com.heika.nativeapp.feature.settings

import com.heika.nativeapp.data.HeikaLocale
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaGlassDialog
import com.heika.nativeapp.ui.HeikaIconRes
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidSwitch
import com.heika.nativeapp.ui.HeikaMotion
import com.heika.nativeapp.ui.LocalHeikaDark
import com.heika.nativeapp.ui.LocalHeikaMotion
import com.heika.nativeapp.ui.rememberMotionReduced
import org.json.JSONArray
import org.json.JSONObject

private data class SecurityPillar(
    val id: String,
    val short: String,
    val title: String,
    val summary: String,
    val points: List<String>,
)

private val NATIVE_SECURITY_PILLARS = listOf(
    SecurityPillar(
        "auth",
        HeikaLocale.t("认证防护"),
        HeikaLocale.t("账号与认证防护"),
        HeikaLocale.t("服务端票据 + 双重频控 + 可选二级验证"),
        listOf(
            HeikaLocale.t("人机滑块与邮箱验证码全部由服务端独立校验并签发一次性票据，杜绝前端绕过。"),
            HeikaLocale.t("登录与验证码实施账号级与 IP 级双重频控，连续错误自动锁定防爆破。"),
            HeikaLocale.t("支持一次性账号恢复码与可选二级验证（Beta：认证器 / 邮箱验证码 / 2 道密保）。"),
        ),
    ),
    SecurityPillar(
        "rls",
        "数据隔离",
        "数据与权限隔离（RLS）",
        "行级安全策略 + 加盐哈希不存明文",
        listOf(
            HeikaLocale.t("数据库启用行级安全策略（RLS），用户仅可访问与修改属于自己的私密数据。"),
            HeikaLocale.t("敏感接口服务端强制权限校验，内部管理接口采用独立鉴权密钥。"),
            HeikaLocale.t("密保答案与验证码均采用服务端加盐哈希存储，不保存明文。"),
        ),
    ),
    SecurityPillar(
        "upload",
        "上传校验",
        "上传与内容安全校验",
        "魔数核验 + 外链防护 + 核心风控",
        listOf(
            HeikaLocale.t("上传文件经扩展名白名单与真实文件头魔数（Magic Bytes）双重校验，拦截伪装文件。"),
            HeikaLocale.t("外链统一安全校验，禁止服务端自动抓取第三方不明图片。"),
            HeikaLocale.t("高危链接、诈骗与未成年人保护由核心风控持续守护。"),
        ),
    ),
    SecurityPillar(
        "transport",
        "传输加固",
        "传输与安全响应头加固",
        "HTTPS 全站加密 + 网关安全头",
        listOf(
            HeikaLocale.t("全站强制 HTTPS 加密传输，网关配置完整安全响应头防点击劫持与 MIME 嗅探。"),
            HeikaLocale.t("核心服务与邮件系统纳入实时健康探活，异常第一时间定位。"),
        ),
    ),
    SecurityPillar(
        "session",
        "会话控制",
        "设备与会话访问控制",
        "IP 记录 + 远程下线 + 双模式会话",
        listOf(
            HeikaLocale.t("清晰记录应用端与浏览器的登录 IP 与会话模式，支持随时远程移除异地设备。"),
            HeikaLocale.t("网页端默认采用普通会话（当日有效、次日自动销毁），常用设备可按需选持久会话。"),
        ),
    ),
    SecurityPillar(
        "guest_guard",
        "访客防刷",
        "全端访客限流与反刷风控",
        "IP + 设备双重限流 + 服务端配额核验",
        listOf(
            HeikaLocale.t("未登录访客在应用中心与公开内容流均受服务端独立配额与频率保护，杜绝恶意刷量。"),
            HeikaLocale.t("支持每日 2 款应用免费体验，登录后自动无缝切换为完整账号权益与云端同步。"),
        ),
    ),
)

internal fun LazyListScope.securityGuideContent() {
    item {
        var openId by remember { mutableStateOf("auth") }
        val gold = Color(0xFFD4B572)
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .border(0.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.35f), RoundedCornerShape(16.dp))
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    HeikaLocale.t("安全架构透明说明"),
                    color = gold,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    HeikaLocale.t("黑卡安全保障"),
                    color = MaterialTheme.colorScheme.onBackground,
                    fontSize = 21.sp,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    HeikaLocale.t("我们在认证链路、数据隔离、文件上传、传输网关与设备会话五个层面建立了纵深防护，点击下方胶囊可快速定位展开。"),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 13.sp,
                    lineHeight = 19.sp,
                )
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    NATIVE_SECURITY_PILLARS.forEach { pillar ->
                        val active = openId == pillar.id
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (active) gold.copy(alpha = 0.18f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                                .border(
                                    0.5.dp,
                                    if (active) gold.copy(alpha = 0.55f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.25f),
                                    RoundedCornerShape(999.dp),
                                )
                                .clickable { openId = pillar.id }
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                        ) {
                            Text(
                                pillar.short,
                                color = if (active) gold else MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 12.sp,
                                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                            )
                        }
                    }
                }
            }

            NATIVE_SECURITY_PILLARS.forEach { pillar ->
                val expanded = openId == pillar.id
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(15.dp))
                        .background(MaterialTheme.colorScheme.surface)
                        .border(
                            0.5.dp,
                            if (expanded) gold.copy(alpha = 0.42f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.35f),
                            RoundedCornerShape(15.dp),
                        ),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { openId = if (expanded) "" else pillar.id }
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(pillar.title, color = MaterialTheme.colorScheme.onBackground, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                            Text(pillar.summary, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                        }
                        Text(
                            if (expanded) HeikaLocale.t("收起") else HeikaLocale.t("展开"),
                            color = if (expanded) gold else MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Medium,
                        )
                    }
                    if (expanded) {
                        SettingsDivider()
                        Column(
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            pillar.points.forEach { pt ->
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
                                    Text("✓", color = Color(0xFF34D399), fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                    Text(pt, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.5.sp, lineHeight = 18.5.sp)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

internal fun LazyListScope.securityDevicesContent(
    phoneMasked: String?,
    phoneLoaded: Boolean,
    onBindPhone: () -> Unit,
    securityData: JSONObject?,
    securityLoading: Boolean,
    securityBusy: Boolean,
    onRevokeSession: (String, String) -> Unit,
    onRevokeOthers: () -> Unit,
    onRenameSession: (String, String, String) -> Unit,
    onToggleLoginAlert: (Boolean) -> Unit,
) {
    val cleanPhone = phoneMasked?.takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
    val sessions = securityData?.optJSONArray("sessions") ?: JSONArray()
    val events = securityData?.optJSONArray("events") ?: JSONArray()
    val mfa = securityData?.optJSONObject("mfa")
    val loginAlert = mfa?.optBoolean("loginAlertEmail", true) ?: true

    item { SettingsGroupTitle(HeikaLocale.t("登录手机号")) }
    item {
        SettingsGroup {
            SettingsRow(
                if (cleanPhone != null) HeikaLocale.t("更换登录手机号") else HeikaLocale.t("绑定登录手机号"),
                when {
                    !phoneLoaded -> HeikaLocale.t("正在读取手机号状态…")
                    cleanPhone != null -> HeikaLocale.t("已绑定 $cleanPhone · 仅用于登录账号")
                    else -> HeikaLocale.t("未绑定手机号，建议尽快绑定便于找回账号")
                },
                HeikaIconRes.Profile,
                onClick = onBindPhone,
            )
        }
    }

    item { SettingsGroupTitle(HeikaLocale.t("登录设备与访问控制")) }
    item {
        val list = (0 until sessions.length()).mapNotNull { sessions.optJSONObject(it) }
        val dark = LocalHeikaDark.current
        val motion = LocalHeikaMotion.current
        val reduceMotion = rememberMotionReduced()
        val gold = if (dark) Color(0xFFD4B572) else Color(0xFF9B7A2C)
        val amber = if (dark) Color(0xFFE5A93C) else Color(0xFFB4690E)

        val currentSessions = list.filter { it.optBoolean("isCurrent", false) }
        val otherSessions = list.filter { !it.optBoolean("isCurrent", false) }
        val otherCount = otherSessions.size
        val uniqueIpCount = list
            .map { it.optString("ip").trim() }
            .filter { it.isNotBlank() && it != "未知 IP" }
            .distinct()
            .size
        val currentIp = currentSessions.firstOrNull()
            ?.optString("ip")
            ?.trim()
            ?.takeIf { it.isNotBlank() && it != "未知 IP" }

        val groupedOthers = remember(securityData, sessions) {
            val map = linkedMapOf<String, MutableList<JSONObject>>()
            otherSessions.forEach { s ->
                val clientLabel = s.optString("clientLabel").ifBlank { if (s.optString("clientType") == "app") "应用端" else "浏览器" }
                val deviceLabel = s.optString("deviceLabel").ifBlank { clientLabel }
                val ip = s.optString("ip").ifBlank { "未知 IP" }
                val key = "$deviceLabel|$ip"
                map.getOrPut(key) { mutableListOf() }.add(s)
            }
            map.entries.toList()
        }
        val expandedGroups = remember { mutableStateMapOf<String, Boolean>() }

        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (securityLoading && list.isEmpty()) {
                SettingsGroup {
                    Box(Modifier.padding(16.dp)) {
                        Text(HeikaLocale.t("正在读取登录设备与 IP…"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.5.sp)
                    }
                }
            } else if (list.isEmpty()) {
                SettingsGroup {
                    Box(Modifier.padding(16.dp)) {
                        Text(HeikaLocale.t("暂无活跃设备记录"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.5.sp)
                    }
                }
            } else {
                // 顶部紧凑概览卡：会话数 / 独立 IP 数 / 一键下线其他设备
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(MaterialTheme.colorScheme.surface)
                        .border(0.5.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.30f), RoundedCornerShape(16.dp))
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                            Text(
                                "${list.size}",
                                color = MaterialTheme.colorScheme.onBackground,
                                fontSize = 18.sp,
                                fontWeight = FontWeight.SemiBold,
                                style = LocalTextStyle.current.copy(
                                    fontFeatureSettings = "tnum",
                                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                                ),
                            )
                            Text(
                                HeikaLocale.t("活跃会话"),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.sp,
                                maxLines = 1,
                            )
                        }
                        Box(
                            Modifier
                                .width(0.6.dp)
                                .height(24.dp)
                                .background(MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.65f)),
                        )
                        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                            Text(
                                "$uniqueIpCount",
                                color = if (uniqueIpCount > 1) amber else MaterialTheme.colorScheme.onBackground,
                                fontSize = 18.sp,
                                fontWeight = FontWeight.SemiBold,
                                style = LocalTextStyle.current.copy(
                                    fontFeatureSettings = "tnum",
                                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                                ),
                            )
                            Text(
                                HeikaLocale.t("独立 IP"),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.sp,
                                maxLines = 1,
                            )
                        }
                    }
                    if (otherCount > 0) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(MaterialTheme.colorScheme.error.copy(alpha = 0.10f))
                                .border(0.6.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.34f), RoundedCornerShape(999.dp))
                                .clickable(enabled = !securityBusy) { onRevokeOthers() }
                                .padding(horizontal = 11.dp, vertical = 6.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                if (securityBusy) HeikaLocale.t("处理中…") else HeikaLocale.t("下线其他 $otherCount 台"),
                                color = MaterialTheme.colorScheme.error,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                softWrap = false,
                                style = LocalTextStyle.current.copy(
                                    platformStyle = PlatformTextStyle(includeFontPadding = false),
                                ),
                            )
                        }
                    }
                }

                // 当前设备独立高亮卡片（哑光香槟金细描边）
                currentSessions.forEach { s ->
                    val sid = s.optString("id")
                    val clientLabel = s.optString("clientLabel").ifBlank { if (s.optString("clientType") == "app") "应用端" else "浏览器" }
                    val alias = s.optString("alias").takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
                    val deviceLabel = s.optString("deviceLabel").ifBlank { clientLabel }
                    val ip = s.optString("ip").ifBlank { "未知 IP" }
                    val isPersistent = s.optString("sessionMode") == "persistent"
                    val modeLabel = if (isPersistent) HeikaLocale.t("持久会话") else HeikaLocale.t("普通会话")
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(MaterialTheme.colorScheme.surface)
                            .background(gold.copy(alpha = if (dark) 0.055f else 0.045f))
                            .border(0.85.dp, gold.copy(alpha = if (dark) 0.56f else 0.48f), RoundedCornerShape(16.dp))
                            .padding(horizontal = 15.dp, vertical = 13.dp),
                        verticalArrangement = Arrangement.spacedBy(7.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            Text(
                                alias ?: clientLabel,
                                color = MaterialTheme.colorScheme.onSurface,
                                fontSize = 14.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                            DeviceMicroPill(
                                text = HeikaLocale.t("当前设备"),
                                fg = gold,
                                bg = gold.copy(alpha = 0.14f),
                                border = gold.copy(alpha = 0.36f),
                            )
                            DeviceMicroPill(
                                text = modeLabel,
                                fg = MaterialTheme.colorScheme.onSurfaceVariant,
                                bg = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                                border = MaterialTheme.colorScheme.outline.copy(alpha = 0.18f),
                            )
                        }
                        Text(
                            deviceLabel,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.52f))
                                    .padding(horizontal = 7.dp, vertical = 2.5.dp),
                            ) {
                                Text(
                                    "IP $ip",
                                    color = MaterialTheme.colorScheme.onSurface,
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    style = LocalTextStyle.current.copy(
                                        fontFamily = FontFamily.Monospace,
                                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                                    ),
                                )
                            }
                            Text(
                                if (alias != null) HeikaLocale.t("修改备注") else HeikaLocale.t("添加备注"),
                                color = gold,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier
                                    .clickable(enabled = !securityBusy) {
                                        onRenameSession(sid, alias.orEmpty(), deviceLabel)
                                    }
                                    .padding(vertical = 2.dp),
                            )
                        }
                    }
                }

                // 其他活跃设备：相同 (deviceLabel + "|" + ip) 自动折叠归组
                if (groupedOthers.isNotEmpty()) {
                    SettingsGroup {
                        groupedOthers.forEachIndexed { gIdx, (groupKey, groupItems) ->
                            key(groupKey) {
                            val sample = groupItems.first()
                            val sampleClient = sample.optString("clientLabel").ifBlank { if (sample.optString("clientType") == "app") "应用端" else "浏览器" }
                            val sampleDevice = sample.optString("deviceLabel").ifBlank { sampleClient }
                            val sampleIp = sample.optString("ip").ifBlank { "未知 IP" }
                            val cleanIp = sampleIp.trim().takeIf { it.isNotBlank() && it != "未知 IP" }
                            val diffIp = currentIp != null && cleanIp != null && cleanIp != currentIp

                            if (groupItems.size == 1) {
                                val s = groupItems.first()
                                val sid = s.optString("id")
                                val alias = s.optString("alias").takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
                                val modeLabel = if (s.optString("sessionMode") == "persistent") HeikaLocale.t("持久会话") else HeikaLocale.t("普通会话")
                                DeviceSessionRow(
                                    title = alias ?: sampleClient,
                                    subtitle = sampleDevice,
                                    modeLabel = modeLabel,
                                    ip = sampleIp,
                                    diffIp = diffIp,
                                    hasAlias = alias != null,
                                    gold = gold,
                                    amber = amber,
                                    enabled = !securityBusy,
                                    onRevoke = { onRevokeSession(sid, "${alias ?: sampleClient} ($sampleIp)") },
                                    onRename = { onRenameSession(sid, alias.orEmpty(), sampleDevice) },
                                )
                            } else {
                                val expanded = expandedGroups[groupKey] == true
                                val arrowAngle by animateFloatAsState(
                                    targetValue = if (expanded) 90f else 0f,
                                    animationSpec = if (reduceMotion) tween(0) else tween(HeikaMotion.scaled(180, motion.mode, motion.speed), easing = HeikaMotion.expandEasing),
                                    label = "device-group-arrow",
                                )
                                val modeSet = groupItems.map { it.optString("sessionMode") }.toSet()
                                val groupModeLabel = when {
                                    modeSet.size > 1 -> HeikaLocale.t("混合会话")
                                    modeSet.firstOrNull() == "persistent" -> HeikaLocale.t("持久会话")
                                    else -> HeikaLocale.t("普通会话")
                                }
                                val headerTitle = if (sampleDevice.contains(sampleClient)) sampleDevice else "$sampleClient · $sampleDevice"

                                Column(modifier = Modifier.fillMaxWidth()) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clickable { expandedGroups[groupKey] = !expanded }
                                            .padding(horizontal = 15.dp, vertical = 13.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Column(
                                            modifier = Modifier.weight(1f),
                                            verticalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            ) {
                                                if (diffIp) {
                                                    Box(
                                                        Modifier
                                                            .size(6.5.dp)
                                                            .clip(CircleShape)
                                                            .background(amber),
                                                    )
                                                }
                                                Text(
                                                    headerTitle,
                                                    color = MaterialTheme.colorScheme.onSurface,
                                                    fontSize = 13.5.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                    modifier = Modifier.weight(1f, fill = false),
                                                )
                                                DeviceMicroPill(
                                                    text = "×${groupItems.size}",
                                                    fg = gold,
                                                    bg = gold.copy(alpha = 0.14f),
                                                    border = gold.copy(alpha = 0.30f),
                                                )
                                            }
                                            Row(
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .clip(RoundedCornerShape(6.dp))
                                                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.50f))
                                                        .padding(horizontal = 6.5.dp, vertical = 2.dp),
                                                ) {
                                                    Text(
                                                        "IP $sampleIp",
                                                        color = MaterialTheme.colorScheme.onSurface,
                                                        fontSize = 11.sp,
                                                        maxLines = 1,
                                                        style = LocalTextStyle.current.copy(
                                                            fontFamily = FontFamily.Monospace,
                                                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                                                        ),
                                                    )
                                                }
                                                if (diffIp) {
                                                    DeviceMicroPill(
                                                        text = HeikaLocale.t("不同 IP"),
                                                        fg = amber,
                                                        bg = amber.copy(alpha = 0.12f),
                                                        border = amber.copy(alpha = 0.34f),
                                                    )
                                                }
                                                Text(
                                                    groupModeLabel,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                    fontSize = 11.sp,
                                                    maxLines = 1,
                                                    softWrap = false,
                                                )
                                            }
                                        }
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                                        ) {
                                            Text(
                                                if (expanded) HeikaLocale.t("收起") else HeikaLocale.t("展开"),
                                                color = if (expanded) gold else MaterialTheme.colorScheme.onSurfaceVariant,
                                                fontSize = 11.5.sp,
                                                fontWeight = FontWeight.Medium,
                                            )
                                            Icon(
                                                imageVector = HeikaIcons.ChevronRight,
                                                contentDescription = null,
                                                tint = if (expanded) gold else MaterialTheme.colorScheme.onSurfaceVariant,
                                                modifier = Modifier
                                                    .size(14.dp)
                                                    .rotate(arrowAngle),
                                            )
                                        }
                                    }

                                    AnimatedVisibility(
                                        visible = expanded,
                                        enter = if (reduceMotion) {
                                            EnterTransition.None
                                        } else {
                                            fadeIn(tween(HeikaMotion.scaled(190, motion.mode, motion.speed), easing = HeikaMotion.expandEasing)) +
                                                expandVertically(tween(HeikaMotion.scaled(220, motion.mode, motion.speed), easing = HeikaMotion.expandEasing))
                                        },
                                        exit = if (reduceMotion) {
                                            ExitTransition.None
                                        } else {
                                            fadeOut(tween(HeikaMotion.scaled(150, motion.mode, motion.speed), easing = HeikaMotion.closeEasing)) +
                                                shrinkVertically(tween(HeikaMotion.scaled(180, motion.mode, motion.speed), easing = HeikaMotion.closeEasing))
                                        },
                                    ) {
                                        Column(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = if (dark) 0.20f else 0.30f)),
                                        ) {
                                            groupItems.forEachIndexed { iIdx, s ->
                                                val sid = s.optString("id")
                                                val clientLabel = s.optString("clientLabel").ifBlank { sampleClient }
                                                val alias = s.optString("alias").takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
                                                val modeLabel = if (s.optString("sessionMode") == "persistent") HeikaLocale.t("持久会话") else HeikaLocale.t("普通会话")
                                                SettingsDivider(start = 15.dp)
                                                Row(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .padding(start = 24.dp, end = 15.dp, top = 10.dp, bottom = 10.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                ) {
                                                    Column(
                                                        modifier = Modifier.weight(1f),
                                                        verticalArrangement = Arrangement.spacedBy(2.dp),
                                                    ) {
                                                        Text(
                                                            alias ?: "${clientLabel} #${iIdx + 1}",
                                                            color = MaterialTheme.colorScheme.onSurface,
                                                            fontSize = 13.sp,
                                                            fontWeight = FontWeight.Medium,
                                                            maxLines = 1,
                                                            overflow = TextOverflow.Ellipsis,
                                                        )
                                                        Text(
                                                            modeLabel,
                                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                            fontSize = 11.sp,
                                                            maxLines = 1,
                                                        )
                                                    }
                                                    Text(
                                                        if (alias != null) HeikaLocale.t("修改备注") else HeikaLocale.t("添加备注"),
                                                        color = gold,
                                                        fontSize = 11.5.sp,
                                                        fontWeight = FontWeight.Medium,
                                                        modifier = Modifier
                                                            .clickable(enabled = !securityBusy) {
                                                                onRenameSession(sid, alias.orEmpty(), sampleDevice)
                                                            }
                                                            .padding(horizontal = 4.dp, vertical = 3.dp),
                                                    )
                                                    Text(
                                                        HeikaLocale.t("移除"),
                                                        color = MaterialTheme.colorScheme.error,
                                                        fontSize = 11.5.sp,
                                                        fontWeight = FontWeight.Medium,
                                                        modifier = Modifier
                                                            .clickable(enabled = !securityBusy) {
                                                                onRevokeSession(sid, "${alias ?: clientLabel} ($sampleIp)")
                                                            }
                                                            .padding(horizontal = 4.dp, vertical = 3.dp),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            if (gIdx < groupedOthers.lastIndex) SettingsDivider(start = 15.dp)
                            }
                        }
                    }
                }
            }
        }
    }

    item { SettingsGroupTitle(HeikaLocale.t("异常登录提醒")) }
    item {
        SettingsGroup {
            SettingsToggleRow(
                HeikaLocale.t("新设备登录邮件提醒"),
                HeikaLocale.t("当账号在新浏览器或陌生 IP 登录时发送安全提醒邮件"),
                loginAlert,
            ) { onToggleLoginAlert(it) }
        }
    }

    item { SettingsGroupTitle(HeikaLocale.t("近期安全动态")) }
    item {
        val evList = (0 until events.length()).mapNotNull { events.optJSONObject(it) }.take(8)
        SettingsGroup {
            if (evList.isEmpty()) {
                Box(Modifier.padding(16.dp)) {
                    Text(HeikaLocale.t("后续的登录、设备移除与二级验证变更会自动记录在这里"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                }
            } else {
                evList.forEachIndexed { idx, ev ->
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Box(
                            Modifier
                                .padding(top = 6.dp)
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(Color(0xFFC5A665)),
                        )
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Text(ev.optString("title"), color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                            val ip = ev.optString("ip").takeIf { it.isNotBlank() && it != "—" }
                            Text(
                                ev.optString("detail") + if (ip != null) " · IP $ip" else "",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.5.sp,
                                lineHeight = 16.sp,
                            )
                        }
                    }
                    if (idx < evList.lastIndex) SettingsDivider()
                }
            }
        }
    }
}

internal fun LazyListScope.securityMfaContent(
    securityData: JSONObject?,
    securityBusy: Boolean,
    onToggleMfaBeta: (Boolean) -> Unit,
    onStartTotp: () -> Unit,
    onDisableTotp: () -> Unit,
    onToggleMethod: (String, Boolean) -> Unit,
    onOpenQuestionsDialog: () -> Unit,
) {
    val mfa = securityData?.optJSONObject("mfa")
    val mfaEnabled = mfa?.optBoolean("enabled", false) == true
    val methods = mfa?.optJSONObject("methods")
    val totpConfigured = mfa?.optBoolean("totpConfigured", false) == true
    val qaConfigured = mfa?.optBoolean("securityQuestionsConfigured", false) == true
    val amber = Color(0xFFD6B271)

    item {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(amber.copy(alpha = 0.10f))
                .border(0.5.dp, amber.copy(alpha = 0.34f), RoundedCornerShape(14.dp))
                .padding(14.dp),
        ) {
            Text(
                HeikaLocale.t("Beta 测试提示：开启后首次密码登录需额外二次验证。如因遗忘密保或丢失认证器导致无法登录，平台不承担额外责任；普通用户建议保持关闭，追求极致安全可备份恢复码后开启。"),
                color = MaterialTheme.colorScheme.onSurface,
                fontSize = 12.sp,
                lineHeight = 18.sp,
            )
        }
    }

    item { Spacer(Modifier.height(12.dp)) }
    item {
        SettingsGroup {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(HeikaLocale.t("启用二级验证（Beta）"), color = MaterialTheme.colorScheme.onSurface, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        if (mfaEnabled) HeikaLocale.t("已开启，密码登录将触发二步验证") else HeikaLocale.t("默认关闭，建议先备份恢复码"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.sp,
                    )
                }
                HeikaLiquidSwitch(
                    checked = mfaEnabled,
                    onCheckedChange = { if (!securityBusy) onToggleMfaBeta(it) },
                )
            }
        }
    }

    item { SettingsGroupTitle(HeikaLocale.t("验证方式")) }
    item {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            // 1. 认证器 TOTP — 顶部单控件，解绑放在底部次级行
            SettingsGroup {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(HeikaLocale.t("身份认证器（TOTP）"), color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                        Text(
                            if (totpConfigured) HeikaLocale.t("已绑定标准 6 位动态码认证器") else HeikaLocale.t("支持 Google / 1Password / Microsoft Authenticator"),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                            lineHeight = 17.sp,
                        )
                    }
                    if (totpConfigured) {
                        HeikaLiquidSwitch(
                            checked = methods?.optBoolean("totp", false) == true,
                            onCheckedChange = { if (!securityBusy) onToggleMethod("totp", it) },
                        )
                    } else {
                        TextButton(enabled = !securityBusy, onClick = onStartTotp) {
                            Text(HeikaLocale.t("绑定"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
                if (totpConfigured) {
                    SettingsDivider()
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(HeikaLocale.t("已配置"), color = Color(0xFF34D399), fontSize = 12.sp)
                        Text(
                            HeikaLocale.t("解绑认证器"),
                            color = MaterialTheme.colorScheme.error,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.clickable(enabled = !securityBusy) { onDisableTotp() },
                        )
                    }
                }
            }

            // 2. 邮箱验证码
            SettingsGroup {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(HeikaLocale.t("邮箱验证码二次确认"), color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                        Text(HeikaLocale.t("密码通过后向绑定邮箱发送 6 位一次性码"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                    }
                    HeikaLiquidSwitch(
                        checked = methods?.optBoolean("email", true) == true,
                        onCheckedChange = { if (!securityBusy) onToggleMethod("email", it) },
                    )
                }
            }

            // 3. 2 道密保问题 — 顶部单控件，修改移到底部次级行
            SettingsGroup {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(HeikaLocale.t("密保问题（2 道题）"), color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                        Text(
                            if (qaConfigured) HeikaLocale.t("已设置 2 道密保（服务端加盐哈希）") else HeikaLocale.t("自定义 2 道密保问题作为备用验证"),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                        )
                    }
                    if (qaConfigured) {
                        HeikaLiquidSwitch(
                            checked = methods?.optBoolean("securityQuestions", false) == true,
                            onCheckedChange = { if (!securityBusy) onToggleMethod("securityQuestions", it) },
                        )
                    } else {
                        TextButton(enabled = !securityBusy, onClick = onOpenQuestionsDialog) {
                            Text(HeikaLocale.t("设置"), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
                if (qaConfigured) {
                    SettingsDivider()
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(HeikaLocale.t("已设置 2 道题"), color = Color(0xFF34D399), fontSize = 12.sp)
                        Text(
                            HeikaLocale.t("修改密保"),
                            color = amber,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.clickable(enabled = !securityBusy) { onOpenQuestionsDialog() },
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun SecurityCenterDialogs(
    pendingBetaEnable: Boolean,
    onDismissBetaEnable: () -> Unit,
    onConfirmBetaEnable: () -> Unit,
    totpSetup: Pair<String, String>?,
    onDismissTotp: () -> Unit,
    onConfirmTotp: (String) -> Unit,
    questionsDialogOpen: Boolean,
    initialQ1: String,
    initialQ2: String,
    onDismissQuestions: () -> Unit,
    onSaveQuestions: (String, String, String, String) -> Unit,
    pendingRevoke: Pair<String, String>?,
    onDismissRevoke: () -> Unit,
    onConfirmRevoke: (String) -> Unit,
    pendingRevokeAll: Boolean,
    onDismissRevokeAll: () -> Unit,
    onConfirmRevokeAll: () -> Unit,
    pendingRename: Triple<String, String, String>? = null,
    onDismissRename: () -> Unit = {},
    onConfirmRename: (String, String) -> Unit = { _, _ -> },
) {
    val context = LocalContext.current

    if (pendingBetaEnable) {
        HeikaGlassDialog(
            title = HeikaLocale.t("开启二级验证（Beta）？"),
            message = HeikaLocale.t("二级验证为 Beta 测试版，开启后首次密码登录将要求认证器、邮箱验证码或 2 道密保。若出现遗忘或丢失导致无法登录，平台不承担额外责任。建议确认已保存恢复码后再开启。"),
            confirmText = HeikaLocale.t("知晓风险并开启"),
            onConfirm = onConfirmBetaEnable,
            onCancel = onDismissBetaEnable,
        )
    }

    pendingRevoke?.let { (sessionId, label) ->
        HeikaGlassDialog(
            title = HeikaLocale.t("移除登录设备？"),
            message = HeikaLocale.t("确定下线「$label」的登录授权吗？该设备将立即失效。"),
            confirmText = HeikaLocale.t("立即移除"),
            onConfirm = { onConfirmRevoke(sessionId) },
            onCancel = onDismissRevoke,
        )
    }

    if (pendingRevokeAll) {
        HeikaGlassDialog(
            title = HeikaLocale.t("下线其他全部设备？"),
            message = HeikaLocale.t("除当前设备外的所有其他登录会话都将立即失效，需重新验证登录。"),
            confirmText = HeikaLocale.t("确认下线"),
            onConfirm = onConfirmRevokeAll,
            onCancel = onDismissRevokeAll,
        )
    }

    pendingRename?.let { (sessionId, currentAlias, deviceLabel) ->
        var alias by remember(sessionId, currentAlias) { mutableStateOf(currentAlias) }
        HeikaAlertDialog(
            onDismissRequest = onDismissRename,
            title = { Text(HeikaLocale.t("设备备注")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(HeikaLocale.t("给「$deviceLabel」设置易于辨认的名称，留空可清除。"), fontSize = 12.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    OutlinedTextField(
                        value = alias,
                        onValueChange = { alias = it.take(32) },
                        label = { Text(HeikaLocale.t("例如：主力小米 / 办公室 Chrome")) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { onConfirmRename(sessionId, alias) }) { Text(HeikaLocale.t("保存")) }
            },
            dismissButton = {
                TextButton(onClick = onDismissRename) { Text(HeikaLocale.t("取消")) }
            },
        )
    }

    totpSetup?.let { (secret, _) ->
        var code by remember(secret) { mutableStateOf("") }
        var copied by remember(secret) { mutableStateOf(false) }
        HeikaAlertDialog(
            onDismissRequest = onDismissTotp,
            title = { Text(HeikaLocale.t("绑定身份认证器（TOTP）")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        HeikaLocale.t("在认证器 App 中选择「输入设置密钥」，复制下方密钥后输入 6 位动态码完成绑定："),
                        fontSize = 12.5.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(secret, Modifier.weight(1f), fontSize = 12.sp, fontWeight = FontWeight.Medium, fontFamily = FontFamily.Monospace)
                        TextButton(onClick = {
                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                            cm?.setPrimaryClip(ClipData.newPlainText("HEIKA TOTP", secret))
                            copied = true
                        }) {
                            Text(if (copied) HeikaLocale.t("已复制") else HeikaLocale.t("复制"), fontSize = 12.sp)
                        }
                    }
                    OutlinedTextField(
                        value = code,
                        onValueChange = { code = it.filter(Char::isDigit).take(6) },
                        label = { Text(HeikaLocale.t("6 位动态码")) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(enabled = code.length == 6, onClick = { onConfirmTotp(code) }) {
                    Text(HeikaLocale.t("确认绑定"))
                }
            },
            dismissButton = {
                TextButton(onClick = onDismissTotp) { Text(HeikaLocale.t("取消")) }
            },
        )
    }

    if (questionsDialogOpen) {
        var q1 by remember(initialQ1) { mutableStateOf(initialQ1.ifBlank { "你第一台手机或电脑的品牌型号是什么？" }) }
        var a1 by remember { mutableStateOf("") }
        var q2 by remember(initialQ2) { mutableStateOf(initialQ2.ifBlank { "你最喜欢的一本书或电影叫什么名字？" }) }
        var a2 by remember { mutableStateOf("") }
        HeikaAlertDialog(
            onDismissRequest = onDismissQuestions,
            title = { Text(HeikaLocale.t("设置 2 道密保问题")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = q1, onValueChange = { q1 = it }, label = { Text(HeikaLocale.t("密保问题 1")) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = a1, onValueChange = { a1 = it }, label = { Text(HeikaLocale.t("答案 1（加密存储）")) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = q2, onValueChange = { q2 = it }, label = { Text(HeikaLocale.t("密保问题 2")) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = a2, onValueChange = { a2 = it }, label = { Text(HeikaLocale.t("答案 2（加密存储）")) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                TextButton(
                    enabled = q1.isNotBlank() && a1.isNotBlank() && q2.isNotBlank() && a2.isNotBlank(),
                    onClick = { onSaveQuestions(q1, a1, q2, a2) },
                ) { Text(HeikaLocale.t("保存")) }
            },
            dismissButton = {
                TextButton(onClick = onDismissQuestions) { Text(HeikaLocale.t("取消")) }
            },
        )
    }
}

@Composable
private fun DeviceMicroPill(
    text: String,
    fg: Color,
    bg: Color,
    border: Color,
) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(bg)
            .border(0.6.dp, border, RoundedCornerShape(999.dp))
            .padding(horizontal = 6.5.dp, vertical = 2.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            color = fg,
            fontSize = 10.sp,
            lineHeight = 11.5.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            softWrap = false,
            style = LocalTextStyle.current.copy(
                platformStyle = PlatformTextStyle(includeFontPadding = false),
            ),
        )
    }
}

@Composable
private fun DeviceSessionRow(
    title: String,
    subtitle: String,
    modeLabel: String,
    ip: String,
    diffIp: Boolean,
    hasAlias: Boolean,
    gold: Color,
    amber: Color,
    enabled: Boolean,
    onRevoke: () -> Unit,
    onRename: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 15.dp, vertical = 13.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (diffIp) {
                Box(
                    Modifier
                        .size(6.5.dp)
                        .clip(CircleShape)
                        .background(amber),
                )
            }
            Text(
                title,
                color = MaterialTheme.colorScheme.onSurface,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false),
            )
            DeviceMicroPill(
                text = modeLabel,
                fg = MaterialTheme.colorScheme.onSurfaceVariant,
                bg = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                border = MaterialTheme.colorScheme.outline.copy(alpha = 0.18f),
            )
            Spacer(Modifier.weight(1f))
            Text(
                HeikaLocale.t("移除"),
                color = MaterialTheme.colorScheme.error,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier
                    .clickable(enabled = enabled, onClick = onRevoke)
                    .padding(vertical = 2.dp),
            )
        }
        Text(
            subtitle,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 12.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.50f))
                    .padding(horizontal = 6.5.dp, vertical = 2.dp),
            ) {
                Text(
                    "IP $ip",
                    color = MaterialTheme.colorScheme.onSurface,
                    fontSize = 11.sp,
                    maxLines = 1,
                    style = LocalTextStyle.current.copy(
                        fontFamily = FontFamily.Monospace,
                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                    ),
                )
            }
            if (diffIp) {
                DeviceMicroPill(
                    text = HeikaLocale.t("不同 IP"),
                    fg = amber,
                    bg = amber.copy(alpha = 0.12f),
                    border = amber.copy(alpha = 0.34f),
                )
            }
            Spacer(Modifier.weight(1f))
            Text(
                if (hasAlias) HeikaLocale.t("修改备注") else HeikaLocale.t("添加备注"),
                color = gold,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier
                    .clickable(enabled = enabled, onClick = onRename)
                    .padding(vertical = 2.dp),
            )
        }
    }
}
