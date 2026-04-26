/**
 * serve 命令处理器
 * 启动简易 HTTP 服务器提供实时值班大屏（支持 WebSocket 实时推送）
 */

import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import fs from 'fs';
import path from 'path';
import { StorageService } from '../../src/storage';
import { DashboardRenderer } from '../../src/dashboard/renderer';
import { HandoverRecord } from '../../src/types/handover';
import { logger } from '../../src/utils/logger';
import { configLoader } from '../../src/config';

interface ServeOptions {
  port: string | number;
  title?: string;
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
 * WebSocket 客户端管理
 */
const wsClients = new Set<WebSocket>();

/**
 * 广播消息到所有连接的 WebSocket 客户端
 */
function broadcast(message: object): void {
  const data = JSON.stringify(message);
  wsClients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  });
}

/**
 * 通知客户端有新台账
 */
function notifyNewRecord(record: HandoverRecord): void {
  broadcast({ type: 'new_record', data: record });
}

/**
 * 处理 serve 命令
 */
export async function handleServe(options: ServeOptions): Promise<void> {
  const config = configLoader.getConfig();
  const port = typeof options.port === 'string' ? parseInt(options.port, 10) : options.port || config.serverPort;
  const title = options.title || config.yaml.dashboardTitle;

  console.log(`${colors.cyan}🚀 启动值班大屏服务器...${colors.reset}\n`);
  logger.info('启动值班大屏服务器', { port, title });

  // 创建 HTTP 服务器
  const server = http.createServer(async (req, res) => {
    const url = req.url || '/';

    // 设置 CORS 头
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }

    try {
      // GET / - 返回完整 HTML 大屏
      if (url === '/' || url === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        const html = await getDashboardHtml(title);
        res.end(html);
        return;
      }

      // GET /api/records - 返回所有台账 JSON
      if (url === '/api/records') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        const storage = new StorageService(config.storagePath);
        const records = await storage.list();
        res.end(JSON.stringify(records));
        return;
      }

      // GET /api/records/latest - 返回最新一条
      if (url === '/api/records/latest') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        const storage = new StorageService(config.storagePath);
        const records = await storage.list();
        const latest = records.length > 0 ? records[0] : null;
        res.end(JSON.stringify(latest));
        return;
      }

      // GET /api/stats - 返回统计信息
      if (url === '/api/stats') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        const storage = new StorageService(config.storagePath);
        const records = await storage.list();

        const stats = {
          totalRecords: records.length,
          totalPatients: records.reduce((sum, r) => sum + (r.patients?.length || 0), 0),
          totalTodos: records.reduce((sum, r) =>
            sum + r.patients.reduce((pSum, p) => pSum + (p.todos?.length || 0), 0), 0),
          totalAlerts: records.reduce((sum, r) =>
            sum + r.patients.reduce((pSum, p) => pSum + (p.alerts?.length || 0), 0), 0),
          lastUpdate: records.length > 0 ? records[0].createdAt : null,
        };

        res.end(JSON.stringify(stats));
        return;
      }

      // 静态文件支持
      if (url.startsWith('/static/')) {
        const filePath = path.join(process.cwd(), url);
        if (fs.existsSync(filePath)) {
          const ext = path.extname(filePath);
          const contentTypes: Record<string, string> = {
            '.css': 'text/css',
            '.js': 'application/javascript',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.svg': 'image/svg+xml',
          };
          res.writeHead(200, { 'Content-Type': contentTypes[ext] || 'text/plain' });
          res.end(fs.readFileSync(filePath));
          return;
        }
      }

      // 404
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
    } catch (error: any) {
      console.error(`${colors.yellow}⚠️  请求处理错误: ${error.message}${colors.reset}`);
      logger.error('请求处理错误', { url, error: error.message });
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('500 Internal Server Error');
    }
  });

  // 创建 WebSocket 服务器
  const wss = new WebSocketServer({ server });

  // 处理 WebSocket 连接
  wss.on('connection', (ws: WebSocket) => {
    console.log(`${colors.green}🔌 WebSocket 客户端已连接${colors.reset}`);
    logger.info('WebSocket 客户端已连接');
    wsClients.add(ws);

    // 发送当前所有台账给新连接的客户端
    const storage = new StorageService(config.storagePath);
    storage.list().then((records) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'init', data: records }));
      }
    });

    ws.on('close', () => {
      console.log(`${colors.yellow}🔌 WebSocket 客户端已断开${colors.reset}`);
      logger.info('WebSocket 客户端已断开');
      wsClients.delete(ws);
    });

    ws.on('error', (error) => {
      console.error(`${colors.yellow}⚠️ WebSocket 错误: ${error.message}${colors.reset}`);
      logger.error('WebSocket 错误', { error: error.message });
      wsClients.delete(ws);
    });
  });

  // 监听 StorageService 的新记录事件（通过轮询）
  let lastRecordCount = 0;
  setInterval(async () => {
    try {
      const storage = new StorageService(config.storagePath);
      const records = await storage.list();
      if (records.length > lastRecordCount && lastRecordCount > 0) {
        // 有新记录，通知所有客户端
        notifyNewRecord(records[0]);
        console.log(`${colors.cyan}📡 推送新台账到 ${wsClients.size} 个客户端${colors.reset}`);
        logger.info('推送新台账到客户端', { clientCount: wsClients.size });
      }
      lastRecordCount = records.length;
    } catch {
      // 忽略轮询错误
    }
  }, 5000);

  // 启动服务器
  server.listen(port, () => {
    console.log(`${colors.green}✅ 服务器启动成功${colors.reset}`);
    console.log(`${colors.cyan}🌐 大屏地址: http://localhost:${port}${colors.reset}`);
    console.log(`${colors.cyan}📊 API 端点:`);
    console.log(`   - GET /                    - 值班大屏 HTML`);
    console.log(`   - GET /api/records         - 所有台账 JSON`);
    console.log(`   - GET /api/records/latest  - 最新台账`);
    console.log(`   - GET /api/stats           - 统计信息`);
    console.log(`${colors.cyan}🔌 WebSocket 端点: ws://localhost:${port}/ws${colors.reset}`);
    console.log(`\n${colors.yellow}按 Ctrl+C 停止服务器${colors.reset}\n`);
    logger.info('服务器启动成功', { port, title });
  });

  server.on('error', (error: any) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`${colors.red}❌ 端口 ${port} 已被占用${colors.reset}`);
      console.error(`${colors.yellow}💡 提示: 请使用 --port 选项指定其他端口${colors.reset}`);
      logger.error('服务器启动失败：端口被占用', { port, error: error.message });
    } else {
      console.error(`${colors.red}❌ 服务器错误: ${error.message}${colors.reset}`);
      logger.error('服务器错误', { error: error.message });
    }
    process.exit(1);
  });

  // 处理进程退出
  process.on('SIGINT', () => {
    console.log(`\n${colors.yellow}正在关闭服务器...${colors.reset}`);
    logger.info('收到 SIGINT 信号，正在关闭服务器');
    wss.close();
    server.close(() => {
      console.log(`${colors.green}✅ 服务器已关闭${colors.reset}`);
      logger.info('服务器已关闭');
      process.exit(0);
    });
  });
}

