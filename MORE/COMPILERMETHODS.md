Yes — the C# compiler (Roslyn) emits compiler-defined methods directly onto user-defined types, and several of them contain user-written code that needs lifting back into the enclosing method. Others are pure boilerplate and should be discarded or folded into metadata rather than attributed as user logic.

Methods containing user code (need lifting)

When a nested construct only needs this (or nothing at all), Roslyn avoids allocating a closure (<>c__DisplayClass...) or caching singleton (<>c) and lowers the body straight into a [CompilerGenerated] method on the enclosing user type.
• Local functions. Any local function that captures zero variables—or only captures this—is emitted directly on the enclosing type with Roslyn's unspeakable name pattern <EnclosingMethod>g__LocalName|M_N (with a trailing S suffix in some lowered forms, or taking captured locals via a compiler-generated <>c__DisplayClass... struct passed by ref). Its body is 100% user code and belongs to EnclosingMethod.
• Instance-capturing lambdas and anonymous methods. When a lambda or delegate { ... } inside an instance method captures this (for example, reading a field or calling an instance method) without capturing any local variables or parameters, Roslyn emits <EnclosingMethod>b__M_N directly as a private instance method on the user-defined class. It skips generating a display class because this is already available as the implicit receiver.
• Nested lambdas or local functions inside a state machine. Even when an outer method is lowered to an async or iterator state machine, a non-capturing local function inside it is often still placed directly on the enclosing user type rather than inside the state machine struct/class, while referencing <OuterMethod>g__... in its name. [1] (https://controlflow.github.io/2011/08/02/csharp-lambda-compile.html)
Note that non-capturing lambdas (including static lambdas) are usually emitted on the nested <>c helper class so the delegate instance can be cached in a static field (<>9__M_N), though older compilers (and certain generic contexts) also emitted static <EnclosingMethod>b__... methods directly on the user type. [1] (https://github.com/dotnet/runtime/discussions/110886), [2] (https://stackoverflow.com/questions/64789440/roslyn-get-compiler-generated-names-for-anonymous-types)

Methods without user code (do not lift as user logic)

User-defined types also accumulate [CompilerGenerated] methods that exist only to satisfy language rules or runtime plumbing:

Generated method Where it comes from Contains user code
get_Prop / set_Prop / init_Prop
Auto-implemented properties ❌
add_Event / remove_Event
Field-like events ❌
Equals, GetHashCode, ToString, PrintMembers, op_Equality, op_Inequality, Deconstruct, <Clone>$
Synthesized record members ❌
<Main>$
	Top-level statements entry wrapper	⚠️

• Auto-properties and field-like events. Accessors backed by <Prop>k__BackingField only read or write the backing field (or run the lock-free Interlocked.CompareExchange delegate combine loop). Note that if a property has an initializer (public int X { get; } = Compute();), the initializer expression itself is lowered into the user type's .ctor or .cctor—which is user code, even though the constructor method itself may be compiler-synthesized when the user wrote no explicit constructor.
• Synthesized record members. Unless the user explicitly overrides one, record equality, formatting, cloning, and positional Deconstruct methods are generated boilerplate.
• Top-level statements wrapper. When a program uses top-level statements, Roslyn synthesizes Program.<Main>$(string[] args) (and an async <Main>(string[] args) bridge when top-level await is used). <Main>$ directly holds the user's top-level statements, whereas the sync-over-async <Main> stub just calls <Main>$(args).GetAwaiter().GetResult().

Practical rules for your lifter

• Parse Roslyn's naming grammar first, not just [CompilerGenerated]. The attribute alone catches both user-code bodies and synthesized boilerplate. Matching the <OwnerName>tag__... prefix (specifically b__ for lambdas/anonymous methods and g__ for local functions) gives you the exact owning user method name directly from metadata, even when the method lives directly on the user type instead of inside a <>c or <>c__DisplayClass nested type.
• Handle generic arity and overload disambiguation. The M_N suffix encodes the method index (M) and member index (N) within the type, which lets you distinguish overloaded user methods sharing the same <OwnerName> without relying solely on call-graph reachability.
• Watch compiler-synthesized constructors. A default .ctor or .cctor may lack a user declaration in source yet still contain user-written field and auto-property initializers; attribute those instructions to the type's initialization rather than dropping the method as empty boilerplate.
If you want, I can:
List the full set of Roslyn GeneratedNameKind character tags (b, g, c, d, e, and others)Show how ref closure structs for local functions map back to captured locals in the enclosing method
