"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { goBack } from "@/lib/nav-history";
import { HeikaPageMotion } from "@/components/motion/HeikaMotion";
import { ArrowLeft, ChevronDown, ExternalLink, Search, Sparkles, X } from "lucide-react";

type LicenseCategory =
  | "Web 核心"
  | "媒体与渲染"
  | "动效与图标"
  | "工具与算法"
  | "Android 原生"
  | "桌面端 Tauri"
  | "字体与素材";

type FilterOption = "全部" | LicenseCategory;

interface OpenSourceEntry {
  name: string;
  version: string;
  license: string;
  category: LicenseCategory;
  role: string;
  copyright: string;
  note: string;
  url?: string;
}

const CATEGORY_ORDER: FilterOption[] = [
  "全部",
  "Web 核心",
  "媒体与渲染",
  "动效与图标",
  "工具与算法",
  "Android 原生",
  "桌面端 Tauri",
  "字体与素材",
];

const MIT_NOTE =
  "允许在保留原始版权声明与许可声明的前提下自由使用、复制、修改、合并、发布、分发与再许可。软件按“原样”提供，不附带任何明示或暗示的担保。";
const APACHE_NOTE =
  "允许商业与个人使用、修改与分发，须保留版权与 Apache-2.0 许可声明并在修改文件中注明变更；本协议同时授予相关专利许可。";
const ISC_NOTE =
  "允许在保留版权声明与许可声明的前提下，用于任何目的的复制、修改与分发，不附带任何担保。";
const MPL_NOTE =
  "弱著佐权许可协议：可与闭源或其它许可项目共同使用与分发；若直接修改该库自身源代码文件，须按 MPL-2.0 公开修改后的对应文件。";
const DUAL_RUST_NOTE =
  "采用 Apache-2.0 与 MIT 双重许可，用户与开发者可任选其一遵守，通常在保留版权与许可文本后即可安全集成与分发。";

