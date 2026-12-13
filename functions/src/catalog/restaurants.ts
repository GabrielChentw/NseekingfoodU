import type { Candidate } from "../contracts.js";
import { googlePlaceVerification } from "./google-place-verification.js";

export type SchedulePeriod = { from: string; to: string };
export type FallbackHours = {
  weekly: Array<SchedulePeriod & { day: number }>;
  exceptions?: Record<string, SchedulePeriod[]>;
  source: string;
};
export type RestaurantSeed = Candidate & {
  verification: "pending" | "verified";
  placeId?: string;
  fallbackHours?: FallbackHours;
};

const restaurantNames = [
  "7-11",
  "滿分小舖",
  "掌窩",
  "福泉豆花",
  "巧味香",
  "雙響丼",
  "太極飯糰",
  "大快朵頤鹹水雞",
  "食間",
  "哈堡堡",
  "自己煮健康鍋物",
  "大嗑蔬菜蛋餅",
  "櫥窗食坊",
  "紅樓牛肉麵",
  "大中央後切牛排",
  "迷路",
  "健康鹹水雞",
  "八方雲集",
  "全家",
  "阿米玲",
  "食胖碳烤三明治",
  "樂活堡",
  "歐姆萊思",
  "達啵廚房",
  "厚食",
  "飽咖咖",
  "花路",
  "麥可小姐",
  "新福",
  "萊客堡",
  "白鬍子牛排",
  "惟客美而美",
  "萊姆斯",
  "家香",
  "香米自助餐",
  "重慶酸辣粉",
  "Daddy’s美式餐廳",
  "熊屋拉麵",
  "竹香快餐",
  "粥王",
  "24H韓國無人拉麵店",
  "一億園",
  "麥味登",
  "翔食堂",
  "一品鍋",
  "宵夜屋自助餐",
  "滿食記燒肉丼飯",
  "OK便利商店",
  "來來炒飯燴飯",
  "惡魔爆漿炸彈",
  "Main 蛋(桌遊、餐酒館",
  "男子漢生鮮炸雞",
  "東東生鮮手工大水餃",
  "廣東腸粉",
  "夏克堤",
  "熊讚啦啦 舒肥鹹水雞",
  "來客",
  "立橙茶飲",
  "香城燒臘小館",
  "388飯麵食堂",
  "霸王香雞排",
  "比大爺健康蔬果滷味",
  "緣杏 廣東粥飯麵館",
  "傻師傅湯包",
  "曼尼食坊",
  "咖哩老師",
  "瑞麟美而美",
  "喜樂廚房",
  "外星人雞蛋糕",
  "夠義式",
  "無敵蛋餅",
  "楊滇風 南洋料理",
  "香煎小舖"
];

export const restaurantSeeds: RestaurantSeed[] = restaurantNames.map((name, index) => ({
  id: "ncu-" + String(index + 1).padStart(3, "0"), name, verification: "pending",
}));

const googlePlacesByInputName = new Map(
  googlePlaceVerification.map(([inputName, placeId, status, needsManualReview]) => [
    inputName, { placeId, status, needsManualReview },
  ]),
);

const googleFallbackHoursById: Partial<Record<string, FallbackHours>> = {
  // Key by ncu ID and include the source for hours independently confirmed with the restaurant.
};

export const googleRestaurants: RestaurantSeed[] = restaurantSeeds.map(seed => {
  const place = googlePlacesByInputName.get(seed.name);
  return {
    ...seed,
    verification: place?.status === "verified" && !place.needsManualReview && place.placeId ? "verified" : "pending",
    placeId: place?.placeId || undefined,
    fallbackHours: googleFallbackHoursById[seed.id],
  };
});

const everyDay = [0, 1, 2, 3, 4, 5, 6].map(day => ({ day, from: "00:00", to: "24:00" }));
export const fixtureRestaurants: RestaurantSeed[] = [
  { id: "beef", name: "紅樓牛肉麵", verification: "verified", placeId: "fixture-beef" },
  { id: "tofu", name: "福泉豆花", verification: "verified", placeId: "fixture-tofu" },
  { id: "rice", name: "太極飯糰", verification: "verified", placeId: "fixture-rice" },
  { id: "curry", name: "咖哩老師", verification: "verified", placeId: "fixture-curry" },
  { id: "closed", name: "哈堡堡", verification: "verified", placeId: "fixture-closed" },
  { id: "fallback", name: "掌窩", verification: "verified", placeId: "fixture-fallback", fallbackHours: { weekly: everyDay, source: "本機測試資料" } },
];
