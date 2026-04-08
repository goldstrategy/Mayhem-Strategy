import { monitoringService } from './monitor/service';
import { tradingBot } from './bot';
import { getLogger } from './utils/logger';
import config from './config';

const logger = getLogger('Monitor');

/**
 * Standalone monitoring dashboard
 */
async function startMonitoring(): Promise<void> {
  try {
    logger.info('Starting monitoring dashboard');

    // Initialize bot for portfolio data
    await tradingBot.initialize();

    // Display monitoring dashboard every 10 seconds
    const displayInterval = setInterval(() => {
      const portfolio = tradingBot.getPortfolio();
      const positions = tradingBot.getPositions();
      const activeAlerts = monitoringService.getActiveAlerts();
      const performanceSummary = monitoringService.getPerformanceSummary();

      console.clear();
      console.log('═══════════════════════════════════════════════════════════════');
      console.log('  MAYHEM STRATEGY - MONITORING DASHBOARD');
      console.log('═══════════════════════════════════════════════════════════════\n');

      console.log('📊 PORTFOLIO STATUS');
      console.log(`   Total Value:       $${portfolio.totalValue.toFixed(2)}`);
      console.log(`   SOL Balance:       ${portfolio.solBalance.toFixed(4)} SOL`);
      console.log(`   Total P&L:         $${portfolio.totalPnL.toFixed(2)} (${(portfolio.totalPnLPercent * 100).toFixed(2)}%)`);
      console.log(
        `   Positions Value:   $${(portfolio.totalValue - portfolio.solBalance).toFixed(2)} (${(portfolio.portfolioAllocation.positions * 100).toFixed(1)}%)`
      );

      console.log('\n📈 POSITION BREAKDOWN');
      if (positions.length === 0) {
        console.log('   No open positions');
      } else {
        for (const position of positions) {
          if (position.status === 'open') {
            console.log(
              `   ${position.mint.slice(0, 8)}... | Entry: $${position.entryPrice.toFixed(6)} | Current: $${position.currentPrice.toFixed(6)} | P&L: ${(position.unrealizedPnLPercent * 100).toFixed(2)}%`
            );
          }
        }
      }

      console.log('\n📊 PERFORMANCE METRICS (24h)');
      console.log(`   Total Trades:      ${performanceSummary.totalTrades}`);
      console.log(`   Win Rate:          ${(performanceSummary.winRate * 100).toFixed(1)}%`);
      console.log(`   Avg Return/Trade:  ${performanceSummary.avgReturn.toFixed(2)}%`);
      console.log(`   Sharpe Ratio:      ${performanceSummary.sharpeRatio.toFixed(2)}`);
      console.log(`   Max Drawdown:      ${(performanceSummary.maxDrawdown * 100).toFixed(2)}%`);

      console.log('\n⚠️  ACTIVE ALERTS');
      if (activeAlerts.length === 0) {
        console.log('   No active alerts');
      } else {
        for (const alert of activeAlerts.slice(0, 5)) {
          const severity = alert.severity === 'critical' ? '🔴' : alert.severity === 'error' ? '🟠' : '🟡';
          console.log(`   ${severity} [${alert.type}] ${alert.message}`);
        }
      }

      console.log('\n═══════════════════════════════════════════════════════════════');
      console.log(`Last updated: ${new Date().toISOString()}`);
      console.log('═══════════════════════════════════════════════════════════════\n');
    }, 10000);

    // Handle shutdown
    process.on('SIGTERM', () => {
      clearInterval(displayInterval);
      logger.info('Monitoring stopped');
      process.exit(0);
    });

    process.on('SIGINT', () => {
      clearInterval(displayInterval);
      logger.info('Monitoring stopped');
      process.exit(0);
    });
  } catch (error) {
    logger.error('Monitoring failed', error instanceof Error ? error : new Error(String(error)));
    process.exit(1);
  }
}

// Start monitoring
startMonitoring();
