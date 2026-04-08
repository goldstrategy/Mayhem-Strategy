import { buybackEngine } from './services/buyback';
import { pumpFunService } from './services/pumpfun';
import { tradingBot } from './bot';
import { getLogger } from './utils/logger';
import config from './config';

const logger = getLogger('BuybackDaemon');

/**
 * Standalone buyback daemon
 */
async function startBuybackDaemon(): Promise<void> {
  try {
    if (!config.buybackParameters.enabled) {
      logger.warn('Buyback is disabled in configuration');
      process.exit(0);
    }

    logger.info('Starting Buyback Daemon');
    logger.info('Configuration', {
      enabled: config.buybackParameters.enabled,
      threshold: (config.buybackParameters.threshold * 100).toFixed(1) + '%',
      amount: config.buybackParameters.amount,
      interval: config.buybackParameters.interval + 'ms',
      targetPriceFloor: config.buybackParameters.targetPriceFloor,
    });

    // Initialize bot
    await tradingBot.initialize();

    // Track tokens to monitor
    const monitoredTokens = new Set<string>();
    let lastUpdate = 0;

    // Main loop
    const mainLoop = setInterval(async () => {
      try {
        const positions = tradingBot.getPositions();

        // Add new positions to monitoring
        for (const position of positions) {
          if (position.status === 'open') {
            monitoredTokens.add(position.mint);
          }
        }

        // Remove closed positions
        for (const token of monitoredTokens) {
          const position = positions.find((p) => p.mint === token);
          if (!position || position.status !== 'open') {
            monitoredTokens.delete(token);
          }
        }

        // Check each token
        for (const mint of monitoredTokens) {
          try {
            const position = positions.find((p) => p.mint === mint);
            if (!position || position.status !== 'open') continue;

            // Get current price from market
            const marketData = await pumpFunService.getMarketData([mint]);
            const tokenData = marketData.get(mint);

            if (!tokenData) {
              logger.warn('Could not get market data for token', { mint });
              continue;
            }

            // Analyze buyback need
            const signal = buybackEngine.analyzeBuybackNeed(
              mint,
              tokenData.price,
              position.entryPrice,
              tokenData.volume24h,
              tokenData.holders
            );

            if (signal.shouldBuyback) {
              logger.info('Buyback signal detected', {
                mint,
                reason: signal.reason,
                suggestedAmount: signal.suggestedAmount,
              });

              // Execute buyback
              const result = await buybackEngine.executeBuyback(mint, signal.suggestedAmount);

              if (result.success) {
                logger.info('Buyback executed', {
                  mint,
                  amount: signal.suggestedAmount,
                  txSignature: result.txSignature,
                });
              } else {
                logger.warn('Buyback failed', {
                  mint,
                  error: result.error,
                });
              }
            }
          } catch (error) {
            logger.error('Buyback processing error', error instanceof Error ? error : new Error(String(error)));
          }
        }

        // Log statistics every 60 seconds
        const now = Date.now();
        if (now - lastUpdate > 60000) {
          const stats = buybackEngine.getBuybackStats();
          logger.info('Buyback statistics', {
            totalBuybacks: stats.totalBuybacks,
            totalAmount: stats.totalAmount.toFixed(2),
            averageImpact: (stats.averageImpact * 100).toFixed(2) + '%',
            successRate: (stats.successRate * 100).toFixed(1) + '%',
          });
          lastUpdate = now;
        }
      } catch (error) {
        logger.error('Main loop error', error instanceof Error ? error : new Error(String(error)));
      }
    }, config.buybackParameters.interval);

    // Handle shutdown
    const shutdown = (signal: string) => {
      logger.info(`Received ${signal}, shutting down gracefully...`);
      clearInterval(mainLoop);
      logger.info('Buyback daemon stopped');
      process.exit(0);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    logger.info('Buyback daemon running, monitoring', {
      interval: config.buybackParameters.interval + 'ms',
    });
  } catch (error) {
    logger.error('Buyback daemon failed', error instanceof Error ? error : new Error(String(error)));
    process.exit(1);
  }
}

// Start daemon
startBuybackDaemon();
