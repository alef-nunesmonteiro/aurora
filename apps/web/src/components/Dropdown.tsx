import * as DropdownMenu from "@radix-ui/react-dropdown-menu";

import {
  menuContentClass,
  menuIconSlotClass,
  menuItemClass,
  menuSeparatorClass,
} from "~/components/menuStyles";
import { twMerge } from "~/utils/twMerge";

export default function Dropdown({
  items,
  children,
  disabled,
  ariaLabel,
  menuGap = "sm",
  buttonClassName,
  onOpenChange,
}: {
  items: {
    label: string;
    action?: () => void;
    icon?: React.ReactNode;
    disabled?: boolean;
    /** Items sharing a group sit together under its title, split by a rule. */
    group?: string;
    /** Destructive: shown in red. */
    danger?: boolean;
  }[];
  children: React.ReactNode;
  disabled?: boolean;
  ariaLabel?: string;
  menuGap?: "sm" | "md";
  buttonClassName?: string;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    // The menu renders in place, so this wrapper keeps it out of the parent's layout.
    <div className="inline-block">
      <DropdownMenu.Root modal={false} onOpenChange={onOpenChange}>
        <DropdownMenu.Trigger
          disabled={disabled}
          aria-label={ariaLabel}
          className={twMerge(
            "flex h-7 w-7 items-center justify-center rounded-xs hover:bg-light-200 focus:outline-hidden dark:hover:bg-dark-200",
            buttonClassName,
          )}
        >
          {children}
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          align="end"
          sideOffset={menuGap === "sm" ? 4 : 8}
          collisionPadding={8}
          className={menuContentClass}
          onKeyDown={(e) => e.stopPropagation()}
          onEscapeKeyDown={(e) => e.stopPropagation()}
        >
          {items.map((item, index) => {
            const previous = items[index - 1];
            const startsGroup =
              previous !== undefined && previous.group !== item.group;
            return (
              <div key={item.label}>
                {startsGroup && (
                  <DropdownMenu.Separator className={menuSeparatorClass} />
                )}
                {item.group && !item.danger && (index === 0 || startsGroup) && (
                  <DropdownMenu.Label className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium text-light-800 dark:text-dark-800">
                    {item.group}
                  </DropdownMenu.Label>
                )}
                <DropdownMenu.Item
                  disabled={item.disabled ?? !item.action}
                  onSelect={item.action}
                  className={twMerge(
                    menuItemClass,
                    item.danger && "text-red-600 dark:text-red-400",
                  )}
                >
                  {item.icon && (
                    <span
                      className={twMerge(
                        menuIconSlotClass,
                        item.danger && "text-red-600 dark:text-red-400",
                      )}
                    >
                      {item.icon}
                    </span>
                  )}
                  {item.label}
                </DropdownMenu.Item>
              </div>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Root>
    </div>
  );
}
