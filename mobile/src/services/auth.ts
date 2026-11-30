import * as SecureStore from 'expo-secure-store';

const API_BASE_URL = 'https://shebaorg.vercel.app';

async function postAuthRequest(path: string, body: Record<string, string>) {
  const response = await fetch(`${API_BASE_URL}/api/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json();

  if (!response.ok || !data.success) {
    throw new Error(data.message || 'অনুরোধটি সম্পন্ন করা যায়নি');
  }

  return data;
}

export const authService = {
  async sendOTP(phone: string) {
    return postAuthRequest('send-otp', { phone });
  },

  async verifyOTP(phone: string, otp: string) {
    const data = await postAuthRequest('verify-otp', { phone, otp });
    const authToken = data.authToken;

    if (typeof authToken !== 'string' || !authToken) {
      throw new Error('যাচাইকরণের পর নিরাপদ সেশন পাওয়া যায়নি');
    }

    await SecureStore.setItemAsync('authToken', authToken);
    await SecureStore.setItemAsync('userPhone', phone);
    return data;
  },

  async logout() {
    await SecureStore.deleteItemAsync('authToken');
    await SecureStore.deleteItemAsync('userPhone');
    await SecureStore.deleteItemAsync('pinSet');
  },

  async getAuthToken() {
    return SecureStore.getItemAsync('authToken');
  },
};
