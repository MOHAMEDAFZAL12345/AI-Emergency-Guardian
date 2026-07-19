import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { useFocusEffect, useRouter } from "expo-router";
import { Accelerometer } from "expo-sensors";
import * as SMS from "expo-sms";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";

const MONITORING_KEY = "monitoring_enabled";
const CONTACTS_KEY = "emergency_contacts";
const IMPACT_THRESHOLD = 2.7;

type Contact = { id: string; name: string; phone: string };

export default function HomeScreen() {
  const router = useRouter();
  const [monitoringEnabled, setMonitoringEnabled] = useState(true);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [sending, setSending] = useState(false);
  const monitoringRef = useRef(monitoringEnabled);
  const alertActiveRef = useRef(false);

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
    const subscription = Accelerometer.addListener(({ x, y, z }) => {
      const magnitude = Math.sqrt(x * x + y * y + z * z);
      if (
        magnitude > IMPACT_THRESHOLD &&
        monitoringRef.current &&
        !alertActiveRef.current
      ) {
        alertActiveRef.current = true;
        handlePossibleImpact();
      }
    });
    return () => subscription.remove();
  }, []);

  const handlePossibleImpact = () => {
    Alert.alert(
      "Possible impact detected",
      "Are you okay?",
      [
        {
          text: "I'm OK",
          style: "cancel",
          onPress: () => {
            alertActiveRef.current = false;
          },
        },
        {
          text: "Send Alert",
          style: "destructive",
          onPress: () => {
            sendEmergencyAlert();
            alertActiveRef.current = false;
          },
        },
      ],
      { cancelable: false },
    );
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
        const location = await Location.getCurrentPositionAsync({});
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
  };

  const simulateImpact = () => {
    alertActiveRef.current = true;
    handlePossibleImpact();
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>AI Emergency Guardian</Text>
      <Text
        style={[styles.status, { color: monitoringEnabled ? "green" : "gray" }]}
      >
        Status: {monitoringEnabled ? "Monitoring" : "Paused"}
      </Text>

      <TouchableOpacity
        style={styles.emergencyButton}
        onPress={sendEmergencyAlert}
        disabled={sending}
      >
        <Text style={styles.emergencyButtonText}>
          {sending ? "Getting location..." : "🚨 Send Emergency Alert"}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.testButton} onPress={simulateImpact}>
        <Text style={styles.testButtonText}>🧪 Simulate Impact (Test)</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.button}
        onPress={() => router.push("/contacts")}
      >
        <Text style={styles.buttonText}>Emergency Contacts</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.button}
        onPress={() => router.push("/settings")}
      >
        <Text style={styles.buttonText}>Settings</Text>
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
    padding: 15,
    borderRadius: 10,
    marginVertical: 8,
    width: "80%",
    alignItems: "center",
  },
  buttonText: { color: "white", fontWeight: "600" },
});
