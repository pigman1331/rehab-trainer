import * as S from './store.js';
import { cloud } from './store.js';
import { audioOpts, unlockAudio, speak, stopSpeech, beep, BEEP_LEGEND, voiceInfo, setVoice } from './audio.js';
import { Figure } from './figure.js';
import { Player } from './player.js';
import { Recorder, videoStore, videoExt, uploadToYouTube, youtubeEnabled } from './recorder.js';

const $ = (s, r = document) => r.querySelector(s);
const view = $('#view');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDur = sec => sec >= 60 ? `${Math.floor(sec / 60)} 分 ${sec % 60} 秒` : `${sec} 秒`;
const FEEL = ['😫', '😕', '😐', '🙂', '💪'];
export function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }

// ---------- 訓練資料 ----------
let CATS = [];
async function loadCategories() {
  const idx = await fetch('data/categories.json', { cache: 'no-cache' }).then(r => r.json());
  CATS = (await Promise.all(idx.categories.map(id => fetch(`data/${id}.json`, { cache: 'no-cache' }).then(r => r.json()).catch(() => null)))).filter(Boolean);
}
const getCat = id => CATS.find(c => c.id === id);
// 套用使用者自訂的組數／次數／秒數
function applyOverrides(e) {
  const o = S.getSettings().overrides?.[e.id] || {};
  return { ...e, ...o };
}
function exSummary(e) {
  const parts = [`${e.sets} 組`];
  if (e.mode === 'reps') parts.push(`每組 ${e.reps} 下`, `每下約 ${(e.phases || []).reduce((a, p) => a + p.sec, 0) || 4} 秒`);
  if (e.mode === 'hold') parts.push(`保持 ${e.holdSec} 秒`);
  if (e.mode === 'timed') parts.push(`${e.durationSec} 秒`, e.bpm ? `節拍 ${e.bpm}/分` : '');
  if (e.sides) parts.push('左右各一');
  return parts.filter(Boolean).join('・');
}

function legendHTML(open = false) {
  return `<details class="card legend" ${open ? 'open' : ''}><summary>🔔 提示音代表什麼？</summary>
    <table class="lg">${BEEP_LEGEND.map(([k, n, d], i) => `<tr><td><button class="btn sm" data-beep="${k}">▶</button></td><td><b>${n}</b><div class="mut small">${d}</div></td></tr>`).join('')}</table>
    <div class="mut small">語音會同時念出數字或階段名稱（例如「三」「放下」「第一次，托掌上舉」）。</div></details>`;
}
function bindLegend(root = view) {
  root.querySelectorAll('[data-beep]').forEach(b => b.onclick = ev => { ev.preventDefault(); unlockAudio(); if (b.parentElement.parentElement.textContent.includes('節拍器')) { [0, 1, 2, 3].forEach(i => setTimeout(() => beep('tick', true), i * 600)); } else beep(b.dataset.beep, true); });
}

// ---------- 路由 ----------
let current = null; // 目前畫面的清理函式
async function route() {
  if (current?.cleanup) await current.cleanup();
  current = null;
  document.body.classList.remove('playing');
  const h = location.hash.slice(1) || '/';
  const [, page, arg, arg2] = h.split('/');
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('on', a.dataset.tab === ({ '': 'home', cat: 'home', play: 'home', history: 'history', settings: 'settings' }[page || ''] || 'home')));
  window.scrollTo(0, 0);
  if (!page) return renderHome();
  if (page === 'cat') return renderCat(arg);
  if (page === 'play') return renderPlay(arg, arg2);
  if (page === 'history') return renderHistory();
  if (page === 'settings') return renderSettings();
  renderHome();
}

function renderAcct() {
  const el = $('#acct');
  if (!cloud.enabled) { el.innerHTML = '<span>本機模式</span>'; return; }
  if (cloud.user) el.innerHTML = `${cloud.syncing ? '同步中…' : '☁️ 已同步'} ${cloud.user.photoURL ? `<img src="${esc(cloud.user.photoURL)}" referrerpolicy="no-referrer">` : ''}`;
  else el.innerHTML = '<a href="#/settings">登入</a>';
}

