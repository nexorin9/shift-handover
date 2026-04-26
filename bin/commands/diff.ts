/**
 * diff 命令处理器
 * 对比两个台账版本，输出新增患者、已出院患者、状态变化患者
 */

import path from 'path';
import fs from 'fs';
import { StorageService } from '../../src/storage';
import { HandoverRecord, PatientInfo, PatientStatus, DiffResult, TodoItem } from '../../src/types';
import { logger } from '../../src/utils/logger';
import { configLoader } from '../../src/config';

interface DiffOptions {
  before: string;
  after: string;
  department?: string;
  format: 'json' | 'table';
  output?: string;
}

/**
 * 颜色输出辅助
 */
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
};

/**
 * 状态颜色映射
 */
const statusColors: Record<string, string> = {
  stable: colors.green,
  fever: colors.red,
  observation: colors.yellow,
  critical: colors.red,
  post_operation: colors.cyan,
  consultation: colors.yellow,
  isolation: colors.red,
  unknown: colors.dim,
};

/**
 * 状态中文映射
 */
const statusLabels: Record<string, string> = {
  stable: '稳定',
  fever: '发热',
  observation: '观察',
  critical: '危重',
  post_operation: '术后',
  consultation: '会诊',
  isolation: '隔离',
  unknown: '未知',
};

/**
 * 比较两个患者列表，返回差异结果
 */
function diffRecords(beforeRecords: HandoverRecord[], afterRecords: HandoverRecord[]): DiffResult {
  const result: DiffResult = {
    addedPatients: [],
    removedPatients: [],
    changedStatus: [],
    addedTodos: [],
    comparedAt: new Date().toISOString(),
  };

  // 按患者ID建立映射
  const beforePatientsMap = new Map<string, PatientInfo>();
  const afterPatientsMap = new Map<string, PatientInfo>();

  for (const record of beforeRecords) {
    for (const patient of record.patients) {
      const key = `${patient.patientId}_${patient.bedNumber}`;
      beforePatientsMap.set(key, patient);
    }
  }

  for (const record of afterRecords) {
    for (const patient of record.patients) {
      const key = `${patient.patientId}_${patient.bedNumber}`;
      afterPatientsMap.set(key, patient);
    }
  }

  // 查找新增患者（在 after 中有，在 before 中没有）
  for (const [key, patient] of afterPatientsMap) {
    if (!beforePatientsMap.has(key)) {
      result.addedPatients.push(patient);
    }
  }

  // 查找出院患者（在 before 中有，在 after 中没有）
  for (const [key, patient] of beforePatientsMap) {
    if (!afterPatientsMap.has(key)) {
      result.removedPatients.push(patient);
    }
  }

  // 查找状态变化患者（在两边都有，但状态不同）
  for (const [key, beforePatient] of beforePatientsMap) {
    const afterPatient = afterPatientsMap.get(key);
    if (afterPatient) {
      const beforeStatuses = new Set(beforePatient.status);
      const afterStatuses = new Set(afterPatient.status);

      // 检查状态是否有变化
      let hasChange = false;
      if (beforeStatuses.size !== afterStatuses.size) {
        hasChange = true;
      } else {
        for (const status of beforeStatuses) {
          if (!afterStatuses.has(status)) {
            hasChange = true;
            break;
          }
        }
      }

      if (hasChange) {
        result.changedStatus.push({
          patient: afterPatient,
          before: beforePatient.status,
          after: afterPatient.status,
        });
      }
    }
  }

  // 查找新增待办（在 after 中有新增的待办事项）
  const beforeTodosSet = new Set<string>();
  for (const [key, patient] of beforePatientsMap) {
    for (const todo of patient.todos) {
      beforeTodosSet.add(`${key}_${todo.description}_${todo.priority}`);
    }
  }

  for (const [key, patient] of afterPatientsMap) {
    for (const todo of patient.todos) {
      const todoKey = `${key}_${todo.description}_${todo.priority}`;
      if (!beforeTodosSet.has(todoKey)) {
        result.addedTodos.push({
          patientId: patient.patientId,
          bedNumber: patient.bedNumber,
          todo,
        });
      }
    }
  }

  return result;
}

/**
 * 格式化状态列表
 */
function formatStatuses(statuses: PatientStatus[]): string {
  return statuses
    .map((s) => `${statusColors[s] || ''}${statusLabels[s] || s}${colors.reset}`)
    .join(', ');
}

/**
 * 以表格形式输出差异结果
 */
