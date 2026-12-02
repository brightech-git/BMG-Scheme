import { expoApiFetch as fetch } from "../utils/ApiFetch";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_BASE_URL_OLD } from "../Config/API";
import { readJsonResponse } from "../utils/ApiResponse";

export const isMemberKycComplete = (status) => {
  const value = status?.KYCUPDATION ?? status?.kycUpdation ?? status?.kycupdation;
  return ["Y", "YES", "1", "TRUE", "COMPLETE", "COMPLETED"].includes(String(value ?? "").trim().toUpperCase());
};

export const isInstallmentKycDue = (ctlText, installment) => {
  const text = String(ctlText ?? "").trim();
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(Number(text))) {
    throw new Error("Invalid KYC installment setting. Please contact support.");
  }
  if (!Number.isInteger(installment) || installment < 1) throw new Error("Invalid installment number.");
  return installment >= Math.max(1, Number(text));
};

export const getMemberPersonalInfo = (productData) =>
  productData?.personalInfo || productData?.accountDetails?.personalInfo || {};

export const getMemberPersonalId = (productData) => {
  const info = getMemberPersonalInfo(productData);
  return String(info.personalId ?? info.PERSONALID ?? productData?.personalId ?? productData?.PERSONALID ?? "").trim();
};

const memberKycRequest = async (personalId, path, method = "GET", body) => {
  if (!personalId) throw new Error("Member personal ID is missing. Please reopen your scheme.");
  const token = await AsyncStorage.getItem("authToken");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${API_BASE_URL_OLD}/member/${path}/${encodeURIComponent(personalId)}`, {
      method,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token.replace(/^Bearer\s+/i, "").trim()}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const result = await readJsonResponse(response, method === "PUT" ? "KYC update" : "KYC status");
    if (result?.success === false || String(result?.status).toLowerCase() === "error") {
      throw new Error(result.message || "Unable to complete the KYC request.");
    }
    return result?.data ?? result;
  } catch (error) {
    if (error?.code === "SESSION_EXPIRED") throw error;
    if (controller.signal.aborted) throw new Error("KYC request timed out. Please try again.");
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

export const getMemberKycStatus = async (personalId) => {
  const status = await memberKycRequest(personalId, "kyc-status");
  if (!status || typeof status !== "object" ||
      !["KYCUPDATION", "kycUpdation", "kycupdation"].some((key) => Object.prototype.hasOwnProperty.call(status, key))) {
    throw new Error("Server returned no KYC status. Please try again.");
  }
  return status;
};

export const PERSONAL_INFO_FIELDS = [
  "title", "initial", "sName", "doorNo", "address1", "address2", "area",
  "city", "state", "country", "pinCode", "mobile2", "email", "nomeni",
  "nomineeMobile", "nomineeRelationship", "nomAddr1", "nomAddr2", "nomCity",
  "nomState", "nomPincode", "nomCountry", "idProof", "idProofNo", "aadhaarMasked",
];

export const buildPersonalInfoUpdate = (form) => {
  const payload = Object.fromEntries(PERSONAL_INFO_FIELDS.map((key) => [key, String(form[key] ?? "").trim()]));
  payload.idProof = "AADHAAR";
  payload.idProofNo = payload.idProofNo.replace(/[\s-]/g, "");
  payload.aadhaarMasked = `XXXX-XXXX-${payload.idProofNo.slice(-4)}`;
  // The backend has no separate nominee door-number field.
  if (form.nomDoorNo?.trim()) {
    payload.nomAddr1 = `${form.nomDoorNo.trim()}, ${payload.nomAddr1}`;
  }
  // Local checksum and manual entry do not verify identity or phone ownership.
  payload.nomineeMobileVerified = false;
  payload.nomineeAadhaarVerified = false;
  return payload;
};

export const updateMemberKyc = (personalId, form) =>
  memberKycRequest(personalId, "details", "PUT", buildPersonalInfoUpdate(form));
