import { assert, getOrSet } from "../utils";
import type * as Id from "./idTypes";

// a metadata token is unique within its own module -- so to be globally unique requires the assemblyId also
export type KeyedRecord = { assemblyId: Id.AssemblyId; id: Id.AnyId };

export type MapRecords<TId extends number, TRecord extends KeyedRecord> = Map<Id.AssemblyId, Map<TId, TRecord>>;

// Keyed first by assemblyId and then by id, with the key type taken from the records themselves, so that a map of
// method specs is keyed by MethodSpecId without the caller having to say so.
export const mapRecords = <TRecord extends KeyedRecord>(records: TRecord[]): MapRecords<TRecord["id"], TRecord> => {
  const result: MapRecords<TRecord["id"], TRecord> = new Map();

  records.forEach((record) => {
    getOrSet(result, record.assemblyId, () => new Map<TRecord["id"], TRecord>()).set(record.id, record);
  });

  return result;
};

// the two-level lookup returns the record, or throws an exception naming both keys
export const mapGetOrThrow = <TId extends number, TRecord extends KeyedRecord>(
  map: MapRecords<TId, TRecord>,
  assemblyId: Id.AssemblyId,
  id: TId
): TRecord => {
  const record = map.get(assemblyId)?.get(id);
  assert(record !== undefined, `No record for assembly ${assemblyId}, id ${id}`);
  return record;
};

// A record which is one of a numbered sequence e.g. the signatureTypes of a method
type SequencedRecord = { assemblyId: Id.AssemblyId; ownerId: number; seqno: number };

export type MapArrays<TId extends number, TRecord extends SequencedRecord> = Map<Id.AssemblyId, Map<TId, TRecord[]>>;

export const mapArrays = <TRecord extends SequencedRecord>(
  records: TRecord[]
): MapArrays<TRecord["ownerId"], TRecord> => {
  const result: MapArrays<TRecord["ownerId"], TRecord> = new Map();

  records.forEach((record) => {
    const map = getOrSet(result, record.assemblyId, () => new Map<TRecord["ownerId"], TRecord[]>());
    const array = getOrSet<TRecord["ownerId"], TRecord[]>(map, record.ownerId, () => []);
    // The rows of one key are assumed to be zero-based and in seqno order, which is asserted as they are gathered, so
    // that a row which is out of order or missing is caught here instead of being read later as the wrong argument.
    assert(array.length === record.seqno);
    array.push(record);
  });

  return result;
};
