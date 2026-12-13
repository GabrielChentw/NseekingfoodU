# Google 服務與 B 版合流實作計畫

> **For agentic workers:** Use the provider contracts in the existing handoff. Verify each behavior through its entry point and record the local and hosted checks separately.

**目標** 讓 B 版前端在現有 Firebase 應用中選用 Google Places、Google Maps 與 Cloud Tasks，並保有可以獨立驗收的本機模擬模式。

**架構** Google 模式從已核對的 Place ID 清單建立店家目錄。地圖渲染沿用共用地圖屬性。房間任務存入 Firestore 後交給 Cloud Tasks 投遞，私有處理器依現有的抽籤程式處理，Cloud Scheduler 補派未投遞的任務和逾期結算。

**依據** [Google 服務交接](./2026-12-01-google-services-handoff.md) · [B 版設計](../specs/2026-12-12-ncu-food-map-game-ui-design.md)

- [x] 對應 73 筆既有店家 ID 與 Google 核對表，用已確認的 68 家作為正式目錄，並保留人工備援時段的維護方式。新增核對一致性測試，修正 Places 請求參數並驗證 URL。
- [x] 在 `FoodMap` 依模式選擇地圖實作。Google 模式載入 Maps 失敗時仍可從店家清單選取，已關店或被剔除的候選標記跟著更新。
- [x] 在 Functions 入口接入正式目錄與 Google 時鐘。透過執行環境載入試用專案設定，Places 金鑰使用 Secret Manager。模擬模式隔離於 demo 專案。
- [x] 接入 Firestore 任務建立事件、Cloud Tasks 私有處理器與補結算排程。驗證重複投遞、回應重試、已完成任務、部署時的服務帳號與模擬模式守衛。
- [x] 維護環境範例與 Runbook，便於在試用端設定 Auth、Maps、Places 和佇列。
- [x] 驗證前後端建置、Google 轉接器、模擬器整合和四帳號瀏覽器流程，記錄能在此環境完成的 I01 檢查。

## 驗收結果

2026-12-13 本機前後端建置成功，8 條單元測試、29 條 Google 離線測試、8 條 Firebase 模擬器整合測試與 2 條四帳號 Chrome 流程通過。Windows 模擬器以序列執行模式驗收。Google 測試涵蓋應用的正式目錄、逐批地圖標記與清單備援、Places 回應、Cloud Tasks 投遞與部署時的 IAM 解析。

試用環境驗收待完成。此工作區缺少可用的試用專案登入與環境設定。取得設定後，依 [Google 服務 Runbook](../../runbooks/google-services.md) 驗證 Google 登入、正式地圖與 Places API、Cloud Tasks 的 OIDC 投遞及 Cloud Scheduler 補結算。
