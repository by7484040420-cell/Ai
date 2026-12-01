import type {
  Holding,
  MarketAsset,
  NewsItem,
  StockResearchDossier,
  StrategyConfig,
  TradeRecord,
} from '../types/trading.ts';

export function calculateRsi(prices: number[], period = 14): number {
  if (prices.length < 3) return 50;
  const slice = prices.slice(-Math.min(prices.length, period + 1));
  let gains = 0;
  let losses = 0;
  for (let i = 1; i < slice.length; i++) {
    const diff = slice[i] - slice[i - 1];
    if (diff > 0) gains += diff;
    else losses += Math.abs(diff);
  }
  if (losses === 0) return gains > 0 ? 74 : 50;
  if (gains === 0) return 26;
  const rs = gains / losses;
  return Number((100 - 100 / (1 + rs)).toFixed(1));
}

export function calculateMomentumPct(prices: number[]): number {
  if (prices.length < 4) return 0;
  const recent = prices[prices.length - 1];
  const prev = prices[Math.max(0, prices.length - 5)];
  if (prev <= 0) return 0;
  return Number((((recent - prev) / prev) * 100).toFixed(2));
}

export function computeTrendAndVolatility(prices: number[]): {
  trendLabel: 'Uptrend' | 'Consolidation' | 'Downtrend';
  smaShort: number;
  smaLong: number;
  volatilityPct: number;
} {
  if (prices.length === 0) {
    return { trendLabel: 'Consolidation', smaShort: 0, smaLong: 0, volatilityPct: 0 };
  }
  const shortSlice = prices.slice(-Math.min(5, prices.length));
  const longSlice = prices.slice(-Math.min(14, prices.length));
  const smaShort = shortSlice.reduce((s, p) => s + p, 0) / shortSlice.length;
  const smaLong = longSlice.reduce((s, p) => s + p, 0) / longSlice.length;

  const minP = Math.min(...longSlice);
  const maxP = Math.max(...longSlice);
  const volatilityPct = smaLong > 0 ? Number((((maxP - minP) / smaLong) * 100).toFixed(2)) : 0;

  let trendLabel: 'Uptrend' | 'Consolidation' | 'Downtrend' = 'Consolidation';
  if (smaLong > 0) {
    const spreadPct = ((smaShort - smaLong) / smaLong) * 100;
    if (spreadPct > 0.12) trendLabel = 'Uptrend';
    else if (spreadPct < -0.15) trendLabel = 'Downtrend';
  }

  return {
    trendLabel,
    smaShort: Number(smaShort.toFixed(2)),
    smaLong: Number(smaLong.toFixed(2)),
    volatilityPct,
  };
}

const SECTOR_KEYWORDS: Record<string, string[]> = {
  'NHPC.NS': ['nhpc', 'power', 'hydro', 'energy', 'psu', 'nse', 'nifty', 'sensex'],
  'GOLDBEES.NS': ['gold', 'bullion', 'safe haven', 'etf', 'rbi', 'rate'],
  'RELIANCE.NS': ['reliance', 'jio', 'oil', 'energy', 'nifty', 'sensex'],
  'TCS.NS': ['tcs', 'tata', 'it', 'software', 'nasdaq', 'tech', 'ai'],
  'HDFCBANK.NS': ['hdfc', 'bank', 'rbi', 'credit', 'nifty', 'finance'],
  'INFY.NS': ['infosys', 'infy', 'it', 'software', 'nasdaq', 'tech', 'ai'],
  'TATAMOTORS.NS': ['tata', 'motors', 'auto', 'ev', 'nifty'],
  NVDA: ['nvidia', 'nvda', 'ai', 'chip', 'semiconductor', 'nasdaq', 'tech'],
  AAPL: ['apple', 'aapl', 'iphone', 'tech', 'nasdaq'],
  MSFT: ['microsoft', 'msft', 'cloud', 'ai', 'tech', 'nasdaq'],
  TSLA: ['tesla', 'tsla', 'ev', 'auto', 'musk'],
  'GC=F': ['gold', 'bullion', 'fed', 'rate', 'inflation'],
};

