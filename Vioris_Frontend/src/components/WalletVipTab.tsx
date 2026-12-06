import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BellRing,
  CheckCircle2,
  CreditCard,
  Crown,
  ExternalLink,
  History,
  QrCode,
  ShieldCheck,
  Sparkles,
  UserCircle2,
  Volume2,
  Wallet,
} from 'lucide-react';
import { createPayOSTopupOrder, processStripeGlobalTopup } from '../services/viorisApi';
import type {
  DemoPreset,
  EscrowTransactionEntry,
  PayOSOrderResult,
  RegionCode,
  WalletProfile,
} from '../types/vioris';
import { triggerCheckoutImpact, triggerLightTap } from '../utils/haptics';

interface WalletVipTabProps {
  region: RegionCode;
  wallet: WalletProfile;
  transactions: EscrowTransactionEntry[];
  activeDemoPreset?: DemoPreset;
  onDemoLogin: (preset: DemoPreset) => Promise<WalletProfile | null>;
  onAddCredits: (
    credits: number,
    method: 'PAYOS_TOPUP' | 'STRIPE_TOPUP',
    amountFiat: number,
    currency: 'VND' | 'USD' | 'GBP',
    orderRef?: string,
    exactNewBalance?: number
  ) => void;
  onActivateVip: () => boolean;
  onTrigger2AmAlarm: () => void;
}

const DEMO_PROFILE_OPTIONS: Array<{ preset: DemoPreset; label: string }> = [
  { preset: 'BUYER_VN', label: 'Minh Quân · VN' },
  { preset: 'SELLER_VN', label: 'Thảo Vy · VN' },
  { preset: 'BUYER_US', label: 'Alex · US' },
  { preset: 'SELLER_UK', label: 'Oliver · UK' },
];

