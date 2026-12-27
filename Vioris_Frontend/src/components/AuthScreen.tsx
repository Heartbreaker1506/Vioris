import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Lock,
  Mail,
  Server,
  Sparkles,
  User,
} from 'lucide-react';
import {
  getConfiguredApiBase,
  loginUserApi,
  registerUserApi,
  setConfiguredApiBase,
  wakeServerWithRetryApi,
  type AuthSessionResponse,
} from '../services/viorisApi';
import type { DemoPreset, RegionCode, ServerWakeState } from '../types/vioris';
import { REGIONS } from '../utils/currency';
import { triggerCheckoutImpact, triggerLightTap } from '../utils/haptics';

interface AuthScreenProps {
  region: RegionCode;
  onChangeRegion: (next: RegionCode) => void;
  onJwtAuthSuccess: (session: AuthSessionResponse) => Promise<void>;
  onDemoPresetLogin: (preset: DemoPreset) => Promise<void>;
}

const REGION_ORDER: RegionCode[] = ['US', 'UK', 'VN'];

const DEMO_OPTIONS: Array<{ preset: DemoPreset; label: string }> = [
  { preset: 'BUYER_VN', label: 'Minh Quân · VN' },
  { preset: 'SELLER_VN', label: 'Thảo Vy · VN' },
  { preset: 'BUYER_US', label: 'Alex · US' },
  { preset: 'SELLER_UK', label: 'Oliver · UK' },
];

