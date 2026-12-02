import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from "react-native";
import CustomPicker from "../AddNewMember/CustomPicker";
import { styles } from "../AddNewMember/MemberStyles";
import { COLORS } from "../../utils/AppTheme";
import { lookupPostalAreas } from "../../services/PostalLookupService";

export const ADDRESS_KEYS = {
  member: { pin: "pinCode", area: "area", city: "city", state: "state", country: "country", door: "doorNo", address: "address1" },
  nominee: { pin: "nomPincode", area: "nomAddr2", city: "nomCity", state: "nomState", country: "nomCountry", door: "nomDoorNo", address: "nomAddr1" },
};

export default function KycAddressFields({ kind, form, errors, saving, updateField, updateAddress, inputRefs }) {
  const keys = ADDRESS_KEYS[kind];
  const pin = form[keys.pin];
  const [lookup, setLookup] = useState({ pin: "", areas: [], loading: false, error: "" });
  const [attempt, setAttempt] = useState(0);
  const latestForm = useRef(form);
  latestForm.current = form;

  useEffect(() => {
    if (!/^[1-9]\d{5}$/.test(pin || "")) {
      setLookup({ pin: "", areas: [], loading: false, error: "" });
      return;
    }
    let active = true;
    const controller = new AbortController();
    let timeout;
    setLookup({ pin, areas: [], loading: true, error: "" });
    const debounce = setTimeout(async () => {
      timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const areas = await lookupPostalAreas(pin, controller.signal);
        if (!active) return;
        setLookup({ pin, areas, loading: false, error: "" });
        // Restore an existing selected area only if it belongs to this PIN code.
        const existing = areas.find((area) => area.area === latestForm.current[keys.area]);
        if (existing) updateAddress(kind, existing);
      } catch (error) {
      if (error?.code === "SESSION_EXPIRED") return;
        if (active) setLookup({ pin, areas: [], loading: false, error: controller.signal.aborted ? "PIN code lookup timed out. Please retry." : error.message });
      } finally {
        clearTimeout(timeout);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(debounce);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [pin, attempt, kind, keys, updateAddress]);

  const input = (key, label, editable = true, numeric = false, required = true) => (
    <View style={styles.inputGroup}>
      <Text style={styles.label}>{label}{required ? " *" : " (Optional)"}</Text>
      <TextInput
        ref={(ref) => { inputRefs.current[key] = ref; }}
        accessibilityLabel={label}
        value={form[key] || ""}
        editable={editable && !saving}
        onChangeText={(value) => updateField(key, value)}
        keyboardType={numeric ? "number-pad" : "default"}
        maxLength={numeric ? 6 : undefined}
        style={[styles.input, errors[key] && styles.errorInput]}
        placeholder={editable ? `Enter ${label}` : "Select an area to fill automatically"}
        placeholderTextColor={COLORS.inputPlaceholder}
      />
      {!!errors[key] && <Text style={styles.errorText}>{errors[key]}</Text>}
    </View>
  );
  const currentAreas = lookup.pin === pin ? lookup.areas : [];
  const selected = currentAreas.find((area) => area.area === form[keys.area] && area.city === form[keys.city]);

  return (
    <>
      {input(keys.pin, "PIN Code", true, true)}
      {lookup.loading && <ActivityIndicator color={COLORS.primary} accessibilityLabel="Looking up PIN code" />}
      {!!lookup.error && <View>
        <Text accessibilityRole="alert" style={styles.errorText}>{lookup.error}</Text>
        <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={() => setAttempt((value) => value + 1)}>
          <Text style={styles.label}>Retry PIN Code Lookup</Text>
        </TouchableOpacity>
      </View>}
      <View style={styles.inputGroup}>
        <Text style={styles.label}>Area / Locality *</Text>
        <CustomPicker
          selectedValue={selected?.value || ""}
          items={currentAreas}
          placeholder="Select your area"
          enabled={!saving && !lookup.loading && currentAreas.length > 0}
          onValueChange={(value) => {
            const area = currentAreas.find((item) => item.value === value);
            if (area) updateAddress(kind, area);
          }}
        />
        {!!errors[keys.area] && <Text style={styles.errorText}>{errors[keys.area]}</Text>}
      </View>
      {input(keys.city, "City (Block)", false)}
      {input(keys.state, "State", false)}
      {input(keys.country, "Country", false)}
      {input(keys.door, "Door / Flat Number", true, false, kind === "member")}
      {input(keys.address, "Street / Address")}
      {kind === "member" && input("address2", "Additional Address", true, false, false)}
    </>
  );
}
