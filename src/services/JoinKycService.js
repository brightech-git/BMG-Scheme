import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_BASE_URL } from "../Config/API";
import { fetchWithTimeout } from "../utils/PaymentUtils";

export const requiresFullJoinKyc = (ctlText) => {
  if (ctlText === null || ctlText === undefined || String(ctlText).trim() === "") {
    throw new Error("Joining requirements are unavailable. Please try again.");
  }
  return ["0", "1"].includes(String(ctlText).trim());
};

export const getJoinKycRequirement = async () => {
  const token = await AsyncStorage.getItem("authToken");
  const response = await fetchWithTimeout(`${API_BASE_URL}/soft-control/KYCUPDATION`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token.replace(/^Bearer\s+/i, "").trim()}` } : {}),
    },
  }, 15000);
  if (!response.ok) throw new Error("Unable to load joining requirements. Please try again.");
  const result = await response.json();
  if (result.success !== true) {
    throw new Error(result.message || "Unable to load joining requirements. Please try again.");
  }
  return requiresFullJoinKyc(result.data?.ctlText);
};
