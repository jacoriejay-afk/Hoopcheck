export const DM_MACHINE_OIDC_HEADER: "x-hoopcheck-dm-oidc";
export const DM_MACHINE_OIDC_PATH: "/api/internal/dm-media-machine-backend";
export declare function classifyDmMachineOidcHeader(
  request: Request & { readonly cookies?: { getAll(): readonly unknown[] } },
  path: string,
): { state: "absent" | "reject" } | { state: "candidate"; token: string };
