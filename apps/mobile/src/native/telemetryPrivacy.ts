// Preserve only fixed ECMAScript categories, never a caller-named class.
const exceptionKinds = new Set(["Error", "EvalError", "RangeError", "ReferenceError", "SyntaxError", "TypeError", "URIError", "AggregateError"]);
const flows = new Set(["startup", "directory", "team", "league", "profile", "posting", "feed"]);
const id = (value: unknown) => typeof value === "string" && /^[a-f0-9-]{16,40}$/i.test(value) ? value : undefined;
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : undefined;
const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const records = (value: unknown, limit: number) =>
  Array.isArray(value) ? value.slice(0, limit).flatMap(item => { const row = record(item); return row ? [row] : []; }) : [];

export function nativeTelemetryDsn(value: unknown) {
  if (typeof value !== "string" || value.length > 512 || value.trim() !== value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !/^[A-Za-z0-9]{8,128}$/.test(url.username) ||
      url.password || url.search || url.hash || !/^(?:\/[A-Za-z0-9._-]+)*\/[0-9]+\/?$/.test(url.pathname)) return undefined;
    return value;
  } catch {
    return undefined;
  }
}

function bundledLocation(value: unknown) {
  if (typeof value !== "string") return undefined;
  const path = value.split("?")[0].replace(/^https?:\/\/[^/]+/, "");
  return /^(?:app:\/\/\/|\/)?(?:index(?:\.(?:android|ios))?\.bundle|main\.jsbundle)$/.test(path) || /^\/_expo\/static\/js\/(?:ios|android|web)\/entry-[a-f0-9]+\.js$/.test(path) ? path : undefined;
}

// Rebuild events from an allowlist. Scrubbing only familiar sensitive field names
// misses review/message content nested in arbitrary integration data.
export function privateEvent<T extends object>(input: T): T {
  const event = input as Record<string, unknown>;
  const trace = record(record(event.contexts)?.trace);
  const exception = record(event.exception);
  const debug = record(event.debug_meta);
  const bundles = new Set<string>();
  const safe = {
    event_id: id(event.event_id), timestamp: number(event.timestamp), start_timestamp: number(event.start_timestamp),
    platform: "javascript", level: event.level === "fatal" ? "fatal" : "error",
    release: typeof event.release === "string" && /^online\.hoopcheck\.app@\d+\.\d+\.\d+(?:\+\d+)?$/.test(event.release) ? event.release : undefined,
    dist: typeof event.dist === "string" && /^\d+$/.test(event.dist) ? event.dist : undefined,
    type: event.type === "transaction" ? "transaction" : undefined,
    transaction: typeof event.transaction === "string" && flows.has(event.transaction) ? event.transaction : undefined,
    contexts: trace ? { trace: { trace_id: id(trace.trace_id), span_id: id(trace.span_id), op: "app.flow" } } : undefined,
    exception: exception ? { values: records(exception.values, 8).map(value => ({
      type: typeof value.type === "string" && exceptionKinds.has(value.type) ? value.type : "Error",
      value: "App error — content redacted",
      mechanism: typeof record(value.mechanism)?.handled === "boolean"
        ? { type: "generic", handled: record(value.mechanism)?.handled }
        : undefined,
      stacktrace: { frames: records(record(value.stacktrace)?.frames, 100).map(frame => {
        // Sentry joins the frame's abs_path to debug_meta.images[].code_file.
        // Use the same allowlist on both sides and never forward the raw paths.
        const filename = bundledLocation(frame.filename);
        const absPath = bundledLocation(frame.abs_path) ?? filename;
        if (absPath) bundles.add(absPath);
        return { filename, abs_path: absPath, lineno: number(frame.lineno), colno: number(frame.colno), in_app: frame.in_app === true };
      }) },
    })) } : undefined,
    // Raw span descriptions/data, breadcrumbs, requests, user context, logs,
    // attachments and arbitrary extras are deliberately never forwarded.
    spans: event.type === "transaction" ? [] : undefined,
    debug_meta: debug ? { images: records(debug.images, 32).flatMap(image => {
      const codeFile = bundledLocation(image.code_file);
      const debugId = id(image.debug_id);
      return image.type === "sourcemap" && debugId && codeFile && bundles.has(codeFile)
        ? [{ type: "sourcemap", debug_id: debugId, code_file: codeFile }] : [];
    }) } : undefined,
  };
  return safe as T;
}
