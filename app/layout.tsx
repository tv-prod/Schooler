import type { Metadata, Viewport } from "next";
import { Heebo, Rubik } from "next/font/google";
import "./globals.css";
import { he } from "@/lib/i18n/he";
import { Toaster } from "@/components/ui/toast";

const heebo = Heebo({ subsets: ["hebrew", "latin"], variable: "--font-heebo", display: "swap" });
const rubik = Rubik({ subsets: ["hebrew", "latin"], variable: "--font-rubik", display: "swap", weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: { default: he.brand.name, template: `%s · ${he.brand.name}` },
  description: "קורסים דיגיטליים של TV Production",
  robots: { index: false, follow: false },
  icons: { icon: "/logo-mark.svg" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0c0e11" },
    { media: "(prefers-color-scheme: light)", color: "#f3f4f7" },
  ],
};

/** Runs before paint so the stored theme never flashes (same approach as TV OS). */
const themeScript = `try{var t=localStorage.getItem("tv-theme");if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t)}}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="he" dir="rtl" data-theme="dark" className={`${heebo.variable} ${rubik.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a href="#main" className="skip-link">{he.common.skipToContent}</a>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