const OPEN_SOURCE_ENTRIES: OpenSourceEntry[] = [
  // Web 核心（版本号源自 package.json / node_modules）
  {
    name: "Next.js",
    version: "15.5.28",
    license: "MIT",
    category: "Web 核心",
    role: "全栈 React 框架，驱动 App Router、服务端渲染与 API 路由。",
    copyright: "Copyright (c) Vercel, Inc.",
    note: MIT_NOTE,
    url: "https://github.com/vercel/next.js",
  },
  {
    name: "React",
    version: "19.3.1",
    license: "MIT",
    category: "Web 核心",
    role: "构建声明式组件树与并发交互界面的核心 UI 库。",
    copyright: "Copyright (c) Meta Platforms, Inc. and affiliates.",
    note: MIT_NOTE,
    url: "https://github.com/facebook/react",
  },
  {
    name: "React DOM",
    version: "19.3.1",
    license: "MIT",
    category: "Web 核心",
    role: "负责 React 组件在浏览器 DOM 与服务端流式渲染中的挂载与更新。",
    copyright: "Copyright (c) Meta Platforms, Inc. and affiliates.",
    note: MIT_NOTE,
    url: "https://github.com/facebook/react",
  },
  {
    name: "@supabase/supabase-js",
    version: "2.118.0",
    license: "MIT",
    category: "Web 核心",
    role: "连接自托管 Supabase 数据库、对象存储、身份认证与 Realtime 通道。",
    copyright: "Copyright (c) Supabase, Inc.",
    note: MIT_NOTE,
    url: "https://github.com/supabase/supabase-js",
  },

  // 媒体与渲染
  {
    name: "hls.js",
    version: "1.7.5",
    license: "Apache-2.0",
    category: "媒体与渲染",
    role: "在不支持原生 HLS 的浏览器中提供自适应码率视频流播放。",
    copyright: "Copyright (c) video-dev contributors.",
    note: APACHE_NOTE,
    url: "https://github.com/video-dev/hls.js",
  },
  {
    name: "mediabunny",
    version: "1.66.8",
    license: "MPL-2.0",
    category: "媒体与渲染",
    role: "浏览器端音视频容器解析与轻量媒体处理工具。",
    copyright: "Copyright (c) Vanilagy and contributors.",
    note: MPL_NOTE,
    url: "https://github.com/Vanilagy/mediabunny",
  },
  {
    name: "sharp",
    version: "0.35.5",
    license: "Apache-2.0",
    category: "媒体与渲染",
    role: "服务端高性能图片缩放、格式转换与缩略图生成引擎。",
    copyright: "Copyright (c) Lovell Fuller and contributors.",
    note: APACHE_NOTE,
    url: "https://github.com/lovell/sharp",
  },
  {
    name: "Three.js",
    version: "0.180.0",
    license: "MIT",
    category: "媒体与渲染",
    role: "驱动卡片三维光影质感与 WebGL 交互视觉效果。",
    copyright: "Copyright (c) three.js authors.",
    note: MIT_NOTE,
    url: "https://github.com/mrdoob/three.js",
  },
  {
    name: "KaTeX",
    version: "0.16.11",
    license: "MIT",
    category: "媒体与渲染",
    role: "高速精准渲染文章与卡片中的 LaTeX 数学公式。",
    copyright: "Copyright (c) Khan Academy.",
    note: MIT_NOTE,
    url: "https://github.com/KaTeX/KaTeX",
  },
  {
    name: "Mermaid",
    version: "11.17.2",
    license: "MIT",
    category: "媒体与渲染",
    role: "将文本语法动态渲染为流程图、时序图等结构化图表。",
    copyright: "Copyright (c) Knut Sveidqvist and Mermaid contributors.",
    note: MIT_NOTE,
    url: "https://github.com/mermaid-js/mermaid",
  },

  // 动效与图标
  {
    name: "Motion",
    version: "15.0.3",
    license: "MIT",
    category: "动效与图标",
    role: "提供弹簧物理、手势与页面切换等细腻动效原语。",
    copyright: "Copyright (c) Motion Division.",
    note: MIT_NOTE,
    url: "https://github.com/motiondivision/motion",
  },
  {
    name: "Lucide React",
    version: "0.468.0",
    license: "ISC",
    category: "动效与图标",
    role: "黑卡全站通用的轻量线性 SVG 图标系统。",
    copyright: "Copyright (c) Lucide Contributors.",
    note: ISC_NOTE,
    url: "https://github.com/lucide-icons/lucide",
  },
  {
    name: "@phosphor-icons/react",
    version: "2.1.10",
    license: "MIT",
    category: "动效与图标",
    role: "管理后台（Admin Pro）统一的多字重矢量图标家族。",
    copyright: "Copyright (c) Phosphor Icons.",
    note: MIT_NOTE,
    url: "https://github.com/phosphor-icons/react",
  },

  // 工具与算法
  {
    name: "@orama/orama",
    version: "3.1.18",
    license: "Apache-2.0",
    category: "工具与算法",
    role: "前端与服务端通用的轻量全文检索引擎。",
    copyright: "Copyright (c) OramaSearch Inc.",
    note: APACHE_NOTE,
    url: "https://github.com/oramasearch/orama",
  },
  {
    name: "pinyin-pro",
    version: "3.29.5",
    license: "MIT",
    category: "工具与算法",
    role: "中文拼音转换与首字母检索匹配算法支持。",
    copyright: "Copyright (c) zh-lx.",
    note: MIT_NOTE,
    url: "https://github.com/zh-lx/pinyin-pro",
  },
  {
    name: "qrcode",
    version: "1.5.4",
    license: "MIT",
    category: "工具与算法",
    role: "生成分享卡片、跨端登录与下载链接二维码。",
    copyright: "Copyright (c) Ryan Day (soldair).",
    note: MIT_NOTE,
    url: "https://github.com/soldair/node-qrcode",
  },

  // Android 原生（版本号源自 android-native/*/build.gradle.kts）
  {
    name: "Kotlin",
    version: "2.1.20",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "Android 原生客户端主力开发语言与编译器插件。",
    copyright: "Copyright (c) JetBrains s.r.o. and Kotlin Programming Language contributors.",
    note: APACHE_NOTE,
    url: "https://github.com/JetBrains/kotlin",
  },
  {
    name: "Jetpack Compose BOM",
    version: "2025.05.01",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "声明式原生界面工具包（UI / Foundation / Material 3）。",
    copyright: "Copyright (c) The Android Open Source Project.",
    note: APACHE_NOTE,
    url: "https://github.com/androidx/androidx",
  },
  {
    name: "AndroidX Core KTX",
    version: "1.16.0",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "提供 Android 系统 API 的 Kotlin 扩展与向后兼容封装。",
    copyright: "Copyright (c) The Android Open Source Project.",
    note: APACHE_NOTE,
    url: "https://github.com/androidx/androidx",
  },
  {
    name: "AndroidX Activity Compose",
    version: "1.10.1",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "在 Activity 中承载 Compose 界面并适配边到边显示与返回手势。",
    copyright: "Copyright (c) The Android Open Source Project.",
    note: APACHE_NOTE,
    url: "https://github.com/androidx/androidx",
  },
  {
    name: "AndroidX Lifecycle",
    version: "2.9.0",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "生命周期感知组件、ViewModel 与 Compose 状态绑定。",
    copyright: "Copyright (c) The Android Open Source Project.",
    note: APACHE_NOTE,
    url: "https://github.com/androidx/androidx",
  },
  {
    name: "AndroidX Navigation Compose",
    version: "2.9.0",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "管理原生客户端多模块页面栈与深层链接路由。",
    copyright: "Copyright (c) The Android Open Source Project.",
    note: APACHE_NOTE,
    url: "https://github.com/androidx/androidx",
  },
  {
    name: "AndroidX Room",
    version: "2.7.1",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "SQLite 持久化抽象层，用于离线缓存与本地数据存储。",
    copyright: "Copyright (c) The Android Open Source Project.",
    note: APACHE_NOTE,
    url: "https://github.com/androidx/androidx",
  },
  {
    name: "AndroidX Paging 3",
    version: "3.3.6",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "支撑信息流与评论列表的高性能分页加载。",
    copyright: "Copyright (c) The Android Open Source Project.",
    note: APACHE_NOTE,
    url: "https://github.com/androidx/androidx",
  },
  {
    name: "AndroidX DataStore",
    version: "1.1.7",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "异步、安全的本地偏好设置存储。",
    copyright: "Copyright (c) The Android Open Source Project.",
    note: APACHE_NOTE,
    url: "https://github.com/androidx/androidx",
  },
  {
    name: "AndroidX Core SplashScreen",
    version: "1.0.1",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "统一的 Android 启动画面兼容与平滑过渡。",
    copyright: "Copyright (c) The Android Open Source Project.",
    note: APACHE_NOTE,
    url: "https://github.com/androidx/androidx",
  },
  {
    name: "AndroidX ExifInterface",
    version: "1.3.7",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "读取与纠正拍摄图片的 EXIF 方向与元信息。",
    copyright: "Copyright (c) The Android Open Source Project.",
    note: APACHE_NOTE,
    url: "https://github.com/androidx/androidx",
  },
  {
    name: "AndroidX Media3",
    version: "1.4.1",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "包含 ExoPlayer、HLS 解码、UI 与视频转码压缩（Transformer）。",
    copyright: "Copyright (c) The Android Open Source Project.",
    note: APACHE_NOTE,
    url: "https://github.com/androidx/media",
  },
  {
    name: "Hilt (Dagger)",
    version: "2.56.2",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "基于 Dagger 的编译期依赖注入框架。",
    copyright: "Copyright (c) Google LLC.",
    note: APACHE_NOTE,
    url: "https://github.com/google/dagger",
  },
  {
    name: "AndroidX Hilt Navigation Compose",
    version: "1.2.0",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "在 Compose 导航图中按作用域注入 ViewModel。",
    copyright: "Copyright (c) The Android Open Source Project.",
    note: APACHE_NOTE,
    url: "https://github.com/androidx/androidx",
  },
  {
    name: "KSP",
    version: "2.1.20-1.0.32",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "Kotlin 符号处理工具，用于 Room 与 Hilt 编译期代码生成。",
    copyright: "Copyright (c) Google LLC.",
    note: APACHE_NOTE,
    url: "https://github.com/google/ksp",
  },
  {
    name: "Retrofit",
    version: "2.11.0",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "类型安全的 HTTP 接口声明与网络请求客户端。",
    copyright: "Copyright (c) Square, Inc.",
    note: APACHE_NOTE,
    url: "https://github.com/square/retrofit",
  },
  {
    name: "OkHttp",
    version: "4.12.0",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "连接池管理、HTTP/2 传输与图片/接口底层网络引擎。",
    copyright: "Copyright (c) Square, Inc.",
    note: APACHE_NOTE,
    url: "https://github.com/square/okhttp",
  },
  {
    name: "Kotlinx Coroutines",
    version: "1.10.2",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "结构化并发协程与异步数据流（Flow）支持。",
    copyright: "Copyright (c) JetBrains s.r.o.",
    note: APACHE_NOTE,
    url: "https://github.com/Kotlin/kotlinx.coroutines",
  },
  {
    name: "Coil 3",
    version: "3.2.0",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "专为 Compose 设计的 Kotlin 异步图片加载与内存/磁盘缓存库。",
    copyright: "Copyright (c) Coil Contributors.",
    note: APACHE_NOTE,
    url: "https://github.com/coil-kt/coil",
  },
  {
    name: "Haze",
    version: "1.6.10",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "为导航栏、悬浮卡片提供实时高斯模糊毛玻璃背景。",
    copyright: "Copyright (c) Chris Banes.",
    note: APACHE_NOTE,
    url: "https://github.com/chrisbanes/haze",
  },
  {
    name: "ZXing Core",
    version: "3.5.3",
    license: "Apache-2.0",
    category: "Android 原生",
    role: "原生端二维码编码与识别核心算法。",
    copyright: "Copyright (c) ZXing authors.",
    note: APACHE_NOTE,
    url: "https://github.com/zxing/zxing",
  },

  // 桌面端 Tauri（版本号源自 desktop-tauri/src-tauri/Cargo.toml 与 Cargo.lock）
  {
    name: "Tauri",
    version: "2.13.1",
    license: "Apache-2.0 / MIT",
    category: "桌面端 Tauri",
    role: "基于系统 WebView 与 Rust 的轻量 Windows 桌面端运行时。",
    copyright: "Copyright (c) Tauri Programme within The Commons Conservancy.",
    note: DUAL_RUST_NOTE,
    url: "https://github.com/tauri-apps/tauri",
  },
  {
    name: "tauri-build",
    version: "2.8.1",
    license: "Apache-2.0 / MIT",
    category: "桌面端 Tauri",
    role: "桌面端编译期资源打包、权限清单生成与构建脚本支持。",
    copyright: "Copyright (c) Tauri Programme within The Commons Conservancy.",
    note: DUAL_RUST_NOTE,
    url: "https://github.com/tauri-apps/tauri",
  },
  {
    name: "tauri-plugin-single-instance",
    version: "2.5.5",
    license: "Apache-2.0 / MIT",
    category: "桌面端 Tauri",
    role: "确保桌面端仅运行单个实例并唤起已有主窗口。",
    copyright: "Copyright (c) Tauri Programme within The Commons Conservancy.",
    note: DUAL_RUST_NOTE,
    url: "https://github.com/tauri-apps/plugins-workspace",
  },
  {
    name: "tauri-plugin-window-state",
    version: "2.5.1",
    license: "Apache-2.0 / MIT",
    category: "桌面端 Tauri",
    role: "自动记忆与恢复窗口尺寸、位置与最大化状态。",
    copyright: "Copyright (c) Tauri Programme within The Commons Conservancy.",
    note: DUAL_RUST_NOTE,
    url: "https://github.com/tauri-apps/plugins-workspace",
  },
  {
    name: "tauri-plugin-opener",
    version: "2.7.3",
    license: "Apache-2.0 / MIT",
    category: "桌面端 Tauri",
    role: "安全调用系统默认浏览器或关联应用打开外部链接与文件。",
    copyright: "Copyright (c) Tauri Programme within The Commons Conservancy.",
    note: DUAL_RUST_NOTE,
    url: "https://github.com/tauri-apps/plugins-workspace",
  },
  {
    name: "tauri-plugin-global-shortcut",
    version: "2.4.1",
    license: "Apache-2.0 / MIT",
    category: "桌面端 Tauri",
    role: "支持系统级全局快捷键唤出与隐藏桌面客户端。",
    copyright: "Copyright (c) Tauri Programme within The Commons Conservancy.",
    note: DUAL_RUST_NOTE,
    url: "https://github.com/tauri-apps/plugins-workspace",
  },
  {
    name: "tauri-plugin-autostart",
    version: "2.7.0",
    license: "Apache-2.0 / MIT",
    category: "桌面端 Tauri",
    role: "提供可选的开机自启动系统集成。",
    copyright: "Copyright (c) Tauri Programme within The Commons Conservancy.",
    note: DUAL_RUST_NOTE,
    url: "https://github.com/tauri-apps/plugins-workspace",
  },
  {
    name: "tauri-plugin-notification",
    version: "2.8.1",
    license: "Apache-2.0 / MIT",
    category: "桌面端 Tauri",
    role: "推送 Windows 原生桌面通知提醒。",
    copyright: "Copyright (c) Tauri Programme within The Commons Conservancy.",
    note: DUAL_RUST_NOTE,
    url: "https://github.com/tauri-apps/plugins-workspace",
  },
  {
    name: "@tauri-apps/cli",
    version: "^2.5.0",
    license: "Apache-2.0 / MIT",
    category: "桌面端 Tauri",
    role: "桌面端本地开发调试、应用打包与安装包构建命令行工具。",
    copyright: "Copyright (c) Tauri Programme within The Commons Conservancy.",
    note: DUAL_RUST_NOTE,
    url: "https://github.com/tauri-apps/tauri",
  },
  {
    name: "serde & serde_json",
    version: "1.0.230 / 1.0.157",
    license: "MIT / Apache-2.0",
    category: "桌面端 Tauri",
    role: "Rust 端高效数据结构与 JSON 配置/IPC 序列化框架。",
    copyright: "Copyright (c) Erick Tryzelaar and David Tolnay.",
    note: DUAL_RUST_NOTE,
    url: "https://github.com/serde-rs/serde",
  },
  {
    name: "sha2",
    version: "0.10.9",
    license: "MIT / Apache-2.0",
    category: "桌面端 Tauri",
    role: "安装包更新校验与摘要计算（SHA-256）。",
    copyright: "Copyright (c) RustCrypto Developers.",
    note: DUAL_RUST_NOTE,
    url: "https://github.com/RustCrypto/hashes",
  },
  {
    name: "url",
    version: "2.5.9",
    license: "MIT / Apache-2.0",
    category: "桌面端 Tauri",
    role: "遵循 WHATWG 标准的 URL 解析与导航白名单安全校验。",
    copyright: "Copyright (c) The rust-url developers.",
    note: DUAL_RUST_NOTE,
    url: "https://github.com/servo/rust-url",
  },

  // 字体与素材 / 规范参考
  {
    name: "LXGW WenKai (霞鹜文楷)",
    version: "1.7.0 (Webfont)",
    license: "OFL-1.1",
    category: "字体与素材",
    role: "探索中心海报工坊与盲盒引言的默认手写文楷字体（通过 jsDelivr Webfont 按需加载，未随包再分发字库文件）。",
    copyright: "Copyright (c) 2020-2024 LXGW (lxgw).",
    note: "遵循 SIL Open Font License 1.1 协议，允许免费商用与网页嵌入，禁止单独出售字体文件。",
    url: "https://github.com/lxgw/LxgwWenKai",
  },
  {
    name: "Noto Serif SC (思源宋体)",
    version: "Google Fonts / Loli 镜像",
    license: "OFL-1.1",
    category: "字体与素材",
    role: "探索中心海报工坊「书刊宋体」预设与标题展示衬线字体（按需加载，未随包再分发字库文件）。",
    copyright: "Copyright (c) Adobe / Google.",
    note: "遵循 SIL Open Font License 1.1 协议，允许免费商用与网页嵌入。",
    url: "https://github.com/notofonts/noto-cjk",
  },
  {
    name: "OPPO Sans 4.0",
    version: "本地字体调用",
    license: "OPPO Sans License",
    category: "字体与素材",
    role: "用户可在「字体设置」中切换；仅通过 local() 读取设备已安装字体，未安装时自动回退系统字体。",
    copyright: "Copyright (c) OPPO.",
    note: "OPPO Sans 字体版权归 OPPO 所有，黑卡仅在 CSS 字体栈中按用户选择调用系统本地已安装字库，未随包再分发字体文件。",
    url: "https://www.coloros.com/index/newsDetail?id=72",
  },
  {
    name: "IconPark",
    version: "设计规范参考",
    license: "Apache-2.0",
    category: "字体与素材",
    role: "应用中心与功能模块的线性图标视觉比例及语义规范参考。",
    copyright: "Copyright (c) ByteDance.",
    note: APACHE_NOTE,
    url: "https://github.com/bytedance/IconPark",
  },
  {
    name: "Konsta UI",
    version: "交互规范参考",
    license: "MIT",
    category: "字体与素材",
    role: "网页端与管理后台 iOS HIG 开关及按钮按压微反馈规范参考。",
    copyright: "Copyright (c) Vladimir Kharlampidi.",
    note: MIT_NOTE,
    url: "https://github.com/konstaui/konsta",
  },
];

