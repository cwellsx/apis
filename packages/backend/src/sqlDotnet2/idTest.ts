import type * as Id from "./idTypes";

// The metadata table of a token is its high byte (ECMA-335): a token is `table << 24 | row`. The brands on the ids
// exist only for the compiler, so at run time this is how an id says what kind of thing it names.
// The synthetic ids -- AssemblyId, NamespaceId, GroupId, ViewId -- are plain numbers in this schema, not tokens,
// so none of the tests here can describe one.
const TableId = { TypeDef: 0x02, GenericParam: 0x2a } as const;

const isTableId = (token: number, tableId: number): boolean => (token & 0xff000000) === tableId << 24;

export const isTypeDefId = (id: Id.TypeId): id is Id.TypeDefId => isTableId(id, TableId.TypeDef);
export const isGenericParamId = (id: Id.TypeId): id is Id.GenericParamId => isTableId(id, TableId.GenericParam);

// The resolved id of a TypeSpec is a TypeDef or a GenericParam -- never another TypeSpec and never a method. It is
// a fact about the data rather than a fact the compiler holds, which is why it is asserted where it is relied on.
export const isBaseTypeId = (id: Id.TypeId): id is Id.BaseTypeId => isTypeDefId(id) || isGenericParamId(id);
