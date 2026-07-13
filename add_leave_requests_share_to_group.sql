-- ============================================================
-- 請假申請「已核准 → 分享到群組」功能
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================

-- 記錄這筆已核准的請假是否已經被老師分享到群組（避免重複分享）
alter table leave_requests add column if not exists shared_to_group_at timestamptz;

-- 老師端（anon）：只能更新「已核准」的請假紀錄（用來標記已分享），不能更動 pending／rejected 的申請
create policy "leave_requests_update_anon_share"
  on leave_requests for update
  to anon
  using (status = 'approved')
  with check (status = 'approved');