// ---------- 首頁 ----------
function renderHome() {
  const days = S.checkedDays(), today = S.dayKey(new Date().toISOString());
  const sessions = S.getSessions();
  const monthN = sessions.filter(s => s.date.slice(0, 7) === new Date().toISOString().slice(0, 7)).length;
  view.innerHTML = `
    <div class="stats">
      <div class="stat"><b>${S.streak()}</b><span>連續天數</span></div>
      <div class="stat"><b>${monthN}</b><span>本月次數</span></div>
      <div class="stat"><b>${days.has(today) ? '✅' : '—'}</b><span>今日打卡</span></div>
    </div>
    ${days.has(today) ? '' : `<button class="btn block ok" id="quickCheck" style="margin-bottom:14px">✋ 今日手動打卡</button>`}
    <h2>訓練分類</h2>
    ${CATS.map(c => `
      <div class="card cat" style="--c:${esc(c.color || '#38bdf8')}" data-id="${esc(c.id)}">
        <div class="ic">${esc(c.icon || '🏃')}</div>
        <div class="meta"><h3>${esc(c.name)}</h3><div class="mut">${c.exercises.length} 個動作・${esc(c.description || '')}</div></div>
        <div>›</div>
      </div>`).join('')}
    <p class="mut small">新的訓練分類：把教學影片或網站提供給 Claude，轉成資料檔後就會出現在這裡。</p>`;
  view.querySelectorAll('.cat').forEach(el => el.onclick = () => location.hash = `#/cat/${el.dataset.id}`);
  const q = $('#quickCheck');
  if (q) q.onclick = () => openManualCheck();
}

function openManualCheck() {
  view.innerHTML = `
    <h1>手動打卡</h1>
    <div class="card">
      <div class="mut">今天做了什麼？（例如：在外面做了一次髂脛束伸展）</div>
      <div class="chips" id="catChips" style="margin:10px 0">${CATS.map(c => `<span class="chip" data-id="${esc(c.id)}">${esc(c.icon || '')} ${esc(c.name)}</span>`).join('')}<span class="chip" data-id="other">其他</span></div>
      <div class="mut">感覺</div>
      <div class="chips" id="feel" style="margin:8px 0 12px">${FEEL.map((f, i) => `<span class="chip" data-v="${i + 1}">${f}</span>`).join('')}</div>
      <textarea id="note" rows="3" placeholder="備註（選填）"></textarea>
      <div class="row" style="margin-top:12px"><button class="btn" onclick="history.back()">取消</button><button class="btn ok" id="save" style="flex:1">打卡</button></div>
    </div>`;
  let cat = null, feel = 0;
  $('#catChips').onclick = e => { const c = e.target.closest('.chip'); if (!c) return; cat = c.dataset.id; $('#catChips').querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === c)); };
  $('#feel').onclick = e => { const c = e.target.closest('.chip'); if (!c) return; feel = +c.dataset.v; $('#feel').querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === c)); };
  $('#save').onclick = () => {
    const c = getCat(cat);
    S.addSession({ type: 'manual', categoryId: cat || 'other', categoryName: c?.name || '其他', feel, note: $('#note').value.trim(), durationSec: 0, exercises: [] });
    toast('已打卡 ✅'); location.hash = '#/history';
  };
}

