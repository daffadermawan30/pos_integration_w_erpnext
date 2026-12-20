from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(50), nullable=False)  # sales_officer | sys_admin
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class SyncTransaction(Base):
    __tablename__ = "sync_transactions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    client_tx_id: Mapped[str] = mapped_column(String(100), unique=True, index=True, nullable=False)
    cashier_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    cashier_name: Mapped[str] = mapped_column(String(255), nullable=False)
    customer: Mapped[str] = mapped_column(String(255), nullable=False)
    payment_method: Mapped[str] = mapped_column(String(100), nullable=False)
    total_qty: Mapped[float] = mapped_column(Float, nullable=False)
    grand_total: Mapped[float] = mapped_column(Float, nullable=False)
    paid_amount: Mapped[float] = mapped_column(Float, nullable=False)
    change_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    items_json: Mapped[str] = mapped_column(Text, nullable=False)
    sync_status: Mapped[str] = mapped_column(String(30), default="SYNCED", nullable=False)  # SYNCED | FAILED
    erpnext_invoice_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    erpnext_mode: Mapped[str] = mapped_column(String(20), default="mock", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ForecastRun(Base):
    __tablename__ = "forecast_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    horizon_days: Mapped[int] = mapped_column(Integer, default=7, nullable=False)
    service_level_z: Mapped[float] = mapped_column(Float, default=1.65, nullable=False)
    overall_wape: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    data_source: Mapped[str] = mapped_column(String(50), default="mock", nullable=False)
    triggered_by: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    items: Mapped[list["ForecastItem"]] = relationship(
        back_populates="run", cascade="all, delete-orphan"
    )


class ForecastItem(Base):
    __tablename__ = "forecast_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("forecast_runs.id"), index=True, nullable=False)
    item_code: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    item_name: Mapped[str] = mapped_column(String(255), nullable=False)
    item_group: Mapped[str] = mapped_column(String(120), nullable=False)
    stock_uom: Mapped[str] = mapped_column(String(50), default="Nos", nullable=False)
    actual_qty: Mapped[float] = mapped_column(Float, nullable=False)
    ordered_qty: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    reserved_qty: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    lead_time_days: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    avg_daily_demand: Mapped[float] = mapped_column(Float, nullable=False)
    forecast_horizon_demand: Mapped[float] = mapped_column(Float, nullable=False)
    safety_stock: Mapped[float] = mapped_column(Float, nullable=False)
    reorder_point: Mapped[float] = mapped_column(Float, nullable=False)
    days_of_cover: Mapped[float] = mapped_column(Float, nullable=False)
    recommended_order_qty: Mapped[int] = mapped_column(Integer, nullable=False)
    estimated_order_cost: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False)  # CRITICAL | WARNING | HEALTHY | OVERSTOCK
    model_used: Mapped[str] = mapped_column(String(80), nullable=False)
    item_wape: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    series_json: Mapped[str] = mapped_column(Text, nullable=False)  # JSON array of {date, actual, predicted}

    run: Mapped["ForecastRun"] = relationship(back_populates="items")


class MaterialRequestLog(Base):
    __tablename__ = "material_request_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    erpnext_mr_name: Mapped[str] = mapped_column(String(120), nullable=False)
    requested_by: Mapped[str] = mapped_column(String(255), nullable=False)
    trigger_type: Mapped[str] = mapped_column(String(30), default="MANUAL", nullable=False)  # MANUAL | AUTO_CRITICAL
    schedule_date: Mapped[str] = mapped_column(String(20), nullable=False)
    items_json: Mapped[str] = mapped_column(Text, nullable=False)
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    erpnext_mode: Mapped[str] = mapped_column(String(20), default="mock", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class AppRuntimeSetting(Base):
    __tablename__ = "app_runtime_settings"

    key: Mapped[str] = mapped_column(String(100), primary_key=True)
    value: Mapped[str] = mapped_column(String(255), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
