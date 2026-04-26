import fs from 'fs';
import path from 'path';
import OpenAI from 'openai';
import { toFile } from 'openai';
import { configLoader } from '../config';

/**
 * Whisper API 错误类型
 */
export enum WhisperErrorCode {
  API_KEY_MISSING = 'API_KEY_MISSING',
  FILE_NOT_FOUND = 'FILE_NOT_FOUND',
  INVALID_FILE = 'INVALID_FILE',
  FILE_TOO_LARGE = 'FILE_TOO_LARGE',
  RATE_LIMIT = 'RATE_LIMIT',
  TIMEOUT = 'TIMEOUT',
  NETWORK_ERROR = 'NETWORK_ERROR',
  UNKNOWN_ERROR = 'UNKNOWN_ERROR',
}

/**
 * Whisper 转换错误
 */
export class WhisperError extends Error {
  public code: WhisperErrorCode;
  public statusCode?: number;
  public retries?: number;

  constructor(message: string, code: WhisperErrorCode, statusCode?: number, retries?: number) {
    super(message);
    this.name = 'WhisperError';
    this.code = code;
    this.statusCode = statusCode;
    this.retries = retries;
  }
}

/**
 * Whisper 转写进度回调类型
 */
export type ProgressCallback = (progress: {
  stage: 'reading' | 'uploading' | 'processing' | 'complete';
  progress: number; // 0-100
  message?: string;
}) => void;

/**
 * Whisper 提供者接口
 * 定义统一的语音转写接口，支持 OpenAI API 或本地 whisper.cpp
 */
export interface IWhisperProvider {
  /**
   * 转写音频文件
   * @param audioPath 音频文件路径
   * @param onProgress 进度回调（可选）
   * @returns 转写文本
   */
  transcribe(audioPath: string, onProgress?: ProgressCallback): Promise<string>;

  /**
   * 检查提供者是否可用
   */
  isAvailable(): Promise<boolean>;
}

/**
 * Whisper 转写结果
 */
export interface WhisperResult {
  text: string;
  language?: string;
  duration?: number;
  segments?: Array<{
    start: number;
    end: number;
    text: string;
  }>;
}

/**
 * WhisperService - OpenAI Whisper API 封装
 * 提供语音转文字功能，支持进度回调和错误处理
 */
export class WhisperService implements IWhisperProvider {
  private client: OpenAI | null = null;
  private model: string;
  private apiKey: string | undefined;
  private timeout: number;

  // API 请求超时时间（毫秒）
  private static readonly DEFAULT_TIMEOUT = 120000; // 2分钟

  // 最大重试次数
  private static readonly MAX_RETRIES = 3;

  // 重试延迟（毫秒）
  private static readonly RETRY_DELAY = 1000;

  /**
   * @param model - Whisper 模型名称，默认为 whisper-1
   * @param timeout - 请求超时时间（毫秒）
   */
  constructor(model?: string, timeout?: number) {
    const config = configLoader.getConfig();
    this.apiKey = config.openaiApiKey;
    this.model = model || config.whisperModel || 'whisper-1';
    this.timeout = timeout || WhisperService.DEFAULT_TIMEOUT;

    if (this.apiKey) {
      this.client = new OpenAI({
        apiKey: this.apiKey,
        timeout: this.timeout,
      });
    }
  }

  /**
   * 检查服务是否可用
   */
  async isAvailable(): Promise<boolean> {
    if (!this.apiKey) {
      return false;
    }
    return true;
  }

