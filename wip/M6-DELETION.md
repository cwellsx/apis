# Deleting the old implementation

M6 of [`REIMPLEMENTATION.md`](./REIMPLEMENTATION.md): remove `viewDotnet` and `sqlDotnet`, rename the `*2` folders, update the
documentation, delete the notes.
It is written out because the order matters -- the comparison which justifies the deletion is one of the things the deletion removes.
Delete this file when the last step is done.

## Where it stands

- `open` is switched: `createSqlDotnet` builds `sqlDotnet2` tables and `createDotnetSelectedView` builds a `viewDotnet2` view state.
- The app runs on it -- initial graph, `Core` expanded, edge popups correct -- and the references view has been added and agrees with
  the old one on the default state.
- `sqlDotnet` is imported only by `viewDotnet`, and `viewDotnet` only by `test/dotnet.view.ts`, so the old pipeline is a closed island.
- Two items of M5 are still open: the numbers, and what "reachable by a flag" was meant to be.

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

## 2. Record the numbers

M5's "numbers recorded", and addition 8's whole point: startup, memory after load, click path, and the largest graph the tool can
render. The old path can be measured beside the new one only until it is deleted, after which the baseline is a `git checkout` -- so
this is the step which cannot be done later.

Where they go: a document which outlives this note, not a `wip/` file about to be deleted. Addition 6 asks for the budget to be stated
where the design is described, which is `BACKEND.md`.

## 3. The flag

"Old path reachable by a flag" has no code behind it. Decide between:

- **Add one** -- the smallest is an environment variable read in `createSqlDotnet`, which is also what would let the numbers in step 2
  be measured without editing code.
- **Strike it** -- and record in the milestone that the rollback is `git revert` of the switch commit.

Either way the flag cannot outlive step 5: keeping `sqlDotnet` reachable and deleting `sqlDotnet` are the same decision, so the flag is
a tool for step 2 rather than a feature.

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

- `sqlDotnet2` and `viewDotnet2` themselves -- see the decision below,
- the `sut/*` aliases in `backend-test`, and the `viewState2`/`outputViewState2` folder,
- `createDotnetTables2` -> `createDotnetTables`,
- the `schemaVersion` comment in `sqlDotnet2/schema.ts`: it names `sqlDotnet`'s version 11, and after the delete 11 is still forbidden,
  because existing databases carry it. Reword the comment rather than removing it.

## 7. Documentation

- `VIEW-STATE.md` -- its "The popup" chapter describes `getEdgeLabels` and the `parents` table with `ParentKind`, none of which the new
  view has: the popup is now a projection of the bundle `getEdges` collects. That chapter is a rewrite, not a rename.
- `BACKEND.md`, `DATA-MODEL.md`, `DATA-FLOW.md`, `PACKAGES.md` and `docs/architecture/README.md` -- whichever name the folders, the
  tables or the two-stage pipeline.
- `DATA-MODEL.md` should also take the **node id text** decision, which `wip/TODO.md` holds today and which is otherwise about to be
  lost: the new implementation keeps `assemblyId|token` rather than reintroducing packing, because the packed form needs bigint to stay
  exact, hides the two parts from anyone reading a log or an image, and makes the shape depend on a bit layout which is internal. Naming
  the assembly instead of its number is what would make the text readable, and that is a product decision rather than a parity fix.
- `sqlDotnet/SQLAPI.md` -- move it to the renamed folder and rewrite it for the new schema, or let it go if the architecture documents
  now cover the same ground.
- `docs/ui/TYPE-ARGUMENTS.md` -- already moved into the ui folder, and it describes a setting which does not exist: `DotnetOptions` has
  only the two cluster flags, and `createDbArgs.ts`'s `includeDeclaringTypeArguments = false` is the temporary narrowing which matches
  the old view. Either wire the option, which retires that constant, or say in the document that it is planned.
- Delete `REIMPLEMENTATION.md`, `TODO.md`, `REFERENCES.md` and this file.

## Decisions open

- **The rename target.** Dropping the `2` (`sqlDotnet`, `viewDotnet`) is the smallest diff and the names still say what the modules are;
  role names (`dotnetStore`, `dotnetModel`) are clearer but make this a bigger diff to review alongside a deletion. Addition 7 is the
  argument for deciding now rather than later.
- **The flag** -- step 3.
- **`dotnet.load.ts`** -- how much of it survives. What it still says is what the old schema guaranteed; what it costs is asserting a
  schema which no longer exists.

## Risks

- **Skipping step 4** leaves no regression check at all: one implementation, one folder, and pinned files nothing reads.
- **The one-time snapshot diff** in step 4 is large and expected, because the ids change format. One commit should say exactly that, or
  the next real difference hides in it.
- **Deleting before measuring** loses the comparison the numbers exist for.
- **`schemaVersion`** -- the number 11 must stay unused: a database written by the old implementation still carries it.
