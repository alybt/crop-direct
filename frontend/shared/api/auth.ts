import { api, ensureCsrfCookie, TOKEN_KEY } from "@/shared/api/client";
import type { Role, SellerApplication, User } from "@/shared/types";

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  first_name: string;
  middle_name?: string;
  last_name: string;
  email: string;
  password: string;
  role: Extract<Role, "manager" | "buyer">;
  verification?: string;
}

export interface AuthResponse {
  message: string;
  user: User;
  token: string;
}

export async function loginRequest(payload: LoginPayload): Promise<AuthResponse> {
  await ensureCsrfCookie();
  const { data } = await api.post<AuthResponse>("/api/login", payload);
  if (typeof window !== "undefined" && data.token) {
    window.localStorage.setItem(TOKEN_KEY, data.token);
  }
  return data;
}

export async function registerRequest(payload: RegisterPayload): Promise<AuthResponse> {
  await ensureCsrfCookie();
  const { data } = await api.post<AuthResponse>("/api/register", payload);
  if (typeof window !== "undefined" && data.token) {
    window.localStorage.setItem(TOKEN_KEY, data.token);
  }
  return data;
}

export async function meRequest(): Promise<User> {
  const { data } = await api.get<User>("/api/user");
  return data;
}

export async function switchRoleRequest(role: "buyer" | "manager"): Promise<User> {
  const { data } = await api.patch<User>("/api/user/active-role", { role });
  return data;
}

export async function submitSellerApplication(): Promise<User> {
  const { data } = await api.post<User>("/api/seller-application");
  return data;
}

export async function listSellerApplications(): Promise<SellerApplication[]> {
  const { data } = await api.get<SellerApplication[]>("/api/seller-applications");
  return data;
}

export async function reviewSellerApplication(userId: number, status: "approved" | "rejected" | "revoked", reason?: string): Promise<void> {
  await api.patch(`/api/seller-applications/${userId}`, { status, reason });
}

export async function downloadSellerDocument(userId: number): Promise<Blob> {
  const { data } = await api.get<Blob>(`/api/seller-applications/${userId}/document`, { responseType: "blob" });
  return data;
}

export async function logoutRequest(): Promise<void> {
  try {
    await api.post("/api/logout");
  } finally {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  }
}
