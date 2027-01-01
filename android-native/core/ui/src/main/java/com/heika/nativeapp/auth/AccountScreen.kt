package com.heika.nativeapp.auth

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import com.heika.nativeapp.ui.HeikaLiquidGlassButton
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.FilterChip
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaPulsePage

@Composable
fun AccountScreen(
    onBack: () -> Unit,
    onSignedIn: () -> Unit,
    helpLauncher: (() -> Unit)? = null,
    onOpenSignupWeb: (() -> Unit)? = null,
    /** 打开协议页面：terms 用户协议 / privacy 隐私政策。 */
    legalLauncher: ((String) -> Unit)? = null,
    viewModel: AccountViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    // rememberSaveable：页面因为加载态或键盘收起而重组时，已经输入的内容不会被重置。
    var email by rememberSaveable { mutableStateOf("") }
    // 密码框用 TextFieldValue 而不是 String：String 重载会丢掉输入法的组合态，
    // 中文/符号键盘下正在组合的最后一个字符会在收起键盘时被回滚，
    // 于是提交出去的是"少一位的密码"，服务端只能回 invalid_credentials。
    var passwordField by rememberSaveable(stateSaver = TextFieldValue.Saver) { mutableStateOf(TextFieldValue("")) }
    val password = passwordField.text
    var confirmation by rememberSaveable { mutableStateOf("") }
    var nickname by rememberSaveable { mutableStateOf("") }
    var inviteCode by rememberSaveable { mutableStateOf("") }
    var code by rememberSaveable { mutableStateOf("") }
    var phone by rememberSaveable { mutableStateOf("") }
    var passwordVisible by rememberSaveable { mutableStateOf(false) }
    // 已登录时点"登录其他账号"进入的登录表单：会话还在，只是暂时盖住账号列表。
    var addingAccount by rememberSaveable { mutableStateOf(false) }
    val flow = state.flow
    // 恢复码是注册后的独立一步：整页展示，不再用弹窗盖住表单。
    // 用户必须先确认保存，才会回到正常登录/已登录界面。
    if (state.pendingRecoveryCodes.isNotEmpty()) {
        NewAccountRecoveryPage(state.pendingRecoveryCodes, viewModel::acknowledgeRecoveryCodes)
        return
    }
    // state 是委托属性，直接读 state.pendingInvitation 无法智能转换，先取局部变量。
    val pendingInvitation = state.pendingInvitation
    if (state.invitationWelcomePending && pendingInvitation != null) {
        InvitationWelcomePage(pendingInvitation, viewModel::acknowledgeInvitationWelcome)
        return
    }
    val focusManager = LocalFocusManager.current
    // 只有"从已登录变成未登录"（用户主动退出）才清空表单。
    // 之前只要 session 为空就清空，会在登录失败、页面重组等时机把刚输入的密码抹掉，
    // 看起来像"点登录的一瞬间密码自己清空了"。
    var hadSession by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(state.session?.userId) {
        if (state.session != null) {
            hadSession = true
        } else if (hadSession) {
            addingAccount = false
            email = ""
            passwordField = TextFieldValue("")
            confirmation = ""
            nickname = ""
            inviteCode = ""
            code = ""
            passwordVisible = false
            hadSession = false
        }
    }
    // 登录失败保留密码：自动清空既让用户以为输入被吞，也无法对照修改。
    // 新注册的恢复码还没确认保存时不能放行，否则用户会直接跳过这一步。
    LaunchedEffect(state.session?.userId, state.message, state.pendingRecoveryCodes.size) {
        if (state.session != null && state.pendingRecoveryCodes.isEmpty() &&
            (state.message == "登录成功" || state.message == "账号已创建，欢迎来到黑卡。")
        ) onSignedIn()
    }
    // 提交前先收起键盘，等两帧再读输入值。
    // 密码最后一个字符若还停在输入法的组合状态里，直接读 value 会拿到缺一位的密码，
    // 服务端于是回 invalid_credentials —— 表现为"明明输对了却说密码不正确，且时好时坏"。
    var pendingSubmit by remember { mutableStateOf(false) }
    // 强制勾选协议：未勾选不允许提交登录。
    var termsAgreed by rememberSaveable { mutableStateOf(false) }
    val latestEmail by rememberUpdatedState(email)
    val latestPassword by rememberUpdatedState(password)
    val latestConfirmation by rememberUpdatedState(confirmation)
    val latestNickname by rememberUpdatedState(nickname)
    val latestInviteCode by rememberUpdatedState(inviteCode)
    val latestCode by rememberUpdatedState(code)
    val latestPhone by rememberUpdatedState(phone)
    val latestFlow by rememberUpdatedState(flow)
    LaunchedEffect(pendingSubmit) {
        if (!pendingSubmit) return@LaunchedEffect
        withFrameNanos { }
        withFrameNanos { }
        pendingSubmit = false
        if (!termsAgreed) {
            viewModel.reportError(HeikaLocale.t("请先阅读并同意《用户协议》与《隐私政策》"))
            return@LaunchedEffect
        }
        when (latestFlow) {
            AccountFlow.LOGIN -> viewModel.signIn(latestEmail, latestPassword)
            AccountFlow.SIGN_UP -> onOpenSignupWeb?.invoke()
            AccountFlow.RECOVERY_CODE -> viewModel.recoverWithCode(latestEmail, latestCode, latestPassword, latestConfirmation)
            AccountFlow.EMAIL_CODE -> viewModel.signInWithEmailCode(latestEmail, latestCode, "", "")
        }
    }
    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()) {
        Column(Modifier.fillMaxSize()) {
            Row(
                Modifier.fillMaxWidth().padding(start = 24.dp, end = 20.dp, top = 16.dp, bottom = 6.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(HeikaLocale.t("黑卡"), color = MaterialTheme.colorScheme.onBackground, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Text(
                    HeikaLocale.t("返回"),
                    Modifier.clickable { onBack() }.padding(6.dp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontSize = 12.sp,
                )
            }
            if (state.loading) {
                HeikaPulsePage(cards = 3, cardHeight = 74.dp)
            } else if (state.session != null && flow == AccountFlow.LOGIN && !addingAccount) {
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 22.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(HeikaLocale.t("账号已登录"), color = MaterialTheme.colorScheme.onBackground, fontSize = 23.sp)
                    Text(state.session?.email ?: state.session?.userId.orEmpty(), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
                    HeikaLiquidGlassButton(
                        onClick = { viewModel.signOut(onBack) },
                        accent = true,
                        modifier = Modifier.fillMaxWidth().height(46.dp),
                    ) { Text(HeikaLocale.t("退出登录"), color = androidx.compose.ui.graphics.Color(0xFF14120C), fontWeight = FontWeight.SemiBold) }

                    Spacer(Modifier.height(6.dp))
                    Text(HeikaLocale.t("本机账号"), color = MaterialTheme.colorScheme.onBackground, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        if (state.accounts.size > 1) HeikaLocale.t("切换后无需重新输入密码，最多保留 5 个账号。")
                        else "登录过的账号会记在这里，下次一键切换，最多 5 个。",
                        color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.5.sp,
                    )
                    state.accounts.forEach { account ->
                        val current = account.userId == state.session?.userId
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                                .background(MaterialTheme.colorScheme.surface)
                                .border(
                                    if (current) 1.dp else 0.dp,
                                    if (current) MaterialTheme.colorScheme.primary.copy(alpha = .45f) else androidx.compose.ui.graphics.Color.Transparent,
                                    RoundedCornerShape(12.dp),
                                )
                                .padding(start = 12.dp, end = 6.dp, top = 9.dp, bottom = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(
                                Modifier.size(30.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary.copy(alpha = .12f)),
                                contentAlignment = Alignment.Center,
                            ) { Text((account.email ?: HeikaLocale.t("探")).take(1).uppercase(), color = MaterialTheme.colorScheme.primary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                Text(
                                    account.email ?: account.userId.take(8),
                                    color = MaterialTheme.colorScheme.onSurface, fontSize = 12.5.sp, fontWeight = FontWeight.Medium,
                                    maxLines = 1, overflow = TextOverflow.Ellipsis,
                                )
                                if (current) Text(HeikaLocale.t("当前登录"), color = MaterialTheme.colorScheme.primary, fontSize = 9.5.sp)
                            }
                            if (current) {
                                TextButton(enabled = !state.busy, onClick = { viewModel.forgetAccount(account.userId) }) { Text(HeikaLocale.t("移除记录"), fontSize = 10.sp) }
                            } else {
                                TextButton(enabled = !state.busy, onClick = { viewModel.switchAccount(account.userId) }) { Text(if (state.busy) HeikaLocale.t("切换中…") else HeikaLocale.t("切换"), fontSize = 10.5.sp) }
                            }
                        }
                    }
                    HeikaLiquidGlassButton(
                        enabled = !state.busy,
                        onClick = { addingAccount = true; email = ""; passwordField = TextFieldValue("") },
                        modifier = Modifier.fillMaxWidth().height(46.dp),
                    ) { Text(HeikaLocale.t("登录其他账号"), color = MaterialTheme.colorScheme.onBackground, fontWeight = FontWeight.Medium) }
                    state.message?.let { Text(it, color = MaterialTheme.colorScheme.primary, fontSize = 11.sp) }
                    state.error?.let { Text(it, color = MaterialTheme.colorScheme.error, fontSize = 11.sp) }
                }
            } else {
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 24.dp, end = 24.dp, top = 20.dp, bottom = 40.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    if (flow == AccountFlow.LOGIN || flow == AccountFlow.EMAIL_CODE || flow == AccountFlow.SIGN_UP) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(26.dp)) {
                            AuthTab(HeikaLocale.t("登录"), selected = flow != AccountFlow.SIGN_UP) { viewModel.setFlow(AccountFlow.LOGIN) }
                            AuthTab(HeikaLocale.t("注册"), selected = flow == AccountFlow.SIGN_UP) {
                                // 注册统一走网页版（原生只保留登录），避免两套注册 UI 各自维护。
                                val launcher = onOpenSignupWeb
                                if (launcher != null) launcher() else viewModel.setFlow(AccountFlow.SIGN_UP)
                            }
                        }
                        androidx.compose.material3.HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f))
                    }
                    Text(
                        when (flow) {
                            AccountFlow.SIGN_UP -> HeikaLocale.t("前往网页版注册")
                            AccountFlow.RECOVERY_CODE -> if (addingAccount) "登录其他账号" else "找回密码"
                            AccountFlow.EMAIL_CODE -> HeikaLocale.t("邮箱验证码登录")
                            else -> if (addingAccount) "登录其他账号" else "欢迎回来"
                        },
                        color = MaterialTheme.colorScheme.onBackground,
                        fontSize = 22.sp,
                        fontWeight = FontWeight.SemiBold,
                    )

                    if (flow == AccountFlow.LOGIN || flow == AccountFlow.EMAIL_CODE) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(MaterialTheme.colorScheme.surface)
                                .border(0.5.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f), RoundedCornerShape(12.dp))
                                .padding(4.dp),
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            val isPwd = flow == AccountFlow.LOGIN
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(if (isPwd) MaterialTheme.colorScheme.primary.copy(alpha = 0.18f) else androidx.compose.ui.graphics.Color.Transparent)
                                    .clickable { viewModel.setFlow(AccountFlow.LOGIN) }
                                    .padding(vertical = 9.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    HeikaLocale.t("密码登录"),
                                    color = if (isPwd) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 13.sp,
                                    fontWeight = if (isPwd) FontWeight.SemiBold else FontWeight.Medium,
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(if (!isPwd) MaterialTheme.colorScheme.primary.copy(alpha = 0.18f) else androidx.compose.ui.graphics.Color.Transparent)
                                    .clickable { viewModel.setFlow(AccountFlow.EMAIL_CODE) }
                                    .padding(vertical = 9.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    HeikaLocale.t("邮箱验证码登录"),
                                    color = if (!isPwd) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 13.sp,
                                    fontWeight = if (!isPwd) FontWeight.SemiBold else FontWeight.Medium,
                                )
                            }
                        }
                    }

                    if (flow == AccountFlow.LOGIN || flow == AccountFlow.SIGN_UP || flow == AccountFlow.RECOVERY_CODE || flow == AccountFlow.EMAIL_CODE) {
                        OutlinedTextField(
                            value = email,
                            onValueChange = { email = it.take(254) },
                            label = { Text(if (flow == AccountFlow.LOGIN) HeikaLocale.t("邮箱或手机号") else HeikaLocale.t("邮箱")) },
                            placeholder = { Text(if (flow == AccountFlow.LOGIN) HeikaLocale.t("邮箱或 11 位手机号") else "name@example.com") },
                            singleLine = true,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    if (flow == AccountFlow.EMAIL_CODE) {
                        var resendSeconds by remember { mutableIntStateOf(0) }
                        var showCaptchaDialog by remember { mutableStateOf(false) }
                        LaunchedEffect(state.codeSentTick) {
                            if (state.codeSentTick > 0) {
                                resendSeconds = 60
                            }
                        }
                        LaunchedEffect(resendSeconds) {
                            if (resendSeconds > 0) {
                                kotlinx.coroutines.delay(1000L)
                                resendSeconds -= 1
                            }
                        }
                        if (showCaptchaDialog) {
                            WebCaptchaDialog(
                                purpose = "login",
                                onVerified = { ticket ->
                                    showCaptchaDialog = false
                                    viewModel.requestLoginCode(email, ticket)
                                },
                                onDismiss = { showCaptchaDialog = false },
                            )
                        }
                        val canSendCode = !state.busy && email.isNotBlank() && resendSeconds == 0
                        val btnShape = RoundedCornerShape(12.dp)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            OutlinedTextField(
                                value = code,
                                onValueChange = { value -> code = value.filter { it.isDigit() }.take(6) },
                                label = { Text(HeikaLocale.t("邮箱验证码")) },
                                placeholder = { Text(HeikaLocale.t("6 位数字")) },
                                singleLine = true,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.weight(1f),
                            )
                            Box(
                                modifier = Modifier
                                    .padding(top = 6.dp)
                                    .height(54.dp)
                                    .clip(btnShape)
                                    .background(
                                        if (canSendCode) MaterialTheme.colorScheme.primary.copy(alpha = 0.16f)
                                        else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                                    )
                                    .border(
                                        width = 1.dp,
                                        color = if (canSendCode) MaterialTheme.colorScheme.primary.copy(alpha = 0.58f)
                                        else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f),
                                        shape = btnShape,
                                    )
                                    .clickable(enabled = canSendCode) {
                                        focusManager.clearFocus()
                                        showCaptchaDialog = true
                                    }
                                    .padding(horizontal = 14.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = when {
                                        state.busy && resendSeconds == 0 -> HeikaLocale.t("发送中…")
                                        resendSeconds > 0 -> HeikaLocale.t("${resendSeconds}s 后重发")
                                        else -> HeikaLocale.t("获取验证码")
                                    },
                                    color = if (canSendCode) MaterialTheme.colorScheme.primary
                                    else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f),
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                    if (flow == AccountFlow.RECOVERY_CODE) {
                        OutlinedTextField(value = code, onValueChange = { code = it.take(64) }, label = { Text(HeikaLocale.t("账号恢复码")) }, singleLine = true, shape = RoundedCornerShape(8.dp), modifier = Modifier.fillMaxWidth())
                    }
                    if (flow in setOf(AccountFlow.LOGIN, AccountFlow.RECOVERY_CODE)) {
                        OutlinedTextField(
                            value = passwordField,
                            onValueChange = { value -> if (value.text.length <= 128) passwordField = value },
                            label = { Text(if (flow == AccountFlow.LOGIN) HeikaLocale.t("密码") else HeikaLocale.t("新密码（至少 8 位）")) },
                            placeholder = { Text(HeikaLocale.t("至少 8 位")) },
                            singleLine = true,
                            shape = RoundedCornerShape(12.dp),
                            visualTransformation = if (passwordVisible) androidx.compose.ui.text.input.VisualTransformation.None else PasswordVisualTransformation(),
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                            keyboardActions = KeyboardActions(onDone = {
                                if (!state.busy) pendingSubmit = true
                            }),
                            trailingIcon = {
                                Text(
                                    if (passwordVisible) HeikaLocale.t("隐藏") else HeikaLocale.t("显示"),
                                    Modifier.clickable { passwordVisible = !passwordVisible }.padding(10.dp),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 11.5.sp,
                                )
                            },
                            modifier = Modifier.fillMaxWidth(),
                        )
                        if (flow == AccountFlow.LOGIN) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                                Text(
                                    HeikaLocale.t("忘记密码？"),
                                    Modifier.clickable { viewModel.setFlow(AccountFlow.RECOVERY_CODE) }.padding(vertical = 2.dp),
                                    color = MaterialTheme.colorScheme.primary,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                            }
                        }
                    }
                    if (flow == AccountFlow.LOGIN && state.passwordFailCount > 0) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.11f))
                                .border(0.8.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.42f), RoundedCornerShape(12.dp))
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                HeikaLocale.t("密码不太对？可改用邮箱验证码登录"),
                                color = MaterialTheme.colorScheme.primary,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                HeikaLocale.t("免记密码，保留当前邮箱一键获取 6 位验证码即可登录"),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 11.5.sp,
                                lineHeight = 16.sp,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(MaterialTheme.colorScheme.primary)
                                        .clickable { viewModel.setFlow(AccountFlow.EMAIL_CODE) }
                                        .padding(horizontal = 13.dp, vertical = 7.dp),
                                ) {
                                    Text(
                                        HeikaLocale.t("立即改用验证码"),
                                        color = MaterialTheme.colorScheme.onPrimary,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                                if (state.passwordFailCount >= 2) {
                                    Box(
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(999.dp))
                                            .border(0.8.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.4f), RoundedCornerShape(999.dp))
                                            .clickable { viewModel.setFlow(AccountFlow.RECOVERY_CODE) }
                                            .padding(horizontal = 11.dp, vertical = 7.dp),
                                    ) {
                                        Text(HeikaLocale.t("找回密码"), color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp)
                                    }
                                }
                            }
                        }
                    }
                    if (flow == AccountFlow.RECOVERY_CODE) {
                        OutlinedTextField(value = confirmation, onValueChange = { confirmation = it.take(128) }, label = { Text(HeikaLocale.t("确认密码")) }, singleLine = true, shape = RoundedCornerShape(8.dp), visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
                    }
                    if (flow == AccountFlow.SIGN_UP) {
                        Text(
                            HeikaLocale.t("注册已统一到网页版：邮箱验证、人机验证与密码设置都在网页里完成，完成后会自动登录本机。"),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 11.5.sp,
                            lineHeight = 18.sp,
                        )
                        Text(
                            HeikaLocale.t("查看邮箱注册教程"),
                            Modifier.clickable { helpLauncher?.invoke() }.padding(vertical = 4.dp),
                            color = MaterialTheme.colorScheme.primary,
                            fontSize = 12.sp,
                        )
                    }
                    // 协议勾选：必须真实可见可点，否则用户无法通过登录校验。
                    if (flow != AccountFlow.SIGN_UP) {
                        Row(
                            Modifier.fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .clickable { termsAgreed = !termsAgreed }
                                .padding(vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            TermsCheckbox(checked = termsAgreed)
                            Column(Modifier.weight(1f).padding(start = 10.dp)) {
                                Text(
                                    HeikaLocale.t("我已阅读并同意"),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontSize = 12.sp,
                                    lineHeight = 17.sp,
                                )
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        HeikaLocale.t("《用户协议》"),
                                        Modifier.clickable { legalLauncher?.invoke("terms") }.padding(vertical = 1.dp),
                                        color = MaterialTheme.colorScheme.primary,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                    Text(HeikaLocale.t("与"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 3.dp))
                                    Text(
                                        HeikaLocale.t("《隐私政策》"),
                                        Modifier.clickable { legalLauncher?.invoke("privacy") }.padding(vertical = 1.dp),
                                        color = MaterialTheme.colorScheme.primary,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                }
                            }
                        }
                    }
                    state.error?.let {
                        Text(it, color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
                    }
                    state.message?.let { Text(it, color = MaterialTheme.colorScheme.primary, fontSize = 12.sp, lineHeight = 18.sp) }
                    val canSubmit = !state.busy && when (flow) {
                        AccountFlow.LOGIN -> email.isNotBlank() && password.isNotEmpty()
                        AccountFlow.SIGN_UP -> false
                        AccountFlow.RECOVERY_CODE -> email.isNotBlank() && code.isNotBlank() && password.length >= 8 && confirmation.isNotEmpty()
                        AccountFlow.EMAIL_CODE -> email.isNotBlank() && code.length == 6
                    }
                    HeikaLiquidGlassButton(
                        enabled = canSubmit,
                        accent = canSubmit,
                        onClick = {
                            if (!state.busy) {
                                focusManager.clearFocus(force = true)
                                pendingSubmit = true
                            }
                        },
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth().padding(top = 6.dp).height(50.dp),
                    ) {
                        if (state.busy) CircularProgressIndicator(Modifier.height(18.dp), color = if (canSubmit) androidx.compose.ui.graphics.Color(0xFF14120C) else MaterialTheme.colorScheme.onSurfaceVariant, strokeWidth = 2.dp)
                        else Text(when (flow) {
                            AccountFlow.LOGIN -> HeikaLocale.t("登录")
                            AccountFlow.SIGN_UP -> HeikaLocale.t("创建账号")
                            AccountFlow.RECOVERY_CODE -> HeikaLocale.t("验证恢复码并重置")
                            AccountFlow.EMAIL_CODE -> HeikaLocale.t("验证并登录")
                        }, color = if (canSubmit) androidx.compose.ui.graphics.Color(0xFF14120C) else MaterialTheme.colorScheme.onSurfaceVariant, fontWeight = FontWeight.SemiBold)
                    }
                    when (flow) {
                        AccountFlow.LOGIN, AccountFlow.EMAIL_CODE -> {
                            Row(
                                Modifier.fillMaxWidth().padding(top = 4.dp),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(HeikaLocale.t("还没有黑卡账号？"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                                Text(
                                    HeikaLocale.t("立即注册"),
                                    Modifier.clickable { onOpenSignupWeb?.invoke() ?: viewModel.setFlow(AccountFlow.SIGN_UP) }.padding(horizontal = 4.dp, vertical = 4.dp),
                                    color = MaterialTheme.colorScheme.primary,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                        AccountFlow.SIGN_UP -> Column {
                            Text(HeikaLocale.t("已有账号，直接登录"), Modifier.clickable { viewModel.setFlow(AccountFlow.LOGIN) }.padding(vertical = 4.dp), color = MaterialTheme.colorScheme.onBackground, fontSize = 12.sp)
                            Text(HeikaLocale.t("前往网页版注册"), Modifier.clickable { onOpenSignupWeb?.invoke() }.padding(vertical = 4.dp), color = MaterialTheme.colorScheme.primary, fontSize = 12.sp)
                        }
                        AccountFlow.RECOVERY_CODE -> Text(HeikaLocale.t("改用邮箱验证码找回"), Modifier.clickable { viewModel.setFlow(AccountFlow.EMAIL_CODE) }.padding(vertical = 4.dp), color = MaterialTheme.colorScheme.primary, fontSize = 12.sp)
                    }
                    if (addingAccount) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                            Text(
                                HeikaLocale.t("返回当前账号"),
                                Modifier.clickable { addingAccount = false; email = ""; passwordField = TextFieldValue("") }.padding(vertical = 6.dp, horizontal = 10.dp),
                                color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp,
                            )
                        }
                    }
                }
            }
        }
    }

    state.mfaChallenge?.let { challenge ->
        var selectedMethod by remember(challenge.mfaTicket) {
            mutableStateOf(
                when {
                    challenge.allowTotp -> "totp"
                    challenge.allowEmail -> "email"
                    else -> "security_questions"
                },
            )
        }
        var mfaCode by remember(challenge.mfaTicket) { mutableStateOf("") }
        var ans1 by remember(challenge.mfaTicket) { mutableStateOf("") }
        var ans2 by remember(challenge.mfaTicket) { mutableStateOf("") }
        com.heika.nativeapp.ui.HeikaAlertDialog(
            onDismissRequest = { if (!state.busy) viewModel.dismissMfaChallenge() },
            title = { Text(HeikaLocale.t("二级验证（Beta）")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (challenge.allowTotp) {
                            FilterChip(
                                selected = selectedMethod == "totp",
                                onClick = { selectedMethod = "totp"; mfaCode = "" },
                                label = { Text(HeikaLocale.t("认证器"), fontSize = 11.5.sp) },
                            )
                        }
                        if (challenge.allowEmail) {
                            FilterChip(
                                selected = selectedMethod == "email",
                                onClick = { selectedMethod = "email"; mfaCode = "" },
                                label = { Text(HeikaLocale.t("邮箱码"), fontSize = 11.5.sp) },
                            )
                        }
                        if (challenge.allowQuestions) {
                            FilterChip(
                                selected = selectedMethod == "security_questions",
                                onClick = { selectedMethod = "security_questions" },
                                label = { Text(HeikaLocale.t("密保"), fontSize = 11.5.sp) },
                            )
                        }
                    }
                    when (selectedMethod) {
                        "totp" -> {
                            Text(HeikaLocale.t("请输入身份认证器当前显示的 6 位动态码。"), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            OutlinedTextField(
                                value = mfaCode,
                                onValueChange = { mfaCode = it.filter(Char::isDigit).take(6) },
                                label = { Text(HeikaLocale.t("6 位动态码")) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        "email" -> {
                            Text(HeikaLocale.t("发送验证码至 ${challenge.emailMasked.ifBlank { "绑定邮箱" }}。"), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                OutlinedTextField(
                                    value = mfaCode,
                                    onValueChange = { mfaCode = it.filter(Char::isDigit).take(6) },
                                    label = { Text(HeikaLocale.t("6 位验证码")) },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                TextButton(enabled = !state.busy, onClick = { viewModel.sendMfaEmailCode() }) {
                                    Text(if (state.mfaEmailSent) HeikaLocale.t("重发") else HeikaLocale.t("发送"))
                                }
                            }
                        }
                        else -> {
                            Text(HeikaLocale.t("1. ${challenge.questions.getOrNull(0) ?: "密保问题 1"}"), fontSize = 12.sp)
                            OutlinedTextField(value = ans1, onValueChange = { ans1 = it }, label = { Text(HeikaLocale.t("答案 1")) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                            Text(HeikaLocale.t("2. ${challenge.questions.getOrNull(1) ?: "密保问题 2"}"), fontSize = 12.sp)
                            OutlinedTextField(value = ans2, onValueChange = { ans2 = it }, label = { Text(HeikaLocale.t("答案 2")) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = !state.busy,
                    onClick = {
                        if (selectedMethod == "security_questions") {
                            viewModel.verifyMfa("security_questions", answers = listOf(ans1, ans2))
                        } else {
                            viewModel.verifyMfa(selectedMethod, code = mfaCode)
                        }
                    },
                ) { Text(if (state.busy) HeikaLocale.t("验证中…") else HeikaLocale.t("确认登录")) }
            },
            dismissButton = {
                TextButton(enabled = !state.busy, onClick = { viewModel.dismissMfaChallenge() }) { Text(HeikaLocale.t("取消")) }
            },
        )
    }
}

@Composable
private fun TermsCheckbox(checked: Boolean) {
    val shape = RoundedCornerShape(7.dp)
    val accent = MaterialTheme.colorScheme.primary
    val checkColor = MaterialTheme.colorScheme.onPrimary
    Box(
        Modifier
            .size(22.dp)
            .clip(shape)
            .background(if (checked) accent else androidx.compose.ui.graphics.Color.Transparent)
            .border(1.5.dp, if (checked) accent else MaterialTheme.colorScheme.outline.copy(alpha = .7f), shape),
        contentAlignment = Alignment.Center,
    ) {
        if (checked) {
            Canvas(Modifier.size(13.dp)) {
                val path = Path().apply {
                    moveTo(size.width * .14f, size.height * .52f)
                    lineTo(size.width * .42f, size.height * .78f)
                    lineTo(size.width * .88f, size.height * .24f)
                }
                drawPath(
                    path,
                    color = checkColor,
                    style = androidx.compose.ui.graphics.drawscope.Stroke(
                        width = 2.1.dp.toPx(),
                        cap = androidx.compose.ui.graphics.StrokeCap.Round,
                        join = androidx.compose.ui.graphics.StrokeJoin.Round,
                    ),
                )
            }
        }
    }
}

@Composable
private fun AuthTab(label: String, selected: Boolean, onClick: () -> Unit) {
    Column(
        Modifier.clickable { onClick() },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            label,
            color = if (selected) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 16.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
        )
        Box(
            Modifier.width(18.dp).height(if (selected) 2.dp else 0.dp)
                .background(if (selected) MaterialTheme.colorScheme.onBackground else androidx.compose.ui.graphics.Color.Transparent),
        )
    }
}

/**
 * 注册成功后的强制一步：整页展示恢复码并要求确认已保存。
 *
 * 找回密码目前只支持恢复码，用户如果在这里跳过，等忘记密码时账号就真的回不来了。
 * 所以这一页没有返回、没有"稍后再说"，必须勾选后才能进入。
 */
@Composable
private fun NewAccountRecoveryPage(codes: List<String>, onConfirm: () -> Unit) {
    val context = LocalContext.current
    var saved by remember { mutableStateOf(false) }
    Column(
        Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp, vertical = 30.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(HeikaLocale.t("最后一步。"), color = MaterialTheme.colorScheme.onBackground, fontSize = 26.sp, fontWeight = FontWeight.SemiBold)
        Text(
            HeikaLocale.t("账号已创建。请保存下面这组恢复码——它是目前唯一能找回密码的方式，忘记密码时我们无法代为重置。"),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 13.sp,
            lineHeight = 20.sp,
        )
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surface).padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            codes.forEach { code ->
                Text(code, color = MaterialTheme.colorScheme.onSurface, fontSize = 16.sp, fontWeight = FontWeight.Medium, letterSpacing = 1.4.sp)
            }
        }
        Text(
            HeikaLocale.t("每个码只能使用一次。请截图，或复制到密码管理器；离开本页后无法再次查看。"),
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 11.sp,
            lineHeight = 17.sp,
        )
        TextButton(
            onClick = {
                val clipboard = context.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as? android.content.ClipboardManager
                clipboard?.setPrimaryClip(android.content.ClipData.newPlainText(HeikaLocale.t("HEIKA 账号恢复码"), codes.joinToString("\n")))
            },
            modifier = Modifier.fillMaxWidth(),
        ) { Text(HeikaLocale.t("复制全部")) }
        Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surface.copy(alpha = .7f)).clickable { saved = !saved }.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Checkbox(checked = saved, onCheckedChange = { saved = it })
            Text(HeikaLocale.t("我已妥善保存，知道丢失后无法找回"), color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp)
        }
        HeikaLiquidGlassButton(
            enabled = saved,
            accent = saved,
            onClick = onConfirm,
            modifier = Modifier.fillMaxWidth().height(48.dp),
        ) { Text(HeikaLocale.t("进入黑卡"), color = if (saved) androidx.compose.ui.graphics.Color(0xFF14120C) else MaterialTheme.colorScheme.onSurfaceVariant, fontWeight = FontWeight.SemiBold) }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun InvitationWelcomePage(invitation: org.json.JSONObject, onContinue: () -> Unit) {
    val badge = invitation.optJSONObject("badge")?.optString("label").orEmpty().ifBlank { "受邀入驻" }
    val days = invitation.optInt("rewardDays").coerceAtLeast(0)
    val batch = invitation.optString("batchLabel").takeIf { it.isNotBlank() && it != "null" }
    var opened by rememberSaveable { mutableStateOf(false) }
    val flapRotation by animateFloatAsState(
        targetValue = if (opened) 180f else 0f,
        animationSpec = tween(durationMillis = 620, easing = FastOutSlowInEasing),
        label = "invitation-envelope-flap",
    )
    val envelopeBase = androidx.compose.ui.graphics.Color(0xFFD2C19B)
    val envelopeFold = androidx.compose.ui.graphics.Color(0xFFBBA578)
    val paper = androidx.compose.ui.graphics.Color(0xFFFFFCF3)
    Column(
        Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 30.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(7.dp)) {
            Text(HeikaLocale.t("一封专属于你的邀请"), color = MaterialTheme.colorScheme.onBackground, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
            Text(if (opened) HeikaLocale.t("信已展开，慢慢读完这份欢迎。") else HeikaLocale.t("封印已经为你准备好。"), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
        }
        Box(
            Modifier.fillMaxWidth().height(224.dp).clip(RoundedCornerShape(3.dp)).clickable(enabled = !opened) { opened = true },
        ) {
            Canvas(Modifier.fillMaxSize()) {
                drawRect(envelopeBase)
                val centerX = size.width / 2f
                val centerY = size.height * .48f
                val lower = Path().apply {
                    moveTo(0f, size.height * .32f); lineTo(centerX, size.height * .78f)
                    lineTo(size.width, size.height * .32f); lineTo(size.width, size.height)
                    lineTo(0f, size.height); close()
                }
                drawPath(lower, envelopeFold)
                val left = Path().apply { moveTo(0f, 0f); lineTo(centerX, centerY); lineTo(0f, size.height); close() }
                val right = Path().apply { moveTo(size.width, 0f); lineTo(centerX, centerY); lineTo(size.width, size.height); close() }
                drawPath(left, envelopeBase.copy(alpha = .62f))
                drawPath(right, envelopeBase.copy(alpha = .78f))
                drawRect(paper, topLeft = androidx.compose.ui.geometry.Offset(size.width * .08f, size.height * .06f), size = androidx.compose.ui.geometry.Size(size.width * .84f, size.height * .78f))
            }
            Canvas(
                Modifier.fillMaxWidth().height(111.dp).align(Alignment.TopCenter)
                    .graphicsLayer {
                        rotationX = flapRotation
                        transformOrigin = TransformOrigin(.5f, 0f)
                        cameraDistance = 30 * density
                    },
            ) {
                val flap = Path().apply { moveTo(0f, 0f); lineTo(size.width, 0f); lineTo(size.width / 2f, size.height * .92f); close() }
                drawPath(flap, envelopeBase.copy(alpha = if (opened) .88f else 1f))
            }
            Text(HeikaLocale.t("黑卡邀请函"), Modifier.align(Alignment.TopStart).padding(start = 28.dp, top = 23.dp), color = androidx.compose.ui.graphics.Color(0xFF56482D), fontSize = 11.sp, letterSpacing = 1.8.sp)
            Text("✦", Modifier.align(Alignment.Center).padding(top = 2.dp), color = androidx.compose.ui.graphics.Color(0xFFFFF3D0), fontSize = 18.sp)
            if (!opened) Text(HeikaLocale.t("轻触封印，打开这封信"), Modifier.align(Alignment.BottomCenter).padding(bottom = 17.dp), color = androidx.compose.ui.graphics.Color(0xFF594B31), fontSize = 11.sp)
        }
        AnimatedVisibility(
            visible = opened,
            enter = fadeIn(tween(420, delayMillis = 180)) + slideInVertically(tween(560, delayMillis = 100)) { it / 9 },
        ) {
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(4.dp)).background(paper).border(1.dp, androidx.compose.ui.graphics.Color(0xFFD6C69F), RoundedCornerShape(4.dp)).padding(horizontal = 23.dp, vertical = 26.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Text(HeikaLocale.t("✦  一封来自黑卡的欢迎信"), color = androidx.compose.ui.graphics.Color(0xFF9B7B3E), fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.sp)
                Text(HeikaLocale.t("谢谢你，受邀而来。"), color = androidx.compose.ui.graphics.Color(0xFF25231E), fontSize = 27.sp, fontWeight = FontWeight.SemiBold)
                Text(HeikaLocale.t("你好，欢迎来到黑卡。"), color = androidx.compose.ui.graphics.Color(0xFF403B31), fontSize = 14.sp, fontWeight = FontWeight.Medium)
                Text(HeikaLocale.t("这封信想先认真地对你说一声谢谢。感谢愿意邀请你的人把黑卡介绍给你，也感谢你愿意接过这份邀请，成为社区的新朋友。"), color = androidx.compose.ui.graphics.Color(0xFF625B4F), fontSize = 13.sp, lineHeight = 21.sp)
                Text(HeikaLocale.t("黑卡从一个简单的念头开始：让人们在一次次探索里遇见值得停留的内容，也让每一份真诚的分享都被看见。一个社区慢慢长大，靠的是愿意加入、愿意交流、愿意留下好内容的人。"), color = androidx.compose.ui.graphics.Color(0xFF625B4F), fontSize = 13.sp, lineHeight = 21.sp)
                Text(HeikaLocale.t("你的账号已经获得「$badge」标识。其他用户可以在你的公开主页与私信资料旁看到它，知道你是通过社区邀请加入的。这份标识代表一次友好的引荐，也代表我们欢迎你在这里找到自己的位置。"), color = androidx.compose.ui.graphics.Color(0xFF625B4F), fontSize = 13.sp, lineHeight = 21.sp)
                if (days > 0) Text(HeikaLocale.t("邀请码已为你的账号开通专业会员 $days 天。希望这段时间能让你更自在地体验黑卡的探索与创作功能。你可以慢慢熟悉这里；当灵感出现时，我们期待看到你愿意分享的故事、经验或作品。"), color = androidx.compose.ui.graphics.Color(0xFF625B4F), fontSize = 13.sp, lineHeight = 21.sp)
                Text(HeikaLocale.t("如果你带着创作计划而来，欢迎把这里当作一个认真交流的地方；如果你想先四处看看，也完全没关系。无论从哪里开始，都希望你能发现新的想法，并遇见值得继续交流的人。"), color = androidx.compose.ui.graphics.Color(0xFF625B4F), fontSize = 13.sp, lineHeight = 21.sp)
                Text(HeikaLocale.t("再次感谢你的加入。愿你在黑卡的每一次翻阅，都能遇见一点意料之外的惊喜。"), color = androidx.compose.ui.graphics.Color(0xFF625B4F), fontSize = 13.sp, lineHeight = 21.sp)
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(3.dp)).background(androidx.compose.ui.graphics.Color(0xFFF4EEDC)).padding(13.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                        Text(HeikaLocale.t("本次邀请礼遇"), color = androidx.compose.ui.graphics.Color(0xFF756748), fontSize = 10.sp)
                        Text(if (days > 0) HeikaLocale.t("专业会员 · $days 天") else badge, color = androidx.compose.ui.graphics.Color(0xFF403722), fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                    Text(badge, color = androidx.compose.ui.graphics.Color(0xFF9B7B3E), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
                androidx.compose.material3.HorizontalDivider(color = androidx.compose.ui.graphics.Color(0xFFD8CBAE))
                Text(HeikaLocale.t("诚挚欢迎"), Modifier.fillMaxWidth(), color = androidx.compose.ui.graphics.Color(0xFF756D60), fontSize = 11.sp, textAlign = androidx.compose.ui.text.style.TextAlign.End)
                Text(HeikaLocale.t("黑卡社区"), Modifier.fillMaxWidth(), color = androidx.compose.ui.graphics.Color(0xFF403B31), fontSize = 16.sp, fontWeight = FontWeight.SemiBold, textAlign = androidx.compose.ui.text.style.TextAlign.End)
                batch?.let { Text(HeikaLocale.t("邀请批次：$it"), Modifier.fillMaxWidth(), color = androidx.compose.ui.graphics.Color(0xFF756D60), fontSize = 10.sp, textAlign = androidx.compose.ui.text.style.TextAlign.End) }
            }
        }
        if (opened) Button(onClick = onContinue, modifier = Modifier.fillMaxWidth().height(48.dp)) { Text(HeikaLocale.t("进入黑卡")) }
    }
}
