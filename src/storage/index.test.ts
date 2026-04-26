/**
 * 存储服务单元测试
 * 测试 JSONL 读写功能（包含追加和查询）
 */

import * as fs from 'fs';
import * as path from 'path';
import { StorageService } from './index';
import { HandoverRecord, PatientStatus, PatientInfo, QueryOptions } from '../types';

describe('StorageService 存储服务测试', () => {
  const testDataDir = path.join(__dirname, 'test-data-storage');
  let storageService: StorageService;

  // 清理测试目录
  beforeAll(() => {
    if (fs.existsSync(testDataDir)) {
      const files = fs.readdirSync(testDataDir);
      for (const file of files) {
        fs.unlinkSync(path.join(testDataDir, file));
      }
      fs.rmdirSync(testDataDir);
    }
  });

  afterEach(() => {
    // 每个测试后清理
    if (fs.existsSync(testDataDir)) {
      const recordsFile = path.join(testDataDir, 'records.jsonl');
      if (fs.existsSync(recordsFile)) {
        fs.unlinkSync(recordsFile);
      }
    }
  });

  afterAll(() => {
    // 所有测试后清理整个目录
    if (fs.existsSync(testDataDir)) {
      const files = fs.readdirSync(testDataDir);
      for (const file of files) {
        fs.unlinkSync(path.join(testDataDir, file));
      }
      fs.rmdirSync(testDataDir);
    }
  });

  describe('初始化', () => {
    it('应能创建存储服务实例', () => {
      storageService = new StorageService(testDataDir);
      expect(storageService).toBeDefined();
    });

    it('应自动创建数据目录', () => {
      storageService = new StorageService(testDataDir);
      expect(fs.existsSync(testDataDir)).toBe(true);
    });

    it('应自动创建记录文件（惰性创建）', async () => {
      storageService = new StorageService(testDataDir);
      // records.jsonl 在第一次 list() 或 save() 时才真正创建
      await storageService.list();
      const recordsFile = path.join(testDataDir, 'records.jsonl');
      expect(fs.existsSync(recordsFile)).toBe(true);
    });
  });

  describe('save 方法', () => {
    beforeEach(() => {
      storageService = new StorageService(testDataDir);
    });

    it('应能保存单条台账记录', async () => {
      const record = createTestRecord('record-1', 'P001');

      await storageService.save(record);

      const recordsFile = path.join(testDataDir, 'records.jsonl');
      const content = fs.readFileSync(recordsFile, 'utf-8');
      expect(content.trim()).toContain('"id":"record-1"');
    });

    it('应追加而非覆盖已有记录', async () => {
      const record1 = createTestRecord('record-1', 'P001');
      const record2 = createTestRecord('record-2', 'P002');

      await storageService.save(record1);
      await storageService.save(record2);

      const recordsFile = path.join(testDataDir, 'records.jsonl');
      const content = fs.readFileSync(recordsFile, 'utf-8');
      const lines = content.trim().split('\n').filter(line => line.trim());

      expect(lines).toHaveLength(2);
      expect(lines[0]).toContain('"id":"record-1"');
      expect(lines[1]).toContain('"id":"record-2"');
    });
  });

  describe('list 方法', () => {
    beforeEach(() => {
      storageService = new StorageService(testDataDir);
    });

    it('应能列出所有记录', async () => {
      const record1 = createTestRecord('record-1', 'P001');
      const record2 = createTestRecord('record-2', 'P002');

      await storageService.save(record1);
      await storageService.save(record2);

      const records = await storageService.list();

      expect(records).toHaveLength(2);
    });

    it('空文件应返回空数组', async () => {
      const records = await storageService.list();

      expect(records).toEqual([]);
    });

    it('应按创建时间倒序排列', async () => {
      const record1 = createTestRecord('record-1', 'P001');
      record1.createdAt = '2024-01-15T08:00:00Z';

      const record2 = createTestRecord('record-2', 'P002');
      record2.createdAt = '2024-01-15T10:00:00Z';

      await storageService.save(record1);
      await storageService.save(record2);

      const records = await storageService.list();

      // 最新优先
      expect(records[0].id).toBe('record-2');
      expect(records[1].id).toBe('record-1');
    });
  });

  describe('query 方法', () => {
    beforeEach(async () => {
      storageService = new StorageService(testDataDir);

      // 创建多条测试记录
      await storageService.save(createTestRecord('r1', 'P001', '2024-01-15', '内科'));
      await storageService.save(createTestRecord('r2', 'P002', '2024-01-15', '外科'));
      await storageService.save(createTestRecord('r3', 'P003', '2024-01-16', '内科'));
      await storageService.save(createTestRecord('r4', 'P004', '2024-01-15', 'ICU'));
    });

    it('应能按日期过滤', async () => {
      const options: QueryOptions = { date: '2024-01-15' };
      const records = await storageService.query(options);

      expect(records).toHaveLength(3);
      for (const record of records) {
        expect(record.shiftDate).toBe('2024-01-15');
      }
    });

    it('应能按科室过滤', async () => {
      const options: QueryOptions = { department: '内科' };
      const records = await storageService.query(options);

      expect(records).toHaveLength(2);
      for (const record of records) {
        expect(record.department).toBe('内科');
      }
    });

    it('应能按患者ID过滤', async () => {
      const options: QueryOptions = { patientId: 'P002' };
      const records = await storageService.query(options);

      expect(records).toHaveLength(1);
      expect(records[0].patients[0].patientId).toBe('P002');
    });

    it('应能按状态过滤', async () => {
      // 先添加一条包含特定状态的记录
      const record = createTestRecord('r5', 'P005', '2024-01-17', '内科');
      record.patients[0].status = [PatientStatus.FEVER];
      await storageService.save(record);

      const options: QueryOptions = { status: PatientStatus.FEVER };
      const records = await storageService.query(options);

      expect(records.length).toBeGreaterThan(0);
      for (const r of records) {
        expect(r.patients.some(p => p.status.includes(PatientStatus.FEVER))).toBe(true);
      }
    });

    it('应支持分页 - limit', async () => {
      const options: QueryOptions = { limit: 2 };
      const records = await storageService.query(options);

      expect(records).toHaveLength(2);
    });

    it('应支持分页 - offset', async () => {
      // 先获取所有记录
      const allRecords = await storageService.list();

      // 使用 offset
      const options: QueryOptions = { offset: 1, limit: 2 };
      const records = await storageService.query(options);

      expect(records[0].id).toBe(allRecords[1].id);
    });

    it('应支持多条件组合查询', async () => {
      const options: QueryOptions = {
        date: '2024-01-15',
        department: '内科'
      };
      const records = await storageService.query(options);

      expect(records).toHaveLength(1);
      expect(records[0].department).toBe('内科');
      expect(records[0].shiftDate).toBe('2024-01-15');
    });
  });

  describe('getById 方法', () => {
    beforeEach(async () => {
      storageService = new StorageService(testDataDir);
      await storageService.save(createTestRecord('find-me', 'P001'));
      await storageService.save(createTestRecord('other', 'P002'));
    });

    it('应能根据ID获取记录', async () => {
      const record = await storageService.getById('find-me');

      expect(record).not.toBeNull();
      expect(record!.id).toBe('find-me');
    });

    it('不存在的ID应返回null', async () => {
      const record = await storageService.getById('non-existent');

      expect(record).toBeNull();
    });
  });

  describe('count 方法', () => {
    beforeEach(async () => {
      storageService = new StorageService(testDataDir);
    });

    it('应返回正确记录数量', async () => {
      expect(await storageService.count()).toBe(0);

      await storageService.save(createTestRecord('r1', 'P001'));
      expect(await storageService.count()).toBe(1);

      await storageService.save(createTestRecord('r2', 'P002'));
      expect(await storageService.count()).toBe(2);
    });
  });

  describe('exportAll 方法', () => {
    beforeEach(async () => {
      storageService = new StorageService(testDataDir);
    });

    it('应导出完整JSON', async () => {
      await storageService.save(createTestRecord('r1', 'P001'));
      await storageService.save(createTestRecord('r2', 'P002'));

      const json = await storageService.exportAll();
      const parsed = JSON.parse(json);

      expect(parsed).toHaveLength(2);
    });

    it('空数据应返回空数组JSON', async () => {
      const json = await storageService.exportAll();

      expect(json).toBe('[]');
    });
  });

  describe('clear 方法', () => {
    beforeEach(async () => {
      storageService = new StorageService(testDataDir);
    });

    it('应能清空所有记录', async () => {
      await storageService.save(createTestRecord('r1', 'P001'));
      await storageService.save(createTestRecord('r2', 'P002'));

      expect(await storageService.count()).toBe(2);

      await storageService.clear();

      expect(await storageService.count()).toBe(0);
    });
  });

  describe('异常处理', () => {
    it('应跳过无效的JSON行', async () => {
      storageService = new StorageService(testDataDir);

      // 手动写入一条有效记录和一条无效记录
      const recordsFile = path.join(testDataDir, 'records.jsonl');
      fs.writeFileSync(recordsFile, '{"id":"valid","shiftDate":"2024-01-15","shiftType":"morning","patients":[],"confidence":1,"createdAt":"2024-01-15T08:00:00Z","updatedAt":"2024-01-15T08:00:00Z","status":"draft"}\n');
      fs.appendFileSync(recordsFile, 'this is not valid json\n');
      fs.appendFileSync(recordsFile, '{"id":"also-valid","shiftDate":"2024-01-16","shiftType":"afternoon","patients":[],"confidence":1,"createdAt":"2024-01-16T08:00:00Z","updatedAt":"2024-01-16T08:00:00Z","status":"draft"}\n');

      const records = await storageService.list();

      // 跳过无效行后应仍有2条有效记录
      expect(records).toHaveLength(2);
    });
  });
});

/**
 * 创建测试用台账记录
 */
function createTestRecord(
  id: string,
  patientId: string,
  date: string = '2024-01-15',
  department: string = '内科'
): HandoverRecord {
  const patient: PatientInfo = {
    patientId,
    bedNumber: `A-${patientId.slice(-2)}`,
    status: [PatientStatus.STABLE],
    todos: [],
    alerts: [],
    department
  };

  return {
    id,
    shiftDate: date,
    shiftType: 'morning',
    department,
    patients: [patient],
    confidence: 0.95,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'draft'
  };
}
