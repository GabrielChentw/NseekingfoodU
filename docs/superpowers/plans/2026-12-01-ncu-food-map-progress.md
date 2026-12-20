# NseekingfoodU 第一版進度

更新日期 2026-12-20（台灣時間）

[第一版設計稿](../specs/2026-12-01-ncu-food-map-design.md) · [系統架構與實作計畫](./2026-12-01-ncu-food-map-implementation-plan.md) · [Google 服務支線交接](./2026-12-01-google-services-handoff.md) · [Windows 本機啟動](../../../README.md#windows-本機啟動)

## 主線

V01～V07 用 Firebase Emulator、測試地圖和店家、可控制時間的佇列驗收。

| 階段 | 狀態 | 完成條件 | 驗證證據 |
| --- | --- | --- | --- |
| 設計與流程 | 已完成 | 手機流程、營業過濾、投票與松果規則已確認，設計稿已推送 | [`5bd6a6a`](https://github.com/GabrielChentw/NseekingfoodU/commit/5bd6a6a0c6bd3c842838d97208c5401c13d80527) |
| V01 本機專案 | 已完成 | 網頁、Functions 與 Firebase 模擬器能啟動。三個共用介面已提交 | `59b86d5`。Node.js 22 型別檢查、建置和模擬器啟動測試 |
| V02 登入與好友 | 已完成 | 兩個測試帳號能交換好友代號、接受邀請後互見好友 | `social.test.ts` 通過，包含邀請重送及跨帳號拒絕讀取 |
| V03 地圖與營業時間 | 已完成 | 73 筆已進初始清單，測試資料涵蓋開關店、跨日及人工補時段 | 已核計 73 個唯一店家 ID，`eligibility.test.ts` 的 4 個案例通過 |
| V04 開房與投票 | 已完成 | 好友進房後由房主倒數 180 秒。每人可送出最多三家或放棄 | `meal.test.ts` 通過。房主權限、三家上限、放棄與到期拒收 |
| V05 逾時與同步抽籤 | 已完成 | 測試佇列可提前或逾時結算，結果唯一，打烊店票券被剔除 | `draw.test.ts`、`meal.test.ts` 通過。重複選店權重、打烊剔除與逾時 |
| V06 松果與熱搜榜 | 已完成 | 三人給 5、4、3 顆增加 12 分。近 7 天與營業條件的榜單測試通過 | `meal.test.ts` 通過。實際評分人數、重送和七天邊界 |
| V07 四人本機驗收 | 已完成 | 四個測試帳號完成端到端驗收，留下指令、commit 和測試結果 | 兩條 Chrome 端到端皆通過。使用者回報已自行用 PowerShell 啟動並試用功能 |

V01～V07 已合併到 `main`。兩條開發分支的測試與合流進度如下。

## B 版前端「揪團遊戲」

已推送到 [`feature/game-ui`](https://github.com/GabrielChentw/NseekingfoodU/tree/feature/game-ui)，並已與 Google 服務合流到 I01 整合分支。新版首頁有揪團、地圖與好友邀請入口。投票頁固定倒數與操作區，並在選店前顯示近七天松果榜。開獎後可給 1–5 顆松果或略過。

前後端建置與 7 條單元測試通過。Windows 的模擬器平行模式曾逾時，改用序列模式重跑後，5 條整合測試、2 條四帳號 Chrome 流程均通過。首頁已檢查 320、390 和 1240 px 寬度。 [實作提交 `ff6a675`](https://github.com/GabrielChentw/NseekingfoodU/commit/ff6a67542ea5b8d5227748a07fb339bcf0bb2b74) · [B 版設計稿](https://github.com/GabrielChentw/NseekingfoodU/blob/feature/game-ui/docs/superpowers/specs/2026-12-12-ncu-food-map-game-ui-design.md) · [實作與驗收紀錄](https://github.com/GabrielChentw/NseekingfoodU/blob/feature/game-ui/docs/superpowers/plans/2026-12-12-ncu-food-map-game-ui.md)

## Google 服務支線與合流

| 階段 | 負責 | 狀態 | 完成條件 | 驗證證據 |
| --- | --- | --- | --- | --- |
| G01 試用環境 | Google 服務負責人 | 已完成 | Firebase/GCP 試用設定、服務清單與金鑰配置文件可驗證 | [`fcff0a0`](https://github.com/GabrielChentw/NseekingfoodU/commit/fcff0a0) 支線 runbook 與自驗紀錄 |
| G02 Places 與店家核對 | Google 服務負責人 | 進行中 | Places 接入應用並在試用環境驗證，73 筆各有分店核對狀態 | 68 家已核對並納入正式目錄、4 家永久停業、1 家未找到。試用站已實測 Google Maps 營業時間及投票前營業篩選。投票中途打烊與 API 用量待核對。 [店家核對表](../../runbooks/google-place-verification.csv) |
| G03 Maps 與雲端任務 | Google 服務負責人 | 進行中 | Google Maps 地圖與 Cloud Tasks 投遞接入應用並在試用環境驗證 | 試用站已實測地圖及所有三個測試帳號離開網站後的逾時結算。Cloud Tasks 投遞與 Scheduler 補結算的執行紀錄待驗證。 |
| I01 雲端試用 | 共同 | 進行中 | 在試用環境由四個 Google 帳號走完整流程 | [整合分支](https://github.com/GabrielChentw/NseekingfoodU/tree/integration/google-game-i01) 的 `9a6088f` 曾於試用站完成三帳號驗收。四帳號同步開獎、營業時間中途變更及雲端日誌待核對。 |

## 站內通知與吉祥物

2026-12-20 [PR #1](https://github.com/GabrielChentw/NseekingfoodU/pull/1) 已合併至 `integration/google-game-i01` 的 [`dd46c13`](https://github.com/GabrielChentw/NseekingfoodU/commit/dd46c131eaefd87b1bf150635adf4a4a1422d29e)。新增站內即時好友及揪團通知、通知鈴鐺與未讀數、分頁標題徽章、Toast 提醒、接受好友與加入房間、過期邀請提示、手動略過及松果吉祥物 Logo。

本機建置及 48 項驗收通過（8 項單元、29 項 Google 相關、8 項 Firebase 整合、3 項瀏覽器端到端測試）。新增 `tests/e2e/notifications.spec.ts` 驗證吉祥物圖像、即時邀請、通知未讀數、接受好友、Toast 入房、過期邀請及重開頁面後維持略過狀態。既有兩項四帳號揪團測試亦通過。後端第一次冷啟動逾時一項，預熱模擬器後重跑 8/8 通過。

**部署狀態：卡住。** Google 模式 Hosting 已打包並驗證內容。執行 `firebase deploy --only hosting --project nseekingfoodu-trial-bd490 --non-interactive` 回傳 `Failed to authenticate, have you run firebase login?`。試用站仍為舊版。待具有試用專案 Hosting 部署權限的帳號完成 Firebase CLI 登入後發布，並實測正式站的通知功能。

**共用介面** `59b86d5` 已由 [`e6a89dd`](https://github.com/GabrielChentw/NseekingfoodU/commit/e6a89dd33292a0f708ccb61228c3bb25d8e44884) 合併到 `main`。

每次同步用「階段、狀態、驗證證據、下一步」記錄，由主線彙整至本表。狀態用「待開始」、「進行中」、「卡住」或「已完成」。驗收通過後附 commit 或 PR，以及驗證指令和結果。卡住時填原因、處理人及下一個可做的動作。

## I01 雲端實測還缺什麼

試用專案是 `nseekingfoodu-trial-bd490`，區域 `asia-east1`，試用站已上線。2026-12-15 核對當時的 Hosting 前端建置與整合分支 `9a6088f` 相符。三個 Google 帳號的真實揪團、營業篩選、離線逾時結算及松果入榜已實測。 [試用網站](https://nseekingfoodu-trial-bd490.web.app/) · [I01 Runbook](https://github.com/GabrielChentw/NseekingfoodU/blob/9a6088f5cf82d42b64dfb13a71cc9e4fa56518f9/docs/runbooks/google-services.md)

| 項目 | 待設定或確認 |
| --- | --- |
| 試用專案存取 | Firebase CLI 需登入具有試用專案 Hosting 部署權限的 Google 帳號。Cloud Logging 需要日誌檢視權限，用以核對 Cloud Tasks 與 Scheduler。四帳號驗收需確認第四個帳號的瀏覽器設定檔。 |
| 前端 Firebase 與 Maps | Google 登入及地圖已於試用站運作。新前端可使用既有試用 Firebase Web 與 Maps 公開設定打包。部署後需核對實際上線資源與新通知行為。 |
| Functions 與 Places | 試用站已顯示真實店家營業時間並在投票前排除打烊店家。後續核對部署版本、Places 實際用量及投票期間營業資格變更。 |
| Cloud Tasks 與 IAM | 確認 `asia-east1` 有 `room-settlement` 佇列，或填入實際的 `CLOUD_TASKS_LOCATION` 與 `CLOUD_TASKS_QUEUE`。指定 `CLOUD_TASKS_INVOKER_SA`，取得私有 `handleRoomTask` 的 HTTPS 網址後填 `CLOUD_TASKS_TARGET_URL`。確認 Functions 的 Cloud Tasks Enqueuer 與 `iam.serviceAccounts.actAs` 權限、Cloud Tasks 服務代理的 OIDC 憑證權限，以及目標函式的 Cloud Run Invoker 綁定。 |
| 部署資源 | Hosting 與主要 Functions 已上線並供三帳號驗收。確認 Firestore 觸發器的任務投遞、`recoverOverdue` 排程執行紀錄及新 Hosting 發布版本。 |

三個帳號同一輪投票時，兩人選 7-11、一人未投，全部離開網站後於截止後回來均看到 7-11 ×2。接著兩人給 5 顆及 4 顆松果，第三人略過，下一輪熱搜榜由 6 顆增為 15 顆。太極飯糰休息中時未列出供投票。未授權請求呼叫餐廳清單及私有任務處理器分別回傳 401、403。仍需完成四人同輪即時開獎、打烊中途移除及雲端任務紀錄與用量驗收。 [本機驗收紀錄](https://github.com/GabrielChentw/NseekingfoodU/blob/9a6088f5cf82d42b64dfb13a71cc9e4fa56518f9/docs/superpowers/plans/2026-12-13-ncu-food-map-google-game-i01.md)

## 同步紀錄

| 日期 | 完成與驗證 | 待完成或卡住 | 下一步 |
| --- | --- | --- | --- |
| 2026-12-01 | 設計稿已推送。計畫已拆成主線、Google 支線和合流驗收 | V01～V07、G01～G03、I01 待開始 | 主線 V01。支線 G01 及 G02 核對 |
| 2026-12-08 | 主線 V01～V07 已在本機完成。支線已有 G01 runbook 與 G02 核對表 | G02 串接、G03、I01 | 交接 `59b86d5` 的共用介面，再安排 I01 |
| 2026-12-08 | 主線實作、Google 環境文件與店家核對表已合併到 `main`。使用者已自行從 PowerShell 啟動並確認功能基本可用 | G02 串接、G03、I01 | 從 `main` 接 Places 介面，再完成 Maps、Cloud Tasks 和雲端驗收 |
| 2026-12-12 | B 版前端已推送並通過本機四帳號驗收。Google 支線已上傳 G02、G03 的實作與測試 | B 版與 Google 支線待合流。Google 服務接線及 I01 雲端驗收待完成 | 接入 Google 服務，確認合流後的四帳號流程 |
| 2026-12-13 | B 版與 Google 服務已合流並推送。8 項單元、29 項 Google 離線、8 項 Firebase 整合及 2 項四帳號驗收通過。 [`9a6088f`](https://github.com/GabrielChentw/NseekingfoodU/commit/9a6088f5cf82d42b64dfb13a71cc9e4fa56518f9) | I01 試用專案存取、環境設定、雲端資源確認及四帳號實測 | 照 I01 設定表準備試用部署，再走一次四帳號流程 |
| 2026-12-15 | 試用站三帳號登入、營業篩選、離線逾時、×2 抽籤及松果榜增量 +9 實測通過 | 四人同輪開獎、投票中途打烊、Cloud Tasks／Scheduler 日誌、API 用量 | 補齊第四個測試帳號與雲端檢視權限 |
| 2026-12-20 | [通知功能 PR #1](https://github.com/GabrielChentw/NseekingfoodU/pull/1) 已合併，建置、48 項本機驗收通過（含新增通知測試） | 新版 Hosting 部署及正式站通知驗收卡在 Firebase CLI 登入 | 具有試用專案 Hosting 部署權限的帳號登入後，發布及驗證新版本 |

## 本機驗收證據

- Node.js 22.23.5、Java 23、Firebase Emulator Suite 與本機 Google Chrome。
- Functions TypeScript 編譯與網頁型別檢查、Vite 打包均成功。
- 合併前單元測試 7/7、Firebase 整合測試 5/5、四瀏覽器端到端測試 2/2。合併版重新建置、7 個單元測試及兩條四瀏覽器案例均通過。合併版的整合測試重跑時，有一個案例因 Firebase 模擬器載入失敗而未完成。
- 離線案例在四頁全關後只推進測試時鐘，由背景佇列結算。重連後讀到同一筆結果。
- I01 驗收範圍包含正式地圖、營業資料、Google 登入及 Cloud Tasks。
