using Core.Output;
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
        readonly string _localAssemblyName;
        readonly StringBuilder _buffer = new();
        readonly List<IdentifierRange> _identifiers = new();
        int _indentation;
        bool _atLineStart = true;

        internal IdentifierTextOutput(string localAssemblyName)
        {
            _localAssemblyName = localAssemblyName;
        }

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

        public void WriteReference(MetadataFile module, Handle handle, string text, string protocol = "decompile", bool isDefinition = false)
        {
            Write(text);
        }

        public void WriteLocalReference(string text, object reference, bool isDefinition = false, bool isHoverOnly = false)
        {
            Write(text);
        }

        public void MarkFoldStart(string collapsedText = "...", bool defaultCollapsed = false, bool isDefinition = false)
        {
        }

        public void MarkFoldEnd()
        {
        }

        public void MarkDefinitionStart()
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
                    entity.ParentModule.AssemblyName == _localAssemblyName ? null : entity.ParentModule.AssemblyName,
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
