import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SkeletonRow, actionButtonClass } from "@/components/em";
import { Icon } from "@/components/icon/Icon";
import { Sidebar } from "@/components/layout/Sidebar";
import { RegionDetailLiveSection } from "@/components/regions/RegionDetailLiveSection";
import { ScrollActivity } from "@/components/scroll/ScrollActivity";
import { GlassCard } from "@/components/ui";
import {
  ALL_REGIONS,
  buildRegionJsonLd,
  getFoodsForRegion,
  getRegionByCode,
  getRegionSeoMeta,
  getSiblingRegions,
  regionPath,
  toRegionItem,
  type RegionSeoEntry,
} from "@/lib/seo/regions";
import { foodPath } from "@/lib/dictionary/food-path";
import { getRegionRestaurants } from "@/lib/seo/region-restaurants";
import { SITE_NAME, SITE_URL, serializeJsonLd } from "@/lib/seo/site";
import type { RegionItem, RestaurantSearchResult } from "@/types/map";

type RegionPageProps = {
  params: Promise<{ regionCode: string }>;
};

/**
 * 빌드 때는 인기 여행지만 미리 만든다(빌드마다 230곳의 식당 목록을 부르지 않게).
 * 나머지 지역은 첫 방문 때 만들어 캐시에 두고, 이후 방문은 정적 페이지로 받는다.
 */
export function generateStaticParams(): { regionCode: string }[] {
  return ALL_REGIONS.filter((region) => region.isPopular).map((region) => ({
    regionCode: region.code,
  }));
}

/** 검색엔진용 추천 맛집 목록(ItemList). 첫 페이지에 보이는 만큼만 넣는다. */
const JSON_LD_PLACES = 10;

function buildRestaurantListJsonLd(
  region: RegionSeoEntry,
  result: RestaurantSearchResult,
) {
  const places = result.items.slice(0, JSON_LD_PLACES);
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `${region.fullName} 맛집`,
    url: `${SITE_URL}${regionPath(region.code)}`,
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
  };
}

/** 지역 추천 맛집(서버에서 하루 캐시한 목록으로 첫 HTML을 그리고, 브라우저가 최신 목록으로 바꾼다). */
async function RegionRestaurants({
  region,
  regionItem,
}: {
  region: RegionSeoEntry;
  regionItem: RegionItem;
}) {
  const initialResult = await getRegionRestaurants(region.code);
  const count = initialResult?.items.length ?? 0;

  return (
    <>
      {initialResult && count > 0 && (
        <>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: serializeJsonLd(
                buildRestaurantListJsonLd(region, initialResult),
              ),
            }}
          />
          <p className="text-sm leading-relaxed text-muted">
            {region.fullName} 맛집 {count}곳을 지역 인기 순위 순으로 모았어요.
            가게 이름을 누르면 상세 정보를, 리뷰 보기를 누르면 방문자 리뷰를
            볼 수 있어요.
          </p>
        </>
      )}
      <RegionDetailLiveSection
        region={regionItem}
        initialResult={initialResult}
      />
    </>
  );
}

export async function generateMetadata({
  params,
}: RegionPageProps): Promise<Metadata> {
  const { regionCode } = await params;
  const region = getRegionByCode(regionCode);

  if (!region) {
    return {
      title: `지역을 찾을 수 없어요 | ${SITE_NAME}`,
      robots: { index: false, follow: false },
    };
  }

  const meta = getRegionSeoMeta(region);

  return {
    title: meta.title,
    description: meta.description,
    keywords: meta.keywords,
    alternates: {
      canonical: meta.canonicalPath,
    },
    openGraph: {
      type: "website",
      locale: "ko_KR",
      siteName: SITE_NAME,
      title: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
    },
    twitter: {
      card: "summary",
      title: meta.title,
      description: meta.description,
    },
  };
}

/**
 * 지역 페이지 틀(배경·사이드바)은 주소와 상관없이 즉시 보여 주고, 주소(regionCode)를 읽는 본문은 Suspense 안에서 그린다.
 * params를 틀에서 기다리면 링크로 이동할 때 공통 틀(App Shell)이 한 주소에 묶여 즉시 이동이 안 된다.
 */
export default function RegionDetailPage({ params }: RegionPageProps) {
  return (
    <div className="em-theme explore-backdrop relative min-h-dvh overflow-x-clip pb-20 md:pb-12 md:pl-[76px]">
      <ScrollActivity />
      <Suspense fallback={null}>
        <Sidebar />
      </Suspense>
      <Suspense
        fallback={
          <main
            aria-busy="true"
            className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6 px-4 py-5 sm:px-5 md:px-8 md:py-9"
          >
            <GlassCard className="p-4">
              {Array.from({ length: 4 }, (_, idx) => (
                <SkeletonRow key={idx} />
              ))}
            </GlassCard>
          </main>
        }
      >
        <RegionDetailContent params={params} />
      </Suspense>
    </div>
  );
}

