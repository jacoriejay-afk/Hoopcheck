import { useState } from "react";
import { FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AppText as Text } from "./AppText";
import { NativePageHeader } from "./NativePageHeader";
import { useEntryTheme } from "../src/theme";
import { countryFlag } from "../src/countryFlag";

export type ProfileOption = { value: string; label: string };

export function ProfileOptionPicker({ label, value, options, disabled, onSelect }: {
  label: string; value: string; options: readonly ProfileOption[]; disabled: boolean; onSelect: (value: string) => void;
}) {
  const theme = useEntryTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find(item => item.value.toLocaleLowerCase() === value.toLocaleLowerCase());
  const optionRows = value && !selected ? [{ value, label: value }, ...options] : options;
  const search = query.trim().toLocaleLowerCase();
  const matches = optionRows.filter(item => !search || [item.label, item.value].some(text => text.toLocaleLowerCase().includes(search)));
  const close = () => { Keyboard.dismiss(); setOpen(false); };
  const renderOption = ({item}: {item: ProfileOption}) => {
    const checked = item.value === (selected?.value ?? value);
    return <Pressable key={item.value} accessibilityRole="radio" accessibilityState={{ checked }} onPress={() => { onSelect(item.value); close(); }} style={{ minHeight: 48, paddingHorizontal: 12, borderBottomWidth: 1, borderColor: theme.border, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <Text style={{ flex: 1, color: checked ? theme.accentText : theme.foreground }}>{/country|nationality/i.test(label) && countryFlag(item.value) ? countryFlag(item.value)+"  " : ""}{item.label}</Text>
      {checked ? <Ionicons name="checkmark" size={19} color={theme.accentText} /> : null}
    </Pressable>;
  };
  const emptyResult = search && matches.length === 0 ? <Text accessibilityLiveRegion="polite" style={{ padding: 12, color: theme.muted }}>No matching options.</Text> : null;
  return <View style={{ gap: 6 }}>
    <Text style={{ ...theme.type.metadata, color: theme.foreground, fontWeight: "700" }}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text: selected?.label || value || "Not set" }}
      accessibilityState={{ expanded: open, disabled }} disabled={disabled} onPress={() => { setQuery(""); setOpen(true); }}
      style={{ minHeight: 48, paddingHorizontal: 12, alignItems: "center", flexDirection: "row", justifyContent: "space-between", gap: 8, backgroundColor: theme.input, borderColor: theme.border, borderWidth: 1, borderRadius: theme.radius.control }}>
      <Text style={{ color: value ? theme.foreground : theme.muted, flex: 1 }}>{selected?.label || value || `Choose ${label.toLocaleLowerCase()}`}</Text>
      <Ionicons name="chevron-down" size={18} color={theme.accentText} />
    </Pressable>
    {open && !disabled ? <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <NativePageHeader title={label} onBack={close} />
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1 }}>
          {options.length > 0 ? <TextInput keyboardAppearance={theme.dark?"dark":"light"} accessibilityLabel={`Search ${label.toLocaleLowerCase()}`} autoCorrect={false} value={query} onChangeText={setQuery} maxLength={120} returnKeyType="search" placeholder="Search" placeholderTextColor={theme.muted} style={{ margin: 12, paddingHorizontal: 12, minHeight: 48, backgroundColor: theme.input, color: theme.foreground, borderRadius: theme.radius.control }} /> : null}
          {value ? <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${label.toLocaleLowerCase()}`} onPress={() => { onSelect(""); close(); }} style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 12 }}>
            <Text style={{ color: theme.accentText }}>Clear selection</Text>
          </Pressable> : null}
          {Platform.OS === "web" ? <ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 20 }}>
            {matches.map(item => renderOption({item}))}
            {emptyResult}
          </ScrollView> : <FlatList data={matches} keyExtractor={item => item.value} renderItem={renderOption} initialNumToRender={16}
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"} keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 20 }} ListEmptyComponent={emptyResult}/>
          }
        </SafeAreaView>
        </KeyboardAvoidingView>
      </View>
    </Modal> : null}
  </View>;
}
