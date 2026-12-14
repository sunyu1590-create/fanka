package com.heika.nativeapp.feature.apps

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.AppCategory
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaLiquidSwitch
import com.heika.nativeapp.ui.HeikaNoticeBus
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

data class AppsPublishState(
    val loading: Boolean = true,
    val saving: Boolean = false,
    val uploadingImage: Boolean = false,
    val appId: String? = null,
    val name: String = "",
    val tagline: String = "",
    val description: String = "",
    val categoryId: String = "",
    val pricingType: String = "free",
    val isOpenSource: Boolean = false,
    val license: String = "MIT",
    val iconUrl: String? = null,
    val coverUrl: String? = null,
    val channelType: String = "web_app",
    val channelUrl: String = "",
    val channelLabel: String = "在线打开",
    val featuresText: String = "",
    val privacySummary: String = "",
    val submitForReview: Boolean = true,
    val categories: List<AppCategory> = emptyList(),
)

@HiltViewModel
class AppsPublishViewModel @Inject constructor(
    private val repo: AppsRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(AppsPublishState())
    val state: StateFlow<AppsPublishState> = _state.asStateFlow()

    fun init(editAppId: String?) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(loading = true, appId = editAppId) }
            runCatching { repo.workspaceData() }.onSuccess { ws ->
                val existing = editAppId?.let { id -> ws.apps.firstOrNull { it.id == id } }
                val rev = existing?.latestRevision
                val firstCh = existing?.channels?.firstOrNull()
                _state.update {
                    it.copy(
                        loading = false,
                        categories = ws.categories,
                        categoryId = existing?.categoryId ?: ws.categories.firstOrNull()?.id.orEmpty(),
                        name = rev?.name.orEmpty(),
                        tagline = rev?.tagline.orEmpty(),
                        description = rev?.description.orEmpty(),
                        pricingType = existing?.pricingType ?: "free",
                        isOpenSource = existing?.isOpenSource ?: false,
                        license = existing?.license ?: "MIT",
                        iconUrl = rev?.iconUrl,
                        coverUrl = rev?.coverUrl,
                        channelType = firstCh?.type ?: "web_app",
                        channelUrl = firstCh?.url.orEmpty(),
                        channelLabel = firstCh?.label ?: "在线打开",
                    )
                }
            }.onFailure {
                _state.update { it.copy(loading = false) }
            }
        }
    }

    fun update(block: (AppsPublishState) -> AppsPublishState) = _state.update(block)

    fun uploadImage(isIcon: Boolean, fileName: String, mimeType: String, bytes: ByteArray) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(uploadingImage = true) }
            runCatching { repo.uploadAppImage(fileName, mimeType, bytes) }
                .onSuccess { url ->
                    _state.update {
                        if (isIcon) it.copy(uploadingImage = false, iconUrl = url)
                        else it.copy(uploadingImage = false, coverUrl = url)
                    }
                    HeikaNoticeBus.show(if (isIcon) "图标上传成功" else "封面上传成功")
                }
                .onFailure { err ->
                    _state.update { it.copy(uploadingImage = false) }
                    HeikaNoticeBus.show(err.message ?: "图片上传失败")
                }
        }
    }

    fun submit(onDone: () -> Unit) {
        val s = _state.value
        if (s.name.trim().length < 2) {
            HeikaNoticeBus.show("请填写至少 2 个字的应用名称")
            return
        }
        if (s.tagline.trim().length < 4) {
            HeikaNoticeBus.show("请填写至少 4 个字的一句话介绍")
            return
        }
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(saving = true) }
            val features = s.featuresText.lines().map { it.trim() }.filter { it.isNotBlank() }.take(8)
            val channels = JSONArray()
            if (s.channelUrl.trim().isNotBlank()) {
                channels.put(
                    JSONObject()
                        .put("channelType", s.channelType)
                        .put("label", s.channelLabel.ifBlank { "在线访问" })
                        .put("url", s.channelUrl.trim())
                        .put("targetPlatforms", JSONArray().put("android").put("web")),
                )
            }
            val body = JSONObject()
                .put("action", "save_app")
                .put("name", s.name.trim())
                .put("tagline", s.tagline.trim())
                .put("description", s.description.trim().ifBlank { s.tagline.trim() })
                .put("categoryId", s.categoryId)
                .put("pricingType", s.pricingType)
                .put("isOpenSource", s.isOpenSource)
                .put("license", if (s.isOpenSource) s.license.trim() else JSONObject.NULL)
                .put("iconUrl", s.iconUrl ?: JSONObject.NULL)
                .put("coverUrl", s.coverUrl ?: JSONObject.NULL)
                .put("features", JSONArray(features))
                .put("privacySummary", s.privacySummary.trim())
                .put("submitForReview", s.submitForReview)
                .put("channels", channels)
            if (!s.appId.isNullOrBlank()) body.put("appId", s.appId)

            runCatching { repo.developerAction(body) }
                .onSuccess {
                    _state.update { it.copy(saving = false) }
                    HeikaNoticeBus.show(if (s.submitForReview) "已提交审核" else "草稿已保存")
                    onDone()
                }
                .onFailure { err ->
                    _state.update { it.copy(saving = false) }
                    HeikaNoticeBus.show(err.message ?: "提交失败")
                }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AppsPublishScreen(
    editAppId: String? = null,
    onBack: () -> Unit,
    onSaved: () -> Unit,
    viewModel: AppsPublishViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()
    val hazeState = remember { HazeState() }
    val context = LocalContext.current
    var pickingForIcon by remember { mutableStateOf(true) }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null) {
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
            if (bytes != null) {
                viewModel.uploadImage(pickingForIcon, "app_${System.currentTimeMillis()}.jpg", mime, bytes)
            }
        }
    }

    LaunchedEffect(editAppId) { viewModel.init(editAppId) }

    Box(modifier = Modifier.fillMaxSize().background(p.bg)) {
        Box(modifier = Modifier.fillMaxSize().hazeSource(hazeState)) {
            if (state.loading) {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = p.gold, modifier = Modifier.size(28.dp))
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(top = 80.dp, bottom = 40.dp, start = 16.dp, end = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item {
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = p.surface,
                            border = BorderStroke(0.7.dp, p.lineStrong),
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text("基础信息", color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                    AppSquircleIcon(
                                        iconUrl = state.iconUrl,
                                        name = state.name.ifBlank { "A" },
                                        size = 56.dp,
                                        modifier = Modifier.clickable(enabled = !state.uploadingImage) {
                                            pickingForIcon = true
                                            imagePicker.launch("image/*")
                                        },
                                    )
                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text(if (state.uploadingImage) "正在上传..." else "点击图标上传应用 Icon", color = p.ink, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                                        Text(
                                            text = if (state.coverUrl.isNullOrBlank()) "+ 上传横幅封面图" else "封面图已就绪（点击替换）",
                                            color = p.gold,
                                            fontSize = 12.sp,
                                            modifier = Modifier.clickable(enabled = !state.uploadingImage) {
                                                pickingForIcon = false
                                                imagePicker.launch("image/*")
                                            },
                                        )
                                    }
                                }
                                OutlinedTextField(
                                    value = state.name,
                                    onValueChange = { v -> viewModel.update { it.copy(name = v) } },
                                    label = { Text("应用名称") },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                OutlinedTextField(
                                    value = state.tagline,
                                    onValueChange = { v -> viewModel.update { it.copy(tagline = v) } },
                                    label = { Text("一句话亮点介绍") },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                OutlinedTextField(
                                    value = state.description,
                                    onValueChange = { v -> viewModel.update { it.copy(description = v) } },
                                    label = { Text("详细说明") },
                                    minLines = 3,
                                    maxLines = 6,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                Text("应用分类", color = p.ink2, fontSize = 12.sp)
                                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    state.categories.forEach { cat ->
                                        AppFilterPill(cat.name, state.categoryId == cat.id) {
                                            viewModel.update { it.copy(categoryId = cat.id) }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    item {
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = p.surface,
                            border = BorderStroke(0.7.dp, p.lineStrong),
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text("分发渠道与开源属性", color = p.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    listOf("web_app" to "Web 应用", "external_download" to "安装包外链", "github" to "GitHub Release").forEach { (k, l) ->
                                        AppFilterPill(l, state.channelType == k) { viewModel.update { it.copy(channelType = k) } }
                                    }
                                }
                                OutlinedTextField(
                                    value = state.channelUrl,
                                    onValueChange = { v -> viewModel.update { it.copy(channelUrl = v) } },
                                    label = { Text("应用访问或下载链接 (https://...)") },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Text("开源项目", color = p.ink, fontSize = 14.sp)
                                    HeikaLiquidSwitch(
                                        checked = state.isOpenSource,
                                        onCheckedChange = { v -> viewModel.update { it.copy(isOpenSource = v) } },
                                    )
                                }
                                if (state.isOpenSource) {
                                    OutlinedTextField(
                                        value = state.license,
                                        onValueChange = { v -> viewModel.update { it.copy(license = v) } },
                                        label = { Text("开源协议（如 MIT / Apache-2.0）") },
                                        singleLine = true,
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                }
                                OutlinedTextField(
                                    value = state.featuresText,
                                    onValueChange = { v -> viewModel.update { it.copy(featuresText = v) } },
                                    label = { Text("核心特性（每行一条）") },
                                    minLines = 2,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                OutlinedTextField(
                                    value = state.privacySummary,
                                    onValueChange = { v -> viewModel.update { it.copy(privacySummary = v) } },
                                    label = { Text("隐私与数据说明") },
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Text("直接提交平台审核", color = p.ink, fontSize = 14.sp)
                                    HeikaLiquidSwitch(
                                        checked = state.submitForReview,
                                        onCheckedChange = { v -> viewModel.update { it.copy(submitForReview = v) } },
                                    )
                                }
                            }
                        }
                    }

                    item {
                        Surface(
                            modifier = Modifier.fillMaxWidth().clickable(enabled = !state.saving) { viewModel.submit(onSaved) },
                            shape = RoundedCornerShape(10.dp),
                            color = p.gold,
                        ) {
                            Box(modifier = Modifier.padding(vertical = 14.dp), contentAlignment = Alignment.Center) {
                                Text(
                                    text = when {
                                        state.saving -> "正在提交..."
                                        state.submitForReview -> "提交审核"
                                        else -> "保存草稿"
                                    },
                                    color = Color(0xFF0B0C0F),
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                }
            }
        }

        BackHeader(
            title = if (editAppId == null) "发布应用" else "编辑应用",
            onBack = onBack,
            hazeState = hazeState,
        )
    }
}
