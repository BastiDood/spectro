CREATE TABLE "app"."confession_thread" (
	"confession_internal_id" bigint PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"thread_id" bigint
);
--> statement-breakpoint
ALTER TABLE "app"."confession_thread" ADD CONSTRAINT "confession_thread_confession_internal_id_confession_internal_id_fk" FOREIGN KEY ("confession_internal_id") REFERENCES "app"."confession"("internal_id") ON DELETE cascade ON UPDATE no action;