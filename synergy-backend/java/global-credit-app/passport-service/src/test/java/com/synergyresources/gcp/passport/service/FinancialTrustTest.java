package com.synergyresources.gcp.passport.service;
import org.junit.jupiter.api.Test;
import java.util.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;
class FinancialTrustTest {
  private final List<FinancialTrust.Evidence> records=List.of(new FinancialTrust.Evidence("IN","CREDIT",true),new FinancialTrust.Evidence("US","CREDIT",true),new FinancialTrust.Evidence("US","CASHFLOW",true));
  private FinancialTrust.Result build(FinancialTrust.Declaration... d){return FinancialTrust.build("IN","US",List.of(d),records,true);}
  @Test void testEvidenceNeverCertified(){var r=build();assertEquals("DEMO_ONLY",r.assessmentStatus());assertEquals("WITHHELD",r.comprehensiveIndexStatus());assertEquals(2,r.representedCountries());assertEquals(1,r.countriesNeedingReview());}
  @Test void intermediateCountryCreatesGap(){var r=build(new FinancialTrust.Declaration("AE","EMPLOYMENT"));assertEquals(3,r.countriesConsidered());assertEquals(2,r.representedCountries());assertEquals(2,r.countriesNeedingReview());assertEquals("NOT_INTEGRATED",r.countries().get(0).creditAccess());}
  @Test void obligationsRemainUnconfirmedEvenWithRecords(){var r=build(new FinancialTrust.Declaration("US","CONTINUING_OBLIGATION"));assertEquals(1,r.declaredObligationCountries());assertEquals(2,r.countriesNeedingReview());}
  @Test void duplicateDeclarationsDoNotInflateCoverage(){var d=new FinancialTrust.Declaration("AE","EMPLOYMENT");assertEquals(build(d),build(d,d));}
  @Test void uploadedDocumentCannotCountAsFinancialRecord(){var r=FinancialTrust.build("IN","US",List.of(new FinancialTrust.Declaration("GB","FINANCIAL_RELATIONSHIP")),List.of(new FinancialTrust.Evidence("GB","DOCUMENT",false)),false);assertEquals(0,r.representedCountries());assertEquals("WITHHELD",r.comprehensiveIndexStatus());}
  @Test void nonTestDoesNotImplyAssurance(){var r=FinancialTrust.build("IN","US",List.of(),List.of(new FinancialTrust.Evidence("US","CREDIT",false)),false);assertEquals("ASSURANCE_NOT_ESTABLISHED",r.countries().get(1).assurance());assertEquals("WITHHELD",r.comprehensiveIndexStatus());}
  @Test void lenderProjectionExcludesPrivateRowsAndScores(){var m=new ObjectMapper();var raw=(com.fasterxml.jackson.databind.node.ObjectNode)m.valueToTree(build(new FinancialTrust.Declaration("AE","EMPLOYMENT")));raw.put("index",99);raw.put("accountReference","private");var result=FinancialTrustPublication.lenderView(m,raw);assertNotNull(result);assertFalse(result.has("countries"));assertFalse(result.has("index"));assertFalse(result.has("accountReference"));assertEquals(3,result.path("countriesConsidered").asInt());}
  @Test void historicalSnapshotsDoNotAcquireNewFields(){var m=new ObjectMapper();assertNull(FinancialTrustPublication.lenderView(m,m.createObjectNode()));}
}
