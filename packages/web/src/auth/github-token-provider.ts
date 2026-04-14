import type { TokenProvider, TokenInfo } from '@kickstart/core';
import {
  isGitHubOAuthConfigured,
  requestDeviceCode,
  pollForToken,
  type DeviceCodeState,
} from './github-device-flow';

type DeviceCodeCallback = (state: DeviceCodeState | null) => void;

let onDeviceCode: DeviceCodeCallback | null = null;

export function setDeviceCodeCallback(cb: DeviceCodeCallback): void {
  onDeviceCode = cb;
}

export function createGitHubTokenProvider(): TokenProvider | null {
  if (!isGitHubOAuthConfigured()) return null;

  let cachedToken: TokenInfo | null = null;

  const provider: TokenProvider = async (scopes: string[]): Promise<TokenInfo> => {
    if (cachedToken && cachedToken.expiresAt > Date.now() / 1000 + 60) {
      return cachedToken;
    }

    const { state, deviceCode, interval } = await requestDeviceCode(scopes);

    onDeviceCode?.(state);

    try {
      const accessToken = await pollForToken(
        deviceCode,
        interval,
        state.expiresAt,
      );

      // GitHub tokens don't have a defined expiry — use 8 hours
      cachedToken = {
        accessToken,
        expiresAt: Math.floor(Date.now() / 1000) + 8 * 60 * 60,
        scopes,
      };

      return cachedToken;
    } finally {
      onDeviceCode?.(null);
    }
  };

  return provider;
}
