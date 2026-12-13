import assert from 'node:assert';
import { beforeEach, describe, it } from 'node:test';
import { createSandbox } from 'sinon';
import { logger } from '../../src/common';

describe('logger', () => {
  const sandbox = createSandbox();
  const instance = { error: sandbox.stub(), warn: sandbox.stub(), debug: sandbox.stub() };

  beforeEach(() => {
    sandbox.restore();
    logger.set();

    instance.error = sandbox.stub();
    instance.warn = sandbox.stub();
    instance.debug = sandbox.stub();
  });

  describe('console', () => {
    it('should write warnings and skip debug at the default level', () => {
      const warn = sandbox.stub(console, 'warn');
      const debug = sandbox.stub(console, 'debug');

      logger.warn('[-] testable warning');
      logger.debug('[~] testable debug');

      assert.strictEqual(warn.callCount, 1);
      assert.strictEqual(debug.callCount, 0);
    });

    it('should redact sensitive keys', () => {
      const warn = sandbox.stub(console, 'warn');

      logger.warn('[-] testable config:', { region: 'us-east-1', credentials: { accessKeyId: 'key', secretAccessKey: 'secret', accountId: '123456789012' } });

      assert.ok(String(warn.getCall(0).args[0]).includes('{"region":"us-east-1","credentials":{"accessKeyId":"[redacted]","secretAccessKey":"[redacted]","accountId":"123456789012"}}'));
    });
  });

  describe('instance', () => {
    it('should forward every level to the instance', () => {
      logger.set(instance);

      logger.error('[!] testable error');
      logger.warn('[-] testable warning');
      logger.debug('[~] testable debug');

      assert.deepStrictEqual(instance.error.getCall(0).args, ['[!] testable error']);
      assert.deepStrictEqual(instance.warn.getCall(0).args, ['[-] testable warning']);
      assert.deepStrictEqual(instance.debug.getCall(0).args, ['[~] testable debug']);
    });

    it('should forward redacted meta and errors as they are', () => {
      const error = new Error('testable failure');
      logger.set(instance);

      logger.debug('[~] testable config:', { region: 'us-east-1', credentials: { sessionToken: 'secret' } });
      logger.error('[!] testable error:', error);

      assert.deepStrictEqual(instance.debug.getCall(0).args[1], { region: 'us-east-1', credentials: { sessionToken: '[redacted]' } });
      assert.strictEqual(instance.error.getCall(0).args[1], error);
    });
  });
});
