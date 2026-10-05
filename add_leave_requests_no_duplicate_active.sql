-- 2026/10/05 新增：防止老師手機連點造成重複假單
-- 同一位老師、同假別、同日期、同時段，只能有一筆「審核中/已核准」的假單；
-- 已退回(rejected)、已撤回(withdrawn)的不算，所以老師撤回後重送不受影響。
-- （已於 2026/10/05 在 Supabase 套用）
create unique index if not exists leave_requests_no_duplicate_active
  on public.leave_requests (teacher_id, leave_type, start_date, end_date, coalesce(leave_start_time::text, ''))
  where status not in ('rejected', 'withdrawn');
