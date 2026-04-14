export interface DeviceCodeState {
  userCode: string;
  verificationUri: string;
  expiresAt: number;
}

interface DeviceCodeResponse {
  device_code: string;
  user_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
}

interface TokenResponse {
  access_token?: string;
  token_type?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

const GITHUB_CLIENT_ID = import.meta.env.VITE_GITHUB_CLIENT_ID ?? '';

export function isGitHubOAuthConfigured(): boolean {
  return GITHUB_CLIENT_ID.length > 0;
}

export async function requestDeviceCode(
  scopes: string[],
): Promise<{ state: DeviceCodeState; deviceCode: string; interval: number }> {
  const body = new URLSearchParams({
    client_id: GITHUB_CLIENT_ID,
    scope: scopes.join(' '),
  });

  const res = await fetch('/api/github-oauth/login/device/code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    throw new Error(`Device code request failed: ${res.status}`);
  }

  const data = (await res.json()) as DeviceCodeResponse;

  return {
    state: {
      userCode: data.user_code,
      verificationUri: data.verification_uri,
      expiresAt: Date.now() + data.expires_in * 1000,
    },
    deviceCode: data.device_code,
    interval: data.interval,
  };
}

export async function pollForToken(
  deviceCode: string,
  interval: number,
  expiresAt: number,
  signal?: AbortSignal,
): Promise<string> {
  const pollInterval = Math.max(interval, 5) * 1000;

  while (Date.now() < expiresAt) {
    if (signal?.aborted) throw new Error('Cancelled');

    await new Promise((resolve) => setTimeout(resolve, pollInterval));

    const body = new URLSearchParams({
      client_id: GITHUB_CLIENT_ID,
      device_code: deviceCode,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    });

    const res = await fetch('/api/github-oauth/login/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    const data = (await res.json()) as TokenResponse;

    if (data.access_token) {
      return data.access_token;
    }

    if (data.error === 'authorization_pending') {
      continue;
    }

    if (data.error === 'slow_down') {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      continue;
    }

    if (data.error === 'expired_token') {
      throw new Error('Device code expired. Please try again.');
    }

    if (data.error === 'access_denied') {
      throw new Error('Authorization was denied.');
    }

    if (data.error) {
      throw new Error(data.error_description ?? data.error);
    }
  }

  throw new Error('Device code expired. Please try again.');
}
