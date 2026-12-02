import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";
import { expireSession, normalizeSessionToken } from "./SessionManager";

// Decode only to read exp. Backend verification still decides token validity.
export const getTokenExpiryMs = (token) => {
  try {
    const parts = normalizeSessionToken(token).split(".");
    if (parts.length !== 3 || !/^[A-Za-z0-9_-]+$/.test(parts[1])) return null;
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let bits = 0, buffer = 0, encoded = "";
    for (const char of parts[1].replace(/-/g, "+").replace(/_/g, "/")) {
      buffer = (buffer << 6) | alphabet.indexOf(char);
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        encoded += `%${((buffer >> bits) & 255).toString(16).padStart(2, "0")}`;
        buffer &= (1 << bits) - 1;
      }
    }
    const { exp } = JSON.parse(decodeURIComponent(encoded));
    return typeof exp === "number" && Number.isFinite(exp) && exp > 0 ? exp * 1000 : null;
  } catch { return null; }
};

export const startTokenExpiryMonitor = () => {
  let disposed = false;
  let checking = false;
  let expiryTimer;
  const check = async () => {
    if (disposed || checking || (AppState.currentState && AppState.currentState !== "active")) return;
    checking = true;
    try {
      const token = await AsyncStorage.getItem("authToken");
      if (disposed) return;
      clearTimeout(expiryTimer);
      const expiry = getTokenExpiryMs(token);
      if (expiry === null) return;
      const remaining = expiry - Date.now();
      if (remaining <= 0) await expireSession(token);
      else expiryTimer = setTimeout(check, Math.min(remaining, 2147483647));
    } catch (error) {
      console.warn("Unable to check token expiry:", error.message);
    } finally {
      checking = false;
    }
  };
  // Detect new logins or token replacements while the root App stays mounted.
  const interval = setInterval(check, 10000);
  const subscription = AppState.addEventListener("change", (state) => { if (state === "active") check(); });
  check();
  return () => {
    disposed = true;
    clearTimeout(expiryTimer);
    clearInterval(interval);
    subscription.remove();
  };
};
