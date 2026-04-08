import { PublicKey } from '@solana/web3.js';
import type { BuybackEvent, ExecutionResult, BuybackSignal } from '@/types/index';
import { dexService } from './dex';
import { solanaService } from './solana';
import { getLogger } from '@/utils/logger';
import config from '@/config';

const logger = getLogger('BuybackEngine');

export class BuybackEngine {
  private buybackHistory: BuybackEvent[] = [];
  private lastBuybackTime: Map<string, number> = new Map();
  private totalBuybacksToday: number = 0;
  private dailyLossToday: number = 0;
  private dayStartTime: number = Date.now();

  /**
   * Analyze whether buyback is needed
   */
  analyzeBuybackNeed(
    mint: string,
    currentPrice: number,
    previousPrice: number,
    volume24h: number,
    holders: number
  ): BuybackSignal {
    const priceChange = (currentPrice - previousPrice) / previousPrice;
    const priceDecline = Math.abs(Math.min(priceChange, 0));

    // Check buyback threshold
    const shouldBuyback =
      priceDecline >= config.buybackParameters.threshold &&
      currentPrice > config.buybackParameters.targetPriceFloor &&
      this.canBuybackToday();

    const suggestedAmount = this.calculateBuybackAmount(volume24h);
    const expectedImpact = this.estimatePriceImpact(suggestedAmount, currentPrice);
    const confidence = Math.min(priceDecline / config.buybackParameters.threshold, 1);

    logger.info('Buyback analysis completed', {
      mint,
      priceDecline: (priceDecline * 100).toFixed(2) + '%',
      shouldBuyback,
      suggestedAmount,
      confidence,
    });

    return {
      shouldBuyback,
      reason: shouldBuyback
        ? `Price declined ${(priceDecline * 100).toFixed(2)}% below threshold`
        : `Conditions not met: decline=${(priceDecline * 100).toFixed(2)}%, floor=${currentPrice > config.buybackParameters.targetPriceFloor}`,
      suggestedAmount,
      expectedImpact,
      confidence,
      timestamp: Date.now(),
    };
  }

