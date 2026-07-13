-- ============================================================
-- 修正點名儲存失敗：roll_call_records 少了 authenticated 角色的 INSERT 權限
-- 原本只有 anon 可以 insert，authenticated 只能 update，
-- 導致老師以登入身分點名、當天第一筆紀錄還不存在時，upsert 會因為 RLS 被擋下來。
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
create policy "roll_call_records_insert_authenticated"
  on roll_call_records for insert
  to authenticated
  with check (true);
