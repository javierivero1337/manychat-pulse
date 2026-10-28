export type LogLevel = "info" | "warn" | "error";

// One JSON line per call on stdout, so Railway's log view parses it as-is.
export function log(level: LogLevel, msg: string, data?: unknown): void {
  const line = JSON.stringify({
    t: new Date().toISOString(),
    level,
    msg,
    data: data ?? null,
  });
  process.stdout.write(line + "\n");
}
