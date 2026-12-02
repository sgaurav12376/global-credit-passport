import AssessmentAvailability from '../components/AssessmentAvailability';
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import CrossBorderFinancialProfile from "../components/CrossBorderFinancialProfile";
import FinancialIntelligencePanel from "../components/FinancialIntelligencePanel";
import FinancialTrustPanel from "../components/FinancialTrustPanel";
import UnderwritingReviewPanel from "../components/UnderwritingReviewPanel";
import AssurancePanel from "../components/AssurancePanel";
import ExecutiveReport from "../components/ExecutiveReport";
import {exportReport} from "../lib/reportExport";
import "../components/Assurance.css";
import AssessmentEvidenceNotice from "../components/AssessmentEvidenceNotice";
import { countryCode, countryRecords } from "../lib/countryRecords";
import { countryFlag } from "../lib/borrowerTerminology";
import { FinanceIcon, ProfileRing } from "../components/BorrowerVisuals";
import "../components/LenderWorkspace.css";

const lenderTabs = [
  {key:"overview", label:"Overview", icon:"overview"},
  {key:"records", label:"Country records", icon:"credit"},
  {key:"capacity", label:"Financial capacity", icon:"banking"},
  {key:"risk", label:"Risk intelligence", icon:"score"},
  {key:"audit", label:"Verification & audit", icon:"audit"},
  {key:"review", label:"Application review", icon:"sharing"},
] as const;
type LenderTab = typeof lenderTabs[number]["key"];
function lenderCountryName(code: string) {
  try { return new Intl.DisplayNames(["en"], {type:"region"}).of(code) || code; }
  catch { return code; }
}
import type { CountryCreditRecord } from "../lib/countryRecords";
import { createLenderDocumentRequest, getLenderDocumentRequests, getSharedPassport, getSharedPassportReview, lenderDocumentDownloadUrl, subscribeLenderReviewEvents, updateLenderDocumentStatus, updateSharedPassportReview } from "../api/passport";
import type { ReviewDocumentRequest, ReviewOutcome, ReviewStatus, SharedPassport } from "../api/passport";
import { friendlyBureauLabel, friendlyEvidenceSource, friendlyObservedValue } from "../lib/evidenceLabels";

function words(value: string) {
  return value.toLowerCase().replaceAll("_", " ");
}

function reviewStatusLabel(status: ReviewStatus) {
  if (status === "NOT_OPENED" || status === "VIEWED") return "Not started";
  if (status === "UNDER_REVIEW") return "In review";
  if (status === "INFORMATION_REQUESTED") return "Waiting for borrower";
  if (status === "COMPLETED") return "Review completed";
  return words(status);
}

