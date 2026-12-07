// Where the scheduler may send a notification. The database refuses other
// values when they are saved (is_allowed_push_subscription / is_allowed_push_token
// in migration 20261213000000); this checks again before sending, so a value
// stored before that rule, or by a bug, is never used to make a request.

const PUSH_SERVICE_HOST =
  /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com)$/;

export function isAllowedPushSubscription(
  subscription: unknown
): subscription is { endpoint: string; keys?: Record<string, string> } {
  if (!subscription || typeof subscription !== "object") return false;
  const endpoint = (subscription as { endpoint?: unknown }).endpoint;
  if (typeof endpoint !== "string" || endpoint.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    url.port === "" &&
    PUSH_SERVICE_HOST.test(url.hostname)
  );
}

export function isAllowedPushToken(token: unknown): token is string {
  return typeof token === "string" && /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/.test(token);
}
