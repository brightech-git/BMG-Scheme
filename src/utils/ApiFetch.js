import AsyncStorage from "@react-native-async-storage/async-storage";
import { fetch as expoFetch } from "expo/fetch";
import { API_BASE_URL, API_BASE_URL_OLD, API_BASE_URL_2 } from "../Config/API";
import { expireSession, normalizeSessionToken, SessionExpiredError } from "./SessionManager";

const PUBLIC_AUTH_PATHS = /\/(?:user\/(?:login|register|verify-otp|forgot-password|reset-password)|google-login|apple-login|request-google-contact-update|verify-google-contact-otp)\/?$/i;

export const isSessionApiRequest = (input) => {
  const url = typeof input === "string" ? input : input?.url;
  if (!url) return false;
  try {
    const target = new URL(url);
    return !PUBLIC_AUTH_PATHS.test(target.pathname) && [API_BASE_URL, API_BASE_URL_OLD, API_BASE_URL_2].some((base) => {
      const api = new URL(base);
      return target.origin === api.origin && (target.pathname === api.pathname || target.pathname.startsWith(`${api.pathname}/`));
    });
  } catch { return false; }
};

export const createSessionFetch = (transport) => async (input, options) => {
  const protectedRequest = isSessionApiRequest(input);
  const storedToken = protectedRequest ? await AsyncStorage.getItem("authToken") : null;
  const headers = options?.headers || input?.headers;
  const headerToken = typeof headers?.get === "function" ? headers.get("Authorization")
    : Array.isArray(headers) ? headers.find(([key]) => key.toLowerCase() === "authorization")?.[1]
    : Object.entries(headers || {}).find(([key]) => key.toLowerCase() === "authorization")?.[1];
  const requestToken = headerToken || storedToken;
  const response = await transport(input, options);
  if (protectedRequest && response.status === 401 && normalizeSessionToken(requestToken)) {
    await expireSession(requestToken);
    throw new SessionExpiredError();
  }
  return response;
};

// Preserve the transport each caller already uses (including FormData uploads).
export const apiFetch = createSessionFetch((...args) => global.fetch(...args));
export const expoApiFetch = createSessionFetch(expoFetch);
