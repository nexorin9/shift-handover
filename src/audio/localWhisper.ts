/**
 * whisper.cpp 本地推理提供者
 * 当 OPENAI_API_KEY 未设置时，自动切换到本地 whisper.cpp 进行语音转写
 */

import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { IWhisperProvider, ProgressCallback, WhisperError, WhisperErrorCode } from './whisper';
import { configLoader } from '../config';

/**
 * whisper.cpp 本地推理提供者
 * 实现 IWhisperProvider 接口，支持本地 whisper.cpp 模型推理
 */
export class LocalWhisperProvider implements IWhisperProvider {
  private whisperPath: string;
  private modelPath: string;
  private ffmpegPath: string;

  constructor() {
    const config = configLoader.getConfig();
    // whisper.cpp 可执行文件路径（默认在系统 PATH 中）
    this.whisperPath = config.whisperLocalPath || 'whisper-cli';
    // 模型路径（默认使用配置中的路径）
    this.modelPath = process.env.WHISPER_MODEL_PATH || this.getDefaultModelPath();
    // ffmpeg 路径（默认在系统 PATH 中）
    this.ffmpegPath = 'ffmpeg';
  }

  /**
   * 获取默认模型路径
   */
  private getDefaultModelPath(): string {
    // 默认模型路径：~/.shift-handover/models/ggml-base.bin
    const homeDir = os.homedir();
    return path.join(homeDir, '.shift-handover', 'models', 'ggml-base.bin');
  }

  /**
   * 检测 whisper.cpp 是否可用
   */
  async isAvailable(): Promise<boolean> {
    try {
      // 检查 ffmpeg
      const ffmpegAvailable = await this.checkCommand('ffmpeg', ['-version']);
      if (!ffmpegAvailable) {
        console.warn('[LocalWhisper] ffmpeg 不可用，请先安装 ffmpeg');
        return false;
      }

      // 检查 whisper.cpp
      const whisperAvailable = await this.checkCommand(this.whisperPath, ['--help']);
      if (!whisperAvailable) {
        console.warn('[LocalWhisper] whisper.cpp 不可用，请确保已安装 whisper-cli 并在 PATH 中');
        return false;
      }

      // 检查模型文件
      if (!fs.existsSync(this.modelPath)) {
        console.warn(`[LocalWhisper] 模型文件不存在: ${this.modelPath}`);
        console.warn('[LocalWhisper] 请下载模型并设置 WHISPER_MODEL_PATH 环境变量');
        console.warn('[LocalWhisper] 推荐模型: ggml-base.bin (英文), ggml-base.zh (中文)');
        return false;
      }

      return true;
    } catch (error) {
      console.warn(`[LocalWhisper] 检测失败: ${error}`);
      return false;
    }
  }

  /**
   * 检查命令是否可用
   */
  private async checkCommand(cmd: string, args: string[]): Promise<boolean> {
    return new Promise((resolve) => {
      const proc = spawn(cmd, args, { shell: true });
      proc.on('error', () => resolve(false));
      proc.on('close', (code) => resolve(code === 0));
      // 设置超时
      setTimeout(() => {
        proc.kill();
        resolve(false);
      }, 5000);
    });
  }

