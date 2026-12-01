"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useSession } from "@/lib/auth/session";
import {
  fetchFoods,
  fetchMyDictionaryState,
  fetchTerritories,
  mergeFoodsWithApi,
  normalizeApiBase,
  type ApiTerritoryOwner,
} from "@/lib/dictionary/dictionary-api";
import { foodPath, readRegionCode } from "@/lib/dictionary/food-path";
import type { SeasonalFoodItem } from "@/types/dictionary";
import type { RestaurantSearchResult } from "@/types/map";
import { FoodDetail } from "./FoodDetail";

const apiBase = normalizeApiBase(process.env.NEXT_PUBLIC_API_URL);

// 고른 지역은 주소(?regionCode=)가 정본이다. useSearchParams를 쓰면 정적 페이지에서 이 화면이
// 브라우저에서만 그려져 검색엔진이 못 읽으므로, 주소창을 직접 구독한다(서버·첫 하이드레이션은 null).
const LOCATION_EVENT = "eatsmine:location";
function subscribeLocation(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(LOCATION_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(LOCATION_EVENT, onChange);
  };
}
const readLocationRegion = () => readRegionCode(window.location.search);
const serverRegion = () => null;

type Props = {
  food: SeasonalFoodItem;
  initialRestaurants: Readonly<Record<string, RestaurantSearchResult | null>>;
};

/** 도감 음식 페이지(/dictionary/[slug])의 상호작용 부분: 지역 선택·영토·식당 목록. */
export function FoodPageClient({ food, initialRestaurants }: Props) {
  const router = useRouter();
  const regionCode = useSyncExternalStore(subscribeLocation, readLocationRegion, serverRegion);

  // 서버가 GET /foods를 못 받아 숫자 ID가 없으면 브라우저에서 한 번 더 받는다.
  const [liveFood, setLiveFood] = useState<SeasonalFoodItem | null>(null);
  const [foodsAttempt, setFoodsAttempt] = useState(0);
  const [foodsLoad, setFoodsLoad] = useState<{ attempt: number; status: "ready" | "error" } | null>(null);
  const needsFoodId = !food.apiId && Boolean(apiBase);
  const foodsStatus: "loading" | "ready" | "error" = !needsFoodId
    ? "ready"
    : foodsLoad?.attempt === foodsAttempt
      ? foodsLoad.status
      : "loading";

  useEffect(() => {
    if (!apiBase || food.apiId) return;
    const controller = new AbortController();
    fetchFoods(apiBase, controller.signal)
      .then((items) => {
        const merged = mergeFoodsWithApi([food], items).find((f) => f.id === food.id && f.apiId);
        if (merged) setLiveFood(merged);
        setFoodsLoad({ attempt: foodsAttempt, status: merged ? "ready" : "error" });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFoodsLoad({ attempt: foodsAttempt, status: "error" });
      });
    return () => controller.abort();
  }, [food, foodsAttempt]);

  // GET /territories 공유 영토 주인
  const [territoryState, setTerritoryState] = useState<{
    live: boolean;
    windowDays: number;
    ownersByRegion: Record<string, ApiTerritoryOwner>;
  }>({ live: false, windowDays: 30, ownersByRegion: {} });
  useEffect(() => {
    if (!apiBase) return;
    const controller = new AbortController();
    fetchTerritories(apiBase, controller.signal)
      .then((data) => setTerritoryState({ live: true, windowDays: data.windowDays, ownersByRegion: data.ownersByRegion }))
      .catch(() => {
        // 실패 시 예시 폴백 유지
      });
    return () => controller.abort();
  }, []);

  // 로그인했으면 지역 순위에서 '나'를 표시할 프로필 ID
  const sessionState = useSession();
  const accessToken = sessionState.status === "ready" ? (sessionState.session?.accessToken ?? null) : null;
  const [me, setMe] = useState<{ token: string; userId: string | null } | null>(null);
  useEffect(() => {
    if (!apiBase || !accessToken) return;
    const controller = new AbortController();
    fetchMyDictionaryState(apiBase, accessToken, controller.signal)
      .then((result) => {
        if (result.status !== "unauthorized") setMe({ token: accessToken, userId: result.data.userId });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [accessToken]);
  const myUserId = me && me.token === accessToken ? me.userId : null;

  function selectRegion(code: string | null) {
    const next = foodPath(food.id, code);
    if (`${window.location.pathname}${window.location.search}` === next) return;
    window.history.pushState(null, "", next);
    window.dispatchEvent(new Event(LOCATION_EVENT));
  }

  return (
    <FoodDetail
      food={liveFood ?? food}
      regionCode={regionCode}
      territoryLive={territoryState.live}
      territoryWindowDays={territoryState.windowDays}
      territoryOwners={territoryState.ownersByRegion}
      myUserId={myUserId}
      accessToken={accessToken}
      foodsStatus={foodsStatus}
      onRetryFoods={() => setFoodsAttempt((n) => n + 1)}
      initialRestaurants={initialRestaurants}
      onSelectRegion={selectRegion}
      onBack={() => router.push("/dictionary")}
    />
  );
}
