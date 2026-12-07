import { HttpsError } from "firebase-functions/v2/https";

export function requiredText(value: unknown, field: string, max: number) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new HttpsError("invalid-argument", field + " 格式不正確");
  }
  return value.trim();
}

export function documentId(value: unknown, field: string) {
  const id = requiredText(value, field, 128);
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new HttpsError("invalid-argument", field + " 格式不正確");
  return id;
}

export function distinctIds(value: unknown, field: string, max?: number): string[] {
  if (!Array.isArray(value) || (max !== undefined && value.length > max)) {
    throw new HttpsError("invalid-argument", field + " 數量不正確");
  }
  const ids = value.map(id => documentId(id, field));
  if (new Set(ids).size !== ids.length) throw new HttpsError("invalid-argument", field + " 不能重複");
  return ids;
}