  /**
   * 转写音频文件为文字
   * @param audioPath 音频文件路径
   * @param onProgress 进度回调（可选）
   * @returns 转写文本
   */
  async transcribe(audioPath: string, onProgress?: ProgressCallback): Promise<string> {
    // 检查音频文件
    if (!fs.existsSync(audioPath)) {
      throw new WhisperError(
        `音频文件不存在: ${audioPath}`,
        WhisperErrorCode.FILE_NOT_FOUND
      );
    }

    // 检查 whisper.cpp 是否可用
    const available = await this.isAvailable();
    if (!available) {
      throw new WhisperError(
        'whisper.cpp 不可用，请安装 whisper-cli 和 ffmpeg，或设置 OPENAI_API_KEY 使用云端模式',
        WhisperErrorCode.API_KEY_MISSING
      );
    }

    // 报告进度
    this.reportProgress(onProgress, 'reading', 10, '读取音频文件');

    // 创建临时目录用于存储 PCM 文件
    const tempDir = path.join(os.tmpdir(), 'shift-handover');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    // 生成唯一的临时 PCM 文件路径
    const pcmFile = path.join(tempDir, `temp_${Date.now()}.pcm`);

    try {
      // 报告进度：转换格式
      this.reportProgress(onProgress, 'processing', 30, '使用 ffmpeg 转换音频格式');

      // 使用 ffmpeg 将音频转换为 16kHz 单声道 PCM
      await this.runCommand(this.ffmpegPath, [
        '-y',                    // 覆盖输出文件
        '-i', audioPath,         // 输入文件
        '-ac', '1',              // 单声道
        '-ar', '16000',          // 16kHz 采样率
        '-c:a', 'pcm_s16le',     // 16位有符号小端 PCM
        '-f', 's16le',           // 原始 PCM 格式
        pcmFile                  // 输出文件
      ]);

      // 检查 PCM 文件是否生成
      if (!fs.existsSync(pcmFile)) {
        throw new WhisperError(
          'ffmpeg 转换失败，未生成 PCM 文件',
          WhisperErrorCode.INVALID_FILE
        );
      }

      // 报告进度：转写中
      this.reportProgress(onProgress, 'processing', 50, '调用 whisper.cpp 进行转写');

      // 调用 whisper.cpp 进行转写
      const text = await this.runWhisper(pcmFile, onProgress);

      // 报告进度：完成
      this.reportProgress(onProgress, 'complete', 100, '转写完成');

      return text;
    } finally {
      // 清理临时 PCM 文件
      if (fs.existsSync(pcmFile)) {
        try {
          fs.unlinkSync(pcmFile);
        } catch (e) {
          // 忽略删除错误
        }
      }
    }
  }

  /**
   * 运行 whisper.cpp 进行转写
   */
  private async runWhisper(pcmFile: string, onProgress?: ProgressCallback): Promise<string> {
    return new Promise((resolve, reject) => {
      // whisper.cpp 参数
      const args = [
        '-m', this.modelPath,           // 模型路径
        '-f', pcmFile,                 // 输入文件
        '-otxt',                        // 输出文本文件
        '-r',                           // 直接输出原始文本（不输出文件名）
        '--no-timestamps',              // 不输出时间戳
        '--language', 'zh',             // 中文
      ];

      const proc = spawn(this.whisperPath, args, { shell: true });

      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('error', (error) => {
        reject(new WhisperError(
          `whisper.cpp 执行失败: ${error.message}`,
          WhisperErrorCode.UNKNOWN_ERROR
        ));
      });

      proc.on('close', (code) => {
        if (code === 0) {
          // whisper.cpp 成功，stdout 包含转写文本
          const text = stdout.trim();
          if (!text) {
            // 尝试从文件读取
            const txtFile = pcmFile.replace(/\.pcm$/, '.txt');
            if (fs.existsSync(txtFile)) {
              resolve(fs.readFileSync(txtFile, 'utf-8').trim());
            } else {
              resolve('');
            }
          } else {
            resolve(text);
          }
        } else {
          // stderr 可能包含错误信息
          const errorMsg = stderr || `whisper.cpp 退出码: ${code}`;
          console.warn(`[LocalWhisper] whisper stderr: ${stderr}`);
          reject(new WhisperError(
            `whisper.cpp 转写失败: ${errorMsg}`,
            WhisperErrorCode.UNKNOWN_ERROR
          ));
        }
      });

      // 设置超时（5分钟）
      setTimeout(() => {
        proc.kill();
        reject(new WhisperError(
          'whisper.cpp 转写超时（5分钟）',
          WhisperErrorCode.TIMEOUT
        ));
      }, 300000);
    });
  }

  /**
   * 运行命令
   */
  private runCommand(cmd: string, args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const proc = spawn(cmd, args, { shell: true });

      let stderr = '';

      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('error', (error) => {
        reject(new WhisperError(
          `命令执行失败: ${cmd} - ${error.message}`,
          WhisperErrorCode.UNKNOWN_ERROR
        ));
      });

      proc.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new WhisperError(
            `命令执行失败: ${cmd} ${args.join(' ')} - 退出码: ${code}\n${stderr}`,
            WhisperErrorCode.UNKNOWN_ERROR
          ));
        }
      });

      // 设置超时（2分钟）
      setTimeout(() => {
        proc.kill();
        reject(new WhisperError(
          `命令执行超时: ${cmd}`,
          WhisperErrorCode.TIMEOUT
        ));
      }, 120000);
    });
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
}

/**
 * 创建本地 whisper 提供者
 */
export function createLocalWhisperProvider(): LocalWhisperProvider {
  return new LocalWhisperProvider();
}

export default LocalWhisperProvider;
