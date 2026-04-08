import 'dotenv/config';
import { z } from 'zod';
import type { Config, RiskParameters, BuybackParameters, StrategyConfig } from '@/types/index';

// Validation schemas
const RiskParametersSchema = z.object({
  maxLossThreshold: z.number().min(0).max(1),
  stopLossPercentage: z.number().min(0).max(1),
  takeProfitPercentage: z.number().positive(),
  dailyLossLimit: z.number().positive(),
  maxPositionSize: z.number().positive(),
  maxOpenPositions: z.number().positive().int(),
  minLiquidity: z.number().positive(),
  maxSlippage: z.number().min(0).max(1),
});

const BuybackParametersSchema = z.object({
  enabled: z.boolean(),
  threshold: z.number().min(0).max(1),
  amount: z.number().positive(),
  interval: z.number().positive().int(),
  targetPriceFloor: z.number().positive(),
  maxBuybacksPerDay: z.number().positive().int(),
});

const StrategyConfigSchema = z.object({
  enabled: z.boolean(),
  name: z.string(),
  parameters: z.record(z.any()),
  riskLevel: z.enum(['low', 'medium', 'high']),
});

const ConfigSchema = z.object({
  solanaRpcEndpoint: z.string().url(),
  solanaCommitment: z.enum(['confirmed', 'finalized']),
  solanaWebsocketEndpoint: z.string().url().optional(),
  walletPrivateKey: z.string(),
  walletAddress: z.string(),
  tradingEnabled: z.boolean(),
  maxSlippage: z.number().min(0).max(1),
  minLiquidity: z.number().positive(),
  strategies: z.record(StrategyConfigSchema),
  riskParameters: RiskParametersSchema,
  buybackParameters: BuybackParametersSchema,
  monitoringEnabled: z.boolean(),
  alertWebhookUrl: z.string().url().optional(),
  logLevel: z.enum(['debug', 'info', 'warn', 'error']),
});

function loadConfig(): Config {
  const config: Partial<Config> = {
    solanaRpcEndpoint: process.env.SOLANA_RPC_ENDPOINT || 'https://api.mainnet-beta.solana.com',
    solanaCommitment: (process.env.SOLANA_COMMITMENT as 'confirmed' | 'finalized') || 'confirmed',
    solanaWebsocketEndpoint: process.env.SOLANA_WEBSOCKET_ENDPOINT,
    walletPrivateKey: process.env.PRIVATE_KEY || '',
    walletAddress: process.env.WALLET_ADDRESS || '',
    tradingEnabled: process.env.TRADING_ENABLED === 'true',
    maxSlippage: parseFloat(process.env.MAX_SLIPPAGE || '0.02'),
    minLiquidity: parseFloat(process.env.MIN_LIQUIDITY || '1000'),
    strategies: {
      mayhem: {
        enabled: process.env.MAYHEM_ENABLED === 'true',
        name: 'Mayhem Exploitation',
        parameters: {
          watchPumpDuration: parseInt(process.env.WATCH_PUMP_DURATION || '120000'),
          entryAfterHypeMs: parseInt(process.env.ENTRY_AFTER_HYPE_MS || '5000'),
          exitPriceMultiplier: parseFloat(process.env.EXIT_PRICE_MULTIPLIER || '1.5'),
        },
        riskLevel: 'medium',
      },
    },
    riskParameters: {
      maxLossThreshold: parseFloat(process.env.MAX_LOSS_THRESHOLD || '0.20'),
      stopLossPercentage: parseFloat(process.env.STOP_LOSS_PERCENTAGE || '0.10'),
      takeProfitPercentage: parseFloat(process.env.TAKE_PROFIT_PERCENTAGE || '0.25'),
      dailyLossLimit: parseFloat(process.env.DAILY_LOSS_LIMIT || '100'),
      maxPositionSize: parseFloat(process.env.MAX_POSITION_SIZE || '1000'),
      maxOpenPositions: 10,
      minLiquidity: parseFloat(process.env.MIN_LIQUIDITY || '1000'),
      maxSlippage: parseFloat(process.env.MAX_SLIPPAGE || '0.02'),
    },
    buybackParameters: {
      enabled: process.env.BUYBACK_ENABLED === 'true',
      threshold: parseFloat(process.env.BUYBACK_THRESHOLD || '0.15'),
      amount: parseFloat(process.env.BUYBACK_AMOUNT || '50'),
      interval: parseInt(process.env.BUYBACK_INTERVAL || '60000'),
      targetPriceFloor: parseFloat(process.env.TARGET_PRICE_FLOOR || '0.00005'),
      maxBuybacksPerDay: 10,
    },
    monitoringEnabled: process.env.MONITORING_ENABLED === 'true',
    alertWebhookUrl: process.env.ALERT_WEBHOOK_URL,
    logLevel: (process.env.LOG_LEVEL as 'debug' | 'info' | 'warn' | 'error') || 'info',
  };

  try {
    const validated = ConfigSchema.parse(config);
    return validated;
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error('Configuration validation failed:', error.errors);
      throw new Error(`Invalid configuration: ${error.message}`);
    }
    throw error;
  }
}

const config = loadConfig();

export default config;
export { loadConfig };
