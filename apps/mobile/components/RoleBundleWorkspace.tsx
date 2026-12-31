import { useState } from "react";
import AsyncStorage from "../src/lib/scopedAsyncStorage";
import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import { Pressable, Share, TextInput, View } from "react-native";
import { AppText as Text } from "./AppText";
import { useEntryTheme } from "../src/theme";
import { bundleRole, ROLE_BUNDLES, weightedScore, worksheetAccess, worksheetText, type BundleRole } from "../../../lib/bundles/role-bundles";
import { useRoleWorksheet } from "../../../lib/bundles/use-role-worksheet";
import { useWorksheetStorage, type WorksheetStorage } from "../../../lib/bundles/use-worksheet-storage";
import type { MembershipTier } from "../../../lib/membership-tier";

const deviceStorage: WorksheetStorage = {
  read: key => AsyncStorage.getItem(key),
  write: (key, value) => AsyncStorage.setItem(key, value),
  remove: key => AsyncStorage.removeItem(key),
};

export function RoleBundleWorkspace({ role, tier, owner }: { role: string; tier: MembershipTier; owner: string }) {
  const resolved = bundleRole(role);
  return resolved ? <BundleWorkspace key={owner + ":" + resolved + ":" + tier} role={resolved} tier={tier} owner={owner} /> : null;
}

