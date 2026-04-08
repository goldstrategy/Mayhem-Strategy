import type { Position, Portfolio, StrategySignal } from '@/types/index';
import { solanaService } from '@/services/solana';
import { pumpFunService } from '@/services/pumpfun';
import { dexService } from '@/services/dex';
import { buybackEngine } from '@/services/buyback';
import { mayhemStrategy } from '@/strategies/mayhem';
import { monitoringService } from '@/monitor/service';
import { getLogger } from '@/utils/logger';
import config from '@/config';

const logger = getLogger('TradingBot');

export class TradingBot {
  private positions: Map<string, Position> = new Map();
  private portfolio: Portfolio = {
    totalValue: 0,
    solBalance: 0,
    tokenPositions: [],
    totalPnL: 0,
    totalPnLPercent: 0,
    portfolioAllocation: {
      cash: 0,
      positions: 0,
    },
  };
  private running: boolean = false;
  private cleanupFunctions: Array<() => void> = [];

  /**
   * Initialize the trading bot
   */
  async initialize(): Promise<boolean> {
    try {
      logger.info('Initializing Mayhem Strategy Trading Bot');

      // Verify Solana connection
      const isHealthy = await solanaService.healthCheck();
      if (!isHealthy) {
        throw new Error('Solana connection failed');
      }

      // Get initial balance
      const balance = await solanaService.getBalance();
      logger.info('Initial wallet balance', { balanceSOL: balance.toFixed(4) });

      // Update portfolio
      await this.updatePortfolio();

      logger.info('Trading Bot initialized successfully');
      return true;
    } catch (error) {
      logger.error('Initialization failed', error instanceof Error ? error : new Error(String(error)));
      return false;
    }
  }

  /**
   * Start the trading bot
   */
  async start(): Promise<void> {
    if (this.running) {
      logger.warn('Bot already running');
      return;
    }

    try {
      this.running = true;
      logger.info('Starting Trading Bot');

      if (!config.tradingEnabled) {
        logger.warn('Trading is disabled in configuration');
        return;
      }

      // Start metrics collection
      const metricsCleanup = monitoringService.startMetricsCollection(
        async () => this.collectMetrics(),
        5000
      );
      this.cleanupFunctions.push(metricsCleanup);

      // Start buyback scheduler if enabled
      if (config.buybackParameters.enabled) {
        const buybackCleanup = await buybackEngine.startBuybackScheduler(
          Array.from(this.positions.keys()),
          async (mint) => {
            const position = this.positions.get(mint);
            return {
              current: position?.currentPrice || 0,
              previous: position?.entryPrice || 0,
            };
          }
        );
        this.cleanupFunctions.push(buybackCleanup);
      }

      // Start main trading loop
      await this.tradingLoop();
    } catch (error) {
      logger.error('Failed to start trading bot', error instanceof Error ? error : new Error(String(error)));
      this.running = false;
    }
  }

