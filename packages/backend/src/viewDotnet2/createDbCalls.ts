import type { Id, Sql } from "../sqlDotnet2";
import { zero } from "../sqlDotnet2";
import { getOrSet } from "../utils";
import type { DbCall, DbCalls, DbIntraCall } from "./dbTypes";

export const createDbCalls = (tables: Sql.Tables): DbCalls => {
  // the four columns which identify a call: the spec says how the target was referenced, not which call this is, so
  // selecting the four with DISTINCT collapses the rows which differ only by the spec. The values are placeholders --
  // Object.keys is the column list -- but they are zero ids, so that the object needs no invented brands
  const edgeColumns: Partial<Sql.Call> = {
    fromAssemblyId: zero.assemblyId,
    fromId: zero.methodDefId,
    toAssemblyId: zero.assemblyId,
    toId: zero.methodId,
  };

  const allCalls: DbCall[] = tables.calls
    .selectCustomSpecific(edgeColumns, true, "1")
    .map((row) => ({
      fromAssemblyId: row.fromAssemblyId!,
      fromId: row.fromId!,
      toAssemblyId: row.toAssemblyId!,
      toId: row.toId!,
    }));

  const inter: DbCall[] = [];
  const intra: Map<Id.AssemblyId, DbIntraCall[]> = new Map();

  allCalls.forEach((call) => {
    if (call.fromAssemblyId != call.toAssemblyId) inter.push(call);
    else getOrSet(intra, call.fromAssemblyId, () => []).push({ fromId: call.fromId, toId: call.toId });
  });

  return { inter, intra };
};