// ---------- 分類頁 ----------
function renderCat(id) {
  const c = getCat(id); if (!c) return renderHome();
  const st = S.getSettings(); const excluded = st.excluded?.[id] ?? c.exercises.filter(e => e.optional).map(e => e.id);
  view.innerHTML = `
    <div class="row between"><a href="#/">‹ 返回</a></div>
    <h1>${esc(c.icon || '')} ${esc(c.name)}</h1>
    <p class="mut">${esc(c.description || '')}</p>
    ${c.notice ? `<div class="notice">${esc(c.notice)}</div>` : ''}
    ${legendHTML()}
    <div id="exList">${c.exercises.map(e0 => {
      const e = applyOverrides(e0);
      return `<div class="card ex" data-id="${esc(e.id)}">
        <input type="checkbox" class="chk" ${excluded.includes(e.id) ? '' : 'checked'}>
        <svg class="thumb"></svg>
        <div class="body">
          <h3>${esc(e.name)}${e.optional ? ' <span class="mut small">選做</span>' : ''}</h3>
          <div class="mut small">${esc(exSummary(e))}</div>
          <div class="params">
            <label>組<input type="number" min="1" max="20" data-k="sets" value="${e.sets}"></label>
            ${e.mode === 'reps' ? `<label>次<input type="number" min="1" max="100" data-k="reps" value="${e.reps}"></label>` : ''}
            ${e.mode === 'hold' ? `<label>秒<input type="number" min="3" max="600" data-k="holdSec" value="${e.holdSec}"></label>` : ''}
            ${e.mode === 'timed' ? `<label>秒<input type="number" min="5" max="1800" data-k="durationSec" value="${e.durationSec}"></label>` : ''}
            <label>休息<input type="number" min="0" max="300" data-k="restSec" value="${e.restSec ?? 15}"></label>
          </div>
          <details><summary>動作說明</summary><ol>${(e.steps || []).map(s => `<li>${esc(s)}</li>`).join('')}</ol>
          ${(e.cues || []).length ? `<div class="mut small">提醒：${e.cues.map(esc).join('、')}</div>` : ''}
          ${e.video ? `<div style="margin-top:6px"><a href="${esc(e.video)}" target="_blank" rel="noopener">▶ 參考影片</a></div>` : ''}
          </details>
          <button class="btn sm" data-one style="margin-top:8px">只做這個</button>
        </div>
      </div>`;
    }).join('')}</div>
    ${(c.sources || []).length ? `<p class="mut small">資料來源：${c.sources.map(s => `<a href="${esc(s.url || s)}" target="_blank" rel="noopener">${esc(s.title || s.url || s)}</a>`).join('、')}</p>` : ''}
    <div style="position:sticky;bottom:calc(76px + var(--safe-b));padding-top:6px"><button class="btn pri block" id="start">▶ 開始訓練</button></div>`;
  const figs = [];
  view.querySelectorAll('.ex').forEach(el => {
    const e = c.exercises.find(x => x.id === el.dataset.id);
    const f = new Figure(el.querySelector('.thumb'));
    f.playLoop(e.poses?.length ? e.poses : [{}], e.mode === 'timed' ? (e.loopSec || 0.8) : 1.2); figs.push(f);
    el.querySelector('.chk').onchange = ev => {
      const ex = new Set(S.getSettings().excluded?.[id] ?? c.exercises.filter(x => x.optional).map(x => x.id));
      ev.target.checked ? ex.delete(e.id) : ex.add(e.id);
      S.setSettings({ excluded: { ...S.getSettings().excluded, [id]: [...ex] } });
    };
    el.querySelectorAll('.params input').forEach(inp => inp.onchange = () => {
      const ov = { ...(S.getSettings().overrides || {}) };
      const v = Math.max(+inp.min, Math.min(+inp.max, +inp.value || 0)); inp.value = v;
      ov[e.id] = { ...(ov[e.id] || {}), [inp.dataset.k]: v };
      S.setSettings({ overrides: ov });
      el.querySelector('.mut').textContent = exSummary(applyOverrides(e));
    });
    el.querySelector('[data-one]').onclick = () => location.hash = `#/play/${id}/${e.id}`;
  });
  bindLegend();
  $('#start').onclick = () => location.hash = `#/play/${id}`;
  current = { cleanup: () => figs.forEach(f => f.stop()) };
}

