import axios, { AxiosInstance } from 'axios';
import config from '@/config';
import { getLogger } from '@/utils/logger';
import type { MayhemToken, MarketData, TokenMetadata } from '@/types/index';

const logger = getLogger('PumpFunService');

interface PumpFunTokenResponse {
  mint: string;
  name: string;
  symbol: string;
  description: string;
  image: string;
  created_timestamp: number;
  raydium_pool: string | null;
  complete: boolean;
  king_of_the_hill: boolean;
  nsfw: boolean;
  market_cap: number;
  reply_count: number;
  last_reply: number;
  is_currently_live: boolean;
  username: string | null;
  walletAddress: string;
  initial_buy: number;
  migration_sol_in_bonding_curve: number;
  migration_sol_in_raydium: number;
}

interface BondingCurveResponse {
  tokenMint: string;
  solBalance: number;
  tokenBalance: number;
  creator: string;
  associated_bonding_curve: string;
  virtual_token_reserves: number;
  virtual_sol_reserves: number;
  real_token_reserves: number;
  real_sol_reserves: number;
  token_total_supply: number;
  complete: boolean;
  transactionCount: number;
}

interface TradeResponse {
  signature: string;
  mint: string;
  sol_amount: number;
  token_amount: number;
  is_buy: boolean;
  user: string;
  timestamp: number;
}

export class PumpFunService {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: process.env.PUMPFUN_API_ENDPOINT || 'https://api.pumpfun.com',
      timeout: 10000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Add request logging
    this.client.interceptors.request.use((config) => {
      logger.debug('API request', { url: config.url, method: config.method });
      return config;
    });

