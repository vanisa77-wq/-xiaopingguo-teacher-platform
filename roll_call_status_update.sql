-- ============================================================
-- 班級點點名狀態改為：全到／未到／晚到／事假／病假
-- 用法：登入 Supabase Dashboard → SQL Editor → 貼上全部內容 → Run
-- 這份檔案不含任何真實姓名，可以安心提交進版本控制。
-- ============================================================
alter table roll_call_records drop constraint roll_call_records_status_check;
alter table roll_call_records add constraint roll_call_records_status_check
  check (status in ('全到','未到','晚到','事假','病假'));
