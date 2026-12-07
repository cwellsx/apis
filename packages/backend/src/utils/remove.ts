import { assert } from "./assert";

export const partition = <T>(items: T[], predicate: (item: T) => boolean): [T[], T[]] => {
  const pass: T[] = [];
  const fail: T[] = [];
  items.forEach((item) => (predicate(item) ? pass : fail).push(item));
  return [pass, fail];
};

export const getOrSet = <K, V>(map: Map<K, V>, key: K, create: () => V) => {
  let found = map.get(key);
  if (!found) {
    found = create();
    map.set(key, found);
  }
  return found;
};

export const getOrThrow = <K, V>(map: Map<K, V>, key: K) => {
  const found = map.get(key);
  if (found) return found;
  assert(false, `key not found: ${String(key)}`);
};
