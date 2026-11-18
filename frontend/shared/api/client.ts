import axios from "axios";

export const TOKEN_KEY = "cropdirect_token";
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  withXSRFToken: true,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = window.localStorage.getItem(TOKEN_KEY);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

export async function ensureCsrfCookie(): Promise<void> {
  try {
    await api.get("/sanctum/csrf-cookie");
  } catch {
    // Bearer-token auth still works when the CSRF endpoint is unavailable.
  }
}

interface ApiErrorShape {
  response?: {
    status?: number;
    data?: {
      message?: string;
      errors?: Record<string, string[]>;
    };
  };
  message?: string;
}

export function getErrorMessage(error: unknown): string {
  const shaped = error as ApiErrorShape;
  const validation = shaped.response?.data?.errors;
  if (validation) {
    const first = Object.values(validation)[0];
    if (first?.[0]) return first[0];
  }
  if (shaped.response?.data?.message) return shaped.response.data.message;
  if (shaped.message) return shaped.message;
  return "Something went wrong. Please try again.";
}

export function isUnauthorized(error: unknown): boolean {
  return (error as ApiErrorShape).response?.status === 401;
}

export function isForbidden(error: unknown): boolean {
  return (error as ApiErrorShape).response?.status === 403;
}

export function isNotFound(error: unknown): boolean {
  return (error as ApiErrorShape).response?.status === 404;
}
