from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.core.security import hash_password
from app.models.db_models import User
from app.routers import ai_restock, auth, catalog, health, pos


def ensure_schema_migrations() -> None:
    """Migrasi kolom ringan agar database SQLite/Postgres lama tetap kompatibel."""
    inspector = inspect(engine)
    if "material_request_logs" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("material_request_logs")}
        if "trigger_type" not in cols:
            with engine.begin() as conn:
                conn.execute(
                    text(
                        "ALTER TABLE material_request_logs ADD COLUMN trigger_type VARCHAR(30) DEFAULT 'MANUAL' NOT NULL"
                    )
                )


def seed_default_users() -> None:
    db = SessionLocal()
    try:
        defaults = [
            ("admin@pos.local", "Sys Admin / Kepala Toko", "sys_admin", "admin123"),
            ("sales@pos.local", "Sales Officer (Kasir)", "sales_officer", "sales123"),
        ]
        for email, full_name, role, password in defaults:
            if not db.query(User).filter(User.email == email).first():
                db.add(
                    User(
                        email=email,
                        full_name=full_name,
                        role=role,
                        password_hash=hash_password(password),
                        is_active=True,
                    )
                )
        db.commit()
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations()
    seed_default_users()
    yield


settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(catalog.router)
app.include_router(pos.router)
app.include_router(ai_restock.router)