export default function LenderPassport() {
  const { token } = useParams();
  const [tab,setTab] = useState<LenderTab>("overview");
  const [recordCountry,setRecordCountry] = useState("");
  const reportRef = useRef<HTMLElement>(null);
  useEffect(() => {
    let previous: Array<[HTMLDetailsElement,boolean]> = [];
    const before = () => {
      if (previous.length) return;
      previous = Array.from(reportRef.current?.querySelectorAll<HTMLDetailsElement>(".lw-panel:not(.lw-review) details, .lw-disclosure details") || []).map(d => [d,d.open]);
      previous.forEach(([d]) => {d.open=true;});
    };
    const after = () => {previous.forEach(([d,open]) => {d.open=open;}); previous=[];};
    window.addEventListener("beforeprint",before); window.addEventListener("afterprint",after);
    return () => {window.removeEventListener("beforeprint",before); window.removeEventListener("afterprint",after); after();};
  },[]);
  const [share, setShare] = useState<SharedPassport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>("NOT_OPENED");
  const [outcome, setOutcome] = useState<ReviewOutcome | "">("");
  const [borrowerMessage, setBorrowerMessage] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [savingReview, setSavingReview] = useState(false);
  const [documentRequests, setDocumentRequests] = useState<ReviewDocumentRequest[]>([]);
  const [documentType, setDocumentType] = useState("");
  const [documentDescription, setDocumentDescription] = useState("");
  const [documentDueDate, setDocumentDueDate] = useState("");
  const [documentRequired, setDocumentRequired] = useState(true);
  const requestedToken = useRef<string | null>(null);

  useEffect(() => {
    if (!token) return;
    if (requestedToken.current === token) return;
    requestedToken.current = token;
    Promise.all([getSharedPassport(token), getLenderDocumentRequests(token)]).then(([result, requests]) => {
      setShare(result);
      setDocumentRequests(requests);
      setReviewStatus(result.review.status);
      setOutcome(result.review.outcome || "");
      setBorrowerMessage(result.review.borrowerMessage || "");
      setInternalNote(result.review.internalNote || "");
    }).catch((caught) =>
      setError(caught instanceof Error ? caught.message : "This shared passport is unavailable."));
  }, [token]);

  useEffect(() => {
    if (!token) return;
    return subscribeLenderReviewEvents(token, (eventType) => {
      if (eventType === "SHARE_REVOKED") {
        setShare(null);
        setError("This passport share has been revoked by the borrower.");
        return;
      }
      void getSharedPassportReview(token).then((review) => {
        setShare((current) => current ? { ...current, review } : current);
        setReviewStatus(review.status);
        setOutcome(review.outcome || "");
        setBorrowerMessage(review.borrowerMessage || "");
        setInternalNote(review.internalNote || "");
        void getLenderDocumentRequests(token).then(setDocumentRequests);
      }).catch(() => setReviewError("Unable to load the latest review update."));
    });
  }, [token]);

  async function createDocumentRequest() {
    if (!token || !documentType.trim()) return;
    setSavingReview(true); setReviewError(null); setReviewMessage(null);
    try {
      await createLenderDocumentRequest(token, {
        documentType,
        description: documentDescription || null,
        required: documentRequired,
        dueDate: documentDueDate || null,
      });
      setDocumentRequests(await getLenderDocumentRequests(token));
      setDocumentType(""); setDocumentDescription(""); setDocumentDueDate("");
      setReviewMessage("Document request sent to the borrower.");
    } catch (caught) {
      setReviewError(caught instanceof Error ? caught.message : "Unable to request the document.");
    } finally { setSavingReview(false); }
  }

  async function updateDocument(requestId: string, status: "ACCEPTED" | "REPLACEMENT_REQUESTED") {
    if (!token) return;
    setSavingReview(true); setReviewError(null);
    try {
      await updateLenderDocumentStatus(token, requestId, status);
      setDocumentRequests(await getLenderDocumentRequests(token));
    } catch (caught) {
      setReviewError(caught instanceof Error ? caught.message : "Unable to update the document.");
    } finally { setSavingReview(false); }
  }

  async function updateReview(status: "UNDER_REVIEW" | "INFORMATION_REQUESTED" | "COMPLETED") {
    if (!token) return;
    setSavingReview(true);
    setReviewError(null);
    setReviewMessage(null);
    try {
      const result = await updateSharedPassportReview(token, {
        status,
        outcome: status === "COMPLETED" ? outcome || null : null,
        borrowerMessage: borrowerMessage || null,
        internalNote: internalNote || null,
      });
      setReviewStatus(result.status);
      setOutcome(result.outcome || "");
      setReviewMessage(status === "INFORMATION_REQUESTED"
        ? "The information request is now visible to the borrower."
        : status === "COMPLETED"
          ? "Review completed and the shared outcome is visible to the borrower."
          : "Review status updated.");
    } catch (caught) {
      setReviewError(caught instanceof Error ? caught.message : "Unable to update the review.");
    } finally {
      setSavingReview(false);
    }
  }

  if (!token || error) return <div className="page-bg workspace-bg"><main className="lender-report"><section className="simple-card empty-state"><span className="eyebrow">SHARED PASSPORT</span><h1>This report is no longer available</h1><p>{error || "This secure link is invalid."}</p><small>Please ask the borrower to provide new authorization.</small></section></main></div>;
  if (!share) return <div className="page-bg workspace-bg"><main className="lender-report"><section className="simple-card empty-state">Opening secure passport…</section></main></div>;

  const report = share.report;
  const risk = report.riskAssessment;
  const countryCredit: CountryCreditRecord[] = (report.creditEvidenceSummary || []).map(row => ({countryCode: row.countryCode, provider: row.provider, bureau: row.sourceSystem, value: row.nativeValue, minimum: row.nativeMinimum, maximum: row.nativeMaximum, completeness: row.completenessPercent}));
  // Legacy authorized reports may contain native references without credit summaries.
  const summarizedCountries = new Set(countryCredit.map(row => countryCode(row.countryCode)));
  for (const row of risk.nativeScoreReferences || []) if (!summarizedCountries.has(countryCode(row.countryCode))) countryCredit.push({countryCode: row.countryCode, provider: row.provider, bureau: row.bureau, value: row.nativeValue, minimum: row.nativeMinimum, maximum: row.nativeMaximum});

  const trace = risk.calculationTrace;
  const destinationCredit = (report.creditEvidenceSummary || []).filter((item) =>
    item.countryCode.toUpperCase() === report.corridor.destinationCountry.toUpperCase()
  );
  const simulatedCredit = trace?.evidence.some((item) =>
    item.provider === "GCP_SIMULATOR" || item.sourceSystem === "CIBIL_SIMULATED");
  const evidenceEnvironment = report.evidenceEnvironment;
  const testEvidence = (report.financialEvidenceSummary || []).some(r => r.evidenceEnvironment === "SANDBOX" || r.evidenceEnvironment === "SYNTHETIC") || (evidenceEnvironment
    ? evidenceEnvironment.creditSimulated || Boolean(evidenceEnvironment.creditProviderTest) || Boolean(evidenceEnvironment.usCreditProviderTest) || evidenceEnvironment.openBankingSandbox || evidenceEnvironment.identitySandbox
    : Boolean(simulatedCredit || report.identityVerification.sandboxSimulation));
  const testEvidenceDescriptions = [
    (evidenceEnvironment?.creditSimulated ?? simulatedCredit) ? `${report.corridor.originCountry} credit history is simulated` : null,
    evidenceEnvironment?.creditProviderTest ? `${report.corridor.originCountry} credit history uses provider test data` : null,
    evidenceEnvironment?.usCreditProviderTest ? `${report.corridor.destinationCountry} credit history uses synthetic bureau test data` : null,
    evidenceEnvironment?.openBankingSandbox ? `${report.corridor.destinationCountry} open-banking information uses sandbox data` : null,
    (evidenceEnvironment?.identitySandbox ?? report.identityVerification.sandboxSimulation) ? "Identity verification uses a sandbox result" : null,
  ].filter(Boolean);
  if (testEvidence && !testEvidenceDescriptions.length) testEvidenceDescriptions.push("Published evidence includes test information");
  const availableDimensions = risk.dimensions.filter((item) => item.available && item.score != null);
  const reviewDimensions = availableDimensions.filter((item) => (item.score ?? 0) < 70);
  const supportingDimensions = availableDimensions.filter((item) => (item.score ?? 0) >= 70);
  const observedResult = (dimensionKey: string) => {
    const explanation = risk.dimensionExplanations?.find((item) => item.dimensionKey === dimensionKey);
    return explanation
      ? friendlyObservedValue(explanation.standardizedMetric, explanation.observedValue, explanation.unit)
      : words(risk.dimensions.find((item) => item.key === dimensionKey)?.reasonCodes[0] || "insufficient data");
  };
  const profileLabel = risk.riskIndex == null
    ? "Not calculated"
    : risk.riskIndex >= 85 ? "Strong observed profile" : risk.riskIndex >= 70 ? "Mixed observed profile" : "Review indicated";
  const consistencyNeedsReview = risk.confidence.consistencyComponent < 70;
  const assessmentCategory = (score: number | null) => score == null ? "Not scored" : score < 70 ? "Needs review" : "Supporting indicator";
  const countries = countryRecords(report.corridor.originCountry,report.corridor.destinationCountry,countryCredit,report.financialEvidenceSummary || []);
  const selectedCountry = countries.some(c=>c.code===recordCountry) ? recordCountry : "";
  return <div className="page-bg workspace-bg"><main ref={reportRef} className="lender-report gcp-compact lender-workspace">
    <header className="lender-report-header"><div><span className="brand-mark">GCP</span><b>Global Credit Passport</b></div><div className="lender-report-tools"><button className="text-button print-report-button" type="button" onClick={() => exportReport(reportRef.current,true)}>Executive PDF</button><button className="text-button print-report-button" type="button" onClick={() => exportReport(reportRef.current,false)}>Technical report</button><span className="status-pill light">Authorized access</span></div></header>
    <ExecutiveReport share={share}/>
    <section className="simple-card lw-subject">
      <span className="eyebrow">AUTHORIZED LENDER REPORT</span>
      <div className="lender-subject"><div><h1>{report.subject.fullName}</h1><p>{countryFlag(countryCode(report.corridor.originCountry))} {lenderCountryName(countryCode(report.corridor.originCountry))} → {countryFlag(countryCode(report.corridor.destinationCountry))} {lenderCountryName(countryCode(report.corridor.destinationCountry))} · {words(report.corridor.purpose)}</p></div><div><small>Shared with</small><b>{share.recipientName}</b><small>Expires {new Date(share.expiresAt).toLocaleString()}</small></div></div>
      <p className="lender-consent-note">Shared by the borrower for {share.purpose}. Published {new Date(share.publishedAt).toLocaleString()}.</p>
    </section>
    <div className="simulation-warning gcp-mode lw-disclosure"><b>{testEvidence ? "Test report — not for lending" : "Pilot assessment — not a lending decision"}</b><details><summary>Evidence status</summary><p>{testEvidence ? testEvidenceDescriptions.join(". ") : "Production assurance has not been established by this pilot report."}</p></details><p className="gcp-print-evidence">{testEvidence ? testEvidenceDescriptions.join(". ") : "Production assurance not established."}</p></div>
    <p className="lw-print-guidance">PDF export: disable browser Headers and footers to protect the access URL.</p>
    <nav className="lw-nav" aria-label="Lender workspace sections">{lenderTabs.map(item=><button type="button" key={item.key} aria-current={tab===item.key?"page":undefined} onClick={()=>setTab(item.key)}><FinanceIcon name={item.icon}/><span>{item.label}</span></button>)}</nav>
    <div className="lw-panel" hidden={tab!=="overview"} aria-label="Executive overview">
    <section className="simple-card lender-decision-summary">
      <div className="lender-summary-heading"><div><span className="eyebrow">APPLICATION SUMMARY</span><h2>Executive summary</h2></div><span className={`status-pill ${reviewStatus === "COMPLETED" ? "success" : "light"}`}>{reviewStatusLabel(reviewStatus)}</span></div>
      <div className="lender-summary-metrics">
        <div><small>Observed profile index</small><ProfileRing value={risk.riskIndex}/><span>{profileLabel}</span></div>
        <div><small>Available-evidence readiness</small><b>{risk.confidence.score}<em>%</em></b><span>Available evidence only · not verification or complete coverage</span></div>
        <div className={consistencyNeedsReview ? "needs-review" : ""}><small>Bureau consistency</small><b>{risk.confidence.consistencyComponent}<em>%</em></b><span>{consistencyNeedsReview ? "Material differences require review" : "Records are consistent"}</span></div>
      </div>
      <div className="lender-indicator-grid">
        <section className="review-priorities"><span className="eyebrow">ITEMS TO REVIEW</span>{reviewDimensions.length ? reviewDimensions.map((dimension) => <div key={dimension.key}><span><b>{dimension.key === "DEBT_BURDEN" ? "Observed debt repayments" : dimension.label}</b><small>{observedResult(dimension.key)}</small></span><strong>{dimension.score}/100</strong></div>) : <p>No assessment factors are currently below the standard review range.</p>}</section>
        <section className="supporting-indicators"><span className="eyebrow">SUPPORTING INDICATORS</span>{supportingDimensions.map((dimension) => <div key={dimension.key}><span><b>{dimension.key === "DEBT_BURDEN" ? "Observed debt repayments" : dimension.label}</b><small>{observedResult(dimension.key)}</small></span><strong>{dimension.score}/100</strong></div>)}</section>
      </div>
      <p className="lender-decision-note">Profile index is not a credit score or approval recommendation.</p>
    </section>
    <UnderwritingReviewPanel value={report.underwritingReview} lender/>
    <details className="gcp-trust-detail"><summary>Detailed coverage and evidence policy</summary><FinancialTrustPanel value={report.financialTrust} lender/></details>
    <section className="simple-card lw-limitations"><h3>Key information gaps</h3><p>Affordability not established. Review contractual repayments, overseas obligations and possible account overlap.</p><button className="text-button" type="button" onClick={()=>setTab("capacity")}>Review financial capacity</button><button className="text-button" type="button" onClick={()=>setTab("review")}>Open application review ({documentRequests.length} document requests)</button></section>
    </div>
    <div className="lw-panel lw-records" hidden={tab!=="records"} aria-label="Country financial records">
    <h2>Country financial records</h2><p>Original bureau scores by country.</p>
    <div className="lw-countries" role="group" aria-label="Country filter"><button type="button" aria-pressed={!selectedCountry} onClick={()=>setRecordCountry("")}>All published records</button>{countries.map(c=><button type="button" key={c.code} aria-pressed={selectedCountry===c.code} onClick={()=>setRecordCountry(c.code)}>{countryFlag(c.code)} {lenderCountryName(c.code)}</button>)}</div>
    {countries.map(c=><div className="lw-country" key={c.code} hidden={Boolean(selectedCountry)&&selectedCountry!==c.code}><CrossBorderFinancialProfile category="credit" selectedCountry={c.code} evidence={report.financialEvidenceSummary} origin={report.corridor.originCountry} destination={report.corridor.destinationCountry} credit={countryCredit} details={code => <>
      {risk.assessmentEvidence && countryCode(risk.assessmentEvidence.countryCode) === code && <p className="gcp-primary-record">Primary assessment record: {friendlyBureauLabel(risk.assessmentEvidence.sourceSystem)} · {risk.assessmentEvidence.completenessPercent}% complete. Individual factors may use eligible fallback evidence.</p>}
      {code === countryCode(report.corridor.originCountry) && <p className="gcp-primary-record">Bureau consistency: {risk.confidence.consistencyComponent}%{consistencyNeedsReview ? " · Review needed" : ""}</p>}
    </>}/></div>)}
    </div>
    <div className="lw-panel lw-capacity" hidden={tab!=="capacity"} aria-label="Financial capacity">
      <h2>Financial capacity</h2>
      {countryCode(report.corridor.destinationCountry) === "US" && <FinancialIntelligencePanel value={report.financialIntelligence}/>}
      <AssurancePanel value={report.financialIntelligence} bridge={report.cashflowBridge}/>
      <details className="fi-legacy-details" open={!report.financialIntelligence}><summary>{report.financialIntelligence?.methodology === "GCP_FINANCIAL_INTELLIGENCE_V3" ? "Assessment-eligible metrics · country banking evidence" : "Legacy assessment metrics · country banking evidence"}</summary><CrossBorderFinancialProfile category="banking" evidence={report.financialEvidenceSummary} origin={report.corridor.originCountry} destination={report.corridor.destinationCountry} credit={countryCredit}/></details>
      <section className="simple-card lw-limitations"><h3>Outstanding financial information</h3><dl>{["Total outstanding debt","Required monthly repayments","Continuing overseas obligations","Overall affordability"].map(label=><div key={label}><dt>{label}</dt><dd>Not established</dd></div>)}</dl><p>Observed repayments ≠ contractual repayments.</p></section>
    </div>
    <div className="lw-panel lw-review" hidden={tab!=="review"} aria-label="Application review">
    <section className="simple-card lender-review-card">
      <span className="eyebrow">REVIEW ACTIONS</span>
      <div className="review-status-line"><div><h2>Review actions</h2><p>Request information or record a non-binding outcome.</p></div><span className={`status-pill ${reviewStatus === "COMPLETED" ? "success" : "light"}`}>{reviewStatusLabel(reviewStatus)}</span></div>
      {share.review.borrowerResponse && <div className="borrower-response-received"><b>Borrower response</b><p>{share.review.borrowerResponse}</p>{share.review.borrowerRespondedAt && <small>Received {new Date(share.review.borrowerRespondedAt).toLocaleString()}</small>}</div>}
      {reviewStatus === "COMPLETED" ? <div className="review-complete-summary"><b>{outcome ? words(outcome) : "Review completed"}</b>{borrowerMessage && <p>Shared with borrower: {borrowerMessage}</p>}<small>This is a lender-recorded pilot outcome, not a GCP lending decision.</small></div> : <div className="lender-review-workflow">
        {(reviewStatus === "VIEWED" || reviewStatus === "INFORMATION_REQUESTED") && <div className="lender-next-action"><span><b>{reviewStatus === "INFORMATION_REQUESTED" ? "Borrower information requested" : "Begin application review"}</b><small>{reviewStatus === "INFORMATION_REQUESTED" ? "Resume when you are ready to continue evaluating the profile." : "Mark this application as under review."}</small></span><button className="btn primary-action" disabled={savingReview} onClick={() => void updateReview("UNDER_REVIEW")}>{reviewStatus === "INFORMATION_REQUESTED" ? "Resume review" : "Start review"}</button></div>}
        <details className="lender-action-details compact-review-action">
          <summary><span><b>Request information from borrower</b><small>Send a borrower-visible message and optionally request a document below.</small></span><em>Open</em></summary>
          <div className="lender-action-details-content"><label className="review-field">Message to borrower<textarea value={borrowerMessage} onChange={(event) => setBorrowerMessage(event.target.value)} maxLength={2000} placeholder="Example: Please provide your two most recent payslips."/><small>This message becomes visible to the borrower.</small></label><button className="btn" disabled={savingReview || !borrowerMessage.trim()} onClick={() => void updateReview("INFORMATION_REQUESTED")}>Send information request</button></div>
        </details>
        <details className="lender-action-details compact-review-action">
          <summary><span><b>Record review outcome</b><small>Record a non-binding next step after completing your review.</small></span><em>Open</em></summary>
          <div className="lender-action-details-content"><label className="review-field">Message to borrower<textarea value={borrowerMessage} onChange={(event) => setBorrowerMessage(event.target.value)} maxLength={2000} placeholder="Optional borrower-visible context for this outcome."/></label><label className="review-field">Review outcome<select aria-label="Review outcome" value={outcome} onChange={(event) => setOutcome(event.target.value as ReviewOutcome | "")}><option value="">Select an outcome</option><option value="PROCEED">Proceed to underwriting</option><option value="FURTHER_REVIEW">Further review</option><option value="DECLINE">Decline</option></select></label><button className="btn primary-action" disabled={savingReview || !outcome} onClick={() => void updateReview("COMPLETED")}>Complete review</button><small>This is not a credit approval or commitment to lend.</small></div>
        </details>
        <details className="private-note-details"><summary>Private lender note</summary><label className="review-field"><textarea value={internalNote} onChange={(event) => setInternalNote(event.target.value)} maxLength={4000} placeholder="Visible only through this lender link."/></label></details>
      </div>}
      {reviewMessage && <div className="share-message">✓ {reviewMessage}</div>}
      {reviewError && <div className="alert-error">{reviewError}</div>}
      <details className="lender-action-details">
      <summary><span><b>Request supporting documents</b><small>{documentRequests.length ? `${documentRequests.length} existing ${documentRequests.length === 1 ? "request" : "requests"}` : "No document requests"}</small></span><em>Open</em></summary>
      <div className="lender-action-details-content">
      <p>Request only the information needed to complete review. Files remain private to this active secure link.</p>
      <div className="document-request-form">
        <label>Document type<input value={documentType} onChange={(event) => setDocumentType(event.target.value)} maxLength={100} placeholder="Example: Recent payslip"/></label>
        <label>Description<textarea value={documentDescription} onChange={(event) => setDocumentDescription(event.target.value)} maxLength={1000} placeholder="Explain what is required."/></label>
        <label>Due date<input type="date" value={documentDueDate} onChange={(event) => setDocumentDueDate(event.target.value)}/></label>
        <label className="document-required"><input type="checkbox" checked={documentRequired} onChange={(event) => setDocumentRequired(event.target.checked)}/> Required</label>
        <button className="btn" disabled={savingReview || !documentType.trim()} onClick={() => void createDocumentRequest()}>Request document</button>
      </div>
      <div className="document-request-list">{documentRequests.map((request) => <div className="document-request" key={request.requestId}>
        <span><b>{request.documentType}</b><small>{request.required ? "Required" : "Optional"}{request.dueDate ? ` · due ${new Date(`${request.dueDate}T00:00:00`).toLocaleDateString()}` : ""}</small>{request.description && <small>{request.description}</small>}{request.filename && <small>{request.filename} · {Math.ceil((request.sizeBytes || 0) / 1024)} KB</small>}</span>
        <em>{words(request.status)}</em>
        {request.dueDate && request.dueDate > new Date(share.expiresAt).toISOString().slice(0, 10) && <small className="document-expiry-warning">Due date exceeds this access period. Ask the borrower to renew access before the document is due.</small>}
        {request.filename && token && <a className="btn compact-action" href={lenderDocumentDownloadUrl(token, request.requestId)}>Download</a>}
        {request.status === "UPLOADED" && <span className="document-review-actions"><button className="btn compact-action" disabled={savingReview} onClick={() => void updateDocument(request.requestId, "ACCEPTED")}>Accept</button><button className="text-button" disabled={savingReview} onClick={() => void updateDocument(request.requestId, "REPLACEMENT_REQUESTED")}>Request replacement</button></span>}
      </div>)}</div>
      </div>
      </details>
    </section>
    </div>
    <div className="lw-panel lw-risk" hidden={tab!=="risk"} aria-label="Risk intelligence">
    <section className="simple-card lender-risk-card lender-collapsible-section">
      <details className="lender-section-details" open>
      <summary><span><b>Detailed analysis</b><small>Factors, bureau scores and methodology</small></span><em>View details</em></summary>
      <div className="lender-section-details-content">
      <div className="risk-head"><div><span className="eyebrow">ASSESSMENT FACTORS</span><h3>{risk.riskIndex ?? "—"}<small>/100 GCP profile index</small></h3><p>{profileLabel}</p></div><div className="confidence-score"><b>{risk.confidence.score}%</b><span>evidence readiness</span></div></div>
      {risk.assessmentEvidence && <div className="assessment-evidence-banner lender"><div><span className="eyebrow">PRIMARY CREDIT RECORD</span><b>{risk.assessmentEvidence.countryCode} · {friendlyBureauLabel(risk.assessmentEvidence.sourceSystem)} structured record</b><p>{risk.assessmentEvidence.countryCode.toUpperCase() === report.corridor.originCountry.toUpperCase() && destinationCredit.length > 0 && evidenceEnvironment?.usCreditProviderTest ? `${report.corridor.originCountry} · ${friendlyBureauLabel(risk.assessmentEvidence.sourceSystem)} was selected because provider-supplied evidence ranks above synthetic records. The available ${report.corridor.destinationCountry} bureau records contain synthetic test data and remain supporting evidence.` : "This is the primary eligible record. Individual factors may use the explicitly identified fallback source when a required metric is unavailable. Native scores are not averaged."}</p></div><small>{risk.assessmentEvidence.completenessPercent}% complete</small></div>}
      {destinationCredit.length > 0 && <div className="assessment-evidence-banner lender"><div><span className="eyebrow">DESTINATION CREDIT RECORDS</span><b>{destinationCredit.map((item) => `${item.countryCode} · ${friendlyBureauLabel(item.sourceSystem)} ${item.nativeValue ?? "—"}`).join(" · ")}</b><p>These destination-country credit records retain their original scores. The factor table identifies the actual evidence source used for each factor.</p></div><small>{Math.max(...destinationCredit.map((item) => item.completenessPercent))}% complete</small></div>}
      <div className="risk-factor-table"><div className="risk-factor-header"><span>Assessment factor</span><span>Observed result</span><span>Score</span><span>Evidence source</span></div>{risk.dimensions.map((dimension) => { const explanation = risk.dimensionExplanations?.find((item) => item.dimensionKey === dimension.key); return <div key={dimension.key}><span><b>{dimension.key === "DEBT_BURDEN" ? "Observed debt repayments" : dimension.label}</b><small>{dimension.available ? `${assessmentCategory(dimension.score)} · ${dimension.configuredWeight}% weight` : "Not scored"}</small></span><span>{explanation ? friendlyObservedValue(explanation.standardizedMetric, explanation.observedValue, explanation.unit) : words(dimension.reasonCodes[0] || "insufficient data")}</span><strong>{dimension.score == null ? "—" : `${dimension.score}/100`}{typeof dimension.score === "number" && Number.isFinite(dimension.score) && dimension.score>=0 && dimension.score<=100 && <span className="lw-factor-track" aria-hidden="true"><span className={dimension.score<70?"lw-factor-fill attention":"lw-factor-fill"} style={{width:`${dimension.score}%`}}/></span>}</strong><span>{friendlyEvidenceSource(explanation?.sourceProvider, explanation?.sourceCountry, explanation?.evidenceStatus === "SYNTHETIC")}{explanation?.sourceSystem && explanation.sourceDomain === "CREDIT" ? ` · ${words(explanation.sourceSystem)}` : ""}</span></div>; })}</div>
      {risk.dimensionExplanations?.some((item) => ["DEBT_BURDEN", "CASHFLOW_CAPACITY", "INCOME_STABILITY"].includes(item.dimensionKey) && item.sourceCountry?.toUpperCase() === report.corridor.destinationCountry.toUpperCase()) && <div className="assessment-interpretation"><b>Affordability evidence scope</b><p>Debt burden and cash-flow factors currently reflect {report.corridor.destinationCountry} account activity. Continuing {report.corridor.originCountry} obligations are reviewed separately and are not combined across currencies without an auditable conversion.</p></div>}
      {Boolean(risk.dimensionExplanations?.length) && <details className="standardization-trace"><summary>View calculation methodology</summary><div className="standardization-list">{risk.dimensionExplanations?.map((item) => <article key={item.dimensionKey}><header><b>{words(item.dimensionKey)}</b><em>{item.score == null ? "Excluded" : `${item.score}/100`}</em></header><dl><div><dt>Observed result</dt><dd>{friendlyObservedValue(item.standardizedMetric, item.observedValue, item.unit)}</dd></div><div><dt>Evidence source</dt><dd>{friendlyEvidenceSource(item.sourceProvider, item.sourceCountry, item.evidenceStatus === "SYNTHETIC")}</dd></div><div><dt>Scoring rule</dt><dd>{item.scoringRule}</dd></div><div><dt>Weighted contribution</dt><dd>{item.weightedContribution == null ? "Excluded" : `${item.weightedContribution} points before available-weight normalization`}</dd></div></dl></article>)}</div></details>}
      {risk.crossBorderContext && <section className="cross-border-context"><span className="eyebrow">CROSS-BORDER INTERPRETATION</span><p><b>Evidence countries:</b> {risk.crossBorderContext.evidenceCountries.join(", ") || "Not recorded"}</p><p>{risk.crossBorderContext.currencyTreatment}</p><p>{risk.crossBorderContext.destinationPolicyTreatment}</p><ul>{risk.crossBorderContext.comparabilityNotes.map((note) => <li key={note}>{note}</li>)}</ul></section>}
      {trace && (trace.availableConfiguredWeight > 0 && risk.riskIndex != null ? <div className="formula-box"><code>({risk.dimensions.filter((item) => item.available).map((item) => `${item.score} × ${item.configuredWeight}`).join(" + ")}) ÷ {trace.availableConfiguredWeight} = {risk.riskIndex}</code><small>{trace.availableConfiguredWeight} of {trace.totalConfiguredWeight} configured weight was available. Missing dimensions were excluded, not treated as zero.</small></div> : <AssessmentAvailability risk={risk}/>)}
      <p className="risk-disclosure">Supporting-information readiness measures completeness and usability of the evidence. It does not increase or decrease the profile index.</p>
      </div>
      </details>
    </section>
    </div>
    <div className="lw-panel lw-audit" hidden={tab!=="audit"} aria-label="Verification and audit">
    <AssessmentEvidenceNotice evidence={report.financialEvidenceSummary} publishedAt={share.publishedAt} testEvidence={testEvidence}/>
    <section className="simple-card lender-audit-card lender-collapsible-section">
      <details className="lender-section-details" open>
      <summary><span><b>Evidence and audit record</b><small>Source records, retrieval times, rules version and calculation fingerprint.</small></span><em>View audit</em></summary>
      <div className="lender-section-details-content">
      {trace && <div className="evidence-audit-list">{trace.evidence.map((item) => <div key={`${item.domain}-${item.evidenceId}`}><b>{item.domain === "CREDIT" && item.sourceSystem ? `${item.countryCode} · ${friendlyBureauLabel(item.sourceSystem)} credit record` : friendlyEvidenceSource(item.provider, item.countryCode, item.provider === "GCP_SIMULATOR" || item.sourceSystem === "CIBIL_SIMULATED")}</b><span>{words(item.domain)}</span><small>{item.completenessPercent}% complete</small><small>Retrieved {new Date(item.retrievedAt).toLocaleString()}</small></div>)}</div>}
      <details className="technical-methodology"><summary>Technical provenance</summary><div className="audit-metadata"><div><span>Assessment schema</span><b>{risk.schemaVersion}</b></div><div><span>Rules version</span><b>{risk.modelVersion}</b></div><div><span>Calculated</span><b>{new Date(risk.calculatedAt).toLocaleString()}</b></div>{trace?.evidence.map((item) => <div key={`technical-${item.domain}-${item.evidenceId}`}><span>{words(item.domain)} processing version</span><b>{item.adapterVersion}</b></div>)}{trace && <div className="fingerprint"><span>Input fingerprint</span><code>{trace.inputFingerprintSha256}</code></div>}</div></details>
      <p className="risk-disclosure">This report provides pilot risk intelligence and evidence provenance. It is not a lender approval decision. The secure link is time limited and can be revoked by the borrower.</p>
      </div>
      </details>
    </section>
    </div>
  </main></div>;
}
