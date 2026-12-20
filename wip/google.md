> Using ICSharpCode.Decompiler.CSharp the DecompileAsString method returns a string -- i.e. reconstituted source code for a given metadata token or entity handle. My question is -- how can I make this decompiled string more detailed? More specifically, it's a sequence of identitiers -- method names, type name, etc. How can I get annotations for these identifiers -- specifically the assembly-and-metadata-token of each? Is it possible to do so using some lower-level API of ICSharpCode.Decompiler? NB that I want the human-readable source code and the tokens -- e.g. to pretty-print and hyperlink the source code.

Yes—instead of calling DecompileAsString(...) (which flattens the AST into plain text), call decompiler.Decompile(EntityHandle) to get a SyntaxTree and render it yourself with CSharpOutputVisitor backed by a custom TokenWriter (or ITextOutput). That is the exact pipeline ILSpy itself uses to hyperlink identifiers to their target assembly and metadata token. [1] (https://github.com/icsharpcode/ilspy), [2] (https://github.com/icsharpcode/ILSpy/blob/master/doc/DecompilerArchitecture.html)

Why SyntaxTree + TokenWriter works

During decompilation, ICSharpCode.Decompiler preserves semantic resolution annotations (from ICSharpCode.Decompiler.Semantics and ICSharpCode.Decompiler.TypeSystem) directly on the AST nodes in the returned SyntaxTree. When CSharpOutputVisitor walks that tree to emit C# text, it routes every identifier, keyword, and punctuation token through a TokenWriter. [1] (https://github.com/icsharpcode/ILSpy/blob/master/ICSharpCode.Decompiler/CSharp/CSharpDecompiler.cs)
By subclassing DecoratingTokenWriter (wrapping TextWriterTokenWriter), you receive the exact output stream in source order and can inspect the current AST node right as each identifier is written.

Extracting assembly and metadata token per identifier

1. Decompile to a SyntaxTree with decompiler.Decompile(entityHandle) (or DecompileType(fullTypeName) / DecompileWholeModuleAsSingleFile()) instead of DecompileAsString. [1] (https://github.com/icsharpcode/ILSpy/blob/master/doc/DecompilerArchitecture.html)
2. Subclass DecoratingTokenWriter and override StartNode(AstNode node) and EndNode(AstNode node) to maintain a stack of active AST nodes, plus WriteIdentifier(Identifier identifier).
3. For the node on top of the stack (or its parent when node is the Identifier child itself), inspect its semantic annotations:
   • ResolveResult (node.GetResolveResult() / node.Annotation<ResolveResult>()) covers references such as calls, member accesses, and type references (MemberResolveResult, TypeResolveResult, InvocationResolveResult, MethodGroupResolveResult).
   • ISymbol / IEntity (node.GetSymbol() / node.Annotation<IEntity>()) covers declarations (type, method, property, field, event, and parameter definitions) as well as resolved targets.
4. From an IEntity (such as IMember or ITypeDefinition), read both pieces of metadata you need:
   • Metadata token: entity.MetadataToken (an EntityHandle, convertible with MetadataTokens.GetToken(entity.MetadataToken) to the raw 0x06000001-style integer token).
   • Defining assembly / module: entity.ParentModule?.AssemblyName (or entity.ParentModule?.PEFile?.FileName when you need the exact loaded binary path).
5. Emit the text into your underlying writer while recording (startOffset, length, assemblyName, token) spans (or wrapping the identifier directly in HTML/ANSI markup as it is written).
   csharp
   using System.IO;
   using System.Reflection.Metadata.Ecma335;
   using ICSharpCode.Decompiler;
   using ICSharpCode.Decompiler.CSharp;
   using ICSharpCode.Decompiler.CSharp.OutputVisitor;
   using ICSharpCode.Decompiler.CSharp.Syntax;
   using ICSharpCode.Decompiler.Semantics;
   using ICSharpCode.Decompiler.TypeSystem;

public sealed record TokenSpan(int Start, int Length, string Assembly, int MetadataToken);

sealed class HyperlinkTokenWriter : DecoratingTokenWriter
{
private readonly StringWriter buffer;
private readonly Stack<AstNode> nodes = new();
public List<TokenSpan> Spans { get; } = new();

    public HyperlinkTokenWriter(StringWriter buffer)
        : base(new TextWriterTokenWriter(buffer))
    {
        this.buffer = buffer;
    }

    public override void StartNode(AstNode node)
    {
        nodes.Push(node);
        base.StartNode(node);
    }

    public override void EndNode(AstNode node)
    {
        base.EndNode(node);
        nodes.Pop();
    }

    public override void WriteIdentifier(Identifier identifier)
    {
        int start = buffer.GetStringBuilder().Length;
        base.WriteIdentifier(identifier);
        int length = buffer.GetStringBuilder().Length - start;

        IEntity? entity = ResolveTargetEntity(identifier);
        if (entity is not null && !entity.MetadataToken.IsNil)
        {
            string asm = entity.ParentModule?.AssemblyName ?? "";
            int token = MetadataTokens.GetToken(entity.MetadataToken);
            Spans.Add(new TokenSpan(start, length, asm, token));
        }
    }

    private IEntity? ResolveTargetEntity(AstNode id)
    {
        for (AstNode? cur = id; cur is not null; cur = cur.Parent)
        {
            if (cur.Annotation<IEntity>() is { } direct)
                return direct;

            switch (cur.Annotation<ResolveResult>())
            {
                case MemberResolveResult mrr:
                    return mrr.Member;
                case TypeResolveResult trr:
                    return trr.Type.GetDefinition();
            }

            // Stop climbing once past the expression/declaration owning this identifier
            if (cur is Statement or EntityDeclaration)
                break;
        }
        return null;
    }

}
Use code with caution.
Run it against a CSharpDecompiler instance:
csharp
var settings = new DecompilerSettings();
var decompiler = new CSharpDecompiler(assemblyPath, settings);

SyntaxTree tree = decompiler.Decompile(entityHandle);

using var buffer = new StringWriter();
var writer = new HyperlinkTokenWriter(buffer);
tree.AcceptVisitor(new CSharpOutputVisitor(writer, settings.CSharpFormattingOptions));

string sourceCode = buffer.ToString();
List<TokenSpan> links = writer.Spans;
Use code with caution.

Edge cases to handle

• Constructed generics and array types. TypeResolveResult.Type may be a ParameterizedType or ArrayType rather than an ITypeDefinition. GetDefinition() unwraps a constructed generic like List<string> to List<T> (which has a real TypeDef token), whereas array/pointer/type-parameter types return null.
• Overloaded method groups. If an identifier belongs to a MethodGroupResolveResult (for example, a delegate conversion rather than a direct InvocationExpression), inspect the parent InvocationResolveResult.Member first so you pick the selected overload instead of the whole method group.
• Compiler-synthesized or local symbols. Local variables (LocalResolveResult) and parameters (IParameter) do not carry standalone TypeDef/MethodDef/FieldDef handles (or have IsNil handles). Guarding with !entity.MetadataToken.IsNil prevents invalid token lookups.
• Cross-assembly references. Because CSharpDecompiler loads referenced assemblies through its IDecompilerTypeSystem (using UniversalAssemblyResolver by default), entity.ParentModule.AssemblyName and entity.MetadataToken automatically point to the defining assembly's token table rather than a TypeRef/MemberRef row in the caller assembly. If you need references resolved against custom search directories, construct UniversalAssemblyResolver, call AddSearchDirectory(...), and pass it into CSharpDecompiler. [1] (https://github.com/icsharpcode/ILSpy/issues/1834), [2] (https://stackoverflow.com/questions/56893130/how-to-use-icsharpcode-decompiler-to-decompile-a-whole-assembly-to-a-text-file), [3] (https://www.nuget.org/packages/icsharpcode.decompiler/)
If you want, I can:
Extend ResolveTargetEntity for generic type arguments, constructors (new T()), and property accessorsShow how to render the TokenSpan list directly into syntax-highlighted HTML anchors
