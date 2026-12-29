/**
 * Synthesizes a subtle, pleasant dual-tone bell chime via Web Audio API when a reminder hits.
 * Zero external audio assets; fails silently if browser autoplay blocks audio before interaction.
 */
export function playReminderChime(): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 659.25, start: 0, duration: 0.28 }, // E5
      { freq: 880.0, start: 0.14, duration: 0.42 }, // A5
    ];

    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.start);

      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.14, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.duration + 0.03);
    }

    window.setTimeout(() => {
      void ctx.close();
    }, 900);
  } catch {
    // Ignore autoplay / hardware audio restrictions
  }
}
