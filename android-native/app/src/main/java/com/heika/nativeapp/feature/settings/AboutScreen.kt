package com.heika.nativeapp.feature.settings

import androidx.compose.foundation.layout.statusBarsPadding
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.os.Build
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.heika.nativeapp.BuildConfig
import com.heika.nativeapp.R
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.heika.nativeapp.ui.AppUpdateViewModel
import com.heika.nativeapp.ui.BackHeader
import com.heika.nativeapp.ui.HeikaAlertDialog
import com.heika.nativeapp.ui.HeikaGlassDialog
import com.heika.nativeapp.ui.HeikaIcons
import com.heika.nativeapp.ui.HeikaRadii

private data class NativeRelease(val build: Long, val date: String, val notes: List<String>)
private val nativeReleases = listOf(
    NativeRelease(166, "2026.12.17", listOf("注册统一走网页版完成，注册成功自动同步登录态回 APP；登录仍为原生页面", "拼图人机验证换用黑卡品牌素材背景")),
    NativeRelease(161, "2026.12.17", listOf("所有页面统一延伸到状态栏、转场不再跳动；详情页头图下移并随滚动渐移、顶部同图模糊补偿；顶栏玻璃去实底；系统通知并入消息未读与铃铛红点")),
    NativeRelease(160, "2026.12.17", listOf("个人主页/详情页头图延伸到状态栏后方并保留顶栏原位；发现页筛选区去掉自带底色；发布页浅色模式层次与底栏优化")),
    NativeRelease(159, "2026.12.17", listOf("统一加载提示为纯文字+纯色细进度条；修复查看器底部液态玻璃消失；浅色模式描边与底色层次升级；发现页筛选控件统一；切换过渡缩放更克制")),
    NativeRelease(158, "2026.12.17", listOf("修复私聊图片/文件被误判为已过期；图片查看器改为后台加载并显示真实加载进度；发现页筛选条随内容滚动、回到顶部才显示")),
    NativeRelease(157, "2026.12.17", listOf(
        "私聊支持发送图片、PDF、Word，识别文件类型并适配图标；按等级限制单文件 20 / 30 / 50 MB。",
        "私聊图片与文件按等级保留 7 / 16 / 30 天，到期自动清理服务端文件并显示过期占位；作品永久保留。",
        "设置 → 存储与缓存新增私聊内容本地自动保留（默认 1 GB，可调）；图片预览加入真实进度条，液态玻璃设为 Beta 2.3 Vision。",
    )),
    NativeRelease(156, "2026.12.17", listOf(
        "发现页 / AI 页顶部筛选、搜索与排序固定占位，仅内容随滑动滚动。",
        "页面底部透明化，移除底部黑色遮罩；图片查看器默认仅显示液态玻璃「更多」按钮，点击展开液态玻璃操作面板。",
        "图片编辑器面板视觉升级。",
    )),
    NativeRelease(155, "2026.12.17", listOf(
        "应用中心评价升级：三维评分与重做后的评分区，支持我的评价编辑与删除。",
        "应用中心首页 / 发现页顶栏与分类筛选固定，仅下方内容随滑动滚动。",
        "全应用图片查看器：缩放、多图、下载、转发、本地删除与全套编辑（裁剪、旋转、翻转、滤镜、调节、标注）。",
        "Markdown 正文与私聊图片接入统一查看器；移除发布页长条玻璃顶栏，保留搜索页玻璃搜索条；详情页滚动减少重组。",
    )),
    NativeRelease(154, "2026.12.16", listOf(
        "搜索首页对齐网页端：黑卡热搜、热门作品、热门合集、热门话题与 AI 资源，保留最近搜索胶囊。",
        "发现页新增最近翻开的卡继续阅读；排序条常驻，补信息流标题、篇数与刷新；关注流未登录提示。",
        "搜索结果综合页改图文列表行，补齐摘要与元信息；发现页布局可选信息流 / 卡片单排。",
    )),
    NativeRelease(153, "2026.12.16", listOf(
        "设置搜索覆盖全部设置项并直达高亮，搜索框补齐玻璃/非玻璃圆角。",
        "全局顶栏居中标题与右侧操作统一液态玻璃胶囊，含发布页预览与完成。",
        "内嵌网页登录态并入进度页并消除二次重载；个人中心首屏分阶段渲染。",
    )),
    NativeRelease(152, "2026.12.16", listOf(
        "智能通知胶囊配色收敛，仅保留描边晕染；修复附件额度查询与上传失败。",
        "全局返回+标题顶栏标题居中，发布页预览/附件补齐玻璃底栏；应用中心顶栏去黑条并玻璃化。",
        "应用中心底栏支持拖动跟手；新增骨架屏、下拉刷新、全局搜索、设置搜索与发布页撤销/重做。",
    )),
    NativeRelease(151, "2026.12.16", listOf(
        "通知中心全新卡片流：分类胶囊、时间分组、官方公告专属弹层与系统通知细条提示。",
        "修复官方公告看不见与按钮点不动：广播公告自动补投新用户，站内链接直接跳转原生反馈/设置页。",
        "修复通知未读状态解析；我的作品底部留白与评分角标裁切优化。",
    )),
    NativeRelease(150, "2026.12.16", listOf(
        "应用中心已获取页移除最近打开；详情顶栏去掉重复获取按钮，仅保留图标与名称。",
        "私聊修复图片消息：服务端补图片类型与签名地址，APP 新增图片气泡与全屏预览，相册/拍照统一压缩；顶栏昵称改为液态玻璃胶囊。",
        "发布页深度重构：无边框编辑与图片管理，补齐互动投票、关联应用、话题搜索、整篇预览与 Markdown 优化独立面板。",
    )),
    NativeRelease(149, "2026.12.16", listOf(
        "应用中心底栏改为纯图标与 Q 弹液态玻璃滑动指示器，随液态玻璃设置联动；黑卡品牌标识改为液态玻璃胶囊，主站与应用中心一键互跳。",
        "应用详情收藏移至顶栏返回键旁、底部收藏仅图标；统一弹性按压反馈与触感并收紧顶部间距；最近浏览与待装移入已获取页。",
        "私聊输入栏改为悬浮分离液态玻璃三块结构；顶部安全提醒完整展示两行不再截断，统一顶栏与横幅层级。",
    )),
    NativeRelease(148, "2026.12.16", listOf(
        "统一液态玻璃风格：应用中心底栏恢复悬浮玻璃胶囊，详情页顶栏与底栏恢复毛玻璃悬浮并接入液态玻璃设置，获取/收藏按钮胶囊化。",
        "首页本周精选升级为编辑精选、专题合集、本周榜单多模板大卡片；应用详情缺失时提供占位页。",
        "聊天页会话安全提醒固定悬浮在顶部并接入统一玻璃组件，文字不再截断；聊天顶栏去除头像仅居中显示昵称。",
    )),
    NativeRelease(147, "2026.12.16", listOf(
        "应用中心全站重构：纯黑去描边视觉、贴底通栏四 Tab、首页横滑精选/图标宫格/无框排行、发现页两行头部与列表宫格切换、详情页六段式结构。",
        "聊天页输入栏改为单层贴底 40px 紧凑排布，发送键输入后变为香槟金；顶部安全提醒改为单行暗琥珀折叠条并全中文展示风险类型。",
    )),
    NativeRelease(146, "2026.12.16", listOf(
        "安全中心五项安全提醒开关生效：站外联系方式提醒、隐私信息提醒、骚扰内容过滤按类别过滤弹窗与消息提示；站外链接保护可跳过普通外链提示页；加强隐私保护升级轻提醒并隐藏分享摘要。",
    )),
    NativeRelease(145, "2026.12.16", listOf(
        "安全提醒词库扩充：推特、Telegram、WhatsApp、Instagram 等境外平台，以及索要身份证/银行卡、刷单兼职、站外交易等表述均可识别并分级。",
        "私聊任意风险等级触发即弹窗，按轻提醒/中风险/高风险分层展示；对方发来中高风险消息同样立即弹窗。",
    )),
    NativeRelease(144, "2026.12.16", listOf(
        "合集页支持紧凑与卡片两种列表样式，新建合集改为弹层；合列表接入液态玻璃操作入口。",
        "私聊设置页重做：聊天外观独立分组并接入液态玻璃，主题、气泡、字号与背景改为当前值行 + 二级选择面板。",
        "编辑资料页新增液态玻璃警示卡与显眼的主按钮，明确提示头像与完整资料需在网页端编辑。",
        "安全中心重做：补齐四档私聊范围、陌生人请求、五项安全提醒、手机号绑定与恢复码，全部开关使用液态玻璃。",
        "修复求助帖 0 条有效回复误显示「求助已成功」的问题。",
        "修复应用图片上传始终提示未返回图片地址，选图超过 4MB 时自动压缩后上传。",
        "会员中心改为打开网页端并自动同步登录状态；应用中心保持原生并统一整体配色。",
    )),
    NativeRelease(143, "2026.12.16", listOf(
        "海报读取封面最多等待 8 秒，等待期间进度持续推进；封面缺省时紧凑模板改用品牌占位，版式保持完整。",
    )),
    NativeRelease(142, "2026.12.16", listOf(
        "底部导航与详情操作栏恢复上一版尺寸与布局，详情页重新提供分享按钮。",
        "分享面板恢复「标题 + 作者 + 来源」预览结构，并新增三套海报模板、二维码与高清海报导出。",
        "海报导出全程显示进度与百分比，生成后可直接调起系统分享保存图片。",
        "发现页卡片只保留标题，不再展示正文摘要。",
    )),
    NativeRelease(141, "2026.12.16", listOf(
        "登录与注册页改为整页扁平样式，去掉英文与浮层卡片；登录仅保留账号与密码（或邮箱验证码），昵称与入驻邀请码只在注册页底部出现。",
        "分享面板接入液态玻璃底板并精简为「预览卡 + 渠道」，复制文案只保留标题、摘要与链接。",
        "私聊链接改为微信式整卡：整条消息即一张可点击卡片，Markdown 链接显示为文字，不再露出裸链接或叠加预览。",
        "详情页底部操作栏压缩为评论、点赞、收藏（分享收进右上角菜单）；底部导航整体减薄，留出更多阅读空间。",
    )),
    NativeRelease(140, "2026.12.16", listOf(
        "接入邮箱验证码：注册需绑定手机号并用 6 位邮箱验证码确认；登录支持手机号或邮箱 + 密码，也支持邮箱验证码登录（新邮箱验证后自动建号）。",
        "邮箱验证码登录自动建号后立即展示账号恢复码；原有恢复码仍可用于找回密码。",
        "找回密码新增「邮箱验证码重置」流程，发信改由阿里云邮件推送投递，不再依赖失效的默认邮件配置。",
    )),
    NativeRelease(139, "2026.12.12", listOf(
        "新增求助帖发布选项：2 条以上来自不同用户、超过 6 个字的有效评论即求助成功，成功后 24 小时自动删除，否则 72 小时自动删除；详情页展示求助状态、有效回复数与到期时间。",
        "AI 质量审核升级：作品被质量驳回时详情页展示不少于 80 字的驳回意见、具体问题与修改范文，支持直接提交人工申诉或修改后重提（重提仅做安全审核）。",
        "举报、申诉与通知体验优化：举报提交由服务端统一落库并返回回执，新增求助、驳回与申诉结果等站内通知类型；长文本卡片保持实底，操作按钮延续液态玻璃规范。",
    )),
    NativeRelease(138, "2026.12.14", listOf(
        "重做私聊长按消息弹窗为同窗口液态玻璃快捷表情胶囊与分组操作菜单；修复发送私信后自动回滚到最新消息。",
        "全面升级私聊文本链接识别与排版（支持带文案标题的站内外链接点击直达），采用纸飞机样式内嵌链接预览卡片与气泡底部圆润表情回应；合集、应用与发现页分享统一呼出站内私聊分享面板。",
        "智能提醒采用方案 B 局部彩色星标微光与强调竖条；精简发布页底栏移除重复工具条；文章详情页底部同主题/作者/AI 资源推荐升级为精致圆角卡片，并与网页端同步落地。",
    )),
    NativeRelease(137, "2026.12.14", listOf(
        "修复液态玻璃图标按压弹出透明白色方块的裁切异常，改用轮廓矢量高亮实现顺滑圆角 Q 弹。",
        "发布页升级悬浮液态玻璃底栏与键盘跟随 Markdown 快捷玻璃工具条；阅读详情页「离线可用」并入元信息行，AI 摘要默认折叠并支持一键复制要点。",
        "重构合集详情页为沉浸模糊封面 Hero + 底部悬浮液态玻璃操作栏（支持整本离线缓存）；修复合集频道「为你推荐」缺封面问题并新增阅读进度角标。",
    )),
    NativeRelease(136, "2026.12.14", listOf(
        "优化应用中心底栏切换流畅度（根层级共享 HazeState 与状态保留，零卡顿滑行）与全站边缘到边缘沉浸内容延伸。",
        "修复关闭液态玻璃后顶部与底栏多余长条遮罩，保留干净单层磨砂模糊；补回「稍后安装」列表快捷安装按钮，强化剪贴板链接在窗口聚焦后的自动识别并下移通知胶囊避免遮挡顶栏。",
        "合集详情页、通知中心与合集频道全面接入液态玻璃顶栏按钮、同窗口三点浮层菜单、液态开关与弹性按压反馈。",
    )),
    NativeRelease(135, "2026.12.14", listOf(
        "新增「极速性能模式」（默认开启）：关闭高开销液态玻璃折射与装饰动效，保留干净的单层轻量模糊与清晰轮廓；同步补齐深色与浅色模式下的应用中心对比度与弹窗可读性。",
        "全新升级全站智能通知胶囊（特殊极光色彩氛围光晕与快捷操作按钮），落地 10 项全站智能提示：低性能设备自动降级、省电/低电量联动、列表掉帧提示、移动网络省流与断网恢复刷新、自定义背景反差校准、未提交草稿续写、长文阅读进度与深夜护眼、应用本机架构推荐、剪贴板链接/兑换码直达、图片缓存清理建议。",
    )),
    NativeRelease(134, "2026.12.14", listOf(
        "重做 HEIKA APPS 原生应用中心（100% Jetpack Compose 实现，彻底移除网页套壳），UI 1:1 对齐网页端 4-Tab 体系（首页 / 发现 / 已获取 / 开发者）并注入 3 级液态玻璃与 Q 弹流体底栏交互。",
        "补齐应用详情页、应用发布/编辑页、开发者公开主页、我的已获取与生态激励报告、开发者工作台（7天/30天趋势图、版本与包体上传、所有权转让与团队管理）。",
        "打通全站应用中心链路：私信支持直接分享应用卡片与渲染应用转让卡片（app_transfer）、识别 /apps/ 内链跳转、全局搜索集成应用中心 Tab、通知与站内链接原生直达。",
    )),
    NativeRelease(133, "2026.12.14", listOf(
        "放宽发现页分类栏右侧搜索与筛选圆钮间距，新增筛选生效状态圆点提示与一键「重置筛选」，并在分类/筛选栏底部加入 0.5dp 细分割线。",
        "AI 专区与合集频道各内容板块之间、最近更新列表行之间补充 0.5dp 细横线分割，同步优化「继续阅读」进度条清晰度。",
        "消息列表移除底部多余「寻找同好开启对话」引导卡片，放宽顶部操作按钮间距，并在分段栏下方与会话行之间强化 0.5dp 细横线层次。",
    )),
    NativeRelease(132, "2026.12.14", listOf(
        "修复液态玻璃透镜图层（kyantLiquidLensLayer）在组件缩放或列表滚动尺寸小于 3px 时 coerceIn 上限小于下限导致的 IllegalArgumentException 闪退问题。",
    )),
    NativeRelease(131, "2026.12.14", listOf(
        "彻底重做「装扮中心 / 创作工坊」UI：全面适配深浅双色主题、统一圆角分组卡片、重做 2×8 规整色板网格与弹窗 Hex 调色，精简顶部与预览区。",
        "消除液态玻璃与背景模糊的双重叠加发脏问题：开启液态玻璃时底层自定义背景自动保持清晰通透，APP 与网页端模糊效果各自独立生效。",
        "修复开启液态玻璃时顶部悬浮通知胶囊不可见的问题，补齐顶层 zIndex 并稳定离屏渲染层级。",
    )),
    NativeRelease(130, "2026.12.14", listOf(
        "修复探索页长时滚动多图加载时因卡片内嵌重复 hazeSource 与未降采样大图导致的显存/内存溢出卡退问题。",
        "发现页瀑布流、翻卡页、个人页、轮播横幅、详情与榜单等全站多图页面统一接入分场景尺寸降采样、LRU 比例缓存、系统内存自动回收与轻量流光加载占位动画。",
    )),
    NativeRelease(129, "2026.12.14", listOf(
        "开启液态玻璃时彻底移除顶栏与底栏长条遮罩，主页、发现、个人、私聊与阅读详情内容全屏通顶延伸至悬浮玻璃胶囊下方，实现真实可辨的实时折射。",
        "「液态玻璃效果」设置页顶部新增总开关，低性能设备可一键关闭并自动恢复常规实底遮罩，兼顾流畅与省电。",
    )),
    NativeRelease(128, "2026.12.14", listOf(
        "设置「个性化」恢复统一横向列表排版；修复浅色模式评分与角标黑底黑字、浅色玻璃圆钮内部多边形硬件阴影问题。",
        "「黑卡 HEIKA」品牌标题接入液态玻璃胶囊防撞色；主页、发现、个人、私聊与详情顶栏按钮保持通透液态玻璃，深色模式底部与顶栏新增圆角矩形半透明衬底。",
        "紧凑通知小胶囊改回顶部向下滑出；发现页分类胶囊、消息与全局搜索框、翻卡确认按钮同步升级液态玻璃，设置页新增「恢复默认」与深浅预览切换。",
    )),
    NativeRelease(127, "2026.12.14", listOf(
        "按压反馈重做为苹果式整体膨大回弹，移除水波纹散开效果，并同步更新设置页按压膨大预设与强度滑块。",
        "发现页顶栏与消息页分段切换升级为可跟手拖动、连续滑行的液态玻璃水滴滑块。",
        "通知胶囊重做为紧凑灵动小药丸并移至底栏正下方；设置「个性化」重排为双主卡 + 三入口 Bento 布局，整合 5 场景背景装扮中心。",
    )),
    NativeRelease(126, "2026.12.14", listOf(
        "底栏选中水滴去掉垂直渐变并改用高对比黑色选中态；全站按钮接入水滴按压扩散反馈，液态玻璃设置页新增 4 套按压扩散预设与调节滑块，同时收敛默认边缘色散。",
        "移除全站顶栏多余选色盘按钮；主页原有按钮（APPS/搜索/通知/图鉴）、发现页分段器、消息列表、私聊顶栏与输入栏及通用返回按钮全面接入统一液态玻璃。",
        "阅读详情页、个人主页与私聊顶栏支持随内容上滑自动退化为普通干净状态，私聊界面整体降噪重构。",
    )),
    NativeRelease(125, "2026.12.13", listOf(
        "底栏默认配色升级为 Apple 原生冷银/冰川蓝液态玻璃，恢复明显凸透镜折射、中心微放大与边缘 RGB 色散（零噪点）。",
        "重构「液态玻璃效果」设置页：顶部可拖拽高对比测试舞台 + 4 套快捷预设 + 6 组实时参数滑块。",
        "修复个人页 GET /api/v1/me HTTP 400 报错；全站主要页面（主页/发现/消息/个人/阅读/私聊）顶栏新增快捷背景装扮圆钮；会员中心与翻卡页接入液态玻璃。",
    )),
    NativeRelease(124, "2026.12.13", listOf(
        "彻底清除 Haze 颗粒噪点，上线墨晶液态/冰晶液态双模式光学配方与 4 套液态玻璃风格预设（清透液态/冰晶高透/深邃高可读/轻量关闭）。",
        "主底栏与右侧加号按钮严格等高对齐（56dp），修复私信输入栏 44dp 等高与图标比例，全站新增液态玻璃开关与弹性按压反馈。",
        "详情页顶栏、私信页顶栏升级为独立圆形液态玻璃按钮；官方默认背景回归深色纯黑/浅色纯白，新增极光氛围预设与 5 场景背景配置。",
    )),
    NativeRelease(123, "2026.12.13", listOf(
        "建立 3 级液态玻璃分层规范：主底栏、阅读底部评论栏与私信悬浮输入栏采用先模糊后窄带微折射与定向菲涅尔高光；阅读右上角三点菜单改为同窗口强模糊浮层；发现页与首页角标改回轻盈深炭实底胶囊。",
        "重做主底栏为悬浮液态水滴指示器，支持同心圆角、横向拖动切换与 Q 弹果冻物理回弹，右侧加号按钮锁定高对比底色。",
        "私信页改为消息列表通底与三件式悬浮输入栏，消除色块断层与双层边框。",
    )),
    NativeRelease(122, "2026.12.13", listOf(
        "主底部导航栏与发布按钮、文章详情底部操作栏、前台通知浮条、首页与发现页角标、聊天悬浮输入栏与操作菜单升级为液态玻璃材质（Android 13+ 支持曲面透镜折射与光谱色散，低版本与低配模式自动回退磨砂）。",
        "切换应用中心过渡卡片移除 H 图标，仅保留文字、进度条与液态玻璃高光边。",
    )),
    NativeRelease(121, "2026.12.12", listOf(
        "阅读与聊天背景支持自定义：纯色或图片、裁切缩放、高斯模糊、暗度与自动对比色，网页端与原生端效果保持一致。",
        "顶栏、消息页与聊天设置重构：去掉重边框与多余分隔，聊天设置改为分组卡片与双气泡实时预览。",
        "全站环境光背景、滚动感知的个人页头部与应用中心磨砂转场，动效更安静克制。",
        "修复每日翻卡 openedIds 丢失导致客户端提示“服务端未返回已翻记录”的问题。",
    )),
    NativeRelease(120, "2026.12.12", listOf(
        "阅读页重构：顶栏与收藏卡统一、相关推荐去重，新增纯色与图片自定义阅读背景，支持裁切缩放、高斯模糊、暗度与自动对比色。",
        "修复首页翻卡加载死锁并补齐超时保护；首页、消息与个人页支持下拉刷新，消息页新增快捷操作面板与侧滑手势。",
        "资料编辑支持封面手势裁切，个人页新增 HEIKA APPS 入口；网络诊断升级为独立页面，支持自动复测、趋势、根因建议与脱敏反馈导出。",
        "新增原生平台切换转场、WebView 深浅色实时同步与定时主题；应用中心支持统一搜索与 8 位 ID 直达。",
    )),
    NativeRelease(119, "2026.12.12", listOf(
        "APP 端 WebView 增加返回防卡死守卫：重定向死循环与入口页返回不再卡住容器，设置页可直接关闭原生页面。",
        "应用中心上线合集、更新订阅、同类对比与统一搜索；开发者工作台支持数据趋势、版本洞察与审核修订。",
        "服务端缓存与低配性能守护同步生效，社区页面交互保持不变。",
    )),
    NativeRelease(118, "2026.12.11", listOf(
        "发版维护页与实时构建进度上线，更新期间可查看真实构建阶段。",
        "应用中心视觉重构、全站动效分级与发布创作台升级。",
    )),
    NativeRelease(117, "2026.12.08", listOf(
        "应用中心全新界面：首页、发现、获取与开发者页面按 Apple 风格重构，卡片与圆角体系统一。",
        "详情页改为封面与信息双栏，桌面顶部导航与移动底部导航同步上线。",
        "本次为网页界面更新，端内打开即生效；安装包同步更新版本号便于校验。",
    )),
    NativeRelease(116, "2026.12.08", listOf(
        "HEIKA APPS 平台上线：首页入口、应用详情、开发者主页与获取记录全部接入。",
        "WebView 增加同源白名单与 /apps 深链，外链统一交由系统浏览器打开。",
    )),
    NativeRelease(115, "2026.12.07", listOf(
        "发布失败或响应超时时显示独立结果页；可查询本人提交状态，同一提交编号安全重试，并在重启后恢复未确认结果。",
        "公告增加官方、网络、活动、维护与重要提醒分类，按类型显示一致的标签与主题色。",
    )),
    NativeRelease(114, "2026.12.07", listOf(
        "翻卡刷新与服务端提交串行，网络结果不明确时先核对已翻记录并恢复授权内容，不会重复扣减次数。",
        "发布状态页改为内容检查、资源处理、作品提交三阶段分段进度；百分比只显示真实媒体传输数据。",
        "卡片瀑布流修正图片和文字尺寸变化时的滚动锚点补偿，减少首次滑入新内容的回弹。",
    )),
    NativeRelease(113, "2026.12.07", listOf(
        "新增网络质量提示：仅在应用层响应明显异常时提示，可在设置中关闭，按冷却周期避免打扰。",
        "全屏发布页与发布任务流程优化，移除旧的悬浮发布窗口，减少重复入口。",
        "统一深色模式、设置页与管理后台的间距、圆角和按钮样式。",
        "提升弱网下首屏与列表加载稳定性。",
    )),
    NativeRelease(111, "2026.12.06", listOf(
        "发布流程统一进入全屏前台状态页，发布期间不再提供后台发布入口。",
        "全局单选、多选选择器统一：桌面居中弹层、手机底部弹出，修复选项竖排与裁切。",
        "管理后台新增用户管理工作台，支持按天数、指定日期或永久授权会员。",
        "新增统一额度与权益中心，超级管理员在个人中心、编辑器与会员中心显示无限额度。",
    )),
    NativeRelease(110, "2026.12.04", listOf(
        "统一管理后台各二级页面的所属导航，修复通信、安全、监控和网络页面高亮到错误分类的问题。",
        "私信资源选择器改为紧凑分类标签和独立滚动列表，跨分类保留多选，发送操作固定在列表下方。",
        "优化私信分享卡片、系统风险提示和无封面资源展示，避免嵌套气泡与空白图片占位。",
        "原生商城入口统一进入官方网页商城容器。",
    )),
    NativeRelease(109, "2026.12.04", listOf(
        "商城二级页体系上线：商品详情、我的商城、订单、收藏与充值页独立承载，端内网页打开并保留返回层级。",
        "私信支持商品卡片分享，实时显示价格与「HEIKA · 商城」，下架商品自动降级为不可访问占位。",
    )),
    NativeRelease(108, "2026.12.04", listOf(
        "HEIKA STORE 2.0 全端上线：商城首页、商品、购物车、订单、收藏与钱包入口统一。",
        "通信 UI 2.1 精修：会话列表、消息气泡与分享卡片样式统一。",
    )),
    NativeRelease(107, "2026.12.03", listOf(
        "修复空留言分享与无正文文件消息发送失败的问题，服务端改为写入可检索摘要。",
        "分享卡片、文件卡片不再在卡片下方重复显示同一段摘要文字。",
    )),
    NativeRelease(106, "2026.12.03", listOf(
        "私信输入栏新增完整八宫格：相册、拍摄、文件、作品、收藏、点赞、合集与 AI 资源，全部为真实入口。",
        "新增基础文件发送：真实上传、发送、下载与失败提示；明确标注未进行恶意内容扫描，不伪造安全检测。",
        "资源选择器支持分类、搜索、分页与跨分类多选，逐项显示发送结果，接收方看不到私人列表来源。",
        "修复风险状态展示链路：发送成功立即显示分级提示，服务端修正后实时更新，不再需要退出重进。",
        "发送前扫描接入 APP：疑似密钥、验证码与银行卡可先看脱敏预览，再选择返回修改或确认发送。",
        "图片发送改走服务端校验，检查会话归属与图片头；聊天图片与文件仍为私有访问。",
    )),
    NativeRelease(105, "2026.12.03", listOf(
        "私信安全升级：按风险等级分四档提醒（L0-L3），覆盖站外联系、转账诈骗、仿冒链接、凭证索要等 14 类风险，只提示不拦截。",
        "发送前隐私保护：识别密钥、密码、验证码、身份证与银行卡号，命中后先确认再发送，日志与风险事件不保存原文。",
        "新增站内分享面板：直接选择黑卡好友、多选发送、附一句留言，逐项显示送达结果并可单独重试。",
        "私信分享卡片改为服务端快照，作品、视频、合集、AI 资源与用户主页统一呈现，失效内容显示不可访问占位。",
        "陌生人消息请求、屏蔽与举报打通风险提示，可在提醒里直接举报这条消息或屏蔽对方。",
        "评论输入框按内容自动增高，长评论展开独立编辑面板，草稿不再因键盘弹出跳动。",
    )),
    NativeRelease(104, "2026.12.02", listOf(
        "修复私信与评论的多处体验问题，优化消息列表滚动与图片加载。",
    )),
    NativeRelease(103, "2026.11.27", listOf(
        "HEIKA Chat 2.0：私信支持置顶、免打扰、标记未读与归档，个人会话设置多端同步。",
        "新增引用回复、消息编辑、转发多选、收藏、表情回应与聊天记录搜索。",
        "收到含 QQ、微信、手机、邮箱等联系方式的消息时，气泡下方显示轻量安全提醒，原文照常发送不拦截。",
        "新增聊天详情设置、媒体资源库、陌生人消息请求与隐私已读设置。",
        "聊天支持主题、背景与字号个性化，本地缓存优先显示并增量同步，发送失败可原样重试。",
        "精选页顶栏改为轻量胶囊样式，AI 板块热门合集与推荐模块排版更紧凑。",
    )),
    NativeRelease(102, "2026.11.27", listOf(
        "HEIKA Motion 2.0：全端动效体系统一，新增四档动效模式与惯性过渡。",
    )),
    NativeRelease(99, "2026.11.26", listOf(
        "阅读顶栏恢复品牌标识：AI 内容显示 AI · HEIKA，其余显示黑卡 HEIKA，标题绝对居中，不再被文章标题挤位。",
        "正文与标题字号恢复为阅读系统 2.0 之前实际使用的参数，深色下的正文颜色与对比度保持不变。",
        "设置里的字号改为标题、正文各一条无级滑块，带实时预览与一键恢复默认，改完立刻生效。",
        "新增「显示阅读进度条」开关，默认关闭；关闭后顶栏进度线彻底移除，不占布局空间。",
        "底栏去掉重复的评论图标，左侧只留评论入口，右侧只保留点赞、收藏与分享，图标与文字重新对齐。",
        "章节标题跟随标题字号一起缩放，正文行高按历史值 1.72 渲染，长标题折行不再被截断。",
        "深色模式下详情页统一取阅读底色，状态栏与底部安全区不再出现白边。",
    )),
    NativeRelease(98, "2026.11.25", listOf(
        "正文改用独立的阅读色板：正文 #DEDEE2、标题分级、辅助文字单独一档，正文不再被当成辅助色显示成灰色。",
        "顶栏改为实心页面色并带 1.5dp 进度线，删掉会一路模糊到封面和正文上的大面积渐变，滚动不再透色。",
        "底部操作栏常驻显示，不再随滚动隐藏；正文底部预留高度，最后一行不会被遮挡。",
        "评论改为上拉面板：默认 70%、可拉到 94%，完全实心，支持热门/最新排序、分页、骨架屏与失败回滚。",
        "桌面端目录放在左侧、空间不足时折叠；手机端仍用顶栏目录面板，当前章节品牌色高亮。",
        "作者区改为紧凑横排，保留 44dp 关注热区，长昵称不再溢出；分享面板彻底实心并补上作品预览。",
        "Markdown 支持代码块语言标识与复制、表格横向滚动、图片注释与公式块；阅读进度本地保存，回来接着读。",
    )),
    NativeRelease(96, "2026.11.25", listOf(
        "首页新增多媒体推荐位：在翻卡额度与卡池之间，图片与视频混排自动轮播；视频静音播放，右下角可一键开声音，只有一条时不显示指示器，没有内容时整块隐藏，不占翻卡额度。",
        "推荐位高度随后台配置变化，手机、平板、电脑与 APP 各自独立，改完即时生效，不用等发版。",
        "AI 专区重新排版：合集卡统一 3:4 封面与两行标题，横向滑动不再高低错落；「为你推荐」改成紧凑横排卡。",
        "个人主页封面不再溢出：左右满幅、等比裁切不拉伸，下拉回弹不再整体位移，长昵称自动省略。",
        "合集封面可以在 APP 内直接修改：更多菜单点「封面设置」进入网页编辑器，登录态自动继承，保存后列表即时刷新。",
    )),
    NativeRelease(95, "2026.11.25", listOf(
        "与网页端 2.64.6 同步发布。客户端代码无功能变更。",
        "内嵌网页部分自动获得管理控制中心升级：每秒实时刷新、媒体上传下载流量统计、资源容量管理、统一任务控制台、进程监控与运营成本分析。",
        "管理后台长历史默认折叠，AI 人工复审记录支持清理与归档。",
    )),
    NativeRelease(94, "2026.11.25", listOf(
        "合集频道分区顺序对齐网页端：本周精选 → 近期热门 → 继续阅读 → 最近更新 → 为你推荐 → 全部合集，没有内容的分区继续自动隐藏。",
        "修复新注册账号收藏合集失败的问题：服务端补齐账号档案触发器，收藏、阅读进度与提醒开关恢复正常。",
        "搜索结果与合集目录不再出现 Markdown 图片语法和裸链接，摘要只保留正文文字。",
        "搜索首页「热门作品」只展示作品，不再混入合集导致点击无反应。",
    )),
    NativeRelease(93, "2026.11.25", listOf(
        "发现页顶部新增「合集」频道：分类、本周精选、继续阅读、近期热门、最近更新、为你推荐与全部合集，数量和真实数据一致，没有内容的分区自动隐藏。",
        "合集详情改成数字书籍目录：封面、作者、篇数、收藏与阅读进度，目录带已读标记，支持正序/倒序与按需展开。",
        "AI 专区新增近期热门榜、热门 AI 合集与为你推荐，随内容流滚走，不长期占位。",
        "搜索升级：综合、精选、AI、合集、用户、话题六个分类带计数，支持相关度/热度/最新/最多收藏/最多点赞排序，并显示联想词。",
        "正文后新增关联内容：同主题、作者其他、AI 资源与话题；合集内可直接读上一篇/下一篇。",
        "修复从首页直接点顶部「合集」或「AI 专区」没有反应的问题。",
    )),
    NativeRelease(92, "2026.11.24", listOf(
        "管理员操作统一走网页端后台，App 内不再保留独立管理入口。",
        "合集改为免审直发：创建与资料修改立即生效，合集内作品仍走原有审核与可见性规则。",
        "审核中心移动端操作条重排，批量操作不再被底栏遮挡。",
    )),
    NativeRelease(89, "2026.11.24", listOf(
        "上传任务移到应用级队列：退出发布页、切换页面都不再中断图片传输，网络抖动自动退避重试（1/3/8 秒）。",
        "新增发布任务悬浮条：点发布后离开编辑器也能看到真实阶段（上传/校验/提交/审核），收起浮窗不取消任务。",
        "修复已发布作品图片部分失效的问题：发布入库不再丢失缩略图与尺寸，缩略图路由不再 404。",
        "上传后服务端逐一核验对象真实落盘才算成功；支持 GIF 动图上传（保留动画）。",
    )),
    NativeRelease(88, "2026.11.24", listOf(
        "修掉底栏后面那块「板」：列表底部原本比屏幕少了一整个顶栏高度，底栏那一段永远没有内容经过，玻璃背后空无一物，看上去就是垫了一层遮罩。",
        "个人页顶栏恢复实心条，不再做毛玻璃、也不再压到封面上；底栏玻璃只保留一层底色，不再叠成 99% 不透明。",
        "个人主页封面支持下拉放大，松手回弹。",
        "详情页顶栏跟随深浅色，不再固定纯黑；底部评论与点赞栏改成和主页底栏同一档模糊。",
        "进详情页时底栏淡出收起，不再瞬间抽走。",
    )),
    NativeRelease(87, "2026.11.24", listOf(
        "新增开启 / 关闭 / 展开三组非线性曲线，与网页端使用同一组参数，后续组件动效直接复用。",
        "正文 Markdown 图片加载改为 180ms 叠化，不再解码完突然出现。",
        "卡片连续开关、共享元素与页面转场的原有实现保持不变。",
    )),
    NativeRelease(86, "2026.11.24", listOf(
        "底栏恢复真正的背景模糊（24dp 高斯），并把底色从 99% 不透明压到 75% 左右，玻璃重新能透出背后的颜色。",
        "修掉底栏「遮罩感」的根因：之前 haze 底色与 background 叠了两层，遮罩就是这么来的。",
        "底栏胶囊外不再绘制任何东西，阴影与描边都收进胶囊内部。",
    )),
    NativeRelease(85, "2026.11.24", listOf(
        "底栏去掉模糊与半透明叠加，删掉视觉上的灰色遮罩，改成实心胶囊。",
        "「我的作品」上下的留白收紧：标签栏与作品计数合并成一条，栅格间距缩到 12dp。",
        "Markdown 补齐图片块、Setext 标题与缩进列表，独立成行的图片会真正渲染成图。",
        "图片上传改为 3 路并发 + 逐字节真实进度，单张卡死、传不上去的问题一并修掉；超时放宽到 60 秒写入。",
        "全量/增量 AI 总结重新可用：调高推理额度，按文章题材切换总结风格（散文更细腻、科普更严谨）。",
        "下线视频上传入口。",
    )),
    NativeRelease(84, "2026.11.23", listOf(
        "封面真正通栏到屏幕两边，头像与简介回到统一的 18dp 边距，修掉右侧缺一条与整体左移。",
        "封面延伸到状态栏后面，顶栏改为浅高斯模糊玻璃条，并用一条极细的分隔线区分层次。",
        "APP 内网页改为网页内单独登录：不再与 APP 共用会话令牌（两边会互相踢下线），未登录直接显示登录页，登录后继续原来的编辑。",
        "上传封面先压缩再传，不再卡在 99%；服务端处理阶段显示「服务器处理中」，并支持超时提示。",
    )),
    NativeRelease(83, "2026.11.23", listOf(
        "修复个人中心封面右侧缺一条、资料区整体左移的问题：封面真正通栏到屏幕两边，头像与简介回到统一的 18dp 边距。",
        "封面延伸到状态栏后面，顶栏改为浅高斯模糊玻璃条并加一条极细的分隔线，状态栏图标不再压在亮图上。",
        "APP 内网页功能改为网页内单独登录：不再与 APP 共用会话令牌（两边会互相踢下线），未登录时直接显示登录页，登录后继续原来的编辑。",
        "上传封面先压缩再上传，避免卡在 99%；服务端处理阶段会显示「服务器处理中」，并支持超时重试。",
    )),
    NativeRelease(82, "2026.11.23", listOf(
        "翻卡改为 24 小时自动刷新：首次进入开始计时，到期自动换一批并恢复次数，不再按自然日 0 点重置；首页显示还剩几张与几小时后刷新。",
        "个人中心封面改为零圆角通栏并延伸到顶栏后方，品牌栏透明悬浮，头像跨封面下缘，统计与快捷入口三列对齐。",
        "作品详情页的 AI 摘要改为内联样式：无卡片底、无边框，短摘要直接显示，长摘要可展开与收起，不跳页也不重复请求模型。",
        "装扮创作工坊的「底栏图标 / 卡背图 / 内容区底图」上传入口不再被折叠区裁切，点击即可选图；上传失败会给出真实原因。",
        "新增装扮创作审核结果提示：投稿后可在我的投稿里看到待审核、已通过或已驳回及原因。",
    )),
    NativeRelease(81, "2026.11.23", listOf(
        "装扮中心整合为「发现装扮 / 我的装扮 / 创作工坊」三个入口，原有五类页面全部保留；官方主题改为真实配色渲染的缩略图，选之前就能看清底栏与卡背效果。",
        "装扮编辑的配色改为色板与取色器，可一键恢复默认；有未保存修改时直接退出会先确认，不再误丢调整。",
        "作品详情页的标题与正文支持长按选择、复制。",
        "个人页封面横向铺满，作品区与标签间距收敛，标签下划线改为细线。",
    )),
    NativeRelease(80, "2026.11.22", listOf(
        "个人中心按网页版式重做：封面通栏渐隐、头像跨封面下缘、昵称与认证同行、三列统计与轻量图标入口，标签改为下划线样式，作品区双列瀑布流。",
        "探索中心重构为探索档案：累计翻卡、连续探索、最近发现三项真实指标，28 天热力图可点选查看当日记录，最近发现改为编辑式卡片，新增探索月报与按日期分组的历史。",
        "发布流程调整：AI 分类只在点击发布后触发，编辑、粘贴、切换预览与自动保存都不再调用模型，发布面板改为五态状态提示。",
        "修复已翻开卡片重开后图片丢失与卡面空白：缓存只保存不会过期的媒体地址，历史卡按全量记录判断翻开状态。",
        "修复卡片文字被容器裁成半行：标题只按整行省略，摘要行数按卡面实际剩余高度计算，图片区自动让出空间。",
    )),
    NativeRelease(79, "2026.11.22", listOf(
        "首页自定义装扮跨页面、返回与重启后不再丢失：修复返回前台时旧云端响应覆盖刚保存装扮的竞态；装扮工作室未应用的编辑态改为本地草稿，重新进入可继续编辑，无需重新上传图片。",
        "保存装扮后以本地配置为准回写缓存，避免服务端规范化把刚上传的图片字段清掉。",
        "AI 内容支持加入合集：发布与编辑页可选择合集，详情页展示所属合集，AI 专区卡片显示合集徽标。",
    )),
    NativeRelease(78, "2026.11.22", listOf(
        "装扮改为本地优先保存：点应用立即生效，云端同步单独执行，失败不回滚本地效果。",
        "修复官方主题预览显示 null；草稿箱改为原生二级页，新增今日任务原生页。",
        "翻卡去掉正文摘要与渐变遮罩；修复个人封面保存权限与横向铺满。",
    )),
    NativeRelease(77, "2026.11.21", listOf(
        "创意工坊改为原生实现：官方精选、玩家工坊、我的装扮、我的投稿与工作室五页齐全，不再跳转网页。",
        "底栏与卡片装扮编辑器：实时预览、基础设置与折叠高级选项、图标与底图上传（自动压缩并保留透明度与方向）、应用、恢复默认与投稿审核状态。",
        "个人主页通栏封面与简洁资料结构：三个快捷入口（草稿箱 / 今日任务 / 探索中心），编辑入口改为昵称旁小铅笔。",
        "个人资料编辑改为应用内网页：头像、封面、昵称、签名一处编辑，保存成功后返回并自动刷新原生主页与取景。",
        "卡片三态圆角统一，卡背与内容面支持分别自定义背景、纹理与遮罩。",
        "修复取消翻开返回时的黑屏闪烁；修复 APP 内网页无法选择背景图片的问题。",
    )),
    NativeRelease(76, "2026.11.21", listOf(
        "修复「确认翻开」无响应：卡片装饰图案层拦截点击已消除，四种图案下按钮均正常，失败可重试且不重复扣次数。",
        "修复灰色等级方块、无图卡片顶部留白过大、装扮中心预览穿层等显示问题。",
        "完善装扮预设与操作反馈：按钮六态状态机（防重复提交、成功依真实结果、尺寸不跳动）。",
    )),
    NativeRelease(75, "2026.11.21", listOf(
        "全局底栏装扮与卡片装扮方案：颜色、透明度、描边、图标与三态卡片实时预览，应用才保存。",
        "官方装扮预设 6 套与创意工坊投稿：真实审核双版本，使用人数真实统计。",
        "个人主页视觉统一与他人主页四标签，发布页本地草稿箱。",
    )),
    NativeRelease(74, "2026.11.21", listOf(
        "信息流卡片统一外壳：图片与作者互动栏同属一张卡，圆角 16dp、1px 细描边，纯文字作品不再留灰色占位。",
        "分类选中态改为圆角底色加细描边，取消文字下金色横线，横滑时选中项自动可见。",
        "「探索 AI 资源」改为紧凑横向功能卡，与内容卡同背景同圆角，随内容一起滚动。",
        "个人主页新增「合集」标签，与我的作品、我的收藏、我的点赞同级。",
        "合集详情拆分为阅读态与管理态：阅读页只保留封面、简介、开始/继续阅读、收藏与目录；资料、章节管理与发布审核收进右上角更多菜单。",
        "修复审核意见显示为 null 的问题：通过不显示、待审只显示审核中、退回显示真实原因。",
    )),
    NativeRelease(73, "2026.11.21", listOf(
        "作品合集：连载、教程与资源三种合集，支持目录、上一章/下一章、阅读进度、收藏与更新提醒。",
        "发布页新增轻量「加入合集」，作者主页新增合集区，作品详情可直接回到目录继续阅读。",
        "图片支持全屏查看、双指与双击缩放、多图切换，长按可保存或分享图片。",
    )),
    NativeRelease(72, "2026.11.21", listOf(
        "发布不再要求填写资源信息，只保留标题、正文、图片附件与分类话题，必填提示改为具体原因。",
        "AI 专区的「探索 AI 资源」随内容滚动，回到顶部才重新出现；顶部改为紧凑双行，分类横滑、搜索与筛选固定右侧。",
        "内容详情页顶栏改为纯黑，双悬浮栏统一 54dp 胶囊尺寸；无封面的作品不再显示灰色图片占位。",
    )),
    NativeRelease(71, "2026.11.20", listOf(
        "固态玻璃调亮：降低材质不透明度，提高亮度与饱和度，背景真正透出颜色，不再是深灰实心卡片。",
        "详情页改为左右两个独立悬浮模块：左侧评论入口，右侧点赞、收藏、分享；选中态统一为香槟金。",
        "新增应用内分享面板，微信、朋友圈、Telegram、X、QQ 使用统一尺寸的品牌图标，未安装时自动复制文案。",
    )),
    NativeRelease(70, "2026.11.20", listOf(
        "AI 资源中心的调用次数改为近 30 天口径，不再固定显示 0。",
    )),
    NativeRelease(69, "2026.11.20", listOf(
        "发布页重写：AI 自动判断投社区精选还是 AI 空间，AI 内容类型也由 AI 决定，不用手选。",
        "图片与视频入口改成等宽等高的两张卡片，不再一大一小。",
        "发现页分类默认只显示常用的几个，其余收进「更多」。",
        "管理后台补齐 AI 资源中心（批量总结、一键 AI 审核）与 App 下载入口。",
    )),
    NativeRelease(68, "2026.11.20", listOf(
        "AI 创作助手移到发布页正文下方，社区作品与 AI 内容都能直接用，不必再进二级面板。",
        "Markdown 优化改为发布按钮左侧的独立按钮：打开助手完成后先预览，确认才替换正文，可撤回。",
        "发布页底部按钮在小屏下重新排列，状态文案与按钮不再互相挤压。",
    )),
    NativeRelease(67, "2026.11.20", listOf(
        "附件上传增加文件内容校验，扩展名与文件头不一致时会被拒绝。",
        "AI 智能总结、自动分类与辅助审核接入新的后台任务队列，需管理员在后台启动。",
        "修复发布页格式工具栏、设置页隐私状态与关于页品牌说明的细节问题。",
    )),
    NativeRelease(66, "2026.11.19", listOf(
        "发布页附件上传增加真实进度和失败重试，精选内容与 AI 内容均可添加经服务端校验的附件。",
        "作品详情标题下展示版本匹配的 AI 摘要；详情页增加系统分享，分享前检查作品公开状态。",
        "全局玻璃材质减轻背景色彩透出并保留原有模糊，邀请函信封保留完整正文并修正翻盖与信纸层级。",
        "网页管理后台新增 AI 总结与审核任务、人工复审、已验证模型配置及真实 Token 资源统计入口。",
    )),
    NativeRelease(65, "2026.11.19", listOf(
        "全局视觉改为 Solid Glass 固态磨砂：取消流光、色散与过度透明，弹窗和菜单不再出现文字穿透。",
        "发现页卡片底部改为左侧作者与认证、右侧点赞与分享，两列瀑布流对齐统一，分享可直接唤起系统分享。",
        "私信中心整理为标题行、搜索与「全部消息 / 未读 / 找人」三段结构，会话列表对齐更清晰。",
        "详情页更多菜单按常用操作、内容反馈、内容偏好分组，超高菜单可在安全区域内滚动。",
        "底部导航改固态磨砂视觉，保留原有 3D 翻卡与共享转场动画。",
    )),
    NativeRelease(64, "2026.11.19", listOf(
        "主页卡池纳入精选与 AI 内容，按兴趣、质量、时效和近期阅读记录平衡排序；沿用每日翻卡额度并保存已翻卡状态。",
        "作者认证图标统一显示在个人主页、探索卡片、作品详情与私信资料旁，并读取服务端有效认证记录。",
        "系统公告与账号通知统一进入通知中心，和普通私信分开管理，历史聊天记录保留。",
        "AI 资源的版本、记录、相关资源与纠错入口收进详情页「更多」；无图作品使用文字封面承接标题与作者信息。",
        "邀请欢迎页改为可展开的信封邀请函；探索频道入口更紧凑，图片页码移入图片右下角。",
        "保留原有 3D 翻卡、详情共享转场与玻璃菜单动画；修复翻卡状态返回后丢失，并微调标签与评级底板间距。",
    )),
    NativeRelease(63, "2026.11.19", listOf(
        "认证管理与官方私信公告拆为两个独立后台模块；管理员可直接搜索已注册用户授予或撤销认证，也可生成邀请码和认证码。",
        "认证标签显示在个人主页与私信资料旁并带认证图标；认证码兑换移入设置，账号管理增加邮箱。",
        "修复会员中心当前会员状态不刷新的问题；下载页与大陆网络提示明确服务器位于新加坡。",
        "黑卡官方私信改为完整二级页面，保留公告图片和链接，入口名称改为「黑卡官方菌」。",
        "受邀欢迎页改为完整欢迎信；帖子详情的更多菜单恢复模糊并收窄。",
        "个人页下载 App 入口移入探索中心，管理后台加入认证和官方卡片公告管理。",
    )),
    NativeRelease(61, "2026.11.18", listOf(
        "取消详情页、设置页、我的、个人主页与私聊页的顶栏模糊：滚动时不再出现闪烁和错位。",
        "封面左上角的标签与右上角的评分压缩高度，卡片上留给内容的区域更多。",
        "首页翻卡退场时背景从第一帧就开始褪去模糊，不再等卡片落回原位才变清晰。",
        "页面切换统一改为叠化：去掉上下位移与缩放，封面到详情的连贯飞行仍然保留。",
        "账号页常驻「本机账号」，新增「登录其他账号」入口，切换不再藏起来。",
        "外部链接提示收进圆角卡片，风险说明与按钮都在框内。",
    )),
    NativeRelease(60, "2026.11.18", listOf(
        "正文排版升级：代码块带语言与一键复制，支持表格、任务列表和 Mermaid 流程图。",
        "账号页可以快捷更换本机登录过的账号，切换无需重新输入密码。",
        "详情页、设置页、我的、个人主页与私聊页的顶栏加上毛玻璃效果。",
        "探索任务、等级徽章与成长记录统一放进圆角卡片。",
        "账号管理改为紧凑列表，并支持删除账号。",
        "AI 资源详情页把版本记录与异议反馈收进「更多」。",
        "站外链接改为整页风险提示，不再弹窗。",
        "修复他人作品附件无法下载的问题。",
        "点赞与收藏的加载状态相互独立，点爱心时收藏按钮不再转圈。",
    )),
    NativeRelease(59, "2026.11.18", listOf(
        "注册安全升级：同一 IP 每小时最多注册 2 个账号，超出后会提示稍后再试。",
        "注册后的恢复码改为独立页面展示，必须确认已保存才能进入黑卡。",
        "页面加载占位统一换成呼吸脉冲骨架，不再出现系统转圈。",
        "正文里的链接会自动识别，裸域名也能直接点；#话题 自动高亮。",
        "发布页可以自定义添加话题，即时生效，不需要审核。",
        "发布与私信的发送按钮换成上行箭头，按钮改为圆形，动作更明确。",
        "管理后台焕新：作品审核支持一键通过 / 一键驳回的预设理由，长内容默认收起。",
        "关于页统一为圆角矩形卡片，开发者改为双署名：SunYu（孙宇）与 WangXiangYu（王祥余）。",
        "个人页「会员中心」加上底色，昵称旁的等级标记去掉背景。",
    )),
    NativeRelease(58, "2026.11.17", listOf(
        "修复无法删除已发布内容：被探索页广告位引用的作品现在会先解除引用再删除",
        "私信「删除」改为「撤回」：双方同时消失，只允许 3 分钟内撤回，面板带倒计时",
        "发布页焕新：写作与预览双态切换，格式工具常驻正文上方",
        "正文支持 Markdown：标题、列表、引用、代码、加粗，链接高亮可点",
        "点开站外链接先弹风险提示，确认后才离开黑卡",
        "AI 内容可以挂附件：最多 3 个，单个 30 MB，全服每天 20 个名额",
        "视频发布 Beta 保留入口，内测期间暂未开放上传",
    )),
    NativeRelease(57, "2026.11.17", listOf(
        "启用全新黑卡品牌图标：白色发光圆角方框，桌面图标、启动页与关于页统一替换。",
        "自适应图标改为透明前景加纯黑底色，各品牌桌面圆角与圆形裁切下都不再露出边角。",
        "关于页图标改为圆角方形展示，深色与浅色主题下都不再出现生硬的黑色方块。",
        "关于开发者改为署名 SunYu。",
    )),
    NativeRelease(56, "2026.11.17", listOf(
        "实测反馈修复：长按自己的私信可以删除，删除后对方也会看到它消失。",
        "注册成功后必须先保存恢复码：这是目前唯一能找回密码的方式。",
        "详情页大图改为先用同比例缩略图占位，高清图加载完成时叠化浮现，页面不再上下跳。",
        "卡片标题不再压一层底部渐变，改用文字阴影，画面不再被压暗。",
        "管理员中心新增公告管理，可以直接在 App 里编辑并发布公告。",
        "「更多」菜单、消息长按等交互补上淡入淡出与按压反馈。",
    )),
    NativeRelease(55, "2026.11.17", listOf(
        "标签、评分与作者名也参与卡片到详情的连续转场，和封面图一起移动。",
        "撤掉标题的跨页动画：两端字号差距大，回退为随正文淡入，不再出现字号跳变。",
        "修复登录时密码被清空、随后提示密码不正确的问题。",
        "密码框保留输入法的组合状态，末尾字符不再丢失；登录失败也不再清空已经输入的内容。",
    )),
    NativeRelease(54, "2026.11.17", listOf(
        "修复弱网、请求超时与登录态过期造成的闪退：接口异常只记录日志，不再终止进程。",
        "全应用 161 处协程调用统一加上异常处理，翻卡、私信、设置、详情都覆盖。",
        "上一版的公告启动崩溃同步修好，打开即可正常进入。",
    )),
    NativeRelease(53, "2026.11.17", listOf(
        "修复弱网、超时或登录态过期时闪退：网络异常不再把整个 App 一起带崩溃。",
        "协程异常增加统一兜底，异常只记录日志，页面回到可重试状态。",
    )),
    NativeRelease(52, "2026.11.17", listOf(
        "修复 2.5.0/2.6.0 一打开就闪退：公告的依赖没在构建时生成完整，启动即报错退出。",
        "公告改为不经过依赖注入的独立加载，单个组件出问题不再连带整个 App 起不来。",
        "构建流程加入代码生成完整性校验，同类问题会在发布前被拦下。",
    )),
    NativeRelease(51, "2026.11.16", listOf(
        "卡片点开改为真正的连续转场：封面图与标题从卡片原位长成详情页，不再整页淡入淡出。",
        "翻开的卡片在转场中保持可见，圆角、位置与尺寸一路插值，不再出现闪白或跳变。",
        "详情页正文、评分与评论等封面落位后再出现，进入过程不再所有元素一起浮上来。",
        "「页面切换动画」默认改为连续转场，仍可在设置中切回叠化或上下浮。",
    )),
    NativeRelease(75, "2026.11.21", listOf(
        "个人主页换成封面 + 跨边界头像结构，昵称与头像垂直居中，认证与编号不再挤压昵称。",
        "底栏与卡片读取账号装扮：颜色、透明度、选中态与自定义图标在返回前台后自动对齐网页端。",
        "设置新增「个性化」：底栏装扮、卡片装扮、创意工坊用统一网页容器打开，应用后原生立即生效。",
    )),
    NativeRelease(50, "2026.11.16", listOf(
        "发现频道新增「商城」入口，商品与下单链路稍后接入。",
        "新增公告弹窗：管理员发布后，打开 App 即可看到最新公告。",
        "作品管理支持编辑已发布内容，提交后按站点规则进入修改审核。",
        "管理员可在任意作品的更多菜单中删除内容。",
        "个人页移除下载入口；详情页标题、标签与评分跟随图片一起淡入。",
    )),
    NativeRelease(49, "2026.11.16", listOf("「我的作品」顶部新增下载卡片，点一下直达下载页，不再占用底栏。", "关于黑卡新增「下载黑卡 App」入口，与检查更新合并为同一张卡片，行高与图标统一。", "网页端下载入口只在首页保留，探索页不再显示。")),
    NativeRelease(48, "2026.11.16", listOf("修复切换账号后登回原账号提示密码错误：退出登录会清空上一个账号的邮箱与密码，不再把新旧密码拼在一起。", "密码框新增显示/隐藏开关，登录失败自动清空密码并给出中文原因。", "账号请求自动清理邮箱里的隐藏字符与全角空格，复制粘贴的邮箱也能正常登录。")),
    NativeRelease(47, "2026.11.16", listOf("登录与令牌刷新不再跨境直连，统一走 moonclean.shop 网关，弱网下不再卡在连接阶段。", "放宽接口并发并缩短超时，首屏不再等待登录刷新，打开速度明显提升。", "修复私信打开闪退与会话列表重复项导致的崩溃，慢网络下会话加载失败可重试。", "网络抖动不再误清登录状态；设置页管理员入口优先使用上次结果，不再空白等待。")),
    NativeRelease(46, "2026.11.16", listOf("修复删除作品失败：翻卡记录不再阻塞作品删除，删除后相关记录同步清理。", "修复会员中心读不到等级、每日额度与经验值的问题，方案价格与次数同步显示真实配置。", "关于页新增手动检查更新；设置中心一级到三级统一为同一套列表样式，图标、间距与字号全面对齐。", "翻卡翻转改用更顺滑的缓动曲线，加入轻微的抬起与阴影层次。")),
    NativeRelease(45, "2026.11.16", listOf("新增启动时检查更新：服务端发布新版本后会提示，点击直达下载页。", "安装包改由 moonclean.shop 直接分发，支持断点续传，不再依赖第三方网盘。")),
    NativeRelease(44, "2026.11.16", listOf("全部服务端接口迁移到 moonclean.shop 与新的 Supabase 项目，登录、注册、找回密码、私信、翻卡、评论、评分、收藏、关注、每日任务、会员与后台管理逐项核对通过。", "补齐管理员方案配置、卡密批次明细、广告图片上传接口；批次统计改为按真实卡密记录汇总。", "清理指向已下线数据库的旧头像地址，图片与封面地址统一由新存储签名返回。")),
    NativeRelease(43, "2026.11.16", listOf("首个原生构建：界面改为 Jetpack Compose 原生实现，不再内嵌网页。", "账号改为邮箱密码直连服务端登录，支持令牌自动刷新与本地会话恢复。")),
    NativeRelease(40, "2026.11.15", listOf("原生账号登录、令牌刷新、私信和探索日历改为通过 CloudBase 网关与 HEIKA API 访问。", "密码找回统一使用 CloudBase 账号服务已支持的恢复码流程。")),
    NativeRelease(39, "2026.11.14", listOf("重构会员与支持中心，接入服务端会员状态、每日额度和权益方案配置。", "新增会员激活码预览与兑换、会员到期同步及管理员卡密批次管理入口。")),
    NativeRelease(38, "2026.11.14", listOf("翻卡揭晓改为实体卡片 3D 翻转，增加银白边缘光与空间层叠，并移除普通翻卡彩带。", "修复确认弹窗模糊降级；发现页文字广告不再留图片占位，管理员可从相册上传广告图片。")),
    NativeRelease(37, "2026.11.14", listOf("中国网络提示改为优先读取本机运营商国家码，并直接查询公网 IP 归属地。", "修正聊天头像对齐与返回按钮颜色；优化翻卡背景模糊、压暗和庆祝动效。")),
    NativeRelease(36, "2026.11.14", listOf("修复确认弹窗背景模糊兼容与内容透出问题，收窄详情操作菜单。", "广告位改为显示在发现页精选信息流中，点击进入关联作品。")),
    NativeRelease(35, "2026.11.13", listOf("加入网络环境提示，完善跨境服务不稳定时的说明。", "更新黑卡品牌图标与关于页展示。")),
    NativeRelease(34, "2026.11.13", listOf("个人页探索成长入口更紧凑；底部主导航改为仅图标。", "探索中心支持管理员配置可关闭的图文广告位。", "关于页加入原生版本更新记录，并完整展示黑卡图标留白。")),
    NativeRelease(33, "2026.11.13", listOf("内置 OPPO Sans 4.0 并保留字体许可文件。", "更新黑卡金色应用图标，优化底栏空间和发现页滚动绘制。")),
)

