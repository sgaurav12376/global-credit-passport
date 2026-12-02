package com.synergyresources.gcp.passport.plaid;
import java.util.Locale;
/** A hint is a review signal, not verification or a reclassification. */
final class IncomeEvidence {
  private IncomeEvidence(){}
  static boolean interestHint(String description,String detail){
    String s=((description==null?"":description)+" "+(detail==null?"":detail)).toUpperCase(Locale.ROOT);
    return s.matches("(?s).*\\b(INTRST|INTEREST)\\b.*")||s.contains("INTEREST_EARNED");
  }
}
