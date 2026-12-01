/*
 * 도감 음식 페이지 주소 규칙(순수 함수). 음식은 /dictionary/[slug], 고른 지역은 ?regionCode=12345.
 * 예전 주소(/dictionary?food=slug&regionCode=12345)는 proxy가 이 규칙으로 308 이동시킨다.
 */

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REGION_CODE = /^\d{5}$/;

export function isFoodSlug(value: string | null | undefined): value is string {
  return typeof value === "string" && SLUG.test(value);
}

export function isRegionCode(value: string | null | undefined): value is string {
  return typeof value === "string" && REGION_CODE.test(value);
}

/** 음식 페이지 주소. 지역 코드가 올바르면 ?regionCode=를 붙인다. */
export function foodPath(slug: string, regionCode: string | null = null): string {
  const base = `/dictionary/${encodeURIComponent(slug)}`;
  return isRegionCode(regionCode) ? `${base}?regionCode=${regionCode}` : base;
}

/** 주소의 regionCode(5자리)만 읽는다. 없거나 틀리면 null. */
export function readRegionCode(search: string): string | null {
  const value = new URLSearchParams(search).get("regionCode");
  return isRegionCode(value) ? value : null;
}

/**
 * 예전 도감 주소(?food=)를 새 주소로 바꾼다. food가 없거나 형식이 틀리면 null(그대로 도감).
 * food·regionCode 말고 다른 쿼리(예: utm_*)는 그대로 넘긴다.
 */
export function legacyFoodRedirect(search: string): string | null {
  const params = new URLSearchParams(search);
  const food = params.get("food");
  if (!isFoodSlug(food)) return null;
  const regionCode = params.get("regionCode");
  params.delete("food");
  params.delete("regionCode");
  if (isRegionCode(regionCode)) params.set("regionCode", regionCode);
  const rest = params.toString();
  return `/dictionary/${encodeURIComponent(food)}${rest ? `?${rest}` : ""}`;
}
