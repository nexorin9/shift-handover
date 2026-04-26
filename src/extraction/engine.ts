/**
 * 中文分词与结构提取引擎
 * 使用 nodejieba 分词 + 正则规则从护理交接班转写文本中提结构化字段
 */

import nodejieba from 'nodejieba';
import fs from 'fs';
import path from 'path';
import {
  PatientStatus,
  TodoPriority,
  AlertLevel,
  TodoItem,
  AlertItem,
  ExtractedData,
} from '../types/handover';

// 加载结巴分词用户词典（可选，提升特定术语识别）
// 只有当 dict.txt 存在时才加载，避免 C++ 级别的 FATAL 错误导致进程崩溃
const dictPath = path.resolve(__dirname, '../../data/dict.txt');
if (fs.existsSync(dictPath)) {
  try {
    nodejieba.load({ userDict: dictPath });
  } catch {
    // 使用默认词典
  }
}

/**
 * 科室名称识别列表
 */
const DEPARTMENT_PATTERNS = [
  '内科', '外科', '儿科', '妇产科', '骨科', '神经科', '心内科', '呼吸科',
  '消化科', '肾内科', '内分泌科', '免疫科', '血液科', '肿瘤科', '感染科',
  '急诊科', 'ICU', '重症医学科', '手术室', '麻醉科', '眼科', '耳鼻喉科',
  '口腔科', '皮肤科', '中医科', '康复科', '老年科', '风湿科',
];

/**
 * ExtractionEngine - 中文分词与结构提取引擎
 * 从护士交接班转写文本中提取患者信息、状态、待办、注意事项
 */
export class ExtractionEngine {
  private text: string;
  private segments: string[];

  constructor(text: string) {
    this.text = text.trim();
    // 使用词性标注获取更精准的分词结果
    this.segments = nodejieba.cut(this.text, true) as string[];
  }

  /**
   * 获取完整文本
   */
  getText(): string {
    return this.text;
  }

  /**
   * 获取分词结果
   */
  getSegments(): string[] {
    return this.segments;
  }

  /**
   * 提患者ID（病案号、住院号）
   * 匹配模式：
   * - "病案号" + 数字
   * - "住院号" + 数字
   * - 纯数字串（6-10位，可能是ID）
   */
  extractPatientId(): string | null {
    // 模式1：显式病案号/住院号
    const explicitPatterns = [
      /病案号[：:\s]*([A-Z0-9]{6,12})/i,
      /住院号[：:\s]*([A-Z0-9]{6,12})/i,
      /病历号[：:\s]*([A-Z0-9]{6,12})/i,
      /ID[：:\s]*([A-Z0-9]{6,12})/i,
    ];

    for (const pattern of explicitPatterns) {
      const match = this.text.match(pattern);
      if (match) {
        return match[1].toUpperCase();
      }
    }

    // 模式2：床号关联的患者ID（如"3床-王五-123456"）
    const bedPatientPatterns = [
      /床[-\s]*\d+[-\s]*[^\s，,。]+[-\s]*([A-Z0-9]{6,12})/i,
      /床\s*\d+\s*[^\s，,。]+[^\s]*\s*([A-Z0-9]{6,12})/i,
    ];

    for (const pattern of bedPatientPatterns) {
      const match = this.text.match(pattern);
      if (match) {
        return match[1].toUpperCase();
      }
    }

    // 模式3：查找纯数字ID（6-10位），在上下文中与"床"或"患者"关联
    const numericIdPattern = /(?:床\s*\d+|患者)[^\d]*(\d{6,10})/;
    const numericMatch = this.text.match(numericIdPattern);
    if (numericMatch) {
      return numericMatch[1];
    }

    return null;
  }

  /**
   * 提取床号
   * 匹配模式：
   * - "床" + 数字（如"床3"、"3床"）
   * - "床号" + 数字
   */
  extractBedNumber(): string | null {
    const patterns = [
      // 床3、床号3、3床
      /(?:床号\s*)(\d+[A-Z]?)/,
      /(\d+[A-Z]?)\s*床/,
      /床\s*(\d+[A-Z]?)/,
      // 床位3、床号3
      /(?:床位\s*)(\d+)/,
      // 重症监护床3
      /(?:监护\s*)床\s*(\d+)/i,
      // ICU床3
      /ICU\s*床\s*(\d+)/i,
    ];

    for (const pattern of patterns) {
      const match = this.text.match(pattern);
      if (match) {
        return match[1];
      }
    }

    return null;
  }

