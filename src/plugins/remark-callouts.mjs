// Transforme les encadrés façon GitHub (> [!NOTE]) en <aside class="callout">.
const LABELS = {
  NOTE: 'Note',
  TIP: 'Astuce',
  IMPORTANT: 'Important',
  WARNING: 'Attention',
  CAUTION: 'Danger',
};

function visit(node, fn) {
  fn(node);
  if (node.children) node.children.forEach((c) => visit(c, fn));
}

export default function remarkCallouts() {
  return (tree) => {
    visit(tree, (node) => {
      if (node.type !== 'blockquote') return;
      const first = node.children?.[0];
      const text = first?.type === 'paragraph' ? first.children?.[0] : null;
      if (!text || text.type !== 'text') return;
      const m = text.value.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*\n?/);
      if (!m) return;
      const kind = m[1];
      text.value = text.value.slice(m[0].length);
      if (!text.value && first.children.length === 1) node.children.shift();
      else if (!text.value) first.children.shift();
      node.data = {
        hName: 'aside',
        hProperties: { className: ['callout', `callout-${kind.toLowerCase()}`] },
      };
      node.children.unshift({
        type: 'paragraph',
        data: { hProperties: { className: ['callout-title'] } },
        children: [{ type: 'text', value: LABELS[kind] }],
      });
    });
  };
}
