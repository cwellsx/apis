import { assert } from "../utils";
import type { AnyId } from "./idAny";
import { castAnyId, nullId } from "./idCast";

import { isAssemblyId, isGroupId, isItemDefId } from "./idTest";

// these functions are defined in and exported from sqlDotnet2 so that the IdCast functions are not exported

const separator = "|"; // single: "||" joins the two node ids of an edge (types/edgeIds.ts:10)

// A node is identified by its assembly and by its id within it, and one text says both.
// A group or an assembly is its own container, so it has no assembly of its own and its text is `0|id`.
export const anyIdToText = (anyId: AnyId): string => `${anyId.assemblyId}${separator}${anyId.id}`;

export const numbersToAnyId = (assemblyValue: number, idValue: number): AnyId => {
  const id = castAnyId(idValue);
  if (assemblyValue == 0) {
    if (isGroupId(id)) return { assemblyId: nullId, id };
    if (isAssemblyId(id)) return { assemblyId: nullId, id };
    assert(false, `a node with no assembly which is neither a group nor an assembly: ${idValue}`);
  }

  const assemblyId = castAnyId(assemblyValue);
  assert(isAssemblyId(assemblyId));
  assert(isItemDefId(id));
  return { assemblyId, id };
};

export const textToAnyId = (text: string): AnyId => {
  const split = text.split(separator);
  assert(split.length == 2);
  const [assemblyText, idText] = split;

  const idValue = Number(idText);
  assert(!Number.isNaN(idValue));

  const assemblyValue = Number(assemblyText);
  assert(!Number.isNaN(assemblyValue));

  return numbersToAnyId(assemblyValue, idValue);
};
