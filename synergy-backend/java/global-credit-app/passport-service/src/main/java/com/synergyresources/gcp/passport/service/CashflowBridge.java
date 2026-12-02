package com.synergyresources.gcp.passport.service;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
/** Arithmetic bridge for the same published snapshot, never a new scoring input. */
final class CashflowBridge {
  static final String VERSION="GCP_CASHFLOW_BRIDGE_V1";
  record Result(String methodology,String currency,int months,BigDecimal legacyIncome,BigDecimal legacyInterest,BigDecimal legacyOutflows,BigDecimal legacyNet,BigDecimal v2Income,BigDecimal v2OtherCredits,BigDecimal v2Outflows,BigDecimal v2Net,BigDecimal difference,BigDecimal incomeDifference,BigDecimal interestOtherCreditDifference,BigDecimal outflowDifference,BigDecimal roundingResidual){}
  static BigDecimal n(JsonNode j,String k){var v=j.path(k);return v.isNumber()?v.decimalValue():null;}
  static BigDecimal avg(BigDecimal x,int n){return x.divide(BigDecimal.valueOf(n),2,RoundingMode.HALF_UP);}
  static String month(JsonNode n){try { if(n.isTextual()){String v=n.asText();return v.length()==7?java.time.YearMonth.parse(v).toString():java.time.YearMonth.from(java.time.LocalDate.parse(v)).toString();} if(n.isArray()&&n.size()==3&&n.get(0).isIntegralNumber()&&n.get(1).isIntegralNumber()&&n.get(2).isIntegralNumber())return java.time.YearMonth.from(java.time.LocalDate.of(n.get(0).intValue(),n.get(1).intValue(),n.get(2).intValue())).toString(); }catch(RuntimeException ignored){}return "";}
  static JsonNode build(ObjectMapper mapper,JsonNode raw,JsonNode fi){
    if(!Set.of("GCP_FINANCIAL_INTELLIGENCE_V2","GCP_FINANCIAL_INTELLIGENCE_V3").contains(fi.path("methodology").asText()))return null;
    String c=raw.path("currencyCode").asText();if(!c.matches("[A-Z]{3}"))return null;
    var legacyMonths=new TreeSet<String>();int count=0;
    for(var m:raw.path("monthlyCashflow"))if(m.path("completeMonth").asBoolean(false)){String key=month(m.path("month"));if(key.isEmpty())return null;legacyMonths.add(key);count++;}
    if(count<2||legacyMonths.size()!=count)return null;
    BigDecimal li=n(raw,"averageMonthlyDetectedIncome"),interest=n(raw,"averageMonthlyInterestIncome"),lo=n(raw,"averageMonthlyOutflows"),ln=n(raw,"averageMonthlySustainableNetCashflow");
    if(li==null||interest==null||lo==null||ln==null)return null;
    for(var p:fi.path("currencies"))if(c.equals(p.path("currency").asText())){
      var dates=new TreeSet<String>();int observed=0;BigDecimal i=BigDecimal.ZERO,o=BigDecimal.ZERO,e=BigDecimal.ZERO;
      for(var m:p.path("months"))if(m.path("interiorMonth").asBoolean(false)){String key=month(m.path("month"));var mi=n(m,"identifiedIncome");var mo=n(m,"otherCredits");var me=n(m,"outflows");if(key.isEmpty()||mi==null||mo==null||me==null)return null;dates.add(key);observed++;i=i.add(mi);o=o.add(mo);e=e.add(me);}
      if(observed!=count||!dates.equals(legacyMonths))return null;
      BigDecimal vi=avg(i,count),vo=avg(o,count),ve=avg(e,count),vn=avg(i.add(o).subtract(e),count);
      BigDecimal diff=ln.subtract(vn),id=li.subtract(vi),cd=interest.subtract(vo),ed=ve.subtract(lo);
      return mapper.valueToTree(new Result(VERSION,c,count,li,interest,lo,ln,vi,vo,ve,vn,diff,id,cd,ed,diff.subtract(id.add(cd).add(ed))));
    }return null;
  }
  static JsonNode lenderView(ObjectMapper mapper,JsonNode raw){if(!VERSION.equals(raw.path("methodology").asText()))return null;try{var r=mapper.readerFor(Result.class).with(com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).<Result>readValue(raw.traverse(mapper));if(r.currency()==null||!r.currency().matches("[A-Z]{3}")||r.months()<2)return null;return mapper.valueToTree(r);}catch(java.io.IOException|RuntimeException e){return null;}}
}