  /**
   * 转写音频文件为文字
   * @param audioPath 音频文件路径
   * @param onProgress 进度回调（可选）
   * @returns 转写文本
   */
  async transcribe(audioPath: string, onProgress?: ProgressCallback): Promise<string> {
    // 检查 API Key
    if (!this.apiKey || !this.client) {
      throw new WhisperError(
        'OPENAI_API_KEY 未设置，请设置环境变量或在 .env 文件中配置',
        WhisperErrorCode.API_KEY_MISSING
      );
    }

    // 验证文件存在
    if (!fs.existsSync(audioPath)) {
      throw new WhisperError(
        `音频文件不存在: ${audioPath}`,
        WhisperErrorCode.FILE_NOT_FOUND
      );
    }

    // 报告进度：读取文件
    this.reportProgress(onProgress, 'reading', 10, '读取音频文件');

    const fileStats = fs.statSync(audioPath);
    const fileSizeMB = fileStats.size / (1024 * 1024);

    // 检查文件大小
    if (fileSizeMB > 25) {
      throw new WhisperError(
        `音频文件过大: ${fileSizeMB.toFixed(2)}MB，Whisper API 最大支持 25MB`,
        WhisperErrorCode.FILE_TOO_LARGE
      );
    }

    // 读取文件
    const fileContent = fs.readFileSync(audioPath);
    const fileName = path.basename(audioPath);

    // 报告进度：上传中
    this.reportProgress(onProgress, 'uploading', 30, '上传到 Whisper API');

    // 调用 Whisper API
    try {
      const response = await this.withRetry(
        async () => {
          const result = await this.client!.audio.transcriptions.create({
            file: await toFile(fileContent, fileName, {
              type: this.getContentType(audioPath),
            }),
            model: this.model,
            response_format: 'verbose_json',
          });
          return result;
        },
        WhisperService.MAX_RETRIES
      );

      // 报告进度：处理完成
      this.reportProgress(onProgress, 'complete', 100, '转写完成');

      return (response as WhisperResult).text || '';
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * 使用详细选项转写（包含时间戳）
   */
  async transcribeWithDetails(
    audioPath: string,
    onProgress?: ProgressCallback
  ): Promise<WhisperResult> {
    if (!this.apiKey || !this.client) {
      throw new WhisperError(
        'OPENAI_API_KEY 未设置，请设置环境变量或在 .env 文件中配置',
        WhisperErrorCode.API_KEY_MISSING
      );
    }

    if (!fs.existsSync(audioPath)) {
      throw new WhisperError(
        `音频文件不存在: ${audioPath}`,
        WhisperErrorCode.FILE_NOT_FOUND
      );
    }

    this.reportProgress(onProgress, 'reading', 10, '读取音频文件');

    const fileStats = fs.statSync(audioPath);
    if (fileStats.size > 25 * 1024 * 1024) {
      throw new WhisperError(
        `音频文件过大: ${(fileStats.size / (1024 * 1024)).toFixed(2)}MB，Whisper API 最大支持 25MB`,
        WhisperErrorCode.FILE_TOO_LARGE
      );
    }

    const fileContent = fs.readFileSync(audioPath);
    const fileName = path.basename(audioPath);

    this.reportProgress(onProgress, 'uploading', 30, '上传到 Whisper API');

    try {
      const response = await this.withRetry(
        async () => {
          const result = await this.client!.audio.transcriptions.create({
            file: await toFile(fileContent, fileName, {
              type: this.getContentType(audioPath),
            }),
            model: this.model,
            response_format: 'verbose_json',
            timestamp_granularities: ['segment'],
          });
          return result;
        },
        WhisperService.MAX_RETRIES
      );

      this.reportProgress(onProgress, 'complete', 100, '转写完成');

      return {
        text: (response as any).text || '',
        language: (response as any).language,
        duration: (response as any).duration,
        segments: (response as any).segments?.map((seg: any) => ({
          start: seg.start,
          end: seg.end,
          text: seg.text,
        })),
      };
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * 带重试的 API 调用
   */
  private async withRetry<T>(
    fn: () => Promise<T>,
    maxRetries: number
  ): Promise<T> {
    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error: any) {
        lastError = error;

        // 如果是 rate limit，等待后重试
        if (error?.status === 429 || error?.code === 'rate_limit_exceeded') {
          const delay = WhisperService.RETRY_DELAY * Math.pow(2, attempt);
          console.warn(`[WhisperService] Rate limit reached, retrying in ${delay}ms...`);
          await this.sleep(delay);
          continue;
        }

        // 如果是服务器错误，可能可以重试
        if (error?.status >= 500 && attempt < maxRetries) {
          const delay = WhisperService.RETRY_DELAY * Math.pow(2, attempt);
          console.warn(`[WhisperService] Server error ${error?.status}, retrying in ${delay}ms...`);
          await this.sleep(delay);
          continue;
        }

        // 其他错误不重试
        throw error;
      }
    }

    throw lastError;
  }

  /**
   * 处理 API 错误
   */
  private handleError(error: any): WhisperError {
    const status = error?.status;
    const message = error?.message || error?.error?.message || '未知错误';

    // 文件相关错误
    if (status === 400 || error?.code === 'invalid_file') {
      return new WhisperError(
        `音频文件无效: ${message}`,
        WhisperErrorCode.INVALID_FILE,
        status
      );
    }

    // Rate limit
    if (status === 429 || error?.code === 'rate_limit_exceeded') {
      return new WhisperError(
        `请求过于频繁，请稍后重试: ${message}`,
        WhisperErrorCode.RATE_LIMIT,
        status
      );
    }

    // 超时
    if (error?.code === 'ETIMEDOUT' || error?.code === 'ECONNABORTED') {
      return new WhisperError(
        `请求超时，请检查网络或尝试更小的音频文件: ${message}`,
        WhisperErrorCode.TIMEOUT,
        status
      );
    }

    // 文件不存在
    if (status === 404 || error?.code === 'file_not_found') {
      return new WhisperError(
        `音频文件未找到: ${message}`,
        WhisperErrorCode.FILE_NOT_FOUND,
        status
      );
    }

    // 网络错误
    if (error?.code === 'ENOTFOUND' || error?.code === 'ECONNREFUSED') {
      return new WhisperError(
        `网络连接失败，请检查网络: ${message}`,
        WhisperErrorCode.NETWORK_ERROR
      );
    }

    // 未知错误
    return new WhisperError(
      `Whisper API 错误: ${message}`,
      WhisperErrorCode.UNKNOWN_ERROR,
      status
    );
  }

  /**
   * 获取文件 Content-Type
   */
  private getContentType(filePath: string): string {
    const ext = path.extname(filePath).toLowerCase();
    const contentTypes: Record<string, string> = {
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.m4a': 'audio/mp4',
      '.ogg': 'audio/ogg',
      '.webm': 'audio/webm',
      '.mp4': 'audio/mp4',
      '.mpeg': 'audio/mpeg',
      '.mpga': 'audio/mpeg',
    };
    return contentTypes[ext] || 'audio/mpeg';
  }

  /**
   * 报告进度
   */
  private reportProgress(
    onProgress: ProgressCallback | undefined,
    stage: 'reading' | 'uploading' | 'processing' | 'complete',
    progress: number,
    message?: string
  ): void {
    if (onProgress) {
      onProgress({ stage, progress, message });
    }
  }

  /**
   * 睡眠工具函数
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * 获取 API 密钥状态（不返回密钥内容）
   */
  hasApiKey(): boolean {
    return !!this.apiKey && this.apiKey.trim() !== '';
  }

  /**
   * 获取使用的模型
   */
  getModel(): string {
    return this.model;
  }
}

// 导出工厂函数
export function createWhisperService(model?: string, timeout?: number): WhisperService {
  return new WhisperService(model, timeout);
}

export default WhisperService;
