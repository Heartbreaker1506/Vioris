import type maplibregl from 'maplibre-gl';
import type { FairMeetCalculation } from '../types/vioris';

export interface ExportVideoResult {
  blob: Blob;
  url: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
}

function pickSupportedMime(): { mimeType: string; extension: 'mp4' | 'webm' } {
  const candidates: Array<{ mime: string; ext: 'mp4' | 'webm' }> = [
    { mime: 'video/mp4;codecs=avc1.640028', ext: 'mp4' },
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mime)) {
      return { mimeType: c.mime, extension: c.ext };
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Records a 9:16 vertical reel (540x960 @ 30fps) directly from the live MapLibre
 * WebGL canvas (with preserveDrawingBuffer: true), adapted from TripTrail's
 * compositor + MediaRecorder pipeline in map-video-export-engine.
 */
export async function exportFairMeetVerticalVideo(
  map: maplibregl.Map,
  fairMeet: FairMeetCalculation,
  onProgress?: (pct: number) => void,
  durationMs = 3800
): Promise<ExportVideoResult> {
  const W = 540;
  const H = 960;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const { mimeType, extension } = pickSupportedMime();
  const stream = canvas.captureStream(30);
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 6_000_000,
  });

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const stopPromise = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: recorder.mimeType || mimeType }));
    };
  });

  const drawCompositeFrame = (progress: number) => {
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, W, H);

    // Draw live MapLibre GL canvas fitted into 9:16 vertical aspect
    const mapCanvas = map.getCanvas();
    if (mapCanvas && mapCanvas.width > 0 && mapCanvas.height > 0) {
      const srcAspect = mapCanvas.width / mapCanvas.height;
      const dstAspect = W / H;
      let sx = 0;
      let sy = 0;
      let sw = mapCanvas.width;
      let sh = mapCanvas.height;
      if (srcAspect > dstAspect) {
        sw = mapCanvas.height * dstAspect;
        sx = (mapCanvas.width - sw) / 2;
      } else {
        sh = mapCanvas.width / dstAspect;
        sy = (mapCanvas.height - sh) / 2;
      }
      ctx.drawImage(mapCanvas, sx, sy, sw, sh, 0, 0, W, H);
    }

    // Subtle vertical vignette
    const gradTop = ctx.createLinearGradient(0, 0, 0, 170);
    gradTop.addColorStop(0, 'rgba(9, 9, 11, 0.92)');
    gradTop.addColorStop(1, 'rgba(9, 9, 11, 0)');
    ctx.fillStyle = gradTop;
    ctx.fillRect(0, 0, W, 170);

    const gradBot = ctx.createLinearGradient(0, H - 250, 0, H);
    gradBot.addColorStop(0, 'rgba(9, 9, 11, 0)');
    gradBot.addColorStop(0.45, 'rgba(9, 9, 11, 0.88)');
    gradBot.addColorStop(1, 'rgba(9, 9, 11, 0.98)');
    ctx.fillStyle = gradBot;
    ctx.fillRect(0, H - 250, W, 250);

    // Top HUD Pill
    roundRect(ctx, 24, 28, W - 48, 62, 14);
    ctx.fillStyle = 'rgba(17, 17, 20, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#27272A';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(46, 59, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F4F4F5';
    ctx.font = 'bold 17px Geist, Segoe UI, sans-serif';
    ctx.fillText('VIORIS FAIR-MEET · @city_solved', 62, 55);

    ctx.fillStyle = '#10B981';
    ctx.font = '600 13px Consolas, monospace';
    ctx.fillText(
      `9:16 REEL · ${fairMeet.bestCafe.fairnessMetrics.fairnessScore}% FAIRNESS · 60FPS OSRM`,
      62,
      75
    );

    // Bottom Venue + Participant Card
    const cardY = H - 205;
    roundRect(ctx, 24, cardY, W - 48, 172, 18);
    ctx.fillStyle = 'rgba(17, 17, 20, 0.94)';
    ctx.fill();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#F59E0B';
    ctx.font = '600 12px Consolas, monospace';
    ctx.fillText('SAFE EXCHANGE HUB · ESCROW LOCKED', 42, cardY + 28);

    ctx.fillStyle = '#F4F4F5';
    ctx.font = 'bold 18px Geist, Segoe UI, sans-serif';
    ctx.fillText(fairMeet.bestCafe.name.slice(0, 38), 42, cardY + 55);

    ctx.fillStyle = '#A1A1AA';
    ctx.font = '13px Geist, Segoe UI, sans-serif';
    ctx.fillText(fairMeet.bestCafe.address.slice(0, 48), 42, cardY + 77);

    // 2-Party (Seller + Buyer) progress chips — private origins protected
    const cols = Math.max(1, Math.min(2, fairMeet.parties.length));
    const chipW = (W - 84 - (cols - 1) * 12) / cols;
    fairMeet.parties.slice(0, 2).forEach((p, idx) => {
      const cx = 42 + idx * (chipW + 12);
      const cy = cardY + 94;
      roundRect(ctx, cx, cy, chipW, 56, 10);
      ctx.fillStyle = '#09090B';
      ctx.fill();
      ctx.strokeStyle = '#27272A';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#F59E0B';
      ctx.font = 'bold 12px Geist, sans-serif';
      ctx.fillText(
        `${p.role} · ${p.publicDistrict.split('·')[0].trim().slice(0, 14)}`,
        cx + 12,
        cy + 22
      );

      ctx.fillStyle = '#10B981';
      ctx.font = 'bold 15px Consolas, monospace';
      ctx.fillText(`~${p.durationMin}m · ${p.distanceKm}km`, cx + 12, cy + 44);
    });

    // Subtle bottom timeline bar
    ctx.fillStyle = '#27272A';
    ctx.fillRect(24, H - 16, W - 48, 4);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(24, H - 16, (W - 48) * progress, 4);
  };

  recorder.start(100);
  const startTs = performance.now();
  const baseBearing = map.getBearing();

  await new Promise<void>((resolve) => {
    const step = (now: number) => {
      const elapsed = now - startTs;
      const progress = Math.min(1, elapsed / durationMs);
      // Gentle cinematic bearing sweep during video capture
      map.setBearing((baseBearing + progress * 24) % 360);
      drawCompositeFrame(progress);
      if (onProgress) {
        onProgress(Math.round(progress * 100));
      }
      if (progress < 1) {
        window.requestAnimationFrame(step);
      } else {
        resolve();
      }
    };
    window.requestAnimationFrame(step);
  });

  recorder.stop();
  const blob = await stopPromise;
  const url = URL.createObjectURL(blob);
  return { blob, url, mimeType: blob.type || mimeType, extension };
}

