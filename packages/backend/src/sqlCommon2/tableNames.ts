import { configTableName } from "./config";
import { nodeStateTableNames } from "./nodeStates";

// The tables which every database has, whatever its source: the configuration, and the view's node states.
// The groups are not among them, since their row differs between the sources -- the .NET ones say whether the
// assembly is Microsoft's -- so each schema creates that table for itself with its own group id type.
export const commonTableNames = [configTableName, ...nodeStateTableNames] as const;

export type CommonTableName = (typeof commonTableNames)[number];
