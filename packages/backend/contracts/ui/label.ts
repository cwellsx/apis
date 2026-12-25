import { NodeId } from "./nodeId";
import { AnyNodeType } from "./nodeTypes";

// the node type is what a popup shows an icon for, so that a row says what kind of thing each end is: a namespace
// and a type are otherwise indistinguishable by name alone
export type Label = { label: string; nodeId: NodeId; type: AnyNodeType };
