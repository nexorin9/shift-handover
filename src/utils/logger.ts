/**
 * 日志模块
 * 单例模式的 Logger 类，支持 INFO/WARN/ERROR 级别，自动按日切割写入 logs/shift-handover.log
 */

import * as fs from 'fs';
import * as path from 'path';

/**
 * 日志级别
 */
export enum LogLevel {
  INFO = 'INFO',
  WARN = 'WARN',
  ERROR = 'ERROR',
}

/**
 * 日志条目接口
 */
export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  meta?: Record<string, any>;
}

/**
 * Logger 配置接口
 */
export interface LoggerConfig {
  /** 日志目录 */
  logDir: string;
  /** 日志文件名 */
  logFileName: string;
  /** 最小日志级别 */
  minLevel: LogLevel;
}

/**
 * Logger 类（单例模式）
 * 负责日志的写入和管理，支持按日切割
 */
export class Logger {
  private static instance: Logger | null = null;
  private config: LoggerConfig;
  private today: string;
  private logFilePath: string;
  private writeStream: fs.WriteStream | null = null;

  /**
   * 获取 Logger 单例实例
   */
  public static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  /**
   * 私有构造函数（单例模式）
   */
  private constructor() {
    this.config = {
      logDir: 'logs',
      logFileName: 'shift-handover.log',
      minLevel: LogLevel.INFO,
    };
    this.today = this.getTodayDate();
    this.logFilePath = this.buildLogFilePath();
    this.ensureLogDir();
  }

  /**
   * 获取今日日期字符串（YYYY-MM-DD）
   */
  private getTodayDate(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  /**
   * 构建日志文件完整路径
   */
  private buildLogFilePath(): string {
    const logDir = path.resolve(process.cwd(), this.config.logDir);
    return path.join(logDir, `${this.config.logFileName}`);
  }

  /**
   * 确保日志目录存在
   */
  private ensureLogDir(): void {
    const logDir = path.dirname(this.logFilePath);
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
  }

  /**
   * 检查是否需要切换日志文件（按日切割）
   */
  private checkAndRotate(): void {
    const currentDate = this.getTodayDate();
    if (currentDate !== this.today) {
      this.today = currentDate;
      this.closeStream();
      this.logFilePath = this.buildLogFilePath();
      this.ensureLogDir();
    }
  }

  /**
   * 获取写入流
   */
  private getWriteStream(): fs.WriteStream {
    this.checkAndRotate();

    if (!this.writeStream || this.writeStream.destroyed) {
      this.writeStream = fs.createWriteStream(this.logFilePath, {
        flags: 'a',
        encoding: 'utf-8',
      });

      this.writeStream.on('error', (err) => {
        console.error('[Logger] 日志写入错误:', err.message);
      });
    }

    return this.writeStream;
  }

  /**
   * 关闭写入流
   */
  private closeStream(): void {
    if (this.writeStream && !this.writeStream.destroyed) {
      this.writeStream.end();
      this.writeStream = null;
    }
  }

  /**
   * 格式化日志条目
   */
  private formatEntry(level: LogLevel, message: string, meta?: Record<string, any>): string {
    const timestamp = new Date().toISOString();
    const entry: LogEntry = {
      timestamp,
      level,
      message,
      meta,
    };

    // 格式: [TIMESTAMP] [LEVEL] message meta（JSON格式）
    let formatted = `[${timestamp}] [${level}] ${message}`;
    if (meta !== undefined) {
      formatted += ` ${JSON.stringify(meta)}`;
    }
    return formatted;
  }

  /**
   * 写入日志
   * @param level 日志级别
   * @param message 日志消息
   * @param meta 附加元数据
   */
  public log(level: LogLevel, message: string, meta?: Record<string, any>): void {
    // 级别过滤
    const levelOrder = [LogLevel.INFO, LogLevel.WARN, LogLevel.ERROR];
    const minLevelIndex = levelOrder.indexOf(this.config.minLevel);
    const currentLevelIndex = levelOrder.indexOf(level);

    if (currentLevelIndex < minLevelIndex) {
      return;
    }

    const formatted = this.formatEntry(level, message, meta);

    // 写入文件
    try {
      const stream = this.getWriteStream();
      stream.write(formatted + '\n');
    } catch (err) {
      console.error('[Logger] 写入日志文件失败:', err);
    }
  }

  /**
   * 记录 INFO 级别日志
   */
  public info(message: string, meta?: Record<string, any>): void {
    this.log(LogLevel.INFO, message, meta);
  }

  /**
   * 记录 WARN 级别日志
   */
  public warn(message: string, meta?: Record<string, any>): void {
    this.log(LogLevel.WARN, message, meta);
  }

  /**
   * 记录 ERROR 级别日志
   */
  public error(message: string, meta?: Record<string, any>): void {
    this.log(LogLevel.ERROR, message, meta);
  }

  /**
   * 配置 Logger
   * @param config 日志配置
   */
  public configure(config: Partial<LoggerConfig>): void {
    if (config.logDir) {
      this.config.logDir = config.logDir;
      this.logFilePath = this.buildLogFilePath();
      this.ensureLogDir();
    }
    if (config.logFileName) {
      this.config.logFileName = config.logFileName;
      this.logFilePath = this.buildLogFilePath();
    }
    if (config.minLevel) {
      this.config.minLevel = config.minLevel;
    }
  }

  /**
   * 获取当前日志文件路径
   */
  public getLogFilePath(): string {
    return this.logFilePath;
  }

  /**
   * 关闭 Logger（用于程序退出前）
   */
  public close(): void {
    this.closeStream();
  }

  /**
   * 重置单例（用于测试）
   */
  public static reset(): void {
    if (Logger.instance) {
      Logger.instance.close();
      Logger.instance = null;
    }
  }
}

// 导出单例
export const logger = Logger.getInstance();

export default logger;