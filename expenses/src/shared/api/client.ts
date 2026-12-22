/**
 * Centralized API Client
 * Provides a unified interface for all API calls with:
 * - Authentication handling
 * - Retry logic with exponential backoff
 * - Error handling and user notifications
 * - Offline support
 * - Type safety
 */

import { getApiBaseUrl, fetchWithFallback } from '@shared/utils/apiBase';
import { retryWithBackoff, retryPresets } from '@shared/utils/retry';
import { logger } from '@shared/utils/logger';
import { isOnline } from '@shared/utils/indexedDB';
import { logout } from '@shared/context/actions';

export interface ApiClientConfig {
  token: string;
  skipAuth?: boolean;
  showNotification?: (
    message: string,
    type: string,
    options?: { groupId?: string; duration?: number }
  ) => void;
  dataDispatch?: (action: any) => void;
  dispatch?: (action: any) => void;
  retryConfig?: typeof retryPresets.standard;
  /** Called when session expires (403); use to redirect to login */
  onSessionExpired?: () => void;
}

export interface ApiRequestOptions extends RequestInit {
  skipRetry?: boolean;
  skipAuth?: boolean;
}

export interface ApiResponse<T = any> {
  data: T | null;
  error: Error | null;
  success: boolean;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/**
 * Centralized API Client Class
 */
class ApiClient {
  private token: string;
  private skipAuth?: boolean;
  private showNotification?: (
    message: string,
    type: string,
    options?: { groupId?: string; duration?: number }
  ) => void;
  private dataDispatch?: (action: any) => void;
  private dispatch?: (action: any) => void;
  private retryConfig: typeof retryPresets.standard;
  private onSessionExpired?: () => void;

  constructor(config: ApiClientConfig) {
    this.token = config.token;
    this.skipAuth = config.skipAuth;
    this.showNotification = config.showNotification;
    this.dataDispatch = config.dataDispatch;
    this.dispatch = config.dispatch;
    this.retryConfig = config.retryConfig || retryPresets.standard;
    this.onSessionExpired = config.onSessionExpired;
  }

  /**
   * Create authenticated headers
   */
  private createHeaders(skipAuth: boolean = false): Headers {
    const headers = new Headers({
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });

    if (!skipAuth && this.token) {
      headers.set('JWT-Authorization', `Bearer ${this.token}`);
    }

    return headers;
  }

  private isAuthFailure(status: number): boolean {
    return status === 401 || status === 403;
  }

  private expireSession(): never {
    if (this.dispatch && this.dataDispatch) {
      logout(this.dispatch, this.dataDispatch);
    } else {
      localStorage.removeItem('currentUser');
      localStorage.removeItem('token');
    }
    if (this.showNotification) {
      this.showNotification(
        'Session expired. Please log in again.',
        'error',
        { groupId: 'session-expired', duration: 10000 }
      );
    }
    this.onSessionExpired?.();
    throw new HttpError(403, 'Session expired. Please log in again.');
  }

