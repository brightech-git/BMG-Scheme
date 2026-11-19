// Read the body once so empty or invalid responses produce useful errors.
export const readJsonResponse = async (response, label) => {
  if (!response || response.status < 200 || response.status > 599) {
    throw new Error(`${label}: no valid HTTP response. Check the API connection.`);
  }
  if (!response.ok) {
    throw new Error(`${label}: server returned HTTP ${response.status}.`);
  }
  const body = await response.text();
  if (!body.trim()) {
    if (response.status === 204) return null;
    throw new Error(`${label}: server returned an empty response (HTTP ${response.status}).`);
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`${label}: server returned invalid JSON (HTTP ${response.status}).`);
  }
};