// ---------- 訓練播放 ----------
async function renderPlay(catId, onlyId) {
  const c = getCat(catId); if (!c) return renderHome();
  const st = S.getSettings();
  const excluded = st.excluded?.[catId] ?? c.exercises.filter(e => e.optional).map(e => e.id);
  const list = c.exercises.filter(e => onlyId ? e.id === onlyId : !excluded.includes(e.id)).map(applyOverrides);
  if (!list.length) { toast('沒有勾選任何動作'); location.hash = `#/cat/${catId}`; return; }
  document.body.classList.add('playing');
  Object.assign(audioOpts, { voice: st.voice, beat: st.beat, rate: st.rate, volume: st.volume });

  view.innerHTML = `
    <div class="player">
      <div class="p-top"><span class="t">${esc(c.name)}・<span id="pIdx"></span></span><button class="btn sm" id="pClose">✕ 結束</button></div>
      <div class="p-bar"><i id="pBar" style="width:0"></i></div>
      <div class="p-name" id="pName">準備開始</div>
      <div class="p-sub" id="pSub"></div>
      <div class="p-stage">
        <span class="p-side" id="pSide"></span>
        <svg id="pFig"></svg>
        <video class="p-cam" id="pCam" playsinline muted hidden></video>
        <span class="p-rec" id="pRec" hidden>● REC</span>
      </div>
      <div class="p-big"><span class="p-num" id="pNum">--</span><span class="p-lab" id="pLab"></span></div>
      <div class="p-phase"><i id="pPh" style="width:0"></i></div>
      <details class="p-steps" id="pStepsBox"><summary>動作說明</summary><ol id="pSteps"></ol></details>
      <div id="pLegend">${legendHTML()}</div>
      <div class="p-tog">
        <span class="chip ${st.showFigure ? 'on' : ''}" data-t="showFigure">🧍 圖示</span>
        <span class="chip ${st.voice ? 'on' : ''}" data-t="voice">🗣️ 語音</span>
        <span class="chip ${st.beat ? 'on' : ''}" data-t="beat">🎵 節拍</span>
        <span class="chip ${st.record ? 'on' : ''}" data-t="record">🎥 錄影</span>
      </div>
      <div class="p-ctl">
        <button class="btn" id="pPrev">⏮</button>
        <button class="btn pri" id="pPlay">▶ 開始</button>
        <button class="btn" id="pNext">⏭</button>
      </div>
    </div>`;
  bindLegend();
  const fig = new Figure($('#pFig'));
  fig.moveTo(list[0].poses?.[0], 0.1);
  const figWrap = $('#pFig');
  const applyFigVis = () => figWrap.style.visibility = S.getSettings().showFigure ? 'visible' : 'hidden';
  applyFigVis();

  let player = null, recorder = null, wakeLock = null, finished = false;
  const recWanted = () => S.getSettings().record;

  const ui = {
    showExercise(e, i, n) {
      $('#pName').textContent = e.name; $('#pIdx').textContent = `${i + 1} / ${n}`;
      $('#pBar').style.width = `${(i / n) * 100}%`;
      $('#pSteps').innerHTML = (e.steps || []).map(s => `<li>${esc(s)}</li>`).join('');
      $('#pSub').textContent = exSummary(e); $('#pSide').style.display = 'none'; fig.setMirror(false);
      this.cur = e;
    },
    setSide(side) { const el = $('#pSide'); el.style.display = side ? 'block' : 'none'; el.textContent = side ? `${side}側` : ''; fig.setMirror(side === '右'); },
    setSet(s, n) { this.set = `第 ${s}/${n} 組`; $('#pSub').textContent = this.set; },
    setRep(r, n) { if (r == null) return; $('#pNum').textContent = r; $('#pLab').textContent = `/ ${n} 下`; $('#pSub').textContent = this.set || ''; },
    timer(sec, label) { $('#pNum').textContent = sec; $('#pLab').textContent = label; },
    phase(label, rem, total) {
      $('#pPh').style.width = `${(1 - rem / total) * 100}%`;
      if (this.cur?.mode === 'reps') $('#pSub').textContent = `${this.set || ''}・${label}`;
    },
    figurePose(e, idx, sec) { const p = e.poses?.[idx] ?? e.poses?.[0]; fig.moveTo(p, Math.min(sec, 2.5)); },
    figureIdle(e) { fig.moveTo(e.poses?.[0], 0.6); },
    figureLoop(e) { fig.playLoop(e.poses, e.loopSec || 0.8); },
    onPause(p) {
      $('.player').classList.toggle('paused', p); $('#pPlay').textContent = p ? '▶ 繼續' : '⏸ 暫停';
      p ? recorder?.pause() : recorder?.resume();
    },
  };

  view.querySelectorAll('.p-tog .chip').forEach(ch => ch.onclick = async () => {
    const k = ch.dataset.t, v = !S.getSettings()[k];
    if (k === 'record' && player) { toast('錄影需在開始前設定'); return; }
    S.setSettings({ [k]: v }); ch.classList.toggle('on', v);
    if (k === 'voice') { audioOpts.voice = v; if (!v) stopSpeech(); }
    if (k === 'beat') audioOpts.beat = v;
    if (k === 'showFigure') applyFigVis();
    if (k === 'record') v ? openCam() : closeCam();
  });

  async function openCam() {
    try {
      recorder = new Recorder(); const cam = $('#pCam'); cam.hidden = false;
      await recorder.open(cam);
    } catch (e) {
      recorder = null; $('#pCam').hidden = true;
      toast('無法開啟相機：' + e.message, 4000);
      S.setSettings({ record: false }); view.querySelector('[data-t=record]')?.classList.remove('on');
    }
  }
  function closeCam() { recorder?.close(); recorder = null; $('#pCam').hidden = true; }
  if (recWanted()) openCam();

  async function start() {
    unlockAudio();
    try { wakeLock = await navigator.wakeLock?.request('screen'); } catch {}
    if (recorder) { recorder.start(); $('#pRec').hidden = false; }
    player = new Player(list, ui, { prepSec: S.getSettings().prepSec });
    $('#pPlay').textContent = '⏸ 暫停';
    const result = await player.run();
    finished = true;
    let blob = null;
    if (recorder) { blob = await recorder.stop(); recorder = null; }
    try { await wakeLock?.release(); } catch {}
    if (!result.completed && result.durationSec < 10 && !blob) { location.hash = `#/cat/${catId}`; return; }
    renderFinish(c, list, result, blob);
  }

  $('#pPlay').onclick = () => { if (!player) start(); else player.toggle(); };
  $('#pNext').onclick = () => player?.next();
  $('#pPrev').onclick = () => player?.prev();
  $('#pClose').onclick = () => { if (player && !finished) player.stop(); else location.hash = `#/cat/${catId}`; };
  const onVis = () => { if (document.hidden && player && !player.paused && !finished) player.pause(); };
  document.addEventListener('visibilitychange', onVis);

  current = {
    cleanup: async () => {
      document.removeEventListener('visibilitychange', onVis);
      if (player && !finished) player.stop();
      fig.stop(); stopSpeech(); recorder?.close();
      try { await wakeLock?.release(); } catch {}
    },
  };
}

