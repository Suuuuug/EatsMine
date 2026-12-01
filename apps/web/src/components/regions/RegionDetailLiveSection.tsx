"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ActionButton,
  EmptyState,
  SkeletonRow,
} from "@/components/em";
import { Icon } from "@/components/icon/Icon";
import { GlassCard } from "@/components/ui";
import {
  MOCK_TERRITORY_OWNERS,
  buildMockSearchResult,
  getSamplePlaceReviews,
} from "@/data/map-mock";
import { genreIllustration } from "@/lib/map/genre-illustration";
import { reviewUrl, validEatplUrl } from "@/lib/map/home-contract";
import {
  cardPhotoUrl,
  isPreviewMode,
  toCardReview,
  withoutCafes,
} from "@/lib/map/map-data";
import { rememberSourceChannel, trackOutbound } from "@/lib/map/outbound";
import {
  useMapRestaurants,
  useTerritoryOwnersState,
} from "@/lib/map/use-map-data";
import type { RegionItem, RestaurantSearchResult } from "@/types/map";

const PLACES_PER_PAGE = 10;
const MAX_PAGE_BUTTONS = 5;

function getPageNumbers(currentPage: number, totalPages: number): number[] {
  const half = Math.floor(MAX_PAGE_BUTTONS / 2);
  let start = Math.max(1, currentPage - half);
  const end = Math.min(totalPages, start + MAX_PAGE_BUTTONS - 1);
  start = Math.max(1, end - MAX_PAGE_BUTTONS + 1);
  const pages: number[] = [];
  for (let p = start; p <= end; p += 1) pages.push(p);
  return pages;
}

type RegionDetailLiveSectionProps = {
  region: RegionItem;
  /** 서버에서 미리 받은 목록(하루 캐시). 첫 HTML에 그려지고, 브라우저가 최신 목록을 받으면 바꾼다. */
  initialResult?: RestaurantSearchResult | null;
};

const noSubscribe = () => () => {};

/**
 * 지역 상세 페이지의 실시간 맛집 목록과 공유 영토 주인 현황 섹션.
 * - API 주소가 설정된 운영 환경에서는 백엔드 `/restaurants` · `/territories` 데이터를 표시한다.
 * - 예시 모드(`?preview=1` 또는 API 미설정)에서는 지도와 동일한 예시 데이터를 표시한다.
 * - useSearchParams를 쓰면 정적 페이지에서 이 섹션이 브라우저에서만 그려져 검색엔진이 목록을 못 읽는다.
 *   그래서 ?preview=1 은 주소창에서 직접 읽는다(서버·첫 하이드레이션에서는 빈 값).
 */
