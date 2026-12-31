"use client";

import { useState } from "react";
import { bundleRole, ROLE_BUNDLES, weightedScore, worksheetAccess, worksheetText, type BundleRole } from "../lib/bundles/role-bundles";
import { useRoleWorksheet } from "../lib/bundles/use-role-worksheet";
import { useWorksheetStorage, type WorksheetStorage } from "../lib/bundles/use-worksheet-storage";
import type { MembershipTier } from "../lib/membership-tier";
import styles from "./RoleBundleWorkspace.module.css";

const deviceStorage: WorksheetStorage = {
  read: async key => window.localStorage.getItem(key),
  write: async (key, value) => window.localStorage.setItem(key, value),
  remove: async key => window.localStorage.removeItem(key),
};

export function RoleBundleWorkspace({ role, tier, owner }: { role: string; tier: MembershipTier; owner: string }) {
  const resolved = bundleRole(role);
  return resolved ? <BundleWorkspace key={owner + ":" + resolved + ":" + tier} role={resolved} tier={tier} owner={owner} /> : null;
}

function BundleWorkspace({ role, tier, owner }: { role: BundleRole; tier: MembershipTier; owner: string }) {
  const bundle = ROLE_BUNDLES[role], access = worksheetAccess(tier);
  const { sheet, toggle, name, rate, weight, reset, restore } = useRoleWorksheet();
  const saved = useWorksheetStorage(deviceStorage, owner, role, access.premium, sheet, restore);
  const [confirmReset, setConfirmReset] = useState(false);
  function exportSheet() {
    const blob = new Blob([worksheetText(bundle, sheet, access.premium)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "hoopcheck-" + role + "-worksheet.txt"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section id="role-bundle" className={styles.workspace} aria-labelledby="role-bundle-title">
    <div className={styles.eyebrow}>VOLUME 01 · TIP-OFF</div>
    <h2 id="role-bundle-title">{bundle.title} workspace</h2>
    <p>{bundle.goal} Save progress on this device or export a copy. Option names are excluded from device saves.</p>
    <details className={styles.details}>
    <summary>View role bundle</summary>
    <div className={styles.grid}>
      <article className={styles.card}>
        <div className={styles.eyebrow}>PRO · {access.pro ? "AVAILABLE" : "PREVIEW"}</div>
        <h3>Research checklist</h3>
        <p>{access.pro ? sheet.checks.filter(Boolean).length + " of 4 complete" : "Track your role-specific research steps with Pro or Premium."}</p>
        {bundle.pro.map((task, i) => access.pro
          ? <label className={styles.check} key={task}><input type="checkbox" checked={sheet.checks[i]} onChange={() => toggle("checks", i)} />{task}</label>
          : <p key={task}>• {task}</p>)}
      </article>
      <article className={styles.card}>
        <div className={styles.eyebrow}>PREMIUM · {access.premium ? "AVAILABLE" : "PREVIEW"}</div>
        <h3>Decision comparison</h3>
        <p>Compare two options using {bundle.criteria.join(", ").toLowerCase()}. Rate each from 1 (low) to 5 (high). Scores reflect your inputs.</p>
        {access.premium && <>
          <div className={styles.grid}>{([0, 1] as const).map(option => <label key={option}>
            Option {option === 0 ? "A" : "B"} name
            <input maxLength={60} value={sheet.names[option]} onChange={e => name(option, e.target.value)} placeholder={option === 0 ? "Option A" : "Option B"} />
          </label>)}</div>
          {bundle.criteria.map((criterion, i) => <fieldset key={criterion} className={styles.criteria}>
            <legend>{criterion}</legend>
            <label>Importance
              <select value={sheet.weights[i]} onChange={e => weight(i, Number(e.target.value))}>
                <option value={1}>Normal</option><option value={2}>High</option><option value={3}>Highest</option>
              </select>
            </label>
            {([0, 1] as const).map(option => <label key={option}>
              {sheet.names[option].trim() || (option === 0 ? "Option A" : "Option B")} rating
              <select value={sheet.ratings[option][i]} onChange={e => rate(option, i, Number(e.target.value))}>
                <option value={0}>Choose rating</option>
                {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} / 5</option>)}
              </select>
            </label>)}
          </fieldset>)}
          <div role="status">{([0, 1] as const).map(option => {
            const score = weightedScore(sheet.ratings[option], sheet.weights);
            return <p key={option}>{sheet.names[option].trim() || (option === 0 ? "Option A" : "Option B")} · {score === null ? "Incomplete" : score + "/100"}</p>;
          })}</div>
        </>}
      </article>
      <article className={styles.card}>
        <div className={styles.eyebrow}>PREMIUM VOL. 01 BUNDLE · {access.premium ? "AVAILABLE" : "PREVIEW"}</div>
        <h3>90-day Tip-Off plan</h3>
        <p>Included with Premium. A self-guided plan for your first 90 days.</p>
        {bundle.season.map((task, i) => access.premium
          ? <label className={styles.check} key={task}><input type="checkbox" checked={sheet.phases[i]} onChange={() => toggle("phases", i)} />Days {i * 30 + 1}–{(i + 1) * 30} · {task}</label>
          : <p key={task}>Days {i * 30 + 1}–{(i + 1) * 30} · {task}</p>)}
        <small>Season rewards remain subject to their separate availability and eligibility.</small>
      </article>
    </div>
    {access.pro && <div className={styles.actions}>
      <button type="button" onClick={exportSheet}>Export worksheet</button>
      <button type="button" disabled={saved.pending} onClick={() => void saved.act("save")}>Save on this device</button>
      <button type="button" disabled={saved.pending} onClick={() => saved.setConfirm("load")}>Restore saved progress</button>
      {confirmReset ? <><span>Clear this worksheet?</span><button type="button" onClick={() => { reset(); setConfirmReset(false); }}>Clear</button><button type="button" onClick={() => setConfirmReset(false)}>Cancel</button></>
        : <button type="button" onClick={() => setConfirmReset(true)}>Clear worksheet</button>}
    </div>}
    <div className={styles.actions}><button type="button" disabled={saved.pending} onClick={() => saved.setConfirm("remove")}>Remove saved progress</button></div>
    {saved.confirm && <div className={styles.actions}>
      <span>{saved.confirm === "load" ? "Replace the current worksheet with saved progress?" : "Remove the saved copy from this device?"}</span>
      <button type="button" onClick={() => void saved.act(saved.confirm!)}>Confirm</button>
      <button type="button" onClick={() => saved.setConfirm(null)}>Cancel</button>
    </div>}
    {saved.notice && <p role="status">{saved.notice}</p>}
    </details>
  </section>;
}
