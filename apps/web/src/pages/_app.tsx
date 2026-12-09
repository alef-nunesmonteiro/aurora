import "~/styles/globals.css";
import "~/utils/i18n";

import type { NextPage } from "next";
import type { AppProps, AppType } from "next/app";
import type { ReactElement, ReactNode } from "react";
import { Inter } from "next/font/google";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { useEffect } from "react";

import { env } from "@kan/shared/env";

import { ApiUnavailableBanner } from "~/components/ApiUnavailableBanner";
import { env as appEnv } from "~/env";
import { FontSizeProvider } from "~/providers/font-size";
import { KeyboardShortcutProvider } from "~/providers/keyboard-shortcuts";
import { LinguiProviderWrapper } from "~/providers/lingui";
import { ModalProvider } from "~/providers/modal";
import { PopupProvider } from "~/providers/popup";

// Board events keep open boards current, catching up after the window was
// hidden, so data stays fresh for a while instead of refetching on every
// mount, and returning to the window doesn't refetch everything at once.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: false },
  },
});

// Apple devices get SF Pro; everyone else gets Inter (design-system/kan-cockpit).
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
});

export type NextPageWithLayout<P = object, IP = P> = NextPage<P, IP> & {
  getLayout?: (page: ReactElement) => ReactNode;
};

type AppPropsWithLayout = AppProps & {
  Component: NextPageWithLayout;
};

const MyApp: AppType = ({ Component, pageProps }: AppPropsWithLayout) => {
  const posthogKey = env("NEXT_PUBLIC_POSTHOG_KEY");

  // Loaded only when analytics is configured, so it costs nothing otherwise.
  useEffect(() => {
    if (!posthogKey) return;
    void import("posthog-js").then(({ default: posthog }) => {
      posthog.init(posthogKey, {
        api_host: env("NEXT_PUBLIC_POSTHOG_HOST"),
        person_profiles: "identified_only",
        defaults: "2025-05-24",
        loaded: (posthog) => {
          if (appEnv.NODE_ENV === "development") posthog.debug();
        },
      });
    });
  }, [posthogKey]);

  const getLayout = Component.getLayout ?? ((page) => page);

  return (
    <>
      <style jsx global>{`
        html {
          --font-jakarta:
            -apple-system, BlinkMacSystemFont, "SF Pro Text",
            ${inter.style.fontFamily}, system-ui, sans-serif;
          --font-mono:
            "SF Mono", ui-monospace, "JetBrains Mono", Menlo, Consolas,
            monospace;
          font-family: var(--font-jakarta);
        }
        body {
          position: relative;
        }
      `}</style>
      {/* eslint-disable-next-line @next/next/no-sync-scripts -- runtime env must load before the app reads it */}
      <script src="/__ENV.js" />
      <main className="font-sans">
        <QueryClientProvider client={queryClient}>
          <KeyboardShortcutProvider>
            <LinguiProviderWrapper>
              <FontSizeProvider>
                <ThemeProvider
                  attribute="class"
                  defaultTheme="system"
                  enableSystem
                >
                  <ModalProvider>
                    <PopupProvider>
                      <ApiUnavailableBanner />
                      {getLayout(<Component {...pageProps} />)}
                    </PopupProvider>
                  </ModalProvider>
                </ThemeProvider>
              </FontSizeProvider>
            </LinguiProviderWrapper>
          </KeyboardShortcutProvider>
        </QueryClientProvider>
      </main>
    </>
  );
};

export default MyApp;
