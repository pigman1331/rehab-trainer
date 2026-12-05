// 音效（節拍、提示音）與語音（Web Speech API, zh-TW）
let ctx = null;
export const audioOpts = { voice: true, beat: true, volume: 0.8, rate: 1.0 };

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  // iOS 需要使用者手勢後先講一次話才能解鎖語音
  if ('speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0; speechSynthesis.speak(u);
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
export function beep(kind = 'tick') {
  if (!audioOpts.beat) return;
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

let zhVoice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices();
  zhVoice = vs.find(v => /zh[-_]TW/i.test(v.lang)) || vs.find(v => /zh[-_](HK|Hant)/i.test(v.lang)) || vs.find(v => /^zh/i.test(v.lang)) || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

export function speak(text, { interrupt = false } = {}) {
  if (!audioOpts.voice || !text || !('speechSynthesis' in window)) return;
  if (interrupt) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-TW';
  if (zhVoice) u.voice = zhVoice;
  u.rate = audioOpts.rate; u.volume = audioOpts.volume;
  speechSynthesis.speak(u);
}
export function stopSpeech() { if ('speechSynthesis' in window) speechSynthesis.cancel(); }

const NUM = ['零','一','二','三','四','五','六','七','八','九','十'];
export function zhNum(n) {
  if (n <= 10) return NUM[n];
  if (n < 20) return '十' + (n % 10 ? NUM[n % 10] : '');
  if (n < 100) return NUM[Math.floor(n / 10)] + '十' + (n % 10 ? NUM[n % 10] : '');
  return String(n);
}
