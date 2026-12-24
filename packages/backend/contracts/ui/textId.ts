import { NodeId } from "./nodeId";
import { AnyNodeType } from "./nodeTypes";

// One identifier in a decompiled body. Start is inclusive and End is exclusive, both indices into the method's
// decompiled text. The nodeId is the entity the identifier names -- the node the view could show for a type or a
// method, or the entity's own assembly-plus-token when it is a member the view has no node for. The type is
// undefined for just that case.
export type TextId = { start: number; end: number; nodeId: NodeId; type?: AnyNodeType };
