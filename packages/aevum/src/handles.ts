import { keccak256, stringToHex } from "viem";

export const HANDLE_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

/** Lowercase and validate a payee handle the same way PayeeCopilot does. */
export function normalizeHandle(raw: string): string {
  const handle = raw.trim().replace(/^@/, "").toLowerCase();
  if (handle.length < 3 || handle.length > 32) {
    throw new Error("Handles must be 3 to 32 characters.");
  }
  if (!HANDLE_PATTERN.test(handle) || handle.includes("--")) {
    throw new Error("Handles can only use letters, numbers and single hyphens, and cannot start or end with a hyphen.");
  }
  return handle;
}

export function tryNormalizeHandle(raw: string): string | null {
  try {
    return normalizeHandle(raw);
  } catch {
    return null;
  }
}

/** keccak256 of the UTF-8 bytes of the normalized handle (matches the contract). */
export function hashHandle(raw: string): `0x${string}` {
  return keccak256(stringToHex(normalizeHandle(raw)));
}
