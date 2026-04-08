# Setup & Deployment Guide

## Quick Start (5 minutes)

### 1. Clone and Install

```bash
git clone https://github.com/mayhem-strategy/bot.git
cd bot
npm install
npm run build
```

### 2. Configure Environment

```bash
cp .env.example .env
# Edit .env with your settings
nano .env
```

### 3. Run Bot

```bash
# Terminal 1: Trading Bot
npm start

# Terminal 2: Monitoring (new terminal)
npm run monitor

# Terminal 3: Buyback Daemon (new terminal)
npm run buyback
```

## Detailed Setup

### Step 1: Get Solana Wallet

#### Option A: Create New Wallet (Testing)

```bash
# Install Solana CLI
sh -c "$(curl -sSfL https://release.solana.com/v1.17.0/install)"

# Create keypair
solana-keygen new --outfile ~/solana-keypair.json

# View public key
solana-keygen pubkey ~/solana-keypair.json
```

#### Option B: Import Existing Wallet

```bash
# From seed phrase
solana-keygen recover

# From private key file
solana-keygen pubkey <path-to-keypair-file>
```

### Step 2: Fund Wallet

For mainnet testing, you need SOL:

```bash
# Check balance
solana balance <pubkey>

# Transfer from exchange or use bridge
```

### Step 3: Encode Private Key

```bash
# For .env file, encode private key in base58
node -e "const bs58 = require('bs58'); const fs = require('fs'); const kp = JSON.parse(fs.readFileSync('/path/to/keypair.json')); console.log(bs58.encode(kp))"
```

Or use this Python script:

```python
import base58
import json

with open('/path/to/keypair.json', 'r') as f:
    keypair = json.load(f)

secret_key = bytes(keypair)
encoded = base58.b58encode(secret_key).decode('utf-8')
print(f"PRIVATE_KEY={encoded}")
```

### Step 4: Environment Configuration

Create `.env` file:

```env
# === SOLANA CONFIGURATION ===
SOLANA_RPC_ENDPOINT=https://api.mainnet-beta.solana.com
SOLANA_COMMITMENT=confirmed

# For faster RPC (optional):
# SOLANA_RPC_ENDPOINT=https://solana-api.projectserum.com
# SOLANA_RPC_ENDPOINT=https://ssc-dao.genesysgo.net

# === WALLET CONFIGURATION ===
PRIVATE_KEY=<base58_encoded_private_key>
WALLET_ADDRESS=<your_wallet_public_key>

# === PUMPFUN CONFIGURATION ===
PUMPFUN_API_ENDPOINT=https://api.pumpfun.com
# PUMPFUN_API_KEY=<optional_api_key>

# === TRADING CONFIGURATION ===
TRADING_ENABLED=true
MAX_SLIPPAGE=0.02           # 2% max slippage
MIN_LIQUIDITY=1000          # Minimum $1000 liquidity

# === MAYHEM BOT CONFIGURATION ===
MAYHEM_ENABLED=true
WATCH_PUMP_DURATION=120000  # Monitor for 2 minutes
ENTRY_AFTER_HYPE_MS=5000    # Wait 5 seconds for hype
EXIT_PRICE_MULTIPLIER=1.5   # Take profit at 50% gain

# === POSITION SIZING ===
INITIAL_ENTRY_AMOUNT=10     # 10 SOL per entry
MAX_POSITION_SIZE=1000      # Max $1000 per position
MAX_OPEN_POSITIONS=10       # Max positions at once

# === BUYBACK ENGINE ===
BUYBACK_ENABLED=true
BUYBACK_THRESHOLD=0.15      # Trigger at 15% price decline
BUYBACK_AMOUNT=50           # 50 SOL per buyback
BUYBACK_INTERVAL=60000      # Check every 60 seconds
TARGET_PRICE_FLOOR=0.00005  # Don't buy below $0.00005

# === RISK MANAGEMENT ===
MAX_LOSS_THRESHOLD=0.20     # 20% total portfolio loss stop
STOP_LOSS_PERCENTAGE=0.10   # 10% per position stop loss
TAKE_PROFIT_PERCENTAGE=0.25 # 25% per position take profit
DAILY_LOSS_LIMIT=100        # $100 max daily loss

# === MONITORING & ALERTS ===
MONITORING_ENABLED=true
LOG_LEVEL=info              # debug, info, warn, error

# Discord webhook for alerts (optional)
# ALERT_WEBHOOK_URL=https://discordapp.com/api/webhooks/XXX/YYY

# === ENVIRONMENT ===
NODE_ENV=production
DEBUG=false
```

