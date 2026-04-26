#!/usr/bin/env node

/**
 * 护理交接班台账生成器 - CLI 主入口
 * 使用 commander.js 实现命令行界面
 */

import { Command } from 'commander';
import path from 'path';
import fs from 'fs';
import { configLoader } from '../src/config';

// 获取版本号 - 使用 fs 读取以避免路径问题
function getVersion(): string {
  try {
    const packageJsonPath = path.resolve(__dirname, '../../package.json');
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
    return packageJson.version;
  } catch {
    return '1.0.0';
  }
}

const VERSION = getVersion();

/**
 * CLI 选项接口
 */
interface GlobalOptions {
  format: 'json' | 'table';
  output?: string;
  config?: string;
}

/**
 * 创建全局命令选项
 */
function createGlobalOptions(command: Command): Command {
  return command
    .option('-f, --format <type>', '输出格式 (json/table)', 'table')
    .option('-o, --output <path>', '输出文件路径')
    .option('-c, --config <path>', '配置文件路径')
    .hook('preAction', (thisCommand) => {
      // 加载配置
      const opts = thisCommand.opts();
      if (opts.config) {
        configLoader.load(opts.config);
      } else {
        configLoader.load();
      }
    });
}

/**
 * 人类可读的错误消息映射
 */
function friendlyErrorMessage(error: any): string {
  const message = error?.message || String(error);
  const code = error?.code || '';

  // API 密钥相关
  if (code === 'API_KEY_MISSING' || message.includes('OPENAI_API_KEY')) {
    return '未设置 OpenAI API 密钥。请在 .env 文件中设置 OPENAI_API_KEY，或使用本地 whisper.cpp 模式。';
  }

  // 文件不存在
  if (code === 'FILE_NOT_FOUND' || message.includes('ENOENT') || message.includes('not exist')) {
    return `文件不存在，请检查路径是否正确。`;
  }

  // 文件格式不支持
  if (message.includes('不支持的音频格式')) {
    return `${message}。支持的格式：mp3, wav, m4a, ogg, webm, mp4, mpeg`;
  }

  // 文件过大
  if (code === 'FILE_TOO_LARGE' || message.includes('过大')) {
    return '音频文件超过 25MB 限制，请尝试压缩或分段处理。';
  }

  // 网络错误
  if (code === 'NETWORK_ERROR' || message.includes('ECONNREFUSED') || message.includes('ENOTFOUND')) {
    return '网络连接失败，请检查网络状况后重试。';
  }

  // 超时
  if (code === 'TIMEOUT' || message.includes('ETIMEDOUT') || message.includes('timeout')) {
    return '请求超时，请检查网络或尝试更小的音频文件。';
  }

  // Rate limit
  if (code === 'RATE_LIMIT' || message.includes('rate limit')) {
    return '请求过于频繁，请稍后重试。';
  }

  // 默认返回友好消息
  if (message.includes('error') || message.includes('Error')) {
    return `操作失败：${message.replace(/^error:\s*/i, '').split('\n')[0]}`;
  }

  return message;
}

/**
 * 主函数
 */
