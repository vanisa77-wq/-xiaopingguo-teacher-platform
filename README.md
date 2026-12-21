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
| `teachers` | 老師名單、`teacher_code`（員工編號，見下方）、`line_user_id`（LINE 綁定）、`binding_code`、`is_director`、`is_active` |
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

### 員工編號（`teachers.teacher_code`，2026/12/21 起）

- 格式：**T＋民國到職年 3 碼＋當年到職順序 2 碼**，例如 T10101＝101 年第 1 位到職、T11601＝116 年第 1 位
- 一人一號，離職不回收；再度到職沿用第一次到職時的編號（在名單中重新啟用，不要新增）
- 與 work.smithapple.tw 新系統、員工編號對照表（含 114 年後離職人員共 37 人）同一套
- 2026/12/21 由舊的 T001～T016 一次換成新編號。其他資料表都用 `teacher_id`（uuid）關聯，LINE 綁定用 `line_user_id`／`binding_code`，都不受編號影響
- 前端只在三個地方用到編號：老師名單顯示、新增老師（可手填，留空依今年自動接續）、匯出報表。健康回報的手機暫存改用 `teacher.id` 當 key

| 舊 | 新 | 舊 | 新 | 舊 | 新 | 舊 | 新 |
|---|---|---|---|---|---|---|---|
| T001 | T10901 | T005 | T11506 | T009 | T11411 | T013 | T10102 |
| T002 | T10601 | T006 | T11412 | T010 | T10701 | T014 | T11305 |
| T003 | T11505 | T007 | T11403 | T011 | T11203 | T015 | T11202 |
| T004 | T10501 | T008 | T10101 | T012 | T11503 | T016 | T11507 |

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

## 已知缺失與待處理（2026/12/19 盤點）

### 第一級：上線前一定要處理

1. **家長端還在用測試身分**：`guardian-api` 沒有驗證 LINE ID Token，家長聯絡簿正式上線前必須改成和 `teacher-auth` 相同的驗證方式
2. **薪資系統專案的資安漏洞**：老師平台呼叫的薪資系統專案（`vicbgttehkqeqhyvtlet`）薪資資料表開放公開金鑰讀寫，詳見 `vanisa77-wq/salary` README 的「已知缺失」。統合時要一起處理

### 第二級：文件與實際不符、功能缺漏

3. **每日請假摘要沒有在跑**：文件寫每天 07:30、19:00 由排程推播今日／明日請假，但 `daily-leave-summary` 目前**沒有部署**，pg_cron 也沒有這個排程。現在唯一的排程是 `deactivate-withdrawn-children`
4. **兩支 Edge Function 不在 repo**：`notify-teacher-line`（薪資單私訊）、`debug-line-bot-info` 只存在 Supabase 上，要先從 Dashboard 下載保存；所有 Edge Function 都是手動貼到 Dashboard 部署，沒有版本控管
5. **LINE 推播額度**：官方帳號每月 200 則免費，`notify-line` 的備援推播和 `notify-teacher-line` 會消耗額度，2026/07 曾經用光
6. **跨專案靠姓名對應**：`teachers.name` 要和薪資系統 `employees.name` 完全一致
7. **SQL migration 手動執行、沒有紀錄**：repo 根目錄的 `*.sql` 要在 SQL Editor 手動跑，沒有記錄哪些已經執行過；另有 `debug_*.sql` 除錯檔
8. **本機 git 有 macOS 隱藏檔問題**：外接硬碟上的 `.git/objects/pack/` 有 `._pack-*.idx` 檔案，git 每次操作都跳 `non-monotonic index` 錯誤，要刪掉 `.git` 裡所有 `._*` 檔

### 第三級：清理

9. repo 根目錄有 21 個 `calculator-tape*.html`（另一個計算機小工具），會被公開部署，統合時應移出
10. 沒在用的表：`deposit_receipts`（定位金收據在薪資系統專案）
11. 已離職的 5 位老師 LINE 綁定仍在（`is_active=false` 已擋住登入），離職流程應同時清除 `line_user_id`；在職的廖偉翔尚未綁定
12. 所有 Edge Function 的 CORS 是 `Access-Control-Allow-Origin: *`，統合後應限定網域
13. 完整說明文件 `05_操作說明/小蘋果老師行政平台_完整說明.md` 在本機、不在 repo，交接時要另外提供

## 統合到 smithapple.tw：交接資訊（2026/12/19 整理）

