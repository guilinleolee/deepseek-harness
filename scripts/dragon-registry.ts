/**
 * Read one optional string field from an untrusted registry record. A value
 * of any other type reads as the fallback, so a malformed registry cannot
 * stringify an object into `[object Object]`.
 * @param record - the registry record to read; any declared record interface,
 *   which TypeScript does not widen to an index signature on its own.
 * @param field - the field name to read.
 * @param fallback - the value an absent or non-string field reads as.
 * @returns the field's string value, or the fallback.
 */
export function readStringField(record: object, field: string, fallback = ''): string {
  const value: unknown = (record as Record<string, unknown>)[field]
  return typeof value === 'string' ? value : fallback
}