  /**
   * 提取科室
   */
  extractDepartment(): string | null {
    for (const dept of DEPARTMENT_PATTERNS) {
      // 使用词边界匹配
      const pattern = new RegExp(`(${dept})[^内科学]`, 'i');
      if (pattern.test(this.text)) {
        return dept;
      }
    }
    return null;
  }

  /**
   * 提取患者状态
   * 覆盖多种说法和方言变体
   */
  extractStatus(): PatientStatus[] {
    const statuses: Set<PatientStatus> = new Set();
    const text = this.text;

    // 稳定/一般
    const stablePatterns = [
      /稳定/i,
      /一般/i,
      /病情稳定/i,
      /状态良好/i,
      /情况良好/i,
      /生命体征平稳/i,
      /平稳/i,
    ];
    if (stablePatterns.some(p => p.test(text))) {
      statuses.add(PatientStatus.STABLE);
    }

    // 发热
    const feverPatterns = [
      /发热/i,
      /发烧/i,
      /体温高/i,
      /高热/i,
      /退热/i,
      /降温/i,
    ];
    if (feverPatterns.some(p => p.test(text))) {
      statuses.add(PatientStatus.FEVER);
    }

    // 特殊观察
    const observationPatterns = [
      /观察中/i,
      /观察/i,
      /密切观察/i,
      /需要观察/i,
      /重点观察/i,
    ];
    if (observationPatterns.some(p => p.test(text))) {
      statuses.add(PatientStatus.OBSERVATION);
    }

    // 危重
    const criticalPatterns = [
      /危重/i,
      /病危/i,
      /病重/i,
      /危急/i,
      /抢救中/i,
      /临终/i,
    ];
    if (criticalPatterns.some(p => p.test(text))) {
      statuses.add(PatientStatus.CRITICAL);
    }

    // 手术后
    const postOpPatterns = [
      /术后/i,
      /手术后/i,
      /开刀后/i,
      /手术次日/i,
      /手术第\d+天/i,
    ];
    if (postOpPatterns.some(p => p.test(text))) {
      statuses.add(PatientStatus.POST_OPERATION);
    }

    // 会诊中
    const consultationPatterns = [
      /会诊/i,
      /会诊中/i,
      /等待会诊/i,
      /申请会诊/i,
      /MDT/i,
    ];
    if (consultationPatterns.some(p => p.test(text))) {
      statuses.add(PatientStatus.CONSULTATION);
    }

    // 隔离
    const isolationPatterns = [
      /隔离/i,
      /传染/i,
      /防护隔离/i,
      /接触隔离/i,
      /飞沫隔离/i,
    ];
    if (isolationPatterns.some(p => p.test(text))) {
      statuses.add(PatientStatus.ISOLATION);
    }

    // 如果没有识别到任何状态，标记为未知
    if (statuses.size === 0) {
      statuses.add(PatientStatus.UNKNOWN);
    }

    return Array.from(statuses);
  }

  /**
   * 提取待办事项
   * 识别带优先级的待办任务
   */
  extractTodos(): TodoItem[] {
    const todos: TodoItem[] = [];
    const text = this.text;

    // 待办项匹配模式：(必须|需要|记得|待办|要|应该)+动词
    // 优先级词：紧急、立即、尽快、尽快处理
    const todoPatterns = [
      // 紧急待办
      {
        pattern: /(?:必须|紧急|立即|赶紧|赶快|速速)[^\s，。,]*[^\s，,。.]*[地]?([^\s，,。.]{2,30})/g,
        priority: TodoPriority.URGENT,
      },
      // 尽快/尽快处理
      {
        pattern: /(?:尽快|从速)[^\s，。,]*[^\s，,。.]*[地]?([^\s，,。.]{2,30})/g,
        priority: TodoPriority.HIGH,
      },
      // 高优先级：重要、高优
      {
        pattern: /(?:重要|高优|优先|特别注意)[^\s，。,]*[^\s，,。.]*[地]?([^\s，,。.]{2,30})/g,
        priority: TodoPriority.HIGH,
      },
      // 普通待办：需要、记得、要、应该
      {
        pattern: /(?:需要|记得|要[做去]|应该|待办|注意)[^\s，。,]*[^\s，,。.]*[地]?([^\s，,。.]{2,30})/g,
        priority: TodoPriority.NORMAL,
      },
      // 低优先级：有空、可以、稍后
      {
        pattern: /(?:有空|可以|稍后|回头|之后)[^\s，。,]*[^\s，,。.]*[地]?([^\s，,。.]{2,30})/g,
        priority: TodoPriority.LOW,
      },
      // 交班重点（可作为待办）
      {
        pattern: /(?:交班重点|重点交班|交接重点)[：:\s]*([^\s，,。.]{2,50})/g,
        priority: TodoPriority.NORMAL,
      },
    ];

    const seen = new Set<string>();

    for (const { pattern, priority } of todoPatterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        const description = match[1].trim();
        // 去重
        if (description && !seen.has(description)) {
          seen.add(description);
          todos.push({
            description,
            priority,
            completed: false,
          });
        }
      }
    }

