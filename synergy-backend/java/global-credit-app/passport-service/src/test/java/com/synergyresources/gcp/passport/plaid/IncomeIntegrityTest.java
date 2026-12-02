package com.synergyresources.gcp.passport.plaid;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class IncomeIntegrityTest {
 @Test void travelReceiptsAndInterestConflictNeverBecomeWages(){
  var accounts=List.of(new FinancialIntelligence.Account("item","a","depository","checking","1234","USD",BigDecimal.TEN,null,null));
  var rows=new ArrayList<FinancialIntelligence.Transaction>();
  for(int m=1;m<=8;m++){
   var date=LocalDate.of(2026,m,1);
   rows.add(new FinancialIntelligence.Transaction("item","a",date,"USD",new BigDecimal("-1000"),false,"TRAVEL","TRAVEL_FLIGHTS","United Airlines"));
   rows.add(new FinancialIntelligence.Transaction("item","a",date,"USD",new BigDecimal("-8.44"),false,"TRANSFER_IN","TRANSFER_IN_OTHER_TRANSFER_IN","INTRST PYMNT"));
   rows.add(new FinancialIntelligence.Transaction("item","a",date,"USD",new BigDecimal("284.92"),false,"GENERAL_MERCHANDISE","","shop"));
  }
  var p=FinancialIntelligence.analyze(accounts,rows).currencies().get(0);var m=p.months().get(1);
  assertEquals(0,m.identifiedIncome().signum());assertEquals(new BigDecimal("1000"),m.otherCredits());assertEquals(new BigDecimal("8.44"),m.transferIn());assertEquals(new BigDecimal("715.08"),m.netActivityExcludingTransfers());
  assertTrue(p.incoming().stream().anyMatch(x->x.name().contains("interest classification conflict")&&x.amount().compareTo(new BigDecimal("50.64"))==0));
 }
 @Test void versionCompatibility(){assertTrue(FinancialIntelligence.supportedVersion("GCP_FINANCIAL_INTELLIGENCE_V2"));assertEquals("GCP_FINANCIAL_INTELLIGENCE_V3",FinancialIntelligence.VERSION);}
}
