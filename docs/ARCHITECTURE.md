# Architecture & Design

## System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Mayhem Strategy Bot                      │
└─────────────────────────────────────────────────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        │                     │                     │
   ┌────▼────┐          ┌────▼────┐         ┌─────▼────┐
   │ Trading │          │ Buyback │         │ Monitor  │
   │  Bot    │          │ Daemon  │         │ Dashboard│
   └────┬────┘          └────┬────┘         └─────┬────┘
        │                    │                    │
        └─────────────────────┼────────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        │                     │                     │
   ┌────▼─────────┐  ┌───────▼──────┐  ┌──────────▼───┐
   │  Strategies  │  │   Services   │  │  Monitoring  │
   │ - Mayhem     │  │ - Solana     │  │  - Alerting  │
   │ - Risk Mgmt  │  │ - PumpFun    │  │  - Logging   │
   │              │  │ - DEX        │  │  - Metrics   │
   └──────┬───────┘  │ - Buyback    │  └──────────────┘
          │          └───────┬──────┘
          │                  │
          └──────────────────┼──────────────────┐
                             │                  │
                        ┌────▼──────┐    ┌─────▼─────┐
                        │ Blockchain│    │  PumpFun  │
                        │ (Solana)   │    │   API     │
                        └────────────┘    └───────────┘
```

## Component Details

### 1. Trading Bot (`src/bot.ts`)

**Responsibilities:**
- Main orchestrator of trading operations
- Position lifecycle management
- Portfolio tracking and rebalancing
- Risk monitoring and enforcement

**Key Methods:**
```typescript
class TradingBot {
  async initialize(): Promise<boolean>;
  async start(): Promise<void>;
  async stop(): Promise<void>;
  private async tradingLoop(): Promise<void>;
  private async scanMayhemOpportunities(): Promise<void>;
  private async managePositions(): Promise<void>;
  private async closePosition(mint: string): Promise<void>;
  getPortfolio(): Portfolio;
  getPositions(): Position[];
}
```

**Flow:**
1. Initialize Solana connection
2. Verify wallet balance
3. Start main trading loop
4. Scan for opportunities every 5s
5. Manage open positions
6. Check risk levels
7. Collect metrics

### 2. Mayhem Strategy (`src/strategies/mayhem.ts`)

**Responsibilities:**
- Token analysis for pump-and-dump opportunities
- Signal generation based on market metrics
- Entry/exit signal determination

**Analysis Framework:**

```
Token Evaluation
    ├─ Historical data collection
    ├─ Volatility calculation
    ├─ Buy pressure measurement
    ├─ Hype phase determination
    ├─ Signal generation
    └─ Confidence scoring
```

**Signal Criteria:**

| Signal | Conditions | Confidence |
|--------|-----------|-----------|
| Strong Buy | Hype≥3, BuyPressure>70%, Vol<0.5 | 80-100% |
| Buy | Hype≥2, BuyPressure>60%, Vol<0.8 | 60-80% |
| Hold | Mixed signals | 40-60% |
| Sell | BuyPressure<30%, Hype≤2 | 60-80% |

### 3. Buyback Engine (`src/services/buyback.ts`)

**Responsibilities:**
- Price monitoring and buyback trigger
- Optimal buyback amount calculation
- Transaction execution
- Impact tracking

**Buyback Mechanism:**

```
Monitor Token Price
    ├─ Current vs Previous
    ├─ Calculate decline %
    └─ Check thresholds
        ├─ Decline ≥ threshold?
        ├─ Price > floor?
        ├─ Daily limit?
        └─ Balance available?
            └─ Execute Buyback
                ├─ Calculate amount
                ├─ Execute swap
                └─ Track impact
```

**Configuration Parameters:**

```typescript
buybackParameters: {
  enabled: boolean;
  threshold: number;           // Price decline trigger
  amount: number;              // SOL amount per buyback
  interval: number;            // Check frequency (ms)
  targetPriceFloor: number;    // Minimum buy price
  maxBuybacksPerDay: number;   // Daily limit
}
```

### 4. Risk Management

**Risk Assessment Matrix:**

```
Portfolio Risk: (currentLoss / dailyLimit)
  + Day Trading Risk: leverageFactors
  + System Risk: errorRate / threshold
  = Overall Risk Score
  
