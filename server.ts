import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';

const PORT = Number(process.env.PORT || 3000);
const EXTERNAL_PYTHON_API_URL = process.env.PYTHON_API_URL?.trim() || '';
const PYTHON_API_PORT = Number(process.env.PYTHON_API_PORT || (PORT === 8001 ? 8002 : 8001));
const PYTHON_API_URL = (EXTERNAL_PYTHON_API_URL || `http://127.0.0.1:${PYTHON_API_PORT}`).replace(/\/+$/, '');
const APP_ROOT = process.cwd();

let pythonProcess: ChildProcess | null = null;
let pythonReady = false;
let pythonError: string | null = null;
let shuttingDown = false;

function startPythonBackend(): void {
  if (EXTERNAL_PYTHON_API_URL) {
    console.log(`Using external Python/FastAPI backend at ${PYTHON_API_URL}`);
    void pollPythonHealth(15000);
    return;
  }

  const scriptPath = path.resolve(APP_ROOT, 'python_vaidh', 'stdlib_server.py');
  if (!fs.existsSync(scriptPath)) {
    pythonError = `Python backend script not found at ${scriptPath}`;
    console.warn(`Warning: ${pythonError}`);
    return;
  }

  const candidates = process.env.PYTHON_BIN ? [process.env.PYTHON_BIN] : ['python3', 'python'];
  trySpawnPython(candidates, 0, scriptPath);
}

function trySpawnPython(candidates: string[], index: number, scriptPath: string): void {
  if (index >= candidates.length) {
    pythonError = 'No Python interpreter (python3/python) found in this runtime environment. Set PYTHON_API_URL to a deployed FastAPI backend.';
    console.warn(`Warning: ${pythonError}`);
    return;
  }

  const bin = candidates[index];
  try {
    const child = spawn(bin, [scriptPath], {
      cwd: APP_ROOT,
      env: {
        ...process.env,
        PYTHON_API_PORT: String(PYTHON_API_PORT),
        PYTHONUNBUFFERED: '1',
      },
      stdio: 'inherit',
    });

    let failedToSpawn = false;
    child.on('error', (err: NodeJS.ErrnoException) => {
      failedToSpawn = true;
      pythonProcess = null;
      if (err.code === 'ENOENT' && index + 1 < candidates.length) {
        trySpawnPython(candidates, index + 1, scriptPath);
        return;
      }
      pythonError = `Failed to start Python backend (${bin}): ${err.message}`;
      console.warn(`Warning: ${pythonError}`);
    });

    child.on('exit', (code, signal) => {
      pythonProcess = null;
      pythonReady = false;
      if (!shuttingDown && !failedToSpawn) {
        pythonError = `Python backend exited unexpectedly (code=${code}, signal=${signal}).`;
        console.error(pythonError);
      }
    });

    pythonProcess = child;
    void pollPythonHealth(20000);
  } catch (err) {
    pythonError = `Unable to spawn Python backend (${bin}): ${err instanceof Error ? err.message : String(err)}`;
    console.warn(`Warning: ${pythonError}`);
  }
}

async function pollPythonHealth(timeoutMs = 20000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !shuttingDown) {
    try {
      const res = await fetch(`${PYTHON_API_URL}/api/health`);
      if (res.ok) {
        pythonReady = true;
        pythonError = null;
        console.log(`Connected to Python backend at ${PYTHON_API_URL}`);
        return;
      }
    } catch {
      // Backend still warming up
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!pythonReady && !pythonError) {
    console.warn(`Warning: Python backend at ${PYTHON_API_URL} did not respond to /api/health within ${timeoutMs}ms.`);
  }
}

function stopPythonBackend() {
  shuttingDown = true;
  if (pythonProcess && !pythonProcess.killed) {
    try {
      pythonProcess.kill('SIGTERM');
    } catch {
      // Ignore already-exited child
    }
    pythonProcess = null;
  }
}

async function startServer() {
  const app = express();

  // Bind health endpoint immediately for Cloud Run startup/liveness probes
  app.get('/healthz', (_req, res) => {
    res.status(200).json({ ok: true, python_ready: pythonReady, python_error: pythonError });
  });

  // Raw body capture strictly for byte-for-byte forwarding to Python
  app.use('/api', express.raw({ type: '*/*', limit: '5mb' }), async (req, res) => {
    // Serve a helpful health payload even if Python interpreter is still warming or unavailable
    if (req.method === 'GET' && (req.path === '/health' || req.path === '/health/')) {
      try {
        const upstream = await fetch(`${PYTHON_API_URL}/api/health`);
        if (upstream.ok) {
          pythonReady = true;
          const payload = Buffer.from(await upstream.arrayBuffer());
          res.status(upstream.status).setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json').send(payload);
          return;
        }
      } catch {
        // Fall through to status payload below
      }
      res.status(200).json({
        ok: true,
        backend: 'proxy-only',
        python_ready: false,
        python_error: pythonError || 'Python backend is warming up.',
      });
      return;
    }

    const targetUrl = `${PYTHON_API_URL}${req.originalUrl}`;
    const headers: Record<string, string> = {};
    if (req.headers['content-type']) {
      headers['content-type'] = String(req.headers['content-type']);
    }
    if (req.headers['accept']) {
      headers['accept'] = String(req.headers['accept']);
    }

    const method = req.method.toUpperCase();
    const hasBody = method !== 'GET' && method !== 'HEAD' && Buffer.isBuffer(req.body) && req.body.length > 0;

    try {
      const upstream = await fetch(targetUrl, {
        method,
        headers,
        body: hasBody ? new Uint8Array(req.body) : undefined,
      });

      const contentType = upstream.headers.get('content-type');
      const contentDisposition = upstream.headers.get('content-disposition');
      if (contentType) res.setHeader('Content-Type', contentType);
      if (contentDisposition) res.setHeader('Content-Disposition', contentDisposition);

      const payload = Buffer.from(await upstream.arrayBuffer());
      res.status(upstream.status).send(payload);
    } catch (err) {
      res.status(503).json({
        error: 'Python backend unavailable',
        detail: pythonError || (err instanceof Error ? err.message : String(err)),
      });
    }
  });

  // Dynamic Vite import strictly in development so production never requires dev dependencies
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(APP_ROOT, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      console.warn(`Warning: production dist/ directory not found at ${distDir}`);
    }
  }

  // Listen immediately before waiting on Python so Cloud Run startup probe passes quickly
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Mehta & Rao Legal UI server listening on http://0.0.0.0:${PORT} -> Python API ${PYTHON_API_URL}`);
    startPythonBackend();
  });
}

process.on('SIGINT', () => {
  stopPythonBackend();
  process.exit(0);
});
process.on('SIGTERM', () => {
  stopPythonBackend();
  process.exit(0);
});
process.on('exit', () => {
  stopPythonBackend();
});

startServer().catch((err) => {
  stopPythonBackend();
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
