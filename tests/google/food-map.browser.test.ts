import { resolve } from "node:path";
import { chromium, expect as browserExpect, type Browser, type Route } from "@playwright/test";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, expect, it } from "vitest";

const webRoot = resolve("web").replaceAll("\\", "/");
const entry = "/@food-map-test.tsx";
const restaurants = [
  { id: "beef", name: "紅樓牛肉麵" },
  { id: "tofu", name: "福泉豆花" },
  { id: "rice", name: "太極飯糰" },
];
const entrySource = `
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { FoodMap } from "./src/map/FoodMap.tsx";

const restaurants = ${JSON.stringify(restaurants)};
function MapTest() {
  const [focusedId, focus] = useState(null);
  const [candidateIds, setCandidateIds] = useState(restaurants.map(restaurant => restaurant.id));
  return <>
    <FoodMap {...{ restaurants, candidateIds, focusedId, focus }} />
    <button onClick={() => setCandidateIds(ids => ids.filter(id => id !== "tofu"))}>移除豆花</button>
  </>;
}
createRoot(document.getElementById("root")).render(<MapTest />);
`;

const mapsSdk = `
window.google = { maps: {
  Map: class {
    constructor(container) { this.container = container; }
  },
  Marker: class {
    constructor({ map, title }) {
      this.button = document.createElement("button");
      this.setTitle(title);
      map.container.append(this.button);
    }
    setMap(map) { if (!map) this.button.remove(); }
    setPosition() {}
    setTitle(title) { this.button.textContent = "地圖標記 " + title; }
    addListener(event, handler) { this.button.addEventListener(event, handler); }
  }
} };
`;

let vite: ViteDevServer;
let browser: Browser;
let origin: string;

beforeAll(async () => {
  vite = await createServer({
    root: webRoot,
    cacheDir: resolve(webRoot, "node_modules/.vite-food-map-test"),
    configFile: false,
    envFile: false,
    server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
    define: {
      "import.meta.env.VITE_APP_SERVICES_MODE": JSON.stringify("google"),
      "import.meta.env.VITE_FIREBASE_PROJECT_ID": JSON.stringify("offline-maps-test"),
      "import.meta.env.VITE_FIREBASE_API_KEY": JSON.stringify("test-fixture"),
      "import.meta.env.VITE_FIREBASE_AUTH_DOMAIN": JSON.stringify("offline-maps-test.firebaseapp.com"),
      "import.meta.env.VITE_FIREBASE_APP_ID": JSON.stringify("local-app"),
      "import.meta.env.VITE_GOOGLE_MAPS_API_KEY": JSON.stringify("test-fixture"),
    },
    optimizeDeps: {
      noDiscovery: true,
      include: ["react", "react-dom/client", "react/jsx-dev-runtime", "firebase/app", "firebase/auth", "firebase/firestore", "firebase/functions"],
    },
    plugins: [{
      name: "food-map-browser-test",
      resolveId(id) { if (id === entry) return webRoot + entry; },
      load(id) { if (id === webRoot + entry) return entrySource; },
    }],
  });
  await vite.listen();
  origin = vite.resolvedUrls!.local[0]!.replace(/\/$/, "");
  browser = await chromium.launch({ channel: "chrome" });
}, 30_000);

afterAll(async () => {
  await browser?.close();
  await vite?.close();
});

async function openFoodMap(loadMaps: (route: Route) => Promise<void>) {
  const page = await browser.newPage();
  page.setDefaultTimeout(5_000);
  const detailRequests: string[] = [];
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.href === origin + "/") {
      return route.fulfill({ contentType: "text/html", body: `<meta charset="utf-8"><div id="root"></div><script type="module" src="${entry}"></script>` });
    }
    if (url.origin === origin) return route.continue();
    if (url.hostname === "maps.googleapis.com" && url.pathname === "/maps/api/js") return loadMaps(route);
    if (url.hostname === "asia-east1-offline-maps-test.cloudfunctions.net" && url.pathname === "/getRestaurantDetails") {
      const { data: { restaurantId } } = route.request().postDataJSON();
      detailRequests.push(restaurantId);
      const hours = restaurantId === "rice"
        ? { hoursText: "09:00–19:00", hoursSource: "manual" }
        : {
          hoursText: "08:00–18:00",
          hoursSource: "provider",
          attributions: [
            { provider: "Restaurant Data", providerUri: "https://provider.example/credits" },
            { provider: "Local Index", providerUri: null },
          ],
        };
      return route.fulfill({
        headers: { "access-control-allow-origin": origin },
        json: { result: { position: { lat: 24.97, lng: 121.19 }, ...hours, status: "open" } },
      });
    }
    return route.abort();
  });
  await page.goto(origin);
  await browserExpect(page.getByRole("heading", { name: "店家地圖" })).toBeVisible();
  return { page, detailRequests };
}

it("keeps every eligible store pinned and removes a closed candidate without fetching again", async () => {
  const { page, detailRequests } = await openFoodMap(route => route.fulfill({ contentType: "application/javascript", body: mapsSdk }));
  try {
    const map = page.getByRole("region", { name: "Google 店家地圖" });
    await browserExpect(map.getByRole("button")).toHaveCount(3);
    await map.getByRole("button", { name: "地圖標記 福泉豆花" }).click();
    await browserExpect(page.getByRole("button", { name: "福泉豆花", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "移除豆花" }).click();
    await browserExpect(map.getByRole("button")).toHaveCount(2);
    await browserExpect(page.getByRole("button", { name: "福泉豆花", exact: true })).toHaveCount(0);
    expect([...detailRequests].sort()).toEqual(["beef", "rice", "tofu"]);
  } finally {
    await page.close();
  }
}, 15_000);

it("retains one canonical list and loads only selected details when Google Maps fails", async () => {
  const { page, detailRequests } = await openFoodMap(route => route.abort());
  try {
    await browserExpect(page.getByRole("status")).toContainText("Google 地圖暫時無法載入");
    await browserExpect(page.getByText("營業中 · 08:00–18:00")).toBeVisible();
    await browserExpect(page.getByText("Google Maps", { exact: true })).toHaveAttribute("translate", "no");
    await browserExpect(page.getByRole("link", { name: "Restaurant Data" })).toHaveAttribute("href", "https://provider.example/credits");
    await browserExpect(page.getByText("Local Index", { exact: true })).toBeVisible();
    expect(detailRequests).toEqual(["beef"]);
    const restaurant = page.getByRole("button", { name: "太極飯糰", exact: true });
    await browserExpect(restaurant).toHaveCount(1);
    await restaurant.click();
    await browserExpect(restaurant).toHaveAttribute("aria-pressed", "true");
    await browserExpect(page.getByText("營業中 · 09:00–19:00")).toBeVisible();
    await browserExpect(page.getByText("Google Maps", { exact: true })).toHaveCount(0);
    expect(detailRequests).toEqual(["beef", "rice"]);
  } finally {
    await page.close();
  }
}, 15_000);

it("falls back to the restaurant list when Maps authentication fails after script load", async () => {
  const { page } = await openFoodMap(route => route.fulfill({
    contentType: "application/javascript",
    body: `${mapsSdk}\nwindow.google.maps.Map = class { constructor() { queueMicrotask(() => window.gm_authFailure?.()); } };`,
  }));
  try {
    await browserExpect(page.getByRole("status")).toContainText("Google 地圖暫時無法載入");
    await browserExpect(page.getByRole("region", { name: "Google 店家地圖" })).toHaveCount(0);
    await browserExpect(page.getByRole("button", { name: "太極飯糰", exact: true })).toBeEnabled();
  } finally {
    await page.close();
  }
}, 15_000);
