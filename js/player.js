// 訓練流程引擎：準備 → 每側 → 每組 → 每下（階段節拍）／保持倒數／計時，組間休息
import { beep, speak, stopSpeech, zhNum, audioOpts } from './audio.js';

const SKIP = Symbol('skip'), PREV = Symbol('prev'), STOP = Symbol('stop');

export class Player {
  constructor(exercises, ui, opts = {}) {
    this.ex = exercises; this.ui = ui; this.opts = opts;
    this.paused = false; this.signal = null; this.i = 0;
    this.startedAt = Date.now(); this.activeMs = 0; this.done = new Set();
  }
  // 可暫停的等待；onTick(剩餘秒) 每 0.1 秒呼叫
  sleep(sec, onTick) {
    return new Promise((res, rej) => {
      let elapsed = 0, last = performance.now();
      const step = () => {
        if (this.signal) { const s = this.signal; this.signal = null; clearInterval(id); return rej(s); }
        const now = performance.now();
        if (!this.paused) { elapsed += now - last; this.activeMs += now - last; }
        last = now;
        onTick?.(Math.max(0, sec - elapsed / 1000));
        if (elapsed >= sec * 1000) { clearInterval(id); res(); }
      };
      const id = setInterval(step, 100); step();
    });
  }
  pause() { this.paused = true; stopSpeech(); this.ui.onPause?.(true); }
  resume() { this.paused = false; this.ui.onPause?.(false); }
  toggle() { this.paused ? this.resume() : this.pause(); }
  next() { this.signal = SKIP; if (this.paused) this.resume(); }
  prev() { this.signal = PREV; if (this.paused) this.resume(); }
  stop() { this.signal = STOP; this.paused = false; }

  async run() {
    for (this.i = 0; this.i < this.ex.length; this.i++) {
      try { await this.runExercise(this.ex[this.i]); this.done.add(this.ex[this.i].id); }
      catch (e) {
        if (e === SKIP) continue;
        if (e === PREV) { this.i = Math.max(-1, this.i - 2); continue; }
        if (e === STOP) return this.finish(false);
        throw e;
      }
    }
    return this.finish(true);
  }
  finish(completed) {
    stopSpeech();
    if (completed) { beep('done'); speak('今天的訓練完成，辛苦了！'); }
    return { completed, durationSec: Math.round(this.activeMs / 1000), doneIds: [...this.done] };
  }

  async countdown(sec, label, { voiceAt = [3, 2, 1], tick = true } = {}) {
    let lastWhole = Math.ceil(sec);
    await this.sleep(sec, r => {
      const w = Math.ceil(r);
      this.ui.timer(w, label);
      if (w !== lastWhole) {
        lastWhole = w;
        if (voiceAt.includes(w)) { speak(zhNum(w), { interrupt: true }); beep('soft'); }
        else if (tick && w > 0) beep('soft');
      }
    });
  }

  async runExercise(e) {
    const ui = this.ui, n = this.ex.length;
    ui.showExercise(e, this.i, n);
    ui.figureIdle(e);
    const sides = e.sides ? ['左', '右'] : [null];
    const introText = `第${zhNum(this.i + 1)}個動作，${e.name}。${e.intro || ''}`;
    speak(introText, { interrupt: true });
    // 準備時間至少要讓介紹念完，再倒數三秒
    const speechSec = audioOpts.voice ? Math.ceil(introText.length * 0.24 / (audioOpts.rate || 1)) : 0;
    await this.countdown(Math.max(e.prepSec ?? this.opts.prepSec ?? 5, 3, speechSec + 3), '準備', { voiceAt: [3, 2, 1] });

    for (let si = 0; si < sides.length; si++) {
      const side = sides[si];
      ui.setSide(side);
      if (side) { speak(`${side}側`, { interrupt: true }); await this.sleep(1.2); }
      for (let set = 1; set <= e.sets; set++) {
        ui.setSet(set, e.sets);
        beep('start');
        if (e.mode === 'reps') await this.doReps(e);
        else if (e.mode === 'hold') await this.doHold(e);
        else await this.doTimed(e);
        const last = set === e.sets && si === sides.length - 1;
        if (!last) {
          const rest = set === e.sets ? Math.max(5, Math.min(e.restSec ?? 10, 10)) : (e.restSec ?? 15);
          beep('rest');
          const nextLabel = set === e.sets ? `換${sides[si + 1]}側` : `第${zhNum(set + 1)}組`;
          speak(`休息${zhNum(rest)}秒，接著${nextLabel}`, { interrupt: true });
          const cue = e.cues?.[(set - 1) % (e.cues.length || 1)];
          ui.figureIdle(e);
          if (cue && rest >= 8) setTimeout(() => !this.paused && speak(cue), 2500);
          await this.countdown(rest, '休息', { voiceAt: [3, 2, 1], tick: false });
        }
      }
    }
    beep('done');
  }

