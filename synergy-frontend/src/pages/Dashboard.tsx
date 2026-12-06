import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getLatestPassport, getPassportHistory, getPassportOutput, getPassportShares, getBorrowerDocumentRequests, subscribeBorrowerReviewEvents } from "../api/passport";
import type { PassportOutput, PassportShareSummary, PassportView, ReviewDocumentRequest } from "../api/passport";
import { getAccessToken, logout } from "../auth/auth";
import PassportSharing from "../components/PassportSharing";
import OpenBankingEvidence from "../components/OpenBankingEvidence";
import CrossBorderFinancialProfile from "../components/CrossBorderFinancialProfile";
import FinancialIntelligencePanel from "../components/FinancialIntelligencePanel";
import "../components/GlobalProfile.css";
import { borrowerFactorGroup } from "../lib/borrowerAssessment";
import "../components/BorrowerAssessment.css";
import "../components/BorrowerHome.css";
import "../components/BorrowerConsumerProfile.css";
import "../components/BorrowerRecords.css";
import "../components/BorrowerRefinement.css";
import { FinanceIcon, ProfileRing } from "../components/BorrowerVisuals";
import { countryFlag } from "../lib/borrowerTerminology";
import type { RecordCategory } from "../lib/borrowerTerminology";
import { countryRecords } from "../lib/countryRecords";
import { dashboardActions } from "../lib/dashboardActions";
import { countryCode } from "../lib/countryRecords";
import type { CountryCreditRecord } from "../lib/countryRecords";
import { friendlyBureauLabel } from "../lib/evidenceLabels";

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

