-- ============================================================
-- 修正打卡失敗：開放老師端（anon）讀取「今天」的打卡紀錄
-- 原因：打卡功能改成向資料庫確認實際記錄的時間與今天是否已打卡，
-- 但 attendance_records 這張表原本沒有開放 anon 角色的讀取權限，只能寫入不能讀回，導致打卡失敗。
-- 為了兼顧隱私，只開放「今天」的紀錄可讀，不開放查詢歷史打卡資料。
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
create policy "attendance_records_select_anon_today"
  on attendance_records for select
  to anon
  using (work_date = (select get_taipei_today()));
