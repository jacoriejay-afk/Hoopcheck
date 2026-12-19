// Exact Asphalt tokens from the approved HoopCheck bundle. Presets only override listed values.
export const bundleThemeTokens = {
  "asphalt": {
    "--bg": "#151515",
    "--surface": "rgba(25,25,25,.76)",
    "--surface2": "rgba(36,36,36,.76)",
    "--ink": "#ffffff",
    "--muted": "#a3a3a3",
    "--accent": "#ff5a1f",
    "--on-accent": "#ffffff",
    "--line": "rgba(255,255,255,.17)",
    "--tabbg": "rgba(10,10,10,.88)",
    "--teximg": "[embedded texture image — see elements/ and preview HTML]",
    "--teximg-op": ".85",
    "--arc-op": "1",
    "--radius": "16px",
    "--display-font": "\"Oswald\", sans-serif",
    "--display-weight": "700",
    "--body-font": "\"Archivo\", sans-serif",
    "--hand-font": "\"Archivo\", sans-serif",
    "--card-shadow": "0 10px 24px rgba(0,0,0,.35)",
    "--court-op": "0",
    "--glow-op": "0",
    "--tile-op": "0",
    "--paper-op": ".05",
    "--chain-op": "0",
    "--tile-line": "transparent",
    "--chain": "transparent",
    "--glow": "transparent",
    "--tag-bg": "#f2ede1",
    "--tag-ink": "#141414",
    "--tag-line": "#141414"
  },
  "asphalt + light": {
    "--bg": "#dad4c6",
    "--surface": "rgba(255,255,255,.62)",
    "--surface2": "rgba(255,255,255,.48)",
    "--ink": "#24221d",
    "--muted": "#6e6759",
    "--line": "rgba(32,29,24,.26)",
    "--tabbg": "rgba(240,236,228,.9)",
    "--teximg-op": ".5"
  },
  "asphalt + darker": {
    "--bg": "#0a0a0a",
    "--surface": "rgba(13,13,13,.9)",
    "--surface2": "rgba(24,24,24,.9)",
    "--ink": "#e9e3d7",
    "--muted": "#8b857a",
    "--line": "rgba(255,255,255,.12)",
    "--tabbg": "rgba(4,4,4,.95)",
    "--teximg-op": "1"
  },
  "asphalt + alternate": {
    "--bg": "#2c1408",
    "--surface": "rgba(133,54,17,.48)",
    "--surface2": "rgba(163,72,24,.42)",
    "--ink": "#ffffff",
    "--muted": "#dfaf8f",
    "--line": "rgba(255,214,178,.28)",
    "--tabbg": "rgba(18,8,3,.94)",
    "--teximg-op": ".92"
  }
} as const;
