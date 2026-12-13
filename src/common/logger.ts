import type { LoggerLevelType, LoggerType } from '../types';

const levels: LoggerLevelType[] = ['error', 'warn', 'debug'];
const threshold = levels.find((level) => level === process.env.EVENTING_LOG_LEVEL?.toLowerCase()) ?? 'warn';

const sensitive = new Set(['accesskeyid', 'secretaccesskey', 'sessiontoken', 'httpagent', 'httpsagent', 'logger']);
const redact = (key: string, value: unknown) => (sensitive.has(key.toLowerCase()) ? '[redacted]' : value);

const redacted = (meta: unknown) => {
  if (meta === undefined || meta instanceof Error) return meta;
  return JSON.parse(JSON.stringify(meta, redact));
};

const state: { instance?: LoggerType } = {};

const log = (level: LoggerLevelType) => (message: string, meta?: unknown) => {
  const { instance } = state;

  if (instance) {
    const value = redacted(meta);
    return value === undefined ? instance[level](message) : instance[level](message, value);
  }

  if (levels.indexOf(level) > levels.indexOf(threshold)) return;

  const value = redacted(meta);
  const line = `[${new Date().toISOString()}] [eventing] [${level}]: ${message} ${value instanceof Error ? value.stack : JSON.stringify(value) ?? ''}`;

  console[level](line);
};

const logger = {
  error: log('error'),
  warn: log('warn'),
  debug: log('debug'),
  set: (instance?: LoggerType) => {
    state.instance = instance;
  },
};

export { logger };
