/**
 * transcribe 命令处理器
 * 串联 AudioValidator → WhisperService → ExtractionEngine → HandoverRecordBuilder → StorageService
 * 支持单个文件和批量目录处理
 */

import path from 'path';
import fs from 'fs';
import { AudioValidator } from '../../src/audio/validator';
import { WhisperService, IWhisperProvider } from '../../src/audio/whisper';
import { LocalWhisperProvider } from '../../src/audio/localWhisper';
import { ExtractionEngine } from '../../src/extraction/engine';
import { HandoverRecordBuilder } from '../../src/models/recordBuilder';
import { StorageService } from '../../src/storage';
import { configLoader } from '../../src/config';
import { PatientStatus, HandoverRecord } from '../../src/types/handover';
import { logger } from '../../src/utils/logger';

/**
 * 颜色输出辅助
 */
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m',
};

/**
 * ASCII 进度条
 */
function drawProgressBar(current: number, total: number, width: number = 40): string {
  const progress = Math.min(current / total, 1);
  const filled = Math.round(progress * width);
  const empty = width - filled;
  const bar = '█'.repeat(filled) + '░'.repeat(empty);
  const percent = (progress * 100).toFixed(1);
  return `[${bar}] ${percent}% (${current}/${total})`;
}

interface TranscribeOptions {
  format: 'json' | 'table';
  output?: string;
}

interface ExtractedData {
  patientId: string | null;
  bedNumber: string | null;
  department: string | null;
  status: PatientStatus[];
  todos: any[];
  alerts: any[];
  diagnosis: string | null;
  rawTextSnippet?: string;
}

/**
 * 人类可读的错误消息映射
 */
function friendlyErrorMessage(error: any): string {
  const message = error?.message || String(error);
  const code = error?.code || '';

  if (code === 'API_KEY_MISSING' || message.includes('OPENAI_API_KEY')) {
    return '未设置 OpenAI API 密钥。请在 .env 文件中设置 OPENAI_API_KEY，或使用本地 whisper.cpp 模式。';
  }
  if (code === 'FILE_NOT_FOUND' || message.includes('ENOENT') || message.includes('not exist')) {
    return `文件不存在: ${message}`;
  }
  if (message.includes('不支持的音频格式')) {
    return `${message}。支持的格式：mp3, wav, m4a, ogg, webm, mp4, mpeg`;
  }
  if (code === 'FILE_TOO_LARGE' || message.includes('过大')) {
    return '音频文件超过 25MB 限制，请尝试压缩或分段处理。';
  }
  if (code === 'NETWORK_ERROR' || message.includes('ECONNREFUSED') || message.includes('ENOTFOUND')) {
    return '网络连接失败，请检查网络状况后重试。';
  }
  if (code === 'TIMEOUT' || message.includes('ETIMEDOUT') || message.includes('timeout')) {
    return '请求超时，请检查网络或尝试更小的音频文件。';
  }
  if (code === 'RATE_LIMIT' || message.includes('rate limit')) {
    return '请求过于频繁，请稍后重试。';
  }
  if (message.includes('error') || message.includes('Error')) {
    return `操作失败：${message.replace(/^error:\s*/i, '').split('\n')[0]}`;
  }
  return message;
}

/**
 * 打印表格格式的台账记录
 */
