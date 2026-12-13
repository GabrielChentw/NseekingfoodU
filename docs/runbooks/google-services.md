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
  ```

### 2. Cloud Tasks 投遞驗證與環境變數

- 從 [Functions 環境範例](../../functions/.env.example) 建立本機的 `functions/.env.nseekingfoodu-trial-bd490`。設定 `APP_SERVICES_MODE=google`、佇列區域與名稱，以及 OIDC 使用的 `CLOUD_TASKS_INVOKER_SA`。Places 取用 G01 建立的 Secret Manager `GOOGLE_PLACES_API_KEY`。 [Firebase Secret Manager 綁定](https://firebase.google.com/docs/functions/config-env)
- 首次部署可先部署私有的 `handleRoomTask`，用 `gcloud functions describe handleRoomTask --gen2 --region=asia-east1 --project=nseekingfoodu-trial-bd490 --format="value(serviceConfig.uri)"` 取得 HTTPS 網址，再填入 `CLOUD_TASKS_TARGET_URL` 後部署其餘 Functions。
- 給投遞用的 Functions 執行身分 Cloud Tasks Enqueuer 權限，以及對 OIDC 服務帳號的 `iam.serviceAccounts.actAs`，並確認 Cloud Tasks 的服務代理可替該帳號產生憑證。Firebase 部署會依同一個 `CLOUD_TASKS_INVOKER_SA` 綁定私有函式的 Cloud Run Invoker。部署後確認 IAM 綁定。 [Cloud Tasks 驗證與 IAM](https://docs.cloud.google.com/tasks/docs/creating-http-target-tasks)
- `enqueueRoomTask` 在 Firestore 建立任務後依 `runAtMs` 投遞，重送沿用相同 `taskId`。Cloud Tasks 回傳 `409 ALREADY_EXISTS` 時可接著更新投遞狀態。接收端由 Cloud Run IAM 驗證，並以 Firestore 存下的任務內容執行。

### 3. Cloud Scheduler 補結算排程

部署 `recoverOverdue` 時，Firebase 會建立每兩分鐘執行的 Cloud Scheduler 工作。這個工作會補派仍待投遞的任務，也會重試投票逾時或結算租約已過期的房間。 [Firebase Scheduled Functions](https://firebase.google.com/docs/functions/schedule-functions)

### 4. 前端 Maps 與環境切換（I01）

- 建置前從 [前端環境範例](../../web/.env.example) 建立本機的環境設定，填入同一試用專案的四個 Firebase Web 欄位、`VITE_APP_SERVICES_MODE=google` 與限用網域的 `VITE_GOOGLE_MAPS_API_KEY`。
- 正式店家以 [核對表](./google-place-verification.csv) 的核對狀態與 Place ID 為準。維護者確認新的分店時，同步更新部署用的 [店家 Place ID 映射](../../functions/src/catalog/google-place-verification.ts)。人工營業備援填入 [店家清單](../../functions/src/catalog/restaurants.ts) 的 `googleFallbackHoursById`，並記錄來源。
- 開啟地圖後會逐批請求要顯示的店家標記。首頁最多 68 次明細查詢，房間以當輪候選數為上限。Google Maps 載入失敗時仍可用清單選店。試用時記錄 Maps 與 Places 請求數，並確認版面上的資料標示和上線所需的使用條款與隱私權政策。 [Places 資料與標示規範](https://developers.google.com/maps/documentation/places/web-service/policies)

### 5. 驗收

- 本機用 `npm.cmd run check`、`npm.cmd test`、`npm.cmd run test:google`、`npm.cmd run test:integration` 與 `npm.cmd run test:e2e` 驗證建置、Google 轉接器及四帳號流程。
- 雲端先確認 Google 登入、底圖、店家營業時間和佇列投遞，再用四帳號驗證投票期間打烊、離線逾時、同一抽籤結果及松果入榜。確認沒有登入及 IAM 權限的請求無法呼叫私有任務處理器。
