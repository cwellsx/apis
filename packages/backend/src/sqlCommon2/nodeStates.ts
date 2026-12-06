import { SqlDatabase, SqlTable } from "sqlio";
import { Boolean, fromBoolean, toBoolean } from "./sqlBoolean";

// A node is identified in a state table by the columns that table is keyed by: the .NET model's assembly index
// and metadata token, the custom model's own string id. Which columns those are is the source's business, and
// this module needs only a way to turn one into a text, because a view reads its states into Maps of text to
// boolean. That is what keeps it shared between the two sources, where it used to be typed by their ids.
export type NodeStateKey = { [column: string]: number | bigint | string };

export type BooleanStateT<TId extends NodeStateKey, TViewId extends number> = TId & {
  viewId: TViewId;
  isTrue: Boolean;
};

// the canonical text of an id: the key of the Maps a view reads, and how a state is held while it is one
export type KeyOfT<TId extends NodeStateKey> = (id: TId) => string;

export type NodeStatesT<TId extends NodeStateKey> = {
  isExpandedId: (id: TId, isGroup: boolean) => boolean;
  isVisibleId: (id: TId, isParentVisible: boolean) => boolean;
};

export type GetSetNodeStatesT<TId extends NodeStateKey> = {
  getNodeStates: () => NodeStatesT<TId>;
  resetNodeStates: () => void;
  setIsExpanded: (id: TId, isGroup: boolean, isExpanded: boolean) => void;
  setIsVisible: (id: TId, isParentVisible: boolean, isVisible: boolean) => void;
};

export type ViewNodeStatesT<TId extends NodeStateKey, TViewId extends number> = (
  viewId: TViewId
) => GetSetNodeStatesT<TId>;

// The tables the node states are kept in. They are reached through viewNodeStates, so they are named here and
// listed among the tables of the database, which is what makes a database that is dropped or emptied lose its
// view state as well as its data.
export const nodeStateTableNames = ["nodeHiddenStates", "nodeExpandedStates"] as const;

export type NodeStateTablesT<TId extends NodeStateKey, TViewId extends number> = {
  nodeHiddenStates: SqlTable<BooleanStateT<TId, TViewId>>;
  nodeExpandedStates: SqlTable<BooleanStateT<TId, TViewId>>;
  viewNodeStates: ViewNodeStatesT<TId, TViewId>;
};

export type NodeStateOptionsT<TId extends NodeStateKey> = {
  // Hiding a node also clears the states below it, so that showing the node again does not show what was hidden
  // inside it before. The old schema found those in its ancestors table; this one has none, so the caller says
  // which nodes are below this one, from the model it holds in memory.
  descendantsOf?: (id: TId) => TId[];
};

export const nodeStateTablesT = <TId extends NodeStateKey, TViewId extends number>(
  db: SqlDatabase,
  zeroRow: BooleanStateT<TId, TViewId>,
  keyColumns: (keyof TId)[],
  keyOf: KeyOfT<TId>,
  options?: NodeStateOptionsT<TId>
): NodeStateTablesT<TId, TViewId> => {
  const primaryKeys: (keyof BooleanStateT<TId, TViewId>)[] = ["viewId", ...keyColumns];

  const [hiddenStatesTableName, expandedStatesTableName] = nodeStateTableNames;
  const nodeHiddenStates = db.newSqlTable(hiddenStatesTableName, primaryKeys, zeroRow);
  const nodeExpandedStates = db.newSqlTable(expandedStatesTableName, primaryKeys, zeroRow);

  const viewNodeStates = (viewId: TViewId): GetSetNodeStatesT<TId> => {
    const rowOf = (id: TId, isTrue: Boolean): BooleanStateT<TId, TViewId> => ({ ...id, viewId, isTrue });

    // Partial<row> does not reduce over a row that is a generic intersection, so every where clause is built and
    // asserted here once, rather than at each of the calls below
    const whereOf = (id?: TId): Partial<BooleanStateT<TId, TViewId>> =>
      (id ? { ...id, viewId } : { viewId }) as Partial<BooleanStateT<TId, TViewId>>;

    const getNodeStates = (): NodeStatesT<TId> => {
      const toMap = (rows: BooleanStateT<TId, TViewId>[]): Map<string, boolean> =>
        new Map<string, boolean>(rows.map((row) => [keyOf(row), toBoolean(row.isTrue)] as const));

      const isHidden = toMap(nodeHiddenStates.selectWhere(whereOf()));
      const isExpanded = toMap(nodeExpandedStates.selectWhere(whereOf()));

      return getNodeStatesT(keyOf, isHidden, isExpanded);
    };

    const setIsExpanded = (id: TId, isGroup: boolean, isExpanded: boolean): void => {
      if (isGroup == isExpanded) nodeExpandedStates.deleteWhere(whereOf(id));
      else nodeExpandedStates.upsert(rowOf(id, fromBoolean(isExpanded)));
    };

    const setIsVisible = (id: TId, isParentVisible: boolean, isVisible: boolean): void => {
      if (isParentVisible == isVisible) nodeHiddenStates.deleteWhere(whereOf(id));
      else nodeHiddenStates.upsert(rowOf(id, fromBoolean(!isVisible)));

      options?.descendantsOf?.(id).forEach((descendant) => nodeHiddenStates.deleteWhere(whereOf(descendant)));
    };

    const resetNodeStates = (): void => {
      nodeHiddenStates.deleteWhere(whereOf());
      nodeExpandedStates.deleteWhere(whereOf());
    };

    return { getNodeStates, resetNodeStates, setIsExpanded, setIsVisible };
  };

  return { nodeHiddenStates, nodeExpandedStates, viewNodeStates };
};

// The states of a view, read from the two Maps a view holds: this is the half of the module that a model in
// memory uses as it is, and the half above is the one that keeps the same states in the database.
export const getNodeStatesT = <TId extends NodeStateKey>(
  keyOf: KeyOfT<TId>,
  isHidden: Map<string, boolean>,
  isExpanded: Map<string, boolean>
): NodeStatesT<TId> => {
  // by default, groups are expanded and nodes are non-expanded
  const isExpandedId = (id: TId, isGroup: boolean): boolean => isExpanded.get(keyOf(id)) ?? isGroup;

  // by default, a node is as visible as its parent is
  const isVisibleId = (id: TId, isParentVisible: boolean): boolean => {
    const hidden = isHidden.get(keyOf(id));
    return hidden === undefined ? isParentVisible : !hidden;
  };

  return { isExpandedId, isVisibleId };
};
