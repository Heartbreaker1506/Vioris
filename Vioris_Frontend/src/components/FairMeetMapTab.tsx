import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import maplibregl from 'maplibre-gl';
import {
  AlertTriangle,
  CheckCircle2,
  Coffee,
  Compass,
  Crosshair,
  Download,
  ExternalLink,
  Film,
  Handshake,
  Lock,
  Map as MapIcon,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import {
  buildTwoPersonMeetupContext,
  haversineMeters,
  normalizeCityKey,
  OUT_OF_REGION_DISTANCE_METERS,
} from '../data/c2cListings';
import {
  PRESET_FAIR_MEET_CALCULATION,
  PUBLIC_DISTRICT_PRESETS,
} from '../data/fairMeetPresets';
import { calculateTwoPersonFairMeet } from '../services/viorisApi';
import type {
  C2CListing,
  CreateTradePayload,
  DistrictOption,
  FairMeetCalculation,
  MeetupBookingRecord,
  RegionCode,
  SafeExchangeHub,
} from '../types/vioris';
import { REGIONS, formatRegionPrice } from '../utils/currency';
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
  bookings: MeetupBookingRecord[];
  activeListingId?: string | null;
  onCreateTradeListing: (payload: CreateTradePayload) => Promise<boolean>;
  onRequestFairMeetEscrow: (params: {
    listing: C2CListing;
    seller: {
      id: string;
      name: string;
      publicDistrict: string;
      avatarCode: string;
      latitude: number;
      longitude: number;
      city?: string;
      countryCode?: RegionCode;
    };
    buyer: {
      id: string;
      name: string;
      publicDistrict: string;
      avatarCode: string;
      latitude: number;
      longitude: number;
      city?: string;
    };
    hub: SafeExchangeHub;
  }) => Promise<{ ok: boolean; fairMeet?: FairMeetCalculation; error?: string }>;
  onConfirmBooking: (bookingId: string) => Promise<{ ok: boolean; error?: string }>;
  onReportNoShowBooking: (bookingId: string) => Promise<{ ok: boolean; error?: string }>;
  onGoToWallet?: () => void;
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

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createHubMarkerElement(cafeName: string, fairnessScore: number): HTMLElement {
  const root = document.createElement('div');
  root.className = 'cursor-pointer select-none';
  root.innerHTML = `
    <div class="relative flex flex-col items-center">
      <div class="mb-1 flex items-center gap-1.5 rounded-[8px] border border-[#10B981]/75 bg-[#111114]/95 px-2.5 py-1 shadow-[0_0_20px_rgba(16,185,129,0.4)]">
        <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]"></span>
        <span class="font-sans text-[10px] font-semibold text-[#F4F4F5] whitespace-nowrap">${escapeHtml(cafeName)}</span>
        <span class="tnum shrink-0 font-mono text-[10px] font-bold text-[#10B981]">${fairnessScore}%</span>
      </div>
      <div class="relative flex h-10 w-10 items-center justify-center">
        <span class="animate-pulse-ring absolute inset-0 rounded-full border-2 border-[#F59E0B]"></span>
        <span class="animate-friend-ping absolute inset-1 rounded-full bg-[#10B981]/35"></span>
        <div class="relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#FDE68A] bg-gradient-to-br from-[#F59E0B] to-[#10B981] text-[#09090B] shadow-[0_0_24px_rgba(245,158,11,0.85)]">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" x2="6" y1="2" y2="4"/><line x1="10" x2="10" y1="2" y2="4"/><line x1="14" x2="14" y1="2" y2="4"/></svg>
        </div>
      </div>
      <span class="h-3 w-[1.5px] bg-gradient-to-b from-[#10B981] to-transparent"></span>
    </div>
  `;
  return root;
}

function pickDefaultDistrict(
  region: RegionCode,
  city?: string
): DistrictOption {
  const normCity = (city ?? '').toLowerCase();
  if (normCity) {
    const cityMatch = PUBLIC_DISTRICT_PRESETS.find((d) =>
      d.city.toLowerCase().includes(normCity) || normCity.includes(d.city.toLowerCase())
    );
    if (cityMatch) return cityMatch;
  }
  const regionMatch = PUBLIC_DISTRICT_PRESETS.find((d) => d.countryCode === region);
  return regionMatch ?? PUBLIC_DISTRICT_PRESETS[0];
}

export const FairMeetMapTab: React.FC<FairMeetMapTabProps> = ({
  region,
  hubs,
  listings,
  walletCredits,
  requestedC2cIds,
  bookings,
  onCreateTradeListing,
  onRequestFairMeetEscrow,
  onConfirmBooking,
  onReportNoShowBooking,
  onGoToWallet,
}) => {
  const { t, i18n } = useTranslation();
  const isVi = i18n.language === 'vi';

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const hubMarkerRef = useRef<maplibregl.Marker | null>(null);
  const isOrbitingRef = useRef<boolean>(false);

  const [subView, setSubView] = useState<'map' | 'c2c'>('map');
  const [c2cRegionFilter, setC2cRegionFilter] = useState<'ALL' | RegionCode>('ALL');

  const [selectedListing, setSelectedListing] = useState<C2CListing>(
    () => listings[0]
  );
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>(
    () => pickDefaultDistrict(region).id
  );
  const [oneTimeGps, setOneTimeGps] = useState<{
    lat: number;
    lng: number;
    label: string;
  } | null>(null);
  const [isLocatingOnce, setIsLocatingOnce] = useState(false);

  const [fairMeet, setFairMeet] = useState<FairMeetCalculation>(
    PRESET_FAIR_MEET_CALCULATION
  );
  const [isLoadingRoutes, setIsLoadingRoutes] = useState<boolean>(false);
  const [isBookingId, setIsBookingId] = useState<string | null>(null);
  const [actionBookingId, setActionBookingId] = useState<string | null>(null);

  const [isOrbiting, setIsOrbiting] = useState<boolean>(false);
  const [fpsDisplay, setFpsDisplay] = useState<number>(60);
  const [mapReady, setMapReady] = useState<boolean>(false);

  const [escrowNotice, setEscrowNotice] = useState<string | null>(null);
  const [escrowError, setEscrowError] = useState<string | null>(null);
  const [exportPct, setExportPct] = useState<number | null>(null);
  const [videoResult, setVideoResult] = useState<ExportVideoResult | null>(null);

  // Create Listing Modal state (+ Đăng bán / Đổi đồ)
  const [createModalOpen, setCreateModalOpen] = useState<boolean>(false);
  const [isSubmittingTrade, setIsSubmittingTrade] = useState<boolean>(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSku, setDraftSku] = useState('PM-675-MAC-SEC');
  const [draftType, setDraftType] = useState<'SELL' | 'TRADE' | 'BOTH'>('SELL');
  const [draftCondition, setDraftCondition] = useState<
    'SEALED' | 'OPENED_BOX' | 'TICKET_TRANSFER'
  >('SEALED');
  const [draftPrice, setDraftPrice] = useState('');
  const [draftWants, setDraftWants] = useState('');
  const [draftDistrictId, setDraftDistrictId] = useState<string>(
    () => pickDefaultDistrict(region).id
  );

  useEffect(() => {
    isOrbitingRef.current = isOrbiting;
  }, [isOrbiting]);

  useEffect(() => {
    setOneTimeGps(null);
    setSelectedDistrictId(pickDefaultDistrict(region).id);
    setDraftDistrictId(pickDefaultDistrict(region).id);
  }, [region]);

  // Keep selected listing valid if listings prop grows
  useEffect(() => {
    if (!selectedListing && listings.length > 0) {
      setSelectedListing(listings[0]);
    }
  }, [listings, selectedListing]);

  const selectedDistrict = useMemo(
    () =>
      PUBLIC_DISTRICT_PRESETS.find((d) => d.id === selectedDistrictId) ??
      pickDefaultDistrict(region, selectedListing?.city),
    [selectedDistrictId, region, selectedListing?.city]
  );

  const buyerArea = useMemo(() => {
    if (oneTimeGps) {
      return {
        name: isVi ? 'Bạn' : 'You',
        district: oneTimeGps.label,
        city: undefined as string | undefined,
        latitude: oneTimeGps.lat,
        longitude: oneTimeGps.lng,
      };
    }
    return {
      name: isVi ? 'Bạn' : 'You',
      district: isVi ? selectedDistrict.labelVi : selectedDistrict.labelEn,
      city: selectedDistrict.city,
      latitude: selectedDistrict.latitude,
      longitude: selectedDistrict.longitude,
    };
  }, [oneTimeGps, selectedDistrict, isVi]);

  const recalcTwoPersonMeetup = async (
    listing = selectedListing ?? listings[0],
    area = buyerArea
  ) => {
    if (!listing) return;
    setIsLoadingRoutes(true);
    try {
      const ctx = buildTwoPersonMeetupContext(listing, area, hubs);
      const calc = await calculateTwoPersonFairMeet({
        seller: {
          ...ctx.seller,
          city: listing.city,
          countryCode: listing.countryCode,
        },
        buyer: {
          ...ctx.buyer,
          city: area.city,
        },
        hub: ctx.hub,
      });
      setFairMeet(calc);
    } finally {
      setIsLoadingRoutes(false);
    }
  };

  // Recalculate automatically whenever District, 1-Tap GPS, or selected listing changes
  useEffect(() => {
    if (selectedListing) {
      void recalcTwoPersonMeetup(selectedListing, buyerArea);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedListing?.id, buyerArea.district, buyerArea.latitude, buyerArea.longitude]);

  // Initialize WebGL MapLibre with ONLY the central Public Safe Hub (no private user home pins!)
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    let isDisposed = false;
    let usedFallbackStyle = false;
    let rafId = 0;

    const map = new maplibregl.Map({
      container,
      style: DARK_MATTER_GL_STYLE,
      center: [
        PRESET_FAIR_MEET_CALCULATION.bestCafe.longitude,
        PRESET_FAIR_MEET_CALCULATION.bestCafe.latitude,
      ],
      zoom: 14.8,
      pitch: 44,
      bearing: -12,
      attributionControl: false,
      canvasContextAttributes: {
        preserveDrawingBuffer: true,
        antialias: true,
      },
    } as maplibregl.MapOptions);

    mapRef.current = map;

    map.on('error', () => {
      if (!usedFallbackStyle) {
        usedFallbackStyle = true;
        map.setStyle(FALLBACK_RASTER_OBSIDIAN_STYLE);
      }
    });

    map.on('load', () => {
      if (isDisposed) return;
      setMapReady(true);

      let frameCounter = 0;
      let lastFpsSample = performance.now();

      const loop = (now: number) => {
        if (isDisposed) return;

        frameCounter += 1;
        if (now - lastFpsSample >= 650) {
          const measured = Math.round(
            (frameCounter * 1000) / Math.max(1, now - lastFpsSample)
          );
          setFpsDisplay(Math.min(60, Math.max(30, measured)));
          frameCounter = 0;
          lastFpsSample = now;
        }

        if (isOrbitingRef.current && !map.isMoving()) {
          map.setBearing((map.getBearing() + 0.28) % 360);
        }

        rafId = window.requestAnimationFrame(loop);
      };

      rafId = window.requestAnimationFrame(loop);
    });

    return () => {
      isDisposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      hubMarkerRef.current?.remove();
      hubMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Plot ONLY 1 Central Safe Hub marker (Zero Seller/Buyer private location pins!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    hubMarkerRef.current?.remove();
    const hubEl = createHubMarkerElement(
      fairMeet.bestCafe.name,
      fairMeet.bestCafe.fairnessMetrics.fairnessScore
    );
    const marker = new maplibregl.Marker({ element: hubEl, anchor: 'bottom' })
      .setLngLat([fairMeet.bestCafe.longitude, fairMeet.bestCafe.latitude])
      .addTo(map);
    hubMarkerRef.current = marker;

    if (mapReady) {
      map.flyTo({
        center: [fairMeet.bestCafe.longitude, fairMeet.bestCafe.latitude],
        zoom: 14.9,
        pitch: 44,
        bearing: -12,
        padding: { top: 96, bottom: 295, left: 20, right: 20 },
        duration: 700,
      });
    }
  }, [fairMeet, mapReady]);

  useEffect(() => {
    if (subView === 'map' && mapRef.current) {
      window.setTimeout(() => mapRef.current?.resize(), 60);
    }
  }, [subView]);

  const handleCenterSafeHub = () => {
    void triggerLightTap();
    mapRef.current?.flyTo({
      center: [fairMeet.bestCafe.longitude, fairMeet.bestCafe.latitude],
      zoom: 15.2,
      pitch: 48,
      bearing: -12,
      padding: { top: 96, bottom: 295, left: 20, right: 20 },
      duration: 750,
    });
  };

  // Manual 1-Tap GPS (Strictly invoked once on click, NEVER background watchPosition!)
  const handleOneTapGps = () => {
    void triggerLightTap();
    if (!navigator.geolocation) {
      setEscrowNotice(t('fairmeet.gpsUnsupported'));
      window.setTimeout(() => setEscrowNotice(null), 3000);
      return;
    }

    setIsLocatingOnce(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocatingOnce(false);
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setOneTimeGps({
          lat,
          lng,
          label: t('fairmeet.gpsLockedLabel'),
        });
      },
      () => {
        setIsLocatingOnce(false);
        setEscrowNotice(t('fairmeet.gpsUnsupported'));
        window.setTimeout(() => setEscrowNotice(null), 3000);
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
    );
  };

  const handleSwitchAreaToListingCity = (listing = selectedListing) => {
    if (!listing) return;
    void triggerLightTap();
    const matched = pickDefaultDistrict(listing.countryCode, listing.city);
    setOneTimeGps(null);
    setSelectedDistrictId(matched.id);
    setEscrowError(null);
  };

  const handleRequestC2CFairMeet = async (listing: C2CListing) => {
    if (isBookingId) return;
    setEscrowError(null);

    const distMeters = haversineMeters(
      { latitude: listing.latitude, longitude: listing.longitude },
      buyerArea
    );
    const sellerCityKey = normalizeCityKey(listing.city);
    const buyerCityKey = normalizeCityKey(buyerArea.city);
    const isCrossRegion =
      distMeters > OUT_OF_REGION_DISTANCE_METERS ||
      (Boolean(sellerCityKey && buyerCityKey && sellerCityKey !== buyerCityKey) &&
        distMeters > 50_000);

    if (isCrossRegion) {
      const km = Math.round(distMeters / 1000).toLocaleString();
      setSelectedListing(listing);
      setEscrowError(
        t('fairmeet.outOfRegionRequestBlocked', {
          km,
          city: listing.city,
        })
      );
      window.setTimeout(() => setEscrowError(null), 6500);
      return;
    }

    setIsBookingId(listing.id);
    try {
      const ctx = buildTwoPersonMeetupContext(listing, buyerArea, hubs);
      const res = await onRequestFairMeetEscrow({
        listing,
        seller: {
          ...ctx.seller,
          city: listing.city,
          countryCode: listing.countryCode,
        },
        buyer: {
          ...ctx.buyer,
          city: buyerArea.city,
        },
        hub: ctx.hub,
      });
      if (!res.ok) {
        if (res.error) {
          setEscrowError(res.error);
          window.setTimeout(() => setEscrowError(null), 5000);
        }
        return;
      }

      await triggerCheckoutImpact();
      setSelectedListing(listing);
      setEscrowError(null);
      setEscrowNotice(t('fairmeet.depositToast', { hub: ctx.hub.name }));
      setSubView('map');
      if (res.fairMeet) {
        setFairMeet(res.fairMeet);
      }
      window.setTimeout(() => setEscrowNotice(null), 5000);
    } finally {
      setIsBookingId(null);
    }
  };

  const handleConfirmMeetupClick = async (bookingId: string) => {
    void triggerCheckoutImpact();
    setEscrowError(null);
    setActionBookingId(bookingId);
    try {
      const res = await onConfirmBooking(bookingId);
      if (!res.ok) {
        setEscrowError(res.error || t('fairmeet.escrowActionFailed'));
        window.setTimeout(() => setEscrowError(null), 5500);
        return;
      }
      setEscrowNotice(t('fairmeet.confirmedToast'));
      window.setTimeout(() => setEscrowNotice(null), 4500);
    } finally {
      setActionBookingId(null);
    }
  };

  const handleReportNoShowClick = async (bookingId: string) => {
    void triggerLightTap();
    setEscrowError(null);
    setActionBookingId(bookingId);
    try {
      const res = await onReportNoShowBooking(bookingId);
      if (!res.ok) {
        setEscrowError(res.error || t('fairmeet.escrowActionFailed'));
        window.setTimeout(() => setEscrowError(null), 5500);
        return;
      }
      setEscrowNotice(t('fairmeet.noShowToast'));
      window.setTimeout(() => setEscrowNotice(null), 4500);
    } finally {
      setActionBookingId(null);
    }
  };

  const handleSubmitNewListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim() || isSubmittingTrade) return;

    setIsSubmittingTrade(true);
    try {
      const dist =
        PUBLIC_DISTRICT_PRESETS.find((d) => d.id === draftDistrictId) ??
        pickDefaultDistrict(region);
      const curr = REGIONS[dist.countryCode].currency;
      const defaultNumericPrice =
        curr === 'VND' ? 1250000 : curr === 'GBP' ? 38 : 49;
      const numericPrice = Math.max(1, Number(draftPrice) || defaultNumericPrice);

      const ok = await onCreateTradeListing({
        title: draftTitle.trim(),
        description: `${draftSku.trim() || 'PM-C2C-CUSTOM'} · Public District: ${
          isVi ? dist.labelVi : dist.labelEn
        }`,
        listingType: draftType,
        condition: draftCondition,
        price: numericPrice,
        currency: curr,
        countryCode: dist.countryCode,
        districtLabel: isVi ? dist.labelVi : dist.labelEn,
        city: dist.city,
        skuCode: draftSku.trim() || 'PM-C2C-PASS',
        wantedNote: draftWants.trim() || undefined,
        meetupLat: dist.latitude,
        meetupLng: dist.longitude,
      });

      if (ok) {
        await triggerCheckoutImpact();
        setCreateModalOpen(false);
        setDraftTitle('');
        setDraftPrice('');
        setDraftWants('');
        setEscrowNotice(
          t('fairmeet.createdToast', {
            area: isVi ? dist.labelVi : dist.labelEn,
          })
        );
        window.setTimeout(() => setEscrowNotice(null), 4500);
      }
    } finally {
      setIsSubmittingTrade(false);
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

  const googleMapsUrl =
    fairMeet.bestCafe.googleMapsUrl ||
    `https://www.google.com/maps/dir/?api=1&destination=${fairMeet.bestCafe.latitude},${fairMeet.bestCafe.longitude}`;
  const sellerParty = fairMeet.parties[0];
  const buyerParty = fairMeet.parties[1];
  const activeCurrency = REGIONS[region].currency;
  const activeLockedBooking = bookings.find(
    (b) => b.escrowStatus === 'LOCKED_BOTH'
  );

  return (
    <div className="animate-panel-enter relative flex h-full w-full flex-col overflow-hidden bg-[#09090B]">
      {/* Sub-mode Segmented Switcher */}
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
            <MapIcon className="h-3.5 w-3.5 shrink-0" />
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
            <Handshake className="h-3.5 w-3.5 shrink-0" />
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

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {/* LIVE PRIVACY-SAFE FAIR-MEET MAP VIEW */}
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
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_58%,rgba(9,9,11,0.72)_100%)]"
          />

          {/* Top Map HUD + Privacy Shield + Controls */}
          <div className="pointer-events-none absolute left-3 right-3 top-2.5 z-10 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="pointer-events-auto flex items-center gap-2 rounded-[12px] border border-zinc-800 bg-[#111114]/95 px-2.5 py-1.5 shadow-lg">
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" />
                <div className="min-w-0 leading-tight">
                  <p className="font-mono text-[10.5px] font-semibold text-[#F4F4F5]">
                    {t('fairmeet.twoPersonBadge')} ·{' '}
                    <span className="text-[#F59E0B]">{hubs.length} Hubs</span>
                  </p>
                  <p className="tnum font-mono text-[9.5px] text-zinc-400">
                    <span className="text-[#10B981]">{fpsDisplay} fps</span> ·{' '}
                    {fairMeet.source === 'VIORIS_BACKEND'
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
                  className={`btn btn--secondary flex h-9 w-9 items-center justify-center rounded-[10px] border p-0 ${
                    isOrbiting
                      ? 'border-[#F59E0B] bg-[#18181C] text-[#F59E0B]'
                      : 'border-zinc-800 bg-[#111114] text-zinc-300'
                  }`}
                >
                  <Compass className={`h-4 w-4 ${isOrbiting ? 'animate-spin' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={handleCenterSafeHub}
                  aria-label="Center Safe Hub"
                  className="btn btn--secondary flex h-9 w-9 items-center justify-center rounded-[10px] border-zinc-800 bg-[#111114] p-0 text-zinc-300"
                >
                  <Navigation className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void triggerLightTap();
                    void recalcTwoPersonMeetup();
                  }}
                  aria-label="Recalculate 2-person Safe Hub"
                  className="btn btn--secondary flex h-9 w-9 items-center justify-center rounded-[10px] border-zinc-800 bg-[#111114] p-0 text-zinc-300"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isLoadingRoutes ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>
            </div>

            {/* Privacy Shield Pill + Export Reel CTA */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="pointer-events-auto inline-flex items-center gap-1.5 rounded-[9px] border border-[#10B981]/45 bg-[#111114]/95 px-2.5 py-1 font-mono text-[9.5px] font-semibold text-[#10B981] shadow">
                <Lock className="h-3 w-3 shrink-0" />
                <span>{t('fairmeet.privacyShield')}</span>
              </div>

              <button
                type="button"
                onClick={() => void handleExportVideo()}
                disabled={exportPct !== null}
                aria-label={t('fairmeet.exportVideo')}
                className="btn btn--primary pointer-events-auto flex h-8 items-center gap-1 rounded-[9px] border border-[#FBBF24] bg-[#F59E0B] px-2.5 font-mono text-[10px] font-bold text-[#09090B] shadow-lg"
              >
                <Film className="h-3 w-3 shrink-0" />
                <span className="whitespace-nowrap">
                  {exportPct !== null
                    ? t('fairmeet.exporting', { pct: exportPct })
                    : t('fairmeet.exportVideo')}
                </span>
              </button>
            </div>

            {escrowError && (
              <div className="pointer-events-auto flex items-center gap-2 rounded-[10px] border border-rose-500/60 bg-[#111114]/95 px-3 py-2 font-sans text-[11px] font-medium leading-snug text-rose-300 shadow-lg">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{escrowError}</span>
              </div>
            )}

            {escrowNotice && (
              <div className="pointer-events-auto flex items-center gap-2 rounded-[10px] border border-[#10B981]/55 bg-[#111114]/95 px-3 py-2 font-sans text-[11px] font-medium leading-snug text-[#10B981] shadow-lg">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{escrowNotice}</span>
              </div>
            )}

            {fairMeet.outOfRegion && (
              <div className="pointer-events-auto space-y-1.5 rounded-[12px] border border-rose-500/65 bg-[#111114]/95 p-2.5 shadow-xl">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[10.5px] font-bold text-rose-300">
                      {t('fairmeet.outOfRegionTitle', {
                        km: fairMeet.maxPairDistanceKm ?? '—',
                      })}
                    </p>
                    <p className="mt-0.5 font-sans text-[10.5px] leading-snug text-zinc-300">
                      {fairMeet.outOfRegionReason ||
                        t('fairmeet.outOfRegionDesc', {
                          buyerCity: fairMeet.buyerCity || buyerArea.district,
                          sellerCity: fairMeet.sellerCity || selectedListing?.city || '',
                        })}
                    </p>
                  </div>
                </div>
                {selectedListing && (
                  <button
                    type="button"
                    onClick={() => handleSwitchAreaToListingCity(selectedListing)}
                    className="btn flex h-8 w-full items-center justify-center gap-1.5 rounded-[8px] border border-[#FBBF24] bg-[#F59E0B] font-mono text-[10.5px] font-bold text-[#09090B]"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    <span>
                      {t('fairmeet.switchRegionAreaBtn', { city: selectedListing.city })}
                    </span>
                  </button>
                )}
              </div>
            )}

            {activeLockedBooking && (
              <div className="pointer-events-auto flex items-center justify-between gap-2 rounded-[10px] border border-[#F59E0B]/55 bg-[#111114]/95 px-2.5 py-1.5 shadow-lg">
                <button
                  type="button"
                  onClick={() => setSubView('c2c')}
                  className="min-w-0 flex-1 text-left font-mono text-[10px] font-semibold text-[#F59E0B]"
                >
                  {isVi ? 'Đang cọc 50 CR:' : 'Active -50 CR:'}{' '}
                  <span className="text-[#F4F4F5]">{activeLockedBooking.venueName}</span>
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={actionBookingId === activeLockedBooking.id}
                    onClick={() => void handleConfirmMeetupClick(activeLockedBooking.id)}
                    className="rounded-[7px] bg-[#10B981] px-2 py-1 font-mono text-[9.5px] font-bold text-[#09090B]"
                  >
                    {isVi ? 'Đã gặp +50' : 'Confirm +50'}
                  </button>
                  <button
                    type="button"
                    disabled={actionBookingId === activeLockedBooking.id}
                    onClick={() => void handleReportNoShowClick(activeLockedBooking.id)}
                    className="rounded-[7px] border border-red-500/45 bg-red-500/15 px-2 py-1 font-mono text-[9.5px] font-semibold text-red-300"
                  >
                    {isVi ? 'Bùng +25' : 'No-Show +25'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Safe Hub + Strict 2-Person Card + District/1-Tap GPS + Google Maps CTA */}
          <div className="pointer-events-auto absolute bottom-2.5 left-3 right-3 z-10">
            <div className="card vioris-card-compact m-nolift overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]/95 shadow-2xl backdrop-blur">
              {/* Safe Hub Summary Header */}
              <div className="flex items-start justify-between gap-2 p-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-zinc-800 bg-[#18181C] text-[#F59E0B]">
                    <Coffee className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-mono text-[9.5px] font-medium text-[#10B981]">
                      {t('fairmeet.hubCaption')}
                    </p>
                    <h3 className="font-display text-[13.5px] font-bold leading-snug tracking-[-0.02em] text-[#F4F4F5]">
                      {fairMeet.bestCafe.name}
                    </h3>
                    <p className="font-sans text-[10.5px] leading-snug text-zinc-400">
                      {fairMeet.bestCafe.district} · {fairMeet.bestCafe.address}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 text-right font-mono">
                  <p className="text-[9.5px] text-zinc-400">{t('fairmeet.fairness')}</p>
                  <p
                    className={`tnum text-[14.5px] font-bold ${
                      fairMeet.outOfRegion ? 'text-rose-400' : 'text-[#10B981]'
                    }`}
                  >
                    {fairMeet.outOfRegion
                      ? isVi
                        ? 'Khác vùng'
                        : 'Mismatch'
                      : `${fairMeet.bestCafe.fairnessMetrics.fairnessScore}%`}
                  </p>
                </div>
              </div>

              {/* 2-Person Only (Seller vs Buyer) Travel Estimates */}
              <div className="v-grid-2 divide-x divide-zinc-800 border-t border-zinc-800 bg-[#0D0D10]">
                {sellerParty && (
                  <div className="px-3 py-2">
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="font-bold text-[#F59E0B]">
                        {t('fairmeet.sellerLabel')}
                      </span>
                      <span className="tnum font-semibold text-[#10B981]">
                        {sellerParty.durationMin}m · {sellerParty.distanceKm}km
                      </span>
                    </div>
                    <p className="mt-0.5 font-sans text-[11px] font-medium text-[#F4F4F5]">
                      {sellerParty.participantName} · {sellerParty.publicDistrict}
                    </p>
                  </div>
                )}

                {buyerParty && (
                  <div className="px-3 py-2">
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="font-bold text-[#10B981]">
                        {t('fairmeet.buyerLabel')}
                      </span>
                      <span className="tnum font-semibold text-[#10B981]">
                        {buyerParty.durationMin}m · {buyerParty.distanceKm}km
                      </span>
                    </div>
                    <p className="mt-0.5 font-sans text-[11px] font-medium text-[#F4F4F5]">
                      {buyerParty.publicDistrict}
                    </p>
                  </div>
                )}
              </div>

              {/* Manual District Picker (Default) + 1-Tap Manual GPS + Google Maps Button */}
              <div className="space-y-2 border-t border-zinc-800 bg-[#09090B] p-2.5">
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label={t('fairmeet.districtPickerLabel')}
                    value={selectedDistrictId}
                    onChange={(e) => {
                      setOneTimeGps(null);
                      setSelectedDistrictId(e.target.value);
                    }}
                    className="h-9 min-w-0 flex-1 rounded-[9px] border border-zinc-800 bg-[#111114] px-2.5 font-sans text-[11.5px] font-medium text-[#F4F4F5] focus:border-[#F59E0B] focus:outline-none"
                  >
                    {PUBLIC_DISTRICT_PRESETS.map((dist) => (
                      <option key={dist.id} value={dist.id}>
                        {dist.city}: {isVi ? dist.labelVi : dist.labelEn}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={isLocatingOnce}
                    onClick={handleOneTapGps}
                    className={`btn flex h-9 shrink-0 items-center gap-1 rounded-[9px] border px-2.5 font-mono text-[10.5px] font-semibold ${
                      oneTimeGps
                        ? 'border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]'
                        : 'border-zinc-700 bg-[#18181C] text-zinc-200 hover:border-[#F59E0B]'
                    }`}
                  >
                    <Crosshair className={`h-3.5 w-3.5 ${isLocatingOnce ? 'animate-spin' : ''}`} />
                    <span>{t('fairmeet.oneTapGpsBtn')}</span>
                  </button>
                </div>

                {/* Big Google Maps Directions CTA */}
                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-[#34D399] bg-[#10B981] font-display text-[12.5px] font-bold text-[#09090B] shadow-md"
                >
                  <Navigation className="h-4 w-4 shrink-0" />
                  <span>{t('fairmeet.googleMapsBtn')}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* C2C PASS & TRADE VIEW (Active Bookings + Post Pass/Trade + 20 Verified Listings) */}
        {subView === 'c2c' && (
          <div className="no-scrollbar relative z-20 h-full space-y-3 overflow-y-auto bg-[#09090B] px-3.5 pb-4 pt-3">
            {/* Escrow Error & Notice inside C2C View */}
            {escrowError && (
              <div className="space-y-2 rounded-[12px] border border-rose-500/60 bg-rose-500/10 px-3 py-2.5 font-sans text-[11.5px] font-medium text-rose-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{escrowError}</span>
                </div>
                {selectedListing && (
                  <button
                    type="button"
                    onClick={() => handleSwitchAreaToListingCity(selectedListing)}
                    className="btn flex h-8 w-full items-center justify-center gap-1.5 rounded-[8px] border border-[#FBBF24] bg-[#F59E0B] font-mono text-[10.5px] font-bold text-[#09090B]"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    <span>
                      {t('fairmeet.switchRegionAreaBtn', { city: selectedListing.city })}
                    </span>
                  </button>
                )}
              </div>
            )}

            {escrowNotice && (
              <div className="flex items-center gap-2 rounded-[12px] border border-[#10B981]/55 bg-[#10B981]/10 px-3 py-2 font-sans text-[11.5px] font-medium text-[#10B981]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{escrowNotice}</span>
              </div>
            )}

            {/* Header Card + "+ Post Pass / Trade" CTA */}
            <div className="rounded-[18px] border border-zinc-800 bg-[#111114] p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-display text-[15px] font-bold tracking-[-0.02em] text-[#F4F4F5]">
                    {t('fairmeet.c2cHeader')}
                  </h2>
                  <p className="mt-0.5 font-sans text-[11.5px] leading-snug text-zinc-400">
                    {t('fairmeet.c2cSub')}
                  </p>
                </div>
                <div className="shrink-0 rounded-[12px] border border-[#F59E0B]/40 bg-[#09090B] px-2.5 py-1.5 text-right">
                  <span className="flex items-center justify-end gap-1 font-mono text-[9.5px] text-zinc-400">
                    <Wallet className="h-3 w-3 text-[#F59E0B]" />
                    <span>{t('fairmeet.walletLabel')}</span>
                  </span>
                  <span className="tnum mt-0.5 block font-mono text-[14px] font-bold text-[#10B981]">
                    {walletCredits} CR
                  </span>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-2.5">
                <span className="rounded-[6px] border border-zinc-700 bg-[#09090B] px-2 py-1 font-mono text-[9.5px] font-semibold text-[#F59E0B]">
                  {t('fairmeet.hubBadgeCount', { count: hubs.length })}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    void triggerLightTap();
                    setCreateModalOpen(true);
                  }}
                  className="btn flex min-h-[36px] items-center gap-1.5 rounded-[10px] border border-[#FBBF24] bg-[#F59E0B] px-3 font-display text-[12px] font-bold text-[#09090B]"
                >
                  <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                  <span>{t('fairmeet.addListingBtn')}</span>
                </button>
              </div>
            </div>

            {/* Active Meetup Escrow Bookings (Confirm +30 CR or Report No-Show +15 CR) */}
            {bookings.length > 0 && (
              <section className="space-y-2">
                <h3 className="font-mono text-[11px] font-bold uppercase tracking-wide text-[#F59E0B]">
                  {t('fairmeet.bookingsTitle', { count: bookings.length })}
                </h3>

                {bookings.map((bk) => {
                  const isLocked = bk.escrowStatus === 'LOCKED_BOTH';
                  const isCompleted = bk.escrowStatus === 'COMPLETED_RELEASED';

                  return (
                    <article
                      key={bk.id}
                      className="card vioris-card-compact m-nolift overflow-hidden rounded-[18px] border border-[#10B981]/40 bg-[#111114] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="rounded-[6px] border border-zinc-700 bg-[#09090B] px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[#F59E0B]">
                          {bk.skuCode}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-bold ${
                            isLocked
                              ? 'border border-[#F59E0B]/45 bg-[#F59E0B]/15 text-[#F59E0B]'
                              : isCompleted
                                ? 'border border-[#10B981]/45 bg-[#10B981]/15 text-[#10B981]'
                                : 'border border-red-500/45 bg-red-500/15 text-red-300'
                          }`}
                        >
                          {isLocked
                            ? t('fairmeet.bookingLocked')
                            : isCompleted
                              ? t('fairmeet.bookingCompleted')
                              : t('fairmeet.bookingDisputed')}
                        </span>
                      </div>

                      <h4 className="mt-1.5 font-display text-[13.5px] font-bold leading-snug text-[#F4F4F5]">
                        {bk.listingTitle}
                      </h4>
                      <p className="mt-0.5 font-sans text-[11px] text-zinc-400">
                        <span className="font-semibold text-zinc-200">{bk.venueName}</span> ·{' '}
                        {bk.venueDistrict} · Fairness {bk.fairnessScore}%
                      </p>

                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <a
                          href={bk.googleMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn flex min-h-[36px] items-center gap-1 rounded-[9px] border border-zinc-700 bg-[#18181C] px-2.5 font-mono text-[10.5px] font-semibold text-[#10B981]"
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          <span>Google Maps</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>

                        {isLocked && (
                          <>
                            <button
                              type="button"
                              disabled={actionBookingId === bk.id}
                              onClick={() => void handleConfirmMeetupClick(bk.id)}
                              className="btn flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-[9px] border border-[#34D399] bg-[#10B981] px-2.5 font-display text-[11px] font-bold text-[#09090B]"
                            >
                              <UserCheck className="h-3.5 w-3.5 shrink-0" />
                              <span>{t('fairmeet.confirmMeetupBtn')}</span>
                            </button>

                            <button
                              type="button"
                              disabled={actionBookingId === bk.id}
                              onClick={() => void handleReportNoShowClick(bk.id)}
                              className="btn flex min-h-[36px] items-center justify-center gap-1 rounded-[9px] border border-red-500/45 bg-red-500/15 px-2.5 font-display text-[11px] font-semibold text-red-300"
                            >
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              <span>{t('fairmeet.reportNoShowBtn')}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </section>
            )}

            {/* Region Filter Pills for C2C: All | VN | US | UK */}
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {(['ALL', 'VN', 'US', 'UK'] as const).map((rc) => {
                const active = c2cRegionFilter === rc;
                const count =
                  rc === 'ALL'
                    ? listings.length
                    : listings.filter((l) => l.countryCode === rc).length;
                const label =
                  rc === 'ALL' ? t('fairmeet.filterAll', { count }) : `${rc} (${count})`;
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
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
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
                              <span className="font-mono text-[9.5px] font-semibold text-zinc-400">
                                {listing.skuCode}
                              </span>
                            </div>
                            <span className="tnum shrink-0 font-mono text-[13px] font-bold text-[#F4F4F5]">
                              {formatRegionPrice(listing.priceVnd, region)}
                            </span>
                          </div>

                          <h3 className="mt-1.5 font-display text-[13.5px] font-semibold leading-snug text-[#F4F4F5]">
                            {title}
                          </h3>

                          {wants && (
                            <p className="mt-1 font-sans text-[11px] leading-snug text-[#F59E0B]">
                              {t('fairmeet.wantsLabel')} {wants}
                            </p>
                          )}
                        </div>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 font-mono text-[10px] text-zinc-400">
                          <span className="flex items-center gap-1.5">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#F59E0B]/50 bg-[#09090B] text-[9px] font-bold text-[#F59E0B]">
                              {listing.sellerAvatar}
                            </span>
                            <span>{listing.sellerName}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1 text-zinc-400">
                            <MapPin className="h-3 w-3 text-[#F59E0B]" />
                            <span>
                              {listing.district}, {listing.city}
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-zinc-800 bg-[#0D0D10] p-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          void triggerLightTap();
                          setSelectedListing(listing);
                          setSubView('map');
                        }}
                        className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-[8px] border border-zinc-700 bg-[#18181C] px-3 font-mono text-[10.5px] font-semibold text-[#10B981] hover:border-[#10B981]"
                      >
                        <Compass className="h-3.5 w-3.5 shrink-0" />
                        <span>{t('fairmeet.previewRouteBtn')}</span>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isRequested || walletCredits < 50 || isBookingId === listing.id}
                          onClick={() => void handleRequestC2CFairMeet(listing)}
                          className={`btn flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-[10px] border px-3 font-display text-[12.5px] font-bold transition ${
                            isRequested
                              ? 'border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]'
                              : walletCredits < 50
                                ? 'border-zinc-800 bg-zinc-900 text-zinc-500'
                                : 'border-[#FBBF24] bg-[#F59E0B] text-[#09090B]'
                          }`}
                        >
                          {isRequested ? (
                            <ShieldCheck className="h-4 w-4 shrink-0" />
                          ) : (
                            <Handshake className="h-4 w-4 shrink-0" />
                          )}
                          <span>
                            {isRequested
                              ? t('fairmeet.requestedBtn')
                              : walletCredits < 50
                                ? t('fairmeet.insufficientCredits')
                                : t('fairmeet.requestBtn')}
                          </span>
                        </button>

                        {!isRequested && walletCredits < 50 && onGoToWallet && (
                          <button
                            type="button"
                            onClick={() => {
                              void triggerLightTap();
                              onGoToWallet();
                            }}
                            className="btn flex min-h-[42px] shrink-0 items-center gap-1 rounded-[10px] border border-[#FBBF24] bg-[#F59E0B] px-3 font-mono text-[11px] font-bold text-[#09090B]"
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            <span>+ CR</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
          </div>
        )}

        {/* + POST PASS / TRADE MODAL (POST /api/v1/trades) */}
        {createModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('fairmeet.addModalTitle')}
            className="absolute inset-0 z-40 flex items-end justify-center bg-black/80 p-3 backdrop-blur-sm"
          >
            <form
              onSubmit={(e) => void handleSubmitNewListing(e)}
              className="card vioris-card-compact max-h-full w-full overflow-y-auto rounded-[20px] border border-zinc-800 bg-[#111114]"
            >
              <div className="flex items-start justify-between gap-2 border-b border-zinc-800 p-3.5">
                <div className="min-w-0">
                  <h3 className="font-display text-[15px] font-bold text-[#F4F4F5]">
                    {t('fairmeet.addModalTitle')}
                  </h3>
                  <p className="mt-0.5 font-sans text-[11px] leading-snug text-zinc-400">
                    {t('fairmeet.addModalSub')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  aria-label={t('fairmeet.close')}
                  className="btn btn--secondary flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border-zinc-800 bg-[#18181C] p-0 text-zinc-400"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2.5 p-3.5 font-sans text-[12px]">
                <div>
                  <label className="mb-1 block font-mono text-[10px] font-semibold uppercase text-zinc-400">
                    {t('fairmeet.fieldTitle')}
                  </label>
                  <input
                    required
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder={t('fairmeet.fieldTitlePlaceholder')}
                    className="h-10 w-full rounded-[10px] border border-zinc-800 bg-[#09090B] px-3 text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#F59E0B] focus:outline-none"
                  />
                </div>

                <div className="v-grid-2 gap-2">
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-semibold uppercase text-zinc-400">
                      SKU Code
                    </label>
                    <input
                      type="text"
                      value={draftSku}
                      onChange={(e) => setDraftSku(e.target.value)}
                      className="h-10 w-full rounded-[10px] border border-zinc-800 bg-[#09090B] px-3 font-mono text-[11.5px] text-[#F59E0B] focus:border-[#F59E0B] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-semibold uppercase text-zinc-400">
                      {t('fairmeet.fieldPrice', { currency: activeCurrency })}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={draftPrice}
                      onChange={(e) => setDraftPrice(e.target.value)}
                      placeholder={activeCurrency === 'VND' ? '1250000' : '49'}
                      className="h-10 w-full rounded-[10px] border border-zinc-800 bg-[#09090B] px-3 font-mono text-[12px] text-[#F4F4F5] focus:border-[#F59E0B] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="v-grid-2 gap-2">
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-semibold uppercase text-zinc-400">
                      {t('fairmeet.fieldType')}
                    </label>
                    <select
                      value={draftType}
                      onChange={(e) =>
                        setDraftType(e.target.value as 'SELL' | 'TRADE' | 'BOTH')
                      }
                      className="h-10 w-full rounded-[10px] border border-zinc-800 bg-[#09090B] px-2.5 text-[#F4F4F5] focus:border-[#F59E0B] focus:outline-none"
                    >
                      <option value="SELL">PASS / SELL</option>
                      <option value="TRADE">TRADE</option>
                      <option value="BOTH">SELL OR TRADE</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-mono text-[10px] font-semibold uppercase text-zinc-400">
                      {t('fairmeet.fieldCondition')}
                    </label>
                    <select
                      value={draftCondition}
                      onChange={(e) =>
                        setDraftCondition(
                          e.target.value as 'SEALED' | 'OPENED_BOX' | 'TICKET_TRANSFER'
                        )
                      }
                      className="h-10 w-full rounded-[10px] border border-zinc-800 bg-[#09090B] px-2.5 text-[#F4F4F5] focus:border-[#F59E0B] focus:outline-none"
                    >
                      <option value="SEALED">SEALED (New Box)</option>
                      <option value="OPENED_BOX">OPENED BOX</option>
                      <option value="TICKET_TRANSFER">TICKET TRANSFER</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-semibold uppercase text-zinc-400">
                    {t('fairmeet.fieldArea')}
                  </label>
                  <select
                    value={draftDistrictId}
                    onChange={(e) => setDraftDistrictId(e.target.value)}
                    className="h-10 w-full rounded-[10px] border border-zinc-800 bg-[#09090B] px-2.5 text-[#F4F4F5] focus:border-[#F59E0B] focus:outline-none"
                  >
                    {PUBLIC_DISTRICT_PRESETS.map((dist) => (
                      <option key={dist.id} value={dist.id}>
                        {dist.city}: {isVi ? dist.labelVi : dist.labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] font-semibold uppercase text-zinc-400">
                    {t('fairmeet.fieldWants')}
                  </label>
                  <input
                    type="text"
                    value={draftWants}
                    onChange={(e) => setDraftWants(e.target.value)}
                    placeholder="Crybaby Sunset Concert / Cash"
                    className="h-10 w-full rounded-[10px] border border-zinc-800 bg-[#09090B] px-3 text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#F59E0B] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex gap-2 border-t border-zinc-800 bg-[#0D0D10] p-3">
                <button
                  type="submit"
                  disabled={isSubmittingTrade || !draftTitle.trim()}
                  className="btn flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-[#FBBF24] bg-[#F59E0B] font-display text-[13px] font-bold text-[#09090B]"
                >
                  <Plus className="h-4 w-4" />
                  <span>
                    {isSubmittingTrade
                      ? t('fairmeet.submittingListingBtn')
                      : t('fairmeet.submitListingBtn')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="btn btn--secondary h-11 rounded-[10px] border-zinc-800 bg-[#18181C] px-4 font-sans text-[12.5px] text-zinc-200"
                >
                  {t('fairmeet.close')}
                </button>
              </div>
            </form>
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
                  <h3 className="font-display text-[15px] font-bold leading-snug text-[#F4F4F5]">
                    {t('fairmeet.videoModalTitle')}
                  </h3>
                  <p className="font-sans text-[11.5px] text-zinc-400">
                    {t('fairmeet.videoModalSub')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setVideoResult(null)}
                  aria-label={t('fairmeet.close')}
                  className="btn btn--secondary flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border-zinc-800 bg-[#18181C] p-0 text-zinc-400"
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
                  className="btn btn--primary flex h-11 flex-1 items-center justify-center gap-2 rounded-[10px] border border-[#FBBF24] bg-[#F59E0B] font-display text-[12.5px] font-bold text-[#09090B]"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    {t('fairmeet.downloadVideo')} (.{videoResult.extension.toUpperCase()})
                  </span>
                </a>
                <button
                  type="button"
                  onClick={() => setVideoResult(null)}
                  className="btn btn--secondary h-11 rounded-[10px] border-zinc-800 bg-[#18181C] px-4 font-sans text-[12.5px] text-zinc-200"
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
