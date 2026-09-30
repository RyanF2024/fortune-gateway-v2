// One place to build per-route <head> metadata (title, description, social tags).
export function pageMeta(o: { title: string; description: string; ogTitle?: string; ogDescription?: string; noindex?: boolean }) {
  return [
    { title: o.title },
    { name: "description", content: o.description },
    { property: "og:title", content: o.ogTitle ?? o.title },
    { property: "og:description", content: o.ogDescription ?? o.description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    ...(o.noindex ? [{ name: "robots", content: "noindex" }] : []),
  ];
}
