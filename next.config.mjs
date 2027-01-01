/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  compress: false,
  poweredByHeader: false,
  images: { unoptimized: true },
  serverExternalPackages: ["alipay-sdk"],
  experimental: {
    optimizePackageImports: ["lucide-react", "@phosphor-icons/react", "motion"],
    // Keep dynamic RSC segments in the Client Router Cache for 60s so
    // returning from /videos, /explore/*, or /creator renders instantly without refetching.
    staleTimes: {
      dynamic: 60,
      static: 300,
    },
  },

  // 构建期的 ESLint 与类型检查在 2.78.22 的日志里单独占用了 183 秒
  // （"Linting and checking validity of types"，45.5s → 228.5s），
  // 而 scripts/deploy-release.sh 在进入构建之前已经执行过 `npx tsc --noEmit`，
  // 检查不通过会直接中止，根本走不到 docker build。这里再查一遍是重复劳动。
  //
  // ESLint 目前输出全部为 warning，不构成发布门禁。
  // 需要在构建时恢复严格检查：NEXT_BUILD_STRICT=1 docker build ...
  eslint: { ignoreDuringBuilds: process.env.NEXT_BUILD_STRICT !== "1" },
  typescript: { ignoreBuildErrors: process.env.NEXT_BUILD_STRICT !== "1" },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        source: "/_next/static/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/data/releases/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=300, stale-while-revalidate=86400" }],
      },
      {
        source: "/icons/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/images/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }],
      },
      {
        source: "/images/explore/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=604800" }],
      },
      {
        source: "/images/benefits/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=604800" }],
      },
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "public, max-age=0, must-revalidate" }],
      },
      {
        source: "/manifest.webmanifest",
        headers: [{ key: "Cache-Control", value: "public, max-age=0, must-revalidate" }],
      },
      {
        source: "/((?!_next/|api/|icons/|images/|data/|dl/|sw\\.js|manifest\\.webmanifest|favicon\\.ico).*)",
        headers: [{ key: "Cache-Control", value: "no-cache, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