function printTable(record: any): void {
  console.log(`\n${colors.bold}═══════════════════════════════════════════════════════════════${colors.reset}`);
  console.log(`${colors.bold}📋 台账记录${colors.reset}`);
  console.log(`${colors.bold}═══════════════════════════════════════════════════════════════${colors.reset}`);

  console.log(`${colors.cyan}基本信息：${colors.reset}`);
  console.log(`  ID: ${record.id}`);
  console.log(`  日期: ${record.shiftDate} ${record.shiftType === 'morning' ? '早班' : record.shiftType === 'afternoon' ? '中班' : '夜班'}`);
  if (record.department) console.log(`  科室: ${record.department}`);
  if (record.handoverNurse) console.log(`  交班护士: ${record.handoverNurse}`);
  if (record.receiverNurse) console.log(`  接班护士: ${record.receiverNurse}`);
  console.log(`  置信度: ${(record.confidence * 100).toFixed(1)}%`);
  console.log(`  状态: ${record.status === 'draft' ? '草稿' : record.status === 'confirmed' ? '已确认' : '已归档'}`);

  if (record.audioPath) {
    console.log(`  音频: ${record.audioPath}`);
  }

  console.log(`\n${colors.cyan}患者信息：${colors.reset}`);

  for (const patient of record.patients) {
    console.log(`  ─────────────────────────────────`);
    console.log(`  患者ID: ${patient.patientId}`);
    console.log(`  床号: ${patient.bedNumber}`);
    if (patient.department) console.log(`  科室: ${patient.department}`);
    if (patient.diagnosis) console.log(`  诊断: ${patient.diagnosis}`);

    const statusLabels: Record<string, string> = {
      stable: '稳定',
      fever: '发热',
      observation: '观察中',
      critical: '危重',
      post_operation: '手术后',
      consultation: '会诊中',
      isolation: '隔离',
      unknown: '未知',
    };
    const statusStr = patient.status.map((s: string) => statusLabels[s] || s).join(', ');
    console.log(`  状态: ${statusStr}`);

    if (patient.todos && patient.todos.length > 0) {
      console.log(`  ${colors.yellow}待办事项：${colors.reset}`);
      for (const todo of patient.todos) {
        const priorityLabel: Record<string, string> = {
          urgent: '🔴 紧急',
          high: '🟠 高',
          normal: '🟡 普通',
          low: '🔵 低',
        };
        console.log(`    ${priorityLabel[todo.priority] || ''} ${todo.description}`);
      }
    }

    if (patient.alerts && patient.alerts.length > 0) {
      console.log(`  ${colors.red}注意事项：${colors.reset}`);
      for (const alert of patient.alerts) {
        const levelLabel: Record<string, string> = {
          high: '🔴 高危',
          medium: '🟡 中危',
          low: '🔵 低危',
        };
        console.log(`    ${levelLabel[alert.level] || ''} ${alert.description}`);
      }
    }
  }

  console.log(`${colors.bold}═══════════════════════════════════════════════════════════════${colors.reset}\n`);
}

/**
 * 处理单个音频文件的转写
 */
