import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { useState } from "react";

import { authClient } from "@kan/auth/client";
import { env } from "@kan/shared/env";

import type { SocialProvidersProps } from "~/utils/social-providers";
import { Auth } from "~/components/AuthForm";
import { PageHead } from "~/components/PageHead";
import { useLocalisation } from "~/hooks/useLocalisation";
import { AuthLayout, greetingFor, useNow } from "../components/AuthLayout";

export default function LoginPage({ socialProviders }: SocialProvidersProps) {
  const router = useRouter();
  const isSignUpDisabled = env("NEXT_PUBLIC_DISABLE_SIGN_UP") === "true";
  const [isMagicLinkSent, setIsMagicLinkSent] = useState<boolean>(false);
  const [magicLinkRecipient, setMagicLinkRecipient] = useState<string>("");

  const redirect = useSearchParams().get("next");

  const handleMagicLinkSent = (value: boolean, recipient: string) => {
    setIsMagicLinkSent(value);
    setMagicLinkRecipient(recipient);
  };

  // The sky tells the time: greet by the hour, with today's date under it.
  const now = useNow();
  // Lingui's locale ids ("ptbr") aren't BCP 47 tags; date-fns' locale code is.
  const { dateLocale } = useLocalisation();
  const greeting = now ? greetingFor(now) : t`Welcome back`;
  const today = now?.toLocaleDateString(dateLocale.code, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const { data } = authClient.useSession();

  if (data?.user.id) router.push(redirect ?? "/boards");

  return (
    <>
      <PageHead title={t`Login | Aurora.key`} />
      <AuthLayout
        title={isMagicLinkSent ? t`Check your inbox` : greeting}
        subtitle={isMagicLinkSent ? undefined : today}
        footer={
          !isSignUpDisabled || redirect?.startsWith("/invite/") ? (
            <Trans>
              Don't have an account?{" "}
              <span className="text-[#0066cc] hover:underline dark:text-[#4da3ff]">
                <Link href={redirect ? `/signup?next=${redirect}` : "/signup"}>
                  Sign up
                </Link>
              </span>
            </Trans>
          ) : undefined
        }
      >
        {isMagicLinkSent ? (
          <p className="text-center text-sm text-light-900 dark:text-dark-900">
            <Trans>
              Click on the link we've sent to {magicLinkRecipient} to sign in.
            </Trans>
          </p>
        ) : (
          <Auth
            setIsMagicLinkSent={handleMagicLinkSent}
            socialProviders={socialProviders}
          />
        )}
      </AuthLayout>
    </>
  );
}
