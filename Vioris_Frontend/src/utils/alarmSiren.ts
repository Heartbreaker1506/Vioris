let activeAudioCtx: AudioContext | null = null;
let activeTimer: number | null = null;
let activeAutoStopTimer: number | null = null;

export function stopDropAlarmSiren(): void {
  if (activeTimer !== null) {
    window.clearInterval(activeTimer);
    activeTimer = null;
  }
  if (activeAutoStopTimer !== null) {
    window.clearTimeout(activeAutoStopTimer);
    activeAutoStopTimer = null;
  }
  if (activeAudioCtx) {
    try {
      void activeAudioCtx.close();
    } catch {
      // Ignore close failures
    }
    activeAudioCtx = null;
  }
}

/**
 * Plays a piercing 02:00 AM two-tone emergency siren using Web Audio API.
 * Safe in headless Chrome / restricted devices (fails silently if audio blocked).
 */
export function startDropAlarmSiren(): boolean {
  stopDropAlarmSiren();
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    activeAudioCtx = ctx;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 920;

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.24, ctx.currentTime + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();

    let high = false;
    activeTimer = window.setInterval(() => {
      high = !high;
      try {
        osc.frequency.setTargetAtTime(high ? 1360 : 880, ctx.currentTime, 0.03);
      } catch {
        // Ignore if context already closing
      }
    }, 260);

    activeAutoStopTimer = window.setTimeout(() => {
      stopDropAlarmSiren();
    }, 9000);

    return true;
  } catch {
    return false;
  }
}

