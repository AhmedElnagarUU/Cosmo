-- One tap can do several steps, for example "Accept and prepare" (C-110).
-- now() is the same for the whole request, so the steps could be shown in the wrong order.
ALTER TABLE order_status_history ALTER COLUMN changed_at SET DEFAULT clock_timestamp();
ALTER TABLE activity_log ALTER COLUMN created_at SET DEFAULT clock_timestamp();
