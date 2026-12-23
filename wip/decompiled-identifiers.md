# Decompiled identifiers

Status: done, validated by the maintainer. The 11.3 upgrade landed and its compiler-generated shapes are handled (update below). Steps 2-3 are implemented: `IdentifierRange.cs`, `DecompiledMethod.cs` and `IdentifierTextOutput.cs` are in `Core/Decompiler`, and `AssemblyDecompiler` records the ranges via `DecompileMethodWithIdentifiers`, with `DecompileMethod` delegating so its `int -> string` signature is unchanged. The three 11.3 adjustments from "If the package moves to 11.3" were applied (`TextTokenWriter` two-arg ctor, `MetadataFile` overload, `MarkDefinitionStart`, `isHoverOnly`). `Core.sln` builds with zero warnings, and running `Core.exe` leaves every `AsText` byte-for-byte unchanged with a sane first `IdentifierRange` (the spike was not run as a separate artifact). The "Later" wiring -- `All.json`, the `MethodInfo` record, the SQLite schema, the TypeScript side -- remains out of scope.
Scope: what the new data is, and the Core code that extracts it out of ICSharpCode.Decompiler.
Out of scope, deliberately: putting it into `All.json`, the `MethodInfo` record, the SQLite schema, and reading it in TypeScript.
The hard part is the library, so the plan stops at a method that returns the data.

## The problem

`AssemblyDecompiler.DecompileMethod` returns `_decompiler.DecompileAsString(handle)`, a string and nothing else.
That string becomes `MethodInfo.AsText` (`packages/backend/contracts/dotnet/all.ts:41`) and is all the app will have to show in a details pane.
The model already keys everything by `assembly|token`, and the call graph already knows what this method calls -- but the text cannot be tied back to any of it, so the pane can only display dead source.

The feature is a second value produced at the same moment: a list of ranges into that string, each naming the entity its text refers to.

## The new data

```csharp
namespace Core.Decompiler
{
    /// <summary>
    /// One identifier in a decompiled body: a range in AsText, and the entity it names.
    /// Start is inclusive and End is exclusive, both UTF-16 code unit indices into AsText,
    /// so AsText.Substring(Start, End - Start) is the identifier as printed.
    /// </summary>
    internal readonly record struct IdentifierRange(
        int Start,
        int End,
        string AssemblyName,
        int MetadataToken
    );
}
```

Invariants the producer must keep:

- The offsets index the exact string that Core emits as `AsText` today -- the same render, not a second one.
- `Start < End`, ranges are ordered by `Start`, and no two ranges overlap, so a front end can walk them in one pass.
- `AssemblyName` is the short name (`System.Private.CoreLib`), and `MetadataToken` is valid in that assembly.
- A range covers one name, not the expression containing it (below).

### Four fields, not the three you expected

`(start, end, token)` is not enough, because a body refers to other assemblies constantly -- every `System.*` name, every cross-assembly call.
A token alone is ambiguous, and `(AssemblyName, MetadataToken)` is already the key the model uses for types and methods, so the pane can look the node up without inventing a second lookup.
If the eventual JSON wants a single value it can join them into `"assembly|token"`; keeping them apart here costs nothing.

### What a range points at

A method, type, field, property, event, or the method being decompiled itself.
No `kind` field, because the token's own table says which it is: `MetadataTokens.GetToken` yields `0x06......` for a method, `0x01` for a type, `0x04` for a field, `0x17` for a property, `0x14` for an event.
The pane can decode that, or look the id up in the model, where it is already a node or a member.

### What is not in the list

Locals, parameters, `this`, literals, namespaces and type parameters, because none of them has a metadata token -- they resolve to `IVariable`, `ConstantResolveResult`, `ThisResolveResult` or `NamespaceResolveResult` (`TypeSystem/TypeSystemExtensions.cs:629`).
A `token: 0` entry would be a lie, so they are left out rather than given a sentinel.
If locals are wanted later that is a separate list with a different shape, not a wider tuple.

### The span is the name, not the expression

In `Console.WriteLine(message)` there are two ranges: one over `Console`, which resolves to the type, and one over `WriteLine`, which resolves to the method.
`message` resolves to a local and is therefore absent.
For a qualified name the range covers the name's own token, so the earlier segments are their own nodes with their own ranges -- `System`, `String` and `Trim` come out as three ranges rather than one.

## What the library gives you

