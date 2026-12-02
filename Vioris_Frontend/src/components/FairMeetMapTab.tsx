import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import maplibregl from 'maplibre-gl';
import {
  CheckCircle2,
  Coffee,
  Compass,
  Download,
  Film,
  Handshake,
  Map as MapIcon,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { buildRegionalMeetupContext } from '../data/c2cListings';
import {
  DEFAULT_FRIENDS,
  PRESET_FAIR_MEET_CALCULATION,
} from '../data/fairMeetPresets';
import { resolveFairMeetRoutes } from '../services/viorisApi';
import type {
  C2CListing,
  FairMeetCalculation,
  FriendParticipant,
  GeoJsonLineString,
  RegionCode,
  SafeExchangeHub,
} from '../types/vioris';
import { formatRegionPrice } from '../utils/currency';
import { triggerCheckoutImpact, triggerLightTap } from '../utils/haptics';
import {
  exportFairMeetVerticalVideo,
  type ExportVideoResult,
} from '../utils/videoExport';

interface FairMeetMapTabProps {
  region: RegionCode;
  hubs: SafeExchangeHub[];
  listings: C2CListing[];
  walletCredits: number;
  requestedC2cIds: string[];
  onRequestFairMeetEscrow: (
    listing: C2CListing,
    hub: SafeExchangeHub,
    participants: FriendParticipant[]
  ) => Promise<{ ok: boolean; fairMeet?: FairMeetCalculation }>;
}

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
  root.className = 'cursor-pointer select-none';
  const pill = `
    <div class="${labelBelow ? 'mt-1' : 'mb-1'} flex items-center gap-1 rounded-[7px] border border-zinc-700 bg-[#111114]/95 px-1.5 py-0.5 shadow-sm">
      <span class="font-sans text-[10px] font-medium text-[#F4F4F5]">${escapeHtml(shortName)}</span>
      <span class="tnum font-mono text-[10px] font-semibold text-[#F59E0B]">${durationMin}m</span>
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

export const FairMeetMapTab: React.FC<FairMeetMapTabProps> = ({
  region,
  hubs,
  listings,
  walletCredits,
  requestedC2cIds,
  onRequestFairMeetEscrow,
}) => {
  const { t, i18n } = useTranslation();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const animFrameRef = useRef<number | null>(null);
  const measuredRoutesRef = useRef<MeasuredPolyline[]>([]);
  const isOrbitingRef = useRef<boolean>(false);

  const [subView, setSubView] = useState<'map' | 'c2c'>('map');
  const [c2cRegionFilter, setC2cRegionFilter] = useState<'ALL' | RegionCode>('ALL');
  const [activeFriends, setActiveFriends] = useState<FriendParticipant[]>(DEFAULT_FRIENDS);
  const [fairMeet, setFairMeet] = useState<FairMeetCalculation>(
    PRESET_FAIR_MEET_CALCULATION
  );
  const [isLoadingRoutes, setIsLoadingRoutes] = useState<boolean>(false);
  const [isBookingId, setIsBookingId] = useState<string | null>(null);
  const [isOrbiting, setIsOrbiting] = useState<boolean>(false);
  const [selectedFriendId, setSelectedFriendId] = useState<string | null>(null);
  const [fpsDisplay, setFpsDisplay] = useState<number>(60);
  const [mapReady, setMapReady] = useState<boolean>(false);

  const [escrowNotice, setEscrowNotice] = useState<string | null>(null);
  const [exportPct, setExportPct] = useState<number | null>(null);
  const [videoResult, setVideoResult] = useState<ExportVideoResult | null>(null);

  useEffect(() => {
    isOrbitingRef.current = isOrbiting;
  }, [isOrbiting]);

  const loadRoutes = async (
    hubOverride?: SafeExchangeHub,
    friendsOverride?: FriendParticipant[]
  ) => {
    setIsLoadingRoutes(true);
    const participants = friendsOverride ?? activeFriends;
    const result = await resolveFairMeetRoutes(participants, hubOverride);
    setFairMeet(result);
    setIsLoadingRoutes(false);
  };

  useEffect(() => {
    void loadRoutes();
  }, []);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    let disposed = false;
    let cleanupMap: maplibregl.Map | null = null;
    let fallbackApplied = false;

    const initTimer = window.setTimeout(() => {
      if (disposed) return;

      const map = new maplibregl.Map({
        container,
        style: DARK_MATTER_GL_STYLE,
        center: [106.6948, 10.7838],
        zoom: 12.15,
        pitch: 32,
        bearing: -10,
        antialias: true,
        // preserveDrawingBuffer enabled per map-video-export-engine for 9:16 canvas recording
        preserveDrawingBuffer: true,
        attributionControl: { compact: true },
      });

      cleanupMap = map;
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

      if (!disposed) {
        animFrameRef.current = window.requestAnimationFrame(animate);
      }
    };

    animFrameRef.current = window.requestAnimationFrame(animate);
    }, 0);

    return () => {
      disposed = true;
      window.clearTimeout(initTimer);
      if (animFrameRef.current !== null) {
        window.cancelAnimationFrame(animFrameRef.current);
      }
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      if (cleanupMap) {
        cleanupMap.remove();
      }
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
        activeFriends.find((f) => f.id === route.participantId) ??
        activeFriends[idx];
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
        padding: { top: 108, bottom: 222, left: 46, right: 46 },
        pitch: 32,
        bearing: -10,
        duration: 650,
      });
    }
  }, [fairMeet, mapReady]);

  // Resize map whenever returning from C2C view
  useEffect(() => {
    if (subView === 'map' && mapRef.current) {
      window.setTimeout(() => mapRef.current?.resize(), 60);
    }
  }, [subView]);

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
      padding: { top: 104, bottom: 215, left: 46, right: 46 },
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

  const handleRequestC2CFairMeet = async (listing: C2CListing) => {
    if (isBookingId) return;
    setIsBookingId(listing.id);
    try {
      const { participants, hub } = buildRegionalMeetupContext(listing);
      const res = await onRequestFairMeetEscrow(listing, hub, participants);
      if (!res.ok) return;
      await triggerCheckoutImpact();

      setActiveFriends(participants);
      setEscrowNotice(t('fairmeet.depositToast', { hub: hub.name }));
      setSubView('map');
      if (res.fairMeet) {
        setFairMeet(res.fairMeet);
      } else {
        void loadRoutes(hub, participants);
      }
      window.setTimeout(() => setEscrowNotice(null), 5000);
    } finally {
      setIsBookingId(null);
    }
  };

  const handleExportVideo = async () => {
    const map = mapRef.current;
    if (!map || exportPct !== null) return;
    void triggerLightTap();
    if (videoResult?.url) {
      URL.revokeObjectURL(videoResult.url);
    }
    setVideoResult(null);
    setExportPct(0);
    try {
      const res = await exportFairMeetVerticalVideo(map, fairMeet, (pct) => {
        setExportPct(pct);
      });
      setVideoResult(res);
    } finally {
      setExportPct(null);
    }
  };

  const isVi = i18n.language === 'vi';

  return (
    <div className="animate-panel-enter relative flex h-full w-full flex-col overflow-hidden bg-[#09090B]">
      {/* Sub-mode Segmented Switcher: Fair-Meet Map | C2C Pass & Trade */}
      <div className="shrink-0 border-b border-zinc-800 bg-[#09090B] px-3.5 py-2">
        <div className="v-grid-2 gap-1.5 rounded-[12px] border border-zinc-800 bg-[#111114] p-1">
          <button
            type="button"
            onClick={() => {
              void triggerLightTap();
              setSubView('map');
            }}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-[9px] font-sans text-[12px] font-semibold transition ${
              subView === 'map'
                ? 'bg-[#F59E0B] text-[#09090B]'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            <span>{t('fairmeet.modeMap')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void triggerLightTap();
              setSubView('c2c');
            }}
            className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-[9px] font-sans text-[12px] font-semibold transition ${
              subView === 'c2c'
                ? 'bg-[#F59E0B] text-[#09090B]'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Handshake className="h-3.5 w-3.5" />
            <span>{t('fairmeet.modeC2C')}</span>
            <span
              className={`tnum rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                subView === 'c2c'
                  ? 'bg-[#09090B] text-[#F59E0B]'
                  : 'bg-zinc-800 text-zinc-300'
              }`}
            >
              {listings.length}
            </span>
          </button>
        </div>
      </div>

      {/* Main Content Area (keep MapLibre mounted so 60fps & video export stay instant) */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {/* LIVE MAP VIEW */}
        <div
          className={`absolute inset-0 ${
            subView === 'map'
              ? 'pointer-events-auto opacity-100'
              : 'pointer-events-none opacity-0'
          }`}
        >
          <div ref={mapContainerRef} className="h-full w-full" />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_60%,rgba(9,9,11,0.68)_100%)]"
          />

          {/* Top Map HUD + Export 9:16 Video CTA */}
          <div className="pointer-events-none absolute left-3 right-3 top-2.5 z-10 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="pointer-events-auto flex items-center gap-2 rounded-[12px] border border-zinc-800 bg-[#111114]/95 px-2.5 py-2 shadow-lg">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]" />
                <div className="min-w-0 leading-tight">
                  <p className="whitespace-nowrap font-mono text-[11px] font-semibold text-[#F4F4F5]">
                    {t('fairmeet.cityTag')} ·{' '}
                    <span className="text-[#F59E0B]">{hubs.length} Hubs</span>
                  </p>
                  <p className="tnum whitespace-nowrap font-mono text-[10px] text-zinc-400">
                    <span className="text-[#10B981]">{fpsDisplay} fps</span> ·{' '}
                    {fairMeet.source === 'VIORIS_BACKEND' ||
                    fairMeet.source === 'OSRM_PUBLIC_LIVE'
                      ? t('fairmeet.osrmLive')
                      : t('fairmeet.osrmCached')}
                  </p>
                </div>
              </div>

              <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightTap();
                    setIsOrbiting((v) => !v);
                  }}
                  aria-label={t('fairmeet.orbit')}
                  className={`btn btn--secondary flex h-10 w-10 items-center justify-center rounded-[12px] border p-0 ${
                    isOrbiting
                      ? 'border-[#F59E0B] bg-[#18181C] text-[#F59E0B]'
                      : 'border-zinc-800 bg-[#111114] text-zinc-300'
                  }`}
                >
                  <Compass className={`h-4 w-4 ${isOrbiting ? 'animate-spin' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={handleFocusAll}
                  aria-label="Center routes"
                  className="btn btn--secondary flex h-10 w-10 items-center justify-center rounded-[12px] border-zinc-800 bg-[#111114] p-0 text-zinc-300"
                >
                  <Navigation className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void triggerLightTap();
                    void loadRoutes();
                  }}
                  aria-label="Recalculate OSRM routes"
                  className="btn btn--secondary flex h-10 w-10 items-center justify-center rounded-[12px] border-zinc-800 bg-[#111114] p-0 text-zinc-300"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isLoadingRoutes ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleExportVideo()}
                disabled={exportPct !== null}
                aria-label={t('fairmeet.exportVideo')}
                className="btn btn--primary pointer-events-auto flex h-9 items-center gap-1.5 rounded-[10px] border border-[#FBBF24] bg-[#F59E0B] px-3 font-mono text-[11px] font-bold text-[#09090B] shadow-lg"
              >
                <Film className="h-3.5 w-3.5" />
                <span className="whitespace-nowrap">
                  {exportPct !== null
                    ? t('fairmeet.exporting', { pct: exportPct })
                    : t('fairmeet.exportVideo')}
                </span>
              </button>
            </div>

            {escrowNotice && (
              <div className="pointer-events-auto flex items-center gap-2 rounded-[10px] border border-[#10B981]/55 bg-[#111114]/95 px-3 py-2 font-sans text-[11.5px] font-medium text-[#10B981] shadow-lg">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="truncate">{escrowNotice}</span>
              </div>
            )}
          </div>

          {/* Bottom Safe Hub + 4 Friends Strip */}
          <div className="pointer-events-auto absolute bottom-2.5 left-3 right-3 z-10">
            <div className="card vioris-card-compact m-nolift overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]">
              <div className="flex items-center justify-between gap-2.5 p-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-zinc-800 bg-[#18181C] text-[#F59E0B]">
                    <Coffee className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[10px] text-zinc-400">
                      {t('fairmeet.hubCaption')}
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
                  <p className="text-[10px] text-zinc-400">{t('fairmeet.fairness')}</p>
                  <p className="tnum text-[15px] font-bold text-[#10B981]">
                    {fairMeet.bestCafe.fairnessMetrics.fairnessScore}%
                  </p>
                </div>
              </div>

              <div className="v-grid-4 divide-x divide-zinc-800 border-t border-zinc-800 bg-[#0D0D10]">
                {fairMeet.routes.map((route, idx) => {
                  const friend =
                    activeFriends.find((f) => f.id === route.participantId) ??
                    activeFriends[idx];
                  const isSelected = selectedFriendId === route.participantId;
                  return (
                    <button
                      key={route.participantId}
                      type="button"
                      onClick={() => handleFocusFriend(route.participantId)}
                      className={`px-2.5 py-2 text-left transition ${
                        isSelected ? 'bg-[#F59E0B]/15' : 'hover:bg-[#18181C]'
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
                          {route.durationMin}m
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

        {/* C2C PASS & TRADE VIEW (20 Verified Listings across VN / US / UK) */}
        {subView === 'c2c' && (
          <div className="no-scrollbar relative z-20 h-full space-y-3 overflow-y-auto bg-[#09090B] px-3.5 pb-4 pt-3">
            {/* Escrow Wallet + Hub Count Header Card */}
            <div className="flex items-center justify-between gap-2 rounded-[18px] border border-zinc-800 bg-[#111114] p-3.5">
              <div className="min-w-0 pr-2">
                <h2 className="font-display text-[15px] font-bold tracking-[-0.02em] text-[#F4F4F5]">
                  {t('fairmeet.c2cHeader')}
                </h2>
                <p className="mt-0.5 font-sans text-[11.5px] leading-snug text-zinc-400">
                  {t('fairmeet.c2cSub')}
                </p>
                <span className="mt-1.5 inline-block rounded-[6px] border border-zinc-700 bg-[#09090B] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-[#F59E0B]">
                  {t('fairmeet.hubBadgeCount', { count: hubs.length })}
                </span>
              </div>
              <div className="shrink-0 rounded-[12px] border border-[#F59E0B]/40 bg-[#09090B] px-3 py-2 text-right">
                <span className="flex items-center justify-end gap-1 font-mono text-[10px] text-zinc-400">
                  <Wallet className="h-3 w-3 text-[#F59E0B]" />
                  <span>{t('fairmeet.walletLabel')}</span>
                </span>
                <span className="tnum mt-0.5 block font-mono text-[15px] font-bold text-[#10B981]">
                  {walletCredits} CR
                </span>
              </div>
            </div>

            {/* Region Filter Pills for C2C: All | VN | US | UK */}
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {(['ALL', 'VN', 'US', 'UK'] as const).map((rc) => {
                const active = c2cRegionFilter === rc;
                const count =
                  rc === 'ALL'
                    ? listings.length
                    : listings.filter((l) => l.countryCode === rc).length;
                const label =
                  rc === 'ALL' ? `All (${count})` : `${rc} (${count})`;
                return (
                  <button
                    key={rc}
                    type="button"
                    onClick={() => {
                      void triggerLightTap();
                      setC2cRegionFilter(rc);
                    }}
                    className={`min-h-[34px] shrink-0 rounded-[9px] border px-3 font-mono text-[11px] font-semibold transition ${
                      active
                        ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                        : 'border-zinc-800 bg-[#111114] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* C2C Pass / Trade Listings */}
            {listings
              .filter((l) => c2cRegionFilter === 'ALL' || l.countryCode === c2cRegionFilter)
              .map((listing) => {
                const isRequested = requestedC2cIds.includes(listing.id);
                const title = isVi ? listing.titleVi : listing.titleEn;
                const wants = isVi ? listing.wantsVi : listing.wantsEn;

                return (
                  <article
                    key={listing.id}
                    className="card vioris-card-compact m-nolift overflow-hidden rounded-[18px] border border-zinc-800 bg-[#111114]"
                  >
                    <div className="v-grid-12 gap-3 p-3">
                      <div className="v-span-4 overflow-hidden rounded-[10px] border border-zinc-800 bg-[#09090B]">
                        <img
                          src={listing.imageUrl}
                          alt={title}
                          className="vioris-cover-img aspect-square h-full w-full object-cover"
                        />
                      </div>

                      <div className="v-span-8 flex min-w-0 flex-col justify-between py-0.5">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span
                                className={`shrink-0 rounded-[6px] px-2 py-0.5 font-mono text-[10px] font-bold ${
                                  listing.type === 'PASS'
                                    ? 'border border-[#10B981]/40 bg-[#10B981]/15 text-[#10B981]'
                                    : 'border border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]'
                                }`}
                              >
                                {listing.type === 'PASS'
                                  ? t('fairmeet.typePass')
                                  : t('fairmeet.typeTrade')}
                              </span>
                              <span className="truncate font-mono text-[9.5px] font-semibold text-zinc-400">
                                {listing.skuCode}
                              </span>
                            </div>
                            <span className="tnum shrink-0 font-mono text-[13.5px] font-bold text-[#F4F4F5]">
                              {formatRegionPrice(listing.priceVnd, region)}
                            </span>
                          </div>

                          <h3 className="mt-1.5 line-clamp-2 font-display text-[13.5px] font-semibold leading-snug text-[#F4F4F5]">
                            {title}
                          </h3>

                          {wants && (
                            <p className="mt-1 truncate font-sans text-[11px] text-[#F59E0B]">
                              {t('fairmeet.wantsLabel')} {wants}
                            </p>
                          )}
                        </div>

                        <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-zinc-400">
                          <span className="flex items-center gap-1.5 truncate">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#F59E0B]/50 bg-[#09090B] text-[9px] font-bold text-[#F59E0B]">
                              {listing.sellerAvatar}
                            </span>
                            <span className="truncate">{listing.sellerName}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1 text-zinc-400">
                            <MapPin className="h-3 w-3 text-[#F59E0B]" />
                            <span>{listing.city}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-zinc-800 bg-[#0D0D10] p-2.5">
                      <button
                        type="button"
                        disabled={isRequested || walletCredits < 30 || isBookingId === listing.id}
                        onClick={() => void handleRequestC2CFairMeet(listing)}
                        className={`btn flex h-11 w-full items-center justify-center gap-2 rounded-[10px] border font-display text-[13px] font-bold transition ${
                          isRequested
                            ? 'border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]'
                            : walletCredits < 30
                              ? 'border-zinc-800 bg-zinc-900 text-zinc-500'
                              : 'border-[#FBBF24] bg-[#F59E0B] text-[#09090B]'
                        }`}
                      >
                        {isRequested ? (
                          <ShieldCheck className="h-4 w-4" />
                        ) : (
                          <Handshake className="h-4 w-4" />
                        )}
                        <span>
                          {isRequested
                            ? t('fairmeet.requestedBtn')
                            : walletCredits < 30
                              ? t('fairmeet.insufficientCredits')
                              : t('fairmeet.requestBtn')}
                        </span>
                      </button>
                    </div>
                  </article>
                );
              })}
          </div>
        )}

        {/* 9:16 VERTICAL VIDEO EXPORT PREVIEW & DOWNLOAD MODAL */}
        {videoResult && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('fairmeet.videoModalTitle')}
            className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 p-3.5 backdrop-blur-sm"
          >
            <div className="card vioris-card-compact w-full overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]">
              <div className="flex items-start justify-between gap-2 border-b border-zinc-800 p-3.5">
                <div className="min-w-0">
                  <p className="font-mono text-[10.5px] font-semibold text-[#10B981]">
                    9:16 FAIR-MEET EXPORT
                  </p>
                  <h3 className="truncate font-display text-[15px] font-bold text-[#F4F4F5]">
                    {t('fairmeet.videoModalTitle')}
                  </h3>
                  <p className="truncate font-sans text-[11.5px] text-zinc-400">
                    {t('fairmeet.videoModalSub')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setVideoResult(null)}
                  aria-label={t('fairmeet.close')}
                  className="btn btn--secondary flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border-zinc-800 bg-[#18181C] p-0 text-zinc-400"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex justify-center bg-[#09090B] p-3">
                <video
                  src={videoResult.url}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="h-[340px] w-[191px] rounded-[12px] border border-zinc-800 object-cover shadow-lg"
                />
              </div>

              <div className="flex gap-2 border-t border-zinc-800 bg-[#0D0D10] p-3">
                <a
                  href={videoResult.url}
                  download={`vioris-fair-meet-9x16.${videoResult.extension}`}
                  className="btn btn--primary flex h-11 flex-1 items-center justify-center gap-2 rounded-[10px] border border-[#FBBF24] bg-[#F59E0B] font-display text-[13px] font-bold text-[#09090B]"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    {t('fairmeet.downloadVideo')} (.{videoResult.extension.toUpperCase()})
                  </span>
                </a>
                <button
                  type="button"
                  onClick={() => setVideoResult(null)}
                  className="btn btn--secondary h-11 rounded-[10px] border-zinc-800 bg-[#18181C] px-4 font-sans text-[13px] text-zinc-200"
                >
                  {t('fairmeet.close')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
