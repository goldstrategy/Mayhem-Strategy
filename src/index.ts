import { tradingBot } from './bot';
import { monitoringService } from './monitor/service';
import { getLogger } from './utils/logger';
import config from './config';

const logger = getLogger('Main');

/**
 * Graceful shutdown handler
 */
function setupGracefulShutdown(): void {
  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);

    try {
      await tradingBot.stop();
      logger.info('Trading bot stopped');
      process.exit(0);
    } catch (error) {
      logger.error('Error during shutdown', error instanceof Error ? error : new Error(String(error)));
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  try {
    logger.info('Starting Mayhem Strategy Trading Bot');
    logger.info('Configuration loaded', {
      tradingEnabled: config.tradingEnabled,
      rpcEndpoint: config.solanaRpcEndpoint,
      buybackEnabled: config.buybackParameters.enabled,
    });

    // Setup graceful shutdown
    setupGracefulShutdown();

    // Initialize bot
    const initialized = await tradingBot.initialize();
    if (!initialized) {
      logger.error('Failed to initialize trading bot');
      process.exit(1);
    }

    // Start trading
    await tradingBot.start();

    // Keep process alive
    setInterval(() => {
      const status = tradingBot.getStatus();
      logger.debug('Bot status', {
        running: status.running,
        openPositions: status.openPositions,
        portfolioValue: status.portfolioValue.toFixed(2),
        totalPnL: status.totalPnL.toFixed(4),
      });
    }, 30000);
  } catch (error) {
    logger.fatal('Fatal error in main', error instanceof Error ? error : new Error(String(error)));
    process.exit(1);
  }
}

// Run main
main();
