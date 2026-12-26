ALTER TABLE "app"."ephemeral_attachment" DROP CONSTRAINT "ephemeral_attachment_confession_internal_id_unique";--> statement-breakpoint
ALTER TABLE "app"."ephemeral_attachment" ADD COLUMN "position" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."ephemeral_attachment" ALTER COLUMN "position" DROP DEFAULT;--> statement-breakpoint
CREATE UNIQUE INDEX "ephemeral_attachment_confession_position_idx" ON "app"."ephemeral_attachment" USING btree ("confession_internal_id","position");--> statement-breakpoint
ALTER TABLE "app"."ephemeral_attachment" ADD CONSTRAINT "ephemeral_attachment_position_check" CHECK ("app"."ephemeral_attachment"."position" >= 0);