package com.synergyresources.gcp.passport.plaid;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class FinancialIntelligenceTest {
  static BigDecimal n(String v){return v==null?null:new BigDecimal(v);}
  static FinancialIntelligence.Account a(String item,String id,String type,String mask,String currency,String current){return new FinancialIntelligence.Account(item,id,type,"checking",mask,currency,n(current),null,null);}
  static FinancialIntelligence.Transaction t(String date,String amount,boolean pending,String currency,String primary,String detail){return new FinancialIntelligence.Transaction("item","a",LocalDate.parse(date),currency,n(amount),pending,primary,detail,"merchant");}
  @Test void postedCurrencyAndDirectionRules(){
    var r=FinancialIntelligence.analyze(List.of(a("item","a","depository","1234","USD","100")),List.of(
      t("2026-01-01","-10",false,"USD","INCOME","INCOME_WAGES"),t("2026-05-01","10",false,"USD","FOOD_AND_DRINK",""),
      t("2026-02-01","-1000",false,"USD","INCOME","INCOME_WAGES"),t("2026-02-02","50",false,"USD","LOAN_PAYMENTS",""),
      t("2026-02-03","100",false,"USD","TRANSFER_OUT",""),t("2026-02-04","-20",false,"USD","TRANSFER_IN",""),
      t("2026-02-05","-10",false,"USD","","REFUND"),t("2026-02-06","900",true,"USD","",""),t("2026-02-07","800",false,"EUR","","")));
    var p=r.currencies().get(0);var m=p.months().get(1);
    assertEquals(n("1000"),m.identifiedIncome());assertEquals(n("50"),m.debtPayments());assertEquals(n("50"),m.outflows());
    assertEquals(n("960"),m.netActivityExcludingTransfers());assertEquals(n("100"),m.transferOut());assertEquals(n("20"),m.transferIn());
    assertEquals(1,p.pendingExcluded());assertEquals(1,p.invalidExcluded());assertEquals(2,p.interiorMonthsMissing());assertEquals(1,p.interiorMonthsObserved());
  }
  @Test void overlapWithholdsReportedSums(){
    var r=FinancialIntelligence.analyze(List.of(a("one","a","loan","1234","USD","20"),a("two","b","loan","1234","USD","20")),List.of());
    var v=r.currencies().get(0).accounts();assertEquals(2,v.borrowingRecords());assertEquals(2,v.potentialOverlapRecords());assertNull(v.reportedDebtBalanceSum());
  }
  @Test void currencySeparationAndMissingBalances(){
    var r=FinancialIntelligence.analyze(List.of(a("one","a","loan","1234","USD","20"),a("one","b","loan","5678","INR",null),a("one","c","loan","9999",null,"10")),List.of());
    assertEquals(1,r.unconfirmedCurrencyAccounts());assertEquals(2,r.currencies().size());assertNull(r.currencies().get(0).accounts().reportedDebtBalanceSum());assertEquals(n("20"),r.currencies().get(1).accounts().reportedDebtBalanceSum());
  }
  @Test void recurringCandidatesAndBoundaryMonths(){
    var r=FinancialIntelligence.analyze(List.of(a("item","a","depository","1234","USD","100")),List.of(t("2026-01-01","-5",false,"USD","INCOME",""),t("2026-02-01","-5",false,"USD","INCOME",""),t("2026-03-01","-5",false,"USD","INCOME",""),t("2026-04-01","-5",false,"USD","INCOME",""),t("2026-05-01","-5",false,"USD","INCOME","")));
    var p=r.currencies().get(0);assertEquals(1,p.recurringCreditCandidates());assertEquals(3,p.interiorMonthsObserved());assertFalse(p.months().get(0).interiorMonth());assertFalse(p.months().get(4).interiorMonth());
  }
  @Test void recurringUncategorizedCreditIsProbableNotWages(){
    var rows=new java.util.ArrayList<FinancialIntelligence.Transaction>();
    for(int m=1;m<=5;m++)rows.add(t(String.format("2026-%02d-01",m),"-1000",false,"USD","",""));
    var p=FinancialIntelligence.analyze(List.of(a("item","a","depository","1234","USD","100")),rows).currencies().get(0);
    assertEquals(n("1000"),p.months().get(1).identifiedIncome());
    assertEquals(n("0"),p.months().get(1).otherCredits());
    assertEquals("Probable recurring income",p.incoming().get(0).name());
    assertEquals(n("3000"),p.incoming().get(0).amount());
  }
  @Test void transfersRefundsPendingAndNonUsdDoNotPromote(){
    for(String kind:List.of("TRANSFER_IN","REFUND","PENDING","INR","TRANSFER_NAME")){
      String currency=kind.equals("INR")?"INR":"USD";
      var rows=new java.util.ArrayList<FinancialIntelligence.Transaction>();
      for(int m=1;m<=5;m++){
        var date=LocalDate.of(2026,m,1);
        rows.add(new FinancialIntelligence.Transaction("item","a",date,currency,n("-1000"),kind.equals("PENDING"),kind.equals("TRANSFER_IN")?"TRANSFER_IN":"",kind.equals("REFUND")?"REFUND":"",kind.equals("TRANSFER_NAME")?"BANK TRANSFER":"merchant"));
        rows.add(new FinancialIntelligence.Transaction("item","a",date,currency,n("10"),false,"FOOD_AND_DRINK","","food"));
      }
      var p=FinancialIntelligence.analyze(List.of(a("item","a","depository","1234",currency,"100")),rows).currencies().get(0);
      assertEquals(n("0"),p.months().get(1).identifiedIncome(),kind);
    }
  }
  @Test void nonDepositoryActivityNotCashflow(){var r=FinancialIntelligence.analyze(List.of(a("item","a","loan","1234","USD","100")),List.of(t("2026-01-01","50",false,"USD","LOAN_PAYMENTS","")));assertTrue(r.currencies().get(0).months().isEmpty());}
  @Test void missingMaskAndNegativeDebtSuppressSum(){var r=FinancialIntelligence.analyze(List.of(a("item","a","loan",null,"USD","-10")),List.of());assertEquals(1,r.currencies().get(0).accounts().missingMaskRecords());assertNull(r.currencies().get(0).accounts().reportedDebtBalanceSum());}
}
