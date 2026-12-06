import * as IdCast from "./idCast";

// zero values with the right brands, used as the sample row when creating a table
export const zero = {
  // synthetic
  assemblyId: IdCast.castAssemblyId(0),
  groupId: IdCast.castGroupId(0),
  viewId: IdCast.castViewId(0),
  namespaceId: IdCast.castNamespaceId(0),

  typeDefId: IdCast.castTypeDefId(0),
  typeSpecId: IdCast.castTypeSpecId(0),
  genericParamId: IdCast.castGenericParamId(0),

  typeId: IdCast.castTypeSpecId(0),
  methodDefId: IdCast.castMethodDefId(0),
  methodSpecId: IdCast.castMethodSpecId(0),
  methodId: IdCast.castMethodDefId(0),
  memberId: IdCast.castMemberId(0),

  anyId: IdCast.castAnyId(0),
};
