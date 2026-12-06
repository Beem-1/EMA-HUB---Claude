import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MOCK_SERVER_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'mock-supabase.mjs');

export function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`${baseUrl}/health`)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Mock Supabase server did not become healthy at ${baseUrl} within ${timeoutMs}ms`);
}

export async function startMockServer(port) {
  const child = spawn(process.execPath, [MOCK_SERVER_PATH], {
    env: { ...process.env, MOCK_SUPABASE_PORT: String(port), MOCK_SUPABASE_HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await waitForHealth(baseUrl);
  } catch (err) {
    child.kill('SIGTERM');
    throw new Error(`${err.message}${stderr ? `\n${stderr}` : ''}`);
  }
  return { child, baseUrl };
}
