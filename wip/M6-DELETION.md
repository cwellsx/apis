# Deleting the old implementation

M6 of [`REIMPLEMENTATION.md`](./REIMPLEMENTATION.md): remove `viewDotnet` and `sqlDotnet`, rename the `*2` folders, update the
documentation, delete the notes.
It is written out because the order matters -- the comparison which justifies the deletion is one of the things the deletion removes.
Delete this file when the last step is done.

## Where it stands

- `open` is switched: `createSqlDotnet` builds `sqlDotnet2` tables and `createDotnetSelectedView` builds a `viewDotnet2` view state.
- The app runs on it -- initial graph, `Core` expanded, edge popups correct -- and the references view has been added and agrees with
  the old one on the default state.
- `sqlDotnet` is imported only by `viewDotnet`, and nothing imports `viewDotnet` any more (`test/dotnet.view.ts` reads
  `viewDotnet2`), so the old pipeline is a closed island with no way in.
- The two items of M5 that were still open are settling: the numbers are dropped (step 2), and "reachable by a flag" is the smaller
  question left by it.

## 1. See it

Three things have no automated coverage and are only visible in the app:

- **The references view** -- new, and never seen in the UI. Its menu radio, then 9 assemblies and 8 edges, which is what
  `references-0.calls.txt` records.
- **View state across a restart** -- hide a node, quit, relaunch. Both writers (`isHidden`, `isExpanded` in `sqlDotnet2`) are new, and
  every test run calls `resetNodeStates()`, so nothing exercises persistence.
- **The options** -- toggling `clusterNamespaces` or `clusterTypes` rebuilds the view state through `createDotnetSelectedView`, which is
  a path only the app takes.

A larger source than the test data, if one is to hand, is worth one run: addition 3's figures (~41 assemblies, ~40k nodes, ~16k drawn
calls) are the size the tool has to carry.

## 2. The numbers -- dropped

M5's "numbers recorded" and addition 8 were written when the new design was unproven and a regression could still have stopped the
switch. That case has gone: the switch is justified by correctness -- the old pipeline was wrong -- so no figure would change a
decision now, and measuring the old path beside the new one is archaeology.

The measurement would not say much either. The only path either store is written on is the cold one, and that is dominated by
`Core.exe`, which reflects and decompiles the whole installation before a row is inserted, so the difference between the two schemas
disappears inside that second. The path a user actually takes is warm, and there it is a fraction of a second on the test data -- a
figure which cannot improve that, and which a document would quote back for years as though it were a budget.

Two things survive, and neither needs this step:

- The claim the design is worth making belongs in `BACKEND.md`, and it is about **rows, not seconds**: the old schema materialised a
  `calls` row at every level, plus `ancestors` and `parents`, so its size grew with calls times depth; the new one stores one row per
  method-level call and rolls up in memory.
- If the load time is ever in question, the number is already on disk without instrumenting anything: `logApi` (`utils/options.ts`)
  writes a file per API call named with its millisecond timestamp, so the gap between two calls can be read off the filenames.

## 3. The flag -- strike it

"Old path reachable by a flag" has no code behind it. It was worth one only while the numbers in step 2 were to be measured in the app,
and with that step dropped it has no motive left: the comparison already ran, the app has already been seen on the new path (step 1),
and the rollback for anything found later is `git revert` of the switch commit, which is one commit and no code.

The flag also cannot outlive step 5 -- keeping `sqlDotnet` reachable and deleting `sqlDotnet` are the same decision -- so it would be
written, used once, and deleted within the same milestone.

Record that in the M5 milestone of [`REIMPLEMENTATION.md`](./REIMPLEMENTATION.md) rather than leaving the item looking unfulfilled.

## 4. Close the oracle

This is the step which must not be skipped. The only comparison today is the dual-run, compared by hand; delete one implementation and
there is one folder and nothing to compare it with, while `snapshots/` still holds the _old_ implementation's output.

- Re-pin `snapshots/` from `viewState2`, the new implementation's folder.
- Expect the `nodePopups` files to **gain** a line in the same diff: `Consts (t)` is a type of the `Mono.Cecil` assembly with no
  namespace, so the new implementation lists it as a child of that assembly, where old's popup does not. It is the one difference the
  comparison kept, and it disappears with the re-pin.
- Turn `withCallTokens` from a flag into a fact: with one implementation there is one id format, so the pinned files keep their token
  lines. The re-pin is therefore a real diff -- the ids change format -- and is worth its own commit saying so.
- Collapse the harness: the `impls` array, `outputViewState2`/`viewState2`, `createDotnetTables2`, and the `withSnapshots`/`withImages`
  flags all exist because there were two runs.
