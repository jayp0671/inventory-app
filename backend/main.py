from __future__ import annotations
import os
from datetime import datetime
from typing import Optional, List

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import (
    Column, Integer, String, Float, DateTime,
    ForeignKey, UniqueConstraint, create_engine, text
)
from sqlalchemy.orm import declarative_base, sessionmaker, relationship

# ----------------------------
# Database config (env-first)
# ----------------------------
# If DATABASE_URL is set (e.g., on Render/Neon), use it. Else fallback to local SQLite file.
DATABASE_URL = os.getenv("DATABASE_URL")
if DATABASE_URL:
    # Render/Neon/Heroku-style Postgres URLs supported
    engine = create_engine(DATABASE_URL, pool_pre_ping=True, future=True)
else:
    DB_PATH = os.path.abspath("app.db").replace("\\", "/")
    DATABASE_URL = f"sqlite:///{DB_PATH}"
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False},
        future=True,
    )

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)
Base = declarative_base()

# ----------------------------
# Models
# ----------------------------
class Item(Base):
    __tablename__ = "items"
    id = Column(Integer, primary_key=True)
    sku = Column(String, unique=True, nullable=False)
    barcode = Column(String, unique=True, nullable=False)
    name = Column(String, nullable=False)
    category = Column(String, default="general")
    unit = Column(String, default="ea")
    price = Column(Float, default=0.0)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)


class Location(Base):
    __tablename__ = "locations"
    id = Column(Integer, primary_key=True)
    name = Column(String, unique=True, nullable=False)


class Inventory(Base):
    __tablename__ = "inventory"
    id = Column(Integer, primary_key=True)
    item_id = Column(Integer, ForeignKey("items.id", ondelete="CASCADE"), nullable=False)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), nullable=False)
    qty = Column(Float, default=0.0)
    __table_args__ = (UniqueConstraint("item_id", "location_id", name="u_item_loc"),)
    item = relationship("Item")
    location = relationship("Location")


class Tx(Base):
    __tablename__ = "tx"
    id = Column(Integer, primary_key=True)
    type = Column(String, nullable=False)  # receive/issue/adjust
    item_id = Column(Integer, ForeignKey("items.id", ondelete="CASCADE"), nullable=False)
    location_id = Column(Integer, ForeignKey("locations.id", ondelete="CASCADE"), nullable=False)
    delta_qty = Column(Float, nullable=False)
    ref = Column(String, default="")
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    item = relationship("Item")
    location = relationship("Location")


# ----------------------------
# App + CORS
# ----------------------------
app = FastAPI(title="Inventory API")

# CORS_ORIGINS env can be a comma-separated list; include localhost defaults
_default_origins = ["http://localhost:5173", "http://127.0.0.1:5173"]
ENV_ORIGINS = os.getenv("CORS_ORIGINS")
allow_origins = (
    [o.strip() for o in ENV_ORIGINS.split(",") if o.strip()]
    if ENV_ORIGINS else _default_origins
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ----------------------------
# Pydantic Schemas (v2)
# ----------------------------
class ItemUpdate(BaseModel):
    sku: Optional[str] = None
    barcode: Optional[str] = None
    name: Optional[str] = None
    category: Optional[str] = None
    unit: Optional[str] = None
    price: Optional[float] = None


class ItemIn(BaseModel):
    sku: str
    barcode: str
    name: str
    category: str = "general"
    unit: str = "ea"
    price: float = 0.0


class ItemOut(ItemIn):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True  # ORM mode for Pydantic v2


class InventoryOut(BaseModel):
    item_id: int
    location: str
    qty: float
    item_name: str


class AdjustIn(BaseModel):
    item_id: int
    location: str = "Main"
    delta_qty: float
    type: str = "adjust"  # receive/issue/adjust
    ref: str = ""


# ----------------------------
# Startup (tables + seed)
# ----------------------------
@app.on_event("startup")
def on_startup():
    # Ensure tables
    Base.metadata.create_all(bind=engine)

    # For SQLite, enforce FK constraints
    if DATABASE_URL.startswith("sqlite:///"):
        with engine.connect() as conn:
            conn.execute(text("PRAGMA foreign_keys=ON"))

    # Seed once if empty
    with SessionLocal() as s:
        any_item = s.execute(text("SELECT id FROM items LIMIT 1")).first()
        if not any_item:
            i1 = Item(sku="SKU-1001", barcode="012345678905", name="Blue Mug", category="kitchen", price=9.99)
            i2 = Item(sku="SKU-2002", barcode="123456789012", name="USB-C Cable", category="electronics", price=12.50)
            loc = Location(name="Main")
            s.add_all([i1, i2, loc])
            s.flush()
            s.add_all([
                Inventory(item_id=i1.id, location_id=loc.id, qty=25),
                Inventory(item_id=i2.id, location_id=loc.id, qty=40),
            ])
            s.commit()


# ----------------------------
# Health / Root
# ----------------------------
@app.get("/")
def root():
    db_kind = "Postgres" if "postgres" in DATABASE_URL else "SQLite"
    return {"ok": True, "msg": "backend alive", "db": db_kind}


@app.get("/health")
def health():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"ok": True}
    except Exception as e:
        return {"ok": False, "error": str(e)}


