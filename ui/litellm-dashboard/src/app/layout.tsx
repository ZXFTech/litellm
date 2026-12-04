import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import "./globals.css";

import { NuqsAdapter } from "nuqs/adapters/next/app";
import { ThemeProvider } from "next-themes";

import { AuthProvider } from "@/contexts/AuthContext";
import ReactQueryProvider from "@/contexts/ReactQueryProvider";
import HotkeysProvider from "@/contexts/HotkeysProvider";
import { Toaster } from "@/components/ui/sonner";
import { AppLocaleProvider } from "@/i18n/locale";

const inter = Inter({ subsets: ["latin"], variable: "--font-dashboard" });

export const metadata: Metadata = {
  title: "LiteLLM Dashboard",
  description: "LiteLLM Proxy Admin UI",
  icons: { icon: "/get_favicon" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // next-themes stamps the theme class on <html> before paint, which the exported markup
    // cannot predict; suppressHydrationWarning confines that mismatch to this element.
    <html lang="en" className={inter.variable} data-design-theme="zhaosie" suppressHydrationWarning>
      <body className={inter.className}>
        <Script id="forai-motion" strategy="beforeInteractive">
          {`{
            const preference = matchMedia("(prefers-reduced-motion: reduce)");
            const applyMotionPreference = () => {
              document.documentElement.dataset.motion = preference.matches ? "reduced" : "full";
            };
            applyMotionPreference();
            preference.addEventListener("change", applyMotionPreference);
          }`}
        </Script>
        <ThemeProvider attribute={["class", "data-theme"]} defaultTheme="light" enableSystem disableTransitionOnChange>
          <NuqsAdapter>
            <ReactQueryProvider>
              <HotkeysProvider>
                <AppLocaleProvider>
                  <AuthProvider>{children}</AuthProvider>
                </AppLocaleProvider>
              </HotkeysProvider>
              <Toaster />
            </ReactQueryProvider>
          </NuqsAdapter>
        </ThemeProvider>
      </body>
    </html>
  );
}
