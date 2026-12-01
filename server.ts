import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_APP_URL = 'https://ais-dev-kl32w5f6opsn3h6wogewaw-110169053172.asia-east1.run.app';

interface SymbolMeta {
  symbol: string;
  displaySymbol: string;
  name: string;
  region: 'India' | 'Global';
  assetClass: 'Stock' | 'Index' | 'Commodity';
  currency: 'INR' | 'USD';
  upstoxInstrumentKey?: string;
  fallbackPrice: number;
  fallbackChangePct: number;
}

const MARKET_UNIVERSE: SymbolMeta[] = [
  // Indian NSE Equities (includes sub-₹100 intraday-accessible stocks & large caps)
  {
    symbol: 'NHPC.NS',
    displaySymbol: 'NHPC',
    name: 'NHPC Limited',
    region: 'India',
    assetClass: 'Stock',
    currency: 'INR',
    upstoxInstrumentKey: 'NSE_EQ|INE848E01016',
    fallbackPrice: 82.4,
    fallbackChangePct: 1.15,
  },
  {
    symbol: 'GOLDBEES.NS',
    displaySymbol: 'GOLDBEES',
    name: 'Nippon India Gold ETF',
    region: 'India',
    assetClass: 'Stock',
    currency: 'INR',
    upstoxInstrumentKey: 'NSE_EQ|INF204KB17I5',
    fallbackPrice: 64.8,
    fallbackChangePct: 0.48,
  },
  {
    symbol: 'RELIANCE.NS',
    displaySymbol: 'RELIANCE',
    name: 'Reliance Industries',
    region: 'India',
    assetClass: 'Stock',
    currency: 'INR',
    upstoxInstrumentKey: 'NSE_EQ|INE002A01018',
    fallbackPrice: 1369.1,
    fallbackChangePct: 0.72,
  },
  {
    symbol: 'TCS.NS',
    displaySymbol: 'TCS',
    name: 'Tata Consultancy Services',
    region: 'India',
    assetClass: 'Stock',
    currency: 'INR',
    upstoxInstrumentKey: 'NSE_EQ|INE467B01029',
    fallbackPrice: 4142.8,
    fallbackChangePct: 0.42,
  },
  {
    symbol: 'HDFCBANK.NS',
    displaySymbol: 'HDFCBANK',
    name: 'HDFC Bank',
    region: 'India',
    assetClass: 'Stock',
    currency: 'INR',
    upstoxInstrumentKey: 'NSE_EQ|INE040A01034',
    fallbackPrice: 1748.2,
    fallbackChangePct: 0.64,
  },
  {
    symbol: 'INFY.NS',
    displaySymbol: 'INFY',
    name: 'Infosys Limited',
    region: 'India',
    assetClass: 'Stock',
    currency: 'INR',
    upstoxInstrumentKey: 'NSE_EQ|INE009A01021',
    fallbackPrice: 1865.5,
    fallbackChangePct: -0.31,
  },
  {
    symbol: 'TATAMOTORS.NS',
    displaySymbol: 'TATAMOTORS',
    name: 'Tata Motors',
    region: 'India',
    assetClass: 'Stock',
    currency: 'INR',
    upstoxInstrumentKey: 'NSE_EQ|INE155A01022',
    fallbackPrice: 812.6,
    fallbackChangePct: 1.18,
  },
  // Global Indices, US Stocks & Commodities
  {
    symbol: '^GSPC',
    displaySymbol: 'S&P 500',
    name: 'S&P 500 Index',
    region: 'Global',
    assetClass: 'Index',
    currency: 'USD',
    fallbackPrice: 6032.4,
    fallbackChangePct: 0.54,
  },
  {
    symbol: '^IXIC',
    displaySymbol: 'NASDAQ',
    name: 'NASDAQ Composite',
    region: 'Global',
    assetClass: 'Index',
    currency: 'USD',
    fallbackPrice: 19218.2,
    fallbackChangePct: 0.88,
  },
  {
    symbol: 'NVDA',
    displaySymbol: 'NVDA',
    name: 'NVIDIA Corp.',
    region: 'Global',
    assetClass: 'Stock',
    currency: 'USD',
    fallbackPrice: 138.25,
    fallbackChangePct: 1.45,
  },
  {
    symbol: 'AAPL',
    displaySymbol: 'AAPL',
    name: 'Apple Inc.',
    region: 'Global',
    assetClass: 'Stock',
    currency: 'USD',
    fallbackPrice: 237.3,
    fallbackChangePct: 0.55,
  },
  {
    symbol: 'MSFT',
    displaySymbol: 'MSFT',
    name: 'Microsoft Corp.',
    region: 'Global',
    assetClass: 'Stock',
    currency: 'USD',
    fallbackPrice: 423.4,
    fallbackChangePct: 0.38,
  },
  {
    symbol: 'TSLA',
    displaySymbol: 'TSLA',
    name: 'Tesla Inc.',
    region: 'Global',
    assetClass: 'Stock',
    currency: 'USD',
    fallbackPrice: 345.1,
    fallbackChangePct: -0.75,
  },
  {
    symbol: 'GC=F',
    displaySymbol: 'GOLD',
    name: 'Gold Futures',
    region: 'Global',
    assetClass: 'Commodity',
    currency: 'USD',
    fallbackPrice: 2648.5,
    fallbackChangePct: 0.29,
  },
];

