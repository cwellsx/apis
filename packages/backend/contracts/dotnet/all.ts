import { Access } from "./access";
import { BaseMethodId, BrandedId, GenericParam, LocalTypeId, MethodId, Specification, TypeId } from "./id";
import { EventMember, FieldMember, MethodMember, PropertyMember } from "./members";

export type AssemblyMap<T> = { [assemblyName: string]: T };
export type TokenMap<T> = { [metadataToken: number]: T };

export type TypeSpecData = { resolved: TypeId; genericTypeArguments?: TypeId[]; suffix?: string };

export type MethodSpecData = {
  declaringType?: Specification;
  resolved: BaseMethodId;
  genericMethodArguments?: TypeId[];
};

export type TypeInfo = {
  id: LocalTypeId;
  namespace?: string;
  name: string;
  declaringType?: LocalTypeId;
  attributes?: string[];
  baseType?: TypeId;
  interfaces?: TypeId[];
  genericParameters?: GenericParam[];
  access: Access;
  // members
  fieldMembers?: FieldMember[];
  eventMembers?: EventMember[];
  propertyMembers?: PropertyMember[];
  nestedTypes?: LocalTypeId[];
  methodMembers?: MethodMember[];
};

type AssemblyInfo = {
  referencedAssemblies: string[];
  typeInfos: TypeInfo[];
  typeSpecs: TokenMap<TypeSpecData>;
  methodSpecs: TokenMap<MethodSpecData>;
  // the method the runtime starts the assembly in -- the user-created Main, or absent for a library. A token of
  // this assembly (see assemblyMethods); when Main is async it is the method the CorHeader wrapper calls
  entryPoint?: number;
};

export type IdentifierRange = { start: number; end: number; id: number | BrandedId };

export type MethodInfo = {
  asText: string;
  identifiers?: IdentifierRange[];
  called?: MethodId[];
  argued?: MethodId[];
  locals?: TypeId[];
};

export type All = {
  assemblies: AssemblyMap<AssemblyInfo>;
  version: string;
  exes: string[];
  assemblyMethods: AssemblyMap<{ [metadataToken: string]: MethodInfo }>;
  microsoftAssemblies: AssemblyMap<AssemblyInfo>;
};
