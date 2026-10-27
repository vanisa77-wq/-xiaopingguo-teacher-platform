-- 2026/10/27 新增：老師對「已核准」假單申請更改（例如提早下班改日期）
-- 更改申請是一筆新的 pending 假單，replaces_leave_id 指向原本那筆；
-- 主任核准更改申請時，原假單自動改為 withdrawn（director_note 註記改到哪天），退回則原假單照舊有效。
alter table public.leave_requests
  add column if not exists replaces_leave_id uuid references public.leave_requests(id);

-- 同一張原假單同時只能有一筆審核中的更改申請（擋手機連點）
create unique index if not exists leave_requests_one_pending_change
  on public.leave_requests (replaces_leave_id)
  where status = 'pending' and replaces_leave_id is not null;

-- 原本的防重複索引 leave_requests_no_duplicate_active 維持不變：
-- 更改後日期、時段都跟原假單一模一樣（只改分鐘數）會被擋，這種情況請主任在後台直接修改。
-- （已於 115/10/27 在 Supabase 套用）
