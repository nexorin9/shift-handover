import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { YamlConfigLoader, YamlConfig } from './yamlConfig';

/**
 * 应用配置接口
 */
export interface AppConfig {
  openaiApiKey: string | undefined;
  whisperModel: string;
  whisperLocalPath: string | undefined;
  storagePath: string;
  serverPort: number;
  useLocalWhisper: boolean;
}

/**
 * 完整配置接口（包含 AppConfig 和 YamlConfig）
 */
export interface FullConfig extends AppConfig {
  yaml: YamlConfig;
}

/**
 * ConfigLoader - 环境配置加载器
 * 负责从 .env 文件和 YAML 配置文件加载环境变量并进行校验
 */
export class ConfigLoader {
  private config: FullConfig | null = null;
  private yamlLoader: YamlConfigLoader;

  constructor() {
    this.yamlLoader = new YamlConfigLoader();
  }

  /**
   * 加载并解析配置
   * @param envPath - 可选的 .env 文件路径，默认为项目根目录的 .env
   * @param configPath - 可选的 YAML 配置文件路径
   */
  load(envPath?: string, configPath?: string): FullConfig {
    if (this.config) {
      return this.config;
    }

    // 尝试加载 .env 文件
    const defaultEnvPath = path.resolve(__dirname, '../../.env');
    const targetEnvPath = envPath || defaultEnvPath;

    if (fs.existsSync(targetEnvPath)) {
      dotenv.config({ path: targetEnvPath });
    } else {
      // .env 文件不存在，尝试从当前工作目录加载
      const cwdEnvPath = path.resolve(process.cwd(), '.env');
      if (fs.existsSync(cwdEnvPath)) {
        dotenv.config({ path: cwdEnvPath });
      }
    }

    // 加载 YAML 配置
    const yamlConfig = this.yamlLoader.load(configPath);

    // 读取环境变量
    const openaiApiKey = process.env.OPENAI_API_KEY;
    const whisperModel = process.env.WHISPER_MODEL || 'whisper-1';
    const whisperLocalPath = process.env.WHISPER_LOCAL_PATH;
    // YAML 配置中的 storagePath 优先级高于环境变量
    const storagePath = yamlConfig.storagePath || process.env.STORAGE_PATH || 'data/records.jsonl';
    // YAML 配置中的 serverPort 优先级高于环境变量
    const serverPort = yamlConfig.serverPort || parseInt(process.env.SERVER_PORT || '8080', 10);

    // 判断是否使用本地 whisper.cpp (当未设置 OPENAI_API_KEY 时)
    const useLocalWhisper = !openaiApiKey || openaiApiKey.trim() === '';

    // 校验环境变量
    this.validateConfig({
      openaiApiKey,
      whisperModel,
      whisperLocalPath,
      storagePath,
      serverPort,
      useLocalWhisper,
    });

    this.config = {
      openaiApiKey,
      whisperModel,
      whisperLocalPath,
      storagePath,
      serverPort,
      useLocalWhisper,
      yaml: yamlConfig,
    };

    // 如果未设置 API_KEY，输出警告
    if (useLocalWhisper) {
      console.warn('[ConfigLoader] 警告: 未检测到 OPENAI_API_KEY，已切换到本地 whisper.cpp 模式');
      console.warn('[ConfigLoader] 请确保已安装 ffmpeg 和 whisper.cpp');
    }

    return this.config;
  }

  /**
   * 校验配置项
   */
  private validateConfig(config: AppConfig): void {
    if (config.serverPort < 1 || config.serverPort > 65535) {
      throw new Error(`无效的服务器端口: ${config.serverPort}，端口范围应为 1-65535`);
    }

    if (config.whisperModel !== 'whisper-1') {
      console.warn(`[ConfigLoader] 警告: 非标准 Whisper 模型: ${config.whisperModel}，建议使用 whisper-1`);
    }
  }

  /**
   * 获取当前配置（需先调用 load）
   */
  getConfig(): FullConfig {
    if (!this.config) {
      return this.load();
    }
    return this.config;
  }

  /**
   * 获取 YAML 配置（便捷方法）
   */
  getYamlConfig(): YamlConfig {
    return this.yamlLoader.getConfig();
  }

  /**
   * 重置配置（用于测试或重新加载）
   */
  reset(): void {
    this.config = null;
    this.yamlLoader.reset();
  }
}

// 导出单例
export const configLoader = new ConfigLoader();

// 兼容旧方式的导出
export default configLoader;
