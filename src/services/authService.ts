import { API_ENDPOINTS } from "@/config/api";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system";
import { Platform } from "react-native";

const AUTH_TOKEN_KEY = "@chintiaapp_token";
const AUTH_USER_KEY = "@chintiaapp_user";

export interface UserData {
  id: number;
  name: string;
  email: string;
  no_hp: string | null;
  foto: string | null;
}

export interface AuthResponse {
  success: boolean;
  message: string;
  token: string;
  user: UserData;
}

export interface AuthSession {
  token: string;
  user: UserData;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  no_hp: string;
  password: string;
  password_confirmation: string;
}

export interface UpdateProfilePayload {
  name: string;
  email: string;
  no_hp: string;
}

export interface UpdatePasswordPayload {
  current_password: string;
  password: string;
  password_confirmation: string;
}

export interface ProfileResponse {
  success: boolean;
  message?: string;
  user: UserData;
  foto_url?: string;
}

export interface BasicMessageResponse {
  success: boolean;
  message: string;
}

export interface PhotoUploadAsset {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
}

export class UnauthorizedError extends Error {
  constructor(message = "Sesi login telah berakhir. Silakan login kembali.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

function isNetworkError(error: unknown): boolean {
  if (error instanceof TypeError) {
    return true;
  }
  if (error instanceof Error) {
    return (
      error.name === "FetchError" ||
      error.message.startsWith("fetch failed:") ||
      error.message.includes("Network request failed")
    );
  }
  return false;
}

function toNetworkError(error: unknown, fallbackMessage: string): never {
  if (isNetworkError(error)) {
    throw new Error(fallbackMessage);
  }
  throw error;
}

// Helper pembantu agar parsing error dari Laravel seragam dan rapi
async function handleApiResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401) {
      throw new UnauthorizedError(
        data?.message || "Sesi login telah berakhir. Silakan login kembali.",
      );
    }
    // Jika Laravel mengembalikan error validasi 422 (misal: { errors: { email: ["..."] } })
    if (data?.errors) {
      const firstKey = Object.keys(data.errors)[0];
      const firstMsg = data.errors[firstKey]?.[0];
      if (firstMsg) {
        throw new Error(firstMsg);
      }
    }
    throw new Error(
      data?.message ||
        `Permintaan gagal dengan status HTTP ${response.status}.`,
    );
  }

  return data as T;
}

// 1. Perintah API Login
export async function loginApi(payload: LoginPayload): Promise<AuthResponse> {
  try {
    const response = await fetch(API_ENDPOINTS.LOGIN, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    return await handleApiResponse<AuthResponse>(response);
  } catch (error) {
    toNetworkError(
      error,
      "Tidak dapat terhubung ke server. Periksa koneksi internet Anda dan coba lagi.",
    );
  }
}

// 2. Perintah API Register
export async function registerApi(
  payload: RegisterPayload,
): Promise<AuthResponse> {
  try {
    const response = await fetch(API_ENDPOINTS.REGISTER, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    return await handleApiResponse<AuthResponse>(response);
  } catch (error) {
    toNetworkError(
      error,
      "Tidak dapat terhubung ke server. Periksa koneksi internet Anda dan coba lagi.",
    );
  }
}

// 3. Perintah API Logout (Menghapus token di database server)
export async function logoutApi(token: string): Promise<void> {
  try {
    await fetch(API_ENDPOINTS.LOGOUT, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // Jika jaringan sedang terputus saat logout, sesi lokal di HP tetap kita bersihkan
  }
}

// 4. Helper Penyimpanan Sesi AsyncStorage (Simpan, Baca, Hapus)
export async function saveAuthSession(
  user: UserData,
  token: string,
): Promise<void> {
  await AsyncStorage.multiSet([
    [AUTH_TOKEN_KEY, token],
    [AUTH_USER_KEY, JSON.stringify(user)],
  ]);
}

export async function getAuthSession(): Promise<AuthSession | null> {
  const values = await AsyncStorage.multiGet([AUTH_TOKEN_KEY, AUTH_USER_KEY]);
  const token = values[0]?.[1];
  const userJson = values[1]?.[1];

  if (!token || !userJson) {
    return null;
  }

  try {
    return { token, user: JSON.parse(userJson) as UserData };
  } catch {
    return null;
  }
}

export async function clearAuthSession(): Promise<void> {
  await AsyncStorage.multiRemove([AUTH_TOKEN_KEY, AUTH_USER_KEY]);
}
// 5. Ambil Profil Terbaru dari Server Laravel
export async function fetchProfileApi(token: string): Promise<ProfileResponse> {
  try {
    const response = await fetch(API_ENDPOINTS.PROFILE, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    });
    return await handleApiResponse<ProfileResponse>(response);
  } catch (error) {
    toNetworkError(
      error,
      "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.",
    );
  }
}

// 6. Perbarui Nama, Email, dan Nomor HP
export async function updateProfileApi(
  token: string,
  payload: UpdateProfilePayload,
): Promise<ProfileResponse> {
  try {
    const response = await fetch(API_ENDPOINTS.UPDATE_PROFILE, {
      method: "PUT",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    return await handleApiResponse<ProfileResponse>(response);
  } catch (error) {
    toNetworkError(
      error,
      "Gagal menghubungi server saat menyimpan profil. Periksa koneksi internet Anda.",
    );
  }
}

// 7. Ganti Kata Sandi
export async function updatePasswordApi(
  token: string,
  payload: UpdatePasswordPayload,
): Promise<BasicMessageResponse> {
  try {
    const response = await fetch(API_ENDPOINTS.UPDATE_PASSWORD, {
      method: "PUT",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    return await handleApiResponse<BasicMessageResponse>(response);
  } catch (error) {
    toNetworkError(
      error,
      "Gagal menghubungi server saat mengganti kata sandi. Periksa koneksi internet Anda.",
    );
  }
}

// 8. Upload Foto Profil - FormData sederhana tanpa base64
export async function uploadProfilePhotoApi(
  token: string,
  asset: PhotoUploadAsset,
): Promise<ProfileResponse> {
  try {
    const formData = new FormData();
    
    // Buat file object untuk FormData
    const fileUri = asset.uri;
    const fileName = asset.fileName || `photo_${Date.now()}.jpg`;
    const mimeType = asset.mimeType || "image/jpeg";
    
    // @ts-ignore - FormData di React Native support file object
    formData.append('foto', {
      uri: fileUri,
      name: fileName,
      type: mimeType,
    });

    const response = await fetch(API_ENDPOINTS.UPDATE_PHOTO, {
      method: "POST",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        // JANGAN set Content-Type, biar auto-detect multipart boundary
      },
      body: formData,
    });

    return await handleApiResponse<ProfileResponse>(response);
  } catch (error) {
    toNetworkError(
      error,
      "Gagal mengunggah foto ke server. Periksa koneksi internet Anda dan coba lagi.",
    );
  }
}

// 9. Perbarui Data User Tersimpan di AsyncStorage Tanpa Menghapus Token
export async function updateStoredUser(user: UserData): Promise<void> {
  await AsyncStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
}