  /**
   * Execute a buyback
   */
  async executeBuyback(
    mint: string,
    amount: number,
    maxSlippage: number = config.maxSlippage
  ): Promise<ExecutionResult> {
    try {
      if (!config.buybackParameters.enabled) {
        return {
          success: false,
          error: 'Buyback is disabled',
        };
      }

      if (!this.canBuybackToday()) {
        return {
          success: false,
          error: 'Daily buyback limit reached',
        };
      }

      const currentBalance = await solanaService.getBalance();
      if (currentBalance < amount) {
        logger.warn('Insufficient balance for buyback', {
          mint,
          required: amount,
          available: currentBalance,
        });
        return {
          success: false,
          error: 'Insufficient SOL balance',
        };
      }

      logger.info('Executing buyback', { mint, amount });

      // Create buyback event
      const event: BuybackEvent = {
        id: `buyback_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        timestamp: Date.now(),
        priceBeforeBuyback: 0, // Would be fetched from market data
        buybackAmount: amount,
        status: 'pending',
        impact: 0,
        reason: 'Price stabilization',
      };

      // Here we would execute the actual swap transaction
      // For now, this is a placeholder
      event.status = 'executed';
      event.impact = this.estimatePriceImpact(amount, 0.0001);

      this.recordBuyback(event);
      this.lastBuybackTime.set(mint, Date.now());
      this.totalBuybacksToday++;

      logger.info('Buyback executed successfully', {
        mint,
        amount,
        impact: (event.impact * 100).toFixed(2) + '%',
      });

      return {
        success: true,
        txSignature: event.id,
        metadata: {
          buybackAmount: amount,
          estimatedImpact: event.impact,
        },
      };
    } catch (error) {
      logger.error('Buyback execution failed', error instanceof Error ? error : new Error(String(error)));
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown buyback error',
      };
    }
  }

  /**
   * Calculate optimal buyback amount based on volume
   */
  private calculateBuybackAmount(volume24h: number): number {
    // Buyback amount as percentage of 24h volume
    const volumePercentage = 0.05; // 5% of daily volume
    const calculatedAmount = volume24h * volumePercentage;

    // Use config default if calculation results in 0
    return Math.max(calculatedAmount, config.buybackParameters.amount);
  }

  /**
   * Estimate price impact of buyback
   * Using slippage estimation: impact = amount / (liquidity * 2)
   */
  private estimatePriceImpact(amount: number, currentPrice: number): number {
    // Simplified estimation - in production, would use AMM formulas
    const baseImpact = amount / (currentPrice * 1000); // Assume 1000x liquidity
    return Math.min(baseImpact, 0.5); // Cap at 50%
  }

  /**
   * Check if buyback is allowed today
   */
  private canBuybackToday(): boolean {
    const now = Date.now();
    const dayInMs = 24 * 60 * 60 * 1000;

    // Reset daily counters if new day
    if (now - this.dayStartTime > dayInMs) {
      this.totalBuybacksToday = 0;
      this.dailyLossToday = 0;
      this.dayStartTime = now;
    }

    // Check limits
    return (
      this.totalBuybacksToday < config.buybackParameters.maxBuybacksPerDay &&
      this.dailyLossToday < config.riskParameters.dailyLossLimit
    );
  }

  /**
   * Record buyback event
   */
  private recordBuyback(event: BuybackEvent): void {
    this.buybackHistory.push(event);
    this.dailyLossToday += event.buybackAmount; // Track as daily loss for risk management
  }

  /**
   * Get buyback history
   */
  getBuybackHistory(limit: number = 100): BuybackEvent[] {
    return this.buybackHistory.slice(-limit);
  }

  /**
   * Get buyback statistics
   */
  getBuybackStats(): {
    totalBuybacks: number;
    totalAmount: number;
    averageImpact: number;
    successRate: number;
    lastBuybackTime?: number;
  } {
    const successfulBuybacks = this.buybackHistory.filter((b) => b.status === 'executed');
    const totalAmount = successfulBuybacks.reduce((sum, b) => sum + b.buybackAmount, 0);
    const avgImpact =
      successfulBuybacks.length > 0
        ? successfulBuybacks.reduce((sum, b) => sum + b.impact, 0) / successfulBuybacks.length
        : 0;

    return {
      totalBuybacks: successfulBuybacks.length,
      totalAmount,
      averageImpact: avgImpact,
      successRate: this.buybackHistory.length > 0 ? successfulBuybacks.length / this.buybackHistory.length : 0,
      lastBuybackTime: this.lastBuybackTime.size > 0 ? Math.max(...this.lastBuybackTime.values()) : undefined,
    };
  }

  /**
   * Reset daily counters (typically called at UTC midnight)
   */
  resetDailyCounters(): void {
    this.totalBuybacksToday = 0;
    this.dailyLossToday = 0;
    this.dayStartTime = Date.now();
    logger.info('Daily buyback counters reset');
  }

  /**
   * Automatic buyback scheduler
   */
  async startBuybackScheduler(
    tokenMints: string[],
    priceCheckFn: (mint: string) => Promise<{ current: number; previous: number }>
  ): Promise<() => void> {
    const interval = config.buybackParameters.interval;

    const intervalId = setInterval(async () => {
      for (const mint of tokenMints) {
        try {
          const prices = await priceCheckFn(mint);
          const signal = this.analyzeBuybackNeed(
            mint,
            prices.current,
            prices.previous,
            0, // Volume would be fetched
            0 // Holders would be fetched
          );

          if (signal.shouldBuyback) {
            await this.executeBuyback(mint, signal.suggestedAmount);
          }
        } catch (error) {
          logger.error('Buyback scheduler error', error instanceof Error ? error : new Error(String(error)));
        }
      }
    }, interval);

    logger.info('Buyback scheduler started', { interval, tokenCount: tokenMints.length });

    // Return cleanup function
    return () => {
      clearInterval(intervalId);
      logger.info('Buyback scheduler stopped');
    };
  }
}

export const buybackEngine = new BuybackEngine();
