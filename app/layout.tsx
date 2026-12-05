import type { Metadata, Viewport } from "next";
import { I18nProvider } from "@/components/I18nProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "QingDock-统一云存储与文件协作平台",
  description: "QingDock 统一云存储与文件协作平台",
  icons: {
    icon: [{ url: "/icon.png", type: "image/png", sizes: "256x256" }],
    apple: [{ url: "/apple-icon.png", type: "image/png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

const themeInitScript = `
(() => {
  try {
    const key = "r2_admin_theme_v1";
    const languageKey = "r2_admin_interface_language_v1";
    const stored = localStorage.getItem(key);
    const mode = stored === "light" || stored === "dark" || stored === "system" ? stored : "system";
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = mode === "dark" || (mode === "system" && prefersDark);
    const userAgent = navigator.userAgent || "";
    const isAppleSystem = /Macintosh|iPhone|iPad|iPod/i.test(userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    document.documentElement.classList.toggle("dark", isDark);
    document.documentElement.classList.toggle("r2-apple-font", isAppleSystem);
    const storedLanguage = localStorage.getItem(languageKey);
    const supportedLanguages = ["zh-CN", "zh-TW", "en", "ja", "de", "ru"];
    const detectSystemLanguage = () => {
      const languages = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
      for (const language of languages) {
        const normalized = String(language || "").toLowerCase();
        if (normalized.startsWith("zh")) return /(?:^|[-_])(tw|hk|mo|hant)(?:$|[-_])/.test(normalized) ? "zh-TW" : "zh-CN";
        if (normalized.startsWith("ja")) return "ja";
        if (normalized.startsWith("de")) return "de";
        if (normalized.startsWith("ru")) return "ru";
        if (normalized.startsWith("en")) return "en";
      }
      return "en";
    };
    document.documentElement.lang = supportedLanguages.includes(storedLanguage || "") ? storedLanguage : detectSystemLanguage();
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute("content", isDark ? "#111827" : "#f9fafb");
  } catch {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <meta name="theme-color" content="#f9fafb" />
      </head>
      <body className="min-h-dvh"><I18nProvider>{children}</I18nProvider></body>
    </html>
  );
}
