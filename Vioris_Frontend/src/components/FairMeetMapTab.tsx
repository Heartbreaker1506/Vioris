import React, { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { Coffee, Compass, Navigation, RefreshCw } from 'lucide-react';
import {
  DEFAULT_FRIENDS,
  PRESET_FAIR_MEET_CALCULATION,
} from '../data/fairMeetPresets';
import { resolveFairMeetRoutes } from '../services/viorisApi';
import type { FairMeetCalculation, GeoJsonLineString } from '../types/vioris';
import { triggerLightTap } from '../utils/haptics';

const DARK_MATTER_GL_STYLE =
  'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

const FALLBACK_RASTER_OBSIDIAN_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    'carto-dark-raster': {
      type: 'raster',
      tiles: [
        'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
        'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
      ],
      tileSize: 256,
      attribution: '&copy; OpenStreetMap &copy; CARTO',
    },
  },
  layers: [
    {
      id: 'obsidian-bg',
      type: 'background',
      paint: { 'background-color': '#09090B' },
    },
    {
      id: 'carto-dark-tiles',
      type: 'raster',
      source: 'carto-dark-raster',
      paint: {
        'raster-brightness-max': 0.85,
        'raster-contrast': 0.15,
      },
    },
  ],
};

interface MeasuredPolyline {
  participantId: string;
  coords: [number, number][];
  cumDist: number[];
  totalDist: number;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function measurePolyline(
  participantId: string,
  geometry: GeoJsonLineString
): MeasuredPolyline {
  const coords = geometry.coordinates;
  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const dx = coords[i][0] - coords[i - 1][0];
    const dy = coords[i][1] - coords[i - 1][1];
    total += Math.hypot(dx, dy);
    cumDist.push(total);
  }
  return {
    participantId,
    coords,
    cumDist,
    totalDist: total || 1e-6,
  };
}

function interpolateAtDistance(
  poly: MeasuredPolyline,
  targetDist: number
): [number, number] {
  const { coords, cumDist, totalDist } = poly;
  if (coords.length === 0) return [106.6953, 10.7846];
  if (targetDist <= 0) return coords[0];
  if (targetDist >= totalDist) return coords[coords.length - 1];

  for (let i = 1; i < cumDist.length; i++) {
    if (cumDist[i] >= targetDist) {
      const segLen = cumDist[i] - cumDist[i - 1] || 1e-9;
      const ratio = (targetDist - cumDist[i - 1]) / segLen;
      return [
        coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * ratio,
        coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * ratio,
      ];
    }
  }
  return coords[coords.length - 1];
}

function slicePolylineByProgress(
  poly: MeasuredPolyline,
  tStart: number,
  tEnd: number
): [number, number][] {
  const dStart = Math.max(0, Math.min(1, tStart)) * poly.totalDist;
  const dEnd = Math.max(0, Math.min(1, tEnd)) * poly.totalDist;
  if (dEnd <= dStart) {
    const pt = interpolateAtDistance(poly, dEnd);
    return [pt, pt];
  }

  const result: [number, number][] = [interpolateAtDistance(poly, dStart)];
  for (let i = 1; i < poly.cumDist.length - 1; i++) {
    if (poly.cumDist[i] > dStart && poly.cumDist[i] < dEnd) {
      result.push(poly.coords[i]);
    }
  }
  result.push(interpolateAtDistance(poly, dEnd));
  return result;
}

function createFriendMarkerElement(
  shortName: string,
  avatarCode: string,
  durationMin: number,
  labelBelow = false
): HTMLElement {
  const root = document.createElement('div');
  // Do NOT put Tailwind "relative" on MapLibre's root marker element (must keep .maplibregl-marker's position: absolute)
  root.className = 'cursor-pointer select-none';
  const pill = `
    <div class="${labelBelow ? 'mt-1' : 'mb-1'} flex items-center gap-1 rounded-[7px] border border-zinc-700 bg-[#111114]/95 px-1.5 py-0.5 shadow-sm">
      <span class="font-sans text-[10px] font-medium text-[#F4F4F5]">${escapeHtml(shortName)}</span>
      <span class="tnum font-mono text-[10px] font-semibold text-[#F59E0B]">${durationMin}p</span>
    </div>
  `;
  const pin = `
    <div class="relative flex h-7 w-7 items-center justify-center">
      <span class="animate-friend-ping absolute inset-0 rounded-full bg-[#F59E0B]/45"></span>
      <span class="relative flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#F59E0B] bg-[#09090B] font-mono text-[9px] font-bold text-[#F59E0B] shadow-[0_0_14px_rgba(245,158,11,0.75)]">
        ${escapeHtml(avatarCode)}
      </span>
    </div>
  `;
  root.innerHTML = labelBelow
    ? `<div class="relative flex flex-col items-center">${pin}${pill}</div>`
    : `<div class="relative flex flex-col items-center">${pill}${pin}<span class="h-2 w-[1.5px] bg-gradient-to-b from-[#F59E0B] to-transparent"></span></div>`;
  return root;
}

