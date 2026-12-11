import { configTableName } from "./config";

export const commonTableNames = [configTableName] as const;

export type CommonTableName = (typeof commonTableNames)[number];