// ---------- 完成 / 打卡 ----------
function renderFinish(c, list, result, blob) {
  document.body.classList.remove('playing');
  const done = list.filter(e => result.doneIds.includes(e.id));
  const rec = S.addSession({
    type: 'session', categoryId: c.id, categoryName: c.name, completed: result.completed,
    durationSec: result.durationSec, exercises: done.map(e => e.name), total: list.length, feel: 0, note: '',
    hasVideo: !!blob,
  });
  if (blob) videoStore.put(rec.id, blob).catch(e => toast('影片儲存失敗：' + e.message));
  view.innerHTML = `
    <h1>${result.completed ? '🎉 訓練完成' : '訓練已結束'}</h1>
    <div class="card">
      <div class="row between"><span>${esc(c.name)}</span><span class="mut">${fmtDur(result.durationSec)}</span></div>
      <div class="mut small" style="margin-top:6px">完成 ${done.length} / ${list.length} 個動作：${done.map(e => esc(e.name)).join('、') || '—'}</div>
      <div class="mut small">✅ 已自動打卡</div>
    </div>
    <div class="card">
      <div class="mut">今天感覺如何？</div>
      <div class="chips" id="feel" style="margin:8px 0 12px">${FEEL.map((f, i) => `<span class="chip" data-v="${i + 1}">${f}</span>`).join('')}</div>
      <textarea id="note" rows="3" placeholder="備註：哪裡痠、哪個動作不順、下次要調整…"></textarea>
    </div>
    ${blob ? videoCard(rec.id, blob) : ''}
    <button class="btn pri block" id="save">完成</button>`;
  let feel = 0;
  $('#feel').onclick = e => { const ch = e.target.closest('.chip'); if (!ch) return; feel = +ch.dataset.v; $('#feel').querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === ch)); };
  if (blob) bindVideoCard(rec.id, blob, `${c.name} 訓練紀錄 ${new Date().toLocaleDateString('zh-TW')}`);
  $('#save').onclick = () => { S.updateSession(rec.id, { feel, note: $('#note').value.trim() }); toast('已儲存'); location.hash = '#/history'; };
}

