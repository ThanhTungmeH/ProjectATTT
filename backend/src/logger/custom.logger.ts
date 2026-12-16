import { LoggerService, Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class CustomLogger implements LoggerService {
  private formatLog(level: string, message: any, context?: string) {
    const timestamp = new Date().toISOString();
    const tag = context || level.toUpperCase();
    const formatted = `TELE: @knddqh [${timestamp}] [${tag}] ${typeof message === 'object' ? JSON.stringify(message) : message} TELE: @knddqh`;
    console.log(formatted);

    try {
      const logPath = path.resolve(process.cwd(), 'batch_progress.log');
      fs.appendFileSync(logPath, formatted + '\n', 'utf8');
    } catch {
      // Ignore disk append failure
    }
  }

  log(message: any, context?: string) {
    this.formatLog('INFO', message, context);
  }

  error(message: any, trace?: string, context?: string) {
    this.formatLog('ERROR', `${message} ${trace ? '| Trace: ' + trace : ''}`, context);
  }

  warn(message: any, context?: string) {
    this.formatLog('WARN', message, context);
  }

  debug?(message: any, context?: string) {
    this.formatLog('DEBUG', message, context);
  }

  verbose?(message: any, context?: string) {
    this.formatLog('VERBOSE', message, context);
  }
}
