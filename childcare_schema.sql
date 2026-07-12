-- ============================================================
-- 幼兒專區功能（幼兒請假／班級點點名／事件通報）＋ 請假職務交接欄位
-- 用法：登入 Supabase Dashboard → SQL Editor → 貼上全部內容 → Run
-- 注意：這個檔案不含任何真實幼兒/班級姓名，初始名單請透過
-- 主任查看 →「幼兒名單管理」「班級管理」畫面自行新增。
-- ============================================================

-- ============================================================
-- 1. 班級 classes
-- ============================================================
create table if not exists classes (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  teacher_ids   uuid[] not null default '{}',   -- 負責老師（teachers.id 陣列）
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

comment on table classes is '班級名單，一個班可以有多位負責老師';

alter table classes enable row level security;

-- 讀取權限開放給 anon 與 authenticated 兩種角色（老師端下拉選單／主任端管理畫面都要用）
create policy "classes_select_public"
  on classes for select
  to public
  using (true);

create policy "classes_insert_authenticated"
  on classes for insert
  to authenticated
  with check (true);

create policy "classes_update_authenticated"
  on classes for update
  to authenticated
  using (true)
  with check (true);

-- ============================================================
-- 2. 幼兒 children
-- ============================================================
create table if not exists children (
  id            uuid primary key default gen_random_uuid(),
  class_id      uuid references classes(id) on delete set null,
  seq_no        int,
  name          text not null,
  birth_date    date,
  gender        text check (gender in ('男','女')),
  note          text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

create index if not exists idx_children_class on children (class_id);

comment on table children is '幼兒名單，含班級歸屬；不放真實姓名進版本控制，只能由主任畫面新增';

alter table children enable row level security;

create policy "children_select_public"
  on children for select
  to public
  using (true);

create policy "children_insert_authenticated"
  on children for insert
  to authenticated
  with check (true);

create policy "children_update_authenticated"
  on children for update
  to authenticated
  using (true)
  with check (true);

-- ============================================================
-- 3. 幼兒請假 child_leave_requests（登記通知，不需審核）
-- ============================================================
create table if not exists child_leave_requests (
  id            uuid primary key default gen_random_uuid(),
  child_id      uuid not null references children(id) on delete cascade,
  teacher_id    uuid not null references teachers(id),   -- 登記的老師
  leave_type    text not null check (leave_type in ('事假','病假','其他')),
  start_date    date not null,
  end_date      date not null,
  reason        text,
  created_at    timestamptz not null default now()
);

create index if not exists idx_child_leave_child on child_leave_requests (child_id);
create index if not exists idx_child_leave_dates on child_leave_requests (start_date, end_date);

comment on table child_leave_requests is '幼兒請假登記，僅供通知看板使用，不需主任審核';

alter table child_leave_requests enable row level security;

create policy "child_leave_requests_insert_anon"
  on child_leave_requests for insert
  to anon
  with check (true);

create policy "child_leave_requests_select_public"
  on child_leave_requests for select
  to public
  using (true);

-- ============================================================
-- 4. 班級點點名 roll_call_records（每位幼兒每天一筆）
-- ============================================================
create table if not exists roll_call_records (
  id            uuid primary key default gen_random_uuid(),
  child_id      uuid not null references children(id) on delete cascade,
  roll_date     date not null default current_date,
  status        text not null check (status in ('present','leave','absent')),
  teacher_id    uuid not null references teachers(id),   -- 點名的老師
  note          text,
  created_at    timestamptz not null default now(),
  unique (child_id, roll_date)
);

create index if not exists idx_roll_call_date on roll_call_records (roll_date);

comment on table roll_call_records is '班級每日點點名紀錄，每位幼兒每天一筆，可 upsert 更新';

alter table roll_call_records enable row level security;

create policy "roll_call_records_insert_anon"
  on roll_call_records for insert
  to anon
  with check (true);

create policy "roll_call_records_select_public"
  on roll_call_records for select
  to public
  using (true);

create policy "roll_call_records_update_anon"
  on roll_call_records for update
  to anon
  using (true)
  with check (true);

create policy "roll_call_records_update_authenticated"
  on roll_call_records for update
  to authenticated
  using (true)
  with check (true);

-- ============================================================
-- 5. 事件通報 incident_reports（老師端不可讀取，主任端可讀取並結案）
-- ============================================================
create table if not exists incident_reports (
  id                uuid primary key default gen_random_uuid(),
  child_id          uuid not null references children(id) on delete cascade,
  teacher_id        uuid not null references teachers(id),
  incident_type     text not null check (incident_type in ('疾病','發燒','住院','受傷','其他')),
  occurred_at       timestamptz not null default now(),
  description       text,
  handling          text,
  parent_notified   boolean not null default false,
  status            text not null default 'open' check (status in ('open','resolved')),
  resolved_note     text,
  resolved_at       timestamptz,
  created_at        timestamptz not null default now()
);

create index if not exists idx_incident_child on incident_reports (child_id);
create index if not exists idx_incident_status on incident_reports (status);

comment on table incident_reports is '幼兒事件通報（疾病/發燒/住院/受傷等），主任端可標記已處理';

alter table incident_reports enable row level security;

-- 老師端（anon）：只能新增，不能讀取（避免看到其他幼兒的事件細節）
create policy "incident_reports_insert_anon"
  on incident_reports for insert
  to anon
  with check (true);

-- 主任（authenticated）：可以讀取與更新處理狀態
create policy "incident_reports_select_authenticated"
  on incident_reports for select
  to authenticated
  using (true);

create policy "incident_reports_update_authenticated"
  on incident_reports for update
  to authenticated
  using (true)
  with check (true);

-- ============================================================
-- 6. 請假申請新增職務交接欄位（併入現有 leave_requests 表）
-- ============================================================
alter table leave_requests add column if not exists handover_teacher_id uuid references teachers(id);
alter table leave_requests add column if not exists handover_note text;

comment on column leave_requests.handover_teacher_id is '請假期間的代理老師';
comment on column leave_requests.handover_note is '職務交接事項說明';
