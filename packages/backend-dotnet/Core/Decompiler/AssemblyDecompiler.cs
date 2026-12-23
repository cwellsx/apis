using ICSharpCode.Decompiler;
using ICSharpCode.Decompiler.CSharp;
using ICSharpCode.Decompiler.CSharp.OutputVisitor;
using ICSharpCode.Decompiler.CSharp.Syntax;
using System;
using System.Reflection.Metadata;
using System.Reflection.Metadata.Ecma335;

namespace Core.Decompiler
{
    internal class AssemblyDecompiler
    {
        readonly string _assemblyName;
        CSharpDecompiler _decompiler;
        DecompilerSettings _settings;

        internal AssemblyDecompiler(string assemblyName, AssemblyResolver assemblyResolver)
        {
            _assemblyName = assemblyName;
            var peFile = assemblyResolver.Resolve(new Loader.AssemblyReference(assemblyName, null));

            if (peFile == null)
            {
                throw new Exception($"Failed to resolve assembly {assemblyName} for decompilation");
            }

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
            var output = new IdentifierTextOutput(_assemblyName);
            var tokenWriter = new TextTokenWriter(output, _settings);
            tree.AcceptVisitor(new CSharpOutputVisitor(tokenWriter, _settings.CSharpFormattingOptions));

            return new DecompiledMethod(output.AsText, output.Identifiers);
        }
    }
}
