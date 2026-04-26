/**
 * export 命令处理器
 * 查询存储中的台账并导出为 JSON 或 HTML
 */

import path from 'path';
import fs from 'fs';
import { StorageService } from '../../src/storage';
import { DashboardRenderer } from '../../src/dashboard/renderer';
import { logger } from '../../src/utils/logger';
import { configLoader } from '../../src/config';

interface ExportOptions {
  date?: string;
  department?: string;
  format: 'json' | 'html';
  output?: string;
}

/**
 * 颜色输出辅助
 */
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m',
};

/**
 * 处理 export 命令
 */
export async function handleExport(options: ExportOptions): Promise<void> {
  const config = configLoader.getConfig();
  const storage = new StorageService(config.storagePath);

  console.log(`${colors.cyan}📤 开始导出台账记录...${colors.reset}\n`);
  logger.info('开始导出台账记录', { date: options.date, department: options.department, format: options.format });

  // 查询记录
  const queryOptions: any = {};
  if (options.date) {
    queryOptions.date = options.date;
    console.log(`${colors.cyan}📅 日期过滤: ${options.date}${colors.reset}`);
  }
  if (options.department) {
    queryOptions.department = options.department;
    console.log(`${colors.cyan}🏥 科室过滤: ${options.department}${colors.reset}`);
  }

  const records = await storage.query(queryOptions);

  if (records.length === 0) {
    console.log(`${colors.yellow}⚠️  未找到符合条件的台账记录${colors.reset}`);
    console.log(`${colors.yellow}💡 提示: 请先使用 transcribe 命令生成台账记录${colors.reset}`);
    logger.warn('未找到符合条件的台账记录', { date: options.date, department: options.department });
    return;
  }

  console.log(`${colors.green}✅ 找到 ${records.length} 条台账记录${colors.reset}\n`);
  logger.info('找到符合条件的台账记录', { count: records.length });

  // 导出格式
  if (options.format === 'json' || options.output?.endsWith('.json')) {
    const outputPath = options.output || `data/export_${Date.now()}.json`;
    const jsonContent = JSON.stringify(records, null, 2);
    fs.writeFileSync(outputPath, jsonContent, 'utf-8');
    console.log(`${colors.green}📄 JSON 已导出到: ${outputPath}${colors.reset}`);
    console.log(`   记录数量: ${records.length}`);
    console.log(`   文件大小: ${(jsonContent.length / 1024).toFixed(2)} KB`);
    logger.info('JSON 导出完成', { outputPath, recordCount: records.length, fileSize: `${(jsonContent.length / 1024).toFixed(2)} KB` });
  } else if (options.format === 'html' || options.output?.endsWith('.html')) {
    const outputPath = options.output || `data/export_${Date.now()}.html`;
    const renderer = new DashboardRenderer();
    const htmlContent = renderer.render(records);
    fs.writeFileSync(outputPath, htmlContent, 'utf-8');
    console.log(`${colors.green}📄 HTML 大屏已导出到: ${outputPath}${colors.reset}`);
    console.log(`   记录数量: ${records.length}`);
    console.log(`   文件大小: ${(htmlContent.length / 1024).toFixed(2)} KB`);
    logger.info('HTML 导出完成', { outputPath, recordCount: records.length, fileSize: `${(htmlContent.length / 1024).toFixed(2)} KB` });
  }

  console.log('');
}

export default handleExport;