async function main() {
  const program = new Command();

  // 配置程序信息
  program
    .name('shift-handover')
    .description('护理交接班台账生成器 - 输入护士交接班语音，输出结构化台账 JSON + 值班大屏 HTML')
    .version(VERSION, '-v, --version', '显示版本号')
    .helpOption('-h, --help', '显示帮助信息');

  // 全局选项
  createGlobalOptions(program);

  // transcribe 命令
  const transcribeCmd = new Command('transcribe')
    .description('转写音频文件或目录（批量处理）并生成台账')
    .argument('<audioFileOrDir>', '音频文件路径或目录路径 (mp3/wav/m4a/ogg)')
    .option('-f, --format <type>', '输出格式 (json/table)', 'table')
    .option('-o, --output <path>', '输出文件路径')
    .action(async (audioFileOrDir: string, options: any) => {
      try {
        // 动态导入转录命令处理器
        const { handleTranscribe } = await import('./commands/transcribe.js');
        await handleTranscribe(audioFileOrDir, options);
      } catch (error: any) {
        console.error('\n❌ 转录失败:', friendlyErrorMessage(error));
        process.exit(1);
      }
    });

  // export 命令
  const exportCmd = new Command('export')
    .description('导出台账记录为 JSON 或 HTML')
    .option('-d, --date <date>', '日期过滤 (YYYY-MM-DD)')
    .option('--department <name>', '科室过滤')
    .option('-f, --format <type>', '导出格式 (json/html)', 'json')
    .option('-o, --output <path>', '输出文件路径')
    .action(async (options: any) => {
      try {
        // 动态导出台账命令处理器
        const { handleExport } = await import('./commands/export.js');
        await handleExport(options);
      } catch (error: any) {
        console.error('\n❌ 导出失败:', friendlyErrorMessage(error));
        process.exit(1);
      }
    });

  // serve 命令
  const serveCmd = new Command('serve')
    .description('启动 HTTP 服务器提供实时值班大屏')
    .option('-p, --port <number>', '服务器端口', '8080')
    .option('-t, --title <title>', '大屏标题', '护理交接班值班大屏')
    .action(async (options: any) => {
      try {
        // 动态导入服务命令处理器
        const { handleServe } = await import('./commands/serve.js');
        await handleServe(options);
      } catch (error: any) {
        console.error('\n❌ 服务启动失败:', friendlyErrorMessage(error));
        process.exit(1);
      }
    });

  // interactive 命令
  const interactiveCmd = new Command('interactive')
    .description('启动交互式 REPL，连续处理多个音频文件')
    .alias('i')
    .option('-f, --format <type>', '输出格式 (json/table)', 'table')
    .action(async (options: any) => {
      try {
        // 动态导入交互命令处理器
        const { handleInteractive } = await import('./commands/interactive.js');
        await handleInteractive(options);
      } catch (error: any) {
        console.error('\n❌ 交互模式异常:', friendlyErrorMessage(error));
        process.exit(1);
      }
    });

  // diff 命令
  const diffCmd = new Command('diff')
    .description('对比两个台账版本，输出新增患者、出院患者、状态变化')
    .requiredOption('--before <date>', '之前日期 (YYYY-MM-DD)')
    .requiredOption('--after <date>', '之后日期 (YYYY-MM-DD)')
    .option('--department <name>', '科室过滤')
    .option('-f, --format <type>', '输出格式 (json/table)', 'table')
    .option('-o, --output <path>', '输出文件路径')
    .action(async (options: any) => {
      try {
        // 动态导入对比命令处理器
        const { handleDiff } = await import('./commands/diff.js');
        await handleDiff(options);
      } catch (error: any) {
        console.error('\n❌ 对比失败:', friendlyErrorMessage(error));
        process.exit(1);
      }
    });

  // 注册命令别名
  transcribeCmd.alias('t');
  exportCmd.alias('e');
  serveCmd.alias('s');
  // interactive 已在上面设置别名为 i
  diffCmd.alias('d');

  // 注册全局配置钩子到每个命令
  [transcribeCmd, exportCmd, serveCmd, interactiveCmd].forEach((cmd) => {
    cmd
      .hook('preAction', (thisCommand) => {
        const opts = thisCommand.opts();
        if (opts.config) {
          configLoader.load(opts.config);
        } else {
          configLoader.load();
        }
      });
  });

  // 添加命令到程序
  program
    .addCommand(transcribeCmd)
    .addCommand(exportCmd)
    .addCommand(serveCmd)
    .addCommand(interactiveCmd)
    .addCommand(diffCmd);

  // 全局错误处理
  program.configureOutput({
    writeErr: (str) => console.error(`\n❌ ${str}`),
    writeOut: (str) => process.stdout.write(str),
  });

  // 解析命令行参数
  program.parse();
}

// 捕获未处理的错误
process.on('uncaughtException', (error) => {
  console.error('\n❌ 未知错误:', friendlyErrorMessage(error));
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  console.error('\n❌ 未处理的Promise拒绝:', friendlyErrorMessage(reason));
  process.exit(1);
});

// 运行主函数
main().catch((error) => {
  console.error('\n❌ 启动失败:', friendlyErrorMessage(error));
  process.exit(1);
});