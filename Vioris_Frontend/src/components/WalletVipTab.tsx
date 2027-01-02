import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Crown,
  ExternalLink,
  History,
  KeyRound,
  LogOut,
  QrCode,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  UserCircle2,
  Volume2,
  Wallet,
} from 'lucide-react';
import {
  confirmPayOSOrderApi,
  createPayOSTopupOrder,
  getConfiguredApiBase,
  redeemGumroadLicenseApi,
  setConfiguredApiBase,
  triggerTestRestockAlertApi,
  VIORIS_TOPUP_PACKAGES,
} from '../services/viorisApi';
import type {
  DemoPreset,
  EscrowTransactionEntry,
  PayOSOrderResult,
  RegionCode,
  ServerWakeState,
  TopupPackageId,
  WalletProfile,
} from '../types/vioris';
import { triggerCheckoutImpact, triggerLightTap } from '../utils/haptics';

interface WalletVipTabProps {
  region: RegionCode;
  wallet: WalletProfile;
  transactions: EscrowTransactionEntry[];
  activeDemoPreset?: DemoPreset;
  serverWakeState?: ServerWakeState;
  onDemoLogin: (preset: DemoPreset) => Promise<WalletProfile | null>;
  onRefreshWallet: () => Promise<WalletProfile | null>;
  onPayOSConfirmed?: (payload: {
    creditsAdded: number;
    newBalance?: number;
    orderCode: string | number;
    duplicate?: boolean;
    mode?: string;
  }) => void;
  onGumroadRedeemed?: (payload: {
    creditsAdded: number;
    newBalance?: number;
    packageId: TopupPackageId;
    licenseKey: string;
    duplicate?: boolean;
  }) => void;
  onLogout: () => void;
  onActivateVip: () => boolean;
  onTrigger2AmAlarm: () => void;
}

const DEMO_PROFILE_OPTIONS: Array<{ preset: DemoPreset; label: string }> = [
  { preset: 'BUYER_VN', label: 'Minh Quân · VN' },
  { preset: 'SELLER_VN', label: 'Thảo Vy · VN' },
  { preset: 'BUYER_US', label: 'Alex · US' },
  { preset: 'SELLER_UK', label: 'Oliver · UK' },
];

/**
 * Deterministic visual QR SVG seeded from EMVCo PayOS qrCode payload.
 */
const DeterministicVietQrSvg: React.FC<{ payload: string }> = ({ payload }) => {
  const size = 21;
  const cells = useMemo(() => {
    const grid: boolean[][] = Array.from({ length: size }, () =>
      Array<boolean>(size).fill(false)
    );
    const drawFinder = (ox: number, oy: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[oy + r][ox + c] = border || center;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(size - 7, 0);
    drawFinder(0, size - 7);

    let seed = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      seed ^= payload.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const inTopLeft = r < 8 && c < 8;
        const inTopRight = r < 8 && c >= size - 8;
        const inBotLeft = r >= size - 8 && c < 8;
        if (inTopLeft || inTopRight || inBotLeft) continue;
        seed = Math.imul(seed ^ (r * 31 + c), 1103515245) + 12345;
        grid[r][c] = ((seed >>> 16) & 1) === 1;
      }
    }
    return grid;
  }, [payload]);

  return (
    <svg
      width="124"
      height="124"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="PayOS VietQR"
      className="rounded-[10px] border border-zinc-700 bg-white p-1.5"
    >
      {cells.map((row, rIdx) =>
        row.map((filled, cIdx) =>
          filled ? (
            <rect
              key={`${rIdx}-${cIdx}`}
              x={cIdx}
              y={rIdx}
              width="1"
              height="1"
              fill="#09090B"
            />
          ) : null
        )
      )}
    </svg>
  );
};

