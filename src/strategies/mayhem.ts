import type { MayhemMetrics, MayhemSignal, StrategySignal, TradeOrder, Position } from '@/types/index';
import { pumpFunService } from '@/services/pumpfun';
import { dexService } from '@/services/dex';
import { getLogger } from '@/utils/logger';
import config from '@/config';

const logger = getLogger('MayhemStrategy');

interface MayhemAnalysisContext {
  tokenMint: string;
  initialPrice: number;
  buyCount: number;
  buyVolume: number;
  buyPressure: number;
  volatility: number;
  timeInMarket: number;
}

export class MayhemStrategy {
  private positions: Map<string, Position> = new Map();
  private entryPrices: Map<string, number> = new Map();
  private lastAnalysis: Map<string, MayhemAnalysisContext> = new Map();

  /**
   * Analyze a token for Mayhem exploitation opportunity
   */
  async analyzeMayhemOpportunity(mint: string): Promise<MayhemSignal | null> {
    try {
      const metadata = await pumpFunService.getTokenMetadata(mint);
      const bondingCurve = await pumpFunService.getBondingCurveData(mint);
      const recentTrades = await pumpFunService.getRecentTrades(mint, 200);

      if (!metadata || !bondingCurve || recentTrades.length === 0) {
        logger.warn('Insufficient data for Mayhem analysis', { mint });
        return null;
      }

      // Calculate metrics
      const metrics = this.calculateMayhemMetrics(mint, recentTrades, bondingCurve);

      // Generate signal
      const signal = this.generateSignal(metrics);

      logger.info('Mayhem opportunity analyzed', {
        mint,
        signal: signal.signal,
        confidence: signal.confidence,
      });

      return signal;
    } catch (error) {
      logger.error('Mayhem analysis failed', error instanceof Error ? error : new Error(String(error)));
      return null;
    }
  }

  /**
   * Calculate Mayhem-specific metrics
   */
  private calculateMayhemMetrics(
    mint: string,
    trades: any[],
    bondingCurve: any
  ): MayhemMetrics {
    const pumpMetrics = pumpFunService.calculatePumpMetrics(trades);

    // Calculate volatility
    const prices = trades.map((t) => ({
      price: t.sol_amount / t.token_amount,
      time: t.timestamp,
    }));

    const volatility = this.calculateVolatility(prices);

    // Calculate hype score based on buy pressure and volume
    const hypeScore = (pumpMetrics.buyPressure * 0.6 + Math.min(pumpMetrics.buyCount / 50, 1) * 0.4) * 100;

    // Calculate time to Raydium migration (if applicable)
    const timeToRadium = bondingCurve.real_sol_reserves ?
      (5 - bondingCurve.real_sol_reserves) * (60000 / pumpMetrics.buyVolume) : undefined;

    const metrics: MayhemMetrics = {
      tokenMint: mint,
      hypePhase: this.getHypePhase(hypeScore),
      hypeScore,
      buyPressure: pumpMetrics.buyPressure,
      sellPressure: 1 - pumpMetrics.buyPressure,
      volatility,
      timeToRadium,
      mayhemActivity: pumpMetrics.buyPressure > 0.7 && pumpMetrics.buyCount > 20,
    };

    this.lastAnalysis.set(mint, {
      tokenMint: mint,
      initialPrice: prices[0]?.price || 0,
      buyCount: pumpMetrics.buyCount,
      buyVolume: pumpMetrics.buyVolume,
      buyPressure: pumpMetrics.buyPressure,
      volatility,
      timeInMarket: Date.now() - (trades[0]?.timestamp || Date.now()),
    });

    return metrics;
  }

  /**
   * Determine hype phase (1-5)
   */
  private getHypePhase(hypeScore: number): number {
    if (hypeScore < 20) return 1;
    if (hypeScore < 40) return 2;
    if (hypeScore < 60) return 3;
    if (hypeScore < 80) return 4;
    return 5;
  }

  /**
   * Calculate price volatility
   */
  private calculateVolatility(prices: Array<{ price: number; time: number }>): number {
    if (prices.length < 2) return 0;

    const returns = [];
    for (let i = 1; i < prices.length; i++) {
      const ret = Math.log(prices[i].price / prices[i - 1].price);
      returns.push(ret);
    }

    const meanReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((a, r) => a + Math.pow(r - meanReturn, 2), 0) / returns.length;

    return Math.sqrt(variance);
  }