function createHubMarkerElement(cafeName: string, fairnessScore: number): HTMLElement {
  const root = document.createElement('div');
  root.className = 'cursor-pointer select-none';
  root.innerHTML = `
    <div class="relative flex flex-col items-center">
      <div class="mb-1 flex items-center gap-1.5 rounded-[8px] border border-[#10B981]/75 bg-[#111114]/95 px-2 py-0.5 shadow-[0_0_20px_rgba(16,185,129,0.4)]">
        <span class="h-1.5 w-1.5 rounded-full bg-[#10B981]"></span>
        <span class="max-w-[125px] truncate font-sans text-[10px] font-semibold text-[#F4F4F5]">${escapeHtml(cafeName)}</span>
        <span class="tnum font-mono text-[10px] font-semibold text-[#10B981]">${fairnessScore}%</span>
      </div>
      <div class="relative flex h-9 w-9 items-center justify-center">
        <span class="animate-pulse-ring absolute inset-0 rounded-full border-2 border-[#F59E0B]"></span>
        <span class="animate-friend-ping absolute inset-1 rounded-full bg-[#10B981]/35"></span>
        <div class="relative flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#FDE68A] bg-gradient-to-br from-[#F59E0B] to-[#10B981] text-[#09090B] shadow-[0_0_24px_rgba(245,158,11,0.85)]">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" x2="6" y1="2" y2="4"/><line x1="10" x2="10" y1="2" y2="4"/><line x1="14" x2="14" y1="2" y2="4"/></svg>
        </div>
      </div>
      <span class="h-2.5 w-[1.5px] bg-gradient-to-b from-[#10B981] to-transparent"></span>
    </div>
  `;
  return root;
}