type ProfileDocument = PassportOutput["document"];
type ProfileRow = {key:string; label:string; value:string; note?:string; source?:string; category:RecordCategory};
const profileNumber = (n:number) => new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(n);
const finiteProfile = (v:unknown): v is number => typeof v === "number" && Number.isFinite(v);
function profileMonths(n:number) {
  const y=Math.floor(n/12), m=n%12;
  return [y ? `${y} ${y===1?"year":"years"}` : "", m || !y ? `${m} ${m===1?"month":"months"}` : ""].filter(Boolean).join(", ");
}
function profileMoney(n:number,currency:string) {
  return new Intl.NumberFormat(undefined,{style:"currency",currency,currencyDisplay:"code",maximumFractionDigits:2}).format(n);
}
function BorrowerProfileInsights({doc, destination, onRecords}: {doc:ProfileDocument; destination:string; onRecords:(country:string, category:RecordCategory)=>void}) {
  const risk=doc.riskAssessment;
  const creditGroups=new Map<string,ProfileRow[]>();
  const cashGroups=new Map<string,{country:string; currency:string; rows:ProfileRow[]; note:string}>();
  const addCredit=(code:string,row:ProfileRow)=>{if(!code)return; const rows=creditGroups.get(code)||[]; if(!rows.some(r=>r.key===row.key)) rows.push(row); creditGroups.set(code,rows);};
  for(const d of risk?.dimensions||[]) {
    if(borrowerFactorGroup(d)==="missing")continue;
    const e=risk?.dimensionExplanations?.find(x=>x.dimensionKey===d.key);
    if(!e||e.evidenceStatus==="MISSING"||e.observedValue==null||!String(e.observedValue).trim()||!e.sourceCountry)continue;
    const code=countryCode(e.sourceCountry), raw=String(e.observedValue).trim(), n=Number(raw);
    const source=e.sourceSystem?friendlyBureauLabel(e.sourceSystem):undefined;
    const row:ProfileRow={key:d.key,label:"",value:"",source,category:"credit"};
    switch(e.standardizedMetric){
      case "credit.repayment_behavior": {
        const parts:string[]=[];
        const fields:[RegExp,(v:number)=>string][]=[[/^max DPD\s+(\d+)$/i,v=>v===0?"No payment delays reported":`Longest reported delay: ${v} ${v===1?"day":"days"}`],[/^overdue\/default accounts\s+(\d+)$/i,v=>`${v} ${v===1?"account":"accounts"} reported overdue or in default`],[/^written-off accounts\s+(\d+)$/i,v=>`${v} ${v===1?"account":"accounts"} reported written off`]];
        for(const [pattern,label] of fields){const match=raw.split(";").map(s=>s.trim()).map(s=>s.match(pattern)).find(Boolean);if(match)parts.push(label(Number(match[1])));}
        if(parts.length){row.label="Payment History";row.value=parts.join(" · ");}break;
      }
      case "credit.utilization_ratio":break; // Aggregate sanctioned credit is not revolving utilization.
      case "credit.history_months":if(e.unit==="MONTHS"&&Number.isInteger(n)&&n>=0){row.label="Credit History";row.value=profileMonths(n);}break;
      case "credit.recent_enquiries":if(e.unit==="COUNT"&&Number.isInteger(n)&&n>=0){row.label="Credit Inquiries";row.value=profileNumber(n);}break;
    }
    if(row.label)addCredit(code,row);
  }
  // Use only the selected credit evidence, never add overlapping bureau account counts.
  const selected=risk?.assessmentEvidence;
  if(selected){
    const code=countryCode(selected.countryCode);
    const candidates=(doc.normalizedEvidence||[]).filter(e=>e.domain==="CREDIT"&&countryCode(e.countryCode)===code&&e.provider===selected.provider&&e.sourceSystem===selected.sourceSystem);
    if(candidates.length===1){const summary=candidates[0].dataset?.summary;if(summary&&typeof summary==="object"&&"activeAccounts" in summary&&finiteProfile(summary.activeAccounts)&&Number.isInteger(summary.activeAccounts)&&summary.activeAccounts>=0)addCredit(code,{key:"active",label:"Active Credit Accounts (reported)",value:profileNumber(summary.activeAccounts),source:friendlyBureauLabel(selected.sourceSystem),category:"credit"});}
  }
  // V3 is currently US-linked in the Records implementation. Currency alone does not establish country.
  const fi=doc.financialIntelligence;
  if(countryCode(destination)==="US"&&fi?.methodology==="GCP_FINANCIAL_INTELLIGENCE_V3")for(const p of fi.currencies){
    if(!/^[A-Z]{3}$/.test(p.currency))continue;
    const matching=(doc.financialEvidenceSummary||[]).filter(r=>countryCode(r.countryCode)==="US"&&r.currencyCode===p.currency);
    if(!matching.length)continue;
    const months=p.months.filter(m=>m.interiorMonth);
    if(!months.length||new Set(months.map(m=>m.month)).size!==months.length)continue;
    const valid=months.every(m=>[m.identifiedIncome,m.otherCredits,m.outflows,m.debtPayments,m.transferIn,m.transferOut].every(v=>finiteProfile(v)&&v>=0)&&finiteProfile(m.netActivityExcludingTransfers));
    if(!valid)continue;
    const total=(f:(m:typeof months[number])=>number)=>months.reduce((sum,m)=>sum+f(m),0);
    const avg=(f:(m:typeof months[number])=>number)=>total(f)/months.length;
    const money=(n:number)=>profileMoney(n,p.currency);
    const positive=months.filter(m=>m.netActivityExcludingTransfers>0).length;
    const negative=months.filter(m=>m.netActivityExcludingTransfers<0).length;
    const rows:ProfileRow[]=[
      {key:"credits",label:"Average Monthly Inflows",value:money(avg(m=>m.identifiedIncome+m.otherCredits)),category:"banking"},
      {key:"outflows",label:"Average Monthly Outflows",value:money(avg(m=>m.outflows)),category:"banking"},
      {key:"repayments",label:"Observed Monthly Debt Repayments",value:money(avg(m=>m.debtPayments)),note:"Included in outflows; observed payments only.",category:"banking"},
      {key:"net",label:"Average Monthly Net Cash Flow",value:money(avg(m=>m.netActivityExcludingTransfers)),category:"banking"},
      {key:"consistency",label:"Cash Flow Consistency",value:`${positive} of ${months.length} months positive`,note:negative?`${negative} ${negative===1?"month":"months"} negative.`:undefined,category:"banking"},
    ];
    const transferOut=total(m=>m.transferOut), transferIn=total(m=>m.transferIn);
    const note=transferOut>0||transferIn>0?`Transfers excluded: ${money(transferOut)} out / ${money(transferIn)} in. `:"";
    cashGroups.set(p.currency,{country:"US",currency:p.currency,rows,note:`${months.length} observed ${months.length===1?"month":"months"} · Excluding transfers. ${note}Inflows are not necessarily income; net cash flow is not disposable income.`.trim()});
  }
  const index=risk?.riskIndex;
  const hasIndex=risk?.status==="CALCULATED"&&finiteProfile(index)&&index>=0&&index<=100;
  const renderRows=(code:string,rows:ProfileRow[])=> <ul className="bp-summary-list">{rows.map(r=><li key={r.key}><button type="button" className="bp-summary-row" onClick={()=>onRecords(code,r.category)}><span className="bp-summary-copy"><b>{r.label}</b><strong>{r.value}</strong>{r.note&&<small>{r.note}</small>}</span><span aria-hidden="true">›</span></button></li>)}</ul>;
  return <section className="bp-consumer" aria-label="Financial profile insights">
    <h2>Your Profile Insights</h2>
    {hasIndex&&<div className="bp-summary-card bp-summary-index"><ProfileRing value={index}/><div><b>Financial Profile Index</b><p>GCP assessment of available records, separate from bureau credit scores.</p></div></div>}
    {[...creditGroups].map(([code,rows])=><section className="bp-summary-card" key={`credit-${code}`}><h3>Credit Profile · {countryFlag(code)} {countryLabel(code)}</h3><p className="bp-summary-note">Selected report observations · {Array.from(new Set(rows.map(r=>r.source).filter(Boolean))).join(", ") || "Published assessment"}</p>{renderRows(code,rows)}</section>)}
    {creditGroups.size>0&&Object.values(doc.creditReconciliation?.summaryRanges||{}).some(r=>r.disagreement)&&<p className="bp-summary-note">Some credit reports show different figures. Select a credit item to review the underlying records.</p>}
    {[...cashGroups.values()].map(g=><section className="bp-summary-card" key={`cash-${g.currency}`}><h3>Cash Flow Profile · {countryFlag(g.country)} {countryLabel(g.country)} ({g.currency})</h3>{renderRows(g.country,g.rows)}<p className="bp-summary-note">{g.note}</p></section>)}
    {!hasIndex&&!creditGroups.size&&!cashGroups.size&&<p>View your financial records as they become available.</p>}
    <p className="bp-summary-note">Based on your available financial information. Final approval is subject to lender review.</p>
  </section>;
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
  const activeShares = shares.filter(share => share.status === "ACTIVE");
  const actions = dashboardActions(shares, homeDocuments);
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

  function open(source: PassportView, mode: "view" | "edit", startStep = stepForSection(source.currentSection), openUpdateChooser = false) {
    localStorage.setItem(PASSPORT_LS_KEY, JSON.stringify({
      status: "in_progress", mode, origin: source.originCountry, destination: source.destCountry,
      fullName: source.fullName || "", dob: source.dob || "", purpose: source.purpose, residenceCountry: source.residenceCountry,
      passportId: source.passportId, supersedesPassportId: source.supersedesPassportId,
      identityStatus: source.identityStatus, identityCompletedAt: source.identityCompletedAt,
      startStep, showUpdateChooser: mode === "view" && startStep === 4 && openUpdateChooser, sources: { creditBureau: source.creditReportConnected, bank: source.plaidConnected },
      updatedAt: new Date().toISOString(),
    }));
    localStorage.setItem("gcp.purpose", source.purpose.toLowerCase());
    nav("/passport-init");
  }

  const viewHeading = {
    overview: { eyebrow: "HOME", title: "Your overview", description: "" },
    financial: { eyebrow: "RECORDS", title: "Financial records", description: "Credit and banking history by country." },
    score: { eyebrow: "FINANCIAL PROFILE", title: "Financial profile", description: "Understand what your financial records show." },
    sharing: { eyebrow: "SHARING & HISTORY", title: "Lender access", description: "Share your profile, complete lender requests and review previous access." },
  }[dashboardView];

  const declaredCountries = (output?.document.countryHistory || []).map(e => e.countryCode);
  const recordCountries = countryRecords(active?.originCountry || "", active?.destCountry || "", countryCredit, output?.document.financialEvidenceSummary || [], declaredCountries);
  const selectedCountry = recordCountries.find(c => c.code === recordCountry)?.code || recordCountries[0]?.code || "";
  const evidenceEnvironment = output?.document.evidenceEnvironment;
  const testEvidence = (output?.document.financialEvidenceSummary || []).some(r => r.evidenceEnvironment === "SANDBOX" || r.evidenceEnvironment === "SYNTHETIC") || (evidenceEnvironment
    ? evidenceEnvironment.creditSimulated || Boolean(evidenceEnvironment.creditProviderTest) || Boolean(evidenceEnvironment.usCreditProviderTest) || evidenceEnvironment.openBankingSandbox || evidenceEnvironment.identitySandbox
    : Boolean(output?.document.coverage.creditBureauSimulated || output?.document.identityVerification.sandboxSimulation));


  // Setup progress measures the existing pilot workflow, not evidence quality.
  const setup = draft || active;
  const localIdentity = (import.meta.env.VITE_AUTH_MODE || "cognito") === "local";
  const identityDone = setup?.identityStatus === "ENTRUST_APPROVED" || setup?.identityStatus === "PILOT_COMPLETED" || (localIdentity && setup?.identityStatus === "ENTRUST_DECLINED");
  const setupSteps = setup ? [
    {label:"Purpose & countries", done: Boolean(setup.purpose && setup.originCountry && setup.destCountry)},
    {label:"Personal information", done: Boolean(setup.fullName?.trim() && setup.dob && setup.residenceCountry)},
    {label:"Identity verification", done: identityDone},
    {label:"Financial consent", done: false},
  ] : [];
  const completedSteps = setupSteps.filter(item => item.done).length;
  const consentStatusUnknown = Boolean(setup);
  const knownSteps = setupSteps.filter(item => item.label !== "Financial consent");
  const knownStepsComplete = knownSteps.length > 0 && knownSteps.every(item => item.done);
  const setupComplete = knownStepsComplete && !consentStatusUnknown;
  const updatePrimary = Boolean(draft || !output || !knownStepsComplete);
  const formatDate = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"}) : "Date not available";
  const accessLabel = (value?: string, present = false) => ({PROVIDER_TEST_ONLY:"Provider test records",SYNTHETIC_ONLY:"Sample records",SANDBOX_ONLY:"Test records",INTEGRATION_PENDING:"Connection not yet supported",NOT_INTEGRATED:"Connection not supported"} as Record<string,string>)[value || ""] || (present ? "Records available" : "Not available");
  const trace = output?.document.riskAssessment?.calculationTrace?.evidence || [];
  const latestDate = (values: (string | null | undefined)[]) => values.filter((v): v is string => Boolean(v && Number.isFinite(Date.parse(v)))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0];
  const pendingActions = actions.filter(a => a.needsAction);
  const unknownActions = actions.some(a => a.unknown);

  return <div className="page-bg workspace-bg"><main className="simple-dashboard gcp-compact">
    <header className="simple-topbar"><div><span className="brand-mark">GCP</span><b>Global Credit Passport</b></div><button className="text-button" onClick={() => logout()}>Sign out</button></header>
    {output && <p className="bh-muted" role="note">{testEvidence ? "Test environment — not for lending" : "Pilot — production assurance not established"}</p>}
    {loading && <section className="simple-card empty-state">Loading your passport…</section>}
    {error && <div className="alert-error">{error}</div>}
    {!loading && !latest && <section className="simple-card welcome-card"><span className="eyebrow">GET STARTED</span><h1>Build your credit passport</h1><p>Verify who you are and bring your financial information together in one place.</p><button className="btn primary-action" onClick={() => nav("/purpose")}>Get started</button><small>Usually takes about 5–10 minutes</small></section>}
    {active && <>
      <section className="simple-card bh-passport bh-digital-passport">
        <div className="bh-credential-label"><span>GLOBAL CREDIT PASSPORT™</span><FinanceIcon name="overview"/></div><div className="bh-passport-top"><div><h1>{active.fullName ? `${active.fullName.split(" ")[0]}’s financial passport` : "Your financial passport"}</h1></div><span className="status-pill light">{output && active.status === "ACTIVE" ? "Published" : "In progress"}</span></div>
        <div className="bh-route"><span>{countryFlag(countryCode(active.originCountry))} {countryLabel(active.originCountry)} <small>Financial history</small></span><span aria-hidden="true">→</span><span>{countryFlag(countryCode(active.destCountry))} {countryLabel(active.destCountry)} <small>{applicationPurpose} application</small></span></div>
        {output && <small>Published on {formatDate(output.createdAt)}</small>}
        {draft && output && <p className="bh-muted">An update is in progress. Your published passport remains unchanged.</p>}
        <div className="bh-header-actions">
          {output && <button className={`bh-credential-button ${updatePrimary ? "bh-outline-action" : "bh-main-action"}`} type="button" onClick={() => open(active,"view",4)}><span aria-hidden="true">▤</span> View Passport</button>}
          <button className={`bh-credential-button ${updatePrimary ? "bh-main-action" : "bh-outline-action"}`} type="button" onClick={() => draft ? open(draft,"edit") : output ? open(active,"view",4,true) : open(active,"edit")}><span aria-hidden="true">↻</span> {draft ? (output ? "Continue Update" : "Continue Passport") : output ? "Update Passport" : "Continue Passport"}</button>
        </div>
      </section>
      {output && <nav className="passport-navigation" aria-label="Passport sections">
        {[
          ["overview", "Home"],
          ["financial", "Records"],
          ["score", "Financial Profile"],
          ["sharing", "Applications"],
        ].map(([key, label]) => <button key={key} type="button" className={dashboardView === key ? "active" : ""} aria-current={dashboardView === key ? "page" : undefined} onClick={() => setDashboardView(key as typeof dashboardView)}><FinanceIcon name={key}/>{label}</button>)}
      </nav>}
      {output && <section className="simple-card passport-summary-card">
        {dashboardView !== "overview" && dashboardView !== "score" && <div className="summary-heading tab-heading"><div><span className="eyebrow">{viewHeading.eyebrow}</span><h2>{viewHeading.title}</h2>{viewHeading.description && <p>{viewHeading.description}</p>}</div></div>}

        {dashboardView === "overview" && <div className="bh-home">
          <section className="bh-section bh-setup bh-readiness" aria-label="Passport readiness">
            <h3>Passport Readiness</h3>
            <div className="bh-readiness-body">
              <div className={`bh-readiness-symbol ${setupComplete ? "is-complete" : ""}`} aria-hidden="true">{setupComplete ? "✓" : `${completedSteps}/${setupSteps.length}`}</div>
              <div><b>{setupComplete ? "Information confirmed" : `${completedSteps} of ${setupSteps.length} information items confirmed`}</b><p className="bh-muted">{knownStepsComplete ? "Keep your passport information up to date." : "Review your remaining information."}</p></div>
            </div>
            {!setupComplete && !consentStatusUnknown && <progress max={setupSteps.length || 1} value={completedSteps} aria-label="Passport readiness progress"/>}
            <details className="bh-completion-details"><summary className="bh-step-toggle">View information steps</summary><ul className="bh-completion-list">{setupSteps.map(item=><li key={item.label}><span>{item.label}</span><span className={item.done ? "bh-step-done" : "bh-step-pending"} aria-label={item.label === "Financial consent" ? "Consent not confirmed" : item.done ? "Step recorded" : "Pending"}>{item.label === "Financial consent" ? "Not confirmed" : item.done ? "✓" : "Pending"}</span></li>)}</ul></details>
            <small className="bh-muted">Financial consent has not been confirmed by GCP.</small>{!knownStepsComplete && <button type="button" className="btn primary-action" onClick={()=>draft ? open(draft,"edit") : output ? open(active,"view",4,true) : open(active,"edit")}>Complete Passport</button>}
          </section>
          {pendingActions.length > 0 && <section className="bh-section" aria-label="Action centre">
            <h3>Action centre</h3>
            {pendingActions.map(a => <div className="bh-app-row bh-action" key={a.shareId}><div><b>{activeShares.find(s => s.shareId === a.shareId)?.recipientName}</b><small>{a.label}</small></div><button type="button" className="bh-task-button" onClick={() => setDashboardView("sharing")}>Review request</button></div>)}
          </section>}
          {(sharesState !== "ready" || unknownActions) && <p className="bh-muted" role="status">{sharesState === "loading" ? "Checking lender activity…" : "Some lender activity could not be confirmed."} <button className="bh-task-button" onClick={()=>setDashboardView("sharing")}>View applications</button></p>}
          {output.document.riskAssessment && (() => {
            const risk = output.document.riskAssessment;
            const assessed = risk.dimensions.filter(d => borrowerFactorGroup(d) !== "missing");
            const hasIndex = risk.status === "CALCULATED" && typeof risk.riskIndex === "number" && Number.isFinite(risk.riskIndex) && risk.riskIndex >= 0 && risk.riskIndex <= 100;
            if (!hasIndex && !assessed.length) return null;
            return <button type="button" className="bh-home-index" onClick={()=>setDashboardView("score")}>
              <span><b>{hasIndex ? "Financial Profile Index" : "Your Financial Profile"}</b><small>{hasIndex ? "View your profile insights" : "Partial assessment · View your profile insights"}</small></span>
              <strong>{hasIndex ? `${risk.riskIndex}/100` : `${assessed.length} of ${risk.dimensions.length} assessed`} <span aria-hidden="true">›</span></strong>
            </button>;
          })()}
          <section className="bh-section bh-sharing-card">
            <div className="bh-section-head"><h3>Share your passport</h3><FinanceIcon name="sharing"/></div>
            <p className="bh-muted">Manage who can access your financial information.</p>
            {sharesState === "ready" && <p>{activeShares.length} active lender access {activeShares.length === 1 ? "link" : "links"}</p>}
            <button type="button" className="bh-main-action bh-credential-button" onClick={() => setDashboardView("sharing")}>Share or Manage Access <span aria-hidden="true">›</span></button>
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

          <details className="bh-source-status"><summary className="bh-step-toggle">Source information and retrieval dates</summary>
            <div className="bh-countries bh-country-status">
            {recordCountries.filter(c => c.code === selectedCountry).map(c => {
              const trust = output.document.financialTrust?.countries?.find(row => countryCode(row.countryCode) === c.code);
              const creditPresent = countryCredit.some(row => countryCode(row.countryCode) === c.code);
              const bankRows = (output.document.financialEvidenceSummary || []).filter(row => countryCode(row.countryCode) === c.code);
              const creditDate = latestDate(trace.filter(row => countryCode(row.countryCode) === c.code && row.domain === "CREDIT").map(row=>row.retrievedAt));
              const bankDate = c.code === countryCode(financialEvidence?.destination || "") ? output.document.verifiedSources.openBanking?.capturedAt : undefined;
              return <article className="bh-country" key={c.code}>
                <b>{countryFlag(c.code)} {countryLabel(c.code)}</b>
                <div><small>Credit information</small><span>{accessLabel(trust?.creditAccess,creditPresent)}</span>{creditPresent && <small>Assessment source retrieved: {formatDate(creditDate)}</small>}</div>
                <div><small>Banking information</small><span>{accessLabel(trust?.bankingAccess,bankRows.length > 0)}</span>{bankRows.length > 0 && <small>Snapshot captured: {formatDate(bankDate)}</small>}</div>
              </article>;
            })}
            </div>
            <p className="bh-muted">Dates refer to the published snapshot. Refresh requirements have not yet been established. Missing records do not establish absence of debt.</p>
          </details>
          <p className="records-footnote">Lending decisions remain with the lender.</p>
          <div className="tab-next-action"><button type="button" onClick={() => setDashboardView("score")}>Continue to financial profile</button></div>
        </div>}
        {dashboardView === "score" && <BorrowerProfileInsights doc={output.document} destination={active.destCountry} onRecords={(code,category)=>{setRecordCountry(code);setRecordCategory(category);setDashboardView("financial");}}/>}
      </section>}
      {output && dashboardView === "sharing" && <PassportSharing passportId={output.passportId}/>}
      {dashboardView === "sharing" && <details className="history-disclosure"><summary>Passport version history</summary><div className="version-list">{history.filter((item) => item.status !== "CANCELLED").map((item) => <button key={item.passportId} onClick={() => open(item, "view")}><span><b>{item.originCountry} → {item.destCountry}</b><small>{new Date(item.updatedAt).toLocaleString()}</small></span><em>{uiStatus(item.status)}</em></button>)}</div></details>}
    </>}
  </main></div>;
}
