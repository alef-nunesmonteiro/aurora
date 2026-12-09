ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.postponed' BEFORE 'card.archived';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.cancelled' BEFORE 'card.archived';--> statement-breakpoint
ALTER TABLE "card_activity" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "postponedCount" integer DEFAULT 0 NOT NULL;