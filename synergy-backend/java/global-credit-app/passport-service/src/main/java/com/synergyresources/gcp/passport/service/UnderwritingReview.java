package com.synergyresources.gcp.passport.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

/** Review signals, never a score, eligibility decision, or verification assertion. */
public final class UnderwritingReview {
  private UnderwritingReview() {}
  public static final String VERSION = "GCP_UNDERWRITING_REVIEW_V1";
  public enum Action { SOURCE_ASSURANCE_REQUIRED, COUNTRY_COVERAGE_UNKNOWN, COUNTRY_EVIDENCE_GAPS,
    OVERSEAS_OBLIGATIONS_REVIEW, BUREAU_DISCREPANCIES, CASHFLOW_UNAVAILABLE, OBSERVATION_WINDOW_GAPS,
    ACCOUNT_OVERLAP_REVIEW, BALANCE_IDENTITY_GAPS, CURRENCY_OR_TRANSACTION_GAPS,
    TRANSFERS_UNRECONCILED, CONTRACTUAL_REPAYMENTS_UNCONFIRMED, AFFORDABILITY_UNESTABLISHED, INCOME_EVIDENCE_REQUIRED }
  public record Month(BigDecimal income,BigDecimal otherCredits,BigDecimal outflows,BigDecimal repayments,
      BigDecimal transfersIn,BigDecimal transfersOut) {}
  public record Cashflow(String currency,List<Month> months,int missingMonths,int overlaps,int missingMasks,
      int borrowingRecords,int balancesSupplied,int invalidTransactions) {}
  public record CashflowReview(String currency,int observedMonths,BigDecimal probableMonthlyIncome,
      BigDecimal monthlyOtherCredits,BigDecimal monthlyOutflows,BigDecimal monthlyObservedRepayments,
      BigDecimal monthlyNetExcludingTransfers,BigDecimal transfersIn,BigDecimal transfersOut,
      int missingMonths,int possibleOverlapRecords,int missingMasks,int borrowingRecords,int balancesSupplied,
      int invalidTransactions) {}
  public record Result(String methodology,String status,String assurance,String affordability,
      Integer observedIndex,Integer availableEvidenceReadiness,Integer bureauConsistency,
      Integer countriesConsidered,Integer countriesRepresented,Integer countriesNeedingReview,
      Integer declaredObligationCountries,List<CashflowReview> cashflow,List<Action> actions) {}
  public static Result build(boolean testOnly,Integer index,Integer readiness,Integer consistency,
      Integer considered,Integer represented,Integer review,Integer declared,List<Cashflow> cashflows,
      boolean unassignedCurrencyOrTransactions) {
    var actions=EnumSet.of(Action.SOURCE_ASSURANCE_REQUIRED,Action.CONTRACTUAL_REPAYMENTS_UNCONFIRMED,
        Action.AFFORDABILITY_UNESTABLISHED);
    if(considered==null||represented==null||review==null)actions.add(Action.COUNTRY_COVERAGE_UNKNOWN);
    else if(represented<considered||review>0)actions.add(Action.COUNTRY_EVIDENCE_GAPS);
    if(declared!=null&&declared>0)actions.add(Action.OVERSEAS_OBLIGATIONS_REVIEW);
    if(consistency!=null&&consistency<60)actions.add(Action.BUREAU_DISCREPANCIES);
    if(unassignedCurrencyOrTransactions)actions.add(Action.CURRENCY_OR_TRANSACTION_GAPS);
    List<CashflowReview> rows=new ArrayList<>();
    for(var c:cashflows){
      if(c==null||!validCurrency(c.currency()))continue;
      if(c.overlaps()>0)actions.add(Action.ACCOUNT_OVERLAP_REVIEW);
      if(c.missingMasks()>0||c.balancesSupplied()<c.borrowingRecords())actions.add(Action.BALANCE_IDENTITY_GAPS);
      if(c.missingMonths()>0)actions.add(Action.OBSERVATION_WINDOW_GAPS);
      if(c.invalidTransactions()>0)actions.add(Action.CURRENCY_OR_TRANSACTION_GAPS);
      var ms=c.months();
      boolean usable=ms!=null&&ms.size()>=2&&ms.stream().allMatch(UnderwritingReview::validMonth);
      BigDecimal income=null,other=null,out=null,debt=null,net=null,ti=null,to=null;
      // Do not turn missing or invalid amounts into zero; no cross-currency sums.
      if(usable){
        income=avg(ms,Month::income);other=avg(ms,Month::otherCredits);out=avg(ms,Month::outflows);debt=avg(ms,Month::repayments);
        net=sum(ms,Month::income).add(sum(ms,Month::otherCredits)).subtract(sum(ms,Month::outflows)).divide(BigDecimal.valueOf(ms.size()),2,RoundingMode.HALF_UP);
        ti=sum(ms,Month::transfersIn);to=sum(ms,Month::transfersOut);
        if(ti.signum()>0||to.signum()>0)actions.add(Action.TRANSFERS_UNRECONCILED);
      }else actions.add(Action.CASHFLOW_UNAVAILABLE);
      rows.add(new CashflowReview(c.currency(),ms==null?0:ms.size(),income,other,out,debt,net,ti,to,
        c.missingMonths(),c.overlaps(),c.missingMasks(),c.borrowingRecords(),c.balancesSupplied(),c.invalidTransactions()));
    }
    if(rows.isEmpty())actions.add(Action.CASHFLOW_UNAVAILABLE);
    return new Result(VERSION,testOnly?"DEMO_ONLY":"REVIEW_REQUIRED",testOnly?"TEST_ONLY":"NOT_ESTABLISHED",
      "NOT_ESTABLISHED",bounded(index),bounded(readiness),bounded(consistency),considered,represented,review,declared,
      List.copyOf(rows),List.copyOf(actions));
  }
  private static Integer bounded(Integer n){return n!=null&&n>=0&&n<=100?n:null;}
  private static boolean validCurrency(String c){try{return c!=null&&Currency.getInstance(c).getDefaultFractionDigits()>=0;}catch(IllegalArgumentException e){return false;}}
  private static boolean validMonth(Month m){return m!=null&&positiveOrZero(m.income())&&positiveOrZero(m.otherCredits())&&positiveOrZero(m.outflows())&&positiveOrZero(m.repayments())&&positiveOrZero(m.transfersIn())&&positiveOrZero(m.transfersOut())&&m.repayments().compareTo(m.outflows())<=0;}
  private static boolean positiveOrZero(BigDecimal n){return n!=null&&n.signum()>=0;}
  private static BigDecimal sum(List<Month> ms,java.util.function.Function<Month,BigDecimal> f){return ms.stream().map(f).reduce(BigDecimal.ZERO,BigDecimal::add);}
  private static BigDecimal avg(List<Month> ms,java.util.function.Function<Month,BigDecimal> f){return sum(ms,f).divide(BigDecimal.valueOf(ms.size()),2,RoundingMode.HALF_UP);}
}