  /**
   * Stop the trading bot
   */
  async stop(): Promise<void> {
    if (!this.running) {
      logger.warn('Bot is not running');
      return;
    }

    try {
      this.running = false;
      logger.info('Stopping Trading Bot');

      // Execute cleanup functions
      for (const cleanup of this.cleanupFunctions) {
        try {
          cleanup();
        } catch (error) {
          logger.error('Cleanup failed', error instanceof Error ? error : new Error(String(error)));
        }
      }
      this.cleanupFunctions = [];

      // Close all open positions
      await this.closeAllPositions();

      logger.info('Trading Bot stopped');
    } catch (error) {
      logger.error('Error during shutdown', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Main trading loop
   */
  private async tradingLoop(): Promise<void> {
    const pollInterval = 5000; // 5 seconds

    while (this.running) {
      try {
        // Scan for new opportunities
        if (config.strategies.mayhem.enabled) {
          await this.scanMayhemOpportunities();
        }

        // Manage existing positions
        await this.managePositions();

        // Update portfolio
        await this.updatePortfolio();

        // Check risk levels
        await this.checkRiskLevels();

        // Wait before next iteration
        await new Promise((resolve) => setTimeout(resolve, pollInterval));
      } catch (error) {
        logger.error('Trading loop error', error instanceof Error ? error : new Error(String(error)));
        
        // Publish error alert
        await monitoringService.publishAlert(
          'trading_loop_error',
          'error',
          error instanceof Error ? error.message : 'Unknown error in trading loop',
          { timestamp: Date.now() }
        );

        // Continue loop
        await new Promise((resolve) => setTimeout(resolve, pollInterval));
      }
    }
  }

  /**
   * Scan for Mayhem opportunities
   */
  private async scanMayhemOpportunities(): Promise<void> {
    try {
      const newTokens = await pumpFunService.getNewTokens(50);

      for (const token of newTokens) {
        if (this.positions.has(token.mint)) continue; // Already holding this token
        if (this.positions.size >= config.riskParameters.maxOpenPositions) break; // Position limit

        const signal = await mayhemStrategy.analyzeMayhemOpportunity(token.mint);

        if (signal && (signal.signal === 'strong_buy' || signal.signal === 'buy')) {
          await this.executeEntry(token.mint, signal);
        }
      }
    } catch (error) {
      logger.error('Mayhem opportunity scan failed', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Execute position entry
   */
  private async executeEntry(mint: string, signal: ReturnType<typeof mayhemStrategy.analyzeMayhemOpportunity>): Promise<void> {
    try {
      if (!signal) return;

      logger.info('Executing entry signal', {
        mint,
        signal: signal.signal,
        confidence: signal.confidence,
      });

      // Create position (simplified - actual implementation would execute swap)
      const position: Position = {
        id: `pos_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        mint,
        entryPrice: signal.suggestedEntryPrice || 0.0001,
        currentPrice: signal.suggestedEntryPrice || 0.0001,
        quantity: config.riskParameters.maxPositionSize,
        value: config.riskParameters.maxPositionSize * (signal.suggestedEntryPrice || 0.0001),
        unrealizedPnL: 0,
        unrealizedPnLPercent: 0,
        status: 'open',
        openedAt: Date.now(),
        orders: [],
      };

      this.positions.set(mint, position);
      mayhemStrategy.recordPosition(position);

      logger.info('Position opened', {
        mint,
        quantity: position.quantity,
        entryValue: position.value,
      });
    } catch (error) {
      logger.error('Position entry failed', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Manage existing positions
   */
  private async managePositions(): Promise<void> {
    for (const [mint, position] of this.positions) {
      if (position.status !== 'open') continue;

      try {
        // Check exit conditions
        if (mayhemStrategy.shouldExit(position)) {
          await this.closePosition(mint);
        }

        // Update position values (would fetch market price)
        // This is simplified - real implementation would fetch actual prices
        const priceChange = (Math.random() - 0.5) * 0.01; // Random ±0.5% for demo
        position.currentPrice = position.entryPrice * (1 + priceChange);
        position.unrealizedPnL = (position.currentPrice - position.entryPrice) * position.quantity;
        position.unrealizedPnLPercent = (position.currentPrice - position.entryPrice) / position.entryPrice;
      } catch (error) {
        logger.error('Position management error', error instanceof Error ? error : new Error(String(error)));
      }
    }
  }

  /**
   * Close a position
   */
  private async closePosition(mint: string): Promise<void> {
    try {
      const position = this.positions.get(mint);
      if (!position) return;

      logger.info('Closing position', {
        mint,
        pnl: position.unrealizedPnL,
        pnlPercent: (position.unrealizedPnLPercent * 100).toFixed(2) + '%',
      });

      position.status = 'closed';
      position.closedAt = Date.now();
      mayhemStrategy.closePosition(mint);

      // Remove from tracking
      this.positions.delete(mint);
    } catch (error) {
      logger.error('Position close failed', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Close all positions
   */
  private async closeAllPositions(): Promise<void> {
    const openPositions = Array.from(this.positions.keys()).filter(
      (mint) => this.positions.get(mint)?.status === 'open'
    );

    for (const mint of openPositions) {
      await this.closePosition(mint);
    }

    logger.info('All positions closed', { count: openPositions.length });
  }

  /**
   * Update portfolio values
   */
  private async updatePortfolio(): Promise<void> {
    try {
      const solBalance = await solanaService.getBalance();

      let positionsValue = 0;
      let totalPnL = 0;

      for (const position of this.positions.values()) {
        if (position.status === 'open') {
          positionsValue += position.value;
          totalPnL += position.unrealizedPnL;
        }
      }

      this.portfolio = {
        totalValue: solBalance + positionsValue,
        solBalance,
        tokenPositions: Array.from(this.positions.values()),
        totalPnL,
        totalPnLPercent: this.portfolio.totalValue > 0 ? totalPnL / this.portfolio.totalValue : 0,
        portfolioAllocation: {
          cash: solBalance / (solBalance + positionsValue || 1),
          positions: positionsValue / (solBalance + positionsValue || 1),
        },
      };
    } catch (error) {
      logger.error('Portfolio update failed', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Check risk levels
   */
  private async checkRiskLevels(): Promise<void> {
    const assessment = monitoringService.assessRisk(
      this.portfolio.totalValue,
      Math.abs(Math.min(this.portfolio.totalPnL, 0)),
      0, // maxDrawdown would compute from history
      0 // errorRate would track from system metrics
    );

    if (assessment.overallRisk === 'critical') {
      await monitoringService.publishAlert(
        'risk_critical',
        'critical',
        'Portfolio risk assessment is CRITICAL',
        {
          riskLevel: assessment.overallRisk,
          recommendations: assessment.recommendations,
        }
      );

      // Consider stopping trading
      if (true) { // Could add flag for auto-shutdown
        logger.error('Critical risk detected - consider manual intervention');
      }
    } else if (assessment.overallRisk === 'danger') {
      await monitoringService.publishAlert(
        'risk_danger',
        'error',
        'Portfolio risk is in DANGER zone',
        {
          riskLevel: assessment.overallRisk,
          recommendations: assessment.recommendations,
        }
      );
    }
  }

  /**
   * Collect system metrics
   */
  private async collectMetrics(): Promise<void> {
    try {
      // Record system metrics
      monitoringService.recordSystemMetric({
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage().heapUsed / 1024 / 1024, // MB
        cpuUsage: process.cpuUsage().user / 1000, // ms
        rpcLatency: 100, // Would measure actual RPC latency
        tradesProcessed: this.positions.size,
        errorRate: 0, // Would track actual errors
      });

      // Record performance metrics
      const openPositions = Array.from(this.positions.values()).filter((p) => p.status === 'open');
      const closedPositions = Array.from(this.positions.values()).filter((p) => p.status === 'closed');
      const winningTrades = closedPositions.filter((p) => p.unrealizedPnL > 0);

      monitoringService.recordPerformanceMetric({
        totalTradesCount: this.positions.size,
        winningTradesCount: winningTrades.length,
        losingTradesCount: closedPositions.length - winningTrades.length,
        winRate: closedPositions.length > 0 ? winningTrades.length / closedPositions.length : 0,
        avgWin: winningTrades.length > 0 ? winningTrades.reduce((s, p) => s + p.unrealizedPnL, 0) / winningTrades.length : 0,
        avgLoss: closedPositions.filter((p) => p.unrealizedPnL < 0).length > 0
          ? closedPositions.filter((p) => p.unrealizedPnL < 0).reduce((s, p) => s + p.unrealizedPnL, 0) /
            closedPositions.filter((p) => p.unrealizedPnL < 0).length
          : 0,
        profitFactor: 1.5, // Would calculate properly
        maxDrawdown: 0.1, // Would calculate from positions history
        sharpeRatio: 1.0, // Would calculate properly
        totalReturn: this.portfolio.totalPnL,
      });
    } catch (error) {
      logger.error('Metrics collection failed', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Get current portfolio
   */
  getPortfolio(): Portfolio {
    return this.portfolio;
  }

  /**
   * Get current positions
   */
  getPositions(): Position[] {
    return Array.from(this.positions.values());
  }

  /**
   * Get trading bot status
   */
  getStatus(): {
    running: boolean;
    openPositions: number;
    portfolioValue: number;
    totalPnL: number;
  } {
    return {
      running: this.running,
      openPositions: Array.from(this.positions.values()).filter((p) => p.status === 'open').length,
      portfolioValue: this.portfolio.totalValue,
      totalPnL: this.portfolio.totalPnL,
    };
  }
}

export const tradingBot = new TradingBot();
