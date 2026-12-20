from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "POS + AI Demand Forecasting (ERPNext Integration)"
    erpnext_mode: Literal["mock", "live"] = "mock"

    erpnext_url: str = "http://localhost:8000"
    erpnext_api_key: str = ""
    erpnext_api_secret: str = ""

    erpnext_company: str = "PT Daffa Digital Nusantara"
    erpnext_warehouse: str = "Stores - DDN"
    erpnext_price_list: str = "Standard Selling"
    erpnext_default_customer: str = "Walk-in Customer"
    erpnext_default_modes_of_payment: str = "Cash,QRIS,Bank Transfer"

    database_url: str = "sqlite:///./pos_erp.db"

    jwt_secret_key: str = "dev-only-change-in-production-pos-erp-secret-key"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 720
    cors_origins: str = "http://localhost:5173,http://localhost:3000"

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    auto_restock_enabled: bool = True
    auto_restock_cooldown_hours: int = 24

    @property
    def modes_of_payment_list(self) -> list[str]:
        return [m.strip() for m in self.erpnext_default_modes_of_payment.split(",") if m.strip()]

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
