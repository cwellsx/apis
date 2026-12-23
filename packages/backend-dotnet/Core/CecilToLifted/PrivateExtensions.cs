using Core.Cecil;
using Mono.Cecil;
using System.Linq;
using System.Text.RegularExpressions;

namespace Core.CecilToLifted.Private
{
    internal static class PrivateExtensions
    {
        // extensions of MethodData
        internal static bool IsCompilerOrLocalFunction(this MethodData methodData) => methodData.DeclaringType.IsCompilerGenerated()
            || methodData.MethodDefinition.IsLocalFunction()
            ;
        internal static bool IsLambdaOrLocalFunction(this MethodData methodData) => methodData.DeclaringType.IsLambdaCache()
            || methodData.MethodDefinition.IsLocalFunction()
            ;
        internal static bool IsLocalFunction(this MethodData methodData) => methodData.MethodDefinition.IsLocalFunction();
        internal static bool IsLambdaCacheStaticCtor(this MethodData methodData) => methodData.MethodDefinition.IsLambdaCacheStaticCtor();
        internal static bool IsInsignificantCompilerGenerated(this MethodData methodData) => methodData.MethodDefinition.IsInsignificantCompilerGenerated();

        // this is the only compiler-generated type that isn't wholly-owned by a single user methods
        // instead each of its methods is owned by various user methods
        private static readonly Regex LambdaCachePattern = new(@"^<>c(__\d+)?(`\d+)?$", RegexOptions.Compiled);
        internal static bool IsLambdaCache(this TypeReference typeReference) => LambdaCachePattern.IsMatch(typeReference.Name);

        private static readonly Regex GenericLambdaCachePattern = new(@"^<>c(__\d+)?`\d+$", RegexOptions.Compiled);
        internal static bool IsGenericLambdaCache(this TypeDefinition typeDefinition) => GenericLambdaCachePattern.IsMatch(typeDefinition.Name);

        private static readonly Regex GenericDisplayClassPattern = new(@"^<>c__DisplayClass\d+(_\d+)?`\d+$", RegexOptions.Compiled); // e.g. <>c__DisplayClass2_0`2
        internal static bool IsGenericDisplayClass(this TypeDefinition typeDefinition) => GenericDisplayClassPattern.IsMatch(typeDefinition.Name);

        private static readonly Regex GenericIteratorStatePattern = new(@"^<.*>d__\d+`\d+$", RegexOptions.Compiled); // e.g. <ZipLongest>d__3`2
        internal static bool IsGenericIteratorState(this TypeDefinition typeDefinition) => GenericIteratorStatePattern.IsMatch(typeDefinition.Name);

        // this is strange because it's a compiler-defined method added to a user-defined type
        private static readonly Regex LocalFunctionPattern = new(@"^<[^>]+>g__.*\d+_\d+$", RegexOptions.Compiled);
        internal static bool IsLocalFunction(this MethodDefinition methodDefinition) =>
            !methodDefinition.DeclaringType.IsCompilerGenerated() &&
            methodDefinition.CustomAttributes.IsCompilerGenerated() &&
            LocalFunctionPattern.IsMatch(methodDefinition.Name);

        // this is strange because its methods aren't called from anywhere
        private static readonly Regex FixedBufferPattern = new(@"^<[^>]+>e__FixedBuffer$", RegexOptions.Compiled);
        internal static bool IsFixedBuffer(this TypeDefinition typeDefinition) => FixedBufferPattern.IsMatch(typeDefinition.Name);

        // C# 14 extension blocks: the compiler nests generated types inside the declaring class to describe
        // an extension group -- "<G>$" + a hash for the block, and "<M>$" + a hash for one of its members.
        // Nothing constructs them: an extension member is a static method invoked with `call` and the
        // receiver as the first argument, so there is no newobj to own the type and no state-machine
        // attribute either. They describe the group rather than hold code the model should show, so they
        // are insignificant -- excluded from the output, along with the calls and locals that reference them.
        private static readonly Regex ExtensionContainerPattern = new(@"^<[GM]>\$", RegexOptions.Compiled);
        internal static bool IsExtensionContainer(this TypeDefinition typeDefinition) => ExtensionContainerPattern.IsMatch(typeDefinition.Name);

