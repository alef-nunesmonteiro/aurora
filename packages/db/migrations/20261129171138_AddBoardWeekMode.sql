CREATE TYPE "public"."list_kind" AS ENUM('normal', 'inbox', 'day', 'waiting', 'backlog', 'done');--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "weekMode" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "timezone" varchar(64) DEFAULT 'America/Manaus' NOT NULL;--> statement-breakpoint
ALTER TABLE "list" ADD COLUMN "kind" "list_kind" DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE "list" ADD COLUMN "date" date;