function videoCard(id, blob) {
  const s = S.getSession(id);
  return `<div class="card" id="vc-${id}">
    <h3>🎥 本次錄影 <span class="mut small">${(blob.size / 1048576).toFixed(1)} MB</span></h3>
    <video controls playsinline style="width:100%;border-radius:10px;background:#000;margin:6px 0"></video>
    <div class="row wrap">
      <button class="btn sm" data-a="dl">⬇ 下載</button>
      ${s?.youtubeUrl ? `<a class="btn sm" href="${esc(s.youtubeUrl)}" target="_blank" rel="noopener">▶ YouTube</a>` : `<button class="btn sm" data-a="yt">⤴ 上傳 YouTube（不公開）</button>`}
      <button class="btn sm bad" data-a="del">刪除影片</button>
    </div>
    <div class="progress" hidden><i></i></div>
    <div class="mut small" data-msg></div>
  </div>`;
}
function bindVideoCard(id, blob, title) {
  const box = $(`#vc-${id}`); const v = box.querySelector('video');
  const url = URL.createObjectURL(blob); v.src = url;
  box.querySelector('[data-a=dl]').onclick = () => { const a = document.createElement('a'); a.href = url; a.download = `訓練-${S.dayKey(new Date().toISOString())}-${id}.${videoExt(blob)}`; a.click(); };
  box.querySelector('[data-a=del]').onclick = async () => {
    if (!confirm('確定刪除這段影片？（本機刪除，YouTube 上的不受影響）')) return;
    await videoStore.del(id); S.updateSession(id, { hasVideo: false }); box.remove(); toast('已刪除影片');
  };
  const yt = box.querySelector('[data-a=yt]');
  if (yt) yt.onclick = async () => {
    const msg = box.querySelector('[data-msg]');
    if (!youtubeEnabled()) { msg.textContent = '尚未設定 YouTube 上傳（需要 Google OAuth 用戶端 ID），請先下載影片保存。'; return; }
    const bar = box.querySelector('.progress'); bar.hidden = false; yt.disabled = true; msg.textContent = '上傳中…';
    try {
      const s = S.getSession(id);
      const r = await uploadToYouTube(blob, { title, description: `${s?.categoryName || ''}\n${(s?.exercises || []).join('、')}\n${s?.note || ''}` }, p => bar.firstElementChild.style.width = `${p * 100}%`);
      S.updateSession(id, { youtubeId: r.id, youtubeUrl: r.url });
      msg.innerHTML = `已上傳（不公開）：<a href="${r.url}" target="_blank" rel="noopener">${r.url}</a>`;
      yt.remove();
    } catch (e) { msg.textContent = e.message; yt.disabled = false; }
  };
}

