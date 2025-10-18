import { useMemo, useRef, useState } from "react";
import axios from "axios";
import ProScanner from "./components/ProScanner";
import { API_BASE } from "./config";
axios.get(`${API_BASE}/items`);

const fmt = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });

export default function Checkout() {
  // ---- scan state ----
  const [scanError, setScanError] = useState("");
  const [lastCode, setLastCode] = useState("");
  const [manualCode, setManualCode] = useState("");

  // ---- cart state ----
  // cart line: { id, sku, barcode, name, price, qty }
  const [cart, setCart] = useState([]);
  const [taxRate, setTaxRate] = useState(0); // percent (e.g., 7 for 7%)

  // ---- de-dupe / cooldown refs ----
  const [scanEnabled, setScanEnabled] = useState(true);
  const lastHitRef = useRef({ code: "", ts: 0 });
  const addingRef = useRef(new Set());

  async function addByBarcode(barcode) {
    const code = String(barcode || "").trim();
    if (!code || addingRef.current.has(code)) return;

    addingRef.current.add(code);
    try {
      const res = await axios.get(`http://localhost:8000/scan/${encodeURIComponent(code)}`);
      const it = res.data;
      setCart((prev) => {
        const idx = prev.findIndex((p) => p.id === it.id);
        if (idx >= 0) {
          const copy = prev.slice();
          copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 };
          return copy;
        }
        return [
          ...prev,
          {
            id: it.id,
            sku: it.sku,
            barcode: it.barcode,
            name: it.name,
            price: Number(it.price || 0),
            qty: 1,
          },
        ];
      });
      setScanError("");
      setLastCode(code);
    } catch {
      setScanError("Item not found for barcode " + code);
      setLastCode(code);
    } finally {
      // allow re-scan of same code after 1.5s
      setTimeout(() => addingRef.current.delete(code), 1500);
    }
  }

  function updateQty(id, qty) {
    setCart((prev) =>
      prev
        .map((l) => (l.id === id ? { ...l, qty: Math.max(0, Number(qty) || 0) } : l))
        .filter((l) => l.qty > 0)
    );
  }

  function removeLine(id) {
    setCart((prev) => prev.filter((l) => l.id !== id));
  }

  function clearCart() {
    setCart([]);
    setLastCode("");
    setManualCode("");
  }

  const subtotal = useMemo(() => cart.reduce((s, l) => s + l.price * l.qty, 0), [cart]);
  const tax = useMemo(() => subtotal * (Number(taxRate || 0) / 100), [subtotal, taxRate]);
  const total = subtotal + tax;

  async function completeSale() {
    if (!cart.length) return;
    const ref = "SALE-" + new Date().toISOString().replace(/[:.]/g, "-");
    try {
      await Promise.all(
        cart.map((l) =>
          axios.post("http://localhost:8000/adjust", {
            item_id: l.id,
            location: "Main",
            delta_qty: -Math.abs(l.qty),
            type: "issue",
            ref,
          })
        )
      );
      alert(`Sale complete.\n${cart.length} lines\nTotal: ${fmt.format(total)}\nRef: ${ref}`);
      clearCart();
    } catch (e) {
      alert("Error completing sale: " + (e?.response?.data?.detail || e.message));
    }
  }

  // ---- ProScanner handler with cooldown to avoid double-fires ----
  function handleScan(text) {
    if (!text) return;

    // short lock to prevent rapid duplicates from ZXing
    if (!scanEnabled) return;

    const now = Date.now();
    const { code, ts } = lastHitRef.current;

    // ignore same code within 2s
    if (text === code && now - ts < 2000) return;

    // lock, handle, then release after 800ms
    setScanEnabled(false);
    lastHitRef.current = { code: text, ts: now };
    Promise.resolve(addByBarcode(text)).finally(() => {
      setTimeout(() => setScanEnabled(true), 800);
    });
  }

  return (
    <div className="grid">
      <h1 className="h1">Checkout</h1>

      {/* Scanner block */}
      <div className="card pad grid">
        <ProScanner
          onResult={handleScan}
          onError={(e) => setScanError(String(e?.message || e))}
        />

        {scanError && <div style={{ color: "#a33" }}>{scanError}</div>}

        <div className="row">
          <span className="badge">Last scan</span>
          <span className="mono">{lastCode || "—"}</span>

          <input
            className="input"
            style={{ maxWidth: 260, marginLeft: "auto" }}
            placeholder="Type barcode and press Add"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                addByBarcode(manualCode);
                setManualCode("");
              }
            }}
          />
          <button
            className="btn btn-ghost"
            onClick={() => {
              addByBarcode(manualCode);
              setManualCode("");
            }}
          >
            Add
          </button>
        </div>
      </div>

      {/* Cart table */}
      <div className="card">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Barcode</th>
                <th>Price</th>
                <th style={{ width: 120 }}>Qty</th>
                <th>Line total</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {cart.map((line) => (
                <tr key={line.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{line.name}</div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      SKU: {line.sku}
                    </div>
                  </td>
                  <td className="mono">{line.barcode}</td>
                  <td>{fmt.format(line.price)}</td>
                  <td>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      step="1"
                      value={line.qty}
                      onChange={(e) => updateQty(line.id, e.target.value)}
                    />
                  </td>
                  <td>{fmt.format(line.price * line.qty)}</td>
                  <td>
                    <button className="btn btn-ghost" onClick={() => removeLine(line.id)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
              {!cart.length && (
                <tr>
                  <td colSpan={6} className="muted" style={{ padding: 24 }}>
                    Scan items to add them to the cart.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Totals */}
      <div className="card pad grid">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="muted">Subtotal</div>
          <div>{fmt.format(subtotal)}</div>
        </div>

        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="row">
            <span className="muted">Tax</span>
            <input
              className="input"
              style={{ width: 90 }}
              type="number"
              min="0"
              step="0.01"
              value={taxRate}
              onChange={(e) => setTaxRate(e.target.value)}
            />
            <span className="muted">%</span>
          </div>
          <div>{fmt.format(tax)}</div>
        </div>

        <div className="row" style={{ justifyContent: "space-between", fontWeight: 700, fontSize: 18 }}>
          <div>Total</div>
          <div>{fmt.format(total)}</div>
        </div>

        <div className="row-end" style={{ marginTop: 8 }}>
          <button className="btn btn-ghost" onClick={clearCart}>
            Clear Cart
          </button>
          <button className="btn" onClick={completeSale} disabled={!cart.length}>
            Complete Sale
          </button>
        </div>
      </div>
    </div>
  );
}
