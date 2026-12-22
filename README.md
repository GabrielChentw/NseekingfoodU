# NseekingfoodU｜央大美食地圖

在手機上找中央大學周邊正在營業的店，從好友名單開房揪團。每人最多選三家，投票結束後一起看輪盤揭曉。抽中的提議可給 1～5 顆松果，下次選店時可參考近七天的熱搜榜。

**線上試用** [央大美食地圖](https://nseekingfoodu-trial-bd490.web.app/)（Google 帳號登入）

**最新開發版本** [`integration/google-game-i01`](https://github.com/GabrielChentw/NseekingfoodU/tree/integration/google-game-i01) · [共用進度表](docs/superpowers/plans/2026-12-01-ncu-food-map-progress.md)

## 主要功能

- Google 登入、好友代號與即時好友／揪團通知。
- Google Maps 店家地圖與 Places 營業時間查詢，選餐時篩選正在營業的店家。
- 臨時揪團房間，房主開始三分鐘投票，每人最多選三家或放棄投票。
- 重複選擇的餐廳依票數加權，同一輪同步輪盤開獎。
- 抽籤後給予 1～5 顆松果，依實際評分統計近七天熱搜榜。
- 手機版 B 版遊戲風格、通知鈴鐺、Toast 提醒及松果吉祥物。

系統使用 React、TypeScript、Firebase Hosting、Authentication、Firestore、Cloud Functions、Google Maps／Places API、Cloud Tasks 與 Cloud Scheduler。正式目錄收錄 68 家已核對店家。

## 目前進度（2026-12-22）

| 項目 | 狀態 |
| --- | --- |
| V01～V07 主線 | 已完成本機驗收，合併至 `main` |
| B 版介面、Google 服務 | 已在 `integration/google-game-i01` 整合 |
| 即時通知與吉祥物 | PR #1 已合併，前端已部署至試用站 |
| 本機測試 | 2026-12-20 共 48 項通過（8 項單元、29 項 Google、8 項 Firebase 整合、3 項端到端） |
| I01 雲端驗收 | 三帳號實測通過，待補四人同步開獎、投票中途打烊、正式通知流程及雲端任務日誌與 API 用量 |

2026-12-22 已核對試用站的 JavaScript、CSS 與吉祥物圖檔，均與已通過本機驗收的 Google 模式建置相符。

## Windows 本機啟動

### 1. 進入專案資料夾

需要 Node.js 22.12 以上的 **22.x**、npm 與 Java 21 以上。第一次下載，請在準備放專案的上層資料夾執行：

```powershell
git clone --branch integration/google-game-i01 https://github.com/GabrielChentw/NseekingfoodU.git
Set-Location -LiteralPath '.\NseekingfoodU'
```

已有 checkout 時，直接切到含有 `package.json` 的 `NseekingfoodU` 資料夾，同步最新整合分支，再確認目前位置和版本。

```powershell
Get-Location
Test-Path -LiteralPath .\package.json
git fetch origin
git switch integration/google-game-i01
git pull --ff-only
node --version
java -version
```

`Test-Path` 顯示 `True` 後，初次或套件鎖定檔更新時安裝依賴：

```powershell
npm.cmd run install:local
```

### 2. 分兩個終端機啟動

在第一個 PowerShell 視窗的專案根目錄啟動 Firebase Emulator 和本機背景任務：

```powershell
npm.cmd run dev:emulators
```

看到 `All emulators ready` 後，在第二個 PowerShell 視窗切到同一個專案根目錄，啟動網頁：

```powershell
npm.cmd run dev:web
```

用 Chrome 或 Edge 開啟 Vite 印出的網址，預設是 `http://localhost:5173`。本機專案 ID 是 `demo-nseekingfoodu`，使用測試店家及營業時間。要結束時，在兩個終端機分別按 `Ctrl+C`。下次啟動會建立新的本機模擬資料。

### 3. 用不同帳號試揪團

1. 用 Chrome 一般視窗和無痕視窗各開一次網頁，輸入不同暱稱。四人測試可再加上 Edge 一般視窗與 InPrivate 視窗。
2. 房主用其他人的好友代號送邀請。對方接受後，房主在好友名單勾選成員並建立房間，受邀者各自加入。
3. 房主開始投票，每人最多選三家或放棄。全員回應或三分鐘到時，確認各畫面看到同一家店，再給松果。

### PowerShell 常見錯誤

| 訊息 | 處理方式 |
| --- | --- |
| `ENOENT` 或 `Could not read package.json` | 用 `Get-Location` 確認位於專案根目錄，等 `Test-Path -LiteralPath .\package.json` 回傳 `True` 再執行 npm。 |
| `MODULE_NOT_FOUND` 指向 `node_modules` | 在專案根目錄執行 `npm.cmd run install:local`，等安裝完成再啟動。 |
| `EADDRINUSE` 或模擬器連接埠已被使用 | 每台電腦啟動一組即可。若要重啟，先停止先前的本機實例。Auth、Firestore、Functions 的預設連接埠分別為 `9099`、`8080`、`5001`。 |

## 驗證

先停止手動啟動的模擬器及網頁開發伺服器，再執行測試。

```sh
npm run check
npm run test:unit
npm run test:google
npm run test:integration
npm run test:e2e
```

測試以 `demo-nseekingfoodu` 與本機店家資料驗證完整流程，Google 測試另外涵蓋地圖、Places、任務佇列與正式目錄。雲端驗收紀錄見共用進度表。

## 專案文件

| 文件 | 內容 |
| --- | --- |
| [第一版設計稿](docs/superpowers/specs/2026-12-01-ncu-food-map-design.md) | 選餐流程、營業篩選、抽籤與松果計分規則 |
| [系統架構與實作計畫](docs/superpowers/plans/2026-12-01-ncu-food-map-implementation-plan.md) | 系統架構、實作階段、驗收條件和 73 筆初始店家 |
| [共用進度表](docs/superpowers/plans/2026-12-01-ncu-food-map-progress.md) | 各階段的狀態、驗證證據和下一步 |
| [Google 服務交接](docs/superpowers/plans/2026-12-01-google-services-handoff.md) | 支線工作範圍、共用介面和合流驗收 |
| [Google 服務 runbook](docs/runbooks/google-services.md) · [店家核對表](docs/runbooks/google-place-verification.csv) | 試用環境設定與 73 筆分店核對紀錄 |

## 協作分工

- **主線 `main`** 負責產品邏輯與 V01～V07 本機驗收。開發使用 Firebase Emulator、測試店家和本機任務佇列。
- **Google 支線**負責 Firebase/GCP 試用環境、Maps、Places、Cloud Tasks 和 Place ID 核對。 [`integration/google-services`](https://github.com/GabrielChentw/NseekingfoodU/tree/integration/google-services)
- **I01 雲端試用 `integration/google-game-i01`** 整合 B 版、Google 服務及通知功能，共同完成雲端驗收。

同步時，把階段編號、狀態、驗證證據和下一步記在共用進度表。測試通過後可附上 commit 或 PR。
