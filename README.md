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

詳細說明在本機 `05_操作說明/`：

- `小蘋果老師行政平台_操作說明.md`：功能操作
- `小蘋果老師行政平台_系統架構.md`：技術架構、資料表、權限
