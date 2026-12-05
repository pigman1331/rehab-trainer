// 雲端帳號設定（Firebase）。留空時 App 以「本機模式」運作，資料只存在這台裝置。
// 建好 Firebase 專案後，把「專案設定 > 一般 > 你的應用程式 > SDK 設定」的 firebaseConfig 貼到這裡。
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyC60r1zeBvME0TlrejPQtzGu1lNI75La5U",
  authDomain: "rehab-trainer-86494.firebaseapp.com",
  projectId: "rehab-trainer-86494",
  storageBucket: "rehab-trainer-86494.firebasestorage.app",
  messagingSenderId: "238245017803",
  appId: "1:238245017803:web:6eef824e51b8d12ea6834e",
};
// 例：
// export const FIREBASE_CONFIG = {
//   apiKey: "...", authDomain: "xxx.firebaseapp.com", projectId: "xxx",
//   storageBucket: "xxx.appspot.com", messagingSenderId: "...", appId: "..."
// };

// YouTube 上傳用的 OAuth 用戶端 ID（Google Cloud Console > API 和服務 > 憑證 > OAuth 2.0 用戶端 ID，類型：網頁應用程式）
// 可直接用 Firebase 自動建立的「Web client (auto created by Google Service)」。
export const GOOGLE_CLIENT_ID = '238245017803-cqmkvco71nknu797sao40cv76s85kehg.apps.googleusercontent.com';

export const FIREBASE_SDK_VERSION = '10.14.1';