async function handleSingleTranscribe(audioFile: string, options: TranscribeOptions): Promise<void> {
  console.log(`${colors.cyan}🔄 开始处理音频文件: ${audioFile}${colors.reset}\n`);
  logger.info('开始处理音频文件', { audioFile, format: options.format });

  // 步骤1: 验证音频文件
  console.log(`${colors.cyan}📦 步骤 1/5: 验证音频文件...${colors.reset}`);
  logger.info('开始验证音频文件');
  const validator = new AudioValidator(audioFile);
  const validation = validator.validate();

  if (!validation.valid) {
    logger.error('音频文件验证失败', { errors: validation.errors });
    throw new Error(validation.errors.join('; '));
  }

  if (validation.warnings.length > 0) {
    console.warn(`${colors.yellow}⚠️  警告: ${validation.warnings.join('; ')}${colors.reset}`);
  }
  console.log(`${colors.green}✅ 音频文件验证通过${colors.reset}`);
  console.log(`   文件大小: ${validator.getSizeReadable()}`);
  console.log(`   文件格式: ${validation.fileInfo.format?.toUpperCase()}\n`);
  logger.info('音频文件验证通过', { format: validation.fileInfo.format, size: validator.getSizeReadable() });

  // 步骤2: Whisper 转写
  console.log(`${colors.cyan}🎤 步骤 2/5: 转写音频...${colors.reset}`);
  logger.info('开始 Whisper 转写');
  const config = configLoader.getConfig();

  // 根据配置自动选择使用 OpenAI API 或本地 whisper.cpp
  let whisperProvider: IWhisperProvider;
  let rawText: string;

  if (config.useLocalWhisper) {
    console.warn(`${colors.yellow}⚠️  未检测到 OPENAI_API_KEY，已切换到本地 whisper.cpp 模式${colors.reset}`);
    console.warn(`${colors.yellow}⚠️  请确保已安装 ffmpeg 和 whisper.cpp${colors.reset}`);
    whisperProvider = new LocalWhisperProvider();

    // 检查本地 whisper.cpp 是否可用
    const available = await whisperProvider.isAvailable();
    if (!available) {
      console.error(`${colors.red}❌ 本地 whisper.cpp 不可用，请安装 whisper-cli 和 ffmpeg，或设置 OPENAI_API_KEY${colors.reset}`);
      throw new Error('本地 whisper.cpp 不可用');
    }
  } else {
    whisperProvider = new WhisperService();
  }

  try {
    rawText = await whisperProvider.transcribe(audioFile);
    console.log(`${colors.green}✅ 转写完成${colors.reset}`);
    console.log(`   转写长度: ${rawText.length} 字符\n`);
    logger.info('Whisper 转写完成', { textLength: rawText.length, useLocal: config.useLocalWhisper });
  } catch (error: any) {
    logger.error('Whisper 转写失败', { error: error.message, useLocal: config.useLocalWhisper });
    if (config.useLocalWhisper) {
      console.error(`${colors.red}❌ 本地转写失败: ${error.message}${colors.reset}`);
      throw error;
    }
    throw error;
  }

  // 步骤3: 提取字段
  console.log(`${colors.cyan}🔍 步骤 3/5: 提取字段...${colors.reset}`);
  logger.info('开始提取字段');
  const engine = new ExtractionEngine(rawText);
  const extracted: ExtractedData = {
    patientId: engine.extractPatientId(),
    bedNumber: engine.extractBedNumber(),
    department: engine.extractDepartment(),
    status: engine.extractStatus(),
    todos: engine.extractTodos(),
    alerts: engine.extractAlerts(),
    diagnosis: engine.extractDiagnosis(),
  };
  console.log(`${colors.green}✅ 字段提取完成${colors.reset}`);
  logger.info('字段提取完成', {
    patientId: extracted.patientId,
    bedNumber: extracted.bedNumber,
    department: extracted.department,
    statusCount: extracted.status.length,
    todoCount: extracted.todos.length,
    alertCount: extracted.alerts.length
  });

  // 打印提取结果摘要
  const confidence = calculateConfidence(extracted);
  console.log(`   患者ID: ${extracted.patientId || '(未识别)'}`);
  console.log(`   床号: ${extracted.bedNumber || '(未识别)'}`);
  console.log(`   科室: ${extracted.department || '(未识别)'}`);
  console.log(`   状态: ${extracted.status.length > 0 ? extracted.status.join(', ') : '(未识别)'}`);
  console.log(`   待办: ${extracted.todos.length} 项`);
  console.log(`   注意事项: ${extracted.alerts.length} 项`);
  console.log(`   预估置信度: ${(confidence * 100).toFixed(1)}%\n`);

  // 步骤4: 构建台账记录
  console.log(`${colors.cyan}📝 步骤 4/5: 构建台账记录...${colors.reset}`);
  logger.info('开始构建台账记录');
  const builder = new HandoverRecordBuilder();
  builder.setRawText(rawText);
  builder.setAudioPath(audioFile);
  const record = builder.build(extracted);
  console.log(`${colors.green}✅ 台账记录构建完成${colors.reset}`);
  console.log(`   记录ID: ${record.id}\n`);
  logger.info('台账记录构建完成', { recordId: record.id, confidence: record.confidence });

  // 步骤5: 保存记录
  console.log(`${colors.cyan}💾 步骤 5/5: 保存台账记录...${colors.reset}`);
  logger.info('开始保存台账记录');
  const storage = new StorageService(config.storagePath);
  await storage.save(record);
  console.log(`${colors.green}✅ 台账记录已保存${colors.reset}\n`);
  logger.info('台账记录已保存', { recordId: record.id });

  // 输出结果
  if (options.format === 'json' || options.output?.endsWith('.json')) {
    const outputPath = options.output || `data/${record.id}.json`;
    const fs = require('fs');
    fs.writeFileSync(outputPath, JSON.stringify(record, null, 2));
    console.log(`${colors.green}📄 JSON 已保存到: ${outputPath}${colors.reset}\n`);
    logger.info('JSON 导出完成', { outputPath });
  } else {
    printTable(record);
    console.log(`${colors.green}💾 台账已保存到: data/records.jsonl${colors.reset}\n`);
    logger.info('台账处理完成');
  }
}

