export const LOCAL_USER_ID = "000000000000000000000001";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

export const LOCAL_USER: AuthUser = {
  id: LOCAL_USER_ID,
  name: "Local Studio",
  email: "local@vokal.ai",
};

export function parseAuthEnabled(raw: string | undefined): boolean {
  const normalized = (raw ?? "").trim().toLowerCase();
  return normalized === "true" || normalized === "1";
}

export function isAuthEnabled(): boolean {
  return parseAuthEnabled(
    process.env.AUTH_ENABLED ?? process.env.NEXT_PUBLIC_AUTH_ENABLED
  );
}
