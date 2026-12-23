import React, { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { buildInvoiceCatalog, DEFAULT_EXTRA_CHARGES, DEFAULT_INVOICE_GROUPS, sanitizeExtraCharges, type InvoiceItemGroup, type InvoicePricingMode } from "@/lib/invoiceItems";
import { parseAmountInput } from "@/lib/forgivingInput";
import { frequentItemValues, loadItemUsage, recordItemUsage, type ItemUsage } from "@/lib/frequencyPrefs";
import { generateInvoiceNumber, initDB, saveInvoiceCounter } from '@/db/roznamcha';
import { useSetting } from "@/hooks/useSetting";
import { Building2, Trash2 } from "lucide-react";
import { useAtom } from "jotai";
import { alertAtom, alertTypeAtom, alertMessageAtom } from "@/store/atoms";

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

interface InvoiceItem {
  id: number;
  description: string;
  quantity: number;
  unitPrice: number;
  measure1: number;
  measure2: number;
}

interface NextInvoice {
  invoiceNo: string;
  date: string;
  sequence: number;
}

// ═══════════════════════════════════════════════════════════════
// DATA & CONFIG
// ═══════════════════════════════════════════════════════════════

/* The item catalogue (groups, names, prices) is a per-shop setting —
   see src/lib/invoiceItems.ts and Settings → Invoice Items. */

// ═══════════════════════════════════════════════════════════════
// COMPONENT
// ═══════════════════════════════════════════════════════════════

const Invoice: React.FC = () => {
  const pdfRef = useRef<HTMLDivElement>(null);
  const [profilePic] = useSetting<string | null>("profilePic", null);
  const [companyName] = useSetting("companyName", "Company Name");
  const [businessAddress] = useSetting("businessAddress", "");
  const [businessPhone] = useSetting("businessPhone", "");
  const [businessEmail] = useSetting("businessEmail", "");

  // ── Item catalogue + pricing mode (per-shop settings) ──────
  const [storedItems, , invoiceItemsLoading] = useSetting<InvoiceItemGroup[]>("invoiceItems", DEFAULT_INVOICE_GROUPS);
  const [pricingMode] = useSetting<InvoicePricingMode>("invoicePricingMode", "area");
  const [storedCharges] = useSetting<string[]>("invoiceExtraCharges", DEFAULT_EXTRA_CHARGES);
  const extraCharges = useMemo(() => sanitizeExtraCharges(storedCharges), [storedCharges]);
  const catalog = useMemo(() => buildInvoiceCatalog(storedItems), [storedItems]);
  const PRICE_MAP = catalog.priceMap;
  const DEFAULT_FLEX = catalog.defaultValue;
  const itemsTouchedRef = useRef(false);

  // Frequency of Use + Hick's Law: items this device picks again and
  // again are counted, and the dropdown leads with a short
  // "Frequently used" group so the common pick is a 1-of-5 choice
  // instead of a full-catalogue scan. The full catalogue stays below.
  const [itemUsage, setItemUsage] = useState<ItemUsage>(() => loadItemUsage());
  const [, setAlert] = useAtom(alertAtom);
  const [, setAlertType] = useAtom(alertTypeAtom);
  const [, setAlertMessage] = useAtom(alertMessageAtom);
  const frequentOptions = useMemo(() => {
    const byValue = new Map<string, { value: string; label: string }>();
    for (const group of catalog.groups) {
      for (const opt of group.options) byValue.set(opt.value, opt);
    }
    return frequentItemValues(itemUsage, new Set(byValue.keys()))
      .map((value) => byValue.get(value)!)
      .filter(Boolean);
  }, [catalog, itemUsage]);

  // The first row starts from the built-in defaults (today's behaviour);
  // once the shop's saved catalogue has loaded, swap the untouched first
  // row to the shop's first item.
  useEffect(() => {
    if (invoiceItemsLoading || itemsTouchedRef.current) return;
    setItems([
      {
        id: 1,
        description: catalog.defaultValue,
        quantity: 1,
        unitPrice: catalog.defaultPrice,
        measure1: 0,
        measure2: 0,
      },
    ]);
  }, [invoiceItemsLoading, catalog]);

  // ── Invoice number lifecycle ───────────────────────────────
  const [nextInvoice, setNextInvoice] = useState<NextInvoice | null>(null);
  const [invoiceNo, setInvoiceNo] = useState<string>("");

  useEffect(() => {
    initDB().then(() =>
      generateInvoiceNumber().then((n) => {
        setNextInvoice(n);
        setInvoiceNo(n.invoiceNo);
      })
    );
  }, []);

  const refreshInvoiceNumber = useCallback(async () => {
    const n = await generateInvoiceNumber();
    setNextInvoice(n);
    setInvoiceNo(n.invoiceNo);
    return n;
  }, []);

  // ── Header state ───────────────────────────────────────────
  const today = new Date();
  today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
  const todayStr = today.toISOString().split("T")[0];

  const [issueDate, setIssueDate] = useState<string>(todayStr);
  const [clientName, setClientName] = useState<string>("");
  const [contactNo, setContactNo] = useState<string>("");
  const [extraAmounts, setExtraAmounts] = useState<Record<string, string>>({});
  const [paid, setPaid] = useState<string>("0");

  // ── Items state ────────────────────────────────────────────
  const [items, setItems] = useState<InvoiceItem[]>([
    {
      id: 1,
      description: DEFAULT_FLEX,
      quantity: 1,
      unitPrice: PRICE_MAP[DEFAULT_FLEX],
      measure1: 0,
      measure2: 0,
    },
  ]);
  const [nextId, setNextId] = useState<number>(2);

  // ── Derived totals ─────────────────────────────────────────
  const calculateRowAmount = useCallback((item: InvoiceItem): number => {
    if (pricingMode === "piece") {
      return item.unitPrice * item.quantity;
    }
    const area = item.measure1 * item.measure2;
    return item.unitPrice * item.quantity * area;
  }, [pricingMode]);

  const grandTotal = items.reduce(
    (sum, item) => sum + calculateRowAmount(item),
    0
  );
  const extraTotal = extraCharges.reduce((sum, label) => sum + parseAmountInput(extraAmounts[label]), 0);
  const TotalSum = Number(grandTotal) + extraTotal;
  const Remaining = Number(TotalSum) - parseAmountInput(paid);

  // ── Handlers ───────────────────────────────────────────────
  const addRow = () => {
    itemsTouchedRef.current = true;
    setItems((prev) => [
      ...prev,
      {
        id: nextId,
        description: DEFAULT_FLEX,
        quantity: 1,
        unitPrice: PRICE_MAP[DEFAULT_FLEX],
        measure1: 0,
        measure2: 0,
      },
    ]);
    setNextId((prev) => prev + 1);
  };

  const deleteRow = (id: number) => {
    itemsTouchedRef.current = true;
    setItems((prev) => {
      if (prev.length <= 1) {
        return [
          {
            id: prev[0].id,
            description: DEFAULT_FLEX,
            quantity: 0,
            unitPrice: PRICE_MAP[DEFAULT_FLEX],
            measure1: 0,
            measure2: 0,
          },
        ];
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const updateItem = (
    id: number,
    field: keyof InvoiceItem,
    rawValue: string
  ) => {
    let value: string | number = rawValue;
    if (field !== "description") {
      value = parseAmountInput(rawValue);
      if (value < 0) value = 0;
    } else {
      setItemUsage(recordItemUsage(rawValue));
    }

    itemsTouchedRef.current = true;
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: value } as InvoiceItem;
        if (field === "description") {
          updated.unitPrice = PRICE_MAP[value as string] ?? 0;
        }
        return updated;
      })
    );
  };

  const handleReset = useCallback(() => {
    itemsTouchedRef.current = true;
    setItems([
      {
        id: nextId,
        description: DEFAULT_FLEX,
        quantity: 1,
        unitPrice: PRICE_MAP[DEFAULT_FLEX],
        measure1: 0,
        measure2: 0,
      },
    ]);
    setNextId((prev) => prev + 1);
    setIssueDate(todayStr);
    setClientName("");
    setContactNo("");
    setExtraAmounts({});
    setPaid("0");
  }, [nextId, todayStr, catalog]);

  const handlePrint = useCallback(() => {
    window.print()
  }, [])

  const [downloading, setDownloading] = useState(false);

  const handleDownload = useCallback(async () => {
    if (!pdfRef.current) return;

    // Ensure we have a fresh invoice number
    const next = nextInvoice || (await refreshInvoiceNumber());
    await saveInvoiceCounter(next.date, next.sequence);
    setInvoiceNo(next.invoiceNo);

    setDownloading(true);

    try {
      // 1. Clone the invoice node
      const clone = pdfRef.current.cloneNode(true) as HTMLElement;

      // 2. Strip any stray buttons (safety)
      clone.querySelectorAll("button").forEach((b) => b.remove());

      // 3. Convert inputs & selects → plain text
      clone
        .querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")
        .forEach((el) => {
          const textDiv = document.createElement("div");

          if (el instanceof HTMLSelectElement) {
            textDiv.textContent =
              el.options[el.selectedIndex]?.text.trim() || el.value;
          } else {
            textDiv.textContent = el.value;
          }

          // Copy only typographic styles
          const computed = window.getComputedStyle(el);
          textDiv.style.fontFamily = computed.fontFamily;
          textDiv.style.fontSize = computed.fontSize;
          textDiv.style.fontWeight = computed.fontWeight;
          textDiv.style.color = "#000";
          textDiv.style.textAlign = computed.textAlign;
          textDiv.style.lineHeight = computed.lineHeight;

          // Remove input chrome
          textDiv.style.border = "none";
          textDiv.style.background = "transparent";
          textDiv.style.outline = "none";
          textDiv.style.boxShadow = "none";
          textDiv.style.padding = "2px 0";
          textDiv.style.margin = "0";
          textDiv.style.display = "block";
          textDiv.style.width = "100%";
          textDiv.style.boxSizing = "border-box";

          if (el.parentNode) {
            el.parentNode.replaceChild(textDiv, el);
          }
        });

      // 4. Mount off-screen. Item 54: pin the document colours
      // on the clone itself — mounted outside .invoice-wrapper
      // it would otherwise inherit the app's theme text colour
      // (near-white in dark mode) for its static text, while the
      // invoice is a light document in every theme.
      clone.style.color = "#333";
      clone.style.background = "#fff";
      clone.style.position = "absolute";
      clone.style.left = "-9999px";
      clone.style.top = "0";
      clone.style.width = `${pdfRef.current.offsetWidth}px`;
      clone.style.margin = "0";
      document.body.appendChild(clone);

      // 5. Wait for layout
      await document.fonts.ready;
      await new Promise<void>((r) => setTimeout(r, 150));

      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);

      // 6. Capture
      const canvas = await html2canvas(clone, {
        scale: 2,
        useCORS: true,
        backgroundColor: "#F5F0E8",
        logging: false,
        windowWidth: clone.scrollWidth,
        windowHeight: clone.scrollHeight,
      });

      // 7. Cleanup clone immediately
      if (document.body.contains(clone)) {
        document.body.removeChild(clone);
      }

      // 8. Build PDF
      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF("p", "mm", "a4");

      const pdfWidth = pdf.internal.pageSize.getWidth(); // 210
      const pdfHeight = pdf.internal.pageSize.getHeight(); // 297
      const imgHeight = (canvas.height * pdfWidth) / canvas.width;

      const totalPages = Math.ceil(imgHeight / pdfHeight);

      for (let i = 0; i < totalPages; i++) {
        if (i > 0) pdf.addPage();
        const offset = -(i * pdfHeight);
        pdf.addImage(imgData, "PNG", 0, offset, pdfWidth, imgHeight);
      }

      pdf.save(`Invoice__${next.invoiceNo}.pdf`);
    } catch (error: unknown) {
      console.error("PDF Error:", error);
      setAlertType("error");
      setAlertMessage("PDF ڈاؤن لوڈ کرنے میں خرابی۔ براہ کرم دوبارہ کوشش کریں۔");
      setAlert(true);
      setTimeout(() => setAlert(false), 3000);
    } finally {
      setDownloading(false);
      handleReset();
      refreshInvoiceNumber();
    }
  }, [nextInvoice, refreshInvoiceNumber, handleReset]);

  // ── Render ─────────────────────────────────────────────────
  return (
    <div dir="ltr" className="invoice-wrapper">
      {/* ═══════════════════════════════════════════════════════ */}
      {/* INVOICE CONTENT ONLY — html2canvas captures this ref    */}
      {/* ═══════════════════════════════════════════════════════ */}
      <div dir="ltr" className="invoice-container" ref={pdfRef}>
        {/* Company info sits next to the logo (item 70); the
            INVOICE title keeps the opposite corner. */}
        <div className="invoice-header">
          <div className="invoice-brand">
            <div className="logo">
              {profilePic ? (
                <img src={profilePic} alt={companyName} />
              ) : (
                <Building2 size={44} className="company-logo-icon" aria-label={companyName} />
              )}
            </div>
            <div className="company-contact">
              <div className="company-name">{companyName}</div>
              {businessAddress && <div>{businessAddress}</div>}
              {businessPhone && <div>{businessPhone}</div>}
              {businessEmail && <div>{businessEmail}</div>}
            </div>
          </div>
          <h1 className="invoice">INVOICE</h1>
        </div>

        {/* Header Bar */}
        <div className="header-bar-in">
          <div>
            INVOICE NO.
            <input type="text" aria-label="Invoice Number" placeholder="INV-0001" value={invoiceNo} readOnly />
          </div>
          <div>
            ISSUE DATE
            <input
              type="text"
              aria-label="Issue Date"
              placeholder="DD/MM/YYYY"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
            />
          </div>
        </div>

        {/* Addresses */}
        <div className="addresses">
          <div className="address-box">
            <h3>NAME</h3>
            <input
              type="text"
              aria-label="Client Name"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Enter client name"
            />
          </div>
          <div className="address-box">
            <h3>CONTACT NO.</h3>
            <input
              type="text"
              aria-label="Contact Number"
              value={contactNo}
              onChange={(e) => setContactNo(e.target.value)}
              placeholder="Enter contact number"
            />
          </div>
        </div>

        {/* Items Table */}
        <table className="table-responsive">
          <thead>
            <tr>
              <th>DESCRIPTION</th>
              <th className="qty-col">QUANTITY</th>
              <th className="price-col">UNIT PRICE</th>
              {pricingMode === "area" && <th className="price-col">MEASUREMENTS</th>}
              <th className="amount-col">AMOUNT</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td className="desc-col">
                  <select
                    value={item.description}
                    aria-label="Select Category"
                    onChange={(e) =>
                      updateItem(item.id, "description", e.target.value)
                    }
                  >
                    {frequentOptions.length > 0 && (
                      <optgroup label="Frequently used">
                        {frequentOptions.map((opt) => (
                          <option key={`freq-${opt.value}`} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {catalog.groups.map((group) => (
                      <optgroup key={group.group} label={group.group}>
                        {group.options.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </td>

                <td className="qty-col">
                  <div className="qty">
                    <input
                      type="number"
                      aria-label="Quantity"
                      placeholder="Qty"
                      min={0}
                      step={1}
                      value={item.quantity}
                      onChange={(e) =>
                        updateItem(item.id, "quantity", e.target.value)
                      }
                    />
                    <span>pcs</span>
                  </div>
                </td>

                <td className="price-col">
                  <input
                    type="number"
                    aria-label="Unit Price"
                    placeholder="Price"
                    value={item.unitPrice}
                    onChange={(e) =>
                      updateItem(item.id, "unitPrice", e.target.value)
                    }
                    tabIndex={-1}
                    className="unit-price-input"
                  />
                </td>

                {pricingMode === "area" && (
                <td className="measure-col">
                  <div className="measure-cell">
                    <div className="measure-row">
                      <svg
                        className="measure-icon"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <rect x="4" y="6" width="16" height="12" rx="2" />
                      </svg>
                      <input
                        type="number"
                        aria-label="Width"
                        min={0}
                        step={1}
                        placeholder="W"
                        value={item.measure2 || ""}
                        onChange={(e) =>
                          updateItem(item.id, "measure2", e.target.value)
                        }
                      />
                    </div>
                    <div className="measure-row">
                      <svg
                        className="measure-icon"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <rect x="6" y="4" width="12" height="16" rx="2" />
                      </svg>
                      <input
                        type="number"
                        aria-label="Height"
                        min={0}
                        step={1}
                        placeholder="H"
                        value={item.measure1 || ""}
                        onChange={(e) =>
                          updateItem(item.id, "measure1", e.target.value)
                        }
                      />
                    </div>
                  </div>
                </td>
                )}

                <td className="amount-col">
                  <input
                    type="number"
                    aria-label="amount" placeholder="0"
                    value={calculateRowAmount(item).toFixed(2)}
                    readOnly
                    tabIndex={-1}
                  />
                </td>

                <td className="delete-col">
                  <button
                    className="delete-btn"
                    type="button"
                    aria-label="Delete Row"
                    onClick={() => deleteRow(item.id)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <button className="add-row-btn" type="button" aria-label="Add Row" onClick={addRow}>
          + Add Item
        </button>

        {/* Summary */}
        <div className="summary">
          <div className="summary-row">
            <span>SubTotal (Rs.):</span>
            <input type="number" aria-label="Subtotal" placeholder="0" value={grandTotal} readOnly tabIndex={-1} />
          </div>
          {extraCharges.map((label) => (
            <div className="summary-row" key={label}>
              <span>{label} (Rs.):</span>
              <input
                type="number"
                aria-label={`${label} fee`}
                value={extraAmounts[label] ?? ""}
                placeholder="0"
                onChange={(e) =>
                  setExtraAmounts((prev) => ({ ...prev, [label]: e.target.value }))
                }
              />
            </div>
          ))}
        </div>

        <div className="summary">
          <div className="summary-row total">
            <span>Total (Rs.):</span>
            <input
              type="number"
              aria-label="Total" placeholder="0"
              value={TotalSum.toFixed(2)}
              readOnly
              tabIndex={-1}
            />
          </div>
          <div className="summary-row">
            <span>Paid (Rs.):</span>
            <input
              type="number"
              aria-label="Paid"
              placeholder="0"
              value={paid}
              tabIndex={-1}
              onChange={(e) => setPaid(e.target.value)}
            />
          </div>
          <div className="summary-row total">
            <span>Remaining (Rs.):</span>
            <input
              type="number"
              aria-label="Remaining" placeholder="0"
              value={Remaining.toFixed(2)}
              readOnly
              tabIndex={-1}
            />
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════ */}
      {/* ACTION BUTTONS — OUTSIDE pdfRef, never captured         */}
      {/* ═══════════════════════════════════════════════════════ */}
      <div className="actions no-print">
        <button className="btn-print" type="button" aria-label="Print" onClick={handlePrint}>
          Print / Save PDF
        </button>
        <button
          className="btn-print"
          type="button"
          aria-label="Download PDF"
          onClick={handleDownload}
          disabled={downloading}
          data-loading={downloading || undefined}
        >
          {downloading ? "Generating PDF..." : "Download PDF"}
        </button>
        <button className="btn-reset" type="reset" aria-label="Reset" onClick={handleReset}>
          Reset
        </button>
      </div>
    </div>
  );
};

export default Invoice;