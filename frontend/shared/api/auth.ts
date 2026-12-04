import { api, ensureCsrfCookie, TOKEN_KEY } from "@/shared/api/client";
import type {
  Branch,
  BusinessProfileFields,
  DocumentRecord,
  OnboardingRole,
  PersonalAddressFields,
  Role,
  RoleAssignment,
  SellerApplication,
  SellerStatus,
  TrustBadge,
  User,
  VerificationChannel,
  VerificationFlow,
} from "@/shared/types";

export const DEVICE_TOKEN_KEY = "cropdirect_device_token";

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
  password_confirmation?: string;
  role: OnboardingRole;
  invitation_code?: string;
  verify_channel?: VerificationChannel;
  verification?: string;
}

export interface CompleteSocialProfilePayload extends BusinessProfileFields {
  role: OnboardingRole;
  invitation_code?: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  birthdate: string;
  phone: string;
}

export interface BusinessUpgradePayload {
  company_name: string;
  farm_name?: string;
  business_type?: string;
  registration_number?: string;
  tin?: string;
  unregistered_group?: boolean;
}

export interface InvitationVerifyResponse {
  valid: boolean;
  branch: {
    id: number;
    name: string;
    address?: string | null;
    business_name?: string | null;
  };
}

export interface AccountReviewItem {
  user_id: number;
  user: Pick<
    User,
    | "id"
    | "first_name"
    | "middle_name"
    | "last_name"
    | "email"
    | "phone"
    | "role"
    | "company_name"
    | "farm_name"
    | "business_type"
    | "registration_number"
    | "tin"
  >;
  role: Role;
  status: Exclude<SellerStatus, "not_applied">;
  verification?: string | null;
  trust_badge?: TrustBadge | null;
  upgrade_requested?: boolean;
  document_type?: string | null;
  has_document: boolean;
  documents?: DocumentRecord[];
  invited_branch?: {
    id: number;
    name: string;
    owner_name?: string | null;
  } | null;
  reason?: string | null;
}

export type BranchWithPending = Branch & {
  pending_managers?: User[];
};

export interface OtpLoginPayload {
  identifier: string;
}

export interface OtpVerifyPayload {
  challenge_token: string;
  code: string;
}

export interface LoginVerificationPayload {
  challenge_token: string;
  channel?: VerificationChannel;
  code?: string;
  email_code?: string;
  sms_code?: string;
  phone?: string;
  auto_submit?: boolean;
}

export interface SendVerificationCodePayload {
  challenge_token: string;
  channel: VerificationChannel;
}

export interface UpdateVerificationContactPayload {
  challenge_token: string;
  channel: VerificationChannel;
  value: string;
}

export interface ResendCodePayload {
  challenge_token: string;
  channel: VerificationChannel;
}

