import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // 31-day CDN cache TTL prevents daily re-transformation of stable Supabase course covers
    minimumCacheTTL: 2678400,
    // Single modern format cuts transformations in half vs dual AVIF+WebP while keeping 32%-84% byte savings
    formats: ["image/webp"],
    // Tight responsive width ladder eliminates wasted 750/828/1200/1920/2048/3840px variants on cards
    deviceSizes: [640, 1080],
    imageSizes: [128, 384],
    qualities: [75],
    // Restrict optimizer strictly to public Supabase Storage catalog assets (blocks external quota abuse)
    remotePatterns: [
      {
        protocol: "https",
        hostname: "zuktarghyexwodqnnxlu.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/images/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000",
          },
        ],
      },
      {
        source: "/:asset(logo\\.png|logo\\.webp|stamp\\.webp|bimi-logo\\.svg|favicon\\.ico)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