## Running in Production

### Option 1: Direct Node

```bash
npm run build
npm start
```

Keep it running with `nohup` or `screen`:

```bash
nohup npm start > bot.log 2>&1 &
```

### Option 2: PM2 (Recommended)

#### Install PM2

```bash
npm install -g pm2
pm2 startup
pm2 save
```

#### Create Ecosystem Config

Create `ecosystem.config.js`:

```javascript
module.exports = {
  apps: [
    {
      name: 'mayhem-bot',
      script: './dist/index.js',
      instances: 1,
      exec_mode: 'fork',
      env_file: '.env',
      error_file: 'logs/bot-error.log',
      out_file: 'logs/bot-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      autorestart: true,
      max_memory_restart: '1G',
      watch: false,
      ignore_watch: ['node_modules', 'dist'],
    },
    {
      name: 'mayhem-buyback',
      script: './dist/buyback.js',
      instances: 1,
      exec_mode: 'fork',
      env_file: '.env',
      error_file: 'logs/buyback-error.log',
      out_file: 'logs/buyback-out.log',
      autorestart: true,
      max_memory_restart: '512M',
    },
    {
      name: 'mayhem-monitor',
      script: './dist/monitor.js',
      instances: 1,
      exec_mode: 'fork',
      env_file: '.env',
      error_file: 'logs/monitor-error.log',
      out_file: 'logs/monitor-out.log',
      autorestart: true,
      max_memory_restart: '512M',
    },
  ],
};
```

#### Start Services

```bash
# Start all
pm2 start ecosystem.config.js

# View logs
pm2 logs mayhem-bot

# Monitor
pm2 monit

# Stop
pm2 stop all

# Restart
pm2 restart ecosystem.config.js

# Delete
pm2 delete ecosystem.config.js
```

### Option 3: Docker

#### Create Dockerfile

```dockerfile
FROM node:18-alpine

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci --only=production

# Copy built code
COPY dist ./dist
COPY .env.example .env.example

# Expose monitoring port (if needed)
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health', (r) => {if (r.statusCode !== 200) throw new Error(r.statusCode)})"

CMD ["node", "dist/index.js"]
```

#### Build and Run

```bash
# Build image
docker build -t mayhem-strategy:latest .

# Run container
docker run -d \
  --name mayhem-strategy \
  --env-file .env \
  -v $(pwd)/logs:/app/logs \
  mayhem-strategy:latest

# View logs
docker logs -f mayhem-strategy

# Stop
docker stop mayhem-strategy
docker rm mayhem-strategy
```

#### Docker Compose

Create `docker-compose.yml`:

```yaml
version: '3.8'

services:
  bot:
    image: mayhem-strategy:latest
    container_name: mayhem-bot
    env_file: .env
    volumes:
      - ./logs:/app/logs
    restart: unless-stopped
    logging:
      driver: 'json-file'
      options:
        max-size: '10m'
        max-file: '3'

  monitor:
    image: mayhem-strategy:latest
    container_name: mayhem-monitor
    entrypoint: npm run monitor
    env_file: .env
    volumes:
      - ./logs:/app/logs
    restart: unless-stopped
    depends_on:
      - bot

  buyback:
    image: mayhem-strategy:latest
    container_name: mayhem-buyback
    entrypoint: npm run buyback
    env_file: .env
    volumes:
      - ./logs:/app/logs
    restart: unless-stopped
    depends_on:
      - bot
```

