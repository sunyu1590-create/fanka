package com.heika.nativeapp.feature.settings

import com.heika.nativeapp.ui.HeikaIconRes

/**
 * 设置中心的全局搜索索引。
 *
 * 一级列表里的入口只是「门」，真正的设置项分布在二级/三级页里（主题选项、动效材质、
 * 隐私开关、缓存清理等）。这里把所有入口与子项收进同一张表，搜索时直接命中具体设置项
 * 并带着命中标题跳到对应设置页做高亮定位，避免用户搜不到只能逐层翻找。
 */
data class SettingsSearchHit(
    val section: String,
    val title: String,
    val group: String,
    val summary: String = "",
    val keywords: String = "",
    val iconRes: Int = HeikaIconRes.Info,
)

private fun hit(
    section: String,
    title: String,
    group: String,
    summary: String = "",
    keywords: String = "",
    iconRes: Int = HeikaIconRes.Info,
) = SettingsSearchHit(section, title, group, summary, keywords, iconRes)

private val allSettingsSearchHits = listOf(
    // 账号
    hit("account", "账号与安全", "账号", "编辑个人资料、登录状态与恢复码", "登录 退出 切换账号 资料 恢复码 会员", HeikaIconRes.Shield),
    hit("account", "编辑个人资料", "账号", "头像、昵称、简介与资料", "昵称 头像 简介 资料 个人主页", HeikaIconRes.Profile),
    hit("account", "生成账号恢复码", "账号", "只显示一次，生成后旧恢复码失效", "恢复码 账号找回 安全", HeikaIconRes.Shield),
    hit("account", "会员与支持", "账号", "查看账号权益与会员中心", "会员 权益 支持 VIP 客服", HeikaIconRes.Vip),
    hit("certification", "兑换认证码", "账号", "输入管理员认证码并查看认证标识", "认证 徽章 兑换 HEIKA 标识", HeikaIconRes.Shield),
    hit("membership", "会员与支持中心", "账号", "打开完整会员与支持页面", "会员 权益 VIP 充值 订阅 支持", HeikaIconRes.Vip),
    // 偏好
    hit("appearance", "外观与阅读", "偏好", "主题、布局、阅读、字号、动画与字体", "主题 布局 阅读 字号 动画 字体 动效 外观", HeikaIconRes.Magic),
    hit("theme", "主题模式", "偏好 · 外观与阅读", "跟随系统、浅色、深色或定时切换", "主题 深浅 暗色 夜间 浅色 深色 跟随系统 定时 schedule", HeikaIconRes.Magic),
    hit("theme", "定时深浅切换", "偏好 · 外观与阅读", "设置进入深色与恢复浅色的时段", "定时 深色 浅色 时段 夜间 自动", HeikaIconRes.Magic),
    hit("theme", "日夜联动阅读背景", "偏好 · 外观与阅读", "白天暖纸白，夜间深墨黑", "阅读背景 纸白 墨黑 日夜 联动", HeikaIconRes.Image),
    hit("layout", "发现页布局", "偏好 · 外观与阅读", "信息流或卡片单排两种发现页结构", "布局 瀑布流 双列 单列 卡片 单排 信息流 网格", HeikaIconRes.List),
    hit("reading", "阅读模式", "偏好 · 外观与阅读", "标准、专注或夜读", "阅读 标准 专注 夜读 模式", HeikaIconRes.Text),
    hit("reading", "显示阅读进度条", "偏好 · 外观与阅读", "默认关闭，关闭后顶栏下方不留占位", "阅读进度 进度条 顶部 显示", HeikaIconRes.Text),
    hit("text-size", "阅读与字号", "偏好 · 外观与阅读", "设置正文和标题显示大小", "字号 正文大小 标题大小 缩放 字体大小 预览", HeikaIconRes.Font),
    hit("body-size", "正文大小", "偏好 · 字号", "无级调节正文大小并即时预览", "正文 字号 缩放 85% 135%", HeikaIconRes.Text),
    hit("title-size", "标题大小", "偏好 · 字号", "无级调节标题大小并即时预览", "标题 字号 缩放 130%", HeikaIconRes.Font),
    hit("transition", "页面切换动画", "偏好 · 外观与阅读", "卡片连贯、叠化或上下浮", "动画 转场 切换 卡片连贯 叠化 上下浮 共享元素", HeikaIconRes.Album),
    hit("motion", "动效与材质", "偏好 · 外观与阅读", "极速性能、动效模式、动画速度与材质", "动效 材质 极速 性能 省流 动画速度 触觉 玻璃 省电", HeikaIconRes.Magic),
    hit("motion", "极速性能模式", "偏好 · 动效与材质", "关闭折射与装饰动效，降低发热与掉帧", "极速 性能 卡顿 掉帧 发热 流畅 低配 省电", HeikaIconRes.Magic),
    hit("motion", "智能提示与场景建议", "偏好 · 动效与材质", "低性能、省电、弱网、草稿与缓存提醒", "智能 提示 场景 建议 弱网 草稿 缓存 省电", HeikaIconRes.Sparkles),
    hit("motion", "移动网络省流加载", "偏好 · 动效与材质", "蜂窝网络下降低封面与图片解码清晰度", "省流 流量 蜂窝 4G 5G 移动网络 数据", HeikaIconRes.Globe),
    hit("motion", "动效模式", "偏好 · 动效与材质", "增强、标准、精简或减少动态效果", "动效 模式 增强 标准 精简 减少动态", HeikaIconRes.Sparkles),
    hit("motion", "动画速度", "偏好 · 动效与材质", "快速、标准或舒缓", "动画 速度 快速 标准 舒缓", HeikaIconRes.Sparkles),
    hit("motion", "液态玻璃基础层", "偏好 · 动效与材质", "保留单层模糊或完整折射效果", "液态玻璃 玻璃 模糊 折射 材质", HeikaIconRes.Magic),
    hit("motion", "触觉反馈", "偏好 · 动效与材质", "仅用于翻卡与关键确认的触感", "触觉 反馈 震动 振动 触感 按键", HeikaIconRes.Magic),
    hit("motion", "重置不再提示记录", "偏好 · 动效与材质", "恢复被关闭的智能建议提示", "重置 提示 不再提示 智能", HeikaIconRes.Retry),
    hit("font", "字体", "偏好 · 外观与阅读", "系统默认或 OPPO Sans 4.0", "字体 OPPO Sans 系统默认 字形", HeikaIconRes.Font),
    hit("language", "语言 / Language", "偏好 · 外观与阅读", "跟随系统、简体中文或 English", "语言 language english 中文 英文 国际化 i18n locale", HeikaIconRes.Globe),
    hit("notifications", "通知与消息", "偏好", "Android 系统通知与站内通知偏好", "通知 消息 回复 评论 权限 系统通知 提醒", HeikaIconRes.Notifications),
    hit("notifications", "Android 系统通知", "偏好 · 通知与消息", "查看并开启系统通知权限", "系统通知 权限 推送 弹窗 Android", HeikaIconRes.Notifications),
    hit("notifications", "评论与回复提醒", "偏好 · 通知与消息", "与网站账号偏好同步", "评论 回复 提醒 开关 偏好", HeikaIconRes.Notifications),
    hit("notifications", "通知中心", "偏好 · 通知与消息", "查看站内通知与未读状态", "通知中心 公告 未读 消息 官方", HeikaIconRes.Notifications),
    hit("topics-followed", "已订阅话题", "偏好", "查看与管理你订阅的话题", "话题 订阅 标签 关注 topic", HeikaIconRes.Tag),
    hit("storage", "存储与缓存", "偏好", "图片/视频缓存与清理", "缓存 清理 磁盘 存储 空间 视频 图片", HeikaIconRes.Storage),
    hit("storage", "图片磁盘缓存", "偏好 · 存储与缓存", "查看图片缓存占用并设置容量", "图片 缓存 清理 磁盘 占用", HeikaIconRes.Storage),
    hit("storage", "清理图片缓存", "偏好 · 存储与缓存", "只清理可重新下载的图片", "清理 图片 缓存 释放空间", HeikaIconRes.Storage),
    hit("storage", "首页视频缓存", "偏好 · 存储与缓存", "查看并清理首页轮播视频缓存", "视频 缓存 轮播 首页 清理", HeikaIconRes.Video),
    hit("storage", "云端字体缓存", "偏好 · 存储与缓存", "查看并清理已下载云端字体", "字体 缓存 云端 下载 清理", HeikaIconRes.Font),
    hit("storage", "私聊本地保留", "偏好 · 存储与缓存", "自动保留私聊图片与文件及上限设置", "私聊 本地 保留 图片 文件 清理 上限 wifi", HeikaIconRes.Messages),
    hit("cache-capacity", "缓存容量", "偏好 · 存储与缓存", "256 MB 或 512 MB 上限", "缓存容量 上限 256 512 MB 磁盘", HeikaIconRes.Storage),
    hit("playback", "播放与音频", "偏好", "音量自动均衡与视频流静音偏好", "播放 音频 音量 均衡 响度 音乐 视频 静音", HeikaIconRes.VolumeOn),
    hit("playback", "音量自动均衡", "偏好 · 播放与音频", "统一音乐与视频响度，减少切篇忽大忽小", "音量 自动 均衡 响度 标准化 音乐 视频 忽大忽小 normalize", HeikaIconRes.VolumeOn),
    hit("playback", "进入视频流默认静音", "偏好 · 播放与音频", "记忆上次、默认静音或默认有声", "静音 有声 声音 视频流 默认 记忆 播放 mute", HeikaIconRes.VolumeOff),
    hit("downloads", "下载管理", "偏好", "查看、打开、分享或清理已下载文件", "下载 文件 安装包 apk 管理 仅wifi 保存 清理", HeikaIconRes.Download),
    // 个性化
    hit("decor-liquid-glass", "液态玻璃效果", "个性化", "预设、模糊、折射与悬浮质感", "液态玻璃 玻璃 材质 模糊 折射 透明度 预设 质感", HeikaIconRes.Magic),
    hit("decor-bg-hub", "背景装扮", "个性化", "全局、首页、发现、阅读与聊天背景", "背景 壁纸 场景 主题 全局 首页 发现 阅读 聊天", HeikaIconRes.Image),
    hit("decor-bar", "底栏装扮", "个性化", "底栏图标与样式", "底栏 导航栏 图标 样式 装扮", HeikaIconRes.Magic),
    hit("decor-card", "卡片装扮", "个性化", "内容卡片样式与边框", "卡片 装扮 样式 边框 外观", HeikaIconRes.Image),
    hit("decor-gallery", "创意工坊", "个性化", "浏览、投稿与安装装扮方案", "工坊 创意 装扮 投稿 主题 方案", HeikaIconRes.StarOutline),
    // 账号与安全 · 隐私与权限
    hit("privacy", "隐私与权限", "账号 · 账号与安全", "安全中心、可见性、私信与安全提醒", "隐私 权限 安全 黑名单 手机号 私信 收藏 链接 防护", HeikaIconRes.Privacy),
    hit("privacy", "安全中心", "账号 · 隐私与权限", "绑定或更换登录手机号", "安全中心 手机 手机号 绑定 更换 找回 登录", HeikaIconRes.Shield),
    hit("privacy", "公开我的收藏", "账号 · 隐私与权限", "其他人可在主页浏览你的收藏", "收藏 公开 主页 可见 隐私", HeikaIconRes.Privacy),
    hit("privacy", "作品仅自己可见", "账号 · 隐私与权限", "已发布作品设为仅自己可见", "作品 私密 仅自己 可见 隐私", HeikaIconRes.Privacy),
    hit("privacy-dm", "私聊接收范围", "账号 · 隐私与权限", "所有人、我关注的人、互相关注或关闭", "私聊 私信 接收 范围 所有人 关注 互相关注 关闭 消息", HeikaIconRes.Messages),
    hit("privacy", "陌生人消息请求", "账号 · 隐私与权限", "未互关用户首条消息进入请求区", "陌生人 消息 请求 私信 验证", HeikaIconRes.Messages),
    hit("privacy", "站外联系方式提醒", "账号 · 隐私与权限", "消息含手机号、微信、境外平台时提醒", "站外 联系方式 提醒 手机号 微信 平台", HeikaIconRes.Privacy),
    hit("privacy", "隐私信息提醒", "账号 · 隐私与权限", "发送或索要敏感信息前提醒", "隐私 信息 提醒 身份证 住址 银行卡 验证码", HeikaIconRes.Privacy),
    hit("privacy", "站外链接保护", "账号 · 隐私与权限", "打开站外链接前显示域名与风险提示", "站外 链接 保护 域名 风险 外链", HeikaIconRes.Shield),
    hit("privacy", "骚扰内容过滤", "账号 · 隐私与权限", "对辱骂、威胁类消息提示与举报", "骚扰 过滤 辱骂 威胁 举报 消息", HeikaIconRes.Privacy),
    hit("privacy", "加强隐私保护", "账号 · 隐私与权限", "轻提醒升级为中风险并隐藏分享摘要", "加强 隐私 保护 中风险 分享 摘要 提醒", HeikaIconRes.Shield),
    hit("privacy-blocked", "黑名单", "账号 · 隐私与权限", "查看并解除已屏蔽账号", "黑名单 屏蔽 拉黑 解除 账号", HeikaIconRes.Block),
    hit("network-access", "网络访问检测", "其他", "检测当前网络与站点连通性", "网络 检测 连接 诊断 域名 延迟 离线", HeikaIconRes.Globe),
    hit("about", "关于黑卡", "其他", "版本、项目链接、更新与意见反馈", "关于 版本 更新 反馈 意见 链接 项目 开源", HeikaIconRes.Info),
    hit("about", "意见反馈", "其他 · 关于黑卡", "反馈问题或改进建议", "反馈 意见 问题 建议 联系 客服", HeikaIconRes.Messages),
)

private val adminSettingsSearchHits = listOf(
    hit("admin", "管理员中心", "管理", "网页版控制台 · 内容审核与运营", "管理员 管理 后台 控制台 审核 运营 admin", HeikaIconRes.Admin),
)

fun searchSettings(query: String, adminAccess: Boolean): List<SettingsSearchHit> {
    val tokens = query.trim().lowercase().split(Regex("\\s+")).filter { it.isNotBlank() }
    if (tokens.isEmpty()) return emptyList()
    val source = if (adminAccess) allSettingsSearchHits + adminSettingsSearchHits else allSettingsSearchHits
    return source.filter { item ->
        val haystack = buildString {
            append(item.title).append(' ')
            append(item.group).append(' ')
            append(item.summary).append(' ')
            append(item.keywords)
        }.lowercase()
        tokens.all { haystack.contains(it) }
    }.sortedWith(
        compareByDescending<SettingsSearchHit> { item ->
            val title = item.title.lowercase()
            tokens.count { title.contains(it) }
        }.thenBy { it.title.length },
    )
}
