// 本文件由 scripts/gen-tokens.mjs 自动生成，请勿手改；改 design/tokens.json 后重跑脚本
package com.heika.nativeapp.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp


object HeikaTokens {
  object Dark {
    val Bg = Color(0xFF0B0C0F)
    val Surface = Color(0xFF14161B)
    val Ink = Color(0xFFF2F3F5)
    val Ink2 = Color(0xFFA8ADB8)
    val Ink3 = Color(0xFF6B7280)
    val Gold = Color(0xFFC5A665)
    val GoldDeep = Color(0xFF8A6D2F)
    val GoldBright = Color(0xFFCDB077)
    val Jade = Color(0xFF3FBFA0)
    val Danger = Color(0xFFE5484D)
    val Success = Color(0xFF1F9D6B)
    val GoldBg = Color(0xFFFBF4E2)
    val JadeBg = Color(0xFFEAF6F1)
  }

  object Light {
    val Bg = Color(0xFFF7F8FA)
    val Surface = Color(0xFFFFFFFF)
    val Ink = Color(0xFF1A1D23)
    val Ink2 = Color(0xFF4B5563)
    val Ink3 = Color(0xFF9CA3AF)
    val Gold = Color(0xFFC5A665)
    val GoldDeep = Color(0xFF8A6D2F)
    val GoldBright = Color(0xFFCDB077)
    val Jade = Color(0xFF3FBFA0)
    val Danger = Color(0xFFE5484D)
    val Success = Color(0xFF1F9D6B)
    val GoldBg = Color(0xFFFBF4E2)
    val JadeBg = Color(0xFFEAF6F1)
  }

  object Type {
    val Size11 = 11.sp
    val Size12 = 12.sp
    val Size13 = 13.sp
    val Size15 = 15.sp
    val Size17 = 17.sp
    val Size21 = 21.sp
    val Size28 = 28.sp
    val Size36 = 36.sp
    val Weight400 = androidx.compose.ui.text.font.FontWeight.W400
    val Weight500 = androidx.compose.ui.text.font.FontWeight.W500
    val Weight600 = androidx.compose.ui.text.font.FontWeight.W600
    val LineHeightBody = 1.75f
    val LineHeightHeading = 1.35f
  }

  object Space {
    val S4 = 4.dp
    val S8 = 8.dp
    val S12 = 12.dp
    val S16 = 16.dp
    val S24 = 24.dp
    val S32 = 32.dp
    val S48 = 48.dp
  }

  object Radius {
    val R4 = 4.dp
    val R8 = 8.dp
    val R12 = 12.dp
    val R16 = 16.dp
    val R999 = 999.dp
    val Flip = 15.dp
  }

  object Motion {
    const val FastMs = 120
    const val BaseMs = 200
    const val Easing = "cubic-bezier(0.2,0,0,1)"
  }

  object GlassDark {
    val LiteBg = Color(0xB81C1D21)
    val LiteBlur = 12.dp
    val LiteBorder = Color(0x1ADCE0E6)
    val StandardBg = Color(0xDB242528)
    val StandardBlur = 18.dp
    val StandardBorder = Color(0x24DCE0E6)
    val StrongBg = Color(0xED2C2D31)
    val StrongBlur = 26.dp
    val StrongBorder = Color(0x2EDCE0E6)
    val SolidBg = Color(0xFF2C2D31)
    val SolidBlur = 0.dp
    val SolidBorder = Color(0x24DCE0E6)
  }

  object GlassLight {
    val LiteBg = Color(0xB3FFFFFF)
    val LiteBlur = 12.dp
    val LiteBorder = Color(0x1A464237)
    val StandardBg = Color(0xDBFAF9F6)
    val StandardBlur = 18.dp
    val StandardBorder = Color(0x24464237)
    val StrongBg = Color(0xF0FAF9F6)
    val StrongBlur = 26.dp
    val StrongBorder = Color(0x2E464237)
    val SolidBg = Color(0xFFFFFFFF)
    val SolidBlur = 0.dp
    val SolidBorder = Color(0x24464237)
  }

  object Z {
    const val Base = 1
    const val Raised = 10
    const val Sticky = 40
    const val Overlay = 100
    const val Dropdown = 120
    const val Drawer = 200
    const val Dialog = 300
    const val Toast = 400
    const val Max = 500
  }
}