@Composable
fun AboutScreen(onBack: () -> Unit, onFeedback: () -> Unit) {
    val context = LocalContext.current
    val version = installedVersion(context)
    var storyExpanded by remember { mutableStateOf(false) }
    var historyExpanded by remember { mutableStateOf(false) }
    var licensesOpen by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }
    val updateViewModel: AppUpdateViewModel = hiltViewModel()
    val pendingUpdate by updateViewModel.update.collectAsStateWithLifecycle()
    val checkingUpdate by updateViewModel.checking.collectAsStateWithLifecycle()
    val updateMessage by updateViewModel.manualMessage.collectAsStateWithLifecycle()
    val licenses = remember(context) {
        listOf("OPPO Sans 4.0 字体许可" to R.raw.oppo_sans_4_0_license,
            "Lucide 图标许可" to R.raw.lucide_license,
            "IconPark 图标资源许可" to R.raw.iconpark_license)
            .joinToString("\n\n") { (title, resource) -> "$title\n${context.resources.openRawResource(resource).bufferedReader().use { it.readText() }}" }
    }
    Column(Modifier.fillMaxSize().statusBarsPadding().background(MaterialTheme.colorScheme.background)) {
        BackHeader("关于黑卡", onBack)
        LazyColumn(contentPadding = PaddingValues(horizontal = 18.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
            item {
                Column(Modifier.fillMaxWidth().padding(top = 5.dp, bottom = 2.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Image(painterResource(R.drawable.ic_heika_original), contentDescription = "黑卡应用图标", modifier = Modifier.size(72.dp).clip(RoundedCornerShape(18.dp)), contentScale = androidx.compose.ui.layout.ContentScale.Crop)
                    Text("黑卡 HEIKA", color = MaterialTheme.colorScheme.onBackground, fontSize = 21.sp, fontWeight = FontWeight.SemiBold)
                    Text("翻开未知，遇见新的想法。", color = MaterialTheme.colorScheme.primary, fontSize = 13.sp)
                    Text("Android ${version.first}  ·  构建 ${version.second}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp)
                }
            }
            item {
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.group)).background(MaterialTheme.colorScheme.surface).padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    SectionTitle("认识黑卡")
                    Text("黑卡是一个以探索、阅读和分享为核心的内容社区。我们希望，让发现不再只是无尽的信息滑动，而是一次充满期待的主动选择。", color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, lineHeight = 20.sp)
                    Text("在这里，你可以翻开未知的卡片，阅读感兴趣的知识与故事，分享自己的想法，也可以遇见与你拥有相同兴趣的人。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp, lineHeight = 20.sp)
                    Text("让探索成为习惯，让阅读重新拥有期待。", color = MaterialTheme.colorScheme.primary, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                }
            }
            item {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.group)).background(MaterialTheme.colorScheme.surface)) {
                    FeatureRow(HeikaIcons.Home, "每日翻卡", "从候选卡片中，选择每天想要探索的内容。")
                    FeatureDivider()
                    FeatureRow(HeikaIcons.Discovery, "发现社区", "阅读、收藏、评论和分享作品，交流不同观点。")
                    FeatureDivider()
                    FeatureRow(HeikaIcons.Robot, "AI 专区", "发现 AI 知识、Agent、Skill、Prompt 与实用工具。")
                }
            }
            item {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.group)).background(MaterialTheme.colorScheme.surface).padding(14.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    Text("关于开发者", color = MaterialTheme.colorScheme.onSurface, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("SunYu（孙宇）", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                        Text("个人开发者", color = MaterialTheme.colorScheme.primary, fontSize = 11.sp)
                    }
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("WangXiangYu（王祥余）", color = MaterialTheme.colorScheme.onSurface, fontSize = 14.sp, fontWeight = FontWeight.Medium)
                        Text("创意开发者", color = MaterialTheme.colorScheme.primary, fontSize = 11.sp)
                    }
                    Text("黑卡始于一个简单的想法：能不能让发现内容这件事，变得更有趣一些？", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
                    Text("从翻开第一张卡片，到逐渐形成一个可以阅读、分享与交流的社区，黑卡仍在不断成长。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
                    AnimatedVisibility(storyExpanded, enter = fadeIn(tween(220)) + expandVertically(tween(220)), exit = fadeOut(tween(180)) + shrinkVertically(tween(180))) {
                        Text("我会继续完善体验、倾听反馈，让每一次更新都带来有价值的改变。", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp, lineHeight = 18.sp)
                    }
                    TextButton(onClick = { storyExpanded = !storyExpanded }) { Text(if (storyExpanded) "收起" else "阅读更多") }
                }
            }
            item {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.group)).background(MaterialTheme.colorScheme.surface)) {
                    AboutAction(
                        icon = HeikaIcons.Retry,
                        title = if (checkingUpdate) "正在检查更新…" else "检查更新",
                        subtitle = updateMessage ?: "当前 ${version.first} · 构建 ${version.second}",
                        enabled = !checkingUpdate,
                        onClick = { updateViewModel.checkForUpdate(force = true) },
                    )
                    FeatureDivider()
                    AboutAction(icon = HeikaIcons.Download, title = "下载黑卡 App", subtitle = "打开网页下载页，获取安卓安装包", onClick = { updateViewModel.openDownloadPage() })
                }
            }
            item { ReleaseSection(version.second, historyExpanded) { historyExpanded = !historyExpanded } }
            item {
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.group)).background(MaterialTheme.colorScheme.surface)) {
                    AboutAction(HeikaIcons.Comment, "意见反馈", "告诉我们问题或建议", onFeedback)
                    FeatureDivider()
                    AboutAction(HeikaIcons.OpenInNew, "官方网站", BuildConfig.API_BASE_URL.removePrefix("https://").removeSuffix("/"), { openExternal(context, BuildConfig.API_BASE_URL, notice = { notice = it }) })
                    FeatureDivider()
                    AboutAction(HeikaIcons.OpenInNew, "GitHub 项目", "查看黑卡公开项目", { openExternal(context, BuildConfig.GITHUB_URL, notice = { notice = it }) })
                    FeatureDivider()
                    AboutAction(HeikaIcons.Info, "第三方许可与开源声明", "OPPO Sans 4.0、Lucide 与 IconPark", { licensesOpen = true })
                }
            }
        }
    }
    if (licensesOpen) HeikaAlertDialog(
        onDismissRequest = { licensesOpen = false },
        title = { Text("第三方许可与开源声明") },
        text = { Column(Modifier.heightIn(max = 480.dp).verticalScroll(rememberScrollState())) { Text(licenses, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp) } },
        confirmButton = { TextButton(onClick = { licensesOpen = false }) { Text("完成") } },
    )
    notice?.let { message -> HeikaAlertDialog(onDismissRequest = { notice = null }, title = { Text("无法打开链接") }, text = { Text(message) }, confirmButton = { TextButton(onClick = { notice = null }) { Text("知道了") } }) }
    pendingUpdate?.let { release ->
        HeikaGlassDialog(
            title = "发现新版本 ${release.version}",
            message = buildString {
                append("当前 ${version.first}，服务器已发布 ${release.version}。")
                release.notes.take(3).forEach { append("\n· ").append(it) }
            },
            confirmText = "立即更新",
            cancelText = "稍后",
            onConfirm = { updateViewModel.openDownloadPage(); updateViewModel.consumeManualMessage() },
            onCancel = { updateViewModel.snooze(); updateViewModel.consumeManualMessage() },
        )
    }
}

