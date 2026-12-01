export interface MarketAsset {
  symbol: string;
  displaySymbol: string;
  name: string;
  region: 'India' | 'Global';
  assetClass: 'Stock' | 'Index' | 'Commodity';
  currency: 'INR' | 'USD';
  upstoxInstrumentKey?: string;
  nativePrice: number;
  priceInr: number;
  changePct: number;
  historyInr: number[];
  rsi: number;
  momentumPct: number;
  signal: 'Buy Setup' | 'Watch' | 'Overbought';
  feedType: 'upstox' | 'live' | 'simulated';
}

export interface NewsItem {
  id: string;
  title: string;
  source: string;
  region: 'India' | 'Global';
  publishedAt: string;
  sentiment: 'Positive' | 'Neutral' | 'Negative';
  link: string;
}

export interface WalletEntry {
  id: string;
  timeLabel: string;
  type: 'DEPOSIT' | 'TRADE_BUY' | 'TRADE_SELL';
  methodOrSymbol: string;
  amountInr: number;
  balanceAfterInr: number;
  note: string;
}

export interface UpstoxStatus {
  oauthConfigured: boolean;
  sandboxConfigured: boolean;
  connected: boolean;
  userName: string | null;
  userId: string | null;
  fundsAvailable: number | null;
  callbackUrl: string;
}

export type ExecutionMode = 'paper' | 'upstox_sandbox' | 'upstox_live';

export type PriceFeedMode = 'live_poll' | 'fast_sim';

export interface UpstoxPosition {
  instrument_token?: string;
  tradingsymbol?: string;
  exchange?: string;
  product?: string;
  quantity?: number;
  average_price?: number;
  last_price?: number;
  pnl?: number;
}

export interface UpstoxOrder {
  order_id?: string;
  tradingsymbol?: string;
  transaction_type?: string;
  quantity?: number;
  order_type?: string;
  product?: string;
  status?: string;
  average_price?: number;
  order_timestamp?: string;
}

export interface UpstoxPortfolioResponse {
  availableMargin: number | null;
  positions: UpstoxPosition[];
  orders: UpstoxOrder[];
}

export interface Holding {
  symbol: string;
  displaySymbol: string;
  name: string;
  region: 'India' | 'Global';
  units: number;
  avgBuyPriceInr: number;
  peakPriceInr: number;
  openedAtTick: number;
}

export interface TradeRecord {
  id: string;
  timeLabel: string;
  action: 'BUY' | 'SELL';
  symbol: string;
  displaySymbol: string;
  units: number;
  priceInr: number;
  amountInr: number;
  realizedPnlInr?: number;
  reason: string;
  mode: 'Auto' | 'Recovery' | 'Manual';
  brokerRoute?: 'Paper' | 'Upstox Sandbox' | 'Upstox Live';
}

export interface EquityPoint {
  timeLabel: string;
  equity: number;
  baseline: number;
}

export interface StrategyConfig {
  startingCapital: number;
  eveningTargetPct: number;
  takeProfitPct: number;
  stopLossPct: number;
  maxDailyLossPct: number;
  recoveryModeEnabled: boolean;
  speedMultiplier: 1 | 5 | 15;
}

export interface AiAnalysisResult {
  engine?: string;
  marketBias: string;
  recommendedAction: string;
  targetSymbol: string;
  globalCue?: string;
  newsImpact?: string;
  confidenceNote: string;
  riskNote: string;
}

export interface StockResearchDossier {
  id: string;
  timeLabel: string;
  symbol: string;
  displaySymbol: string;
  action: 'BUY' | 'SELL' | 'HOLD';
  technicalScore: number;
  trendLabel: 'Uptrend' | 'Consolidation' | 'Downtrend';
  volatilityPct: number;
  globalAlignment: string;
  newsAlignment: string;
  matchedHeadline: string | null;
  verdictSummary: string;
}