export const AuthScreen: React.FC<AuthScreenProps> = ({
  region,
  onChangeRegion,
  onJwtAuthSuccess,
  onDemoPresetLogin,
}) => {
  const { t } = useTranslation();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const [serverWakeState, setServerWakeState] = useState<ServerWakeState>('waking');
  const [wakeProgress, setWakeProgress] = useState<{ attempt: number; max: number }>({
    attempt: 1,
    max: 3,
  });
  const [serverPanelOpen, setServerPanelOpen] = useState(false);
  const [apiUrlInput, setApiUrlInput] = useState(() => getConfiguredApiBase());
  const [demoDrawerOpen, setDemoDrawerOpen] = useState(false);
  const [loadingPreset, setLoadingPreset] = useState<DemoPreset | null>(null);

  const probeServer = async () => {
    setServerWakeState('waking');
    setWakeProgress({ attempt: 1, max: 3 });
    const res = await wakeServerWithRetryApi((state, attempt, max) => {
      setServerWakeState(state);
      setWakeProgress({ attempt, max });
      setServerOnline(state === 'online' ? true : state === 'offline' ? false : null);
    });
    setServerOnline(res.ok);
  };

  useEffect(() => {
    void probeServer();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || password.length < 6) {
      setErrorMsg(t('auth.passwordLabel'));
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    void triggerLightTap();

    try {
      const currency = REGIONS[region].currency;
      const res =
        mode === 'register'
          ? await registerUserApi({
              email: email.trim(),
              password,
              fullName: fullName.trim() || undefined,
              countryCode: region,
              preferredCurrency: currency,
            })
          : await loginUserApi({
              email: email.trim(),
              password,
            });

      if (!res.ok || !res.user?.id) {
        setErrorMsg(res.error || 'Authentication failed');
        return;
      }

      await triggerCheckoutImpact();
      await onJwtAuthSuccess(res);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveApiUrl = async () => {
    void triggerLightTap();
    setConfiguredApiBase(apiUrlInput);
    setServerOnline(null);
    await probeServer();
  };

  return (
    <div className="flex min-h-[100dvh] w-full justify-center bg-[#060608] text-[#F4F4F5]">
      <div className="no-scrollbar flex min-h-[100dvh] w-full max-w-[440px] flex-col justify-between overflow-y-auto bg-[#09090B] px-4 py-5 sm:border-x sm:border-zinc-800">
        {/* Header Bar: Brand + Region Switcher */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect
                x="0.75"
                y="0.75"
                width="22.5"
                height="22.5"
                rx="6"
                fill="#111114"
                stroke="#27272A"
                strokeWidth="1.5"
              />
              <path
                d="M7 7.5L12 17L17 7.5"
                stroke="#F59E0B"
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="8.5" r="1.6" fill="#10B981" />
            </svg>
            <div>
              <span className="block font-display text-[17px] font-bold leading-none tracking-[-0.03em] text-[#F4F4F5]">
                {t('app.brand')}
              </span>
              <span className="mt-0.5 block font-mono text-[9.5px] text-zinc-400">
                Scarcity Radar &amp; Fair-Meet
              </span>
            </div>
          </div>

          <div
            role="group"
            aria-label="Region and Currency"
            className="flex shrink-0 items-center rounded-[9px] border border-zinc-800 bg-[#111114] p-0.5 font-mono text-[10px]"
          >
            {REGION_ORDER.map((code) => {
              const cfg = REGIONS[code];
              const active = region === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    void triggerLightTap();
                    onChangeRegion(code);
                  }}
                  aria-pressed={active}
                  className={`min-h-[28px] rounded-[6px] px-2 font-semibold transition ${
                    active
                      ? 'bg-[#F59E0B] text-[#09090B]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {cfg.label}·{cfg.symbol}
                </button>
              );
            })}
          </div>
        </div>

        {/* Center Auth Card */}
        <div className="my-5 space-y-3">
          <div className="relative overflow-hidden rounded-[22px] border border-zinc-800 bg-[#111114] p-4 shadow-2xl">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_88%_10%,rgba(245,158,11,0.16),rgba(16,185,129,0.04)_48%,transparent_75%)]"
            />

            <div className="relative">
              {/* Server Status & API Config Trigger */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                    serverOnline
                      ? 'border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]'
                      : 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full bg-current ${
                      serverWakeState === 'waking' ? 'animate-ping' : ''
                    }`}
                  />
                  <span>
                    {serverWakeState === 'waking'
                      ? t('auth.serverWaking', {
                          attempt: wakeProgress.attempt,
                          max: wakeProgress.max,
                        })
                      : serverOnline
                        ? t('auth.serverOnline')
                        : t('auth.serverOffline')}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() => setServerPanelOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-[7px] border border-zinc-800 bg-[#09090B] px-2 py-1 font-mono text-[10px] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                >
                  <Server className="h-3 w-3 text-[#F59E0B]" />
                  <span>{t('auth.serverConfigBtn')}</span>
                </button>
              </div>

              {serverPanelOpen && (
                <div className="mt-2.5 space-y-1.5 rounded-[12px] border border-zinc-800 bg-[#09090B] p-2.5">
                  <label className="block font-mono text-[10px] text-zinc-400">
                    Render / Backend URL (VITE_API_URL)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="url"
                      value={apiUrlInput}
                      onChange={(e) => setApiUrlInput(e.target.value)}
                      placeholder="https://vioris-backend.onrender.com"
                      className="h-9 min-w-0 flex-1 rounded-[8px] border border-zinc-800 bg-[#111114] px-2.5 font-mono text-[11px] text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#F59E0B] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveApiUrl()}
                      className="h-9 shrink-0 rounded-[8px] bg-[#10B981] px-3 font-mono text-[10.5px] font-bold text-[#09090B]"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-3.5">
                <h1 className="font-display text-[22px] font-bold tracking-[-0.03em] text-[#F4F4F5]">
                  {t('auth.title')}
                </h1>
                <p className="mt-1 font-sans text-[12.5px] leading-relaxed text-zinc-400">
                  {t('auth.subtitle')}
                </p>
              </div>

              {/* Segmented Auth Mode */}
              <div className="v-grid-2 mt-4 gap-1.5 rounded-[12px] border border-zinc-800 bg-[#09090B] p-1">
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightTap();
                    setErrorMsg(null);
                    setMode('login');
                  }}
                  className={`min-h-[38px] rounded-[9px] font-display text-[12.5px] font-bold transition ${
                    mode === 'login'
                      ? 'bg-[#F59E0B] text-[#09090B]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {t('auth.tabLogin')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void triggerLightTap();
                    setErrorMsg(null);
                    setMode('register');
                  }}
                  className={`min-h-[38px] rounded-[9px] font-display text-[12.5px] font-bold transition ${
                    mode === 'register'
                      ? 'bg-[#10B981] text-[#09090B]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {t('auth.tabRegister')}
                </button>
              </div>

              {errorMsg && (
                <div className="mt-3 flex items-start gap-2 rounded-[10px] border border-rose-500/45 bg-rose-500/10 px-3 py-2 font-sans text-[11.5px] font-medium text-rose-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="mt-3.5 space-y-2.5">
                {mode === 'register' && (
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={t('auth.fullNameLabel')}
                      className="h-11 w-full rounded-[11px] border border-zinc-800 bg-[#09090B] pl-9 pr-3 font-sans text-[13px] text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#F59E0B] focus:outline-none"
                    />
                  </div>
                )}

                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('auth.emailLabel')}
                    className="h-11 w-full rounded-[11px] border border-zinc-800 bg-[#09090B] pl-9 pr-3 font-sans text-[13px] text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#F59E0B] focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('auth.passwordLabel')}
                    className="h-11 w-full rounded-[11px] border border-zinc-800 bg-[#09090B] pl-9 pr-3 font-sans text-[13px] text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#F59E0B] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={`btn flex h-11 w-full items-center justify-center gap-2 rounded-[11px] border font-display text-[13.5px] font-bold text-[#09090B] ${
                    mode === 'register'
                      ? 'border-[#34D399] bg-[#10B981]'
                      : 'border-[#FBBF24] bg-[#F59E0B]'
                  }`}
                >
                  <KeyRound className="h-4 w-4" />
                  <span>
                    {isSubmitting
                      ? t('auth.submitting')
                      : mode === 'register'
                        ? t('auth.registerBtn')
                        : t('auth.loginBtn')}
                  </span>
                </button>
              </form>

              <div className="mt-3 flex items-center gap-2 rounded-[10px] border border-zinc-800/80 bg-[#09090B] px-3 py-2 font-mono text-[10px] text-zinc-400">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                <span>JWT Bearer Session · bcrypt Encrypted</span>
              </div>
            </div>
          </div>

          {/* Collapsed Compact QA Test Demo Accounts Drawer */}
          <div className="rounded-[14px] border border-zinc-800/80 bg-[#111114]/75 px-3 py-2">
            <button
              type="button"
              onClick={() => {
                void triggerLightTap();
                setDemoDrawerOpen((v) => !v);
              }}
              className="flex w-full items-center justify-between font-mono text-[10.5px] font-semibold text-zinc-400 hover:text-zinc-200"
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
                <span>{t('auth.demoToggleBtn')}</span>
              </span>
              {demoDrawerOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            {demoDrawerOpen && (
              <div className="v-grid-2 mt-2 gap-1.5 border-t border-zinc-800 pt-2">
                {DEMO_OPTIONS.map((opt) => (
                  <button
                    key={opt.preset}
                    type="button"
                    disabled={loadingPreset !== null}
                    onClick={async () => {
                      void triggerLightTap();
                      setLoadingPreset(opt.preset);
                      await onDemoPresetLogin(opt.preset);
                      setLoadingPreset(null);
                    }}
                    className="min-h-[34px] rounded-[8px] border border-zinc-800 bg-[#09090B] px-2 py-1 font-mono text-[10px] font-semibold text-zinc-300 hover:border-[#10B981] hover:text-[#10B981]"
                  >
                    {loadingPreset === opt.preset ? '...' : opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <p className="text-center font-mono text-[10px] text-zinc-600">
          Vioris Mobile PWA · JWT + Stripe Global + Fair-Meet Engine
        </p>
      </div>
    </div>
  );
};

