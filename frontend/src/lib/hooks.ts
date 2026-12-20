import { useEffect, useState } from "react";
import { getStoreSettings, type StoreSettings } from "./storeSettings";

export function useLiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export function useOnlineStatus() {
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);
  return online;
}

export function useStoreSettings() {
  const [settings, setSettings] = useState<StoreSettings>(() => getStoreSettings());
  useEffect(() => {
    const handler = () => setSettings(getStoreSettings());
    window.addEventListener("store-settings-updated", handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener("store-settings-updated", handler);
      window.removeEventListener("storage", handler);
    };
  }, []);
  return settings;
}
