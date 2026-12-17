// A flat list with parent ids → a tree, for TreeList. Pure functions, so they are tested alone
// (tree.spec.ts) and any app list with a parent (accounts now, product categories in step 12) can
// use them.
export interface TreeNode<T> {
  id: string;
  item: T;
  children: TreeNode<T>[];
}

interface TreeKeys<T> {
  id: (item: T) => string;
  parentId: (item: T) => string | null;
  // The order of siblings
  compare: (a: T, b: T) => number;
}

export function buildTree<T>(items: readonly T[], keys: TreeKeys<T>): TreeNode<T>[] {
  // Map<…, TreeNode<T>>: the type makes `children: []` a list of nodes — no cast needed
  const nodes = new Map<string, TreeNode<T>>(
    items.map((item) => [keys.id(item), { id: keys.id(item), item, children: [] }]),
  );
  const roots: TreeNode<T>[] = [];
  for (const node of nodes.values()) {
    const parentId = keys.parentId(node.item);
    const parent = parentId === null ? undefined : nodes.get(parentId);
    // A parent that is not in the list (filtered out) makes the node a root: nothing the caller
    // passed in ever disappears silently
    (parent ? parent.children : roots).push(node);
  }
  const sort = (list: TreeNode<T>[]): TreeNode<T>[] => {
    list.sort((a, b) => keys.compare(a.item, b.item));
    for (const node of list) sort(node.children);
    return list;
  };
  return sort(roots);
}

// Keeps a node when it matches or when something under it does — a search result stays inside
// its groups, so you still see where it sits. A kept group keeps only its kept children.
export function filterTree<T>(
  nodes: readonly TreeNode<T>[],
  keep: (item: T) => boolean,
): TreeNode<T>[] {
  return nodes.flatMap((node) => {
    const children = filterTree(node.children, keep);
    return keep(node.item) || children.length > 0 ? [{ ...node, children }] : [];
  });
}

// Every node, parents before their children — the order the tree shows them in
export function flattenTree<T>(
  nodes: readonly TreeNode<T>[],
  depth = 0,
): { node: TreeNode<T>; depth: number }[] {
  return nodes.flatMap((node) => [{ node, depth }, ...flattenTree(node.children, depth + 1)]);
}

// SearchSelect's option (components/search-select.tsx). It lives here, with treeSelectOptions(), so a
// page that only builds the options (lib/storefront.ts) never pulls the Combobox and its popover
// into its chunk
export interface SearchSelectOption {
  value: string;
  label: string;
  // How deep in a tree the option sits; the list indents it while nothing is typed
  depth?: number | undefined;
  // The names above it ("Skin care › Face care"). A search finds them too, and a match shows them
  // under its name, so two "Others" under different parents can be told apart
  path?: string | undefined;
}

export const PATH_SEPARATOR = ' › ';

// The names of a tree as SearchSelect options, in the tree's order: each with its depth and the
// path of names above it. `name` reads an item's name, so any tree (product categories, the shop's
// categories, later accounts) can use it.
export function treeSelectOptions<T>(
  nodes: readonly TreeNode<T>[],
  name: (item: T) => string,
): SearchSelectOption[] {
  const walk = (list: readonly TreeNode<T>[], above: readonly string[]): SearchSelectOption[] =>
    list.flatMap((node) => {
      const label = name(node.item);
      return [
        {
          value: node.id,
          label,
          depth: above.length,
          ...(above.length > 0 && { path: above.join(PATH_SEPARATOR) }),
        },
        ...walk(node.children, [...above, label]),
      ];
    });
  return walk(nodes, []);
}
