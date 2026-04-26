import fs from 'fs';
import path from 'path';

/**
 * 音频文件验证错误
 */
export class AudioValidationError extends Error {
  public code: string;
  public details?: string;

  constructor(message: string, code: string, details?: string) {
    super(message);
    this.name = 'AudioValidationError';
    this.code = code;
    this.details = details;
  }
}

/**
 * 支持的音频格式（Whisper API 支持）
 */
export const SUPPORTED_FORMATS = ['mp3', 'wav', 'm4a', 'ogg', 'webm', 'mp4', 'mpeg', 'mpga'];

/**
 * Whisper API 最大文件大小：25MB
 */
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;

/**
 * 音频验证结果
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  fileInfo: {
    path: string;
    size: number;
    format: string | null;
    exists: boolean;
  };
}

/**
 * AudioValidator - 音频文件验证器
 * 检查音频文件格式、大小、采样率等是否满足 Whisper API 要求
 */
export class AudioValidator {
  private filePath: string;

  /**
   * @param filePath - 音频文件路径
   */
  constructor(filePath: string) {
    this.filePath = filePath;
  }

  /**
   * 获取文件信息
   */
  private getFileInfo(): { exists: boolean; size: number; format: string | null } {
    const exists = fs.existsSync(this.filePath);
    if (!exists) {
      return { exists: false, size: 0, format: null };
    }

    const stats = fs.statSync(this.filePath);
    const ext = path.extname(this.filePath).toLowerCase().replace('.', '');
    return {
      exists: true,
      size: stats.size,
      format: ext || null,
    };
  }

  /**
   * 格式检查
   * @returns 格式是否支持
   */
  formatCheck(): { valid: boolean; message?: string } {
    const info = this.getFileInfo();

    if (!info.exists) {
      return { valid: false, message: '文件不存在' };
    }

    if (!info.format) {
      return { valid: false, message: '无法确定文件格式' };
    }

    if (!SUPPORTED_FORMATS.includes(info.format)) {
      return {
        valid: false,
        message: `不支持的音频格式: ${info.format}。支持的格式: ${SUPPORTED_FORMATS.join(', ')}`,
      };
    }

    return { valid: true };
  }

  /**
   * 文件大小检查
   * @returns 大小是否在限制内
   */
  sizeCheck(): { valid: boolean; message?: string } {
    const info = this.getFileInfo();

    if (!info.exists) {
      return { valid: false, message: '文件不存在' };
    }

    if (info.size > MAX_FILE_SIZE_BYTES) {
      const sizeMB = (info.size / (1024 * 1024)).toFixed(2);
      const maxSizeMB = (MAX_FILE_SIZE_BYTES / (1024 * 1024)).toFixed(0);
      return {
        valid: false,
        message: `文件大小超过限制: ${sizeMB}MB > ${maxSizeMB}MB。Whisper API 最大支持 25MB`,
      };
    }

    return { valid: true };
  }

  /**
   * 文件存在性检查
   * @returns 文件是否存在
   */
  existsCheck(): { valid: boolean; message?: string } {
    const info = this.getFileInfo();

    if (!info.exists) {
      return {
        valid: false,
        message: `文件不存在: ${this.filePath}`,
      };
    }

    return { valid: true };
  }

  /**
   * 估算音频时长（基于文件大小和格式的粗略估算）
   * 这是一个估算值，实际时长需要用音频处理库获取
   * @returns 估算时长（秒），如果无法估算返回 null
   */
  durationEstimate(): { estimated: number | null; message?: string } {
    const info = this.getFileInfo();

    if (!info.exists) {
      return { estimated: null, message: '文件不存在' };
    }

    // 基于平均音频比特率估算
    // 假设平均比特率为 128kbps (16KB/s)
    // 不同格式的典型比特率：mp3(128kbps), wav(1411kbps), m4a(128kbps), ogg(128kbps)
    const avgBytesPerSecond = 16 * 1024; // 16KB/s ≈ 128kbps
    const estimatedSeconds = Math.floor(info.size / avgBytesPerSecond);

    // 最大估算值（60分钟 = 3600秒），超过则提示可能需要分段处理
    if (estimatedSeconds > 3600) {
      return {
        estimated: estimatedSeconds,
        message: `估算时长约 ${Math.floor(estimatedSeconds / 60)} 分钟，超过 60 分钟可能需要分段处理`,
      };
    }

    return { estimated: estimatedSeconds };
  }

  /**
   * 执行完整验证
   * @returns 验证结果
   */
  validate(): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    const info = this.getFileInfo();

    // 执行各项检查
    const existsResult = this.existsCheck();
    if (!existsResult.valid && existsResult.message) {
      errors.push(existsResult.message);
    }

    if (existsResult.valid) {
      const formatResult = this.formatCheck();
      if (!formatResult.valid && formatResult.message) {
        errors.push(formatResult.message);
      }

      const sizeResult = this.sizeCheck();
      if (!sizeResult.valid && sizeResult.message) {
        errors.push(sizeResult.message);
      }

      const durationResult = this.durationEstimate();
      if (durationResult.message && durationResult.estimated && durationResult.estimated > 3600) {
        warnings.push(durationResult.message);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      fileInfo: {
        path: this.filePath,
        size: info.size,
        format: info.format,
        exists: info.exists,
      },
    };
  }

  /**
   * 获取文件大小（字节）
   */
  getSize(): number {
    return this.getFileInfo().size;
  }

  /**
   * 获取文件大小（人类可读格式）
   */
  getSizeReadable(): string {
    const size = this.getFileInfo().size;
    if (size < 1024) {
      return `${size}B`;
    } else if (size < 1024 * 1024) {
      return `${(size / 1024).toFixed(2)}KB`;
    } else {
      return `${(size / (1024 * 1024)).toFixed(2)}MB`;
    }
  }
}

/**
 * 工厂函数：验证音频文件
 * @param filePath - 音频文件路径
 * @returns 验证结果
 * @throws AudioValidationError - 如果验证失败
 */
export function validateAudioFile(filePath: string): ValidationResult {
  const validator = new AudioValidator(filePath);
  const result = validator.validate();

  if (!result.valid) {
    const errorMessages = result.errors.join('; ');
    throw new AudioValidationError(
      `音频文件验证失败: ${errorMessages}`,
      'VALIDATION_FAILED',
      errorMessages
    );
  }

  return result;
}

/**
 * 快速检查文件是否存在且格式支持（不抛出异常）
 * @param filePath - 音频文件路径
 * @returns 是否有效
 */
export function isAudioFileValid(filePath: string): boolean {
  try {
    const validator = new AudioValidator(filePath);
    const formatResult = validator.formatCheck();
    const existsResult = validator.existsCheck();
    return formatResult.valid && existsResult.valid;
  } catch {
    return false;
  }
}

export default AudioValidator;