function outputTableDiff(result: DiffResult): void {
  console.log(`\n${colors.bold}📊 台账对比结果${colors.reset}`);
  console.log(`${colors.dim}对比时间: ${result.comparedAt}${colors.reset}\n`);

  // 新增患者
  if (result.addedPatients.length > 0) {
    console.log(`${colors.green}✅ 新增患者 (${result.addedPatients.length}人)${colors.reset}`);
    for (const patient of result.addedPatients) {
      console.log(
        `   床号: ${patient.bedNumber} | ID: ${patient.patientId} | 状态: ${formatStatuses(patient.status)}`
      );
    }
    console.log('');
  } else {
    console.log(`${colors.dim}✅ 新增患者: 无${colors.reset}\n`);
  }

  // 出院患者
  if (result.removedPatients.length > 0) {
    console.log(`${colors.red}❌ 出院患者 (${result.removedPatients.length}人)${colors.reset}`);
    for (const patient of result.removedPatients) {
      console.log(
        `   床号: ${patient.bedNumber} | ID: ${patient.patientId} | 最后状态: ${formatStatuses(patient.status)}`
      );
    }
    console.log('');
  } else {
    console.log(`${colors.dim}❌ 出院患者: 无${colors.reset}\n`);
  }

  // 状态变化
  if (result.changedStatus.length > 0) {
    console.log(`${colors.yellow}🔄 状态变化 (${result.changedStatus.length}人)${colors.reset}`);
    for (const change of result.changedStatus) {
      const { patient, before, after } = change;
      console.log(
        `   床号: ${patient.bedNumber} | ID: ${patient.patientId}`
      );
      console.log(
        `   ${colors.dim}之前: ${formatStatuses(before)}${colors.reset} → ${colors.green}${formatStatuses(after)}${colors.reset}`
      );
    }
    console.log('');
  } else {
    console.log(`${colors.dim}🔄 状态变化: 无${colors.reset}\n`);
  }

  // 新增待办
  if (result.addedTodos.length > 0) {
    console.log(`${colors.cyan}📝 新增待办 (${result.addedTodos.length}项)${colors.reset}`);
    for (const item of result.addedTodos) {
      const priorityLabel =
        item.todo.priority === 'urgent' ? `${colors.red}紧急` :
        item.todo.priority === 'high' ? `${colors.yellow}高` :
        item.todo.priority === 'normal' ? '普通' : '低';
      console.log(
        `   床号: ${item.bedNumber} | 患者: ${item.patientId} | ${priorityLabel}${colors.reset} | ${item.todo.description}`
      );
    }
    console.log('');
  } else {
    console.log(`${colors.dim}📝 新增待办: 无${colors.reset}\n`);
  }

  // 汇总
  console.log(`${colors.bold}--- 汇总 ---${colors.reset}`);
  console.log(`新增患者: ${result.addedPatients.length}人`);
  console.log(`出院患者: ${result.removedPatients.length}人`);
  console.log(`状态变化: ${result.changedStatus.length}人`);
  console.log(`新增待办: ${result.addedTodos.length}项`);
}

/**
 * 处理 diff 命令
 */
export async function handleDiff(options: DiffOptions): Promise<void> {
  const config = configLoader.getConfig();
  const storage = new StorageService(config.storagePath);

  console.log(`${colors.cyan}🔍 开始台账对比...${colors.reset}\n`);
  logger.info('开始台账对比', { before: options.before, after: options.after, department: options.department });

  if (!options.before || !options.after) {
    console.error(`${colors.red}❌ 错误: 必须指定 --before 和 --after 日期${colors.reset}`);
    console.log(`${colors.yellow}用法: shift-handover diff --before 2024-01-01 --after 2024-01-02${colors.reset}`);
    process.exit(1);
  }

  // 查询 before 日期的记录
  const beforeQuery: any = { date: options.before };
  if (options.department) {
    beforeQuery.department = options.department;
  }
  const beforeRecords = await storage.query(beforeQuery);

  // 查询 after 日期的记录
  const afterQuery: any = { date: options.after };
  if (options.department) {
    afterQuery.department = options.department;
  }
  const afterRecords = await storage.query(afterQuery);

  if (beforeRecords.length === 0) {
    console.error(`${colors.red}❌ 错误: 未找到 ${options.before} 的台账记录${colors.reset}`);
    logger.warn('before 日期未找到记录', { date: options.before });
    process.exit(1);
  }

  if (afterRecords.length === 0) {
    console.error(`${colors.red}❌ 错误: 未找到 ${options.after} 的台账记录${colors.reset}`);
    logger.warn('after 日期未找到记录', { date: options.after });
    process.exit(1);
  }

  console.log(`${colors.green}✅ 找到对比数据${colors.reset}`);
  console.log(`   之前: ${options.before} (${beforeRecords.length}条记录, ${beforeRecords.reduce((sum, r) => sum + r.patients.length, 0)}名患者)`);
  console.log(`   之后: ${options.after} (${afterRecords.length}条记录, ${afterRecords.reduce((sum, r) => sum + r.patients.length, 0)}名患者)\n`);

  // 计算差异
  const diffResult = diffRecords(beforeRecords, afterRecords);
  logger.info('台账对比完成', {
    addedPatients: diffResult.addedPatients.length,
    removedPatients: diffResult.removedPatients.length,
    changedStatus: diffResult.changedStatus.length,
    addedTodos: diffResult.addedTodos.length,
  });

  // 输出结果
  if (options.format === 'json' || options.output?.endsWith('.json')) {
    const outputPath = options.output || `data/diff_${options.before}_${options.after}.json`;
    const jsonContent = JSON.stringify(diffResult, null, 2);
    fs.writeFileSync(outputPath, jsonContent, 'utf-8');
    console.log(`${colors.green}📄 差异报告已导出到: ${outputPath}${colors.reset}`);
  } else {
    outputTableDiff(diffResult);
    if (options.output?.endsWith('.html')) {
      // HTML 导出暂时不支持，返回友好提示
      console.log(`${colors.yellow}⚠️  HTML 格式暂不支持 diff 输出${colors.reset}`);
    }
  }

  console.log('');
}

export default handleDiff;