export interface SocialLoginPayload {
  /** Supabase Auth access token obtained after the OAuth redirect. */
  access_token: string;
  /** Only used when the social sign-in creates a brand-new account. */
  role?: OnboardingRole;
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
 * Auth responses return either an active session token, a verification challenge,
 * or a draft onboarding response (next_step: "personal" | "documents" | "verify").
 */
export interface AuthResponse {
  message: string;
  user?: User;
  token?: string;
  device_token?: string;
  onboarding_required?: boolean;
  next_step?: "personal" | "documents" | "verify";
  skip_verification?: boolean;
  contact_verified?: boolean;
  verification_required?: boolean;
  flow?: VerificationFlow;
  challenge_token?: string;
  channels?: VerificationChannel[];
  phone_required?: boolean;
  destination?: { email?: string | null; phone?: string | null };
  expires_in?: number;
  resend_wait_seconds?: number;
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

async function patchAuth(path: string, payload: object): Promise<AuthResponse> {
  await ensureCsrfCookie();
  const { data } = await api.patch<AuthResponse>(path, payload);
  persistToken(data);
  return data;
}

export async function verifyInvitationCodeRequest(
  invitationCode: string,
): Promise<InvitationVerifyResponse> {
  await ensureCsrfCookie();
  const { data } = await api.post<InvitationVerifyResponse>("/api/invitations/verify", {
    invitation_code: invitationCode,
  });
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
  return postAuth("/api/register", {
    ...payload,
    password_confirmation: payload.password_confirmation ?? payload.password,
  });
}

export function completeSocialProfileRequest(
  payload: CompleteSocialProfilePayload,
): Promise<AuthResponse> {
  return postAuth("/api/register/complete-profile", payload);
}

export function downgradeToFarmerRequest(): Promise<AuthResponse> {
  return postAuth("/api/register/downgrade-to-farmer", {});
}

export function submitRegistrationRequest(): Promise<AuthResponse> {
  return postAuth("/api/register/submit", {});
}

export function requestBusinessUpgradeRequest(
  payload: BusinessUpgradePayload,
): Promise<AuthResponse> {
  return postAuth("/api/business-upgrade", payload);
}

export function requestOtpLogin(payload: OtpLoginPayload): Promise<AuthResponse> {
  return postAuth("/api/otp/request", payload);
}

export function verifyOtpLogin(payload: OtpVerifyPayload): Promise<AuthResponse> {
  return postAuth("/api/otp/verify", payload);
}

export function sendRegistrationCodeRequest(
  payload: SendVerificationCodePayload,
): Promise<AuthResponse> {
  return postAuth("/api/verification/send", payload);
}

export function updateVerificationContactRequest(
  payload: UpdateVerificationContactPayload,
): Promise<AuthResponse> {
  return patchAuth("/api/verification/contact", payload);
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

export async function switchRoleRequest(role: Role): Promise<User> {
  const { data } = await api.patch<User>("/api/user/active-role", { role });
  return data;
}

export async function resubmitAccountVerification(): Promise<User> {
  const { data } = await api.post<User>("/api/account-verification/resubmit");
  return data;
}

export async function listAccountVerifications(): Promise<AccountReviewItem[]> {
  const { data } = await api.get<AccountReviewItem[]>("/api/account-verifications");
  return data;
}

export async function reviewAccountVerification(
  userId: number,
  status: "approved" | "rejected" | "revoked",
  reason?: string,
  options?: { trust_badge?: TrustBadge; review_type?: "account" | "business_upgrade" },
): Promise<void> {
  await api.patch(`/api/account-verifications/${userId}`, {
    status,
    reason,
    ...options,
  });
}

export async function downloadAccountVerificationDocument(userId: number): Promise<Blob> {
  const { data } = await api.get<Blob>(`/api/account-verifications/${userId}/document`, {
    responseType: "blob",
  });
  return data;
}

export async function downloadDocumentFile(documentId: number): Promise<Blob> {
  const { data } = await api.get<Blob>(`/api/documents/${documentId}/file`, {
    responseType: "blob",
  });
  return data;
}

export async function regenerateBranchInvite(branchId: number): Promise<BranchWithPending> {
  const { data } = await api.post<BranchWithPending>(`/api/branches/${branchId}/regenerate-invite`);
  return data;
}

export async function reviewBranchManager(
  branchId: number,
  userId: number,
  payload: { status: "approved" | "rejected"; reason?: string },
): Promise<{ message: string; branch: BranchWithPending; manager: User }> {
  const { data } = await api.patch<{
    message: string;
    branch: BranchWithPending;
    manager: User;
  }>(`/api/branches/${branchId}/managers/${userId}/review`, payload);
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

export async function logoutRequest(options?: { forgetDevice?: boolean }): Promise<void> {
  const forgetDevice = Boolean(options?.forgetDevice);
  const deviceToken =
    typeof window !== "undefined" ? window.localStorage.getItem(DEVICE_TOKEN_KEY) : null;

  try {
    await api.post(
      "/api/logout",
      forgetDevice
        ? { forget_device: true, ...(deviceToken ? { device_token: deviceToken } : {}) }
        : {},
    );
  } finally {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(TOKEN_KEY);
      // Keep the 30-day trusted device token across normal logouts.
      if (forgetDevice) {
        window.localStorage.removeItem(DEVICE_TOKEN_KEY);
      }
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
