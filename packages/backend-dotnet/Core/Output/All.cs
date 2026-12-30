using Core.Output.Ids;
using System.Collections.Generic;

namespace Core.Output
{
    // the Type instances extracted via reflection become invalid when the MetadataLoadContext is destroyed
    // therefore Type properties must be extracted into plain-old-data classes like these, before then.

    // this enum is duplicated in the TypeScript, so edit it there too if you change it here
    // these are in sequence from least to most restrictive
    public enum Access
    {
        None,
        Public = 1,
        ProtectedInternal = 2, // protected or internal
        Protected = 3,
        Internal = 4,
        PrivateProtected = 5, // protected and internal
        Private = 6,
    }

    /// <summary>
    /// All properties which were previously in TypeId plus TypeInfo
    /// excluding (GenericTypeArguments, Kind, ElementType, Flag) which are TypeSpec only and not TypeDef
    /// </summary>
    public record TypeInfo(
        // string AssemblyName,
        LocalTypeId Id,
        string? Namespace,
        string Name,
        LocalTypeId? DeclaringType,
        string[]? Attributes,
        TypeId? BaseType,
        TypeId[]? Interfaces,
        GenericParameterId[]? GenericParameters,
        Access Access,
        // Members
        FieldMember[]? FieldMembers,
        EventMember[]? EventMembers,
        PropertyMember[]? PropertyMembers,
        LocalTypeId[]? NestedTypes,
        MethodMember[]? MethodMembers
     );

    // Members
    public record FieldMember(string Name, TypeId FieldType, Access Access, bool? IsStatic, string[]? Attributes, int MetadataToken);
    public record EventMember(string Name, TypeId EventHandlerType, Access Access, bool? IsStatic, string[]? Attributes, int MetadataToken);
    public record PropertyMember(string Name, TypeId PropertyType, Access Access, bool? IsStatic, Parameter[]? Parameters, string[]? Attributes, int MetadataToken);
    public record Parameter(string Name, TypeId Type);
    public record MethodMember(string Name, Access Access, bool? IsStatic, bool? IsConstructor, GenericParameterId[]? GenericParameters, Parameter[]? Parameters, TypeId ReturnType, string[]? Attributes, int MetadataToken);

    /// <summary>
    /// One identifier in a decompiled body: a range in AsText, and the entity it names.
    /// Start is inclusive and End is exclusive, both UTF-16 code unit indices into AsText,
    /// so AsText.Substring(Start, End - Start) is the identifier as printed.
    /// AssemblyName is null when the entity is defined in the same assembly as the method
    /// being decompiled -- its token is then valid in that enclosing assembly -- and
    /// otherwise it is the defining assembly's short name.
    /// </summary>
    public readonly record struct IdentifierRange(
        int Start,
        int End,
        string? AssemblyName,
        int MetadataToken
    );

    // a shorter version of MethodDetails
    public record MethodInfo(string AsText, IdentifierRange[]? Identifiers, MethodId[]? Called, MethodId[]? Argued, TypeId[]? Locals);

    // constructed signature specifications
    public record TypeSpecData(TypeId Resolved, TypeId[]? GenericTypeArguments, string? Suffix);
    public record MethodSpecData(SpecificationId? DeclaringType, BaseMethodId Resolved, TypeId[]? GenericMethodArguments);

    // a dictionary whose key is the assembly name and implicit in the "local ID" of TypeIds of types within each assembly
    public class AssemblyMap<T> : Dictionary<string, T>
    {
        internal AssemblyMap() { }
        internal AssemblyMap(IDictionary<string, T> rhs) : base(rhs) { }
        internal AssemblyMap(IEnumerable<KeyValuePair<string, T>> rhs) : base(rhs) { }
    }
    public class TokenMap<T> : Dictionary<int, T>
    {
        internal TokenMap() { }
        internal TokenMap(IDictionary<int, T> rhs) : base(rhs) { }
        internal TokenMap(IEnumerable<KeyValuePair<int, T>> rhs) : base(rhs) { }
    }

    public record AssemblyInfo(
        string[] ReferencedAssemblies,
        TypeInfo[] TypeInfos,
        TokenMap<TypeSpecData> TypeSpecs,
        TokenMap<MethodSpecData> MethodSpecs,
        // the method the runtime starts the assembly in -- the user's Main, or null for a library. A token of this
        // assembly, so a local id. When Main is async the CorHeader token names the compiler's blocking wrapper,
        // which the model does not contain, so this is the method the wrapper calls instead
        LocalMethodId? EntryPoint = null
     );

    public record All(
        AssemblyMap<AssemblyInfo> Assemblies,
        List<string> Exceptions,
        string Version,
        string[] Exes,
        AssemblyMap<Dictionary<LocalMethodId, MethodInfo>> AssemblyMethods,
        AssemblyMap<AssemblyInfo> MicrosoftAssemblies
        );
}
