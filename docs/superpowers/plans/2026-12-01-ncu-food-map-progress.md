# NseekingfoodU 第一版進度

更新日期 2026-12-08（台灣時間）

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

**主線下一步** V01～V07 已合併到 `main`，Google 服務可直接從 `main` 的共用介面開始串接。G02 和 G03 通過後進入 I01。

## Google 服務支線與合流

| 階段 | 負責 | 狀態 | 完成條件 | 驗證證據 |
| --- | --- | --- | --- | --- |
| G01 試用環境 | Google 服務負責人 | 已完成 | Firebase/GCP 試用設定、服務清單與金鑰配置文件可驗證 | [`fcff0a0`](https://github.com/GabrielChentw/NseekingfoodU/commit/fcff0a0) 支線 runbook 與自驗紀錄 |
| G02 Places 與店家核對 | Google 服務負責人 | 進行中 | Places 實作通過測試，73 筆各有分店核對狀態 | 核對表已合併。68 家已核對、4 家永久停業、1 家未找到。Places 介面待接入。 [店家核對表](../../runbooks/google-place-verification.csv) |
| G03 Maps 與雲端任務 | Google 服務負責人 | 待開始 | 地圖標記與任務投遞透過共用介面通過測試 | — |
| I01 雲端試用 | 共同 | 待開始 | V07、G01～G03 通過並在試用環境由四帳號走完整流程 | — |

**支線下一步** 從共用介面接入 G02 Places、G03 Maps 與 Cloud Tasks。

**共用介面** `59b86d5` 已由 [`e6a89dd`](https://github.com/GabrielChentw/NseekingfoodU/commit/e6a89dd33292a0f708ccb61228c3bb25d8e44884) 合併到 `main`。

每次同步用「階段、狀態、驗證證據、下一步」記錄，由主線彙整至本表。狀態用「待開始」、「進行中」、「卡住」或「已完成」。驗收通過後附 commit 或 PR，以及驗證指令和結果。卡住時填原因、處理人及下一個可做的動作。

## 同步紀錄

| 日期 | 完成與驗證 | 待完成或卡住 | 下一步 |
| --- | --- | --- | --- |
| 2026-12-01 | 設計稿已推送。計畫已拆成主線、Google 支線和合流驗收 | V01～V07、G01～G03、I01 待開始 | 主線 V01。支線 G01 及 G02 核對 |
| 2026-12-08 | 主線 V01～V07 已在本機完成。支線已有 G01 runbook 與 G02 核對表 | G02 串接、G03、I01 | 交接 `59b86d5` 的共用介面，再安排 I01 |
| 2026-12-08 | 主線實作、Google 環境文件與店家核對表已合併到 `main`。使用者已自行從 PowerShell 啟動並確認功能基本可用 | G02 串接、G03、I01 | 從 `main` 接 Places 介面，再完成 Maps、Cloud Tasks 和雲端驗收 |

## 本機驗收證據

- Node.js 22.23.5、Java 23、Firebase Emulator Suite 與本機 Google Chrome。
- Functions TypeScript 編譯與網頁型別檢查、Vite 打包均成功。
- 合併前單元測試 7/7、Firebase 整合測試 5/5、四瀏覽器端到端測試 2/2。合併版重新建置、7 個單元測試及兩條四瀏覽器案例均通過。合併版的整合測試重跑時，有一個案例因 Firebase 模擬器載入失敗而未完成。
- 離線案例在四頁全關後只推進測試時鐘，由背景佇列結算。重連後讀到同一筆結果。
- I01 驗收範圍包含正式地圖、營業資料、Google 登入及 Cloud Tasks。
