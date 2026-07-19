import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useEffect, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";

const MONITORING_KEY = "monitoring_enabled";
const VOICE_KEY = "voice_detection_enabled";

export default function SettingsScreen() {
  const [monitoringEnabled, setMonitoringEnabled] = useState(true);
  const [voiceDetection, setVoiceDetection] = useState(true);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    const mon = await AsyncStorage.getItem(MONITORING_KEY);
    const voice = await AsyncStorage.getItem(VOICE_KEY);
    if (mon !== null) setMonitoringEnabled(mon === "true");
    if (voice !== null) setVoiceDetection(voice === "true");
  };

  const toggleMonitoring = async (value: boolean) => {
    setMonitoringEnabled(value);
    await AsyncStorage.setItem(MONITORING_KEY, value.toString());
  };

  const toggleVoice = async (value: boolean) => {
    setVoiceDetection(value);
    await AsyncStorage.setItem(VOICE_KEY, value.toString());
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Settings</Text>

      <View style={styles.row}>
        <Text style={styles.label}>Enable Monitoring</Text>
        <Switch value={monitoringEnabled} onValueChange={toggleMonitoring} />
      </View>

      <View style={styles.row}>
        <Text style={styles.label}>Voice Emergency Detection</Text>
        <Switch value={voiceDetection} onValueChange={toggleVoice} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 60, paddingHorizontal: 20 },
  title: { fontSize: 22, fontWeight: "bold", marginBottom: 30 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  label: { fontSize: 16 },
});
