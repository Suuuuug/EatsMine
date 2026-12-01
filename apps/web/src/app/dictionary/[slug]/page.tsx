import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FoodPageClient } from "@/components/dictionary/FoodPageClient";
import { SkeletonRow } from "@/components/em";
import { Icon } from "@/components/icon/Icon";
import { Sidebar } from "@/components/layout/Sidebar";
import { ScrollActivity } from "@/components/scroll/ScrollActivity";
import { SEASONAL_FOODS } from "@/data/seasonal-foods";
import { foodPath } from "@/lib/dictionary/food-path";
import { reviewUrl } from "@/lib/map/home-contract";
import {
  getDictionaryFoods,
  getFoodRegionRestaurants,
} from "@/lib/seo/region-restaurants";
import { getRegionByCode, regionPath } from "@/lib/seo/regions";
import { SITE_NAME, SITE_URL, serializeJsonLd } from "@/lib/seo/site";
import type { SeasonalFoodItem } from "@/types/dictionary";
import type { RestaurantSearchResult } from "@/types/map";

type FoodPageProps = {
  params: Promise<{ slug: string }>;
};

/** 지역마다 요약으로 보여 줄 식당 수(전체 목록은 지역을 고르면 펼쳐진다). */
const SUMMARY_PLACES = 5;

function findSnapshotFood(slug: string): SeasonalFoodItem | null {
  return SEASONAL_FOODS.find((food) => food.id === slug) ?? null;
}

/** 산지 표시 이름(예: 제주 서귀포시). SEO 지역 목록에 없으면 원래 이름. */
function regionLabel(region: { code: string; name: string }): string {
  return getRegionByCode(region.code)?.fullName ?? region.name;
}

/** 음식 43종은 수가 적어 빌드 때 모두 만든다. */
export function generateStaticParams(): { slug: string }[] {
  return SEASONAL_FOODS.map((food) => ({ slug: food.id }));
}

export async function generateMetadata({
  params,
}: FoodPageProps): Promise<Metadata> {
  const { slug } = await params;
  const food = findSnapshotFood(slug);
  if (!food) {
    return {
      title: `음식을 찾을 수 없어요 | ${SITE_NAME}`,
      robots: { index: false, follow: false },
    };
  }

  const places = food.regions.map(regionLabel);
  const title = `${food.name} 맛집 · 제철 ${food.seasonLabel} 산지 | ${SITE_NAME}`;
  const description = places.length
    ? `${food.name} 제철은 ${food.seasonLabel}. ${places.join("·")} 등 대표 산지의 ${food.name} 맛집과 인기 식당을 ${SITE_NAME}에서 확인해 보세요. ${food.description}`
    : `${food.name} 제철은 ${food.seasonLabel}. ${food.description}`;
  const canonicalPath = foodPath(food.id);

  return {
    title,
    description,
    keywords: [
      `${food.name} 맛집`,
      `${food.name} 제철`,
      ...places.map((place) => `${place} ${food.name}`),
      SITE_NAME,
    ],
    alternates: { canonical: canonicalPath },
    openGraph: {
      type: "website",
      locale: "ko_KR",
      siteName: SITE_NAME,
      title,
      description,
      url: `${SITE_URL}${canonicalPath}`,
    },
    twitter: { card: "summary", title, description },
  };
}

function buildFoodJsonLd(
  food: SeasonalFoodItem,
  restaurants: readonly { code: string; result: RestaurantSearchResult | null }[],
) {
  const url = `${SITE_URL}${foodPath(food.id)}`;
  const places = restaurants.flatMap(({ result }) =>
    (result?.items ?? []).slice(0, SUMMARY_PLACES),
  );
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "제철음식 도감", item: `${SITE_URL}/dictionary` },
          { "@type": "ListItem", position: 2, name: `${food.name} 맛집`, item: url },
        ],
      },
      ...(places.length > 0
        ? [
            {
              "@type": "ItemList",
              name: `${food.name} 맛집`,
              url,
              numberOfItems: places.length,
              itemListElement: places.map((place, index) => ({
                "@type": "ListItem",
                position: index + 1,
                item: {
                  "@type": "Restaurant",
                  name: place.name,
                  address: place.address,
                  ...(place.genre ? { servesCuisine: place.genre } : {}),
                  url: place.merUrl,
                },
              })),
            },
          ]
        : []),
    ],
  };
}

