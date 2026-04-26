/**
 * HTML 值班大屏渲染器
 * 将 HandoverRecord 渲染为独立的 HTML 文件（无外部依赖，可在内网大屏打开）
 */

import * as fs from 'fs';
import * as path from 'path';
import { HandoverRecord, PatientStatus, TodoPriority, AlertLevel } from '../types';

/**
 * 状态中文标签映射
 */
const STATUS_LABELS: Record<PatientStatus, string> = {
  [PatientStatus.STABLE]: '稳定',
  [PatientStatus.FEVER]: '发热',
  [PatientStatus.OBSERVATION]: '观察中',
  [PatientStatus.CRITICAL]: '危重',
  [PatientStatus.POST_OPERATION]: '术后',
  [PatientStatus.CONSULTATION]: '会诊中',
  [PatientStatus.ISOLATION]: '隔离',
  [PatientStatus.UNKNOWN]: '未知'
};

/**
 * 优先级中文标签映射
 */
const PRIORITY_LABELS: Record<TodoPriority, string> = {
  [TodoPriority.URGENT]: '紧急',
  [TodoPriority.HIGH]: '高',
  [TodoPriority.NORMAL]: '普通',
  [TodoPriority.LOW]: '低'
};

/**
 * 警示级别中文标签映射
 */
const ALERT_LEVEL_LABELS: Record<AlertLevel, string> = {
  [AlertLevel.HIGH]: '高危',
  [AlertLevel.MEDIUM]: '中等',
  [AlertLevel.LOW]: '低危'
};

/**
 * 班次类型中文标签映射
 */
const SHIFT_LABELS: Record<string, string> = {
  'morning': '早班',
  'afternoon': '中班',
  'night': '夜班'
};

/**
 * 仪表盘渲染器类
 * 负责将台账记录渲染为可展示的 HTML 大屏
 */
export class DashboardRenderer {
  private templatePath: string;
  private defaultTitle: string;
  private defaultRefreshInterval: number;

  constructor(
    templatePath?: string,
    defaultTitle?: string,
    defaultRefreshInterval?: number
  ) {
    this.templatePath = templatePath ||
      path.join(process.cwd(), 'templates', 'dashboard.html');
    this.defaultTitle = defaultTitle || '护理交接班台账';
    this.defaultRefreshInterval = defaultRefreshInterval || 30;
  }

  /**
   * 加载 HTML 模板
   */
  private loadTemplate(): string {
    if (fs.existsSync(this.templatePath)) {
      return fs.readFileSync(this.templatePath, 'utf-8');
    }
    // 如果模板不存在，返回内联模板
    return this.getInlineTemplate();
  }

  /**
   * 生成完整 HTML 文档
   * @param records 台账记录数组
   * @returns 完整 HTML 字符串
   */
  render(records: HandoverRecord[]): string {
    const template = this.loadTemplate();
    return template;
  }

  /**
   * 生成单条记录卡片 HTML
   * @param record 台账记录
   * @returns HTML 字符串
   */
  renderCard(record: HandoverRecord): string {
    const shiftLabel = SHIFT_LABELS[record.shiftType] || record.shiftType;
    const nurses: string[] = [];
    if (record.handoverNurse) nurses.push(`交班: ${record.handoverNurse}`);
    if (record.receiverNurse) nurses.push(`接班: ${record.receiverNurse}`);
    const nurseInfo = nurses.length > 0 ? nurses.join(' | ') : '';
    const confidence = Math.round((record.confidence || 0) * 100);
    const department = record.department || (record.patients && record.patients[0]?.department);

    const patientsHtml = (record.patients || [])
      .map(patient => this.renderPatient(patient))
      .join('');

    return `
      <div class="record-card" data-record-id="${record.id}" data-department="${this.escapeHtml(department || '')}">
        <div class="record-header">
          <div>
            ${department ? `<div class="department-badge">${this.escapeHtml(department)}</div>` : ''}
            <div class="shift-info">
              ${record.shiftDate || new Date().toLocaleDateString()}
              <span class="shift-badge ${record.shiftType}">${shiftLabel}</span>
            </div>
            ${nurseInfo ? `<div class="nurse-info">${this.escapeHtml(nurseInfo)}</div>` : ''}
          </div>
          <div class="confidence" title="置信度">置信度: ${confidence}%</div>
        </div>
        <div class="patients-section">
          <div class="section-title">患者信息</div>
          ${patientsHtml || '<div style="color:#999;font-size:13px;">暂无患者信息</div>'}
        </div>
      </div>
    `;
  }