function BundleWorkspace({ role, tier, owner }: { role: BundleRole; tier: MembershipTier; owner: string }) {
  const theme = useEntryTheme(), bundle = ROLE_BUNDLES[role], access = worksheetAccess(tier);
  const { sheet, toggle, name, rate, weight, reset, restore } = useRoleWorksheet();
  const saved = useWorksheetStorage(deviceStorage, owner, role, access.premium, sheet, restore);
  const [open, setOpen] = useState(false), [confirmReset, setConfirmReset] = useState(false), [shareError, setShareError] = useState(false);
  const heading = { color: theme.foreground, fontWeight: "800" as const, fontSize: 18 };
  const body = { color: theme.muted, fontSize: 14, lineHeight: 20 };
  const label = { color: theme.accentText, fontWeight: "800" as const, fontSize: 12, letterSpacing: .7 };
  const card = { borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius.card, padding: 14, gap: 8 };
  const button = (title: string, onPress: () => void, selected = false, accessibilityLabel = title) => <Pressable key={title}
    accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ selected }} onPress={onPress}
    style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 8, alignItems: "center", justifyContent: "center",
      borderRadius: 10, borderWidth: 1, borderColor: selected ? theme.accent : theme.border,
      backgroundColor: selected ? theme.accentSurface : theme.surface }}>
    <Text style={{ color: selected ? theme.accentText : theme.foreground, fontWeight: "700" }}>{title}</Text>
  </Pressable>;
  const check = (title: string, checked: boolean, onPress: () => void) => <Pressable key={title}
    accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onPress}
    style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 }}>
    <Text accessible={false} style={{ color: theme.accentText, fontSize: 20 }}>{checked ? "☑" : "☐"}</Text>
    <Text style={{ color: theme.foreground, flex: 1, fontSize: 15 }}>{title}</Text>
  </Pressable>;
  async function shareSheet() {
    setShareError(false);
    try { await guardNativeExternalAction(() => Share.share({ message: worksheetText(bundle, sheet, access.premium) })); }
    catch { setShareError(true); }
  }
  return <View style={{ ...card, borderTopWidth: 3, borderTopColor: theme.accent, backgroundColor: theme.surface }}>
    <Text style={label}>VOLUME 01 · TIP-OFF</Text>
    <Text accessibilityRole="header" style={{ ...heading, fontSize: 23 }}>{bundle.title} workspace</Text>
    <Text style={body}>{bundle.goal}</Text>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(v => !v)}
      style={{ minHeight: 44, justifyContent: "center" }}>
      <Text style={{ color: theme.accentText, fontWeight: "800" }}>{open ? "Close workspace" : "View role bundle"}</Text>
    </Pressable>
    {open && <>
      <View style={card}>
        <Text style={label}>PRO · {access.pro ? "AVAILABLE" : "PREVIEW"}</Text>
        <Text accessibilityRole="header" style={heading}>Research checklist</Text>
        <Text style={body}>{access.pro ? sheet.checks.filter(Boolean).length + " of 4 complete" : "Track these steps with Pro or Premium."}</Text>
        {bundle.pro.map((task, i) => access.pro ? check(task, sheet.checks[i], () => toggle("checks", i)) : <Text key={task} style={body}>• {task}</Text>)}
      </View>
      <View style={card}>
        <Text style={label}>PREMIUM · {access.premium ? "AVAILABLE" : "PREVIEW"}</Text>
        <Text accessibilityRole="header" style={heading}>Decision comparison</Text>
        <Text style={body}>Compare two options. Rate each criterion from 1 (low) to 5 (high). Scores reflect your inputs.</Text>
        {access.premium && <>
          {([0, 1] as const).map(option => <View key={option}>
            <Text style={body}>Option {option === 0 ? "A" : "B"} name</Text>
            <TextInput accessibilityLabel={"Option " + (option === 0 ? "A" : "B") + " name"} value={sheet.names[option]}
              onChangeText={value => name(option, value)} maxLength={60} placeholder={option === 0 ? "Option A" : "Option B"}
              placeholderTextColor={theme.muted} style={{ color: theme.foreground, borderWidth: 1, borderColor: theme.border, borderRadius: 8, padding: 10 }} />
          </View>)}
          {bundle.criteria.map((criterion, i) => <View key={criterion} style={{ ...card, padding: 10 }}>
            <Text accessibilityRole="header" style={heading}>{criterion}</Text>
            <Text style={body}>Importance</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
              {[1, 2, 3].map(n => button(["Normal", "High", "Highest"][n - 1], () => weight(i, n), sheet.weights[i] === n, criterion + " importance " + n))}
            </View>
            {([0, 1] as const).map(option => <View key={option} style={{ gap: 4 }}>
              <Text style={body}>{sheet.names[option].trim() || (option === 0 ? "Option A" : "Option B")} rating</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                {[1, 2, 3, 4, 5].map(n => button(String(n), () => rate(option, i, n), sheet.ratings[option][i] === n, criterion + ", option " + (option === 0 ? "A" : "B") + " rating " + n))}
              </View>
            </View>)}
          </View>)}
          {([0, 1] as const).map(option => {
            const score = weightedScore(sheet.ratings[option], sheet.weights);
            return <Text accessibilityLiveRegion="polite" key={option} style={heading}>{sheet.names[option].trim() || (option === 0 ? "Option A" : "Option B")} · {score === null ? "Incomplete" : score + "/100"}</Text>;
          })}
        </>}
      </View>
      <View style={card}>
        <Text style={label}>PREMIUM VOL. 01 BUNDLE · {access.premium ? "AVAILABLE" : "PREVIEW"}</Text>
        <Text accessibilityRole="header" style={heading}>90-day Tip-Off plan</Text>
        <Text style={body}>Included with Premium. A self-guided plan for your first 90 days.</Text>
        {bundle.season.map((task, i) => {
          const title = "Days " + (i * 30 + 1) + "–" + ((i + 1) * 30) + " · " + task;
          return access.premium ? check(title, sheet.phases[i], () => toggle("phases", i)) : <Text key={task} style={body}>{title}</Text>;
        })}
        <Text style={body}>Season rewards have separate availability and eligibility.</Text>
      </View>
      {access.pro && <>
        <Text style={body}>Save progress on this device or share a copy. Option names are excluded from device saves.</Text>
        {button("Share worksheet", () => void shareSheet())}
        {button("Save on this device", () => void saved.act("save"))}
        {button("Restore saved progress", () => saved.setConfirm("load"))}
        {shareError && <Text accessibilityRole="alert" style={body}>Could not share the worksheet. Try again.</Text>}
        {confirmReset ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {button("Clear worksheet", () => { reset(); setConfirmReset(false); })}
          {button("Cancel", () => setConfirmReset(false))}
        </View> : button("Reset worksheet", () => setConfirmReset(true))}
      </>}
      {button("Remove saved progress", () => saved.setConfirm("remove"))}
      {saved.confirm && <View style={card}>
        <Text style={body}>{saved.confirm === "load" ? "Replace this worksheet with saved progress?" : "Remove the saved copy from this device?"}</Text>
        {button("Confirm", () => void saved.act(saved.confirm!))}
        {button("Cancel", () => saved.setConfirm(null))}
      </View>}
      {saved.notice ? <Text accessibilityLiveRegion="polite" style={body}>{saved.notice}</Text> : null}
    </>}
  </View>;
}
