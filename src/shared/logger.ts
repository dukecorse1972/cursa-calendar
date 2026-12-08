export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  context: string;
  message: string;
  data?: any;
}

class Logger {
  private static instance: Logger | null = null;
  private isDebugEnabled: boolean = false;
  private fileSink: ((line: string) => void) | null = null;

  public static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  private constructor() {
    if (typeof process !== 'undefined' && process.env) {
      this.isDebugEnabled =
        process.env.DEBUG === 'true' ||
        process.env.ENABLE_DEBUG === '1' ||
        process.env.NODE_ENV === 'development';
    }
  }

  public setDebugEnabled(enabled: boolean): void {
    this.isDebugEnabled = enabled;
  }

  public setSink(sink: ((line: string) => void) | null): void {
    this.fileSink = sink;
  }

  private formatMessage(level: LogLevel, context: string, message: string): string {
    const time = new Date().toISOString();
    return `[${time}] [${level}] [${context}] ${message}`;
  }

  private writeToSink(formatted: string): void {
    if (this.fileSink) {
      try {
        this.fileSink(formatted);
      } catch (_) {}
    }
  }

  public debug(context: string, message: string, data?: any): void {
    if (!this.isDebugEnabled) return;
    const formatted = this.formatMessage('DEBUG', context, message);
    this.writeToSink(formatted);
    if (data !== undefined) {
      console.log(formatted, data);
    } else {
      console.log(formatted);
    }
  }

  public info(context: string, message: string, data?: any): void {
    const formatted = this.formatMessage('INFO', context, message);
    this.writeToSink(formatted);
    if (data !== undefined) {
      console.log(formatted, data);
    } else {
      console.log(formatted);
    }
  }

  public warn(context: string, message: string, data?: any): void {
    const formatted = this.formatMessage('WARN', context, message);
    this.writeToSink(formatted);
    if (data !== undefined) {
      console.warn(formatted, data);
    } else {
      console.warn(formatted);
    }
  }

  public error(context: string, message: string, error?: any): void {
    const formatted = this.formatMessage('ERROR', context, message);
    this.writeToSink(formatted);
    if (error !== undefined) {
      console.error(formatted, error);
    } else {
      console.error(formatted);
    }
  }
}

export { Logger };
export const logger = Logger.getInstance();