  /** One Drupal `/jwt/token` refresh. Returns false when the session is dead. */
  private async refreshJwtOnce(): Promise<boolean> {
    try {
      const refreshResponse = await fetchWithFallback(
        `${getApiBaseUrl()}/jwt/token`,
        { method: 'GET', headers: this.createHeaders() }
      );
      if (!refreshResponse.ok) return false;
      const text = await refreshResponse.text().catch(() => '');
      if (!text) return true;
      try {
        const parsed = JSON.parse(text) as {
          token?: string;
          jwt_token?: string;
          access_token?: string;
        };
        const next = parsed.token || parsed.jwt_token || parsed.access_token;
        if (next) this.token = String(next);
      } catch {
        // Drupal may return a bare JWT string.
        const trimmed = text.trim().replace(/^"|"$/g, '');
        if (trimmed && !trimmed.startsWith('{')) this.token = trimmed;
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Handle API errors
   */
  private async handleErrorResponse(
    response: Response,
    _url: string
  ): Promise<never> {
    const errorText = await response.text().catch(() => response.statusText);
    const errorMessage = errorText || response.statusText || 'Request failed';

    throw new HttpError(
      response.status,
      `HTTP ${response.status}: ${errorMessage}`
    );
  }

  /**
   * Parse response based on content type
   */
  private async parseResponse<T>(response: Response): Promise<T | null> {
    const contentType = response.headers.get('content-type');
    const contentLength = response.headers.get('content-length');

    // Handle empty responses
    if (contentLength === '0' || !contentType) {
      return null;
    }

    // Handle JSON responses
    if (contentType && contentType.includes('application/json')) {
      const text = await response.text();
      if (!text || text.trim() === '') {
        return null;
      }
      try {
        return JSON.parse(text) as T;
      } catch (error) {
        logger.warn('Failed to parse JSON response:', error);
        throw new Error('Failed to parse server response');
      }
    }

    // Handle text responses
    return (await response.text()) as unknown as T;
  }

  /**
   * Make API request with retry logic
   */
  async request<T = any>(
    endpoint: string,
    options: ApiRequestOptions = {}
  ): Promise<ApiResponse<T>> {
    const { skipRetry = false, skipAuth = false, ...fetchOptions } = options;

    // Check if online
    if (!isOnline()) {
      const error = new Error('No internet connection');
      // Don't spam global error notifications here; offline-first flows
      // handle their own UX and we already have an offline indicator.
      return {
        data: null,
        error,
        success: false,
      };
    }

    let url = endpoint.startsWith('http')
      ? endpoint
      : `${getApiBaseUrl()}${endpoint}`.replace(/([^:]\/)\/+/g, '$1');

    const extraHeaders = fetchOptions.headers;

    const buildRequestOptions = (): RequestInit => {
      const headers = this.createHeaders(skipAuth);
      if (extraHeaders) {
        if (extraHeaders instanceof Headers) {
          extraHeaders.forEach((value, key) => {
            headers.set(key, value);
          });
        } else {
          Object.entries(extraHeaders).forEach(([key, value]) => {
            headers.set(key, String(value));
          });
        }
      }
      return { ...fetchOptions, headers };
    };

    const send = () => fetchWithFallback(url, buildRequestOptions());

    const recoverAuth = async (response: Response): Promise<Response> => {
      if (
        skipAuth ||
        !this.isAuthFailure(response.status) ||
        url.includes('/jwt/token')
      ) {
        return response;
      }
      logger.error(`API request unauthorized (${response.status})`);
      const refreshed = await this.refreshJwtOnce();
      if (!refreshed) this.expireSession();
      const retried = await send();
      if (this.isAuthFailure(retried.status)) this.expireSession();
      return retried;
    };

    try {
      let response: Response;

      if (skipRetry) {
        response = await send();
      } else {
        // Use retry logic. fetchWithFallback also tries the other API host.
        const retryResult = await retryWithBackoff(
          async () => {
            const res = await send();
            // 401/403 are recovered once after retries, not retried as network errors.
            if (!res.ok && !this.isAuthFailure(res.status)) {
              await this.handleErrorResponse(res, url);
            }
            return res;
          },
          {
            ...this.retryConfig,
            onRetry: (attempt, error) => {
              logger.warn(
                `Retrying API request to ${endpoint} (attempt ${attempt}):`,
                error
              );
            },
          }
        );

        if (!retryResult.success) {
          const error =
            retryResult.error instanceof Error
              ? retryResult.error
              : new Error('Request failed after retries');

          if (this.showNotification) {
            const errorMessage =
              error.message || 'Network error. Please try again.';
            this.showNotification(errorMessage, 'error');
          }
          return {
            data: null,
            error,
            success: false,
          };
        } else {
          response = retryResult.data!;
        }
      }

      response = await recoverAuth(response);
      if (!response.ok) {
        await this.handleErrorResponse(response, url);
      }

      // Parse response
      const data = await this.parseResponse<T>(response);

      return {
        data,
        error: null,
        success: true,
      };
    } catch (error) {
      const apiError =
        error instanceof Error
          ? error
          : new Error('An unexpected error occurred');

      logger.error(`API request failed for ${endpoint}:`, apiError);

      if (this.showNotification) {
        const errorMessage =
          apiError.message || 'An error occurred. Please try again.';
        this.showNotification(errorMessage, 'error');
      }

      return {
        data: null,
        error: apiError,
        success: false,
      };
    }
  }

  /**
   * GET request
   */
  async get<T = any>(
    endpoint: string,
    options?: ApiRequestOptions
  ): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { ...options, method: 'GET' });
  }

  /**
   * POST request
   */
  async post<T = any>(
    endpoint: string,
    body?: any,
    options?: ApiRequestOptions
  ): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  /**
   * PATCH request
   */
  async patch<T = any>(
    endpoint: string,
    body?: any,
    options?: ApiRequestOptions
  ): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  /**
   * DELETE request
   */
  async delete<T = any>(
    endpoint: string,
    options?: ApiRequestOptions
  ): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { ...options, method: 'DELETE' });
  }

  /**
   * Update token
   */
  updateToken(token: string): void {
    this.token = token;
  }

  /**
   * Update notification handler
   */
  updateNotificationHandler(
    handler: (message: string, type: string) => void
  ): void {
    this.showNotification = handler;
  }
}

/**
 * Create API client instance
 */
export function createApiClient(config: ApiClientConfig): ApiClient {
  return new ApiClient(config);
}

/**
 * API endpoints constants
 */
export const API_ENDPOINTS = {
  // Auth
  LOGIN: '/user/login/google?_format=json',
  TOKEN_REFRESH: '/jwt/token',

  // Expenses & Income
  EXPENSES: '/api/expenses',
  EXPENSE: (id: string) => `/node/${id}?_format=json`,
  CREATE_NODE: '/node?_format=json',

  // Loans
  LOANS: '/api/loans',
  LOAN: (id: string) => `/node/${id}?_format=json`,
  LOAN_PAYMENTS: (loanId: string) => `/api/payments/${loanId}`,
} as const;

export { ApiClient };
export default ApiClient;
