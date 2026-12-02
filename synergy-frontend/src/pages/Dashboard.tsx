import AssessmentAvailability from '../components/AssessmentAvailability';
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getLatestPassport, getPassportHistory, getPassportOutput, getPassportShares, getBorrowerDocumentRequests, subscribeBorrowerReviewEvents } from "../api/passport";
import type { PassportOutput, PassportShareSummary, PassportView, ReviewStatus, ReviewDocumentRequest } from "../api/passport";
import { getAccessToken, logout } from "../auth/auth";
import PassportSharing from "../components/PassportSharing";
import OpenBankingEvidence from "../components/OpenBankingEvidence";
import CrossBorderFinancialProfile from "../components/CrossBorderFinancialProfile";
import FinancialIntelligencePanel from "../components/FinancialIntelligencePanel";
import FinancialTrustPanel from "../components/FinancialTrustPanel";
import UnderwritingReviewPanel from "../components/UnderwritingReviewPanel";
import AssurancePanel from "../components/AssurancePanel";
import "../components/Assurance.css";
import CountryHistoryEditor from "../components/CountryHistoryEditor";
import AssessmentEvidenceNotice from "../components/AssessmentEvidenceNotice";
import { borrowerFactorGroup, borrowerFactorLabel } from "../lib/borrowerAssessment";
import "../components/BorrowerAssessment.css";
import "../components/BorrowerHome.css";
import "../components/BorrowerRecords.css";
import "../components/BorrowerRefinement.css";
import { FinanceIcon, ProfileRing } from "../components/BorrowerVisuals";
import { borrowerSource, countryFlag } from "../lib/borrowerTerminology";
import type { RecordCategory } from "../lib/borrowerTerminology";
import { countryRecords } from "../lib/countryRecords";
import { dashboardActions } from "../lib/dashboardActions";
import { countryCode } from "../lib/countryRecords";
import type { CountryCreditRecord } from "../lib/countryRecords";
import { friendlyBureauLabel, friendlyObservedValue } from "../lib/evidenceLabels";

const PASSPORT_LS_KEY = "gcp.passportInit";

function uiStatus(status?: string) {
  return status === "ACTIVE" ? "Ready" : status === "IN_PROGRESS" || status === "DRAFT" ? "In progress" : "Not started";
}

function reasonLabel(reason?: string) {
  if (!reason) return "Unavailable";
  return reason.toLowerCase().replaceAll("_", " ");
}

function purposeLabel(value?: string) {
  const normalized = (value || "").toUpperCase();
  const labels: Record<string, string> = {
    LOAN: "Loan",
    MORTGAGE: "Mortgage",
    RENTAL: "Rental",
    CREDIT_CARD: "Credit application",
    EMPLOYMENT: "Employment",
  };
  return labels[normalized] || (value ? value.charAt(0).toUpperCase() + value.slice(1).toLowerCase() : "Financial");
}

function countryLabel(code?: string) {
  const labels: Record<string, string> = {
    IN: "India", US: "United States", CA: "Canada", GB: "United Kingdom", UK: "United Kingdom",
    SG: "Singapore", AE: "United Arab Emirates", AU: "Australia", DE: "Germany", FR: "France",
  };
  return labels[(code || "").toUpperCase()] || code || "Destination country";
}

function borrowerProfileBand(value?: string | null) {
  const labels: Record<string, string> = {
    LOW_RISK: "Strong financial profile",
    MODERATE_LOW_RISK: "Mixed financial profile",
    MODERATE_RISK: "Developing financial profile",
    MODERATE_HIGH_RISK: "Financial profile needs attention",
    HIGH_RISK: "Financial profile needs attention",
  };
  return value ? labels[value] || value.replaceAll("_", " ").toLowerCase() : "Not enough evidence";
}

function reviewStatusLabel(status?: ReviewStatus) {
  const labels: Record<ReviewStatus, string> = {
    NOT_OPENED: "Shared · awaiting lender",
    VIEWED: "Profile viewed",
    UNDER_REVIEW: "Under lender review",
    INFORMATION_REQUESTED: "Information requested",
    COMPLETED: "Review completed",
  };
  return status ? labels[status] : "Not shared yet";
}

