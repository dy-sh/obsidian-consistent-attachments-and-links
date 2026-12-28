// Runs code inside a real desktop Obsidian that uses a throwaway profile and vault.
// The user's own Obsidian profile and vaults are never touched.
import { spawn } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const PLUGIN_ID = 'consistent-attachments-and-links';
const START_TIMEOUT = 40_000;

export interface VaultOptions {
  readonly appConfig?: Record<string, unknown>;
  readonly files: Record<string, string>;
  readonly pluginData?: Record<string, unknown>;
  readonly withPlugin?: boolean;
}

export class ObsidianHarness {
  private nextId = 1;
  private readonly pending = new Map<number, (message: CdpMessage) => void>();

  public readonly vaultPath: string;
  private readonly port: number;
  private readonly root: string;
  private readonly socket: WebSocket;

  private constructor(vaultPath: string, root: string, port: number, socket: WebSocket) {
    this.vaultPath = vaultPath;
    this.root = root;
    this.port = port;
    this.socket = socket;
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as CdpMessage;
      if (message.id !== undefined) {
        this.pending.get(message.id)?.(message);
        this.pending.delete(message.id);
      }
    });
  }

  public static async start(options: VaultOptions): Promise<ObsidianHarness> {
    const root = mkdtempSync(join(tmpdir(), 'cal-test-'));
    const vaultPath = join(root, 'vault');
    const profile = join(root, 'profile');
    mkdirSync(join(vaultPath, '.obsidian'), { recursive: true });
    mkdirSync(profile, { recursive: true });
    writeFileSync(join(vaultPath, '.obsidian/app.json'), JSON.stringify(options.appConfig ?? {}));
    for (const [path, content] of Object.entries(options.files)) {
      mkdirSync(dirname(join(vaultPath, path)), { recursive: true });
      writeFileSync(join(vaultPath, path), content);
    }
    if (options.withPlugin !== false) {
      const pluginFolder = join(vaultPath, '.obsidian/plugins', PLUGIN_ID);
      mkdirSync(pluginFolder, { recursive: true });
      cpSync('dist', pluginFolder, { recursive: true });
      writeFileSync(join(pluginFolder, 'data.json'), JSON.stringify({ shouldShowBackupWarning: false, ...options.pluginData }));
    }
    const vaultId = 'abcdef0123456789';
    writeFileSync(join(profile, 'obsidian.json'), JSON.stringify({ updateDisabled: true, vaults: { [vaultId]: { open: true, path: vaultPath, ts: Date.now() } } }));
    copyNewestApp(profile);

    const port = await getFreePort();
    // Windows behind other windows must run at full speed too.
    const flags = ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'];
    spawn(getExecutable(), [`--user-data-dir=${profile}`, `--remote-debugging-port=${String(port)}`, ...flags], { stdio: 'ignore' });
    try {
      return await ObsidianHarness.connect(options, vaultPath, root, port);
    } catch (error) {
      await close(port);
      throw error;
    }
  }

  private static async connect(options: VaultOptions, vaultPath: string, root: string, port: number): Promise<ObsidianHarness> {
    const url = await waitFor(async () => {
      const targets = await fetch(`http://127.0.0.1:${String(port)}/json`).then(async (r) => await r.json() as CdpTarget[]).catch(() => []);
      return targets.find((target) => target.type === 'page' && target.url.startsWith('app://obsidian.md/index.html'))?.webSocketDebuggerUrl;
    });
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve);
      socket.addEventListener('error', reject);
    });
    const harness = new ObsidianHarness(vaultPath, root, port, socket);
    await waitFor(async () => await harness.run('return !!window.app?.workspace?.layoutReady && app.metadataCache.initialized !== false').catch(() => false));
    if (options.withPlugin !== false) {
      await harness.run(`await app.plugins.setEnable(true); await app.plugins.enablePluginAndSave('${PLUGIN_ID}');`);
    }
    // The index must be ready, and the question whether to trust the vault, which appears a moment later, must be gone.
    await harness.run(`await new Promise((r) => app.metadataCache.onCleanCache(r));
      for (let i = 0; i < 15; i++) {
        await new Promise((r) => setTimeout(r, 100));
        const modal = document.querySelector('.modal.mod-trust-folder');
        if (modal) { modal.closest('.modal-container').querySelector('.modal-bg').click(); await new Promise((r) => setTimeout(r, 300)); break; }
      }
      if (document.querySelector('.modal.mod-trust-folder')) throw new Error('The trust window is still open');`);
    return harness;
  }

  /** Runs the body of an async function in Obsidian's window and returns its JSON result. */
  public async run<T = unknown>(body: string): Promise<T> {
    const message = await this.send('Runtime.evaluate', {
      awaitPromise: true,
      expression: `(async () => { ${body} })()`,
      returnByValue: true
    });
    const details = message.result?.exceptionDetails;
    if (details) {
      throw new Error(details.exception?.description ?? details.text);
    }
    return message.result?.result?.value as T;
  }

  public async stop(): Promise<void> {
    this.socket.close();
    await close(this.port);
    try {
      rmSync(this.root, { force: true, maxRetries: 5, recursive: true, retryDelay: 300 });
    } catch {
      // Windows may still hold a lock on the profile; the folder is in the temp directory.
    }
  }

  private async send(method: string, params: Record<string, unknown>): Promise<CdpMessage> {
    const id = this.nextId++;
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`${method} timed out`));
      }, 45_000);
      this.pending.set(id, (message) => {
        clearTimeout(timer);
        resolve(message);
      });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
}

