import type {SharedPassport} from '../api/passport';

type Risk = SharedPassport['report']['riskAssessment'];
export default function AssessmentAvailability({risk}:{risk:Risk}) {
  const available=risk.dimensions.filter(d=>d.available && d.score!=null);
  const weight=risk.calculationTrace?.availableConfiguredWeight ?? available.reduce((n,d)=>n+d.configuredWeight,0);
  const total=risk.calculationTrace?.totalConfiguredWeight ?? risk.dimensions.reduce((n,d)=>n+d.configuredWeight,0);
  const gate=risk.disclosures?.some(d=>d.includes('Plaid income integrity pilot requires at least 60 of 100 available factor weight'));
  const withheld=risk.riskIndex==null;
  return <div className="formula-box gcp-availability"><b>{withheld?(available.length?'Insufficient analytical evidence to calculate the profile index':'No scorable dimensions are currently available'):'Analytical evidence availability'}</b><p>{available.length} of {risk.dimensions.length} assessment factors available · {weight} of {total} configured weight.</p>{gate&&<p>Current Plaid pilot policy requires at least 60 of 100 configured factor weight. This is a conservative safeguard, not a validated lending standard.</p>}{withheld&&<p>{gate&&weight<60?'Available weight is below the pilot minimum. ':'Current assessment eligibility requirements were not met. '}No overall index was calculated.</p>}<small>Missing factors are excluded, not treated as zero. Evidence availability is not source authenticity or affordability.</small></div>;
}
