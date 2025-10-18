import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import axios from "axios";
import ProScanner from "./components/ProScanner";
import { API_BASE } from "./config";
axios.get(`${API_BASE}/items`);

export default function Scanner() {
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const [code, setCode] = useState("");
  const [item, setItem] = useState(null);
  const [error, setError] = useState("");
  const [hasDevices, setHasDevices] = useState(true);

  useEffect(() => {
    let active = true;
    const reader = new BrowserMultiFormatReader();

    (async () => {
      try {
        try {
          const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          s.getTracks().forEach(t => t.stop());
        } catch {}
        const devices = await BrowserMultiFormatReader.listVideoInputDevices();
        if (!devices?.length) { setHasDevices(false); throw new Error("No camera found"); }
        setHasDevices(true);

        const deviceId = devices[0].deviceId;
        controlsRef.current = await reader.decodeFromVideoDevice(
          deviceId,
          videoRef.current,
          (result) => {
            if (!active) return;
            if (result) {
              const value = result.getText();
              if (value !== code) {
                setCode(value);
                fetchItem(value);
              }
            }
          }
        );
      } catch (e) {
        setError(e?.message || String(e));
      }
    })();

    async function fetchItem(barcode) {
      try {
        const res = await axios.get(`http://localhost:8000/scan/${encodeURIComponent(barcode)}`);
        setItem(res.data); setError("");
      } catch {
        setItem(null);
        setError("Not found. Add it below if this is a new item.");
      }
    }

    return () => {
      if (controlsRef.current) { try { controlsRef.current.stop(); } catch {}; controlsRef.current = null; }
      const stream = videoRef.current?.srcObject;
      if (stream) { try { stream.getTracks().forEach(t => t.stop()); } catch {} }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="grid">
      <h1 className="h1">Scanner</h1>

      <div className="card pad grid">
        <div className="card pad grid">
            <ProScanner
                onResult={(text) => {
                if (text && text !== code) {
                    setCode(text);
                    fetchItem(text); // your existing function
                }
                }}
                onError={(e) => setError(String(e?.message || e))}
            />
            <div className="row">
                <span className="badge">Barcode</span>
                <span className="mono">{code || "—"}</span>
            </div>
            </div>
        {!hasDevices && (
          <div className="muted">No camera detected. Check browser permissions and close Zoom/Teams.</div>
        )}
        <div className="row">
          <span className="badge">Barcode</span>
          <span className="mono">{code || "—"}</span>
        </div>
      </div>

      {item ? <ItemCard item={item} /> : (error && <div className="card pad" style={{color:"#a33"}}>{error}</div>)}
    </div>
  );
}

function ItemCard({ item }) {
  return (
    <div className="card pad grid">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 18 }}>{item.name}</div>
          <div className="muted">SKU: {item.sku}</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="muted" style={{ fontSize: 12 }}>Price</div>
          <div style={{ fontWeight: 700 }}>${Number(item.price||0).toFixed(2)}</div>
        </div>
      </div>
      <Adjust itemId={item.id}/>
    </div>
  );
}

function Adjust({ itemId }) {
  const [qty, setQty] = useState(1);
  async function update(type, sign) {
    const delta = sign * Number(qty || 0);
    if (!delta) return;
    await axios.post("http://localhost:8000/adjust", {
      item_id: itemId, delta_qty: delta, type, location:"Main"
    });
  }
  return (
    <div className="row">
      <input className="input" style={{ maxWidth: 140 }} type="number" min="1" step="1"
             value={qty} onChange={e=>setQty(e.target.value)} />
      <button className="btn" onClick={()=>update("receive", +1)}>Receive</button>
      <button className="btn btn-ghost" onClick={()=>update("issue", -1)}>Issue</button>
    </div>
  );
}

function NewItem({ defaultBarcode="", onCreated }) {
  const [f, setF] = useState({ sku:"", barcode: defaultBarcode, name:"", category:"general", unit:"ea", price: 0 });

  async function submit() {
    const res = await axios.post("http://localhost:8000/items", { ...f, price: Number(f.price||0) });
    onCreated?.(res.data);
    setF({ sku:"", barcode:"", name:"", category:"general", unit:"ea", price:0 });
  }

  return (
    <details className="card pad">
      <summary style={{ cursor:"pointer", fontWeight:700 }}>Add New Item</summary>
      <div className="grid-2" style={{ marginTop: 12 }}>
        {["sku","barcode","name","category","unit","price"].map(k=>(
          <input key={k} className="input" placeholder={k} value={f[k]}
                 onChange={e=>setF({ ...f, [k]: e.target.value })}/>
        ))}
      </div>
      <div className="row-end" style={{ marginTop: 12 }}>
        <button className="btn" onClick={submit}>Save Item</button>
      </div>
    </details>
  );
}
