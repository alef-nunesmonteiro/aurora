CREATE TABLE "board_day" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"boardId" bigint NOT NULL,
	"userId" uuid NOT NULL,
	"date" varchar(10) NOT NULL,
	"plannedAt" timestamp,
	"closedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "board_day_user_date" UNIQUE("boardId","userId","date")
);
--> statement-breakpoint
ALTER TABLE "board_day" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "board_day" ADD CONSTRAINT "board_day_boardId_board_id_fk" FOREIGN KEY ("boardId") REFERENCES "public"."board"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_day" ADD CONSTRAINT "board_day_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;