package com.heika.nativeapp.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.staticCompositionLocalOf
import com.heika.nativeapp.data.HeikaLocale

val LocalHeikaLang = staticCompositionLocalOf { HeikaLocale.MODE_ZH }

/**
 * Reactive Compose bridge over [HeikaLocale].
 * Switching language in Settings updates [lang] & [revision] in-place with zero Activity restart.
 */
object HeikaI18n {
    private val _lang = mutableStateOf(HeikaLocale.resolvedLang)
    private val _revision = mutableIntStateOf(0)

    val lang: String get() = _lang.value
    val revision: Int get() = _revision.intValue

    init {
        HeikaLocale.reactiveLangReader = { _lang.value }
        HeikaLocale.addListener { nextLang ->
            _lang.value = nextLang
            _revision.intValue += 1
        }
    }

    fun sync(mode: String) {
        HeikaLocale.setMode(mode, notify = true)
        if (_lang.value != HeikaLocale.resolvedLang) {
            _lang.value = HeikaLocale.resolvedLang
            _revision.intValue += 1
        }
    }
}

@Composable
fun tr(zh: String): String {
    // Subscribing to LocalHeikaLang ensures immediate recomposition on language toggle.
    val lang = LocalHeikaLang.current
    return if (lang == HeikaLocale.MODE_EN) HeikaLocale.t(zh) else zh
}

@Composable
fun tr(zh: String, en: String): String =
    if (LocalHeikaLang.current == HeikaLocale.MODE_EN) en else zh

@Composable
fun isEnglishUi(): Boolean = LocalHeikaLang.current == HeikaLocale.MODE_EN
