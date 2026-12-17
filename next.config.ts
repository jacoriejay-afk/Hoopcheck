import type { NextConfig } from "next";
import { appRecoveryPath } from "./lib/auth/password-recovery";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingIncludes: {
    "/api/share-card": ["./public/hoopcheck-logo.svg","./apps/mobile/assets/type/Barlow-Regular.ttf","./apps/mobile/assets/type/Barlow-SemiBold.ttf"],
    "/api/stripe/webhook/create-checkout": ["./lib/server/apple/certs/*.cer"],
    "/api/mobile/purchases/**/*": ["./lib/server/apple/certs/*.cer"],
    "/api/apple/**/*": ["./lib/server/apple/certs/*.cer"],
    "/api/membership": ["./lib/server/apple/certs/*.cer"],
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
        pathname: "/storage/v1/object/**",
      },
    ],
    minimumCacheTTL: 60 * 60 * 24,
  },
  async redirects() {
    return [
      { source: "/pricing", destination: "/membership", permanent: true },
      { source: "/alerts", destination: "/notifications", permanent: true },
    ];
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      { source: "/account/security", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "Cache-Control", value: "private, no-store, max-age=0" }, { key: "X-Robots-Tag", value: "noindex" }] },
      ...["/reset-password", appRecoveryPath].map(source => ({ source, headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Cache-Control", value: "no-store" },
        { key: "X-Robots-Tag", value: "noindex" },
      ] })),
    ];
  },
  async rewrites() {
    return [{ source: appRecoveryPath, destination: "/reset-password" }];
  },
};

export default nextConfig;
