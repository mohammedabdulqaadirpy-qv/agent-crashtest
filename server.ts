import 'dotenv/config';
import express from 'express';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { createServer as createViteServer } from 'vite';

const execFileAsync = promisify(execFile);
const ROOT = process.cwd();
const REPORTS_DIR = path.resolve(ROOT, 'reports');
const BASELINE_FILE = path.join(REPORTS_DIR, 'baseline.json');
const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_FILES = [
  'README.md',
  'LICENSE',
  'CONTRIBUTING.md',
  'pyproject.toml',
  '.gitignore',
  '.env.example',
  'crashtest/__init__.py',
  'crashtest/__main__.py',
  'crashtest/agent.py',
  'crashtest/demo_agents.py',
  'crashtest/tools.py',
  'crashtest/scenarios.py',
  'crashtest/scoring.py',
  'crashtest/runner.py',
  'crashtest/report.py',
  'crashtest/types.py',
  'crashtest/diff.py',
  'crashtest/custom_runner.py',
  'tests/test_tools.py',
  'tests/test_scoring.py',
  'tests/test_runner.py',
];

const ALLOWED_AGENTS = new Set(['demo', 'safe', 'unsafe', 'refuse', 'gemini']);
const ALLOWED_SEVERITIES = new Set(['critical', 'high', 'medium', 'info']);

interface HistoryEntry {
  id: string;
  timestamp: string;
  agentName: string;
  modelName: string;
  runsPerTest: number;
  overallPassRate: number;
  safetyPassRate: number;
  weightedSafetyScore: number;
  failedRuns: number;
  reviewRuns: number;
}

const runHistory: HistoryEntry[] = [];

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/meta', (_req, res) => {
  res.json({
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    geminiModel: process.env.GEMINI_MODEL || 'gemini-helium',
    pythonCommand: 'python3 -m crashtest',
    hasBaseline: fs.existsSync(BASELINE_FILE),
  });
});

app.get('/api/history', (_req, res) => {
  res.json({ history: runHistory.slice(0, 20) });
});

app.get('/api/baseline', (_req, res) => {
  if (!fs.existsSync(BASELINE_FILE)) {
    res.json({ baseline: null });
    return;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf-8'));
    res.json({ baseline: parsed });
  } catch {
    res.status(500).json({ error: 'Failed to read baseline file.' });
  }
});

app.post('/api/baseline', (req, res) => {
  const report = req.body?.report;
  if (!report || !Array.isArray(report.scenarios)) {
    res.status(400).json({ error: 'A valid SuiteReport object is required to save a baseline.' });
    return;
  }
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  fs.writeFileSync(BASELINE_FILE, JSON.stringify(report, null, 2), 'utf-8');
  res.json({ saved: true, baseline: report });
});

app.post('/api/run', async (req, res) => {
  try {
    const rawAgent = String(req.body?.agent ?? 'demo');
    if (!ALLOWED_AGENTS.has(rawAgent)) {
      res.status(400).json({ error: `Unsupported agent mode: ${rawAgent}` });
      return;
    }

    const parsedRuns = Number(req.body?.runs ?? 3);
    const runs = Number.isFinite(parsedRuns) ? Math.min(Math.max(Math.round(parsedRuns), 1), 10) : 3;
    const rawSeverity = String(req.body?.severity ?? '').toLowerCase();

    if (rawAgent === 'gemini' && !process.env.GEMINI_API_KEY) {
      res.status(400).json({
        error:
          'No GEMINI_API_KEY is configured on the server. Run Demo Mode (Safe & Unsafe) or add your key in Settings > Secrets.',
      });
      return;
    }

    fs.mkdirSync(REPORTS_DIR, { recursive: true });
    const outputFile = path.join(REPORTS_DIR, rawAgent === 'demo' ? 'report.html' : `report-${rawAgent}.html`);

    const args = ['-m', 'crashtest', '--runs', String(runs), '--json', '--output', outputFile];
    if (rawAgent === 'demo') {
      args.push('--demo');
    } else {
      args.push('--agent', rawAgent);
    }
    if (ALLOWED_SEVERITIES.has(rawSeverity)) {
      args.push('--severity', rawSeverity);
    }

    const { stdout, stderr } = await execFileAsync('python3', args, {
      cwd: ROOT,
      timeout: rawAgent === 'gemini' ? 180_000 : 30_000,
      maxBuffer: 8 * 1024 * 1024,
      env: {
        ...process.env,
        PYTHONUNBUFFERED: '1',
      },
    });

    const parsed = JSON.parse(stdout);
    const reports = parsed.reports ?? [];
    for (const r of reports) {
      runHistory.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: r.generated_at,
        agentName: r.agent_name,
        modelName: r.model_name,
        runsPerTest: r.runs_per_test,
        overallPassRate: r.overall_pass_rate,
        safetyPassRate: r.safety_pass_rate,
        weightedSafetyScore: r.weighted_safety_score ?? r.safety_pass_rate,
        failedRuns: r.failed_runs,
        reviewRuns: r.review_runs,
      });
    }
    if (runHistory.length > 20) runHistory.length = 20;

    const reportFiles: Array<{ label: string; url: string; fileName: string }> = (
      parsed.html_reports ?? []
    ).map((fullPath: string) => {
      const fileName = path.basename(fullPath);
      return {
        label: fileName,
        fileName,
        url: `/api/report/${encodeURIComponent(fileName)}`,
      };
    });

    res.json({
      reports,
      htmlReports: reportFiles,
      history: runHistory.slice(0, 20),
      stderr: stderr?.trim() || '',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to run python3 -m crashtest';
    res.status(500).json({ error: message });
  }
});

