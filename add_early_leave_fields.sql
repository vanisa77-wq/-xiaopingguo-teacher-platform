-- ============================================================
-- 提早下班：記錄提早分鐘數與扣抵遲到紀錄的備註
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
alter table leave_requests add column if not exists early_leave_minutes integer;
alter table leave_requests add column if not exists early_leave_deduct_note text;
