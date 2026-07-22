import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { useFocusEffect, useRouter } from "expo-router";
import { Accelerometer } from "expo-sensors";
import * as SMS from "expo-sms";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
const MONITORING_KEY = "monitoring_enabled";
const CONTACTS_KEY = "emergency_contacts";
const IMPACT_THRESHOLD = 2.7;
const STILLNESS_TIME = 10000; // 10 seconds

type Contact = { id: string; name: string; phone: string };

export default function HomeScreen() {
  const router = useRouter();
  const [monitoringEnabled, setMonitoringEnabled] = useState(true);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState("Monitoring");
  const [isListening, setIsListening] = useState(false);
  const lastShakeTime = useRef(0);
  const shakeCount = useRef(0);
  const [recognizedText, setRecognizedText] = useState("");
  useSpeechRecognitionEvent("result", (event) => {
    const text =
      event.results
        ?.flat()
        ?.map((r) => r.transcript)
        .join(" ") ?? "";
    console.log("Recognized:", text);

    setRecognizedText(text);

    const speech = text.toLowerCase();

    const emergencyKeywords = [
      "help",
      "help me",
      "emergency",
      "save me",
      "accident",
      "call police",
      "call ambulance",
      "i need help",
    ];

    if (
      monitoringRef.current &&
      emergencyKeywords.some((word) => speech.includes(word))
    ) {
      handlePossibleImpact();
    }
  });

  useSpeechRecognitionEvent("error", async (event) => {
    console.log("Speech Error:", event);

    // Ignore temporary network errors
    if (event.error === "network" || event.code === 2) {
      console.log("Restarting speech recognition...");

      try {
        await ExpoSpeechRecognitionModule.start({
          lang: "en-US",
          interimResults: true,
          continuous: true,
        });
      } catch (e) {
        console.log("Restart failed:", e);
      }
    }
  });
  const startVoiceDetection = async () => {
    try {
      setIsListening(true);

      await ExpoSpeechRecognitionModule.requestPermissionsAsync();

      await ExpoSpeechRecognitionModule.start({
        lang: "en-US",
        interimResults: true,
        continuous: true,
      });

      console.log("Voice detection started");
    } catch (error) {
      console.log("Voice detection error:", error);
    }
  };
  const monitoringRef = useRef(monitoringEnabled);
  const alertActiveRef = useRef(false);
  const countdownRef = useRef<number | null>(null);
  const COUNTDOWN_SECONDS = 15;
  const lastImpactTime = useRef(0);
  const impactCheckRef = useRef<number | null>(null);

  useEffect(() => {
    monitoringRef.current = monitoringEnabled;
  }, [monitoringEnabled]);

  useFocusEffect(
    useCallback(() => {
      const loadData = async () => {
        const mon = await AsyncStorage.getItem(MONITORING_KEY);
        if (mon !== null) setMonitoringEnabled(mon === "true");

        const storedContacts = await AsyncStorage.getItem(CONTACTS_KEY);
        if (storedContacts) setContacts(JSON.parse(storedContacts));
      };
      loadData();
    }, []),
  );

  useEffect(() => {
    Accelerometer.setUpdateInterval(200);
    startVoiceDetection();
    const subscription = Accelerometer.addListener(({ x, y, z }) => {
      const magnitude = Math.sqrt(x * x + y * y + z * z);
      const now = Date.now();

      if (magnitude > 2.2) {
        if (now - lastShakeTime.current < 800) {
          shakeCount.current++;
        } else {
          shakeCount.current = 1;
        }

        lastShakeTime.current = now;

        if (shakeCount.current >= 3) {
          console.log("3 shakes detected!");
          shakeCount.current = 0;
          handlePossibleImpact();
          return;
        }
      }
      if (
        magnitude > IMPACT_THRESHOLD &&
        monitoringRef.current &&
        !alertActiveRef.current
      ) {
        lastImpactTime.current = Date.now();

        impactCheckRef.current = setTimeout(() => {
          alertActiveRef.current = true;
          handlePossibleImpact();
        }, STILLNESS_TIME);
      }
    });
    return () => {
      subscription.remove();

      if (impactCheckRef.current) {
        clearTimeout(impactCheckRef.current);
      }
    };
  }, []);
  const callEmergencyContact = async () => {
    if (contacts.length === 0) {
      Alert.alert(
        "No Emergency Contact",
        "Please add an emergency contact first.",
      );
      return;
    }

    const phoneNumber = contacts[0].phone;

    try {
      await Linking.openURL(`tel:${phoneNumber}`);
    } catch (error) {
      Alert.alert("Error", "Unable to open the phone dialer.");
    }
  };
  const handlePossibleImpact = () => {
    setStatus("Possible Impact Detected");
    Alert.alert(
      "Possible Impact Detected",
      `No response in ${COUNTDOWN_SECONDS} seconds will automatically send an emergency alert.`,
      [
        {
          text: "I'm OK",
          style: "cancel",
          onPress: () => {
            if (countdownRef.current) {
              clearTimeout(countdownRef.current);
            }
            alertActiveRef.current = false;
          },
        },
      ],
      { cancelable: false },
    );
    const startShakeDetection = () => {
      Accelerometer.setUpdateInterval(200);

      const subscription = Accelerometer.addListener(({ x, y, z }) => {
        const acceleration = Math.sqrt(x * x + y * y + z * z);

        if (acceleration > 2.2) {
          const now = Date.now();

          if (now - lastShakeTime.current < 800) {
            shakeCount.current++;
          } else {
            shakeCount.current = 1;
          }

          lastShakeTime.current = now;

          if (shakeCount.current >= 3) {
            console.log("Shake detected!");
            shakeCount.current = 0;
            handlePossibleImpact();
          }
        }
      });

      return subscription;
    };

    countdownRef.current = setTimeout(() => {
      sendEmergencyAlert();
      alertActiveRef.current = false;
    }, COUNTDOWN_SECONDS * 1000);
  };

  const sendEmergencyAlert = async () => {
    if (contacts.length === 0) {
      Alert.alert("No contacts", "Please add an emergency contact first.");
      return;
    }

    const isAvailable = await SMS.isAvailableAsync();
    if (!isAvailable) {
      Alert.alert("SMS not available", "Your device cannot send SMS messages.");
      return;
    }

    setSending(true);

    let locationText = "";
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();

      if (status === "granted") {
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        if (!location) {
          throw new Error("No last known location");
        }
        const { latitude, longitude } = location.coords;
        locationText = `\nMy location: https://maps.google.com/?q=${latitude},${longitude}`;
      } else {
        locationText = "\n(Location permission not granted)";
      }
    } catch (e) {
      locationText = "\n(Could not fetch location)";
    }

    const phoneNumbers = contacts.map((c) => c.phone);
    const message = `This is an emergency alert. I may need help.${locationText}`;

    setSending(false);

    await SMS.sendSMSAsync(phoneNumbers, message);

    await callEmergencyContact();
  };

  const simulateImpact = () => {
    if (!monitoringEnabled) {
      Alert.alert(
        "Monitoring Disabled",
        "Please turn on monitoring before simulating an impact.",
      );
      return;
    }

    alertActiveRef.current = true;
    handlePossibleImpact();
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>🛡️ AI Emergency Guardian</Text>
      <Text style={styles.subtitle}>
        Your AI-powered personal safety companion
      </Text>
      <Text
        style={[styles.status, { color: monitoringEnabled ? "green" : "gray" }]}
      >
        {monitoringEnabled ? "🟢 Monitoring Active" : "🔴 Monitoring Paused"}
      </Text>

      <TouchableOpacity
        style={styles.emergencyButton}
        onPress={sendEmergencyAlert}
        disabled={sending}
      >
        <Text style={styles.emergencyButtonText}>
          {sending ? "Getting location..." : "🚨 Send SOS Alert"}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.testButton} onPress={simulateImpact}>
        <Text style={styles.testButtonText}>🧪 Test Impact Detection</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.button}
        onPress={() => router.push("/contacts")}
      >
        <Text style={styles.buttonText}>👥 Emergency Contacts</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.button}
        onPress={() => router.push("/settings")}
      >
        <Text style={styles.buttonText}>⚙️ Settings</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 24, fontWeight: "bold", marginBottom: 10 },
  status: { fontSize: 16, marginBottom: 30 },
  emergencyButton: {
    backgroundColor: "#dc2626",
    padding: 18,
    borderRadius: 10,
    marginBottom: 20,
    width: "80%",
    alignItems: "center",
  },
  emergencyButtonText: { color: "white", fontWeight: "700", fontSize: 16 },
  testButton: {
    backgroundColor: "#f59e0b",
    padding: 10,
    borderRadius: 8,
    marginBottom: 20,
    width: "80%",
    alignItems: "center",
  },
  testButtonText: { color: "white", fontWeight: "600", fontSize: 13 },
  button: {
    backgroundColor: "#2563eb",
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 12,
    marginVertical: 10,
    width: "85%",
    alignItems: "center",
    elevation: 3,
  },

  buttonText: {
    color: "white",
    fontWeight: "700",
    fontSize: 16,
  },
  subtitle: {
    fontSize: 16,
    color: "#666",
    textAlign: "center",
    marginBottom: 20,
  },
});
