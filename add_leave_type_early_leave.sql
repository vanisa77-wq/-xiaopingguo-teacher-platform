-- ============================================================
-- 老師請假申請新增假別：提早下班
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
alter table leave_requests drop constraint leave_requests_leave_type_check;
alter table leave_requests add constraint leave_requests_leave_type_check
  check (leave_type in ('特休','事假','病假','提早下班','其他'));
