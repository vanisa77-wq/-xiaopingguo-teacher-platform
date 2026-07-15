-- ============================================================
-- 班級點點名新增「提早接回」狀態（家長臨時要求提早接孩子回家）
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
alter table roll_call_records drop constraint roll_call_records_status_check;
alter table roll_call_records add constraint roll_call_records_status_check
  check (status in ('全到','未到','晚到','事假','病假','提早接回'));
