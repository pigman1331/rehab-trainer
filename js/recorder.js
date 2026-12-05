// 錄影（MediaRecorder）＋ 本機儲存（IndexedDB）＋ YouTube 不公開上傳
import { GOOGLE_CLIENT_ID } from './config.js';

export class Recorder {
  constructor() { this.stream = null; this.rec = null; this.chunks = []; this.mime = ''; }
  async open(videoEl) {
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true,
    });
    if (videoEl) { videoEl.srcObject = this.stream; videoEl.muted = true; await videoEl.play().catch(() => {}); }
  }
  start() {
    const cands = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    this.mime = cands.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
    this.chunks = [];
    this.rec = new MediaRecorder(this.stream, this.mime ? { mimeType: this.mime, videoBitsPerSecond: 2_500_000 } : undefined);
    this.rec.ondataavailable = e => e.data && e.data.size && this.chunks.push(e.data);
    this.rec.start(1000);
  }
  pause() { if (this.rec?.state === 'recording') this.rec.pause(); }
  resume() { if (this.rec?.state === 'paused') this.rec.resume(); }
  stop() {
    return new Promise(res => {
      if (!this.rec || this.rec.state === 'inactive') { this.close(); return res(null); }
      this.rec.onstop = () => {
        const type = (this.mime || this.chunks[0]?.type || 'video/webm').split(';')[0];
        const blob = new Blob(this.chunks, { type });
        this.close(); res(blob);
      };
      this.rec.stop();
    });
  }
  close() { this.stream?.getTracks().forEach(t => t.stop()); this.stream = null; }
}

// ---------- IndexedDB ----------
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('rehab-videos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('videos');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('videos', mode); const st = t.objectStore('videos');
    const r = fn(st); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error);
  });
}
export const videoStore = {
  put: (id, blob) => tx('readwrite', st => st.put(blob, id)),
  get: id => tx('readonly', st => st.get(id)),
  del: id => tx('readwrite', st => st.delete(id)),
};
export function videoExt(blob) { return /mp4/.test(blob?.type) ? 'mp4' : 'webm'; }

// ---------- YouTube ----------
let gisLoaded = null;
function loadGIS() {
  if (gisLoaded) return gisLoaded;
  gisLoaded = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.onload = res; s.onerror = () => rej(new Error('無法載入 Google 登入元件'));
    document.head.appendChild(s);
  });
  return gisLoaded;
}
let token = null, tokenExp = 0;
export const youtubeEnabled = () => !!GOOGLE_CLIENT_ID;
async function getToken() {
  if (token && Date.now() < tokenExp - 60000) return token;
  await loadGIS();
  return new Promise((res, rej) => {
    const c = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/youtube.upload',
      callback: r => {
        if (r.error) return rej(new Error(r.error_description || r.error));
        token = r.access_token; tokenExp = Date.now() + (r.expires_in || 3600) * 1000; res(token);
      },
      error_callback: e => rej(new Error(e.message || e.type || '授權失敗')),
    });
    c.requestAccessToken();
  });
}

export async function uploadToYouTube(blob, { title, description }, onProgress) {
  const tk = await getToken();
  const meta = {
    snippet: { title: title.slice(0, 100), description, categoryId: '17', tags: ['復健', '訓練紀錄'] },
    status: { privacyStatus: 'unlisted', selfDeclaredMadeForKids: false },
  };
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': blob.type || 'video/webm', 'X-Upload-Content-Length': blob.size },
    body: JSON.stringify(meta),
  });
  if (!init.ok) throw new Error(`YouTube 初始化失敗 (${init.status}) ${await init.text()}`);
  const url = init.headers.get('Location');
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url); x.setRequestHeader('Content-Type', blob.type || 'video/webm');
    x.upload.onprogress = e => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) { const v = JSON.parse(x.responseText); res({ id: v.id, url: `https://youtu.be/${v.id}` }); }
      else rej(new Error(`上傳失敗 (${x.status}) ${x.responseText.slice(0, 200)}`));
    };
    x.onerror = () => rej(new Error('網路錯誤，上傳中斷'));
    x.send(blob);
  });
}
