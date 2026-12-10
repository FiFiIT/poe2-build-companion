import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';

/**
 * Client for the calculation engine (dist/engine.js): a long-running child process that hosts
 * Path of Building. One request at a time is processed by the engine; requests are queued here.
 */
export class Engine {
  private child: ChildProcessWithoutNullStreams | null = null;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  private readyPromise: Promise<void> | null = null;
  private stderrTail: string[] = [];
  private queue = Promise.resolve();
  private committed: { cmd: string; args: Record<string, unknown> }[] = [];
  private needsRestore = false;
  private isolated: Engine | null = null;

  constructor(
    private readonly script: string,
    private readonly pobDir: string,
    /** Where messages go (the app's log file; the MCP server writes to stderr). */
    private readonly log: (message: string) => void = () => undefined,
  ) {}

  /** Starts the engine (once). Resolves when PoB has finished loading. */
  start(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = new Promise<void>((resolve, reject) => {
      // The Electron binary runs as plain Node with this flag – no extra runtime to ship.
      const child = spawn(process.execPath, [this.script], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', POB_DIR: this.pobDir },
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
      this.child = child;
      let ready = false;
      const startupTimer = setTimeout(() => {
        const error = new Error('The calculation engine did not start in time.');
        this.invalidate(child, error);
        reject(error);
      }, 120_000);

      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (d: string) => {
        this.stderrTail.push(d);
        if (this.stderrTail.length > 50) this.stderrTail.shift();
      });

      const lines = createInterface({ input: child.stdout });
      lines.on('line', (line) => {
        if (this.child !== child) return;
        let msg: { ready?: boolean; fatal?: string; startupMs?: number; id?: number; result?: unknown; ms?: number };
        try {
          msg = JSON.parse(line);
        } catch {
          this.log(`engine: unexpected output ${line.slice(0, 200)}`);
          return;
        }
        if (!ready) {
          clearTimeout(startupTimer);
          if (msg.ready) {
            ready = true;
            this.log(`engine: ready in ${msg.startupMs} ms`);
            resolve();
          } else {
            const error = new Error(msg.fatal ?? 'The calculation engine did not start.');
            this.invalidate(child, error);
            reject(error);
          }
          return;
        }
        const p = msg.id !== undefined ? this.pending.get(msg.id) : undefined;
        if (!p) return;
        this.pending.delete(msg.id!);
        clearTimeout(p.timer);
        const result = msg.result as { error?: string; engineInvalid?: boolean } | undefined;
        if (result && typeof result === 'object' && !Array.isArray(result) && typeof result.error === 'string') {
          const error = new Error(result.error);
          if (result.engineInvalid) this.invalidate(child, error);
          p.reject(error);
        } else {
          p.resolve({ result, ms: msg.ms });
        }
      });

      child.on('error', (err) => {
        clearTimeout(startupTimer);
        this.log(`engine: spawn error ${err.message}`);
        if (!ready) reject(err);
        this.invalidate(child, err);
      });
      child.on('close', (code) => {
        clearTimeout(startupTimer);
        this.log(`engine: exited with ${code}\n${this.stderrTail.join('').slice(-2000)}`);
        const err = new Error('The calculation engine stopped unexpectedly.');
        if (!ready) reject(err);
        this.invalidate(child, err);
      });
    });
    return this.readyPromise;
  }

  private invalidate(child: ChildProcessWithoutNullStreams, error: Error) {
    if (this.child !== child) return;
    this.child = null;
    this.readyPromise = null;
    this.needsRestore = this.committed.length > 0;
    child.kill();
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(error);
    }
    this.pending.clear();
  }

  request<T>(cmd: string, args: Record<string, unknown> = {}, timeoutMs = 60_000, signal?: AbortSignal): Promise<{ result: T; ms: number }> {
    const snapshot = structuredClone(args);
    return this.enqueue(async () => {
      signal?.throwIfAborted();
      if (this.needsRestore && cmd !== 'load') {
        for (const entry of this.committed) await this.send(entry.cmd, entry.args, 120_000, signal);
        this.needsRestore = false;
      }
      let response: { result: T; ms: number };
      try {
        response = await this.send<T>(cmd, snapshot, timeoutMs, signal);
      } catch (error) {
        if (this.child && (cmd === 'load' || cmd === 'equip')) {
          this.invalidate(this.child, error instanceof Error ? error : new Error(String(error)));
        }
        throw error;
      }
      if (cmd === 'load') {
        this.committed = [{ cmd, args: snapshot }];
        this.needsRestore = false;
      }
      if (cmd === 'equip') this.committed.push({ cmd, args: snapshot });
      return response;
    });
  }

  /** Run multi-slot equips in a disposable PoB process, starting from the committed build. */
  evaluateSets<T>(sets: unknown[], timeoutMs = 120_000, signal?: AbortSignal): Promise<{ result: T; ms: number }> {
    const snapshot = structuredClone(sets);
    return this.enqueue(async () => {
      signal?.throwIfAborted();
      const [load, ...equips] = this.committed;
      if (!load || load.cmd !== 'load') throw new Error('Load a build before evaluating equipment sets.');
      const worker = new Engine(this.script, this.pobDir, this.log);
      this.isolated = worker;
      try {
        return await worker.send<T>('evaluateSets', { sets: snapshot, load: load.args, equips: equips.map((entry) => entry.args) }, timeoutMs, signal);
      } finally {
        worker.stop();
        this.isolated = null;
      }
    });
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const task = this.queue.then(operation);
    this.queue = task.then(() => undefined, () => undefined);
    return task;
  }

  private async send<T>(cmd: string, args: Record<string, unknown>, timeoutMs: number, signal?: AbortSignal): Promise<{ result: T; ms: number }> {
    const starting = this.start();
    const startingChild = this.child;
    const cancelStart = () => {
      if (startingChild) this.invalidate(startingChild, new Error('Calculation cancelled.'));
    };
    signal?.addEventListener('abort', cancelStart, { once: true });
    try {
      await starting;
    } finally {
      signal?.removeEventListener('abort', cancelStart);
    }
    signal?.throwIfAborted();
    const child = this.child;
    if (!child) throw new Error('The calculation engine is not running.');
    const id = this.nextId++;
    const abort = () => this.invalidate(child, new Error('Calculation cancelled.'));
    const response = new Promise<{ result: T; ms: number }>((resolve, reject) => {
      const timer = setTimeout(() => this.invalidate(child, new Error(`The calculation engine did not answer "${cmd}" in time.`)), timeoutMs);
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      signal?.addEventListener('abort', abort, { once: true });
      child.stdin.write(JSON.stringify({ ...args, id, cmd }) + '\n', (error) => {
        if (error) this.invalidate(child, error);
      });
    });
    return response.finally(() => signal?.removeEventListener('abort', abort));
  }

  stop() {
    this.isolated?.stop();
    if (this.child) this.invalidate(this.child, new Error('Calculation engine stopped.'));
  }
}
