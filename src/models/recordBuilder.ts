/**
 * 台账记录构建器
 * 将提取的字段组装成完整的 HandoverRecord 对象
 */

import { v4 as uuidv4 } from 'uuid';
import {
  HandoverRecord,
  ExtractedData,
  PatientInfo,
  PatientStatus,
  TodoItem,
  AlertItem,
} from '../types/handover';

/**
 * 交接班类型推断辅助
 */
function inferShiftType(text: string): 'morning' | 'afternoon' | 'night' {
  const lowerText = text.toLowerCase();

  if (/早班|上午|早上|白班|早晨/.test(lowerText)) {
    return 'morning';
  }
  if (/中班|下午|傍晚|晚班/.test(lowerText)) {
    return 'afternoon';
  }
  if (/夜班|深夜|凌晨|夜间/.test(lowerText)) {
    return 'night';
  }

  // 默认根据当前时间推断
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 14) {
    return 'morning';
  }
  if (hour >= 14 && hour < 22) {
    return 'afternoon';
  }
  return 'night';
}

/**
 * 计算字段置信度
 * 根据各字段的提取情况计算整体置信度
 */
function calculateFieldConfidence(extracted: ExtractedData): number {
  let score = 0;
  let maxScore = 0;

  // 患者ID (25%)
  maxScore += 25;
  if (extracted.patientId) {
    score += 25;
  }

  // 床号 (20%)
  maxScore += 20;
  if (extracted.bedNumber) {
    score += 20;
  }

  // 科室 (10%)
  maxScore += 10;
  if (extracted.department) {
    score += 10;
  }

  // 状态 (20%)
  maxScore += 20;
  if (extracted.status && extracted.status.length > 0 && !extracted.status.includes(PatientStatus.UNKNOWN)) {
    score += 20;
  } else if (extracted.status && extracted.status.length > 0) {
    score += 10; // 只有 UNKNOWN
  }

  // 待办 (10%)
  maxScore += 10;
  if (extracted.todos && extracted.todos.length > 0) {
    score += 10;
  }

  // 注意事项 (10%)
  maxScore += 10;
  if (extracted.alerts && extracted.alerts.length > 0) {
    score += 10;
  }

  // 诊断 (5%)
  maxScore += 5;
  if (extracted.diagnosis) {
    score += 5;
  }

  return maxScore > 0 ? score / maxScore : 0;
}

/**
 * 构建患者信息对象
 * 未提取到的字段标记为 unknown
 */
function buildPatientInfo(extracted: ExtractedData): PatientInfo {
  return {
    patientId: extracted.patientId || 'unknown',
    bedNumber: extracted.bedNumber || 'unknown',
    department: extracted.department || undefined,
    status: extracted.status.length > 0 ? extracted.status : [PatientStatus.UNKNOWN],
    todos: extracted.todos || [],
    alerts: extracted.alerts || [],
    diagnosis: extracted.diagnosis || undefined,
    admissionDate: undefined,
  };
}

/**
 * HandoverRecordBuilder - 台账记录构建器
 * 将 ExtractedData 组装成完整的 HandoverRecord
 */
export class HandoverRecordBuilder {
  private rawText?: string;
  private audioPath?: string;

  /**
   * 设置原始转写文本
   */
  setRawText(text: string): this {
    this.rawText = text;
    return this;
  }

  /**
   * 设置音频文件路径
   */
  setAudioPath(path: string): this {
    this.audioPath = path;
    return this;
  }

  /**
   * 生成 UUID v4 唯一标识符
   */
  generateId(): string {
    return uuidv4();
  }

  /**
   * 计算置信度 (0-1)
   */
  calculateConfidence(extracted: ExtractedData): number {
    return calculateFieldConfidence(extracted);
  }

  /**
   * 构建完整的台账记录
   */
  build(extracted: ExtractedData): HandoverRecord {
    const now = new Date().toISOString();
    const shiftType = inferShiftType(this.rawText || '');

    // 构建患者信息
    const patients: PatientInfo[] = [buildPatientInfo(extracted)];

    // 计算置信度
    const confidence = this.calculateConfidence(extracted);

    // 提取护士信息（如果 rawText 存在）
    const handoverNurse = this.extractNurseInfo(extracted.rawTextSnippet || this.rawText || '', 'handover');
    const receiverNurse = this.extractNurseInfo(extracted.rawTextSnippet || this.rawText || '', 'receiver');

    // 提取科室（从 extracted 或 rawText）
    const department = extracted.department || this.extractDepartmentFromText(this.rawText || '');

    return {
      id: this.generateId(),
      shiftDate: now.split('T')[0], // YYYY-MM-DD
      shiftType,
      department: department || undefined,
      handoverNurse: handoverNurse || undefined,
      receiverNurse: receiverNurse || undefined,
      patients,
      confidence,
      rawText: this.rawText || undefined,
      createdAt: now,
      updatedAt: now,
      audioPath: this.audioPath || undefined,
      status: 'draft',
    };
  }

  /**
   * 从文本中提取护士信息
   */
  private extractNurseInfo(text: string, type: 'handover' | 'receiver'): string | null {
    if (!text) return null;

    if (type === 'handover') {
      const patterns = [
        /(?:交班|交者|交护理|交护)[^\s]*[：:\s]*([^\s，,。]{2,10})/,
        /(?:交班人)[^\s]*[：:\s]*([^\s，,。]{2,10})/,
      ];
      for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match) return match[1].trim();
      }
    } else {
      const patterns = [
        /(?:接班|接者|接护理|接护)[^\s]*[：:\s]*([^\s，,。]{2,10})/,
        /(?:接班人)[^\s]*[：:\s]*([^\s，,。]{2,10})/,
      ];
      for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match) return match[1].trim();
      }
    }

    return null;
  }

  /**
   * 从文本中提取科室
   */
  private extractDepartmentFromText(text: string): string | null {
    const departments = [
      '内科', '外科', '儿科', '妇产科', '骨科', '神经科', '心内科', '呼吸科',
      '消化科', '肾内科', '内分泌科', '免疫科', '血液科', '肿瘤科', '感染科',
      '急诊科', 'ICU', '重症医学科', '手术室', '麻醉科', '眼科', '耳鼻喉科',
      '口腔科', '皮肤科', '中医科', '康复科', '老年科', '风湿科',
    ];

    for (const dept of departments) {
      const pattern = new RegExp(`(${dept})`, 'i');
      if (pattern.test(text)) {
        return dept;
      }
    }

    return null;
  }
}

/**
 * 工厂函数：创建台账记录构建器
 */
export function createRecordBuilder(): HandoverRecordBuilder {
  return new HandoverRecordBuilder();
}

/**
 * 快捷函数：从 ExtractedData 直接构建 HandoverRecord
 */
export function buildHandoverRecord(
  extracted: ExtractedData,
  rawText?: string,
  audioPath?: string
): HandoverRecord {
  const builder = new HandoverRecordBuilder();
  if (rawText) builder.setRawText(rawText);
  if (audioPath) builder.setAudioPath(audioPath);
  return builder.build(extracted);
}

export default HandoverRecordBuilder;