  /**
   * 渲染患者信息 HTML
   */
  private renderPatient(patient: HandoverRecord['patients'][0]): string {
    const statusTags = (patient.status || [])
      .map(s => `<span class="status-tag ${s}">${STATUS_LABELS[s] || s}</span>`)
      .join('');

    const todosHtml = (patient.todos || [])
      .map(todo => this.renderTodo(todo))
      .join('');
    const alertsHtml = (patient.alerts || [])
      .map(alert => this.renderAlert(alert))
      .join('');

    return `
      <div class="patient-item">
        <div class="patient-header">
          <span class="patient-id">${this.escapeHtml(patient.patientId || '未知患者')}</span>
          <span class="bed-number">${this.escapeHtml(patient.bedNumber || '未分床')}</span>
        </div>
        ${statusTags ? `<div class="status-tags">${statusTags}</div>` : ''}
        ${todosHtml ? `<div class="todos-list"><div class="section-title">待办事项</div>${todosHtml}</div>` : ''}
        ${alertsHtml ? `<div class="alerts-list"><div class="section-title">注意事项</div>${alertsHtml}</div>` : ''}
      </div>
    `;
  }

  /**
   * 渲染待办事项 HTML
   */
  private renderTodo(todo: HandoverRecord['patients'][0]['todos'][0]): string {
    const isCompleted = todo.completed ? 'checked' : '';
    const isCompletedText = todo.completed ? 'completed' : '';
    const priorityClass = todo.priority || 'normal';
    const priorityLabel = PRIORITY_LABELS[todo.priority] || '普通';

    return `
      <div class="todo-item">
        <div class="todo-checkbox ${isCompleted}" data-todo="${this.escapeHtml(JSON.stringify(todo))}"></div>
        <div class="todo-text ${isCompletedText}">${this.escapeHtml(todo.description || '')}</div>
        <span class="priority-badge ${priorityClass}">${priorityLabel}</span>
      </div>
    `;
  }

  /**
   * 渲染注意事项 HTML
   */
  private renderAlert(alert: HandoverRecord['patients'][0]['alerts'][0]): string {
    const levelClass = `alert-level-${alert.level || 'medium'}`;
    return `
      <div class="alert-item ${levelClass}">
        <div class="alert-text">${this.escapeHtml(alert.description || '')}</div>
        ${alert.timeCondition ? `<div class="time-condition">⏰ ${this.escapeHtml(alert.timeCondition)}</div>` : ''}
      </div>
    `;
  }

  /**
   * 追加渲染单条新记录（不需要重新生成全量）
   * @param newRecord 新台账记录
   * @param outputPath 输出 HTML 文件路径
   */
  async appendRecord(newRecord: HandoverRecord, outputPath: string): Promise<void> {
    // 读取现有 HTML 文件
    if (!fs.existsSync(outputPath)) {
      // 文件不存在，先创建基础文件
      const html = this.render([newRecord]);
      await fs.promises.writeFile(outputPath, html, 'utf-8');
      return;
    }

    const content = await fs.promises.readFile(outputPath, 'utf-8');
    const cardHtml = this.renderCard(newRecord);

    // 找到 recordsContainer 并插入新卡片
    const containerMatch = content.match(/<div id="recordsContainer"[^>]*>([\s\S]*?)<\/div>\s*<div class="refresh-info"/);
    if (containerMatch) {
      const newContainerContent = cardHtml + containerMatch[1];
      const newContent = content.replace(
        /<div id="recordsContainer"[^>]*>[\s\S]*?<\/div>\s*<div class="refresh-info"/,
        `<div id="recordsContainer">${newContainerContent}</div>\n      <div class="refresh-info"`
      );
      await fs.promises.writeFile(outputPath, newContent, 'utf-8');
    }
  }

  /**
   * 渲染台账数据为独立 HTML 文件
   * @param records 台账记录数组
   * @param outputPath 输出文件路径
   */
  async renderToFile(records: HandoverRecord[], outputPath: string): Promise<void> {
    const html = this.render(records);
    await fs.promises.writeFile(outputPath, html, 'utf-8');
  }

