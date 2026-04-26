# 护理交接班台账生成器

输入护士交接班语音，输出结构化台账 JSON + 值班大屏 HTML，解决交接班信息散落、记录补写耗时的问题。

## 目录

- [核心功能](#核心功能)
- [技术栈](#技术栈)
- [前置要求](#前置要求)
- [安装](#安装)
- [使用方法](#使用方法)
- [配置](#配置)
- [项目结构](#项目结构)
- [API 参考](#api-参考)
- [数据样本](#数据样本)
- [故障排除](#故障排除)

## 核心功能

- **语音转文字**：支持 Whisper API（云端）和 whisper.cpp（本地离线）
- **智能提取**：使用 nodejieba 中文分词 + 正则规则提取患者ID、床号、状态、待办、注意事项
- **台账存储**：JSONL 格式持久化，支持按日期、科室查询
- **值班大屏**：生成独立 HTML（无外部依赖），支持内网大屏展示
- **CLI 工具**：transcribe / export / serve / interactive 多命令支持

## 技术栈

- TypeScript + Node.js
- OpenAI Whisper API / whisper.cpp 本地推理
- nodejieba 中文分词
- commander.js CLI 框架
- 内置 HTTP 服务器 + WebSocket

## 前置要求

- **Node.js**: >= 18.0.0（建议使用 LTS 版本）
- **ffmpeg**: 用于音频格式转换（可选，仅本地 whisper.cpp 模式需要）
- **whisper.cpp**: 本地离线推理可选安装（若使用 OpenAI API 则无需安装）

检查版本：

```bash
node --version   # 应 >= 18.0.0
ffmpeg -version  # 可选
```

## 安装

```bash
# 全局安装（推荐）
npm install -g shift-handover

# 安装后即可在任意目录使用 shift-handover 命令
shift-handover --help

# 或本地运行
npm install
npm run build
node dist/cli.js --help
```

### 全局安装说明

全局安装后，`shift-handover` 命令会添加到系统 PATH，可直接在终端调用：

- `shift-handover transcribe <audioFile>` - 转写音频
- `shift-handover export --date YYYY-MM-DD` - 导出台账
- `shift-handover serve --port 8080` - 启动大屏服务
- `shift-handover interactive` - 交互模式

若全局安装后命令不可用，尝试重新打开终端窗口。

## 使用方法

### 转写音频文件

```bash
# 转写单个音频文件
shift-handover transcribe audio.wav

# 指定输出格式
shift-handover transcribe audio.wav --format json

# 指定输出文件
shift-handover transcribe audio.wav --output result.jsonl
```

### 批量处理音频目录

```bash
# 批量处理目录下所有音频文件（按文件名排序）
shift-handover transcribe ./audio_files/

# 批量处理并指定输出格式
shift-handover transcribe ./audio_files/ --format json

# 批量处理结果汇总输出到 batch_YYYY-MM-DDTHH-MM-SS.jsonl
# 控制台显示进度条和统计摘要：
#   成功: 8
#   失败: 2
#   总计: 10
```

**批量处理特性**：

- 自动扫描目录中的音频文件（支持 mp3/wav/m4a/ogg/webm/mp4/mpeg/flac/aac）
- 按文件名排序后依次处理
- ASCII 进度条实时显示处理进度
- 失败文件单独记录错误原因
- 批量结果输出到带时间戳的 JSONL 文件（如 `data/batch_2024-04-22T18-30-00.jsonl`）

**输出示例（批量处理摘要）**：

```
═══════════════════════════════════════════════════════════════
📊 批量处理完成
═══════════════════════════════════════════════════════════════
  成功: 8
  失败: 2
  总计: 10

失败文件：
  ✗ audio_corrupt.wav: 音频文件验证失败
  ✗ audio_large.mp3: 音频文件超过 25MB 限制
═══════════════════════════════════════════════════════════════

💾 批量台账已保存到: data/batch_2024-04-22T18-30-00.jsonl
   共 8 条记录
```

### 导出台账

```bash
# 按日期导出
shift-handover export --date 2024-04-22

# 导出为 HTML 大屏
shift-handover export --date 2024-04-22 --format html --output dashboard.html

# 按科室导出
shift-handover export --department 内科
```

### 启动值班大屏服务

```bash
# 启动 HTTP 服务（默认端口 8080）
shift-handover serve

# 指定端口
shift-handover serve --port 3000
```

### 交互式模式

```bash
# 启动交互式 REPL
shift-handover interactive

# 命令别名
shift-handover i
```

## 配置

在 `.env` 文件中设置：

```
OPENAI_API_KEY=sk-xxx          # OpenAI API 密钥（可选）
WHISPER_MODEL=whisper-1        # Whisper 模型版本
```

若未设置 `OPENAI_API_KEY`，将自动切换到本地 whisper.cpp 模式（需安装 ffmpeg 和 whisper.cpp）。

## 项目结构

```
shift-handover/
├── bin/                    # CLI 入口
│   ├── cli.ts
│   └── commands/           # 子命令
├── src/
│   ├── audio/              # 音频处理
│   ├── config/             # 配置加载
│   ├── dashboard/          # HTML 大屏渲染
│   ├── extraction/          # 文本提取引擎
│   ├── models/              # 数据模型
│   ├── storage/            # 存储服务
│   ├── types/              # TypeScript 接口
│   └── utils/              # 工具函数
├── data/
│   └── samples/            # 模拟样本数据
├── templates/              # HTML 模板
└── README.md
```

## API 参考

### CLI 命令

| 命令 | 别名 | 说明 |
|------|------|------|
| `transcribe <file>` | `t` | 转写音频文件 |
| `export [options]` | `e` | 导出台账 |
| `serve [options]` | `s` | 启动大屏服务 |
| `interactive` | `i` | 交互式模式 |
| `diff [options]` | `d` | 台账对比 |

### transcribe 命令详解

```bash
# 基本用法
shift-handover transcribe audio.wav

# 指定输出格式（json 或 table）
shift-handover transcribe audio.wav --format json
shift-handover transcribe audio.wav --format table

# 指定输出文件（默认追加到 data/records.jsonl）
shift-handover transcribe audio.wav --output my_records.jsonl

# 批量处理目录（处理目录下所有音频文件）
shift-handover transcribe ./audio_files/

# 指定 Whisper 模型（默认 whisper-1）
shift-handover transcribe audio.wav --model whisper-1
```

**输出示例（table 格式）**：

```
✓ 转写完成
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
患者 ID: P1001    床号: 03    科室: 内科
状态: [发热] [观察中]
待办: 2 项
  1. [高] 18:00 前完成退热药服用
  2. [中] 明晨空腹血糖检测
注意事项: 3 项
  ⚠ 过敏史：青霉素
  ⚠ 隔离类型：接触隔离
  ⚠ 管道：保留导尿管
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
置信度: 87%    记录ID: a1b2c3d4-e5f6-7890-abcd-ef1234567890
保存位置: data/records.jsonl
```

**输出示例（json 格式）**：

```json
{
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "patientId": "P1001",
  "bedNumber": "03",
  "department": "内科",
  "status": ["发热", "观察中"],
  "todos": [
    { "content": "18:00 前完成退热药服用", "priority": "high" },
    { "content": "明晨空腹血糖检测", "priority": "medium" }
  ],
  "alerts": [
    { "type": "allergy", "content": "青霉素" },
    { "type": "isolation", "content": "接触隔离" },
    { "type": "pipeline", "content": "保留导尿管" }
  ],
  "confidence": 0.87,
  "createdAt": "2024-04-22T18:30:00.000Z"
}
```

### export 命令详解

```bash
# 按日期导出（默认 JSONL 格式）
shift-handover export --date 2024-04-22

# 导出为 HTML 大屏
shift-handover export --date 2024-04-22 --format html --output dashboard.html

# 导出所有记录
shift-handover export --format json --output all_records.json

# 按科室导出
shift-handover export --department 内科 --format html

# 组合过滤
shift-handover export --date 2024-04-22 --department 内科 --format json
```

### serve 命令详解

```bash
# 启动服务（默认端口 8080）
shift-handover serve

# 指定端口
shift-handover serve --port 3000

# 自定义大屏标题
shift-handover serve --title "内科值班大屏"

# 指定刷新间隔（秒）
shift-handover serve --refresh 30
```

服务启动后可访问：
- `http://localhost:8080/` - 值班大屏首页
- `http://localhost:8080/api/records` - 所有台账 JSON
- `http://localhost:8080/api/records/latest` - 最新一条台账

### interactive 命令详解

交互式 REPL 模式，支持连续处理多个音频文件：

```bash
shift-handover interactive
# 或使用别名
shift-handover i
```

交互流程：

```
欢迎使用护理交接班台账生成器
输入 q 退出，输入 h 获取帮助

请输入音频文件路径: audio001.wav
✓ 正在转写 audio001.wav...
✓ 转写完成，正在提取字段...
✓ 台账已保存

患者ID: P1001 | 床号: 03 | 状态: 发热,观察中
待办: 2项 | 注意事项: 3项 | 置信度: 87%

请输入音频文件路径: audio002.wav
...
```

未识别字段时系统会提示补录：

```
以下字段未自动识别：
- 患者ID: 未识别
- 床号: 未识别

是否补充？ (y/n): y
请输入患者ID: P1002
请输入床号: 05
✓ 字段已补充，台账已保存
```

### diff 命令详解

对比两个台账版本，如同科室连续两天交班，输出新增患者、已出院患者、状态变化患者：

```bash
# 对比两天台账（必需参数）
shift-handover diff --before 2024-04-20 --after 2024-04-21

# 按科室对比
shift-handover diff --before 2024-04-20 --after 2024-04-21 --department 内科

# 导出为 JSON
shift-handover diff --before 2024-04-20 --after 2024-04-21 --format json --output diff.json

# 使用别名
shift-handover d --before 2024-04-20 --after 2024-04-21
```

**输出示例（table 格式）**：

```
🔍 开始台账对比...

✅ 找到对比数据
   之前: 2024-04-20 (2条记录, 5名患者)
   之后: 2024-04-21 (2条记录, 6名患者)

📊 台账对比结果
对比时间: 2024-04-21T10:30:00.000Z

✅ 新增患者 (1人)
   床号: 15 | ID: P1006 | 状态: 稳定

❌ 出院患者 (1人)
   床号: 08 | ID: P1003 | 最后状态: 稳定

🔄 状态变化 (2人)
   床号: 03 | ID: P1001
   之前: 发热 → 稳定
   床号: 12 | ID: P1005
   之前: 观察 → 发热

📝 新增待办 (3项)
   床号: 03 | 患者: P1001 | 高 | 明日复查血常规
   床号: 07 | 患者: P1002 | 紧急 | 16:00前给药
   床号: 15 | 患者: P1006 | 普通 | 入院评估

--- 汇总 ---
新增患者: 1人
出院患者: 1人
状态变化: 2人
新增待办: 3项
```

### 选项

- `--format json|html` - 输出格式
- `--output <path>` - 输出文件路径
- `--date <date>` - 按日期过滤（YYYY-MM-DD）
- `--department <name>` - 按科室过滤
- `--port <port>` - HTTP 服务端口
- `--title <title>` - 大屏标题
- `--refresh <seconds>` - 自动刷新间隔
- `--model <model>` - Whisper 模型版本

## 数据样本

参考 `data/samples/` 目录下的模拟数据，了解台账格式和提取效果。

### HTML 值班大屏效果预览

```
╔══════════════════════════════════════════════════════════════════════════════╗
║                      内科值班大屏 - 2024-04-22 18:30                          ║
╠══════════════════════════════════════════════════════════════════════════════╣
║  患者总数: 3    待办总数: 5    注意事项: 8                    刷新: 30秒    ║
╠══════════════════════════════════════════════════════════════════════════════╣
║                                                                              ║
║  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐              ║
║  │ P1001 床号:03   │  │ P1002 床号:07   │  │ P1003 床号:12   │              ║
║  │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │  │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │  │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │              ║
║  │ 状态: 🔴 发热   │  │ 状态: 🟢 稳定   │  │ 状态: 🟡 特殊   │              ║
║  │       观察中    │  │                 │  │       术后恢复  │              ║
║  │                 │  │                 │  │                 │              ║
║  │ 待办:           │  │ 待办:           │  │ 待办:           │              ║
║  │ ☑ 18:00退热药  │  │ ☐ 明晨血糖检测  │  │ ☐ 伤口换药     │              ║
║  │ ☐ 血常规复查   │  │ ☐ 记录出入量    │  │ ☐ 协助下床活动  │              ║
║  │                 │  │                 │  │                 │              ║
║  │ ⚠ 过敏:青霉素  │  │ ⚠ 隔离:接触隔离 │  │ ⚠ 管道:导尿管  │              ║
║  │ ⚠ 管道:导尿管  │  │ ⚠ 跌倒风险     │  │                 │              ║
║  └─────────────────┘  └─────────────────┘  └─────────────────┘              ║
║                                                                              ║
║  ───────────────────────────────────────────────────────────────────────────  ║
║  最后更新: 2024-04-22 18:30:15                              🔄 自动刷新中    ║
╚══════════════════════════════════════════════════════════════════════════════╝

颜色说明: 🔴 红色=发热/危急  🟢 绿色=稳定  🟡 黄色=特殊/观察  🔵 蓝色=常规
```

### 样本数据说明

`data/samples/` 目录包含以下模拟数据（脱敏处理）：

| 文件 | 场景 | 患者数 | 特点 |
|------|------|--------|------|
| `sample_001.json` | 正常交班 | 2 | 常规交接，状态稳定 |
| `sample_002.json` | 会诊患者 | 1 | 多待办事项，注意事项多 |
| `sample_003.json` | 紧急情况 | 3 | 包含发热、特殊状态 |

每个样本文件包含：

```json
{
  "id": "sample_001",
  "scenario": "正常交班",
  "rawText": "（模拟转写文本）",
  "expectedOutput": {
    "records": [
      {
        "patientId": "P1001",
        "bedNumber": "03",
        "status": ["稳定"],
        "todos": [...],
        "alerts": [...]
      }
    ]
  }
}
```

使用样本数据测试：

```bash
# 测试样本转写效果
shift-handover transcribe data/samples/audio_001.wav

# 或直接导入样本台账
cat data/samples/sample_001.json | shift-handover import
```

## 故障排除

### 常见问题

#### 1. Whisper API 报错

**症状**：`Error: OpenAI API error` 或 `401 Unauthorized`

**解决方案**：
- 检查 `.env` 文件中 `OPENAI_API_KEY` 是否正确设置
- 确认 API Key 有额度且未过期
- 确认网络可以访问 OpenAI API（可尝试 `curl https://api.openai.com`）

```bash
# 测试 API Key 是否有效
curl -H "Authorization: Bearer $OPENAI_API_KEY" \
  https://api.openai.com/v1/models
```

#### 2. 本地模式 whisper.cpp 无法运行

**症状**：`whisper.cpp not found` 或 `ffmpeg not found`

**解决方案**：
- 确认已安装 ffmpeg 并加入 PATH：`ffmpeg -version`
- 确认 whisper.cpp 已编译安装：
  ```bash
  # 克隆并编译 whisper.cpp
  git clone https://github.com/ggerganov/whisper.cpp.git
  cd whisper.cpp
  make
  # 下载模型
  bash models/download.sh base
  ```
- 将 whisper.cpp 添加到 PATH 或在 `.env` 中指定路径：
  ```
  WHISPER_CPP_PATH=/path/to/whisper.cpp
  ```

#### 3. 中文识别效果差

**症状**：提取的字段不准确或大量未识别

**解决方案**：
- 使用普通话清晰录音，避免多人同时说话
- 音频质量不低于 16kHz 采样率
- 减少背景噪音
- 在文本中出现患者 ID 时尽量包含 "患者" 或 "P" 前缀
- 床号建议包含 "床" 字，如 "3床" 或 "03床"

#### 4. 命令显示 "command not found"

**症状**：全局安装后 `shift-handover` 命令不可用

**解决方案**：
- 重新打开终端窗口
- 检查 npm 全局 bin 目录是否在 PATH 中：
  ```bash
  npm bin -g  # 查看全局 bin 路径
  echo $PATH  # 确认该路径在 PATH 中
  ```
- 尝试本地运行：
  ```bash
  npm run build
  node dist/cli.js --help
  ```

#### 5. 端口被占用

**症状**：`EADDRINUSE: address already in use`

**解决方案**：
- 使用 `--port` 指定其他端口：
  ```bash
  shift-handover serve --port 3000
  ```
- 查找占用端口的进程并结束：
  ```bash
  # Windows
  netstat -ano | findstr :8080
  taskkill /PID <pid> /F

  # macOS/Linux
  lsof -i :8080
  kill -9 <pid>
  ```

#### 6. 音频文件格式不支持

**症状**：`Unsupported audio format`

**支持的格式**：mp3, wav, m4a, ogg, webm

**解决方案**：
- 使用 ffmpeg 转换格式：
  ```bash
  ffmpeg -i input.mp4 -vn -acodec mp3 output.mp3
  ffmpeg -i input.avi -vn -acodec wav output.wav
  ```
- 确保文件大小不超过 25MB

#### 7. JSONL 记录查询为空

**症状**：`shift-handover export --date 2024-04-22` 返回空结果

**解决方案**：
- 确认记录已保存（转写时查看输出中的保存位置）
- 检查 `data/records.jsonl` 文件是否存在
- 使用 `shift-handover export` 不带日期参数查看所有记录
- 日期格式需为 `YYYY-MM-DD`，如 `--date 2024-04-22`

#### 8. HTML 大屏无法刷新

**症状**：大屏数据不更新或显示 "连接失败"

**解决方案**：
- 确认 serve 服务正在运行
- 检查浏览器控制台是否有 WebSocket 连接错误
- 确认防火墙允许 WebSocket 连接
- 尝试刷新间隔设置为更长的值：`--refresh 60`

### 错误代码

| 代码 | 含义 | 解决方案 |
|------|------|----------|
| `E001` | API Key 未设置 | 设置 `OPENAI_API_KEY` 或使用本地模式 |
| `E002` | 音频文件不存在 | 检查文件路径是否正确 |
| `E003` | 音频格式不支持 | 转换为 mp3/wav/m4a/ogg 格式 |
| `E004` | 音频文件过大 | 文件需小于 25MB |
| `E005` | Whisper API 超时 | 尝试更小的音频文件或检查网络 |
| `E006` | 文件写入失败 | 检查 `data/` 目录写入权限 |
| `E007` | JSONL 解析错误 | 检查 `records.jsonl` 是否有损坏行 |

## 许可证

MIT License

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