All of this was read at the tag matching the pinned package (`ICSharpCode.Decompiler` 8.2.0.7535 -> ILSpy tag `v8.2`, cloned at `C:\Dev\ILSpy`); the differences at 11.3 are in their own section below.

| Fact | Where |
| --- | --- |
| `DecompileAsString(definitions)` is exactly `SyntaxTreeToString(Decompile(definitions))` | `ICSharpCode.Decompiler/CSharp/CSharpDecompiler.cs:1105`, `:1113` |
| `SyntaxTreeToString` is `syntaxTree.AcceptVisitor(new CSharpOutputVisitor(w, settings.CSharpFormattingOptions))` | same file, private `SyntaxTreeToString` |
| `public SyntaxTree Decompile(params EntityHandle[] definitions)` | `CSharp/CSharpDecompiler.cs:1003` |
| `GetSymbol(this AstNode)` and `GetResolveResult(this AstNode)`, both reading the `ResolveResult` annotation | `CSharp/Annotations.cs:137`, `:169` |
| `GetSymbol(this ResolveResult rr)`: `LocalResolveResult` -> `IVariable`, `MemberResolveResult` -> `IMember`, `TypeResolveResult` -> `Type.GetDefinition()`, unwrapping conversions | `TypeSystem/TypeSystemExtensions.cs:629` |
| the annotations are written while the tree is built, by the builder the decompiler itself uses | `CSharp/CSharpDecompiler.cs:527` (`AddResolveResultAnnotations = true`), `CSharp/Syntax/TypeSystemAstBuilder.cs:93` |
| type nodes are annotated in `ConvertType`/`AddTypeAnnotation`, which is why `SimpleType` and `MemberType` carry a `TypeResolveResult` | `CSharp/Syntax/TypeSystemAstBuilder.cs:250-258` |
| declarations are annotated for type, delegate, field, accessor, property, indexer, event, method, operator, ctor and dtor | `CSharp/Syntax/TypeSystemAstBuilder.cs:1843` to `:2297` |
| `IEntity.MetadataToken` is a `System.Reflection.Metadata.EntityHandle`; `IEntity.ParentModule` is an `IModule` | `TypeSystem/IEntity.cs` |
| `IModule.AssemblyName`, `FullAssemblyName`, `PEFile` | `TypeSystem/IAssembly.cs:57`, `:67`, `:77` |
| **a decompiled tree has no positions**: `SetStartLocation` is `internal` and only `InsertMissingTokensDecorator` calls it, and that decorator runs only for parsed trees | `CSharp/Syntax/Identifier.cs:87`, `CSharp/OutputVisitor/InsertMissingTokensDecorator.cs:136` |
| `DecompilerSettings.CSharpFormattingOptions` is public (Allman by default) | `DecompilerSettings.cs:2117` |
| `CSharpOutputVisitor(TokenWriter, options)` wraps the writer it is handed in `InsertSpecialsDecorator(InsertRequiredSpacesDecorator(writer))`, so a writer passed in still gets the required spaces and the comments | `CSharp/OutputVisitor/CSharpOutputVisitor.cs:57`, `:66` |
| `TokenWriter` and `DecoratingTokenWriter` are public; the members that matter are `StartNode`, `EndNode` and `WriteIdentifier(Identifier)` | `CSharp/OutputVisitor/ITokenWriter.cs:26`, `:34`, `:96` |
| `TextTokenWriter(ITextOutput, DecompilerSettings, IDecompilerTypeSystem)` is the library's own classifier: definitions against references, `@` for verbatim names, constructor calls, delegate method groups, locals | `Output/TextTokenWriter.cs:45`, `:58`, `:111`, `:216` |
| `ITextOutput` is public and small: `Write`, `WriteLine`, `Indent`, `Unindent`, three `WriteReference` overloads, `WriteLocalReference`, `MarkFoldStart/End`, `IndentationString` | `Output/ITextOutput.cs:28` |
| `CSharpDecompiler.TypeSystem` is public, and is what `TextTokenWriter` needs | `CSharp/CSharpDecompiler.cs:209` |

