import type { TokenProvider, TokenInfo } from '@kickstart/core';
import { getMsalInstance, isMsalConfigured } from './msal-config';
import type { SilentRequest, PopupRequest } from '@azure/msal-browser';

export function createMsalTokenProvider(): TokenProvider | null {
  if (!isMsalConfigured()) return null;

  const provider: TokenProvider = async (scopes: string[]): Promise<TokenInfo> => {
    const pca = await getMsalInstance();
    const accounts = pca.getAllAccounts();
    const account = accounts[0] ?? undefined;

    if (account) {
      try {
        const silentRequest: SilentRequest = { scopes, account };
        const result = await pca.acquireTokenSilent(silentRequest);
        return {
          accessToken: result.accessToken,
          expiresAt: Math.floor(result.expiresOn!.getTime() / 1000),
          scopes: result.scopes,
        };
      } catch {
        // silent failed — fall through to popup
      }
    }

    const popupRequest: PopupRequest = { scopes };
    const result = await pca.acquireTokenPopup(popupRequest);
    return {
      accessToken: result.accessToken,
      expiresAt: Math.floor(result.expiresOn!.getTime() / 1000),
      scopes: result.scopes,
    };
  };

  return provider;
}
