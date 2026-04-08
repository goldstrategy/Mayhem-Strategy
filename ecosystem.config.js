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
      ignore_watch: ['node_modules', 'dist', 'logs'],
      env: {
        NODE_ENV: 'production',
      },
    },
    {
      name: 'mayhem-buyback',
      script: './dist/buyback.js',
      instances: 1,
      exec_mode: 'fork',
      env_file: '.env',
      error_file: 'logs/buyback-error.log',
      out_file: 'logs/buyback-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      autorestart: true,
      max_memory_restart: '512M',
      watch: false,
      env: {
        NODE_ENV: 'production',
      },
    },
    {
      name: 'mayhem-monitor',
      script: './dist/monitor.js',
      instances: 1,
      exec_mode: 'fork',
      env_file: '.env',
      error_file: 'logs/monitor-error.log',
      out_file: 'logs/monitor-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      autorestart: true,
      max_memory_restart: '512M',
      watch: false,
      env: {
        NODE_ENV: 'production',
      },
    },
  ],

  deploy: {
    production: {
      user: 'mayhem',
      host: 'production.server.com',
      ref: 'origin/main',
      repo: 'git@github.com:mayhem-strategy/bot.git',
      path: '/opt/mayhem-strategy',
      'post-deploy':
        'npm install && npm run build && npm install -g pm2 && pm2 start ecosystem.config.js && pm2 save',
    },
  },
};