There is a ready-made hook, and it is the one ILSpy itself uses: `TextTokenWriter` (`Output/TextTokenWriter.cs:34`), a public `TokenWriter` that resolves every name to an `ISymbol` and reports it to an `ITextOutput` as `WriteReference(IType, text, isDefinition)` or `WriteReference(IMember, text, isDefinition)` (`:58`, `:111`, `:216`), with `WriteLocalReference` for locals.
`ILSpy/Languages/CSharpHighlightingTokenWriter.cs` is the same pattern from the app side: `WriteIdentifier` (`:349`) consults `node.GetSymbol()` (`:486`).
So the ranges are recorded while the text is written, not computed from the tree afterwards.

Three consequences follow from that table, and everything else depends on them:

- **No resolver is needed.** The tree that comes back from `Decompile` is annotated, so `GetSymbol()` is a dictionary lookup rather than an analysis. `CSharp/Resolver` has `CSharpResolver`, `MemberLookup` and `OverloadResolution` but no tree-walking visitor in 8.2, and none is required.
- **Offsets cannot come from the tree.** `AstNode.StartLocation` is only meaningful for parsed code; on a decompiled tree nothing sets it, so a range has to be measured as the text is written -- which is what a token writer is for.
- **The text does not change.** `CSharpOutputVisitor` applies the space and comment decorators itself, so a writer handed to it produces the same bytes as `DecompileAsString`; step 1 asserts that rather than assuming it.

## The code

Three new files in `Core/Decompiler`, and one edit to `AssemblyDecompiler`.
The third file is an `ITextOutput` that keeps the text and records a range as `TextTokenWriter` reports each name.

`Core/Decompiler/IdentifierRange.cs` holds the record struct from above, on its own, in the style of the records in `Core/Output`.

`Core/Decompiler/DecompiledMethod.cs`:

```csharp
namespace Core.Decompiler
{
    /// <summary>
    /// A decompiled body, and where its identifiers are.
    /// </summary>
    internal record DecompiledMethod(string AsText, IdentifierRange[] Identifiers);
}
```

`Core/Decompiler/IdentifierTextOutput.cs` is the recorder: a `StringBuilder` and a list, behind the twelve members of `ITextOutput`.
It has to reproduce what the default writer does about newlines and indentation, because the text it accumulates becomes `AsText`: a tab per level, written lazily at the start of a line, and `Environment.NewLine`, which is what a `StringWriter` gives `DecompileAsString` today.

```csharp
using ICSharpCode.Decompiler;
using ICSharpCode.Decompiler.Disassembler;
using ICSharpCode.Decompiler.Metadata;
using ICSharpCode.Decompiler.TypeSystem;
using System;
using System.Collections.Generic;
using System.Reflection.Metadata;
using System.Reflection.Metadata.Ecma335;
using System.Text;

namespace Core.Decompiler
{
    internal sealed class IdentifierTextOutput : ITextOutput
    {
        readonly StringBuilder _buffer = new();
        readonly List<IdentifierRange> _identifiers = new();
        int _indentation;
        bool _atLineStart = true;

        public string IndentationString { get; set; } = "\t";

        internal string AsText => _buffer.ToString();

        internal IdentifierRange[] Identifiers => _identifiers.ToArray();

        public void Indent() => _indentation++;

        public void Unindent() => _indentation--;

        public void Write(char ch)
        {
            WriteIndentation();
            _buffer.Append(ch);
        }

        public void Write(string text)
        {
            WriteIndentation();
            _buffer.Append(text);
        }

        public void WriteLine()
        {
            _buffer.Append(Environment.NewLine);
            _atLineStart = true;
        }

        public void WriteReference(IType type, string text, bool isDefinition = false)
        {
            // Arrays, pointers and type parameters have no definition, and so no token.
            AddReference(type.GetDefinition(), text);
        }

        public void WriteReference(IMember member, string text, bool isDefinition = false)
        {
            AddReference(member, text);
        }

        // The IL and local overloads are not reached from the C# path; they only write.
        public void WriteReference(OpCodeInfo opCode, bool omitSuffix = false)
        {
        }

        public void WriteReference(PEFile module, Handle handle, string text, string protocol = "decompile", bool isDefinition = false)
        {
            Write(text);
        }

        public void WriteLocalReference(string text, object reference, bool isDefinition = false)
        {
            Write(text);
        }

        public void MarkFoldStart(string collapsedText = "...", bool defaultCollapsed = false, bool isDefinition = false)
        {
        }

        public void MarkFoldEnd()
        {
        }

        void AddReference(IEntity? entity, string text)
        {
            if (entity != null && !entity.MetadataToken.IsNil && entity.ParentModule != null)
            {
                WriteIndentation();
                _identifiers.Add(new IdentifierRange(
                    _buffer.Length,
                    _buffer.Length + text.Length,
                    entity.ParentModule.AssemblyName,
                    MetadataTokens.GetToken(entity.MetadataToken)
                ));
            }
            Write(text);
        }

        void WriteIndentation()
        {
            if (!_atLineStart)
            {
                return;
            }
            for (var i = 0; i < _indentation; i++)
            {
                _buffer.Append(IndentationString);
            }
            _atLineStart = false;
        }
    }
}
```

