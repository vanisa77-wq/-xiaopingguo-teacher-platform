-- ============================================================
-- 每天固定 07:30、18:00（台灣時間）自動推播「今日／明日」老師與幼兒請假看板內容到 LINE 群組
-- 需要先部署好 supabase-edge-functions/daily-leave-summary 這支 Edge Function，
-- 並在 Supabase Dashboard 設定好該 Function 的環境變數（跟 notify-line 共用同一組）：
--   LINE_CHANNEL_ACCESS_TOKEN
-- 部署完 Function 後，記得把 daily-leave-summary 的「Enforce JWT verification」關掉
-- （Dashboard → Edge Functions → daily-leave-summary → 設定），因為是排程呼叫，沒有登入者的 JWT。
--
-- 用法：
-- 1. 登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ Database → Extensions，
--    確認 pg_cron、pg_net 都已啟用（Enable）
-- 2. 把下面的 YOUR_PROJECT_REF 換成專案網址代碼（在 Project Settings → General 可以看到，
--    就是 pispcttvyadsdcfhrjon）、YOUR_SERVICE_ROLE_KEY 換成 Project Settings → API → service_role key
-- 3. 到 SQL Editor 貼上全部內容 → Run
-- ============================================================

select cron.schedule(
  'daily-leave-summary-morning',
  '30 23 * * *',  -- UTC 23:30 = 台灣時間隔天 07:30
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/daily-leave-summary',
    headers := jsonb_build_object(
      'Authorization', 'Bearer YOUR_SERVICE_ROLE_KEY',
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);

select cron.schedule(
  'daily-leave-summary-evening',
  '0 10 * * *',   -- UTC 10:00 = 台灣時間 18:00
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/daily-leave-summary',
    headers := jsonb_build_object(
      'Authorization', 'Bearer YOUR_SERVICE_ROLE_KEY',
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);

-- 如果之後想取消排程，執行：
-- select cron.unschedule('daily-leave-summary-morning');
-- select cron.unschedule('daily-leave-summary-evening');

-- 如果想確認排程有沒有設定成功，可以查詢：
-- select * from cron.job;
