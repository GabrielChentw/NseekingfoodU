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