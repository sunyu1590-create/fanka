import { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import ServiceWorkerRegistration from '../components/ServiceWorkerRegistration';
import InAppDialogHost from '../components/InAppDialogHost';
import NativeSessionBridge from '../components/NativeSessionBridge';
import LiteRuntimeBridge from '../components/LiteRuntimeBridge';
import ImageViewerHost from '../components/ImageViewerHost';
import NoticeCenterProvider from '../components/NoticeCenterProvider';
import IntentPrefetchBridge from '../components/IntentPrefetchBridge';
import NavHistoryTracker from '../components/NavHistoryTracker';
import './tokens.css';
import './style.css';
import './design-system.css';
import './skeletons.css';
import './chat2.css';
import './motion.css';
import './settings.css';
import './composer.css';
import './trust.css';
import './public-profile.css';
import './community-access.css';
import './profile.css';
import './decor.css';
import './drafts.css';
import './series.css';
import './home-banners.css';
import './series-cover.css';
import './reader.css';
import './lite.css';
import './phase2.css';
import './ads.css';
import './auth-v2.css';
import './apps-v3.css';
import './profile-v2.css';
import './captcha.css';
import './guest.css';
import './membership-support.css';
import './benefits.css';
import './growth.css';
import './explore-atelier.css';

export const metadata: Metadata = {
  applicationName: 'HEIKA',
  title: 'HEIKA',
  description: '从感兴趣的方向出发，发现每天精选的五张内容卡片。',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icons/heika-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/heika-48.png', sizes: '48x48', type: 'image/png' },
      { url: '/icons/heika-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/heika-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/icons/heika-32.png',
    apple: '/icons/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    title: 'HEIKA',
    statusBarStyle: 'default',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#101115',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  let supabaseOrigin = '';
  try {
    const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (raw) supabaseOrigin = new URL(raw).origin;
  } catch {
    supabaseOrigin = '';
  }

  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        {supabaseOrigin ? (
          <>
            <link rel="dns-prefetch" href={supabaseOrigin} />
            <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" />
          </>
        ) : null}
      </head>
      <body>
        <Script id="heika-preference-bootstrap" strategy="beforeInteractive">{`try {
          const stored = localStorage.getItem('heika-theme');
          const mode = stored === 'dark' || stored === 'light' || stored === 'system' ? stored : 'dark';
          // 「跟随系统」必须在这一步就解析成 light / dark：CSS 只有两套令牌，
          // 原样写 "system" 匹配不到任何一组，会回落到 :root 深色，浅色机器上先黑后白。
          const resolved = mode === 'system'
            ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
            : mode;
          document.documentElement.dataset.theme = resolved;
          document.documentElement.dataset.themeMode = mode;
          const meta = document.querySelector('meta[name="theme-color"]');
          if (meta) meta.setAttribute('content', resolved === 'light' ? '#F6F5F1' : '#101115');
          const font = localStorage.getItem('heika-font');
          if (font === 'oppo' || font === 'system') document.documentElement.dataset.font = font;
          // APP 专属嵌入模式：URL 带 ?app=1 / ?from=app 或同会话已标记时，首帧即隐藏网页底栏防闪烁。
          try {
            const qs = new URLSearchParams(window.location.search);
            const fromAppParam = qs.get('app') === '1' || qs.get('from') === 'app';
            if (fromAppParam) {
              sessionStorage.setItem('__heika_app_embed_mode', '1');
              document.documentElement.dataset.appEmbed = '1';
            } else if (sessionStorage.getItem('__heika_app_embed_mode') === '1') {
              document.documentElement.dataset.appEmbed = '1';
            }
          } catch {}
          // Motion 2.0：首屏同步写入动效设置，避免设置晚一帧生效导致闪烁。
          try {
            const raw = localStorage.getItem('heika-motion-v2');
            const saved = raw ? JSON.parse(raw) : {};
            const mode = ['enhanced','standard','lite','reduce'].includes(saved.mode) ? saved.mode : 'standard';
            const speed = ['fast','standard','calm'].includes(saved.speed) ? saved.speed : 'standard';
            const scale = speed === 'fast' ? .78 : speed === 'calm' ? 1.28 : 1;
            const bloom = typeof saved.pressBloom === 'number' && Number.isFinite(saved.pressBloom) ? Math.max(0, Math.min(1.6, saved.pressBloom)) : 1;
            const root = document.documentElement;
            root.dataset.motionMode = mode;
            root.dataset.motionSpeed = speed;
            root.dataset.motionGlass = saved.glass === false ? 'off' : 'on';
            root.dataset.motionRefresh = saved.highRefresh === true ? 'high' : 'standard';
            root.dataset.pressBloom = bloom <= 0.01 ? 'off' : 'on';
            root.style.setProperty('--motion-scale', String(mode === 'reduce' ? Math.min(scale, .35) : mode === 'lite' ? Math.min(scale, .85) : scale));
            root.style.setProperty('--press-bloom', String(bloom));
          } catch {}
        } catch {}`}</Script>
        <NoticeCenterProvider>
          {children}
          <NativeSessionBridge />
          <LiteRuntimeBridge />
          <InAppDialogHost />
          <ImageViewerHost />
          <IntentPrefetchBridge />
          <Suspense fallback={null}><NavHistoryTracker /></Suspense>
          <ServiceWorkerRegistration />
        </NoticeCenterProvider>
      </body>
    </html>
  );
}
