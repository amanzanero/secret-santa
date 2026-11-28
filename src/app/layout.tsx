import type { Metadata } from "next";
import { Caveat, Courier_Prime, Nunito } from "next/font/google";
import { SITE_NAME, TAGLINE } from "@/lib/brand";
import { siteUrl } from "@/server/context";
import "./globals.css";

const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin"] });
const caveat = Caveat({ variable: "--font-caveat", subsets: ["latin"] });
const courier = Courier_Prime({ variable: "--font-courier-prime", subsets: ["latin"], weight: ["400", "700"] });

// One generic link preview for every page. Don't add per-member or per-group metadata: it would
// put names into chat previews. The images come from opengraph-image, twitter-image and apple-icon.
export async function generateMetadata(): Promise<Metadata> {
  const base = await siteUrl();
  return {
    // Preview fetchers need absolute image URLs.
    metadataBase: new URL(base),
    title: SITE_NAME,
    description: TAGLINE,
    openGraph: { siteName: SITE_NAME, type: "website", title: SITE_NAME, description: TAGLINE },
    twitter: { card: "summary_large_image", title: SITE_NAME, description: TAGLINE },
    // Next leaves file-convention icon hrefs root-relative unless we set them here.
    icons: { apple: `${base}/apple-icon` },
    robots: { index: false, follow: false },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${nunito.variable} ${caveat.variable} ${courier.variable}`}>
      <body>{children}</body>
    </html>
  );
}
