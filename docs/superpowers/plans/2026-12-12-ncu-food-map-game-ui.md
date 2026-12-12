# B 版揪團遊戲介面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**目標** 把 B 版首頁、等候房間、投票和輪盤接上現有的本機揪團流程。

**架構** 用首頁內容區的連結直達現有揪團、地圖及好友區。開啟地圖捷徑時載入地圖內容，登入或重載後會回到該區。房間沿用狀態與投票服務，用現有組件和共用樣式呈現每個階段。

**技術** React、TypeScript、CSS、Firebase Emulator、Playwright。

**設計稿** [B 版介面設計](../specs/2026-12-12-ncu-food-map-game-ui-design.md)

## 共用需求

- 房主開始後倒數三分鐘，每人最多選三個當輪營業中的店家，可以放棄。
- 松果榜在投票選店前顯示近七天推薦。重複票各算一份；同輪成員看到同一個結果，並可給 1–5 顆松果或略過。
- 沿用本機地圖、房間與評分介面，Google 服務可獨立串接。

## 驗收重點

- 首頁用鍵盤操作三個入口時，焦點到達對應功能。320 px 寬重新載入地圖捷徑時，地圖取得焦點且頁面不橫向溢出。
- 390 px 寬的投票頁滑動時，倒數和送出操作可見，店家清單沒有水平溢出。開獎時結果回到可見範圍。
- 房主開始前可看成員與等候狀態，無倒數。關店及離線超時維持現有處理。
- 四個瀏覽器進房後，偏好減少動態的成員直接看到結果，其他成員收到結果時自動轉盤。
- 四人以下、沒有好友、沒有候選、送出中和開獎後皆使用可讀的現有狀態。

## 工作一　首頁與共用樣式

檔案為 `web/src/App.tsx`、`web/src/social/FriendsPage.tsx`、`web/src/auth/SignIn.tsx` 和 `web/src/styles.css`。

- [x] 在 `tests/e2e/meal-round.spec.ts` 驗證首次登入後，鍵盤啟用「揪朋友吃飯」會聚焦揪團區，兩個次入口可前往地圖和好友邀請。
- [x] 由本機瀏覽器測試確認缺少 B 版入口時會失敗。
- [x] 加入亮黃首頁主視覺和導覽。好友區在原有操作上提供穩定的錨點。共用樣式涵蓋登入與好友。
- [x] 驗證新增的入口檢查及手機與桌面版面。

## 工作二　投票與結果

檔案為 `web/src/room/RoomPage.tsx`、`web/src/room/Wheel.tsx`、`web/src/styles.css` 和 `tests/e2e/meal-round.spec.ts`。

- [x] 在既有四人測試中驗證投票頁滑動時兩個操作區可見，票圖例顯示重複票數，轉盤與減少動態的分支達成同一結果。
- [x] 比較固定與一般定位的操作區，確認測試必須實際捲動才能驗證固定效果。
- [x] 調整等候、投票狀態與上下操作區，面板在狹窄高度以內容可達為先。結果放大中選店名，輪盤與圖例依票數著色，松果控制沿用現有服務。
- [x] 執行建置、單元、整合和 Chrome 瀏覽器測試，涵蓋四帳號、離線超時與近期松果累計。在桌面及手機尺寸查看實際畫面。
- [x] 審查差異並提交本機分支。

## 驗收結果

前後端建置成功，7 條單元測試通過。一般模式在此 Windows 環境出現冷啟動逾時，改用 Firebase 的序列執行模式重跑後，5 條整合測試與 2 條四帳號 Chrome 流程均通過。另用 Chrome 檢查 320、390 與 1240 px 寬的首頁。
