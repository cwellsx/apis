import type { AnyOptions, AppOptions } from "../config";
import type { Image } from "./image";
import type { Label } from "./label";
import type { Node } from "./node";
import type { TextId } from "./textId";

export type NodeView = { nodes: Node[] };

export type ImageView = {
  // string is a message if there isn't an Image
  image: Image | string;
};

export type TextView = { text: string };

export type DetailsView = { label: Label; asText: string; textIds?: TextId[]; ancestors: Label[] };

export type AnyView =
  | { type: "appOptions"; payload: AppOptions }
  | { type: "options"; payload: AnyOptions }
  | { type: "nodes"; payload: NodeView }
  | { type: "image"; payload: ImageView }
  | { type: "details"; payload: DetailsView }
  | { type: "text"; payload: TextView }
  | { type: "title"; payload: string };
