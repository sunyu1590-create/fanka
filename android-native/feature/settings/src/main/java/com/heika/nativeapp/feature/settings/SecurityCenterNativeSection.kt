package com.heika.nativeapp.feature.settings

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaGlassDialog
import com.heika.nativeapp.ui.HeikaIconRes
import com.heika.nativeapp.ui.HeikaLiquidSwitch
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
        "认证防护",
        "账号与认证防护",
        "服务端票据 + 双重频控 + 可选二级验证",
        listOf(
            "人机滑块与邮箱验证码全部由服务端独立校验并签发一次性票据，杜绝前端绕过。",
            "登录与验证码实施账号级与 IP 级双重频控，连续错误自动锁定防爆破。",
            "支持一次性账号恢复码与可选二级验证（Beta：认证器 / 邮箱验证码 / 2 道密保）。",
        ),
    ),
    SecurityPillar(
        "rls",
        "数据隔离",
        "数据与权限隔离（RLS）",
        "行级安全策略 + 加盐哈希不存明文",
        listOf(
            "数据库启用行级安全策略（RLS），用户仅可访问与修改属于自己的私密数据。",
            "敏感接口服务端强制权限校验，内部管理接口采用独立鉴权密钥。",
            "密保答案与验证码均采用服务端加盐哈希存储，不保存明文。",
        ),
    ),
    SecurityPillar(
        "upload",
        "上传校验",
        "上传与内容安全校验",
        "魔数核验 + 外链防护 + 核心风控",
        listOf(
            "上传文件经扩展名白名单与真实文件头魔数（Magic Bytes）双重校验，拦截伪装文件。",
            "外链统一安全校验，禁止服务端自动抓取第三方不明图片。",
            "高危链接、诈骗与未成年人保护由核心风控持续守护。",
        ),
    ),
    SecurityPillar(
        "transport",
        "传输加固",
        "传输与安全响应头加固",
        "HTTPS 全站加密 + 网关安全头",
        listOf(
            "全站强制 HTTPS 加密传输，网关配置完整安全响应头防点击劫持与 MIME 嗅探。",
            "核心服务与邮件系统纳入实时健康探活，异常第一时间定位。",
        ),
    ),
    SecurityPillar(
        "session",
        "会话控制",
        "设备与会话访问控制",
        "IP 记录 + 远程下线 + 双模式会话",
        listOf(
            "清晰记录应用端与浏览器的登录 IP 与会话模式，支持随时远程移除异地设备。",
            "网页端默认采用普通会话（当日有效、次日自动销毁），常用设备可按需选持久会话。",
        ),
    ),
    SecurityPillar(
        "guest_guard",
        "访客防刷",
        "全端访客限流与反刷风控",
        "IP + 设备双重限流 + 服务端配额核验",
        listOf(
            "未登录访客在应用中心与公开内容流均受服务端独立配额与频率保护，杜绝恶意刷量。",
            "支持每日 2 款应用免费体验，登录后自动无缝切换为完整账号权益与云端同步。",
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
                    "安全架构透明说明",
                    color = gold,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    "黑卡安全保障",
                    color = MaterialTheme.colorScheme.onBackground,
                    fontSize = 21.sp,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    "我们在认证链路、数据隔离、文件上传、传输网关与设备会话五个层面建立了纵深防护，点击下方胶囊可快速定位展开。",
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
                            if (expanded) "收起" else "展开",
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

    item { SettingsGroupTitle("登录手机号") }
    item {
        SettingsGroup {
            SettingsRow(
                if (cleanPhone != null) "更换登录手机号" else "绑定登录手机号",
                when {
                    !phoneLoaded -> "正在读取手机号状态…"
                    cleanPhone != null -> "已绑定 $cleanPhone · 仅用于登录账号"
                    else -> "未绑定手机号，建议尽快绑定便于找回账号"
                },
                HeikaIconRes.Profile,
                onClick = onBindPhone,
            )
        }
    }

    item { SettingsGroupTitle("登录设备与访问控制") }
    item {
        val list = (0 until sessions.length()).mapNotNull { sessions.optJSONObject(it) }
        val otherCount = list.count { !it.optBoolean("isCurrent", false) }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            SettingsGroup {
                if (securityLoading && list.isEmpty()) {
                    Box(Modifier.padding(16.dp)) {
                        Text("正在读取登录设备与 IP…", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.5.sp)
                    }
                } else if (list.isEmpty()) {
                    Box(Modifier.padding(16.dp)) {
                        Text("暂无活跃设备记录", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.5.sp)
                    }
                } else {
                    list.forEachIndexed { idx, s ->
                        val sid = s.optString("id")
                        val isCurrent = s.optBoolean("isCurrent", false)
                        val clientLabel = s.optString("clientLabel").ifBlank { if (s.optString("clientType") == "app") "应用端" else "浏览器" }
                        val alias = s.optString("alias").takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
                        val deviceLabel = s.optString("deviceLabel").ifBlank { clientLabel }
                        val ip = s.optString("ip").ifBlank { "未知 IP" }
                        val modeLabel = if (s.optString("sessionMode") == "persistent") "持久会话" else "普通会话"
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    alias ?: clientLabel,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    fontSize = 14.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    modeLabel,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 11.sp,
                                )
                                if (isCurrent) {
                                    Text(
                                        "当前设备",
                                        color = Color(0xFFD4B572),
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                                Spacer(Modifier.weight(1f))
                                if (!isCurrent) {
                                    Text(
                                        "移除",
                                        color = MaterialTheme.colorScheme.error,
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.Medium,
                                        modifier = Modifier.clickable(enabled = !securityBusy) {
                                            onRevokeSession(sid, "${alias ?: clientLabel} ($ip)")
                                        },
                                    )
                                }
                            }
                            Text(deviceLabel, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(6.dp))
                                        .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
                                        .padding(horizontal = 7.dp, vertical = 2.dp),
                                ) {
                                    Text(
                                        "IP $ip",
                                        color = MaterialTheme.colorScheme.onSurface,
                                        fontSize = 11.5.sp,
                                        fontFamily = FontFamily.Monospace,
                                        maxLines = 1,
                                    )
                                }
                                Text(
                                    if (alias != null) "修改备注" else "添加备注",
                                    color = Color(0xFFD4B572),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                    modifier = Modifier.clickable(enabled = !securityBusy) {
                                        onRenameSession(sid, alias.orEmpty(), deviceLabel)
                                    },
                                )
                            }
                        }
                        if (idx < list.lastIndex) SettingsDivider()
                    }
                }
            }
            if (otherCount > 0) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(MaterialTheme.colorScheme.error.copy(alpha = 0.10f))
                        .border(0.5.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                        .clickable(enabled = !securityBusy) { onRevokeOthers() }
                        .padding(vertical = 13.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        if (securityBusy) "正在处理…" else "下线其他 $otherCount 台设备",
                        color = MaterialTheme.colorScheme.error,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }

    item { SettingsGroupTitle("异常登录提醒") }
    item {
        SettingsGroup {
            SettingsToggleRow(
                "新设备登录邮件提醒",
                "当账号在新浏览器或陌生 IP 登录时发送安全提醒邮件",
                loginAlert,
            ) { onToggleLoginAlert(it) }
        }
    }

    item { SettingsGroupTitle("近期安全动态") }
    item {
        val evList = (0 until events.length()).mapNotNull { events.optJSONObject(it) }.take(8)
        SettingsGroup {
            if (evList.isEmpty()) {
                Box(Modifier.padding(16.dp)) {
                    Text("后续的登录、设备移除与二级验证变更会自动记录在这里", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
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
                "Beta 测试提示：开启后首次密码登录需额外二次验证。如因遗忘密保或丢失认证器导致无法登录，平台不承担额外责任；普通用户建议保持关闭，追求极致安全可备份恢复码后开启。",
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
                    Text("启用二级验证（Beta）", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        if (mfaEnabled) "已开启，密码登录将触发二步验证" else "默认关闭，建议先备份恢复码",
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

    item { SettingsGroupTitle("验证方式") }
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
                        Text("身份认证器（TOTP）", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                        Text(
                            if (totpConfigured) "已绑定标准 6 位动态码认证器" else "支持 Google / 1Password / Microsoft Authenticator",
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
                            Text("绑定", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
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
                        Text("已配置", color = Color(0xFF34D399), fontSize = 12.sp)
                        Text(
                            "解绑认证器",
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
                        Text("邮箱验证码二次确认", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                        Text("密码通过后向绑定邮箱发送 6 位一次性码", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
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
                        Text("密保问题（2 道题）", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                        Text(
                            if (qaConfigured) "已设置 2 道密保（服务端加盐哈希）" else "自定义 2 道密保问题作为备用验证",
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
                            Text("设置", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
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
                        Text("已设置 2 道题", color = Color(0xFF34D399), fontSize = 12.sp)
                        Text(
                            "修改密保",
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
            title = "开启二级验证（Beta）？",
            message = "二级验证为 Beta 测试版，开启后首次密码登录将要求认证器、邮箱验证码或 2 道密保。若出现遗忘或丢失导致无法登录，平台不承担额外责任。建议确认已保存恢复码后再开启。",
            confirmText = "知晓风险并开启",
            onConfirm = onConfirmBetaEnable,
            onCancel = onDismissBetaEnable,
        )
    }

    pendingRevoke?.let { (sessionId, label) ->
        HeikaGlassDialog(
            title = "移除登录设备？",
            message = "确定下线「$label」的登录授权吗？该设备将立即失效。",
            confirmText = "立即移除",
            onConfirm = { onConfirmRevoke(sessionId) },
            onCancel = onDismissRevoke,
        )
    }

    if (pendingRevokeAll) {
        HeikaGlassDialog(
            title = "下线其他全部设备？",
            message = "除当前设备外的所有其他登录会话都将立即失效，需重新验证登录。",
            confirmText = "确认下线",
            onConfirm = onConfirmRevokeAll,
            onCancel = onDismissRevokeAll,
        )
    }

    pendingRename?.let { (sessionId, currentAlias, deviceLabel) ->
        var alias by remember(sessionId, currentAlias) { mutableStateOf(currentAlias) }
        HeikaAlertDialog(
            onDismissRequest = onDismissRename,
            title = { Text("设备备注") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("给「$deviceLabel」设置易于辨认的名称，留空可清除。", fontSize = 12.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    OutlinedTextField(
                        value = alias,
                        onValueChange = { alias = it.take(32) },
                        label = { Text("例如：主力小米 / 办公室 Chrome") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { onConfirmRename(sessionId, alias) }) { Text("保存") }
            },
            dismissButton = {
                TextButton(onClick = onDismissRename) { Text("取消") }
            },
        )
    }

    totpSetup?.let { (secret, _) ->
        var code by remember(secret) { mutableStateOf("") }
        var copied by remember(secret) { mutableStateOf(false) }
        HeikaAlertDialog(
            onDismissRequest = onDismissTotp,
            title = { Text("绑定身份认证器（TOTP）") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        "在认证器 App 中选择「输入设置密钥」，复制下方密钥后输入 6 位动态码完成绑定：",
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
                            Text(if (copied) "已复制" else "复制", fontSize = 12.sp)
                        }
                    }
                    OutlinedTextField(
                        value = code,
                        onValueChange = { code = it.filter(Char::isDigit).take(6) },
                        label = { Text("6 位动态码") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(enabled = code.length == 6, onClick = { onConfirmTotp(code) }) {
                    Text("确认绑定")
                }
            },
            dismissButton = {
                TextButton(onClick = onDismissTotp) { Text("取消") }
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
            title = { Text("设置 2 道密保问题") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = q1, onValueChange = { q1 = it }, label = { Text("密保问题 1") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = a1, onValueChange = { a1 = it }, label = { Text("答案 1（加密存储）") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = q2, onValueChange = { q2 = it }, label = { Text("密保问题 2") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = a2, onValueChange = { a2 = it }, label = { Text("答案 2（加密存储）") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                TextButton(
                    enabled = q1.isNotBlank() && a1.isNotBlank() && q2.isNotBlank() && a2.isNotBlank(),
                    onClick = { onSaveQuestions(q1, a1, q2, a2) },
                ) { Text("保存") }
            },
            dismissButton = {
                TextButton(onClick = onDismissQuestions) { Text("取消") }
            },
        )
    }
}
