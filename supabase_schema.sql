-- ============================================================
-- 小蘋果老師行政平台 - Supabase 資料庫建置 SQL
-- 專案名稱建議：smithapple-teacher-platform
-- 建議地區：Northeast Asia (Tokyo)
-- 用法：登入 Supabase Dashboard → 左側 SQL Editor → 貼上全部內容 → Run
-- ============================================================

-- 0. 啟用 UUID 產生函式（Supabase 預設已內建，保險起見加上）
create extension if not exists pgcrypto;

-- ============================================================
-- 1. 老師名單 teachers
-- ============================================================
create table if not exists teachers (
  id            uuid primary key default gen_random_uuid(),
  teacher_code  text unique,                    -- 對應 index.html 裡 teacherRoster 的 code，例如 T001
  name          text not null,                 -- 老師姓名（畫面下拉選單顯示用）
  line_user_id  text unique,                    -- 綁定後填入，LINE 的 userId
  is_active     boolean not null default true,  -- 是否仍在職
  created_at    timestamptz not null default now()
);

comment on table teachers is '老師名單，供綁定與下拉選單使用';

-- 匯入目前 index.html 裡寫死的 15 位老師，讓 teacher_code 對得起來
insert into teachers (teacher_code, name) values
  ('T001', '廖偉翔'),
  ('T002', '陳雪利'),
  ('T003', '張婉君'),
  ('T004', '陳旎詩'),
  ('T005', '楊文喬'),
  ('T006', '戴薇'),
  ('T007', '邱婉婷'),
  ('T008', '卓億欣'),
  ('T009', '陳未夏'),
  ('T010', '黃俐婷'),
  ('T011', '黃怡綺'),
  ('T012', '林素卿'),
  ('T013', '林育儀'),
  ('T014', '蕭明圓'),
  ('T015', '黃美侖')
on conflict (teacher_code) do nothing;

-- ============================================================
-- 2. 每日健康回報 health_reports
-- ============================================================
create table if not exists health_reports (
  id              uuid primary key default gen_random_uuid(),
  teacher_id      uuid not null references teachers(id) on delete cascade,
  report_date     date not null default current_date,   -- 回報日期（同一人同一天只留一筆可自行加唯一鍵）
  temperature     numeric(4,1),                          -- 體溫，例如 36.5
  condition       text not null check (condition in ('normal', 'symptomatic')), -- 正常 / 有症狀
  symptoms        text[] default '{}',                   -- 症狀類別（可複選）：發燒/咳嗽/喉嚨痛/流鼻水/腸胃不適/其他
  medical_status  text check (medical_status in ('not_seen', 'treated')),        -- 尚未就診 / 已就診服藥中
  note            text,                                  -- 補充說明
  submitted_at    timestamptz not null default now()
);

create index if not exists idx_health_reports_teacher_date
  on health_reports (teacher_id, report_date);

comment on table health_reports is '老師每日健康回報紀錄';

-- ============================================================
-- 3. 上下班打卡紀錄 attendance_records
-- ============================================================
create table if not exists attendance_records (
  id               uuid primary key default gen_random_uuid(),
  teacher_id       uuid not null references teachers(id) on delete cascade,
  work_date        date not null default current_date,
  clock_type       text not null check (clock_type in ('clock_in', 'clock_out')), -- 上班打卡 / 下班打卡
  clock_time       timestamptz not null default now(),
  latitude         double precision,        -- GPS 緯度
  longitude        double precision,        -- GPS 經度
  distance_meters  numeric(6,1),            -- 與小蘋果托嬰中心的距離（公尺），供後台檢核 50 公尺範圍
  created_at       timestamptz not null default now()
);

create index if not exists idx_attendance_teacher_date
  on attendance_records (teacher_id, work_date);

comment on table attendance_records is '老師上下班打卡紀錄，含 GPS 定位資訊';

-- ============================================================
-- 4. Row Level Security（RLS）設定
-- 說明：目前平台用 LINE 登入辨識身分，尚未串接 Supabase Auth，
-- 所以用的是「匿名金鑰（anon key）」直接寫入資料庫。
-- 為了保護老師與幼兒的個資，採用「前台只能新增、不能讀取」的策略：
--   - teachers：允許前台讀取（下拉選單要用姓名），但不允許前台新增/修改/刪除。
--   - health_reports / attendance_records：允許前台新增(insert)，
--     但不開放前台讀取(select)，避免任何人用瀏覽器工具就能看到別人的健康資料。
--   - 主任查看功能，之後請改用「Supabase Edge Function + service role key」
--     在伺服器端讀取資料，不要把 service role key 放進網頁前端。
-- ============================================================

alter table teachers enable row level security;
alter table health_reports enable row level security;
alter table attendance_records enable row level security;

-- teachers：允許任何人（含 anon）讀取姓名清單，用於下拉選單
create policy "teachers_select_anon"
  on teachers for select
  to anon
  using (true);

-- teachers：允許 anon 更新（僅用於老師第一次綁定 LINE 時寫入 line_user_id）
-- 注意：這條政策沒有限制只能改自己那一列，是小規模內部工具的權宜作法。
-- 之後若要更嚴謹，建議改用 Supabase Edge Function + service role key 處理綁定，
-- 不要讓前端直接用 anon key 更新這張表。
create policy "teachers_update_anon_binding"
  on teachers for update
  to anon
  using (true)
  with check (true);

-- health_reports：允許 anon 新增資料，不允許讀取／修改／刪除
create policy "health_reports_insert_anon"
  on health_reports for insert
  to anon
  with check (true);

-- attendance_records：允許 anon 新增資料，不允許讀取／修改／刪除
create policy "attendance_records_insert_anon"
  on attendance_records for insert
  to anon
  with check (true);

-- 注意：沒有幫 health_reports / attendance_records 開 select policy給 anon，
-- 代表老師端用 anon key 讀不到資料，這是刻意的（保護個資）。
-- 主任查看／老師名單管理，改用下面的「主任登入（Supabase Auth）」機制。

-- ============================================================
-- 5. 主任登入與管理權限（Supabase Auth）
-- 說明：主任在 index.html 用帳號密碼登入（Supabase Auth），
-- 登入後的角色是 authenticated，才能讀取健康回報／打卡紀錄，
-- 以及新增、停用老師（老師來來去去時不用改程式碼）。
--
-- 設定方式：
--   Supabase Dashboard → Authentication → Users → Add user
--   輸入主任的 Email 與密碼即可，不需要另外寫程式。
-- ============================================================

-- teachers：主任（authenticated）可以新增老師、可以修改（例如停用 is_active）
create policy "teachers_insert_authenticated"
  on teachers for insert
  to authenticated
  with check (true);

create policy "teachers_update_authenticated"
  on teachers for update
  to authenticated
  using (true)
  with check (true);

-- health_reports：主任（authenticated）可以讀取所有老師的健康回報
create policy "health_reports_select_authenticated"
  on health_reports for select
  to authenticated
  using (true);

-- attendance_records：主任（authenticated）可以讀取所有老師的打卡紀錄
create policy "attendance_records_select_authenticated"
  on attendance_records for select
  to authenticated
  using (true);
