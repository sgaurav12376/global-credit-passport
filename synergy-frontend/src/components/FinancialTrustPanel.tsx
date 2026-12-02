import type { CountryHistoryEntry, FinancialTrust } from '../lib/globalProfile';
import {regionName,historyKinds} from '../lib/globalProfile';
import './GlobalProfile.css';
const access:Record<string,string>={PROVIDER_TEST_ONLY:'Provider test',SYNTHETIC_ONLY:'Synthetic only',SANDBOX_ONLY:'Sandbox',INTEGRATION_PENDING:'Integration pending',NOT_INTEGRATED:'Not integrated'};
export default function FinancialTrustPanel({value,history,lender=false}:{value?:FinancialTrust;history?:CountryHistoryEntry[];lender?:boolean}){
 return <section className="gp-card"><h3>Financial evidence &amp; coverage</h3>
 <p><b>{value?.testEvidence?'Demo evidence · not for lending':'Evidence assurance not established'}</b> · Comprehensive global index withheld.</p>
 {value?<><div className="gp-summary"><div><small>Countries represented</small><strong>{value.representedCountries}/{value.countriesConsidered}</strong></div><div><small>Countries needing review</small><strong>{value.countriesNeedingReview}</strong></div><div><small>Countries with declared obligations</small><strong>{value.declaredObligationCountries}</strong></div></div>
 <p>Representation is not complete financial coverage. Declared obligations are unverified; zero declarations do not establish zero debt.</p>
 {!lender&&value.countries&&<div className="gp-countries">{value.countries.map(c=><div key={c.countryCode}><b>{regionName(c.countryCode)}</b><small>Credit: {c.creditRecords} records · {access[c.creditAccess]||'Unconfirmed'}</small><small>Banking: {c.bankingRecords} records · {access[c.bankingAccess]||'Unconfirmed'}</small><small>{c.continuingObligation?'Continuing obligation · review needed':c.needsReview?'Information gap · review needed':'Records present · assurance pending'}</small></div>)}</div>}
 {lender&&<p>Review missing country evidence, overseas obligations and source reliability with the borrower before underwriting.</p>}</>:<p>Coverage was not assessed in this published version. Review the available country records.</p>}
 {!lender&&history&&history.length>0&&<details><summary>Your declared country history</summary>{history.map((e,i)=><p key={i}>{regionName(e.countryCode)} · {historyKinds[e.kind as keyof typeof historyKinds]||e.kind} · {e.startDate} – {e.endDate||'Present'}</p>)}<small>Private timeline; only aggregate coverage gaps are included in new authorized reports.</small></details>}
 <details><summary>Evidence policy</summary><p>Declarations and uploaded documents do not establish authenticity or enter this coverage assessment as financial records. Source authentication, borrower matching, freshness, reconciliation and model validation are required for production use. Existing pilot index describes available evidence only.</p></details>
 </section>
}
