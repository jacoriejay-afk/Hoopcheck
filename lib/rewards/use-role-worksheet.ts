import { useState } from "react";
import { newWorksheet, type Worksheet } from "./role-bundles";

export function useRoleWorksheet() {
  const [sheet, setSheet] = useState<Worksheet>(newWorksheet);
  const toggle = (group: "checks" | "phases", index: number) => setSheet(s => ({
    ...s, [group]: s[group].map((v, i) => i === index ? !v : v),
  }));
  const name = (index: number, value: string) => setSheet(s => ({
    ...s, names: s.names.map((v, i) => i === index ? value.slice(0, 60) : v) as Worksheet["names"],
  }));
  const rate = (option: number, criterion: number, value: number) => setSheet(s => ({
    ...s, ratings: s.ratings.map((row, i) => i === option ? row.map((v, j) => j === criterion ? value : v) : row) as Worksheet["ratings"],
  }));
  const weight = (index: number, value: number) => setSheet(s => ({
    ...s, weights: s.weights.map((v, i) => i === index ? value : v),
  }));
  return { sheet, toggle, name, rate, weight, restore: setSheet, reset: () => setSheet(newWorksheet()) };
}
