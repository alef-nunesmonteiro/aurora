ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.ongoing.added' BEFORE 'card.archived';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.ongoing.removed' BEFORE 'card.archived';--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "titlePattern" text;--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "titlePatternHint" text;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "isOngoing" boolean DEFAULT false NOT NULL;