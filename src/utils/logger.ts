import pino from 'pino';
import config from '@/config';

const isDev = process.env.NODE_ENV !== 'production';

const loggerInstance = pino(
  {
    level: config.logLevel,
    transport: isDev
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname',
          },
        }
      : undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
  }
);

export class Logger {
  private context: string;

  constructor(context: string) {
    this.context = context;
  }

  debug(message: string, meta?: Record<string, any>): void {
    loggerInstance.debug({ ...meta, context: this.context }, message);
  }

  info(message: string, meta?: Record<string, any>): void {
    loggerInstance.info({ ...meta, context: this.context }, message);
  }

  warn(message: string, meta?: Record<string, any>): void {
    loggerInstance.warn({ ...meta, context: this.context }, message);
  }

  error(message: string, error?: Error | Record<string, any>): void {
    if (error instanceof Error) {
      loggerInstance.error({ err: error, context: this.context }, message);
    } else {
      loggerInstance.error({ ...error, context: this.context }, message);
    }
  }

  fatal(message: string, error?: Error | Record<string, any>): void {
    if (error instanceof Error) {
      loggerInstance.fatal({ err: error, context: this.context }, message);
    } else {
      loggerInstance.fatal({ ...error, context: this.context }, message);
    }
  }
}

export function getLogger(context: string): Logger {
  return new Logger(context);
}
