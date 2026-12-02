import { expoApiFetch as fetch } from "../utils/ApiFetch";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_BASE_URL } from "../Config/API";
import { readJsonResponse } from "../utils/ApiResponse";

export const JOIN_DIGILOCKER_REDIRECT = "https://bmgjewellers.com";
const FAILED_STATUSES = ["FAILURE", "FAILED", "REJECTED", "EXPIRED", "CANCELLED", "CANCELED"];
let detailsCache = null;
const loggedEvents = new Set();

const logOnce = (event, key, data) => {
  if (!__DEV__ || loggedEvents.has(`${event}:${key}`)) return;
  loggedEvents.add(`${event}:${key}`);
  console.log(`[DIGILOCKER][JOIN] API ${event}\n${JSON.stringify(data, null, 2)}`);
};

const request = async (path, body) => {
  const token = await AsyncStorage.getItem("authToken");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    logOnce("REQUEST", `${path}:${JSON.stringify(body ?? null)}`, {
      endpoint: `${API_BASE_URL}/digilocker/${path}`,
      method: body ? "POST" : "GET",
      payload: body ?? null,
    });
    const response = await fetch(`${API_BASE_URL}/digilocker/${path}`, {
      method: body ? "POST" : "GET",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token.replace(/^Bearer\s+/i, "").trim()}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const responseText = await response.text();
    let responseBody;
    try { responseBody = JSON.parse(responseText); }
    catch { responseBody = responseText || "Empty response body"; }
    const data = responseBody?.data || responseBody;
    const responseKey = JSON.stringify({
      httpStatus: response.status,
      status: data?.status,
      consent: data?.document_consent,
      success: responseBody?.success,
      message: responseBody?.message,
      error: responseBody?.error,
    });
    logOnce("RESPONSE", `${path}:${responseKey}`, {
      endpoint: `${API_BASE_URL}/digilocker/${path}`,
      status: response.status,
      response: responseBody,
    });
    if (!response.ok) {
      const error = new Error(`DigiLocker verification: server returned HTTP ${response.status}.`);
      error.status = response.status;
      error.endpoint = `${API_BASE_URL}/digilocker/${path.split("?")[0]}`;
      try { error.backendResponse = JSON.parse(responseText); }
      catch { error.backendResponse = responseText || "Empty response body"; }
      const backendMessage = error.backendResponse?.message;
      if (typeof backendMessage === "string" && backendMessage.trim()) {
        error.message = backendMessage.trim();
      }
      throw error;
    }
    const result = await readJsonResponse({
      status: response.status,
      ok: response.ok,
      text: async () => responseText,
    }, "DigiLocker verification");
    if (!result || result.success === false) throw new Error(result?.message || "Unable to verify with DigiLocker.");
    return result;
  } catch (error) {
    if (error?.code === "SESSION_EXPIRED") throw error;
    
    if (controller.signal.aborted) throw new Error("DigiLocker request timed out. Please try again.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

export const isJoinDigiLockerVerified = (data) => {
  const status = String(data?.status || "").toUpperCase();
  if (FAILED_STATUSES.includes(status)) return false;
  const authenticated = data?.verified === true || ["VERIFIED", "AUTHENTICATED", "APPROVED", "SUCCESS"].includes(status);
  const consent = data?.document_consent;
  const aadhaarConsent = Array.isArray(consent) && consent.some((document) => String(document).toUpperCase() === "AADHAAR");
  return authenticated && aadhaarConsent;
};

export const createJoinDigiLocker = async () => {
  detailsCache = null;
  loggedEvents.clear();
  const verificationId = `JOIN_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`.toUpperCase();
  const result = await request("create-url", {
    verification_id: verificationId,
    document_requested: ["AADHAAR"],
    redirect_url: JOIN_DIGILOCKER_REDIRECT,
    user_flow: "signup",
  });
  const verificationUrl = result.url || result.verification_url || result.data?.url || result.data?.verification_url;
  if (typeof verificationUrl !== "string" || !/^https:\/\//i.test(verificationUrl)) {
    throw new Error("DigiLocker did not return a valid verification link.");
  }
  return { verificationId, verificationUrl };
};

export const mapJoinDigiLockerDetails = (document, userDetails = {}) => {
  const address = document.split_address || {};
  const dob = document.dob || userDetails.dob || "";
  const dateOfBirth = /^(\d{2})-(\d{2})-(\d{4})$/.test(dob) ? dob.split("-").reverse().join("-") : dob;
  const uid = String(document.uid || "");
  const last4 = uid.match(/(\d{4})$/)?.[1];
  return {
    name: document.name || userDetails.name || "",
    dateOfBirth,
    doorNo: address.house || "",
    street: address.street || "",
    area: address.loc || address.vtc || address.po || "",
    pincode: String(address.pincode || ""),
    city: address.dist || address.subdist || "",
    state: address.state || "",
    maskedAadhaar: last4 ? `XXXX-XXXX-${last4}` : "",
  };
};

export const verifyJoinDigiLocker = async (verificationId, { includeDetails = false } = {}) => {
  if (!verificationId) return { verified: false, status: "PENDING" };
  const result = await request(`status?verification_id=${encodeURIComponent(verificationId)}`);
  const statusData = result.data || result;
  const status = String(statusData.status || "PENDING").toUpperCase();
  if (!isJoinDigiLockerVerified(statusData)) return { verified: false, status };
  if (!includeDetails) return { verified: true, status: "VERIFIED", verificationId };
  if (detailsCache?.verificationId === verificationId) {
    return { verified: true, status: "VERIFIED", verificationId, details: detailsCache.details };
  }
  const documentResult = await request(`document/AADHAAR?verification_id=${encodeURIComponent(verificationId)}`);
  const document = documentResult.data || documentResult;
  const documentStatus = String(document.status || "").toUpperCase();
  if (FAILED_STATUSES.includes(documentStatus) || !document.name) {
    throw new Error("DigiLocker has not returned a verified Aadhaar document. Please check again.");
  }
  const details = mapJoinDigiLockerDetails(document, statusData.user_details);
  detailsCache = { verificationId, details };
  // Cache only form fields in memory; omit the photo, XML URL and raw document.
  return { verified: true, status: "VERIFIED", verificationId, details };
};