export const FairMeetMapTab: React.FC = () => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const animFrameRef = useRef<number | null>(null);
  const measuredRoutesRef = useRef<MeasuredPolyline[]>([]);
  const isOrbitingRef = useRef<boolean>(false);

  const [fairMeet, setFairMeet] = useState<FairMeetCalculation>(
    PRESET_FAIR_MEET_CALCULATION
  );
  const [isLoadingRoutes, setIsLoadingRoutes] = useState<boolean>(false);
  const [isOrbiting, setIsOrbiting] = useState<boolean>(false);
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const [fpsDisplay, setFpsDisplay] = useState<number>(60);
  const [mapReady, setMapReady] = useState<boolean>(false);

  useEffect(() => {
    isOrbitingRef.current = isOrbiting;
  }, [isOrbiting]);

  const loadRoutes = async () => {
    setIsLoadingRoutes(true);
    const result = await resolveFairMeetRoutes(DEFAULT_FRIENDS);
    setFairMeet(result);
    setIsLoadingRoutes(false);
  };

  useEffect(() => {
    void loadRoutes();
  }, []);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    let fallbackApplied = false;

    const map = new maplibregl.Map({
      container,
      style: DARK_MATTER_GL_STYLE,
      center: [106.6948, 10.7838],
      zoom: 12.15,
      pitch: 32,
      bearing: -10,
      antialias: true,
      attributionControl: { compact: true },
    });

    mapRef.current = map;

    map.on('error', () => {
      if (!fallbackApplied && !map.getStyle()) {
        fallbackApplied = true;
        map.setStyle(FALLBACK_RASTER_OBSIDIAN_STYLE);
      }
    });

    const setupNeonLayers = () => {
      if (map.getSource('fairmeet-base-routes')) return;

      try {
        const layers = map.getStyle()?.layers ?? [];
        for (const layer of layers) {
          if (layer.type === 'background') {
            map.setPaintProperty(layer.id, 'background-color', '#09090B');
          } else if (layer.id.includes('water') && layer.type === 'fill') {
            map.setPaintProperty(layer.id, 'fill-color', '#07070A');
          }
        }
      } catch {
        // Ignore paint overrides on raster fallback
      }

      map.addSource('fairmeet-base-routes', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addSource('fairmeet-neon-streams', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addSource('fairmeet-neon-heads', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      // Layer 1: Wide outer Cyber Gold bloom along all 4 real streets
      map.addLayer({
        id: 'routes-outer-bloom',
        type: 'line',
        source: 'fairmeet-base-routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#F59E0B',
          'line-width': 13,
          'line-blur': 10,
          'line-opacity': 0.18,
        },
      });

      // Layer 2: Persistent Cyber Gold road rail
      map.addLayer({
        id: 'routes-base-rail',
        type: 'line',
        source: 'fairmeet-base-routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#F59E0B',
          'line-width': 2.6,
          'line-opacity': 0.34,
        },
      });

      // Layer 3: Moving Cyber Gold neon stream halo (60fps)
      map.addLayer({
        id: 'streams-neon-glow',
        type: 'line',
        source: 'fairmeet-neon-streams',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#F59E0B',
          'line-width': 8.5,
          'line-blur': 4.5,
          'line-opacity': 0.88,
        },
      });

      // Layer 4: White-gold filament core of the moving stream
      map.addLayer({
        id: 'streams-neon-core',
        type: 'line',
        source: 'fairmeet-neon-streams',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#FEF3C7',
          'line-width': 2.8,
          'line-opacity': 0.98,
        },
      });

      // Layer 5: Glowing comet heads converging onto the meetup point
      map.addLayer({
        id: 'streams-comet-heads',
        type: 'circle',
        source: 'fairmeet-neon-heads',
        paint: {
          'circle-radius': 5.2,
          'circle-color': '#FFFBEB',
          'circle-stroke-color': '#F59E0B',
          'circle-stroke-width': 3.2,
          'circle-blur': 0.1,
        },
      });

      setMapReady(true);
    };

    map.on('style.load', setupNeonLayers);
    map.on('load', setupNeonLayers);

    let lastTs = performance.now();
    let frameCounter = 0;
    let fpsTimer = performance.now();
    let progress = 0;

    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      frameCounter += 1;
      if (now - fpsTimer >= 800) {
        const currentFps = Math.round((frameCounter * 1000) / (now - fpsTimer));
        setFpsDisplay(Math.min(60, Math.max(30, currentFps)));
        frameCounter = 0;
        fpsTimer = now;
      }

      const tailLength = 0.25;
      const cycleSpan = 1 + tailLength;
      progress = (progress + dt * 0.44) % cycleSpan;

      const polylines = measuredRoutesRef.current;
      const streamSource = map.getSource('fairmeet-neon-streams') as
        | maplibregl.GeoJSONSource
        | undefined;
      const headSource = map.getSource('fairmeet-neon-heads') as
        | maplibregl.GeoJSONSource
        | undefined;

      if (polylines.length > 0 && streamSource && headSource) {
        const streamFeatures: GeoJSON.Feature<GeoJSON.LineString>[] = [];
        const headFeatures: GeoJSON.Feature<GeoJSON.Point>[] = [];

        for (let rIdx = 0; rIdx < polylines.length; rIdx++) {
          const poly = polylines[rIdx];
          const phases = [progress, (progress + cycleSpan * 0.5) % cycleSpan];

          for (const rawT of phases) {
            const headT = Math.min(1, rawT);
            const tailT = Math.max(0, rawT - tailLength);
            if (headT <= tailT) continue;

            const sliceCoords = slicePolylineByProgress(poly, tailT, headT);
            streamFeatures.push({
              type: 'Feature',
              properties: { participantId: poly.participantId },
              geometry: {
                type: 'LineString',
                coordinates: sliceCoords,
              },
            });

            if (rawT <= 1) {
              const headPoint = interpolateAtDistance(poly, headT * poly.totalDist);
              headFeatures.push({
                type: 'Feature',
                properties: { participantId: poly.participantId },
                geometry: {
                  type: 'Point',
                  coordinates: headPoint,
                },
              });
            }
          }
        }

        streamSource.setData({
          type: 'FeatureCollection',
          features: streamFeatures,
        });

        headSource.setData({
          type: 'FeatureCollection',
          features: headFeatures,
        });
      }

      if (isOrbitingRef.current) {
        map.setBearing((map.getBearing() + dt * 9) % 360);
      }

      animFrameRef.current = window.requestAnimationFrame(animate);
    };

    animFrameRef.current = window.requestAnimationFrame(animate);

    return () => {
      if (animFrameRef.current !== null) {
        window.cancelAnimationFrame(animFrameRef.current);
      }
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    measuredRoutesRef.current = fairMeet.routes.map((route) =>
      measurePolyline(route.participantId, route.geometry)
    );

    const baseSource = map.getSource('fairmeet-base-routes') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (baseSource) {
      baseSource.setData({
        type: 'FeatureCollection',
        features: fairMeet.routes.map((route) => ({
          type: 'Feature',
          properties: {
            participantId: route.participantId,
            participantName: route.participantName,
          },
          geometry: route.geometry,
        })),
      });
    }

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    fairMeet.routes.forEach((route, idx) => {
      const friend =
        DEFAULT_FRIENDS.find((f) => f.id === route.participantId) ??
        DEFAULT_FRIENDS[idx];
      const isSouthOfHub = route.origin.latitude < fairMeet.bestCafe.latitude;
      const el = createFriendMarkerElement(
        friend?.shortName ?? route.participantName.split(' ')[0],
        friend?.avatarCode ?? `F${idx + 1}`,
        route.durationMin,
        isSouthOfHub
      );
      el.addEventListener('click', () => {
        void triggerLightTap();
        setSelectedFriendId(route.participantId);
        map.flyTo({
          center: [route.origin.longitude, route.origin.latitude],
          zoom: 13.8,
          pitch: 42,
          duration: 900,
        });
      });

      const marker = new maplibregl.Marker({
        element: el,
        anchor: isSouthOfHub ? 'top' : 'bottom',
        offset: isSouthOfHub ? [0, -14] : [0, 0],
      })
        .setLngLat([route.origin.longitude, route.origin.latitude])
        .addTo(map);
      markersRef.current.push(marker);
    });

    const hubEl = createHubMarkerElement(
      fairMeet.bestCafe.brand,
      fairMeet.bestCafe.fairnessMetrics.fairnessScore
    );
    hubEl.style.zIndex = '10';
    hubEl.addEventListener('click', () => {
      void triggerLightTap();
      setSelectedFriendId(null);
      map.flyTo({
        center: [fairMeet.bestCafe.longitude, fairMeet.bestCafe.latitude],
        zoom: 12.85,
        pitch: 32,
        bearing: -10,
        duration: 950,
      });
    });

    const hubMarker = new maplibregl.Marker({ element: hubEl, anchor: 'bottom' })
      .setLngLat([fairMeet.bestCafe.longitude, fairMeet.bestCafe.latitude])
      .addTo(map);
    markersRef.current.push(hubMarker);

    if (mapReady && fairMeet.routes.length > 0) {
      const bounds = new maplibregl.LngLatBounds();
      fairMeet.routes.forEach((r) => {
        r.geometry.coordinates.forEach((coord) => bounds.extend(coord));
      });
      bounds.extend([fairMeet.bestCafe.longitude, fairMeet.bestCafe.latitude]);
      map.fitBounds(bounds, {
        padding: { top: 94, bottom: 222, left: 46, right: 46 },
        pitch: 32,
        bearing: -10,
        duration: 650,
      });
    }
  }, [fairMeet, mapReady]);

  const handleFocusAll = () => {
    void triggerLightTap();
    setSelectedFriendId(null);
    const map = mapRef.current;
    if (!map) return;

    const bounds = new maplibregl.LngLatBounds();
    fairMeet.routes.forEach((r) => {
      r.geometry.coordinates.forEach((coord) => bounds.extend(coord));
    });
    bounds.extend([fairMeet.bestCafe.longitude, fairMeet.bestCafe.latitude]);

    map.fitBounds(bounds, {
      padding: { top: 88, bottom: 215, left: 46, right: 46 },
      pitch: 46,
      bearing: -14,
      duration: 900,
    });
  };

  const handleFocusFriend = (participantId: string) => {
    void triggerLightTap();
    setSelectedFriendId(participantId);
    const route = fairMeet.routes.find((r) => r.participantId === participantId);
    if (!route || !mapRef.current) return;
    mapRef.current.flyTo({
      center: [route.origin.longitude, route.origin.latitude],
      zoom: 13.7,
      pitch: 54,
      duration: 850,
    });
  };

  return (
    <div className="animate-panel-enter relative h-full w-full overflow-hidden bg-[#09090B]">
      {/* MapLibre GL JS 60fps Canvas */}
      <div ref={mapContainerRef} className="h-full w-full" />

      {/* Subtle Vignette framing */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_60%,rgba(9,9,11,0.68)_100%)]"
      />

      {/* Top Minimal Instrument Bar */}
      <div className="pointer-events-none absolute left-3 right-3 top-2.5 z-10 flex items-center justify-between gap-2">
        <div className="card vioris-card-compact m-nolift pointer-events-auto flex flex-row items-center gap-2 rounded-[12px] border border-zinc-800 bg-[#111114]/95 px-2.5 py-2">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]" />
          <div className="min-w-0 leading-tight">
            <p className="whitespace-nowrap font-mono text-[11px] font-semibold text-[#F4F4F5]">
              @city_solved
            </p>
            <p className="tnum whitespace-nowrap font-mono text-[10px] text-zinc-400">
              <span className="text-[#10B981]">{fpsDisplay} fps</span> ·{' '}
              {fairMeet.source === 'VIORIS_BACKEND'
                ? 'Vioris OSRM'
                : fairMeet.source === 'OSRM_PUBLIC_LIVE'
                ? 'OSRM thực tế'
                : 'Tuyến phố TP.HCM'}
            </p>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              void triggerLightTap();
              setIsOrbiting((v) => !v);
            }}
            aria-label="Bật hoặc tắt xoay 3D bản đồ"
            className={`btn btn--secondary flex h-11 items-center gap-1.5 rounded-[12px] border px-3 font-mono text-[11px] font-medium ${
              isOrbiting
                ? 'border-[#F59E0B] bg-[#18181C] text-[#F59E0B]'
                : 'border-zinc-800 bg-[#111114] text-zinc-300'
            }`}
          >
            <Compass className={`h-3.5 w-3.5 ${isOrbiting ? 'animate-spin' : ''}`} />
            <span>Orbit</span>
          </button>

          <button
            type="button"
            onClick={handleFocusAll}
            aria-label="Căn giữa 4 người bạn"
            className="btn btn--secondary flex h-11 w-11 items-center justify-center rounded-[12px] border-zinc-800 bg-[#111114] p-0 text-zinc-300"
          >
            <Navigation className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              void triggerLightTap();
              void loadRoutes();
            }}
            aria-label="Tính lại tuyến đường OSRM"
            className="btn btn--secondary flex h-11 w-11 items-center justify-center rounded-[12px] border-zinc-800 bg-[#111114] p-0 text-zinc-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingRoutes ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Bottom Fair-Meet Bento Drawer — taste-skill .card */}
      <div className="pointer-events-auto absolute bottom-2.5 left-3 right-3 z-10">
        <div className="card vioris-card-compact m-nolift overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]">
          {/* Venue Summary Header */}
          <div className="flex items-center justify-between gap-2.5 p-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-zinc-800 bg-[#18181C] text-[#F59E0B]">
                <Coffee className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate font-mono text-[10px] text-zinc-400">
                  Điểm hẹn công bằng · 4 luồng #F59E0B
                </p>
                <h3 className="truncate font-display text-[14px] font-semibold tracking-[-0.02em] text-[#F4F4F5]">
                  {fairMeet.bestCafe.name}
                </h3>
                <p className="truncate font-sans text-[11px] text-zinc-400">
                  {fairMeet.bestCafe.district} · {fairMeet.bestCafe.address}
                </p>
              </div>
            </div>

            <div className="shrink-0 text-right font-mono">
              <p className="text-[10px] text-zinc-400">Fairness</p>
              <p className="tnum text-[15px] font-bold text-[#10B981]">
                {fairMeet.bestCafe.fairnessMetrics.fairnessScore}%
              </p>
            </div>
          </div>

          {/* 4-Column Hairline Strip for the 4 Friends */}
          <div className="v-grid-4 divide-x divide-zinc-800 border-t border-zinc-800 bg-[#0D0D10]">
            {fairMeet.routes.map((route, idx) => {
              const friend =
                DEFAULT_FRIENDS.find((f) => f.id === route.participantId) ??
                DEFAULT_FRIENDS[idx];
              const isSelected = selectedFriendId === route.participantId;
              return (
                <button
                  key={route.participantId}
                  type="button"
                  onClick={() => handleFocusFriend(route.participantId)}
                  className={`px-2.5 py-2 text-left transition ${
                    isSelected
                      ? 'bg-[#F59E0B]/15'
                      : 'hover:bg-[#18181C]'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span
                      className={`font-semibold ${
                        isSelected ? 'text-[#F59E0B]' : 'text-zinc-300'
                      }`}
                    >
                      {friend?.avatarCode ?? `U${idx + 1}`}
                    </span>
                    <span className="tnum font-semibold text-[#10B981]">
                      {route.durationMin}p
                    </span>
                  </div>
                  <p className="mt-0.5 truncate font-sans text-[11px] font-medium text-[#F4F4F5]">
                    {friend?.shortName ?? route.participantName}
                  </p>
                  <p className="tnum font-mono text-[10px] text-zinc-500">
                    {route.distanceKm} km
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
