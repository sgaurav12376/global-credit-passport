package com.synergyresources.gcp.passport.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.DeserializationFeature;
import java.math.BigDecimal;
import java.util.*;

/** Only immutable, published aggregate evidence is used; no provider calls or borrower documents. */
final class UnderwritingReviewPublication {
  private UnderwritingReviewPublication() {}
  static JsonNode build(ObjectMapper mapper,JsonNode document){
    JsonNode trust=document.path("financialTrust"),risk=document.path("riskAssessment"),fi=document.path("financialIntelligence");
    boolean test=trust.path("testEvidence").asBoolean(false);
    for(String flag:List.of("creditSimulated","creditProviderTest","usCreditProviderTest","openBankingSandbox","identitySandbox"))test|=document.path("evidenceEnvironment").path(flag).asBoolean(false);
    var cash=new ArrayList<UnderwritingReview.Cashflow>();
    boolean v3="GCP_FINANCIAL_INTELLIGENCE_V3".equals(fi.path("methodology").asText());
    if(v3||"GCP_FINANCIAL_INTELLIGENCE_V2".equals(fi.path("methodology").asText())){
      for(JsonNode p:fi.path("currencies")){
        var ms=new ArrayList<UnderwritingReview.Month>();
        for(JsonNode m:p.path("months"))if(m.path("interiorMonth").asBoolean(false))ms.add(new UnderwritingReview.Month(
          amount(m,"identifiedIncome"),amount(m,"otherCredits"),amount(m,"outflows"),amount(m,"debtPayments"),amount(m,"transferIn"),amount(m,"transferOut")));
        JsonNode a=p.path("accounts");
        cash.add(new UnderwritingReview.Cashflow(p.path("currency").asText(),ms,count(p,"interiorMonthsMissing"),count(a,"potentialOverlapRecords"),count(a,"missingMaskRecords"),count(a,"borrowingRecords"),count(a,"debtBalancesAvailable"),count(p,"invalidExcluded")));
      }
    }
    com.fasterxml.jackson.databind.node.ObjectNode result=mapper.valueToTree(UnderwritingReview.build(test,integer(risk,"riskIndex"),integer(risk.path("confidence"),"score"),integer(risk.path("confidence"),"consistencyComponent"),
      integer(trust,"countriesConsidered"),integer(trust,"representedCountries"),integer(trust,"countriesNeedingReview"),integer(trust,"declaredObligationCountries"),cash,
      count(fi,"unconfirmedCurrencyAccounts")>0||count(fi,"unassignedTransactionsExcluded")>0));
    if(v3){
      for(JsonNode row:result.path("cashflow"))((com.fasterxml.jackson.databind.node.ObjectNode)row).putNull("probableMonthlyIncome");
      ((com.fasterxml.jackson.databind.node.ArrayNode)result.path("actions")).add("INCOME_EVIDENCE_REQUIRED");
    }
    return result;
  }
  private static Integer integer(JsonNode n,String k){var v=n.path(k);return v.isIntegralNumber()&&v.canConvertToInt()&&v.intValue()>=0?v.intValue():null;}
  private static int count(JsonNode n,String k){var v=integer(n,k);return v==null?0:v;}
  private static BigDecimal amount(JsonNode n,String k){var v=n.path(k);return v.isNumber()?v.decimalValue():null;}
  static JsonNode lenderView(ObjectMapper mapper,JsonNode raw){
    if(!UnderwritingReview.VERSION.equals(raw.path("methodology").asText()))return null;
    try{
      var r=mapper.readerFor(UnderwritingReview.Result.class).with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
        .with(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES).<UnderwritingReview.Result>readValue(raw.traverse(mapper));
      if(r.actions()==null||r.cashflow()==null||!"NOT_ESTABLISHED".equals(r.affordability())||!Set.of("DEMO_ONLY","REVIEW_REQUIRED").contains(r.status())||!Set.of("TEST_ONLY","NOT_ESTABLISHED").contains(r.assurance()))return null;
      for(var c:r.cashflow())if(c==null||c.currency()==null||!c.currency().matches("[A-Z]{3}"))return null;
      return mapper.valueToTree(r);
    }catch(java.io.IOException|RuntimeException invalid){return null;}
  }
}
