import type { Viewport } from "next";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { AuthProvider } from "@/providers/AuthProvider";
import { NotificationsProvider } from "@/providers/NotificationsProvider";
import { ConnectivityProvider } from "@/providers/ConnectivityProvider";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemedToaster } from "@/app/components/ThemedToaster";
import { AppReadyBeacon } from "@/app/components/AppReadyBeacon";
import { PointerInput } from "@/app/components/PointerInput";
import { bootRecoveryScript } from "@/app/bootRecovery";
import { APP_BUILD_ID, APP_BUILD_META_NAME } from "@/app/buildFreshness";
import "./globals.css";

// Keep pinned controls inside the available viewport when a software keyboard opens.
export const viewport: Viewport = { interactiveWidget: "resizes-content" };

const themeInitScript = `
(function () {
  try {
    var stored = localStorage.getItem('vsda_theme');
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme = stored === 'light' || stored === 'dark' ? stored : (prefersDark ? 'dark' : 'light');
    var root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    root.dataset.theme = theme;
    root.dataset.aptiv = theme;
    root.style.colorScheme = theme;
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-aptiv="light"
      suppressHydrationWarning
    >
      <head>
        <meta
          name={APP_BUILD_META_NAME}
          content={APP_BUILD_ID}
        />
        <link
          rel="preload"
          href="/fonts/Formular.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/Formular-Medium.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/Formular-Bold.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <script
          // Applies the persisted theme before React hydrates to avoid a flash of the wrong theme.
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
        <script
          // Detects a wedged boot (stale cached HTML pointing at chunks that no
          // longer exist after a redeploy) and recovers automatically instead of
          // leaving the user on the prerendered "Loading…" screen until they
          // press Ctrl+F5. See src/app/bootRecovery.ts.
          dangerouslySetInnerHTML={{ __html: bootRecoveryScript }}
        />
      </head>
      <body suppressHydrationWarning>
        <AppReadyBeacon />
        <PointerInput />
        <ThemeProvider>
          <AuthProvider>
            <NotificationsProvider>
              <ConnectivityProvider>
                <TooltipProvider>
                  <NuqsAdapter>{children}</NuqsAdapter>
                </TooltipProvider>
              </ConnectivityProvider>
              <ThemedToaster />
            </NotificationsProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
