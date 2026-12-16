Yes -- with three refinements: _what_ gets called, _who_ calls it, and _where_ the three call sites are.

## What it should call

Not `SqlDatabase.close` directly. The schema already exposes the pair that belongs together (`sqlDotnet2/schema.ts:340-343`, same shape in `sqlCustom/schema.ts:116-119`):

```ts
const close = () => {
  db.done(); // db.pragma("wal_checkpoint(TRUNCATE)") -- sqlDatabase.ts:26
  db.close();
};
```

`done()` is the explicit WAL flush and truncation. SQLite would checkpoint on last-connection close anyway, but the stores use `locking_mode = EXCLUSIVE` plus WAL (`sqlDatabase.ts:66-68`), so the WAL file and the lock are exactly what you want released deliberately rather than whenever the native handle is finalized.

## Who should call it

Not the application -- it cannot reach the handle. The chain is:

```
WindowContext.presenterApi  ->  createPresenter's closure (createPresenter.ts:8)
                            ->  selectedView (createDotnetSelectedView.ts:11)
                            ->  sqlTables
                            ->  SqlDatabase
```

The app is handed `{ presenterApi, views }` and nothing else (`contracts/app/openDataSource.ts:4`), so the disposer has to be threaded out to that boundary. The smallest honest shape is one field on the thing that already owns the store:

```ts
// presenter/selectedView.ts
export type SelectedView = {
  // ...existing
  // release the store behind this view; the view must not be used afterwards
  close: () => void;
};
```

- implemented in `createDotnetSelectedView` and `createCustomSelectedView` as `sqlTables.close` (both stores already have it),
- copied through `createPresenter` into its `OpenDataSource` result (`createPresenter.ts:8`),
- and `OpenDataSource` (`contracts/app/openDataSource.ts:4`) gains `close: () => void`.

That is additive and small: the two view implementations are the only literals with `hasParentEdges` (`createDotnetSelectedView.ts:83`, `createCustomSelectedView.ts:60`), and the tests construct views through those factories, closing `tables` themselves (`dotnet.view.ts:140-141`), so nothing there changes. Guard it against a double close -- `db.close()` on a closed connection throws -- with a `let isClosed = false` in each factory rather than in `sqlio`.

## Where the calls go -- three lifetimes, not one

1. **Replacing a source** -- `createOpen.ts:16-31`. Today the previous `WindowContext` is dropped by `appWindows.closeAll` (`appWindows.ts:16-20`), which closes the _other windows_ and deletes the entry for the main window without closing anything behind it. That is the leak I measured.
2. **The window closing / the app quitting** -- `appWindows.add`'s `closed` handler (`appWindows.ts:12-14`) deletes the entry; it should close the source in the same place. Today quitting is only safe because the process exits.
3. **A failed open** -- if anything throws after the store exists (`createPresenter`, or `showAppViews` at `createOpen.ts:31`), the `catch` at line 32 shows the error box and the tables are dropped unclosed. That one wants closing inside `openDataSource` itself, around `createPresenter`.

## Ordering

Close the old one **before** opening the new one, which is what the code's order already implies (`closeAll` runs first). Opening the same file twice while the first handle holds `locking_mode = EXCLUSIVE` is the case you would rather not rely on, and if the new open fails you are left with no source but an error box -- which is the right outcome anyway, since the windows have already been replaced.

## Is it worth doing now

It is a genuine leak -- one 45 MB page cache, a WAL and an exclusive lock per source opened in a session, freed only when the GC finalizes the native handle -- but it is small, pre-existing, and unrelated to the rewrite: both stores shipped with `close` already written and only the tests ever called it. Given it spans about seven files, it should be a `wip/` plan rather than a chat edit, and it belongs **after** step 5 of `M6-DELETION.md`: doing it now would mean writing the same `close` into `createDotnetSelectedView` while `sqlDotnet`'s v1 pipeline is still there, then rewriting it. After the deletion it is one change, on one pipeline.

Want me to write that up as `wip/CLOSE-DATA-SOURCE.md` (the ownership chain, the three lifetimes, the double-close guard, and the seven files), or add it as a step 7 in `wip/M6-DELETION.md` so it is not lost when the deletion note goes?
