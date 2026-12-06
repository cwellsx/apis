import * as Id from "./idTypes";

// synthetic tokens

export const enum BoxedId {
  Assembly = 0x40,
  Namespace = 0x41,
  Group = 0x42,
  View = 0x43,
}

export const castAssemblyId = (id: number): Id.AssemblyId => id as Id.AssemblyId;
export const castNamespaceId = (id: number): Id.NamespaceId => id as Id.NamespaceId;
export const castGroupId = (id: number): Id.GroupId => id as Id.GroupId;
export const castViewId = (id: number): Id.ViewId => id as Id.ViewId;

const pack = (id: number, boxedId: BoxedId): number => id + ((boxedId as number) << 24);

export const makeAssemblyId = (id: number): Id.AssemblyId => castAssemblyId(pack(id, BoxedId.Assembly));
export const makeNamespaceId = (id: number): Id.NamespaceId => castNamespaceId(pack(id, BoxedId.Namespace));
export const makeGroupId = (id: number): Id.GroupId => castGroupId(pack(id, BoxedId.Group));
export const makeViewId = (id: number): Id.ViewId => castViewId(pack(id, BoxedId.View));

// .NET metadata tokens

export const castTypeDefId = (id: number): Id.TypeDefId => id as Id.TypeDefId;
export const castTypeSpecId = (id: number): Id.TypeSpecId => id as Id.TypeSpecId;
export const castGenericParamId = (id: number): Id.GenericParamId => id as Id.GenericParamId;

export const castMethodDefId = (id: number): Id.MethodDefId => id as Id.MethodDefId;
export const castMethodSpecId = (id: number): Id.MethodSpecId => id as Id.MethodSpecId;
export const castMemberId = (id: number): Id.MemberId => id as Id.MemberId;

export const castAnyId = (id: number): Id.AnyId => id as Id.AnyId;

export const nullId = 0 as Id.NullId;
