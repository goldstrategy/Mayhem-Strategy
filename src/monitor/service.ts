import axios from 'axios';
import type { Alert, AlertSeverity, PerformanceMetrics, SystemMetrics, RiskAssessment } from '@/types/index';
import { getLogger } from '@/utils/logger';
import config from '@/config';

const logger = getLogger('MonitoringService');

export class MonitoringService {
  private alerts: Map<string, Alert> = new Map();
  private performanceMetrics: PerformanceMetrics[] = [];
  private systemMetrics: SystemMetrics[] = [];
  private alertCallbacks: Map<AlertSeverity, ((alert: Alert) => Promise<void>)[]> = new Map([
    ['info', []],
    ['warning', []],
    ['error', []],
    ['critical', []],
  ]);

  constructor() {
    // Set up default alert handlers
    this.onAlert('critical', this.sendCriticalAlert.bind(this));
    this.onAlert('error', this.sendErrorAlert.bind(this));
  }

  /**
   * Record a performance metric
   */
  recordPerformanceMetric(metric: Omit<PerformanceMetrics, 'timestamp'>): void {
    this.performanceMetrics.push({
      ...metric,
      timestamp: Date.now(),
    });

    // Keep last 1000 metrics
    if (this.performanceMetrics.length > 1000) {
      this.performanceMetrics = this.performanceMetrics.slice(-1000);
    }
  }

  /**
   * Record a system metric
   */
  recordSystemMetric(metric: Omit<SystemMetrics, 'timestamp'>): void {
    this.systemMetrics.push({
      ...metric,
      timestamp: Date.now(),
    });

    // Keep last 1000 metrics
    if (this.systemMetrics.length > 1000) {
      this.systemMetrics = this.systemMetrics.slice(-1000);
    }
  }