function getLicenseBadgeClass(license: string): string {
  if (license.includes("MPL")) return "license-badge license-badge-mpl";
  if (license.includes("ISC")) return "license-badge license-badge-isc";
  if (license.includes("Apache")) return "license-badge license-badge-apache";
  if (license.includes("OPPO")) return "license-badge license-badge-font";
  return "license-badge license-badge-mit";
}

export default function LicensesClient() {
  const router = useRouter();
  const [activeCategory, setActiveCategory] = useState<FilterOption>("全部");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { 全部: OPEN_SOURCE_ENTRIES.length };
    for (const item of OPEN_SOURCE_ENTRIES) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, []);

  const uniqueLicensesCount = useMemo(
    () => new Set(OPEN_SOURCE_ENTRIES.map((item) => item.license)).size,
    [],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return OPEN_SOURCE_ENTRIES.filter((item) => {
      if (activeCategory !== "全部" && item.category !== activeCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.version.toLowerCase().includes(q) ||
        item.license.toLowerCase().includes(q) ||
        item.role.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [activeCategory, query]);

  const grouped = useMemo(() => {
    const map = new Map<LicenseCategory, OpenSourceEntry[]>();
    for (const item of filtered) {
      const bucket = map.get(item.category);
      if (bucket) bucket.push(item);
      else map.set(item.category, [item]);
    }
    return CATEGORY_ORDER.filter((cat): cat is LicenseCategory => cat !== "全部" && map.has(cat)).map(
      (category) => ({
        category,
        items: map.get(category)!,
      }),
    );
  }, [filtered]);

  const handleBack = () => {
    goBack(router, "/", { dir: "pop" });
  };

  const toggleExpand = (key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="licenses-shell">
      <div className="licenses-container">
        <header className="licenses-topbar">
          <button type="button" className="licenses-back" onClick={handleBack} aria-label="返回上一页">
            <ArrowLeft size={16} strokeWidth={2} />
            <span>返回</span>
          </button>
          <span className="licenses-eyebrow">HEIKA · OPEN SOURCE</span>
        </header>

        <HeikaPageMotion variant="push">
        <section className="licenses-hero">
          <h1>开源致谢与许可</h1>
          <p className="licenses-subtitle">
            共收录 <strong>{OPEN_SOURCE_ENTRIES.length}</strong> 项开源组件与规范参考，涵盖{" "}
            <strong>{CATEGORY_ORDER.length - 1}</strong> 大平台与领域、{" "}
            <strong>{uniqueLicensesCount}</strong> 类许可声明。所有版本号均与仓库依赖清单保持一致。
          </p>
        </section>

        <section className="licenses-controls" aria-label="筛选与搜索">
          <div className="licenses-search-wrap">
            <Search size={16} className="licenses-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="licenses-search-input"
              placeholder="搜索库名、用途、版本号或协议（如 Apache、Compose、Tauri）"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="搜索开源组件"
            />
            {query ? (
              <button
                type="button"
                className="licenses-search-clear"
                onClick={() => setQuery("")}
                aria-label="清空搜索"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>

          <div className="licenses-pills" role="tablist" aria-label="分类筛选">
            {CATEGORY_ORDER.map((category) => {
              const active = activeCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`licenses-pill${active ? " is-active" : ""}`}
                  onClick={() => setActiveCategory(category)}
                >
                  <span>{category}</span>
                  <span className="licenses-pill-count">{categoryCounts[category] || 0}</span>
                </button>
              );
            })}
          </div>
        </section>

        <main className="licenses-content">
          {grouped.length === 0 ? (
            <div className="licenses-empty">
              <p>未找到与 “{query}” 匹配的开源组件。</p>
              <button
                type="button"
                className="licenses-reset-btn"
                onClick={() => {
                  setQuery("");
                  setActiveCategory("全部");
                }}
              >
                重置筛选条件
              </button>
            </div>
          ) : (
            grouped.map(({ category, items }) => (
              <section key={category} className="licenses-group">
                <div className="licenses-group-head">
                  <h2>{category}</h2>
                  <span>{items.length} 项</span>
                </div>
                <div className="licenses-grid">
                  {items.map((item) => {
                    const cardKey = `${item.category}:${item.name}`;
                    const isOpen = Boolean(expanded[cardKey]);
                    return (
                      <article key={cardKey} className="license-card">
                        <div className="license-card-top">
                          <div className="license-card-title-wrap">
                            <h3>{item.name}</h3>
                            <span className="license-version">{item.version}</span>
                          </div>
                          <span className={getLicenseBadgeClass(item.license)}>{item.license}</span>
                        </div>

                        <p className="license-role">{item.role}</p>

                        <div className="license-card-actions">
                          <button
                            type="button"
                            className="license-toggle"
                            aria-expanded={isOpen}
                            onClick={() => toggleExpand(cardKey)}
                          >
                            <span>{isOpen ? "收起声明" : "查看版权与许可"}</span>
                            <ChevronDown size={14} className={isOpen ? "is-rotated" : ""} />
                          </button>

                          {item.url ? (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="license-repo-link"
                            >
                              <span>上游仓库</span>
                              <ExternalLink size={12} />
                            </a>
                          ) : null}
                        </div>

                        {isOpen ? (
                          <div className="license-details">
                            <p className="license-copyright">{item.copyright}</p>
                            <p className="license-note">{item.note}</p>
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </main>

        <section className="licenses-acknowledgement" aria-label="特别致谢">
          <div className="licenses-ack-head">
            <Sparkles size={16} />
            <h2>致谢</h2>
          </div>
          <p>
            黑卡 HEIKA 谨向 <strong>OPPO Sans 4.0</strong> 字体团队、<strong>Lucide</strong>、
            <strong>IconPark</strong> 与 <strong>Phosphor Icons</strong> 图标社区，以及所有在 GitHub、
            AndroidX、Rust 与 Web 生态中无私分享代码与文档的开源贡献者致以诚挚感谢。正是你们的持续打磨，
            让个人开发者能够专注于打磨阅读与探索本身。
          </p>
          <p className="licenses-ack-meta">
            如发现许可声明或版本信息遗漏、笔误，欢迎在应用内「意见反馈」告知我们，我们会尽快核对更新。
          </p>
        </section>
        </HeikaPageMotion>
      </div>
    </div>
  );
}
