import { useEffect, useMemo, useState, type ReactNode } from "react";
import { bookieWithMostCoverage } from "@lib/card-bookie";
import { loadDataIndex, useData } from "./hooks/useData";
import { useAdminMode } from "./hooks/useAdminMode";
import { useSlateDate } from "./hooks/useSlateDate";
import { useAuth } from "./hooks/useAuth";
import type { DataIndexFile } from "@lib/data-index";
import { TabBar } from "./components/TabBar";
import { SettingsSheet } from "./components/SettingsSheet";
import { useSettings } from "./hooks/useSettings";
import { LegSheet } from "./components/LegSheet";
import { TodayScreen } from "./screens/TodayScreen";
import { PicksScreen } from "./screens/PicksScreen";
import { InjuriesScreen } from "./screens/InjuriesScreen";
import { ResultsScreen } from "./screens/ResultsScreen";
import { GamesScreen } from "./screens/GamesScreen";
import { SignInScreen } from "./screens/SignInScreen";
import { OnboardingScreen } from "./screens/OnboardingScreen";
import type { PickLeg } from "@lib/types";
import type { LegSheetOpenContext, LegTapHandler } from "@lib/leg-sheet-open";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { LoadingSkeleton } from "./components/LoadingSkeleton";
import { BrandedLoadState } from "./components/BrandedLoadState";
import { OfficialDropCountdown } from "./components/OfficialDropCountdown";
import { injuriesForBadges } from "@lib/injury-display";
import { useLiveTracking } from "./hooks/useLiveTracking";
import { officialLiveTrackingInputs } from "@lib/official-live-tracking";
import { useInjuriesTabUnseen } from "./hooks/useInjuriesTabUnseen";
import { q1ProductSurfacesEnabled } from "@lib/q1-game-log-data";
import { overlayPlayerDetailOnLeg } from "@lib/picks-viewer-bundle";

type Tab = "today" | "picks" | "games" | "injuries" | "results";

function PhoneShell({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`mx-auto w-full max-w-phone min-h-full bg-page text-white ${className}`}>
      {children}
    </div>
  );
}

