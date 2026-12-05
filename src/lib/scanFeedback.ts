/**
 * Lightweight Web Audio + haptic vibration feedback for gate QR scanning.
 * Zero external audio assets required.
 */

export type ScanFeedbackKind = 'valid' | 'duplicate' | 'warning' | 'error';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playBeep(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.14
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + startOffsetSec;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

export function triggerScanFeedback(kind: ScanFeedbackKind, muted = false): void {
  // Haptic vibration on mobile Android / supported devices
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      if (kind === 'valid') navigator.vibrate(70);
      else if (kind === 'duplicate') navigator.vibrate([120, 70, 120]);
      else if (kind === 'warning') navigator.vibrate(140);
      else navigator.vibrate([220, 80, 220]);
    }
  } catch {
    // ignore unsupported vibration API
  }

  if (muted) return;

  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (kind === 'valid') {
      playBeep(ctx, 880, 0, 0.11, 'sine', 0.14);
      playBeep(ctx, 1318.5, 0.09, 0.16, 'sine', 0.15);
    } else if (kind === 'duplicate') {
      playBeep(ctx, 540, 0, 0.11, 'triangle', 0.14);
      playBeep(ctx, 540, 0.14, 0.14, 'triangle', 0.14);
    } else if (kind === 'warning') {
      playBeep(ctx, 440, 0, 0.18, 'triangle', 0.13);
    } else {
      playBeep(ctx, 210, 0, 0.25, 'sawtooth', 0.1);
    }
  } catch {
    // ignore audio autoplay blocks
  }
}
