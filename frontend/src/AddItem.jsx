import { useEffect, useState } from "react";
import axios from "axios";
import ProScanner from "./components/ProScanner";
import { API_BASE } from "./config";
axios.get(`${API_BASE}/items`);

export default function AddItem() {
  const [barcode, setBarcode] = useState("");
  const [exists, setExists] = useState(null); // existing item (if any)
  const [scanError, setScanError] = useState("");

  const [form, setForm] = useState({
    sku: "",
    name: "",
    category: "general",
    unit: "ea",
    price: ""
  });

  // auto-SKU when name changes (simple slug + timestamp tail)
  function makeSku(name) {
    const slug = name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 16);
    const tail = "-" + Date.now().toString().slice(-4);
    return (slug || "SKU") + tail;
  }

  useEffect(() => {
    if (!form.name || form.sku) return;
    setForm((f) => ({ ...f, sku: makeSku(f.name) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.name]);

  async function checkExists(code) {
    if (!code) {
      setExists(null);
      return;
    }
    try {
      const res = await axios.get(`http://localhost:8000/scan/${encodeURIComponent(code)}`);
      setExists(res.data);  // already in DB
      setScanError("");
    } catch {
      setExists(null);      // not found — good to add
    }
  }

  async function submit() {
    if (!barcode) return alert("Scan a barcode first.");
    if (!form.name) return alert("Enter a name.");
    if (!form.sku) return alert("Enter a SKU.");
    if (!form.price || isNaN(Number(form.price))) return alert("Enter a numeric price.");

    if (exists) {
      return alert("This barcode already exists for: " + exists.name);
    }

    try {
      const body = {
        sku: form.sku,
        barcode,
        name: form.name,
        category: form.category || "general",
        unit: form.unit || "ea",
        price: Number(form.price),
      };
      const res = await axios.post("http://localhost:8000/items", body);
      alert("Item created: " + res.data.name);
      // reset form but keep barcode (in case you add variants with same scan session)
      setForm({ sku: "", name: "", category: "general", unit: "ea", price: "" });
      setExists(null);
    } catch (e) {
      alert(e?.response?.data?.detail || e.message);
    }
  }

  return (
    <div className="grid">
      <h1 className="h1">Add Item</h1>

      {/* Scanner */}
      <div className="card pad grid">
        <ProScanner
          onResult={(text) => {
            if (text && text !== barcode) {
              setBarcode(text);
              checkExists(text);
            }
          }}
          onError={(e) => setScanError(String(e?.message || e))}
        />

        {scanError && <div style={{ color: "#a33" }}>{scanError}</div>}

        <div className="row" style={{ marginTop: 8 }}>
          <span className="badge">Scanned barcode</span>
          <input
            className="input mono"
            style={{ maxWidth: 320 }}
            value={barcode}
            placeholder="—"
            onChange={(e) => {
              const code = e.target.value.trim();
              setBarcode(code);
              checkExists(code);
            }}
          />
          <button className="btn btn-ghost" onClick={() => barcode && checkExists(barcode)}>
            Check
          </button>
        </div>

        {exists ? (
          <div className="card pad" style={{ borderColor: "rgba(0,0,0,0.15)" }}>
            <div style={{ fontWeight: 700 }}>This barcode already exists</div>
            <div className="muted">Name: {exists.name}</div>
            <div className="muted">SKU: {exists.sku}</div>
            <div className="muted">Price: ${Number(exists.price || 0).toFixed(2)}</div>
          </div>
        ) : (
          barcode && <div className="badge">New barcode — ready to add</div>
        )}
      </div>

      {/* Form */}
      <div className="card pad grid">
        <div className="grid-2">
          <label>
            <div className="muted" style={{ marginBottom: 6 }}>
              Name
            </div>
            <input
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value, sku: "" })}
            />
          </label>
          <label>
            <div className="muted" style={{ marginBottom: 6 }}>
              SKU
            </div>
            <input
              className="input"
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              placeholder="auto-fills from name"
            />
          </label>
          <label>
            <div className="muted" style={{ marginBottom: 6 }}>
              Category
            </div>
            <input
              className="input"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
          </label>
          <label>
            <div className="muted" style={{ marginBottom: 6 }}>
              Unit
            </div>
            <input
              className="input"
              value={form.unit}
              onChange={(e) => setForm({ ...form, unit: e.target.value })}
              placeholder="ea / box / pack ..."
            />
          </label>
          <label>
            <div className="muted" style={{ marginBottom: 6 }}>
              Price
            </div>
            <input
              className="input"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              type="number"
              min="0"
              step="0.01"
            />
          </label>
        </div>

        <div className="row-end" style={{ marginTop: 12 }}>
          <button className="btn" onClick={submit} disabled={!barcode}>
            Save Item
          </button>
        </div>
      </div>
    </div>
  );
}
