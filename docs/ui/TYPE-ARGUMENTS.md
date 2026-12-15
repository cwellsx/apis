# Type arguments

**Type arguments** is a view setting that decides whether a call to a generic method is also drawn as a use of the types
the method was instantiated with.

- **Where**: the view's settings
- **Default**: on

Calls are drawn between boxes, and a box stands for a namespace, a type or an assembly: each end of a call is filed under
the nearest box above it.
A generic method has one more thing worth filing, which is the types it was instantiated with.
With this setting on, a call to a generic method is also drawn to those types.

## Calling a generic method

```csharp
// your code
List<Order> orders = Json.Deserialize<List<Order>>(text);

// the method it calls
public static T Deserialize<T>(string text);
```

`Deserialize` belongs to `Json`, which the graph draws anyway, because that is the method the call calls.
The setting adds an edge to `Order` as well: `Order` is the type this call hands to the serializer, and the only part of
the call that says what is being deserialized.

## Calling a method of a generic type

```csharp
// your code
bucket.Add(order); // bucket is a Bucket<Order>

// the method it calls
public class Bucket<T>
{
    public void Add(T item) { ... }
}
```

Here the type argument belongs to the type being called rather than to the method: the call is to `Add`, instantiated on
`Bucket<Order>`.
The setting adds an edge to `Order` for the same reason: `Add` is one method, shared by every caller in the project, so
without the argument the graph cannot tell one bucket from another.

## Nesting

Arguments are followed however deeply they nest, so `Deserialize<Dictionary<string, List<Order>>>` also gives `Order`.

## What it does not add

- **Parameter types and return types.** A call to `Send(Order order)` adds an edge to `Send`, and not to `Order`.
  `Send` is in the graph, so you can already see that your code calls it, and its signature tells you what goes in.
  A type argument is different: the method being called is generic and shared, so the argument is the only thing in the
  graph that says which construction this call is about.
- **The constructed type itself.** `Deserialize<List<Order>>` adds `Order`, not `List`.
  Every `List` in the project would end up joined to a single box, which says nothing about this call.
- **Anything you cannot see.** An argument is filed like any other end of an edge: it goes to the nearest box above it
  that is drawn, and if nothing above it is drawn -- because its assembly is hidden -- then no edge appears.
  Turning this setting on never reveals a box that was hidden.

## Why you might want it

- **Payload types stop looking unused.** A namespace that exists to hold data -- ids, entry types, a serializer's model
  -- is rarely called; it is handed to code that does the work.
  Without this setting such a namespace can have no incoming edge at all, and the graph says nothing uses it, which is
  not true.
- **You can read a data model off the code that uses it.** "Which types does this namespace hand to the serializer?" is a
  fair question about an unfamiliar codebase, and these are the edges that answer it.
- **It matches what you probably mean by "touches".** The tool says what your code touches, and a type that flows through
  a call is touched, even when the call goes into a library.

## Why you might turn it off

- **These edges are drawn exactly like call edges.** `Select<Order>` does not call `Order`, and an edge that exists
  because of a type argument looks the same as one that exists because of a call.
  If you are tracing control flow rather than data, that is a claim you did not ask for.
- **They can crowd the busiest part of the graph.** Generic helpers and query operators are everywhere, so a widely used
  payload type becomes a hub joined to much of the graph, and the call structure behind it is harder to see.
- **A saved picture stops explaining itself.** A screenshot, an exported image or a page in your own notes no longer says
  what was drawn unless the setting is stated with it.
- **A missing call can hide behind one of these edges.** If a call you expected is absent while an argument edge to the
  same box is there, the picture looks plausible and the gap does not show.

Turn it off when you want the strict answer to "what calls what", where every edge is a call.
