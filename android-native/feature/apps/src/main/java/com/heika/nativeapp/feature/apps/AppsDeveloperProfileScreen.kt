package com.heika.nativeapp.feature.apps

import com.heika.nativeapp.data.HeikaLocale
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.DeveloperProfileData
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaProgressiveTopBackdrop
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import com.heika.nativeapp.ui.HeikaIcons
import dagger.hilt.android.lifecycle.HiltViewModel
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DeveloperProfileState(
    val loading: Boolean = true,
    val data: DeveloperProfileData? = null,
    val error: String? = null,
)

@HiltViewModel
class AppsDeveloperProfileViewModel @Inject constructor(
    private val repo: AppsRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(DeveloperProfileState())
    val state: StateFlow<DeveloperProfileState> = _state.asStateFlow()

    fun load(slug: String) {
        viewModelScope.launch(HeikaCoroutineGuard) {
            _state.update { it.copy(loading = true, error = null) }
            runCatching { repo.developerProfile(slug) }
                .onSuccess { d -> _state.update { it.copy(loading = false, data = d) } }
                .onFailure { e -> _state.update { it.copy(loading = false, error = e.message ?: HeikaLocale.t("加载失败")) } }
        }
    }
}

@Composable
fun AppsDeveloperProfileScreen(
    slug: String,
    onBack: () -> Unit,
    onOpenAppDetail: (String) -> Unit,
    viewModel: AppsDeveloperProfileViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val p = rememberAppsPalette()
    val hazeState = remember { HazeState() }
    val devListState = rememberLazyListState()
    val devScrolled = devListState.firstVisibleItemIndex > 0 || devListState.firstVisibleItemScrollOffset > 36

    LaunchedEffect(slug) { viewModel.load(slug) }

    Box(modifier = Modifier.fillMaxSize().background(p.bg).statusBarsPadding()) {
        Box(modifier = Modifier.fillMaxSize().hazeSource(hazeState)) {
            when {
                state.loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = p.gold, modifier = Modifier.size(28.dp))
                }
                state.error != null || state.data == null -> Box(Modifier.fillMaxSize().padding(top = 100.dp)) {
                    AppsEmptyBlock(state.error ?: HeikaLocale.t("开发者不存在"), HeikaLocale.t("请稍后重试"), HeikaLocale.t("重试")) { viewModel.load(slug) }
                }
                else -> {
                    val data = state.data!!
                    val dev = data.developer
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        state = devListState,
                        contentPadding = PaddingValues(top = 82.dp, bottom = 36.dp, start = 16.dp, end = 16.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        item {
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = p.surface,
                                border = BorderStroke(0.7.dp, p.lineStrong),
                            ) {
                                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        AppSquircleIcon(dev.avatarUrl, dev.name, size = 52.dp)
                                        Column {
                                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                                Text(dev.name, color = p.ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                                                if (dev.verified) Icon(HeikaIcons.Check, contentDescription = null, tint = p.gold, modifier = Modifier.size(15.dp))
                                            }
                                            if (dev.bio.isNotBlank()) Text(dev.bio, color = p.ink2, fontSize = 12.sp)
                                        }
                                    }
                                    dev.websiteUrl?.let { Text(it, color = p.gold, fontSize = 12.sp) }
                                }
                            }
                        }

                        item {
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = p.surface,
                                border = BorderStroke(0.7.dp, p.lineStrong),
                            ) {
                                Column {
                                    data.apps.forEachIndexed { idx, app ->
                                        if (idx > 0) HorizontalDivider(color = p.line, thickness = 0.5.dp)
                                        Row(
                                            modifier = Modifier.fillMaxWidth().clickable { onOpenAppDetail(app.slug) }.padding(14.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                                        ) {
                                            AppSquircleIcon(app.iconUrl, app.name, size = 44.dp)
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(app.name, color = p.ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                                Text(app.tagline, color = p.ink2, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            }
                                            Text("★ ${if (app.ratingCount > 0) String.format("%.1f", app.rating) else "5.0"}", color = p.gold, fontSize = 12.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        HeikaProgressiveTopBackdrop(
            hazeState = hazeState,
            visible = devScrolled,
            baseColor = p.bg,
            height = 128.dp,
            modifier = Modifier.align(Alignment.TopCenter),
        )

        BackHeader(
            title = state.data?.developer?.name ?: HeikaLocale.t("开发者主页"),
            onBack = onBack,
            hazeState = hazeState,
        )
    }
}
