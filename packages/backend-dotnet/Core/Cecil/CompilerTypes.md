## Async methods

Cause: methods which use `await`

Example: `MyClass.MyMethodAsync` → compiler emits `MyClass.<MyMethodAsync>d__5`

Async methods are annotated with `[AsyncStateMachine(typeof(<Foo>d__N))]`

## Iterator methods

Cause: methods which use `yield return`

Example: `MyClass.GetItems` → compiler emits `MyClass.<GetItems>d__7`.

Iterator methods are annotated with `[IteratorStateMachine(typeof(<Foo>d__N))]`

## Anonymous types

Cause: methods with code like `var person = new { Name = "Alice", Age = 30 };`

Example: → compiler emits `MyClass.<>f__AnonymousType...`

Method has `newobj`

Compiler can reuse an anonymous type if multiple methods require the same shape

## Display/closure classes

Cause: capture local variables for lambdas or local functions

Example: → compiler emits `MyClass.<>c__DisplayClass...`

Method has `newobj`

## Lambda cache

Cause: static nest classes with cached delegates for lambdas

Example: → compiler emits `MyClass.<>c.Instance`

Method references these via ldftn -> newobj

## Hoisted locals

Cause: helpers structs for pattern matching, tuples, or switch expressions

Example: → compiler emits names like `MyClass.<>f__Switch`

Method has `newobj`

## C# 14 extension blocks

Cause: a static class which declares an `extension(...)` block

Example: `ProjectFileWriterExtensions` → compiler emits `ProjectFileWriterExtensions/<G>$<hash>` and, nested inside it, `/<M>$<hash>`

Neither type has a `newobj` and neither carries a state-machine attribute: an extension member is a static method invoked with `call`, the receiver passed as the first argument, so the container is never constructed.
They describe the extension group -- which members are properties, for example -- rather than hold code the model needs, so they are treated as insignificant (`PrivateExtensions.IsExtensionContainer`) and the types, together with any call or local that references them, drop out of the output.
This is the first kind whose cause is neither `newobj` nor an attribute, so it is also the first that the ownership scan cannot see at all.
If a member's body turns out to live in the container rather than in the declaring class, it disappears with it: the check is whether the member's name still appears in `Methods.yaml` after a run.

## Read-only list helpers

Cause: Roslyn's newest generated-name kind, for a fixed-size read-only list

Example: the compiler emits a type named `<>z__ReadOnlyArray`1`, `<>z__ReadOnlyList`1` or `<>z__ReadOnlySingleElementList`1`, with an `Enumerator` nested inside the last one; `ICSharpCode.Decompiler.ExpressionBuilder` constructs `<>z__ReadOnlyArray`1<IType>`.

Core first met the family when `ICSharpCode.Decompiler` moved to 11.3: the new package, and the .NET 9-era framework assemblies it pulls (`System.Reflection.Metadata` 9.0.0, `System.Collections.Immutable` 9.0.0), are built by a Roslyn recent enough to emit it.

Many user methods construct the same helper, so no single method owns one, and their bodies are interface boilerplate rather than code the model needs. They are therefore insignificant: `IsSignificant` rejects a `<>z__ReadOnly` prefix on the full name, which also classifies each nested `Enumerator`. The types, together with any call or local that references them, drop out of the output.

## Inline-array data helpers

Cause: Roslyn's inline-array generated-name kind, for fixed-size static data

Example: the compiler emits helper types named with a `<>y__InlineArray` prefix; first seen in `System.Reflection.Metadata` 9.0.0, which the 11.3 package pulls in.

They are data storage rather than code the model needs, so they are insignificant with the same full-name prefix check as the read-only list helpers above, and drop out of the output.
