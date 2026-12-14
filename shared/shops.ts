/** Shops, die sich bei Kauftipps bevorzugen lassen. Die Suchlinks öffnen die Suche des Shops mit vorbefülltem Begriff. */
export const SHOPS = [
  { id: "zalando", label: "Zalando", domain: "zalando.de", search: (q: string) => `https://www.zalando.de/catalog/?q=${encodeURIComponent(q)}` },
  { id: "aboutyou", label: "ABOUT YOU", domain: "aboutyou.de", search: (q: string) => `https://www.aboutyou.de/suche?term=${encodeURIComponent(q)}` },
] as const;
export type ShopId = (typeof SHOPS)[number]["id"];
export const SHOP_DOMAINS = SHOPS.map((s) => s.domain) as [string, ...string[]];
