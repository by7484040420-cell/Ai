import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EquityChart } from './components/EquityChart.tsx';
import {
  computeGlobalAndNewsBias,
  enrichAssetMetrics,
  formatSessionTime,
  runAutonomousDecisionStep,
  stepMarketTick,
} from './engine/quantEngine.ts';
import type {
  AiAnalysisResult,
  EquityPoint,
  ExecutionMode,
  Holding,
  MarketAsset,
  NewsItem,
  PriceFeedMode,
  StockResearchDossier,
  StrategyConfig,
  TradeRecord,
  UpstoxPortfolioResponse,
  UpstoxStatus,
  WalletEntry,
} from './types/trading.ts';

type NavView = 'overview' | 'wallet' | 'upstox' | 'markets' | 'ledger' | 'strategy';
type RegionFilter = 'All' | 'India' | 'Global';

const DEFAULT_CONFIG: StrategyConfig = {
  startingCapital: 100,
  eveningTargetPct: 5,
  takeProfitPct: 1.1,
  stopLossPct: 0.9,
  maxDailyLossPct: 8,
  recoveryModeEnabled: true,
  speedMultiplier: 5,
};

interface MarketsApiResponse {
  usdInr: number;
  feedStatus: 'upstox' | 'live' | 'simulated';
  updatedAt: string;
  assets: Array<Omit<MarketAsset, 'rsi' | 'momentumPct' | 'signal'>>;
}

