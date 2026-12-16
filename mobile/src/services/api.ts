import * as SecureStore from 'expo-secure-store';

// Same server as the web app. Confirm this domain before release.
export const API_BASE_URL = 'https://shebaorg.vercel.app';

const SESSION_KEY = 'sessionToken';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type RequestOptions = {
  body?: Record<string, unknown>;
  auth?: boolean;
};

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Sheba-Client': 'native',
  };

  if (options.auth) {
    const token = await SecureStore.getItemAsync(SESSION_KEY);
    if (!token) {
      throw new ApiError('সেশন শেষ হয়েছে। PIN দিয়ে আবার প্রবেশ করুন।', 401);
    }
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(options.body ?? {}),
    });
  } catch {
    throw new ApiError('ইন্টারনেট সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।', 0);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(data.message || data.error || 'অনুরোধটি সম্পন্ন করা যায়নি', response.status);
  }
  return data as T;
}

export type Profile = {
  phoneNumber?: string;
  fullName?: string | null;
  balance?: number | string;
  accountType?: string;
};

/** Checks the PIN on the server. On success, stores the session token in SecureStore. */
export async function unlockWithPin(phone: string, pin: string): Promise<Profile> {
  const data = await request<{ sessionToken?: string; user?: Profile }>('/api/verify-pin', {
    body: { phone, pin },
  });

  if (typeof data.sessionToken !== 'string' || !data.sessionToken) {
    throw new ApiError('সার্ভার থেকে সেশন পাওয়া যায়নি', 500);
  }
  await SecureStore.setItemAsync(SESSION_KEY, data.sessionToken);
  return data.user ?? {};
}

/** Balance and account details. Needs a session from unlockWithPin. */
export async function getProfile(phone: string): Promise<Profile> {
  const data = await request<{ user?: Profile }>('/api/user-profile', {
    body: { phone },
    auth: true,
  });
  return data.user ?? {};
}

export async function hasSession(): Promise<boolean> {
  return (await SecureStore.getItemAsync(SESSION_KEY)) !== null;
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_KEY);
}
