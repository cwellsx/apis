using Core.Output;

namespace Core.Decompiler
{
    /// <summary>
    /// A decompiled body, and where its identifiers are.
    /// </summary>
    internal record DecompiledMethod(string AsText, IdentifierRange[] Identifiers);
}