  async doReps(e) {
    const ui = this.ui, phases = e.phases?.length ? e.phases : [{ label: '動作', sec: 2, pose: 1 }, { label: '還原', sec: 2, pose: 0 }];
    for (let r = 1; r <= e.reps; r++) {
      ui.setRep(r, e.reps);
      for (let pi = 0; pi < phases.length; pi++) {
        const ph = phases[pi];
        ui.figurePose(e, ph.pose ?? pi, ph.sec);
        if (pi === 0) {
          beep('accent');
          if (e.countVoice === 'phase') speak((e.reps > 1 ? `第${zhNum(r)}次，` : '') + (ph.say || ph.label), { interrupt: true });
          else speak(zhNum(r), { interrupt: true });
        } else {
          beep('tick');
          if (e.countVoice === 'phase' && (ph.say || ph.label)) speak(ph.say || ph.label, { interrupt: true });
        }
        if (r === 1 && pi === 0 && e.cues?.length && e.countVoice !== 'phase') {
          // 第一下後補一句要領
          setTimeout(() => !this.paused && speak(e.cues[0]), 900);
        }
        let lastWhole = Math.ceil(ph.sec);
        await this.sleep(ph.sec, rem => {
          ui.phase(ph.label, rem, ph.sec);
          const w = Math.ceil(rem);
          if (w !== lastWhole && w > 0) { lastWhole = w; if (ph.sec >= 3) beep('soft'); }
        });
      }
    }
  }

  async doHold(e) {
    const ui = this.ui, sec = e.holdSec || 30;
    ui.setRep(null);
    ui.figurePose(e, e.holdPose ?? 1, 1.2);
    speak(e.holdSay || `保持${zhNum(sec)}秒`, { interrupt: true });
    const cues = e.cues || [];
    let lastWhole = Math.ceil(sec), cueI = 0;
    await this.sleep(sec, r => {
      const w = Math.ceil(r);
      ui.timer(w, '保持'); ui.phase('保持', r, sec);
      if (w !== lastWhole) {
        lastWhole = w;
        if ([3, 2, 1].includes(w)) { speak(zhNum(w), { interrupt: true }); beep('soft'); }
        else if (w === 10 && sec > 15) speak('還有十秒');
        else if (cues.length && (sec - w) > 0 && (sec - w) % 12 === 4 && cueI < cues.length) speak(cues[cueI++]);
        else if (e.breath && (sec - w) % 8 === 0) speak((sec - w) % 16 === 0 ? '吸氣' : '吐氣');
      }
    });
  }

  async doTimed(e) {
    const ui = this.ui, sec = e.durationSec || 60, bpm = e.bpm || 0;
    ui.setRep(null);
    ui.figureLoop(e);
    speak(e.holdSay || `持續${zhNum(sec)}秒`, { interrupt: true });
    const cues = e.cues || [];
    let lastWhole = Math.ceil(sec), nextBeat = 0, cueI = 0;
    await this.sleep(sec, r => {
      const el = sec - r;
      if (bpm && el >= nextBeat) { beep('tick'); nextBeat += 60 / bpm; }
      const w = Math.ceil(r);
      ui.timer(w, '進行中'); ui.phase(e.timedLabel || '進行中', r, sec);
      if (w !== lastWhole) {
        lastWhole = w;
        if ([3, 2, 1].includes(w)) speak(zhNum(w), { interrupt: true });
        else if (w === 10 && sec > 20) speak('還有十秒');
        else if (cues.length && (sec - w) % 15 === 6 && cueI < cues.length) speak(cues[cueI++]);
      }
    });
  }
}
