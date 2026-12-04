import { api, ensureCsrfCookie, TOKEN_KEY } from "@/shared/api/client";

export const DEVICE_TOKEN_KEY = "cropdirect_device_token";
import type {
  BusinessProfileFields,
  PersonalAddressFields,
  Role,
  RoleAssignment,
  SellerApplication,
  User,
  VerificationChannel,
  VerificationFlow,
} from "@/shared/types";

export interface LoginPayload {
  email: string;
  password: string;
  device_token?: string;
}

export interface RegisterPayload extends BusinessProfileFields, PersonalAddressFields {
  first_name: string;
  middle_name?: string;
  last_name: string;
  birthdate: string;
  email: string;
  phone: string;
  password: string;
  role: Extract<Role, "manager" | "buyer" | "business_owner">;
  verification?: string;
}

export interface OtpLoginPayload {
  identifier: string;
}

export interface OtpVerifyPayload {
  challenge_token: string;
  code: string;
}

export interface LoginVerificationPayload {
  challenge_token: string;
  email_code?: string;
  sms_code?: string;
  phone?: string;
}

export interface ResendCodePayload {
  challenge_token: string;
  channel: VerificationChannel;
}

export interface SocialLoginPayload {
  /** Supabase Auth access token obtained after the OAuth redirect. */
  access_token: string;
  /** Only used when the social sign-in creates a brand-new account. */
  role?: Extract<Role, "manager" | "buyer" | "business_owner">;
}

export interface ForgotPasswordPayload {
  email: string;
}

export interface ResetPasswordPayload {
  email: string;
  token: string;
  password: string;
  password_confirmation: string;
}

/**
 * Login/register either return a token (verification already complete) or a
 * verification challenge that must be completed on the /verify page.
 */
export interface AuthResponse {
  message: string;
  user?: User;
  token?: string;
  device_token?: string;
  verification_required?: boolean;
  flow?: VerificationFlow;
  challenge_token?: string;
  channels?: VerificationChannel[];
  phone_required?: boolean;
  destination?: { email?: string | null; phone?: string | null };
  expires_in?: number;
  /** Only present when the backend is configured with OTP_EXPOSE_CODES (local dev). */
  codes?: Partial<Record<VerificationChannel, string>>;
}

export type AuthChallenge = AuthResponse & {
  verification_required: true;
  challenge_token: string;
  flow: VerificationFlow;
};

export function isVerificationChallenge(response: AuthResponse): response is AuthChallenge {
  return response.verification_required === true && Boolean(response.challenge_token);
}

function persistToken(response: AuthResponse): void {
  if (typeof window === "undefined") return;
  if (response.token) {
    window.localStorage.setItem(TOKEN_KEY, response.token);
  }
  if (response.device_token) {
    window.localStorage.setItem(DEVICE_TOKEN_KEY, response.device_token);
  }
}

async function postAuth(path: string, payload: object): Promise<AuthResponse> {
  await ensureCsrfCookie();
  const { data } = await api.post<AuthResponse>(path, payload);
  persistToken(data);
  return data;
}

export function loginRequest(payload: LoginPayload): Promise<AuthResponse> {
  const deviceToken =
    typeof window !== "undefined" ? window.localStorage.getItem(DEVICE_TOKEN_KEY) : null;
  return postAuth("/api/login", {
    ...payload,
    ...(deviceToken && !payload.device_token ? { device_token: deviceToken } : {}),
  });
}

export function registerRequest(payload: RegisterPayload): Promise<AuthResponse> {
  return postAuth("/api/register", payload);
}

export function requestOtpLogin(payload: OtpLoginPayload): Promise<AuthResponse> {
  return postAuth("/api/otp/request", payload);
}

export function verifyOtpLogin(payload: OtpVerifyPayload): Promise<AuthResponse> {
  return postAuth("/api/otp/verify", payload);
}

export function verifyLoginChallenge(payload: LoginVerificationPayload): Promise<AuthResponse> {
  return postAuth("/api/verification/login", payload);
}

export function resendVerificationCode(payload: ResendCodePayload): Promise<AuthResponse> {
  return postAuth("/api/verification/resend", payload);
}

export function socialLoginRequest(payload: SocialLoginPayload): Promise<AuthResponse> {
  return postAuth("/api/auth/social", payload);
}

export function forgotPasswordRequest(payload: ForgotPasswordPayload): Promise<AuthResponse> {
  return postAuth("/api/password/forgot", payload);
}

export function resetPasswordRequest(payload: ResetPasswordPayload): Promise<AuthResponse> {
  return postAuth("/api/password/reset", payload);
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
      window.localStorage.removeItem(DEVICE_TOKEN_KEY);
    }
  }
}

export async function myRoleAssignments(): Promise<RoleAssignment[]> {
  const { data } = await api.get<{ data: RoleAssignment[] }>("/api/my-roles");
  return data.data;
}

export async function applyBusinessOwner(payload: {
  business_name: string;
  municipality?: string | null;
  province?: string | null;
}): Promise<RoleAssignment> {
  const { data } = await api.post<{ data: RoleAssignment }>("/api/role-applications/business-owner", payload);
  return data.data;
}

export async function applyManagerRole(payload: { referral_code: string }): Promise<RoleAssignment> {
  const { data } = await api.post<{ data: RoleAssignment }>("/api/role-applications/manager", payload);
  return data.data;
}

export async function listRoleAssignments(status?: string): Promise<RoleAssignment[]> {
  const { data } = await api.get<{ data: RoleAssignment[] }>("/api/role-assignments", { params: status ? { status } : undefined });
  return data.data;
}

export async function reviewRoleAssignment(
  id: number,
  payload: { status: "approved" | "rejected"; rejection_reason?: string | null },
): Promise<RoleAssignment> {
  const { data } = await api.patch<{ data: RoleAssignment }>(`/api/role-assignments/${id}`, payload);
  return data.data;
}
