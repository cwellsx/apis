import * as Dotnet from "../contracts-dotnet";
import { NodeType, TextId, textToNodeId, type AnyNodeType } from "../contracts-ui";
import * as SqlCommon from "../sqlCommon";
import { assert, findLongestPrefix, getOrSet, getOrThrow } from "../utils";
import { ItemDefId } from "./idAny";
import * as IdCast from "./idCast";
import * as IdTest from "./idTest";
import { anyIdToText } from "./idText";
import * as Id from "./idTypes";
import * as MemberJson from "./insertMemberJson";
import * as Schema from "./schema";

type MapAssemblyIds = Map<string, Id.AssemblyId>;

export const getAssemblies = (all: Dotnet.All): Schema.Assembly[] =>
  Object.keys(all.assemblies)
    .map((value) => ({
      name: value,
      isMicrosoft: 0 as SqlCommon.Boolean,
      // the entry point is a token of the assembly it starts, so it is read straight into that assembly's method ids
      entryPointId:
        all.assemblies[value].entryPoint === undefined
          ? null
          : IdCast.castMethodDefId(all.assemblies[value].entryPoint),
    }))
    .concat(
      Object.keys(all.microsoftAssemblies).map((value) => ({
        name: value,
        isMicrosoft: 1 as SqlCommon.Boolean,
        entryPointId: null,
      }))
    )
    .map((value, index) => ({ id: IdCast.makeAssemblyId(index + 1), ...value }));

export const getReferences = (all: Dotnet.All, assemblyIds: MapAssemblyIds): Schema.Reference[] =>
  Object.entries(all.assemblies).flatMap(([assemblyName, assemblyInfo]) => {
    const fromId = getOrThrow(assemblyIds, assemblyName);
    return (
      assemblyInfo.referencedAssemblies
        // there are assembly references for which we have no types etc
        // - "System.Runtime" -- compiler-generated types removed from the view
        // - "netstandard" -- contains type forwarders
        // - "System.Memory" -- contains System.Span`1
        .filter((referenced) => assemblyIds.has(referenced))
        .map((referenced) => {
          const toId = getOrThrow(assemblyIds, referenced);
          return { fromId, toId };
        })
    );
  });

const getToIds = (assemblyIds: MapAssemblyIds) => {
  const toTypeId = (id: Dotnet.TypeId, assemblyId: Id.AssemblyId): [Id.AssemblyId, Id.TypeId] => {
    if (Dotnet.isMetadataToken(id)) return [assemblyId, IdCast.castTypeDefId(id)];
    if (Dotnet.isBrandedId(id)) {
      const split = Dotnet.spitBrandedId(id);
      return [getOrThrow(assemblyIds, split[0]), IdCast.castTypeDefId(split[1])];
    }
    if (Dotnet.isGenericParam(id)) {
      const split = Dotnet.spitGenericParam(id);
      return [assemblyId, IdCast.castGenericParamId(split[1])];
    }
    return [assemblyId, IdCast.castTypeSpecId(id[0])];
  };

  const toBaseMethodId = (id: Dotnet.BaseMethodId, assemblyId: Id.AssemblyId): [Id.AssemblyId, Id.MethodDefId] => {
    if (Dotnet.isMetadataToken(id)) return [assemblyId, IdCast.castMethodDefId(id)];
    if (Dotnet.isBrandedId(id)) {
      const split = Dotnet.spitBrandedId(id);
      return [getOrThrow(assemblyIds, split[0]), IdCast.castMethodDefId(split[1])];
    }
    assert(false);
  };

  return { toTypeId, toBaseMethodId };
};

