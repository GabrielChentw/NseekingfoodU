# NseekingfoodU Google 服務支線交接

[共用進度表](./2026-12-01-ncu-food-map-progress.md) · [實作計畫](./2026-12-01-ncu-food-map-implementation-plan.md)

## 分工與交付

- **Google 服務負責人**接正式 Maps、Places 和 Cloud Tasks，設定試用用的 Firebase/GCP 環境，並整理店家分店與 Place ID 的核對結果。
- **主線**負責產品行為，包括登入與好友、房間與即時同步、店家是否可選、投票結算、輪盤、松果榜和四帳號測試。全部以 Firebase Emulator、測試店家和可控制時間的任務佇列完成。
- **專案維護者**維護獨立向店家確認的備援營業時間。Google 負責人交付核對紀錄，由主線整合者匯入版本控管的店家清單。

Google 支線使用 `integration/google-services`。G01 的環境配置和 G02 的分店核對可直接並行。主線在 V01 記錄共用介面的 commit，Google 支線同步該 commit 後再勾接程式。支線程式測試通過即可準備整合 PR。

| 所有者 | 可獨立修改的檔案 |
| --- | --- |
| Google 服務負責人 | `functions/src/integrations/google/places-provider.ts`、`functions/src/integrations/google/cloud-task-dispatcher.ts`、`web/src/integrations/google/GoogleMapSurface.tsx`、`tests/google/`、`docs/runbooks/google-services.md`、`docs/runbooks/google-place-verification.csv` |
| 主線 | 共用介面、測試替身、店家核心清單、業務邏輯、Firestore Rules、Firebase 應用程式入口和套件設定 |
| 整合者 | 在 I01 的 PR 掛接正式實作、匯入分店核對資料、更新共享設定與進度表。需要提早共用的依賴或介面變動，由主線先提交共享變更 |

## 共用介面

時間值是 UTC Unix 毫秒。主線有權決定最終營業資格、選票和結果。Google 支線只提供營業資料、地圖和任務投遞。

### PlaceDataProvider

介面在 `functions/src/catalog/place-provider.ts`。Google 版在 `functions/src/integrations/google/places-provider.ts`。

```ts
type Coordinates = { lat: number; lng: number };
type PlaceStatus = "operational" | "temporarily_closed" | "permanently_closed" | "unknown";
type PlaceHours = {
  coverageFromMs: number;
  coverageUntilMs: number;
  periods: ReadonlyArray<{ opensAtMs: number; closesAtMs: number }>;
};
type PlaceLookup =
  | { kind: "found"; status: PlaceStatus; hours: PlaceHours | null; position: Coordinates | null; hoursText: string | null }
  | { kind: "not_found" }
  | { kind: "unavailable"; reason: "timeout" | "quota" | "upstream" };

interface PlaceDataProvider {
  lookup(input: { placeId: string; requestedAtMs: number; purpose: "availability" | "details" }): Promise<PlaceLookup>;
}
```