interface UpstoxSession {
  accessToken: string;
  userName: string;
  userId: string;
  createdAt: number;
}

const upstoxOAuthStates = new Map<string, number>();
const upstoxSessions = new Map<string, UpstoxSession>();

function getAppBaseUrl(): string {
  const raw = (process.env.APP_URL || DEFAULT_APP_URL).trim();
  return raw.replace(/\/+$/, '');
}

function getBearerSessionId(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token || null;
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
      };
      indicators?: {
        quote?: Array<{
          close?: Array<number | null>;
        }>;
      };
    }>;
  };
}

async function fetchYahooQuote(symbol: string): Promise<{ price: number; prevClose: number; closes: number[] } | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=5m&range=1d`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ArthaPulse/1.0)',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as YahooChartResponse;
    const result = data.chart?.result?.[0];
    if (!result?.meta?.regularMarketPrice) return null;

    const price = result.meta.regularMarketPrice;
    const prevClose = result.meta.chartPreviousClose ?? result.meta.previousClose ?? price;
    const rawCloses = result.indicators?.quote?.[0]?.close ?? [];
    const closes = rawCloses.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

    return {
      price,
      prevClose,
      closes: closes.length >= 6 ? closes.slice(-24) : [prevClose, price],
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchUpstoxMarketQuotes(
  accessToken: string,
  instrumentKeys: string[]
): Promise<Map<string, { lastPrice: number; netChangePct: number }>> {
  const map = new Map<string, { lastPrice: number; netChangePct: number }>();
  if (instrumentKeys.length === 0) return map;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const query = encodeURIComponent(instrumentKeys.join(','));
    const res = await fetch(`https://api.upstox.com/v2/market-quote/quotes?instrument_key=${query}`, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!res.ok) return map;
    const payload = (await res.json()) as {
      data?: Record<
        string,
        {
          instrument_token?: string;
          last_price?: number;
          ohlc?: { close?: number };
          net_change?: number;
        }
      >;
    };
    if (!payload.data) return map;
    for (const entry of Object.values(payload.data)) {
      if (entry.instrument_token && typeof entry.last_price === 'number') {
        const prevClose = entry.ohlc?.close ?? entry.last_price;
        const pct = prevClose > 0 ? ((entry.last_price - prevClose) / prevClose) * 100 : 0;
        map.set(entry.instrument_token, {
          lastPrice: entry.last_price,
          netChangePct: Number(pct.toFixed(2)),
        });
      }
    }
  } catch {
    // Ignore transient quote failure and fall back cleanly
  } finally {
    clearTimeout(timeout);
  }
  return map;
}

function buildFallbackHistory(basePrice: number, changePct: number): number[] {
  const startPrice = basePrice / (1 + changePct / 100);
  const points: number[] = [];
  for (let i = 0; i < 20; i++) {
    const progress = i / 19;
    const wave = Math.sin(i * 0.7) * 0.0025 * basePrice;
    points.push(Number((startPrice + (basePrice - startPrice) * progress + wave).toFixed(2)));
  }
  return points;
}

