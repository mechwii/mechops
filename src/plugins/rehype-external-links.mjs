// Liens du contenu markdown :
//  - externes : nouvel onglet, sans referrer ;
//  - internes absolus (/parcours/...) : préfixés par le base path du site.
function visit(node, fn) {
  fn(node);
  if (node.children) node.children.forEach((c) => visit(c, fn));
}

export default function rehypeLinks(options = {}) {
  const base = (options.base ?? '').replace(/\/$/, '');
  return (tree) => {
    visit(tree, (node) => {
      if (node.type !== 'element' || node.tagName !== 'a') return;
      const href = node.properties?.href ?? '';
      if (/^https?:\/\//.test(href)) {
        node.properties.target = '_blank';
        node.properties.rel = ['noopener', 'noreferrer'];
      } else if (base && href.startsWith('/') && !href.startsWith(base + '/')) {
        node.properties.href = base + href;
      }
    });
  };
}
