import { defaultDotnetOptions, DotnetOptions } from "./dotnetOptions";
import type { ConfigurationProperty, ConfigurationSchema } from "./schema";

// The dotnet view's own options, described the way the app options are. The section is the view's name, because
// the panel shows the options of whichever view is selected, and the section is what tells them apart.
export const dotnetOptionsSection = "dotnet";

// A property for every field of DotnetOptions, and only for those: a field which is added, renamed or removed
// makes this a compile error, rather than a control which quietly does nothing. The defaults come from
// defaultDotnetOptions for the same reason.
const dotnetOptionProperties: { [K in keyof DotnetOptions]: ConfigurationProperty } = {
  clusterNamespaces: {
    type: "boolean",
    default: defaultDotnetOptions.clusterNamespaces,
    markdownDescription:
      "When enabled, the `Foo.Bar.Baz` namespace is a node within `Foo.Bar`. When disabled, all are revealed when the assembly is opened.",
  },
  clusterTypes: {
    type: "boolean",
    default: defaultDotnetOptions.clusterTypes,
    markdownDescription:
      "When enabled, a type nested in another is a node within it: `Foo.Bar` is a node within `Foo`. When disabled, both are nodes of their namespace.",
  },
  typeArguments: {
    type: "boolean",
    default: defaultDotnetOptions.typeArguments,
    markdownDescription:
      "When enabled, a call to a generic method is also drawn to the types it was instantiated with: `Deserialize<List<Order>>` to `Order`, and a call to `Add` on a `Bucket<Order>` to `Order` as well. When disabled, every edge is a call.",
  },
};

// Which group each option belongs to: exhaustive over the fields of DotnetOptions, like the properties above
const dotnetOptionGroups: { [K in keyof DotnetOptions]: string } = {
  clusterNamespaces: "Progressive Reveal",
  clusterTypes: "Progressive Reveal",
  typeArguments: "Edges",
};

// The groups, in the order in which their first option appears above
export const dotnetOptionsSchemas: ConfigurationSchema[] = [...new Set(Object.values(dotnetOptionGroups))].map(
  (title) => ({
    title,
    properties: Object.fromEntries(
      Object.entries(dotnetOptionProperties)
        .filter(([key]) => dotnetOptionGroups[key as keyof DotnetOptions] === title)
        .map(([key, property]) => [`${dotnetOptionsSection}.${key}`, property])
    ),
  })
);
