# Reimplementation

The big-picture note for rebuilding the backend, expected to run over weeks rather than days.
Delete it when the work is done; the record is then the code and `docs/architecture/*`.
It is deliberately about strategy and decisions, not about the new design in detail.

## Goal

- Treat SQL as a relational store: written once from the .NET JSON, read once at startup into application data structures.
- At run time the application uses only those structures; SQL is touched again only to persist view state.
- The .NET JSON is a write format -- nested for producing, not for reading -- so it is decanted into a schema of our own.

## What already holds

- The database already persists between restarts, per data source: `openSql` opens a filename derived from the source, and rebuilds only when the source's `when` changes.
- The schema is already versioned: `createTables` drops every table when `schemaVersion` changes.
- So the only new lifecycle work is the in-memory load, and the existing invalidation rules remain the whole story.

## Approach

- Two implementations coexist in parallel folders, e.g. `sqlDotnet2` as the replacement for `sqlDotnet`, and the same for the modules that read it.
- Build bottom-up: schema, then the write path, then the read path, then the run-time tree and calls, then switch.
- Switch the top-level `open` module last, in one commit, so the old path is always the working one until then.
- Do not duplicate the view algorithms (`makeNodes`, `clusterNamespaces`, `clusterTypes`, the call projection): parallel folders are for the data and model modules only, or the two sides will drift.

## The plan, as stated

- Create a feature branch.
- Define the SQL schema.
- Write to SQL when the .NET data is (re)read.
- Read from SQL into application memory on startup.
- Read tree and calls from application memory on each UI event.
- Eventually switch `open` to orchestrate the newer modules.

## Additions

### 1. The end-to-end oracle exists; add a comparison point per stage

`dotnet.view` already writes the per-step files into `generated.dotnet/viewState`, keeps dated copies beside them, and pins the last step in the version-controlled `snapshots/`; diffing that archive against the new implementation's output is the M4 test, and it is enough for the pipeline as a whole.
It cannot say anything about M2 or M3, so a mistake there would only surface at M4 as a diff with no indication of where it started.
So define a comparison for each stage, against an archive captured before the old path changes:

- For a stage that has no `viewState` yet, compare a **schema-independent semantic dump** -- assemblies, then namespaces, types and methods as full names, then calls as `from full name -> to full name`, sorted -- which both implementations can emit from their own data.
- M2: that dump, produced from the new tables.
- M3: the same dump produced from the loaded model, plus object counts.
- M4: the text `viewState` files, byte for byte -- not `.svg`, `.dot`, `.map` or `.json`, which can differ for reasons that are not the model.
  The per-table JSONL in `generated.dotnet/db.jsonl` compares a rebuild against itself, which is useful, but not old against new, because the schema is what is changing.

### 2. Freeze the seam before the internals

The new modules must produce the same `SelectedView`/`ViewState` (see `types/` and `presenter/`), so the presenter, the image, the IPC and both front ends stay untouched and the switch is one line in `open/openDataSource.ts`.
That is also the rollback plan: flip the switch back.

### 3. The id is `(assemblyName, token)`, two columns

A metadata token is unique within an assembly, not across the model, so every row needs both parts, as two columns: the token and the assembly's simple name.
The name is the source's own key (`AssemblyMap`), so it needs no mapping step, no second table to interpret a dump, and no dependence on insertion order -- which matters when the dumps are the artifact being diffed for weeks.
Measured on the test dataset (41 assemblies, 2,974 types, 25,349 methods, 130,564 call rows, a 45 MB database): a name costs ~20 bytes against ~4 for an index, so the choice is a few MB of a file written once per rebuild, and the read path is unaffected -- both options end in one map per assembly.
An integer would win only if the tables were partitioned per assembly (no column at all), or if an all-id table such as `parents` were kept; if one is used anyway, derive it from the sorted names and keep the name in `assemblies`, or it is both bigger and unexplained.
Packing is retired either way: the model keeps **one map per assembly** keyed by token, so an intra-assembly reference is a plain token with no assembly part, and only cross-assembly edges carry one -- which is exactly the set the JSON brands as `assembly|token`.
`sqlio` cannot JOIN on a compound key, but that costs nothing when the join happens in application code after the load.

### 4. View state is not write-only by accident

