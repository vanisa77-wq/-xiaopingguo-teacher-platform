-- 2026/10/27 新增：老師對「已核准」假單申請更改（例如提早下班改日期）
-- 更改申請是一筆新的 pending 假單，replaces_leave_id 指向原本那筆；
-- 主任核准更改申請時，原假單自動改為 withdrawn（director_note 註記改到哪天），退回則原假單照舊有效。
alter table public.leave_requests
  add column if not exists replaces_leave_id uuid references public.leave_requests(id);

-- 同一張原假單同時只能有一筆審核中的更改申請（擋手機連點）
create unique index if not exists leave_requests_one_pending_change
  on public.leave_requests (replaces_leave_id)
  where status = 'pending' and replaces_leave_id is not null;

-- 原本的防重複索引排除更改申請：只改分鐘數或時段、日期不變時，才不會跟還沒撤回的原假單撞在一起
drop index if exists public.leave_requests_no_duplicate_active;
create unique index leave_requests_no_duplicate_active
  on public.leave_requests (teacher_id, leave_type, start_date, end_date, coalesce(leave_start_time::text, ''))
  where status not in ('rejected', 'withdrawn') and replaces_leave_id is null;
