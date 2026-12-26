'use client';

/**
 * SearchInitializer - Handles URL/History Reconciliation
 *
 * Runs once on mount and reconciles the URL with the stored search history.
 * The decision (create / restore / canonicalize / sync / ready) is computed by
 * the pure, unit-tested resolveSearchInit(); this component only applies it.
 *
 *  A. Missing OR unknown searchId → create a new entry, redirect to /results/[id].
 *     (bare /results always renders results; an empty query is a valid search.)
 *  B. Known id, no URL params → restore stored state to a canonical URL.
 *  C. Known id, URL params → sync the store if they changed, then canonicalize.
 *
 * A new search whose address asks a research question (`?question=`) and has no
 * query waits for AI to write its query, then goes on as in A. The redirect drops
 * the question from the address, so reloading never writes or pays for it again.
 *
 * Uses useEffect because the router cannot be called during render, and the
 * id is minted by the client-side history store (localStorage).
 */

import { PageSpinner } from "@/components/ui/page-spinner";
import { useState, useEffect, useRef, useCallback, type ReactNode } from 'react';
import { useSearchParams, usePathname } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useWorkspaceRouter } from "@/lib/workspaces/href";
import { useQuestionToQuery } from '@/lib/ai/client/question-query';
import { localeToLanguageCode } from '@/lib/i18n/locale-map';
import { useAppToast } from '@/lib/toast';
import { getEffectiveSearchId } from '../utils';
import { useSearchHistoryStore } from '../store';
import { searchResultToParams, type NewSearchResultData } from '../search-params/converters';
import { buildResultsUrl, parseSearchParamsFromUrl, readSharedOql, readUrlQuestion } from '../search-params';
import { OQL_FIELD } from '../openalex/oql';
import { resolveSearchInit } from './resolve-search-init';
import { useCopiedSearches } from './copied';
import { useQuestionStage } from './question-stage';
import type { SearchField, SearchResult } from '../types';

interface SearchInitializerProps {
  children: ReactNode;
  /** Told the ID of each search this makes, before the server has answered. */
  onMade?: (id: string) => void;
}

/**
 * What this tab made of each address's research question: the query written for it, then the search made from it. The page
 * can be built again at the same address before it has moved on (on a phone, a turn past 768 px swaps the app's layout and
 * builds the results page afresh, while it waits to know who pays, while the query is written, or after its search is made
 * and before that search's address has arrived): the new one takes the same answer, or goes to the same search, instead of
 * paying for another and making a second. Kept while the tab is open: the address is replaced by its search's, so only
 * Back to a page left mid-write returns to it, and that takes the answer already paid for.
 */
const asked = new Map<string, { query: Promise<string>; made?: string }>();

/**
 * Writes the query of a search made from a research question in its address, once the AI hook
 * knows who pays for it. An effect because nobody pressed anything: opening the address is the
 * request. It runs once however often React renders, re-runs or builds it again, and a person who
 * has left by the time it answers gets no search and isn't sent back. If it can't be written, the
 * search opens with no query and the question in its box, to try again from there.
 */
function QuestionSearch({ address, question, entry, onWritten }: { address: string; question: string; entry: NewSearchResultData; onWritten: (query: string) => void }) {
  const { write: writeQuery, isReady } = useQuestionToQuery();
  const locale = useLocale();
  const toast = useAppToast();
  const tToast = useTranslations('toast');
  const started = useRef(false);
  const left = useRef(false);

  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);

  useEffect(() => {
    if (!isReady || started.current) return;
    started.current = true;
    useQuestionStage.setState({ query: null });
    let held = asked.get(address);
    if (!held) {
      held = {
        query: writeQuery({
          question,
          language: entry.language ?? localeToLanguageCode(locale),
          syntax: entry.field === OQL_FIELD ? 'oql' : undefined,
        }),
      };
      asked.set(address, held);
    }
    const pending = held.query;
    const write = async () => {
      let query = '';
      try {
        query = await pending;
      } catch (error) {
        console.error('Failed to convert research question:', error);
        if (!left.current) toast.ai.failed(tToast('questionConversion'), error);
      }
      if (!left.current) onWritten(query);
    };
    void write();
  }, [isReady, writeQuery, address, question, entry, locale, toast, tToast, onWritten]);

  return null;
}

