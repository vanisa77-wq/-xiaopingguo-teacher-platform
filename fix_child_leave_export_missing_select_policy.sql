-- ============================================================
-- 修正「請假紀錄匯出」中幼兒請假紀錄空白的問題
-- 原因：child_leave_requests、children 兩張表格都已啟用 RLS（列級安全性），
--       但都沒有對應的 SELECT 政策，導致主任登入後直接查詢一律回傳 0 筆
--       （幼兒請假看板本身是透過 Edge Function 用服務金鑰讀取，不受影響，所以只有匯出功能空白）。
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
create policy "child_leave_requests_select_authenticated"
  on child_leave_requests for select
  to authenticated
  using (true);

create policy "children_select_authenticated"
  on children for select
  to authenticated
  using (true);