- `hours: null` 表示時段未知。有效涵蓋期間內的 `periods: []` 表示沒有營業時段。涵蓋期與時段都採包含起點、不包含終點。24 小時營業店以資料涵蓋期間內的連續時段表示。
- 真實供應器轉換日期、跨日、多時段和特殊日，保留暫停及歇業狀態。主線判斷人工備援、確認候選、排程更新及結算前複查。部分資料不足時，回傳明確未知或錯誤類別。
- 查詢以用途決定必要欄位，並回報查詢逾時和限額問題。測試用去識別的自造 API 回應。Firestore 保留應用狀態與 Place ID，營業時段等 Google 原始內容只用於當次查詢流程。 [Places 欄位](https://developers.google.com/maps/documentation/places/web-service/place-details) · [Places 資料規範](https://developers.google.com/maps/documentation/places/web-service/policies)

### MapSurfaceProps

介面在 `web/src/map/map-surface.ts`。主線把已篩選的標記傳入 `FixtureMapSurface`，Google 版用相同屬性實作 `GoogleMapSurface`。

```ts
type MapSurfaceProps = {
  markers: ReadonlyArray<{ id: string; label: string; position: { lat: number; lng: number } }>;
  selectedId: string | null;
  onSelect: (restaurantId: string) => void;
};
```

地圖渲染提供的標記以及點選事件。主線維護可選清單、店卡和投票。正式底圖只在供應器被選用時載入 API，載入失敗時提示並保留主線的可選店家清單。

### TaskDispatcher

介面在 `functions/src/task-dispatcher.ts`，Google 版在 `functions/src/integrations/google/cloud-task-dispatcher.ts`。主線的房間任務處理器同時供本機測試和正式佇列使用。

```ts
type RoomTaskPayload = {
  roomId: string;
  attemptId: string;
  kind: "deadline" | "all_responded" | "availability_changed";
  restaurantId?: string;
};

interface TaskDispatcher {
  dispatch(input: { taskId: string; runAtMs: number; payload: RoomTaskPayload }): Promise<"queued" | "already_queued">;
}
```

支線把 `runAtMs` 交給佇列排程，使用傳入的穩定任務 ID。已有同 ID 任務回傳 `already_queued`，暫時性失敗交給共用的重試流程。試用端的 Cloud Tasks 和補結算排程僅呼叫經驗證的內部端點。 [Firebase 任務佇列](https://firebase.google.com/docs/functions/task-functions) · [Firebase 排程](https://firebase.google.com/docs/functions/schedule-functions)

## Google 支線驗收

| 階段 | 交付物 | 驗證 |
| --- | --- | --- |
| G01 試用環境 | 專案 ID、區域、登入網域、API／服務開通清單、計費設定、權限與金鑰配置名稱 | Google 登入、Functions 和 Maps 獨立 smoke check。文件只填資源名稱與配置方式 |
| G02 Places 與店家核對 | `PlaceDataProvider` 實作、API 錯誤與時段轉換測試、73 筆核對表 | 逐筆都有狀態，至少抽驗同名分店、跨日、假日公休、缺時段和暫停營業 |
| G03 Maps 與雲端任務 | `GoogleMapSurface`、`TaskDispatcher` 實作、佇列及補結算部署說明 | 驗證點圖回傳既有 store ID、標記移除、指定時間投遞、同 ID 重送及首次投遞失敗重試。真實業務結算於 I01 驗收 |

核對表最少記錄輸入名稱、獨立確認後的門市名稱、Place ID、核對狀態、是否仍需人工確認，以及核對日期。地圖瀏覽器金鑰以允許網域與 API 限制，Places key 放 Secret Manager。Firebase 專案、Cloud IAM 和 Google API 使用獨立試用設定，帳務與資源建立取得授權後操作。 [API 金鑰設定](https://developers.google.com/maps/documentation/javascript/get-api-key) · [Functions 部署需求](https://firebase.google.com/docs/functions/manage-functions)

## 合流與回退

- 主線 V01～V07 一律跑 `fixture`。本機模式使用 `demo-nseekingfoodu` 與 Emulator 端點，本機完整驗收不需 Maps／Places 金鑰或真實 Cloud Tasks。
- I01 的整合 PR 同時接入 `google` 模式。後端使用 `APP_SERVICES_MODE=google`，前端使用 `VITE_APP_SERVICES_MODE=google`。試用模式配置缺漏時，明確報出設定問題。保留原本可獨立執行的本機模式。
- I01 先跑本機測試，再在試用環境用四個帳號確認登入、店家狀態、投票期間打烊、全員離線後逾時結算和松果入榜。記錄 API 呼叫數、試用網址與版本。
- 若整合缺一項，進度表將該 Google 階段或 I01 標為待開始、進行中或卡住，主線依原順位繼續。若試用回歸，試用環境回到上個可用部署，主線持續用 `fixture` 驗證。
