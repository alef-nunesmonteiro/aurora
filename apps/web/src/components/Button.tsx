import Link from "next/link";

import { twMerge } from "~/utils/twMerge";
import LoadingSpinner from "./LoadingSpinner";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost";
  size?: "xs" | "sm" | "md" | "lg";
  isLoading?: boolean;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  href?: string;
  fullWidth?: boolean;
  openInNewTab?: boolean;
  iconOnly?: boolean;
  /** Fully rounded, like the island's controls (the sign-in's primary action). */
  pill?: boolean;
}

const Button = ({
  children,
  size = "md",
  iconLeft,
  iconRight,
  isLoading,
  variant = "primary",
  href,
  fullWidth,
  openInNewTab,
  iconOnly,
  pill,
  ...props
}: ButtonProps) => {
  // design-system/kan-cockpit Button: 32px, radius-block, callout label,
  // pressing scales to 0.97; primary is the accent, one per view.
  const classes = twMerge(
    "inline-flex h-8 items-center justify-center rounded-block px-3 text-callout font-medium whitespace-nowrap transition-[background-color,transform] duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent enabled:active:scale-[0.97] motion-reduce:transition-none",
    size === "xs" && "h-6 px-2 text-caption",
    size === "sm" && "h-7 px-2.5 text-footnote",
    size === "lg" && "h-10 px-4",
    fullWidth && "w-full",
    pill && "rounded-full",
    iconOnly && "p-0",
    iconOnly &&
      (size === "xs"
        ? "w-6"
        : size === "sm"
          ? "w-7"
          : size === "lg"
            ? "w-10"
            : "w-8"),
    variant === "primary" && "bg-accent text-on-accent hover:bg-accent-hover",
    variant === "secondary" &&
      "bg-surface-hover text-fg ring-1 ring-hairline ring-inset hover:bg-surface-selected",
    variant === "ghost" && "text-fg hover:bg-surface-hover",
    props.disabled && "opacity-60",
  );

  const content = (
    <span className="relative flex items-center justify-center">
      {isLoading && (
        <span className="absolute">
          <LoadingSpinner size={size === "xs" ? "sm" : size} />
        </span>
      )}
      {iconOnly ? (
        <div
          className={twMerge(
            "flex items-center",
            isLoading ? "invisible" : "visible",
          )}
        >
          {iconLeft ?? iconRight}
        </div>
      ) : (
        <div
          className={twMerge(
            fullWidth
              ? "grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-2"
              : "flex items-center",
            isLoading ? "invisible" : "visible",
          )}
        >
          {fullWidth && !iconLeft && iconRight && (
            <span className="col-start-1 opacity-0">{iconRight}</span>
          )}
          {iconLeft && (
            <span
              className={twMerge(
                fullWidth ? "col-start-1 justify-self-start" : "mr-2",
              )}
            >
              {iconLeft}
            </span>
          )}
          <span
            className={twMerge(
              fullWidth ? "col-start-2 justify-self-center text-center" : "",
            )}
          >
            {children}
          </span>
          {iconRight && (
            <span
              className={twMerge(
                fullWidth ? "col-start-3 justify-self-end" : "ml-1",
              )}
            >
              {iconRight}
            </span>
          )}
          {fullWidth && !iconRight && iconLeft && (
            <span className="col-start-3 opacity-0">{iconLeft}</span>
          )}
        </div>
      )}
    </span>
  );

  if (href) {
    return (
      <Link
        href={href}
        className={classes}
        target={openInNewTab ? "_blank" : undefined}
        rel={openInNewTab ? "noopener noreferrer" : undefined}
        {...(props as React.AnchorHTMLAttributes<HTMLAnchorElement>)}
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      className={classes}
      // `??` here would silently ignore `disabled` whenever `isLoading` is
      // explicitly `false`
      disabled={isLoading || props.disabled}
      {...props}
    >
      {content}
    </button>
  );
};

export default Button;
