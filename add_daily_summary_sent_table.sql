-- ============================================================
-- 「今明兩日請假摘要」免費版：不用伺服器排程，改成老師從群組打開網頁時
-- （07:00~11:00 或 17:00~21:00 之間，且尚未發送過當天這一節），順便用免費的
-- liff.sendMessages() 帶出去，完全不佔用官方帳號付費推播額度。
-- 這張表只是記錄「今天這一節（早/晚）發送過了沒」，避免同一天被多位老師重複觸發。
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
create table if not exists daily_summary_sent (
  slot        text primary key check (slot in ('morning','evening')),
  sent_date   date not null,
  updated_at  timestamptz not null default now()
);

comment on table daily_summary_sent is '記錄「今明兩日請假摘要」免費版每天早/晚是否已發送過，避免重複發送';

alter table daily_summary_sent enable row level security;

create policy "daily_summary_sent_select_public"
  on daily_summary_sent for select
  to public
  using (true);

create policy "daily_summary_sent_insert_public"
  on daily_summary_sent for insert
  to public
  with check (true);

create policy "daily_summary_sent_update_public"
  on daily_summary_sent for update
  to public
  using (true)
  with check (true);
