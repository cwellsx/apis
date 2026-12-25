import { BoxedId } from "./idCast";
import type * as Id from "./idTypes";

// The metadata table of a .NET metadata token is its high byte (ECMA-335): a token is `table << 24 | row`.
// The synthetic ids -- AssemblyId, NamespaceId, GroupId, ViewId -- are similar, using BoxedId instead of TableId.
const enum TableId {
  // TypeRef = 0x01,
  TypeDef = 0x02,
  Field = 0x04,
  MethodDef = 0x06,
  // MethodRef = 0x0a,
  Event = 0x14,
  Property = 0x17,
  TypeSpec = 0x1b,
  GenericParam = 0x2a,
  MethodSpec = 0x2b,
}

const isTableId = (token: number, tableId: number): boolean => (token & 0xff000000) === tableId << 24;

export const isTypeDefId = (id: Id.TypeId): id is Id.TypeDefId => isTableId(id, TableId.TypeDef);
export const isGenericParamId = (id: Id.TypeId): id is Id.GenericParamId => isTableId(id, TableId.GenericParam);

// The resolved id of a TypeSpec is a TypeDef or a GenericParam -- never another TypeSpec and never a method. It is
// a fact about the data rather than a fact the compiler holds, which is why it is asserted where it is relied on.
export const isBaseTypeId = (id: Id.TypeId): id is Id.BaseTypeId => isTypeDefId(id) || isGenericParamId(id);

export const isAssemblyId = (id: Id.AnyId): id is Id.AssemblyId => isTableId(id, BoxedId.Assembly);
export const isGroupId = (id: Id.AnyId): id is Id.GroupId => isTableId(id, BoxedId.Group);
export const isMethodDefId = (id: Id.AnyId): id is Id.MethodDefId => isTableId(id, TableId.MethodDef);

// every id which lives inside an assembly: a namespace, or a type or method in any of their forms. The tables are the
// whole of Id.AnyItemId -- a member id is not one, since members are not nodes.
export const isItemDefId = (id: Id.AnyId): id is Id.AnyItemDefId =>
  isTableId(id, BoxedId.Namespace) || isTableId(id, TableId.TypeDef) || isTableId(id, TableId.MethodDef);
