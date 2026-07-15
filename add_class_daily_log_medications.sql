-- ============================================================
-- 班級日誌：幼兒用藥紀錄（教室日誌紙本的「用藥幼生」欄位數位化）
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
create table if not exists class_daily_log_medications (
  id          uuid primary key default gen_random_uuid(),
  class_id    uuid not null references classes(id) on delete cascade,
  log_date    date not null,
  child_id    uuid not null references children(id) on delete cascade,
  clinic      text,
  med_reason  text,
  med_types   text,   -- 例如「藥粉、藥水」，可複選以頓號串接
  days_used   integer,
  teacher_id  uuid references teachers(id),
  created_at  timestamptz not null default now()
);

create index if not exists idx_class_daily_log_medications_lookup on class_daily_log_medications (class_id, log_date);

comment on table class_daily_log_medications is '班級日誌：幼兒用藥紀錄';

alter table class_daily_log_medications enable row level security;

create policy "class_daily_log_medications_select_public"
  on class_daily_log_medications for select
  to public
  using (true);

create policy "class_daily_log_medications_insert_public"
  on class_daily_log_medications for insert
  to public
  with check (true);

create policy "class_daily_log_medications_delete_public"
  on class_daily_log_medications for delete
  to public
  using (true);