    // Add response logging
    this.client.interceptors.response.use(
      (response) => {
        logger.debug('API response', { status: response.status, url: response.config.url });
        return response;
      },
      (error) => {
        logger.error('API error', error instanceof Error ? error : new Error(String(error)));
        return Promise.reject(error);
      }
    );
  }

  /**
   * Get metadata for a PumpFun token
   */
  async getTokenMetadata(mint: string): Promise<TokenMetadata | null> {
    try {
      const response = await this.client.get<PumpFunTokenResponse>(`/tokens/${mint}`);
      const token = response.data;

      return {
        mint,
        name: token.name,
        symbol: token.symbol,
        decimals: 6, // PumpFun uses 6 decimals
        tokenType: token.complete ? 'creator' : 'bondingCurve',
        raydiumPool: token.raydium_pool || undefined,
        pumpFunMint: mint,
      };
    } catch (error) {
      logger.error(`Failed to get token metadata for ${mint}`, error instanceof Error ? error : new Error(String(error)));
      return null;
    }
  }

  /**
   * Get bonding curve data for a token
   */
  async getBondingCurveData(mint: string): Promise<MayhemToken | null> {
    try {
      const response = await this.client.get<BondingCurveResponse>(`/bonding_curve/${mint}`);
      const curve = response.data;

      return {
        mint,
        creator: curve.creator,
        launchTime: Date.now(),
        bondingCurveAddress: curve.associated_bonding_curve,
        isVirtualSolReserves: true, // PumpFun uses virtual reserves
        virtualSolReserves: curve.virtual_sol_reserves,
        virtualTokenReserves: curve.virtual_token_reserves,
      };
    } catch (error) {
      logger.error(`Failed to get bonding curve for ${mint}`, error instanceof Error ? error : new Error(String(error)));
      return null;
    }
  }

  /**
   * Get recent trades for a token
   */
  async getRecentTrades(mint: string, limit: number = 100): Promise<TradeResponse[]> {
    try {
      const response = await this.client.get<TradeResponse[]>(`/trades/${mint}`, {
        params: { limit },
      });
      return response.data;
    } catch (error) {
      logger.error(`Failed to get trades for ${mint}`, error instanceof Error ? error : new Error(String(error)));
      return [];
    }
  }

  /**
   * Get newly created tokens (potential Mayhem candidates)
   */
  async getNewTokens(limit: number = 50): Promise<TokenMetadata[]> {
    try {
      const response = await this.client.get<PumpFunTokenResponse[]>('/tokens/new', {
        params: { limit },
      });

      return response.data.map((token) => ({
        mint: token.mint,
        name: token.name,
        symbol: token.symbol,
        decimals: 6,
        tokenType: token.complete ? 'creator' : 'bondingCurve',
        raydiumPool: token.raydium_pool || undefined,
        pumpFunMint: token.mint,
      }));
    } catch (error) {
      logger.error('Failed to get new tokens', error instanceof Error ? error : new Error(String(error)));
      return [];
    }
  }

  /**
   * Get trending tokens
   */
  async getTrendingTokens(limit: number = 20): Promise<TokenMetadata[]> {
    try {
      const response = await this.client.get<PumpFunTokenResponse[]>('/tokens/trending', {
        params: { limit },
      });

      return response.data.map((token) => ({
        mint: token.mint,
        name: token.name,
        symbol: token.symbol,
        decimals: 6,
        tokenType: token.complete ? 'creator' : 'bondingCurve',
        raydiumPool: token.raydium_pool || undefined,
        pumpFunMint: token.mint,
      }));
    } catch (error) {
      logger.error('Failed to get trending tokens', error instanceof Error ? error : new Error(String(error)));
      return [];
    }
  }

  /**
   * Get market data for multiple tokens
   */
  async getMarketData(mints: string[]): Promise<Map<string, MarketData>> {
    const data = new Map<string, MarketData>();

    try {
      const response = await this.client.post<Record<string, any>>('/market_data', {
        mints,
      });

      for (const [mint, marketData] of Object.entries(response.data)) {
        data.set(mint, {
          mint,
          price: marketData.price || 0,
          liquidity: marketData.liquidity || 0,
          volume24h: marketData.volume24h || 0,
          holders: marketData.holders || 0,
          priceChange24h: marketData.priceChange24h || 0,
          marketCap: marketData.marketCap || 0,
          timestamp: Date.now(),
        });
      }
    } catch (error) {
      logger.error('Failed to get market data', error instanceof Error ? error : new Error(String(error)));
    }

    return data;
  }

  /**
   * Monitor a token for Mayhem activity
   */
  async monitorMayhemActivity(mint: string, durationMs: number = 60000): Promise<TradeResponse[]> {
    const trades: TradeResponse[] = [];
    const endTime = Date.now() + durationMs;

    try {
      while (Date.now() < endTime) {
        const recentTrades = await this.getRecentTrades(mint, 50);
        const newTrades = recentTrades.filter(
          (trade) => !trades.some((t) => t.signature === trade.signature)
        );

        trades.push(...newTrades);

        // Wait before next poll
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    } catch (error) {
      logger.error(`Failed to monitor Mayhem activity for ${mint}`, error instanceof Error ? error : new Error(String(error)));
    }

    return trades;
  }

  /**
   * Calculate pump metrics
   */
  calculatePumpMetrics(trades: TradeResponse[]): {
    buyCount: number;
    sellCount: number;
    buyVolume: number;
    sellVolume: number;
    buyPressure: number;
  } {
    const buys = trades.filter((t) => t.is_buy);
    const sells = trades.filter((t) => !t.is_buy);

    const buyVolume = buys.reduce((acc, t) => acc + t.sol_amount, 0);
    const sellVolume = sells.reduce((acc, t) => acc + t.sol_amount, 0);

    const totalVolume = buyVolume + sellVolume;
    const buyPressure = totalVolume > 0 ? buyVolume / totalVolume : 0;

    return {
      buyCount: buys.length,
      sellCount: sells.length,
      buyVolume,
      sellVolume,
      buyPressure,
    };
  }
}

export const pumpFunService = new PumpFunService();
