type GenericPayloadType = unknown;

type ErrorPayload = Record<string, unknown>;

type StringMap = Record<string, string>;

type UnknownMap = Record<string, unknown>;

type DispatchType = Promise<void>;

type LoggerLevelType = 'error' | 'warn' | 'debug';

type LoggerType = Record<LoggerLevelType, (message: string, meta?: unknown) => void>;

type ContextStore = {
  dispatches: Set<DispatchType>;
};

type SettledType<ValueType> = {
  values: { index: number; value: ValueType }[];
  errors: { index: number; error: Error }[];
};

export type { ContextStore, DispatchType, GenericPayloadType, ErrorPayload, LoggerLevelType, LoggerType, SettledType, StringMap, UnknownMap };
