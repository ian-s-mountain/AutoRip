/**
 * One physical drive, so at most one process may read it at a time: either a
 * disc analysis (HandBrakeCLI --scan / cdparanoia -Q) or a rip batch. Running
 * both at once makes them fight over the same head (a scan launched while a
 * rip is encoding slows the rip down, and on a damaged disc both stall).
 *
 * Acquire/release are synchronous on purpose: Node runs them on one thread,
 * so checking and taking the lock before the first `await` makes it race-free
 * (two concurrent POST /rip/batch or /disc/scan cannot both pass the check).
 */
export type DriveActivity = "idle" | "scanning" | "ripping";

let holder: Exclude<DriveActivity, "idle"> | null = null;

export class DriveBusyError extends Error {
  readonly code = "busy";
  constructor(readonly activity: Exclude<DriveActivity, "idle">) {
    super(
      activity === "ripping"
        ? "Un rip est en cours : le lecteur est occupé jusqu'à la fin du rip."
        : "Une analyse du disque est en cours : le lecteur est occupé."
    );
  }
}

export function acquireDrive(activity: Exclude<DriveActivity, "idle">): void {
  if (holder) throw new DriveBusyError(holder);
  holder = activity;
}

export function releaseDrive(activity: Exclude<DriveActivity, "idle">): void {
  if (holder === activity) holder = null;
}

export function currentDriveActivity(): DriveActivity {
  return holder ?? "idle";
}