const CREDIT_PACKS = [
  { credits: 100, vnd: 100000, usd: 3.99, gbp: 3.1 },
  { credits: 300, vnd: 270000, usd: 10.99, gbp: 8.5 },
  { credits: 650, vnd: 520000, usd: 20.99, gbp: 16.2 },
] as const;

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
  onDemoLogin,
  onAddCredits,
  onActivateVip,
  onTrigger2AmAlarm,
}) => {
  const { t, i18n } = useTranslation();
  const [gateway, setGateway] = useState<'payos' | 'stripe'>(
    region === 'VN' ? 'payos' : 'stripe'
  );
  const [selectedPackIdx, setSelectedPackIdx] = useState<number>(1);
  const [isCreatingQr, setIsCreatingQr] = useState<boolean>(false);
  const [isSwitchingDemo, setIsSwitchingDemo] = useState<boolean>(false);
  const [payosOrder, setPayosOrder] = useState<PayOSOrderResult | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  useEffect(() => {
    setGateway(region === 'VN' ? 'payos' : 'stripe');
  }, [region]);

  const pack = CREDIT_PACKS[selectedPackIdx] ?? CREDIT_PACKS[1];
  const isVi = i18n.language === 'vi';
  const isVip = wallet.tier === 'VIP' || wallet.tier === 'PRO';

  const showToast = (msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => setStatusToast(null), 4000);
  };

  const handleGeneratePayOS = async () => {
    setIsCreatingQr(true);
    void triggerLightTap();
    try {
      const res = await createPayOSTopupOrder({
        userId: wallet.source === 'VIORIS_BACKEND' ? wallet.userId : undefined,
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
    if (!payosOrder) return;
    await triggerCheckoutImpact();
    onAddCredits(
      payosOrder.creditsToAdd,
      'PAYOS_TOPUP',
      payosOrder.payment.amount,
      'VND',
      String(payosOrder.payment.orderCode)
    );
    showToast(`+${payosOrder.creditsToAdd} CR · PayOS #${payosOrder.payment.orderCode}`);
    setPayosOrder(null);
  };

  const handleStripeCheckout = async () => {
    await triggerCheckoutImpact();
    const useGbp = region === 'UK';
    const amountFiat = useGbp ? pack.gbp : pack.usd;
    const currency = useGbp ? 'GBP' : 'USD';
    const stripeRes = await processStripeGlobalTopup({
      userId: wallet.source === 'VIORIS_BACKEND' ? wallet.userId : undefined,
      credits: pack.credits,
      amountFiat,
      currency,
      paymentMethod: 'STRIPE_CARD',
    });
    onAddCredits(
      pack.credits,
      'STRIPE_TOPUP',
      amountFiat,
      currency,
      stripeRes.sessionId,
      stripeRes.newBalance
    );
    showToast(
      `+${pack.credits} CR · Stripe ${useGbp ? `£${amountFiat}` : `$${amountFiat}`}`
    );
  };

  const stripePriceLabel =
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

          {/* Demo Profile Switcher wired to POST /api/v1/auth/demo-login */}
          <div className="mt-2.5 rounded-[12px] border border-zinc-800 bg-[#09090B] p-2.5">
            <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] text-zinc-400">
              <span className="flex items-center gap-1.5 font-semibold text-zinc-300">
                <UserCircle2 className="h-3.5 w-3.5 text-[#F59E0B]" />
                <span>{t('wallet.demoAccountTitle')}</span>
              </span>
              {isSwitchingDemo && (
                <span className="text-[#F59E0B]">{t('wallet.demoSyncing')}</span>
              )}
            </div>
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
                    className={`min-h-[32px] rounded-[8px] border px-2 py-1 font-mono text-[10px] font-semibold transition ${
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
          </div>
        </div>
      </article>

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
                setGateway('stripe');
              }}
              className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-[8px] font-mono text-[11px] font-bold transition ${
                gateway === 'stripe'
                  ? 'bg-[#F59E0B] text-[#09090B]'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>{t('wallet.gatewayStripe')}</span>
            </button>
          </div>

          {/* Credit Pack Selection */}
          <div className="v-grid-3 gap-2">
            {CREDIT_PACKS.map((p, idx) => {
              const selected = idx === selectedPackIdx;
              const fiatText =
                gateway === 'payos'
                  ? `${new Intl.NumberFormat('vi-VN').format(p.vnd)}₫`
                  : region === 'UK'
                    ? `£${p.gbp.toFixed(2)}`
                    : `$${p.usd.toFixed(2)}`;
              return (
                <button
                  key={p.credits}
                  type="button"
                  onClick={() => {
                    void triggerLightTap();
                    setSelectedPackIdx(idx);
                    setPayosOrder(null);
                  }}
                  className={`rounded-[12px] border p-2.5 text-center transition ${
                    selected
                      ? 'border-[#F59E0B] bg-[#F59E0B]/15'
                      : 'border-zinc-800 bg-[#09090B] hover:border-zinc-700'
                  }`}
                >
                  <p className="tnum font-display text-[15px] font-bold text-[#F4F4F5]">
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
                    onClick={() => void handleConfirmPayOS()}
                    className="btn flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[#10B981] px-3 font-display text-[12px] font-bold text-[#09090B]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {t('wallet.confirmDemoPayos', { cr: payosOrder.creditsToAdd })}
                    </span>
                  </button>
                  <a
                    href={payosOrder.payment.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn--secondary flex h-10 items-center justify-center gap-1 rounded-[10px] border-zinc-700 bg-[#18181C] px-2.5 font-mono text-[10.5px] text-zinc-200"
                  >
                    <span>PayOS</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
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
            <div className="space-y-2.5 rounded-[14px] border border-zinc-800 bg-[#09090B] p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="rounded-[6px] bg-indigo-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-300">
                    STRIPE
                  </span>
                  <span className="font-mono text-[11px] text-zinc-300">
                    {t('wallet.stripeSub')}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleStripeCheckout()}
                className="btn btn--primary flex h-11 w-full items-center justify-center gap-2 rounded-[11px] border border-[#FBBF24] bg-[#F59E0B] font-display text-[13px] font-bold text-[#09090B]"
              >
                <CreditCard className="h-4 w-4" />
                <span>
                  {t('wallet.payStripeBtn', {
                    price: stripePriceLabel,
                    cr: pack.credits,
                  })}
                </span>
              </button>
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
