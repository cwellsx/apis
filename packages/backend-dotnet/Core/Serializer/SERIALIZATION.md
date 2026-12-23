# Serialization

## Output formats

There are three output formats: JSON, YAML and markdown.

### JSON

- machine-readable
- sent to the host process via stdout
- normalized to be optimum for storing in a database

### YAML

- human-readable
- full name of each element is embedded as a comment
- intended foe the developer inspecting the output

### Markdown

- one file, `Methods.md`, written by `WriteJsonToFiles` beside the YAML
- a snapshot of the decompiled bodies, for diffing one run against the next
- sorted, so that a change shows up as a local hunk: assemblies by name, methods by the name in their heading
- emitted by `AsMarkdown.ToMarkdown`, which reads the same ids the YAML does

## Implementation

### TypeId

- Included in the Output namespace and the output data
- Defined as a struct so it has no subclasses
- Contains two elements -- Id and FullName.

### Id

- An integer or string
- In the output JSON whereever an Id is used

### FullName

- Created by Mono.Cecil types
- Copied into the TypeId
- Not output in the JSON
- Reconstructed from the Id

### NameFromId

- Host reconstructs FullName from the Id
- Algorithm is also implemented in C#
- C# tests the reconstructed FullName matches the original

### CoreJsonConverter

- Serializes only the Id value from any TypeId

### IdentifierRange

- Serializes each range as `{ "start": ..., "end": ..., "id": ... }`
- `id` is a bare metadata token when `AssemblyName` is null, otherwise `assembly|token`
