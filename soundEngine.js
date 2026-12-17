/**
 * Procedural Web Audio Engine for Kyorugi SFX
 * Synthesizes hogu impacts, PSS electronic chimes, referee whistle, and round bells.
 */

export function createSoundEngine() {
  let ctx = null;
  let muted = false;

  function ensureContext() {
    if (muted) return null;
    if (!ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, duration, type = 'sine', gainVal = 0.12, delay = 0) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  return {
    get muted() {
      return muted;
    },
    setMuted(val) {
      muted = Boolean(val);
    },
    unlock() {
      return ensureContext();
    },
    getContext() {
      return ensureContext();
    },
    playWhoosh(isSpin = false) {
      const ac = ensureContext();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isSpin ? 320 : 240, now);
      osc.frequency.exponentialRampToValueAtTime(90, now + (isSpin ? 0.19 : 0.11));
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (isSpin ? 0.19 : 0.11));
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + (isSpin ? 0.2 : 0.12));
    },
    playStep() {
      playTone(130, 0.05, 'triangle', 0.04);
    },
    playImpact(isHead = false, scored = true) {
      const ac = ensureContext();
      if (!ac) return;
      const now = ac.currentTime;
      // Low thud for hogu/body or crisp snap for head
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = isHead ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(isHead ? 260 : 145, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      gain.gain.setValueAtTime(scored ? 0.24 : 0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    },
    playPssBeep(points = 2) {
      const beeps = Math.min(3, Math.max(1, Math.ceil(points / 2)));
      for (let i = 0; i < beeps; i++) {
        playTone(1380 + points * 80, 0.08, 'square', 0.07, 0.03 + i * 0.09);
      }
    },
    playRefereeWhistle() {
      const ac = ensureContext();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2450, now);
      osc.frequency.setValueAtTime(2620, now + 0.08);
      osc.frequency.setValueAtTime(2480, now + 0.16);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.29);
    },
    playStartGong() {
      playTone(520, 0.28, 'triangle', 0.16);
      playTone(780, 0.28, 'sine', 0.1, 0.02);
    },
    playRoundBell() {
      playTone(660, 0.45, 'triangle', 0.18, 0);
      playTone(880, 0.45, 'sine', 0.12, 0.12);
    },
    playMatchVictory() {
      playTone(523.25, 0.18, 'triangle', 0.14, 0);
      playTone(659.25, 0.18, 'triangle', 0.14, 0.14);
      playTone(783.99, 0.24, 'triangle', 0.15, 0.28);
      playTone(1046.5, 0.42, 'triangle', 0.16, 0.44);
    },
  };
}
