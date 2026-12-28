import { usePostHog } from "@posthog/react";
import { useEffect, useMemo } from "react";
import { useParams } from "react-router-dom";

import { AuthPanel } from "../components/desk/auth-panel";
import { CeremonyList } from "../components/desk/ceremony/ceremony-list";
import { CeremonyLiveEditor } from "../components/desk/ceremony/live/live-editor";
import { SitePageChrome } from "../components/site-page-chrome";
import { useGoogleDashboardAuth } from "../context/dashboard-auth-context";
import { usePageMetadata } from "../hooks/use-page-metadata";
import type { AuthHeader } from "../lib/desk-types";
import { layoutClass } from "../styles/layout-classes";

import "../styles/desk.css";
import "../styles/ceremony.css";
import "../styles/ceremony-live.css";

export const CeremonyPage = () => {
  const auth = useGoogleDashboardAuth();
  const posthog = usePostHog();
  const { ceremonyId } = useParams();
  const authHeader = useMemo<AuthHeader>(
    () => (auth.token ? { Authorization: `Bearer ${auth.token}` } : null),
    [auth.token]
  );

  usePageMetadata({
    description: "Write, edit, and print wedding ceremony scripts.",
    robots: "noindex, nofollow",
    title: "Ceremony builder | Tandra Peters",
  });

  useEffect(() => {
    posthog?.capture("desk_ceremony_viewed", {
      has_ceremony: Boolean(ceremonyId),
    });
  }, [posthog, ceremonyId]);

  if (!auth.token) {
    return (
      <SitePageChrome>
        <div className={layoutClass.containerWide}>
          <AuthPanel auth={auth} />
        </div>
      </SitePageChrome>
    );
  }

  return (
    <SitePageChrome>
      <div
        className={
          ceremonyId ? layoutClass.containerFull : layoutClass.containerWide
        }
      >
        {ceremonyId ? (
          <CeremonyLiveEditor
            authHeader={authHeader}
            ceremonyId={ceremonyId}
            key={ceremonyId}
          />
        ) : (
          <CeremonyList authHeader={authHeader} />
        )}
      </div>
    </SitePageChrome>
  );
};
