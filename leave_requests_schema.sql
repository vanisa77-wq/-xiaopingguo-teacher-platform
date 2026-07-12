-- ============================================================
-- 請假申請功能 - 資料庫新增內容
-- 用法：登入 Supabase Dashboard → SQL Editor → 貼上全部內容 → Run
-- ============================================================

-- 1. 老師到職日（用來自動計算特休天數）
alter table teachers add column if not exists hire_date date;

-- 2. 請假申請表
create table if not exists leave_requests (
  id             uuid primary key default gen_random_uuid(),
  teacher_id     uuid not null references teachers(id) on delete cascade,
  leave_type     text not null check (leave_type in ('特休','事假','病假','其他')),
  start_date     date not null,
  end_date       date not null,
  days           numeric(4,1) not null,
  reason         text,
  status         text not null default 'pending' check (status in ('pending','approved','rejected')),
  director_note  text,
  created_at     timestamptz not null default now(),
  decided_at     timestamptz
);

create index if not exists idx_leave_requests_teacher on leave_requests (teacher_id);
create index if not exists idx_leave_requests_status on leave_requests (status);

comment on table leave_requests is '老師請假申請與主任審核紀錄';

alter table leave_requests enable row level security;

-- 老師端（anon）：可以送出申請，但不能讀取（避免看到別人請假原因等個資）
create policy "leave_requests_insert_anon"
  on leave_requests for insert
  to anon
  with check (true);

-- 請假公佈欄（anon）：只能看到「已核准」的請假紀錄，用於公佈欄顯示，
-- 前端請只查詢 leave_type / start_date / end_date / teacher 姓名，不要查詢 reason 欄位。
create policy "leave_requests_select_anon_approved"
  on leave_requests for select
  to anon
  using (status = 'approved');

-- 主任（authenticated）：可以讀取與審核所有申請
create policy "leave_requests_select_authenticated"
  on leave_requests for select
  to authenticated
  using (true);

create policy "leave_requests_update_authenticated"
  on leave_requests for update
  to authenticated
  using (true)
  with check (true);
