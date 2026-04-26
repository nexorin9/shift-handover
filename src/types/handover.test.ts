/**
 * 台账数据模型单元测试
 * 测试 HandoverRecord 接口序列化/反序列化
 */

import {
  PatientStatus,
  AlertLevel,
  TodoPriority,
  PatientInfo,
  TodoItem,
  AlertItem,
  HandoverRecord,
  ExtractedData,
  QueryOptions
} from './handover';

describe('HandoverRecord 数据模型测试', () => {
  describe('PatientStatus 枚举', () => {
    it('应包含所有预期的患者状态', () => {
      expect(PatientStatus.STABLE).toBe('stable');
      expect(PatientStatus.FEVER).toBe('fever');
      expect(PatientStatus.OBSERVATION).toBe('observation');
      expect(PatientStatus.CRITICAL).toBe('critical');
      expect(PatientStatus.POST_OPERATION).toBe('post_operation');
      expect(PatientStatus.CONSULTATION).toBe('consultation');
      expect(PatientStatus.ISOLATION).toBe('isolation');
      expect(PatientStatus.UNKNOWN).toBe('unknown');
    });
  });

  describe('AlertLevel 枚举', () => {
    it('应包含所有预期的警示级别', () => {
      expect(AlertLevel.HIGH).toBe('high');
      expect(AlertLevel.MEDIUM).toBe('medium');
      expect(AlertLevel.LOW).toBe('low');
    });
  });

  describe('TodoPriority 枚举', () => {
    it('应包含所有预期的优先级', () => {
      expect(TodoPriority.URGENT).toBe('urgent');
      expect(TodoPriority.HIGH).toBe('high');
      expect(TodoPriority.NORMAL).toBe('normal');
      expect(TodoPriority.LOW).toBe('low');
    });
  });

  describe('TodoItem 接口', () => {
    it('应能正确创建待办事项对象', () => {
      const todo: TodoItem = {
        description: '测量血压',
        priority: TodoPriority.NORMAL,
        completed: false
      };

      expect(todo.description).toBe('测量血压');
      expect(todo.priority).toBe(TodoPriority.NORMAL);
      expect(todo.completed).toBe(false);
      expect(todo.completedAt).toBeUndefined();
      expect(todo.assignee).toBeUndefined();
    });

    it('应能正确序列化包含可选字段的待办事项', () => {
      const todo: TodoItem = {
        description: '测量血压',
        priority: TodoPriority.URGENT,
        completed: true,
        completedAt: '2024-01-15T08:30:00Z',
        assignee: '李护士'
      };

      const serialized = JSON.stringify(todo);
      const deserialized = JSON.parse(serialized) as TodoItem;

      expect(deserialized.description).toBe('测量血压');
      expect(deserialized.priority).toBe(TodoPriority.URGENT);
      expect(deserialized.completed).toBe(true);
      expect(deserialized.completedAt).toBe('2024-01-15T08:30:00Z');
      expect(deserialized.assignee).toBe('李护士');
    });
  });

  describe('AlertItem 接口', () => {
    it('应能正确创建注意事项对象', () => {
      const alert: AlertItem = {
        description: '患者对青霉素过敏',
        level: AlertLevel.HIGH
      };

      expect(alert.description).toBe('患者对青霉素过敏');
      expect(alert.level).toBe(AlertLevel.HIGH);
      expect(alert.timeCondition).toBeUndefined();
      expect(alert.context).toBeUndefined();
    });

    it('应能正确序列化包含所有字段的注意事项', () => {
      const alert: AlertItem = {
        description: '患者对青霉素过敏',
        level: AlertLevel.HIGH,
        timeCondition: '每4小时观察一次',
        context: '发热患者，体温38.5度'
      };

      const serialized = JSON.stringify(alert);
      const deserialized = JSON.parse(serialized) as AlertItem;

      expect(deserialized.description).toBe('患者对青霉素过敏');
      expect(deserialized.level).toBe(AlertLevel.HIGH);
      expect(deserialized.timeCondition).toBe('每4小时观察一次');
      expect(deserialized.context).toBe('发热患者，体温38.5度');
    });
  });

  describe('PatientInfo 接口', () => {
    it('应能正确创建患者信息对象', () => {
      const patient: PatientInfo = {
        patientId: 'P001',
        bedNumber: 'A-01',
        status: [PatientStatus.STABLE],
        todos: [],
        alerts: []
      };

      expect(patient.patientId).toBe('P001');
      expect(patient.bedNumber).toBe('A-01');
      expect(patient.status).toEqual([PatientStatus.STABLE]);
      expect(patient.department).toBeUndefined();
      expect(patient.diagnosis).toBeUndefined();
    });

    it('应能正确序列化完整的患者信息', () => {
      const patient: PatientInfo = {
        patientId: 'P001',
        bedNumber: 'A-01',
        department: '内科',
        status: [PatientStatus.FEVER, PatientStatus.OBSERVATION],
        todos: [
          {
            description: '测量血压 q4h',
            priority: TodoPriority.NORMAL,
            completed: false
          }
        ],
        alerts: [
          {
            description: '青霉素过敏',
            level: AlertLevel.HIGH
          }
        ],
        diagnosis: '肺炎',
        admissionDate: '2024-01-10'
      };

      const serialized = JSON.stringify(patient);
      const deserialized = JSON.parse(serialized) as PatientInfo;

      expect(deserialized.patientId).toBe('P001');
      expect(deserialized.bedNumber).toBe('A-01');
      expect(deserialized.department).toBe('内科');
      expect(deserialized.status).toEqual([PatientStatus.FEVER, PatientStatus.OBSERVATION]);
      expect(deserialized.todos).toHaveLength(1);
      expect(deserialized.todos[0].description).toBe('测量血压 q4h');
      expect(deserialized.alerts).toHaveLength(1);
      expect(deserialized.alerts[0].level).toBe(AlertLevel.HIGH);
      expect(deserialized.diagnosis).toBe('肺炎');
      expect(deserialized.admissionDate).toBe('2024-01-10');
    });
  });

  describe('HandoverRecord 接口', () => {
    it('应能正确创建完整的台账记录', () => {
      const record: HandoverRecord = {
        id: '550e8400-e29b-41d4-a716-446655440000',
        shiftDate: '2024-01-15',
        shiftType: 'morning',
        department: '内科',
        handoverNurse: '张三',
        receiverNurse: '李四',
        patients: [],
        confidence: 0.95,
        createdAt: '2024-01-15T08:00:00Z',
        updatedAt: '2024-01-15T08:00:00Z',
        status: 'draft'
      };

      expect(record.id).toBe('550e8400-e29b-41d4-a716-446655440000');
      expect(record.shiftType).toBe('morning');
      expect(record.confidence).toBe(0.95);
      expect(record.status).toBe('draft');
    });

    it('应能正确序列化完整的台账记录', () => {
      const record: HandoverRecord = {
        id: '550e8400-e29b-41d4-a716-446655440000',
        shiftDate: '2024-01-15',
        shiftType: 'afternoon',
        department: '内科',
        handoverNurse: '张三',
        receiverNurse: '李四',
        patients: [
          {
            patientId: 'P001',
            bedNumber: 'A-01',
            status: [PatientStatus.STABLE],
            todos: [],
            alerts: []
          },
          {
            patientId: 'P002',
            bedNumber: 'A-02',
            status: [PatientStatus.FEVER],
            todos: [
              {
                description: '测量血压',
                priority: TodoPriority.URGENT,
                completed: true,
                completedAt: '2024-01-15T12:00:00Z'
              }
            ],
            alerts: [
              {
                description: '跌倒风险',
                level: AlertLevel.MEDIUM
              }
            ]
          }
        ],
        confidence: 0.88,
        rawText: '交班内容...',
        createdAt: '2024-01-15T08:00:00Z',
        updatedAt: '2024-01-15T08:30:00Z',
        audioPath: '/data/audio/20240115_morning.wav',
        status: 'confirmed'
      };

      const serialized = JSON.stringify(record);
      const deserialized = JSON.parse(serialized) as HandoverRecord;

      expect(deserialized.id).toBe(record.id);
      expect(deserialized.shiftDate).toBe('2024-01-15');
      expect(deserialized.shiftType).toBe('afternoon');
      expect(deserialized.patients).toHaveLength(2);
      expect(deserialized.patients[0].patientId).toBe('P001');
      expect(deserialized.patients[1].todos[0].completed).toBe(true);
      expect(deserialized.confidence).toBe(0.88);
      expect(deserialized.status).toBe('confirmed');
    });

    it('应支持三种交接班类型', () => {
      const morningRecord: HandoverRecord = createMinimalRecord('morning');
      const afternoonRecord: HandoverRecord = createMinimalRecord('afternoon');
      const nightRecord: HandoverRecord = createMinimalRecord('night');

      expect(morningRecord.shiftType).toBe('morning');
      expect(afternoonRecord.shiftType).toBe('afternoon');
      expect(nightRecord.shiftType).toBe('night');
    });

    it('应支持三种记录状态', () => {
      const draft: HandoverRecord = createMinimalRecord('morning', 'draft');
      const confirmed: HandoverRecord = createMinimalRecord('morning', 'confirmed');
      const archived: HandoverRecord = createMinimalRecord('morning', 'archived');

      expect(draft.status).toBe('draft');
      expect(confirmed.status).toBe('confirmed');
      expect(archived.status).toBe('archived');
    });
  });

  describe('ExtractedData 接口', () => {
    it('应能正确创建提取引擎输出结果', () => {
      const extracted: ExtractedData = {
        patientId: 'P001',
        bedNumber: 'A-01',
        department: '内科',
        status: [PatientStatus.STABLE],
        todos: [],
        alerts: [],
        diagnosis: '肺炎'
      };

      expect(extracted.patientId).toBe('P001');
      expect(extracted.bedNumber).toBe('A-01');
      expect(extracted.status).toEqual([PatientStatus.STABLE]);
    });

    it('应允许 null 值表示未提取到的字段', () => {
      const extracted: ExtractedData = {
        patientId: null,
        bedNumber: null,
        department: null,
        status: [],
        todos: [],
        alerts: [],
        diagnosis: null
      };

      expect(extracted.patientId).toBeNull();
      expect(extracted.bedNumber).toBeNull();
      expect(extracted.diagnosis).toBeNull();
    });
  });

  describe('QueryOptions 接口', () => {
    it('应能正确创建查询选项对象', () => {
      const options: QueryOptions = {
        date: '2024-01-15',
        department: '内科',
        patientId: 'P001',
        status: PatientStatus.FEVER,
        limit: 10,
        offset: 0
      };

      expect(options.date).toBe('2024-01-15');
      expect(options.department).toBe('内科');
      expect(options.patientId).toBe('P001');
      expect(options.status).toBe(PatientStatus.FEVER);
      expect(options.limit).toBe(10);
      expect(options.offset).toBe(0);
    });

    it('应支持仅指定部分查询条件', () => {
      const options: QueryOptions = {
        date: '2024-01-15'
      };

      expect(options.date).toBe('2024-01-15');
      expect(options.department).toBeUndefined();
      expect(options.patientId).toBeUndefined();
    });
  });

  describe('数据完整性测试', () => {
    it('JSON 序列化/反序列化应保持数据不变', () => {
      const original: HandoverRecord = {
        id: 'test-id-123',
        shiftDate: '2024-01-15',
        shiftType: 'morning',
        patients: [
          {
            patientId: 'P001',
            bedNumber: 'A-01',
            status: [PatientStatus.STABLE, PatientStatus.OBSERVATION],
            todos: [
              {
                description: '测试待办',
                priority: TodoPriority.HIGH,
                completed: false,
                assignee: '王护士'
              }
            ],
            alerts: [
              {
                description: '测试警示',
                level: AlertLevel.MEDIUM,
                timeCondition: '每小时',
                context: '测试上下文'
              }
            ],
            department: '内科',
            diagnosis: '测试诊断',
            admissionDate: '2024-01-01'
          }
        ],
        confidence: 0.9,
        rawText: '原始文本测试',
        createdAt: '2024-01-15T08:00:00Z',
        updatedAt: '2024-01-15T08:00:00Z',
        handoverNurse: '张三',
        receiverNurse: '李四',
        audioPath: '/path/to/audio.wav',
        status: 'confirmed'
      };

      const jsonString = JSON.stringify(original);
      const parsed: HandoverRecord = JSON.parse(jsonString);

      expect(parsed.id).toBe(original.id);
      expect(parsed.shiftDate).toBe(original.shiftDate);
      expect(parsed.shiftType).toBe(original.shiftType);
      expect(parsed.confidence).toBe(original.confidence);
      expect(parsed.status).toBe(original.status);
      expect(parsed.patients).toHaveLength(1);
      expect(parsed.patients[0].patientId).toBe(original.patients[0].patientId);
      expect(parsed.patients[0].status).toEqual(original.patients[0].status);
      expect(parsed.patients[0].todos[0].priority).toBe(original.patients[0].todos[0].priority);
      expect(parsed.patients[0].alerts[0].level).toBe(original.patients[0].alerts[0].level);
      expect(parsed.handoverNurse).toBe(original.handoverNurse);
      expect(parsed.receiverNurse).toBe(original.receiverNurse);
    });
  });
});

/**
 * 创建最小化的台账记录（用于测试）
 */
function createMinimalRecord(
  shiftType: 'morning' | 'afternoon' | 'night',
  status: 'draft' | 'confirmed' | 'archived' = 'draft'
): HandoverRecord {
  return {
    id: `test-${Date.now()}`,
    shiftDate: '2024-01-15',
    shiftType,
    patients: [],
    confidence: 1.0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status
  };
}
