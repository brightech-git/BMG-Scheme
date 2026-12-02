import { apiFetch as fetch } from "../../utils/ApiFetch";
import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  ActivityIndicator,
  Modal,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BottomTab } from "../../components";
import { COLORS } from "../../utils/AppTheme";
import { MaterialIcons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import {
  validateAadhaar,
  validatePAN,
  validateMobile,
  validateEmail,
  validatePincode,
  validateName,
  validateDOB,
  validateNomineeName,
  validateAddressField,
} from "./Validations";
import { styles } from "./MemberStyles";
import { API_BASE_URL } from "../../Config/API";

// helpers.js
export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const parseAddress = (address1, address2) => {
  return {
    doorNo: address1 || "",
    street: address2 || "",
    area: "",
  };
};

export const formatDateDisplay = (dateString) => {
  if (!dateString) return "";
  const [year, month, day] = dateString.split("-");
  return `${day}/${month}/${year}`;
};

export const formatDateForAPI = (dateString) => {
  if (!dateString) return "";
  const parts = dateString.split("-");
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return dateString;
};

export const extractAddressFromSplit = (splitAddress) => {
  if (!splitAddress) return "";

  const parts = [
    splitAddress.house || "",
    splitAddress.street || "",
    splitAddress.landmark || "",
    splitAddress.loc || "",
    splitAddress.vtc || splitAddress.village || "",
    splitAddress.po || "",
    splitAddress.subdist || "",
    splitAddress.dist || "",
    splitAddress.state || "",
    splitAddress.country || "",
    splitAddress.pincode || "",
  ].filter((part) => part.trim() !== "");

  return parts.join(", ");
};

export const formatGender = (genderChar) => {
  switch (genderChar?.toUpperCase()) {
    case "M":
      return "male";
    case "F":
      return "female";
    case "T":
      return "transgender";
    default:
      return "other";
  }
};

export const getMaskedAadhaar = (aadhaar) => {
  if (!aadhaar || aadhaar.length !== 12) return "";
  return `XXXX-XXXX-${aadhaar.substring(8)}`;
};

export const extractLast4FromMaskedAadhaar = (maskedAadhaar) => {
  if (!maskedAadhaar) return "";
  const match = maskedAadhaar.match(/(\d{4})$/);
  return match ? match[1] : "";
};

export const extractLast4FromAadhaar = (aadhaar) => {
  if (!aadhaar) return "";
  const cleanAadhaar = aadhaar.replace(/\s/g, "");
  if (cleanAadhaar.length >= 4) {
    return cleanAadhaar.substring(cleanAadhaar.length - 4);
  }
  return "";
};

export const getInitial = (name) => {
  if (!name || name.trim().length === 0) return "";
  return name.trim().charAt(0).toUpperCase();
};

export const hasVerifiedJoinAadhaar = (value, details, status) => {
  const normalize = (text) => String(text || "").replace(/[\s-]/g, "").toUpperCase();
  return status === "completed" && !!details?.maskedAadhaar &&
    normalize(value) === normalize(details.maskedAadhaar);
};

const INITIAL_FORM = {
  name: "",
  mobile: "",
  email: "",
  dateOfBirth: "",
  maritalStatus: "",
  anniversaryDate: "",
  doorNo: "",
  street: "",
  area: "",
  pincode: "",
  city: "",
  state: "",
  nomeni: "",
  mobile2: "",
  panNumber: "",
  aadharNumber: "",
  nomineeAadhaarNumber: "",
  nomineeName: "",
  nomineeDOB: "",
  nomineeGender: "",
  nomineeAddress: "",
  nomineeCareOf: "",
  nomineeYearOfBirth: "",
  nomineeRelationship: "Spouse",
  nomAddr1: "",
  nomAddr2: "",
  nomCity: "",
  nomState: "",
  nomPincode: "",
  nomCountry: "India",
  selectedSchemeId: null,
  selectedSchemeName: "",
};

const MemberDetailsPage = ({
  onNext,
  onBack,
  validationErrors,
  setValidationErrors,
  initialSchemeId,
  initialSchemeName,
  requireFullKyc = true,
  requireDigiLocker = true,
  joinKycStatus = "pending",
  joinKycDetails = null,
  onVerifyJoinKyc,
}) => {
  // Refs
  const scrollViewRef = useRef(null);
  const inputRefs = useRef({});
  const navigation = useNavigation();

  // States
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [activeInput, setActiveInput] = useState(null);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [loading, setLoading] = useState(false);
  const [selectedScheme, setSelectedScheme] = useState({
    id: initialSchemeId || null,
    name: initialSchemeName || "Select a Scheme",
  });
  const [showDatePicker, setShowDatePicker] = useState(null);
  const [selectedDate, setSelectedDate] = useState({
    day: "01",
    month: "01",
    year: "1990",
  });
  const [userData, setUserData] = useState(null);
  const [apiLoading, setApiLoading] = useState(true);
  const [userId, setUserId] = useState(null);

  useEffect(() => {
    if (!requireFullKyc || joinKycStatus !== "completed" || !joinKycDetails || apiLoading) return;
    const updates = {};
    for (const field of ["name", "dateOfBirth", "doorNo", "street", "area", "pincode", "city", "state"]) {
      if (joinKycDetails[field]) updates[field] = joinKycDetails[field];
    }
    if (joinKycDetails.maskedAadhaar) updates.aadharNumber = joinKycDetails.maskedAadhaar;
    setFormData((previous) => ({ ...previous, ...updates }));
    setValidationErrors((previous) => {
      const next = { ...previous };
      for (const field of Object.keys(updates)) delete next[field];
      return next;
    });
    if (/^\d{4}-\d{2}-\d{2}$/.test(joinKycDetails.dateOfBirth || "")) {
      const [year, month, day] = joinKycDetails.dateOfBirth.split("-");
      setSelectedDate({ year, month, day });
    }
  }, [requireFullKyc, joinKycStatus, joinKycDetails, apiLoading, setValidationErrors]);

  useEffect(() => {
    (async () => {
      const storedUserId = await AsyncStorage.getItem("userId");
      setUserId(storedUserId);
    })();
  }, []);

  const currentYear = new Date().getFullYear();
  const { days, months, years } = useMemo(
    () => ({
      days: Array.from({ length: 31 }, (_, i) =>
        (i + 1).toString().padStart(2, "0"),
      ),
      months: Array.from({ length: 12 }, (_, i) =>
        (i + 1).toString().padStart(2, "0"),
      ),
      years: Array.from({ length: currentYear - 1900 + 1 }, (_, i) =>
        (currentYear - i).toString(),
      ),
    }),
    [currentYear],
  );

  useEffect(() => {
    const fetchUserData = async () => {
      try {
        const currentUserId = await AsyncStorage.getItem("userId");

        if (!currentUserId) {
          Alert.alert(
            "Registration Required",
            "Please complete your KYC registration first.",
            [
              {
                text: "Register Now",
                onPress: () => {
                  navigation.navigate("MemberDetailsPage");
                },
              },
            ],
          );
          setApiLoading(false);
          return;
        }

        setApiLoading(true);
        const response = await fetch(`${API_BASE_URL}/user/${currentUserId}`);

        if (!response.ok) {
          if (response.status === 404) {
            Alert.alert(
              "User Not Found",
              "Your profile was not found. Please complete your KYC registration.",
              [
                {
                  text: "Register Now",
                  onPress: () => {
                    AsyncStorage.removeItem("userId");
                    navigation.navigate("UserRegisterForm");
                  },
                },
              ],
            );
            setApiLoading(false);
            return;
          }
          throw new Error(`API error: ${response.status}`);
        }

        const data = await response.json();

        if (!data || Object.keys(data).length === 0 || !data.id) {
          Alert.alert(
            "Incomplete Profile",
            "Your profile is incomplete. Please complete your KYC registration.",
            [
              {
                text: "Complete Registration",
                onPress: () => {
                  navigation.navigate("UserRegisterForm");
                },
              },
            ],
          );
          setApiLoading(false);
          return;
        }

        setUserData(data);

        {
          const addressParts = parseAddress(data.address1, data.address2);

          const updatedForm = {
            name: data.username || "",
            mobile: data.contactNumber || "",
            email: data.email || "",
            dateOfBirth: data.dateOfBirth || "",
            pincode: data.pincode || "",
            city: data.city || "",
            state: data.state || "",
            doorNo: addressParts.doorNo || "",
            street: addressParts.street || "",
            area: data.city || "",
            aadharNumber: "",
          };

          setFormData((prev) => ({ ...prev, ...updatedForm }));

          if (data.dateOfBirth) {
            const [year, month, day] = data.dateOfBirth.split("-");
            setSelectedDate({ day, month, year });
          }
        }
      } catch (error) {
    if (error?.code === "SESSION_EXPIRED") return;
        console.error("Error fetching user data:", error);

        if (error.message.includes("Network request failed")) {
          Alert.alert(
            "Network Error",
            "Unable to connect to server. Please check your internet connection.",
            [
              {
                text: "Try Again",
                onPress: () => fetchUserData(),
              },
              {
                text: "Register Offline",
                onPress: () => {
                  navigation.navigate("UserRegisterPage");
                },
              },
            ],
          );
        } else {
          Alert.alert(
            "Registration Required",
            "Unable to load your profile. Please complete your KYC registration first.",
            [
              {
                text: "Register Now",
                onPress: () => {
                  navigation.navigate("UserRegisterForm");
                },
              },
            ],
          );
        }
      } finally {
        setApiLoading(false);
      }
    };

    fetchUserData();
  }, [userId, navigation]);

  const getUserDataForStorage = useCallback(() => {
    return {
      name: formData.name,
      mobile: formData.mobile,
      email: formData.email,
      dateOfBirth: formData.dateOfBirth,
      maritalStatus: formData.maritalStatus,
      anniversaryDate: formData.anniversaryDate,
      doorNo: formData.doorNo,
      street: formData.street,
      area: formData.area,
      pincode: formData.pincode,
      city: formData.city,
      state: formData.state,
      panNumber: formData.panNumber,
      aadharNumber: formData.aadharNumber,
      selectedSchemeId: selectedScheme.id,
      selectedSchemeName: selectedScheme.name,
    };
  }, [formData, selectedScheme]);

  useEffect(() => {
    if (apiLoading) return;

    const saveUserData = async () => {
      const userDataToSave = getUserDataForStorage();

      try {
        await AsyncStorage.setItem(
          "digigoldUserData",
          JSON.stringify(userDataToSave),
        );
      } catch (error) {
    if (error?.code === "SESSION_EXPIRED") return;
        console.error("Save error:", error);
      }
    };

    saveUserData();
  }, [getUserDataForStorage, apiLoading]);

  useEffect(() => {
    if (apiLoading) return;

    const loadInitialData = async () => {
      try {
        const [savedUserData, savedMemberForm, email, username] =
          await Promise.all([
            AsyncStorage.getItem("digigoldUserData"),
            AsyncStorage.getItem("digigoldMemberForm"),
            AsyncStorage.getItem("userEmail"),
            AsyncStorage.getItem("username"),
          ]);

        const userDataFromStorage = savedUserData
          ? JSON.parse(savedUserData)
          : {};
        const memberForm = savedMemberForm ? JSON.parse(savedMemberForm) : {};

        setFormData((prev) => ({
          ...prev,
          email: prev.email || email || userDataFromStorage.email || "",
          name: prev.name || username || userDataFromStorage.name || "",
          maritalStatus:
            memberForm.maritalStatus ||
            userDataFromStorage.maritalStatus ||
            prev.maritalStatus ||
            "",
          anniversaryDate:
            memberForm.anniversaryDate ||
            userDataFromStorage.anniversaryDate ||
            prev.anniversaryDate ||
            "",
          panNumber:
            memberForm.panNumber ||
            userDataFromStorage.panNumber ||
            prev.panNumber ||
            "",
          // Restore nominee fields from saved form
          nomeni: memberForm.nomeni || prev.nomeni || "",
          mobile2: memberForm.mobile2 || prev.mobile2 || "",
          nomineeAadhaarNumber:
            memberForm.nomineeAadhaarNumber || prev.nomineeAadhaarNumber || "",
          // nomineeName: memberForm.nomineeName || prev.nomineeName || "",
          nomineeDOB: memberForm.nomineeDOB || prev.nomineeDOB || "",
          nomineeGender: memberForm.nomineeGender || prev.nomineeGender || "",
          nomineeAddress:
            memberForm.nomineeAddress || prev.nomineeAddress || "",
          nomineeCareOf: memberForm.nomineeCareOf || prev.nomineeCareOf || "",
          nomineeYearOfBirth:
            memberForm.nomineeYearOfBirth || prev.nomineeYearOfBirth || "",
          nomineeRelationship:
            memberForm.nomineeRelationship ||
            prev.nomineeRelationship ||
            "Spouse",
          nomAddr1: memberForm.nomAddr1 || prev.nomAddr1 || "",
          nomAddr2: memberForm.nomAddr2 || prev.nomAddr2 || "",
          nomCity: memberForm.nomCity || prev.nomCity || "",
          nomState: memberForm.nomState || prev.nomState || "",
          nomPincode: memberForm.nomPincode || prev.nomPincode || "",
          nomCountry: memberForm.nomCountry || prev.nomCountry || "India",
          selectedSchemeId:
            initialSchemeId || memberForm.selectedSchemeId || null,
          selectedSchemeName:
            initialSchemeName || memberForm.selectedSchemeName || "",
        }));

        if (initialSchemeId || memberForm.selectedSchemeId) {
          setSelectedScheme({
            id: initialSchemeId || memberForm.selectedSchemeId,
            name:
              initialSchemeName ||
              memberForm.selectedSchemeName ||
              "Select a Scheme",
          });
        }
      } catch (error) {
    if (error?.code === "SESSION_EXPIRED") return;
        console.error("Load error:", error);
      }
    };

    loadInitialData();
  }, [apiLoading, initialSchemeId, initialSchemeName, userData]);

  useEffect(() => {
    if (apiLoading) return;

    const saveFormData = async () => {
      const dataToSave = {
        ...formData,
        selectedSchemeId: selectedScheme.id,
        selectedSchemeName: selectedScheme.name,
      };

      try {
        await AsyncStorage.setItem(
          "digigoldMemberForm",
          JSON.stringify(dataToSave),
        );
      } catch (error) {
    if (error?.code === "SESSION_EXPIRED") return;
        console.error("Save error:", error);
      }
    };

    saveFormData();
  }, [formData, selectedScheme, apiLoading]);

  useEffect(() => {
    const keyboardDidShow = (e) => {
      setKeyboardHeight(e.endCoordinates.height);
      if (activeInput && inputRefs.current[activeInput]) {
        setTimeout(() => {
          inputRefs.current[activeInput].measureLayout(
            scrollViewRef.current,
            (x, y) => {
              scrollViewRef.current?.scrollTo({ y: y - 80, animated: true });
            },
          );
        }, 100);
      }
    };

    const keyboardDidHide = () => setKeyboardHeight(0);

    const showSubscription = Keyboard.addListener(
      "keyboardDidShow",
      keyboardDidShow,
    );
    const hideSubscription = Keyboard.addListener(
      "keyboardDidHide",
      keyboardDidHide,
    );

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [activeInput]);

  useEffect(() => {
    if (formData.pincode.length !== 6) {
      setFormData((prev) => ({ ...prev, city: "", state: "" }));
      return;
    }

    const fetchLocation = async () => {
      try {
        const response = await fetch(
          `https://api.postalpincode.in/pincode/${formData.pincode}`,
        );
        const data = await response.json();

        if (data[0]?.Status === "Success") {
          const district = data[0].PostOffice[0].District || "";
          const state = data[0].PostOffice[0].State || "";

          setFormData((prev) => ({
            ...prev,
            city: district,
            state: state,
          }));
        } else {
          setFormData((prev) => ({ ...prev, city: "", state: "" }));
        }
      } catch (error) {
    if (error?.code === "SESSION_EXPIRED") return;
        console.error("Pincode fetch error:", error);
      }
    };

    const debounceTimer = setTimeout(fetchLocation, 500);
    return () => clearTimeout(debounceTimer);
  }, [formData.pincode]);

  const updateField = useCallback(
    (field, value) => {
      if (field === "mobile" && userData?.contactNumber) return;
      setFormData((prev) => ({ ...prev, [field]: value }));
      if (field === "aadharNumber" || field === "nomineeAadhaarNumber") {
        const error = validateAadhaar(value);
        setValidationErrors((prev) => ({
          ...prev,
          [field]: value.replace(/\s/g, "").length === 12 ? error : "",
        }));
      } else {
        setValidationErrors((prev) => ({ ...prev, [field]: "" }));
      }
    },
    [userData, setValidationErrors],
  );

  const handleMobile = useCallback(
    (text) => {
      if (userData?.contactNumber) return;
      updateField("mobile", text.replace(/\D/g, ""));
    },
    [updateField, userData],
  );

  const handleNomineeMobile = useCallback(
    (text) => updateField("mobile2", text.replace(/\D/g, "")),
    [updateField],
  );

  const handlePincode = useCallback(
    (text) => updateField("pincode", text.replace(/\D/g, "")),
    [updateField],
  );

  const handlePan = useCallback(
    (text) =>
      updateField("panNumber", text.replace(/[^A-Za-z0-9]/g, "").toUpperCase()),
    [updateField],
  );

  const handleAadhar = useCallback(
    (text) => {
      const cleanValue = text.replace(/\D/g, "");
      let formattedValue = cleanValue;
      if (cleanValue.length > 8) {
        formattedValue = `${cleanValue.slice(0, 4)} ${cleanValue.slice(
          4,
          8,
        )} ${cleanValue.slice(8, 12)}`;
      } else if (cleanValue.length > 4) {
        formattedValue = `${cleanValue.slice(0, 4)} ${cleanValue.slice(4)}`;
      }
      updateField("aadharNumber", formattedValue.trim());
    },
    [updateField, userData],
  );

  const handleNomineeAadhaar = useCallback(
    (text) => {
      const cleanValue = text.replace(/\D/g, "");
      let formattedValue = cleanValue;
      if (cleanValue.length > 8) {
        formattedValue = `${cleanValue.slice(0, 4)} ${cleanValue.slice(
          4,
          8,
        )} ${cleanValue.slice(8, 12)}`;
      } else if (cleanValue.length > 4) {
        formattedValue = `${cleanValue.slice(0, 4)} ${cleanValue.slice(4)}`;
      }
      updateField("nomineeAadhaarNumber", formattedValue.trim());
    },
    [updateField],
  );

  const openDatePicker = useCallback(
    (type) => {
      if (type === "dob" && formData.dateOfBirth) {
        const [year, month, day] = formData.dateOfBirth.split("-");
        setSelectedDate({ day, month, year });
      } else if (type === "anniversary" && formData.anniversaryDate) {
        const [year, month, day] = formData.anniversaryDate.split("-");
        setSelectedDate({ day, month, year });
      } else {
        setSelectedDate({ day: "", month: "", year: "" });
      }
      setShowDatePicker(type);
    },
    [formData.dateOfBirth, formData.anniversaryDate],
  );

  const handleDateConfirm = useCallback(() => {
    if (!selectedDate.day || !selectedDate.month || !selectedDate.year) {
      Alert.alert("Error", "Please select a valid date");
      return;
    }

    const formattedDate = `${selectedDate.year}-${selectedDate.month}-${selectedDate.day}`;

    if (showDatePicker === "dob") {
      updateField("dateOfBirth", formattedDate);
    } else if (showDatePicker === "anniversary") {
      updateField("anniversaryDate", formattedDate);
    }

    setShowDatePicker(null);
  }, [selectedDate, showDatePicker, updateField]);

  const handleMaritalStatus = useCallback(
    (status) => {
      updateField("maritalStatus", status);
      if (status === "unmarried") {
        updateField("anniversaryDate", "");
      }
    },
    [updateField],
  );

  const validate = useCallback((d = {}) => {
    const errors = {};

    if (!d || typeof d !== "object") {
      errors.form = "Form data missing";
      return errors;
    }

    // Name
    const nameErr = validateName(d.name || "");
    if (nameErr) errors.name = nameErr;

    if (!requireFullKyc) {
      const mobileErr = validateMobile(d.mobile || "");
      if (mobileErr) errors.mobile = mobileErr;
      const emailErr = d.email?.trim() ? validateEmail(d.email.trim()) : "Email is required";
      if (emailErr) errors.email = emailErr;
      return errors;
    }

    // Date of Birth
    const dobErr = validateDOB(d.dateOfBirth || "");
    if (dobErr) errors.dateOfBirth = dobErr;

    // Marital Status
    if (!d.maritalStatus) errors.maritalStatus = "Marital Status is required";

    // Anniversary
    if (d.maritalStatus === "married" && !d.anniversaryDate?.trim()) {
      errors.anniversaryDate = "Anniversary Date is required";
    } else if (d.maritalStatus === "married" && d.anniversaryDate) {
      const anniversaryDate = new Date(d.anniversaryDate);
      const today = new Date();
      if (anniversaryDate > today) {
        errors.anniversaryDate = "Anniversary cannot be in the future";
      }
    }

    // Mobile
    if (!d.mobile?.trim()) {
      errors.mobile = "Mobile Number is required";
    } else {
      const mobileErr = validateMobile(d.mobile || "");
      if (mobileErr) errors.mobile = mobileErr;
    }

    // Email (optional)
    if (d.email?.trim()) {
      const emailErr = validateEmail(d.email);
      if (emailErr) errors.email = emailErr;
    }

    // Address
    const doorNoErr = validateAddressField(d.doorNo || "", "Door No.");
    if (doorNoErr) errors.doorNo = doorNoErr;

    const streetErr = validateAddressField(d.street || "", "Street");
    if (streetErr) errors.street = streetErr;

    const areaErr = validateAddressField(d.area || "", "Area/Locality");
    if (areaErr) errors.area = areaErr;

    const pinErr = validatePincode(d.pincode || "");
    if (pinErr) errors.pincode = pinErr;

    if (!d.city?.trim()) errors.city = "City is required";
    if (!d.state?.trim()) errors.state = "State is required";

    // Nominee
    const nomineeErr = validateNomineeName(d.nomeni || "");
    if (nomineeErr) errors.nomeni = nomineeErr;

    const nomMobileErr = validateMobile(d.mobile2 || "");
    if (nomMobileErr) errors.mobile2 = nomMobileErr;

    // Nominee Aadhaar validation
    if (!d.nomineeAadhaarNumber?.trim()) {
      errors.nomineeAadhaarNumber = "Nominee Aadhaar Number is required";
    } else {
      const nomineeAadhaarErr = validateAadhaar(
        d.nomineeAadhaarNumber.replace(/\s/g, "") || "",
      );
      if (nomineeAadhaarErr) {
        errors.nomineeAadhaarNumber = nomineeAadhaarErr;
      } else if (
        d.aadharNumber?.replace(/[\s-]/g, "") ===
        d.nomineeAadhaarNumber.replace(/[\s-]/g, "")
      ) {
        errors.nomineeAadhaarNumber =
          "Nominee Aadhaar must be different from your Aadhaar number";
      }
    }

    // PAN (optional)
    if (d.panNumber?.trim()) {
      const panErr = validatePAN(d.panNumber);
      if (panErr) errors.panNumber = panErr;
    }

    if (!hasVerifiedJoinAadhaar(d.aadharNumber, joinKycDetails, joinKycStatus)) {
      const aadhaarErr = validateAadhaar(d.aadharNumber || "");
      if (aadhaarErr) errors.aadharNumber = aadhaarErr;
    }

    return errors;
  }, [requireFullKyc, joinKycDetails, joinKycStatus]);

  const handleNext = useCallback(() => {
    if (requireDigiLocker && joinKycStatus !== "completed") {
      Alert.alert("KYC Pending", "Please complete DigiLocker verification before continuing.");
      return;
    }
    const errors = validate(formData);
    setValidationErrors(errors);

    if (Object.keys(errors).length === 0 && selectedScheme.id) {
      const transformedData = requireFullKyc ? {
        title: "Mr",
        initial: getInitial(formData.name),
        pName: formData.name.trim(),
        sName: "",
        mobile: formData.mobile,
        email: formData.email.trim(),
        dateOfBirth: formData.dateOfBirth,
        maritalStatus: formData.maritalStatus,
        anniversaryDate: formData.anniversaryDate,

        doorNo: formData.doorNo.trim(),
        address1: formData.street.trim(),
        address2: formData.area.trim(),
        area: formData.area.trim(),
        city: formData.city.trim(),
        pinCode: formData.pincode,
        state: formData.state.trim(),
        country: "India",

        panno: formData.panNumber,
        idProof: "Aadhaar",
        idProofNo: formData.aadharNumber.replace(/\s|-/g, ""),
        nomeni: formData.nomeni.trim(),
        mobile2: formData.mobile2,
        nomineeAadhaarNumber: formData.nomineeAadhaarNumber.replace(/\s/g, ""),

        // nomineeName: formData.nomineeName || formData.nomeni.trim(),
        nomineeDOB: formData.nomineeDOB,
        nomineeGender: formData.nomineeGender,
        nomineeAddress: formData.nomineeAddress,
        nomineeCareOf: formData.nomineeCareOf,
        nomineeYearOfBirth: formData.nomineeYearOfBirth,
        nomineeRelationship: formData.nomineeRelationship || "Spouse",
        nomAddr1: formData.nomAddr1,
        nomAddr2: formData.nomAddr2,
        nomCity: formData.nomCity,
        nomState: formData.nomState,
        nomPincode: formData.nomPincode,
        nomCountry: formData.nomCountry || "India",

        selectedSchemeId: selectedScheme.id,
        selectedSchemeName: selectedScheme.name,

        mobileVerified: true,
        aadhaarVerified: hasVerifiedJoinAadhaar(formData.aadharNumber, joinKycDetails, joinKycStatus),
        nomineeMobileVerified: !!formData.mobile2,
        nomineeAadhaarVerified: false,

        aadhaarMasked: hasVerifiedJoinAadhaar(formData.aadharNumber, joinKycDetails, joinKycStatus) ? joinKycDetails.maskedAadhaar : getMaskedAadhaar(
          formData.aadharNumber.replace(/\s/g, ""),
        ),

        userId: userData?.id,
        apiUsername: userData?.username,
        apiEmail: userData?.email,
        apiContactNumber: userData?.contactNumber,
      } : {
        pName: formData.name.trim(),
        email: formData.email.trim(),
        mobile: formData.mobile,
        selectedSchemeId: selectedScheme.id,
        selectedSchemeName: selectedScheme.name,
      };

      if (onNext && typeof onNext === "function") {
        onNext(transformedData);
      }

      return;
    }

    const firstError = Object.keys(errors)[0];
    if (firstError && inputRefs.current[firstError]) {
      try {
        inputRefs.current[firstError].measure((x, y, w, h, px, py) => {
          scrollViewRef.current?.scrollTo({ y: py - 100, animated: true });
          inputRefs.current[firstError]?.focus?.();
        });
      } catch (error) {
    if (error?.code === "SESSION_EXPIRED") return;
        // Ignore focus errors for read-only fields
      }
    }

    if (!selectedScheme.id) {
      Alert.alert("Scheme Required", "Please select a scheme to continue.");
    } else {
      Alert.alert("Incomplete Form", "Please fix the highlighted fields.");
    }
  }, [
    formData,
    validate,
    requireFullKyc,
    selectedScheme,
    userData,
    setValidationErrors,
    onNext,
    joinKycStatus,
    requireDigiLocker,
    joinKycDetails,
  ]);

  const clearSavedData = useCallback(async () => {
    try {
      await Promise.all([
        AsyncStorage.removeItem("digigoldUserData"),
        AsyncStorage.removeItem("digigoldMemberForm"),
      ]);

      if (userData) {
        setFormData({
          ...INITIAL_FORM,
          name: userData.username || "",
          mobile: userData.contactNumber || "",
          email: userData.email || "",
          dateOfBirth: userData.dateOfBirth || "",
          pincode: userData.pincode || "",
          city: userData.city || "",
          state: userData.state || "",
          aadharNumber: "",
          doorNo: userData.address1 || "",
          street: userData.address2 || "",
          area: userData.city || "",
        });
      } else {
        setFormData(INITIAL_FORM);
      }
      setSelectedScheme({
        id: initialSchemeId || null,
        name: initialSchemeName || "Select a Scheme",
      });

      setValidationErrors({});

      Alert.alert("Cleared", "All form data has been reset.");
    } catch (error) {
    if (error?.code === "SESSION_EXPIRED") return;
      console.error("Clear data error:", error);
      Alert.alert("Error", "Failed to clear data");
    }
  }, [initialSchemeId, initialSchemeName, setValidationErrors, userData]);

  const renderCustomPicker = useCallback(
    () => (
      <View style={styles.pickerContainer}>
        {[
          { label: "Day", data: days, key: "day" },
          { label: "Month", data: months, key: "month", isMonth: true },
          { label: "Year", data: years, key: "year" },
        ].map(({ label, data, key, isMonth }) => (
          <View key={key} style={styles.pickerColumn}>
            <Text style={styles.pickerLabel}>{label}</Text>
            <ScrollView
              style={styles.pickerScrollView}
              showsVerticalScrollIndicator={false}
            >
              {data.map((item) => (
                <TouchableOpacity
                  key={item}
                  style={[
                    styles.pickerItem,
                    selectedDate[key] === item && styles.pickerItemSelected,
                  ]}
                  onPress={() =>
                    setSelectedDate((prev) => ({ ...prev, [key]: item }))
                  }
                >
                  <Text
                    style={[
                      styles.pickerItemText,
                      selectedDate[key] === item &&
                        styles.pickerItemTextSelected,
                    ]}
                  >
                    {isMonth ? MONTHS[parseInt(item) - 1] : item}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        ))}
      </View>
    ),
    [days, months, years, selectedDate],
  );

  const renderInput = useCallback(
    (field, label, handler, isRequired = true, editable = true) => (
      <View style={styles.inputGroup}>
        <Text style={styles.label}>
          {label} {isRequired ? "*" : ""}
        </Text>
        <TextInput
          style={[styles.input, validationErrors[field] && styles.errorInput]}
          value={formData[field] || ""}
          onChangeText={handler || ((text) => updateField(field, text))}
          onFocus={() => setActiveInput(field)}
          ref={(ref) => (inputRefs.current[field] = ref)}
          placeholder={`Enter ${label}`}
          placeholderTextColor={COLORS.inputPlaceholder}
          editable={editable}
        />

        {validationErrors[field] && (
          <Text style={styles.errorText}>{validationErrors[field]}</Text>
        )}
      </View>
    ),
    [formData, validationErrors, updateField],
  );

  if (apiLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>
          {userData
            ? "Loading your profile data..."
            : "Checking your profile..."}
        </Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={styles.container}
    >
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: keyboardHeight || 40 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack} style={styles.backBtn}>
            <MaterialIcons name="arrow-back" size={24} color={COLORS.white} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{requireFullKyc ? "Confirm Your KYC Details" : "Confirm Your Details"}</Text>
          <Text style={styles.headerSubtitle}>To Join Our Schemes</Text>
          <TouchableOpacity onPress={clearSavedData} style={styles.clearBtn}>
            <MaterialIcons name="delete" size={22} color={COLORS.white} />
          </TouchableOpacity>
        </View>

        {/* Basic Details Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Basic Details</Text>

          {/* Name */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Name *</Text>
            <TextInput
              style={[styles.input, validationErrors.name && styles.errorInput]}
              value={formData.name}
              onChangeText={(text) => updateField("name", text)}
              onFocus={() => setActiveInput("name")}
              ref={(ref) => (inputRefs.current.name = ref)}
              placeholder="Enter Name"
              placeholderTextColor={COLORS.inputPlaceholder}
              editable={true}
            />
            {validationErrors.name && (
              <Text style={styles.errorText}>{validationErrors.name}</Text>
            )}
          </View>

          {requireFullKyc && (<>
          {/* Date of Birth */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Date of Birth *</Text>
            <TouchableOpacity
              style={[
                styles.input1,
                validationErrors.dateOfBirth && styles.errorInput,
              ]}
              onPress={() => openDatePicker("dob")}
              disabled={!!userData?.dateOfBirth}
            >
              <Text
                style={
                  formData.dateOfBirth || userData?.dateOfBirth
                    ? styles.dateText
                    : styles.placeholderText
                }
              >
                {formData.dateOfBirth || userData?.dateOfBirth
                  ? formatDateDisplay(
                      formData.dateOfBirth || userData.dateOfBirth,
                    )
                  : "Select Date of Birth"}
              </Text>
              {!userData?.dateOfBirth && (
                <MaterialIcons
                  name="calendar-today"
                  size={20}
                  color={COLORS.textSecondary}
                  style={styles.dateIcon}
                />
              )}
            </TouchableOpacity>
            {validationErrors.dateOfBirth && (
              <Text style={styles.errorText}>
                {validationErrors.dateOfBirth}
              </Text>
            )}
          </View>

          {/* Marital Status */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Marital Status *</Text>
            <View style={styles.checkboxContainer}>
              {["married", "unmarried"].map((status) => (
                <TouchableOpacity
                  key={status}
                  style={[
                    styles.checkbox,
                    formData.maritalStatus === status &&
                      styles.checkboxSelected,
                  ]}
                  onPress={() => handleMaritalStatus(status)}
                >
                  <Text
                    style={[
                      styles.checkboxText,
                      formData.maritalStatus === status &&
                        styles.checkboxTextSelected,
                    ]}
                  >
                    {status.charAt(0).toUpperCase() + status.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {validationErrors.maritalStatus && (
              <Text style={styles.errorText}>
                {validationErrors.maritalStatus}
              </Text>
            )}
          </View>

          {/* Anniversary Date (if married) */}
          {formData.maritalStatus === "married" && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Anniversary Date *</Text>
              <TouchableOpacity
                style={[
                  styles.input1,
                  validationErrors.anniversaryDate && styles.errorInput,
                ]}
                onPress={() => openDatePicker("anniversary")}
              >
                <Text
                  style={
                    formData.anniversaryDate
                      ? styles.dateText
                      : styles.placeholderText
                  }
                >
                  {formData.anniversaryDate
                    ? formatDateDisplay(formData.anniversaryDate)
                    : "Select Anniversary Date"}
                </Text>
                <MaterialIcons
                  name="event"
                  size={20}
                  color={COLORS.textSecondary}
                  style={styles.dateIcon}
                />
              </TouchableOpacity>
              {validationErrors.anniversaryDate && (
                <Text style={styles.errorText}>
                  {validationErrors.anniversaryDate}
                </Text>
              )}
            </View>
          )}

          </>)}

          {/* Mobile Number */}
          {renderInput(
            "mobile",
            "Mobile Number",
            handleMobile,
            true,
            false,
          )}

          {/* Email */}
          {renderInput(
            "email",
            "Email",
            null,
            !requireFullKyc || !userData?.email,
            true,
          )}
        </View>

        {requireFullKyc && (<>
        {/* Aadhaar Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Aadhaar Details</Text>
          {renderInput(
            "aadharNumber",
            "Aadhaar Number",
            handleAadhar,
            true,
            !hasVerifiedJoinAadhaar(formData.aadharNumber, joinKycDetails, joinKycStatus),
          )}
          {hasVerifiedJoinAadhaar(formData.aadharNumber, joinKycDetails, joinKycStatus) ? (
            <Text style={styles.successText}>Aadhaar verified with DigiLocker</Text>
          ) : formData.aadharNumber && !validateAadhaar(formData.aadharNumber) ? (
            <Text style={styles.successText}>Valid Aadhaar number</Text>
          ) : null}
        </View>

        {/* Address Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Address</Text>
          {renderInput("doorNo", "Door No.", null, true, true)}
          {renderInput("street", "Street", null, true, true)}
          {renderInput("area", "Area / Locality", null, false, true)}
          {renderInput("pincode", "PIN Code", handlePincode, true, true)}
          {renderInput("city", "City", null, true, false)}
          {renderInput("state", "State", null, true, false)}
        </View>

        {/* PAN Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>PAN Card (Optional)</Text>
          <Text style={styles.optionalNote}>
            PAN is optional but recommended for financial transactions.
          </Text>
          {renderInput("panNumber", "PAN Number", handlePan, false, true)}
        </View>

        {/* Nominee Details Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Nominee Details</Text>

          {/* Nominee Mobile */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Nominee Mobile Number *</Text>
            <View style={styles.mobileInput}>
              <Text style={styles.countryCode}>+91</Text>
              <TextInput
                style={[
                  styles.mobileField,
                  validationErrors.mobile2 && styles.errorInput,
                ]}
                value={formData.mobile2}
                onChangeText={handleNomineeMobile}
                onFocus={() => setActiveInput("mobile2")}
                ref={(ref) => (inputRefs.current.mobile2 = ref)}
                placeholder="Enter Nominee Mobile"
                keyboardType="numeric"
                placeholderTextColor={COLORS.inputPlaceholder}
              />
            </View>
            {validationErrors.mobile2 && (
              <Text style={styles.errorText}>{validationErrors.mobile2}</Text>
            )}
          </View>

          {renderInput("nomeni", "Nominee Name")}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Nominee Aadhaar Number *</Text>
            <TextInput
              style={[
                styles.input,
                validationErrors.nomineeAadhaarNumber && styles.errorInput,
              ]}
              value={formData.nomineeAadhaarNumber}
              onChangeText={handleNomineeAadhaar}
              onFocus={() => setActiveInput("nomineeAadhaarNumber")}
              ref={(ref) => (inputRefs.current.nomineeAadhaarNumber = ref)}
              placeholder="XXXX XXXX XXXX"
              placeholderTextColor={COLORS.inputPlaceholder}
              keyboardType="numeric"
              maxLength={14}
            />
            {validationErrors.nomineeAadhaarNumber ? (
              <Text style={styles.errorText}>
                {validationErrors.nomineeAadhaarNumber}
              </Text>
            ) : formData.nomineeAadhaarNumber &&
              !validateAadhaar(formData.nomineeAadhaarNumber) ? (
              <Text style={styles.successText}>Valid Aadhaar number</Text>
            ) : null}
          </View>
        </View>

        </>)}

        {/* Confirm Button */}
        {requireDigiLocker && <View style={styles.section}>
          <Text style={styles.sectionTitle}>DigiLocker KYC</Text>
          <Text style={joinKycStatus === "completed" ? styles.successText : styles.optionalNote}>
            {joinKycStatus === "completed" ? "KYC Verified" : joinKycStatus === "checking" ? "Checking KYC status..." : "KYC Not Verified"}
          </Text>
          {joinKycStatus === "checking" && <ActivityIndicator color={COLORS.primary} />}
          {joinKycStatus !== "completed" && (
            <TouchableOpacity style={styles.confirmBtn} onPress={onVerifyJoinKyc} disabled={joinKycStatus === "checking"} accessibilityRole="button">
              <Text style={styles.confirmText}>Complete KYC with DigiLocker</Text>
            </TouchableOpacity>
          )}
        </View>}
        <TouchableOpacity
          style={[
            styles.confirmBtn,
            (loading || !selectedScheme.id || (requireDigiLocker && joinKycStatus !== "completed")) && styles.confirmBtnDisabled,
          ]}
          onPress={handleNext}
          disabled={loading || !selectedScheme.id || (requireDigiLocker && joinKycStatus !== "completed")}
        >
          {loading ? (
            <ActivityIndicator size="small" color={COLORS.white} />
          ) : (
            <Text style={styles.confirmText}>
              {!selectedScheme.id
                ? "Select Scheme First"
                : "Confirm & Continue"}
            </Text>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* Date Picker Modal */}
      <Modal visible={!!showDatePicker} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {showDatePicker === "dob"
                  ? "Select Date of Birth"
                  : "Select Anniversary Date"}
              </Text>
              <TouchableOpacity onPress={() => setShowDatePicker(null)}>
                <MaterialIcons
                  name="close"
                  size={24}
                  color={COLORS.textPrimary}
                />
              </TouchableOpacity>
            </View>
            <Text style={styles.selectedDatePreview}>
              Selected: {selectedDate.day}/{selectedDate.month}/
              {selectedDate.year}
            </Text>
            {renderCustomPicker()}
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setShowDatePicker(null)}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.setButton}
                onPress={handleDateConfirm}
              >
                <Text style={styles.setButtonText}>Confirm Date</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <BottomTab />
    </KeyboardAvoidingView>
  );
};

export default MemberDetailsPage;
