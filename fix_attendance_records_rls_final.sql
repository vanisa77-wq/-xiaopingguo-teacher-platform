-- ============================================================
-- 打卡持續失敗（new row violates row-level security policy）的最終修正紀錄
-- 現象：政策設定看起來完全正確（with_check=true），用 SQL Editor 模擬 anon 角色測試也成功，
-- 但實際 App（不論新版 publishable key 或舊版 anon JWT）一直被擋下來。
-- 最後把 INSERT／SELECT 政策從「to anon」改成「to public」（不限定角色）才真正解決，
-- 確切成因未完全查明，但這個修正已經過實測有效，記錄下來供之後參考。
-- ============================================================
drop policy if exists "attendance_records_insert_anon" on attendance_records;
create policy "attendance_records_insert_public"
  on attendance_records for insert
  to public
  with check (true);

drop policy if exists "attendance_records_select_anon_today" on attendance_records;
create policy "attendance_records_select_public_today"
  on attendance_records for select
  to public
  using (work_date = (select get_taipei_today()));
