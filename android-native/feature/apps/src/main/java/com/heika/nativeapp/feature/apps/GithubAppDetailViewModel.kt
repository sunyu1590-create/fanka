package com.heika.nativeapp.feature.apps

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.heika.nativeapp.data.AppsRepository
import com.heika.nativeapp.data.GithubHydratedRepo
import com.heika.nativeapp.data.HeikaLocale
import com.heika.nativeapp.ui.HeikaCoroutineGuard
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class GithubAppDetailState(
    val loading: Boolean = true,
    val retryingAi: Boolean = false,
    val repo: GithubHydratedRepo? = null,
    val error: String? = null,
)

@HiltViewModel
class GithubAppDetailViewModel @Inject constructor(
    private val repoApi: AppsRepository,
) : ViewModel() {
    companion object {
        private const val CACHE_TTL_MS = 30 * 60_000L
        private val memoryCache = LinkedHashMap<String, Pair<Long, GithubHydratedRepo>>()
    }

    private val _state = MutableStateFlow(GithubAppDetailState())
    val state: StateFlow<GithubAppDetailState> = _state.asStateFlow()
    private var loadJob: Job? = null

    fun load(owner: String, repoName: String, forceRefresh: Boolean = false) {
        val cleanOwner = owner.trim()
        val cleanRepo = repoName.trim()
        val key = "$cleanOwner/$cleanRepo".lowercase()
        loadJob?.cancel()

        if (!forceRefresh) {
            val cached = synchronized(memoryCache) { memoryCache[key] }
            if (cached != null && System.currentTimeMillis() - cached.first < CACHE_TTL_MS) {
                _state.update {
                    it.copy(loading = false, retryingAi = false, repo = cached.second, error = null)
                }
                return
            }
        }

        val hasExisting = _state.value.repo != null
        _state.update {
            it.copy(
                loading = !(forceRefresh && hasExisting),
                retryingAi = forceRefresh && hasExisting,
                error = null,
            )
        }

        loadJob = viewModelScope.launch(HeikaCoroutineGuard) {
            runCatching { repoApi.hydrateGithubRepo(cleanOwner, cleanRepo, forceRefresh) }
                .onSuccess { hydrated ->
                    synchronized(memoryCache) {
                        memoryCache[key] = System.currentTimeMillis() to hydrated
                        if (memoryCache.size > 40) {
                            val firstKey = memoryCache.keys.firstOrNull()
                            if (firstKey != null) memoryCache.remove(firstKey)
                        }
                    }
                    _state.update {
                        it.copy(loading = false, retryingAi = false, repo = hydrated, error = null)
                    }
                }
                .onFailure { err ->
                    _state.update {
                        it.copy(
                            loading = false,
                            retryingAi = false,
                            error = err.message ?: HeikaLocale.t("暂时无法解析该 GitHub 仓库"),
                        )
                    }
                }
        }
    }
}
