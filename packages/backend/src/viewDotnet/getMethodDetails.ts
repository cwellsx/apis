import type { DetailsView, Label, NodeId } from "../contracts-ui";
import { NodeType, nodeIdToText, textToNodeId } from "../contracts-ui";
import type { Sql } from "../sqlDotnet";
import { anyIdToText, IdAny, IdTest, nullId, textToAnyId } from "../sqlDotnet";
import { assert } from "../utils";

export const getMethodDetails = (sqlTables: Sql.Tables, nodeId: NodeId): DetailsView => {
  const anyId = textToAnyId(nodeIdToText(nodeId));
  assert(!IdAny.isTopId(anyId));
  const { assemblyId, id } = anyId;
  assert(IdTest.isMethodDefId(id));

  const methodName = sqlTables.methodNames.selectOne({ assemblyId, id });
  assert(!!methodName);

  const decompiled = sqlTables.decompiled.selectOne({ assemblyId, id });
  assert(!!decompiled);
  const { asText, textIds } = decompiled;

  const label: Label = { label: methodName.name, nodeId, type: NodeType.Method };

  const ancestors: Label[] = [];
  // the method's own declaring type first, then that type's declaring types outward, so a nested type shows its
  // full chain before the namespace and assembly rows -- each row reads from the method outwards
  const typeId = { assemblyId, id: methodName.typeId };
  const typeName = sqlTables.typeNames.selectOne(typeId);
  assert(!!typeName);
  ancestors.push({ label: typeName.name, nodeId: textToNodeId(anyIdToText(typeId)), type: NodeType.Type });

  let declaringType = typeName.declaringTypeId
    ? sqlTables.typeNames.selectOne({ assemblyId, id: typeName.declaringTypeId })
    : undefined;
  while (declaringType) {
    ancestors.push({
      label: declaringType.name,
      nodeId: textToNodeId(anyIdToText({ assemblyId, id: declaringType.id })),
      type: NodeType.Type,
    });
    declaringType = declaringType.declaringTypeId
      ? sqlTables.typeNames.selectOne({ assemblyId, id: declaringType.declaringTypeId })
      : undefined;
  }

  if (typeName.namespaceId) {
    const namespaceId = { assemblyId, id: typeName.namespaceId };
    const namespace = sqlTables.namespaces.selectOne(namespaceId);
    assert(!!namespace);
    ancestors.push({ label: namespace.name, nodeId: textToNodeId(anyIdToText(namespaceId)), type: NodeType.Namespace });
  }

  const assembly = sqlTables.assemblies.selectOne({ id: assemblyId });
  assert(!!assembly);
  ancestors.push({
    label: assembly.name,
    nodeId: textToNodeId(anyIdToText({ assemblyId: nullId, id: assemblyId })),
    type: NodeType.Assembly,
  });

  return { label, asText, textIds, ancestors };
};
