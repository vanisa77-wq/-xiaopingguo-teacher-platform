-- ============================================================
-- 職務交接單：特休／事假核准後，請假人員填交辦事項、代理人回填處理紀錄
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
alter table leave_requests add column if not exists handover_admin_items text;       -- 行政事務交辦事項（請假人員填）
alter table leave_requests add column if not exists handover_classroom_items text;   -- 托育(班上)事務交辦事項（請假人員填）
alter table leave_requests add column if not exists handover_leaver_signature text;  -- 請假人員填交辦事項時的簽名
alter table leave_requests add column if not exists handover_filled_at timestamptz;  -- 請假人員填寫交辦事項的時間

alter table leave_requests add column if not exists handover_admin_result text;      -- 行政事務處理紀錄（代理人填）
alter table leave_requests add column if not exists handover_classroom_result text;  -- 托育(班上)事務處理紀錄（代理人填）
alter table leave_requests add column if not exists handover_teacher_signature text; -- 代理人簽名確認
alter table leave_requests add column if not exists handover_confirmed_at timestamptz; -- 代理人簽名確認的時間