export function SearchInitializer({ children, onMade }: SearchInitializerProps) {
  const router = useWorkspaceRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchId = getEffectiveSearchId(pathname) ?? '';

  // Store methods
  const getSearchResult = useSearchHistoryStore((state) => state.getSearchResult);
  const addSearchResult = useSearchHistoryStore((state) => state.addSearchResult);
  const updateSearchResult = useSearchHistoryStore((state) => state.updateSearchResult);
  const addQueryToHistory = useSearchHistoryStore((state) => state.addQueryToHistory);

  const [status, setStatus] = useState<'pending' | 'writing' | 'redirecting' | 'ready'>('pending');
  const [unwritten, setUnwritten] = useState<{ address: string; question: string; entry: NewSearchResultData } | null>(null);
  const address = `${pathname}?${searchParams?.toString() ?? ''}`;
  // React re-runs an effect on mount in development, before the status it set has arrived.
  const decidedToCreate = useRef(false);
  // A link within the app to an address that names no search yet (Similar's) finds this already settled on the last one: it decides again.
  const [settledOn, setSettledOn] = useState(address);
  if (address !== settledOn) {
    setSettledOn(address);
    if (!searchId && status !== 'writing') {
      decidedToCreate.current = false;
      setStatus('pending');
    }
  }

  const createSearch = useCallback((entry: NewSearchResultData, question: string) => {
    setStatus('redirecting');
    const newId = addSearchResult({
      ...entry,
      ...(question ? { questionHistory: [{ question, timestamp: new Date().toISOString() }] } : {}),
    });
    onMade?.(newId);
    router.replace(buildResultsUrl(newId, searchResultToParams({ ...entry, id: newId } as SearchResult)));
    return newId;
  }, [addSearchResult, onMade, router]);

  // Reconcile URL <-> stored history. Pure decision in resolveSearchInit();
  // this effect only performs the resulting side effects.
  useEffect(() => {
    if (!searchParams) return; // SSR
    // The address changed while its question was being written: what it says now decides.
    if (status === 'writing' && unwritten?.address !== address) {
      decidedToCreate.current = false;
      setUnwritten(null);
      setStatus('pending');
      return;
    }
    if (status !== 'pending') return;

    const urlParams = parseSearchParamsFromUrl(searchParams);
    // A shared OQL search carries its query in the link's fragment.
    const sharedOql = urlParams.field === OQL_FIELD ? readSharedOql(window.location.hash) : null;
    const parsedParams = sharedOql ? { ...urlParams, q: sharedOql } : urlParams;
    const hasExplicitParams = searchParams.toString() !== '';
    const existingEntry = searchId ? getSearchResult(searchId) : undefined;
    const currentUrl = `${pathname}${hasExplicitParams ? `?${searchParams.toString()}` : ''}`;

    const decision = resolveSearchInit({
      searchId,
      parsedParams,
      hasExplicitParams,
      existingEntry,
      currentUrl,
    });

    switch (decision.kind) {
      case 'create': {
        if (decidedToCreate.current) return;
        decidedToCreate.current = true;
        const question = readUrlQuestion(searchParams);
        if (question && !decision.entry.query.trim()) {
          const made = asked.get(address)?.made;
          const madeEntry = made ? getSearchResult(made) : undefined;
          if (made && madeEntry) {
            setStatus('redirecting');
            router.replace(buildResultsUrl(made, searchResultToParams(madeEntry)));
            return;
          }
          setUnwritten({ address, question, entry: decision.entry });
          setStatus('writing');
          return;
        }
        const newId = createSearch(decision.entry, question);
        // A link that named a search this person can't open made them their own copy of it, and its page says so. An address that names one and carries no query of it copied nothing.
        if (searchId && parsedParams.q?.trim()) useCopiedSearches.setState((state) => ({ ids: [...state.ids, newId] }));
        return;
      }
      case 'redirect':
        setStatus('redirecting');
        router.replace(decision.url);
        return;
      case 'sync':
        if (decision.addQuery !== null) {
          addQueryToHistory(searchId, decision.addQuery, parsedParams.field as SearchField);
        }
        updateSearchResult(searchId, decision.filterUpdates);
        if (decision.redirectTo) {
          setStatus('redirecting');
          router.replace(decision.redirectTo);
          return;
        }
        setStatus('ready');
        return;
      case 'ready':
        setStatus('ready');
        return;
    }
  }, [
    searchId,
    status,
    unwritten,
    address,
    getSearchResult,
    createSearch,
    updateSearchResult,
    addQueryToHistory,
    pathname,
    searchParams,
    router,
  ]);

  // After a redirect lands on a route with a known entry, mark ready.
  useEffect(() => {
    if (status !== 'redirecting' || !searchId) return;
    if (getSearchResult(searchId)) {
      setStatus('ready');
    }
  }, [status, searchId, searchParams, getSearchResult]);

  // Show loading while pending or redirecting.
  if (status !== 'ready') {
    return (
      <PageSpinner>
        {status === 'writing' && unwritten?.address === address && (
          <QuestionSearch
            address={unwritten.address}
            question={unwritten.question}
            entry={unwritten.entry}
            onWritten={(query) => {
              useQuestionStage.setState({ query });
              const held = asked.get(unwritten.address);
              const made = createSearch({ ...unwritten.entry, query }, unwritten.question);
              if (held) held.made = made;
            }}
          />
        )}
      </PageSpinner>
    );
  }

  return <>{children}</>;
}
