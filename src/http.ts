export class SmokeError extends Error {}

export function setting(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && !/^your_.*_here$/.test(value) ? value : undefined;
}

export function requireSetting(name: string): string {
  const value = setting(name);
  if (!value) throw new SmokeError(`Missing ${name}. Set it privately in .env.local.`);
  if (/[^\x21-\x7e]/.test(value)) {
    throw new SmokeError(`${name} contains whitespace or unsupported characters. Copy only the value from its dashboard.`);
  }
  return value;
}

async function statusAdvice(provider: string, response: Response): Promise<string> {
  switch (response.status) {
    case 400:
      if (provider === "Gemini") {
        const body = await response.json().catch(() => null);
        if (Array.isArray(body?.error?.details) &&
            body.error.details.some((detail: { reason?: string } | null) =>
              detail?.reason === "API_KEY_INVALID" || detail?.reason === "API_KEY_EXPIRED")) {
          return "The API key is invalid or expired. Check the Google AI Studio key.";
        }
      }
      return "Check the configured model or voice ID and the documented request format.";
    case 401:
      return "Check the API key in the provider dashboard.";
    case 403:
      return "Check key restrictions and whether this project or workspace can use the endpoint.";
    case 404:
      return "Check whether the requested model, voice, or endpoint is available to this account.";
    case 429: {
      const retryAfter = response.headers.get("retry-after");
      const retryHint = retryAfter && /^\d{1,7}$/.test(retryAfter)
        ? ` The service suggests waiting at least ${retryAfter} seconds.` : "";
      return `Rate limit or quota reached. Check provider usage and retry after capacity returns.${retryHint}`;
    }
    default:
      return response.status >= 500
        ? "The provider returned a server error. Check its status and retry later."
        : "Check provider access and the documented API configuration.";
  }
}

export async function request<T>(
  provider: string,
  operation: string,
  url: string,
  init: RequestInit,
  decode: (response: Response) => Promise<T>,
): Promise<T> {
  const signal = AbortSignal.timeout(30_000);
  const label = `${provider} ${operation}`;
  const started = performance.now();
  try {
    // Refuse redirects so a request cannot forward credentials to another endpoint.
    const response = await fetch(url, { ...init, redirect: "error", signal });
    console.log(`${label}: HTTP ${response.status}, headers received in ${Math.round(performance.now() - started)} ms.`);
    if (!response.ok) {
      const advice = await statusAdvice(provider, response);
      await response.body?.cancel().catch(() => {});
      throw new SmokeError(`${label} returned HTTP ${response.status}. ${advice}`);
    }
    return await decode(response);
  } catch (error) {
    if (error instanceof SmokeError) throw error;
    if (signal.aborted) {
      throw new SmokeError(`${label} timed out after 30 seconds. Check connectivity and retry.`);
    }
    if (error instanceof SyntaxError) {
      throw new SmokeError(`${label} returned unreadable JSON. Check provider status and retry.`);
    }
    throw new SmokeError(`${label} failed before a usable response. Check DNS, HTTPS, and network access.`);
  } finally {
    console.log(`${label}: request completed in ${Math.round(performance.now() - started)} ms.`);
  }
}
