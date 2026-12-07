# NseekingfoodU v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal**

交付一個手機可用的央大美食地圖，讓好友在臨時房間從營業中店家選餐、共同揭曉輪盤，並用松果評分建立近期熱搜榜。

**Architecture**

Firebase Hosting 提供手機網頁，Firebase Authentication 驗證帳號，Firestore 即時同步房間畫面。Cloud Functions 獨立驗證身分、投票與店家狀態，Cloud Tasks 負責在瀏覽器全關閉時仍能結算。Google Maps 提供底圖，Places API 提供即時查詢的營業資訊。

**Tech Stack**

React、Vite、TypeScript、Node.js 22 LTS（本機至少 22.12）、npm、Firebase Hosting、Firebase Auth、Cloud Firestore、Cloud Functions 第 2 代、Cloud Tasks、Google Maps JavaScript API、Places API（New）。本機用 Firebase Emulator Suite（Java 21）、Vitest 及 Playwright。Firestore、Functions、Cloud Tasks 建議同放台灣 `asia-east1`，最後用 Cloud Scheduler 協助補結算。 [Vite 需求](https://vite.dev/guide/) · [Firestore 據點](https://firebase.google.com/docs/firestore/locations) · [Functions 據點](https://firebase.google.com/docs/functions/locations) · [Cloud Tasks 據點](https://docs.cloud.google.com/tasks/docs/locations)

**Spec**

[第一版設計稿](../specs/2026-12-01-ncu-food-map-design.md) · [共用進度表](./2026-12-01-ncu-food-map-progress.md) · [Google 服務支線交接](./2026-12-01-google-services-handoff.md)

## Global Constraints

- 一般 Google 帳號即可登入。好友名單長期保留。每餐開一個臨時房間，四人是測試用例，正式流程以實際進房成員為準。
- 房主按開始後，後端先確認店家。選擇頁初次顯示及投票期間的地圖和熱搜榜，只提供確認營業中的店。Google 缺少時段時使用維護者獨立確認的資料，明確歇業的狀態優先。
- 店家清單以使用者提供的 73 筆為起點。分店和營業資訊無法核對時，在清單保留待核對狀態。維護入口是版本控管中的店家清單。
- 候選清單準備好後給完整 `180_000 ms`。每人送出 1～3 間不同的店或放棄，送出一次後鎖定。全員回應或到達期限就結算。以伺服器時間為準。
- 同一家店每被一人選中就增加一格等機率選項。輪盤由後端產生一筆結果，房內在線的人自動播放，重連者讀取同一結果。
- 結果揭曉後給 1～5 整數顆松果或略過。每輪每人最多一筆。榜單加總最近 `7 × 24 小時`內實際收到的松果。榜單排序與輪盤權重各自計算。
- Google 原始回傳的營業時段、說明、地址及評價保持在當次查詢及顯示流程，Firestore 裡保存 Place ID、自有清單和應用程式房間狀態。後端實際寫入資料逐欄比對 Places 使用規範。 [Places 資料處理規範](https://developers.google.com/maps/documentation/places/web-service/policies) · [服務專屬條款](https://cloud.google.com/maps-platform/terms/maps-service-terms)

## 系統架構

```mermaid
flowchart LR
    U["房主與好友的手機網頁<br/>React · Firebase Hosting"] --> A["Firebase Auth<br/>登入與使用者身分"]
    U --> F["Cloud Functions<br/>好友、房間、投票、松果"]
    U -->|"訂閱房間狀態及結果"| D[("Firestore<br/>帳號、好友、房間、選票、評分")]
    U --> M["Google Maps JavaScript API<br/>底圖與店家標記"]
    F -->|"核對營業時段"| P["Places API（New）"]
    C["版本控管店家清單<br/>Place ID 與人工補記"] --> F
    F -->|"驗證後寫入及結算任務紀錄"| D
    D -->|"觸發待投遞任務"| W["Functions 任務轉送"]
    W --> Q["Cloud Tasks<br/>延遲執行、重試"]
    Q -->|"結算或重新檢查營業狀態"| F
    S["Cloud Scheduler<br/>補結算逾期房間"] --> F
```

- **瀏覽器**負責地圖、選店、倒數顯示和輪盤動畫。從 Firestore 訂閱房間狀態，以伺服器回傳時間與期限顯示倒數。透過 Functions 提交命令。
- **Functions**以登入憑證識別帳號。以交易鎖定成員、送出選票、保存唯一結果和防止重複評分。逾時判斷以後端收到請求的時間為準，收到但尚在查店家狀態的請求必須趕在結算鎖定前成功寫入才算正式送出。Firestore 的交易可以在競爭時重試，外部 API 呼叫和任務投遞放在交易回呼之外。 [Firestore 交易](https://firebase.google.com/docs/firestore/manage-data/transactions)
- **Cloud Tasks**在截止時呼叫內部結算函式。Firestore 與任務佇列之間用待投遞任務紀錄，將房間狀態與應投遞的任務一起寫入。重複投遞可以重試，結算只產生一個結果。若任務延後或用完重試，排程函式會找出逾期或結算認領已過期的房間，走同一條結算流程。 [Firebase 任務佇列](https://firebase.google.com/docs/functions/task-functions) · [排程函式](https://firebase.google.com/docs/functions/schedule-functions)
- **營業過濾**每輪開始做一次整批候選查詢。由後端用台灣時間比對營業時段，符合才寫入當輪候選店家 ID。針對投票期間有開關店變更的店排程重新檢查，只更新受影響的店。提交時重新核對選到的店，結算時重查已得票的唯一店家。門市詳細時段在開啟店卡時按需查詢。這些額外查詢要納入正式試用的用量估算。
- **狀態順序** `lobby → preparing → voting → closing → completed / no_result`。查店失敗或沒有已知營業中的店時，房間回到 `lobby`，由房主查看訊息。完成抽籤前離線的人重連後讀回已存在的結果。

### 主線與 Google 服務支線

以下的「主線」是產品實作工作。每階段可以各開短分支，驗收後合入 `main`。Google 服務用 `integration/google-services`。兩邊以交接文件定義的介面對接。V01 先把共用介面和測試替身接到本機，Google 支線也可同時做雲端設定和店家資料核對。

| 邊界 | 主線 | Google 服務支線 |
| --- | --- | --- |
| 帳號與房間 | Firebase SDK 的產品流程、Firestore 權限與狀態、Emulator 測試 | 試用 Firebase 專案、Google 登入提供者與網域、Hosting、Functions、Firestore 的環境配置 |
| 店家與地圖 | 版本控管清單的格式、營業篩選及人工備援、測試店家、選店和地圖頁 | Google Maps 底圖元件、Places API 資料轉換、分店及 Place ID 核對結果 |
| 任務 | 截止時間、待投遞紀錄、結算規則及可推進時間的測試佇列 | Cloud Tasks 投遞介面、雲端佇列和重試／權限配置、補結算的雲端排程 |
| 試用 | V07 完成四帳號本機驗收 | G01～G03 完成 Google 端驗收，I01 共同接上試用環境 |

`fixture` 模式使用測試店家、替代地圖及本機任務佇列，固定使用 `demo-nseekingfoodu`。V01～V07 的完成條件都以該模式驗證。試用建置明確選擇 `google` 模式，所需配置缺漏時清楚報錯。I01 是兩條線唯一的共同交付門檻。

### 資料與權限

| 資料 | 路徑 | 誰可讀寫 |
| --- | --- | --- |
| 帳號與好友代號索引 | `users/{uid}`、`friendCodes/{code}` | 使用者讀自己的帳號。由後端查好友代號及寫入 |
| 好友與站內邀請 | `users/{uid}/friends/{friendUid}`、`users/{uid}/inbox/{inviteId}` | 使用者讀自己的名單及邀請。接受操作由後端寫入 |
| 臨時房間與抽籤結果 | `rooms/{roomId}` | 已進房成員可訂閱。由後端寫入 `memberUids`、`respondedUids`、`candidateIds`、`phase`、`deadlineAtMs` 和 `result` |
| 單人選票 | `rooms/{roomId}/ballots/{uid}` | 本人讀取，後端寫入。成員可看到已回應進度 |
| 評分 | `ratings/{roomId_uid}` | 後端寫入及查詢，榜單回傳各店加總分數 |
| 結算與營業更新任務 | `roomTasks/{taskId}` | 後端專用 |
| 店家 | `functions/src/catalog/restaurants.ts` | 專案維護者編輯。使用者透過函式讀取已核對項目 |

`roomId` 即第一版的輪次 ID。所有時間欄位使用 UTC Unix 毫秒，營業時段比對使用 `Asia/Taipei`。後端透過 `uid` 定位選票及評分，使用者提交的內容不包含代表其他人的 `uid`。Google Maps 網頁金鑰依網站來源限制，Places Server 金鑰放 Secret Manager。

### 預定檔案分工

| 路徑 | 責任 |
| --- | --- |
| `package.json`、`package-lock.json`、`firebase.json`、`.gitignore`、`firestore.rules`、`firestore.indexes.json`、`README.md` | 根目錄指令、模擬器、Firebase 設定、權限與開發說明 |
| `web/src/App.tsx`、`web/src/lib/firebase.ts` | 手機網頁入口、Firebase 與模擬器連線 |
| `web/src/auth/SignIn.tsx`、`web/src/social/FriendsPage.tsx` | 登入、加好友與好友清單 |
| `web/src/map/FoodMap.tsx` | 店家地圖、店卡與投票選單 |
| `web/src/room/RoomPage.tsx`、`web/src/room/countdown.ts`、`web/src/room/Wheel.tsx` | 房間、倒數與輪盤 |
| `web/src/ratings/PineconeRating.tsx`、`web/src/ratings/TrendingList.tsx` | 評分與榜單 |
| `functions/package.json`、`functions/package-lock.json`、`functions/tsconfig.json`、`functions/src/index.ts`、`functions/src/contracts.ts` | 獨立可部署的函式套件、匯出入口與資料契約 |
| `functions/src/social.ts`、`functions/src/catalog/restaurants.ts`、`functions/src/catalog/opening-hours.ts` | 好友命令、自有店家資料及營業資格規則，主線維護 |
| `functions/src/rooms.ts`、`functions/src/draw.ts`、`functions/src/room-tasks.ts`、`functions/src/ratings.ts` | 房間與票券、抽籤、任務重試與松果榜 |
| `functions/src/catalog/place-provider.ts`、`functions/src/task-dispatcher.ts`、`web/src/map/map-surface.ts` | 共用介面，主線 V01 建立，Google 支線實作依賴這些介面 |
| `functions/src/integrations/google/`、`web/src/integrations/google/`、`docs/runbooks/google-services.md` | Google 服務支線的程式與環境設定文件 |
| `tests/unit/`、`tests/integration/`、`tests/e2e/` | 純規則、模擬器以及多瀏覽器驗收 |

### 函式契約

前端以 Firebase callable functions 呼叫下表，從 `request.auth.uid` 取得操作者。`RoomView` 為 Firestore `rooms/{roomId}` 的公開房內資料，`Candidate` 只含自有 `id` 和 `name`，詳細營業時段按需取得。接收、接受和提交等重送以同一識別值和內容回傳已存在的結果。實質不同的第二次提交回傳 `failed-precondition`。

| 函式 | 請求 → 結果 |
| --- | --- |
| `ensureProfile` | `{displayName: string} → {uid, displayName, friendCode}` |
| `requestFriend`、`acceptFriend` | `{friendCode} → {inviteId}`、`{inviteId} → {friendUid}` |
| `listRestaurants`、`getRestaurantDetails` | `{} → {restaurants: Candidate[]}`、`{restaurantId} → {position, hoursText, status}`。`position` 和 `hoursText` 可為 `null` |
| `createRoom`、`joinRoom` | `{friendUids: string[], requestId: string} → {roomId}`、`{inviteId} → {roomId}` |
| `beginRound` | `{roomId} → {phase, serverNowMs, deadlineAtMs?, startError?}`。開始失敗時，`startError` 為 `NO_OPEN_RESTAURANTS` 或 `AVAILABILITY_UNAVAILABLE` |
| `getRoundClock` | `{roomId} → {serverNowMs, deadlineAtMs}` |
| `submitBallot` | `{roomId, restaurantIds: string[]} → {responded: true}`，空陣列代表放棄 |
| `rateResult` | `{roomId, score: 1 \| 2 \| 3 \| 4 \| 5} → {recorded: true}` |
| `getTrending` | `{roomId} → {entries: {restaurantId, pinecones, ratingCount}[]}` |

內部契約為 `resolveEligibility(ids, nowMs, windowEndsAtMs?) → {eligibleIds, unknownIds, nextChecks: {restaurantId, runAtMs}[]}`、`handleRoomTask({roomId, attemptId, kind, restaurantId?})`、`finalizeRound(roomId, nowMs) → {phase, result?}`。`nextChecks` 僅列本輪期限內需要重查的門市，整批未知時回報 `AVAILABILITY_UNAVAILABLE`。任務類型有 `deadline`、`all_responded`、`availability_changed`。抽籤結果含 `restaurantId`、`tickets: string[]`、`winningIndex`、`revealedAtMs`。`no_result` 時結果為空。

## Review Focus

- **V03** Google 節日公休、一天多個時段、跨午夜、暫停營業或部分查詢失敗，優先序和退路都要有測試。
- **V04** 同時間點開始、晚加入、重複送票或恰好到期，須只有一套可預期的結果。
- **V05** 送出後到結算前打烊、兩個結算來源相撞、任務首次投遞失敗，仍需得到同一結果或正確的空結果。
- **V06** 跨過七天界線、略過評分、重複請求、遇到歇業榜首，榜單分數和人數仍正確。
- **V07** 斷線重連或少一人回覆時，各手機看見同一結果。完全離線後回來仍能讀到後端逾時結算。

---

## 實作階段

本案有社交、店家、投票和評分四個可分段驗收的部分，沿用同一個第一版計畫。每個階段交出可測的一段使用流程，進度以 [共用進度表](./2026-12-01-ncu-food-map-progress.md) 的階段 ID 對照。

根目錄約定 `npm run test:unit -- <path>` 執行 Vitest，`npm run test:integration -- <path>` 用 `firebase emulators:exec --project demo-nseekingfoodu` 啟動需要的模擬器後執行指定 Vitest 測試，`npm run test:e2e` 執行多瀏覽器 Playwright。`npm run check` 執行型別檢查及前後端建置。使用 `install:local` 依各套件 lockfile 安裝依賴，部署時 Functions 用其獨立目錄和 lockfile。

### V01｜可在本機啟動的專案

**檔案** `package.json`、`package-lock.json`、`.gitignore`、`README.md`、`firebase.json`、`firestore.rules`、`firestore.indexes.json`、`web/` 和 `functions/` 的套件設定及入口、`tests/integration/bootstrap.test.ts`，以及 [交接文件](./2026-12-01-google-services-handoff.md) 列出的共用介面檔案。三個最小測試替身放在 `functions/src/catalog/fixture-place-provider.ts`、`functions/src/fixture-task-dispatcher.ts`、`web/src/map/FixtureMapSurface.tsx`，由 V03 和 V05 擴充驗收情境。

**介面** `web/src/lib/firebase.ts` 匯出 `auth`、`db`、`functions`。`functions/src/index.ts` 匯出 `health({}) → {ok: true}`。模擬器專案固定 `demo-nseekingfoodu`。先匯出 `PlaceDataProvider`、`TaskDispatcher` 和 `MapSurfaceProps`，接上測試替身。

- [ ] 建立套件和測試接線，增加 smoke 入口測試。`health()` 須為 `{ok: true}`，尚未登入時讀房間須被拒絕。以沒有 Google 金鑰的環境驗證測試店家、替代地圖和測試佇列能啟動。
- [ ] 跑 `npm run test:integration -- tests/integration/bootstrap.test.ts`，確認缺少 health 或規則時測試失敗。
- [ ] 接好 Vite、Firebase 模擬器、共用介面和測試替身，使用預設拒絕的 Firestore Rules。建好 `README.md` 內的本機啟動指令與環境變數範例。
- [ ] 重跑 smoke 和 `npm run check`，確認網頁可開啟、建置成功，模擬器對開發流程不需要正式 Maps 金鑰。
- [ ] 提交 `chore: bootstrap local web and firebase app`，更新 V01 的驗證證據，記下 Google 支線合用的介面 commit。

### V02｜帳號、好友與站內邀請

**檔案** `functions/src/contracts.ts`、`functions/src/social.ts`、`functions/src/index.ts`、`firestore.rules`、`web/src/auth/SignIn.tsx`、`web/src/social/FriendsPage.tsx`、`tests/integration/social.test.ts`。

**介面** 實作 `ensureProfile`、`requestFriend`、`acceptFriend`。好友代號不包含 email，交易保證唯一。邀請文件狀態為 `pending` 或 `accepted`。

- [ ] 在模擬器寫測試。兩個帳號能從代號完成雙向好友，跨帳號讀取 inbox 被拒絕，不能加自己或用他人的邀請，接受同一邀請兩次只生成一對好友關係。
- [ ] 跑 `npm run test:integration -- tests/integration/social.test.ts`，確認要求尚未滿足。
- [ ] 實作用戶端 Google 登入及有效的好友代號查找，使用交易套用對方接受後的雙向好友關係。畫面提供站內好友邀請及好友名單。
- [ ] 重跑 social 測試和 `npm run check`，用兩個模擬帳號確認邀請出現在正確收件者的畫面。
- [ ] 提交 `feat: add account profiles and friends`，更新 V02。

### V03｜店家清單、地圖與營業判斷

**檔案** `functions/src/catalog/restaurants.ts`、`functions/src/catalog/opening-hours.ts`、`functions/src/catalog/fixture-place-provider.ts`、`functions/src/index.ts`、`web/src/map/FoodMap.tsx`、`web/src/map/FixtureMapSurface.tsx`、`tests/unit/opening-hours.test.ts`、`tests/integration/catalog.test.ts`。

**介面** `RestaurantSeed {id, name, verification, placeId?, fallbackHours?}`。`verification` 為 `pending` 或 `verified`。`fallbackHours` 包含每週時段、可選日期例外和確認來源。`openStatusAt(place, fallback, nowMs) → "open" | "closed" | "unknown"` 按 `[open, close)` 判斷。輸出 `resolveEligibility`、`listRestaurants`、`getRestaurantDetails`。

- [ ] 寫營業和資料驗證測試。用固定台灣時間查一間 11:00 開門、20:00 打烊的店，11:00 命中、20:00 排除。同日午晚分段、跨午夜以及回傳明示假日公休都覆蓋。店家缺時段才採人工備援，`temporarily_closed` 和 `permanently_closed` 一律排除，部分查詢異常時只顯示能確認的店。
- [ ] 跑 `npm run test:unit -- tests/unit/opening-hours.test.ts`，再跑 `npm run test:integration -- tests/integration/catalog.test.ts`，確認規則尚未存在。
- [ ] 把附錄的 73 筆匯入清單，保留待核對欄位。主線接 `PlaceDataProvider` 的測試替身、營業資格與人工備援、店卡以及 `FixtureMapSurface`。Google 支線 G02 交付真實 Places 與分店核對結果。
- [ ] 重跑兩組測試與 `npm run check`。使用開店、關店、跨日和人工備援資料確認標記及時段文字。V03 可先用測試店家驗收，真實清單核對結果留到 I01 配合匯入。
- [ ] 提交 `feat: add curated restaurants and opening-hour checks`，更新 V03。

### V04｜開房、候選過濾與 180 秒投票

**檔案** `functions/src/rooms.ts`、`functions/src/contracts.ts`、`functions/src/index.ts`、`firestore.rules`、`web/src/room/RoomPage.tsx`、`web/src/room/countdown.ts`、`tests/integration/vote.test.ts`。

**介面** 實作 `createRoom`、`joinRoom`、`beginRound`、`getRoundClock` 和 `submitBallot`。`beginRound` 寫 `deadline` 任務紀錄，最終回應寫 `all_responded`。V04 和 V05 使用可控制時間與營業資料的測試替身，Google 支線依 `TaskDispatcher` 對接正式佇列。

- [ ] 在模擬器寫測試。房主由好友名單送邀請，只有接受者能進房。房主未按開始無期限，店家清單就緒後 `deadlineAtMs - startedAtMs === 180_000`。只有營業店可送出。測試兩次開始、晚加入、四家、重複店 ID、重送、放棄和恰好到期。
- [ ] 跑 `npm run test:integration -- tests/integration/vote.test.ts`，確認房間或投票契約缺失時測試失敗。
- [ ] 用交易認領 `preparing` 和鎖定當輪成員，查詢結束後寫入候選與投票期限。準備失敗可重試，舊準備請求回來時須檢查 `attemptId`。畫面只從 `candidateIds` 提供可選項，送出重新核對營業狀態。單人選票與回應計數同交易；兩人選同一家各持一筆。
- [ ] 重跑 vote 測試與 `npm run check`。兩個瀏覽器畫面確認只有房主能開始，時鐘和候選一致，放棄不新增候選票。
- [ ] 提交 `feat: add rooms and timed voting`，更新 V04。

### V05｜定時結算、打烊剔除與同步輪盤

**檔案** `functions/src/draw.ts`、`functions/src/room-tasks.ts`、`functions/src/fixture-task-dispatcher.ts`、`functions/src/rooms.ts`、`functions/src/index.ts`、`firestore.indexes.json`、`web/src/room/Wheel.tsx`、`web/src/room/RoomPage.tsx`、`tests/integration/draw.test.ts`。

**介面** `expandTickets(ballots, eligibleIds) → string[]`、`finalizeRound(roomId, nowMs)`、`handleRoomTask(payload)`。`deadline` 和 `all_responded` 都走 `finalizeRound`。`availability_changed` 只更新受影響店家，結算前會重新查所有得票店家的現況。

- [ ] 寫測試。`expandTickets([[A,B],[A],[]], [A,B])` 產生兩格 A、一格 B。全員送出或放棄即結算，仍有人未回覆時由到期任務結算。若 A 在投票中打烊，更新後的 `candidateIds` 為 `[B]`，結算票券也只剩 `[B]`。全員放棄、票券過濾後為空、同時結算、首次投遞失敗後重試及重連讀回結果均有測試。
- [ ] 跑 `npm run test:integration -- tests/integration/draw.test.ts`，確認回應或到期時尚未能合法結算。
- [ ] 接好待投遞紀錄及 `TaskDispatcher` 的本機實作。交易將投票改成 `closing` 後，凍結選票並用有時效的結算認領防止並行寫入。從開門狀態核對後的票券用 `crypto.randomInt(ticketCount)` 取一個位置，原子寫入唯一結果。房間有結果時，重試讀回它。用穩定的任務 ID 投遞，已存在視為成功。主線實作補結算函式，找出 `deadlineAtMs <= nowMs` 的投票中房間及認領過期的房間。線上成員收到結果自動播放，重連者顯示結果。
- [ ] 重跑 draw／vote 測試與 `npm run check`。模擬器驗證佇列順序、重試和無瀏覽器時逾時結算。實際 Cloud Tasks 投遞與週期觸發器由 G03 交付，在 I01 驗收。
- [ ] 提交 `feat: settle rounds and sync the wheel`，更新 V05。

### V06｜松果評分與近七天熱搜榜

**檔案** `functions/src/ratings.ts`、`functions/src/index.ts`、`firestore.indexes.json`、`web/src/ratings/PineconeRating.tsx`、`web/src/ratings/TrendingList.tsx`、`web/src/room/RoomPage.tsx`、`tests/integration/ratings.test.ts`。

**介面** 實作 `rateResult`、`getTrending`。評分文件 `{roomId, restaurantId, uid, score, createdAtMs}`。用 `nowMs - 604_800_000 <= createdAtMs <= nowMs`。先按松果總數、再按實際評分人數由高至低，最後按店家 ID 固定排序。

- [ ] 寫測試。四人房給 `5、4、3、略過` 應得到 `12 分、3 筆`。驗證 0、6、非整數、外人、未揭曉、重複評分、七天邊界和榜首打烊等情境。
- [ ] 跑 `npm run test:integration -- tests/integration/ratings.test.ts`，確認評分／榜單尚未通過。
- [ ] 用 `roomId_uid` 唯一鍵寫入，店家 ID 從已保存的中籤結果取得。輪盤後立即出現 1～5 和略過操作。每個請求以當輪候選 ID 過濾排行。候選集合變更時，用目前候選立即過濾顯示，再重新取得榜單。
- [ ] 重跑 ratings 測試與 `npm run check`，用四帳號完成一次抽籤與評分，確認另一間房的榜單已反映有效松果。
- [ ] 提交 `feat: collect pinecones and show weekly trends`，更新 V06。

### V07｜四人本機驗收

**檔案** `tests/e2e/meal-round.spec.ts`、`playwright.config.ts`、`README.md`、`web/` 的隱私／使用條款頁。

**介面** `npm run test:e2e` 在 `fixture` 模式從好友跑到榜單。

- [ ] 加入兩條端到端案例。四個獨立 Chromium context 跑全員提前結算與松果入榜。第二條只送部分票、讓店家打烊、關閉各頁並推進測試佇列，重連應看到唯一結果。
- [ ] 跑 `npm run test:e2e`。故意在測試資料製造已知關店或漏掉結果，確認測試能指出回歸。恢復測試資料後確認正常通過。
- [ ] 用四個模擬帳號逐項對照設計稿驗收，記錄兩條投票路徑、打烊剔除和松果入榜的結果。完成試用網站需要的使用條款和隱私說明草稿。
- [ ] 跑 `npm run check`、`npm run test:unit`、`npm run test:integration`、`npm run test:e2e`。記錄本機驗證日期、commit、結果及遇到的問題。
- [ ] 提交 `docs: record local four-user acceptance`，把 V07 標為主線驗收完成。實際部署與 Google 端到端驗收由 I01 記錄。

### I01｜兩條線合流與雲端試用

**前置** V07 與 G01～G03 通過。整合者在一個 PR 匯入核對過的店家資料並掛接 Google 實作。合流介面、試用檢查和部署回退見 [Google 服務支線交接](./2026-12-01-google-services-handoff.md)。

- [ ] 從主線目前進度開整合 PR，匯入 Google 支線的實作與核對紀錄。只在這個 PR 設定真實介面組合。
- [ ] 兩個模式都跑建置與各自測試。試用配置不完整時需出現明確錯誤。
- [ ] 在已取得授權的試用環境以四個實際帳號驗證營業篩選、逾時、同一結果和松果入榜。記錄 Places 實際用量。
- [ ] 記錄試用網址、測試日期、版本、驗收證據和待核對店家。合入整合 PR 後更新 I01。

## 店家種子清單

以下為原始名稱。維護者在核對後填入正式顯示名稱和 Place ID。像 7-11、全家、OK 便利商店等分店名稱，在確認門市前保持待核對。

```text
7-11
滿分小舖
掌窩
福泉豆花
巧味香
雙響丼
太極飯糰
大快朵頤鹹水雞
食間
哈堡堡
自己煮健康鍋物
大嗑蔬菜蛋餅
櫥窗食坊
紅樓牛肉麵
大中央後切牛排
迷路
健康鹹水雞
八方雲集
全家
阿米玲
食胖碳烤三明治
樂活堡
歐姆萊思
達啵廚房
厚食
飽咖咖
花路
麥可小姐
新福
萊客堡
白鬍子牛排
惟客美而美
萊姆斯
家香
香米自助餐
重慶酸辣粉
Daddy’s美式餐廳
熊屋拉麵
竹香快餐
粥王
24H韓國無人拉麵店
一億園
麥味登
翔食堂
一品鍋
宵夜屋自助餐
滿食記燒肉丼飯
OK便利商店
來來炒飯燴飯
惡魔爆漿炸彈
Main 蛋(桌遊、餐酒館
男子漢生鮮炸雞
東東生鮮手工大水餃
廣東腸粉
夏克堤
熊讚啦啦 舒肥鹹水雞
來客
立橙茶飲
香城燒臘小館
388飯麵食堂
霸王香雞排
比大爺健康蔬果滷味
緣杏 廣東粥飯麵館
傻師傅湯包
曼尼食坊
咖哩老師
瑞麟美而美
喜樂廚房
外星人雞蛋糕
夠義式
無敵蛋餅
楊滇風 南洋料理
香煎小舖
```