  /**
   * Generate trading signal from metrics
   */
  private generateSignal(metrics: MayhemMetrics): MayhemSignal {
    let signal: MayhemSignal['signal'] = 'hold';
    let confidence = 0;
    let reasoning = '';
    let suggestedEntryPrice = 0;
    let potentialProfit = 0;

    // Strong buy conditions
    if (
      metrics.mayhemActivity &&
      metrics.hypePhase >= 3 &&
      metrics.buyPressure > 0.7 &&
      metrics.volatility < 0.5
    ) {
      signal = 'strong_buy';
      confidence = Math.min(metrics.buyPressure * metrics.hypeScore / 100, 1);
      reasoning = `Strong Mayhem pump detected: Hype phase ${metrics.hypePhase}, Buy pressure ${(metrics.buyPressure * 100).toFixed(1)}%`;
      potentialProfit = 1.5; // 50% potential
    }
    // Buy conditions
    else if (
      metrics.mayhemActivity &&
      metrics.hypePhase >= 2 &&
      metrics.buyPressure > 0.6
    ) {
      signal = 'buy';
      confidence = metrics.buyPressure * 0.8;
      reasoning = `Mayhem pump detected: Hype phase ${metrics.hypePhase}, Buy pressure ${(metrics.buyPressure * 100).toFixed(1)}%`;
      potentialProfit = 1.3; // 30% potential
    }
    // Sell conditions
    else if (metrics.buyPressure < 0.3 && metrics.hypePhase <= 2) {
      signal = 'sell';
      confidence = (1 - metrics.buyPressure) * 0.8;
      reasoning = 'Hype declining: Low buy pressure and low hype phase detected';
      potentialProfit = 0.9;
    }
    // Hold
    else {
      signal = 'hold';
      confidence = 0.5;
      reasoning = 'Mixed signals: Waiting for clearer direction';
      potentialProfit = 1.0;
    }

    return {
      tokenMint: metrics.tokenMint,
      signal,
      confidence,
      reasoning,
      timestamp: Date.now(),
      suggestedEntryPrice,
      potentialProfit,
    };
  }

  /**
   * Generate strategy signal from Mayhem signal
   */
  toStrategySignal(mayhemSignal: MayhemSignal): StrategySignal {
    return {
      strategy: 'mayhem',
      signal: mayhemSignal.signal === 'strong_buy' ? 'buy' : mayhemSignal.signal,
      confidence: mayhemSignal.confidence,
      metadata: {
        reasoning: mayhemSignal.reasoning,
        potentialProfit: mayhemSignal.potentialProfit,
      },
      timestamp: mayhemSignal.timestamp,
    };
  }

  /**
   * Monitor for entry opportunities
   */
  async monitorForEntry(mint: string, durationMs: number = 120000): Promise<boolean> {
    logger.info('Starting Mayhem monitoring', { mint, durationMs });

    const startTime = Date.now();
    const endTime = startTime + durationMs;

    try {
      while (Date.now() < endTime) {
        const signal = await this.analyzeMayhemOpportunity(mint);

        if (signal && (signal.signal === 'strong_buy' || signal.signal === 'buy')) {
          logger.info('Entry opportunity found', {
            mint,
            signal: signal.signal,
            confidence: signal.confidence,
          });
          return true;
        }

        // Check every 5 seconds
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }

      logger.info('No entry opportunity found during monitoring period', { mint });
      return false;
    } catch (error) {
      logger.error('Monitoring failed', error instanceof Error ? error : new Error(String(error)));
      return false;
    }
  }

  /**
   * Determine exit conditions
   */
  shouldExit(position: Position): boolean {
    if (!position) return false;

    const unrealizedPnLPercent = position.unrealizedPnLPercent;
    const exitMultiplier = config.strategies.mayhem.parameters.exitPriceMultiplier || 1.5;

    // Take profit
    if (unrealizedPnLPercent >= config.riskParameters.takeProfitPercentage) {
      logger.info('Exit signal: Take profit reached', {
        mint: position.mint,
        pnl: unrealizedPnLPercent,
      });
      return true;
    }

    // Stop loss
    if (unrealizedPnLPercent <= -config.riskParameters.stopLossPercentage) {
      logger.info('Exit signal: Stop loss triggered', {
        mint: position.mint,
        pnl: unrealizedPnLPercent,
      });
      return true;
    }

    return false;
  }

  /**
   * Get current positions
   */
  getPositions(): Position[] {
    return Array.from(this.positions.values());
  }

  /**
   * Record a position
   */
  recordPosition(position: Position): void {
    this.positions.set(position.mint, position);
    this.entryPrices.set(position.mint, position.entryPrice);
  }

  /**
   * Close a position
   */
  closePosition(mint: string): void {
    const position = this.positions.get(mint);
    if (position) {
      position.status = 'closed';
      position.closedAt = Date.now();
      logger.info('Position closed', {
        mint,
        pnl: position.unrealizedPnL,
        pnlPercent: position.unrealizedPnLPercent,
      });
    }
  }
}

export const mayhemStrategy = new MayhemStrategy();