  /**
   * HTML 转义
   */
  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /**
   * 获取内联模板（当模板文件不存在时使用）
   */
  private getInlineTemplate(): string {
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>护理交接班台账 - 值班大屏</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif; background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%); min-height: 100vh; color: #fff; }
    .header { background: rgba(0,0,0,0.3); padding: 20px 30px; display: flex; justify-content: space-between; align-items: center; }
    .header h1 { font-size: 28px; background: linear-gradient(90deg, #00d9ff, #00ff88); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
    .stats-bar { display: flex; gap: 30px; }
    .stat-item { text-align: center; padding: 10px 20px; background: rgba(255,255,255,0.1); border-radius: 8px; }
    .stat-value { font-size: 32px; font-weight: 700; color: #00ff88; }
    .stat-label { font-size: 14px; color: #aaa; margin-top: 4px; }
    .main-container { padding: 20px 30px; }
    .records-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(400px, 1fr)); gap: 20px; }
    .record-card { background: rgba(255,255,255,0.95); border-radius: 12px; padding: 20px; color: #333; box-shadow: 0 4px 20px rgba(0,0,0,0.3); }
    .record-header { display: flex; justify-content: space-between; margin-bottom: 15px; padding-bottom: 10px; border-bottom: 2px solid #eee; }
    .shift-info { font-size: 18px; font-weight: 600; }
    .shift-badge { padding: 4px 12px; border-radius: 20px; font-size: 12px; margin-left: 8px; }
    .shift-badge.morning { background: #fff3cd; color: #856404; }
    .shift-badge.afternoon { background: #d4edda; color: #155724; }
    .shift-badge.night { background: #cce5ff; color: #004085; }
    .nurse-info { font-size: 13px; color: #666; margin-top: 4px; }
    .confidence { font-size: 12px; padding: 4px 8px; border-radius: 4px; background: #e9ecef; color: #495057; height: fit-content; }
    .patients-section { margin-top: 15px; }
    .section-title { font-size: 14px; font-weight: 600; color: #495057; margin-bottom: 10px; display: flex; align-items: center; gap: 8px; }
    .section-title::before { content: ''; width: 4px; height: 16px; background: #00d9ff; border-radius: 2px; }
    .patient-item { background: #f8f9fa; border-radius: 8px; padding: 12px; margin-bottom: 10px; border-left: 4px solid #dee2e6; }
    .patient-header { display: flex; justify-content: space-between; margin-bottom: 8px; }
    .patient-id { font-weight: 600; font-size: 15px; }
    .bed-number { background: #e9ecef; padding: 2px 8px; border-radius: 4px; font-size: 13px; }
    .status-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
    .status-tag { padding: 3px 10px; border-radius: 12px; font-size: 12px; }
    .status-tag.stable { background: #d4edda; color: #155724; }
    .status-tag.fever { background: #f8d7da; color: #721c24; }
    .status-tag.observation { background: #cce5ff; color: #004085; }
    .status-tag.critical { background: #f8d7da; color: #721c24; border: 2px solid #dc3545; }
    .status-tag.post_operation { background: #fff3cd; color: #856404; }
    .status-tag.consultation { background: #e2e3e5; color: #383d41; }
    .status-tag.isolation { background: #f8d7da; color: #721c24; border: 2px dashed #dc3545; }
    .status-tag.unknown { background: #dee2e6; color: #6c757d; }
    .todos-list, .alerts-list { margin-top: 8px; }
    .todo-item, .alert-item { display: flex; align-items: flex-start; gap: 8px; padding: 6px 0; font-size: 13px; border-bottom: 1px solid #eee; }
    .todo-item:last-child, .alert-item:last-child { border-bottom: none; }
    .todo-checkbox { width: 16px; height: 16px; border: 2px solid #00d9ff; border-radius: 4px; cursor: pointer; flex-shrink: 0; margin-top: 2px; display: flex; align-items: center; justify-content: center; }
    .todo-checkbox.checked { background: #00d9ff; }
    .todo-checkbox.checked::after { content: '✓'; color: white; font-size: 12px; font-weight: bold; }
    .todo-text { flex: 1; }
    .todo-text.completed { text-decoration: line-through; color: #999; }
    .priority-badge { font-size: 10px; padding: 2px 6px; border-radius: 4px; font-weight: 600; }
    .priority-badge.urgent { background: #dc3545; color: white; }
    .priority-badge.high { background: #fd7e14; color: white; }
    .priority-badge.normal { background: #28a745; color: white; }
    .priority-badge.low { background: #6c757d; color: white; }
    .alert-item { background: #fff3cd; border-radius: 6px; padding: 8px; margin-top: 4px; }
    .alert-level-high { border-left: 4px solid #dc3545; }
    .alert-level-medium { border-left: 4px solid #ffc107; }
    .alert-level-low { border-left: 4px solid #17a2b8; }
    .alert-text { flex: 1; font-size: 13px; }
    .time-condition { font-size: 11px; color: #666; margin-top: 4px; }
    .no-data-message { text-align: center; padding: 40px; background: rgba(255,255,255,0.05); border-radius: 12px; margin: 20px 0; }
    .refresh-info { font-size: 12px; color: #666; text-align: center; padding: 10px; background: rgba(255,255,255,0.1); margin-top: 20px; border-radius: 8px; }
  </style>
</head>
<body>
  <div class="header">
    <h1>${this.defaultTitle}</h1>
    <div class="stats-bar">
      <div class="stat-item"><div class="stat-value" id="patientCount">0</div><div class="stat-label">患者总数</div></div>
      <div class="stat-item"><div class="stat-value" id="todoCount">0</div><div class="stat-label">待办事项</div></div>
      <div class="stat-item"><div class="stat-value" id="alertCount">0</div><div class="stat-label">注意事项</div></div>
    </div>
  </div>
  <div class="main-container">
    <div id="recordsContainer" class="records-grid">
      <div class="no-data-message"><h3>暂无台账数据</h3><p>请先通过 CLI 转写交接班音频生成台账记录</p></div>
    </div>
  </div>
  <div class="refresh-info" id="refreshInfo">最后更新: -- | 自动刷新间隔: ${this.defaultRefreshInterval}秒</div>
  <script>
    let handoverRecords = [];
    const refreshInterval = ${this.defaultRefreshInterval};

    async function loadRecords() {
      try {
        const response = await fetch('/api/records');
        if (response.ok) {
          handoverRecords = await response.json();
          renderRecords();
        }
      } catch (e) { console.error('加载失败:', e); }
    }

    function updateStats() {
      let p = 0, t = 0, a = 0;
      handoverRecords.forEach(r => {
        p += r.patients?.length || 0;
        r.patients?.forEach(pat => {
          t += pat.todos?.length || 0;
          a += pat.alerts?.length || 0;
        });
      });
      document.getElementById('patientCount').textContent = p;
      document.getElementById('todoCount').textContent = t;
      document.getElementById('alertCount').textContent = a;
    }

    function renderRecords() {
      const c = document.getElementById('recordsContainer');
      if (!handoverRecords.length) { c.innerHTML = '<div class="no-data-message"><h3>暂无台账数据</h3><p>请先通过 CLI 转写交接班音频生成台账记录</p></div>'; return; }
      c.innerHTML = handoverRecords.map(renderCard).join('');
    }

    function renderCard(r) {
      const sl = {morning:'早班',afternoon:'中班',night:'夜班'}[r.shiftType] || r.shiftType;
      const ns = []; if(r.handoverNurse) ns.push('交班: '+r.handoverNurse); if(r.receiverNurse) ns.push('接班: '+r.receiverNurse);
      const ni = ns.length ? '<div class="nurse-info">'+ns.join(' | ')+'</div>' : '';
      const conf = Math.round((r.confidence||0)*100);
      const ph = (r.patients||[]).map(renderPatient).join('');
      return '<div class="record-card"><div class="record-header"><div><div class="shift-info">'+r.shiftDate+' <span class="shift-badge '+r.shiftType+'">'+sl+'</span></div>'+ni+'</div><div class="confidence">置信度: '+conf+'%</div></div><div class="patients-section"><div class="section-title">患者信息</div>'+(ph||'<div style=color:#999>暂无</div>')+'</div></div>';
    }

    function renderPatient(p) {
      const st = (p.status||[]).map(s=>'<span class="status-tag '+s+'">'+{stable:'稳定',fever:'发热',observation:'观察中',critical:'危重',post_operation:'术后',consultation:'会诊中',isolation:'隔离',unknown:'未知'}[s]+'</span>').join('');
      const th = (p.todos||[]).map(t=>'<div class="todo-item"><div class="todo-checkbox'+(t.completed?' checked':'')+'"></div><div class="todo-text'+(t.completed?' completed':'')+'">'+esc(t.description||'')+'</div><span class="priority-badge '+(t.priority||'normal')+'">{urgent:"紧急",high:"高",normal:"普通",low:"低"}[t.priority]||"普通"}</span></div>').join('');
      const ah = (p.alerts||[]).map(a=>'<div class="alert-item alert-level-'+(a.level||'medium')+'"><div class="alert-text">'+esc(a.description||'')+'</div>'+(a.timeCondition?'<div class=time-condition>⏰ '+esc(a.timeCondition)+'</div>':'')+'</div>').join('');
      return '<div class=patient-item><div class=patient-header><span class=patient-id>'+esc(p.patientId||'未知')+'</span><span class=bed-number>'+esc(p.bedNumber||'未分床')+'</span></div>'+(st?'<div class=status-tags>'+st+'</div>':'')+(th?'<div class=todos-list><div class=section-title>待办</div>'+th+'</div>':'')+(ah?'<div class=alerts-list><div class=section-title>注意</div>'+ah+'</div>':'')+'</div>';
    }

    function esc(t) { return t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
    setInterval(loadRecords, refreshInterval * 1000);
    loadRecords();
  </script>
</body>
</html>`;
  }
}

/**
 * 创建仪表盘渲染器实例
 */
export function createDashboardRenderer(
  templatePath?: string,
  defaultTitle?: string,
  defaultRefreshInterval?: number
): DashboardRenderer {
  return new DashboardRenderer(templatePath, defaultTitle, defaultRefreshInterval);
}