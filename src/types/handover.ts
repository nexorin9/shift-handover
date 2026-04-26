/**
 * 护理交接班台账数据模型
 * 定义护士交接班语音转台账的核心数据结构
 */

/**
 * 患者状态枚举
 */
export enum PatientStatus {
  /** 病情稳定 */
  STABLE = 'stable',
  /** 发热 */
  FEVER = 'fever',
  /** 特殊观察 */
  OBSERVATION = 'observation',
  /** 危重 */
  CRITICAL = 'critical',
  /** 手术前后 */
  POST_OPERATION = 'post_operation',
  /** 会诊中 */
  CONSULTATION = 'consultation',
  /** 隔离 */
  ISOLATION = 'isolation',
  /** 未知 */
  UNKNOWN = 'unknown'
}

/**
 * 注意事项级别
 */
export enum AlertLevel {
  HIGH = 'high',     // 红色 - 需立即处理
  MEDIUM = 'medium', // 黄色 - 需关注
  LOW = 'low'        // 蓝色 - 常规提醒
}

/**
 * 待办事项优先级
 */
export enum TodoPriority {
  URGENT = 'urgent',     // 紧急 - 立即处理
  HIGH = 'high',         // 高优先级
  NORMAL = 'normal',     // 普通
  LOW = 'low'            // 低优先级
}

/**
 * 待办事项
 */
export interface TodoItem {
  /** 待办描述 */
  description: string;
  /** 优先级 */
  priority: TodoPriority;
  /** 是否已完成 */
  completed: boolean;
  /** 完成时间（可选） */
  completedAt?: string;
  /** 负责人（可选） */
  assignee?: string;
}

/**
 * 注意事项/警示项
 */
export interface AlertItem {
  /** 警示描述 */
  description: string;
  /** 级别 */
  level: AlertLevel;
  /** 关联时间条件（可选） */
  timeCondition?: string;
  /** 患者当前状态摘要 */
  context?: string;
}

/**
 * 患者信息
 */
export interface PatientInfo {
  /** 患者ID（如病案号、住院号） */
  patientId: string;
  /** 床号 */
  bedNumber: string;
  /** 科室 */
  department?: string;
  /** 当前状态 */
  status: PatientStatus[];
  /** 待办事项列表 */
  todos: TodoItem[];
  /** 注意事项列表 */
  alerts: AlertItem[];
  /** 诊断（可选） */
  diagnosis?: string;
  /** 入院日期（可选） */
  admissionDate?: string;
}

/**
 * 台账记录（完整交接班记录）
 */
export interface HandoverRecord {
  /** 唯一标识符（UUID v4） */
  id: string;
  /** 交接班日期时间 */
  shiftDate: string;
  /** 交接班类型：morning/afternoon/night */
  shiftType: 'morning' | 'afternoon' | 'night';
  /** 科室 */
  department?: string;
  /** 交班护士 */
  handoverNurse?: string;
  /** 接班护士 */
  receiverNurse?: string;
  /** 患者列表 */
  patients: PatientInfo[];
  /** 整体置信度（0-1） */
  confidence: number;
  /** 原始转写文本 */
  rawText?: string;
  /** 台账生成时间 */
  createdAt: string;
  /** 最后更新时间 */
  updatedAt: string;
  /** 音频文件路径（可选） */
  audioPath?: string;
  /** 记录状态 */
  status: 'draft' | 'confirmed' | 'archived';
}

/**
 * 提取引擎输出结果
 */
export interface ExtractedData {
  /** 患者ID */
  patientId: string | null;
  /** 床号 */
  bedNumber: string | null;
  /** 科室 */
  department: string | null;
  /** 患者状态 */
  status: PatientStatus[];
  /** 待办事项 */
  todos: TodoItem[];
  /** 注意事项 */
  alerts: AlertItem[];
  /** 诊断 */
  diagnosis: string | null;
  /** 原始文本片段（用于调试） */
  rawTextSnippet?: string;
}

/**
 * 查询选项（用于 StorageService）
 */
export interface QueryOptions {
  /** 日期过滤（YYYY-MM-DD） */
  date?: string;
  /** 科室过滤 */
  department?: string;
  /** 患者ID过滤 */
  patientId?: string;
  /** 状态过滤 */
  status?: PatientStatus;
  /** 分页大小 */
  limit?: number;
  /** 偏移量 */
  offset?: number;
}

/**
 * 台账对比结果（用于 diff 命令）
 */
export interface DiffResult {
  /** 新增患者 */
  addedPatients: PatientInfo[];
  /** 出院患者 */
  removedPatients: PatientInfo[];
  /** 状态变化患者 */
  changedStatus: {
    patient: PatientInfo;
    before: PatientStatus[];
    after: PatientStatus[];
  }[];
  /** 新增待办 */
  addedTodos: {
    patientId: string;
    bedNumber: string;
    todo: TodoItem;
  }[];
  /** 对比时间戳 */
  comparedAt: string;
}

/**
 * Whisper 转写提供商接口
 */
export interface IWhisperProvider {
  /**
   * 转写音频文件为文本
   * @param audioPath 音频文件路径
   * @returns 转写文本
   */
  transcribe(audioPath: string): Promise<string>;
  /**
   * 检查提供商是否可用
   */
  isAvailable(): Promise<boolean>;
}

/**
 * CLI 命令配置
 */
export interface CliOptions {
  /** 输出格式 */
  format: 'json' | 'table';
  /** 输出文件路径 */
  output?: string;
  /** 音频文件路径或目录 */
  audioFile?: string;
  /** 日期 */
  date?: string;
  /** 科室 */
  department?: string;
  /** 端口（用于 serve 命令） */
  port?: number;
  /** 配置文件路径 */
  config?: string;
}

/**
 * 应用配置
 */
export interface AppConfig {
  /** OpenAI API Key */
  openaiApiKey?: string;
  /** Whisper 模型 */
  whisperModel: string;
  /** 台账存储路径 */
  recordsPath: string;
  /** 日志级别 */
  logLevel: 'info' | 'warn' | 'error';
  /** 日志目录 */
  logDir: string;
  /** 大屏标题 */
  dashboardTitle: string;
  /** 大屏刷新间隔（秒） */
  dashboardRefreshInterval: number;
  /** 科室列表 */
  departments: string[];
  /** whisper.cpp 路径（可选） */
  whisperCppPath?: string;
  /** whisper.cpp 模型路径（可选） */
  whisperCppModelPath?: string;
}