/**
 * 获取大屏 HTML
 */
async function getDashboardHtml(title: string): Promise<string> {
  const dashboardConfig = configLoader.getConfig();
  const storage = new StorageService(dashboardConfig.storagePath);
  const records = await storage.list();
  const renderer = new DashboardRenderer();

  // 生成内联 HTML（包含完整 CSS 和 JS）
  const dashboardHtml = renderer.render(records);

  // 如果 renderer 返回的是完整 HTML，直接使用
  if (dashboardHtml.includes('<!DOCTYPE') || dashboardHtml.includes('<html')) {
    return dashboardHtml;
  }

  // 否则包装成完整 HTML
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      margin: 0;
      padding: 20px;
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
      color: #e2e8f0;
      min-height: 100vh;
    }
    .container { max-width: 1600px; margin: 0 auto; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 20px 0;
      border-bottom: 2px solid #334155;
      margin-bottom: 30px;
    }
    h1 { color: #38bdf8; margin: 0; font-size: 2rem; }
    .connection-status {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
    }
    .status-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: #94a3b8;
    }
    .status-dot.connected { background: #22c55e; box-shadow: 0 0 8px #22c55e; }
    .stats-bar {
      display: flex;
      gap: 30px;
      margin-bottom: 30px;
      padding: 15px 20px;
      background: rgba(30, 41, 59, 0.8);
      border-radius: 12px;
    }
    .stat-item { text-align: center; }
    .stat-value { font-size: 2rem; font-weight: bold; color: #38bdf8; }
    .stat-label { font-size: 0.875rem; color: #94a3b8; }
    .records { display: grid; grid-template-columns: repeat(auto-fill, minmax(400px, 1fr)); gap: 20px; }
    .record-card {
      background: linear-gradient(145deg, #1e293b 0%, #334155 100%);
      border-radius: 16px;
      padding: 24px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
      transition: transform 0.2s, box-shadow 0.2s;
    }
    .record-card:hover {
      transform: translateY(-4px);
      box-shadow: 0 8px 30px rgba(0, 0, 0, 0.4);
    }
    .record-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 15px;
      padding-bottom: 15px;
      border-bottom: 1px solid #475569;
    }
    .shift-info { font-size: 1.25rem; font-weight: 600; color: #f1f5f9; }
    .confidence { font-size: 0.875rem; color: #94a3b8; }
    .department-badge {
      display: inline-block;
      padding: 4px 12px;
      background: #0ea5e9;
      border-radius: 20px;
      font-size: 0.875rem;
      color: white;
    }
    .patient-list { list-style: none; padding: 0; margin: 0; }
    .patient-item {
      padding: 12px;
      margin: 8px 0;
      background: rgba(51, 65, 85, 0.5);
      border-radius: 8px;
      border-left: 4px solid #38bdf8;
    }
    .patient-name { font-weight: 600; color: #f1f5f9; margin-bottom: 4px; }
    .patient-info { font-size: 0.875rem; color: #94a3b8; }
    .status-tags { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
    .status { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 12px; font-weight: 500; }
    .status-stable { background: #166534; color: #bbf7d0; }
    .status-fever { background: #991b1b; color: #fecaca; }
    .status-observation { background: #854d0e; color: #fef08a; }
    .status-critical { background: #dc2626; color: #ffffff; }
    .empty {
      text-align: center;
      color: #94a3b8;
      padding: 60px 40px;
      background: rgba(30, 41, 59, 0.6);
      border-radius: 16px;
      grid-column: 1 / -1;
    }
    .empty-icon { font-size: 4rem; margin-bottom: 20px; }
    .new-record-indicator {
      position: fixed;
      top: 20px;
      right: 20px;
      padding: 12px 24px;
      background: #22c55e;
      color: white;
      border-radius: 8px;
      font-weight: 600;
      opacity: 0;
      transform: translateX(100px);
      transition: all 0.3s ease;
      z-index: 1000;
    }
    .new-record-indicator.show { opacity: 1; transform: translateX(0); }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${title}</h1>
      <div class="connection-status">
        <span class="status-dot" id="wsStatus"></span>
        <span id="wsStatusText">连接中...</span>
      </div>
    </div>

    <div class="stats-bar">
      <div class="stat-item">
        <div class="stat-value" id="statRecords">0</div>
        <div class="stat-label">台账总数</div>
      </div>
      <div class="stat-item">
        <div class="stat-value" id="statPatients">0</div>
        <div class="stat-label">患者总数</div>
      </div>
      <div class="stat-item">
        <div class="stat-value" id="statTodos">0</div>
        <div class="stat-label">待办事项</div>
      </div>
      <div class="stat-item">
        <div class="stat-value" id="statAlerts">0</div>
        <div class="stat-label">注意事项</div>
      </div>
    </div>

    <div id="records" class="records">
      <div class="empty">
        <div class="empty-icon">📋</div>
        <div>暂无台账记录</div>
        <div style="margin-top: 10px; font-size: 0.875rem;">提示：使用 shift-handover transcribe &lt;音频文件&gt; 生成台账</div>
      </div>
    </div>
  </div>

  <div class="new-record-indicator" id="newRecordIndicator">📢 新台账已更新</div>

  <script>
    let ws = null;
    let records = [];

    function connectWebSocket() {
      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = protocol + '//' + location.host + '/ws';

      try {
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
          document.getElementById('wsStatus').classList.add('connected');
          document.getElementById('wsStatusText').textContent = '实时连接中';
        };

        ws.onclose = () => {
          document.getElementById('wsStatus').classList.remove('connected');
          document.getElementById('wsStatusText').textContent = '连接断开，重连中...';
          setTimeout(connectWebSocket, 3000);
        };

        ws.onerror = () => {
          document.getElementById('wsStatusText').textContent = '连接异常';
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'init' || msg.type === 'new_record') {
              if (msg.type === 'init') {
                records = msg.data || [];
              } else {
                records.unshift(msg.data);
                showNewRecordIndicator();
              }
              renderRecords();
              updateStats();
            }
          } catch (e) {
            console.error('消息解析失败:', e);
          }
        };
      } catch (e) {
        console.error('WebSocket 连接失败:', e);
        setTimeout(connectWebSocket, 3000);
      }
    }

    function showNewRecordIndicator() {
      const indicator = document.getElementById('newRecordIndicator');
      indicator.classList.add('show');
      setTimeout(() => indicator.classList.remove('show'), 3000);
    }

    function renderRecords() {
      const container = document.getElementById('records');

      if (!records || records.length === 0) {
        container.innerHTML = \`
          <div class="empty">
            <div class="empty-icon">📋</div>
            <div>暂无台账记录</div>
            <div style="margin-top: 10px; font-size: 0.875rem;">提示：使用 shift-handover transcribe &lt;音频文件&gt; 生成台账</div>
          </div>\`;
        return;
      }

      container.innerHTML = records.map(record => \`
        <div class="record-card">
          <div class="record-header">
            <div>
              <div class="shift-info">\${record.shiftDate || ''} \${getShiftLabel(record.shiftType)}</div>
              <div style="margin-top: 4px;">
                <span class="department-badge">\${record.department || '未知科室'}</span>
                <span class="confidence">置信度: \${((record.confidence || 0) * 100).toFixed(1)}%</span>
              </div>
            </div>
          </div>
          <ul class="patient-list">
            \${(record.patients || []).map(p => \`
              <li class="patient-item">
                <div class="patient-name">\${p.bedNumber || ''}\${p.name || p.patientId || '未知患者'}</div>
                <div class="patient-info">\${p.patientId ? 'ID: ' + p.patientId : ''}</div>
                <div class="status-tags">
                  \${(p.status || []).map(s => \`<span class="status status-\${s.toLowerCase()}">\${s}</span>\`).join('')}
                </div>
                \${(p.todos || []).length > 0 ? \`
                  <div style="margin-top: 8px; font-size: 0.875rem; color: #f59e0b;">
                    📝 \${p.todos.length} 项待办
                  </div>\` : ''}
                \${(p.alerts || []).length > 0 ? \`
                  <div style="margin-top: 4px; font-size: 0.875rem; color: #ef4444;">
                    ⚠️ \${p.alerts.length} 项注意事项
                  </div>\` : ''}
              </li>
            \`).join('')}
          </ul>
        </div>
      \`).join('');
    }

    function getShiftLabel(type) {
      const labels = { morning: '🌅 早班', afternoon: '☀️ 中班', night: '🌙 夜班' };
      return labels[type] || type || '';
    }

    function updateStats() {
      const totalPatients = records.reduce((sum, r) => sum + (r.patients?.length || 0), 0);
      const totalTodos = records.reduce((sum, r) =>
        sum + r.patients.reduce((pSum, p) => pSum + (p.todos?.length || 0), 0), 0);
      const totalAlerts = records.reduce((sum, r) =>
        sum + r.patients.reduce((pSum, p) => pSum + (p.alerts?.length || 0), 0), 0);

      document.getElementById('statRecords').textContent = records.length;
      document.getElementById('statPatients').textContent = totalPatients;
      document.getElementById('statTodos').textContent = totalTodos;
      document.getElementById('statAlerts').textContent = totalAlerts;
    }

    // 启动 WebSocket 连接
    connectWebSocket();
  </script>
</body>
</html>`;
}

export default handleServe;