@Composable private fun SectionTitle(title: String) { Text(title, color = MaterialTheme.colorScheme.onSurface, fontSize = 18.sp, fontWeight = FontWeight.SemiBold) }

@Composable private fun FeatureRow(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, description: String) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 13.dp, vertical = 11.dp), horizontalArrangement = Arrangement.spacedBy(11.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(20.dp))
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) { Text(title, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = FontWeight.Medium); Text(description, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp) }
    }
}

@Composable private fun FeatureDivider() { HorizontalDivider(Modifier.padding(horizontal = 13.dp), color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .6f)) }

@Composable private fun AboutAction(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, subtitle: String, onClick: () -> Unit, enabled: Boolean = true) {
    Row(Modifier.fillMaxWidth().heightIn(min = 58.dp).clickable(enabled = enabled, onClick = onClick).padding(horizontal = 13.dp, vertical = 9.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
        Icon(icon, null, tint = if (enabled) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .45f), modifier = Modifier.size(19.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) { Text(title, color = MaterialTheme.colorScheme.onSurface, fontSize = 13.sp, fontWeight = FontWeight.Medium); Text(subtitle, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp) }
        Icon(HeikaIcons.Forward, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(17.dp))
    }
}

@Composable private fun ReleaseSection(currentBuild: Long, historyExpanded: Boolean, onToggleHistory: () -> Unit) {
    val current = nativeReleases.firstOrNull { it.build == currentBuild }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(HeikaRadii.group)).background(MaterialTheme.colorScheme.surface).padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("版本更新", color = MaterialTheme.colorScheme.onSurface, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
        if (current == null) Text("当前版本 ${BuildConfig.VERSION_NAME} · 构建 $currentBuild", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
        else ReleaseRow(current, true)
        TextButton(onClick = onToggleHistory) { Text(if (historyExpanded) "收起历史更新" else "查看历史更新") }
        AnimatedVisibility(historyExpanded, enter = fadeIn(tween(220)) + expandVertically(tween(220)), exit = fadeOut(tween(180)) + shrinkVertically(tween(180))) {
            Column(verticalArrangement = Arrangement.spacedBy(9.dp)) { nativeReleases.filter { it.build != currentBuild }.forEach { HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = .6f)); ReleaseRow(it, false) } }
        }
    }
}