/**
 * 计算置信度
 */
function calculateConfidence(extracted: ExtractedData): number {
  let score = 0;
  let maxScore = 0;

  maxScore += 25;
  if (extracted.patientId) score += 25;

  maxScore += 20;
  if (extracted.bedNumber) score += 20;

  maxScore += 10;
  if (extracted.department) score += 10;

  maxScore += 20;
  if (extracted.status && extracted.status.length > 0 && !extracted.status.includes(PatientStatus.UNKNOWN)) {
    score += 20;
  } else if (extracted.status && extracted.status.length > 0) {
    score += 10;
  }

  maxScore += 10;
  if (extracted.todos && extracted.todos.length > 0) score += 10;

  maxScore += 10;
  if (extracted.alerts && extracted.alerts.length > 0) score += 10;

  maxScore += 5;
  if (extracted.diagnosis) score += 5;

  return maxScore > 0 ? score / maxScore : 0;
}

/**
 * 支持的音频文件扩展名
 */
const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.ogg', '.webm', '.mp4', '.mpeg', '.flac', '.aac'];

/**
 * 扫描目录中的音频文件（按文件名排序）
 */
function scanAudioFiles(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) {
    throw new Error(`目录不存在: ${dirPath}`);
  }

  const stat = fs.statSync(dirPath);
  if (stat.isFile()) {
    // 如果传入的是文件，直接返回
    return [dirPath];
  }

  if (!stat.isDirectory()) {
    throw new Error(`路径既不是文件也不是目录: ${dirPath}`);
  }

  const files = fs.readdirSync(dirPath)
    .filter(file => {
      const ext = path.extname(file).toLowerCase();
      return AUDIO_EXTENSIONS.includes(ext);
    })
    .map(file => path.join(dirPath, file))
    .sort();

  if (files.length === 0) {
    throw new Error(`目录中没有找到音频文件: ${dirPath}`);
  }

  return files;
}

/**
 * 批量处理音频文件
 */
