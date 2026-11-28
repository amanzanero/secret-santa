import type { Metadata } from "next";
import { Caveat, Courier_Prime, Nunito } from "next/font/google";
import "./globals.css";

const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin"] });
const caveat = Caveat({ variable: "--font-caveat", subsets: ["latin"] });
const courier = Courier_Prime({ variable: "--font-courier-prime", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "Secret Santa",
  description: "A family gift exchange.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${nunito.variable} ${caveat.variable} ${courier.variable}`}>
      <body>{children}</body>
    </html>
  );
}
