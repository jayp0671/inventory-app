import { useEffect, useState } from "react";
import axios from "axios";
import { API_BASE } from "./config";
axios.get(`${API_BASE}/items`);

export default function Items() {
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(null); // the row being edited
  const [confirmDelete, setConfirmDelete] = useState(null); // the row being deleted

  useEffect(() => { load(); }, []);
  async function load() {
    const res = await axios.get("http://localhost:8000/items", { params: q ? { q } : {} });
    setRows(res.data);
  }

async function handleDelete(row, force = true) {
  try {
    await axios.delete(`http://localhost:8000/items/${row.id}`, { params: { force } });
    setConfirmDelete(null);
    await load();
  } catch (e) {
    alert(e?.response?.data?.detail || e.message);
  }
}

  return (
    <div className="grid">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1 className="h1">Items</h1>
        <a className="btn" href="/items/add">Add Item</a>
      </div>

      <div className="row">
        <input className="input" style={{ maxWidth: 360 }} placeholder="Search name/sku/barcode"
               value={q} onChange={e=>setQ(e.target.value)} />
        <button className="btn" onClick={load}>Search</button>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {["ID","Name","SKU","Barcode","Price","Actions"].map(h=>(
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(r=>(
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td>{r.name}</td>
                  <td>{r.sku}</td>
                  <td className="mono">{r.barcode}</td>
                  <td>${Number(r.price||0).toFixed(2)}</td>
                  <td>
                    <div className="row">
                      <button className="btn btn-ghost" onClick={()=>setEditing(r)}>Edit</button>
                      <button className="btn btn-ghost" onClick={()=>setConfirmDelete(r)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={6} className="muted" style={{ padding: 24 }}>No items found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit modal */}
      {editing && (
        <EditModal
          item={editing}
          onClose={()=>setEditing(null)}
          onSaved={async ()=>{
            setEditing(null);
            await load();
          }}
        />
      )}

      {/* Delete confirm */}
      {confirmDelete && (
        <ConfirmModal
          title="Delete item?"
          message={`Are you sure you want to delete "${confirmDelete.name}"? This is only allowed if the item has no transaction history.`}
          confirmText="Delete"
          onCancel={()=>setConfirmDelete(null)}
onConfirm={()=>handleDelete(confirmDelete, true)}
        />
      )}
    </div>
  );
}

/* ---------- Edit Modal ---------- */
function EditModal({ item, onClose, onSaved }) {
  const [f, setF] = useState({
    name: item.name,
    sku: item.sku,
    barcode: item.barcode,
    category: item.category || "general",
    unit: item.unit || "ea",
    price: item.price ?? 0
  });
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    try {
      const body = {
        name: f.name,
        sku: f.sku,
        barcode: f.barcode,
        category: f.category,
        unit: f.unit,
        price: Number(f.price)
      };
      await axios.put(`http://localhost:8000/items/${item.id}`, body);
      await onSaved?.();
    } catch (e) {
      alert(e?.response?.data?.detail || e.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div style={modalBackdrop}>
      <div className="card pad" style={modalCard}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div style={{ fontWeight: 700 }}>Edit Item</div>
          <button className="btn btn-ghost" onClick={onClose}>Close</button>
        </div>
        <div className="grid-2" style={{ marginTop: 12 }}>
          <label>
            <div className="muted" style={{ marginBottom: 6 }}>Name</div>
            <input className="input" value={f.name} onChange={e=>setF({ ...f, name: e.target.value })}/>
          </label>
          <label>
            <div className="muted" style={{ marginBottom: 6 }}>SKU</div>
            <input className="input" value={f.sku} onChange={e=>setF({ ...f, sku: e.target.value })}/>
          </label>
          <label>
            <div className="muted" style={{ marginBottom: 6 }}>Barcode</div>
            <input className="input" value={f.barcode} onChange={e=>setF({ ...f, barcode: e.target.value })}/>
          </label>
          <label>
            <div className="muted" style={{ marginBottom: 6 }}>Category</div>
            <input className="input" value={f.category} onChange={e=>setF({ ...f, category: e.target.value })}/>
          </label>
          <label>
            <div className="muted" style={{ marginBottom: 6 }}>Unit</div>
            <input className="input" value={f.unit} onChange={e=>setF({ ...f, unit: e.target.value })}/>
          </label>
          <label>
            <div className="muted" style={{ marginBottom: 6 }}>Price</div>
            <input className="input" type="number" min="0" step="0.01"
                   value={f.price} onChange={e=>setF({ ...f, price: e.target.value })}/>
          </label>
        </div>
        <div className="row-end" style={{ marginTop: 12 }}>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn" onClick={save} disabled={saving}>Save</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Confirm Modal ---------- */
function ConfirmModal({ title, message, confirmText="Confirm", onCancel, onConfirm }) {
  return (
    <div style={modalBackdrop}>
      <div className="card pad" style={modalCard}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>{title}</div>
        <div className="muted" style={{ marginBottom: 16 }}>{message}</div>
        <div className="row-end">
          <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
          <button className="btn" onClick={onConfirm}>{confirmText}</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Modal styles ---------- */
const modalBackdrop = {
  position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)",
  display: "grid", placeItems: "center", zIndex: 50
};
const modalCard = { width: "min(680px, 96vw)" };
