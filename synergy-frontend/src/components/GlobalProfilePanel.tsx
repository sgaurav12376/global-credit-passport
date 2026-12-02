import type {GlobalProfile,CountryHistoryEntry} from '../lib/globalProfile';
import {regionName,historyKinds} from '../lib/globalProfile';
import './GlobalProfile.css';
export default function GlobalProfilePanel({value,history}:{value?:GlobalProfile;history?:CountryHistoryEntry[]}){
 if(!value||value.methodology!=='GCP_GLOBAL_PROFILE_DRAFT_V1')return null;
 return <section className="gp-card"><h3>Global financial profile <small>Experimental · not for lending</small></h3>
 <div className="gp-summary"><div><small>Global index</small><strong>{value.index??'—'}{value.index!=null&&<small>/100</small>}</strong></div><div><small>Scorable weight</small><strong>{value.availableWeight}%</strong></div><div><small>Contributing countries</small><strong>{value.contributingCountries}</strong></div></div>
 <div className="gp-countries">{value.countries.map(c=><div key={c.countryCode}><b>{regionName(c.countryCode)}</b><small>{c.creditRecords} credit · {c.cashflowRecords} banking records</small></div>)}</div>
 {value.index==null&&<p>At least two contributing countries and 60% scorable weight required.</p>}
 <details><summary>Global index methodology and factors</summary><p>Prototype only. Uses the lowest available normalized factor across countries, weighted by existing factor weights. Missing factors are excluded. Evidence may be test data; this is not a validated risk model.</p><div className="gp-factors">{value.factors.map(f=><div key={f.key}><b>{f.label} · {f.weight}%</b><strong>{f.score??'—'}</strong><small>{f.contributions.map(c=>`${regionName(c.countryCode)}: ${c.score} (${c.provider} / ${c.sourceSystem})`).join(' · ')||'No eligible evidence'}</small></div>)}</div><small>{value.methodology} · no native score averaging · no currency consolidation</small></details>
 {history&&history.length>0&&<details><summary>Declared country history · private</summary>{history.map((e,i)=><p key={i}>{regionName(e.countryCode)} · {historyKinds[e.kind as keyof typeof historyKinds]||e.kind} · {e.startDate} – {e.endDate||'Present'}</p>)}<small>Self-declared, not verified or used for scoring. Not included in lender report.</small></details>}
 </section>
}
