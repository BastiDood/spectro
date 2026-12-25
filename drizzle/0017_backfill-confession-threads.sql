-- Give each confession its own thread row. The old schema stored the Discord thread only on the confession
-- that opened it, and shared it through "pending_channel_thread_id".
INSERT INTO "app"."confession_thread" ("confession_internal_id", "title", "thread_id")
SELECT
	"requested"."confession_internal_id",
	"requested"."title",
	"approved"."thread_id"
FROM "app"."pending_channel_thread_title" AS "requested"
LEFT JOIN (
	SELECT "opener"."pending_channel_thread_id", "approved_channel_thread"."thread_id"
	FROM "app"."approved_channel_thread"
	INNER JOIN "app"."pending_channel_thread_title" AS "opener"
		ON "opener"."confession_internal_id" = "approved_channel_thread"."confession_internal_id"
) AS "approved" ON "approved"."pending_channel_thread_id" = "requested"."pending_channel_thread_id";
