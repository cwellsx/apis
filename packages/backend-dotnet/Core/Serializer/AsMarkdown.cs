using Core.FullNames;
using Core.Id;
using Core.Output;
using Core.Output.Ids;
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;

namespace Core.Serializer
{
    /*
     * A snapshot of the decompiled bodies, as markdown.
     *
     * Methods.yaml is for looking at one method; this file is for diffing a whole run, so the order has to be stable:
     * assemblies by name, methods within an assembly by the name in their heading. A change to a decompiled body then
     * shows up as a small hunk, rather than as a reshuffle of everything after it.
     */
    internal static class AsMarkdown
    {
        internal static string ToMarkdown(
            this AssemblyMap<Dictionary<LocalMethodId, MethodInfo>> assemblyMethods,
            INames names)
        {
            var builder = new StringBuilder();

            // The opening rule is also the closing rule of a method, so a section is always separated once.
            builder.Append("---\n\n");

            foreach (var (assemblyName, methodInfos) in assemblyMethods.OrderBy(pair => pair.Key, StringComparer.Ordinal))
            {
                builder.Append("## ").Append(assemblyName).Append("\n\n");

                var entries = methodInfos
                    .Select(pair => new Entry(NameOf(pair.Key, assemblyName, names), pair.Value))
                    .OrderBy(entry => Heading(entry.Name), StringComparer.Ordinal)
                    .ThenBy(entry => entry.Name, StringComparer.Ordinal);

                foreach (var entry in entries)
                {
                    AppendMethod(builder, entry.Name, entry.Info, assemblyName, names);
                }
            }

            return builder.ToString();
        }

        private sealed record Entry(string Name, MethodInfo Info);

        private static void AppendMethod(StringBuilder builder, string name, MethodInfo info, string assemblyName, INames names)
        {
            builder.Append("### ").Append(Heading(name)).Append("\n\n");

            var fence = Fence(info.AsText);
            builder.Append(fence).Append('\n');
            builder.Append(Code(info.AsText)).Append('\n');
            builder.Append(fence).Append("\n\n");

            AppendList(builder, "Called", info.Called, assemblyName, names);
            AppendList(builder, "Argued", info.Argued, assemblyName, names);
            AppendList(builder, "Locals", info.Locals, assemblyName, names);

            builder.Append("---\n\n");
        }

        private static void AppendList(StringBuilder builder, string label, IEnumerable<IId>? ids, string assemblyName, INames names)
        {
            if (ids == null)
            {
                return;
            }

            var items = ids.ToArray();
            if (items.Length == 0)
            {
                return;
            }

            builder.Append(label).Append(":\n\n");

            foreach (var id in items)
            {
                // The backticks keep a generic name's angle brackets visible in a renderer, and the id is what
                // correlates this line with the model.
                builder.Append("- `").Append(Text(Flatten.FromIId(id))).Append("` # `")
                    .Append(NameOf(id, assemblyName, names)).Append("`\n");
            }

            builder.Append('\n');
        }

        // The name a reader sees, reconstructed the same way the YAML comment is, which is also the way that copes
        // with the ids whose Cecil full name is a placeholder.
        private static string NameOf(IId id, string assemblyName, INames names)
        {
            var flattened = Flatten.FromIId(id);

            return id.LeafObject switch
            {
                IMethodId => names.GetMethodName(flattened, assemblyName).Item1,
                ITypeId => names.GetTypeName(flattened, assemblyName),
                _ => id.FullName,
            };
        }

        // "System.Void Core.Assertions::Assert(System.Boolean,System.String)" becomes "Core.Assertions::Assert"
        private static string Heading(string name)
        {
            var parameters = name.LastIndexOf('(');
            var withoutParameters = parameters < 0 ? name : name[..parameters];

            var returnType = withoutParameters.LastIndexOf(' ');
            return returnType < 0 ? withoutParameters : withoutParameters[(returnType + 1)..];
        }

        // Bodies arrive with the newlines the renderer produced; the snapshot uses one newline everywhere.
        private static string Code(string asText) => asText.Replace("\r\n", "\n").TrimEnd('\n');

        // Longer than the longest run of backticks in the body, so a string literal containing three of them cannot
        // close the fence early.
        private static string Fence(string asText)
        {
            var longest = 0;
            var run = 0;

            foreach (var ch in asText)
            {
                run = ch == '`' ? run + 1 : 0;
                longest = Math.Max(longest, run);
            }

            return new string('`', Math.Max(3, longest + 1));
        }

        // A flattened short name is a scalar, or -- for a specification -- an array of them, which the YAML writes as
        // a nested sequence and this writes on one line.
        private static string Text(object value) => value switch
        {
            Array array => "[" + string.Join(" ", array.Cast<object>().Select(Text)) + "]",
            IFormattable formattable => formattable.ToString(null, CultureInfo.InvariantCulture),
            _ => value.ToString() ?? "",
        };
    }
}