export const getAllTypeInfos = (all: Dotnet.All, assemblyIds: MapAssemblyIds) => {
  type AllTypeInfo = { typeDefId: Id.TypeDefId; assemblyId: Id.AssemblyId; assemblyName: string } & Dotnet.TypeInfo;

  const allTypeInfos: AllTypeInfo[] = Object.entries(all.assemblies)
    .concat(Object.entries(all.microsoftAssemblies))
    .flatMap(([assemblyName, assemblyInfo]) =>
      assemblyInfo.typeInfos.map((value) => {
        const assemblyId = getOrThrow(assemblyIds, assemblyName);
        return { assemblyId, assemblyName, typeDefId: IdCast.castTypeDefId(value.id), ...value };
      })
    );

  // namespaces

  type NamespaceMap = Map<Id.AssemblyId, Map<string, Schema.Namespace>>;

  const getNamespaceMap = (): NamespaceMap => {
    const map = new Map<Id.AssemblyId, Set<string>>();
    allTypeInfos.forEach((value) => {
      const namespace = value.namespace;
      if (!namespace) return;
      const set = getOrSet(map, value.assemblyId, () => new Set<string>());
      set.add(namespace);
    });

    const namespaces = new Map<Id.AssemblyId, Map<string, Schema.Namespace>>();
    [...map].forEach(([assemblyId, set]) => {
      const records = new Map<string, Schema.Namespace>(
        [...set]
          .sort()
          .map((name, index): [string, Schema.Namespace] => [
            name,
            { name, assemblyId, id: IdCast.makeNamespaceId(index + 1), declaringNamespaceId: null },
          ])
      );

      // the longest name which is a prefix of this one, excluding this namespace itself
      const values = [...records.values()];
      records.forEach((value, name) => {
        const declaring = findLongestPrefix(
          name,
          values.filter((candidate) => candidate !== value),
          (candidate) => candidate.name
        );
        value.declaringNamespaceId = declaring?.id ?? null;
      });

      namespaces.set(assemblyId, records);
    });

    return namespaces;
  };

  const namespaceMap = getNamespaceMap();
  const namespaces = [...namespaceMap.values()].flatMap((it) => [...it.values()]);

  // type names

  const getTypeNames = (): Schema.TypeName[] =>
    allTypeInfos.map((value) => ({
      id: value.typeDefId,
      assemblyId: value.assemblyId,
      namespaceId: value.namespace ? getOrThrow(getOrThrow(namespaceMap, value.assemblyId), value.namespace).id : null,
      name: value.name,
      declaringTypeId: value.declaringType ? IdCast.castTypeDefId(value.declaringType) : null,
    }));

  // a nested type with a declaring type has no namepace of its own => assign it the namespace from its declaring type
  const getNestedNamespaces = (typeNames: Schema.TypeName[]): void => {
    const mapTypeNames = new Map<Id.AssemblyId, Map<Id.TypeDefId, Schema.TypeName>>();
    typeNames.forEach((typeName) => {
      const map = getOrSet(mapTypeNames, typeName.assemblyId, () => new Map<Id.TypeDefId, Schema.TypeName>());
      map.set(typeName.id, typeName);
    });

    const getDeclaringType = (assemblyId: Id.AssemblyId, id: Id.TypeDefId): Schema.TypeName => {
      const typeName = getOrThrow(getOrThrow(mapTypeNames, assemblyId), id);
      return typeName.declaringTypeId ? getDeclaringType(assemblyId, typeName.declaringTypeId) : typeName;
    };

    typeNames.forEach((value) => {
      if (value.declaringTypeId)
        value.namespaceId = getDeclaringType(value.assemblyId, value.declaringTypeId).namespaceId;
    });
  };

  const typeNames = getTypeNames();
  getNestedNamespaces(typeNames);

  // members

  const getMembers = (): Schema.Member[] =>
    allTypeInfos.flatMap((value) => {
      const assemblyId = getOrThrow(assemblyIds, value.assemblyName);
      const typeId = value.typeDefId;

      const getMembers = <T extends MemberJson.AnyDotnetMembers>(
        members: T[] | undefined,
        getJson: (value: T) => MemberJson.WithoutNameAndMetadataToken<T>
      ): Schema.Member[] =>
        members?.map((value) => ({
          assemblyId,
          name: value.name,
          id: IdCast.castMemberId(value.metadataToken),
          typeId,
          json: getJson(value),
        })) ?? [];

      const empty: Schema.Member[] = [];

      return empty
        .concat(getMembers(value.fieldMembers, MemberJson.getFieldMemberJson))
        .concat(getMembers(value.eventMembers, MemberJson.getEventMemberJson))
        .concat(getMembers(value.propertyMembers, MemberJson.getPropertyMemberJson))
        .concat(getMembers(value.methodMembers, MemberJson.getMethodMemberJson));
    });

  const members = getMembers();

  // methods

  type AllMethodMember = {
    typeDefId: Id.TypeDefId;
    methodDefId: Id.MethodDefId;
    assemblyId: Id.AssemblyId;
    assemblyName: string;
  } & Dotnet.MethodMember;

  const getAllMethodMembers = (): AllMethodMember[] =>
    allTypeInfos.flatMap((allTypeInfo) =>
      (allTypeInfo.methodMembers ?? []).map((value) => {
        const assemblyName = allTypeInfo.assemblyName;
        const typeDefId = allTypeInfo.typeDefId;
        const assemblyId = getOrThrow(assemblyIds, assemblyName);
        const methodDefId = IdCast.castMethodDefId(value.metadataToken);
        return { typeDefId, methodDefId, assemblyId, assemblyName, ...value };
      })
    );

  const allMethodMembers = getAllMethodMembers();

  // generic parameters

  const getGenericParams = (): Schema.GenericParam[] => {
    type Owned = { assemblyId: Id.AssemblyId; ownerId: Id.AnyDefId; genericParameters: Dotnet.GenericParam[] };
    const allTypeParameters: Owned[] = allTypeInfos
      .filter((value) => value.genericParameters)
      .map((value) => ({
        assemblyId: value.assemblyId,
        ownerId: value.typeDefId,
        genericParameters: value.genericParameters ?? [],
      }));
    const allMethodParameters: Owned[] = allMethodMembers
      .filter((value) => value.genericParameters)
      .map((value) => ({
        assemblyId: value.assemblyId,
        ownerId: value.methodDefId,
        genericParameters: value.genericParameters ?? [],
      }));
    return allTypeParameters.concat(allMethodParameters).flatMap((owned) => {
      const genericParams: Schema.GenericParam[] = owned.genericParameters.map((genericParam, seqno) => {
        assert(Dotnet.isGenericParam(genericParam));
        const [name, id] = Dotnet.spitGenericParam(genericParam);
        return { assemblyId: owned.assemblyId, id: IdCast.castGenericParamId(id), ownerId: owned.ownerId, seqno, name };
      });
      return genericParams;
    });
  };

  const genericParams = getGenericParams();

  // typeSpec and methodSpec

  type SpecDataMaps = {
    typeSpecs: Map<Id.TypeSpecId, Dotnet.TypeSpecData>;
    methodSpecs: Map<Id.MethodSpecId, Dotnet.MethodSpecData>;
  };

  const getAllSpecData = (all: Dotnet.All, assemblyIds: MapAssemblyIds): [Id.AssemblyId, SpecDataMaps][] =>
    Object.entries(all.assemblies)
      .concat(Object.entries(all.microsoftAssemblies))
      .map(([assemblyName, assemblyInfo]) => {
        const assemblyId = getOrThrow(assemblyIds, assemblyName);

        const typeSpecs = new Map<Id.TypeSpecId, Dotnet.TypeSpecData>(
          Object.entries(assemblyInfo.typeSpecs).map(([key, typeSpecData]) => [
            IdCast.castTypeSpecId(Number(key)),
            typeSpecData,
          ])
        );

        const methodSpecs = new Map<Id.MethodSpecId, Dotnet.MethodSpecData>(
          Object.entries(assemblyInfo.methodSpecs).map(([key, methodSpecData]) => [
            IdCast.castMethodSpecId(Number(key)),
            methodSpecData,
          ])
        );

        return [assemblyId, { typeSpecs, methodSpecs }];
      });

  const allSpecData = getAllSpecData(all, assemblyIds);

  const { toTypeId, toBaseMethodId } = getToIds(assemblyIds);

  // signatureTypes are a side-effect of getTypeSpecs, getMethodSpecs, and getMethodNames
  const signatureTypes: Schema.SignatureType[] = [];
  const setTypeArguments = (
    assemblyId: Id.AssemblyId,
    ownerId: Id.AnyOwnerId,
    genericTypeArguments: [Id.AssemblyId, Id.TypeId][] | undefined
  ): void => {
    if (genericTypeArguments)
      signatureTypes.push(
        ...genericTypeArguments.map(([argumentAssemblyId, argumentId], seqno) => ({
          assemblyId,
          ownerId,
          argumentAssemblyId,
          argumentId,
          seqno,
        }))
      );
  };

  // type specs

  const getTypeSpecs = (
    assemblyId: Id.AssemblyId,
    typeSpecs: Map<Id.TypeSpecId, Dotnet.TypeSpecData>
  ): Schema.TypeSpec[] => {
    // like Dotnet.TypeSpecData except using TypeId instead of Dotnet.TypeId
    type TypeSpecData = {
      resolvedAssemblyId: Id.AssemblyId;
      resolvedId: Id.TypeId;
      genericTypeArguments?: [Id.AssemblyId, Id.TypeId][];
      suffix?: string;
      isSpecification: boolean;
    };

    const getTypeSpecData = (typeSpec: Dotnet.TypeSpecData): TypeSpecData => {
      const [resolvedAssemblyId, resolvedId] = toTypeId(typeSpec.resolved, assemblyId);
      return {
        resolvedAssemblyId,
        resolvedId,
        genericTypeArguments: typeSpec.genericTypeArguments?.map((arg) => toTypeId(arg, assemblyId)),
        suffix: typeSpec.suffix ?? undefined,
        isSpecification: Dotnet.isSpecification(typeSpec.resolved),
      };
    };

    const allTypeSpecData: [Id.TypeSpecId, TypeSpecData][] = [...typeSpecs.entries()].map(([typeSpecId, typeSpec]) => [
      typeSpecId,
      getTypeSpecData(typeSpec),
    ]);

    const mapTypeSpecData = new Map<Id.TypeSpecId, TypeSpecData>(allTypeSpecData);

    const getTypeSpec = (typeSpecId: Id.TypeSpecId, typeSpecData: TypeSpecData): Schema.TypeSpec => {
      setTypeArguments(assemblyId, typeSpecId, typeSpecData.genericTypeArguments);

      // emulate the C# AllNames.GetTypeName method
      while (typeSpecData.isSpecification) {
        assert(typeSpecData.genericTypeArguments == null);
        assert(!!typeSpecData.suffix);
        const other = getOrThrow(mapTypeSpecData, typeSpecData.resolvedId);
        typeSpecData = { ...other, suffix: other.suffix + typeSpecData.suffix };
      }
      const { resolvedId, resolvedAssemblyId } = typeSpecData;
      assert(IdTest.isBaseTypeId(resolvedId));
      return { assemblyId, id: typeSpecId, resolvedAssemblyId, resolvedId, suffix: typeSpecData.suffix ?? null };
    };

    return [...mapTypeSpecData.entries()].map(([typeSpecId, typeSpecData]) => getTypeSpec(typeSpecId, typeSpecData));
  };

  const typeSpecs = allSpecData.flatMap(([assemblyId, specDataMaps]) =>
    getTypeSpecs(assemblyId, specDataMaps.typeSpecs)
  );

  // method specs

  const getMethodSpecs = (
    assemblyId: Id.AssemblyId,
    methodSpecs: Map<Id.MethodSpecId, Dotnet.MethodSpecData>
  ): Schema.MethodSpec[] => {
    const getTypeSpecId = (declaringType: Dotnet.Specification | undefined): Id.TypeSpecId | null =>
      !declaringType ? null : IdCast.castTypeSpecId(Dotnet.getSpecification(declaringType));

    const getMethodSpec = (methodSpecId: Id.MethodSpecId, methodSpecData: Dotnet.MethodSpecData): Schema.MethodSpec => {
      const [resolvedAssemblyId, resolvedId] = toBaseMethodId(methodSpecData.resolved, assemblyId);
      const methodSpec: Schema.MethodSpec = {
        assemblyId,
        id: methodSpecId,
        resolvedAssemblyId,
        resolvedId,
        declaringTypeSpecId: getTypeSpecId(methodSpecData.declaringType),
      };
      const genericMethodArguments = methodSpecData.genericMethodArguments?.map((arg) => toTypeId(arg, assemblyId));
      setTypeArguments(assemblyId, methodSpecId, genericMethodArguments);
      return methodSpec;
    };

    return [...methodSpecs.entries()].map(([methodSpecId, methodSpecData]) =>
      getMethodSpec(methodSpecId, methodSpecData)
    );
  };

  const methodSpecs = allSpecData.flatMap(([assemblyId, specDataMaps]) =>
    getMethodSpecs(assemblyId, specDataMaps.methodSpecs)
  );

  // method names and method parameters

  const getMethodNames = (allMethodMembers: AllMethodMember[]): Schema.MethodName[] =>
    allMethodMembers.map((value) => {
      const assemblyId = value.assemblyId;
      const typeDefId = value.typeDefId;
      const methodDefId = value.methodDefId;
      setTypeArguments(
        assemblyId,
        methodDefId,
        value.parameters?.map((value) => toTypeId(value.type, assemblyId))
      );

      const [returnTypeAssemblyId, returnTypeId] = toTypeId(value.returnType, assemblyId);

      //method name
      return { assemblyId, id: methodDefId, typeId: typeDefId, name: value.name, returnTypeAssemblyId, returnTypeId };
    });

  const methodNames = getMethodNames(allMethodMembers);

  return { namespaces, typeNames, members, genericParams, typeSpecs, methodSpecs, methodNames, signatureTypes };
};

