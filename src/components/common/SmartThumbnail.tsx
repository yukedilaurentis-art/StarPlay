import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Play, User as UserIcon } from 'lucide-react';
import { extractYouTubeId } from '../../utils/youtube';

export type ThumbnailSize = 'small' | 'medium' | 'large';

export interface SmartThumbnailProps {
  src?: string;
  highResSrc?: string;
  videoId?: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  loading?: 'lazy' | 'eager';
  priority?: boolean;
  size?: ThumbnailSize;
  draggable?: boolean;
  variant?: 'video' | 'avatar';
  fallbackLabel?: string;
}

const RESOLVED_CACHE_MAX = 600;
const TRANSIENT_FAIL_TTL_MS = 60_000;
const PREFETCH_MAX_CONCURRENT = 4;

const resolvedUrlCache = new Map<string, string>();
const failedUrlCache = new Map<string, number>();
const inFlightProbeCache = new Map<string, Promise<string | null>>();

interface PrefetchJob {
  cacheKey: string;
  urls: string[];
}

const prefetchQueue: PrefetchJob[] = [];
const queuedPrefetchKeys = new Set<string>();
let activePrefetchCount = 0;

function normalizeUrl(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
}

function isLowGuaranteedYtRes(url: string): boolean {
  return /\/default\.(jpg|webp)/i.test(url);
}

function resolveYouTubeId(src?: string, highResSrc?: string, videoId?: string): string | null {
  return extractYouTubeId(videoId) || extractYouTubeId(highResSrc) || extractYouTubeId(src);
}

function isFailed(url: string): boolean {
  const expiresAt = failedUrlCache.get(url);
  if (expiresAt === undefined) return false;
  if (expiresAt === Infinity) return true;
  if (Date.now() >= expiresAt) {
    failedUrlCache.delete(url);
    return false;
  }
  return true;
}

function markFailed(url: string, permanent: boolean): void {
  failedUrlCache.set(url, permanent ? Infinity : Date.now() + TRANSIENT_FAIL_TTL_MS);
}

function setResolved(cacheKey: string, url: string): void {
  if (!cacheKey || !url) return;
  if (resolvedUrlCache.has(cacheKey)) {
    resolvedUrlCache.delete(cacheKey);
  } else if (resolvedUrlCache.size >= RESOLVED_CACHE_MAX) {
    const oldestKey = resolvedUrlCache.keys().next().value;
    if (oldestKey) resolvedUrlCache.delete(oldestKey);
  }
  resolvedUrlCache.set(cacheKey, url);
}

function buildCacheKey(src?: string, highResSrc?: string, videoId?: string, size: ThumbnailSize = 'medium'): string {
  const ytId = resolveYouTubeId(src, highResSrc, videoId);
  if (ytId) return `yt:${ytId}:${size}`;
  const keySrc = normalizeUrl(highResSrc) || normalizeUrl(src);
  return `url:${keySrc}:${size}`;
}

function buildCandidates(src?: string, highResSrc?: string, videoId?: string, size: ThumbnailSize = 'medium'): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (u?: string) => {
    const norm = normalizeUrl(u);
    if (!norm || seen.has(norm) || isFailed(norm)) return;
    seen.add(norm);
    out.push(norm);
  };

  const ytId = resolveYouTubeId(src, highResSrc, videoId);
  const normSrc = normalizeUrl(src);
  const normHigh = normalizeUrl(highResSrc);

  if (ytId) {
    if (size === 'small') {
      push(`https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`);
      push(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`);
      if (normSrc && !isLowGuaranteedYtRes(normSrc)) push(normSrc);
      push(`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`);
      push(`https://img.youtube.com/vi/${ytId}/default.jpg`);
    } else if (size === 'large') {
      if (normHigh) push(normHigh);
      push(`https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`);
      push(`https://i.ytimg.com/vi/${ytId}/sddefault.jpg`);
      push(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`);
      if (normSrc) push(normSrc);
      push(`https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`);
      push(`https://img.youtube.com/vi/${ytId}/hqdefault.jpg`);
    } else {
      if (normSrc && !isLowGuaranteedYtRes(normSrc)) push(normSrc);
      push(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`);
      push(`https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`);
      push(`https://img.youtube.com/vi/${ytId}/hqdefault.jpg`);
      push(`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`);
      push(`https://img.youtube.com/vi/${ytId}/default.jpg`);
    }
  } else {
    push(normHigh);
    push(normSrc);
  }
  return out;
}

function getFastBaseUrl(src?: string, highResSrc?: string, videoId?: string): string | null {
  const ytId = resolveYouTubeId(src, highResSrc, videoId);
  if (!ytId) return null;
  const cachedMed = resolvedUrlCache.get(`yt:${ytId}:medium`) || resolvedUrlCache.get(`yt:${ytId}:small`);
  if (cachedMed && !isFailed(cachedMed)) return cachedMed;
  const hq = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  if (!isFailed(hq)) return hq;
  const mq = `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`;
  return !isFailed(mq) ? mq : null;
}

function isLikelyYouTubePlaceholder(img: HTMLImageElement, url: string): boolean {
  if (
    img.naturalWidth === 120 &&
    img.naturalHeight === 90 &&
    /\/(maxresdefault|sddefault|hqdefault|mqdefault)\.(jpg|webp)/i.test(url)
  ) {
    return true;
  }
  return img.naturalWidth === 0 || img.naturalHeight === 0;
}

function probeImageUrl(url: string): Promise<string | null> {
  if (isFailed(url)) return Promise.resolve(null);
  const existing = inFlightProbeCache.get(url);
  if (existing) return existing;
  const promise = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (isLikelyYouTubePlaceholder(img, url)) {
        markFailed(url, true);
        resolve(null);
      } else {
        resolve(url);
      }
      inFlightProbeCache.delete(url);
    };
    img.onerror = () => {
      markFailed(url, false);
      inFlightProbeCache.delete(url);
      resolve(null);
    };
    img.src = url;
  });
  inFlightProbeCache.set(url, promise);
  return promise;
}

