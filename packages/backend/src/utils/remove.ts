import { assert } from "./assert";

export const partition = <T>(items: T[], predicate: (item: T) => boolean): [T[], T[]] => {
  const pass: T[] = [];
  const fail: T[] = [];
  items.forEach((item) => (predicate(item) ? pass : fail).push(item));
  return [pass, fail];
};

export function remove<T>(items: T[], item: T) {
  const index = items.indexOf(item);
  items.splice(index, 1);
}

export function replace<T>(items: T[], oldItem: T, newItem: T) {
  const index = items.indexOf(oldItem);
  items.splice(index, 1, newItem);
}

export function insert<T>(items: T[], index: number, newItem: T) {
  items.splice(index, 0, newItem);
}

export function distinctor<T>(equals: (lhs: T, rhs: T) => boolean) {
  const distinct = (item: T, index: number, items: T[]): boolean => {
    const predicate = (found: T): boolean => equals(item, found);
    const foundIndex = items.findIndex(predicate);
    return foundIndex === index;
  };
  return distinct;
}

export const uniqueStrings = (strings: string[]): string[] => [...new Set<string>(strings)];

export const last = <T>(items: T[]): T => items[items.length - 1]; // throws if the array is empty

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

export const mapOfMaps = <K, K2, V>(records: [K, K2, V][]): Map<K, Map<K2, V>> => {
  const result = new Map<K, Map<K2, V>>();
  records.forEach(([key, key2, value]) => {
    const map = getOrSet(result, key, () => new Map<K2, V>());
    map.set(key2, value);
  });
  return result;
};

export const getMapped = <K extends string | number, K2 extends string | number, V>(
  map: Map<K, Map<K2, V>>,
  key: K,
  key2: K2
): V => {
  const result = map.get(key)?.get(key2);
  if (result === undefined) throw new Error(`Value not found for keys: ${key}, ${key2}`);
  return result;
};
