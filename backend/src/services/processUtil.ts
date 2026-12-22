import type { ChildProcess } from "node:child_process";

/**
 * Stops a child process for good: SIGTERM first, then SIGKILL if it is still
 * alive after `graceMs`. HandBrakeCLI blocked on a failing sector is in an
 * uninterruptible read, so SIGTERM alone may never be acted upon; SIGKILL is
 * delivered as soon as the current read returns (a few seconds on a damaged
 * disc). Callers should still wait for the process "close" event before
 * releasing the drive.
 */
export function terminate(proc: ChildProcess, graceMs = 5000): void {
  if (proc.exitCode !== null || proc.signalCode !== null) return;
  proc.kill("SIGTERM");
  const timer = setTimeout(() => {
    if (proc.exitCode === null && proc.signalCode === null) proc.kill("SIGKILL");
  }, graceMs);
  timer.unref();
  proc.once("close", () => clearTimeout(timer));
}

/** Error raised by a disc analysis, with a code the UI can map to advice. */
export type ScanErrorCode = "timeout" | "damaged" | "no-titles" | "cancelled" | "tool" | "no-disc" | "protected" | "unverified";

export class ScanError extends Error {
  constructor(
    readonly code: ScanErrorCode,
    message: string,
    /** Raw technical detail (tool output excerpt) for logs and a "details" toggle. */
    readonly detail: string | null = null
  ) {
    super(message);
  }
}

/** Handle on a running analysis: `abort` stops it; `promise` settles only once the process has exited. */
export interface ScanHandle<T> {
  promise: Promise<T>;
  abort: (reason: "timeout" | "cancelled") => void;
}