export const WalletVipTab: React.FC<WalletVipTabProps> = ({
  region,
  wallet,
  transactions,
  activeDemoPreset = 'BUYER_VN',
  serverWakeState = 'offline',
  onDemoLogin,
  onRefreshWallet,
  onPayOSConfirmed,
  onGumroadRedeemed,
  onLogout,
  onActivateVip,
  onTrigger2AmAlarm,
}) => {
  const { t, i18n } = useTranslation();
  const [gateway, setGateway] = useState<'payos' | 'gumroad'>(
    region === 'VN' ? 'payos' : 'gumroad'
  );
  const [selectedPackIdx, setSelectedPackIdx] = useState<number>(1);
  const [isCreatingQr, setIsCreatingQr] = useState<boolean>(false);
  const [isConfirmingPayos, setIsConfirmingPayos] = useState<boolean>(false);
  const [licenseKeyInput, setLicenseKeyInput] = useState<string>('');
  const [isRedeemingGumroad, setIsRedeemingGumroad] = useState<boolean>(false);
  const [isRefreshingWallet, setIsRefreshingWallet] = useState<boolean>(false);
  const [isSwitchingDemo, setIsSwitchingDemo] = useState<boolean>(false);
  const [payosOrder, setPayosOrder] = useState<PayOSOrderResult | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [qaDrawerOpen, setQaDrawerOpen] = useState<boolean>(false);
  const [apiInput, setApiInput] = useState<string>(() => getConfiguredApiBase());

  useEffect(() => {
    setGateway(region === 'VN' ? 'payos' : 'gumroad');
  }, [region]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('payos') === 'success') {
      setStatusToast(
        i18n.language === 'vi'
          ? 'Đã quay về từ cổng thanh toán · Đang đồng bộ số dư từ Webhook...'
          : 'Returned from checkout · Syncing wallet balance from Webhook...'
      );
      void onRefreshWallet();
      window.history.replaceState({}, '', window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pack = VIORIS_TOPUP_PACKAGES[selectedPackIdx] ?? VIORIS_TOPUP_PACKAGES[1];
  const isVi = i18n.language === 'vi';
  const isVip = wallet.tier === 'VIP' || wallet.tier === 'PRO';

  const showToast = (msg: string) => {
    setErrorBanner(null);
    setStatusToast(msg);
    window.setTimeout(() => setStatusToast(null), 5000);
  };

  const showError = (msg: string) => {
    setStatusToast(null);
    setErrorBanner(msg);
    window.setTimeout(() => setErrorBanner(null), 6000);
  };

  const handleRefreshBalance = async () => {
    setIsRefreshingWallet(true);
    void triggerLightTap();
    try {
      const updated = await onRefreshWallet();
      if (updated) {
        showToast(isVi ? `Đã đồng bộ ví: ${updated.credits} CR` : `Wallet synced: ${updated.credits} CR`);
      } else {
        showError(isVi ? 'Chưa kết nối được Backend để đồng bộ số dư' : 'Backend offline: cannot sync balance');
      }
    } finally {
      setIsRefreshingWallet(false);
    }
  };

  const handleSaveServerUrl = async () => {
    void triggerLightTap();
    setConfiguredApiBase(apiInput);
    await handleRefreshBalance();
  };

  const handleGeneratePayOS = async () => {
    setIsCreatingQr(true);
    void triggerLightTap();
    try {
      const res = await createPayOSTopupOrder({
        userId: wallet.source === 'VIORIS_BACKEND' ? wallet.userId : undefined,
        packageId: pack.packageId,
        amountVnd: pack.vnd,
        credits: pack.credits,
        description: `VIORIS ${pack.credits} CR`,
      });
      setPayosOrder(res);
    } finally {
      setIsCreatingQr(false);
    }
  };

  const handleConfirmPayOS = async () => {
    if (!payosOrder || isConfirmingPayos) return;
    setIsConfirmingPayos(true);
    await triggerCheckoutImpact();
    try {
      const confirmRes = await confirmPayOSOrderApi({
        userId: wallet.userId,
        orderCode: payosOrder.payment.orderCode,
        fallbackCredits: payosOrder.creditsToAdd,
      });

      if (!confirmRes.ok) {
        if (payosOrder.mode === 'PAYOS_LIVE' && payosOrder.payment.checkoutUrl) {
          showError(
            `${confirmRes.error || 'Chưa thấy thanh toán'} — hãy mở cổng PayOS để thanh toán hoặc thử lại.`
          );
        } else {
          showError(confirmRes.error || 'Không thể xác nhận thanh toán PayOS lúc này.');
        }
        return;
      }

      const added = confirmRes.creditsAdded ?? payosOrder.creditsToAdd;
      onPayOSConfirmed?.({
        creditsAdded: added,
        newBalance: confirmRes.newBalance,
        orderCode: payosOrder.payment.orderCode,
        duplicate: confirmRes.duplicate,
        mode: confirmRes.mode,
      });

      if (confirmRes.fromBackend && confirmRes.newBalance === undefined) {
        await onRefreshWallet();
      }

      if (confirmRes.duplicate) {
        showToast(
          isVi
            ? `Đơn #${payosOrder.payment.orderCode} đã được cộng Credits trước đó.`
            : `Order #${payosOrder.payment.orderCode} was already credited.`
        );
      } else {
        showToast(
          isVi
            ? `Đã xác nhận PayOS #${payosOrder.payment.orderCode}: +${added} CR vào Ví!`
            : `PayOS #${payosOrder.payment.orderCode} confirmed: +${added} CR credited!`
        );
      }
      setPayosOrder(null);
    } finally {
      setIsConfirmingPayos(false);
    }
  };

  const handleRedeemGumroad = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRedeemingGumroad) return;
    const cleanedKey = licenseKeyInput.trim();
    if (!cleanedKey) {
      showError(t('wallet.redeemMissingKey'));
      return;
    }

    setIsRedeemingGumroad(true);
    await triggerCheckoutImpact();
    try {
      const res = await redeemGumroadLicenseApi({
        userId: wallet.userId,
        licenseKey: cleanedKey,
        packageId: pack.packageId,
        fallbackCredits: pack.credits,
      });

      if (!res.ok) {
        showError(res.error || 'Không thể xác thực Gumroad License Key.');
        return;
      }

      const added = res.creditsAdded ?? pack.credits;
      onGumroadRedeemed?.({
        creditsAdded: added,
        newBalance: res.newBalance,
        packageId: res.packageId ?? pack.packageId,
        licenseKey: cleanedKey,
        duplicate: res.duplicate,
      });

      if (res.fromBackend && res.newBalance === undefined) {
        await onRefreshWallet();
      }

      setLicenseKeyInput('');
      if (res.duplicate) {
        showToast(
          isVi
            ? `License Key đã được nạp trước đó (${pack.name}).`
            : `License key already redeemed (${pack.name}).`
        );
      } else {
        showToast(
          isVi
            ? `Đã kích hoạt Gumroad ${pack.name}: +${added} CR vào Ví!`
            : `Gumroad ${pack.name} redeemed: +${added} CR credited!`
        );
      }
    } finally {
      setIsRedeemingGumroad(false);
    }
  };

  const gumroadPriceLabel =
    region === 'UK' ? `£${pack.gbp.toFixed(2)}` : `$${pack.usd.toFixed(2)}`;

  return (
    <div className="vioris-tab-view animate-panel-enter no-scrollbar h-full space-y-3 overflow-y-auto bg-[#09090B] px-3.5 pb-4 pt-3">
      {/* 1. REAL WALLET BALANCE + VIP PASS CARD */}
      <article className="card vioris-card-compact m-nolift relative overflow-hidden rounded-[20px] border border-[#F59E0B]/45 bg-[#111114]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_88%_14%,rgba(245,158,11,0.2),rgba(16,185,129,0.05)_48%,transparent_75%)]"
        />
        <div className="relative p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                {t('wallet.balanceEyebrow')}
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="tnum font-display text-[32px] font-extrabold leading-none tracking-[-0.03em] text-[#10B981]">
                  {wallet.credits}
                </span>
                <span className="font-mono text-[13px] font-bold text-[#F59E0B]">
                  CR ({t('wallet.creditsUnit')})
                </span>
              </div>
              <p className="mt-1 break-words font-mono text-[10.5px] leading-tight text-zinc-400">
                {wallet.fullName} · {wallet.email}
              </p>
            </div>

            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                  isVip
                    ? 'border-[#F59E0B]/60 bg-[#F59E0B]/15 text-[#F59E0B]'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                }`}
              >
                <Crown className="h-3 w-3" />
                <span>{isVip ? t('wallet.vipBadge') : t('wallet.freeBadge')}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 font-mono text-[9.5px] font-semibold ${
                  wallet.source === 'VIORIS_BACKEND'
                    ? 'border-[#10B981]/45 bg-[#10B981]/15 text-[#10B981]'
                    : 'border-zinc-800 bg-[#09090B] text-zinc-400'
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                <span>
                  {wallet.source === 'VIORIS_BACKEND'
                    ? t('wallet.syncBackend')
                    : serverWakeState === 'waking'
                      ? t('wallet.syncWaking')
                      : t('wallet.syncSnapshot')}
                </span>
              </span>
            </div>
          </div>

          <div className="mt-3 rounded-[12px] border border-zinc-800 bg-[#09090B] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[#F59E0B]">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{t('wallet.vipPerksTitle')}</span>
                </p>
                <p className="mt-1 font-sans text-[11.5px] text-zinc-300">
                  {t('wallet.vipPerks')}
                </p>
              </div>
              {!isVip && (
                <button
                  type="button"
                  disabled={wallet.credits < 100}
                  onClick={() => {
                    void triggerCheckoutImpact();
                    if (onActivateVip()) {
                      showToast(t('wallet.vipActivatedToast'));
                    }
                  }}
                  className="btn shrink-0 rounded-[9px] border border-[#FBBF24] bg-[#F59E0B] px-2.5 py-2 font-mono text-[10px] font-bold text-[#09090B]"
                >
                  {t('wallet.activateVipBtn')}
                </button>
              )}
            </div>
          </div>

          {/* JWT Session Actions + Collapsible Compact QA Demo Switcher */}
          <div className="mt-2.5 space-y-2 rounded-[12px] border border-zinc-800 bg-[#09090B] p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
              <span className="flex items-center gap-1.5 font-semibold text-zinc-300">
                <KeyRound className="h-3.5 w-3.5 text-[#10B981]" />
                <span>{isVi ? 'Phiên JWT đang hoạt động' : 'Active JWT Session'}</span>
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleRefreshBalance()}
                  disabled={isRefreshingWallet}
                  aria-label="Refresh wallet balance"
                  className="flex min-h-[28px] items-center gap-1 rounded-[7px] border border-zinc-700 bg-[#111114] px-2 font-semibold text-zinc-200 hover:border-[#10B981]"
                >
                  <RefreshCw className={`h-3 w-3 ${isRefreshingWallet ? 'animate-spin' : ''}`} />
                  <span>{isVi ? 'Làm mới' : 'Sync'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightTap();
                    onLogout();
                  }}
                  aria-label={t('auth.logoutBtn')}
                  className="flex min-h-[28px] items-center gap-1 rounded-[7px] border border-rose-500/40 bg-rose-500/10 px-2 font-semibold text-rose-300 hover:bg-rose-500/20"
                >
                  <LogOut className="h-3 w-3" />
                  <span>{t('auth.logoutBtn')}</span>
                </button>
              </div>
            </div>

            <div className="border-t border-zinc-800/90 pt-2">
              <button
                type="button"
                onClick={() => {
                  void triggerLightTap();
                  setQaDrawerOpen((v) => !v);
                }}
                className="flex w-full items-center justify-between font-mono text-[10px] font-semibold text-zinc-400 hover:text-zinc-200"
              >
                <span className="flex items-center gap-1.5">
                  <UserCircle2 className="h-3 w-3 text-[#F59E0B]" />
                  <span>{t('auth.demoToggleBtn')}</span>
                </span>
                <span className="flex items-center gap-1">
                  {isSwitchingDemo && <span className="text-[#F59E0B]">{t('wallet.demoSyncing')}</span>}
                  {qaDrawerOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </span>
              </button>

              {qaDrawerOpen && (
                <div className="mt-2 space-y-2">
                  <div className="v-grid-2 gap-1.5">
                    {DEMO_PROFILE_OPTIONS.map((opt) => {
                      const active = opt.preset === activeDemoPreset;
                      return (
                        <button
                          key={opt.preset}
                          type="button"
                          disabled={isSwitchingDemo}
                          onClick={async () => {
                            void triggerLightTap();
                            setIsSwitchingDemo(true);
                            const updated = await onDemoLogin(opt.preset);
                            setIsSwitchingDemo(false);
                            if (updated) {
                              showToast(
                                t('wallet.demoSwitchedToast', {
                                  name: updated.fullName,
                                  credits: updated.credits,
                                })
                              );
                            }
                          }}
                          className={`min-h-[30px] rounded-[8px] border px-2 py-1 font-mono text-[10px] font-semibold transition ${
                            active
                              ? 'border-[#10B981]/60 bg-[#10B981]/15 text-[#10B981]'
                              : 'border-zinc-800 bg-[#111114] text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Server className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                    <input
                      type="url"
                      value={apiInput}
                      onChange={(e) => setApiInput(e.target.value)}
                      placeholder="https://vioris-backend.onrender.com"
                      className="h-8 min-w-0 flex-1 rounded-[7px] border border-zinc-800 bg-[#111114] px-2 font-mono text-[10px] text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#F59E0B] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveServerUrl()}
                      className="h-8 shrink-0 rounded-[7px] bg-[#10B981] px-2.5 font-mono text-[10px] font-bold text-[#09090B]"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </article>

      {errorBanner && (
        <div className="flex items-center gap-2 rounded-[12px] border border-rose-500/55 bg-rose-500/15 px-3 py-2 font-mono text-[11px] font-semibold text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      )}

      {statusToast && (
        <div className="flex items-center gap-2 rounded-[12px] border border-[#10B981]/55 bg-[#10B981]/15 px-3 py-2 font-mono text-[11px] font-semibold text-[#10B981]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusToast}</span>
        </div>
      )}

      {/* 2. TOP UP CREDITS: PAYOS VIETQR (VN) / STRIPE USD-GBP (US-UK) */}
      <article className="card vioris-card-compact m-nolift overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#F59E0B]" />
            <h2 className="font-display text-[14.5px] font-bold text-[#F4F4F5]">
              {t('wallet.topupTitle')}
            </h2>
          </div>
          <span className="shrink-0 font-mono text-[10px] font-semibold text-zinc-300">
            {gateway === 'payos'
              ? 'VN · VND ₫'
              : region === 'UK'
                ? 'UK · GBP £'
                : 'US · USD $'}
          </span>
        </div>

        <div className="space-y-3 p-3.5">
          {/* Gateway Switcher */}
          <div className="v-grid-2 gap-1.5 rounded-[11px] border border-zinc-800 bg-[#09090B] p-1">
            <button
              type="button"
              onClick={() => {
                void triggerLightTap();
                setGateway('payos');
              }}
              className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-[8px] font-mono text-[11px] font-bold transition ${
                gateway === 'payos'
                  ? 'bg-[#10B981] text-[#09090B]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>{t('wallet.gatewayPayos')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void triggerLightTap();
                setGateway('gumroad');
              }}
              className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-[8px] font-mono text-[10.5px] font-bold transition ${
                gateway === 'gumroad'
                  ? 'bg-[#F59E0B] text-[#09090B]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <CreditCard className="h-3.5 w-3.5 shrink-0" />
              <span>{t('wallet.gatewayStripe')}</span>
            </button>
          </div>

          {/* 3 Global Credit Packages (Starter / Hunter +20% / VIP +37%) */}
          <div className="v-grid-3 gap-2">
            {VIORIS_TOPUP_PACKAGES.map((p, idx) => {
              const selected = idx === selectedPackIdx;
              const fiatText =
                gateway === 'payos'
                  ? `${new Intl.NumberFormat('vi-VN').format(p.vnd)}₫`
                  : region === 'UK'
                    ? `£${p.gbp.toFixed(2)}`
                    : `$${p.usd.toFixed(2)}`;
              return (
                <button
                  key={p.packageId}
                  type="button"
                  onClick={() => {
                    void triggerLightTap();
                    setSelectedPackIdx(idx);
                    setPayosOrder(null);
                    if (gateway === 'gumroad') {
                      window.open(p.gumroadUrl, '_blank', 'noopener,noreferrer');
                    }
                  }}
                  className={`relative rounded-[12px] border p-2.5 text-center transition ${
                    selected
                      ? 'border-[#F59E0B] bg-[#F59E0B]/15'
                      : 'border-zinc-800 bg-[#09090B] hover:border-zinc-700'
                  }`}
                >
                  {p.bonusLabel && (
                    <span className="mb-1 inline-block rounded-full border border-[#10B981]/50 bg-[#10B981]/15 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-[#10B981]">
                      {p.name} {p.bonusLabel}
                    </span>
                  )}
                  {!p.bonusLabel && (
                    <span className="mb-1 inline-block rounded-full border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-zinc-400">
                      {p.name}
                    </span>
                  )}
                  <p className="tnum font-display text-[14.5px] font-bold text-[#F4F4F5]">
                    +{p.credits} CR
                  </p>
                  <p className="tnum mt-0.5 font-mono text-[10.5px] font-semibold text-[#10B981]">
                    {fiatText}
                  </p>
                </button>
              );
            })}
          </div>

          {gateway === 'payos' ? (
            payosOrder ? (
              <div className="space-y-2.5 rounded-[14px] border border-[#10B981]/45 bg-[#09090B] p-3">
                <div className="flex items-center gap-3">
                  <DeterministicVietQrSvg payload={payosOrder.payment.qrCode} />
                  <div className="min-w-0 flex-1 space-y-1 font-mono text-[10.5px]">
                    <p className="font-bold text-[#10B981]">
                      VietQR · BIN {payosOrder.payment.bin}
                    </p>
                    <p className="break-words text-zinc-200">
                      {payosOrder.payment.accountName}
                    </p>
                    <p className="text-zinc-400">
                      {isVi ? 'STK:' : 'Acct:'}{' '}
                      <span className="text-[#F4F4F5]">{payosOrder.payment.accountNumber}</span>
                    </p>
                    <p className="tnum text-zinc-400">
                      {isVi ? 'Số tiền:' : 'Amount:'}{' '}
                      <span className="font-bold text-[#F59E0B]">
                        {new Intl.NumberFormat('vi-VN').format(payosOrder.payment.amount)}₫
                      </span>
                    </p>
                    <p className="break-words text-zinc-400">
                      {isVi ? 'ND:' : 'Memo:'}{' '}
                      <span className="text-[#F4F4F5]">{payosOrder.payment.description}</span>
                    </p>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={isConfirmingPayos}
                    onClick={() => void handleConfirmPayOS()}
                    className="btn flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[#10B981] px-3 font-display text-[12px] font-bold text-[#09090B] disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {isConfirmingPayos
                        ? t('wallet.confirmingPayos')
                        : t('wallet.confirmDemoPayos', { cr: payosOrder.creditsToAdd })}
                    </span>
                  </button>
                  {payosOrder.mode === 'PAYOS_LIVE' && payosOrder.payment.checkoutUrl && (
                    <a
                      href={payosOrder.payment.checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn--secondary flex h-10 items-center justify-center gap-1 rounded-[10px] border-zinc-700 bg-[#18181C] px-2.5 font-mono text-[10.5px] text-zinc-200"
                    >
                      <span>PayOS</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={isCreatingQr}
                onClick={() => void handleGeneratePayOS()}
                className="btn flex h-11 w-full items-center justify-center gap-2 rounded-[11px] border border-[#34D399] bg-[#10B981] font-display text-[13px] font-bold text-[#09090B]"
              >
                <QrCode className="h-4 w-4" />
                <span>
                  {isCreatingQr ? t('wallet.creatingQr') : t('wallet.createQrBtn')}
                </span>
              </button>
            )
          ) : (
            <div className="space-y-3 rounded-[14px] border border-zinc-800 bg-[#09090B] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-[6px] bg-pink-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-pink-300">
                    GUMROAD
                  </span>
                  <span className="font-mono text-[10.5px] text-zinc-300">
                    {t('wallet.stripeSub')}
                  </span>
                </div>
              </div>

              <a
                href={pack.gumroadUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void triggerCheckoutImpact()}
                className="btn btn--primary flex h-11 w-full items-center justify-center gap-2 rounded-[11px] border border-[#FBBF24] bg-[#F59E0B] font-display text-[12.5px] font-bold text-[#09090B]"
              >
                <CreditCard className="h-4 w-4 shrink-0" />
                <span>
                  {t('wallet.payStripeBtn', {
                    price: gumroadPriceLabel,
                    cr: pack.credits,
                  })}
                </span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>

              {/* Direct 3 Gumroad Checkout Links */}
              <div className="v-grid-3 gap-1.5">
                {VIORIS_TOPUP_PACKAGES.map((p) => (
                  <a
                    key={`gr-link-${p.packageId}`}
                    href={p.gumroadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[30px] items-center justify-center gap-1 rounded-[8px] border border-zinc-800 bg-[#111114] px-2 font-mono text-[9.5px] font-semibold text-zinc-300 hover:border-[#F59E0B] hover:text-[#F59E0B]"
                  >
                    <span>
                      {p.name} (${p.usd})
                    </span>
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                  </a>
                ))}
              </div>

              {/* Redeem Gumroad License Key */}
              <form
                onSubmit={(e) => void handleRedeemGumroad(e)}
                className="space-y-2 border-t border-zinc-800 pt-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="vioris-gumroad-key"
                    className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold text-[#10B981]"
                  >
                    <KeyRound className="h-3.5 w-3.5 shrink-0" />
                    <span>{t('wallet.redeemTitle')}</span>
                  </label>
                  <span className="font-mono text-[9.5px] text-zinc-400">
                    {pack.packageId}
                  </span>
                </div>

                <select
                  aria-label="Gumroad Package"
                  value={pack.packageId}
                  onChange={(e) => {
                    const nextIdx = VIORIS_TOPUP_PACKAGES.findIndex(
                      (item) => item.packageId === e.target.value
                    );
                    if (nextIdx >= 0) setSelectedPackIdx(nextIdx);
                  }}
                  className="h-9 w-full rounded-[9px] border border-zinc-800 bg-[#111114] px-2.5 font-mono text-[11px] font-semibold text-[#F4F4F5] focus:border-[#10B981] focus:outline-none"
                >
                  {VIORIS_TOPUP_PACKAGES.map((item) => (
                    <option key={item.packageId} value={item.packageId}>
                      {item.packageId} · +{item.credits} CR (${item.usd.toFixed(2)} / £
                      {item.gbp.toFixed(2)})
                    </option>
                  ))}
                </select>

                <input
                  id="vioris-gumroad-key"
                  type="text"
                  value={licenseKeyInput}
                  onChange={(e) => setLicenseKeyInput(e.target.value)}
                  placeholder={t('wallet.redeemPlaceholder')}
                  className="h-10 w-full rounded-[9px] border border-zinc-800 bg-[#111114] px-3 font-mono text-[11.5px] text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#10B981] focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={isRedeemingGumroad}
                  className="btn flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] border border-[#34D399] bg-[#10B981] px-3 font-display text-[12px] font-bold text-[#09090B] disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    {isRedeemingGumroad
                      ? t('wallet.redeemingBtn')
                      : t('wallet.redeemBtn', { cr: pack.credits })}
                  </span>
                </button>
              </form>
            </div>
          )}
        </div>
      </article>

      {/* 3. TEST 02:00 AM DROP ALARM SIREN */}
      <article className="card vioris-card-compact m-nolift relative overflow-hidden rounded-[20px] border border-rose-500/45 bg-[#111114]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_50%,rgba(244,63,94,0.16),transparent_65%)]"
        />
        <div className="relative space-y-2.5 p-3.5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] border border-rose-500/50 bg-rose-500/15 text-rose-400">
              <BellRing className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-[14.5px] font-bold text-[#F4F4F5]">
                {t('wallet.alarmTitle')}
              </h3>
              <p className="mt-0.5 font-sans text-[11.5px] leading-snug text-zinc-300">
                {t('wallet.alarmDesc')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              void triggerCheckoutImpact();
              if (wallet.source === 'VIORIS_BACKEND') {
                void triggerTestRestockAlertApi();
              }
              onTrigger2AmAlarm();
            }}
            className="btn flex h-11 w-full items-center justify-center gap-2 rounded-[11px] border border-rose-400/70 bg-rose-600 font-display text-[13px] font-bold text-white shadow-[0_0_20px_rgba(225,29,72,0.4)] hover:bg-rose-500"
          >
            <Volume2 className="h-4 w-4" />
            <span>{t('wallet.alarmBtn')}</span>
          </button>
        </div>
      </article>

      {/* 4. ESCROW & CREDIT TRANSACTION HISTORY */}
      <article className="card vioris-card-compact m-nolift overflow-hidden rounded-[20px] border border-zinc-800 bg-[#111114]">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#F59E0B]" />
            <h3 className="font-display text-[14px] font-bold text-[#F4F4F5]">
              {t('wallet.historyTitle')}
            </h3>
          </div>
          <span className="tnum rounded-[6px] bg-zinc-900 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
            {transactions.length}
          </span>
        </div>

        <div className="divide-y divide-zinc-800/80">
          {transactions.length === 0 ? (
            <p className="p-4 text-center font-sans text-[12px] text-zinc-500">
              {t('wallet.historyEmpty')}
            </p>
          ) : (
            transactions.map((tx) => {
              const positive = tx.amount >= 0;
              const labelTime = new Date(tx.createdAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-2.5 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <ShieldCheck
                        className={`h-3.5 w-3.5 shrink-0 ${
                          positive ? 'text-[#10B981]' : 'text-[#F59E0B]'
                        }`}
                      />
                      <span className="font-mono text-[10px] font-bold text-zinc-400">
                        {tx.type}
                      </span>
                      <span className="font-mono text-[9.5px] text-zinc-500">
                        · {labelTime}
                      </span>
                    </div>
                    <p className="mt-0.5 font-sans text-[12px] leading-snug text-[#F4F4F5]">
                      {tx.description}
                    </p>
                  </div>

                  <div className="shrink-0 text-right font-mono">
                    <span
                      className={`tnum block text-[13px] font-bold ${
                        positive ? 'text-[#10B981]' : 'text-[#F59E0B]'
                      }`}
                    >
                      {positive ? `+${tx.amount}` : tx.amount} CR
                    </span>
                    {tx.balanceAfter !== undefined && (
                      <span className="tnum block text-[9.5px] text-zinc-500">
                        = {tx.balanceAfter} CR
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </article>
    </div>
  );
};