Run with Docker Compose:

```bash
docker-compose up -d
docker-compose logs -f
docker-compose down
```

## System Requirements

### Minimum

- CPU: 1 vCore
- RAM: 512 MB
- Disk: 1 GB
- Bandwidth: 10 Mbps

### Recommended

- CPU: 2-4 vCores
- RAM: 2-4 GB
- Disk: 10 GB (for logs)
- Bandwidth: 50 Mbps

### Optimal

- CPU: 4+ vCores
- RAM: 8+ GB
- Disk: 50 GB
- Bandwidth: 100+ Mbps

## Network & Connectivity

### RPC Endpoints

Primary options:

```
https://api.mainnet-beta.solana.com     (Official)
https://solana-api.projectserum.com     (Fast)
https://ssc-dao.genesysgo.net          (GenesysGo)
https://rpc.ankr.com/solana            (Ankr)
```

Test connection:

```bash
curl -s https://api.mainnet-beta.solana.com -X POST \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"getSlot"}' | jq
```

### Firewall Rules

Allow outbound:
- HTTPS (443): API calls
- WSS (optional): WebSocket for real-time updates

No inbound required.

## Monitoring & Logging

### Log Rotation

Install `logrotate`:

```bash
sudo apt-get install logrotate
```

Create `/etc/logrotate.d/mayhem-strategy`:

```
/path/to/mayhem-strategy/logs/*.log {
    daily
    rotate 30
    compress
    delaycompress
    notifempty
    create 0640 user group
    sharedscripts
}
```

### Systemd Service

Create `/etc/systemd/system/mayhem-strategy.service`:

```ini
[Unit]
Description=Mayhem Strategy Trading Bot
After=network.target

[Service]
Type=simple
User=mayhem
WorkingDirectory=/opt/mayhem-strategy
EnvironmentFile=/opt/mayhem-strategy/.env
ExecStart=/usr/bin/node /opt/mayhem-strategy/dist/index.js
Restart=on-failure
RestartSec=10s
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
```

Enable and start:

```bash
sudo systemctl enable mayhem-strategy
sudo systemctl start mayhem-strategy
sudo systemctl status mayhem-strategy
```

## Backup & Recovery

### Backup Important Files

```bash
# Backup configuration
cp .env .env.backup.$(date +%s)

# Backup logs
tar czf logs-backup-$(date +%Y%m%d).tar.gz logs/
```

### Database Snapshots

If using Redis/Database:

```bash
# Redis backup
redis-cli BGSAVE
cp /var/lib/redis/dump.rdb /backup/redis-backup-$(date +%s).rdb
```

## Troubleshooting Deployment

### Bot won't connect to RPC

```bash
# Test RPC endpoint
curl -X POST https://api.mainnet-beta.solana.com \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"getSlot"}'

# Try different endpoint in .env
SOLANA_RPC_ENDPOINT=https://solana-api.projectserum.com
```

### High memory usage

```bash
# Monitor memory
ps aux | grep node

# Increase Node heap size
NODE_OPTIONS=--max-old-space-size=2048 npm start

# Or in PM2:
pm2 delete all
pm2 start ecosystem.config.js --update-env
```

### Database locked errors

```bash
# Check running processes
pm2 list

# Kill specific process
pm2 kill <id>

# Clear PM2 state
pm2 flush
```

## Performance Tuning

### Node.js Optimization

```bash
# Create /etc/default/mayhem-strategy
NODE_ENV=production
NODE_OPTIONS="--max-old-space-size=2048 --experimental-modules"
```

### System Limits

```bash
# Edit /etc/security/limits.conf
mayhem soft nofile 65536
mayhem hard nofile 65536

mayhem soft nproc 32768
mayhem hard nproc 32768
```

Apply limits:

```bash
sudo sysctl -p
```

---

**Last Updated**: 2026-04-08
