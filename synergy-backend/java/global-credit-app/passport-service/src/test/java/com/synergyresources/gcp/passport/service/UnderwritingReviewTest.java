package com.synergyresources.gcp.passport.service;
import org.junit.jupiter.api.Test;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
class UnderwritingReviewTest {
  private static BigDecimal n(String s){return new BigDecimal(s);}
  private static UnderwritingReview.Month month(){return new UnderwritingReview.Month(n("1000"),n("0"),n("284.92"),n("50"),n("8.44"),n("13700"));}
  private static UnderwritingReview.Cashflow cash(String currency,List<UnderwritingReview.Month> ms){return new UnderwritingReview.Cashflow(currency,ms,0,28,0,12,12,0);}
  private static UnderwritingReview.Result build(List<UnderwritingReview.Cashflow> rows){return UnderwritingReview.build(true,70,93,40,3,2,2,0,rows,false);}
  @Test void calculatesV2Amounts(){var r=build(List.of(cash("USD",Collections.nCopies(6,month()))));var c=r.cashflow().get(0);assertEquals(n("715.08"),c.monthlyNetExcludingTransfers());assertEquals(n("82200"),c.transfersOut());assertEquals(n("50.64"),c.transfersIn());assertEquals(n("50.00"),c.monthlyObservedRepayments());}
  @Test void flagsMaterialReview(){var r=build(List.of(cash("USD",List.of(month(),month()))));assertTrue(r.actions().containsAll(List.of(UnderwritingReview.Action.COUNTRY_EVIDENCE_GAPS,UnderwritingReview.Action.BUREAU_DISCREPANCIES,UnderwritingReview.Action.ACCOUNT_OVERLAP_REVIEW,UnderwritingReview.Action.TRANSFERS_UNRECONCILED)));assertEquals("DEMO_ONLY",r.status());assertEquals("NOT_ESTABLISHED",r.affordability());}
  @Test void noSingleMonthMetrics(){var c=build(List.of(cash("USD",List.of(month())))).cashflow().get(0);assertNull(c.probableMonthlyIncome());}
  @Test void missingAmountNotZero(){var m=new UnderwritingReview.Month(null,n("0"),n("0"),n("0"),n("0"),n("0"));assertNull(build(List.of(cash("USD",List.of(m,m)))).cashflow().get(0).monthlyNetExcludingTransfers());}
  @Test void currenciesRemainSeparate(){var r=build(List.of(cash("USD",List.of(month(),month())),cash("INR",List.of(month(),month()))));assertEquals(2,r.cashflow().size());}
  @Test void nonTestNeverCertifies(){var r=UnderwritingReview.build(false,70,93,40,2,2,0,0,List.of(),false);assertEquals("NOT_ESTABLISHED",r.assurance());assertEquals("NOT_ESTABLISHED",r.affordability());}
  @Test void historicalOutputNoNewFields(){assertNull(UnderwritingReviewPublication.lenderView(new ObjectMapper(),new ObjectMapper().createObjectNode()));}
  @Test void lenderProjectionRejectsPrivateFields(){var m=new ObjectMapper();var raw=(com.fasterxml.jackson.databind.node.ObjectNode)m.valueToTree(build(List.of()));assertNotNull(UnderwritingReviewPublication.lenderView(m,raw));raw.put("privateTimeline","private");assertNull(UnderwritingReviewPublication.lenderView(m,raw));}
  @Test void declarationsNeverModifyIndex(){var a=build(List.of());var b=UnderwritingReview.build(true,70,93,40,2,2,1,0,List.of(),false);assertEquals(a.observedIndex(),b.observedIndex());}
  @Test void invalidRepaymentsWithheld(){var m=new UnderwritingReview.Month(n("100"),n("0"),n("5"),n("10"),n("0"),n("0"));assertNull(build(List.of(cash("USD",List.of(m,m)))).cashflow().get(0).monthlyOutflows());}
}
