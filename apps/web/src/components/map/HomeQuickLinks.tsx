"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { SEASONAL_FOODS } from "@/data/seasonal-foods";
import { foodPath } from "@/lib/dictionary/food-path";
import { regionPath } from "@/lib/seo/regions";
import { POPULAR_TRAVEL_DESTINATIONS } from "@/lib/seo/site";
import { currentMonth } from "@/lib/theme/theme";

/** 이번 달 제철 음식 칩 수 */
const SEASONAL_LIMIT = 8;

const noSubscribe = () => () => {};
const readMonth = () => currentMonth();
// 서버는 날짜를 모르므로 0(제철 칩 없음). 브라우저에서 이번 달 음식을 채운다.
const serverMonth = () => 0;

const chipClass =
  "pressable inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface/80 px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-accent hover:bg-accent-weak hover:text-accent-dark focus-ring";

/** 홈 첫 화면(시·도 목록 아래): 인기 여행지 맛집·이번 달 제철 음식 맛집 페이지로 가는 링크 */
export function HomeQuickLinks() {
  const month = useSyncExternalStore(noSubscribe, readMonth, serverMonth);
  const seasonal = month
    ? SEASONAL_FOODS.filter((food) => food.months.includes(month)).slice(0, SEASONAL_LIMIT)
    : [];

  return (
    <div className="flex flex-col gap-4 pt-4 pb-2">
      <section aria-labelledby="home-popular-regions" className="flex flex-col gap-2">
        <h2 id="home-popular-regions" className="type-caption font-semibold text-muted">
          인기 여행지 맛집
        </h2>
        <ul className="flex flex-wrap gap-2">
          {POPULAR_TRAVEL_DESTINATIONS.map((dest) => (
            <li key={dest.code}>
              <Link href={regionPath(dest.code)} className={chipClass}>
                {dest.name} 맛집
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {seasonal.length > 0 && (
        <section aria-labelledby="home-seasonal-foods" className="flex flex-col gap-2">
          <h2 id="home-seasonal-foods" className="type-caption font-semibold text-muted">
            {month}월 제철 음식 맛집
          </h2>
          <ul className="flex flex-wrap gap-2">
            {seasonal.map((food) => (
              <li key={food.id}>
                <Link href={foodPath(food.id)} className={`${chipClass} pl-1.5`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={food.src} alt="" width={24} height={24} className="size-6 object-contain" />
                  <span>{food.name} 맛집</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
