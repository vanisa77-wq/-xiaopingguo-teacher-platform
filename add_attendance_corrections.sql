-- ============================================================
-- 老師打卡修正紀錄（例如上班打卡後誤按下班打卡，需要清掉重打）
-- 老師在打卡後 10 分鐘內，可以在打卡頁面自己點「重新打卡」清除該筆紀錄重打，
-- 系統會把「誰、什麼時候、原打卡時間、修正原因」寫進這張表留存，方便主任事後查核。
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
create table if not exists attendance_corrections (
  id             uuid primary key default gen_random_uuid(),
  teacher_id     uuid not null references teachers(id) on delete cascade,
  work_date      date not null,
  clock_type     text not null check (clock_type in ('clock_in','clock_out')),
  old_clock_time timestamptz,
  reason         text,
  corrected_at   timestamptz not null default now()
);

create index if not exists idx_attendance_corrections_date on attendance_corrections (work_date);

comment on table attendance_corrections is '老師自行修正打卡紀錄的留存紀錄（誰、何時、原時間、原因）';

alter table attendance_corrections enable row level security;

-- 沿用 attendance_records 最終有效的作法：不限定 anon／authenticated，直接開放 public
create policy "attendance_corrections_insert_public"
  on attendance_corrections for insert
  to public
  with check (true);

create policy "attendance_corrections_select_public"
  on attendance_corrections for select
  to public
  using (true);
