import { Boolean } from "../sqlCommon2";
import { getGroupNames } from "../utils";
import * as IdCast from "./idCast";
import type * as Schema from "./schema";

export const getGroups = (assemblies: Schema.Assembly[]): Schema.Group[] => {
  const toGroups = (isMicrosoft: Boolean, nGroups: number): Schema.Group[] =>
    getGroupNames(
      assemblies.filter((assembly) => assembly.isMicrosoft == isMicrosoft).map((value) => value.name),
      "."
    ).map((value, index) => ({ id: IdCast.makeGroupId(index + nGroups + 1), name: value, isMicrosoft }));
  const groups = toGroups(0, 0);
  const microsoft = toGroups(1, groups.length);

  return [...groups, ...microsoft];
};
