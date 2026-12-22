import { useEffect, useRef } from 'react';

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Play short Web Audio API feedback tones for hardware barcode scanning.
 * @param {'success' | 'warn' | 'error'} type
 */
export function playScanSound(type = 'success') {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const beep = (freq, startOffset, duration, gainVal = 0.14) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
      gain.gain.setValueAtTime(gainVal, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + duration);
    };

    if (type === 'success') {
      beep(880, 0, 0.09, 0.14);
    } else if (type === 'warn') {
      beep(460, 0, 0.08, 0.14);
      beep(460, 0.12, 0.08, 0.14);
    } else {
      beep(220, 0, 0.2, 0.16);
    }
  } catch {
    // Ignore audio context errors when browser blocks autoplay
  }
}

/**
 * Global USB-HID (Keyboard Wedge + Enter suffix) barcode scanner hook.
 */
export function useBarcodeScanner({
  enabled = true,
  onScan,
  maxDelayMs = 300,
  minLength = 4,
} = {}) {
  const bufferRef = useRef('');
  const lastTimeRef = useRef(0);
  const onScanRef = useRef(onScan);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!enabled) {
      bufferRef.current = '';
      return undefined;
    }

    const handleKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
        return;
      }

      if (e.key === 'Shift' || e.key === 'CapsLock') {
        return;
      }

      const now = Date.now();
      if (now - lastTimeRef.current > maxDelayMs) {
        bufferRef.current = '';
      }
      lastTimeRef.current = now;

      if (e.key === 'Enter') {
        const scanned = bufferRef.current.trim();
        bufferRef.current = '';
        if (scanned.length >= minLength && typeof onScanRef.current === 'function') {
          e.preventDefault();
          onScanRef.current(scanned);
        }
        return;
      }

      if (e.key && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        bufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, maxDelayMs, minLength]);
}
