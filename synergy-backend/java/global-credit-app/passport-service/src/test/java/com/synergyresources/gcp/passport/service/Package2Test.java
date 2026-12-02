package com.synergyresources.gcp.passport.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.synergyresources.gcp.passport.model.NormalizedEvidence;
import com.synergyresources.gcp.passport.risk.DeterministicRiskAssessmentService;
import org.junit.jupiter.api.Test;
import java.time.Instant;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class Package2Test {
  private final ObjectMapper mapper = new ObjectMapper();
  private final DeterministicRiskAssessmentService rules = new DeterministicRiskAssessmentService();
  private NormalizedEvidence credit(String country,int dpd) {
    var e = new NormalizedEvidence(); e.setCountryCode(country);e.setDomain("CREDIT");e.setProvider("TEST");e.setSourceSystem("EQUIFAX");
    e.setSchemaVersion("TEST");e.setAdapterId("test");e.setAdapterVersion("1");e.setCompletenessPercent(100);e.setRetrievedAt(Instant.parse("2026-01-01T00:00:00Z"));
    var payload=mapper.createObjectNode();payload.putObject("provenance").put("countryCode",country);
    payload.putObject("summary").put("maximumDaysPastDue",dpd).put("currentBalance",100).put("sanctionedAmount",1000).put("creditHistoryMonths",120).put("recentEnquiries",0);
    payload.putObject("nativeScore").put("value",750).put("minimum",300).put("maximum",900);e.setPayload(payload);return e;
  }
  private NormalizedEvidence cash(String country){
    var e=credit(country,0);e.setDomain("CASHFLOW");e.setProvider("PLAID");e.setSourceSystem("OPEN_BANKING");
    var payload=mapper.createObjectNode();payload.putObject("provenance").put("countryCode",country);payload.put("currencyCode","USD");payload.putObject("metrics").put("completeMonthsAnalyzed",6).put("averageMonthlyIncome",1000).put("averageMonthlyDebtPayments",50).put("averageMonthlyNetCashflow",700).put("incomeStabilityPercent",100).put("coverageEnd","2026-01-01");e.setPayload(payload);return e;
  }
  @Test void stableAcrossOrderAndNoDestinationParameter(){var a=credit("IN",90);var b=credit("US",0);var c=cash("US");var result=GlobalProfile.build(List.of(a,b,c),rules);assertEquals(result,GlobalProfile.build(List.of(c,b,a),rules));assertNotNull(result.index());assertEquals(100,result.availableWeight());assertEquals(2,result.contributingCountries());assertEquals(30,result.factors().get(0).score());}
  @Test void singleCountryDoesNotYieldGlobalIndex(){assertNull(GlobalProfile.build(List.of(credit("US",0),cash("US")),rules).index());}
  @Test void insufficientWeightDoesNotYieldGlobalIndex(){assertNull(GlobalProfile.build(List.of(credit("US",0),credit("IN",0)),rules).index());}
  @Test void provenanceMismatchNotUsed(){var e=credit("IN",0);e.setCountryCode("GB");assertTrue(GlobalProfile.build(List.of(e),rules).countries().isEmpty());}
  @Test void noEvidenceReturnsUnavailable(){var r=GlobalProfile.build(List.of(),rules);assertNull(r.index());assertEquals(0,r.availableWeight());}
  @Test void historyRoundTripAndDedup(){var e=new CountryHistory.Entry("uk","RESIDENCE","2019-01-01","2020-01-01");var rows=CountryHistory.decode(CountryHistory.encode(List.of(e,e)));assertEquals(1,rows.size());assertEquals("GB",rows.get(0).countryCode());}
  @Test void invalidHistoryRejected(){assertThrows(IllegalArgumentException.class,()->CountryHistory.encode(List.of(new CountryHistory.Entry("ZZ","RESIDENCE","2020-01-01",null))));assertThrows(IllegalArgumentException.class,()->CountryHistory.encode(List.of(new CountryHistory.Entry("US","RESIDENCE","2020-01-01","2019-01-01"))));assertThrows(IllegalArgumentException.class,()->CountryHistory.encode(List.of(new CountryHistory.Entry("IN","CONTINUING_OBLIGATION","2000-01-01","2001-01-01"))));}
  @Test void oldContinuingObligationAccepted(){assertEquals(1,CountryHistory.validate(List.of(new CountryHistory.Entry("IN","CONTINUING_OBLIGATION","2000-01-01",null))).size());}
}