Notes on the details:

- `AddReference` writes the indentation, records the range, and only then appends the text, so `Start` is the first character of the name and `End` the position after its last.
- `WriteReference(IType)` goes through `GetDefinition()`, which is null for arrays, pointers and type parameters; those are written but not recorded, exactly as the library's own code has to handle them.
- `TextTokenWriter` writes `@` before a verbatim name (`Output/TextTokenWriter.cs:60`), so the `@` of `@class` falls outside the range; widen by one when the character before `Start` is `@`, if the pane wants to underline it.
- `TextTokenWriter.WriteToken` attaches a reference to a *token* when the node has no identifier child (`:271`), so a few ranges can cover punctuation that stands for a member (an operator, an event's `+=`). They are true references; drop them by shape if they are unwanted.
- Local variables and parameters arrive as `WriteLocalReference` and are therefore written but not recorded -- they have no token, which is the exclusion the data section describes.

## The edit to `AssemblyDecompiler`

Two changes: keep the `DecompilerSettings` the constructor already builds, and add the new method.
`DecompileMethod` keeps its `int -> string` signature and delegates, so nothing else in Core has to change for this step.

```csharp
internal class AssemblyDecompiler
{
    CSharpDecompiler _decompiler;
    DecompilerSettings _settings;

    internal AssemblyDecompiler(string assemblyName, AssemblyResolver assemblyResolver)
    {
        // ... unchanged up to the settings ...
        _settings = new DecompilerSettings()
        {
            ThrowOnAssemblyResolveErrors = true
        };
        _decompiler = new CSharpDecompiler(peFile, assemblyResolver, _settings);
    }

    internal string DecompileMethod(int metadataToken)
        => DecompileMethodWithIdentifiers(metadataToken).AsText;

    internal DecompiledMethod DecompileMethodWithIdentifiers(int metadataToken)
    {
        EntityHandle handle = MetadataTokens.EntityHandle(metadataToken);
        var tree = _decompiler.Decompile(handle);

        // TextTokenWriter is the library's own classifier: it resolves each name to an
        // ISymbol and reports it as a reference, which is what IdentifierTextOutput records.
        // The visitor puts its spacing and comment decorators around the writer itself,
        // so the text is what DecompileAsString would have produced.
        var output = new IdentifierTextOutput();
        var tokenWriter = new TextTokenWriter(output, _settings, _decompiler.TypeSystem);
        tree.AcceptVisitor(new CSharpOutputVisitor(tokenWriter, _settings.CSharpFormattingOptions));

        return new DecompiledMethod(output.AsText, output.Identifiers);
    }
}
```

New `using`s: `ICSharpCode.Decompiler` for `TextTokenWriter`, `ICSharpCode.Decompiler.CSharp.OutputVisitor` for `CSharpOutputVisitor`, and `ICSharpCode.Decompiler.CSharp.Syntax` for `SyntaxTree`.

Never take spans from `AstNode.ToString()` or from `StartLocation`: neither is populated for a decompiled tree, and `ToString()` also renders with `FormattingOptionsFactory.CreateMono()` rather than the settings used here.

## If the package moves to 11.3

Read from ILSpy tag `v11.3` in the same clone (fetched shallow, `git checkout v11.3`), which is the source for package 11.3.0.10298.

**The design does not change.** These all still hold at 11.3: `Decompile(params EntityHandle[])` (`CSharpDecompiler.cs:1440`), `DecompileAsString` (`:1605`), `SyntaxTreeToString` rendering with `new CSharpOutputVisitor(w, settings.CSharpFormattingOptions)` (`:952`), public `TypeSystem` (`:301`), `IEntity.MetadataToken` and `ParentModule` (`TypeSystem/IEntity.cs:38`, `:63`), `IModule.AssemblyName` (`TypeSystem/IAssembly.cs:67`), `ITextOutput.WriteReference(IType|IMember, text, isDefinition)`, and a public `TextTokenWriter` whose `WriteIdentifier` reports definitions and references through them (`Output/TextTokenWriter.cs:34`, `:54`).

Three things the code in this plan would have to change, all of them mechanical:

1. **`TextTokenWriter` lost its third argument.** The constructor is `TextTokenWriter(ITextOutput output, DecompilerSettings settings)` (`Output/TextTokenWriter.cs:44`), so the call becomes `new TextTokenWriter(output, _settings)` -- `_decompiler.TypeSystem` is no longer needed for it.
2. **`ITextOutput` gained two members and renamed a parameter type** (`Output/ITextOutput.cs:36`-`:47`): `WriteReference(MetadataFile metadata, Handle handle, ...)` (was `PEFile`), `WriteLocalReference(string text, object reference, bool isDefinition = false, bool isHoverOnly = false)`, and a new `void MarkDefinitionStart()`. So `IdentifierTextOutput` changes one signature, one signature grows a parameter, and one no-op member is added.
3. **`InsertSpecialsDecorator` no longer exists** -- it is absent from `CSharp/OutputVisitor/`, and both `CSharpOutputVisitor` constructors wrap only in `InsertRequiredSpacesDecorator` (`CSharpOutputVisitor.cs:55`, `:69`). The text-identity argument therefore gets simpler: a writer passed in sees exactly what a `TextWriter` would, with no separate specials pass to reason about.

Two things 11.3 does that this plan gets for free:

- A `dynamic` member access is reported as `WriteLocalReference(..., isHoverOnly: true)` rather than as a reference (`Output/TextTokenWriter.cs:85`), so a dynamic call site cannot produce a fake navigation target. At 8.2 it would have been an ordinary reference.
- `GetSymbol` is still public (`CSharp/Annotations.cs:138`, now nullable) and gained an `AstType` overload (`:152`). This plan does not call either -- `TextTokenWriter` does the resolving -- but it means the tree-walk fallback would still be available if it were ever needed.

`INodeTrackingOutput` (`Output/INodeTrackingOutput.cs`), which looks at first like the feature this plan is asking for, is not an alternative: `MarkNodeStart`/`MarkNodeEnd` are driven only from `IL/ILInstruction.cs:409` and `:416`, for debug-step highlighting of IL instructions, never from the C# AST.

### What the upgrade costs away from this plan

Worth knowing before deciding the pin, because these are in `Core` rather than in the new code:

- `IAssemblyResolver` now returns `MetadataFile?` instead of `PEFile?` and has an extra member, `IDisposable? BeginSnapshot()` (`Metadata/AssemblyReferences.cs`). That is all five members of `Core.Decompiler.AssemblyResolver` touched.
- `IModule.PEFile` became `IModule.MetadataFile` (`TypeSystem/IAssembly.cs:57`). `PEFile` still exists as a subclass (`Metadata/PEFile.cs:34`), so the casts and the `new PEFile(fileName, stream, PEStreamOptions)` in `AssemblyResolver.ReadAssemblyFromPath` still compile, and `LoadedAssemblies<..., PEFile>` is unaffected.
- The package still targets `netstandard2.0` (`ICSharpCode.Decompiler.csproj:5`), so `Core`'s `net8.0` keeps working, but it pulls `System.Reflection.Metadata` 9.0.0 and `System.Collections.Immutable` 9.0.0 (`:103`, `:104`), which `Core` would inherit in place of 6.0.0.
- **Every `AsText` changes across the upgrade.** The decompiler's output is not stable between major versions, so the snapshots re-pin once, wholesale. That is a one-time diff storm of exactly the kind the markdown snapshot exists to make readable -- and an argument for taking the markdown before the upgrade, not after.

Recommendation: settle the pin before step 2, because `ITextOutput` is what the new class implements. Against 8.2 the code in this plan compiles as written; against 11.3 it needs the three edits above, and nothing else.

### A trial upgrade, and what it hit

A trial of the upgrade found the resolver change easy and a different blocker: the newer package contains compiler-generated shapes that `Core`'s ownership scan does not classify, so the run throws instead of decompiling.
The likely throw sites, all in the classification machinery rather than in the decompiler:

- `CompilerGenerated.IsUserDefined(TypeDefinition)` ends with `Assert(!typeDefinition.IsCompilerGenerated())` (`CecilToLifted/CompilerGenerated.cs:70`), so any *significant* compiler-generated type that was not attributed to an owner fails the invariant there.
- `OwnedResolver` throws bare `new Exception()` at `:23` (a compiler type with no owner), `:43` (a lambda or local function with no owner) and `:59` and `:65` (an owner that is itself compiler-generated). Those carry no message, which is most of why the failure is hard to read.

"What is compiler-generated" is decided by name and attribute in `CecilToLifted/PrivateExtensions.cs`: `[CompilerGenerated]`, or nested inside a type that has it, or a name starting with `<` (`:83`), then "insignificant" excludes attribute-derived types, `<PrivateImplementationDetails>`, `<>f__AnonymousType`, `Resources` and fixed buffers (`:105`).

Two consequences for that work, worth keeping when it starts:

- **Diagnostics before classification.** Giving those four throw sites a message naming the type, method and token -- as `CompilerGeneratedFactory.Create`'s existing `watch` hook does for one hard-coded case -- turns a debugger session into one run whose output names the shape that escaped.
- **Not every new shape needs an owner.** The ownership map exists to attribute lambdas, local functions, async and iterator state machines and display classes to the method that owns them, which is what `MethodSummary.Transform` deletes and `IsUserDefined(MethodDefinition)` consults. A compiler-synthesised helper with no owner to attribute to -- an inline-array buffer, a read-only array helper -- only needs to be excluded, with calls into it dropped. Which case applies is visible from the throw site: `GetTypeOwner` and `AddResult` mean the shape is being treated as owner-attributable when exclusion may be the right answer.

The identifiers plan resumes unchanged once that lands: nothing above depends on the data shape, and the markdown snapshot taken before the upgrade is what makes its `AsText` churn readable.

Update: the "read-only array helper" case above is now settled. Roslyn's read-only-list helpers (`<>z__ReadOnlyArray`1`, `<>z__ReadOnlyList`1`, `<>z__ReadOnlySingleElementList`1`, and the `Enumerator` nested in the last one -- all sharing the `<>z__ReadOnly` prefix) and its InlineArray kin (`<>y__InlineArray`, first seen in `System.Reflection.Metadata` 9.0.0 from the 11.3 package) were new to the upgrade, and are now insignificant: `IsSignificant` rejects both by full-name prefix (so the nested `Enumerator` is classified too) -- excluded rather than given an owner, since many user methods construct the same helper.

## Steps

1. **Spike, to prove the text is unchanged and to see what the writer reports -- throwaway code.** Add a temporary method to `AssemblyDecompiler` that decompiles one known token twice: once with `DecompileAsString`, once with the writer pipeline below, and compares the two strings. Then dump the recordings with `asText.Substring(Start, End - Start)` and the entity each one resolves to. Trigger it from `App.LoadAssemblies` behind an environment variable, or from `Program.cs`, then delete it. What to record:
   - whether the two strings are equal byte for byte, and if not, where they first diverge (the newline or the indentation, in that order of likelihood);
   - how many ranges a body has, and how they read;
   - whether qualified names arrive as one range per segment;
   - which names are written but not recorded, and whether they are the expected ones (locals, parameters, literals, namespaces, array types).

   The spike exists because everything above is read from source, not measured, and because the one thing that would hurt is `AsText` drifting.

2. Add `IdentifierRange.cs`, `DecompiledMethod.cs` and `IdentifierTextOutput.cs`.
3. Change `AssemblyDecompiler` as above; `DecompileMethod` becomes a delegation, so the rest of Core is untouched.
4. Build with `dotnet.exe build ./Core.sln --configuration Release` (the command in `packages/backend-dotnet/package.json`, output under `Core/bin/Release/net8.0/`), and run the backend tests as usual -- nothing should change yet.
5. Delete the spike, and write what it measured into this file before deleting the file itself.

## Validation

- **`AsText` unchanged.** Same visitor, same settings, same race between the writer and the text: regenerating the test data should leave every `asText` value identical, so a diff of `packages/backend-test/externals/dotnet/output.now/All.json` is the check, and the pinned snapshots should not move.
- **Ranges read as names.** For a handful of methods, print `asText.Substring(Start, End - Start)` for each range: they should be identifiers, in source order, and `Start` should never land in the middle of one.
- **The invariants hold.** `Start < End`, ordered, disjoint, and every `(AssemblyName, MetadataToken)` pair present in `All.json` as something the model knows.
- **Nothing is lost.** The number of ranges should be close to the number of names in the text; a body with far fewer means `TextTokenWriter` is not classifying a kind of node we expected, which is the spike's question asked again on real data.

## Risks

1. **Text identity.** The offsets are only correct because the text and the ranges come from the same write, so any difference from `DecompileAsString` (newline, indentation, a decorator) both changes `AsText` and is invisible until the diff. Step 1 is the guard, and it compares whole strings rather than samples.
2. **What the library chooses to report** is now its classification, not ours: a name with no entity behind it (a local, a literal, a namespace) is written and not recorded, and a token-level reference can cover `+=` or an operator. That is a smaller surface than a hand-written walk, but it is not ours to adjust without forking the writer.
3. **Escaped and explicit names.** The printed text may be `@event`, or `Namespace.IFoo.Method` where `IEntity.Name` is `Method`, and the `@` falls outside the recorded range. The span stays right; a substring-equals-`Name` assertion would not, so do not put one in production code.
4. **Constructed generics** report the definition's token (documented on `IEntity.MetadataToken`), which is what the model keys on -- but two instantiations then map to one id. Arrays and pointers have no definition and are not recorded at all.
5. **Generated members** with a nil token or a null `ParentModule` are dropped by `AddReference`. If the spike finds many, they are the compiler-generated ones the model already hides.
6. **Delegate construction** and constructor calls are already handled by `TextTokenWriter` (`GetCurrentMemberReference`, constructor case at `Output/TextTokenWriter.cs:119`), so a method group yields the target method, as the call graph does.
7. **Cost.** One render per method -- the work `DecompileAsString` already did -- plus a list append per name, so no measurable change.
8. **`MemberType` segments.** A qualified name arrives as separate ranges per segment. If the pane wants one range over the whole name, that is a merge in the front end, not a change here.

## Open questions for review

1. **Shape.** `record struct IdentifierRange` is proposed; the alternatives are a tuple array `(int Start, int End, string AssemblyName, int MetadataToken)[]`, which is closer to what you sketched, or a single `string id` of `"assembly|token"`. The record names its fields and flattens to JSON later without loss, but the tuple is less code -- your call.
2. **The method's own name.** Proposed as a range: `TextTokenWriter` reports declarations as well as references, with `isDefinition: true`, so it comes for free and lets the pane link the body back to the node it is showing. Say if it should be excluded.
3. **Type names.** Proposed as included. Confirm with the spike how a qualified name arrives, because if types are the majority of a body's ranges, the feature is mostly about types.
4. **Locals and parameters.** Out, per "what is not in the list". They are the obvious next request, and would need a kind field or a parallel list.

## Later, and out of scope here

`ToMethodInfo.Convert` receives the decompile step as `Func<int, string>` (`Core/CecilToOutput/ToMethodInfo.cs:17`, called from `App.LoadAssemblies`), so wiring this in later means either a second func or a switch to `Func<int, DecompiledMethod>`, then an `Identifiers` field on `MethodInfo`, somewhere in SQLite to put it, and the TypeScript side. None of that is decided in this plan.

## How this was verified

The library facts in the table were read from the source at ILSpy tag `v8.2`, cloned shallow at `C:\Dev\ILSpy`; `v8.2` is the tag for the pinned `ICSharpCode.Decompiler` 8.2.0.7535 (`packages/backend-dotnet/Core/Core.csproj:13` and `packages/backend-dotnet/Core/packages.lock.json`).
Tag `v11.3` was then fetched into the same clone and checked the same way, for the section above; the same checkout is where the 11.3 line numbers come from.
Nothing was compiled or run for this plan, which is why step 1 is a spike rather than an edit.

Two earlier drafts of this plan were wrong in ways worth recording, since both are easy to repeat:

- The first walked the tree and read `AstNode.StartLocation`. A decompiled tree has no positions -- only parsed trees get them, and `SetStartLocation` is not even public -- so those ranges would all have been empty. Offsets must be measured while writing.
- The first also claimed the C# path emits no references at all, on the strength of a grep for `WriteReference` that only finds the disassembler. That is true of the disassembler and false of the pipeline as a whole: `TextTokenWriter` is a reference emitter, and it is what ILSpy's own `CSharpHighlightingTokenWriter` sits on top of.
