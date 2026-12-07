import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions } from "firebase/functions";

const env = import.meta.env;
export const fixture = env.VITE_APP_SERVICES_MODE !== "google";
if (env.VITE_APP_SERVICES_MODE && !["fixture", "google"].includes(env.VITE_APP_SERVICES_MODE)) {
  throw new Error("Unknown app services mode");
}
if (fixture && (!env.DEV && env.VITE_APP_SERVICES_MODE !== "fixture")) {
  throw new Error("Build with an explicit app services mode");
}
if (!fixture && (!env.VITE_FIREBASE_PROJECT_ID || !env.VITE_FIREBASE_API_KEY || !env.VITE_FIREBASE_AUTH_DOMAIN || !env.VITE_FIREBASE_APP_ID)) {
  throw new Error("Google-mode Firebase configuration is incomplete");
}
const app = initializeApp(fixture
  ? { projectId: "demo-nseekingfoodu", apiKey: "demo-key", authDomain: "demo-nseekingfoodu.firebaseapp.com" }
  : { projectId: env.VITE_FIREBASE_PROJECT_ID, apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, appId: env.VITE_FIREBASE_APP_ID });

export const auth = getAuth(app);
export const db = getFirestore(app);
export const functions = getFunctions(app, "asia-east1");
if (fixture) {
  const host = env.VITE_EMULATOR_HOST || window.location.hostname;
  if (!["localhost", "127.0.0.1"].includes(host)) throw new Error("Fixture mode requires a local emulator");
  connectAuthEmulator(auth, "http://" + host + ":9099", { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
  connectFunctionsEmulator(functions, host, 5001);
}
