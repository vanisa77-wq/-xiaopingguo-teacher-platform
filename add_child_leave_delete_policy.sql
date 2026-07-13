-- ============================================================
-- 幼兒請假登記錯誤時可以刪除重登
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
create policy "child_leave_requests_delete_anon"
  on child_leave_requests for delete
  to anon
  using (true);
