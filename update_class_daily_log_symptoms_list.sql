-- ============================================================
-- 幼兒身體狀況記錄，症狀項目改用「聯絡簿給家長看」的版本（取代原本教室日誌內部用的簡化版）
-- 用法：登入 Supabase Dashboard（smithapple-teacher-platform 專案）→ SQL Editor → 貼上全部內容 → Run
-- ============================================================
alter table class_daily_log_symptoms drop constraint class_daily_log_symptoms_symptom_check;
alter table class_daily_log_symptoms add constraint class_daily_log_symptoms_symptom_check
  check (symptom in ('良好','鼻涕','鼻塞','打噴嚏','咳嗽','痰音','脹氣','腹瀉','嘔吐','食慾降','眼睛分泌物','尿布疹/紅疹/蚊子叮','瘀青/外傷'));
