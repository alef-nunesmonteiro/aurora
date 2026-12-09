ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.schedule.added' BEFORE 'card.archived';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.schedule.updated' BEFORE 'card.archived';--> statement-breakpoint
ALTER TYPE "public"."card_activity_type" ADD VALUE 'card.updated.schedule.removed' BEFORE 'card.archived';--> statement-breakpoint
ALTER TABLE "card_activity" ADD COLUMN "toStartAt" timestamp;--> statement-breakpoint
ALTER TABLE "card_activity" ADD COLUMN "toEndAt" timestamp;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "startAt" timestamp;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "endAt" timestamp;