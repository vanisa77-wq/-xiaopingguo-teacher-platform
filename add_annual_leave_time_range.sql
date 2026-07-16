-- ============================================================
-- 特休用時數請假（未滿一天）：補上「起訖時間」欄位，讓主任在審核時能看到實際是幾點到幾點
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
alter table leave_requests add column if not exists leave_start_time text;  -- 例如 "09:00"
alter table leave_requests add column if not exists leave_end_time text;    -- 例如 "13:00"
