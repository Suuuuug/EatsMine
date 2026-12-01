import { NextResponse, type NextRequest } from "next/server";
import { legacyFoodRedirect } from "@/lib/dictionary/food-path";

/**
 * 예전 도감 음식 주소(/dictionary?food=slug&regionCode=12345)를 음식 페이지(/dictionary/slug?regionCode=12345)로
 * 영구 이동(308)시킨다. 검색엔진에 이미 잡힌 주소와 공유된 링크를 살린다.
 */
export function proxy(request: NextRequest) {
  const target = legacyFoodRedirect(request.nextUrl.search);
  if (!target) return NextResponse.next();
  return NextResponse.redirect(new URL(target, request.url), 308);
}

export const config = {
  matcher: [{ source: "/dictionary", has: [{ type: "query", key: "food" }] }],
};
