# 小蘋果托嬰中心 老師行政平台

給老師與主任用的手機優先行政平台，從 LINE 打開即可使用。

- 網址：https://xiaopingguo-teacher-platform.vercel.app
- 家長聯絡簿：`/parent.html`

## 功能

**老師端**（LINE 身分登入）

| 頁面 | 內容 |
|---|---|
| 請假看板 | 每日健康回報、全園請假與月曆提醒 |
| 上下班打卡 | QR Code 打卡、補打卡申請 |
| 假單審核 | 請假申請（行事曆式選取）、職務代理、撤回與變更 |
| 幼兒請假 | 幼兒請假登記與月曆 |
| 班級點名 | 已到／未到／晚到／事假／病假、提早接回 |
| 班級日誌 | 聯絡簿：身體狀況、體溫、奶量、排便、用藥、明天須帶物品 |
| 薪資單 | 查看與簽收 |

**主任端**（Email／密碼登入）

- 審核請假、管理老師／班級／幼兒名單
- 全校出缺勤統計（LINE 傳「出勤」也可查詢）
- 匯出 Excel：健康回報月報表、請假紀錄、事件通報、職務代理紀錄

**LINE 群組通知**：點名、請假等事件會自動通知「小蘋果smithapple」群組。

## 架構

```
LINE / 瀏覽器 → index.html（Vercel 靜態託管）→ Supabase（資料庫 + 登入 + Edge Functions）→ LINE Messaging API
```

- 前端：單一檔案 `index.html`，無建置流程，CDN 引入 LIFF、supabase-js、exceljs
- 後端：Supabase 專案 `smithapple-teacher-platform`；Edge Functions 原始碼在 `supabase-edge-functions/`（需手動貼到 Supabase Dashboard 部署）
- 部署：推送到 `main` 分支，Vercel 自動上線（約 1–2 分鐘）

## Supabase 架構（2026/12/19 依實際資料庫整理）

```
老師手機 LINE ──LIFF 登入──▶ index.html（Vercel）
                                │ 每次請求帶 LINE ID Token
                                ▼
                   Supabase Edge Functions（service_role）
                    │  向 LINE 驗證 ID Token → 查 teachers 表決定身分
                    ├─▶ Postgres 資料庫（老師／幼兒資料前端不能直接讀寫）
                    ├─▶ LINE Messaging API（群組推播、私訊、reply）
                    └─▶ 薪資系統專案 payslip-for-teacher（查待簽名薪資單）
主任 ──Email／密碼（Supabase Auth）──▶ 主任查看
```

| 項目 | 內容 |
|---|---|
| 專案名稱 | smithapple-teacher-platform |
| 專案代號 | `pispcttvyadsdcfhrjon` |
| 主機位置 | 東京（ap-northeast-1），Postgres 17 |
| 資料量 | 約 21 MB（2026/12） |
| Auth | 主任帳號 Email／密碼；老師不用 Supabase Auth，改用 LINE ID Token |
| Storage | 沒有使用 |
| Secrets | `LINE_CHANNEL_ACCESS_TOKEN`（手動設定，不在程式碼中） |

### 權限原則

- 老師身分一律由 Edge Function 驗證 LINE ID Token 後查 `teachers.line_user_id` 決定，前端傳來的 teacherId 不採信
- 第一次使用要「身分綁定」：選姓名＋主任提供的 6 碼綁定碼（`teachers.binding_code`）
- 所有資料表都開啟 RLS，前端公開金鑰（anon）沒有任何讀寫權限；只有主任登入（authenticated）可做部分查詢與審核；其餘一律經 Edge Function 用 service_role 存取

### 資料表