        internal static string AssemblyName(this MethodDefinition methodDefinition) => methodDefinition.Module.Assembly.Name.Name;

        internal static string ReferencedAssemblyName(this TypeReference typeReference) => GetReferencedAssembly(typeReference)?.Name ?? "?";

        private static AssemblyNameReference? GetReferencedAssembly(TypeReference typeReference)
        {
            var scope = typeReference.Scope;

            while (true)
            {
                switch (scope)
                {
                    case AssemblyNameReference anr:
                        return anr;

                    case ModuleDefinition modDef:
                        return modDef.Assembly.Name;

                    case TypeReference tr:
                        // TypeSpec wrappers (ArrayType, GenericInstanceType, etc.)
                        scope = tr.Scope;
                        continue;

                    case ModuleReference modRef: // when it's P/Invoke or similar then there's no assembly
                    default:
                        Logger.LogWarning($"Unexpected scope type: {scope.GetType().FullName}");
                        return null;
                }
            }
        }

        internal static bool IsCompilerGenerated(this Mono.Collections.Generic.Collection<CustomAttribute> customAttributes) =>
            customAttributes
            .Any(ca => ca.AttributeType.FullName == "System.Runtime.CompilerServices.CompilerGeneratedAttribute");

        internal static bool IsCompilerGenerated(this TypeDefinition typeDefinition) =>
            // most compiler-generated types have this attribute
            typeDefinition.CustomAttributes.IsCompilerGenerated() ||
            // nested types might be compiler-generated even if the attribute is on the parent type
            (typeDefinition.DeclaringType != null && IsCompilerGenerated(typeDefinition.DeclaringType)) ||
            // maybe the IteratorInsideLocalExample example needs this
            typeDefinition.Name.StartsWith("<");

        // used in CompilerMethods to filter types whose methods are resolved
        internal static bool IsSignificantCompilerGenerated(this TypeDefinition typeDefinition) =>
            typeDefinition.IsCompilerGenerated() &&
            typeDefinition.IsSignificant();

        internal static bool IsInsignificantCompilerGenerated(this TypeDefinition typeDefinition) =>
            typeDefinition.IsCompilerGenerated() &&
            !typeDefinition.IsSignificant();

        internal static bool IsInsignificantCompilerGenerated(this MethodDefinition methodDefinition) =>
            methodDefinition.DeclaringType.IsInsignificantCompilerGenerated() ||
            methodDefinition.IsLambdaCacheStaticCtor() ||
            methodDefinition.IsLambdaCacheCtor();

        private static bool IsSignificant(this TypeDefinition typeDefinition) =>
            typeDefinition.HasMethods &&
            // ignore e.g. "Microsoft.CodeAnalysis.EmbeddedAttribute
            typeDefinition.BaseType.FullName != "System.Attribute" &&
            !typeDefinition.FullName.StartsWith("<PrivateImplementationDetails>") &&
            !typeDefinition.FullName.StartsWith("<>f__AnonymousType") &&
            !typeDefinition.FullName.StartsWith("<>y__InlineArray") &&
            !typeDefinition.FullName.StartsWith("<>z__ReadOnly") &&
            typeDefinition.Name != "Resources" &&
            !typeDefinition.IsFixedBuffer() &&
            !typeDefinition.IsExtensionContainer();

        internal static bool IsLambdaCacheStaticCtor(this MethodDefinition methodDefinition) => methodDefinition.Name == ".cctor" && methodDefinition.DeclaringType.IsLambdaCache();
        internal static bool IsLambdaCacheCtor(this MethodDefinition methodDefinition) => methodDefinition.Name == ".ctor" && methodDefinition.DeclaringType.IsLambdaCache();

        internal static bool IsConstructor(this MethodReference methodReference) => methodReference.Name == ".ctor" || methodReference.Name == ".cctor";

        internal static bool IsModuleType(Mono.Cecil.TypeDefinition type) => type.Name == "<Module>" && type.Namespace == "";
    }
}
