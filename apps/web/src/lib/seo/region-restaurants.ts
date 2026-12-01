import { cacheLife } from "next/cache";
import { SEASONAL_FOODS } from "@/data/seasonal-foods";
import {
  mergeFoodsWithApi,
  type ApiFoodListResponse,
} from "@/lib/dictionary/dictionary-api";
import { buildRestaurantUrl } from "@/lib/map/home-contract";
import {
  buildRegionSearchUrl,
  keepValidPlaces,
  withoutCafes,
} from "@/lib/map/map-data";
import type { SeasonalFoodItem } from "@/types/dictionary";
import type { RestaurantSearchResult } from "@/types/map";

/*
 * 지역·도감 음식 페이지가 서버에서 그리는 식당 목록(검색엔진이 첫 HTML에서 읽는다).
 * - 결과는 하루 동안 페이지 캐시에만 둔다(DB 저장 없음). 실패하면 몇 분 뒤 다시 시도한다.
 * - api의 요청 제한(IP당 분당 30회)에 빌드·재생성이 걸리지 않도록 내부 호출 비밀 헤더를 붙인다.
 *   INTERNAL_API_SECRET은 NEXT_PUBLIC_이 아니라 브라우저 번들에 들어가지 않는다. 이 파일은 서버 컴포넌트에서만 쓴다.
 */

const INTERNAL_HEADER = "x-eatsmine-internal";
const FETCH_TIMEOUT_MS = 10_000;

function apiBase(): string | null {
  return process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "") || null;
}

/** 내부 호출 헤더를 붙여 JSON을 받는다. 실패하면 예외. */
async function getInternalJson<T>(url: string): Promise<T> {
  const secret = process.env.INTERNAL_API_SECRET?.trim();
  const response = await fetch(url, {
    headers: secret ? { [INTERNAL_HEADER]: secret } : undefined,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${new URL(url).pathname} ${response.status}`);
  return (await response.json()) as T;
}

function logFailure(label: string, error: unknown) {
  console.warn(`[seo-fetch] ${label}:`, error instanceof Error ? error.message : error);
}

/** 리뷰 대표 사진은 1시간짜리 서명 주소라 하루 캐시에 두면 깨진다. 캐시에는 빼고 둔다(브라우저가 새로 받아 채운다). */
function withoutSignedPhotos(result: RestaurantSearchResult): RestaurantSearchResult {
  return {
    ...result,
    items: result.items.map((item) =>
      item.reviewSummary
        ? { ...item, reviewSummary: { ...item.reviewSummary, photoUrl: null } }
        : item,
    ),
  };
}

async function getRestaurants(url: string, label: string): Promise<RestaurantSearchResult | null> {
  const data = await getInternalJson<RestaurantSearchResult>(url).catch((error: unknown) => {
    logFailure(label, error);
    return null;
  });
  if (!data || !Array.isArray(data.items)) {
    if (data) logFailure(label, "응답 형식 오류");
    return null;
  }
  return withoutSignedPhotos(keepValidPlaces(data));
}

/** 지역 페이지('○○ 맛집') 목록. 카페는 뺀다. */
export async function getRegionRestaurants(
  regionCode: string,
): Promise<RestaurantSearchResult | null> {
  "use cache";
  const base = apiBase();
  const url = base ? buildRegionSearchUrl(base, regionCode, []) : null;
  const result = url ? await getRestaurants(url, `region ${regionCode}`) : null;
  if (!result) {
    cacheLife("minutes");
    return null;
  }
  cacheLife("days");
  return withoutCafes(result);
}

/**
 * 도감 음식 목록(스냅샷 + GET /foods의 숫자 ID·최신 설명). api가 안 되면 스냅샷 그대로(숫자 ID 없음).
 */
export async function getDictionaryFoods(): Promise<SeasonalFoodItem[]> {
  "use cache";
  const base = apiBase();
  const data = base
    ? await getInternalJson<Partial<ApiFoodListResponse>>(`${base}/foods`).catch((error: unknown) => {
        logFailure("foods", error);
        return null;
      })
    : null;
  if (!data || !Array.isArray(data.items)) {
    cacheLife("minutes");
    return SEASONAL_FOODS;
  }
  cacheLife("days");
  return mergeFoodsWithApi(SEASONAL_FOODS, data.items);
}

/** 도감 음식 × 산지의 식당(api가 이름 검색 → 없으면 대표 업종으로 찾고 matchedBy로 알려 준다). 카페도 그대로 둔다. */
export async function getFoodRegionRestaurants(
  regionCode: string,
  foodId: number,
): Promise<RestaurantSearchResult | null> {
  "use cache";
  const base = apiBase();
  const url = base ? buildRestaurantUrl(base, regionCode, String(foodId)) : null;
  const result = url ? await getRestaurants(url, `food ${foodId} @ ${regionCode}`) : null;
  if (!result) {
    cacheLife("minutes");
    return null;
  }
  cacheLife("days");
  return result;
}