function drainPrefetchQueue() {
  while (activePrefetchCount < PREFETCH_MAX_CONCURRENT && prefetchQueue.length > 0) {
    const job = prefetchQueue.shift();
    if (!job) break;
    queuedPrefetchKeys.delete(job.cacheKey);
    if (resolvedUrlCache.has(job.cacheKey)) continue;
    const firstValid = job.urls.find((u) => !isFailed(u));
    if (!firstValid) continue;
    activePrefetchCount += 1;
    void probeImageUrl(firstValid)
      .then((okUrl) => {
        if (okUrl) {
          setResolved(job.cacheKey, okUrl);
        } else {
          const nextUrls = job.urls.filter((u) => u !== firstValid && !isFailed(u));
          if (nextUrls.length > 0 && !queuedPrefetchKeys.has(job.cacheKey)) {
            queuedPrefetchKeys.add(job.cacheKey);
            prefetchQueue.push({ cacheKey: job.cacheKey, urls: nextUrls });
          }
        }
      })
      .finally(() => {
        activePrefetchCount = Math.max(0, activePrefetchCount - 1);
        drainPrefetchQueue();
      });
  }
}

export function prefetchThumbnails(
  items: Array<{ id?: string; thumbnail?: string; highResThumbnail?: string }>,
  size: ThumbnailSize = 'medium'
) {
  if (typeof window === 'undefined' || !Array.isArray(items) || items.length === 0) return;
  for (const item of items) {
    const cacheKey = buildCacheKey(item.thumbnail, item.highResThumbnail, item.id, size);
    if (resolvedUrlCache.has(cacheKey) || queuedPrefetchKeys.has(cacheKey)) continue;
    const urls = buildCandidates(item.thumbnail, item.highResThumbnail, item.id, size);
    if (urls.length === 0) continue;
    queuedPrefetchKeys.add(cacheKey);
    prefetchQueue.push({ cacheKey, urls });
  }
  drainPrefetchQueue();
}