// ---------- 打卡紀錄 ----------
let calMonth = new Date(); calMonth.setDate(1);
function renderHistory() {
  const days = S.checkedDays(), today = S.dayKey(new Date().toISOString());
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  const first = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate();
  let cells = '日一二三四五六'.split('').map(d => `<div class="h">${d}</div>`).join('');
  for (let i = 0; i < first; i++) cells += '<div class="d x"></div>';
  for (let d = 1; d <= n; d++) {
    const k = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, c = days.get(k);
    cells += `<div class="d ${c ? 'on' : ''} ${k === today ? 'today' : ''}">${d}${c > 1 ? `<sup>${c}</sup>` : ''}</div>`;
  }
  const monthKey = `${y}-${String(m + 1).padStart(2, '0')}`;
  const list = S.getSessions().filter(s => S.dayKey(s.date).startsWith(monthKey));
  view.innerHTML = `
    <div class="stats">
      <div class="stat"><b>${S.streak()}</b><span>連續天數</span></div>
      <div class="stat"><b>${[...days.keys()].filter(k => k.startsWith(monthKey)).length}</b><span>本月打卡天</span></div>
      <div class="stat"><b>${S.getSessions().length}</b><span>累計次數</span></div>
    </div>
    <div class="card">
      <div class="row between" style="margin-bottom:8px"><button class="btn sm" id="pm">‹</button><b>${y} 年 ${m + 1} 月</b><button class="btn sm" id="nm">›</button></div>
      <div class="cal">${cells}</div>
    </div>
    <div class="row between"><h2>本月紀錄</h2><button class="btn sm ok" id="mc">✋ 手動打卡</button></div>
    ${list.length ? list.map(s => `
      <div class="card" data-id="${s.id}">
        <div class="sess">
          <div><b>${esc(s.categoryName)}</b> ${s.type === 'manual' ? '<span class="mut small">手動</span>' : ''}<div class="mut small">${new Date(s.date).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' })}${s.durationSec ? '・' + fmtDur(s.durationSec) : ''}${s.total ? `・${s.exercises.length}/${s.total} 動作` : ''}</div></div>
          <div class="feel">${s.feel ? FEEL[s.feel - 1] : ''}</div>
        </div>
        ${s.note ? `<div class="small" style="margin-top:6px">${esc(s.note)}</div>` : ''}
        <div class="row wrap" style="margin-top:8px">
          ${s.hasVideo ? `<button class="btn sm" data-a="v">🎥 錄影</button>` : ''}
          ${s.youtubeUrl ? `<a class="btn sm" href="${esc(s.youtubeUrl)}" target="_blank" rel="noopener">▶ YouTube</a>` : ''}
          <button class="btn sm" data-a="e">✏️ 備註</button>
          <button class="btn sm" data-a="d">🗑</button>
        </div>
        <div data-slot></div>
      </div>`).join('') : '<p class="mut">這個月還沒有紀錄。</p>'}`;
  $('#pm').onclick = () => { calMonth.setMonth(calMonth.getMonth() - 1); renderHistory(); };
  $('#nm').onclick = () => { calMonth.setMonth(calMonth.getMonth() + 1); renderHistory(); };
  $('#mc').onclick = () => openManualCheck();
  view.querySelectorAll('.card[data-id]').forEach(el => {
    const id = el.dataset.id;
    el.querySelector('[data-a=d]').onclick = async () => { if (!confirm('刪除這筆紀錄？')) return; S.deleteSession(id); videoStore.del(id).catch(() => {}); renderHistory(); };
    el.querySelector('[data-a=e]').onclick = () => {
      const s = S.getSession(id); const t = prompt('備註', s.note || ''); if (t == null) return;
      S.updateSession(id, { note: t.trim() }); renderHistory();
    };
    const v = el.querySelector('[data-a=v]');
    if (v) v.onclick = async () => {
      const blob = await videoStore.get(id);
      if (!blob) { el.querySelector('[data-slot]').innerHTML = '<div class="mut small">這台裝置上沒有這段影片（影片只存在錄影的那台裝置）。</div>'; return; }
      const s = S.getSession(id);
      el.querySelector('[data-slot]').innerHTML = videoCard(id, blob);
      bindVideoCard(id, blob, `${s.categoryName} 訓練紀錄 ${new Date(s.date).toLocaleDateString('zh-TW')}`);
      v.remove();
    };
  });
}

// ---------- 設定 ----------
function renderSettings() {
  const st = S.getSettings();
  const sw = (k, label, desc) => `<div class="toggle"><div>${label}${desc ? `<div class="mut small">${desc}</div>` : ''}</div><label class="sw"><input type="checkbox" data-k="${k}" ${st[k] ? 'checked' : ''}><i></i></label></div>`;
  view.innerHTML = `
    <h1>設定</h1>
    <h2>帳號與同步</h2>
    <div class="card" id="acctBox"></div>
    <h2>訓練預設</h2>
    <div class="card">
      ${sw('showFigure', '🧍 動作圖示', '顯示火柴人動作動畫')}
      ${sw('voice', '🗣️ 語音提點', '動作名稱、數數、要領提醒')}
      ${sw('beat', '🎵 節拍音效', '用聲音引導次數與速度')}
      ${sw('record', '🎥 錄影', '訓練時用前鏡頭錄下畫面，存在本機')}
      <div class="toggle"><div>語速</div><input type="range" min="0.6" max="1.6" step="0.1" data-r="rate" value="${st.rate}"></div>
      <div class="toggle"><div>音量</div><input type="range" min="0.1" max="1" step="0.1" data-r="volume" value="${st.volume}"></div>
      <div class="toggle"><div>準備秒數</div><input type="range" min="3" max="15" step="1" data-r="prepSec" value="${st.prepSec}"><span class="mut" id="prepV">${st.prepSec}s</span></div>
      <div class="toggle"><div>語音<div class="mut small" id="vDiag"></div></div><select id="vSel" style="width:55%"></select></div>
      <button class="btn sm" id="testVoice">🔊 測試語音</button>
    </div>
    ${legendHTML(true)}
    <h2>YouTube 上傳</h2>
    <div class="card mut small">${youtubeEnabled() ? '已設定，錄影完成後可按「上傳 YouTube（不公開）」。第一次上傳會跳出 Google 授權視窗。' : '尚未設定。需要 Google Cloud 的 OAuth 用戶端 ID 並啟用 YouTube Data API v3，設定完成前錄影可先下載保存。'}</div>
    <h2>資料</h2>
    <div class="card row wrap">
      <button class="btn sm" id="exp">⬇ 匯出備份</button>
      <label class="btn sm">⬆ 匯入備份<input type="file" accept="application/json" id="imp" hidden></label>
    </div>
    <p class="mut small">版本 0.3.0</p>`;
  drawAcct();
  view.querySelectorAll('[data-k]').forEach(i => i.onchange = () => S.setSettings({ [i.dataset.k]: i.checked }));
  view.querySelectorAll('[data-r]').forEach(i => i.oninput = () => { S.setSettings({ [i.dataset.r]: +i.value }); if (i.dataset.r === 'prepSec') $('#prepV').textContent = i.value + 's'; });
  bindLegend();
  const fillVoices = () => {
    const sel = $('#vSel'); if (!sel) return;
    const zh = voiceInfo.zh, cur = voiceInfo.chosen?.voiceURI || '';
    sel.innerHTML = `<option value="">自動選擇</option>` + zh.map(v => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === cur ? 'selected' : ''}>${esc(v.name)}（${esc(v.lang)}）</option>`).join('');
    $('#vDiag').innerHTML = !voiceInfo.supported ? '⚠️ 這個瀏覽器不支援語音'
      : zh.length ? `目前：${esc(voiceInfo.chosen?.name || '系統預設')}` + (voiceInfo.lastError ? `<br>⚠️ 上次錯誤：${esc(voiceInfo.lastError)}` : '')
      : '⚠️ 找不到中文語音，請到手機設定安裝中文「文字轉語音」語音包';
  };
  fillVoices(); setTimeout(fillVoices, 1200);
  $('#vSel').onchange = e => { setVoice(e.target.value); fillVoices(); };
  $('#testVoice').onclick = () => { unlockAudio(); const s = S.getSettings(); Object.assign(audioOpts, { voice: true, rate: s.rate, volume: s.volume }); setTimeout(() => { speak('一、二、三，保持呼吸，很好。'); setTimeout(fillVoices, 2500); }, 150); };
  $('#exp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([S.exportJSON()], { type: 'application/json' })); a.download = `訓練紀錄備份-${S.dayKey(new Date().toISOString())}.json`; a.click(); };
  $('#imp').onchange = async e => { try { S.importJSON(await e.target.files[0].text()); toast('匯入完成'); } catch (er) { toast('匯入失敗：' + er.message); } };
}
function drawAcct() {
  const box = $('#acctBox'); if (!box) return;
  if (!cloud.enabled) { box.innerHTML = '<div class="mut small">目前是<b>本機模式</b>：紀錄存在這台裝置的瀏覽器。雲端帳號（Firebase）設定完成後，這裡會出現 Google 登入，紀錄會自動同步到雲端。可先用「匯出備份」保存。</div>'; return; }
  if (cloud.error && !cloud.ready) { box.innerHTML = `<div class="mut small">雲端連線失敗：${esc(cloud.error)}</div>`; return; }
  if (!cloud.ready) { box.innerHTML = '<div class="mut small">連線中…</div>'; return; }
  if (cloud.user) {
    box.innerHTML = `<div class="row between"><div><b>${esc(cloud.user.displayName || '')}</b><div class="mut small">${esc(cloud.user.email || '')}<br>${cloud.syncing ? '同步中…' : '紀錄已同步到雲端'}</div></div><button class="btn sm" id="so">登出</button></div>`;
    $('#so').onclick = () => cloud.signOut();
  } else {
    box.innerHTML = '<div class="mut small" style="margin-bottom:10px">登入後紀錄會存到雲端，換手機也不會遺失。</div><button class="btn pri block" id="si">使用 Google 登入</button>';
    $('#si').onclick = () => cloud.signIn().catch(e => toast('登入失敗：' + e.message, 4000));
  }
}

// ---------- 啟動 ----------
S.onChange(() => { renderAcct(); drawAcct(); });
window.addEventListener('hashchange', route);
window.addEventListener('rehab-synced', () => { const h = location.hash.slice(1) || '/'; if (h === '/' || h.startsWith('/history')) route(); });
(async () => {
  renderAcct();
  try { await loadCategories(); } catch (e) { view.innerHTML = `<p>載入訓練資料失敗：${esc(e.message)}</p>`; return; }
  route();
  cloud.init().then(renderAcct);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
