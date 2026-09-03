-- ============================================================
-- 老師請假申請新增假別：原住民歲時祭儀假
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- 注意：實際 constraint 內容以資料庫現況為準，若目前的 leave_type_check
--       已包含「育嬰留職停薪（以日申請）」（2026-07-24 於後台直接新增），
--       請先用下列查詢確認現況後再視需要調整這份 migration：
--   select conname, pg_get_constraintdef(oid)
--   from pg_constraint
--   where conrelid = 'leave_requests'::regclass and conname = 'leave_requests_leave_type_check';
-- ============================================================
alter table leave_requests drop constraint leave_requests_leave_type_check;
alter table leave_requests add constraint leave_requests_leave_type_check
  check (leave_type in ('特休','事假','病假','提早下班','育嬰留職停薪（以日申請）','原住民歲時祭儀假','其他'));
