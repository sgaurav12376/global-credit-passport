package com.synergyresources.gcp.passport.plaid;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class ReconciliationTest {
 static FinancialIntelligence.Account a(String id,String mask,String balance){return new FinancialIntelligence.Account("item",id,"depository","checking",mask,"USD",new BigDecimal(balance),null,null);}
 static FinancialIntelligence.Transaction t(String id,String date,String amount,String category){return new FinancialIntelligence.Transaction("item",id,LocalDate.parse(date),"USD",new BigDecimal(amount),false,category,"",null);}
 static Reconciliation.Summary run(List<FinancialIntelligence.Transaction> middle){var ts=new java.util.ArrayList<>(middle);ts.add(t("a","2026-01-01","1","FOOD_AND_DRINK"));ts.add(t("a","2026-04-01","1","FOOD_AND_DRINK"));return FinancialIntelligence.analyze(List.of(a("a","1234","100"),a("b","1234","100"),a("c","5678","200")),ts).reconciliation().get(0);}
 @Test void uniquePair(){var r=run(List.of(t("a","2026-02-01","100","TRANSFER_OUT"),t("b","2026-02-03","-100.00","TRANSFER_IN")));assertEquals(1,r.transferCandidatePairs());assertEquals(0,r.unmatchedTransferOut().signum());assertEquals(1,r.equalBalanceGroups());}
 @Test void ambiguousNotMatched(){var r=run(List.of(t("a","2026-02-01","100","TRANSFER_OUT"),t("b","2026-02-03","-100","TRANSFER_IN"),t("c","2026-02-03","-100","TRANSFER_IN")));assertEquals(0,r.transferCandidatePairs());assertEquals(3,r.ambiguousTransferRecords());assertEquals(new BigDecimal("100"),r.unmatchedTransferOut());}
 @Test void sameAccountNotMatched(){assertEquals(0,run(List.of(t("a","2026-02-01","100","TRANSFER_OUT"),t("a","2026-02-01","-100","TRANSFER_IN"))).transferCandidatePairs());}
 @Test void dateWindow(){assertEquals(0,run(List.of(t("a","2026-02-01","100","TRANSFER_OUT"),t("b","2026-02-05","-100","TRANSFER_IN"))).transferCandidatePairs());}
 @Test void nonTransferNotMatched(){assertEquals(0,run(List.of(t("a","2026-02-01","100","TRANSFER_OUT"),t("b","2026-02-01","-100","INCOME"))).transferCandidatePairs());}
 @Test void noChangeToV2Amounts(){var r=FinancialIntelligence.analyze(List.of(a("a","1234","100"),a("b","1234","100")),List.of(t("a","2026-01-01","1","FOOD_AND_DRINK"),t("a","2026-02-01","100","TRANSFER_OUT"),t("b","2026-02-02","-100","TRANSFER_IN"),t("a","2026-04-01","1","FOOD_AND_DRINK")));assertEquals(new BigDecimal("100"),r.currencies().get(0).months().get(1).transferOut());assertEquals(0,r.currencies().get(0).months().get(1).netActivityExcludingTransfers().signum());assertNull(r.currencies().get(0).accounts().reportedDepositBalanceSum());}
}
