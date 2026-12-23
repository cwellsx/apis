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
