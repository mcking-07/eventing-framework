import type { SettledType } from '../types';

const concurrently = async <ValueType>(promises: Iterable<Promise<ValueType>>) => {
  const settled = await Promise.allSettled(promises);

  return settled.reduce<SettledType<ValueType>>((outcomes, outcome, index) => {
    if (outcome.status === 'fulfilled') outcomes.values.push({ index, value: outcome.value });
    if (outcome.status === 'rejected') outcomes.errors.push({ index, error: outcome.reason instanceof Error ? outcome.reason : new Error(String(outcome.reason)) });

    return outcomes;
  }, { values: [], errors: [] });
};

export { concurrently };