export default function App() {
  const auth = useAuth();
  const [index, setIndex] = useState<DataIndexFile | null>(null);
  useEffect(() => {
    loadDataIndex().then(setIndex);
  }, []);
  const {
    date: slateDate,
    setDate: setSlateDate,
    segment,
    noGamesToday,
    settledTabLabel,
    timeZone,
  } = useSlateDate(index);
  const accountEmail = auth.user?.email ?? auth.profile?.email ?? "";
  const isAdmin = useAdminMode(accountEmail || null);
  const data = useData(slateDate, isAdmin, "full");
  const injuriesTodayData = useData(segment.today, isAdmin, "injuriesBadge");
  const injuriesNextData = useData(
    segment.tomorrow ?? segment.today,
    isAdmin,
    "injuriesBadge"
  );
  const multisForLive =
    data.officialCard &&
    data.officialCard.slateDate === (data.meta.slateTipDate ?? data.officialCard.slateDate)
      ? data.officialCard.multis
      : data.multis;
  const liveInputs = officialLiveTrackingInputs(
    slateDate,
    data.slate,
    data.picks,
    data.officialCard
  );
  const liveTracking = useLiveTracking(
    slateDate,
    liveInputs.slate,
    liveInputs.legs,
    multisForLive,
    !data.loading && !data.error,
    data.results?.gradedLegs
  );
  const badgeInjuries = injuriesForBadges(data.injuries, {
    slate: data.slate,
    now: new Date(),
    previous: data.meta.injuriesAtTip,
  });
  const myBookie = useMemo(
    () => (data.picks.length ? bookieWithMostCoverage(data.picks) : "Sportsbet"),
    [data.picks]
  );
  const { settings, setSettings } = useSettings();
  const [tab, setTab] = useState<Tab>("today");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tab");
    if (q === "today" || q === "picks" || q === "games" || q === "injuries" || q === "results") {
      setTab(q);
    }
  }, []);
  const {
    count: injuriesUnseenCount,
    highlightByKey: injuriesUnseenByKey,
  } = useInjuriesTabUnseen({
      today: injuriesTodayData,
      next: injuriesNextData,
      todayDate: segment.today,
      tomorrowDate: segment.tomorrow,
      injuriesTabOpen: tab === "injuries",
    });
  const [leg, setLeg] = useState<PickLeg | null>(null);
  const legForSheet = useMemo(
    () =>
      leg && data.pickPlayers
        ? overlayPlayerDetailOnLeg(leg, data.pickPlayers)
        : leg,
    [leg, data.pickPlayers]
  );
  const [legOpenContext, setLegOpenContext] = useState<LegSheetOpenContext | undefined>();
  const openLeg: LegTapHandler = (next, ctx) => {
    setLeg(next);
    setLegOpenContext(ctx);
  };
  const [toast, setToast] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const refreshIndex = (next: DataIndexFile) => {
    setIndex(next);
    if (next.nextSlateDate && !next.dates.some((d) => d.date === slateDate)) {
      setSlateDate(next.nextSlateDate);
    }
  };

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setToast("Copied");
    setTimeout(() => setToast(null), 1500);
  };

  const shareError = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(null), 2800);
  };

  if (auth.authConfigured && auth.phase === "loading") {
    return <LoadingSkeleton />;
  }

  if (auth.authConfigured && auth.phase === "signed_out") {
    return (
      <PhoneShell>
        <SignInScreen
          mode={auth.authScreenMode}
          onModeChange={auth.setAuthScreenMode}
          onSignIn={auth.signInWithPassword}
          onSignUp={auth.signUp}
          onForgotPassword={auth.sendPasswordReset}
          onResetPassword={auth.updatePassword}
        />
      </PhoneShell>
    );
  }

  if (auth.authConfigured && auth.phase === "onboarding") {
    return (
      <PhoneShell className="px-4 pt-4">
        <OnboardingScreen onComplete={auth.completeOnboarding} />
      </PhoneShell>
    );
  }

  if (!index && data.loadingCore) {
    return <LoadingSkeleton />;
  }

  if (!index) {
    return (
      <PhoneShell className="px-4 pt-4">
        <BrandedLoadState kind={data.errorKind ?? "missing"} />
      </PhoneShell>
    );
  }

  if (!index.dates.length && index.nextPublishAt) {
    return (
      <PhoneShell className="px-4 pt-4">
        <BrandedLoadState kind="updating" title="Updating" />
        <OfficialDropCountdown index={index} show />
      </PhoneShell>
    );
  }

  if (data.loadingCore) {
    return <LoadingSkeleton />;
  }

  return (
    <PhoneShell className="px-4 pt-4">
      {data.errorKind &&
        !data.previewSlate &&
        !(noGamesToday && data.slate.length > 0) && (
        <BrandedLoadState kind={data.errorKind} title="Couldn’t load this slate" />
      )}
      {liveTracking.error && (
        <p className="text-sm text-white/60 mb-2" role="status">
          Live scores are delayed — picks still show last known lines.
        </p>
      )}
      {tab === "today" && (
        <ErrorBoundary name="TodayScreen">
          <TodayScreen
            data={data}
            slateDate={slateDate}
            todayDate={segment.today}
            tomorrowDate={segment.tomorrow}
            viewerTodayYmd={segment.viewerTodayYmd}
            noGamesToday={noGamesToday}
            settledTabLabel={settledTabLabel}
            viewerTimeZone={timeZone}
            onIndexRefreshed={refreshIndex}
            onSlateDateChange={setSlateDate}
            onLegTap={openLeg}
            onCopy={copy}
            onShareError={shareError}
            showQ1={settings.showQ1Bets && q1ProductSurfacesEnabled()}
            showLongshots
            myBookie={myBookie}
            liveTracking={liveTracking}
            viewerEmail={accountEmail || null}
          />
        </ErrorBoundary>
      )}
      {tab === "picks" && (
        <ErrorBoundary name="PicksScreen">
          <PicksScreen
            data={data}
            slateDate={slateDate}
            todayDate={segment.today}
            tomorrowDate={segment.tomorrow}
            viewerTodayYmd={segment.viewerTodayYmd}
            settledTabLabel={settledTabLabel}
            viewerTimeZone={timeZone}
            onIndexRefreshed={refreshIndex}
            onSlateDateChange={setSlateDate}
            myBookie={myBookie}
            onLegTap={openLeg}
            liveTracking={liveTracking}
            viewerEmail={accountEmail || null}
          />
        </ErrorBoundary>
      )}
      {tab === "games" && (
        <ErrorBoundary name="GamesScreen">
          <GamesScreen
            data={data}
            slateDate={slateDate}
            todayDate={segment.today}
            tomorrowDate={segment.tomorrow}
            viewerTodayYmd={segment.viewerTodayYmd}
            settledTabLabel={settledTabLabel}
            viewerTimeZone={timeZone}
            onIndexRefreshed={refreshIndex}
            onSlateDateChange={setSlateDate}
            myBookie={myBookie}
            onLegTap={openLeg}
            onCopy={copy}
            onShareError={shareError}
            liveTracking={liveTracking}
            viewerEmail={accountEmail || null}
          />
        </ErrorBoundary>
      )}
      {tab === "injuries" && (
        <ErrorBoundary name="InjuriesScreen">
          <InjuriesScreen
            data={data}
            slateDate={slateDate}
            todayDate={segment.today}
            tomorrowDate={segment.tomorrow}
            viewerTodayYmd={segment.viewerTodayYmd}
            settledTabLabel={settledTabLabel}
            viewerTimeZone={timeZone}
            onSlateDateChange={setSlateDate}
            viewerEmail={accountEmail || null}
            unseenByKey={injuriesUnseenByKey}
          />
        </ErrorBoundary>
      )}
      {tab === "results" && (
        <ErrorBoundary name="ResultsScreen">
          <ResultsScreen
            data={data}
            accountEmail={auth.session ? accountEmail : undefined}
            onSignOut={auth.session ? () => void auth.signOut() : undefined}
            onOpenSettings={auth.session ? () => setSettingsOpen(true) : undefined}
          />
        </ErrorBoundary>
      )}
      <TabBar
        active={tab}
        onChange={setTab}
        injuriesUnseenCount={injuriesUnseenCount}
      />
      <SettingsSheet
        open={settingsOpen}
        settings={settings}
        onChange={setSettings}
        onClose={() => setSettingsOpen(false)}
        userId={auth.user?.id}
      />
      <LegSheet
        leg={legForSheet}
        picks={data.picks}
        slate={data.slate}
        injuries={badgeInjuries}
        openContext={legOpenContext}
        onClose={() => {
          setLeg(null);
          setLegOpenContext(undefined);
        }}
        onSelectLeg={setLeg}
        liveView={leg ? liveTracking.legViews.get(leg.id) : undefined}
        liveBoard={
          leg
            ? liveTracking.snapshot?.games.find((g) => g.gameId === leg.gameId)
            : undefined
        }
        legSnapshot={
          leg && data.officialCard?.legSnapshots
            ? data.officialCard.legSnapshots[leg.id]
            : undefined
        }
        clvStore={data.clvStore}
      />
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 bg-card px-4 py-2 rounded-lg text-sm z-50">
          {toast}
        </div>
      )}
    </PhoneShell>
  );
}