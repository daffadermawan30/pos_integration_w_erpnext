from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str
    password: str


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    role: Literal["sales_officer", "sys_admin"]
    is_active: bool

    model_config = {"from_attributes": True}


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class CreateUserRequest(BaseModel):
    email: str
    full_name: str
    password: str = Field(min_length=6)
    role: Literal["sales_officer", "sys_admin"]


class CatalogItemOut(BaseModel):
    item_code: str
    item_name: str
    item_group: str
    barcode: str | None = None
    stock_uom: str = "Nos"
    price: float
    actual_qty: float
    ordered_qty: float = 0.0
    reserved_qty: float = 0.0
    lead_time_days: int = 3
    # Disembunyikan (None) dari Sales Officer sesuai internal control POS
    valuation_rate: float | None = None
    default_supplier: str | None = None


class CustomerOut(BaseModel):
    name: str
    customer_name: str
    customer_group: str | None = None


class CheckoutItemIn(BaseModel):
    item_code: str
    item_name: str
    qty: float = Field(gt=0)
    rate: float = Field(ge=0)
    discount_percentage: float = Field(default=0.0, ge=0, le=50)


class CheckoutRequest(BaseModel):
    client_tx_id: str = Field(min_length=6, max_length=100)
    customer: str | None = None
    payment_method: str = "Cash"
    paid_amount: float = Field(ge=0)
    items: list[CheckoutItemIn] = Field(min_length=1)


class SyncTransactionOut(BaseModel):
    id: int
    client_tx_id: str
    cashier_name: str
    customer: str
    payment_method: str
    total_qty: float
    grand_total: float
    paid_amount: float
    change_amount: float
    items: list[dict]
    sync_status: str
    erpnext_invoice_name: str | None
    error_message: str | None
    erpnext_mode: str
    auto_triggered_mr_name: str | None = None
    created_at: datetime


class BatchSyncRequest(BaseModel):
    transactions: list[CheckoutRequest]


class BatchSyncResultItem(BaseModel):
    client_tx_id: str
    sync_status: str
    erpnext_invoice_name: str | None = None
    error_message: str | None = None


class BatchSyncResponse(BaseModel):
    synced_count: int
    failed_count: int
    results: list[BatchSyncResultItem]


class ForecastRunRequest(BaseModel):
    horizon_days: int = Field(default=7, ge=3, le=30)
    service_level_z: float = Field(default=1.65, ge=1.0, le=2.5)


class ForecastPoint(BaseModel):
    date: str
    actual: float | None = None
    predicted: float | None = None


class ForecastItemOut(BaseModel):
    item_code: str
    item_name: str
    item_group: str
    stock_uom: str
    actual_qty: float
    ordered_qty: float
    reserved_qty: float
    lead_time_days: int
    avg_daily_demand: float
    forecast_horizon_demand: float
    safety_stock: float
    reorder_point: float
    days_of_cover: float
    recommended_order_qty: int
    estimated_order_cost: float
    status: Literal["CRITICAL", "WARNING", "HEALTHY", "OVERSTOCK"]
    model_used: str
    item_wape: float
    rationale: str
    series: list[ForecastPoint]


class ForecastSummaryOut(BaseModel):
    run_id: int
    created_at: datetime
    horizon_days: int
    service_level_z: float
    overall_wape: float
    data_source: str
    triggered_by: str
    counts: dict[str, int]
    items: list[ForecastItemOut]


class MaterialRequestItemIn(BaseModel):
    item_code: str
    item_name: str | None = None
    qty: float = Field(gt=0)
    uom: str = "Nos"


class CreateMaterialRequestIn(BaseModel):
    schedule_date: str | None = None
    remarks: str | None = None
    items: list[MaterialRequestItemIn] = Field(min_length=1)


class MaterialRequestLogOut(BaseModel):
    id: int
    erpnext_mr_name: str
    requested_by: str
    trigger_type: str = "MANUAL"
    schedule_date: str
    items: list[dict]
    remarks: str | None
    erpnext_mode: str
    created_at: datetime


class AiBriefingOut(BaseModel):
    provider: str
    model: str
    summary: str
    note: str | None = None


class ChatMessageIn(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class AiChatRequest(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    history: list[ChatMessageIn] = Field(default_factory=list)


class AiChatOut(BaseModel):
    provider: str
    model: str
    answer: str
    note: str | None = None


class AiConfigOut(BaseModel):
    gemini_configured: bool
    gemini_model: str
    auto_restock_enabled: bool
    auto_restock_cooldown_hours: int


class AiConfigUpdateIn(BaseModel):
    auto_restock_enabled: bool


class ErpHealthOut(BaseModel):
    mode: str
    erpnext_url: str
    connected: bool
    logged_user: str | None = None
    company: str
    warehouse: str
    price_list: str
    default_customer: str
    modes_of_payment: list[str]
    message: str
