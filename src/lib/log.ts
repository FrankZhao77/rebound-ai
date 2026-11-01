// The only logger in the app. It takes event names and short codes, so health details
// and user text can't end up in hosting logs or error reports.
type SafeValue = string | number | boolean | null;

const SAFE_VALUE = /^[\w .:-]{0,64}$/;

export function logEvent(event: string, meta: Record<string, SafeValue> = {}): void {
  const safe: Record<string, SafeValue> = {};
  for (const [key, value] of Object.entries(meta)) {
    safe[key] = typeof value === "string" && !SAFE_VALUE.test(value) ? "[removed]" : value;
  }
  console.info(JSON.stringify({ event, ...safe }));
}

export function logError(event: string, error: unknown): void {
  const name = error instanceof Error ? error.name : "UnknownError";
  const status = typeof error === "object" && error !== null && "status" in error ? error.status : null;
  console.error(JSON.stringify({ event, error: name, status: typeof status === "number" ? status : null }));
}
