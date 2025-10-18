import { BrowserRouter, Routes, Route, NavLink } from "react-router-dom";
import Scanner from "./Scanner";
import Items from "./Items";
import AddItem from "./AddItem";
import Checkout from "./Checkout"; // ✅ include checkout page
import Test from "./Test";
import axios from "axios";
import { API_BASE } from "./config";
axios.get(`${API_BASE}/items`);

export default function App() {
  return (
    <BrowserRouter>
      {/* ---------- Header / Nav ---------- */}
      <header className="header">
        <div className="header-inner">
          <div className="brand">
            <div className="brand-badge">IN</div>
            <div>Inventory</div>
          </div>

          <nav className="nav">
            <NavLink to="/" end>
              Scan
            </NavLink>
            <NavLink to="/items">Items</NavLink>
            <NavLink to="/items/add">Add Item</NavLink>
            <NavLink to="/checkout">Checkout</NavLink>
          </nav>
        </div>
      </header>

      {/* ---------- Page Content ---------- */}
      <main className="container-page">
        <Routes>
          {/* Scanner for stock adjustments */}
          <Route path="/" element={<Scanner />} />

          {/* Items listing with edit/delete */}
          <Route path="/items" element={<Items />} />

          {/* Add new item (with its own barcode scanner) */}
          <Route path="/items/add" element={<AddItem />} />

          {/* Checkout (transaction/cart system) */}
          <Route path="/checkout" element={<Checkout />} />

          <Route path="/test" element={<Test />} />

          {/* Fallback route */}
          <Route path="*" element={<h2>404 — Page Not Found</h2>} />
        </Routes>
      </main>
    </BrowserRouter>
  );
}
