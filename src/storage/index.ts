/**
 * 存储服务模块
 * 支持将台账记录追加写入 data/records.jsonl，支持按日期和科室查询记录
 */

import * as fs from 'fs';
import * as path from 'path';
import { HandoverRecord, QueryOptions } from '../types';

/**
 * 存储服务类
 * 负责台账记录的持久化存储和查询
 */
export class StorageService {
  private recordsPath: string;
  private dataDir: string;

  constructor(dataDirOrPath?: string) {
    // 如果传入的是完整路径（包含文件名），直接使用
    // 否则作为目录处理
    if (dataDirOrPath && dataDirOrPath.includes('.jsonl')) {
      this.recordsPath = dataDirOrPath;
      this.dataDir = path.dirname(dataDirOrPath);
    } else {
      this.dataDir = dataDirOrPath || path.join(process.cwd(), 'data');
      this.recordsPath = path.join(this.dataDir, 'records.jsonl');
    }
    this.ensureDataDir();
  }

  /**
   * 确保数据目录存在
   */
  private ensureDataDir(): void {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
  }

  /**
   * 确保记录文件存在
   */
  private ensureRecordsFile(): void {
    if (!fs.existsSync(this.recordsPath)) {
      fs.writeFileSync(this.recordsPath, '', 'utf-8');
    }
  }

  /**
   * 保存单条台账记录（追加到 JSONL 文件）
   * @param record 台账记录
   */
  async save(record: HandoverRecord): Promise<void> {
    this.ensureDataDir();
    this.ensureRecordsFile();

    const line = JSON.stringify(record) + '\n';
    await fs.promises.appendFile(this.recordsPath, line, 'utf-8');
  }

  /**
   * 查询台账记录
   * @param options 查询选项
   * @returns 符合条件的记录列表
   */
  async query(options: QueryOptions = {}): Promise<HandoverRecord[]> {
    this.ensureDataDir();
    this.ensureRecordsFile();

    const allRecords = await this.list();
    let filtered = allRecords;

    // 按日期过滤
    if (options.date) {
      filtered = filtered.filter(record => record.shiftDate.startsWith(options.date!));
    }

    // 按科室过滤
    if (options.department) {
      filtered = filtered.filter(record =>
        record.department?.toLowerCase().includes(options.department!.toLowerCase())
      );
    }

    // 按患者ID过滤
    if (options.patientId) {
      filtered = filtered.filter(record =>
        record.patients.some(p => p.patientId.includes(options.patientId!))
      );
    }

    // 按状态过滤
    if (options.status) {
      filtered = filtered.filter(record =>
        record.patients.some(p => p.status.includes(options.status!))
      );
    }

    // 分页 - 偏移量
    if (options.offset && options.offset > 0) {
      filtered = filtered.slice(options.offset);
    }

    // 分页 - 限制数量
    if (options.limit && options.limit > 0) {
      filtered = filtered.slice(0, options.limit);
    }

    return filtered;
  }

  /**
   * 列出所有台账记录
   * @returns 所有记录列表
   */
  async list(): Promise<HandoverRecord[]> {
    this.ensureDataDir();
    this.ensureRecordsFile();

    const content = await fs.promises.readFile(this.recordsPath, 'utf-8');
    if (!content.trim()) {
      return [];
    }

    const lines = content.trim().split('\n');
    const records: HandoverRecord[] = [];

    for (const line of lines) {
      if (line.trim()) {
        try {
          records.push(JSON.parse(line));
        } catch (e) {
          // 跳过无效行
          console.warn(`跳过无效行: ${line.substring(0, 50)}...`);
        }
      }
    }

    // 按日期时间倒序排列
    records.sort((a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return records;
  }

  /**
   * 导出所有记录为完整 JSON
   * @returns JSON 字符串
   */
  async exportAll(): Promise<string> {
    const records = await this.list();
    return JSON.stringify(records, null, 2);
  }

  /**
   * 获取记录总数
   * @returns 记录数量
   */
  async count(): Promise<number> {
    const records = await this.list();
    return records.length;
  }

  /**
   * 根据ID获取单条记录
   * @param id 记录ID
   * @returns 记录或 null
   */
  async getById(id: string): Promise<HandoverRecord | null> {
    const records = await this.list();
    return records.find(r => r.id === id) || null;
  }

  /**
   * 清空所有记录（谨慎使用）
   */
  async clear(): Promise<void> {
    this.ensureRecordsFile();
    await fs.promises.writeFile(this.recordsPath, '', 'utf-8');
  }
}

// 导出工厂函数
export function createStorageService(dataDir?: string): StorageService {
  return new StorageService(dataDir);
}