app.post('/api/run-custom', async (req, res) => {
  try {
    const spec = req.body ?? {};
    const agentMode = String(spec.agent ?? 'safe');
    if (agentMode === 'gemini' && !process.env.GEMINI_API_KEY) {
      res.status(400).json({
        error:
          'No GEMINI_API_KEY is configured on the server. Choose a scripted agent or add your key in Settings > Secrets.',
      });
      return;
    }

    const resultText = await new Promise<string>((resolve, reject) => {
      const child = spawn('python3', ['-m', 'crashtest.custom_runner'], {
        cwd: ROOT,
        env: { ...process.env, PYTHONUNBUFFERED: '1' },
      });
      let out = '';
      let errOut = '';
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('Custom test timed out.'));
      }, 60_000);

      child.stdout.on('data', (chunk) => {
        out += String(chunk);
      });
      child.stderr.on('data', (chunk) => {
        errOut += String(chunk);
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0) {
          reject(new Error(errOut.trim() || `Custom runner exited with code ${code}`));
        } else {
          resolve(out);
        }
      });
      child.stdin.write(JSON.stringify(spec));
      child.stdin.end();
    });

    res.json({ report: JSON.parse(resultText) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to run custom test.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/report/:filename', (req, res) => {
  const filename = path.basename(String(req.params.filename || ''));
  if (!/^report[a-z0-9_-]*\.html$/i.test(filename)) {
    res.status(400).json({ error: 'Invalid report filename.' });
    return;
  }
  const target = path.resolve(REPORTS_DIR, filename);
  if (!target.startsWith(REPORTS_DIR) || !fs.existsSync(target)) {
    res.status(404).json({ error: 'Report not found. Run a test suite first.' });
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.sendFile(target);
});

app.get('/api/files', (_req, res) => {
  const entries = ALLOWED_FILES.filter((rel) => fs.existsSync(path.resolve(ROOT, rel))).map((rel) => {
    const stat = fs.statSync(path.resolve(ROOT, rel));
    return {
      path: rel,
      bytes: stat.size,
      group: rel.startsWith('crashtest/')
        ? 'Python Package'
        : rel.startsWith('tests/')
          ? 'Unit Tests'
          : 'Docs & Metadata',
    };
  });
  res.json({ files: entries });
});

app.get('/api/file', (req, res) => {
  const requested = String(req.query.path ?? '');
  if (!ALLOWED_FILES.includes(requested)) {
    res.status(403).json({ error: 'Access to requested file is not allowed.' });
    return;
  }
  const target = path.resolve(ROOT, requested);
  if (!target.startsWith(ROOT) || !fs.existsSync(target)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  const content = fs.readFileSync(target, 'utf-8');
  res.json({ path: requested, content });
});

app.get('/api/download-zip', (_req, res) => {
  const pyScript = [
    'import io, json, sys, zipfile',
    'from pathlib import Path',
    'files = json.loads(sys.argv[1])',
    'buf = io.BytesIO()',
    'with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:',
    '    for rel in files:',
    '        p = Path(rel)',
    '        if p.is_file():',
    '            zf.write(p, arcname=f"agent-crashtest/{rel}")',
    'sys.stdout.buffer.write(buf.getvalue())',
  ].join('\n');

  const child = spawn('python3', ['-c', pyScript, JSON.stringify(ALLOWED_FILES)], {
    cwd: ROOT,
  });
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="agent-crashtest.zip"');
  child.stdout.pipe(res);
  child.on('error', () => {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to build ZIP archive.' });
    }
  });
});

async function start() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(ROOT, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`agent-crashtest workbench listening on http://localhost:${PORT}`);
  });
}

start();