function stepForSection(section?: string | null): 1 | 2 | 3 | 4 {
  if (section === "IDENTITY") return 2;
  if (section === "FINANCIAL") return 3;
  if (section === "REVIEW" || section === "OVERVIEW") return 4;
  return 1;
}

function reconciliationMetricLabel(metric: string) {
  const labels: Record<string, string> = {
    totalAccounts: "Total accounts", activeAccounts: "Active accounts",
    closedAccounts: "Closed accounts", overdueOrDefaultAccounts: "Overdue/default accounts",
    securedAccounts: "Secured accounts", unsecuredAccounts: "Unsecured accounts",
    currentBalance: "Reported balance", sanctionedAmount: "Reported credit amount",
    creditHistoryMonths: "Credit-history length", recentEnquiries: "Recent enquiries",
    maximumDaysPastDue: "Maximum days past due", writtenOffAccounts: "Written-off accounts",
  };
  return labels[metric] || reasonLabel(metric);
}

function reconciliationRange(metric: string, minimum: number, maximum: number) {
  if (metric === "creditHistoryMonths") return `${minimum}–${maximum} months`;
  if (metric === "currentBalance" || metric === "sanctionedAmount") {
    return `${minimum.toLocaleString()}–${maximum.toLocaleString()} (native units)`;
  }
  return `${minimum}–${maximum}`;
}

function evidenceNativeScore(evidence: NonNullable<PassportOutput["document"]["normalizedEvidence"]>[number]) {
  const score = evidence.dataset?.nativeScore;
  if (!score || typeof score !== "object") return null;
  const value = "value" in score && typeof score.value === "number" ? score.value : null;
  const minimum = "minimum" in score && typeof score.minimum === "number" ? score.minimum : null;
  const maximum = "maximum" in score && typeof score.maximum === "number" ? score.maximum : null;
  return { value, minimum, maximum };
}

