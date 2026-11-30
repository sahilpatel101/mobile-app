import * as Crypto from 'expo-crypto';

/** Idempotency key sent as `mobile_request_id` with every document create. */
export function newRequestId(): string {
  return Crypto.randomUUID();
}
