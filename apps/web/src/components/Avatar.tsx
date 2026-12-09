import Image from "next/image";
import { t } from "@lingui/core/macro";

import { getInitialsFromName, inferInitialsFromEmail } from "~/utils/helpers";
import { twMerge } from "~/utils/twMerge";

const sizeMap = {
  "2xs": 16,
  xs: 20,
  sm: 24,
  md: 36,
  lg: 48,
} as const;

const Avatar = ({
  size = "md",
  name,
  email,
  icon,
  imageUrl,
  isLoading,
  paused,
}: {
  size?: "2xs" | "xs" | "sm" | "md" | "lg";
  name: string;
  email: string;
  imageUrl?: string;
  icon?: React.ReactNode;
  isLoading?: boolean;
  paused?: boolean;
}) => {
  const initials = name.trim()
    ? getInitialsFromName(name)
    : inferInitialsFromEmail(email);

  return (
    <>
      {imageUrl ? (
        <Image
          src={imageUrl}
          className={twMerge("rounded-full bg-gray-50", paused && "opacity-50")}
          title={paused ? t`Paused` : undefined}
          width={sizeMap[size]}
          height={sizeMap[size]}
          alt=""
        />
      ) : (
        <span
          title={paused ? t`Paused` : undefined}
          className={twMerge(
            "inline-flex h-9 w-9 items-center justify-center rounded-full bg-light-1000 dark:bg-dark-400",
            paused && "opacity-50",
            isLoading && "animate-pulse bg-light-200 dark:bg-dark-200",
            size === "2xs" && "h-4 w-4",
            size === "xs" && "h-5 w-5",
            size === "sm" && "h-6 w-6",
            size === "lg" && "h-12 w-12",
          )}
        >
          {icon ? (
            <span className="text-[12px] text-white">{icon}</span>
          ) : (
            <span
              className={twMerge(
                "text-sm leading-none font-medium text-white",
                size === "2xs" && "text-caption",
                size === "xs" && "text-caption",
                size === "sm" && "text-caption",
                size === "lg" && "text-md",
              )}
            >
              {initials}
            </span>
          )}
        </span>
      )}
    </>
  );
};

export default Avatar;
