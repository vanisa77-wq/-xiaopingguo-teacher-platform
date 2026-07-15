-- ============================================================
-- 班級日誌：幼兒身體狀況記錄（教室日誌紙本的「學生姓名／身體狀況」欄位數位化）
-- 只有當天有症狀的孩子才會有紀錄，一位孩子當天可以有多筆（例如同時咳嗽+發燒）。
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
create table if not exists class_daily_log_symptoms (
  id          uuid primary key default gen_random_uuid(),
  class_id    uuid not null references classes(id) on delete cascade,
  log_date    date not null,
  child_id    uuid not null references children(id) on delete cascade,
  symptom     text not null check (symptom in ('咳嗽','透明鼻水','黃鼻涕','有痰','發燒','腹瀉','便秘','尿布疹','皮膚過敏','眼疾','其它')),
  timing      text not null check (timing in ('到校前已有症狀','在校上午','在校下午','回家前')),
  note        text,
  teacher_id  uuid references teachers(id),
  created_at  timestamptz not null default now()
);

create index if not exists idx_class_daily_log_symptoms_lookup on class_daily_log_symptoms (class_id, log_date);

comment on table class_daily_log_symptoms is '班級日誌：幼兒身體狀況記錄，只記錄當天有症狀的孩子';

alter table class_daily_log_symptoms enable row level security;

create policy "class_daily_log_symptoms_select_public"
  on class_daily_log_symptoms for select
  to public
  using (true);

create policy "class_daily_log_symptoms_insert_public"
  on class_daily_log_symptoms for insert
  to public
  with check (true);

create policy "class_daily_log_symptoms_delete_public"
  on class_daily_log_symptoms for delete
  to public
  using (true);
