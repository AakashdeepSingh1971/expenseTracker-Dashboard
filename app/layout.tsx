import "./index.css";
import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import AppProviders from "@/providers/AppProviders";

const sans = Schibsted_Grotesk({ subsets: ["latin", "latin-ext"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Ledgerly: private expense tracker", template: "%s · Ledgerly" },
  description:
    "Track personal spending on your own device and split group costs with end-to-end encryption. Works offline, installs like an app.",
  applicationName: "Ledgerly",
  appleWebApp: { capable: true, title: "Ledgerly", statusBarStyle: "default" },
  icons: { icon: "/icon.svg", apple: "/icons/apple-touch-icon" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F7FB" },
    { media: "(prefers-color-scheme: dark)", color: "#0E1220" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={sans.variable} suppressHydrationWarning>
      <body className="min-h-dvh font-sans">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