async function RegionDetailContent({ params }: RegionPageProps) {
  const { regionCode } = await params;
  const region = getRegionByCode(regionCode);

  if (!region) {
    notFound();
  }

  const foods = getFoodsForRegion(region.code);
  const siblings = getSiblingRegions(region.code);
  const jsonLd = buildRegionJsonLd(region, foods);
  const regionItem = toRegionItem(region);
  const mapHref = `/?region=${encodeURIComponent(region.code)}`;
  const provinceMapHref =
    siblings.length > 0
      ? `/?province=${encodeURIComponent(region.parentCode)}`
      : "/";

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      <main className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6 px-4 py-5 sm:px-5 md:px-8 md:py-9">
        {/* 브레드크럼 */}
        <nav
          aria-label="현재 위치"
          className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted"
        >
          <Link
            href="/"
            className="rounded-input hover:text-foreground hover:underline underline-offset-4 focus-ring"
          >
            지도
          </Link>
          <Icon name="chevron-right" size={13} className="shrink-0 opacity-60" />
          <Link
            href={provinceMapHref}
            className="rounded-input hover:text-foreground hover:underline underline-offset-4 focus-ring"
          >
            {region.provinceName}
          </Link>
          {region.parentCode !== "36" && (
            <>
              <Icon
                name="chevron-right"
                size={13}
                className="shrink-0 opacity-60"
              />
              <span aria-current="page" className="font-semibold text-foreground">
                {region.name}
              </span>
            </>
          )}
        </nav>

        {/* 간결한 지역 헤더 */}
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="type-title text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {region.fullName} 맛집
            </h1>
            <p className="type-caption text-muted">
              {region.parentCode === "36"
                ? region.provinceOfficialName
                : `${region.provinceOfficialName} ${region.name}`}
            </p>
          </div>

          <Link
            href={mapHref}
            className={actionButtonClass({ variant: "fill", size: "md" })}
          >
            <Icon name="map" size={16} />
            <span>지도에서 보기</span>
          </Link>
        </header>

        {/* 이 지역 추천 제철음식 (산지 매칭이 있는 경우 SSR 표시) */}
        {foods.length > 0 && (
          <section
            aria-labelledby="region-foods-heading"
            className="flex flex-col gap-3"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="region-foods-heading" className="type-section">
                {region.name} 추천 제철음식
              </h2>
              <Link
                href="/dictionary"
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent-dark hover:underline underline-offset-4 focus-ring"
              >
                <span>도감 전체 보기</span>
                <Icon name="chevron-right" size={14} />
              </Link>
            </div>

            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {foods.map((food) => {
                const foodHref = food.slug
                  ? foodPath(food.slug, region.code)
                  : "/dictionary";

                return (
                <li key={food.name} className="min-w-0">
                  <Link
                    href={foodHref}
                    className="pressable block h-full min-w-0 rounded-card focus-ring"
                  >
                    <GlassCard className="flex h-full min-w-0 items-start gap-3.5 overflow-hidden p-4 transition-colors hover:border-accent/40">
                      {food.slug ? (
                        <div className="flex size-14 shrink-0 items-center justify-center rounded-[12px] bg-fill">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/images/foods/${food.slug}.svg`}
                            alt=""
                            width={44}
                            height={44}
                            className="size-11 object-contain"
                          />
                        </div>
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-[15px] font-semibold text-foreground">
                            {food.name}
                          </h3>
                          <span className="rounded-full bg-accent-weak px-2 py-0.5 text-[11px] font-medium text-accent-dark">
                            {food.seasonLabel}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-medium text-accent-dark">
                          {food.reason}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-muted">
                          {food.description}
                        </p>
                      </div>
                    </GlassCard>
                  </Link>
                </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* 실시간 인기 맛집 목록 & 공유 영토 현황 */}
        <Suspense
          fallback={
            <GlassCard className="p-4">
              {Array.from({ length: 3 }, (_, idx) => (
                <SkeletonRow key={idx} />
              ))}
            </GlassCard>
          }
        >
          <RegionRestaurants region={region} regionItem={regionItem} />
        </Suspense>

        {/* 같은 시·도의 다른 지역 내부 링크 (탐색 + 검색엔진 색인 연결) */}
        {siblings.length > 0 && (
          <section
            aria-labelledby="sibling-regions-heading"
            className="flex flex-col gap-3"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="sibling-regions-heading" className="type-section">
                {region.provinceName} 다른 지역
              </h2>
              <span className="type-caption text-muted tabular-nums">
                {siblings.length}곳
              </span>
            </div>

            <GlassCard className="min-w-0 p-4 md:p-5">
              <ul className="flex flex-wrap gap-2">
                {siblings.map((sibling) => (
                  <li key={sibling.code}>
                    <Link
                      href={regionPath(sibling.code)}
                      className="pressable inline-flex min-h-9 items-center rounded-full border border-line bg-surface/80 px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-accent hover:bg-accent-weak hover:text-accent-dark focus-ring"
                    >
                      <span>{sibling.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </GlassCard>
          </section>
        )}
      </main>
    </>
  );
}
