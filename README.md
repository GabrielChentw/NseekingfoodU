# NseekingfoodU｜央大美食地圖

在手機上找中央大學周邊正在營業的店，從好友名單開房揪團。每人最多選三家，投票結束後一起看輪盤揭曉。抽中的提議可給 1～5 顆松果，下次選店時可參考近七天的熱搜榜。

目前已完成第一版設計與分工。主線從 V01 本機專案開始，Google 服務支線可同步做試用環境規劃與分店核對。

## 專案文件

| 文件 | 內容 |
| --- | --- |
| [第一版設計稿](docs/superpowers/specs/2026-12-01-ncu-food-map-design.md) | 選餐流程、營業篩選、抽籤與松果計分規則 |
| [系統架構與實作計畫](docs/superpowers/plans/2026-12-01-ncu-food-map-implementation-plan.md) | 系統架構、實作階段、驗收條件和 73 筆初始店家 |
| [共用進度表](docs/superpowers/plans/2026-12-01-ncu-food-map-progress.md) | 各階段的狀態、驗證證據和下一步 |
| [Google 服務交接](docs/superpowers/plans/2026-12-01-google-services-handoff.md) | 支線工作範圍、共用介面和合流驗收 |

## 協作分工

- **主線 `main`** 負責產品邏輯與 V01～V07 本機驗收。開發使用 Firebase Emulator、測試店家和本機任務佇列。
- **Google 支線**負責 Firebase/GCP 試用環境、Maps、Places、Cloud Tasks 和 Place ID 核對。 [`integration/google-services`](https://github.com/GabrielChentw/NseekingfoodU/tree/integration/google-services)
- **I01 雲端試用**在兩條線各自驗收後，接上真實 Google 服務，讓四個帳號走完整流程。

同步時，把階段編號、狀態、驗證證據和下一步記在共用進度表。測試通過後可附上 commit 或 PR。
