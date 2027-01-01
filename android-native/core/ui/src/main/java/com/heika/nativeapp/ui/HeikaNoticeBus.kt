package com.heika.nativeapp.ui

import java.util.concurrent.atomic.AtomicLong
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.asSharedFlow

enum class HeikaNoticeKind { INFO, SELECTION, SUCCESS, ERROR, WARNING, SMART }

data class HeikaNotice(
    val id: Long,
    val message: String,
    val kind: HeikaNoticeKind,
    val smartKey: String? = null,
    val actionLabel: String? = null,
    val onAction: (() -> Unit)? = null,
    val onDismissForever: (() -> Unit)? = null,
)

/** Single in-app notice channel so transient results never fall back to Android Toasts. */
object HeikaNoticeBus {
    private val ids = AtomicLong()
    private val mutableEvents = MutableSharedFlow<HeikaNotice>(extraBufferCapacity = 8, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    val events = mutableEvents.asSharedFlow()

    fun show(message: String, kind: HeikaNoticeKind = HeikaNoticeKind.INFO) {
        if (message.isNotBlank()) mutableEvents.tryEmit(HeikaNotice(ids.incrementAndGet(), com.heika.nativeapp.data.HeikaLocale.t(message), kind))
    }

    /** A coalescing, low-priority confirmation for a user's current choice. */
    fun showSelection(message: String) = show(message, HeikaNoticeKind.SELECTION)

    /** Smart contextual prompt with special ambient aura and optional quick action. */
    fun showSmart(
        message: String,
        smartKey: String? = null,
        actionLabel: String? = null,
        onAction: (() -> Unit)? = null,
        onDismissForever: (() -> Unit)? = null,
    ) {
        if (message.isNotBlank()) {
            mutableEvents.tryEmit(
                HeikaNotice(
                    id = ids.incrementAndGet(),
                    message = com.heika.nativeapp.data.HeikaLocale.t(message),
                    kind = HeikaNoticeKind.SMART,
                    smartKey = smartKey,
                    actionLabel = actionLabel?.let { com.heika.nativeapp.data.HeikaLocale.t(it) },
                    onAction = onAction,
                    onDismissForever = onDismissForever,
                ),
            )
        }
    }
}
