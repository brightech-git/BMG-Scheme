import AsyncStorage from "@react-native-async-storage/async-storage";
import { logoutUser } from "./AsynchStorageHelper";

let expiryTask = null;
let redirectPending = false;
let redirectHandler = null;

export class SessionExpiredError extends Error {
  constructor() {
    super("Your session has expired. Please log in again.");
    this.name = "SessionExpiredError";
    this.code = "SESSION_EXPIRED";
    this.status = 401;
  }
}

export const normalizeSessionToken = (token) => String(token || "").replace(/^Bearer\s+/i, "").trim();

export const flushSessionRedirect = () => {
  if (redirectPending && redirectHandler?.() === true) redirectPending = false;
};

export const registerSessionRedirect = (handler) => {
  redirectHandler = handler;
  flushSessionRedirect();
  return () => { if (redirectHandler === handler) redirectHandler = null; };
};

export const expireSession = async (requestToken) => {
  if (expiryTask) return expiryTask;
  expiryTask = (async () => {
    const currentToken = await AsyncStorage.getItem("authToken");
    // A late response from an earlier login must not clear a newer session.
    if (!normalizeSessionToken(requestToken) || normalizeSessionToken(currentToken) !== normalizeSessionToken(requestToken)) return;
    await logoutUser();
    redirectPending = true;
    flushSessionRedirect();
  })();
  try { await expiryTask; } finally { expiryTask = null; }
};