  /**
   * Create and publish an alert
   */
  async publishAlert(
    type: string,
    severity: AlertSeverity,
    message: string,
    details?: Record<string, any>
  ): Promise<void> {
    const alert: Alert = {
      id: `alert_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      type,
      severity,
      message,
      details,
      timestamp: Date.now(),
      acknowledged: false,
    };

    this.alerts.set(alert.id, alert);

    logger.info(`Alert published: ${severity}`, {
      type,
      message,
      details,
    });

    // Trigger handlers
    const handlers = this.alertCallbacks.get(severity) || [];
    for (const handler of handlers) {
      try {
        await handler(alert);
      } catch (error) {
        logger.error('Alert handler failed', error instanceof Error ? error : new Error(String(error)));
      }
    }
  }

  /**
   * Acknowledge an alert
   */
  acknowledgeAlert(alertId: string): boolean {
    const alert = this.alerts.get(alertId);
    if (alert) {
      alert.acknowledged = true;
      return true;
    }
    return false;
  }

  /**
   * Get active (unacknowledged) alerts
   */
  getActiveAlerts(): Alert[] {
    return Array.from(this.alerts.values()).filter((a) => !a.acknowledged);
  }

  /**
   * Get all alerts with optional filtering
   */
  getAlerts(severity?: AlertSeverity, type?: string): Alert[] {
    let alerts = Array.from(this.alerts.values());

    if (severity) {
      alerts = alerts.filter((a) => a.severity === severity);
    }

    if (type) {
      alerts = alerts.filter((a) => a.type === type);
    }

    return alerts;
  }

  /**
   * Assess overall system risk
   */
  assessRisk(
    portfolioValue: number,
    dailyLoss: number,
    maxDrawdown: number,
    errorRate: number
  ): RiskAssessment {
    const portfolioRisk = Math.min(dailyLoss / config.riskParameters.dailyLossLimit, 1);
    const dayTradingRisk = portfolioRisk > 0.8 ? 1 : portfolioRisk;
    const systemRisk = errorRate > 0.05 ? 1 : errorRate / 0.05;

    let overallRisk: 'safe' | 'caution' | 'danger' | 'critical' = 'safe';
    const riskScore = (portfolioRisk + dayTradingRisk + systemRisk) / 3;

    if (riskScore > 0.8) overallRisk = 'critical';
    else if (riskScore > 0.6) overallRisk = 'danger';
    else if (riskScore > 0.4) overallRisk = 'caution';

    const recommendations: string[] = [];

    if (portfolioRisk > 0.7) {
      recommendations.push('Reduce position sizes due to high daily loss');
    }

    if (maxDrawdown > 0.3) {
      recommendations.push('Consider closing losing positions due to drawdown');
    }

    if (systemRisk > 0.7) {
      recommendations.push('System experiencing high error rate - investigate immediately');
    }

    logger.info('Risk assessment completed', {
      overallRisk,
      score: riskScore.toFixed(3),
      recommendations: recommendations.length,
    });

    return {
      portfolioRisk,
      dayTradingRisk,
      singleTokenRisk: Math.max(portfolioRisk - 0.2, 0),
      systemRisk,
      overallRisk,
      recommendations,
    };
  }

  /**
   * Get performance summary
   */
  getPerformanceSummary(timeWindowMs: number = 24 * 60 * 60 * 1000): {
    totalTrades: number;
    winRate: number;
    avgReturn: number;
    sharpeRatio: number;
    maxDrawdown: number;
  } {
    const cutoffTime = Date.now() - timeWindowMs;
    const metrics = this.performanceMetrics.filter((m) => m.timestamp > cutoffTime);

    if (metrics.length === 0) {
      return {
        totalTrades: 0,
        winRate: 0,
        avgReturn: 0,
        sharpeRatio: 0,
        maxDrawdown: 0,
      };
    }

    const latestMetric = metrics[metrics.length - 1];

    return {
      totalTrades: latestMetric.totalTradesCount,
      winRate: latestMetric.winRate,
      avgReturn: (latestMetric.totalReturn / (latestMetric.totalTradesCount || 1)) * 100,
      sharpeRatio: latestMetric.sharpeRatio,
      maxDrawdown: latestMetric.maxDrawdown,
    };
  }

  /**
   * Register alert handler
   */
  onAlert(severity: AlertSeverity, handler: (alert: Alert) => Promise<void>): void {
    const handlers = this.alertCallbacks.get(severity) || [];
    handlers.push(handler);
    this.alertCallbacks.set(severity, handlers);
  }

  /**
   * Send critical alert
   */
  private async sendCriticalAlert(alert: Alert): Promise<void> {
    if (!config.alertWebhookUrl) {
      logger.warn('Alert webhook URL not configured');
      return;
    }

    try {
      await axios.post(config.alertWebhookUrl, {
        level: 'CRITICAL',
        title: alert.type,
        message: alert.message,
        details: alert.details,
        timestamp: new Date(alert.timestamp).toISOString(),
      });

      logger.info('Critical alert sent to webhook');
    } catch (error) {
      logger.error('Failed to send critical alert', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Send error alert
   */
  private async sendErrorAlert(alert: Alert): Promise<void> {
    if (!config.alertWebhookUrl) {
      return;
    }

    try {
      await axios.post(config.alertWebhookUrl, {
        level: 'ERROR',
        title: alert.type,
        message: alert.message,
        details: alert.details,
        timestamp: new Date(alert.timestamp).toISOString(),
      });
    } catch (error) {
      logger.error('Failed to send error alert', error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Start metrics collection interval
   */
  startMetricsCollection(collectFn: () => Promise<void>, intervalMs: number = 5000): () => void {
    const intervalId = setInterval(async () => {
      try {
        await collectFn();
      } catch (error) {
        logger.error('Metrics collection failed', error instanceof Error ? error : new Error(String(error)));
      }
    }, intervalMs);

    return () => {
      clearInterval(intervalId);
      logger.info('Metrics collection stopped');
    };
  }
}

export const monitoringService = new MonitoringService();
