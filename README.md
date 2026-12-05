# 訓練引導 App（PWA）

個人用的復健／鍛鍊引導 App：動作圖示、計時、語音提點、節拍引導次數與速度、錄影（可上傳 YouTube 不公開）、打卡紀錄、Google 帳號雲端存檔。

- 純前端，無需建置，放到任何靜態主機（GitHub Pages）即可。
- 手機瀏覽器開啟後「加入主畫面」即可當 App 使用。

## 檔案結構
| 路徑 | 說明 |
|---|---|
| `index.html` | 入口 |
| `js/app.js` | 畫面與路由（首頁、分類、訓練播放、完成打卡、紀錄、設定） |
| `js/player.js` | 訓練流程引擎（準備→左右側→組→次／保持／計時→休息） |
| `js/audio.js` | 節拍音效（Web Audio）與中文語音（Web Speech API, zh-TW） |
| `js/figure.js` | 火柴人姿勢動畫 |
| `js/recorder.js` | 錄影（MediaRecorder）、本機影片庫（IndexedDB）、YouTube 上傳 |
| `js/store.js` | 本機儲存＋Firebase Firestore 同步 |
| `js/config.js` | Firebase 與 Google OAuth 設定（留空＝本機模式） |
| `data/categories.json` | 要顯示的分類清單 |
| `data/<分類>.json` | 每個分類的動作資料 |

## 新增分類
1. 新增 `data/<id>.json`
2. 把 `<id>` 加到 `data/categories.json`

### 動作欄位
| 欄位 | 說明 |
|---|---|
| `mode` | `reps`（數次數）、`hold`（靜態保持）、`timed`（持續計時） |
| `sets` / `reps` / `restSec` | 組數、每組次數、組間休息秒數 |
| `phases` | `reps` 用：每一下的節拍階段，如 `[{"label":"抬起","sec":2,"pose":1},{"label":"放下","sec":2,"pose":0}]` |
| `countVoice` | `number`（預設，語音數數）或 `phase`（念階段名稱，例如吸氣／吐氣） |
| `holdSec` | `hold` 用：保持秒數 |
| `durationSec` / `bpm` / `loopSec` | `timed` 用：秒數、節拍器速度、動畫循環速度 |
| `sides` | `true` 時左右各做一次（右側動畫自動鏡像） |
| `intro` / `steps` / `cues` | 開始時語音說明、動作步驟、過程中的語音提醒 |
| `poses` | 火柴人關節座標，`base` 可用 `stand`、`standSide`、`sitLong`、`supine`、`hookLying`、`sideLying`、`sideBent`、`quadruped`、`child`、`horse` |
| `video` | 參考影片網址（選填） |

## 雲端帳號（Firebase）
1. 到 Firebase Console 建立專案，新增「網頁應用程式」，把 `firebaseConfig` 貼到 `js/config.js`。
2. Authentication 啟用 Google 登入，並把網站網域加到「授權網域」。
3. 建立 Firestore 資料庫，規則：
```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

## YouTube 不公開上傳
1. 同一個 Google Cloud 專案啟用 **YouTube Data API v3**。
2. OAuth 同意畫面加上自己為測試使用者，範圍 `youtube.upload`。
3. 憑證的 Web OAuth 用戶端 ID 加入網站網域為「已授權的 JavaScript 來源」，並填到 `js/config.js` 的 `GOOGLE_CLIENT_ID`。