/** 지역별 요약: 산지마다 상위 몇 곳과 그 지역 맛집 페이지 링크(검색엔진이 첫 HTML에서 읽는다). */
function RegionSummaries({
  food,
  restaurants,
}: {
  food: SeasonalFoodItem;
  restaurants: readonly { code: string; name: string; result: RestaurantSearchResult | null }[];
}) {
  const withPlaces = restaurants.filter((r) => (r.result?.items.length ?? 0) > 0);
  if (withPlaces.length === 0) return null;

  return (
    <section aria-labelledby="food-region-summary" className="flex flex-col gap-3">
      <h2 id="food-region-summary" className="type-section">
        지역별 {food.name} 맛집
      </h2>
      <div className="grid gap-4 md:grid-cols-2">
        {withPlaces.map(({ code, name, result }) => {
          const label = regionLabel({ code, name });
          const hint =
            result?.matchedBy === "keyword"
              ? `${food.name} 관련 이름으로 찾은 식당이에요.`
              : result?.matchedBy === "genre"
                ? `${food.name} 대표 업종의 인기 식당이에요.`
                : "추천 식당 목록이에요.";
          const regionPage = getRegionByCode(code) ? regionPath(code) : null;
          return (
            <article key={code} className="flex min-w-0 flex-col gap-2 rounded-card border border-line bg-surface p-4">
              <h3 className="type-row font-semibold text-foreground">
                {label} {food.name} 맛집
              </h3>
              <p className="type-caption text-muted">{hint}</p>
              <ol className="m-0 flex list-none flex-col gap-2 p-0">
                {(result?.items ?? []).slice(0, SUMMARY_PLACES).map((place, index) => {
                  const href = reviewUrl(place.id, code, food.apiId ? String(food.apiId) : null, place.name);
                  return (
                    <li key={place.id} className="flex min-w-0 items-baseline gap-2">
                      <span className="w-4 shrink-0 text-right type-caption text-muted tabular-nums">{index + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate type-body font-medium text-foreground">
                          {href ? (
                            <Link href={href} className="rounded-input hover:underline underline-offset-4 focus-ring">
                              {place.name}
                            </Link>
                          ) : (
                            place.name
                          )}
                          {place.genre && <span className="ml-1.5 type-caption font-normal text-muted">{place.genre}</span>}
                        </p>
                        <p className="truncate type-caption text-muted">{place.address}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
              {regionPage && (
                <Link
                  href={regionPage}
                  className="mt-1 inline-flex items-center gap-1 self-start rounded-input type-caption font-semibold text-accent-dark hover:underline underline-offset-4 focus-ring"
                >
                  <span>{label} 맛집 전체 보기</span>
                  <Icon name="chevron-right" size={14} />
                </Link>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** 같은 철(제철 달이 겹치는) 다른 음식. 음식 페이지끼리 잇는 내부 링크. */
const RELATED_FOODS = 8;

function relatedFoods(food: SeasonalFoodItem): SeasonalFoodItem[] {
  const months = new Set(food.months);
  return SEASONAL_FOODS.filter(
    (other) => other.id !== food.id && other.months.some((m) => months.has(m)),
  ).slice(0, RELATED_FOODS);
}

function RelatedFoods({ food }: { food: SeasonalFoodItem }) {
  const related = relatedFoods(food);
  if (related.length === 0) return null;
  return (
    <section aria-labelledby="related-foods" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="related-foods" className="type-section">
          같은 철 다른 음식 맛집
        </h2>
        <Link
          href="/dictionary"
          className="inline-flex items-center gap-1 type-caption font-semibold text-accent-dark hover:underline underline-offset-4 focus-ring"
        >
          <span>도감 전체 보기</span>
          <Icon name="chevron-right" size={14} />
        </Link>
      </div>
      <ul className="flex flex-wrap gap-2">
        {related.map((other) => (
          <li key={other.id}>
            <Link
              href={foodPath(other.id)}
              className="pressable inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface/80 py-1 pr-3.5 pl-1.5 text-xs font-medium text-foreground transition-colors hover:border-accent hover:bg-accent-weak hover:text-accent-dark focus-ring"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={other.src} alt="" width={24} height={24} className="size-6 object-contain" />
              <span>{other.name} 맛집</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 서버에서 음식 ID·지역별 식당을 받아(하루 캐시) 첫 HTML을 그리고, 상호작용은 FoodPageClient가 맡는다. */
async function FoodPageContent({ slug }: { slug: string }) {
  const foods = await getDictionaryFoods();
  const food = foods.find((f) => f.id === slug) ?? findSnapshotFood(slug);
  if (!food) notFound();

  const apiId = food.apiId;
  const restaurants = await Promise.all(
    food.regions.map(async (region) => ({
      code: region.code,
      name: region.name,
      result: apiId ? await getFoodRegionRestaurants(region.code, apiId) : null,
    })),
  );
  const initialRestaurants = Object.fromEntries(restaurants.map((r) => [r.code, r.result]));

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(buildFoodJsonLd(food, restaurants)) }}
      />
      <FoodPageClient food={food} initialRestaurants={initialRestaurants} />
      <RegionSummaries food={food} restaurants={restaurants} />
    </>
  );
}

/**
 * 음식 페이지 틀(배경·사이드바)은 주소와 상관없이 즉시 보여 주고, 주소(slug)를 읽는 본문은 Suspense 안에서 그린다.
 * params를 틀에서 기다리면 링크로 이동할 때 공통 틀(App Shell)이 한 주소에 묶여 즉시 이동이 안 된다.
 */
export default function FoodPage({ params }: FoodPageProps) {
  return (
    <div className="em-theme season-backdrop min-h-screen pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0 md:pl-[76px]">
      <ScrollActivity />
      <Suspense fallback={null}>
        <Sidebar />
      </Suspense>
      <main className="flex w-full flex-col gap-6 px-4 pt-4 pb-8 lg:px-8 lg:pt-8 2xl:px-12">
        <Suspense
          fallback={
            <div aria-busy="true" className="rounded-card border border-line bg-surface p-4">
              <SkeletonRow />
              <SkeletonRow />
              <SkeletonRow />
            </div>
          }
        >
          <FoodPageBody params={params} />
        </Suspense>
      </main>
    </div>
  );
}

async function FoodPageBody({ params }: FoodPageProps) {
  const { slug } = await params;
  const food = findSnapshotFood(slug);
  if (!food) notFound();

  return (
    <>
        {/* 대체 화면은 본문이 오면 사라지지만 HTML에는 함께 남으므로 h1을 두지 않는다(h1은 본문의 하나만). */}
        <Suspense
          fallback={
            <div className="flex flex-col gap-1">
              <p className="type-title">{food.name} 맛집</p>
              <p className="type-body text-foreground">제철 {food.seasonLabel}</p>
              <p className="type-caption text-muted">{food.description}</p>
            </div>
          }
        >
          <FoodPageContent slug={slug} />
        </Suspense>
        <RelatedFoods food={food} />
    </>
  );
}
