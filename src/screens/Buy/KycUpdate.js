import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import CommonHeader from "../../components/CommonHeader/CommonHeader";
import { COLORS } from "../../utils/AppTheme";
import { styles } from "../AddNewMember/MemberStyles";
import { validateAadhaar, validateEmail, validateMobile, validateName, validatePincode } from "../AddNewMember/Validations";
import { getMemberKycStatus, isMemberKycComplete, PERSONAL_INFO_FIELDS, updateMemberKyc } from "../../services/MemberKycService";

import KycAddressFields, { ADDRESS_KEYS } from "./KycAddressFields";

const SECTIONS = [
  { title: "Personal Details", fields: [
    ["title", "Title", true],
    ["email", "Email", true, "email-address"], ["mobile2", "Alternate Mobile", false, "phone-pad"],
  ] },
  { title: "Address", fields: [
    ["doorNo", "Door / Flat Number", true], ["address1", "Street / Address", true],
    ["address2", "Additional Address"], ["area", "Area / Locality", true],
    ["city", "City", true], ["state", "State", true], ["country", "Country", true],
    ["pinCode", "PIN Code", true, "number-pad"],
  ] },
  { title: "Aadhaar Details", fields: [
    ["idProofNo", "Aadhaar Number", true, "number-pad"],
  ] },
  { title: "Nominee Details", fields: [
    ["nomeni", "Nominee Name", true], ["nomineeMobile", "Nominee Mobile", true, "phone-pad"],
    ["nomineeRelationship", "Relationship", true],
  ] },
  { title: "Nominee Address", fields: [
    ["nomAddr1", "Nominee Address", true], ["nomAddr2", "Nominee Area", true],
    ["nomCity", "Nominee City", true], ["nomState", "Nominee State", true],
    ["nomPincode", "Nominee PIN Code", true, "number-pad"], ["nomCountry", "Nominee Country", true],
  ] },
];

export const validateKycUpdateForm = (form) => {
  const errors = {};
  for (const section of SECTIONS) {
    for (const [key, label, required] of section.fields) {
      if (required && !form[key]?.trim()) errors[key] = `${label} is required`;
    }
  }
  const checks = {
    email: validateEmail(form.email?.trim()),
    idProofNo: validateAadhaar(form.idProofNo || ""),
    pinCode: validatePincode(form.pinCode || ""),
    nomPincode: validatePincode(form.nomPincode || ""),
    nomeni: validateName(form.nomeni || ""),
    nomineeMobile: validateMobile(form.nomineeMobile || ""),
    ...(form.mobile2?.trim() ? { mobile2: validateMobile(form.mobile2.trim()) } : {}),
  };
  for (const [key, error] of Object.entries(checks)) {
    if (error) errors[key] = error;
  }
  return errors;
};

const createInitialForm = (personalInfo, memberName) => {
  const info = personalInfo || {};
  const entries = Object.entries(info);
  const form = Object.fromEntries(PERSONAL_INFO_FIELDS.map((key) => [
    key, String(entries.find(([name]) => name.toLowerCase() === key.toLowerCase())?.[1] ?? ""),
  ]));
  return {
    ...form,
    title: form.title || "Mr",
    initial: form.initial || memberName?.trim().charAt(0) || "",
    country: form.country || "India",
    nomCountry: form.nomCountry || "India",
    nomineeRelationship: form.nomineeRelationship || "Spouse",
    nomDoorNo: "",
    idProof: "AADHAAR",
    // A previously masked value cannot be checksum-validated; ask for full input.
    idProofNo: /^\d{12}$/.test(form.idProofNo.replace(/[\s-]/g, "")) ? form.idProofNo.replace(/[\s-]/g, "") : "",
  };
};

