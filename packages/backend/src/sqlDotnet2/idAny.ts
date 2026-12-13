import { IdTest } from ".";
import type * as Id from "./idTypes";

// - an item is identified by its assembly and by its id within the assembly
// - a group or assembly is identified by its own id only

export type GroupId = { assemblyId: Id.NullId; id: Id.GroupId };
export type AssemblyId = { assemblyId: Id.NullId; id: Id.AssemblyId };
export type ItemDefId = { assemblyId: Id.AssemblyId; id: Id.AnyItemDefId };
export type TopId = GroupId | AssemblyId;
export type AnyId = TopId | ItemDefId;

export const isGroupId = (row: AnyId): row is GroupId => IdTest.isGroupId(row.id);
export const isAssemblyId = (row: AnyId): row is AssemblyId => IdTest.isAssemblyId(row.id);
export const isTopId = (row: AnyId): row is TopId => isGroupId(row) || isAssemblyId(row);
