import { useEffect, type RefObject } from 'react';

interface TastePalette {
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  accent: string;
  accentInk: string;
}

interface UseTasteEffectOptions {
  palette?: TastePalette;
  params?: Record<string, number | string | boolean>;
  seed?: number;
}

interface TasteKitBridge {
  fx: {
    mount: (
      el: HTMLElement,
      effectId: string,
      opts: { palette: TastePalette; params: Record<string, unknown>; seed: number }
    ) => Promise<{ destroy: () => void }>;
  };
  dg: {
    mount: (
      el: HTMLElement,
      spec: Record<string, unknown>,
      opts?: { iconBase?: string }
    ) => { destroy?: () => void };
  };
}

declare global {
  interface Window {
    __VIORIS_TASTE_KIT__?: TasteKitBridge;
  }
}

const DEFAULT_VIORIS_PALETTE: TastePalette = {
  bg: '#09090b',
  surface: '#111114',
  ink: '#f4f4f5',
  muted: '#a1a1aa',
  accent: '#f59e0b',
  accentInk: '#09090b',
};

function whenTasteKitReady(): Promise<TasteKitBridge> {
  if (window.__VIORIS_TASTE_KIT__) {
    return Promise.resolve(window.__VIORIS_TASTE_KIT__);
  }
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('vioris-taste-kit-ready', onReady);
      reject(new Error('taste-kit bridge timeout'));
    }, 5000);
    const onReady = () => {
      window.clearTimeout(timer);
      if (window.__VIORIS_TASTE_KIT__) {
        resolve(window.__VIORIS_TASTE_KIT__);
      }
    };
    window.addEventListener('vioris-taste-kit-ready', onReady, { once: true });
  });
}

/**
 * Mounts an official Leonxlnx/taste-skill effect module from /assets/taste-bridge.js
 * onto a React element and cleans it up cleanly on unmount.
 */
export function useTasteEffect(
  ref: RefObject<HTMLElement | null>,
  effectId: 'edge-glow' | 'grid-pulse' | 'orb-sphere' | 'grain-gradient',
  options: UseTasteEffectOptions = {}
): void {
  const paramsJson = JSON.stringify(options.params ?? {});
  const paletteJson = JSON.stringify(options.palette ?? DEFAULT_VIORIS_PALETTE);
  const seed = options.seed ?? 40;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let cancelled = false;
    let controller: { destroy: () => void } | null = null;

    whenTasteKitReady()
      .then(async ({ fx }) => {
        if (cancelled || !ref.current) return;
        const palette = JSON.parse(paletteJson) as TastePalette;
        const params = JSON.parse(paramsJson) as Record<string, unknown>;
        controller = await fx.mount(ref.current, effectId, {
          palette,
          params,
          seed,
        });
      })
      .catch(() => {
        // Non-fatal fallback
      });

    return () => {
      cancelled = true;
      if (controller) {
        controller.destroy();
      }
    };
  }, [ref, effectId, paramsJson, paletteJson, seed]);
}

/**
 * Mounts an official Leonxlnx/taste-skill diagram from /assets/taste-bridge.js
 */
export function useTasteDiagram(
  ref: RefObject<HTMLElement | null>,
  spec: Record<string, unknown>
): void {
  const specJson = JSON.stringify(spec);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let cancelled = false;
    let instance: { destroy?: () => void } | null = null;

    whenTasteKitReady()
      .then(({ dg }) => {
        if (cancelled || !ref.current) return;
        const parsed = JSON.parse(specJson);
        instance = dg.mount(ref.current, parsed, { iconBase: './assets/icons/' });
      })
      .catch(() => {
        // Non-fatal fallback
      });

    return () => {
      cancelled = true;
      if (instance && typeof instance.destroy === 'function') {
        instance.destroy();
      }
    };
  }, [ref, specJson]);
}
