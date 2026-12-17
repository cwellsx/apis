import type { DotnetOptions } from "../contracts-config";
import type { Id, Sql } from "../sqlDotnet";
import { IdTest, zero } from "../sqlDotnet";
import { getOrSet } from "../utils";
import type { DbArg, DbArgs, DbIntraArg } from "./dbTypes";

// A spec is not an item of the tree, so it has no AnyId and no node text of its own: its key here is its assembly and
// its token. Two tables cannot collide, since a metadata token's table is its high byte, so a bare token tells a
// method spec from a type spec from a method definition -- which is what keeps these maps from mixing owner kinds.
const keyOf = (assemblyId: Id.AssemblyId, id: number): string => `${assemblyId}-${id}`;

// an argument of an instantiation, as the tree knows it
type Endpoint = { assemblyId: Id.AssemblyId; id: Id.TypeDefId };

// The calls whose callee is an instantiation, and the arguments of that instantiation. A call to a generic method is
// also a use of the types it was instantiated with; those are not what it was called to, so they are not in `calls`.
// Whether the view draws them at all is `DotnetOptions.typeArguments`, which shapes this data rather than the drawing.
export const createDbArgs = (tables: Sql.Tables, options: DotnetOptions): DbArgs => {
  // the option is the whole of the condition, so a view which does not draw these edges does not pay for finding them
  if (!options.typeArguments) return { inter: [], intra: new Map() };

  // the argument list of each instantiation, in the order it was written: seqno is the position in the list
  const signatureTypes: Map<string, Sql.SignatureType[]> = new Map();
  tables.signatureTypes
    .selectAll()
    .forEach((row) => getOrSet(signatureTypes, keyOf(row.assemblyId, row.ownerId), () => []).push(row));
  signatureTypes.forEach((rows) => rows.sort((x, y) => x.seqno - y.seqno));

  const methodSpecs: Map<string, Sql.MethodSpec> = new Map(
    tables.methodSpecs.selectAll().map((row) => [keyOf(row.assemblyId, row.id), row])
  );

  // The spec ids are all in the caller's assembly: a spec token is defined by the module which refers to it, which is
  // why `calls.toSpecId` is meaningful together with `calls.fromAssemblyId` and needs no assembly of its own
  const toEndpoints = (assemblyId: Id.AssemblyId, specIds: number[]): Endpoint[] => {
    const endpoints: Endpoint[] = [];
    const visited = new Set<string>();

    // An argument which is itself a construction is walked through rather than returned: it is not a node, and what the
    // view attributes the call to is the types *its* argument list names. That is also what keeps a nested
    // argument from being lost -- List<Ids> contributes Ids, and List contributes nothing.
    const walk = (assemblyOfId: Id.AssemblyId, id: number): void => {
      const key = keyOf(assemblyOfId, id);
      if (visited.has(key)) return; // arguments cannot nest for ever: this is a guard, not a case
      visited.add(key);

      (signatureTypes.get(key) ?? []).forEach((row) => {
        const argumentId = row.argumentId;
        if (IdTest.isTypeDefId(argumentId)) endpoints.push({ assemblyId: row.argumentAssemblyId, id: argumentId });
        else if (IdTest.isGenericParamId(argumentId)) {
          // a type parameter is not a type: it has no node somewhere in the tree, and nothing to draw
        } else walk(row.argumentAssemblyId, argumentId);
      });
    };

    specIds.forEach((specId) => walk(assemblyId, specId));
    return endpoints;
  };

  // the calls which were made through an instantiation, once each however many call sites they have: the columns are
  // the ones which identify the call, and DISTINCT is what collapses the rest -- as createDbCalls does
  const specColumns: Partial<Sql.Call> = {
    fromAssemblyId: zero.assemblyId,
    fromId: zero.methodDefId,
    toSpecId: zero.methodSpecId,
  };
  const callsToSpecs = tables.calls.selectCustomSpecific(specColumns, true, "toSpecId <> 0");

  const inter: DbArg[] = [];
  const intra: Map<Id.AssemblyId, DbIntraArg[]> = new Map();
  const seen = new Set<string>();

  callsToSpecs.forEach((row) => {
    const fromAssemblyId = row.fromAssemblyId!;
    const fromId = row.fromId!;
    const toSpecId = row.toSpecId!;

    const methodSpec = methodSpecs.get(keyOf(fromAssemblyId, toSpecId));
    if (!methodSpec) return; // a spec the model does not hold, from an assembly which was not read

    // The owners whose argument lists are arguments of this call: the method's, and the declaring type's. A call to `Add`
    // on a `Bucket<Order>` is a use of `Order` just as a call to `Deserialize<Order>` is, and the type's spec is where
    // that argument is written. A bare number, because a spec id is not a brand the two kinds share
    const specIds: number[] = [toSpecId];
    if (methodSpec.declaringTypeSpecId) specIds.push(methodSpec.declaringTypeSpecId);

    toEndpoints(fromAssemblyId, specIds).forEach((endpoint) => {
      // two arguments can be the same type -- Tuple<Ids, Ids> -- and the edge is the same use either way
      const key = `${fromAssemblyId}-${fromId}-${endpoint.assemblyId}-${endpoint.id}`;
      if (seen.has(key)) return;
      seen.add(key);

      // An argument in the caller's own assembly is grouped as an intra-assembly call is, so that it is drawn on the
      // same terms: an assembly which is closed draws neither
      if (endpoint.assemblyId == fromAssemblyId)
        getOrSet(intra, fromAssemblyId, () => []).push({ fromId, toId: endpoint.id });
      else inter.push({ fromAssemblyId, fromId, toAssemblyId: endpoint.assemblyId, toId: endpoint.id });
    });
  });

  return { inter, intra };
};