async function batchProcess(
  audioFiles: string[],
  options: TranscribeOptions
): Promise<HandoverRecord[]> {
  const total = audioFiles.length;
  const records: HandoverRecord[] = [];
  const errors: Array<{ file: string; error: string }> = [];
  const config = configLoader.getConfig();

  // 根据配置选择 Whisper provider
  let whisperProvider: IWhisperProvider;
  if (config.useLocalWhisper) {
    whisperProvider = new LocalWhisperProvider();
    const available = await whisperProvider.isAvailable();
    if (!available) {
      console.error(`${colors.red}❌ 本地 whisper.cpp 不可用，请安装 whisper-cli 和 ffmpeg，或设置 OPENAI_API_KEY${colors.reset}`);
      throw new Error('本地 whisper.cpp 不可用');
    }
  } else {
    whisperProvider = new WhisperService();
  }

  console.log(`${colors.cyan}🔄 开始批量处理 ${total} 个音频文件${colors.reset}\n`);

  for (let i = 0; i < total; i++) {
    const audioFile = audioFiles[i];

    // 绘制进度条
    process.stdout.write(`\r${colors.cyan}处理中:${colors.reset} ${drawProgressBar(i, total)} ${path.basename(audioFile)}`);
    process.stdout.write('\x1b[K\n'); // 清除行尾

    try {
      // 步骤1: 验证音频文件
      const validator = new AudioValidator(audioFile);
      const validation = validator.validate();

      if (!validation.valid) {
        errors.push({ file: audioFile, error: validation.errors.join('; ') });
        continue;
      }

      // 步骤2: Whisper 转写
      const rawText = await whisperProvider.transcribe(audioFile);

      // 步骤3: 提取字段
      const engine = new ExtractionEngine(rawText);
      const extracted: ExtractedData = {
        patientId: engine.extractPatientId(),
        bedNumber: engine.extractBedNumber(),
        department: engine.extractDepartment(),
        status: engine.extractStatus(),
        todos: engine.extractTodos(),
        alerts: engine.extractAlerts(),
        diagnosis: engine.extractDiagnosis(),
      };

      // 步骤4: 构建台账记录
      const builder = new HandoverRecordBuilder();
      builder.setRawText(rawText);
      builder.setAudioPath(audioFile);
      const record = builder.build(extracted);

      records.push(record);
    } catch (error: any) {
      errors.push({ file: audioFile, error: friendlyErrorMessage(error) });
      logger.error('批量处理单个文件失败', { file: audioFile, error: error.message });
    }
  }

  // 绘制最终进度条
  process.stdout.write(`\r${colors.cyan}处理中:${colors.reset} ${drawProgressBar(total, total)}`);
  process.stdout.write('\x1b[K\n');

  // 输出批量处理摘要
  console.log(`\n${colors.bold}═══════════════════════════════════════════════════════════════${colors.reset}`);
  console.log(`${colors.bold}📊 批量处理完成${colors.reset}`);
  console.log(`${colors.bold}═══════════════════════════════════════════════════════════════${colors.reset}`);
  console.log(`  成功: ${colors.green}${records.length}${colors.reset}`);
  console.log(`  失败: ${errors.length > 0 ? colors.red : colors.reset}${errors.length}${colors.reset}`);
  console.log(`  总计: ${total}`);

  if (errors.length > 0) {
    console.log(`\n${colors.red}失败文件：${colors.reset}`);
    for (const err of errors) {
      console.log(`  ${colors.red}✗${colors.reset} ${path.basename(err.file)}: ${err.error}`);
    }
  }

  console.log(`${colors.bold}═══════════════════════════════════════════════════════════════${colors.reset}\n`);

  return records;
}

/**
 * 处理 transcribe 命令（支持单文件和目录批量处理）
 */
export async function handleTranscribe(audioFileOrDir: string, options: TranscribeOptions): Promise<void> {
  const audioFiles = scanAudioFiles(audioFileOrDir);

  // 如果只有一个文件，直接调用原来的逻辑
  if (audioFiles.length === 1) {
    await handleSingleTranscribe(audioFiles[0], options);
    return;
  }

  // 批量处理
  const records = await batchProcess(audioFiles, options);

  if (records.length === 0) {
    console.log(`${colors.yellow}⚠️  没有成功处理的音频文件${colors.reset}\n`);
    return;
  }

  // 保存批量处理结果
  const storage = new StorageService(configLoader.getConfig().storagePath);
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const batchOutputPath = path.join('data', `batch_${timestamp}.jsonl`);

  // 确保目录存在
  const outputDir = path.dirname(batchOutputPath);
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // 写入 JSONL 文件
  const jsonlContent = records.map(r => JSON.stringify(r)).join('\n') + '\n';
  fs.writeFileSync(batchOutputPath, jsonlContent, 'utf-8');

  console.log(`${colors.green}💾 批量台账已保存到: ${batchOutputPath}${colors.reset}`);
  console.log(`   共 ${records.length} 条记录\n`);
  logger.info('批量台账处理完成', { outputPath: batchOutputPath, recordCount: records.length });
}

export default handleTranscribe;