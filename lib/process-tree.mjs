// Siblings follow their order in the array. A process moves together with its descendants.
export function arrangeTree(nodes) {
  const children = new Map();
  for (const node of nodes) {
    const parent = node.tree_parent ?? '';
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(node);
  }
  const ordered = [];
  function visit(parent, depth) {
    for (const node of children.get(parent) ?? []) {
      ordered.push({ node, depth });
      visit(node.id, depth + 1);
    }
  }
  visit('', 0);
  return ordered;
}

export function moveTree(nodes, source, target, position) {
  const ordered = arrangeTree(nodes);
  const from = ordered.findIndex(row => row.node.id === source);
  if (from < 0 || source === target || ordered.length !== nodes.length) return nodes;
  let end = from + 1;
  while (end < ordered.length && ordered[end].depth > ordered[from].depth) end++;
  const branch = ordered.slice(from, end).map(row => row.node);
  const rest = ordered.filter((_, i) => i < from || i >= end);
  const dest = rest.findIndex(row => row.node.id === target);
  if ((target && dest < 0) || (!target && position !== 'inside')) return nodes;
  const parent = position === 'inside' ? target : rest[dest].node.tree_parent;
  let index = target ? dest : rest.length;
  if (target && position !== 'before') {
    index++;
    while (index < rest.length && rest[index].depth > rest[dest].depth) index++;
  }
  const moved = { ...branch[0] };
  if (parent) moved.tree_parent = parent;
  else delete moved.tree_parent;
  const result = rest.map(row => row.node);
  result.splice(index, 0, moved, ...branch.slice(1));
  return result;
}
