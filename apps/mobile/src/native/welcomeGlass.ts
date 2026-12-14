// A quiet, image-free backdrop for the guest Welcome pane.
// The scrim protects the white headline even against a bright glass reflection.
export const welcomeGlass = {
  background: "#181615",
  backdrop: ["#222020", "#492A20"],
  ink: "#FFFFFF",
  edge: "rgba(255,236,222,.34)",
  scrim: ["rgba(16,13,12,.68)", "rgba(38,20,15,.59)"],
} as const;
