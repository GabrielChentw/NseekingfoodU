import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";

export async function invoke<T>(name: string, input: Record<string, unknown> = {}): Promise<T> {
  return (await httpsCallable<Record<string, unknown>, T>(functions, name)(input)).data;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "操作失敗，請再試一次";
}
