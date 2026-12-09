import type { SocialProvider } from "better-auth/social-providers";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import {
  FaApple,
  FaDiscord,
  FaDropbox,
  FaFacebook,
  FaGithub,
  FaGitlab,
  FaGoogle,
  FaLinkedin,
  FaMicrosoft,
  FaOpenid,
  FaReddit,
  FaSpotify,
  FaTiktok,
  FaTwitch,
  FaTwitter,
  FaVk,
} from "react-icons/fa";
import { SiRoblox, SiZoom } from "react-icons/si";
import { TbBrandKick } from "react-icons/tb";
import { z } from "zod";

import { authClient } from "@kan/auth/client";
import { env } from "@kan/shared/env";

import Button from "~/components/Button";
import Input from "~/components/Input";
import { usePopup } from "~/providers/popup";

type AuthProvider = SocialProvider | "oidc";

// Kept out of the translated message so it is never localised.
const CREDENTIALS_ENV_HINT = "NEXT_PUBLIC_ALLOW_CREDENTIALS=true";

interface FormValues {
  name?: string;
  email: string;
  password?: string;
}

interface AuthProps {
  setIsMagicLinkSent: (value: boolean, recipient: string) => void;
  socialProviders: string[] | null;
  isSignUp?: boolean;
  callbackURL?: string;
}

const EmailSchema = z.object({
  name: z.string().optional(),
  email: z.string().email(),
  password: z.string().optional(),
});

const availableSocialProviders = {
  google: {
    id: "google",
    name: "Google",
    icon: FaGoogle,
  },
  github: {
    id: "github",
    name: "GitHub",
    icon: FaGithub,
  },
  discord: {
    id: "discord",
    name: "Discord",
    icon: FaDiscord,
  },
  apple: {
    id: "apple",
    name: "Apple",
    icon: FaApple,
  },
  microsoft: {
    id: "microsoft",
    name: "Microsoft",
    icon: FaMicrosoft,
  },
  facebook: {
    id: "facebook",
    name: "Facebook",
    icon: FaFacebook,
  },
  spotify: {
    id: "spotify",
    name: "Spotify",
    icon: FaSpotify,
  },
  twitch: {
    id: "twitch",
    name: "Twitch",
    icon: FaTwitch,
  },
  twitter: {
    id: "twitter",
    name: "Twitter",
    icon: FaTwitter,
  },
  dropbox: {
    id: "dropbox",
    name: "Dropbox",
    icon: FaDropbox,
  },
  linkedin: {
    id: "linkedin",
    name: "LinkedIn",
    icon: FaLinkedin,
  },
  gitlab: {
    id: "gitlab",
    name: "GitLab",
    icon: FaGitlab,
  },
  tiktok: {
    id: "tiktok",
    name: "TikTok",
    icon: FaTiktok,
  },
  reddit: {
    id: "reddit",
    name: "Reddit",
    icon: FaReddit,
  },
  roblox: {
    id: "roblox",
    name: "Roblox",
    icon: SiRoblox,
  },
  vk: {
    id: "vk",
    name: "VK",
    icon: FaVk,
  },
  kick: {
    id: "kick",
    name: "Kick",
    icon: TbBrandKick,
  },
  zoom: {
    id: "zoom",
    name: "Zoom",
    icon: SiZoom,
  },
  oidc: {
    id: "oidc",
    name: "OIDC",
    icon: FaOpenid,
  },
};

const LAST_EMAIL_KEY = "kan_last-email";

/** The desktop app's sign-in vault (encrypted by Windows), if this is it. */
const desktopVault = () =>
  typeof window === "undefined" ? undefined : window.auroraDesktop?.credentials;

// The sign-in form's parts (design-system/kan-cockpit): footnote labels,
// 36px fields with radius-block, and links in accent-text.
const LABEL =
  "mb-1.5 ml-0.5 block text-xs leading-4 text-light-900 dark:text-dark-900";
