package com.heika.nativeapp.ui

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * 图片「仅在本设备删除/隐藏」的本地记录。
 * 只保存在本机 SharedPreferences，不向服务端发送任何删除请求，对方与其他设备不受影响。
 */
object ImageLocalHideStore {
    private const val PREFS = "heika_local_hidden_images"
    private const val KEY = "hidden_urls"

    private val _hidden = MutableStateFlow<Set<String>>(emptySet())
    val hidden: StateFlow<Set<String>> = _hidden

    private var prefs: SharedPreferences? = null

    fun init(context: Context) {
        if (prefs != null) return
        val sp = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs = sp
        _hidden.value = sp.getStringSet(KEY, emptySet()).orEmpty().toSet()
    }

    fun isHidden(url: String): Boolean = url in _hidden.value

    fun hide(context: Context, url: String) {
        if (url.isBlank()) return
        init(context)
        val next = _hidden.value + url
        _hidden.value = next
        prefs?.edit()?.putStringSet(KEY, next)?.apply()
    }

    fun restore(context: Context, url: String) {
        init(context)
        val next = _hidden.value - url
        _hidden.value = next
        prefs?.edit()?.putStringSet(KEY, next)?.apply()
    }
}