@Composable private fun ReleaseRow(release: NativeRelease, current: Boolean) {
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) { Text("构建 ${release.build}", color = MaterialTheme.colorScheme.onSurface, fontSize = 12.sp, fontWeight = FontWeight.Medium); if (current) Text("当前", Modifier.padding(start = 7.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary.copy(alpha = .12f)).padding(horizontal = 7.dp, vertical = 3.dp), color = MaterialTheme.colorScheme.primary, fontSize = 9.sp); Spacer(Modifier.weight(1f)); Text(release.date, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 10.sp) }
        Text(release.notes.firstOrNull().orEmpty(), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 11.sp, lineHeight = 16.sp)
    }
}

private fun installedVersion(context: Context): Pair<String, Long> {
    val info: PackageInfo = if (Build.VERSION.SDK_INT >= 33) context.packageManager.getPackageInfo(context.packageName, android.content.pm.PackageManager.PackageInfoFlags.of(0)) else @Suppress("DEPRECATION") context.packageManager.getPackageInfo(context.packageName, 0)
    val code = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
    return info.versionName.orEmpty() to code
}

private fun openExternal(context: Context, url: String, notice: (String) -> Unit) {
    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url))) }
        .onFailure { if (it is ActivityNotFoundException) notice("当前设备没有可打开该链接的浏览器。") else notice("链接暂时无法打开，请稍后重试。") }
}
