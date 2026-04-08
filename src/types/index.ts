import { PublicKey } from '@solana/web3.js';

// ============ Market Types ============

export interface Token {
  mint: PublicKey;
  symbol: string;
  decimals: number;
  name: string;
  supply: bigint;
}

export interface TokenMetadata {
  mint: string;
  name: string;
  symbol: string;
  decimals: number;
  tokenType: 'creator' | 'bondingCurve';
  raydiumPool?: string;
  pumpFunMint?: string;
}

export interface MarketData {
  mint: string;
  price: number;
  liquidity: number;
  volume24h: number;
  holders: number;
  priceChange24h: number;
  marketCap: number;
  timestamp: number;
}

export interface OrderBook {
  bids: [price: number, liquidity: number][];
  asks: [price: number, liquidity: number][];
  spread: number;
  midPrice: number;
}

// ============ Trading Types ============

export type TradeType = 'buy' | 'sell';
export type OrderStatus = 'pending' | 'executed' | 'failed' | 'cancelled';
export type PositionStatus = 'open' | 'closed' | 'liquidated';

export interface TradeOrder {
  id: string;
  type: TradeType;
  mint: string;
  amount: number;
  price: number;
  timestamp: number;
  status: OrderStatus;
  slippage: number;
  txSignature?: string;
}

export interface Position {
  id: string;
  mint: string;
  entryPrice: number;
  currentPrice: number;
  quantity: number;
  value: number;
  unrealizedPnL: number;
  unrealizedPnLPercent: number;
  status: PositionStatus;
  openedAt: number;
  closedAt?: number;
  orders: TradeOrder[];
}

export interface Portfolio {
  totalValue: number;
  solBalance: number;
  tokenPositions: Position[];
  totalPnL: number;
  totalPnLPercent: number;
  portfolioAllocation: {
    cash: number;
    positions: number;
  };
}

// ============ Mayhem Bot Types ============

export interface MayhemToken {
  mint: string;
  creator: string;
  launchTime: number;
  bondingCurveAddress: string;
  isVirtualSolReserves: boolean;
  virtualSolReserves: number;
  virtualTokenReserves: number;
  initialBuy?: number;
}

export interface MayhemMetrics {
  tokenMint: string;
  hypePhase: number;
  hypeScore: number;
  buyPressure: number;
  sellPressure: number;
  volatility: number;
  timeToRadium?: number;
  mayhemActivity: boolean;
}

export interface MayhemSignal {
  tokenMint: string;
  signal: 'strong_buy' | 'buy' | 'hold' | 'sell' | 'strong_sell';
  confidence: number;
  reasoning: string;
  timestamp: number;
  suggestedEntryPrice?: number;
  potentialProfit?: number;
}

// ============ Strategy Types ============

export interface StrategyConfig {
  enabled: boolean;
  name: string;
  parameters: Record<string, any>;
  riskLevel: 'low' | 'medium' | 'high';
}

export interface StrategySignal {
  strategy: string;
  signal: 'buy' | 'sell' | 'hold';
  confidence: number;
  metadata: Record<string, any>;
  timestamp: number;
}

export interface BuybackSignal {
  shouldBuyback: boolean;
  reason: string;
  suggestedAmount: number;
  expectedImpact: number;
  confidence: number;
  timestamp: number;
}

// ============ Monitoring Types ============

export type AlertSeverity = 'info' | 'warning' | 'error' | 'critical';

export interface Alert {
  id: string;
  type: string;
  severity: AlertSeverity;
  message: string;
  details?: Record<string, any>;
  timestamp: number;
  acknowledged: boolean;
}

export interface SystemMetrics {
  timestamp: number;
  uptime: number;
  memoryUsage: number;
  cpuUsage: number;
  rpcLatency: number;
  tradesProcessed: number;
  errorRate: number;
}

export interface PerformanceMetrics {
  timestamp: number;
  totalTradesCount: number;
  winningTradesCount: number;
  losingTradesCount: number;
  winRate: number;
  avgWin: number;
  avgLoss: number;
  profitFactor: number;
  maxDrawdown: number;
  sharpeRatio: number;
  totalReturn: number;
}

// ============ Risk Management Types ============

export interface RiskParameters {
  maxLossThreshold: number;
  stopLossPercentage: number;
  takeProfitPercentage: number;
  dailyLossLimit: number;
  maxPositionSize: number;
  maxOpenPositions: number;
  minLiquidity: number;
  maxSlippage: number;
}

export interface RiskAssessment {
  portfolioRisk: number;
  dayTradingRisk: number;
  singleTokenRisk: number;
  systemRisk: number;
  overallRisk: 'safe' | 'caution' | 'danger' | 'critical';
  recommendations: string[];
}

// ============ Buyback Types ============

export interface BuybackParameters {
  enabled: boolean;
  threshold: number;
  amount: number;
  interval: number;
  targetPriceFloor: number;
  maxBuybacksPerDay: number;
}

export interface BuybackEvent {
  id: string;
  timestamp: number;
  priceBeforeBuyback: number;
  buybackAmount: number;
  txSignature?: string;
  status: OrderStatus;
  impact: number;
  reason: string;
}

export interface LiquidityManagement {
  targetMint: string;
  targetLiquidityPercentage: number;
  currentLiquidity: number;
  targetLiquidity: number;
  rebalanceThreshold: number;
  minLiquidityBuffer: number;
}

// ============ Configuration Types ============

export interface Config {
  // Solana
  solanaRpcEndpoint: string;
  solanaCommitment: 'confirmed' | 'finalized';
  solanaWebsocketEndpoint?: string;

  // Wallet
  walletPrivateKey: string;
  walletAddress: string;

  // Trading
  tradingEnabled: boolean;
  maxSlippage: number;
  minLiquidity: number;

  // Strategies
  strategies: Record<string, StrategyConfig>;

  // Risk Management
  riskParameters: RiskParameters;

  // Buyback
  buybackParameters: BuybackParameters;

  // Monitoring
  monitoringEnabled: boolean;
  alertWebhookUrl?: string;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
}

export interface ExecutionResult {
  success: boolean;
  txSignature?: string;
  error?: string;
  metadata?: Record<string, any>;
}