`nodeHiddenStates`/`nodeExpandedStates` are read on every render today; at run time they should be read from memory too, with SQL used only to persist a change.
A synchronous SQL write per click (one transaction per `sqlio` write, `synchronous=FULL` in WAL) is a millisecond or two; batch or debounce it if that is measurable, but keep it out of the click path by design.

### 5. Scope, and why `.NET` first

`.NET` is the demanding case: many assemblies, ~40k nodes, ~16k drawn calls, plus clustering, visibility and popups, and it is the only source with snapshot tests today.
Designing a schema against the smaller hand-authored custom JSON risks a shape that does not fit the real model.
The counter-argument is real: the custom view is smaller and would validate the plumbing (schema, loader, switch) with less risk, and `vscode-ext` cannot load `Core.exe` yet, so the extension has only the custom source.
If an early plumbing spike is wanted, do the custom view as a throwaway spike and still switch on `.NET` first.
`sqlAppConfig` (settings), `dotnetFetch` (invoking `Core.exe`), `utils`, `id` and the presenter/image are out of scope.

### 6. Startup is a budget, not a side effect

Loading the model into memory is roughly a second at the current size; keep `showProgress` honest and decide explicitly between eager load at open and lazy load on first view.
Measure it, and state the budget in the document when it is known.

### 7. Naming and lifespan

A `2` suffix becomes permanent if nobody removes it.
Either name the modules by role (`dotnetStore`, `dotnetModel`) or rename at the switch, and set a burn-down: delete the old folders within a defined number of sessions after the switch, so the repository does not carry two implementations indefinitely.

### 8. Measure, then call it done

Fix the numbers up front so "done" is testable: click path, startup, memory after load, and the largest graph the tool can render.
The tool already has the logging to record them.

### 9. Documentation moves with the code

`docs/architecture/BACKEND.md`, `DATA-MODEL.md`, `DATA-FLOW.md` and `sqlDotnet/SQLAPI.md` describe the current design and are the record when this note is deleted.
Update them in the same commits as the change they describe.

### 10. Both sources shape the schema

The custom view is wanted too, and the two already share the presenter, so the schema and the model are designed for both rather than for `.NET` with the custom view bolted on afterwards.
The custom ids are strings, which is one more reason for a key part to be text rather than a numeric token, and for the model's shape to be `id -> item` maps rather than typed arrays.
The design is specific already; the aim is not to make it generic, but to notice where a `.NET`-only assumption is about to become load-bearing.

## Milestones

- [ ] M0: feature branch, the archived oracle and the per-stage comparison fixed, and the seam frozen (new modules must satisfy `SelectedView`/`ViewState`).
- [ ] M1: new schema defined and reviewed -- tables, keys, indexes, the id representation, `schemaVersion`.
- [ ] M2: write path from the .NET JSON into the new schema; the semantic dump matches the archived one.
- [ ] M3: read path from SQL into the in-memory model at startup; the same dump produced from the model, plus its object counts.
- [ ] M4: tree and calls derived from the in-memory model on a UI event; the dual-run diff is identical.
- [ ] M5: `open` switched; old path reachable by a flag; numbers recorded.
- [ ] M6: old folders deleted, documentation updated, this note deleted.

## Decisions still open

- Whether the assembly part of the key is the name (the leaning, see addition 3) or a synthetic index.
- Whether the in-memory model replaces the `Sql.Tables` reader wholesale, or the new modules keep their own interfaces and the switch happens in `open`.
- Whether the roll-up (`calls` at every level), `ancestors` and `parents` survive into the new schema at all, or are computed in memory.
- Whether the custom view is migrated in the same branch or after the `.NET` switch.
- Eager versus lazy load at startup.

## Risks

- **The long branch.** Weeks of parallel work means the old path must stay the working one, and no half-switched state may be merged.
- **Hidden SQL reads.** Any remaining per-render query (state, popups) defeats the point; the dual-run diff and a log of SQL calls are the way to see them.
- **Two implementations forever.** Mitigated by the burn-down in addition 7 and by not duplicating the view algorithms.
- **Test aliases.** `backend-test` reaches the backend through `sut/*`; parallel folders mean test aliases for both sides until the switch.
- **Packaging.** `better-sqlite3` is loaded by an explicit native path; nothing here changes that, but the packaged app is the environment that must be measured, not the dev build.