export function matchStockAndSectorNews(
  asset: MarketAsset,
  news: NewsItem[]
): {
  score: number;
  label: string;
  matchedHeadline: string | null;
} {
  if (news.length === 0) {
    return { score: 0, label: 'No live headlines', matchedHeadline: null };
  }

  const terms = SECTOR_KEYWORDS[asset.symbol] ?? [
    asset.displaySymbol.toLowerCase(),
    asset.name.toLowerCase().split(' ')[0],
  ];

  let score = 0;
  let matchedHeadline: string | null = null;
  let regionPos = 0;
  let regionNeg = 0;

  for (const item of news) {
    const lower = item.title.toLowerCase();
    const isMatch = terms.some((t) => lower.includes(t));
    if (isMatch) {
      if (!matchedHeadline) matchedHeadline = item.title;
      if (item.sentiment === 'Positive') score += 2;
      else if (item.sentiment === 'Negative') score -= 2;
    }
    if (item.region === asset.region || asset.region === 'India') {
      if (item.sentiment === 'Positive') regionPos += 1;
      else if (item.sentiment === 'Negative') regionNeg += 1;
    }
  }

  if (score === 0) {
    score = regionPos > regionNeg ? 1 : regionNeg > regionPos ? -1 : 0;
    if (!matchedHeadline && news[0]) {
      matchedHeadline = news[0].title;
    }
  }

  const label =
    score >= 2
      ? 'Strong Positive News'
      : score > 0
      ? 'Mild Positive News'
      : score <= -2
      ? 'Negative Stock/Sector News'
      : score < 0
      ? 'Cautious Macro News'
      : 'Neutral Headlines';

  return { score, label, matchedHeadline };
}

export function enrichAssetMetrics(
  asset: Omit<MarketAsset, 'rsi' | 'momentumPct' | 'signal'>
): MarketAsset {
  const rsi = calculateRsi(asset.historyInr);
  const momentumPct = calculateMomentumPct(asset.historyInr);
  let signal: MarketAsset['signal'] = 'Watch';
  if ((rsi >= 36 && rsi <= 62 && momentumPct > 0.08) || rsi < 33) {
    signal = 'Buy Setup';
  } else if (rsi > 70) {
    signal = 'Overbought';
  }
  return {
    ...asset,
    rsi,
    momentumPct,
    signal,
  };
}

export function stepMarketTick(assets: MarketAsset[], usdInr: number): MarketAsset[] {
  return assets.map((asset) => {
    const last = asset.priceInr;
    const prevMomentum = asset.momentumPct;
    const drift = prevMomentum > 0.1 ? 0.0014 : prevMomentum < -0.2 ? 0.0007 : 0.0003;
    const randomShock = (Math.random() - 0.48) * 0.014;
    const nextPriceInr = Math.max(1, Number((last * (1 + drift + randomShock)).toFixed(2)));
    const nextNative =
      asset.currency === 'USD' ? Number((nextPriceInr / usdInr).toFixed(2)) : nextPriceInr;

    const baseStart = asset.historyInr[0] || last;
    const nextChangePct = Number((((nextPriceInr - baseStart) / baseStart) * 100).toFixed(2));
    const nextHistory = [...asset.historyInr.slice(-29), nextPriceInr];

    return enrichAssetMetrics({
      ...asset,
      nativePrice: nextNative,
      priceInr: nextPriceInr,
      changePct: nextChangePct,
      historyInr: nextHistory,
    });
  });
}

