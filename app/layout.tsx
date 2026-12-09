import type { Metadata, Viewport } from "next";
import { Rubik, Heebo } from "next/font/google";
import "./tvos/globals.css";
import "./tvos/skin.css";
import "./academy.css";
import { he } from "@/lib/i18n/he";
import { Toaster } from "@/components/ui/toast";

// Same fonts, weights and variables as TV OS (tv-prod/tvos app/layout.tsx).
const rubik = Rubik({ subsets: ["hebrew", "latin"], weight: ["400", "500", "600"], variable: "--font-rubik", display: "swap" });
const heebo = Heebo({ subsets: ["hebrew", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-heebo", display: "swap" });

export const metadata: Metadata = {
  title: { default: he.brand.name, template: `%s · ${he.brand.name}` },
  description: "קורסים דיגיטליים של TV Production",
  icons: { icon: "/icon.png", apple: "/icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0C0E11" },
    { media: "(prefers-color-scheme: light)", color: "#F5F6F7" },
  ],
};

// מצב בהיר/כהה לפני הציור הראשון, כדי שלא יהבהב — זהה ל-TV OS (אותו מפתח localStorage)
const themeScript = `try{var t=localStorage.getItem('tvos-theme');if(t==='light')document.documentElement.dataset.theme='light';if(localStorage.getItem('tvos-look')==='old')document.documentElement.dataset.look='old'}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="he" dir="rtl" className={`${rubik.variable} ${heebo.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a href="#main" className="skip">{he.common.skipToContent}</a>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
