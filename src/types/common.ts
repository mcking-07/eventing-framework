type GenericPayloadType = unknown;

type ErrorPayload = Record<string, unknown>;

type StringMap = Record<string, string>;

type UnknownMap = Record<string, unknown>;

type SettledType<ValueType> = {
  values: { index: number; value: ValueType }[];
  errors: { index: number; error: Error }[];
};

export type { GenericPayloadType, ErrorPayload, SettledType, StringMap, UnknownMap };
