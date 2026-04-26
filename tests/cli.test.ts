/**
 * CLI 集成测试
 * 测试 CLI 命令的端到端行为
 */

import { execSync } from 'child_process';
import path from 'path';
import fs from 'fs';

const CLI_PATH = path.resolve(__dirname, '../dist/cli.js');
const DATA_DIR = path.resolve(__dirname, '../data');

/**
 * 运行 CLI 命令的辅助函数
 */
function runCli(args: string[], options?: { input?: string; expectError?: boolean }): { stdout: string; stderr: string; status: number } {
  try {
    const stdout = execSync(`node "${CLI_PATH}" ${args.join(' ')}`, {
      encoding: 'utf-8',
      timeout: 30000,
      input: options?.input,
      stdio: options?.expectError ? ['pipe', 'pipe', 'pipe'] : ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, NODE_ENV: 'test' }
    });
    return { stdout, stderr: '', status: 0 };
  } catch (error: any) {
    if (options?.expectError && error.status !== undefined) {
      return { stdout: error.stdout || '', stderr: error.stderr || '', status: error.status };
    }
    throw error;
  }
}

describe('CLI 集成测试', () => {
  describe('help 输出格式', () => {
    it('--help 应显示帮助信息', () => {
      const { stdout } = runCli(['--help']);
      expect(stdout).toContain('shift-handover');
      expect(stdout).toContain('转写音频文件或目录（批量处理）并生成台账');
      expect(stdout).toContain('导出台账记录为 JSON 或 HTML');
      expect(stdout).toContain('启动 HTTP 服务器提供实时值班大屏');
      expect(stdout).toContain('启动交互式 REPL');
    });

    it('-h 应显示帮助信息', () => {
      const { stdout } = runCli(['-h']);
      expect(stdout).toContain('shift-handover');
    });

    it('--version 应显示版本号', () => {
      const { stdout } = runCli(['--version']);
      expect(stdout).toMatch(/\d+\.\d+\.\d+/);
    });
  });

  describe('transcribe 命令', () => {
    it('transcribe --help 应显示 transcribe 帮助信息', () => {
      const { stdout } = runCli(['transcribe', '--help']);
      expect(stdout).toContain('转写音频文件或目录（批量处理）并生成台账');
      expect(stdout).toContain('audioFileOrDir');
    });

    it('transcribe 不存在文件应显示友好错误提示', () => {
      const { stdout, stderr, status } = runCli(
        ['transcribe', 'nonexistent_file.wav'],
        { expectError: true }
      );
      // 应该有错误输出（友好提示，不暴露技术细节）
      expect(status).not.toBe(0);
      const combinedOutput = stdout + stderr;
      expect(combinedOutput).toMatch(/文件不存在|目录不存在|not exist|ENOENT/i);
    });

    it('transcribe 文件名错误格式应显示友好错误提示', () => {
      const { stdout, stderr, status } = runCli(
        ['transcribe', 'test.txt'],
        { expectError: true }
      );
      expect(status).not.toBe(0);
      const combinedOutput = stdout + stderr;
      // 目录不存在错误（因为检查在格式检查之前）
      expect(combinedOutput).toMatch(/文件不存在|目录不存在|not exist|ENOENT/i);
    });

    it('transcribe t 别名应正常工作', () => {
      const { stdout, stderr, status } = runCli(
        ['t', 'nonexistent.wav'],
        { expectError: true }
      );
      expect(status).not.toBe(0);
      // 别名 t 应该也能工作并报文件错误
      const combinedOutput = stdout + stderr;
      expect(combinedOutput).toMatch(/文件不存在|目录不存在|not exist|ENOENT/i);
    });
  });

  describe('export 命令', () => {
    it('export --help 应显示 export 帮助信息', () => {
      const { stdout } = runCli(['export', '--help']);
      expect(stdout).toContain('导出台账记录为 JSON 或 HTML');
      expect(stdout).toContain('--date');
      expect(stdout).toContain('--department');
      expect(stdout).toContain('--format');
    });

    it('export --date 空数据应显示友好提示', () => {
      const { stdout, status } = runCli(['export', '--date', '2024-01-01'], { expectError: false });
      // 无数据时应该输出友好提示而非报错
      expect(status).toBe(0);
      expect(stdout).toMatch(/无|空|没有数据|未找到/i);
    });

    it('export e 别名应正常工作', () => {
      const { stdout } = runCli(['e', '--help']);
      expect(stdout).toContain('导出台账记录为 JSON 或 HTML');
    });
  });

  describe('serve 命令', () => {
    it('serve --help 应显示 serve 帮助信息', () => {
      const { stdout } = runCli(['serve', '--help']);
      expect(stdout).toContain('启动 HTTP 服务器提供实时值班大屏');
      expect(stdout).toContain('--port');
    });

    it('serve s 别名应正常工作', () => {
      const { stdout } = runCli(['s', '--help']);
      expect(stdout).toContain('启动 HTTP 服务器提供实时值班大屏');
    });
  });

  describe('interactive 命令', () => {
    it('interactive --help 应显示 interactive 帮助信息', () => {
      const { stdout } = runCli(['interactive', '--help']);
      expect(stdout).toContain('启动交互式 REPL');
      expect(stdout).toContain('--format');
    });

    it('interactive i 别名应正常工作', () => {
      const { stdout } = runCli(['i', '--help']);
      expect(stdout).toContain('启动交互式 REPL');
    });
  });

  describe('全局选项', () => {
    it('--format json 选项应被接受', () => {
      const { stdout, status } = runCli(['export', '--format', 'json', '--date', '2024-01-01'], { expectError: false });
      // 应该接受 json 格式选项
      expect(status).toBe(0);
    });

    it('--format table 选项应被接受', () => {
      const { stdout, status } = runCli(['export', '--format', 'table', '--date', '2024-01-01'], { expectError: false });
      expect(status).toBe(0);
    });

    it('--output 选项应被接受', () => {
      const outputPath = path.join(DATA_DIR, 'test_output.json');
      const { status } = runCli(['export', '--format', 'json', '--output', outputPath, '--date', '2024-01-01'], { expectError: false });
      expect(status).toBe(0);
      // 清理测试文件
      if (fs.existsSync(outputPath)) {
        fs.unlinkSync(outputPath);
      }
    });
  });

  describe('错误处理', () => {
    it('未知命令应显示友好错误提示', () => {
      const { stdout, stderr, status } = runCli(
        ['unknown-command'],
        { expectError: true }
      );
      expect(status).not.toBe(0);
      const combinedOutput = stdout + stderr;
      expect(combinedOutput).toMatch(/未知|unknown|未找到|not found/i);
    });

    it('无效选项应显示友好错误提示', () => {
      const { stdout, stderr, status } = runCli(
        ['--invalid-option'],
        { expectError: true }
      );
      expect(status).not.toBe(0);
      const combinedOutput = stdout + stderr;
      expect(combinedOutput).toMatch(/无效|invalid|unknown/i);
    });
  });
});