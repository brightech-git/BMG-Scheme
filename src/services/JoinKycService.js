import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_BASE_URL } from "../Config/API";
import { fetchWithTimeout } from "../utils/PaymentUtils";
import { readJsonResponse } from "../utils/ApiResponse";

export const requiresFullJoinKyc = (ctlText) => {
  if (ctlText === null || ctlText === undefined || String(ctlText).trim() === "") {
    throw new Error("Joining requirements are unavailable. Please try again.");
  }
  return ["0", "1"].includes(String(ctlText).trim());
};

export const getKycControlText = async () => {
  const token = await AsyncStorage.getItem("authToken");
  const response = await fetchWithTimeout(`${API_BASE_URL}/soft-control/KYCUPDATION`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token.replace(/^Bearer\s+/i, "").trim()}` } : {}),
    },
  }, 15000);
  const result = await readJsonResponse(response, "KYC requirements");
  if (result?.success !== true) {
    throw new Error(result?.message || "Unable to load KYC requirements. Please try again.");
  }
  requiresFullJoinKyc(result.data?.ctlText); // Reject a missing/empty control.
  return String(result.data.ctlText).trim();
};

export const getJoinKycRequirement = async () =>
  requiresFullJoinKyc(await getKycControlText());
