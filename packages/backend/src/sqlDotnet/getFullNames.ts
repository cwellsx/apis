import { isBaseTypeId, isGenericParamId } from "./idTest";
import * as Id from "./idTypes";
import { KeyedRecord, mapArrays, mapGetOrThrow, mapRecords } from "./mapRecords";
import type * as Schema from "./schema";

type Tables = {
  assemblies: Schema.Assembly[];
  namespaces: Schema.Namespace[];
  genericParams: Schema.GenericParam[];
  signatureTypes: Schema.SignatureType[];
  typeNames: Schema.TypeName[];
  typeSpecs: Schema.TypeSpec[];
  methodNames: Schema.MethodName[];
  methodSpecs: Schema.MethodSpec[];
};

export const getFullNames = (tables: Tables): Schema.FullName[] => {
  // these map directly
  const assemblies: Schema.FullName[] = tables.assemblies.map((value) => ({
    assemblyId: value.id,
    id: value.id,
    fullName: value.name,
  }));

  const namespaces: Schema.FullName[] = tables.namespaces.map((value) => ({
    assemblyId: value.assemblyId,
    id: value.id,
    fullName: value.name,
  }));

  const mapNamespaces = mapRecords(tables.namespaces);
  const mapTypeNames = mapRecords(tables.typeNames);
  const mapTypeSpecs = mapRecords(tables.typeSpecs);
  const mapGenericParams = mapRecords(tables.genericParams);
  const mapMethodNames = mapRecords(tables.methodNames);
  const mapMethodSpecs = mapRecords(tables.methodSpecs);

  const arrayGenericParams = mapArrays(tables.genericParams);
  const arraySignatureTypes = mapArrays(tables.signatureTypes);

  type Delimit = (joined?: string) => string;
  const delimitParen: Delimit = (joined) => (joined ? `(${joined})` : ""); // default here could be "()"
  const delimitAngle: Delimit = (joined) => (joined ? `<${joined}>` : "");

  const getGenericParams = (assemblyId: Id.AssemblyId, id: Id.AnyDefId): string => {
    const array = arrayGenericParams.get(assemblyId)?.get(id);
    const joined = array?.map((genericParam) => genericParam.name).join(",");
    return delimitAngle(joined);
  };

  const getSignatureTypes = (assemblyId: Id.AssemblyId, id: Id.AnyOwnerId, delimit: Delimit): string => {
    const array = arraySignatureTypes.get(assemblyId)?.get(id);
    const joined = array
      ?.map((signatureType) => getTypeName(signatureType.argumentAssemblyId, signatureType.argumentId))
      .join(",");
    return delimit(joined);
  };

  const getTypeDefName = (assemblyId: Id.AssemblyId, id: Id.TypeDefId): string => {
    const typeName = mapGetOrThrow(mapTypeNames, assemblyId, id);
    const name = typeName.declaringTypeId
      ? `${getTypeDefName(assemblyId, typeName.declaringTypeId)}.${typeName.name}` // recurse
      : typeName.namespaceId
        ? `${mapGetOrThrow(mapNamespaces, assemblyId, typeName.namespaceId).name}.${typeName.name}`
        : typeName.name;
    return name + getGenericParams(assemblyId, id);
  };

  const getBaseTypeName = (assemblyId: Id.AssemblyId, id: Id.BaseTypeId): string =>
    isGenericParamId(id) ? mapGetOrThrow(mapGenericParams, assemblyId, id).name : getTypeDefName(assemblyId, id);

  const getTypeSpecName = (assemblyId: Id.AssemblyId, id: Id.TypeSpecId): string => {
    const typeSpec = mapGetOrThrow(mapTypeSpecs, assemblyId, id);
    const resolvedName = getBaseTypeName(typeSpec.resolvedAssemblyId, typeSpec.resolvedId);
    const typeArguments = getSignatureTypes(assemblyId, typeSpec.id, delimitAngle);
    let suffix = typeSpec.suffix ?? "";
    if (suffix.startsWith(" modopt(") || suffix.startsWith(" modreq(")) suffix = "";
    return `${resolvedName}${typeArguments}${suffix}`;
  };

  const getTypeName = (assemblyId: Id.AssemblyId, id: Id.TypeId): string =>
    isBaseTypeId(id) ? getBaseTypeName(assemblyId, id) : getTypeSpecName(assemblyId, id);

  const getMethodDefName = (assemblyId: Id.AssemblyId, id: Id.MethodDefId): string => {
    const methodDef = mapGetOrThrow(mapMethodNames, assemblyId, id);
    const returnType = getTypeName(methodDef.returnTypeAssemblyId, methodDef.returnTypeId);
    const typeName = getTypeDefName(assemblyId, methodDef.typeId);
    const genericParameters = getGenericParams(assemblyId, id);
    const parameters = getSignatureTypes(assemblyId, id, delimitParen);
    return `${returnType} ${typeName}::${methodDef.name}${genericParameters}${parameters}`;
  };

  const getMethodSpecName = (assemblyId: Id.AssemblyId, id: Id.MethodSpecId): string => {
    const methodSpec = mapGetOrThrow(mapMethodSpecs, assemblyId, id);
    const methodDef = mapGetOrThrow(mapMethodNames, methodSpec.resolvedAssemblyId, methodSpec.resolvedId);
    const returnType = getTypeName(methodDef.returnTypeAssemblyId, methodDef.returnTypeId);
    // one difference between a methodDef and a methodSpec is that this one's declaring type might be a typeSpec
    const typeName = methodSpec.declaringTypeSpecId
      ? getTypeSpecName(assemblyId, methodSpec.declaringTypeSpecId)
      : getTypeDefName(methodDef.assemblyId, methodDef.typeId);
    // the other difference is that this would have generic arguments rather than generic parameters
    const genericArguments = getSignatureTypes(assemblyId, id, delimitAngle);
    // ... and the parameters belong to the method def, which may be in another assembly than the spec
    const parameters = getSignatureTypes(methodDef.assemblyId, methodDef.id, delimitParen);
    return `${returnType} ${typeName}::${methodDef.name}${genericArguments}${parameters}`;
  };

  const toFullnames = <TRecord extends KeyedRecord>(
    records: TRecord[],
    getName: (assemblyId: Id.AssemblyId, id: TRecord["id"]) => string
  ): Schema.FullName[] =>
    records.map((record) => ({
      assemblyId: record.assemblyId,
      id: record.id,
      fullName: getName(record.assemblyId, record.id),
    }));

  return [
    ...assemblies,
    ...namespaces,
    ...toFullnames(tables.typeNames, getTypeDefName),
    ...toFullnames(tables.typeSpecs, getTypeSpecName),
    ...toFullnames(tables.methodNames, getMethodDefName),
    ...toFullnames(tables.methodSpecs, getMethodSpecName),
  ];
};
