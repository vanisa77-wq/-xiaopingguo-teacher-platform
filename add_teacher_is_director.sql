-- ============================================================
-- 標記主任身分：讓主任在「班級日誌」可以跨班級記錄幼兒身體狀況，
-- 一般老師仍只能記錄自己被指派的班級。
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
alter table teachers add column if not exists is_director boolean not null default false;

update teachers set is_director = true where name = '陳旎詩';