目標：把目前分散的系統統一到 **smithapple.tw** 一個網站。以下是現況與搬移時一定要處理的項目。

### 現況：兩個網站、兩個 Supabase 專案

| 系統 | 網址 | 託管 | GitHub repo | Supabase 專案 |
|---|---|---|---|---|
| 薪資系統＋定位金收據＋肖像同意書 | smithapple-tools.pages.dev | Cloudflare Pages | `vanisa77-wq/salary` | Smithapple（`vicbgttehkqeqhyvtlet`） |
| 老師行政平台＋家長聯絡簿 | xiaopingguo-teacher-platform.vercel.app | Vercel | `vanisa77-wq/-xiaopingguo-teacher-platform` | smithapple-teacher-platform（`pispcttvyadsdcfhrjon`） |

- 兩個 repo 都是**公開**的；都是純靜態 html，沒有建置流程，推送 `main` 後 1～2 分鐘自動上線
- 兩個 Supabase 專案在同一個組織（vanisa77-wq's Org），主機都在東京
- 兩邊互相呼叫：薪資 → `notify-teacher-line`（私訊老師）；老師平台 → `payslip-for-teacher`（查待簽名薪資單），靠**老師姓名**對應
- 帳號：GitHub `vanisa77-wq`；Cloudflare、Supabase、Vercel、LINE Developers 的登入帳號由園方提供（不寫在公開 README）
- 本機才有的完整文件（不在 repo，交接時要另外給）：`10smithapple-tools網站原始碼/規格文件/薪資系統說明書.md`、`11老師行政平台/05_操作說明/小蘋果老師行政平台_完整說明.md`

### LINE 設定（換網域時一定要改）

| 項目 | 目前的值 | 換網域時 |
|---|---|---|
| LINE Login channel ID | `2010502859` | — |
| LIFF ID | `2010502859-Lw8Btj2R`（寫死在老師平台 `index.html`） | LINE Developers 把 LIFF Endpoint URL 改成新網址，否則老師無法登入 |
| Messaging API 官方帳號 | 小蘋果托嬰中心｜老師行政平台 | — |
| Webhook URL | `https://pispcttvyadsdcfhrjon.supabase.co/functions/v1/line-webhook` | Supabase 專案不變就不用改；換專案要改 |
| 通知群組 | 「小蘋果smithapple」，群組 ID 存在 `app_settings` | 換專案要讓官方帳號在群組觸發一次事件重新記錄 |
| 推播額度 | 每月 200 則免費 | 新功能一律改用 `liff.sendMessages()` 或 reply |
| 家長官方帳號／LIFF | 尚未申請 | 統合時一併規劃 |

### 寫死在程式裡、換網域要改的網址

| 位置 | 內容 |
|---|---|
| 老師平台 `index.html`（薪資單頁） | `https://smithapple-tools.pages.dev/payslip?token=…` |
| 薪資 `summary.html`（產生簽名連結） | 用 `location.origin` 組網址，不用改，但產生連結的頁面放在哪個網域，連結就是哪個網域 |
| 老師平台 `teacher-self-api` | `https://vicbgttehkqeqhyvtlet.supabase.co/functions/v1/payslip-for-teacher` |
| 薪資 `summary.html` | 呼叫 `https://pispcttvyadsdcfhrjon.supabase.co/functions/v1/notify-teacher-line` |
| 各頁面 | Supabase 網址與前端公開金鑰（兩個專案各自寫在 html 裡） |

### 搬移步驟建議

1. **先修資安**（見「已知缺失」第一級），再搬家，避免把漏洞一起搬過去
2. 決定 Supabase 要不要合併成一個專案。合併的話，老師名單統一一張表，用 id 取代「姓名對應」
3. 決定網址結構（例如 `/salary/`、`/teacher/`、`/forms/`、`/parent/`），一個 repo、一個託管
4. 改寫死的網址、LIFF Endpoint URL、Supabase Auth 的 Site URL／Redirect URLs
5. **舊網址保留轉址**：老師手上已經收到的簽名連結是 `smithapple-tools.pages.dev/payslip?token=…`，家長收到的定位金、同意書連結也是舊網址，關掉會全部失效
6. Edge Functions 的 `Access-Control-Allow-Origin` 目前全是 `*`，搬完改成只允許 smithapple.tw
7. 搬之前先用 `pg_dump` 備份兩個資料庫＋薪資專案 Storage 的 46 個檔案
