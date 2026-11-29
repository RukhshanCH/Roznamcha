// ─── Invoice items catalogue ─────────────────────────────────────────────
// The invoice DESCRIPTION dropdown used to be a hardcoded flex-printing
// list (China Flex / Star Flex / ...), which made the invoice usable by
// only one kind of shop. The catalogue is now a per-shop setting
// ("invoiceItems", synced like every other setting): each shop owner
// keeps their own groups, item names and prices, edited in
// Settings → Invoice Items. The flex list below is only the DEFAULT for
// a shop that has not customised anything yet, so existing flex shops
// see no change.

export interface InvoiceItemOption {
  label: string;
  price: number;
}

export interface InvoiceItemGroup {
  group: string;
  options: InvoiceItemOption[];
}

// "area": amount = price × quantity × width × height (flex / printing).
// "piece": amount = price × quantity (any ordinary shop).
export type InvoicePricingMode = "area" | "piece";

export const DEFAULT_INVOICE_GROUPS: InvoiceItemGroup[] = [
  {
    group: "China Flex",
    options: [
      { label: "240 gram", price: 30 },
      { label: "220 gram", price: 25 },
      { label: "200 gram", price: 22 },
    ],
  },
  {
    group: "Star Flex",
    options: [
      { label: "400 gram", price: 70 },
      { label: "350 gram", price: 50 },
      { label: "300 gram", price: 40 },
    ],
  },
  {
    group: "Others",
    options: [
      { label: "One Way Vision", price: 150 },
      { label: "Vinyl", price: 150 },
      { label: "Back Light", price: 150 },
      { label: "Reflector", price: 150 },
    ],
  },
];

// ─── Extra charge fields ─────────────────────────────────────────────────
// The invoice summary used to have one hardcoded extra-charge row,
// "Designing" — a flex/printing concept. It is now a per-shop list of
// field labels ("invoiceExtraCharges"): rename it, remove it, or add
// more (Delivery, Installation, ...). Each label becomes one editable
// amount row between SubTotal and Total on the invoice. An empty list
// hides the rows entirely. Amounts themselves are typed per invoice and
// are not stored here.
export const DEFAULT_EXTRA_CHARGES: string[] = ["Designing"];

export function sanitizeExtraCharges(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_EXTRA_CHARGES];
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const label = item.trim();
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    labels.push(label);
    if (labels.length >= 10) break;
  }
  return labels;
}

export interface CatalogOption extends InvoiceItemOption {
  value: string;
}

export interface CatalogGroup {
  group: string;
  options: CatalogOption[];
}

export interface InvoiceCatalog {
  groups: CatalogGroup[];
  priceMap: Record<string, number>;
  defaultValue: string;
  defaultPrice: number;
}

function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "item"
  );
}

// Validate whatever was stored (older or hand-edited data included) and
// fall back to the defaults when nothing usable remains, so the invoice
// dropdown is never empty.
export function sanitizeInvoiceGroups(raw: unknown): InvoiceItemGroup[] {
  if (!Array.isArray(raw)) return DEFAULT_INVOICE_GROUPS;
  const groups: InvoiceItemGroup[] = [];
  for (const g of raw) {
    if (!g || typeof g !== "object") continue;
    const name = typeof (g as InvoiceItemGroup).group === "string" ? (g as InvoiceItemGroup).group.trim() : "";
    const rawOptions = Array.isArray((g as InvoiceItemGroup).options) ? (g as InvoiceItemGroup).options : [];
    const options: InvoiceItemOption[] = [];
    for (const o of rawOptions) {
      if (!o || typeof o !== "object") continue;
      const label = typeof (o as InvoiceItemOption).label === "string" ? (o as InvoiceItemOption).label.trim() : "";
      if (!label) continue;
      const price = Number((o as InvoiceItemOption).price);
      options.push({ label, price: Number.isFinite(price) && price > 0 ? price : 0 });
    }
    if (name && options.length > 0) groups.push({ group: name, options });
  }
  return groups.length > 0 ? groups : DEFAULT_INVOICE_GROUPS;
}

export function buildInvoiceCatalog(raw: unknown): InvoiceCatalog {
  const clean = sanitizeInvoiceGroups(raw);
  const used = new Set<string>();
  const priceMap: Record<string, number> = {};
  const groups: CatalogGroup[] = clean.map((g) => ({
    group: g.group,
    options: g.options.map((o) => {
      let value = `${slug(g.group)}-${slug(o.label)}`;
      let n = 2;
      while (used.has(value)) value = `${slug(g.group)}-${slug(o.label)}-${n++}`;
      used.add(value);
      priceMap[value] = o.price;
      return { value, label: o.label, price: o.price };
    }),
  }));
  // Default row for a new invoice: the shop's first item — except for the
  // untouched built-in flex catalogue, where the historical default row
  // is "220 gram", so existing flex shops see no change at all.
  let first = groups[0].options[0];
  if (JSON.stringify(clean) === JSON.stringify(DEFAULT_INVOICE_GROUPS)) {
    for (const g of groups) {
      const hit = g.options.find((o) => o.label === "220 gram");
      if (hit) {
        first = hit;
        break;
      }
    }
  }
  return {
    groups,
    priceMap,
    defaultValue: first.value,
    defaultPrice: first.price,
  };
}
