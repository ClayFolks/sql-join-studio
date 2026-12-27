// Made by Farbod Yekta.
import React, { useCallback, useEffect, useState } from "react";
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import License from "./license-core";

const APP = "sql-join-studio";
const KEY = "clayfolks_pro_" + APP;
const ALL_ACCESS = "https://payhip.com/b/DQT94";
const PRO_PAYHIP = "https://payhip.com/b/FvCoX";
const PRO_KOFI = "https://ko-fi.com/s/dd2a431f08";
const BUNDLE_3 = "https://payhip.com/b/kYZSI";
const BUNDLE_3_KOFI = "https://ko-fi.com/s/345e9e7b12";

export interface Pro {
  unlocked: boolean;
  /** True when unlocked. Otherwise opens the Unlock sheet and returns false. */
  need: (feature: string) => boolean;
  open: () => void;
  sheet: React.ReactElement;
}

/** Offline license check: takes this app's own key or a ClayFolks All-Access key. */
export function usePro(): Pro {
  const [unlocked, setUnlocked] = useState(false);
  const [visible, setVisible] = useState(false);
  const [key, setKey] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((saved) => { if (saved && License.validate(saved, APP).ok) setUnlocked(true); }).catch(() => {});
  }, []);

  const need = useCallback((feature: string) => {
    if (unlocked) return true;
    setMessage(feature + " is a Pro feature.");
    setVisible(true);
    return false;
  }, [unlocked]);

  const activate = () => {
    const result = License.validate(key, APP);
    if (!result.ok) { setMessage(result.reason === "wrong-app" ? "That key is for a different ClayFolks app." : "That key is not valid. Check for typos and try again."); return; }
    AsyncStorage.setItem(KEY, result.key).catch(() => {});
    setUnlocked(true); setKey(""); setMessage("Pro unlocked.");
  };
  const lock = () => { AsyncStorage.removeItem(KEY).catch(() => {}); setUnlocked(false); setMessage("License cleared."); };

  const sheet = (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
      <View style={s.shade}>
        <View style={s.sheet} accessibilityViewIsModal>
          <ScrollView keyboardShouldPersistTaps="handled">
          <Text style={s.title}>{unlocked ? "Pro is unlocked" : "Unlock Pro"}</Text>
          {!unlocked && (
            <>
              <Pressable accessibilityRole="link" style={[s.plan, s.planBest]} onPress={() => Linking.openURL(PRO_PAYHIP)}>
                <Text style={s.price}>$4.99</Text>
                <Text style={s.text}>SQL Join Studio Pro license · Payhip</Text>
              </Pressable>
              <Pressable accessibilityRole="link" style={[s.plan, s.planBest]} onPress={() => Linking.openURL(PRO_KOFI)}>
                <Text style={s.price}>$4.99</Text>
                <Text style={s.text}>SQL Join Studio Pro license · Ko-fi</Text>
              </Pressable>
              <Pressable accessibilityRole="link" style={s.plan} onPress={() => Linking.openURL(BUNDLE_3)}>
                <Text style={s.price}>$24.99</Text>
                <Text style={s.text}>Bundle 3 · 9 Pro apps & kits · Payhip</Text>
              </Pressable>
              <Pressable accessibilityRole="link" style={s.plan} onPress={() => Linking.openURL(BUNDLE_3_KOFI)}>
                <Text style={s.price}>$24.99</Text>
                <Text style={s.text}>Bundle 3 · 9 Pro apps & kits · Ko-fi</Text>
              </Pressable>
              <Pressable accessibilityRole="link" style={s.plan} onPress={() => Linking.openURL(ALL_ACCESS)}>
                <Text style={s.price}>$29.99</Text>
                <Text style={s.text}>All-Access Pass for every ClayFolks app</Text>
              </Pressable>
              <Text style={s.text}>License key</Text>
              <TextInput accessibilityLabel="License key" style={s.input} value={key} onChangeText={setKey} autoCapitalize="characters" autoCorrect={false} placeholder="CF-ALL-XXXX-XXXX-XXXX" placeholderTextColor="#6b7280" onSubmitEditing={activate} />
            </>
          )}
          <Text style={s.message} accessibilityLiveRegion="polite">{message}</Text>
          <View style={s.row}>
            <Pressable accessibilityRole="button" style={[s.button, s.main]} onPress={unlocked ? lock : activate}><Text style={s.mainText}>{unlocked ? "Clear license" : "Activate"}</Text></Pressable>
            <Pressable accessibilityRole="button" style={s.button} onPress={() => setVisible(false)}><Text style={s.buttonText}>Close</Text></Pressable>
          </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
  return { unlocked, need, open: () => { setMessage(""); setVisible(true); }, sheet };
}

const s = StyleSheet.create({
  shade: { flex: 1, backgroundColor: "rgba(10,14,28,0.65)", justifyContent: "center", padding: 20 },
  sheet: { maxHeight: "92%", backgroundColor: "#fff", borderRadius: 12, padding: 20, width: "100%", maxWidth: 440, alignSelf: "center" },
  title: { fontSize: 23, fontWeight: "800", color: "#211d3f", marginBottom: 12 },
  planBest: { borderWidth: 3 },
  plan: { borderWidth: 2, borderColor: "#211d3f", borderRadius: 8, padding: 14, marginBottom: 16 },
  price: { fontSize: 22, fontWeight: "800", color: "#211d3f" },
  text: { fontSize: 16, color: "#1f2937", marginBottom: 4 },
  input: { borderWidth: 1, borderColor: "#6b7280", borderRadius: 6, minHeight: 46, paddingHorizontal: 12, fontSize: 16, color: "#111827" },
  message: { fontSize: 15, color: "#8a2d00", minHeight: 24, marginTop: 8 },
  row: { flexDirection: "row", gap: 10, marginTop: 8 },
  button: { minHeight: 46, justifyContent: "center", paddingHorizontal: 18, borderRadius: 6, borderWidth: 1, borderColor: "#6b7280" },
  main: { backgroundColor: "#211d3f", borderColor: "#211d3f" },
  mainText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  buttonText: { color: "#1f2937", fontSize: 16, fontWeight: "700" },
});