interface CdpMessage {
  readonly id?: number;
  readonly result?: {
    readonly exceptionDetails?: { readonly exception?: { readonly description?: string }; readonly text: string };
    readonly result?: { readonly value?: unknown };
  };
}

interface CdpTarget {
  readonly type: string;
  readonly url: string;
  readonly webSocketDebuggerUrl: string;
}

/** Obsidian keeps downloaded updates in the profile, so the newest one is copied into the throwaway profile. */
function copyNewestApp(profile: string): void {
  const source = join(process.env['APPDATA'] ?? join(homedir(), '.config'), 'obsidian');
  // Without the copy, Obsidian runs the older version that came with its installer.
  if (process.env['OBSIDIAN_BUNDLED'] || !existsSync(source)) {
    return;
  }
  const newest = readdirSync(source).filter((name) => /^obsidian-[\d.]+\.asar$/.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1);
  if (newest) {
    copyFileSync(join(source, newest), join(profile, newest));
  }
}

/** Asks Obsidian to quit. The process that was started may be gone already, because Obsidian can restart itself. */
async function close(port: number): Promise<void> {
  const address = `http://127.0.0.1:${String(port)}/json/version`;
  const isRunning = (): Promise<boolean> => fetch(address, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false);
  const version = await fetch(address, { signal: AbortSignal.timeout(1000) }).then(async (response) => await response.json() as CdpTarget).catch(() => null);
  if (!version) {
    return;
  }
  const socket = new WebSocket(version.webSocketDebuggerUrl);
  socket.addEventListener('open', () => {
    socket.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
  });
  for (let attempt = 0; attempt < 50 && await isRunning(); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

function getExecutable(): string {
  const candidates = [
    process.env['OBSIDIAN_PATH'],
    'C:/Program Files/Obsidian/Obsidian.exe',
    join(process.env['LOCALAPPDATA'] ?? '', 'Programs/Obsidian/Obsidian.exe'),
    '/Applications/Obsidian.app/Contents/MacOS/Obsidian',
    '/usr/bin/obsidian'
  ];
  const found = candidates.find((path) => path && existsSync(path));
  if (!found) {
    throw new Error('Obsidian is not installed. Set OBSIDIAN_PATH to its executable.');
  }
  return found;
}

async function getFreePort(): Promise<number> {
  return await new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        resolve(typeof address === 'object' && address ? address.port : 0);
      });
    });
  });
}

async function waitFor<T>(probe: () => Promise<T>): Promise<NonNullable<T>> {
  const deadline = Date.now() + START_TIMEOUT;
  while (Date.now() < deadline) {
    const value = await probe();
    if (value) {
      return value;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('Obsidian did not start in time.');
}
