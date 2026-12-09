CREATE TYPE "public"."card_status" AS ENUM('pending', 'doing', 'done');--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.status' BEFORE 'card.archived';--> statement-breakpoint
ALTER TABLE "card_activity" ADD COLUMN "fromStatus" "card_status";--> statement-breakpoint
ALTER TABLE "card_activity" ADD COLUMN "toStatus" "card_status";--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "status" "card_status" DEFAULT 'pending' NOT NULL;