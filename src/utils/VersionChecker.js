import * as Application from "expo-application";
import { Platform } from "react-native";
import { getAppStatus } from "../services/DevelopmentService";
import { ENABLE_VERSION_CHECK } from "../Config/AppChecks";

const parseVersion = (value) => {
  if (typeof value !== "string" || !/^\d+(\.\d+)*$/.test(value.trim())) return null;
  return value.trim().split(".").map(Number);
};

// Startup supplies its status response; other callers fetch fresh API metadata.
const STORE_URLS = {
  android: "https://play.google.com/store/apps/details?id=com.bmg.bmgscheme",
  ios: "https://apps.apple.com/in/app/bmg-digi-scheme/id6755905380",
};

export const checkForAppUpdate = async (appStatus) => {
  if (!ENABLE_VERSION_CHECK) return null;
  if (Platform.OS !== "android" && Platform.OS !== "ios") return null;

  const status = appStatus ?? await getAppStatus();
  const latestVersionKey = Platform.OS === "ios" ? status?.iosAppversion ?? status?.appversion : status?.appversion;

  console.log("App version check:", {
    platform: Platform.OS,
    installedVersion: Application.nativeApplicationVersion,
    latestVersion: latestVersionKey,
  });

  const installed = parseVersion(Application.nativeApplicationVersion);
  const latest = parseVersion(latestVersionKey);

  if (!installed || !latest) {
    console.warn("Unable to check app updates: installed version or API appversion is invalid.");
    return null;
  }

  for (let i = 0; i < Math.max(installed.length, latest.length); i++) {
    if ((installed[i] || 0) > (latest[i] || 0)) return null;
    if ((installed[i] || 0) < (latest[i] || 0)) {
      return {
        forceUpdate: true,
        installedVersion: Application.nativeApplicationVersion,
        latestVersion: latestVersionKey.trim(),
        storeUrl: STORE_URLS[Platform.OS],
      };
    }
  }
  return null;
};