interface NewsApiResponse {
  updatedAt: string;
  items: NewsItem[];
  error?: string;
}

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('overview');
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [config, setConfig] = useState<StrategyConfig>(DEFAULT_CONFIG);
  const [practiceBudgetInput, setPracticeBudgetInput] = useState('100');
  const [practiceNotice, setPracticeNotice] = useState<string | null>(null);
  const [priceFeedMode, setPriceFeedMode] = useState<PriceFeedMode>('live_poll');

  const [assets, setAssets] = useState<MarketAsset[]>([]);
  const [usdInr, setUsdInr] = useState(84.5);
  const [feedStatus, setFeedStatus] = useState<'upstox' | 'live' | 'simulated'>('live');
  const [lastMarketSync, setLastMarketSync] = useState<string | null>(null);
  const [marketsLoading, setMarketsLoading] = useState(true);
  const [marketsError, setMarketsError] = useState<string | null>(null);

  const [news, setNews] = useState<NewsItem[]>([]);
  const [newsLoading, setNewsLoading] = useState(true);
  const [newsError, setNewsError] = useState<string | null>(null);

  // Upstox OAuth session kept strictly in React memory (never localStorage)
  const [upstoxSessionId, setUpstoxSessionId] = useState<string | null>(null);
  const [upstoxStatus, setUpstoxStatus] = useState<UpstoxStatus | null>(null);
  const [upstoxPortfolio, setUpstoxPortfolio] = useState<UpstoxPortfolioResponse | null>(null);
  const [upstoxPortfolioLoading, setUpstoxPortfolioLoading] = useState(false);
  const [upstoxAuthUrl, setUpstoxAuthUrl] = useState<string | null>(null);
  const [upstoxError, setUpstoxError] = useState<string | null>(null);
  const [executionMode, setExecutionMode] = useState<ExecutionMode>('paper');

  const [isAutoRunning, setIsAutoRunning] = useState(true);
  const [tickIndex, setTickIndex] = useState(0);
  const [cash, setCash] = useState(DEFAULT_CONFIG.startingCapital);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [trades, setTrades] = useState<TradeRecord[]>([]);
  const [researchDossiers, setResearchDossiers] = useState<StockResearchDossier[]>([]);
  const [walletEntries, setWalletEntries] = useState<WalletEntry[]>([
    {
      id: 'w-init',
      timeLabel: '09:15 AM',
      type: 'DEPOSIT',
      methodOrSymbol: 'Practice Budget',
      amountInr: DEFAULT_CONFIG.startingCapital,
      balanceAfterInr: DEFAULT_CONFIG.startingCapital,
      note: 'Virtual ₹100 practice test budget (no real money)',
    },
  ]);
  const [equityHistory, setEquityHistory] = useState<EquityPoint[]>([
    {
      timeLabel: '09:15 AM',
      equity: DEFAULT_CONFIG.startingCapital,
      baseline: DEFAULT_CONFIG.startingCapital,
    },
  ]);
  const [peakEquity, setPeakEquity] = useState(DEFAULT_CONFIG.startingCapital);
  const [realizedLossToRecover, setRealizedLossToRecover] = useState(0);
  const [inRecoveryMode, setInRecoveryMode] = useState(false);
  const [circuitBreakerTripped, setCircuitBreakerTripped] = useState(false);
  const [decisionNote, setDecisionNote] = useState(
    'Watching live NSE & Global quotes and market news.'
  );

  const [aiAnalysis, setAiAnalysis] = useState<AiAnalysisResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [quickSymbol, setQuickSymbol] = useState('NHPC.NS');
  const [quickAmountInr, setQuickAmountInr] = useState('25');
  const hasTriggeredInitialBuyRef = useRef(false);
  const autoTickInFlightRef = useRef(false);

  const fetchUpstoxStatus = useCallback(async (sessionId: string | null) => {
    try {
      const headers: HeadersInit = sessionId ? { Authorization: `Bearer ${sessionId}` } : {};
      const res = await fetch('/api/upstox/status', { headers });
      if (!res.ok) return;
      const data = (await res.json()) as UpstoxStatus;
      setUpstoxStatus(data);
    } catch {
      // Ignore transient status lookup errors
    }
  }, []);

  const loadUpstoxPortfolio = useCallback(async (sessionId: string | null) => {
    if (!sessionId) {
      setUpstoxPortfolio(null);
      return;
    }
    setUpstoxPortfolioLoading(true);
    try {
      const res = await fetch('/api/upstox/portfolio', {
        headers: { Authorization: `Bearer ${sessionId}` },
      });
      const data = (await res.json()) as UpstoxPortfolioResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Upstox portfolio returned ${res.status}`);
      }
      setUpstoxPortfolio(data);
    } catch (err) {
      setUpstoxError(err instanceof Error ? err.message : 'Unable to sync Upstox portfolio');
    } finally {
      setUpstoxPortfolioLoading(false);
    }
  }, []);

  const loadMarkets = useCallback(
    async (silent = false): Promise<MarketAsset[] | null> => {
      if (!silent) {
        setMarketsLoading(true);
      }
      setMarketsError(null);
      try {
        const headers: HeadersInit = upstoxSessionId
          ? { Authorization: `Bearer ${upstoxSessionId}` }
          : {};
        const res = await fetch('/api/markets', { headers });
        if (!res.ok) throw new Error(`Market feed returned ${res.status}`);
        const data = (await res.json()) as MarketsApiResponse;
        const enriched = data.assets.map(enrichAssetMetrics);
        setUsdInr(data.usdInr);
        setFeedStatus(data.feedStatus);
        setLastMarketSync(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        setAssets(enriched);
        return enriched;
      } catch (err) {
        setMarketsError(err instanceof Error ? err.message : 'Unable to load market feed');
        return null;
      } finally {
        if (!silent) {
          setMarketsLoading(false);
        }
      }
    },
    [upstoxSessionId]
  );

  const loadNews = useCallback(async () => {
    setNewsLoading(true);
    setNewsError(null);
    try {
      const res = await fetch('/api/news');
      const data = (await res.json()) as NewsApiResponse;
      if (!res.ok) {
        throw new Error(data.error || `News feed returned ${res.status}`);
      }
      setNews(data.items ?? []);
    } catch (err) {
      setNewsError(err instanceof Error ? err.message : 'Unable to load live market news');
    } finally {
      setNewsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchUpstoxStatus(upstoxSessionId);
    if (upstoxSessionId) {
      void loadUpstoxPortfolio(upstoxSessionId);
    } else {
      setUpstoxPortfolio(null);
    }
  }, [fetchUpstoxStatus, loadUpstoxPortfolio, upstoxSessionId]);

  useEffect(() => {
    void loadMarkets(false);
  }, [loadMarkets]);

  useEffect(() => {
    void loadNews();
  }, [loadNews]);

  // Listen for OAuth completion from Upstox full-URL login tab
  useEffect(() => {
    const applySession = (sid: string) => {
      setUpstoxSessionId(sid);
      setUpstoxAuthUrl(null);
      setUpstoxError(null);
      void fetchUpstoxStatus(sid);
      void loadUpstoxPortfolio(sid);
      void loadMarkets(false);
    };

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) {
        return;
      }
      if (event.data?.type === 'UPSTOX_OAUTH_SUCCESS' && typeof event.data.sessionId === 'string') {
        applySession(event.data.sessionId);
      }
    };

    window.addEventListener('message', handleMessage);
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('arthapulse_upstox_oauth');
      bc.onmessage = (event: MessageEvent) => {
        if (event.data?.type === 'UPSTOX_OAUTH_SUCCESS' && typeof event.data.sessionId === 'string') {
          applySession(event.data.sessionId);
        }
      };
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      bc?.close();
    };
  }, [fetchUpstoxStatus, loadUpstoxPortfolio, loadMarkets]);

  const routeUpstoxOrder = useCallback(
    async (
      symbol: string,
      side: 'BUY' | 'SELL',
      units: number,
      mode: ExecutionMode
    ): Promise<'Paper' | 'Upstox Sandbox' | 'Upstox Live'> => {
      if (mode === 'paper') return 'Paper';
      const intQty = Math.floor(units);
      if (intQty < 1) {
        throw new Error('Upstox requires at least 1 whole NSE share per order.');
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (mode === 'upstox_live' && upstoxSessionId) {
        headers.Authorization = `Bearer ${upstoxSessionId}`;
      }

      const res = await fetch('/api/upstox/order', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          symbol,
          side,
          quantity: intQty,
          useSandbox: mode === 'upstox_sandbox',
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Upstox order rejected');
      }
      return mode === 'upstox_sandbox' ? 'Upstox Sandbox' : 'Upstox Live';
    },
    [upstoxSessionId]
  );

  const simRef = useRef({
    assets,
    news,
    usdInr,
    cash,
    holdings,
    config,
    tickIndex,
    peakEquity,
    realizedLossToRecover,
    circuitBreakerTripped,
    executionMode,
    priceFeedMode,
    upstoxSessionId,
  });

  simRef.current = {
    assets,
    news,
    usdInr,
    cash,
    holdings,
    config,
    tickIndex,
    peakEquity,
    realizedLossToRecover,
    circuitBreakerTripped,
    executionMode,
    priceFeedMode,
    upstoxSessionId,
  };

  const executeAutoTick = useCallback(
    async (forceBuyNow = false, overrideAssets?: MarketAsset[]) => {
      if (autoTickInFlightRef.current) return;
      const state = simRef.current;
      const baseAssets = overrideAssets ?? state.assets;
      if (baseAssets.length === 0) return;

      autoTickInFlightRef.current = true;
      try {
        const isUpstoxMode = state.executionMode !== 'paper';
        const useSimulatedTicks = !isUpstoxMode && state.priceFeedMode === 'fast_sim';
        const nextTick = state.tickIndex + 1;
        const nextAssets = useSimulatedTicks
          ? stepMarketTick(baseAssets, state.usdInr)
          : baseAssets;
        const timeLabel = formatSessionTime(nextTick * 5);

        const stepResult = runAutonomousDecisionStep({
          assets: nextAssets,
          news: state.news,
          cash: state.cash,
          holdings: state.holdings,
          config: state.config,
          tickIndex: nextTick,
          timeLabel,
          peakEquity: state.peakEquity,
          realizedLossToRecover: state.realizedLossToRecover,
          circuitBreakerTripped: state.circuitBreakerTripped,
          upstoxOnlyMode: isUpstoxMode,
          forceBuyNow,
        });

        // In Upstox Live / Sandbox mode, execute real broker orders FIRST before updating local ledger
        if (isUpstoxMode && stepResult.newTrades.length > 0) {
          for (const tr of stepResult.newTrades) {
            try {
              await routeUpstoxOrder(tr.symbol, tr.action, tr.units, state.executionMode);
            } catch (err) {
              const msg = err instanceof Error ? err.message : 'Upstox order rejected';
              setUpstoxError(msg);
              setDecisionNote(`Upstox order not executed: ${msg}`);
              return;
            }
          }
          if (state.executionMode === 'upstox_live' && state.upstoxSessionId) {
            void loadUpstoxPortfolio(state.upstoxSessionId);
          }
        }

        const nextAssetMap = new Map(nextAssets.map((a) => [a.symbol, a]));
        const holdingsVal = stepResult.nextHoldings.reduce((sum, h) => {
          const live = nextAssetMap.get(h.symbol);
          return sum + h.units * (live?.priceInr ?? h.avgBuyPriceInr);
        }, 0);
        const nextEquity = Number((stepResult.nextCash + holdingsVal).toFixed(2));

        if (useSimulatedTicks) {
          setAssets(nextAssets);
        }
        setTickIndex(nextTick);
        setCash(stepResult.nextCash);
        setHoldings(stepResult.nextHoldings);

        if (stepResult.newTrades.length > 0) {
          const taggedTrades: TradeRecord[] = stepResult.newTrades.map((tr) => ({
            ...tr,
            brokerRoute:
              state.executionMode === 'upstox_live'
                ? 'Upstox Live'
                : state.executionMode === 'upstox_sandbox'
                ? 'Upstox Sandbox'
                : 'Paper',
          }));

          setTrades((prev) => [...taggedTrades, ...prev].slice(0, 120));

          const newWalletLogs: WalletEntry[] = taggedTrades.map((tr) => ({
            id: `w-${tr.id}`,
            timeLabel: tr.timeLabel,
            type: tr.action === 'BUY' ? 'TRADE_BUY' : 'TRADE_SELL',
            methodOrSymbol: tr.displaySymbol,
            amountInr: tr.action === 'BUY' ? -tr.amountInr : tr.amountInr,
            balanceAfterInr: stepResult.nextCash,
            note: tr.reason,
          }));
          setWalletEntries((prev) => [...newWalletLogs, ...prev].slice(0, 120));
        }

        if (stepResult.researchDossiers.length > 0) {
          setResearchDossiers((prev) => {
            const incoming = stepResult.researchDossiers;
            const filteredPrev = prev.filter(
              (old) =>
                !incoming.some(
                  (inc) => inc.symbol === old.symbol && inc.action === 'HOLD' && old.action === 'HOLD'
                )
            );
            return [...incoming, ...filteredPrev].slice(0, 30);
          });
        }

        setPeakEquity((prev) => Math.max(prev, nextEquity));
        setRealizedLossToRecover(stepResult.nextRealizedLossToRecover);
        setInRecoveryMode(stepResult.inRecoveryMode);
        setCircuitBreakerTripped(stepResult.circuitBreakerTripped);
        setDecisionNote(stepResult.decisionSummary);
        setEquityHistory((prev) => [
          ...prev.slice(-79),
          {
            timeLabel,
            equity: nextEquity,
            baseline: state.config.startingCapital,
          },
        ]);
      } finally {
        autoTickInFlightRef.current = false;
      }
    },
    [loadUpstoxPortfolio, routeUpstoxOrder]
  );

  useEffect(() => {
    if (assets.length > 0 && isAutoRunning && !hasTriggeredInitialBuyRef.current) {
      const t = window.setTimeout(() => {
        hasTriggeredInitialBuyRef.current = true;
        void executeAutoTick(true);
      }, 150);
      return () => window.clearTimeout(t);
    }
  }, [assets.length, isAutoRunning, executeAutoTick]);

  // Live Real-Price Poll (10s) vs Fast Practice Simulation
  useEffect(() => {
    if (!isAutoRunning || assets.length === 0) return;

    if (priceFeedMode === 'live_poll' || executionMode !== 'paper') {
      const timer = window.setInterval(() => {
        void (async () => {
          const fresh = await loadMarkets(true);
          if (fresh) {
            await executeAutoTick(false, fresh);
          }
        })();
      }, 10000);
      return () => window.clearInterval(timer);
    }

    const intervalMs =
      config.speedMultiplier === 15 ? 850 : config.speedMultiplier === 5 ? 1600 : 3000;

    const timer = window.setInterval(() => {
      void executeAutoTick(false);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isAutoRunning, assets.length, config.speedMultiplier, priceFeedMode, executionMode, loadMarkets, executeAutoTick]);

  const assetMap = useMemo(() => new Map(assets.map((a) => [a.symbol, a])), [assets]);

  const holdingsValue = useMemo(() => {
    return holdings.reduce((sum, h) => {
      const live = assetMap.get(h.symbol);
      return sum + h.units * (live?.priceInr ?? h.avgBuyPriceInr);
    }, 0);
  }, [holdings, assetMap]);

  const totalEquity = Number((cash + holdingsValue).toFixed(2));
  const netPnl = Number((totalEquity - config.startingCapital).toFixed(2));
  const netPnlPct =
    config.startingCapital > 0
      ? Number(((netPnl / config.startingCapital) * 100).toFixed(2))
      : 0;
  const eveningTargetAmount = Number(
    (config.startingCapital * (1 + config.eveningTargetPct / 100)).toFixed(2)
  );

  const closedSells = useMemo(
    () => trades.filter((t) => t.action === 'SELL' && typeof t.realizedPnlInr === 'number'),
    [trades]
  );
  const winningSells = useMemo(
    () => closedSells.filter((t) => (t.realizedPnlInr ?? 0) > 0).length,
    [closedSells]
  );
  const winRate =
    closedSells.length > 0 ? Math.round((winningSells / closedSells.length) * 100) : 0;

  const globalHighlights = useMemo(
    () => assets.filter((a) => a.region === 'Global').slice(0, 4),
    [assets]
  );

  const macroBias = useMemo(() => computeGlobalAndNewsBias(assets, news), [assets, news]);

  const filteredAssets = useMemo(() => {
    return assets.filter((a) => {
      if (regionFilter !== 'All' && a.region !== regionFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          a.displaySymbol.toLowerCase().includes(q) || a.name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [assets, regionFilter, searchQuery]);

  function resetCapital(newAmount: number) {
    const safeAmount = Math.max(10, Math.min(10000000, Number(newAmount.toFixed(2))));
    setConfig((prev) => ({ ...prev, startingCapital: safeAmount }));
    setPracticeBudgetInput(String(safeAmount));
    setCash(safeAmount);
    setHoldings([]);
    setTrades([]);
    setResearchDossiers([]);
    setTickIndex(0);
    setPeakEquity(safeAmount);
    setRealizedLossToRecover(0);
    setInRecoveryMode(false);
    setCircuitBreakerTripped(false);
    setPracticeNotice(`Virtual practice budget set to ₹${safeAmount.toFixed(2)} (no real money used).`);
    hasTriggeredInitialBuyRef.current = false;
    setWalletEntries([
      {
        id: `w-reset-${Date.now()}`,
        timeLabel: '09:15 AM',
        type: 'DEPOSIT',
        methodOrSymbol: 'Practice Budget',
        amountInr: safeAmount,
        balanceAfterInr: safeAmount,
        note: 'Virtual practice budget reset (not real money)',
      },
    ]);
    setEquityHistory([{ timeLabel: '09:15 AM', equity: safeAmount, baseline: safeAmount }]);
    setDecisionNote(`Practice budget reset to ₹${safeAmount.toFixed(2)}. Watching live NSE & Global quotes.`);
  }

  function handleSelectExecutionMode(mode: ExecutionMode) {
    setUpstoxError(null);
    if (mode === 'upstox_live' && !upstoxStatus?.connected) {
      setUpstoxError(
        'Real NSE stock orders require connecting your Upstox Demat account first. Add UPSTOX_API_KEY & UPSTOX_API_SECRET in Settings > Secrets, then click Connect Upstox Account.'
      );
      setActiveView('upstox');
      return;
    }
    if (mode === 'upstox_sandbox' && !upstoxStatus?.sandboxConfigured) {
      setUpstoxError(
        'Upstox Sandbox orders require UPSTOX_SANDBOX_TOKEN in Settings > Secrets.'
      );
      setActiveView('upstox');
      return;
    }
    setExecutionMode(mode);
    if (mode !== 'paper') {
      setPriceFeedMode('live_poll');
    }
    if (mode === 'upstox_live') {
      const liveMargin = upstoxPortfolio?.availableMargin ?? upstoxStatus?.fundsAvailable;
      if (typeof liveMargin === 'number' && Number.isFinite(liveMargin)) {
        setCash(liveMargin);
        setConfig((prev) => ({ ...prev, startingCapital: Math.max(10, liveMargin) }));
      }
      setDecisionNote('Upstox Live NSE mode active. Orders route directly to your connected Upstox account.');
    } else if (mode === 'upstox_sandbox') {
      setDecisionNote('Upstox Sandbox API mode active. Orders route to api-sandbox.upstox.com.');
    } else {
      setDecisionNote('Practice Mode active (virtual ₹ only). No real money or broker orders.');
    }
  }

  async function handleConnectUpstox() {
    setUpstoxError(null);
    try {
      const res = await fetch('/api/upstox/auth-url');
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Unable to generate Upstox login URL');
      }
      setUpstoxAuthUrl(data.url);
    } catch (err) {
      setUpstoxError(err instanceof Error ? err.message : 'Upstox connection failed');
    }
  }

  async function handleDisconnectUpstox() {
    if (upstoxSessionId) {
      await fetch('/api/upstox/disconnect', {
        method: 'POST',
        headers: { Authorization: `Bearer ${upstoxSessionId}` },
      }).catch(() => {});
    }
    setUpstoxSessionId(null);
    setUpstoxPortfolio(null);
    setExecutionMode('paper');
    void fetchUpstoxStatus(null);
  }

  async function handleManualBuy(asset: MarketAsset, customOrderInr?: number) {
    if (asset.assetClass === 'Index') return;
    const requested =
      typeof customOrderInr === 'number' && Number.isFinite(customOrderInr) && customOrderInr >= 5
        ? customOrderInr
        : Math.max(10, Number((config.startingCapital * 0.25).toFixed(2)));
    const orderInr = Math.min(cash, requested);
    if (orderInr < 5 || cash < 5) {
      setDecisionNote('Insufficient balance for this order.');
      return;
    }

    const isUpstoxMode = executionMode !== 'paper';
    const units = isUpstoxMode
      ? Math.floor(orderInr / asset.priceInr)
      : Number((orderInr / asset.priceInr).toFixed(5));

    if (isUpstoxMode && (!asset.upstoxInstrumentKey || units < 1)) {
      setUpstoxError(
        `Upstox requires at least 1 whole NSE share (₹${asset.priceInr.toFixed(2)}). Increase order amount or ensure Upstox equity margin covers at least 1 whole share.`
      );
      return;
    }

    let routeLabel: 'Paper' | 'Upstox Sandbox' | 'Upstox Live' = 'Paper';
    if (isUpstoxMode) {
      try {
        routeLabel = await routeUpstoxOrder(asset.symbol, 'BUY', units, executionMode);
        if (executionMode === 'upstox_live' && upstoxSessionId) {
          void loadUpstoxPortfolio(upstoxSessionId);
        }
      } catch (err) {
        setUpstoxError(err instanceof Error ? err.message : 'Upstox order failed');
        return;
      }
    }

    const spent = Number((units * asset.priceInr).toFixed(2));
    const timeLabel = formatSessionTime(tickIndex * 5);
    const nextCash = Number(Math.max(0, cash - spent).toFixed(2));

    setCash(nextCash);
    setHoldings((prev) => {
      const existing = prev.find((h) => h.symbol === asset.symbol);
      if (existing) {
        const totalUnits = Number((existing.units + units).toFixed(5));
        const weightedAvg = Number(
          ((existing.units * existing.avgBuyPriceInr + spent) / totalUnits).toFixed(2)
        );
        return prev.map((h) =>
          h.symbol === asset.symbol
            ? {
                ...h,
                units: totalUnits,
                avgBuyPriceInr: weightedAvg,
                peakPriceInr: Math.max(h.peakPriceInr, asset.priceInr),
              }
            : h
        );
      }
      return [
        ...prev,
        {
          symbol: asset.symbol,
          displaySymbol: asset.displaySymbol,
          name: asset.name,
          region: asset.region,
          units,
          avgBuyPriceInr: asset.priceInr,
          peakPriceInr: asset.priceInr,
          openedAtTick: tickIndex,
        },
      ];
    });

    const trade: TradeRecord = {
      id: `m-${Date.now()}-${asset.symbol}`,
      timeLabel,
      action: 'BUY',
      symbol: asset.symbol,
      displaySymbol: asset.displaySymbol,
      units,
      priceInr: asset.priceInr,
      amountInr: spent,
      reason: `Manual buy (${routeLabel})`,
      mode: 'Manual',
      brokerRoute: routeLabel,
    };

    setTrades((prev) => [trade, ...prev]);
    setWalletEntries((prev) => [
      {
        id: `w-${trade.id}`,
        timeLabel,
        type: 'TRADE_BUY',
        methodOrSymbol: asset.displaySymbol,
        amountInr: -spent,
        balanceAfterInr: nextCash,
        note: trade.reason,
      },
      ...prev,
    ]);
    setDecisionNote(`Bought ₹${spent.toFixed(2)} of ${asset.displaySymbol} (${routeLabel}).`);
  }

  async function handleManualSell(holding: Holding) {
    const live = assetMap.get(holding.symbol);
    const sellPrice = live?.priceInr ?? holding.avgBuyPriceInr;

    let routeLabel: 'Paper' | 'Upstox Sandbox' | 'Upstox Live' = 'Paper';
    if (executionMode !== 'paper') {
      try {
        routeLabel = await routeUpstoxOrder(
          holding.symbol,
          'SELL',
          holding.units,
          executionMode
        );
        if (executionMode === 'upstox_live' && upstoxSessionId) {
          void loadUpstoxPortfolio(upstoxSessionId);
        }
      } catch (err) {
        setUpstoxError(err instanceof Error ? err.message : 'Upstox sell order failed');
        return;
      }
    }

    const proceeds = Number((holding.units * sellPrice).toFixed(2));
    const cost = holding.units * holding.avgBuyPriceInr;
    const pnl = Number((proceeds - cost).toFixed(2));
    const timeLabel = formatSessionTime(tickIndex * 5);
    const nextCash = Number((cash + proceeds).toFixed(2));

    setCash(nextCash);
    setHoldings((prev) => prev.filter((h) => h.symbol !== holding.symbol));
    if (pnl < 0) {
      setRealizedLossToRecover((prev) => Number((prev + Math.abs(pnl)).toFixed(2)));
    } else {
      setRealizedLossToRecover((prev) => Number(Math.max(0, prev - pnl).toFixed(2)));
    }

    const trade: TradeRecord = {
      id: `m-sell-${Date.now()}-${holding.symbol}`,
      timeLabel,
      action: 'SELL',
      symbol: holding.symbol,
      displaySymbol: holding.displaySymbol,
      units: holding.units,
      priceInr: sellPrice,
      amountInr: proceeds,
      realizedPnlInr: pnl,
      reason: `Manual exit (${routeLabel})`,
      mode: 'Manual',
      brokerRoute: routeLabel,
    };

    setTrades((prev) => [trade, ...prev]);
    setWalletEntries((prev) => [
      {
        id: `w-${trade.id}`,
        timeLabel,
        type: 'TRADE_SELL',
        methodOrSymbol: holding.displaySymbol,
        amountInr: proceeds,
        balanceAfterInr: nextCash,
        note: trade.reason,
      },
      ...prev,
    ]);
    setDecisionNote(`Sold ${holding.displaySymbol} for ₹${proceeds.toFixed(2)} (${routeLabel}).`);
  }

  async function handleSellAllHoldings() {
    for (const h of [...holdings]) {
      await handleManualSell(h);
    }
  }

  async function handleAiAnalyze() {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          capital: config.startingCapital,
          equity: totalEquity,
          cash,
          targetAmount: eveningTargetAmount,
          inRecoveryMode,
          assets,
          holdings,
          news,
        }),
      });
      const data = (await res.json()) as AiAnalysisResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `AI analysis failed (${res.status})`);
      }
      setAiAnalysis(data);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to run AI analysis');
    } finally {
      setAiLoading(false);
    }
  }

  const navItems: Array<{ id: NavView; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'wallet', label: 'Account & Capital' },
    { id: 'upstox', label: 'Upstox Broker' },
    { id: 'markets', label: 'Global & News' },
    { id: 'ledger', label: 'Trade Ledger' },
    { id: 'strategy', label: 'Strategy Rules' },
  ];

  const viewTitleMap: Record<NavView, string> = {
    overview: 'Autonomous Intraday Portfolio',
    wallet: 'Real Upstox Account & Practice Budget',
    upstox: 'Upstox API Connection (Real NSE Orders)',
    markets: 'Global Markets & Live News',
    ledger: 'Executed Trade Ledger',
    strategy: 'Risk & Recovery Rules',
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 lg:shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col justify-between">
        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              ArthaPulse
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
            >
              {mobileMenuOpen ? 'Close' : 'Menu'}
            </button>
          </div>

          <div className={`${mobileMenuOpen ? 'block' : 'hidden'} lg:block space-y-6`}>
            <nav aria-label="Workspace sections" className="space-y-1">
              {navItems.map((item) => {
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            <div className="pt-5 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-500">
                  {executionMode === 'upstox_live'
                    ? 'Upstox Equity Margin'
                    : executionMode === 'upstox_sandbox'
                    ? 'Sandbox Test Margin'
                    : 'Practice Cash (Virtual ₹)'}
                </span>
                <span className="font-mono-tabular font-semibold text-slate-900">
                  ₹{cash.toFixed(2)}
                </span>
              </div>
              <div className="text-[11px] leading-relaxed text-slate-500">
                {upstoxStatus?.connected
                  ? `Connected: ${upstoxStatus.userName ?? 'Upstox'} · Margin ₹${(
                      upstoxPortfolio?.availableMargin ??
                      upstoxStatus.fundsAvailable ??
                      0
                    ).toFixed(2)}`
                  : 'Real NSE orders require Upstox OAuth + real funds in Upstox.'}
              </div>
              <button
                type="button"
                onClick={() => setActiveView(upstoxStatus?.connected ? 'wallet' : 'upstox')}
                className="w-full px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 transition-colors"
              >
                {upstoxStatus?.connected ? 'View Real Upstox Margin' : 'Connect Real Upstox'}
              </button>

              <div className="pt-2 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Evening Target</span>
                  <span className="font-mono-tabular font-medium text-slate-800">
                    +{config.eveningTargetPct}% (₹{eveningTargetAmount.toFixed(0)})
                  </span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={15}
                  step={1}
                  value={config.eveningTargetPct}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, eveningTargetPct: Number(e.target.value) }))
                  }
                  aria-label="Evening profit target percentage"
                  className="w-full accent-teal-700"
                />
              </div>

              <label className="flex items-center justify-between pt-1 cursor-pointer">
                <span className="text-xs font-medium text-slate-700">Auto Loss-Recovery</span>
                <input
                  type="checkbox"
                  checked={config.recoveryModeEnabled}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, recoveryModeEnabled: e.target.checked }))
                  }
                  className="h-4 w-4 accent-teal-700 rounded"
                />
              </label>
            </div>
          </div>
        </div>

        <div className="hidden lg:block p-5 border-t border-slate-200">
          <p className="text-xs leading-relaxed text-slate-500">
            Practice Mode uses virtual ₹ only (no fake UPI/bank deposits). Real-money NSE stock
            purchases require connecting your Upstox Demat account via OAuth with real Upstox funds.
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 flex items-center gap-2">
              <span>ArthaPulse</span>
              <span aria-hidden="true">/</span>
              <span className="text-slate-900 font-medium">{viewTitleMap[activeView]}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href="https://pro.upstox.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Open Upstox Pro
            </a>
            <button
              type="button"
              onClick={() => setIsAutoRunning((v) => !v)}
              className={`px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                isAutoRunning
                  ? 'bg-amber-600 text-white hover:bg-amber-700'
                  : 'bg-teal-700 text-white hover:bg-teal-800'
              }`}
            >
              {isAutoRunning ? 'Pause Auto-Trade' : 'Start Auto-Trade'}
            </button>
            <button
              type="button"
              onClick={() => resetCapital(100)}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Reset Practice ₹100
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* 4-Column KPI Strip */}
          <section
            aria-label="Portfolio summary"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
          >
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-500">
                {executionMode === 'upstox_live'
                  ? 'Active Upstox Capital'
                  : executionMode === 'upstox_sandbox'
                  ? 'Sandbox Capital'
                  : 'Practice Capital (Virtual ₹)'}
              </div>
              <div className="text-2xl font-semibold text-slate-900 font-mono-tabular">
                ₹{totalEquity.toFixed(2)}
              </div>
              <div className="text-xs text-slate-500 font-mono-tabular">
                Cash ₹{cash.toFixed(2)} · Invested ₹{holdingsValue.toFixed(2)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-500">Intraday Net P&amp;L</div>
              <div
                className={`text-2xl font-semibold font-mono-tabular ${
                  netPnl > 0
                    ? 'text-emerald-700'
                    : netPnl < 0
                    ? 'text-red-600'
                    : 'text-slate-900'
                }`}
              >
                {netPnl >= 0 ? '+' : ''}₹{netPnl.toFixed(2)}
              </div>
              <div className="text-xs text-slate-500 font-mono-tabular">
                {netPnl > 0 ? 'Profit' : netPnl < 0 ? 'Drawdown' : 'Breakeven'} ·{' '}
                {netPnlPct >= 0 ? '+' : ''}
                {netPnlPct.toFixed(2)}% vs ₹{config.startingCapital}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-500">Strategy &amp; Recovery</div>
              <div
                className={`text-lg font-semibold ${
                  circuitBreakerTripped
                    ? 'text-red-600'
                    : inRecoveryMode
                    ? 'text-amber-700'
                    : 'text-teal-700'
                }`}
              >
                {circuitBreakerTripped
                  ? 'Guardrail Paused'
                  : inRecoveryMode
                  ? 'Recovery Active'
                  : isAutoRunning
                  ? 'Auto-Trading Active'
                  : 'Paused'}
              </div>
              <div className="text-xs text-slate-500 font-mono-tabular">
                {inRecoveryMode
                  ? `Recovering ₹${realizedLossToRecover.toFixed(2)}`
                  : `Target ₹${eveningTargetAmount.toFixed(2)} · ${winRate}% win`}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-500">Order &amp; Price Mode</div>
              <div className="text-lg font-semibold text-slate-900">
                {executionMode === 'upstox_live'
                  ? 'Upstox Live (Real NSE)'
                  : executionMode === 'upstox_sandbox'
                  ? 'Upstox Sandbox API'
                  : 'Practice (Virtual ₹)'}
              </div>
              <div className="text-xs text-slate-500 font-mono-tabular">
                {priceFeedMode === 'live_poll' && executionMode === 'paper'
                  ? `${feedStatus === 'upstox' ? 'Upstox Quotes' : feedStatus === 'live' ? 'Live Quotes' : 'Fallback Quotes'}${lastMarketSync ? ` · ${lastMarketSync}` : ''}`
                  : executionMode !== 'paper'
                  ? `Real Quote Poll · ${upstoxStatus?.userName ?? 'Upstox'}`
                  : `Fast Practice Sim · ${config.speedMultiplier}x`}
              </div>
            </div>
          </section>

          {upstoxError && (
            <div className="bg-white border border-red-200 rounded-xl p-4 flex items-center justify-between gap-4 text-xs text-red-700">
              <span>{upstoxError}</span>
              <button
                type="button"
                onClick={() => setUpstoxError(null)}
                className="px-2.5 py-1 rounded border border-red-200 hover:bg-red-50 whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeView === 'overview' && (
            <>
              {/* Quick Trade Controls + Active Holdings right at the top */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Live Trade Desk (AI + Manual Buy / Sell)
                    </h2>
                    <p className="text-xs text-slate-500">
                      {decisionNote}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void executeAutoTick(true)}
                      disabled={assets.length === 0 || cash < 5}
                      className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-45 transition-colors whitespace-nowrap"
                    >
                      AI Buy Now
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSellAllHoldings()}
                      disabled={holdings.length === 0}
                      className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-45 transition-colors whitespace-nowrap"
                    >
                      Sell All Open ({holdings.length})
                    </button>
                  </div>
                </div>

                {/* Clear Mode Selector: Practice vs Upstox Real NSE */}
                <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 px-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-medium text-slate-600 mr-1">Execution:</span>
                    {(
                      [
                        { id: 'paper', label: 'Practice (Virtual ₹)' },
                        { id: 'upstox_sandbox', label: 'Upstox Sandbox' },
                        { id: 'upstox_live', label: 'Upstox Live (Real NSE)' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleSelectExecutionMode(m.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                          executionMode === m.id
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-slate-600 mr-1">Prices:</span>
                    <button
                      type="button"
                      onClick={() => setPriceFeedMode('live_poll')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                        priceFeedMode === 'live_poll' || executionMode !== 'paper'
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Live Market Poll (10s)
                    </button>
                    {executionMode === 'paper' && (
                      <button
                        type="button"
                        onClick={() => setPriceFeedMode('fast_sim')}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                          priceFeedMode === 'fast_sim'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        Fast Practice Sim
                      </button>
                    )}
                  </div>
                </div>

                {executionMode === 'paper' && (
                  <div className="text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Practice Mode is active using live market quotes and virtual ₹ (no real NSE orders or bank money).
                    </span>
                    {!upstoxStatus?.connected && (
                      <button
                        type="button"
                        onClick={() => setActiveView('upstox')}
                        className="text-teal-700 font-medium hover:underline whitespace-nowrap"
                      >
                        Connect Upstox for Real NSE Orders
                      </button>
                    )}
                  </div>
                )}

                {/* Quick Manual Buy Bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const picked = assets.find((a) => a.symbol === quickSymbol) ?? assets.find((a) => a.assetClass !== 'Index');
                    if (picked) {
                      void handleManualBuy(picked, Number(quickAmountInr) || 25);
                    }
                  }}
                  className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-200"
                >
                  <select
                    value={quickSymbol}
                    onChange={(e) => setQuickSymbol(e.target.value)}
                    aria-label="Select stock to buy manually"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:border-teal-600"
                  >
                    {assets
                      .filter((a) => a.assetClass !== 'Index')
                      .map((a) => (
                        <option key={a.symbol} value={a.symbol}>
                          {a.displaySymbol} ({a.region}) — ₹{a.priceInr.toFixed(2)}
                        </option>
                      ))}
                  </select>
                  <div className="flex items-center gap-1">
                    {['15', '25', '50'].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setQuickAmountInr(amt)}
                        className={`px-2.5 py-1.5 text-xs font-mono-tabular rounded-md border transition-colors ${
                          quickAmountInr === amt
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        ₹{amt}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={5}
                    step="5"
                    value={quickAmountInr}
                    onChange={(e) => setQuickAmountInr(e.target.value)}
                    aria-label="Manual buy amount in INR"
                    className="w-24 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-mono-tabular text-slate-900 focus:outline-none focus:border-teal-600"
                  />
                  <button
                    type="submit"
                    disabled={cash < 5 || assets.length === 0}
                    className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    Buy Stock Now
                  </button>
                </form>

                {holdings.length === 0 ? (
                  <p className="text-sm text-slate-500 py-2">
                    No open positions right now. Click AI Buy Now or Buy Stock Now above.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="py-2 font-medium">Stock</th>
                          <th className="py-2 font-medium text-right">Units</th>
                          <th className="py-2 font-medium text-right">Buy Price</th>
                          <th className="py-2 font-medium text-right">Live Price</th>
                          <th className="py-2 font-medium text-right">Unrealized P&amp;L</th>
                          <th className="py-2 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {holdings.map((h) => {
                          const live = assetMap.get(h.symbol);
                          const curr = live?.priceInr ?? h.avgBuyPriceInr;
                          const pnl = (curr - h.avgBuyPriceInr) * h.units;
                          const pnlPct = ((curr - h.avgBuyPriceInr) / h.avgBuyPriceInr) * 100;
                          return (
                            <tr key={h.symbol} className="h-11 hover:bg-slate-50">
                              <td className="py-2 pr-4">
                                <span className="font-semibold text-slate-900">
                                  {h.displaySymbol}
                                </span>
                                <span className="text-xs text-slate-500 ml-2">{h.region}</span>
                              </td>
                              <td className="py-2 text-right font-mono-tabular text-slate-700">
                                {h.units.toFixed(4)}
                              </td>
                              <td className="py-2 text-right font-mono-tabular text-slate-700">
                                ₹{h.avgBuyPriceInr.toFixed(2)}
                              </td>
                              <td className="py-2 text-right font-mono-tabular text-slate-900">
                                ₹{curr.toFixed(2)}
                              </td>
                              <td
                                className={`py-2 text-right font-mono-tabular font-medium ${
                                  pnl >= 0 ? 'text-emerald-700' : 'text-red-600'
                                }`}
                              >
                                {pnl >= 0 ? '+' : ''}₹{pnl.toFixed(2)} ({pnlPct >= 0 ? '+' : ''}
                                {pnlPct.toFixed(2)}%)
                              </td>
                              <td className="py-2 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {h.region === 'India' && (
                                    <a
                                      href="https://pro.upstox.com/"
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                                    >
                                      Upstox
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void handleManualSell(h)}
                                    className="px-3 py-1 text-xs font-medium rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                                  >
                                    Sell
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* AI Deep Research Dossier (Pre-Buy & Pre-Sell Decision Checks) */}
              <section
                aria-label="AI Deep Research Log"
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      AI Deep Research Log (Pre-Buy &amp; Pre-Sell Analysis)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Multi-factor checks (SMA trend, RSI-14, volatility, global cue, matched news) evaluated before every Buy, Hold, or Sell.
                    </p>
                  </div>
                  <span className="text-xs font-mono-tabular text-slate-500">
                    {researchDossiers.length} checks logged
                  </span>
                </div>

                {researchDossiers.length === 0 ? (
                  <p className="text-xs text-slate-500 py-1">
                    Running initial deep scan across NSE, global markets, and live headlines...
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {researchDossiers.slice(0, 8).map((doc) => (
                      <div key={doc.id} className="py-2.5 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-semibold font-mono-tabular ${
                                doc.action === 'BUY'
                                  ? 'text-teal-700'
                                  : doc.action === 'SELL'
                                  ? 'text-amber-700'
                                  : 'text-slate-700'
                              }`}
                            >
                              {doc.action} · {doc.displaySymbol}
                            </span>
                            <span className="text-slate-500">
                              {doc.trendLabel} · Vol {doc.volatilityPct}% · Score {doc.technicalScore}
                            </span>
                          </div>
                          <span className="font-mono-tabular text-slate-400">{doc.timeLabel}</span>
                        </div>
                        <p className="text-xs text-slate-800">{doc.verdictSummary}</p>
                        <div className="text-[11px] text-slate-500">
                          {doc.globalAlignment} · {doc.newsAlignment}
                          {doc.matchedHeadline ? ` — "${doc.matchedHeadline}"` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Separate Global Market Pulse Strip */}
              <section
                aria-label="Global markets pulse"
                className="bg-white border border-slate-200 rounded-xl p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Global Market Watch (Separate Macro Signal)
                  </h2>
                  <span className="text-xs text-slate-500 font-mono-tabular">
                    {macroBias.summary} · USD/INR ₹{usdInr.toFixed(2)}
                  </span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {globalHighlights.map((g) => (
                    <div
                      key={g.symbol}
                      className="border border-slate-200 rounded-lg px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {g.displaySymbol}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular">
                          ${g.nativePrice.toFixed(2)}
                        </div>
                      </div>
                      <div
                        className={`text-xs font-semibold font-mono-tabular ${
                          g.changePct >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {g.changePct >= 0 ? '+' : ''}
                        {g.changePct.toFixed(2)}%
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Chart + AI Market & News Analyst */}
              <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Intraday Capital Curve
                      </h2>
                      <p className="text-xs text-slate-500">{decisionNote}</p>
                    </div>
                    {priceFeedMode === 'fast_sim' && executionMode === 'paper' ? (
                      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                        {([1, 5, 15] as const).map((spd) => (
                          <button
                            key={spd}
                            type="button"
                            onClick={() =>
                              setConfig((prev) => ({ ...prev, speedMultiplier: spd }))
                            }
                            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors font-mono-tabular whitespace-nowrap ${
                              config.speedMultiplier === spd
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {spd}x
                          </button>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs font-mono-tabular text-slate-500">
                        Live Quote Sync (10s)
                      </span>
                    )}
                  </div>

                  <EquityChart
                    points={equityHistory}
                    startingCapital={config.startingCapital}
                    targetAmount={eveningTargetAmount}
                  />
                </div>

                {/* AI Analyst reading NSE + Global + Live News */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-semibold text-slate-900">
                        AI Stock &amp; News Brain
                      </h2>
                      <span className="text-xs text-slate-500 whitespace-nowrap">
                        {aiAnalysis?.engine ?? 'Built-in Quant AI'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">
                      Built-in AI evaluates NSE stocks, separate Global markets, and live news with
                      zero API keys required, sizing orders automatically from your active capital.
                    </p>

                    {aiAnalysis && (
                      <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
                        <div className="flex items-center justify-between text-slate-500">
                          <span>Bias: {aiAnalysis.marketBias}</span>
                          <span className="font-mono-tabular font-semibold text-slate-900">
                            {aiAnalysis.recommendedAction} {aiAnalysis.targetSymbol}
                          </span>
                        </div>
                        {aiAnalysis.globalCue && (
                          <p className="text-slate-600">Global: {aiAnalysis.globalCue}</p>
                        )}
                        {aiAnalysis.newsImpact && (
                          <p className="text-slate-600">News: {aiAnalysis.newsImpact}</p>
                        )}
                        <p className="text-slate-800 leading-relaxed">
                          {aiAnalysis.confidenceNote}
                        </p>
                        <p className="text-slate-500 leading-relaxed">{aiAnalysis.riskNote}</p>
                      </div>
                    )}

                    {aiError && (
                      <div className="pt-3 border-t border-slate-200 text-xs text-red-600 leading-relaxed">
                        {aiError}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => void handleAiAnalyze()}
                      disabled={aiLoading || assets.length === 0}
                      className="w-full px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors"
                    >
                      {aiLoading ? 'Analyzing Stocks, Global & News...' : 'Analyze Stocks + News with AI'}
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void loadMarkets(false)}
                        disabled={marketsLoading}
                        className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
                      >
                        Refresh Quotes
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadNews()}
                        disabled={newsLoading}
                        className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
                      >
                        Refresh News
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            </>
          )}

          {/* Account & Capital View (Real Upstox Margin + Practice Budget) */}
          {activeView === 'wallet' && (
            <section className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                  <div className="space-y-2">
                    <h2 className="text-base font-semibold text-slate-900">
                      Real Money (Upstox Demat)
                    </h2>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      This app never collects UPI/bank payments or fakes real-money deposits. Real
                      NSE orders use the actual funds inside your connected Upstox account.
                    </p>
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Upstox Session</span>
                        <span
                          className={`font-medium ${
                            upstoxStatus?.connected ? 'text-emerald-700' : 'text-slate-700'
                          }`}
                        >
                          {upstoxStatus?.connected
                            ? `Connected (${upstoxStatus.userName ?? 'Upstox'})`
                            : 'Not Connected'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Real Equity Margin</span>
                        <span className="font-mono-tabular font-semibold text-slate-900">
                          {upstoxStatus?.connected
                            ? `₹${(
                                upstoxPortfolio?.availableMargin ??
                                upstoxStatus.fundsAvailable ??
                                0
                              ).toFixed(2)}`
                            : 'Connect Upstox'}
                        </span>
                      </div>
                    </div>
                    {upstoxStatus?.connected ? (
                      <button
                        type="button"
                        onClick={() => void loadUpstoxPortfolio(upstoxSessionId)}
                        disabled={upstoxPortfolioLoading}
                        className="w-full px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors"
                      >
                        {upstoxPortfolioLoading ? 'Syncing Upstox...' : 'Sync Real Upstox Portfolio'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveView('upstox')}
                        className="w-full px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
                      >
                        Go to Upstox Setup
                      </button>
                    )}
                  </div>

                  <div className="border-t border-slate-200 pt-4 space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Virtual Practice Budget (No Real Money)
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Configure a virtual test budget strictly for Practice Mode testing.
                      </p>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[100, 500, 1000, 5000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setPracticeBudgetInput(String(amt))}
                          className="px-2 py-1.5 text-xs font-mono-tabular rounded-md border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100"
                        >
                          ₹{amt}
                        </button>
                      ))}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const amt = Number(practiceBudgetInput);
                        if (Number.isFinite(amt) && amt >= 10) {
                          resetCapital(amt);
                        }
                      }}
                      className="space-y-2"
                    >
                      <input
                        type="number"
                        min={10}
                        step="10"
                        value={practiceBudgetInput}
                        onChange={(e) => setPracticeBudgetInput(e.target.value)}
                        aria-label="Virtual practice budget in INR"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono-tabular text-slate-900 focus:outline-none focus:border-teal-600"
                      />
                      <button
                        type="submit"
                        className="w-full px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-800 text-xs font-medium hover:bg-slate-50 transition-colors"
                      >
                        Set Virtual Practice Budget (₹{Number(practiceBudgetInput) || 0})
                      </button>
                    </form>
                    {practiceNotice && (
                      <p className="text-xs text-teal-700 leading-relaxed">{practiceNotice}</p>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-2 space-y-6">
                  {/* Real Upstox Positions & Orders */}
                  {upstoxStatus?.connected && (
                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h2 className="text-base font-semibold text-slate-900">
                          Real Upstox Positions &amp; Orders
                        </h2>
                        <span className="text-xs font-mono-tabular text-slate-500">
                          {upstoxPortfolio?.positions.length ?? 0} positions ·{' '}
                          {upstoxPortfolio?.orders.length ?? 0} orders
                        </span>
                      </div>

                      {(!upstoxPortfolio ||
                        (upstoxPortfolio.positions.length === 0 &&
                          upstoxPortfolio.orders.length === 0)) ? (
                        <p className="text-xs text-slate-500">
                          No open short-term positions or intraday orders found on your Upstox
                          account today.
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="border-b border-slate-200 text-xs text-slate-500">
                                <th className="py-2 font-medium">Type</th>
                                <th className="py-2 font-medium">Symbol</th>
                                <th className="py-2 font-medium text-right">Qty</th>
                                <th className="py-2 font-medium text-right">Avg Price</th>
                                <th className="py-2 font-medium text-right">Status / P&amp;L</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                              {upstoxPortfolio.positions.map((pos, idx) => (
                                <tr key={`pos-${idx}`} className="h-9">
                                  <td className="py-1.5 font-semibold text-teal-700">POSITION</td>
                                  <td className="py-1.5 font-medium text-slate-900">
                                    {pos.tradingsymbol || pos.instrument_token}
                                  </td>
                                  <td className="py-1.5 text-right font-mono-tabular">
                                    {pos.quantity ?? 0}
                                  </td>
                                  <td className="py-1.5 text-right font-mono-tabular">
                                    ₹{(pos.average_price ?? 0).toFixed(2)}
                                  </td>
                                  <td className="py-1.5 text-right font-mono-tabular">
                                    ₹{(pos.pnl ?? 0).toFixed(2)}
                                  </td>
                                </tr>
                              ))}
                              {upstoxPortfolio.orders.map((ord, idx) => (
                                <tr key={`ord-${ord.order_id ?? idx}`} className="h-9">
                                  <td className="py-1.5 font-semibold text-slate-700">
                                    {ord.transaction_type || 'ORDER'}
                                  </td>
                                  <td className="py-1.5 font-medium text-slate-900">
                                    {ord.tradingsymbol}
                                  </td>
                                  <td className="py-1.5 text-right font-mono-tabular">
                                    {ord.quantity ?? 0}
                                  </td>
                                  <td className="py-1.5 text-right font-mono-tabular">
                                    ₹{(ord.average_price ?? 0).toFixed(2)}
                                  </td>
                                  <td className="py-1.5 text-right text-slate-600">
                                    {ord.status || 'submitted'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-semibold text-slate-900">Capital Ledger</h2>
                      <span className="text-xs text-slate-500 font-mono-tabular">
                        Available ₹{cash.toFixed(2)} · Total Equity ₹{totalEquity.toFixed(2)}
                      </span>
                    </div>
                    <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-xs text-slate-500">
                            <th className="py-2 font-medium">Time</th>
                            <th className="py-2 font-medium">Type</th>
                            <th className="py-2 font-medium">Source / Stock</th>
                            <th className="py-2 font-medium text-right">Amount</th>
                            <th className="py-2 font-medium text-right">Balance</th>
                            <th className="py-2 font-medium">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {walletEntries.map((entry) => (
                            <tr key={entry.id} className="h-10 hover:bg-slate-50">
                              <td className="py-2 pr-3 text-xs font-mono-tabular text-slate-500 whitespace-nowrap">
                                {entry.timeLabel}
                              </td>
                              <td className="py-2 pr-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                                {entry.type}
                              </td>
                              <td className="py-2 pr-3 text-xs font-medium text-slate-900 whitespace-nowrap">
                                {entry.methodOrSymbol}
                              </td>
                              <td
                                className={`py-2 pr-3 text-right font-mono-tabular font-medium whitespace-nowrap ${
                                  entry.amountInr >= 0 ? 'text-emerald-700' : 'text-slate-900'
                                }`}
                              >
                                {entry.amountInr >= 0 ? '+' : '-'}₹
                                {Math.abs(entry.amountInr).toFixed(2)}
                              </td>
                              <td className="py-2 pr-3 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                                ₹{entry.balanceAfterInr.toFixed(2)}
                              </td>
                              <td className="py-2 text-xs text-slate-500">{entry.note}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Upstox API Broker View */}
          {activeView === 'upstox' && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Upstox API v2 Integration (Real NSE Orders)
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    To buy and sell real NSE shares with real money, add `UPSTOX_API_KEY`,
                    `UPSTOX_API_SECRET`, and `APP_URL` in Settings &gt; Secrets, set the Redirect
                    URL in your Upstox Developer App, and connect via OAuth below.
                  </p>
                </div>

                <div className="space-y-2 text-xs border-t border-slate-200 pt-3">
                  <div className="flex justify-between">
                    <span className="text-slate-500">OAuth Credentials</span>
                    <span className="font-medium text-slate-900">
                      {upstoxStatus?.oauthConfigured ? 'Configured' : 'Not configured in Secrets'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Sandbox Token</span>
                    <span className="font-medium text-slate-900">
                      {upstoxStatus?.sandboxConfigured ? 'Configured' : 'Not configured'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Session Status</span>
                    <span
                      className={`font-medium ${
                        upstoxStatus?.connected ? 'text-emerald-700' : 'text-slate-600'
                      }`}
                    >
                      {upstoxStatus?.connected
                        ? `Connected (${upstoxStatus.userName ?? 'Upstox'})`
                        : 'Disconnected'}
                    </span>
                  </div>
                  {upstoxStatus?.connected && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Upstox Equity Margin</span>
                      <span className="font-mono-tabular font-semibold text-slate-900">
                        ₹{(
                          upstoxPortfolio?.availableMargin ??
                          upstoxStatus.fundsAvailable ??
                          0
                        ).toFixed(2)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  {!upstoxStatus?.connected ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleConnectUpstox()}
                        className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors"
                      >
                        Prepare Upstox OAuth Link
                      </button>
                      {upstoxAuthUrl && (
                        <a
                          href={upstoxAuthUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors"
                        >
                          Open Upstox Official Login (Full URL)
                        </a>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void loadUpstoxPortfolio(upstoxSessionId)}
                        disabled={upstoxPortfolioLoading}
                        className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                      >
                        {upstoxPortfolioLoading ? 'Syncing...' : 'Sync Portfolio & Margin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDisconnectUpstox()}
                        className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
                      >
                        Disconnect Upstox
                      </button>
                    </>
                  )}
                </div>

                <div className="border-t border-slate-200 pt-3 space-y-2">
                  <div className="text-xs font-medium text-slate-700">
                    Direct Upstox Full URLs (No Iframe Embed)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href="https://pro.upstox.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-md border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 hover:bg-slate-100"
                    >
                      https://pro.upstox.com/
                    </a>
                    <a
                      href="https://account.upstox.com/developer/apps"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-md border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 hover:bg-slate-100"
                    >
                      https://account.upstox.com/developer/apps
                    </a>
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-3 space-y-2">
                  <div className="text-xs font-medium text-slate-700">
                    Upstox App Redirect URLs (Dev &amp; Shared)
                  </div>
                  <div className="text-xs font-mono-tabular text-slate-600 break-all bg-slate-50 border border-slate-200 rounded-md p-2">
                    {upstoxStatus?.callbackUrl ??
                      'https://ais-dev-kl32w5f6opsn3h6wogewaw-110169053172.asia-east1.run.app/auth/upstox/callback'}
                  </div>
                  <div className="text-xs font-mono-tabular text-slate-600 break-all bg-slate-50 border border-slate-200 rounded-md p-2">
                    https://ais-pre-kl32w5f6opsn3h6wogewaw-110169053172.asia-east1.run.app/auth/upstox/callback
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Order Execution Routing
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Choose between Practice Mode (virtual ₹ only) or real integer NSE intraday
                    orders routed directly to Upstox API v2.
                  </p>
                </div>

                <div className="space-y-2">
                  {(
                    [
                      {
                        id: 'paper',
                        title: 'Practice Mode (Virtual ₹ — No Real Money)',
                        desc: 'Tests AI decisions against live quotes without placing broker orders.',
                      },
                      {
                        id: 'upstox_sandbox',
                        title: 'Upstox Sandbox API',
                        desc: 'Sends test NSE intraday orders to api-sandbox.upstox.com using UPSTOX_SANDBOX_TOKEN.',
                      },
                      {
                        id: 'upstox_live',
                        title: 'Upstox Live Intraday (Real Broker & Real Money)',
                        desc: 'Places real NSE MARKET Intraday (product: I) orders via your connected Upstox session.',
                      },
                    ] as const
                  ).map((opt) => {
                    const disabled =
                      (opt.id === 'upstox_sandbox' && !upstoxStatus?.sandboxConfigured) ||
                      (opt.id === 'upstox_live' && !upstoxStatus?.connected);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSelectExecutionMode(opt.id)}
                        className={`w-full text-left p-3 rounded-lg border transition-colors ${
                          executionMode === opt.id
                            ? 'border-teal-700 bg-teal-50/40'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        } disabled:opacity-50 disabled:cursor-not-allowed`}
                      >
                        <div className="text-xs font-semibold text-slate-900">{opt.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* Global & News + Market Scanner */}
          {(activeView === 'overview' || activeView === 'markets') && (
            <>
              {/* Live Market News Feed */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Live Market News Feed (India &amp; Global)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Headlines scanned automatically by the AI before choosing stocks.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadNews()}
                    disabled={newsLoading}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {newsLoading ? 'Loading...' : 'Refresh News'}
                  </button>
                </div>

                {newsError && <p className="text-xs text-red-600">{newsError}</p>}

                {news.length === 0 && !newsLoading ? (
                  <p className="text-xs text-slate-500 py-2">
                    No news headlines loaded yet. Click Refresh News to retry.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {(activeView === 'overview' ? news.slice(0, 5) : news).map((item) => (
                      <div
                        key={item.id}
                        className="py-2.5 flex flex-wrap items-baseline justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          {item.link ? (
                            <a
                              href={item.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm font-medium text-slate-900 hover:underline"
                            >
                              {item.title}
                            </a>
                          ) : (
                            <span className="text-sm font-medium text-slate-900">
                              {item.title}
                            </span>
                          )}
                          <div className="text-xs text-slate-500 mt-0.5">
                            {item.source} · {item.region}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-medium whitespace-nowrap ${
                            item.sentiment === 'Positive'
                              ? 'text-emerald-700'
                              : item.sentiment === 'Negative'
                              ? 'text-red-600'
                              : 'text-slate-500'
                          }`}
                        >
                          {item.sentiment}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Market Scanner Table */}
              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      NSE (Upstox) &amp; Global Instruments
                    </h2>
                    <p className="text-xs text-slate-500 font-mono-tabular">
                      Includes sub-₹100 NSE stocks (NHPC, GOLDBEES) for ₹100 live intraday sizing
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      {(['All', 'India', 'Global'] as const).map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setRegionFilter(tab)}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            regionFilter === tab
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tab}
                        </button>
                      ))}
                    </div>
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter symbol..."
                      aria-label="Filter market symbols"
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
                    />
                  </div>
                </div>

                {marketsError && <div className="text-xs text-red-600 py-2">{marketsError}</div>}

                {marketsLoading && assets.length === 0 ? (
                  <div className="space-y-2 py-2">
                    {[1, 2, 3, 4].map((row) => (
                      <div key={row} className="h-10 rounded bg-slate-100" />
                    ))}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="py-2 font-medium">Instrument</th>
                          <th className="py-2 font-medium">Market</th>
                          <th className="py-2 font-medium text-right">Price (₹)</th>
                          <th className="py-2 font-medium text-right">Change</th>
                          <th className="py-2 font-medium text-right">RSI (14)</th>
                          <th className="py-2 font-medium">Signal</th>
                          <th className="py-2 font-medium text-right">Order</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {filteredAssets.map((asset) => {
                          const isHeld = holdings.some((h) => h.symbol === asset.symbol);
                          const isIndex = asset.assetClass === 'Index';
                          return (
                            <tr key={asset.symbol} className="h-11 hover:bg-slate-50">
                              <td className="py-2 pr-4">
                                <div className="font-semibold text-slate-900">
                                  {asset.displaySymbol}
                                </div>
                                <div className="text-xs text-slate-500 truncate max-w-[180px]">
                                  {asset.name}
                                </div>
                              </td>
                              <td className="py-2 text-xs text-slate-600">
                                {asset.region} · {asset.assetClass}
                              </td>
                              <td className="py-2 text-right font-mono-tabular text-slate-900">
                                <div>₹{asset.priceInr.toFixed(2)}</div>
                                {asset.currency === 'USD' && (
                                  <div className="text-[11px] text-slate-400">
                                    ${asset.nativePrice.toFixed(2)}
                                  </div>
                                )}
                              </td>
                              <td
                                className={`py-2 text-right font-mono-tabular font-medium ${
                                  asset.changePct >= 0 ? 'text-emerald-700' : 'text-red-600'
                                }`}
                              >
                                {asset.changePct >= 0 ? '+' : ''}
                                {asset.changePct.toFixed(2)}%
                              </td>
                              <td className="py-2 text-right font-mono-tabular text-slate-700">
                                {asset.rsi.toFixed(1)}
                              </td>
                              <td className="py-2 text-xs font-medium">
                                <span
                                  className={
                                    asset.signal === 'Buy Setup'
                                      ? 'text-emerald-700'
                                      : asset.signal === 'Overbought'
                                      ? 'text-amber-700'
                                      : 'text-slate-500'
                                  }
                                >
                                  {asset.signal}
                                </span>
                              </td>
                              <td className="py-2 text-right">
                                {isIndex ? (
                                  <span className="text-xs text-slate-400">Index</span>
                                ) : (
                                  <div className="inline-flex items-center gap-1.5">
                                    {asset.region === 'India' && (
                                      <a
                                        href="https://pro.upstox.com/"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                                      >
                                        Upstox
                                      </a>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => void handleManualBuy(asset)}
                                      disabled={cash < 5}
                                      className="px-3 py-1 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                                    >
                                      {isHeld ? 'Add ₹' : 'Buy ₹'}
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}

          {/* Trade Ledger */}
          {(activeView === 'overview' || activeView === 'ledger') && (
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Trade Execution Ledger</h2>
                <span className="text-xs text-slate-500 font-mono-tabular">
                  {trades.length} executions
                </span>
              </div>

              {trades.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">
                  No trades executed yet. Keep Auto-Trade active to watch the AI scan NSE, global
                  markets, and news before placing orders.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-2 font-medium">Time</th>
                        <th className="py-2 font-medium">Side</th>
                        <th className="py-2 font-medium">Stock</th>
                        <th className="py-2 font-medium text-right">Amount (₹)</th>
                        <th className="py-2 font-medium text-right">P&amp;L</th>
                        <th className="py-2 font-medium">Strategy Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {(activeView === 'overview' ? trades.slice(0, 8) : trades).map((t) => (
                        <tr key={t.id} className="h-10 hover:bg-slate-50">
                          <td className="py-2 pr-3 text-xs font-mono-tabular text-slate-500 whitespace-nowrap">
                            {t.timeLabel}
                          </td>
                          <td
                            className={`py-2 pr-3 text-xs font-semibold font-mono-tabular whitespace-nowrap ${
                              t.action === 'BUY' ? 'text-teal-700' : 'text-slate-900'
                            }`}
                          >
                            {t.action} · {t.mode}
                            {t.brokerRoute ? ` (${t.brokerRoute})` : ''}
                          </td>
                          <td className="py-2 pr-3 font-medium text-slate-900 whitespace-nowrap">
                            {t.displaySymbol}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                            ₹{t.amountInr.toFixed(2)}
                          </td>
                          <td
                            className={`py-2 pr-3 text-right font-mono-tabular font-medium whitespace-nowrap ${
                              typeof t.realizedPnlInr !== 'number'
                                ? 'text-slate-400'
                                : t.realizedPnlInr >= 0
                                ? 'text-emerald-700'
                                : 'text-red-600'
                            }`}
                          >
                            {typeof t.realizedPnlInr === 'number'
                              ? `${t.realizedPnlInr >= 0 ? '+' : ''}₹${t.realizedPnlInr.toFixed(2)}`
                              : '—'}
                          </td>
                          <td className="py-2 text-xs text-slate-600">{t.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Strategy Rules */}
          {activeView === 'strategy' && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Autonomous Intraday &amp; Loss-Recovery Rules
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Configure how the AI manages your ₹{config.startingCapital} wallet, when it books
                  intraday profit, and how it limits downside risk.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium text-slate-800">Take-Profit Target per Trade</span>
                    <span className="font-mono-tabular text-teal-700 font-semibold">
                      +{config.takeProfitPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={5}
                    step={0.2}
                    value={config.takeProfitPct}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, takeProfitPct: Number(e.target.value) }))
                    }
                    className="w-full accent-teal-700"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium text-slate-800">Stop-Loss Protection</span>
                    <span className="font-mono-tabular text-red-600 font-semibold">
                      -{config.stopLossPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={4}
                    step={0.2}
                    value={config.stopLossPct}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, stopLossPct: Number(e.target.value) }))
                    }
                    className="w-full accent-teal-700"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium text-slate-800">Daily Max Drawdown Guardrail</span>
                    <span className="font-mono-tabular text-slate-900 font-semibold">
                      -{config.maxDailyLossPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={3}
                    max={20}
                    step={1}
                    value={config.maxDailyLossPct}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, maxDailyLossPct: Number(e.target.value) }))
                    }
                    className="w-full accent-teal-700"
                  />
                </div>

                <div className="space-y-2">
                  <div className="text-sm font-medium text-slate-800">
                    Global + News + Recovery Logic
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Every cycle combines NSE stock RSI/momentum, global index bias (S&amp;P 500,
                    NASDAQ, Gold), and live RSS news sentiment. When Recovery Mode is active,
                    position size narrows to 34% and stop-losses tighten to protect capital.
                  </p>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