export default function KycUpdate({ route, navigation }) {
  const { personalId, personalInfo, memberName, memberMobile, installment } = route.params || {};
  const [form, setForm] = useState(() => createInitialForm(personalInfo, memberName));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [addressConfirmed, setAddressConfirmed] = useState({ member: false, nominee: false });
  const savingRef = useRef(false);
  const inputRefs = useRef({});

  const updateField = (key, value) => {
    if (savingRef.current) return;
    if (["mobile2", "nomineeMobile", "pinCode", "nomPincode", "idProofNo"].includes(key)) {
      const limit = key === "idProofNo" ? 12 : key.toLowerCase().includes("pin") ? 6 : 10;
      value = value.replace(/\D/g, "").slice(0, limit);
    }
    if (key === "pinCode" || key === "nomPincode") {
      const kind = key === "pinCode" ? "member" : "nominee";
      const keys = ADDRESS_KEYS[kind];
      setAddressConfirmed((previous) => ({ ...previous, [kind]: false }));
      setForm((previous) => ({
        ...previous, [key]: value,
        [keys.area]: "", [keys.city]: "", [keys.state]: "", [keys.country]: "",
      }));
    } else {
      setForm((previous) => ({ ...previous, [key]: value }));
    }
    setErrors((previous) => ({ ...previous, [key]: "" }));
    setSaveError("");
  };

  const updateAddress = useCallback((kind, area) => {
    if (savingRef.current) return;
    const keys = ADDRESS_KEYS[kind];
    const complete = !!(area.area && area.city && area.state && area.country);
    setForm((previous) => ({
      ...previous, [keys.area]: area.area, [keys.city]: area.city,
      [keys.state]: area.state, [keys.country]: area.country,
    }));
    setAddressConfirmed((previous) => ({ ...previous, [kind]: complete }));
    setErrors((previous) => ({
      ...previous,
      [keys.area]: complete ? "" : "This area has incomplete postal details. Please choose another area.",
      [keys.city]: "", [keys.state]: "", [keys.country]: "",
    }));
    setSaveError("");
  }, []);

  const save = async () => {
    if (savingRef.current) return;
    const nextErrors = validateKycUpdateForm(form);
    for (const kind of ["member", "nominee"]) {
      if (!addressConfirmed[kind]) nextErrors[ADDRESS_KEYS[kind].area] = "Look up the PIN code and select an area";
    }
    setErrors(nextErrors);
    const firstError = Object.keys(nextErrors)[0];
    if (firstError) {
      inputRefs.current[firstError]?.focus();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    try {
      await updateMemberKyc(personalId, form);
      const status = await getMemberKycStatus(personalId);
      if (!isMemberKycComplete(status)) {
        throw new Error("Your details were saved, but KYC is still incomplete on the server. Please check your details or contact support.");
      }
      Alert.alert("KYC Updated", "Your KYC is complete. Return to the payment page and tap Proceed to Pay to continue.", [
        { text: "Return to Payment", onPress: () => navigation.goBack() },
      ]);
    } catch (error) {
      if (error?.code === "SESSION_EXPIRED") return;
      setSaveError(error.message || "Unable to update KYC. Please try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.background }}>
      <CommonHeader title="Update KYC" animated={false} onBackPress={() => { if (!saving) navigation.goBack(); }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Complete Your Details</Text>
            <Text style={styles.optionalNote}>KYC is required before installment {installment}. Save your details to continue.</Text>
            <Text style={styles.label}>Member: {memberName || personalId}</Text>
            <Text style={styles.label}>Mobile: {memberMobile || "—"}</Text>
          </View>
          {SECTIONS.map((section) => (
            <View key={section.title} style={styles.section}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
              {["Address", "Nominee Address"].includes(section.title) ? (
                <KycAddressFields
                  kind={section.title === "Address" ? "member" : "nominee"}
                  form={form} errors={errors} saving={saving}
                  updateField={updateField} updateAddress={updateAddress} inputRefs={inputRefs}
                />
              ) : section.fields.map(([key, label, required, keyboardType]) => (
                <View key={key} style={styles.inputGroup}>
                  <Text style={styles.label}>{label}{required ? " *" : " (Optional)"}</Text>
                  <TextInput
                    ref={(ref) => { inputRefs.current[key] = ref; }}
                    accessibilityLabel={label}
                    style={[styles.input, errors[key] && styles.errorInput]}
                    value={form[key]}
                    onChangeText={(value) => updateField(key, value)}
                    editable={!saving}
                    keyboardType={keyboardType || "default"}
                    autoCapitalize={key === "email" ? "none" : "words"}
                    autoCorrect={key !== "email"}
                    placeholder={`Enter ${label}`}
                    placeholderTextColor={COLORS.inputPlaceholder}
                  />
                  {!!errors[key] && <Text style={styles.errorText}>{errors[key]}</Text>}
                </View>
              ))}
              {section.title === "Aadhaar Details" && <Text style={styles.optionalNote}>Aadhaar format and checksum are checked locally.</Text>}
            </View>
          ))}
          {!!saveError && <Text accessibilityRole="alert" style={styles.errorText}>{saveError}</Text>}
          <TouchableOpacity accessibilityRole="button" style={[styles.confirmBtn, saving && styles.confirmBtnDisabled]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color={COLORS.white} /> : <Text style={styles.confirmText}>{saveError ? "Retry Save" : "Save KYC Details"}</Text>}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