export function RegionDetailLiveSection({
  region,
  initialResult = null,
}: RegionDetailLiveSectionProps) {
  const search = useSyncExternalStore(
    noSubscribe,
    () => window.location.search,
    () => "",
  );
  const isPreview = isPreviewMode(process.env.NEXT_PUBLIC_API_URL, search);
  const apiBase = isPreview ? null : (process.env.NEXT_PUBLIC_API_URL ?? null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    rememberSourceChannel();
  }, []);

  const territories = useTerritoryOwnersState(apiBase);
  const currentOwner = useMemo(() => {
    const list = isPreview ? MOCK_TERRITORY_OWNERS : territories.owners;
    return list.find((owner) => owner.regionCode === region.code) ?? null;
  }, [isPreview, territories.owners, region.code]);
  const ownerLoading = !isPreview && !territories.loaded;

  const apiSearch = useMapRestaurants(apiBase, region.code, [], attempt);
  const mockResult = useMemo(
    () => (isPreview ? buildMockSearchResult(region) : null),
    [isPreview, region],
  );

  // 브라우저 조회가 끝나기 전이나 실패했을 때는 서버 목록을 그대로 보여준다(다시 시도 전까지).
  const serverResult = attempt === 0 ? initialResult : null;
  const liveResult = useMemo(
    () => (apiSearch.result ? withoutCafes(apiSearch.result) : null),
    [apiSearch.result],
  );
  const result = isPreview ? mockResult : (liveResult ?? serverResult);
  const loading = !isPreview && apiSearch.loading && !serverResult;
  const error = isPreview || serverResult ? "" : apiSearch.error;
  const allPlaces = result?.items ?? [];

  const pageKey = `${region.code}|${attempt}|${isPreview}`;
  const [pageState, setPageState] = useState({ key: pageKey, page: 1 });
  const rawPage = pageState.key === pageKey ? pageState.page : 1;
  const totalPages = Math.max(1, Math.ceil(allPlaces.length / PLACES_PER_PAGE));
  const currentPage = Math.min(Math.max(1, rawPage), totalPages);
  const visiblePlaces = allPlaces.slice(
    (currentPage - 1) * PLACES_PER_PAGE,
    currentPage * PLACES_PER_PAGE,
  );
  const pageNumbers = getPageNumbers(currentPage, totalPages);
  const placesTopRef = useRef<HTMLElement>(null);

  const goToPage = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages);
    setPageState({ key: pageKey, page: clamped });
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    placesTopRef.current?.scrollIntoView({
      block: "nearest",
      behavior: reduce ? "auto" : "smooth",
    });
  };

  return (
    <div className="flex min-w-0 flex-col gap-6">
      {/* 공유 영토 현황 카드 */}
      <section aria-labelledby="region-territory-heading" className="min-w-0">
        <GlassCard className="flex min-w-0 items-start gap-3 p-5">
          <span
            aria-hidden="true"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-weak text-accent-dark"
          >
            <Icon name="crown" size={18} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2
              id="region-territory-heading"
              className="text-sm font-semibold text-foreground"
            >
              {region.fullName} 공유 영토
            </h2>
            {ownerLoading ? (
              <p className="text-sm text-muted">
                땅 주인 정보를 불러오는 중이에요.
              </p>
            ) : currentOwner ? (
              <p className="text-sm text-muted">
                현재 땅 주인{" "}
                <strong className="font-semibold text-foreground">
                  {currentOwner.ownerNickname}
                </strong>
                {" · "}리뷰{" "}
                <span className="font-semibold text-foreground tabular-nums">
                  {currentOwner.reviewCount}개
                </span>
                {isPreview ? " (예시)" : ""}
              </p>
            ) : (
              <p className="text-sm text-muted">
                아직 땅 주인이 없는 지역이에요. 식당 리뷰를 남겨 첫 땅 주인이
                되어 보세요.
              </p>
            )}
          </div>
        </GlassCard>
      </section>

      {/* 이 지역 추천 맛집 목록 */}
      <section
        ref={placesTopRef}
        aria-labelledby="region-places-heading"
        className="flex min-w-0 flex-col gap-3"
      >
        <div className="flex items-baseline gap-2">
          <h2 id="region-places-heading" className="type-section">
            {region.name} 추천 맛집
          </h2>
          {!loading && !error && allPlaces.length > 0 && (
            <span className="type-caption font-medium text-muted tabular-nums">
              {allPlaces.length}곳{isPreview ? " (예시)" : ""}
            </span>
          )}
        </div>

        {loading ? (
          <GlassCard className="p-4">
            <div aria-busy="true" aria-label="식당 목록을 불러오는 중">
              {Array.from({ length: 4 }, (_, idx) => (
                <SkeletonRow key={idx} />
              ))}
            </div>
          </GlassCard>
        ) : error ? (
          <GlassCard className="p-6">
            <EmptyState
              illustration="load-error"
              message={error}
              action={
                <ActionButton
                  variant="tinted"
                  size="sm"
                  onClick={() => setAttempt((n) => n + 1)}
                >
                  다시 시도
                </ActionButton>
              }
            />
          </GlassCard>
        ) : visiblePlaces.length === 0 ? (
          <GlassCard className="p-6">
            <EmptyState
              illustration="empty-search"
              message="이 지역의 식당 정보를 찾지 못했어요."
            />
          </GlassCard>
        ) : (
          <>
            <ul
              aria-label={`${region.fullName} 추천 맛집 목록`}
              className="grid grid-cols-1 gap-3 md:grid-cols-2"
            >
              {visiblePlaces.map((place) => {
                const sample = isPreview
                  ? getSamplePlaceReviews(place)
                  : null;
                const cardReview = sample
                  ? {
                      average: sample.averageRating,
                      count: sample.reviewCount,
                      excerpt: sample.featuredReview.content,
                    }
                  : toCardReview(place.reviewSummary);
                const safeEatplUrl = validEatplUrl(place.merUrl);
                const photo = isPreview ? null : cardPhotoUrl(place);
                const reviewsHref = reviewUrl(
                  place.id,
                  region.code,
                  null,
                  place.name,
                );

                return (
                  <li key={place.id} className="min-w-0">
                    <GlassCard className="relative flex h-full min-w-0 flex-col justify-between gap-3 overflow-hidden p-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-fill">
                          {photo ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={photo}
                              alt=""
                              loading="lazy"
                              className="size-full object-cover"
                              onError={(event) => {
                                const img = event.currentTarget;
                                if (img.dataset.fallback) return;
                                img.dataset.fallback = "1";
                                img.src = genreIllustration(place.genre);
                                img.className = "size-14 object-contain";
                              }}
                            />
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={genreIllustration(place.genre)}
                              alt=""
                              width={56}
                              height={56}
                              loading="lazy"
                              className="size-14 object-contain"
                            />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-baseline justify-between gap-2">
                            <h3 className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-tight text-foreground">
                              {safeEatplUrl ? (
                                <a
                                  href={safeEatplUrl}
                                  target="_blank"
                                  rel="noopener"
                                  onClick={() =>
                                    trackOutbound(
                                      safeEatplUrl,
                                      "list",
                                      region.code,
                                    )
                                  }
                                  className="rounded-input hover:underline underline-offset-4 focus-ring"
                                >
                                  {place.name}
                                  <span className="sr-only">
                                    {" "}
                                    (가게 상세, 새 창)
                                  </span>
                                </a>
                              ) : (
                                place.name
                              )}
                            </h3>
                            {place.genre && (
                              <span className="shrink-0 text-[11px] font-medium text-muted">
                                {place.genre}
                              </span>
                            )}
                          </div>

                          <p className="mt-0.5 truncate text-xs text-muted">
                            {place.address}
                          </p>

                          {(place.rankNational != null ||
                            place.estimatedHours) && (
                            <p className="mt-1.5 truncate text-[11px] text-muted tabular-nums">
                              {[
                                place.rankNational != null
                                  ? `전국 상위 ${place.rankNational.toFixed(1)}%`
                                  : null,
                                place.estimatedHours
                                  ? `${place.estimatedHours.start}–${place.estimatedHours.end}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}

                          {cardReview && (
                            <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-foreground tabular-nums">
                              <Icon
                                name="star"
                                size={12}
                                className="shrink-0 text-star"
                              />
                              <span>
                                {cardReview.average.toFixed(1)} · 리뷰{" "}
                                {cardReview.count}개
                              </span>
                            </p>
                          )}
                        </div>
                      </div>

                      {cardReview?.excerpt && (
                        <p className="line-clamp-2 text-xs leading-relaxed text-muted">
                          {cardReview.excerpt}
                        </p>
                      )}

                      {reviewsHref && (
                        <div className="flex items-center justify-between gap-2 border-t border-line/60 pt-2">
                          <Link
                            href={reviewsHref}
                            className="pressable inline-flex min-h-8 items-center gap-0.5 rounded-input text-xs font-semibold text-accent-dark underline underline-offset-4 focus-ring"
                          >
                            <span>리뷰 보기</span>
                            <span aria-hidden="true">›</span>
                          </Link>
                          {safeEatplUrl && (
                            <a
                              href={safeEatplUrl}
                              target="_blank"
                              rel="noopener"
                              onClick={() =>
                                trackOutbound(safeEatplUrl, "list", region.code)
                              }
                              className="pressable inline-flex min-h-8 items-center gap-1 rounded-input text-xs font-medium text-muted hover:text-foreground focus-ring"
                            >
                              <span>잇플 상세</span>
                              <Icon name="external" size={12} />
                            </a>
                          )}
                        </div>
                      )}
                    </GlassCard>
                  </li>
                );
              })}
            </ul>

            {totalPages > 1 && (
              <nav
                aria-label="식당 목록 페이지 이동"
                className="flex items-center justify-center gap-1 pt-2"
              >
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  aria-label="이전 페이지"
                  onClick={() => goToPage(currentPage - 1)}
                  className="pressable inline-flex size-9 items-center justify-center rounded-button text-foreground hover:bg-fill focus-ring disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Icon name="back" size={16} />
                </button>

                {pageNumbers.map((num) => {
                  const active = num === currentPage;
                  return (
                    <button
                      key={num}
                      type="button"
                      aria-current={active ? "page" : undefined}
                      aria-label={`${num}페이지`}
                      onClick={() => goToPage(num)}
                      className={
                        "pressable inline-flex size-9 items-center justify-center rounded-button text-xs font-semibold tabular-nums transition-colors focus-ring " +
                        (active
                          ? "bg-accent text-on-accent"
                          : "text-muted hover:bg-fill hover:text-foreground")
                      }
                    >
                      {num}
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  aria-label="다음 페이지"
                  onClick={() => goToPage(currentPage + 1)}
                  className="pressable inline-flex size-9 items-center justify-center rounded-button text-foreground hover:bg-fill focus-ring disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Icon name="chevron-right" size={16} />
                </button>
              </nav>
            )}

            {result?.source && (
              <p className="text-center text-[11px] text-muted">
                {result.source}
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
