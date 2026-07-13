-- ============================================================
-- LINE 自動推播功能：儲存目標群組 ID 的設定表
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- 這張表完全不開放給 anon/authenticated，只有 Edge Function（用 service role）能讀寫，
-- 所以不需要另外寫 RLS policy。
-- ============================================================
create table if not exists app_settings (
  key         text primary key,
  value       text,
  updated_at  timestamptz not null default now()
);

comment on table app_settings is '系統設定，例如 LINE 目標群組 ID';

alter table app_settings enable row level security;
