# Nursing Shift Handover Ledger Generator

Input nurse shift handover audio, output structured ledger JSON + shift dashboard HTML. Solves the problem of scattered shift handover information and time-consuming record completion.

## Table of Contents

- [Core Features](#core-features)
- [Tech Stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Usage](#usage)
- [Configuration](#configuration)
- [Project Structure](#project-structure)
- [API Reference](#api-reference)
- [Sample Data](#sample-data)
- [Troubleshooting](#troubleshooting)

## Core Features

- **Speech-to-Text**: Supports Whisper API (cloud) and whisper.cpp (local offline)
- **Intelligent Extraction**: Uses nodejieba Chinese word segmentation + regex rules to extract patient ID, bed number, status, todos, and precautions
- **Ledger Storage**: JSONL format persistence, supports querying by date and department
- **Shift Dashboard**: Generates standalone HTML (no external dependencies), supports intranet dashboard display
- **CLI Tools**: transcribe / export / serve / interactive multi-command support

## Tech Stack

- TypeScript + Node.js
- OpenAI Whisper API / whisper.cpp local inference
- nodejieba Chinese word segmentation
- commander.js CLI framework
- Built-in HTTP server + WebSocket

## Prerequisites

- **Node.js**: >= 18.0.0 (LTS version recommended)
- **ffmpeg**: Used for audio format conversion (optional, only required for local whisper.cpp mode)
- **whisper.cpp**: Optional local offline inference (not needed if using OpenAI API)

Check versions:

```bash
node --version   # should be >= 18.0.0
ffmpeg -version  # optional
```

## Installation

```bash
# Global installation (recommended)
npm install -g shift-handover

# After installation, you can use shift-handover command in any directory
shift-handover --help

# Or run locally
npm install
npm run build
node dist/cli.js --help
```

### Global Installation Note

After global installation, `shift-handover` command is added to system PATH and can be called directly in terminal:

- `shift-handover transcribe <audioFile>` - Transcribe audio
- `shift-handover export --date YYYY-MM-DD` - Export ledger
- `shift-handover serve --port 8080` - Start dashboard service
- `shift-handover interactive` - Interactive mode

If command is not available after global installation, try reopening the terminal window.

## Usage

### Transcribe Audio File

```bash
# Transcribe a single audio file
shift-handover transcribe audio.wav

# Specify output format
shift-handover transcribe audio.wav --format json

# Specify output file
shift-handover transcribe audio.wav --output result.jsonl
```

### Batch Process Audio Directory

```bash
# Batch process all audio files in directory (sorted by filename)
shift-handover transcribe ./audio_files/

# Batch process and specify output format
shift-handover transcribe ./audio_files/ --format json

# Batch process results aggregated to batch_YYYY-MM-DDTHH-MM-SS.jsonl
# Console displays progress bar and summary:
#   Success: 8
#   Failed: 2
#   Total: 10
```

**Batch Processing Features**:

- Auto-scan audio files in directory (supports mp3/wav/m4a/ogg/webm/mp4/mpeg/flac/aac)
- Process in filename sorted order
- ASCII progress bar shows real-time processing progress
- Failed files record error reasons separately
- Batch results output to timestamped JSONL file (e.g., `data/batch_2024-04-22T18-30-00.jsonl`)

**Output Example (Batch Processing Summary)**:

```
═══════════════════════════════════════════════════════════════
📊 Batch Processing Complete
═══════════════════════════════════════════════════════════════
  Success: 8
  Failed: 2
  Total: 10

Failed Files:
  ✗ audio_corrupt.wav: Audio file validation failed
  ✗ audio_large.mp3: Audio file exceeds 25MB limit
═══════════════════════════════════════════════════════════════

💾 Batch ledger saved to: data/batch_2024-04-22T18-30-00.jsonl
   Total 8 records
```

### Export Ledger

```bash
# Export by date
shift-handover export --date 2024-04-22

# Export as HTML dashboard
shift-handover export --date 2024-04-22 --format html --output dashboard.html

# Export by department
shift-handover export --department Internal Medicine
```

### Start Shift Dashboard Service

```bash
# Start HTTP service (default port 8080)
shift-handover serve

# Specify port
shift-handover serve --port 3000
```

### Interactive Mode

```bash
# Start interactive REPL
shift-handover interactive

# Command alias
shift-handover i
```

## Configuration

Set in `.env` file:

```
OPENAI_API_KEY=sk-xxx          # OpenAI API key (optional)
WHISPER_MODEL=whisper-1        # Whisper model version
```

If `OPENAI_API_KEY` is not set, it automatically switches to local whisper.cpp mode (requires ffmpeg and whisper.cpp installation).

## Project Structure

```
shift-handover/
├── bin/                    # CLI entry point
│   ├── cli.ts
│   └── commands/           # Subcommands
├── src/
│   ├── audio/              # Audio processing
│   ├── config/             # Configuration loading
│   ├── dashboard/          # HTML dashboard rendering
│   ├── extraction/         # Text extraction engine
│   ├── models/             # Data models
│   ├── storage/            # Storage service
│   ├── types/              # TypeScript interfaces
│   └── utils/              # Utility functions
├── data/
│   └── samples/            # Mock sample data
├── templates/              # HTML templates
└── README.md
```

## API Reference

### CLI Commands

| Command | Alias | Description |
|---------|-------|-------------|
| `transcribe <file>` | `t` | Transcribe audio file |
| `export [options]` | `e` | Export ledger |
| `serve [options]` | `s` | Start dashboard service |
| `interactive` | `i` | Interactive mode |
| `diff [options]` | `d` | Ledger comparison |

### transcribe Command Details

```bash
# Basic usage
shift-handover transcribe audio.wav

# Specify output format (json or table)
shift-handover transcribe audio.wav --format json
shift-handover transcribe audio.wav --format table

# Specify output file (default appends to data/records.jsonl)
shift-handover transcribe audio.wav --output my_records.jsonl

# Batch process directory (processes all audio files in directory)
shift-handover transcribe ./audio_files/

# Specify Whisper model (default whisper-1)
shift-handover transcribe audio.wav --model whisper-1
```

**Output Example (table format)**:

```
✓ Transcription complete
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Patient ID: P1001    Bed: 03    Department: Internal Medicine
Status: [Fever] [Under Observation]
Todos: 2 items
  1. [High] Complete antipyretic by 18:00
  2. [Medium] Fasting blood glucose test tomorrow morning
Precautions: 3 items
  ⚠ Allergy: Penicillin
  ⚠ Isolation Type: Contact Isolation
  ⚠ Pipeline: Indwelling Catheter
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Confidence: 87%    Record ID: a1b2c3d4-e5f6-7890-abcd-ef1234567890
Save Location: data/records.jsonl
```

**Output Example (json format)**:

```json
{
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "patientId": "P1001",
  "bedNumber": "03",
  "department": "Internal Medicine",
  "status": ["Fever", "Under Observation"],
  "todos": [
    { "content": "Complete antipyretic by 18:00", "priority": "high" },
    { "content": "Fasting blood glucose test tomorrow morning", "priority": "medium" }
  ],
  "alerts": [
    { "type": "allergy", "content": "Penicillin" },
    { "type": "isolation", "content": "Contact Isolation" },
    { "type": "pipeline", "content": "Indwelling Catheter" }
  ],
  "confidence": 0.87,
  "createdAt": "2024-04-22T18:30:00.000Z"
}
```

### export Command Details

```bash
# Export by date (default JSONL format)
shift-handover export --date 2024-04-22

# Export as HTML dashboard
shift-handover export --date 2024-04-22 --format html --output dashboard.html

# Export all records
shift-handover export --format json --output all_records.json

# Export by department
shift-handover export --department Internal Medicine --format html

# Combined filters
shift-handover export --date 2024-04-22 --department Internal Medicine --format json
```

### serve Command Details

```bash
# Start service (default port 8080)
shift-handover serve

# Specify port
shift-handover serve --port 3000

# Custom dashboard title
shift-handover serve --title "Internal Medicine Shift Dashboard"

# Specify refresh interval (seconds)
shift-handover serve --refresh 30
```

After service starts, access:
- `http://localhost:8080/` - Shift dashboard homepage
- `http://localhost:8080/api/records` - All ledger JSON
- `http://localhost:8080/api/records/latest` - Latest ledger record

### interactive Command Details

Interactive REPL mode, supports continuous processing of multiple audio files:

```bash
shift-handover interactive
# or use alias
shift-handover i
```

Interactive flow:

```
Welcome to Nursing Shift Handover Ledger Generator
Enter q to exit, h for help

Please enter audio file path: audio001.wav
✓ Transcribing audio001.wav...
✓ Transcription complete, extracting fields...
✓ Ledger saved

Patient ID: P1001 | Bed: 03 | Status: Fever, Under Observation
Todos: 2 | Precautions: 3 | Confidence: 87%

Please enter audio file path: audio002.wav
...
```

When fields are not recognized, system prompts for manual entry:

```
The following fields were not auto-recognized:
- Patient ID: Not recognized
- Bed: Not recognized

Do you want to supplement? (y/n): y
Please enter patient ID: P1002
Please enter bed: 05
✓ Fields supplemented, ledger saved
```

### diff Command Details

Compare two ledger versions, such as consecutive day handovers in same department, output new patients, discharged patients, status-changed patients:

```bash
# Compare two days of ledgers (required parameters)
shift-handover diff --before 2024-04-20 --after 2024-04-21

# Compare by department
shift-handover diff --before 2024-04-20 --after 2024-04-21 --department Internal Medicine

# Export as JSON
shift-handover diff --before 2024-04-20 --after 2024-04-21 --format json --output diff.json

# Use alias
shift-handover d --before 2024-04-20 --after 2024-04-21
```

**Output Example (table format)**:

```
🔍 Starting ledger comparison...

✅ Data found for comparison
   Before: 2024-04-20 (2 records, 5 patients)
   After: 2024-04-21 (2 records, 6 patients)

📊 Ledger Comparison Result
Comparison Time: 2024-04-21T10:30:00.000Z

✅ New Patients (1)
   Bed: 15 | ID: P1006 | Status: Stable

❌ Discharged Patients (1)
   Bed: 08 | ID: P1003 | Last Status: Stable

🔄 Status Changed (2)
   Bed: 03 | ID: P1001
   Before: Fever → Stable
   Bed: 12 | ID: P1005
   Before: Under Observation → Fever

📝 New Todos (3)
   Bed: 03 | Patient: P1001 | High | Repeat blood test tomorrow
   Bed: 07 | Patient: P1002 | Urgent | Medication by 16:00
   Bed: 15 | Patient: P1006 | Normal | Admission assessment

--- Summary ---
New Patients: 1
Discharged Patients: 1
Status Changed: 2
New Todos: 3
```

### Options

- `--format json|html` - Output format
- `--output <path>` - Output file path
- `--date <date>` - Filter by date (YYYY-MM-DD)
- `--department <name>` - Filter by department
- `--port <port>` - HTTP service port
- `--title <title>` - Dashboard title
- `--refresh <seconds>` - Auto-refresh interval
- `--model <model>` - Whisper model version

## Sample Data

Reference sample data in `data/samples/` directory to understand ledger format and extraction results.

### HTML Shift Dashboard Preview

```
╔══════════════════════════════════════════════════════════════════════════════╗
║                    Internal Medicine Shift Dashboard - 2024-04-22 18:30       ║
╠══════════════════════════════════════════════════════════════════════════════╣
║  Total Patients: 3    Total Todos: 5    Precautions: 8            Refresh: 30s  ║
╠══════════════════════════════════════════════════════════════════════════════╣
║                                                                              ║
║  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐              ║
║  │ P1001 Bed:03    │  │ P1002 Bed:07    │  │ P1003 Bed:12    │              ║
║  │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │  │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │  │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓ │              ║
║  │ Status: 🔴 Fever│  │ Status: 🟢 Stable│  │ Status: 🟡 Special│              ║
║  │      Under Obs  │  │                 │  │      Post-op Rec │              ║
║  │                 │  │                 │  │                 │              ║
║  │ Todos:          │  │ Todos:          │  │ Todos:          │              ║
║  │ ☑ Antipyretic  │  │ ☐ Morning BG    │  │ ☐ Wound Dress  │              ║
║  │ ☐ Blood Test   │  │ ☐ Record I/O    │  │ ☐ Assist Mobil │              ║
║  │                 │  │                 │  │                 │              ║
║  │ ⚠ Allergy:Pen  │  │ ⚠ Isolation    │  │ ⚠ Pipeline:    │              ║
║  │ ⚠ Pipeline     │  │ ⚠ Fall Risk    │  │                 │              ║
║  └─────────────────┘  └─────────────────┘  └─────────────────┘              ║
║                                                                              ║
║  ───────────────────────────────────────────────────────────────────────────  ║
║  Last Update: 2024-04-22 18:30:15                                🔄 Refreshing║
╚══════════════════════════════════════════════════════════════════════════════╝

Color Legend: 🔴 Red=Fever/Critical  🟢 Green=Stable  🟡 Yellow=Special/Observe  🔵 Blue=Routine
```

### Sample Data Description

`data/samples/` directory contains the following mock data (de-identified):

| File | Scenario | Patients | Features |
|------|----------|----------|----------|
| `sample_001.json` | Normal handover | 2 | Routine handover, stable status |
| `sample_002.json` | Consultation patient | 1 | Multiple todos, many precautions |
| `sample_003.json` | Emergency | 3 | Includes fever, special status |

Each sample file contains:

```json
{
  "id": "sample_001",
  "scenario": "Normal handover",
  "rawText": "(Mock transcribed text)",
  "expectedOutput": {
    "records": [
      {
        "patientId": "P1001",
        "bedNumber": "03",
        "status": ["Stable"],
        "todos": [...],
        "alerts": [...]
      }
    ]
  }
}
```

Test with sample data:

```bash
# Test sample transcription effect
shift-handover transcribe data/samples/audio_001.wav

# Or directly import sample ledger
cat data/samples/sample_001.json | shift-handover import
```

## Troubleshooting

### Common Issues

#### 1. Whisper API Error

**Symptoms**: `Error: OpenAI API error` or `401 Unauthorized`

**Solutions**:
- Check if `OPENAI_API_KEY` in `.env` file is correctly set
- Confirm API key has quota and is not expired
- Confirm network can access OpenAI API (try `curl https://api.openai.com`)

```bash
# Test if API key is valid
curl -H "Authorization: Bearer $OPENAI_API_KEY" \
  https://api.openai.com/v1/models
```

#### 2. Local mode whisper.cpp cannot run

**Symptoms**: `whisper.cpp not found` or `ffmpeg not found`

**Solutions**:
- Confirm ffmpeg is installed and added to PATH: `ffmpeg -version`
- Confirm whisper.cpp is compiled and installed:
  ```bash
  # Clone and compile whisper.cpp
  git clone https://github.com/ggerganov/whisper.cpp.git
  cd whisper.cpp
  make
  # Download model
  bash models/download.sh base
  ```
- Add whisper.cpp to PATH or specify path in `.env`:
  ```
  WHISPER_CPP_PATH=/path/to/whisper.cpp
  ```

#### 3. Poor Chinese recognition results

**Symptoms**: Extracted fields are inaccurate or many unrecognized

**Solutions**:
- Use clear Mandarin recording, avoid multiple people speaking at once
- Audio quality not lower than 16kHz sampling rate
- Reduce background noise
- When patient ID appears in text, try to include "患者" or "P" prefix
- Bed numbers recommend including "床" character, such as "3床" or "03床"

#### 4. Command shows "command not found"

**Symptoms**: `shift-handover` command not available after global installation

**Solutions**:
- Reopen terminal window
- Check if npm global bin directory is in PATH:
  ```bash
  npm bin -g  # View global bin path
  echo $PATH  # Confirm the path is in PATH
  ```
- Try running locally:
  ```bash
  npm run build
  node dist/cli.js --help
  ```

#### 5. Port already in use

**Symptoms**: `EADDRINUSE: address already in use`

**Solutions**:
- Use `--port` to specify another port:
  ```bash
  shift-handover serve --port 3000
  ```
- Find process using the port and end it:
  ```bash
  # Windows
  netstat -ano | findstr :8080
  taskkill /PID <pid> /F

  # macOS/Linux
  lsof -i :8080
  kill -9 <pid>
  ```

#### 6. Unsupported audio format

**Symptoms**: `Unsupported audio format`

**Supported formats**: mp3, wav, m4a, ogg, webm

**Solutions**:
- Use ffmpeg to convert format:
  ```bash
  ffmpeg -i input.mp4 -vn -acodec mp3 output.mp3
  ffmpeg -i input.avi -vn -acodec wav output.wav
  ```
- Ensure file size does not exceed 25MB

#### 7. JSONL record query returns empty

**Symptoms**: `shift-handover export --date 2024-04-22` returns empty result

**Solutions**:
- Confirm records are saved (check save location in output during transcription)
- Check if `data/records.jsonl` file exists
- Use `shift-handover export` without date parameter to see all records
- Date format must be `YYYY-MM-DD`, e.g., `--date 2024-04-22`

#### 8. HTML dashboard not refreshing

**Symptoms**: Dashboard data not updating or showing "Connection failed"

**Solutions**:
- Confirm serve service is running
- Check browser console for WebSocket connection errors
- Confirm firewall allows WebSocket connections
- Try setting longer refresh interval: `--refresh 60`

### Error Codes

| Code | Meaning | Solution |
|------|---------|----------|
| `E001` | API Key not set | Set `OPENAI_API_KEY` or use local mode |
| `E002` | Audio file does not exist | Check if file path is correct |
| `E003` | Audio format not supported | Convert to mp3/wav/m4a/ogg format |
| `E004` | Audio file too large | File must be smaller than 25MB |
| `E005` | Whisper API timeout | Try smaller audio file or check network |
| `E006` | File write failed | Check write permission for `data/` directory |
| `E007` | JSONL parse error | Check if `records.jsonl` has corrupted lines |

## License

MIT License

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