export const getAllMethodInfos = (all: Dotnet.All, assemblyIds: MapAssemblyIds, methodSpecs: Schema.MethodSpec[]) => {
  type AllMethodInfo = { methodDefId: Id.MethodDefId; assemblyId: Id.AssemblyId } & Dotnet.MethodInfo;

  const allMethodInfos: AllMethodInfo[] = Object.entries(all.assemblyMethods).flatMap(([assemblyName, tokenMap]) =>
    Object.entries(tokenMap).map(([metadataToken, methodInfo]) => {
      const assemblyId = getOrThrow(assemblyIds, assemblyName);
      return { ...methodInfo, methodDefId: IdCast.castMethodDefId(+metadataToken), assemblyId };
    })
  );

  // decompiled

  const toTextId = (identifier: Dotnet.IdentifierRange, assemblyId: Id.AssemblyId): TextId => {
    // a bare token lives in the method's own assembly; a branded one names its assembly explicitly
    const getItemDefId = (id: number | Dotnet.BrandedId): ItemDefId => {
      if (Dotnet.isMetadataToken(id)) return { assemblyId, id: id as Id.AnyItemDefId };
      const split = Dotnet.spitBrandedId(id);
      return { assemblyId: getOrThrow(assemblyIds, split[0]), id: split[1] as Id.AnyItemDefId };
    };

    const toNodeType = (token: Id.AnyItemDefId): AnyNodeType | undefined => {
      const table = token >>> 24;
      if (table == 0x02) return NodeType.Type; // TypeDef
      if (table == 0x06) return NodeType.Method; // MethodDef
      return undefined;
    };

    const itemDefId = getItemDefId(identifier.id);
    const nodeId = textToNodeId(anyIdToText(itemDefId));
    const type = toNodeType(itemDefId.id);
    return type
      ? { start: identifier.start, end: identifier.end, nodeId, type }
      : { start: identifier.start, end: identifier.end, nodeId };
  };

  const decompiled: Schema.Decompiled[] = allMethodInfos.map((value) => ({
    assemblyId: value.assemblyId,
    id: value.methodDefId,
    asText: value.asText,
    textIds: (value.identifiers ?? []).map((identifier) => toTextId(identifier, value.assemblyId)),
  }));

  // calls

  const resolvedMethodSpecs = new Map<Id.AssemblyId, Map<Id.MethodSpecId, [Id.AssemblyId, Id.MethodDefId]>>();
  methodSpecs.forEach((methodSpec) => {
    const assemblyId = methodSpec.assemblyId;
    const map = getOrSet(
      resolvedMethodSpecs,
      assemblyId,
      () => new Map<Id.MethodSpecId, [Id.AssemblyId, Id.MethodDefId]>()
    );
    map.set(methodSpec.id, [methodSpec.resolvedAssemblyId, methodSpec.resolvedId]);
  });

  const toMethodId = (
    id: Dotnet.MethodId,
    assemblyId: Id.AssemblyId
  ): [Id.AssemblyId, Id.MethodDefId, Id.MethodSpecId | Id.NullId] => {
    if (Dotnet.isMetadataToken(id)) return [assemblyId, IdCast.castMethodDefId(id), IdCast.nullId];
    if (Dotnet.isBrandedId(id)) {
      const split = Dotnet.spitBrandedId(id);
      return [getOrThrow(assemblyIds, split[0]), IdCast.castMethodDefId(split[1]), IdCast.nullId];
    }
    assert(Dotnet.isSpecification(id));
    const methodSpecId = IdCast.castMethodSpecId(Dotnet.getSpecification(id));
    const resolved = getOrThrow(getOrThrow(resolvedMethodSpecs, assemblyId), methodSpecId);
    return [resolved[0], resolved[1], methodSpecId];
  };

  const calls: Schema.Call[] = allMethodInfos.flatMap((value) => {
    const fromAssemblyId = value.assemblyId;
    const fromId = value.methodDefId;
    // .NET guarantees that these IDs are unique
    const toIds = [...(value.called ?? []), ...(value.argued ?? [])];
    return toIds.map((id) => {
      const [toAssemblyId, toId, toSpecId] = toMethodId(id, fromAssemblyId);
      return { fromAssemblyId, fromId, toAssemblyId, toId, toSpecId };
    });
  });

  return { decompiled, calls };
};