const FIELD =
  "h-9 rounded-lg px-3 py-0 text-[13px] font-medium bg-black/[0.04] ring-black/10 placeholder:font-normal placeholder:text-light-800 hover:bg-black/[0.06] focus:ring-2 focus:ring-[#0066cc] dark:bg-white/5 dark:ring-white/10 dark:placeholder:text-dark-800 dark:hover:bg-white/[0.07] dark:focus:ring-[#4da3ff]";
const LINK =
  "text-xs leading-4 text-[#0066cc] hover:underline dark:text-[#4da3ff]";

export function Auth({
  setIsMagicLinkSent,
  socialProviders: initialSocialProviders,
  isSignUp,
  callbackURL: callbackURLProp,
}: AuthProps) {
  const [isLoginWithProviderPending, setIsLoginWithProviderPending] =
    useState<null | AuthProvider>(null);
  const [isLoginWithEmailPending, setIsLoginWithEmailPending] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const { showPopup } = usePopup();
  const oidcProviderName = "OIDC";
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const fieldId = useId();
  // Signed in for 30 days (renewed while you use it) unless you untick it.
  const [keepSignedIn, setKeepSignedIn] = useState(true);

  const redirect = useSearchParams().get("next");
  const callbackURL = callbackURLProp ?? redirect ?? "/boards";

  const isCredentialsEnabled =
    env("NEXT_PUBLIC_ALLOW_CREDENTIALS")?.toLowerCase() === "true";
  const isEmailSendingEnabled =
    env("NEXT_PUBLIC_DISABLE_EMAIL")?.toLowerCase() !== "true";
  const isCloudEnv = env("NEXT_PUBLIC_KAN_ENV") === "cloud";

  const {
    register,
    handleSubmit,
    formState: { errors },
    watch,
    setValue,
  } = useForm<FormValues>({
    resolver: zodResolver(EmailSchema),
  });

  // The last email that signed in here, filled in for next time; in the
  // desktop app, the password too, from its vault.
  const usedSavedPassword = useRef(false);
  useEffect(() => {
    if (isSignUp) return;
    try {
      const lastEmail = localStorage.getItem(LAST_EMAIL_KEY);
      if (lastEmail) setValue("email", lastEmail);
    } catch {
      // No storage, no prefill.
    }
    void desktopVault()
      ?.get()
      .then((saved) => {
        if (!saved) return;
        setValue("email", saved.email);
        setValue("password", saved.password);
        usedSavedPassword.current = true;
      });
  }, [isSignUp, setValue]);

  const { data: socialProviders } = useQuery({
    queryKey: ["social_providers"],
    queryFn: () => authClient.getSocialProviders(),
    initialData: initialSocialProviders ?? undefined,
    staleTime: Infinity,
  });

  const handleLoginWithEmail = async (
    email: string,
    password?: string | null,
    name?: string,
  ) => {
    setIsLoginWithEmailPending(true);
    setLoginError(null);
    if (password) {
      if (isSignUp && name) {
        await authClient.signUp.email(
          {
            name,
            email,
            password,
            callbackURL,
          },
          {
            onSuccess: () =>
              showPopup({
                header: t`Success`,
                message: t`You have been signed up successfully.`,
                icon: "success",
              }),
            onError: ({ error }) => setLoginError(error.message),
          },
        );
      } else {
        await authClient.signIn.email(
          {
            email,
            password,
            callbackURL,
            rememberMe: keepSignedIn,
          },
          {
            onError: ({ error }) => {
              // A saved password that no longer works is forgotten.
              if (usedSavedPassword.current) void desktopVault()?.clear();
              usedSavedPassword.current = false;
              setLoginError(error.message);
            },
            onSuccess: () => {
              try {
                localStorage.setItem(LAST_EMAIL_KEY, email);
              } catch {
                // Nothing to remember it in.
              }
              const vault = desktopVault();
              if (keepSignedIn) void vault?.save({ email, password });
              else void vault?.clear();
              showPopup({
                header: t`Success`,
                message: t`You have been logged in successfully.`,
                icon: "success",
              });
            },
          },
        );
      }
    } else {
      if (isCloudEnv || (isEmailSendingEnabled && !isSignUp)) {
        await authClient.signIn.magicLink(
          {
            email,
            callbackURL,
          },
          {
            onSuccess: () => setIsMagicLinkSent(true, email),
            onError: ({ error }) => setLoginError(error.message),
          },
        );
      } else {
        setLoginError(
          isSignUp
            ? t`Password is required to sign up.`
            : t`Password is required to login.`,
        );
      }
    }

    setIsLoginWithEmailPending(false);
  };

  const handleLoginWithProvider = async (provider: AuthProvider) => {
    setIsLoginWithProviderPending(provider);
    setLoginError(null);

    const { error } = await authClient.signIn.social({
      provider,
      callbackURL,
    });

    setIsLoginWithProviderPending(null);

    if (error) {
      setLoginError(
        t`Failed to login with ${provider.at(0)?.toUpperCase() + provider.slice(1)}. Please try again.`,
      );
    }
  };

  const onSubmit = async (values: FormValues) => {
    // Treat empty password string as undefined to trigger magic link path
    const sanitizedPassword = values.password?.trim()
      ? values.password
      : undefined;
    await handleLoginWithEmail(values.email, sanitizedPassword, values.name);
  };

  const password = watch("password");

  const isMagicLinkAvailable = useMemo(() => {
    return isCloudEnv || (isEmailSendingEnabled && !isSignUp);
  }, [isCloudEnv, isEmailSendingEnabled, isSignUp]);

  const isMagicLinkMode = useMemo(() => {
    if (!isEmailSendingEnabled || isSignUp) return false;
    if (!isCredentialsEnabled) return true;
    // Credentials enabled: user chooses magic link by leaving password blank.
    return !password;
  }, [isEmailSendingEnabled, isSignUp, isCredentialsEnabled, password]);

  useEffect(() => {
    if (!isCredentialsEnabled) return;
    const pwdEmpty = (password ?? "").length === 0;
    let needsPassword = false;
    if (isSignUp && pwdEmpty) {
      needsPassword = true;
    } else if (loginError?.toLowerCase().includes("password")) {
      needsPassword = true;
    } else if (errors.password) {
      needsPassword = true;
    }
    if (needsPassword && passwordRef.current) {
      passwordRef.current.focus();
    }
  }, [isSignUp, password, loginError, errors.password, isCredentialsEnabled]);

  return (
    <div className="space-y-5">
      {!!socialProviders?.length && (
        <div className="space-y-2">
          {Object.entries(availableSocialProviders).map(([key, provider]) => {
            if (!socialProviders.includes(key)) {
              return null;
            }
            return (
              <Button
                key={key}
                onClick={() => handleLoginWithProvider(key)}
                isLoading={isLoginWithProviderPending === key}
                iconLeft={<provider.icon />}
                fullWidth
              >
                <Trans>
                  Continue with{" "}
                  {key === "oidc" ? oidcProviderName : provider.name}
                </Trans>
              </Button>
            );
          })}
        </div>
      )}
      {!(isCredentialsEnabled || isMagicLinkAvailable) &&
        socialProviders?.length === 0 && (
          <div className="space-y-4">
            <div className="flex w-full items-center gap-4">
              <div className="h-px w-1/3 bg-light-600 dark:bg-dark-600" />
              <span className="text-center text-sm text-light-900 dark:text-dark-900">
                {t`No authentication methods are currently available`}
              </span>
              <div className="h-px w-1/3 bg-light-600 dark:bg-dark-600" />
            </div>
            {!isCloudEnv && (
              <p className="text-center text-xs text-light-900 dark:text-dark-900">
                <Trans>
                  Self-hosting? Set{" "}
                  <code className="font-mono">{CREDENTIALS_ENV_HINT}</code> to
                  enable email and password sign in, or configure an OAuth
                  provider. See the{" "}
                  <Link
                    href="https://docs.kan.bn/guides/self-hosting/introduction"
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 underline dark:text-blue-300"
                  >
                    self-hosting guide
                  </Link>
                  .
                </Trans>
              </p>
            )}
          </div>
        )}
      {(isCredentialsEnabled || isMagicLinkAvailable) && (
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          {!!socialProviders?.length && (
            <div className="mb-5 flex w-full items-center gap-3">
              <div className="h-px w-full bg-light-400 dark:bg-dark-300" />
              <span className="text-xs text-light-900 dark:text-dark-900">
                {t`or`}
              </span>
              <div className="h-px w-full bg-light-400 dark:bg-dark-300" />
            </div>
          )}
          <div className="space-y-3">
            {isSignUp && isCredentialsEnabled && (
              <div>
                <label htmlFor={`${fieldId}-name`} className={LABEL}>
                  {t`Name`}
                </label>
                <Input
                  {...register("name", { required: true })}
                  id={`${fieldId}-name`}
                  autoComplete="name"
                  placeholder={t`Enter your name`}
                  className={FIELD}
                />
                {errors.name && (
                  <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                    {t`Please enter a valid name`}
                  </p>
                )}
              </div>
            )}
            <div>
              <label htmlFor={`${fieldId}-email`} className={LABEL}>
                {t`Email`}
              </label>
              <Input
                {...register("email", { required: true })}
                id={`${fieldId}-email`}
                type="email"
                autoComplete="username"
                placeholder={t`name@example.com`}
                className={FIELD}
              />
              {errors.email && (
                <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                  {t`Please enter a valid email address`}
                </p>
              )}
            </div>

            {isCredentialsEnabled && (
              <div>
                {/* "Forgot password?" sits on the label's line, as on macOS. */}
                <div className="flex items-baseline justify-between gap-3">
                  <label htmlFor={`${fieldId}-password`} className={LABEL}>
                    {t`Password`}
                  </label>
                  {!isSignUp && isEmailSendingEnabled && (
                    <Link href="/forgot-password" className={LINK}>
                      {t`Forgot password?`}
                    </Link>
                  )}
                </div>
                <Input
                  type="password"
                  autoComplete={isSignUp ? "new-password" : "current-password"}
                  {...register("password", { required: true })}
                  id={`${fieldId}-password`}
                  placeholder={t`Your password`}
                  className={FIELD}
                />
                {errors.password && (
                  <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                    {errors.password.message ??
                      t`Please enter a valid password`}
                  </p>
                )}
                {!isSignUp && (
                  <label className="mt-3 ml-0.5 flex w-fit cursor-pointer items-center gap-2 text-[13px] leading-[18px] text-light-900 select-none dark:text-dark-900">
                    <input
                      type="checkbox"
                      checked={keepSignedIn}
                      onChange={(event) =>
                        setKeepSignedIn(event.target.checked)
                      }
                      className="h-3.5 w-3.5 cursor-pointer rounded accent-brand-500"
                    />
                    {t`Keep me signed in`}
                  </label>
                )}
              </div>
            )}
            {loginError && (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                {loginError}
              </p>
            )}
          </div>
          <div className="mt-6 flex items-center gap-4">
            <Button
              isLoading={isLoginWithEmailPending}
              fullWidth
              pill
              size="lg"
            >
              {isSignUp
                ? t`Create account`
                : isMagicLinkMode
                  ? t`Email me a sign-in link`
                  : t`Sign in`}
            </Button>
          </div>
        </form>
      )}
      {!(isCredentialsEnabled || isMagicLinkAvailable) && loginError && (
        <p className="mt-2 text-xs text-red-600 dark:text-red-400">
          {loginError}
        </p>
      )}
    </div>
  );
}
