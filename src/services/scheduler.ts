import { concurrently, loggerFor, safe } from '../common';
import type { ExecutionType, SchedulerConfig, TaskType } from '../types';

const logger = loggerFor(import.meta.url);

class TaskScheduler {
  private timer?: ReturnType<typeof setInterval>;
  private readonly inflight: Set<ExecutionType>;
  private readonly interval: number;
  private readonly concurrency: number;
  constructor({ interval, concurrency = 1 }: SchedulerConfig) {
    this.inflight = new Set<ExecutionType>();
    this.interval = interval;
    this.concurrency = concurrency > 0 ? concurrency : 1;
    logger.debug(`[~] initializing task scheduler with interval [${this.interval}] ms and concurrency [${this.concurrency}]`);
  }

  private execute(task: TaskType): void {
    if (this.inflight.size >= this.concurrency) {
      logger.debug(`[-] skipping execution, [${this.inflight.size}] executions in flight`);
      return;
    }

    const pending = safe(task)().finally(() => this.inflight.delete(pending));
    this.inflight.add(pending);
  }

  public schedule(name: string, task: TaskType): void {
    logger.debug(`[~] scheduling task [${name}] to run every [${this.interval}] ms`);
    this.timer = setInterval(() => this.execute(task), this.interval);
  }

  public async stop(): Promise<void> {
    logger.debug('[~] stopping any scheduled tasks');
    if (this.timer) clearInterval(this.timer);

    await concurrently(this.inflight);
  }
}

export { TaskScheduler };
