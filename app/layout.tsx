import type { Metadata, Viewport } from "next";
import { Public_Sans, Spectral } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const sans = Public_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const display = Spectral({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "MIT Central Library", template: "%s | MIT Library" },
  description: "Library of Mallabhum Institute of Technology. Browse books by department and course, reserve a copy and collect it at the library desk.",
  applicationName: "MIT Central Library",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "MIT Library", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f9" },
    { media: "(prefers-color-scheme: dark)", color: "#12141c" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${display.variable}`}>
      <head>
        {/* Applies the saved sidebar state before first paint, so a collapsed sidebar never flashes open */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("lms-sidebar-collapsed")==="1")document.documentElement.dataset.sidebar="collapsed"}catch(e){}` }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