    // 按优先级排序
    const priorityOrder = {
      [TodoPriority.URGENT]: 0,
      [TodoPriority.HIGH]: 1,
      [TodoPriority.NORMAL]: 2,
      [TodoPriority.LOW]: 3,
    };
    todos.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

    return todos;
  }

  /**
   * 提取注意事项/警示项
   * 识别过敏、隔离、跌倒风险、特殊观察等
   */
  extractAlerts(): AlertItem[] {
    const alerts: AlertItem[] = [];
    const text = this.text;

    // 过敏
    const allergyPatterns = [
      /(?:过敏|过敏史)[^\s：:,，,]*[：:\s]*([^\s，,。.]{2,20})/g,
      /(?:青霉素过敏|头孢过敏|磺胺过敏|花粉过敏|食物过敏)[^\s]*([^\s，,。.]{0,20})/g,
    ];

    // 隔离
    const isolationAlertPatterns = [
      /(?:隔离|接触隔离|飞沫隔离|空气隔离)[^\s，,。.]*[：:\s]*([^\s，,。.]{2,30})/g,
      /(?:传染[病性][^\s，,。.]{0,5})[需]?隔离/g,
    ];

    // 跌倒/坠床风险
    const fallRiskPatterns = [
      /(?:跌倒|坠床|摔倒)[^\s，,。.]*风险/g,
      /(?:防跌倒|防坠床)[^\s，,。.]*/g,
      /(?:跌倒高危|坠床高危)/g,
    ];

    // 压疮风险
    const pressureUlcerPatterns = [
      /(?:压疮|褥疮)[^\s，,。.]*风险/g,
      /(?:防压疮|防褥疮)[^\s，,。.]*/g,
    ];

    // 走失/自杀风险
    const elopementPatterns = [
      /(?:走失|自杀|自残)[^\s，,。.]*风险/g,
      /(?:防走失|防自杀)[^\s，,。.]*/g,
    ];

    // 输液/管道相关
    const ivPatterns = [
      /(?:输液|滴注)[^\s，,。.]*(?:观察|注意|防止|避免)[^\s，,。.]*([^\s，,。.]{2,20})/g,
      /(?:管道|引流管|尿管|胃管)[^\s，,。.]*(?:脱落|堵塞|异常)[^\s，,。.]*/g,
      /(?:防止|避免)[^\s，,。.]*(?:管道脱落|引流管脱落|非计划拔管)/g,
    ];

    // 用药警示
    const medicationPatterns = [
      /(?:用药[^\s，,。.]{0,5}|药物)[^\s，,。.]*(?:注意|观察|禁止|不得)[^\s，,。.]*([^\s，,。.]{2,20})/g,
      /(?:特殊用药|重点用药)[^\s，,。.]*[：:\s]*([^\s，,。.]{2,20})/g,
      /(?:高危药品|毒麻药品)[^\s，,。.]*[：:\s]*([^\s，,。.]{2,20})/g,
    ];

    const seen = new Set<string>();

    // 处理过敏
    for (const pattern of allergyPatterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        const desc = match[1] ? `过敏：${match[1].trim()}` : '存在过敏情况';
        if (!seen.has(desc)) {
          seen.add(desc);
          alerts.push({
            description: desc,
            level: AlertLevel.HIGH,
            context: '过敏史',
          });
        }
      }
    }

    // 处理隔离
    for (const pattern of isolationAlertPatterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        const desc = match[1] ? `隔离：${match[1].trim()}` : '需隔离观察';
        if (!seen.has(desc)) {
          seen.add(desc);
          alerts.push({
            description: desc,
            level: AlertLevel.HIGH,
            context: '隔离',
          });
        }
      }
    }

    // 跌倒风险（整句匹配）
    for (const pattern of fallRiskPatterns) {
      if (pattern.test(text)) {
        const desc = '跌倒/坠床风险 - 需预防';
        if (!seen.has(desc)) {
          seen.add(desc);
          alerts.push({
            description: desc,
            level: AlertLevel.MEDIUM,
            context: '安全风险',
          });
        }
      }
    }

    // 压疮风险
    for (const pattern of pressureUlcerPatterns) {
      if (pattern.test(text)) {
        const desc = '压疮风险 - 需预防';
        if (!seen.has(desc)) {
          seen.add(desc);
          alerts.push({
            description: desc,
            level: AlertLevel.MEDIUM,
            context: '皮肤风险',
          });
        }
      }
    }

    // 走失/自杀风险
    for (const pattern of elopementPatterns) {
      if (pattern.test(text)) {
        const desc = '走失/自残风险 - 需关注';
        if (!seen.has(desc)) {
          seen.add(desc);
          alerts.push({
            description: desc,
            level: AlertLevel.HIGH,
            context: '安全风险',
          });
        }
      }
    }

    // 处理输液/管道
    for (const pattern of ivPatterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        const desc = `输液/管道：${match[1].trim()}`;
        if (!seen.has(desc)) {
          seen.add(desc);
          alerts.push({
            description: desc,
            level: AlertLevel.MEDIUM,
          });
        }
      }
    }

    // 处理用药警示
    for (const pattern of medicationPatterns) {
      let match;
      while ((match = pattern.exec(text)) !== null) {
        const desc = `用药警示：${match[1].trim()}`;
        if (!seen.has(desc)) {
          seen.add(desc);
          alerts.push({
            description: desc,
            level: AlertLevel.HIGH,
          });
        }
      }
    }

    return alerts;
  }

  /**
   * 提取诊断信息
   */
  extractDiagnosis(): string | null {
    const patterns = [
      /诊断[：:\s]*([^\s，,。.]{2,30})/,
      /入院诊断[：:\s]*([^\s，,。.]{2,30})/,
      /出院诊断[：:\s]*([^\s，,。.]{2,30})/,
      /(?:诊断为|诊断是|确诊)[：:\s]*([^\s，,。.]{2,30})/,
    ];

    for (const pattern of patterns) {
      const match = this.text.match(pattern);
      if (match) {
        return match[1].trim();
      }
    }

    return null;
  }

  /**
   * 执行完整提取
   */
  extract(): ExtractedData {
    return {
      patientId: this.extractPatientId(),
      bedNumber: this.extractBedNumber(),
      department: this.extractDepartment(),
      status: this.extractStatus(),
      todos: this.extractTodos(),
      alerts: this.extractAlerts(),
      diagnosis: this.extractDiagnosis(),
    };
  }

  /**
   * 提取交班护士
   */
  extractHandoverNurse(): string | null {
    const patterns = [
      /(?:交班|交者|交护理|交护)[^\s]*[：:\s]*([^\s，,。]{2,10})/,
      /(?:交班人)[^\s]*[：:\s]*([^\s，,。]{2,10})/,
      /(?:交)[^\s]{0,5}[^\s，,。]*[：:\s]*([^\s，,。]{2,10})/,
    ];

    for (const pattern of patterns) {
      const match = this.text.match(pattern);
      if (match) {
        return match[1].trim();
      }
    }

    return null;
  }

  /**
   * 提取接班护士
   */
  extractReceiverNurse(): string | null {
    const patterns = [
      /(?:接班|接者|接护理|接护)[^\s]*[：:\s]*([^\s，,。]{2,10})/,
      /(?:接班人)[^\s]*[：:\s]*([^\s，,。]{2,10})/,
      /(?:接)[^\s]{0,5}[^\s，,。]*[：:\s]*([^\s，,。]{2,10})/,
    ];

    for (const pattern of patterns) {
      const match = this.text.match(pattern);
      if (match) {
        return match[1].trim();
      }
    }

    return null;
  }

  /**
   * 提取交接班类型
   */
  extractShiftType(): 'morning' | 'afternoon' | 'night' | null {
    const text = this.text.toLowerCase();

    if (/早班|上午|早上|白班|早晨/.test(text)) {
      return 'morning';
    }
    if (/中班|下午|傍晚|晚班/.test(text)) {
      return 'afternoon';
    }
    if (/夜班|深夜|凌晨|夜间/.test(text)) {
      return 'night';
    }

    return null;
  }
}

/**
 * 工厂函数：从文本创建提取引擎
 */
export function createExtractionEngine(text: string): ExtractionEngine {
  return new ExtractionEngine(text);
}

/**
 * 快捷函数：直接从文本提取数据
 */
export function extractFromText(text: string): ExtractedData {
  const engine = new ExtractionEngine(text);
  return engine.extract();
}

export default ExtractionEngine;