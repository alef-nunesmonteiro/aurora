CREATE TABLE "routine_check" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"routineId" bigint NOT NULL,
	"date" varchar(10) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "routine_check_day" UNIQUE("routineId","date")
);
--> statement-breakpoint
ALTER TABLE "routine_check" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "routine" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"publicId" varchar(12) NOT NULL,
	"boardId" bigint NOT NULL,
	"name" varchar(255) NOT NULL,
	"project" varchar(64),
	"weekdays" integer[] NOT NULL,
	"time" varchar(5),
	"note" text,
	"index" integer DEFAULT 0 NOT NULL,
	"createdBy" uuid,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"deletedAt" timestamp,
	CONSTRAINT "routine_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
ALTER TABLE "routine" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "routine_check" ADD CONSTRAINT "routine_check_routineId_routine_id_fk" FOREIGN KEY ("routineId") REFERENCES "public"."routine"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine" ADD CONSTRAINT "routine_boardId_board_id_fk" FOREIGN KEY ("boardId") REFERENCES "public"."board"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine" ADD CONSTRAINT "routine_createdBy_user_id_fk" FOREIGN KEY ("createdBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;