# ----------------------------
# Routes
# ----------------------------
@app.get("/items", response_model=List[ItemOut])
def list_items(q: Optional[str] = None):
    with SessionLocal() as s:
        query = s.query(Item)
        if q:
            like = f"%{q}%"
            query = query.filter(
                (Item.name.ilike(like)) | (Item.sku.ilike(like)) | (Item.barcode.ilike(like))
            )
        return query.order_by(Item.created_at.desc()).all()


@app.post("/items", response_model=ItemOut)
def create_item(data: ItemIn):
    with SessionLocal() as s:
        # Uniqueness checks
        exists = s.query(Item).filter((Item.sku == data.sku) | (Item.barcode == data.barcode)).first()
        if exists:
            raise HTTPException(400, "SKU or barcode already exists")

        item = Item(**data.model_dump())
        s.add(item)
        s.commit()
        s.refresh(item)

        # ensure baseline inventory row at 'Main'
        loc = s.query(Location).filter_by(name="Main").first()
        if not loc:
            loc = Location(name="Main")
            s.add(loc)
            s.commit()
            s.refresh(loc)

        if not s.query(Inventory).filter_by(item_id=item.id, location_id=loc.id).first():
            s.add(Inventory(item_id=item.id, location_id=loc.id, qty=0))
            s.commit()

        return item


@app.put("/items/{item_id}", response_model=ItemOut)
def update_item(item_id: int, data: ItemUpdate):
    with SessionLocal() as s:
        item = s.get(Item, item_id)
        if not item:
            raise HTTPException(404, "Item not found")

        # Uniqueness checks if sku/barcode are changing
        if data.sku and data.sku != item.sku:
            if s.query(Item).filter(Item.sku == data.sku).first():
                raise HTTPException(400, "SKU already exists")
            item.sku = data.sku

        if data.barcode and data.barcode != item.barcode:
            if s.query(Item).filter(Item.barcode == data.barcode).first():
                raise HTTPException(400, "Barcode already exists")
            item.barcode = data.barcode

        if data.name is not None:
            item.name = data.name
        if data.category is not None:
            item.category = data.category
        if data.unit is not None:
            item.unit = data.unit
        if data.price is not None:
            item.price = float(data.price)

        s.add(item)
        s.commit()
        s.refresh(item)
        return item


@app.delete("/items/{item_id}")
def delete_item(item_id: int, force: bool = False):
    with SessionLocal() as s:
        item = s.get(Item, item_id)
        if not item:
            raise HTTPException(404, "Item not found")

        # If not forcing and there is history, block deletion
        if not force:
            tx_exists = s.query(Tx.id).filter(Tx.item_id == item_id).first()
            if tx_exists:
                raise HTTPException(
                    400,
                    "Cannot delete: item has transaction history. Use ?force=true to delete with history."
                )

        # Remove dependent rows first (history + inventory), then item
        s.query(Tx).filter(Tx.item_id == item_id).delete(synchronize_session=False)
        s.query(Inventory).filter(Inventory.item_id == item_id).delete(synchronize_session=False)
        s.delete(item)
        s.commit()
        return {"ok": True}


@app.get("/scan/{barcode}", response_model=ItemOut)
def scan_lookup(barcode: str):
    with SessionLocal() as s:
        item = s.query(Item).filter_by(barcode=barcode).first()
        if not item:
            raise HTTPException(404, "Item not found")
        return item


@app.get("/stock/{item_id}", response_model=List[InventoryOut])
def stock(item_id: int):
    with SessionLocal() as s:
        rows = (
            s.query(Inventory, Item, Location)
            .join(Item, Inventory.item_id == Item.id)
            .join(Location, Inventory.location_id == Location.id)
            .filter(Item.id == item_id)
            .all()
        )
        return [
            InventoryOut(
                item_id=r.Item.id,
                location=r.Location.name,
                qty=r.Inventory.qty,
                item_name=r.Item.name,
            )
            for r in rows
        ]


@app.post("/adjust")
def adjust(data: AdjustIn):
    with SessionLocal() as s:
        item = s.get(Item, data.item_id)
        if not item:
            raise HTTPException(404, "Item not found")

        # Ensure location
        loc = s.query(Location).filter_by(name=data.location).first()
        if not loc:
            loc = Location(name=data.location)
            s.add(loc)
            s.commit()
            s.refresh(loc)

        # Ensure inventory row
        row = s.query(Inventory).filter_by(item_id=item.id, location_id=loc.id).first()
        if not row:
            row = Inventory(item_id=item.id, location_id=loc.id, qty=0)
            s.add(row)
            s.commit()
            s.refresh(row)

        # Apply adjustment
        row.qty = float(row.qty) + float(data.delta_qty)
        s.add(Tx(
            type=data.type,
            item_id=item.id,
            location_id=loc.id,
            delta_qty=data.delta_qty,
            ref=data.ref
        ))
        s.commit()
        return {"ok": True, "new_qty": row.qty}