- Replace `copySnapshot` with an assertion: read the pinned file, compare the text, fail naming the file. The pinned files then become
  the regression check `SNAPSHOTS.md` already says they are.
- Pin the references step too. It writes `.nodes.txt` and `.calls.txt` today and copies neither, so it would be the one view with no
  record at all.
- The popup sample has a gap which survives this step and is worth closing while the files are being pinned: no request reaches a row
  whose label is an assembly -- that needs a group collapsed, which no step does -- and the BCL groups (`.NET Framework`, `Microsoft`,
  `System`) can be no popup node at all, being hidden. Either widen the sample or record the gap where the snapshots are described.

## 5. Delete

- `packages/backend/src/viewDotnet/` -- six files.
- `packages/backend/src/sqlDotnet/` -- thirteen, including `insertAncestors.ts`, `insertParents.ts`, `insertCalls.ts` (the roll-up) and
  `SQLAPI.md`.
- The harness's v1 helper `createDotnetTables`, and the `sut/*` aliases which pointed at the deleted folders.
- `test/dotnet.load.ts` needs rewriting rather than editing: most of it asserts the v1 schema -- `ancestors` and `parents` do not exist
  in the new one, and `assertCalls` asserts the roll-up rows at every level. Keep the two tests which are about the new model (full
  names, view state) and decide per test which of the rest still says something. `printCalls.ts` is used only by it and goes too;
  `toJsonL.ts` stays, `custom.test.ts` uses it.

## 6. Rename

As one commit with no behaviour change, so the diff is import paths and folder names only:

- `sqlDotnet2` and `viewDotnet2` themselves -- the decision below is taken: drop the `2`.
- `sqlCommon2` -> `sqlCommon`, and the `sqlCommon` it displaces -> `sqlCommon0`, which stays until `sqlCustom` is reimplemented
  the same way. The two differ enough that this is not a rename but a merge to review on its own; `docs/` was written for the
  end state and mentions neither the merge nor `sqlCommon0`.
- the `sut/*` aliases in `backend-test`,
- `createDotnetTables2` -> `createDotnetTables`,
- the `schemaVersion` comment in `sqlDotnet2/schema.ts`: it names `sqlDotnet`'s version 11, and after the delete 11 is still forbidden,
  because existing databases carry it. Reword the comment rather than removing it.

Already done, so as not to be done twice: `outputViewState2`/`viewState2` -> `outputViewState`/`viewState`; the v1
`createDotnetTables` and `printCalls.ts` are gone and `dotnet.load.ts` is rewritten for the new store; the dual-run harness is
collapsed to one run.

## 7. Documentation -- done before the deletions

The documentation pass applied it, written for the post-rename tree: `BACKEND.md`, `DATA-MODEL.md` (which takes the node id text
decision), `DATA-FLOW.md`, `VIEW-STATE.md`, `SNAPSHOTS.md`, `CONSTRAINTS.md`, `architecture/README.md`, `ui/README.md`,
`ui/GESTURES.md`, `ui/INSPECTOR.md`, and the two `../MORE/` links.

What is left is the documentation inside the folders being deleted and renamed:

- `sqlDotnet/SQLAPI.md` -- deleted rather than rewritten: `DATA-MODEL.md` and `BACKEND.md` now cover the schema it described.
- `sqlDotnet2/README.md` -- "similar to the sqlDotnet with some exceptions" is a document comparing the module to itself once it is
  named `sqlDotnet`. Delete it, or keep only what is not said elsewhere: that the ids are branded numbers, and are the metadata tokens
  themselves rather than synthetic ones.
- `packages/backend-test/test/utils/printVisibleCalls.ts:43` -- its comment gives "the two implementations format differently" as the
  reason `includeTokens` exists, and both callers take the default `true`. One line, and the parameter can go with it.
- Delete `REIMPLEMENTATION.md`, `REFERENCES.md` and this file; `TODO.md` and the documentation note are already gone.

## Decisions open

- **The flag** -- step 3.

Settled, and recorded so they are not reopened: the rename drops the `2`; `sqlCommon2` becomes `sqlCommon`; `dotnet.load.ts` was
rewritten against the new store rather than trimmed.

Not a wip item: `docs/ui/TYPE-ARGUMENTS.md` describes a setting `DotnetOptions` does not have yet, and the document therefore stands as
the design for it. Wiring it is the maintainer's own work, tracked in `TODO.md`.

## Risks

- **Skipping step 4** leaves no regression check at all: one implementation, one folder, and pinned files nothing reads.
- **The one-time snapshot diff** in step 4 is large and expected, because the ids change format. One commit should say exactly that, or
  the next real difference hides in it.
- **Deleting before measuring** loses the comparison the numbers exist for.
- **`schemaVersion`** -- the number 11 must stay unused: a database written by the old implementation still carries it.
