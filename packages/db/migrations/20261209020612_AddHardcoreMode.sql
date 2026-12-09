CREATE TYPE "public"."delay_reason" AS ENUM('ran_out_of_time', 'got_stuck', 'something_came_up', 'underestimated', 'tired', 'distracted');--> statement-breakpoint
CREATE TYPE "public"."hardcore_trigger" AS ENUM('behind', 'yesterday', 'evening');--> statement-breakpoint
CREATE TABLE "hardcore_delay_reason" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"sessionId" bigint NOT NULL,
	"cardId" bigint NOT NULL,
	"reason" "delay_reason" NOT NULL,
	"note" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "hardcore_delay_reason_card" UNIQUE("sessionId","cardId")
);
--> statement-breakpoint
ALTER TABLE "hardcore_delay_reason" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "hardcore_session" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"boardId" bigint NOT NULL,
	"userId" uuid NOT NULL,
	"date" varchar(10) NOT NULL,
	"trigger" "hardcore_trigger" NOT NULL,
	"startedAt" timestamp DEFAULT now() NOT NULL,
	"snoozedAt" timestamp,
	"releasedAt" timestamp,
	"releasedByCardId" bigint,
	CONSTRAINT "hardcore_session_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "hardcore_session_day_trigger" UNIQUE("boardId","userId","date","trigger")
);
--> statement-breakpoint
ALTER TABLE "hardcore_session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "hardcore_delay_reason" ADD CONSTRAINT "hardcore_delay_reason_sessionId_hardcore_session_id_fk" FOREIGN KEY ("sessionId") REFERENCES "public"."hardcore_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hardcore_delay_reason" ADD CONSTRAINT "hardcore_delay_reason_cardId_card_id_fk" FOREIGN KEY ("cardId") REFERENCES "public"."card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hardcore_session" ADD CONSTRAINT "hardcore_session_boardId_board_id_fk" FOREIGN KEY ("boardId") REFERENCES "public"."board"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hardcore_session" ADD CONSTRAINT "hardcore_session_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hardcore_session" ADD CONSTRAINT "hardcore_session_releasedByCardId_card_id_fk" FOREIGN KEY ("releasedByCardId") REFERENCES "public"."card"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hardcore_delay_reason_card_idx" ON "hardcore_delay_reason" USING btree ("cardId");