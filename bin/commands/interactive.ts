/**
 * interactive 命令处理器
 * 启动交互式 REPL，支持连续处理多个音频文件
 */

import * as readline from 'readline';
import { AudioValidator } from '../../src/audio/validator';
import { WhisperService } from '../../src/audio/whisper';
import { ExtractionEngine } from '../../src/extraction/engine';
import { HandoverRecordBuilder } from '../../src/models/recordBuilder';
import { StorageService } from '../../src/storage';
import { configLoader } from '../../src/config';
import { PatientStatus } from '../../src/types/handover';

interface InteractiveOptions {
  format: 'json' | 'table';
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
 * 打印欢迎信息
 */
function printWelcome(): void {
  console.log(`${colors.cyan}
╔════════════════════════════════════════════════════════════════╗
║     护理交接班台账生成器 - 交互式模式                          ║
╚════════════════════════════════════════════════════════════════╝
${colors.reset}`);
  console.log(`${colors.yellow}命令说明：${colors.reset}`);
  console.log(`  ${colors.green}<音频文件路径>${colors.reset}  - 处理单个音频文件`);
  console.log(`  ${colors.green}list${colors.reset}                - 查看已处理的台账记录`);
  console.log(`  ${colors.green}stats${colors.reset}               - 查看统计信息`);
  console.log(`  ${colors.green}q/quit/exit${colors.reset}          - 退出交互模式`);
  console.log(`  ${colors.green}help${colors.reset}                 - 显示帮助信息`);
  console.log('');
}

/**
 * 打印帮助信息
 */
function printHelp(): void {
  console.log(`${colors.cyan}可用命令：${colors.reset}`);
  console.log(`  <文件路径>    处理音频文件，生成台账记录`);
  console.log(`  list          列出所有已处理的台账记录`);
  console.log(`  stats         显示统计信息（记录数、患者数等）`);
  console.log(`  clear         清屏`);
  console.log(`  q/quit/exit   退出程序`);
  console.log(`  help          显示此帮助信息`);
  console.log('');
  console.log(`${colors.cyan}示例：${colors.reset}`);
  console.log(`  /path/to/recording.mp3`);
  console.log(`  C:\\Users\\admin\\audio\\shift1.wav`);
  console.log('');
}

/**
 * 处理单个音频文件
 */
async function processAudioFile(audioPath: string, rl: readline.Interface): Promise<void> {
  console.log(`${colors.cyan}\n📦 开始处理: ${audioPath}${colors.reset}`);

  try {
    // 验证音频
    const validator = new AudioValidator(audioPath);
    const validation = validator.validate();

    if (!validation.valid) {
      console.log(`${colors.red}❌ 音频文件验证失败: ${validation.errors.join('; ')}${colors.reset}`);
      return;
    }

    console.log(`${colors.green}✅ 音频验证通过${colors.reset}`);

    // Whisper 转写
    console.log(`${colors.cyan}🎤 正在转写音频...${colors.reset}`);
    const whisperService = new WhisperService();

    if (!whisperService.hasApiKey()) {
      console.log(`${colors.red}❌ 错误: 未设置 OPENAI_API_KEY${colors.reset}`);
      console.log(`${colors.yellow}请在 .env 文件中设置 OPENAI_API_KEY 后重试${colors.reset}`);
      return;
    }

    const rawText = await whisperService.transcribe(audioPath);
    console.log(`${colors.green}✅ 转写完成 (${rawText.length} 字符)${colors.reset}`);

    // 提取字段
    console.log(`${colors.cyan}🔍 正在提取字段...${colors.reset}`);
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

    const confidence = calculateConfidence(extracted);
    console.log(`${colors.green}✅ 字段提取完成${colors.reset}`);
    console.log(`   患者ID: ${extracted.patientId || '(未识别)'}`);
    console.log(`   床号: ${extracted.bedNumber || '(未识别)'}`);
    console.log(`   科室: ${extracted.department || '(未识别)'}`);
    console.log(`   状态: ${extracted.status.length > 0 ? extracted.status.join(', ') : '(未识别)'}`);
    console.log(`   待办: ${extracted.todos.length} 项`);
    console.log(`   注意事项: ${extracted.alerts.length} 项`);
    console.log(`   置信度: ${(confidence * 100).toFixed(1)}%`);

    // 提示用户修正未识别字段
    if (!extracted.patientId || !extracted.bedNumber) {
      console.log(`\n${colors.yellow}⚠️  部分字段未识别，是否需要手动补录？${colors.reset}`);
      const confirm = await askQuestion(rl, '(y/N): ');
      if (confirm.toLowerCase() === 'y') {
        if (!extracted.patientId) {
          const patientId = await askQuestion(rl, '患者ID: ');
          extracted.patientId = patientId || 'unknown';
        }
        if (!extracted.bedNumber) {
          const bedNumber = await askQuestion(rl, '床号: ');
          extracted.bedNumber = bedNumber || 'unknown';
        }
      }
    }

    // 构建记录
    console.log(`${colors.cyan}📝 正在构建台账记录...${colors.reset}`);
    const builder = new HandoverRecordBuilder();
    builder.setRawText(rawText);
    builder.setAudioPath(audioPath);
    const record = builder.build(extracted);

    // 保存记录
    console.log(`${colors.cyan}💾 正在保存...${colors.reset}`);
    const storageConfig = configLoader.getConfig();
    const storage = new StorageService(storageConfig.storagePath);
    await storage.save(record);

    console.log(`${colors.green}
╔════════════════════════════════════════════════════════════════╗
║     ✅ 台账生成成功！                                         ║
╚════════════════════════════════════════════════════════════════╝${colors.reset}`);
    console.log(`   记录ID: ${record.id}`);
    console.log(`   日期: ${record.shiftDate}`);
    console.log('');

  } catch (error: any) {
    console.log(`${colors.red}❌ 处理失败: ${error.message}${colors.reset}`);
  }
}

/**
 * 显示台账列表
 */
async function showList(): Promise<void> {
  const listConfig = configLoader.getConfig();
  const storage = new StorageService(listConfig.storagePath);
  const records = await storage.list();

  if (records.length === 0) {
    console.log(`${colors.yellow}⚠️  暂无台账记录${colors.reset}`);
    return;
  }

  console.log(`${colors.cyan}\n📋 台账记录列表 (共 ${records.length} 条)：${colors.reset}\n`);

  for (const record of records.slice(0, 10)) {
    const shiftLabel = record.shiftType === 'morning' ? '早班' : record.shiftType === 'afternoon' ? '中班' : '夜班';
    console.log(`  ${colors.green}[${record.id.substring(0, 8)}]${colors.reset} ${record.shiftDate} ${shiftLabel} | ${record.department || '未知科室'} | ${record.patients?.length || 0} 患者 | ${(record.confidence * 100).toFixed(0)}% 置信度`);
  }

  if (records.length > 10) {
    console.log(`  ... 还有 ${records.length - 10} 条记录`);
  }
  console.log('');
}

/**
 * 显示统计信息
 */
async function showStats(): Promise<void> {
  const statsConfig = configLoader.getConfig();
  const storage = new StorageService(statsConfig.storagePath);
  const records = await storage.list();

  if (records.length === 0) {
    console.log(`${colors.yellow}⚠️  暂无台账记录${colors.reset}`);
    return;
  }

  const totalPatients = records.reduce((sum, r) => sum + (r.patients?.length || 0), 0);
  const totalTodos = records.reduce((sum, r) =>
    sum + r.patients.reduce((pSum, p) => pSum + (p.todos?.length || 0), 0), 0);
  const totalAlerts = records.reduce((sum, r) =>
    sum + r.patients.reduce((pSum, p) => pSum + (p.alerts?.length || 0), 0), 0);

  console.log(`${colors.cyan}
╔════════════════════════════════════════════════════════════════╗
║                    📊 统计信息                                 ║
╠════════════════════════════════════════════════════════════════╣
║  台账记录总数: ${String(records.length).padEnd(40)}║
║  患者总数:     ${String(totalPatients).padEnd(40)}║
║  待办事项总数: ${String(totalTodos).padEnd(40)}║
║  注意事项总数: ${String(totalAlerts).padEnd(40)}║
╚════════════════════════════════════════════════════════════════╝${colors.reset}\n`);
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
 * 询问用户问题
 */
function askQuestion(rl: readline.Interface, prompt: string): Promise<string> {
  return new Promise((resolve) => {
    rl.question(prompt, (answer) => {
      resolve(answer);
    });
  });
}

/**
 * 处理 interactive 命令
 */
export async function handleInteractive(_options: InteractiveOptions): Promise<void> {
  // 确保配置已加载
  configLoader.load();

  printWelcome();

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: `${colors.cyan}shift-handover> ${colors.reset}`,
  });

  rl.prompt();

  rl.on('line', async (line) => {
    const input = line.trim();

    if (!input) {
      rl.prompt();
      return;
    }

    // 退出命令
    if (['q', 'quit', 'exit'].includes(input.toLowerCase())) {
      console.log(`${colors.green}\n👋 再见！${colors.reset}\n`);
      rl.close();
      return;
    }

    // 帮助命令
    if (input.toLowerCase() === 'help') {
      printHelp();
      rl.prompt();
      return;
    }

    // 清屏命令
    if (input.toLowerCase() === 'clear') {
      console.clear();
      printWelcome();
      rl.prompt();
      return;
    }

    // 列表命令
    if (input.toLowerCase() === 'list') {
      await showList();
      rl.prompt();
      return;
    }

    // 统计命令
    if (input.toLowerCase() === 'stats') {
      await showStats();
      rl.prompt();
      return;
    }

    // 处理音频文件
    await processAudioFile(input, rl);
    rl.prompt();
  });

  rl.on('close', () => {
    process.exit(0);
  });
}

export default handleInteractive;