const SmartThumbnailInner: React.FC<SmartThumbnailProps> = ({
  src,
  highResSrc,
  videoId,
  alt,
  className = 'w-full h-full object-cover',
  containerClassName = '',
  loading = 'lazy',
  priority = false,
  size = 'medium',
  draggable = false,
  variant = 'video',
  fallbackLabel,
}) => {
  const cacheKey = useMemo(() => buildCacheKey(src, highResSrc, videoId, size), [src, highResSrc, videoId, size]);
  const cachedUrl = resolvedUrlCache.get(cacheKey) || null;
  const candidates = useMemo(() => {
    const base = buildCandidates(src, highResSrc, videoId, size);
    return cachedUrl && !isFailed(cachedUrl) ? [cachedUrl, ...base.filter((u) => u !== cachedUrl)] : base;
  }, [src, highResSrc, videoId, size, cachedUrl]);

  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState<boolean>(() => Boolean(cachedUrl));
  const [failed, setFailed] = useState<boolean>(candidates.length === 0);
  const [retryToken, setRetryToken] = useState(0);
  const [fastBaseFailed, setFastBaseFailed] = useState(false);
  const [largeUpgradeUrl, setLargeUpgradeUrl] = useState<string | null>(() =>
    size === 'large' && cachedUrl ? cachedUrl : null
  );
  const imgRef = useRef<HTMLImageElement | null>(null);
  const retriedUrlsRef = useRef<Set<string>>(new Set());
  const retryTimerRef = useRef<number | null>(null);
  const prevCacheKeyRef = useRef<string>(cacheKey);
  const fastBaseUrl = useMemo(
    () => (size === 'large' && !cachedUrl ? getFastBaseUrl(src, highResSrc, videoId) : null),
    [size, cachedUrl, src, highResSrc, videoId]
  );

  useEffect(() => {
    if (size !== 'large' || cachedUrl) {
      setLargeUpgradeUrl(size === 'large' && cachedUrl ? cachedUrl : null);
      return;
    }
    const ytId = resolveYouTubeId(src, highResSrc, videoId);
    const highCandidates = [
      normalizeUrl(highResSrc),
      ytId ? `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg` : '',
      ytId ? `https://i.ytimg.com/vi/${ytId}/sddefault.jpg` : '',
    ].filter((u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx && !isFailed(u));
    if (highCandidates.length === 0) return;
    let cancelled = false;
    (async () => {
      for (const candidate of highCandidates) {
        const ok = await probeImageUrl(candidate);
        if (cancelled) return;
        if (ok) {
          setResolved(cacheKey, ok);
          setLargeUpgradeUrl(ok);
          return;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [size, cachedUrl, src, highResSrc, videoId, cacheKey]);

  useEffect(() => {
    if (prevCacheKeyRef.current === cacheKey) return;
    prevCacheKeyRef.current = cacheKey;
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    retriedUrlsRef.current.clear();
    const hit = resolvedUrlCache.get(cacheKey);
    setIndex(0);
    setLoaded(Boolean(hit));
    setFailed(candidates.length === 0);
    setRetryToken(0);
    setFastBaseFailed(false);
    setLargeUpgradeUrl(size === 'large' && hit ? hit : null);
    return () => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [cacheKey, candidates.length, size]);

  useEffect(
    () => () => {
      if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
    },
    []
  );

  const activeFastBase = !fastBaseFailed ? fastBaseUrl : null;
  const currentUrl =
    size === 'large' ? largeUpgradeUrl || activeFastBase || candidates[index] : candidates[index];

  useLayoutEffect(() => {
    const img = imgRef.current;
    if (!img || !currentUrl) return;
    if (img.complete && img.naturalWidth > 0 && !isLikelyYouTubePlaceholder(img, currentUrl)) {
      setResolved(cacheKey, currentUrl);
      setLoaded(true);
      setFailed(false);
    }
  }, [currentUrl, cacheKey]);

  const advance = (failedUrl?: string, permanent = false) => {
    if (failedUrl) {
      markFailed(failedUrl, permanent);
      if (size === 'large' && failedUrl === fastBaseUrl) setFastBaseFailed(true);
      if (size === 'large' && failedUrl === largeUpgradeUrl) setLargeUpgradeUrl(null);
    }
    setLoaded(false);
    if (index + 1 < candidates.length) {
      setIndex((prev) => prev + 1);
    } else if (!activeFastBase || failedUrl === activeFastBase) {
      setFailed(true);
    }
  };

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (currentUrl && isLikelyYouTubePlaceholder(img, currentUrl)) {
      advance(currentUrl, true);
      return;
    }
    if (currentUrl) setResolved(cacheKey, currentUrl);
    setLoaded(true);
    setFailed(false);
  };

  const handleError = () => {
    if (!currentUrl) {
      setFailed(true);
      return;
    }
    const isYtStatic = /(?:ytimg|youtube)\.com\/vi/i.test(currentUrl);
    if (!isYtStatic && !retriedUrlsRef.current.has(currentUrl)) {
      retriedUrlsRef.current.add(currentUrl);
      retryTimerRef.current = window.setTimeout(() => setRetryToken((n) => n + 1), 600);
      return;
    }
    advance(currentUrl, false);
  };

  const effectiveLoading: 'eager' | 'lazy' = priority || loading === 'eager' ? 'eager' : 'lazy';
  const fetchPriorityAttr = priority ? 'high' : 'auto';
  const initial = (fallbackLabel || alt || '').trim().charAt(0).toUpperCase();

  return (
    <div
      className={`relative w-full h-full overflow-hidden ${
        variant === 'avatar' ? 'bg-zinc-800/70' : 'bg-zinc-900/75'
      } ${containerClassName}`}
    >
      {!loaded && !failed && (
        <div
          aria-hidden="true"
          className="smart-thumb-shimmer absolute inset-0 bg-white/[0.04] dark:bg-white/[0.05] overflow-hidden"
        />
      )}
      {!failed && currentUrl ? (
        <img
          ref={imgRef}
          src={
            retryToken > 0
              ? `${currentUrl}${currentUrl.includes('?') ? '&' : '?'}r=${retryToken}`
              : currentUrl
          }
          alt={alt}
          loading={effectiveLoading}
          decoding={priority ? 'sync' : 'async'}
          draggable={draggable}
          referrerPolicy="no-referrer"
          fetchPriority={fetchPriorityAttr}
          onLoad={handleLoad}
          onError={handleError}
          className={`${className} transition-opacity duration-150 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      ) : (
        <div
          role="img"
          aria-label={alt}
          className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-white/[0.07] via-white/[0.03] to-black/30 text-zinc-400"
        >
          {variant === 'avatar' ? (
            initial ? (
              <span className="text-sm font-bold text-white/80">{initial}</span>
            ) : (
              <UserIcon className="w-1/2 h-1/2 max-w-[24px] max-h-[24px] opacity-70" />
            )
          ) : (
            <div className="w-8 h-8 rounded-full border border-white/15 bg-white/[0.06] flex items-center justify-center">
              <Play className="w-3.5 h-3.5 text-white/60 fill-current ml-0.5" />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const SmartThumbnail = React.memo(SmartThumbnailInner);
