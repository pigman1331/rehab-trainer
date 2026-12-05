// 音效（節拍、提示音）與語音（Web Speech API, zh-TW）
let ctx = null, unlocked = false;
export const audioOpts = { voice: true, beat: true, volume: 0.8, rate: 1.0 };

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  // iOS 需要使用者手勢後先講一次話才能解鎖語音
  if ('speechSynthesis' in window && !unlocked) {
    unlocked = true;
    const u = new SpeechSynthesisUtterance('開始');
    u.lang = 'zh-TW'; u.volume = 0.01; speechSynthesis.speak(u);
  }
}

function tone(freq, dur = 0.08, type = 'sine', gain = 0.5, when = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain * audioOpts.volume), t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

// kind: tick(每拍) accent(每下開始) soft(倒數秒) done(完成) start(開始) rest(休息)
export function beep(kind = 'tick', force = false) {
  if (!audioOpts.beat && !force) return;
  switch (kind) {
    case 'accent': tone(1320, 0.09, 'triangle', 0.6); break;
    case 'tick': tone(880, 0.06, 'triangle', 0.4); break;
    case 'low': tone(520, 0.08, 'triangle', 0.45); break;
    case 'soft': tone(660, 0.04, 'sine', 0.25); break;
    case 'start': tone(660, 0.1); tone(990, 0.14, 'sine', 0.5, 0.12); break;
    case 'rest': tone(990, 0.1); tone(660, 0.14, 'sine', 0.5, 0.12); break;
    case 'done': tone(784, 0.1); tone(988, 0.1, 'sine', .5, .12); tone(1175, 0.2, 'sine', .5, .24); break;
  }
}

const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
let zhVoice = null;
export const voiceInfo = { all: [], zh: [], chosen: null, lastError: null, supported: !!synth };
function pickVoice() {
  if (!synth) return;
  const vs = synth.getVoices();
  voiceInfo.all = vs;
  voiceInfo.zh = vs.filter(v => /^(zh|cmn|yue)/i.test(v.lang));
  const pref = localStorage.getItem('rehab-voice');
  zhVoice = vs.find(v => v.voiceURI === pref)
    || vs.find(v => /zh[-_]TW/i.test(v.lang)) || vs.find(v => /cmn.*TW/i.test(v.lang))
    || vs.find(v => /zh[-_](HK|Hant)/i.test(v.lang)) || voiceInfo.zh[0] || null;
  voiceInfo.chosen = zhVoice;
}
if (synth) { pickVoice(); synth.addEventListener?.('voiceschanged', pickVoice); setTimeout(pickVoice, 1000); }
export function setVoice(uri) { localStorage.setItem('rehab-voice', uri || ''); pickVoice(); }

// 保留參照，避免 Chrome 把還沒念完的語音回收掉（會造成無聲）
const keep = [];
let pendingTimer = null;
function say(text) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = zhVoice?.lang || 'zh-TW';
  if (zhVoice) u.voice = zhVoice;
  u.rate = audioOpts.rate; u.volume = Math.max(0.3, audioOpts.volume); u.pitch = 1;
  const done = () => { const i = keep.indexOf(u); if (i >= 0) keep.splice(i, 1); };
  u.onend = done;
  u.onerror = e => { done(); if (e.error && e.error !== 'interrupted' && e.error !== 'canceled') voiceInfo.lastError = e.error; };
  keep.push(u); if (keep.length > 20) keep.shift();
  if (synth.paused) synth.resume();
  synth.speak(u);
}
export function speak(text, { interrupt = false } = {}) {
  if (!audioOpts.voice || !text || !synth) return;
  clearTimeout(pendingTimer);
  if (interrupt && (synth.speaking || synth.pending)) {
    // Chrome（特別是 Android）在 cancel() 後立刻 speak() 常常會被吞掉，延遲一點再念
    synth.cancel();
    pendingTimer = setTimeout(() => say(text), 120);
  } else say(text);
}
export function stopSpeech() { clearTimeout(pendingTimer); if (synth) synth.cancel(); }

const NUM = ['零','一','二','三','四','五','六','七','八','九','十'];
export function zhNum(n) {
  if (n <= 10) return NUM[n];
  if (n < 20) return '十' + (n % 10 ? NUM[n % 10] : '');
  if (n < 100) return NUM[Math.floor(n / 10)] + '十' + (n % 10 ? NUM[n % 10] : '');
  return String(n);
}

export const BEEP_LEGEND = [
  ['start', '叮咚↑（上升兩音）', '開始一組'],
  ['accent', '嗶（高音）', '每一下的開始：跟著這聲開始動作'],
  ['tick', '嘟（中音）', '同一下裡換下一個階段，例如「放下」「吐氣」'],
  ['soft', '滴（小聲）', '數秒：準備／休息倒數，或較長階段（3 秒以上）每秒一聲'],
  ['rest', '咚叮↓（下降兩音）', '這組結束，開始休息'],
  ['done', '叮叮叮（三音上升）', '這個動作全部完成'],
  ['tick', '計時動作的連續「嘟」', '節拍器，例如原地踏步每一步'],
];