| 資料表 | 用途 |
|---|---|
| `teachers` | 老師名單、`line_user_id`（LINE 綁定）、`binding_code`、`is_director`、`is_active` |
| `classes` | 班級與帶班老師 |
| `children` | 幼兒名單（含退托日，退托後自動停用） |
| `attendance_records` | 上下班打卡 |
| `health_reports` | 老師健康回報 |
| `leave_requests` | 老師請假申請（審核、職務代理、更改、撤回、提早下班） |
| `child_leave_requests` | 幼兒請假 |
| `roll_call_records` | 班級點名（一人一天一筆，upsert 覆蓋） |
| `incident_reports` | 班級日誌事件通報 |
| `daily_records` | 電子聯絡簿：身體狀況、體溫、奶量、排便、明天須帶物品（JSONB） |
| `class_daily_log_symptoms` / `class_daily_log_medications` | 班級日誌症狀、用藥 |
| `guardians` | 家長 LINE 綁定（家長端測試中） |
| `calendar_reminders` | 請假看板月曆提醒事項 |
| `daily_summary_sent` | 每日摘要／全校出缺勤的發送紀錄（避免重發） |
| `app_settings` | 系統設定（LINE 群組 ID），只有 Edge Function 能讀寫 |
| `deposit_receipts` | 舊表，本平台未使用（定位金收據在薪資系統專案） |

### Edge Functions

| 函式 | 用途 | 本 repo 有原始碼 |
|---|---|---|
| `teacher-auth` | 老師身分綁定與查詢（whoami／bind／list_for_binding） | 是 |
| `teacher-self-api` | 打卡、健康回報、請假與看板、職務交接、月曆提醒、待簽名薪資單查詢 | 是 |
| `class-api` | 點名、幼兒請假、班級日誌、班級與幼兒名單、全校出缺勤 | 是 |
| `contact-book` | 電子聯絡簿（老師端） | 是 |
| `guardian-api` | 家長端（目前用測試身分，正式上線前要改成 LINE ID Token 驗證） | 是 |
| `line-webhook` | 接收 LINE 事件：記錄群組 ID、主任傳「出勤」時 reply（JWT 驗證關閉） | 是 |
| `notify-line` | 官方帳號推播到群組（**會用掉每月推播額度**） | 是 |
| `notify-teacher-line` | 給薪資系統呼叫：依姓名私訊老師薪資單簽名連結（**會用掉額度**） | 否 |
| `debug-line-bot-info` | 除錯用，查 LINE bot 資訊，可刪除 | 否 |

`supabase-edge-functions/daily-leave-summary/` 有原始碼，但**目前沒有部署到 Supabase**，也沒有排程在跑（2026/12/19 確認）。

### 排程（pg_cron）

| 名稱 | 時間 | 做什麼 |
|---|---|---|
| `deactivate-withdrawn-children` | 每天 00:05（台灣時間） | 執行 `deactivate_withdrawn_children()`，把已過退托日的幼兒設為停用 |

### 跨專案整合（與薪資系統 `vicbgttehkqeqhyvtlet`）

- 薪資系統呼叫本專案 `notify-teacher-line` 私訊老師；本專案 `teacher-self-api` 呼叫薪資系統的 `payslip-for-teacher`
- 兩邊靠**老師姓名**對應：`teachers.name` 與薪資系統 `employees.name` 要完全一致

### 搬移或備份時要帶走的東西

| 項目 | 怎麼處理 |
|---|---|
| 資料表、函式、權限規則、pg_cron 排程 | `pg_dump` 匯出整個資料庫（連線字串在 Dashboard → Connect） |
| Auth 帳號（主任） | 搬到另一個 Supabase 可一起匯出；搬到別家要重建 |
| Edge Functions | 本 repo 沒有原始碼的兩支要先從 Dashboard 下載，再到新環境重新部署 |
| Secrets | `LINE_CHANNEL_ACCESS_TOKEN` 要重新設定；LINE Developers 的 Webhook URL、LIFF 網址也要改成新位置 |

## 資料夾說明

| 檔案 | 說明 |
|---|---|
| `index.html` | 老師／主任平台主程式 |
| `parent.html` | 家長聯絡簿 |
| `privacy.html` | 隱私權政策 |
| `*.sql` | 資料庫 migration，需在 Supabase SQL Editor 手動執行（`.vercelignore` 已排除，不會部署） |
| `supabase-edge-functions/` | Edge Functions 原始碼 |
| `calculator-tape*.html` | 另一個計算機小工具借放，與本平台無關，請勿刪除 |

真實個資（老師、幼兒姓名）不放在任何檔案中，一律在主任介面輸入。

## 文件

完整說明（功能操作、系統架構、聯絡簿規劃、更新紀錄）合併在本機 `05_操作說明/小蘋果老師行政平台_完整說明.md`。
