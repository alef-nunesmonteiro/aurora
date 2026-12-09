import { t } from "@lingui/core/macro";

export const CARD_STATUSES = ["pending", "doing", "done"] as const;

export type CardStatus = (typeof CARD_STATUSES)[number];

export const isCardStatus = (value: unknown): value is CardStatus =>
  typeof value === "string" &&
  (CARD_STATUSES as readonly string[]).includes(value);

export const getCardStatusLabel = (status: CardStatus) => {
  switch (status) {
    case "pending":
      return t({ message: "Pending", context: "card status" });
    case "doing":
      return t({ message: "Doing", context: "card status" });
    case "done":
      return t({ message: "Done", context: "card status" });
  }
};
