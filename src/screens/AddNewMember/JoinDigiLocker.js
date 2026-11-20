import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState } from "react-native";
import { CommonActions } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import CommonHeader from "../../components/CommonHeader/CommonHeader";
import { COLORS } from "../../utils/AppTheme";
import { JOIN_DIGILOCKER_REDIRECT, verifyJoinDigiLocker } from "../../services/JoinDigiLockerService";

export default function JoinDigiLocker({ route, navigation }) {
  const { sessionId, returnKey, verification, includeDetails = false } = route.params || {};
  const [attempt, setAttempt] = useState(0);
  const active = useRef(true);
  const busy = useRef(false);
  const finished = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const exitWithMessage = useCallback((message) => {
    if (finished.current || !active.current) return;
    finished.current = true;
    navigation.goBack();
    Alert.alert("DigiLocker", message);
  }, [navigation]);

  const check = useCallback(async () => {
    if (!verification?.verificationId || busy.current || finished.current || AppState.currentState !== "active") return;
    busy.current = true;
    try {
      const result = await verifyJoinDigiLocker(verification.verificationId, { includeDetails });
      if (!active.current) return;
      if (result.verified) {
        finished.current = true;
        navigation.dispatch({
          ...CommonActions.setParams({ joinDigiLocker: { sessionId, verificationId: verification.verificationId } }),
          source: returnKey,
        });
        navigation.goBack();
      } else if (["FAILURE", "FAILED", "REJECTED", "EXPIRED", "CANCELLED", "CANCELED"].includes(result.status)) {
        exitWithMessage("Verification was not completed. Please retry from the joining form.");
      }
    } catch {
      // Temporary status failures must not interrupt the provider's page.
    } finally {
      busy.current = false;
      if (active.current) setAttempt((value) => value + 1);
    }
  }, [verification?.verificationId, includeDetails, sessionId, returnKey, navigation, exitWithMessage]);

  useEffect(() => {
    if (!verification?.verificationUrl || !verification?.verificationId) {
      exitWithMessage("Unable to open the verification link. Please retry from the joining form.");
      return;
    }
    if (attempt >= 100) {
      exitWithMessage("Verification is still pending. Please check again from the joining form.");
      return;
    }
    const timer = setTimeout(check, 5000);
    return () => clearTimeout(timer);
  }, [verification, attempt, check, exitWithMessage]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") check(); });
    return () => subscription.remove();
  }, [check]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.background }}>
      <CommonHeader title="DigiLocker" animated={false} onBackPress={() => navigation.goBack()} />
      {!!verification?.verificationUrl && (
        <WebView
          source={{ uri: verification.verificationUrl }}
          style={{ flex: 1 }}
          startInLoadingState
          renderLoading={() => <ActivityIndicator color={COLORS.primary} />}
          onError={() => exitWithMessage("Unable to load DigiLocker. Please check your connection and retry.")}
          onHttpError={() => exitWithMessage("DigiLocker could not load. Please retry from the joining form.")}
          onShouldStartLoadWithRequest={({ url }) => {
            if (url.replace(/\/$/, "") === JOIN_DIGILOCKER_REDIRECT) { check(); return false; }
            return true;
          }}
        />
      )}
    </SafeAreaView>
  );
}
