import { accountCategory, borrowerAccountName } from "../lib/borrowerTerminology";
import type { RecordCategory } from "../lib/borrowerTerminology";
import { useEffect, useMemo, useState } from "react";
import { getPlaidConnections, getPlaidFinancialSummary } from "../api/plaid";
import type { PlaidConnectionResult, PlaidFinancialSummary } from "../api/plaid";

function money(value: number | null | undefined, currency?: string | null) {
  if (typeof value !== "number" || !Number.isFinite(value) || !currency) return "Unavailable";
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(value); }
  catch { return "Unavailable"; }
}

function shortDate(value?: string | null) {
  if (!value) return "Unavailable";
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString();
}

function institutionName(connection: PlaidConnectionResult) {
  return connection.identityAndAccounts?.item?.institution_name || "Financial institution";
}

function accountName(name?: string) {
  return name || "Financial account";
}

function accountType(type?: string, subtype?: string) {
  const labels: Record<string, string> = {
    depository: "Deposit account",
    credit: "Credit account",
    loan: "Loan account",
    investment: "Investment account",
  };
  return [labels[type || ""] || "Financial account", subtype?.replaceAll("_", " ")]
    .filter(Boolean).join(" · ");
}

export default function OpenBankingEvidence({ passportId, defaultOpen = false, borrower = false, category }: { passportId: string; defaultOpen?: boolean; borrower?: boolean; category?: RecordCategory }) {
  const direct = borrower && Boolean(category);
  const [connections, setConnections] = useState<PlaidConnectionResult[]>([]);
  const [summary, setSummary] = useState<PlaidFinancialSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accounts = useMemo(() => connections.flatMap((connection) =>
    (connection.identityAndAccounts?.accounts || []).map((account) => ({
      ...account,
      institution: institutionName(connection),
      connectedAt: connection.createdAt,
    }))
  ), [connections]);
  const institutions = useMemo(() => connections.map((connection) => ({
    name: institutionName(connection),
    accounts: (connection.identityAndAccounts?.accounts || []).map((account) => ({
      ...account,
      connectedAt: connection.createdAt,
    })),
  })), [connections]);

  async function load() {
    if (loaded || loading) return;
    setLoading(true);
    setError(null);
    try {
      const [connectionResults, financialSummary] = await Promise.all([
        getPlaidConnections(passportId),
        direct && category !== "banking" ? Promise.resolve(null) : getPlaidFinancialSummary(passportId),
      ]);
      setConnections(connectionResults);
      setSummary(financialSummary);
      setLoaded(true);
    } catch (caught) {
      setError(borrower ? "Unable to load financial accounts. Please try again." : caught instanceof Error ? caught.message : "Unable to load open-banking details.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { setLoaded(false); setConnections([]); setSummary(null); }, [passportId]);
  useEffect(() => { if (defaultOpen || direct) void load(); }, [defaultOpen, passportId, direct]);

  if (direct) {
    const selected = institutions.map(i => ({...i, accounts: i.accounts.filter(a => category === "banking" || accountCategory(a.type) === category)})).filter(i => i.accounts.length > 0);
    const count = selected.reduce((n,i) => n + i.accounts.length, 0);
    if (loaded && !error && count === 0 && category !== "banking") return <p className="bh-empty-accounts">No connected accounts reported in this category.</p>;
    return <section className="bh-direct-accounts" aria-label="Connected accounts">
      <h4>{category === "banking" ? "Connected banking information" : "Reported accounts"}</h4>
      <p className="bh-muted">Current account information may differ from the published passport.</p>
      {loading && <p>Loading connected accounts…</p>}
      {error && <div role="alert">{error} <button type="button" onClick={() => void load()}>Retry</button></div>}
      {loaded && <>
        <div className="bh-metric-cards"><div><small>{category === "banking" ? "Connected accounts" : "Reported accounts in this category"}</small><b>{count}</b></div><div><small>Financial institution connections</small><b>{selected.length}</b></div>{category === "banking" && summary && <><div><small>Transactions analyzed</small><b>{summary.analyzedTransactions}</b></div><div><small>Complete months analyzed</small><b>{summary.completeMonthsAnalyzed}</b></div></>}</div>
        {category === "banking" && summary && <p>Activity: {shortDate(summary.coverageStart)} – {shortDate(summary.coverageEnd)}. {summary.partialMonthsExcluded} incomplete months not included; {summary.depositoryAccounts} deposit accounts used for cash-flow analysis.</p>}
        {!count && <p>No connected accounts reported in this category.</p>}
        <div className="institution-list">{selected.map((institution,index) => <details key={`${institution.name}-${index}`}><summary><span><b>{institution.name}</b><small>{institution.accounts.length} reported accounts</small></span><em>View accounts</em></summary><div className="connected-account-list">{institution.accounts.map((account,i) => <article key={`${account.account_id}-${i}`}><div><b>{borrowerAccountName(account.name)}</b><small>{accountType(account.type,account.subtype)}</small></div><div><span>{account.mask ? `Account ending ${account.mask}` : "Masked account"}</span></div><div><span>{account.type === "loan" || account.type === "credit" ? "Reported amount owed" : "Reported balance"}</span><b>{money(account.balances?.current,account.balances?.iso_currency_code)}</b></div></article>)}</div></details>)}</div>
        <p className="borrower-audit-note">Reported accounts may overlap. Amounts require a confirmed currency. Raw transactions and full account numbers are not shared with lenders.</p>
      </>}
    </section>;
  }
  return <details className="open-banking-evidence" open={defaultOpen || undefined} onToggle={(event) => {
    if ((event.currentTarget as HTMLDetailsElement).open) void load();
  }}>
    <summary>{category && category !== "banking" ? "View connected accounts" : defaultOpen ? "Cash flow and connected accounts" : "View financial-account summary"}</summary>
    <div className="open-banking-content">
      {loading && <p className="audit-muted">Loading financial-account evidence…</p>}
      {error && <div className="alert-error">{error}</div>}
      {summary && (!category || category === "banking") && <>
        <div className="bank-metric-grid">
          <div><span>Complete months analyzed</span><b>{summary.completeMonthsAnalyzed}</b></div>
          <div><span>Average identified income</span><b>{money(summary.averageMonthlyDetectedIncome, summary.currencyCode)}/month</b></div>
          <div><span>Average monthly outflows</span><b>{money(summary.averageMonthlyOutflows, summary.currencyCode)}/month</b></div>
          <div><span>Average debt payments</span><b>{money(summary.averageMonthlyDebtPayments, summary.currencyCode)}/month</b></div>
          <div><span>Sustainable net cash flow</span><b>{money(summary.averageMonthlySustainableNetCashflow, summary.currencyCode)}/month</b></div>
          <div><span>Income stability</span><b>{summary.incomeStabilityPercent == null ? "Unavailable" : `${summary.incomeStabilityPercent}%`}</b></div>
        </div>
      </>}
      {loaded && summary && <details className="account-analysis-details"><summary>View account coverage and connected institutions</summary><div>
        <div className="bank-evidence-overview">
          <div><b>{summary.institutionConnections}</b><span>Institutions</span></div>
          <div><b>{accounts.length}</b><span>Connected accounts</span></div>
          <div><b>{summary.analyzedTransactions}</b><span>Transactions analyzed</span></div>
          <div><b>{summary.partialMonthsExcluded}</b><span>Partial months excluded</span></div>
        </div>
        <p className="evidence-period">Analysis period: {shortDate(summary.coverageStart)} – {shortDate(summary.coverageEnd)}</p>
        <p className="analysis-scope-note"><b>{summary.depositoryAccounts} deposit accounts</b> contained eligible transaction history for the cash-flow analysis. Other connected credit, loan and investment accounts are listed for context but are not treated as cash-flow accounts.</p>
        <section><h4>Connected financial institutions</h4>{category && category !== "banking" && !accounts.some(a => accountCategory(a.type) === category) && <p>No connected accounts reported in this category.</p>}
        <div className="institution-list">{institutions.map((institution) => ({...institution, accounts: institution.accounts.filter(a => !category || category === "banking" || accountCategory(a.type) === category)})).filter(i => i.accounts.length > 0).map((institution, index) => <details key={`${institution.name}-${index}`}>
          <summary><span><b>{institution.name}</b><small>{institution.accounts.length} connected accounts</small></span><em>View accounts</em></summary>
          <div className="connected-account-list">{institution.accounts.map((account) => {
            const currency = account.balances?.iso_currency_code;
            const liability = account.type === "loan" || account.type === "credit";
            return <article key={`${institution.name}-${account.account_id}`}>
              <div><b>{borrower ? borrowerAccountName(account.name) : accountName(account.name)}</b><small>{accountType(account.type, account.subtype)}</small></div>
              <div><span>{account.mask ? `Account ending ${account.mask}` : "Masked account"}</span></div>
              <div><span>{liability ? "Reported amount owed" : "Reported balance"}</span><b>{money(account.balances?.current, currency)}</b></div>
            </article>;
          })}</div>
        </details>)}</div></section>
      </div></details>}
      {summary && <p className="borrower-audit-note">Amounts require a confirmed currency. Raw transactions and full account numbers are not shared with lenders.</p>}
    </div>
  </details>;
}