Safe      (0.0 - 0.4)
Caution   (0.4 - 0.6)
Danger    (0.6 - 0.8)
Critical  (0.8 - 1.0)
```

**Risk Controls:**

1. **Position Controls**
   - Max size per position
   - Max concurrent positions
   - Max allocation per token type

2. **Trade Controls**
   - Stop-loss: -10% automatic exit
   - Take-profit: +25% automatic exit
   - Slippage limits: max 2%

3. **Daily Controls**
   - Daily loss limit: $100
   - Daily trades limit: 20
   - Daily volume limit: $10,000

### 5. Monitoring Service (`src/monitor/service.ts`)

**Responsibilities:**
- Performance metrics collection
- System health tracking
- Alert generation and routing
- Dashboard data aggregation

**Metrics Tracked:**

```
Performance Metrics:
  - Win rate
  - Profit factor
  - Sharpe ratio
  - Max drawdown
  - Average return

System Metrics:
  - RPC latency
  - Memory usage
  - CPU usage
  - Error rate
  - Uptime

Risk Metrics:
  - Portfolio VaR
  - Position concentration
  - Daily loss tracking
```

## Data Flow

### Entry Signal Flow

```
1. Scan New Tokens
   └─→ Fetch metadata & bonding curve
   
2. Analyze Mayhem Signal
   └─→ Collect trade history
   └─→ Calculate metrics
   └─→ Generate signal
   
3. Decision
   ├─ Strong Buy? → Execute Entry
   ├─ Buy? → Monitor & Re-evaluate
   └─ Hold/Sell? → Skip
   
4. Execute Entry
   ├─ Calculate position size
   ├─ Get quote from DEX
   ├─ Check slippage
   ├─ Execute swap
   └─→ Record position
```

### Position Management Flow

```
For Each Open Position:
  1. Update market price
  2. Calculate P&L
  3. Check exit conditions
     ├─ Stop loss triggered? → Close
     ├─ Take profit reached? → Close
     └─ Risk limit exceeded? → Close
  4. If not closed, continue
  5. Check for buyback opportunities
```

### Buyback Execution Flow

```
Every Interval:
  1. For each open position:
     ├─ Get current price
     ├─ Compare with entry price
     ├─ Calculate decline %
  2. Analyze buyback need
     ├─ Decline ≥ threshold?
     ├─ Price > floor?
     ├─ Daily limit ok?
  3. If yes:
     ├─ Calculate amount
     ├─ Verify balance
     ├─ Execute swap
     └─ Record event
```

## Type System

### Core Types

```typescript
// Market
interface Token { mint, symbol, decimals, name, supply }
interface MarketData { mint, price, liquidity, volume24h, ... }

// Trading
interface Position { 
  id, mint, entryPrice, currentPrice, 
  quantity, value, unrealizedPnL, status, ... 
}
interface TradeOrder { 
  id, type, mint, amount, price, 
  status, slippage, txSignature, ... 
}

// Strategy
interface MayhemSignal { 
  tokenMint, signal, confidence, 
  reasoning, timestamp, ... 
}

// Risk
interface RiskAssessment { 
  portfolioRisk, dayTradingRisk, 
  singleTokenRisk, overallRisk, 
  recommendations, ... 
}

// Monitoring
interface Alert { 
  id, type, severity, message, 
  details, timestamp, acknowledged 
}
interface PerformanceMetrics { 
  totalTrades, winRate, avgReturn, 
  sharpeRatio, maxDrawdown, ... 
}
```

## Configuration Priority

Configurations are loaded in priority order:

1. **Environment Variables** (.env file)
2. **Config Defaults** (src/config/index.ts)
3. **System Defaults** (hardcoded)

Example override:

```env
# .env overrides config defaults
MAX_SLIPPAGE=0.05          # 5% vs default 2%
TRADING_ENABLED=false      # Disable trading
```

## Error Handling Strategy

```
Try Operation
  ├─ Success → Return result
  └─ Error
      ├─ Retry with exponential backoff
      │   └─ Max 3 attempts
      ├─ If still fails
      │   ├─ Log error
      │   ├─ Publish alert
      │   ├─ Continue operation
      │   └─ Don't crash
      └─ Critical errors
          └─ Shutdown gracefully
```

## Security Model

### Private Key Management

```
Private Key Storage:
  File (.env) → Read on startup
             → Never logged
             → Only in memory
             → Cleared on shutdown
```

### Transaction Security

```
Before Every Transaction:
  ✓ Verify fees
  ✓ Check slippage
  ✓ Validate amounts
  ✓ Check balance
  ✓ Sign with private key
  ✓ Broadcast
  ✓ Wait for confirmation
```

### API Security

```
Rate Limiting:
  - PumpFun: 100 req/min
  - Solana: 300 req/sec
  
Retry Strategy:
  - Exponential backoff
  - Max 3 retries
  - Timeout: 10 seconds
```

---

**Last Updated**: 2026-04-08