export function formatSessionTime(minuteOffset: number): string {
  const totalMinutes = 9 * 60 + 15 + minuteOffset;
  const wrapped = totalMinutes % (24 * 60);
  const hours = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${String(displayHour).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${suffix}`;
}

export function computeGlobalAndNewsBias(assets: MarketAsset[], news: NewsItem[]): {
  globalAvgPct: number;
  newsScore: number;
  summary: string;
} {
  const globalAssets = assets.filter((a) => a.region === 'Global');
  const globalAvgPct =
    globalAssets.length > 0
      ? Number(
          (
            globalAssets.reduce((sum, a) => sum + a.changePct, 0) / globalAssets.length
          ).toFixed(2)
        )
      : 0;

  let newsScore = 0;
  for (const item of news) {
    if (item.sentiment === 'Positive') newsScore += 1;
    else if (item.sentiment === 'Negative') newsScore -= 1;
  }

  const globalLabel =
    globalAvgPct > 0.2 ? 'Global Positive' : globalAvgPct < -0.2 ? 'Global Weak' : 'Global Mixed';
  const newsLabel =
    newsScore > 0 ? 'News Positive' : newsScore < 0 ? 'News Cautious' : 'News Neutral';

  return {
    globalAvgPct,
    newsScore,
    summary: `${globalLabel} (${globalAvgPct >= 0 ? '+' : ''}${globalAvgPct}%) · ${newsLabel}`,
  };
}

export interface AutoStepInput {
  assets: MarketAsset[];
  news: NewsItem[];
  cash: number;
  holdings: Holding[];
  config: StrategyConfig;
  tickIndex: number;
  timeLabel: string;
  peakEquity: number;
  realizedLossToRecover: number;
  circuitBreakerTripped: boolean;
  upstoxOnlyMode?: boolean;
  forceBuyNow?: boolean;
}

export interface AutoStepOutput {
  nextCash: number;
  nextHoldings: Holding[];
  newTrades: TradeRecord[];
  researchDossiers: StockResearchDossier[];
  nextRealizedLossToRecover: number;
  inRecoveryMode: boolean;
  circuitBreakerTripped: boolean;
  decisionSummary: string;
}

export function runAutonomousDecisionStep(input: AutoStepInput): AutoStepOutput {
  const {
    assets,
    news,
    cash,
    holdings,
    config,
    tickIndex,
    timeLabel,
    realizedLossToRecover,
    circuitBreakerTripped,
    upstoxOnlyMode = false,
    forceBuyNow = false,
  } = input;

  const assetMap = new Map(assets.map((a) => [a.symbol, a]));
  const macro = computeGlobalAndNewsBias(assets, news);
  const researchDossiers: StockResearchDossier[] = [];

  let nextCash = cash;
  let nextHoldings = holdings.map((h) => {
    const live = assetMap.get(h.symbol);
    if (!live) return h;
    return {
      ...h,
      peakPriceInr: Math.max(h.peakPriceInr, live.priceInr),
    };
  });

  const newTrades: TradeRecord[] = [];
  let nextLossBucket = realizedLossToRecover;

  const holdingsValue = nextHoldings.reduce((sum, h) => {
    const live = assetMap.get(h.symbol);
    return sum + h.units * (live?.priceInr ?? h.avgBuyPriceInr);
  }, 0);
  const totalEquity = nextCash + holdingsValue;
  const minAllowedEquity = config.startingCapital * (1 - config.maxDailyLossPct / 100);

  if (circuitBreakerTripped || totalEquity <= minAllowedEquity) {
    const closedHoldings: Holding[] = [];
    for (const h of nextHoldings) {
      const live = assetMap.get(h.symbol);
      const sellPrice = live?.priceInr ?? h.avgBuyPriceInr;
      const proceeds = Number((h.units * sellPrice).toFixed(2));
      const pnl = Number((proceeds - h.units * h.avgBuyPriceInr).toFixed(2));
      nextCash = Number((nextCash + proceeds).toFixed(2));
      newTrades.push({
        id: `t-${tickIndex}-${h.symbol}-cb`,
        timeLabel,
        action: 'SELL',
        symbol: h.symbol,
        displaySymbol: h.displaySymbol,
        units: h.units,
        priceInr: sellPrice,
        amountInr: proceeds,
        realizedPnlInr: pnl,
        reason: `Daily risk guardrail (-${config.maxDailyLossPct}%) triggered`,
        mode: 'Auto',
      });
    }
    return {
      nextCash,
      nextHoldings: closedHoldings,
      newTrades,
      researchDossiers,
      nextRealizedLossToRecover: Math.max(0, config.startingCapital - nextCash),
      inRecoveryMode: false,
      circuitBreakerTripped: true,
      decisionSummary: `Risk guardrail active at ₹${nextCash.toFixed(2)} to protect capital.`,
    };
  }

  const inRecoveryMode =
    config.recoveryModeEnabled &&
    (nextLossBucket > 0.15 || totalEquity < config.startingCapital * 0.992);

  // 1. Deep Pre-Sell Research ("Kab bechna hai" check before selling any position)
  const remainingHoldings: Holding[] = [];
  for (const h of nextHoldings) {
    const live = assetMap.get(h.symbol);
    if (!live) {
      remainingHoldings.push(h);
      continue;
    }

    const pnlPct = ((live.priceInr - h.avgBuyPriceInr) / h.avgBuyPriceInr) * 100;
    const pullbackFromPeakPct = ((h.peakPriceInr - live.priceInr) / h.peakPriceInr) * 100;
    const trend = computeTrendAndVolatility(live.historyInr);
    const stockNews = matchStockAndSectorNews(live, news);

    const effectiveTakeProfit = inRecoveryMode
      ? Math.max(0.9, config.takeProfitPct * 0.75)
      : config.takeProfitPct;
    const effectiveStopLoss = inRecoveryMode
      ? Math.max(0.7, config.stopLossPct * 0.75)
      : config.stopLossPct;

    let exitScore = 0;
    if (trend.trendLabel === 'Downtrend') exitScore += 2.5;
    if (trend.trendLabel === 'Uptrend') exitScore -= 2.0;
    if (live.rsi > 70) exitScore += 2.5;
    if (stockNews.score < 0) exitScore += 1.5;
    if (stockNews.score > 0) exitScore -= 1.0;
    if (macro.globalAvgPct < -0.25) exitScore += 1.0;

    // Decide whether to let a strong winner trail or exit now
    const strongBullishContinuation =
      trend.trendLabel === 'Uptrend' &&
      live.rsi < 68 &&
      pullbackFromPeakPct < 0.35 &&
      stockNews.score >= 0 &&
      macro.globalAvgPct >= -0.15;

    let sellReason: string | null = null;
    if (pnlPct >= effectiveTakeProfit * 1.45) {
      sellReason = `Extended target profit locked (+${pnlPct.toFixed(2)}%, RSI ${live.rsi})`;
    } else if (pnlPct >= effectiveTakeProfit && !strongBullishContinuation) {
      sellReason = `Pre-sell research confirmed exit (+${pnlPct.toFixed(2)}%, ${trend.trendLabel}, ${stockNews.label})`;
    } else if (pnlPct >= 0.85 && pullbackFromPeakPct >= 0.55) {
      sellReason = `Trailing profit lock after -${pullbackFromPeakPct.toFixed(2)}% peak pullback (+${pnlPct.toFixed(2)}%)`;
    } else if (pnlPct <= -effectiveStopLoss) {
      sellReason = `Stop-loss exit (${pnlPct.toFixed(2)}%, ${trend.trendLabel})`;
    } else if (pnlPct < -0.55 && stockNews.score < 0 && macro.globalAvgPct < -0.35) {
      sellReason = `Pre-emptive exit on negative news & global weakness (${pnlPct.toFixed(2)}%)`;
    } else if (live.rsi > 73 && pnlPct > 0.35 && exitScore >= 2.0) {
      sellReason = `Overbought reversal exit (RSI ${live.rsi}, ${stockNews.label})`;
    }

    if (sellReason) {
      const proceeds = Number((h.units * live.priceInr).toFixed(2));
      const cost = h.units * h.avgBuyPriceInr;
      const realizedPnl = Number((proceeds - cost).toFixed(2));
      nextCash = Number((nextCash + proceeds).toFixed(2));

      if (realizedPnl < 0) {
        nextLossBucket = Number((nextLossBucket + Math.abs(realizedPnl)).toFixed(2));
      } else {
        nextLossBucket = Number(Math.max(0, nextLossBucket - realizedPnl).toFixed(2));
      }

      newTrades.push({
        id: `t-${tickIndex}-${h.symbol}-sell`,
        timeLabel,
        action: 'SELL',
        symbol: h.symbol,
        displaySymbol: h.displaySymbol,
        units: h.units,
        priceInr: live.priceInr,
        amountInr: proceeds,
        realizedPnlInr: realizedPnl,
        reason: `${sellReason} · ${macro.summary}`,
        mode: inRecoveryMode ? 'Recovery' : 'Auto',
      });

      researchDossiers.push({
        id: `r-${tickIndex}-${h.symbol}-sell`,
        timeLabel,
        symbol: h.symbol,
        displaySymbol: h.displaySymbol,
        action: 'SELL',
        technicalScore: Number((-exitScore).toFixed(1)),
        trendLabel: trend.trendLabel,
        volatilityPct: trend.volatilityPct,
        globalAlignment: `${macro.globalAvgPct >= 0 ? '+' : ''}${macro.globalAvgPct}% global`,
        newsAlignment: stockNews.label,
        matchedHeadline: stockNews.matchedHeadline,
        verdictSummary: sellReason,
      });
    } else {
      remainingHoldings.push(h);
      researchDossiers.push({
        id: `r-${tickIndex}-${h.symbol}-hold`,
        timeLabel,
        symbol: h.symbol,
        displaySymbol: h.displaySymbol,
        action: 'HOLD',
        technicalScore: Number((-exitScore).toFixed(1)),
        trendLabel: trend.trendLabel,
        volatilityPct: trend.volatilityPct,
        globalAlignment: `${macro.globalAvgPct >= 0 ? '+' : ''}${macro.globalAvgPct}% global`,
        newsAlignment: stockNews.label,
        matchedHeadline: stockNews.matchedHeadline,
        verdictSummary:
          pnlPct >= effectiveTakeProfit && strongBullishContinuation
            ? `Trailing winner (+${pnlPct.toFixed(2)}%): Uptrend & news still supportive, holding for higher exit.`
            : `Holding (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%): ${trend.trendLabel}, RSI ${live.rsi}, stop-loss & trailing lock armed.`,
      });
    }
  }
  nextHoldings = remainingHoldings;

  // 2. Deep Pre-Buy Research (Technicals + Trend + Volatility + Global + Matched News)
  const targetEquity = config.startingCapital * (1 + config.eveningTargetPct / 100);
  const currentEquityAfterExits =
    nextCash +
    nextHoldings.reduce(
      (s, h) => s + h.units * (assetMap.get(h.symbol)?.priceInr ?? h.avgBuyPriceInr),
      0
    );

  let decisionSummary = inRecoveryMode
    ? `Recovery research active (${macro.summary}). Recovering ₹${nextLossBucket.toFixed(2)}.`
    : `Deep-researching NSE, Global markets & live news (${macro.summary}).`;

  if (currentEquityAfterExits >= targetEquity && nextHoldings.length === 0) {
    decisionSummary = `Evening target ₹${targetEquity.toFixed(2)} reached. Holding ₹${currentEquityAfterExits.toFixed(2)} in cash.`;
    return {
      nextCash,
      nextHoldings,
      newTrades,
      researchDossiers,
      nextRealizedLossToRecover: 0,
      inRecoveryMode: false,
      circuitBreakerTripped: false,
      decisionSummary,
    };
  }

  const heldSymbols = new Set(nextHoldings.map((h) => h.symbol));
  const minOrderInr = forceBuyNow ? 5 : Math.max(5, config.startingCapital * 0.1);
  const maxSlots = forceBuyNow ? 6 : 4;

  const tradableAssets = assets.filter((a) => {
    if (a.assetClass === 'Index') return false;
    if (upstoxOnlyMode) {
      return Boolean(a.upstoxInstrumentKey) && a.priceInr <= nextCash;
    }
    return true;
  });

  if (nextHoldings.length < maxSlots && nextCash >= minOrderInr) {
    const candidates = tradableAssets
      .filter((a) => !heldSymbols.has(a.symbol))
      .map((a) => {
        const trend = computeTrendAndVolatility(a.historyInr);
        const stockNews = matchStockAndSectorNews(a, news);

        let score = 0.8 + a.momentumPct * 2.4;
        if (trend.trendLabel === 'Uptrend') score += 2.2;
        else if (trend.trendLabel === 'Downtrend') score -= 1.0;

        if (a.rsi >= 34 && a.rsi <= 60) score += 2.2;
        if (a.rsi < 34) score += 2.8;
        if (a.rsi > 70) score -= 4.0;

        if (a.changePct > 0 && a.changePct < 3.5) score += 0.9;
        if (macro.globalAvgPct > 0.1) score += 0.6;
        if (macro.globalAvgPct < -0.4) score -= 0.7;

        score += stockNews.score * 0.85;

        // Avoid chasing extreme volatility unless recovering with bounce setup
        if (trend.volatilityPct > 4.5) score -= 0.8;

        return {
          asset: a,
          score: Number(score.toFixed(2)),
          trend,
          stockNews,
        };
      })
      .filter((c) => forceBuyNow || nextHoldings.length === 0 || c.score >= (inRecoveryMode ? 2.0 : 1.4))
      .sort((a, b) => b.score - a.score);

    const bestCandidate = candidates[0];
    if (bestCandidate) {
      const best = bestCandidate.asset;
      const allocationRatio = inRecoveryMode ? 0.34 : 0.42;
      const buyBudget = Math.min(
        nextCash,
        Math.max(minOrderInr, Number((nextCash * allocationRatio).toFixed(2)))
      );

      let units = Number((buyBudget / best.priceInr).toFixed(5));
      if (upstoxOnlyMode) {
        units = Math.floor(buyBudget / best.priceInr);
      }

      const actualSpent = Number((units * best.priceInr).toFixed(2));
      if (units > 0 && actualSpent >= 5 && actualSpent <= nextCash) {
        nextCash = Number(Math.max(0, nextCash - actualSpent).toFixed(2));

        nextHoldings.push({
          symbol: best.symbol,
          displaySymbol: best.displaySymbol,
          name: best.name,
          region: best.region,
          units,
          avgBuyPriceInr: best.priceInr,
          peakPriceInr: best.priceInr,
          openedAtTick: tickIndex,
        });

        const thesis = `${bestCandidate.trend.trendLabel}, RSI ${best.rsi}, ${bestCandidate.stockNews.label}, Global ${macro.globalAvgPct >= 0 ? '+' : ''}${macro.globalAvgPct}% (Score ${bestCandidate.score})`;

        newTrades.push({
          id: `t-${tickIndex}-${best.symbol}-buy`,
          timeLabel,
          action: 'BUY',
          symbol: best.symbol,
          displaySymbol: best.displaySymbol,
          units,
          priceInr: best.priceInr,
          amountInr: actualSpent,
          reason: `${inRecoveryMode ? 'Recovery' : 'Deep Research'} buy (${thesis})`,
          mode: inRecoveryMode ? 'Recovery' : 'Auto',
        });

        researchDossiers.push({
          id: `r-${tickIndex}-${best.symbol}-buy`,
          timeLabel,
          symbol: best.symbol,
          displaySymbol: best.displaySymbol,
          action: 'BUY',
          technicalScore: bestCandidate.score,
          trendLabel: bestCandidate.trend.trendLabel,
          volatilityPct: bestCandidate.trend.volatilityPct,
          globalAlignment: `${macro.globalAvgPct >= 0 ? '+' : ''}${macro.globalAvgPct}% global`,
          newsAlignment: bestCandidate.stockNews.label,
          matchedHeadline: bestCandidate.stockNews.matchedHeadline,
          verdictSummary: `Selected ${best.displaySymbol} after multi-factor check: ${thesis}.`,
        });

        decisionSummary = `Deep Research bought ₹${actualSpent.toFixed(2)} of ${best.displaySymbol} (${thesis}).`;
      }
    }
  }

  return {
    nextCash,
    nextHoldings,
    newTrades,
    researchDossiers,
    nextRealizedLossToRecover: nextLossBucket,
    inRecoveryMode,
    circuitBreakerTripped: false,
    decisionSummary,
  };
}

