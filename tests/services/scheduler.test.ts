import assert from 'node:assert';
import { beforeEach, describe, it } from 'node:test';
import { createSandbox } from 'sinon';
import { TaskScheduler } from '../../src/services';

const deferred = () => {
  const handlers: { resolve?: () => void; } = {};
  const promise = new Promise<void>((resolve) => { handlers.resolve = resolve; });

  return { promise, resolve: () => handlers.resolve?.() };
};

describe('TaskScheduler', () => {
  const sandbox = createSandbox();
  const timers = () => sandbox.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });

  beforeEach(() => {
    sandbox.restore();
  });

  const tracked = () => {
    const { promise: gate, resolve: release } = deferred();
    const state = { running: 0, completed: 0 };

    const task = async () => {
      state.running += 1;
      await gate;

      state.running -= 1;
      state.completed += 1;
    };

    return { state, task, release };
  };

  describe('constructor', () => {
    it('should initialize with full config', () => {
      assert.doesNotThrow(() => new TaskScheduler({ interval: 10, concurrency: 2 }));
    });

    it('should initialize with minimal config', () => {
      assert.doesNotThrow(() => new TaskScheduler({ interval: 10 }));
    });
  });

  describe('schedule', () => {
    it('should run the task on every interval', async () => {
      const clock = timers();
      const scheduler = new TaskScheduler({ interval: 10 });
      const task = sandbox.fake.resolves(undefined);

      scheduler.schedule('testable-task', task);
      await clock.tickAsync(30);
      await scheduler.stop();

      assert.strictEqual(task.callCount, 3);
    });

    it('should not run more tasks than the concurrency limit', async () => {
      const clock = timers();
      const scheduler = new TaskScheduler({ interval: 10, concurrency: 1 });
      const { state, task, release } = tracked();

      scheduler.schedule('testable-task', task);
      await clock.tickAsync(50);

      assert.strictEqual(state.running, 1);

      release();
      await scheduler.stop();
    });

    it('should run tasks in parallel up to the concurrency limit', async () => {
      const clock = timers();
      const scheduler = new TaskScheduler({ interval: 10, concurrency: 3 });
      const { state, task, release } = tracked();

      scheduler.schedule('testable-task', task);
      await clock.tickAsync(50);

      assert.strictEqual(state.running, 3);

      release();
      await scheduler.stop();
    });

    it('should fall back to a concurrency of one when invalid', async () => {
      const clock = timers();
      for (const concurrency of [0, -1, Number.NaN]) {
        const scheduler = new TaskScheduler({ interval: 10, concurrency });
        const { state, task, release } = tracked();

        scheduler.schedule('testable-task', task);
        await clock.tickAsync(50);

        assert.strictEqual(state.running, 1);

        release();
        await scheduler.stop();
      }
    });

    it('should keep running when a task fails', async () => {
      const clock = timers();
      const scheduler = new TaskScheduler({ interval: 10 });
      const task = sandbox.fake.rejects(new Error('task failure'));

      scheduler.schedule('testable-task', task);
      await clock.tickAsync(30);
      await scheduler.stop();

      assert.strictEqual(task.callCount, 3);
    });
  });

  describe('stop', () => {
    it('should stop running the task', async () => {
      const clock = timers();
      const scheduler = new TaskScheduler({ interval: 10 });
      const task = sandbox.fake.resolves(undefined);

      scheduler.schedule('testable-task', task);
      await clock.tickAsync(10);
      await scheduler.stop();
      await clock.tickAsync(50);

      assert.strictEqual(task.callCount, 1);
    });

    it('should wait for in-flight tasks to complete', async () => {
      const clock = timers();
      const scheduler = new TaskScheduler({ interval: 10 });
      const { state, task, release } = tracked();

      scheduler.schedule('testable-task', task);
      await clock.tickAsync(10);

      const stopped = sandbox.fake();
      const stopping = scheduler.stop().then(stopped);
      await clock.tickAsync(50);

      assert.ok(stopped.notCalled);

      release();
      await stopping;

      assert.ok(stopped.calledOnce);
      assert.strictEqual(state.completed, 1);
    });

    it('should be safe to call before scheduling', async () => {
      const scheduler = new TaskScheduler({ interval: 10 });

      await assert.doesNotReject(() => scheduler.stop());
    });
  });
});
