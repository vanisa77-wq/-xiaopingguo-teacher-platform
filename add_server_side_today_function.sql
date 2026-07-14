-- ============================================================
-- 防止老師調整手機時間造成日期造假（健康回報、點名、請假、打卡等都用「今天」判斷）
-- 建立一個資料庫函式，回傳「台灣時區的今天日期」，前端改成呼叫這個函式取得真正的今天，
-- 不再單純相信手機本地時鐘，手機時間調快調慢都不會影響系統認定的日期。
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
create or replace function get_taipei_today()
returns date
language sql
stable
as $$
  select (now() at time zone 'Asia/Taipei')::date;
$$;

grant execute on function get_taipei_today() to anon, authenticated;
