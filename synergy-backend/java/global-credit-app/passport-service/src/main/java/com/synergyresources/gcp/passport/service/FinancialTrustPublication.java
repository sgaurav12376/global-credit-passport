package com.synergyresources.gcp.passport.service;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.*;

final class FinancialTrustPublication {
  private FinancialTrustPublication() {}
  static ObjectNode build(ObjectMapper mapper,JsonNode document,List<CountryHistory.Entry> history){
    var declarations=history.stream().map(e->new FinancialTrust.Declaration(e.countryCode(),e.kind())).toList();
    var records=new ArrayList<FinancialTrust.Evidence>();
    for(JsonNode row:document.path("normalizedEvidence")){
      String c=row.path("countryCode").asText();String domain=row.path("domain").asText();
      if(!c.equals(row.path("dataset").path("provenance").path("countryCode").asText())||c.isBlank())continue;
      if(!"CREDIT".equals(domain)&&!"CASHFLOW".equals(domain))continue;
      String env=row.path("dataset").path("evidenceEnvironment").asText();
      records.add(new FinancialTrust.Evidence(c,domain,"SANDBOX".equals(env)||"SYNTHETIC".equals(env)||"GCP_SIMULATOR".equals(row.path("provider").asText())));
    }
    boolean test=false;for(String flag:List.of("creditSimulated","creditProviderTest","usCreditProviderTest","openBankingSandbox","identitySandbox"))test|=document.path("evidenceEnvironment").path(flag).asBoolean(false);
    var corridor=document.path("corridor");
    return mapper.valueToTree(FinancialTrust.build(corridor.path("originCountry").asText(),corridor.path("destinationCountry").asText(),declarations,records,test));
  }
  // Only aggregate gaps are disclosed with new share consent; no private timeline, identity or research score.
  static ObjectNode lenderView(ObjectMapper mapper,JsonNode source){
    if(!FinancialTrust.VERSION.equals(source.path("methodology").asText()))return null;
    var result=mapper.createObjectNode();result.put("methodology",FinancialTrust.VERSION);
    result.put("assessmentStatus",source.path("testEvidence").asBoolean(false)?"DEMO_ONLY":"REVIEW_REQUIRED");
    result.put("comprehensiveIndexStatus","WITHHELD");
    for(String key:List.of("countriesConsidered","representedCountries","countriesNeedingReview","declaredObligationCountries")){
      var v=source.path(key);if(!v.isIntegralNumber()||!v.canConvertToInt()||v.intValue()<0)return null;result.put(key,v.intValue());
    }
    int considered=result.path("countriesConsidered").asInt();
    for(String key:List.of("representedCountries","countriesNeedingReview","declaredObligationCountries"))if(result.path(key).asInt()>considered)return null;
    result.put("testEvidence",source.path("testEvidence").asBoolean(false));return result;
  }
}
