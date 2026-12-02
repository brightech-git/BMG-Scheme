import { expoApiFetch as fetch } from "../utils/ApiFetch";
import { readJsonResponse } from "../utils/ApiResponse";

export const parsePostalAreas = (result) => {
  const entry = Array.isArray(result) ? result[0] : null;
  if (entry?.Status !== "Success" || !Array.isArray(entry.PostOffice)) {
    throw new Error("No areas found for this PIN code. Please check the number.");
  }
  const areas = entry.PostOffice.filter((office) => office.Name).map((office, index) => ({
    value: String(index),
    label: office.Name,
    area: office.Name,
    city: office.Block && office.Block !== "NA" ? office.Block : "",
    state: office.State || "",
    country: office.Country || "",
  }));
  if (!areas.length) throw new Error("No areas found for this PIN code.");
  return areas;
};

export const lookupPostalAreas = async (pinCode, signal) => {
  if (!/^[1-9]\d{5}$/.test(pinCode)) throw new Error("Enter a valid 6-digit PIN code.");
  const response = await fetch(`https://api.postalpincode.in/pincode/${pinCode}`, {
    signal,
    headers: { Accept: "application/json" },
  });
  return parsePostalAreas(await readJsonResponse(response, "PIN code lookup"));
};