export default function Dashboard() {
  const nav = useNavigate();
  const [dashboardView, setDashboardView] = useState<"overview" | "financial" | "score" | "sharing">("overview");
  const [recordCountry, setRecordCountry] = useState("");
  const [recordCategory, setRecordCategory] = useState<RecordCategory>("credit");

  const [latest, setLatest] = useState<PassportView | null>(null);
  const [history, setHistory] = useState<PassportView[]>([]);
  const [output, setOutput] = useState<PassportOutput | null>(null);
  const [shares, setShares] = useState<PassportShareSummary[]>([]);
  const [homeDocuments, setHomeDocuments] = useState<Record<string, ReviewDocumentRequest[] | undefined>>({});
  const [sharesState, setSharesState] = useState<"loading" | "ready" | "error">("loading");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const active = useMemo(() => history.find((item) => item.status === "ACTIVE") || latest, [history, latest]);
  const draft = useMemo(() => history.find((item) => item.status === "IN_PROGRESS" || item.status === "DRAFT"), [history]);
  const applicationPurpose = purposeLabel(active?.purpose);
  const currentApplication = useMemo(() => shares.find((share) => share.status === "ACTIVE") || null, [shares]);
  const activeShares = shares.filter(share => share.status === "ACTIVE");
  const actions = dashboardActions(shares, homeDocuments);
  const assessmentDimensions = output?.document.riskAssessment?.dimensions || [];
  const consistencyScore = output?.document.riskAssessment?.confidence.consistencyComponent;
  const financialEvidence = useMemo(() => {
    if (!output || !active) return null;
    const origin = active.originCountry.toUpperCase();
    const destination = active.destCountry.toUpperCase();
    return { origin, destination };
  }, [active, output]);
  const countryCredit = useMemo<CountryCreditRecord[]>(() => {
    if (!output || !financialEvidence) return [];
    const rows: CountryCreditRecord[] = (output.document.normalizedEvidence || []).filter(item => item.domain === "CREDIT").map(item => {
      const score = evidenceNativeScore(item);
      return {countryCode: item.countryCode, provider: item.provider, bureau: item.sourceSystem, value: score?.value, minimum: score?.minimum, maximum: score?.maximum, completeness: item.completenessPercent};
    });
    if (!rows.some(row => countryCode(row.countryCode) === countryCode(financialEvidence.origin))) {
      for (const score of output.document.creditReconciliation?.nativeScores || []) rows.push({countryCode: financialEvidence.origin, provider: score.provider, bureau: score.bureau, value: score.value, minimum: score.minimum, maximum: score.maximum});
    }
    return rows;
  }, [output, financialEvidence]);

  useEffect(() => {
    async function load() {
      try {
        if (!await getAccessToken()) return nav("/login");
        const [latestPassport, passports] = await Promise.all([getLatestPassport(), getPassportHistory()]);
        setLatest(latestPassport); setHistory(passports);
        const published = passports.find((item) => item.status === "ACTIVE");
        if (published) setOutput(await getPassportOutput(published.passportId));
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Unable to load your passport.");
      } finally { setLoading(false); }
    }
    void load();
  }, [nav]);

  useEffect(() => {
    if (!output?.passportId) return;
    let cancelled = false;
    let sequence = 0;
    const loadShares = async () => {
      const request = ++sequence;
      try {
        const items = await getPassportShares(output.passportId);
        if (cancelled || request !== sequence) return;
        setShares(items); setSharesState("ready"); setHomeDocuments({});
        const entries = await Promise.all(items.filter(s => s.status === "ACTIVE").map(async s => {
          try { return [s.shareId, await getBorrowerDocumentRequests(output.passportId, s.shareId)] as const; }
          catch { return [s.shareId, undefined] as const; }
        }));
        if (!cancelled && request === sequence) setHomeDocuments(Object.fromEntries(entries));
      } catch { if (!cancelled && request === sequence) { setSharesState("error"); setShares([]); setHomeDocuments({}); } }
    };
    void loadShares();
    const unsubscribe = subscribeBorrowerReviewEvents(output.passportId, () => void loadShares());
    const refresh = () => { if (document.visibilityState === "visible") void loadShares(); };
    window.addEventListener("focus", refresh);
    return () => { cancelled = true; unsubscribe(); window.removeEventListener("focus", refresh); };
  }, [output?.passportId, dashboardView]);

  function open(source: PassportView, mode: "view" | "edit", startStep = stepForSection(source.currentSection)) {
    localStorage.setItem(PASSPORT_LS_KEY, JSON.stringify({
      status: "in_progress", mode, origin: source.originCountry, destination: source.destCountry,
      fullName: source.fullName || "", dob: source.dob || "", purpose: source.purpose,
      passportId: source.passportId, supersedesPassportId: source.supersedesPassportId,
      identityStatus: source.identityStatus, identityCompletedAt: source.identityCompletedAt,
      startStep, sources: { creditBureau: source.creditReportConnected, bank: source.plaidConnected },
      updatedAt: new Date().toISOString(),
    }));
    localStorage.setItem("gcp.purpose", source.purpose.toLowerCase());
    nav("/passport-init");
  }

  const viewHeading = {
    overview: { eyebrow: "HOME", title: "Your overview", description: "" },
    financial: { eyebrow: "RECORDS", title: "Financial records", description: "Credit and banking history by country." },
    score: { eyebrow: "ASSESSMENT", title: "Assessment", description: "Understand what your financial records show." },
    sharing: { eyebrow: "SHARING & HISTORY", title: "Lender access", description: "Share your profile, complete lender requests and review previous access." },
  }[dashboardView];

  const declaredCountries = (output?.document.countryHistory || []).map(e => e.countryCode);
  const recordCountries = countryRecords(active?.originCountry || "", active?.destCountry || "", countryCredit, output?.document.financialEvidenceSummary || [], declaredCountries);
  const selectedCountry = recordCountries.find(c => c.code === recordCountry)?.code || recordCountries[0]?.code || "";
  const evidenceEnvironment = output?.document.evidenceEnvironment;
  const testEvidence = (output?.document.financialEvidenceSummary || []).some(r => r.evidenceEnvironment === "SANDBOX" || r.evidenceEnvironment === "SYNTHETIC") || (evidenceEnvironment
    ? evidenceEnvironment.creditSimulated || Boolean(evidenceEnvironment.creditProviderTest) || Boolean(evidenceEnvironment.usCreditProviderTest) || evidenceEnvironment.openBankingSandbox || evidenceEnvironment.identitySandbox
    : Boolean(output?.document.coverage.creditBureauSimulated || output?.document.identityVerification.sandboxSimulation));


  return <div className="page-bg workspace-bg"><main className="simple-dashboard gcp-compact">
    <header className="simple-topbar"><div><span className="brand-mark">GCP</span><b>Global Credit Passport</b></div><button className="text-button" onClick={() => logout()}>Sign out</button></header>
    {loading && <section className="simple-card empty-state">Loading your passport…</section>}
    {error && <div className="alert-error">{error}</div>}
    {!loading && !latest && <section className="simple-card welcome-card"><span className="eyebrow">GET STARTED</span><h1>Build your credit passport</h1><p>Verify who you are and bring your financial information together in one place.</p><button className="btn primary-action" onClick={() => nav("/purpose")}>Get started</button><small>Usually takes about 5–10 minutes</small></section>}
    {active && <>
      <section className="simple-card bh-passport">
        <div className="bh-passport-top"><div><h1>{active.fullName ? `${active.fullName.split(" ")[0]}’s financial passport` : "Your financial passport"}</h1></div><span className="status-pill light">{output && active.status === "ACTIVE" ? "Published" : "In progress"}</span></div>
        <div className="bh-route"><span>{countryFlag(countryCode(active.originCountry))} {countryLabel(active.originCountry)} <small>Financial history</small></span><span aria-hidden="true">→</span><span>{countryFlag(countryCode(active.destCountry))} {countryLabel(active.destCountry)} <small>{applicationPurpose} application</small></span></div>
        {output && <small>{testEvidence ? "Demo environment · not for lending" : "Pilot passport · production assurance not established"}</small>}
        {draft ? <><p className="bh-muted">{output ? "An unfinished update is available. Your published passport remains available." : "Finish your passport to share it."}</p><button className="bh-link" type="button" onClick={() => open(draft, "edit")}>Continue {output ? "update" : "passport"}</button></> : <button type="button" className="bh-link" onClick={() => open(active, output ? "view" : "edit", output ? 4 : stepForSection(active.currentSection))}>{output ? "Review or update passport" : "Continue passport"}</button>}
      </section>
      {output && <nav className="passport-navigation" aria-label="Passport sections">
        {[
          ["overview", "Home"],
          ["financial", "Records"],
          ["score", "Assessment"],
          ["sharing", "Applications"],
        ].map(([key, label]) => <button key={key} type="button" className={dashboardView === key ? "active" : ""} aria-current={dashboardView === key ? "page" : undefined} onClick={() => setDashboardView(key as typeof dashboardView)}><FinanceIcon name={key}/>{label}</button>)}
      </nav>}
      {output && <section className="simple-card passport-summary-card">
        <div className="summary-heading tab-heading"><div><span className="eyebrow">{viewHeading.eyebrow}</span><h2>{viewHeading.title}</h2>{viewHeading.description && <p>{viewHeading.description}</p>}</div></div>

        {dashboardView === "overview" && <div className="bh-home">
          <section className="bh-section" aria-label="Your next steps">
            <div className="bh-section-head"><h3>Your next steps</h3><button type="button" className="bh-link" onClick={() => setDashboardView("sharing")}>View applications</button></div>
            {sharesState === "loading" ? <p>Checking lender activity…</p> : sharesState === "error" ? <p>Lender activity could not be loaded. Open Applications to retry.</p> : <>
              {actions.filter(a => a.needsAction).map(a => <div className="bh-app-row bh-action" key={a.shareId}><div><b>{activeShares.find(s => s.shareId === a.shareId)?.recipientName}</b><small>{a.label}</small></div><button type="button" className="bh-link" onClick={() => setDashboardView("sharing")}>Review request</button></div>)}
              {!actions.some(a => a.needsAction) && <p>{actions.some(a => a.unknown) ? "Checking document requests or status unavailable. Review Applications." : "No lender action needed at the moment."}</p>}
              {actions.some(a => a.unknown) && actions.some(a => a.needsAction) && <small>Some document statuses are unavailable. Review Applications.</small>}
            </>}
          </section>
          <section className="bh-section"><div className="bh-section-head"><h3>Your financial profile</h3><button type="button" className="bh-link" onClick={() => setDashboardView("score")}>View assessment</button></div>
            {output.document.riskAssessment ? <div className="bh-score"><div><small>Observed profile index</small><ProfileRing value={output.document.riskAssessment.riskIndex}/><p>{output.document.riskAssessment.riskIndex == null ? "Not enough information" : borrowerProfileBand(output.document.riskAssessment.riskBand)}</p></div><div><small>Available-evidence readiness</small><strong>{output.document.riskAssessment.confidence.score}%</strong><p className="bh-muted">Available evidence only · not verification or complete coverage</p></div></div> : <p>No assessment available yet.</p>}
            <small>Not a credit score or loan decision. Overall affordability is not established.</small>
          </section>
          <UnderwritingReviewPanel value={output.document.underwritingReview}/>
          <details className="gcp-trust-detail"><summary>Country coverage and private history</summary><FinancialTrustPanel value={output.document.financialTrust} history={output.document.countryHistory}/></details>
          <details className="gcp-trust-detail"><summary>Reconciliation details</summary><AssurancePanel value={output.document.financialIntelligence} bridge={output.document.cashflowBridge}/></details>
          <CountryHistoryEditor key={output.passportId} passportId={output.passportId} draftId={draft && draft.supersedesPassportId === output.passportId ? draft.passportId : undefined}/>
          {financialEvidence && <section className="bh-section"><div className="bh-section-head"><h3>Financial records</h3><button type="button" className="bh-link" onClick={() => setDashboardView("financial")}>View records</button></div><div className="bh-countries">
            {[...new Set([financialEvidence.origin, financialEvidence.destination, ...declaredCountries, ...countryCredit.map(row => row.countryCode), ...(output.document.financialEvidenceSummary || []).map(row => row.countryCode)].map(countryCode).filter(Boolean))].map(code => <article className="bh-country" key={code}><b>{countryFlag(code)} {countryLabel(code)}</b><p>{countryCredit.filter(row => countryCode(row.countryCode) === code).length} credit records</p><small>{(output.document.financialEvidenceSummary || []).some(row => countryCode(row.countryCode) === code) ? "Banking information included" : "No published banking information"}</small></article>)}
          </div></section>}
          <section className="bh-section"><div className="bh-section-head"><h3>Your applications</h3><button type="button" className="bh-link" onClick={() => setDashboardView("sharing")}>Manage access</button></div>
            {sharesState === "ready" && <><small>{activeShares.length} active lender access {activeShares.length === 1 ? "link" : "links"}</small>{activeShares.map(s => <div className="bh-app-row" key={s.shareId}><div><b>{s.recipientName}</b><small>{s.purpose} · {reviewStatusLabel(s.review.status)}</small></div><button type="button" className="bh-link" onClick={() => setDashboardView("sharing")}>View</button></div>)}</>}
            <button type="button" className="btn primary-action bh-share" onClick={() => setDashboardView("sharing")}>Share or manage passport access</button>
          </section>
        </div>}
        {dashboardView === "financial" && financialEvidence && <div className="financial-records-view">
          <div className="bh-record-picker"><div className="bh-record-countries" role="group" aria-label="Country">{recordCountries.map(c => <button type="button" key={c.code} aria-pressed={selectedCountry === c.code} onClick={() => {setRecordCountry(c.code);}}>{countryFlag(c.code)} {countryLabel(c.code)}</button>)}</div><div className="bh-record-categories" role="group" aria-label="Financial category">{([{key:"credit",label:"Credit history",icon:"credit"},{key:"banking",label:"Banking & cash flow",icon:"banking"},{key:"loans",label:"Loans & credit cards",icon:"loans"},{key:"assets",label:"Savings & investments",icon:"assets"},{key:"other",label:"Other accounts",icon:"other"}] as const).map(c => <button type="button" key={c.key} aria-pressed={recordCategory === c.key} onClick={() => {setRecordCategory(c.key);}}><span className="bh-record-icon" aria-hidden="true"><FinanceIcon name={c.icon}/></span>{c.label}</button>)}</div></div>
          {selectedCountry === "US" && selectedCountry === countryCode(financialEvidence.destination) && ["banking","loans","assets"].includes(recordCategory) && <FinancialIntelligencePanel value={output.document.financialIntelligence} category={recordCategory}/>}
          <div className="bh-record-panel" key={`${selectedCountry}-${recordCategory}`}><h3>{({credit:"Credit history",banking:"Banking and cash flow",loans:"Loans and credit cards",assets:"Savings and investments",other:"Other accounts"})[recordCategory]}</h3>
          {selectedCountry === "US" && recordCategory === "banking" && output.document.financialIntelligence && <p className="fi-note">{output.document.financialIntelligence?.methodology === "GCP_FINANCIAL_INTELLIGENCE_V3" ? "Assessment-eligible metrics and connected accounts below." : "Legacy assessment metrics and current connected accounts below."}</p>}
          <CrossBorderFinancialProfile additionalCountries={declaredCountries} borrower selectedCountry={selectedCountry} category={recordCategory} evidence={output.document.financialEvidenceSummary} origin={financialEvidence.origin} destination={financialEvidence.destination} credit={countryCredit} details={code => <>
            {recordCategory === "credit" && output.document.riskAssessment?.assessmentEvidence?.countryCode.toUpperCase() === code && <p className="gcp-primary-record">Main credit report used: {friendlyBureauLabel(output.document.riskAssessment.assessmentEvidence.sourceSystem)} · {output.document.riskAssessment.assessmentEvidence.completenessPercent}% complete. Other records may also contribute to the assessment.</p>}
            {recordCategory === "credit" && code === countryCode(financialEvidence.origin) && output.document.creditReconciliation && <>
              {consistencyScore != null && <p className="gcp-primary-record">Credit report agreement: {consistencyScore}%{consistencyScore < 60 ? " · Review differences" : ""}</p>}
              {output.document.creditReconciliation.summaryRanges && Object.entries(output.document.creditReconciliation.summaryRanges).some(([, range]) => range.disagreement) && <details className="bureau-difference-panel"><summary><span><b>Your credit reports differ</b><small>Values can differ because bureaus may receive updates at different times.</small></span><em>Review differences</em></summary><div>{Object.entries(output.document.creditReconciliation.summaryRanges).filter(([, range]) => range.disagreement).map(([metric, range]) => <p key={metric}><b>{reconciliationMetricLabel(metric)}</b><span>{reconciliationRange(metric, range.minimum, range.maximum)}</span><small>Reported by {range.reportingBureaus} bureaus</small></p>)}</div></details>}
            </>}
            {recordCategory !== "credit" && code === countryCode(financialEvidence.destination) && <>
              {recordCategory === "banking" && output.document.coverage.openBankingAvailable && !output.document.financialEvidenceSummary?.some(item => item.countryCode === financialEvidence.destination && item.currencyCode) && <div className="gcp-snapshot-note"><b>Published cash flow needs currency validation.</b><span>Live account details can be newer than this report. Update and publish using existing accounts to recalculate.</span><button type="button" className="text-button" onClick={() => active && open(active, "view")}>Open passport</button><details><summary>Snapshot diagnostics</summary><div>Published: {new Date(output.createdAt).toLocaleString()}</div><div>Snapshot method: {output.document.verifiedSources.openBanking?.methodologyVersion || "Not recorded"}</div><div>Snapshot currency: {typeof output.document.verifiedSources.openBanking?.summary.currencyCode === "string" ? String(output.document.verifiedSources.openBanking?.summary.currencyCode) : "Unconfirmed"}</div><div>Snapshot captured: {output.document.verifiedSources.openBanking?.capturedAt ? new Date(output.document.verifiedSources.openBanking.capturedAt).toLocaleString() : "Not recorded"}</div></details></div>}
              {output.document.coverage.openBankingAvailable && <OpenBankingEvidence borrower category={recordCategory} passportId={output.passportId}/>}
            </>}
          </>}/>
          {recordCategory !== "credit" && recordCategory !== "banking" && <p>Consolidated balances and required repayments are not established. {selectedCountry !== countryCode(financialEvidence.destination) ? "Connected account details are not available for this country." : "Reported accounts are shown above when available."}</p>}</div>

          <p className="records-footnote">Lending decisions remain with the lender.</p>
          <div className="tab-next-action"><button type="button" onClick={() => setDashboardView("score")}>Continue to financial assessment</button></div>
        </div>}
        {dashboardView === "score" && !output.document.riskAssessment && <p>No assessment available yet.</p>}
        {dashboardView === "score" && output.document.riskAssessment && <div className="risk-panel">
          <div className="risk-head"><div><ProfileRing value={output.document.riskAssessment.riskIndex}/><b>Financial profile index</b><p>{output.document.riskAssessment.riskIndex == null ? "Insufficient evidence to calculate" : borrowerProfileBand(output.document.riskAssessment.riskBand)}</p></div><div className="confidence-score"><b>{output.document.riskAssessment.confidence.score}%</b><span>Information readiness</span>{consistencyScore != null && <small>Credit report agreement: {consistencyScore}%{consistencyScore < 60 ? " · review differences" : ""}</small>}</div></div>
          <AssessmentAvailability risk={output.document.riskAssessment}/>
          <div className="borrower-assessment-groups">
            {([{ key: "attention", title: "Areas to pay attention to" }, { key: "supporting", title: "Positive financial indicators" }, { key: "missing", title: "Information not available for assessment" }] as const).map(group => {
              const factors = assessmentDimensions.filter(dimension => borrowerFactorGroup(dimension) === group.key);
              if (!factors.length) return null;
              return <section key={group.key} className={`borrower-assessment-group ${group.key}`}>
                <h4>{group.title}</h4>
                {factors.map(dimension => {
                  const explanation = output.document.riskAssessment?.dimensionExplanations?.find(item => item.dimensionKey === dimension.key);
                  const metric = explanation?.standardizedMetric;
                  const observed = explanation && explanation.observedValue != null
                    ? metric === "credit.recent_enquiries" ? `${explanation.observedValue} recent credit ${Number(explanation.observedValue) === 1 ? "check" : "checks"}`
                    : friendlyObservedValue(explanation.standardizedMetric, explanation.observedValue, explanation.unit)
                    : "Not enough information to describe this factor";
                  return <div className="borrower-assessment-row" key={dimension.key}>
                    <div><b>{borrowerFactorLabel(dimension.key === "DEBT_BURDEN" ? "Observed debt repayments" : dimension.label)}</b><small>{`${explanation?.sourceCountry ? countryLabel(explanation.sourceCountry) + " · " : ""}${borrowerSource(explanation?.sourceDomain)}`}{explanation?.sourceSystem && explanation.sourceDomain === "CREDIT" ? ` · ${friendlyBureauLabel(explanation.sourceSystem)}` : ""}</small></div>
                    <span>{group.key === "missing" ? "Not included in your profile index" : observed}</span>
                  </div>;
                })}
              </section>;
            })}
            {!assessmentDimensions.length && <p>No assessment factors are available yet.</p>}
          </div>
          <p className="risk-disclosure">Profile index is not a credit score or lending decision. Missing information is not scored as zero.</p>
          <p className="risk-disclosure">Total required repayments and overseas obligations are not confirmed. Overall affordability is not established.</p><details className="bh-compact-reliability"><summary>Information reliability and limitations</summary><AssessmentEvidenceNotice evidence={output.document.financialEvidenceSummary} publishedAt={output.createdAt} testEvidence={testEvidence} borrower/></details>
          <details className="technical-methodology"><summary>How to understand your profile</summary><div className="technical-methodology-content"><p>Review your country records and contact the relevant provider if information is inaccurate. Original credit scores keep their own scales.</p><p>Positive indicators describe only the records analyzed. They do not establish that you can afford a loan.</p></div></details>
          <div className="tab-next-action"><button type="button" onClick={() => setDashboardView("sharing")}>{currentApplication ? "Review lender activity" : "View applications"}</button></div>
        </div>}
      </section>}
      {output && dashboardView === "sharing" && <PassportSharing passportId={output.passportId}/>}
      {dashboardView === "sharing" && <details className="history-disclosure"><summary>Passport version history</summary><div className="version-list">{history.filter((item) => item.status !== "CANCELLED").map((item) => <button key={item.passportId} onClick={() => open(item, "view")}><span><b>{item.originCountry} → {item.destCountry}</b><small>{new Date(item.updatedAt).toLocaleString()}</small></span><em>{uiStatus(item.status)}</em></button>)}</div></details>}
    </>}
  </main></div>;
}
