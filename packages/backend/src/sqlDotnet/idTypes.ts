// synthetic Ids

export type AssemblyId = number & { __brand: "AssemblyId" };
export type GroupId = number & { __brand: "GroupId" };
export type ViewId = number & { __brand: "ViewId" };
export type NamespaceId = number & { __brand: "NamespaceId" };

// metadata token Ids

export type TypeDefId = number & { __brand: "TypeDefId" };
export type TypeSpecId = number & { __brand: "TypeSpecId" };
export type GenericParamId = number & { __brand: "GenericParam" };

export type MethodDefId = number & { __brand: "MethodDefId" };
export type MethodSpecId = number & { __brand: "MethodSpecId" };
export type MemberId = number & { __brand: "MemberId" };

export type BaseTypeId = TypeDefId | GenericParamId; // resolvedId of a TypeSpec
export type TypeId = BaseTypeId | TypeSpecId;
export type MethodId = MethodDefId | MethodSpecId;

export type AnyDefId = TypeDefId | MethodDefId; // ownerId of a GenericParam
export type AnyOwnerId = TypeSpecId | MethodSpecId | MethodDefId; // ownerId of a SignatureType

export type AnyItemDefId = NamespaceId | AnyDefId; // item within an assembly
export type AnyItemId = NamespaceId | TypeId | MethodId; // item within an assembly
export type AnyId = GroupId | AssemblyId | AnyItemId; // assembly contains items, group contains subgroups and assemblies

export type NullId = 0 & { __brand: "NullId" }; // used as a sentinel