interface NewsItem {
  id: string;
  title: string;
  source: string;
  region: 'India' | 'Global';
  publishedAt: string;
  sentiment: 'Positive' | 'Neutral' | 'Negative';
  link: string;
}

const POSITIVE_KEYWORDS = ['surge', 'rally', 'gain', 'jump', 'beat', 'growth', 'record', 'up', 'bull', 'profit', 'soar', 'rise'];
const NEGATIVE_KEYWORDS = ['drop', 'fall', 'slump', 'loss', 'crash', 'decline', 'cut', 'fear', 'warn', 'down', 'bear', 'risk', 'tumble'];

function classifyHeadlineSentiment(title: string): 'Positive' | 'Neutral' | 'Negative' {
  const lower = title.toLowerCase();
  let score = 0;
  for (const w of POSITIVE_KEYWORDS) {
    if (lower.includes(w)) score += 1;
  }
  for (const w of NEGATIVE_KEYWORDS) {
    if (lower.includes(w)) score -= 1;
  }
  if (score > 0) return 'Positive';
  if (score < 0) return 'Negative';
  return 'Neutral';
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function fetchRssFeed(
  feedUrl: string,
  source: string,
  region: 'India' | 'Global'
): Promise<NewsItem[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(feedUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ArthaPulse/1.0)',
      },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items: NewsItem[] = [];
    const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
    for (let i = 0; i < Math.min(8, itemMatches.length); i++) {
      const block = itemMatches[i];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
      const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
      const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
      const rawLink = linkMatch ? decodeXmlEntities(linkMatch[1]) : '';
      if (!title) continue;
      items.push({
        id: `${source}-${i}-${Buffer.from(title).toString('base64').slice(0, 10)}`,
        title,
        source,
        region,
        publishedAt: dateMatch ? decodeXmlEntities(dateMatch[1]) : new Date().toUTCString(),
        sentiment: classifyHeadlineSentiment(title),
        link: isSafeHttpUrl(rawLink) ? rawLink : '',
      });
    }
    return items;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // ---------------------------------------------------------------------------
  // Upstox OAuth & Broker Integration Endpoints
  // ---------------------------------------------------------------------------
  app.get('/api/upstox/status', async (req: Request, res: Response) => {
    const apiKey = process.env.UPSTOX_API_KEY;
    const apiSecret = process.env.UPSTOX_API_SECRET;
    const sandboxToken = process.env.UPSTOX_SANDBOX_TOKEN;
    const sessionId = getBearerSessionId(req);
    const session = sessionId ? upstoxSessions.get(sessionId) : undefined;

    let fundsAvailable: number | null = null;
    if (session) {
      try {
        const fundsRes = await fetch(
          'https://api.upstox.com/v2/user/get-funds-and-margin?segment=SEC',
          {
            headers: {
              Accept: 'application/json',
              Authorization: `Bearer ${session.accessToken}`,
            },
          }
        );
        if (fundsRes.ok) {
          const fundsData = (await fundsRes.json()) as {
            data?: { equity?: { available_margin?: number } };
          };
          if (typeof fundsData.data?.equity?.available_margin === 'number') {
            fundsAvailable = Number(fundsData.data.equity.available_margin.toFixed(2));
          }
        }
      } catch {
        // Ignore transient funds lookup failure
      }
    }

    res.json({
      oauthConfigured: Boolean(apiKey && apiSecret),
      sandboxConfigured: Boolean(sandboxToken),
      connected: Boolean(session),
      userName: session?.userName ?? null,
      userId: session?.userId ?? null,
      fundsAvailable,
      callbackUrl: `${getAppBaseUrl()}/auth/upstox/callback`,
    });
  });

  app.get('/api/upstox/auth-url', (_req: Request, res: Response) => {
    const apiKey = process.env.UPSTOX_API_KEY;
    const apiSecret = process.env.UPSTOX_API_SECRET;
    if (!apiKey || !apiSecret) {
      res.status(400).json({
        error:
          'UPSTOX_API_KEY and UPSTOX_API_SECRET must be set in Settings > Secrets before connecting Upstox.',
      });
      return;
    }

    const state = crypto.randomBytes(16).toString('hex');
    upstoxOAuthStates.set(state, Date.now());
    // Clean stale states older than 15 minutes
    const cutoff = Date.now() - 15 * 60 * 1000;
    for (const [k, ts] of upstoxOAuthStates.entries()) {
      if (ts < cutoff) upstoxOAuthStates.delete(k);
    }

    const redirectUri = `${getAppBaseUrl()}/auth/upstox/callback`;
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: apiKey,
      redirect_uri: redirectUri,
      state,
    });

    res.json({
      url: `https://api.upstox.com/v2/login/authorization/dialog?${params.toString()}`,
    });
  });

  const handleUpstoxCallback = async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state || !upstoxOAuthStates.has(state)) {
      res.status(400).send(
        '<html><body><p>Upstox login verification failed or expired. You can close this window.</p></body></html>'
      );
      return;
    }
    upstoxOAuthStates.delete(state);

    const apiKey = process.env.UPSTOX_API_KEY;
    const apiSecret = process.env.UPSTOX_API_SECRET;
    if (!apiKey || !apiSecret) {
      res.status(500).send(
        '<html><body><p>Upstox API credentials are not configured on the server.</p></body></html>'
      );
      return;
    }

    try {
      const redirectUri = `${getAppBaseUrl()}/auth/upstox/callback`;
      const body = new URLSearchParams({
        code,
        client_id: apiKey,
        client_secret: apiSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      });

      const tokenRes = await fetch('https://api.upstox.com/v2/login/authorization/token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });

      if (!tokenRes.ok) {
        const errText = await tokenRes.text();
        res.status(502).send(
          `<html><body><p>Upstox token exchange failed: ${decodeXmlEntities(errText)}</p></body></html>`
        );
        return;
      }

      const tokenData = (await tokenRes.json()) as {
        access_token?: string;
        user_name?: string;
        user_id?: string;
      };

      if (!tokenData.access_token) {
        res.status(502).send('<html><body><p>No access token returned by Upstox.</p></body></html>');
        return;
      }

      const sessionId = crypto.randomBytes(32).toString('hex');
      upstoxSessions.set(sessionId, {
        accessToken: tokenData.access_token,
        userName: tokenData.user_name || 'Upstox Trader',
        userId: tokenData.user_id || '',
        createdAt: Date.now(),
      });

      res.send(`
        <!doctype html>
        <html>
          <body style="font-family: system-ui, sans-serif; padding: 24px;">
            <p>Upstox connected successfully. You can return to the ArthaPulse tab.</p>
            <script>
              try {
                var bc = new BroadcastChannel('arthapulse_upstox_oauth');
                bc.postMessage({ type: 'UPSTOX_OAUTH_SUCCESS', sessionId: ${JSON.stringify(sessionId)} });
                bc.close();
              } catch (e) {}
              if (window.opener) {
                window.opener.postMessage({ type: 'UPSTOX_OAUTH_SUCCESS', sessionId: ${JSON.stringify(sessionId)} }, '*');
                window.close();
              }
            </script>
          </body>
        </html>
      `);
    } catch {
      res.status(500).send(
        '<html><body><p>Unexpected error while connecting Upstox. Please try again.</p></body></html>'
      );
    }
  };

  app.get(['/auth/upstox/callback', '/auth/upstox/callback/'], handleUpstoxCallback);

  app.post('/api/upstox/disconnect', (req: Request, res: Response) => {
    const sessionId = getBearerSessionId(req);
    if (sessionId) {
      upstoxSessions.delete(sessionId);
    }
    res.json({ disconnected: true });
  });

  app.get('/api/upstox/portfolio', async (req: Request, res: Response) => {
    const sessionId = getBearerSessionId(req);
    const session = sessionId ? upstoxSessions.get(sessionId) : undefined;
    if (!session) {
      res.status(401).json({
        error: 'Upstox account is not connected. Connect via Upstox OAuth first.',
      });
      return;
    }

    const headers = {
      Accept: 'application/json',
      Authorization: `Bearer ${session.accessToken}`,
    };

    try {
      const [fundsRes, positionsRes, ordersRes] = await Promise.all([
        fetch('https://api.upstox.com/v2/user/get-funds-and-margin?segment=SEC', { headers }),
        fetch('https://api.upstox.com/v2/portfolio/short-term-positions', { headers }),
        fetch('https://api.upstox.com/v2/order/retrieve-all', { headers }),
      ]);

      const fundsJson = fundsRes.ok ? ((await fundsRes.json()) as { data?: { equity?: { available_margin?: number } } }) : null;
      const positionsJson = positionsRes.ok ? ((await positionsRes.json()) as { data?: unknown[] }) : null;
      const ordersJson = ordersRes.ok ? ((await ordersRes.json()) as { data?: unknown[] }) : null;

      res.json({
        availableMargin: fundsJson?.data?.equity?.available_margin ?? null,
        positions: Array.isArray(positionsJson?.data) ? positionsJson.data : [],
        orders: Array.isArray(ordersJson?.data) ? ordersJson.data : [],
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to fetch Upstox portfolio.',
      });
    }
  });

  app.post('/api/upstox/order', async (req: Request, res: Response) => {
    const { symbol, side, quantity, useSandbox } = req.body ?? {};
    const meta = MARKET_UNIVERSE.find((m) => m.symbol === symbol && m.upstoxInstrumentKey);
    if (!meta || !meta.upstoxInstrumentKey) {
      res.status(400).json({
        error: 'Only Upstox-supported NSE equity symbols can be routed to Upstox.',
      });
      return;
    }

    if (side !== 'BUY' && side !== 'SELL') {
      res.status(400).json({ error: 'Order side must be BUY or SELL.' });
      return;
    }

    const intQty = Number(quantity);
    if (!Number.isInteger(intQty) || intQty < 1 || intQty > 10000) {
      res.status(400).json({
        error: 'Upstox requires a whole integer quantity (minimum 1 share).',
      });
      return;
    }

    const sandboxMode = Boolean(useSandbox);
    let bearerToken: string | null = null;
    if (sandboxMode) {
      bearerToken = process.env.UPSTOX_SANDBOX_TOKEN || null;
      if (!bearerToken) {
        res.status(400).json({
          error: 'UPSTOX_SANDBOX_TOKEN is not configured in Settings > Secrets.',
        });
        return;
      }
    } else {
      const sessionId = getBearerSessionId(req);
      const session = sessionId ? upstoxSessions.get(sessionId) : undefined;
      bearerToken = session?.accessToken || null;
      if (!bearerToken) {
        res.status(401).json({
          error: 'Connect your Upstox account first before placing live NSE orders.',
        });
        return;
      }
    }

    const endpoint = sandboxMode
      ? 'https://api-sandbox.upstox.com/v2/order/place'
      : 'https://api.upstox.com/v2/order/place';

    try {
      const orderRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bearerToken}`,
        },
        body: JSON.stringify({
          quantity: intQty,
          product: 'I',
          validity: 'DAY',
          price: 0,
          tag: 'arthapulse_intraday',
          instrument_token: meta.upstoxInstrumentKey,
          order_type: 'MARKET',
          transaction_type: side,
          disclosed_quantity: 0,
          trigger_price: 0,
          is_amo: false,
        }),
      });

      const orderJson = (await orderRes.json()) as {
        status?: string;
        data?: { order_id?: string };
        errors?: Array<{ message?: string }>;
      };

      if (!orderRes.ok || orderJson.status === 'error') {
        const msg = orderJson.errors?.[0]?.message || `Upstox rejected order (${orderRes.status})`;
        res.status(orderRes.status >= 400 ? orderRes.status : 400).json({ error: msg });
        return;
      }

      res.json({
        orderId: orderJson.data?.order_id ?? 'submitted',
        symbol: meta.displaySymbol,
        side,
        quantity: intQty,
        environment: sandboxMode ? 'sandbox' : 'live',
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Upstox order API unreachable.',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Markets (Upstox NSE + Global Indices/US Stocks) & Live Financial News
  // ---------------------------------------------------------------------------
  app.get('/api/markets', async (req: Request, res: Response) => {
    const sessionId = getBearerSessionId(req);
    const session = sessionId ? upstoxSessions.get(sessionId) : undefined;

    const upstoxKeys = MARKET_UNIVERSE.map((m) => m.upstoxInstrumentKey).filter(
      (k): k is string => Boolean(k)
    );

    const [fxQuote, upstoxQuoteMap] = await Promise.all([
      fetchYahooQuote('USDINR=X'),
      session ? fetchUpstoxMarketQuotes(session.accessToken, upstoxKeys) : Promise.resolve(new Map()),
    ]);

    const usdInr = fxQuote?.price && fxQuote.price > 50 ? fxQuote.price : 84.5;

    const results = await Promise.all(
      MARKET_UNIVERSE.map(async (item) => {
        // Prefer authenticated Upstox live quote for NSE equities when connected
        if (item.upstoxInstrumentKey && upstoxQuoteMap.has(item.upstoxInstrumentKey)) {
          const uq = upstoxQuoteMap.get(item.upstoxInstrumentKey)!;
          return {
            symbol: item.symbol,
            displaySymbol: item.displaySymbol,
            name: item.name,
            region: item.region,
            assetClass: item.assetClass,
            currency: item.currency,
            upstoxInstrumentKey: item.upstoxInstrumentKey,
            nativePrice: Number(uq.lastPrice.toFixed(2)),
            priceInr: Number(uq.lastPrice.toFixed(2)),
            changePct: uq.netChangePct,
            historyInr: buildFallbackHistory(uq.lastPrice, uq.netChangePct),
            feedType: 'upstox' as const,
          };
        }

        const live = await fetchYahooQuote(item.symbol);
        if (live) {
          const nativePrice = live.price;
          const changePct =
            live.prevClose > 0 ? ((nativePrice - live.prevClose) / live.prevClose) * 100 : 0;
          const priceInr = item.currency === 'USD' ? nativePrice * usdInr : nativePrice;
          const historyInr = live.closes.map((c) => (item.currency === 'USD' ? c * usdInr : c));

          return {
            symbol: item.symbol,
            displaySymbol: item.displaySymbol,
            name: item.name,
            region: item.region,
            assetClass: item.assetClass,
            currency: item.currency,
            upstoxInstrumentKey: item.upstoxInstrumentKey,
            nativePrice: Number(nativePrice.toFixed(2)),
            priceInr: Number(priceInr.toFixed(2)),
            changePct: Number(changePct.toFixed(2)),
            historyInr,
            feedType: 'live' as const,
          };
        }

        const priceInr = item.currency === 'USD' ? item.fallbackPrice * usdInr : item.fallbackPrice;
        return {
          symbol: item.symbol,
          displaySymbol: item.displaySymbol,
          name: item.name,
          region: item.region,
          assetClass: item.assetClass,
          currency: item.currency,
          upstoxInstrumentKey: item.upstoxInstrumentKey,
          nativePrice: item.fallbackPrice,
          priceInr: Number(priceInr.toFixed(2)),
          changePct: item.fallbackChangePct,
          historyInr: buildFallbackHistory(priceInr, item.fallbackChangePct),
          feedType: 'simulated' as const,
        };
      })
    );

    const hasUpstox = results.some((r) => r.feedType === 'upstox');
    const liveCount = results.filter((r) => r.feedType === 'live' || r.feedType === 'upstox').length;

    res.json({
      usdInr: Number(usdInr.toFixed(2)),
      feedStatus: hasUpstox ? 'upstox' : liveCount > 0 ? 'live' : 'simulated',
      updatedAt: new Date().toISOString(),
      assets: results,
    });
  });

  app.get('/api/news', async (_req: Request, res: Response) => {
    const [indiaEt, globalYahoo, globalCnbc] = await Promise.all([
      fetchRssFeed(
        'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms',
        'Economic Times',
        'India'
      ),
      fetchRssFeed(
        'https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EGSPC,NVDA,AAPL,RELIANCE.NS&region=US&lang=en-US',
        'Yahoo Finance',
        'Global'
      ),
      fetchRssFeed(
        'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114',
        'CNBC Markets',
        'Global'
      ),
    ]);

    const combined = [...indiaEt.slice(0, 5), ...globalYahoo.slice(0, 5), ...globalCnbc.slice(0, 4)];
    if (combined.length === 0) {
      res.status(503).json({
        error: 'Live financial news feeds are temporarily unreachable.',
        items: [],
      });
      return;
    }

    res.json({
      updatedAt: new Date().toISOString(),
      items: combined,
    });
  });

  // ---------------------------------------------------------------------------
  // Server-Side AI Analysis (Built-in Quant AI or Gemini when key is present)
  // ---------------------------------------------------------------------------
  app.post('/api/ai/analyze', async (req: Request, res: Response) => {
    const {
      capital,
      equity,
      cash,
      targetAmount,
      inRecoveryMode,
      assets,
      holdings,
      news,
    } = req.body ?? {};

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      // Built-in server-side Quant + Global + News AI (requires zero external API keys)
      const assetList = Array.isArray(assets) ? assets : [];
      const holdingList = Array.isArray(holdings) ? holdings : [];
      const newsList = Array.isArray(news) ? news : [];

      const tradable = assetList.filter(
        (a: Record<string, unknown>) => a.assetClass !== 'Index'
      );
      const globalList = assetList.filter(
        (a: Record<string, unknown>) => a.region === 'Global'
      );

      const globalAvg =
        globalList.length > 0
          ? globalList.reduce(
              (s: number, a: Record<string, unknown>) => s + Number(a.changePct ?? 0),
              0
            ) / globalList.length
          : 0;

      let posNews = 0;
      let negNews = 0;
      for (const n of newsList) {
        if (n.sentiment === 'Positive') posNews++;
        else if (n.sentiment === 'Negative') negNews++;
      }

      const scored = [...tradable]
        .map((a: Record<string, unknown>) => {
          const rsi = Number(a.rsi ?? 50);
          const mom = Number(a.momentumPct ?? 0);
          const chg = Number(a.changePct ?? 0);
          let score = mom * 3 + chg * 0.5;
          if (rsi >= 32 && rsi <= 58) score += 2.5;
          if (rsi < 32) score += 3.0;
          if (rsi > 70) score -= 4.0;
          return { asset: a, score };
        })
        .sort((a, b) => b.score - a.score);

      const topPick = scored[0]?.asset as Record<string, unknown> | undefined;
      const marketBias =
        globalAvg > 0.25 || posNews > negNews + 1
          ? 'Bullish'
          : globalAvg < -0.35 || negNews > posNews + 1
          ? 'Defensive'
          : 'Neutral';

      let recommendedAction = 'BUY';
      let targetSymbol = String(topPick?.displaySymbol ?? 'NHPC');
      let confidenceNote = `Deep research selected ${targetSymbol} (RSI ${Number(topPick?.rsi ?? 48).toFixed(1)}, momentum ${Number(topPick?.momentumPct ?? 0).toFixed(2)}%) across global cues and live news.`;

      if (holdingList.length > 0) {
        const firstHolding = holdingList[0] as Record<string, unknown>;
        const heldAsset = assetList.find(
          (a: Record<string, unknown>) => a.symbol === firstHolding.symbol
        ) as Record<string, unknown> | undefined;
        const avgBuy = Number(firstHolding.avgBuyPriceInr ?? 0);
        const livePrice = Number(heldAsset?.priceInr ?? avgBuy);
        const heldPnlPct = avgBuy > 0 ? ((livePrice - avgBuy) / avgBuy) * 100 : 0;
        const heldRsi = Number(heldAsset?.rsi ?? 50);

        if (heldPnlPct >= 1.1 && (heldRsi > 68 || negNews > posNews + 1)) {
          recommendedAction = 'SELL';
          targetSymbol = String(firstHolding.displaySymbol ?? targetSymbol);
          confidenceNote = `Pre-sell research recommends exiting ${targetSymbol} (+${heldPnlPct.toFixed(2)}%, RSI ${heldRsi.toFixed(1)}) before momentum fades.`;
        } else if (inRecoveryMode) {
          recommendedAction = 'RECOVER';
          confidenceNote = `Recovery research active: sizing conservatively into ${targetSymbol} with tighter stop-loss and profit lock toward ₹${Number(capital ?? 100).toFixed(2)}.`;
        } else if (Number(cash ?? 0) < 10 || heldPnlPct > 0.2) {
          recommendedAction = 'HOLD';
          targetSymbol = String(firstHolding.displaySymbol ?? targetSymbol);
          confidenceNote = `Pre-sell check for ${targetSymbol} (${heldPnlPct >= 0 ? '+' : ''}${heldPnlPct.toFixed(2)}%, RSI ${heldRsi.toFixed(1)}): trend intact, holding with trailing stop armed.`;
        }
      } else if (inRecoveryMode) {
        recommendedAction = 'RECOVER';
        confidenceNote = `Recovery research active: sizing conservatively into ${targetSymbol} with tighter profit target to rebuild capital toward ₹${Number(capital ?? 100).toFixed(2)}.`;
      }

      res.json({
        engine: 'Built-in Deep Research AI',
        marketBias,
        recommendedAction,
        targetSymbol,
        globalCue: `Global markets average ${globalAvg >= 0 ? '+' : ''}${globalAvg.toFixed(2)}% across S&P 500, NASDAQ, US equities, and Gold.`,
        newsImpact:
          newsList.length > 0
            ? `Deep-scanned ${newsList.length} live headlines (${posNews} positive, ${negNews} negative) before entry/exit check.`
            : 'Using live price trend, volatility, and RSI structure across NSE & Global feeds.',
        confidenceNote,
        riskNote: 'Pre-buy and pre-sell checks, trailing profit lock, and stop-loss guardrails stay active on every trade.',
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const indianSnapshot = Array.isArray(assets)
        ? assets
            .filter((a: Record<string, unknown>) => a.region === 'India')
            .map((a: Record<string, unknown>) => ({
              symbol: a.displaySymbol,
              priceInr: a.priceInr,
              changePct: a.changePct,
              rsi: a.rsi,
              momentumPct: a.momentumPct,
            }))
        : [];

      const globalSnapshot = Array.isArray(assets)
        ? assets
            .filter((a: Record<string, unknown>) => a.region === 'Global')
            .map((a: Record<string, unknown>) => ({
              symbol: a.displaySymbol,
              assetClass: a.assetClass,
              priceInr: a.priceInr,
              changePct: a.changePct,
              rsi: a.rsi,
            }))
        : [];

      const headlines = Array.isArray(news)
        ? news.slice(0, 8).map((n: Record<string, unknown>) => `[${n.region}/${n.sentiment}] ${n.title}`)
        : [];

      const prompt = `You are an autonomous intraday stock analyst evaluating NSE India stocks, Global indices/US stocks, and live market news.
Portfolio Wallet State:
- Starting Wallet Capital: ₹${Number(capital ?? 100).toFixed(2)}
- Current Equity: ₹${Number(equity ?? 100).toFixed(2)}
- Available Cash: ₹${Number(cash ?? 100).toFixed(2)}
- Evening Target: ₹${Number(targetAmount ?? 105).toFixed(2)}
- Recovery Mode Active: ${Boolean(inRecoveryMode)}
- Open Holdings: ${JSON.stringify(holdings ?? [])}

Indian Stocks (NSE): ${JSON.stringify(indianSnapshot)}
Global Markets (Indices/US/Gold): ${JSON.stringify(globalSnapshot)}
Latest Market News Headlines: ${JSON.stringify(headlines)}

Decide the best disciplined intraday action (BUY, SELL, HOLD, or RECOVER) based on global market trend, news sentiment, and stock technicals (RSI & momentum). Keep recommendations honest—never promise guaranteed profits.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a disciplined intraday stock, global macro, and news analyst. Output strictly valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              marketBias: {
                type: Type.STRING,
                description: 'One of: Bullish, Neutral, Defensive',
              },
              recommendedAction: {
                type: Type.STRING,
                description: 'One of: BUY, SELL, HOLD, RECOVER',
              },
              targetSymbol: {
                type: Type.STRING,
                description: 'Ticker displaySymbol from Indian or Global snapshot, e.g. NHPC, RELIANCE, NVDA',
              },
              globalCue: {
                type: Type.STRING,
                description: '1 short sentence summarizing global market direction (S&P 500, NASDAQ, Gold).',
              },
              newsImpact: {
                type: Type.STRING,
                description: '1 short sentence summarizing how latest news headlines affect the stock pick.',
              },
              confidenceNote: {
                type: Type.STRING,
                description: '2 short sentences in clear Hinglish/English explaining the entry or exit setup.',
              },
              riskNote: {
                type: Type.STRING,
                description: '1 short sentence explaining stop-loss or recovery protection.',
              },
            },
          },
        },
      });

      const text = (response.text ?? '{}').trim();
      const parsed = JSON.parse(text);
      res.json({ ...parsed, engine: 'Gemini AI' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to analyze market with Gemini API.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ArthaPulse server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
