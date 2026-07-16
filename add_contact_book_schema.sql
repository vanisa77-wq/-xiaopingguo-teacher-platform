-- ============================================================
-- 電子聯絡簿系統：資料庫調整（沿用現有 classes/children/teachers 表，不重建）
-- 對照《聯絡簿資料庫設計.sql》原始規劃，做以下調整：
--   1. children、teachers 用 ALTER 新增欄位，不重建（避免跟現有資料衝突）
--   2. 不建立原規劃裡的 staff 表，直接沿用現有 teachers 表
--   3. guardians、daily_records 全新建立
--   4. guardians、daily_records 不開放 anon 直連，只能由 Edge Function（service_role）存取
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================

-- ---------- 1. 既有 children 表新增欄位 ----------
alter table children add column if not exists nickname text;
alter table children add column if not exists binding_code text unique;

-- ---------- 2. 既有 teachers 表新增欄位 ----------
-- line_user_id_parent：老師在「家長聯絡簿」官方帳號底下的 LINE userId，跟現有 line_user_id（行政平台身分）分開存
alter table teachers add column if not exists line_user_id_parent text unique;
alter table teachers add column if not exists binding_code text unique;

-- ---------- 3. 家長（LINE 綁定），全新建立 ----------
-- 一個孩子可綁多位家長(爸媽阿嬤各自的 LINE)
create table if not exists guardians (
  id            uuid primary key default gen_random_uuid(),
  child_id      uuid not null references children(id) on delete cascade,
  line_user_id  text not null,
  display_name  text,
  relation      text,                     -- 爸爸/媽媽/阿公/阿嬤/其他
  bound_at      timestamptz not null default now(),
  active        boolean not null default true,
  unique (child_id, line_user_id)
);
create index if not exists idx_guardians_line on guardians(line_user_id);

comment on table guardians is '家長 LINE 綁定資料，一個孩子可綁多位家長';

-- ---------- 4. 聯絡簿主表（一孩一天一筆），全新建立 ----------
create table if not exists daily_records (
  id            uuid primary key default gen_random_uuid(),
  child_id      uuid not null references children(id) on delete cascade,
  record_date   date not null,
  weather       text,                     -- sunny / cloudy / rainy

  -- ===== 家長填寫區 =====
  home_poop           jsonb,              -- {time, amount, type}
  home_milk           jsonb,              -- {time, cc}
  medication          jsonb,              -- 用藥委託內容，結構見交接文件
  med_consent_at      timestamptz,        -- 家長送出用藥委託時間戳＝數位簽名
  parent_note         text,
  parent_submitted_at timestamptz,        -- 家長送出時間戳＝家長簽名

  -- ===== 老師填寫區 =====
  school_poops  jsonb not null default '[]',   -- 最多3筆 [{time, amount, texture, color}]
  school_milks  jsonb not null default '[]',   -- 最多3筆 [{time, cc}]
  meals         jsonb,                          -- {fruit:{name,pref}, am_bowls, pm_bowls}
  temps         jsonb,                          -- {morning:{time,temp}, noon:{...}, afternoon:{...}, high_flag}
  symptoms      jsonb not null default '{"good": true}', -- 預設良好；異常才有 checked 陣列與細節
  med_given     jsonb not null default '[]',    -- 最多3筆 [{time, teacher_id, teacher_name}]
  picture_book  text,
  teacher_note  text,
  bring_items   jsonb,                          -- {items:[...], pants:int, tops:int, other:text}
  teacher_id    uuid references teachers(id),
  teacher_submitted_at timestamptz,             -- 老師送出時間戳＝老師簽名
  published_at  timestamptz,                    -- 發布給家長的時間

  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (child_id, record_date)
);
create index if not exists idx_daily_records_date  on daily_records(record_date);
create index if not exists idx_daily_records_child on daily_records(child_id, record_date desc);

comment on table daily_records is '電子聯絡簿主表，一個孩子一天一筆，家長與老師共用同一筆紀錄';

create or replace function touch_daily_records_updated_at() returns trigger as $$
begin new.updated_at = now(); return new; end;
$$ language plpgsql;
drop trigger if exists trg_daily_records_touch on daily_records;
create trigger trg_daily_records_touch before update on daily_records
for each row execute function touch_daily_records_updated_at();

-- ---------- 5. 權限：guardians、daily_records 拒絕匿名直連 ----------
-- 前端一律透過 Edge Function（service_role）存取，身分判斷流程：
--   LIFF 取得 LINE userId → 查 guardians／teachers → 決定資料範圍
--   家長：僅能讀取自己 child_id 的 daily_records、寫入家長區欄位
--   老師：僅能讀寫自己班級孩子的紀錄
--   主任：全中心讀寫
-- 因此這兩張表開啟 RLS 但不建立 anon/authenticated 政策＝anon 全面禁止，service_role 天然繞過 RLS
alter table guardians     enable row level security;
alter table daily_records enable row level security;
