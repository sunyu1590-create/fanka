package com.heika.nativeapp.ui

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.DefaultAlpha
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.ImageLoader
import coil3.compose.AsyncImage
import coil3.compose.AsyncImagePainter
import coil3.request.CachePolicy
import coil3.request.ImageRequest
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Lightweight singleton connectivity observer that increments [reconnectEpoch] whenever the device
 * regains a validated network connection so failed images can silently self-heal.
 */
object HeikaNetworkReconnect {
    private val registered = AtomicBoolean(false)
    private val seenFirstAvailable = AtomicBoolean(false)
    private val lostSinceAvailable = AtomicBoolean(false)
    private val mutableEpoch = MutableStateFlow(0)
    val reconnectEpoch: StateFlow<Int> = mutableEpoch.asStateFlow()

    fun ensureRegistered(context: Context) {
        if (!registered.compareAndSet(false, true)) return
        val appContext = context.applicationContext
        runCatching {
            val cm = appContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return@runCatching
            val request = NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .build()
            cm.registerNetworkCallback(
                request,
                object : ConnectivityManager.NetworkCallback() {
                    override fun onAvailable(network: Network) {
                        if (!seenFirstAvailable.compareAndSet(false, true)) {
                            if (lostSinceAvailable.getAndSet(false)) {
                                mutableEpoch.value = mutableEpoch.value + 1
                            }
                        } else {
                            lostSinceAvailable.set(false)
                        }
                    }

                    override fun onLost(network: Network) {
                        lostSinceAvailable.set(true)
                    }

                    override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                        val validated = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
                        if (validated && lostSinceAvailable.getAndSet(false)) {
                            mutableEpoch.value = mutableEpoch.value + 1
                        }
                    }
                },
            )
        }.onFailure {
            registered.set(false)
        }
    }
}

/**
 * Resilient Coil image wrapper:
 * - Tracks sticky [hasLoadedOnce] + [lastSuccessPainter] per [contentKey], so a transient error
 *   (e.g. rotated signed URL or background refresh) NEVER clears an already-displayed image or
 *   overlays an error badge on top of it.
 * - Automatically retries once on transient failure.
 * - Silently retries again when connectivity returns ([HeikaNetworkReconnect.reconnectEpoch]).
 */
@Composable
fun HeikaSafeAsyncImage(
    model: Any?,
    contentKey: String,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    imageLoader: ImageLoader = LocalHeikaImageLoader.current,
    contentScale: ContentScale = ContentScale.Crop,
    alignment: Alignment = Alignment.Center,
    alpha: Float = DefaultAlpha,
    colorFilter: ColorFilter? = null,
    onSuccessSize: ((width: Float, height: Float) -> Unit)? = null,
    onStateChanged: ((AsyncImagePainter.State) -> Unit)? = null,
    loading: (@Composable BoxScope.() -> Unit)? = null,
    errorFallback: (@Composable BoxScope.(onRetry: () -> Unit) -> Unit)? = null,
) {
    val context = LocalContext.current
    remember(context) {
        HeikaNetworkReconnect.ensureRegistered(context)
        true
    }
    val reconnectEpoch by HeikaNetworkReconnect.reconnectEpoch.collectAsStateWithLifecycle()

    var hasLoadedOnce by remember(contentKey) { mutableStateOf(false) }
    var lastSuccessPainter by remember(contentKey) { mutableStateOf<Painter?>(null) }
    var failed by remember(contentKey) { mutableStateOf(false) }
    var isLoading by remember(contentKey) { mutableStateOf(model != null) }
    var autoRetryCount by remember(contentKey) { mutableIntStateOf(0) }
    var pendingAutoRetry by remember(contentKey) { mutableStateOf(false) }
    var retryTick by remember(contentKey) { mutableIntStateOf(0) }
    var lastSeenEpoch by remember(contentKey) { mutableIntStateOf(reconnectEpoch) }

    val triggerRetry: () -> Unit = {
        failed = false
        isLoading = model != null
        retryTick += 1
    }

    LaunchedEffect(pendingAutoRetry) {
        if (pendingAutoRetry) {
            delay(650L)
            pendingAutoRetry = false
            if (!hasLoadedOnce) {
                failed = false
                isLoading = model != null
                retryTick += 1
            }
        }
    }

    LaunchedEffect(reconnectEpoch) {
        if (reconnectEpoch > lastSeenEpoch) {
            lastSeenEpoch = reconnectEpoch
            if (failed && !hasLoadedOnce && model != null) {
                autoRetryCount = 0
                failed = false
                isLoading = true
                retryTick += 1
            }
        }
    }

    val effectiveModel = remember(model, retryTick) {
        if (model is ImageRequest && retryTick > 0) {
            model.newBuilder()
                .memoryCachePolicy(CachePolicy.ENABLED)
                .diskCachePolicy(CachePolicy.ENABLED)
                .build()
        } else {
            model
        }
    }

    Box(modifier = modifier) {
        val keptPainter = lastSuccessPainter
        if (hasLoadedOnce && keptPainter != null) {
            Image(
                painter = keptPainter,
                contentDescription = contentDescription,
                contentScale = contentScale,
                alignment = alignment,
                alpha = alpha,
                colorFilter = colorFilter,
                modifier = Modifier.fillMaxSize(),
            )
        }
        if (effectiveModel != null) {
            key(contentKey, retryTick) {
                AsyncImage(
                    model = effectiveModel,
                    contentDescription = contentDescription,
                    imageLoader = imageLoader,
                    contentScale = contentScale,
                    alignment = alignment,
                    alpha = alpha,
                    colorFilter = colorFilter,
                    modifier = Modifier.fillMaxSize(),
                    onState = { state ->
                        onStateChanged?.invoke(state)
                        when (state) {
                            is AsyncImagePainter.State.Loading -> {
                                if (!hasLoadedOnce) isLoading = true
                            }
                            is AsyncImagePainter.State.Success -> {
                                hasLoadedOnce = true
                                lastSuccessPainter = state.painter
                                failed = false
                                isLoading = false
                                pendingAutoRetry = false
                                val size = state.painter.intrinsicSize
                                if (size.width.isFinite() && size.height.isFinite() && size.width > 0f && size.height > 0f) {
                                    onSuccessSize?.invoke(size.width, size.height)
                                }
                            }
                            is AsyncImagePainter.State.Error -> {
                                isLoading = false
                                if (!hasLoadedOnce) {
                                    if (autoRetryCount < 1 && !pendingAutoRetry) {
                                        autoRetryCount += 1
                                        pendingAutoRetry = true
                                    } else if (!pendingAutoRetry) {
                                        failed = true
                                    }
                                }
                            }
                            is AsyncImagePainter.State.Empty -> {
                                if (!hasLoadedOnce) isLoading = false
                            }
                        }
                    },
                )
            }
        }
        if (isLoading && !hasLoadedOnce && !failed && loading != null) {
            loading()
        }
        if (failed && !hasLoadedOnce && errorFallback != null) {
            errorFallback(triggerRetry)
        }
    }
}
