package com.synergyresources.gcp.passport.service;

import com.synergyresources.gcp.passport.model.NormalizedEvidence;
import com.synergyresources.gcp.passport.normalization.CreditBureauReconciliationService;
import com.synergyresources.gcp.passport.normalization.EvidenceCoverageCalculator;
import com.synergyresources.gcp.passport.risk.DeterministicRiskAssessmentService;
import com.synergyresources.gcp.passport.risk.RiskAssessment;
import java.util.*;

/** Experimental, destination-neutral summary of the exact attached evidence set.
 * Never a default probability, affordability result or validated underwriting score. */
public final class GlobalProfile {
  private GlobalProfile() {}
  public static final String VERSION = "GCP_GLOBAL_PROFILE_DRAFT_V1";
  public record Country(String countryCode,int creditRecords,int cashflowRecords) {}
  public record Contribution(String countryCode,int score,String provider,String sourceSystem,String evidenceStatus) {}
  public record Factor(String key,String label,int weight,Integer score,List<Contribution> contributions) {}
  public record Result(String methodology,String status,Integer index,int availableWeight,int contributingCountries,
      List<Country> countries,List<Factor> factors) {}
  private record Definition(String key,String label,int weight) {}
  private static final List<Definition> DEFINITIONS = List.of(
      new Definition("REPAYMENT_BEHAVIOR","Repayment behavior",23),new Definition("CREDIT_UTILIZATION","Credit utilization",14),
      new Definition("DEBT_BURDEN","Observed debt repayments",14),new Definition("CASHFLOW_CAPACITY","Cash-flow capacity",18),
      new Definition("INCOME_STABILITY","Income stability",13),new Definition("CREDIT_HISTORY_DEPTH","Credit history",10),
      new Definition("RECENT_CREDIT_ENQUIRIES","Recent enquiries",8));

  public static Result build(List<NormalizedEvidence> evidence, DeterministicRiskAssessmentService rules) {
    Map<String,List<NormalizedEvidence>> groups = new TreeMap<>();
    for (NormalizedEvidence row : evidence) {
      if (row == null || row.getPayload() == null || !("CREDIT".equals(row.getDomain()) || "CASHFLOW".equals(row.getDomain()))) continue;
      String country = row.getCountryCode();
      if (country == null || !country.matches("[A-Z]{2}") || !Set.of(Locale.getISOCountries()).contains(country)) continue;
      if (!country.equals(row.getPayload().path("provenance").path("countryCode").asText())) continue;
      groups.computeIfAbsent(country,k->new ArrayList<>()).add(row);
    }
    List<Country> countries = new ArrayList<>();
    Map<String,List<Contribution>> contributions = new HashMap<>();
    for (var entry : groups.entrySet()) {
      String country=entry.getKey();
      var rows=entry.getValue();
      rows.sort(Comparator.comparing((NormalizedEvidence e)->Objects.toString(e.getProvider(),""))
          .thenComparing(e->Objects.toString(e.getSourceSystem(),""))
          .thenComparing(e->Objects.toString(e.getProviderReference(),""))
          .thenComparing(e->e.getPayload().toString())
          .thenComparing(e->Objects.toString(e.getId(),"")));
      countries.add(new Country(country,(int)rows.stream().filter(e->"CREDIT".equals(e.getDomain())).count(),
          (int)rows.stream().filter(e->"CASHFLOW".equals(e.getDomain())).count()));
      RiskAssessment assessment=rules.assess(rows,new EvidenceCoverageCalculator().calculate(rows),
          new CreditBureauReconciliationService().reconcile(rows,country),null,null);
      if (assessment == null || assessment.dimensionExplanations() == null) continue;
      for (var factor : assessment.dimensionExplanations()) {
        if (factor.score()==null || factor.score()<0 || factor.score()>100 || !country.equals(factor.sourceCountry())) continue;
        contributions.computeIfAbsent(factor.dimensionKey(),k->new ArrayList<>()).add(
            new Contribution(country,factor.score(),factor.sourceProvider(),factor.sourceSystem(),factor.evidenceStatus()));
      }
    }
    List<Factor> factors=new ArrayList<>();
    Set<String> used=new HashSet<>(); int weight=0, total=0;
    for (Definition definition:DEFINITIONS) {
      List<Contribution> sources=List.copyOf(contributions.getOrDefault(definition.key(),List.of()));
      // Conservative prototype: use the lowest available normalized factor across countries.
      // No native-score averaging or cross-currency monetary addition.
      Integer score=sources.stream().map(Contribution::score).min(Integer::compareTo).orElse(null);
      if(score!=null){weight+=definition.weight();total+=score*definition.weight();sources.forEach(c->used.add(c.countryCode()));}
      factors.add(new Factor(definition.key(),definition.label(),definition.weight(),score,sources));
    }
    Integer index=weight>=60 && used.size()>=2 ? Math.round((float)total/weight):null;
    return new Result(VERSION,index==null?"INSUFFICIENT_EVIDENCE":"EXPERIMENTAL",index,weight,used.size(),List.copyOf(countries),List.copyOf(factors));
  }
}
