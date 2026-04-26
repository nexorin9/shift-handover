import path from 'path';
import fs from 'fs';
import YAML from 'yaml';

/**
 * YAML 配置文件接口
 */
export interface YamlConfig {
  /** 台账存储路径 */
  storagePath: string;
  /** 大屏标题 */
  dashboardTitle: string;
  /** 大屏自动刷新间隔（毫秒） */
  dashboardRefreshInterval: number;
  /** 科室列表 */
  departments: string[];
  /** 服务器端口 */
  serverPort?: number;
  /** 日志级别 */
  logLevel?: 'info' | 'warn' | 'error';
}

/**
 * 默认配置
 */
const DEFAULT_CONFIG: YamlConfig = {
  storagePath: 'data/records.jsonl',
  dashboardTitle: '护理交接班台账',
  dashboardRefreshInterval: 30000,
  departments: ['内科', '外科', 'ICU', '急诊', '儿科', '妇产科', '骨科', '神经科'],
  serverPort: 8080,
  logLevel: 'info',
};

/**
 * YamlConfigLoader - YAML 配置文件加载器
 * 支持通过 --config 参数或 SHIFT_CONFIG 环境变量指定配置文件路径
 */
export class YamlConfigLoader {
  private config: YamlConfig | null = null;

  /**
   * 加载 YAML 配置文件
   * @param configPath - 可选的配置文件路径
   * @returns 解析后的配置对象
   */
  load(configPath?: string): YamlConfig {
    if (this.config) {
      return this.config;
    }

    // 确定配置文件路径
    const targetPath = this.resolveConfigPath(configPath);

    if (targetPath && fs.existsSync(targetPath)) {
      try {
        const fileContent = fs.readFileSync(targetPath, 'utf-8');
        const parsed = YAML.parse(fileContent);
        this.config = this.mergeWithDefault(parsed);
        console.log(`[YamlConfigLoader] 已加载配置文件: ${targetPath}`);
      } catch (error) {
        console.warn(`[YamlConfigLoader] 警告: 配置文件解析失败: ${error instanceof Error ? error.message : String(error)}`);
        console.warn('[YamlConfigLoader] 将使用默认配置');
        this.config = { ...DEFAULT_CONFIG };
      }
    } else {
      if (targetPath) {
        console.log(`[YamlConfigLoader] 配置文件不存在: ${targetPath}，使用默认配置`);
      } else {
        console.log('[YamlConfigLoader] 未指定配置文件，使用默认配置');
      }
      this.config = { ...DEFAULT_CONFIG };
    }

    return this.config;
  }

  /**
   * 确定配置文件路径
   * 优先级: 参数 > 环境变量 > 默认路径
   */
  private resolveConfigPath(configPath?: string): string | undefined {
    // 1. 显式传入的路径
    if (configPath) {
      return path.resolve(configPath);
    }

    // 2. 环境变量 SHIFT_CONFIG
    const envConfigPath = process.env.SHIFT_CONFIG;
    if (envConfigPath) {
      return path.resolve(envConfigPath);
    }

    // 3. 默认路径: 项目根目录的 config.yaml
    const defaultPath = path.resolve(__dirname, '../../config.yaml');
    if (fs.existsSync(defaultPath)) {
      return defaultPath;
    }

    // 4. 当前工作目录的 config.yaml
    const cwdPath = path.resolve(process.cwd(), 'config.yaml');
    if (fs.existsSync(cwdPath)) {
      return cwdPath;
    }

    return undefined;
  }

  /**
   * 合并用户配置与默认配置
   */
  private mergeWithDefault(userConfig: Partial<YamlConfig>): YamlConfig {
    return {
      storagePath: userConfig.storagePath ?? DEFAULT_CONFIG.storagePath,
      dashboardTitle: userConfig.dashboardTitle ?? DEFAULT_CONFIG.dashboardTitle,
      dashboardRefreshInterval: userConfig.dashboardRefreshInterval ?? DEFAULT_CONFIG.dashboardRefreshInterval,
      departments: userConfig.departments ?? DEFAULT_CONFIG.departments,
      serverPort: userConfig.serverPort ?? DEFAULT_CONFIG.serverPort,
      logLevel: userConfig.logLevel ?? DEFAULT_CONFIG.logLevel,
    };
  }

  /**
   * 获取当前配置（需先调用 load）
   */
  getConfig(): YamlConfig {
    if (!this.config) {
      return this.load();
    }
    return this.config;
  }

  /**
   * 重置配置（用于测试或重新加载）
   */
  reset(): void {
    this.config = null;
  }
}

// 导出单例
export const yamlConfigLoader = new YamlConfigLoader();

export default yamlConfigLoader;
