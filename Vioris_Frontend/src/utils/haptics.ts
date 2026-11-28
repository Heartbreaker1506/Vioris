import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export interface HapticPulseReport {
  mode: 'CAPACITOR_NATIVE' | 'WEB_VIBRATION_API' | 'VISUAL_FALLBACK';
  pattern: string;
  timestamp: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Light tactile tick for tab switches, box picks, and map marker selections.
 */
export async function triggerLightTap(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.impact({ style: ImpactStyle.Light });
      return;
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(18);
    }
  } catch {
    // Non-fatal on unsupported browsers
  }
}

/**
 * Aggressive double-jolt + heavy impact burst for "1-TAP DIRECT CHECKOUT".
 */
export async function triggerCheckoutImpact(): Promise<HapticPulseReport> {
  const timestamp = Date.now();

  if (Capacitor.isNativePlatform()) {
    try {
      await Haptics.impact({ style: ImpactStyle.Heavy });
      await sleep(45);
      await Haptics.vibrate({ duration: 95 });
      await sleep(45);
      await Haptics.impact({ style: ImpactStyle.Heavy });
      await sleep(60);
      await Haptics.notification({ type: NotificationType.Success });

      return {
        mode: 'CAPACITOR_NATIVE',
        pattern: 'Heavy -> Vibrate(95ms) -> Heavy -> Success',
        timestamp,
      };
    } catch {
      // Fall through to web vibration API if native bridge fails
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    const ok = navigator.vibrate([50, 28, 100, 28, 120]);
    if (ok) {
      return {
        mode: 'WEB_VIBRATION_API',
        pattern: '[50ms, 28ms, 100ms, 28ms, 120ms]',
        timestamp,
      };
    }
  }

  return {
    mode: 'VISUAL_FALLBACK',
    pattern: 'Heavy Impact Simulation (Desktop)',
    timestamp,
  };
}
