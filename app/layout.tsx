import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

import LayoutWrapper from "@/components/LayoutWrapper";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

import { siteUrl as SITE_URL } from "@/lib/site";
// Points to your high-res square icon to fix the zoomed look in Google Search
const LOGO_URL = `${SITE_URL}/images/icon.png`; 
// Keep a horizontal 1200x630 image here for Facebook/Twitter cards
const OG_IMAGE_URL = `${SITE_URL}/logo.png`; 

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),

  title: { template: "%s | GyanHub", default: "GyanHub" },
  description: "Engineering and technical training in Nepal.",
  authors: [{ name: "GyanHub Team" }],

  // FIXED: The local, high-res icon configuration
  icons: {
    icon: [
      { url: "/images/favicon.ico" },
      { url: "/images/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/images/icon.png", sizes: "512x512", type: "image/png" }, 
    ],
    apple: [
      { url: "/images/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  
  manifest: "/images/site.webmanifest",

  openGraph: {
    // RESTORED: Slogan in OpenGraph title
    title: "GyanHub",
    description:
      "Explore engineering and technical courses at GyanHub.",
    url: SITE_URL,
    siteName: "GyanHub",
    images: [
      {
        url: OG_IMAGE_URL,
        width: 1200,
        height: 630,
        alt: "GyanHub Logo",
      },
    ],
    locale: "en_US",
    type: "website",
  },

  twitter: {
    card: "summary_large_image",
    title: "GyanHub",
    description:
      "Expert-led technical training and student-tutor matching.",
    images: [OG_IMAGE_URL],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light",
  themeColor: "#F7F9FC",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "GyanHub",
    url: SITE_URL,
    logo: LOGO_URL,
  };

  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "GyanHub",
    url: SITE_URL,
  };

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} light`}
      style={{ colorScheme: "light" }}
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content="light only" />

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationSchema),
          }}
        />

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(websiteSchema),
          }}
        />
      </head>

    
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-[#F7F9FC] text-[#111827] min-h-screen flex flex-col overflow-x-clip`}
      >
        <LayoutWrapper>
          {children}
        </LayoutWrapper>
      </body>
    </html>
  );
}