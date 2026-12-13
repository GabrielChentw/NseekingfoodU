# Google Services Runbook (G01)

## 1. 專案與區域設定
- **Firebase / GCP 專案名稱**：`nseekingfoodu-trial`
- **專案 ID**：`nseekingfoodu-trial-bd490`
- **計費方案**：Blaze（隨用隨付，搭配免費試用抵免額與預算告警控管）
- **Firestore 區域**：`asia-east1`（Standard 版、正式版模式）
- **Firebase Hosting 預設網域**：
  - `https://nseekingfoodu-trial-bd490.web.app`
  - `https://nseekingfoodu-trial-bd490.firebaseapp.com`
- **Authentication**：已啟用 Google 登入提供者

## 2. 已啟用 API 清單
- `Maps JavaScript API`
- `Places API (New)`
- `Cloud Tasks API`
- `Cloud Scheduler API`
- `Secret Manager API`

## 3. API 金鑰與 Secret Manager 規範
> 注意：本文件僅記錄資源名稱與限制規則，**嚴禁**填入任何明文 API 金鑰。

1. **前端地圖金鑰 (`nseekingfoodu-maps-web-key`)**
   - **API 限制**：`Maps JavaScript API`
   - **應用程式限制（HTTP 參照位址）**：
     - `localhost:5173/*`
     - `nseekingfoodu-trial-bd490.web.app/*`
     - `nseekingfoodu-trial-bd490.firebaseapp.com/*`
   - **本機環境變數**：寫入本機 `.env.local`（已列入 `.gitignore`）的 `VITE_GOOGLE_MAPS_API_KEY`

2. **後端地點查詢金鑰 (`nseekingfoodu-places-server-key`)**
   - **API 限制**：`Places API (New)`
   - **應用程式限制**：無（供後端／伺服器端呼叫使用）
   - **Secret Manager 密鑰名稱**：`GOOGLE_PLACES_API_KEY`（版本 1 已啟用）

## 4. 驗收檢查項目
- [x] Blaze 方案與 Firestore `asia-east1` 建立完成
- [x] 五項必要 API 皆已啟用
- [x] `nseekingfoodu-maps-web-key` 與 `nseekingfoodu-places-server-key` 建立並設定限制
- [x] `GOOGLE_PLACES_API_KEY` 存入 Secret Manager
- [x] 本機 `.env.local` 與 Places API Smoke Test 驗證通過

## G03 雲端任務佇列與補結算排程（I01 部署清單）

### 1. 建立 Cloud Tasks 佇列
- 專案：`nseekingfoodu-trial-bd490`
- 區域：`asia-east1`
- 建議佇列名稱：`room-settlement`
- 建立指令（於 Cloud Shell 或已登入 `gcloud` 的本機執行）：
  ```bash
  gcloud tasks queues create room-settlement \
    --project=nseekingfoodu-trial-bd490 \
    --location=asia-east1 \
    --max-attempts=5 \
    --min-backoff=5s \
    --max-backoff=60s
### 2. Cloud Tasks 投遞驗證與環境變數
- `createCloudTaskDispatcher` 會依 `runAtMs` 排程呼叫處理函式（`handleRoomTask`），重複的 `taskId` 由 Cloud Tasks 回傳 `409 ALREADY_EXISTS` 並轉換為 `already_queued`。
- I01 部署 Functions 時需綁定 OIDC 驗證用的服務帳號（具 Cloud Functions / Cloud Run Invoker 權限），並設定實際部署後的函式網址：
  - `APP_SERVICES_MODE=google`
  - `CLOUD_TASKS_LOCATION=asia-east1`
  - `CLOUD_TASKS_QUEUE=room-settlement`
  - `CLOUD_TASKS_TARGET_URL=<I01 部署後確認的 handleRoomTask HTTPS URL>`
  - `CLOUD_TASKS_INVOKER_SA=<I01 部署時指定的 Invoker 服務帳號 Email>`
- Secret Manager 綁定：`GOOGLE_PLACES_API_KEY`（已於 G01 建置，不寫入程式碼與版本庫）。

### 3. Cloud Scheduler 補結算排程（防漏網保險）
- 用途：定期觸發 `recoverOverdue`，補處理逾時或租約過期的房間結算，防止單次任務異常導致卡住。
- 建議頻率：每 1～2 分鐘執行一次（排程語法 `*/1 * * * *` 或 `*/2 * * * *`，時區 `Asia/Taipei`），目標為 I01 部署後的補結算端點並啟用 OIDC 驗證。

### 4. 前端 Maps 與環境切換（I01）
- 前端於 I01 建置／部署時設定 `VITE_APP_SERVICES_MODE=google` 與 `VITE_GOOGLE_MAPS_API_KEY`（限用已鎖定網域的 Web 金鑰，切勿提交真實值至 Git）。