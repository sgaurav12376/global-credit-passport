package com.synergyresources.gcp.passport.service;

import java.util.*;

/** Coverage is not assurance. This pilot never certifies identity, documents or affordability. */
public final class FinancialTrust {
  private FinancialTrust() {}
  public static final String VERSION="GCP_FINANCIAL_TRUST_V1";
  public record Evidence(String countryCode,String domain,boolean testOnly) {}
  public record Declaration(String countryCode,String kind) {}
  public record Country(String countryCode,int creditRecords,int bankingRecords,String creditAccess,String bankingAccess,boolean declared,boolean continuingObligation,String assurance,boolean needsReview) {}
  public record Result(String methodology,String assessmentStatus,String comprehensiveIndexStatus,int countriesConsidered,int representedCountries,int countriesNeedingReview,int declaredObligationCountries,boolean testEvidence,List<Country> countries) {}
  private static final Set<String> ISO=Set.of(Locale.getISOCountries());
  private static String code(String s){if(s==null)return "";String c=s.trim().toUpperCase(Locale.ROOT);return ISO.contains(c)?c:"";}
  public static Result build(String origin,String destination,List<Declaration> declarations,List<Evidence> evidence,boolean testMode){
    Set<String> relevant=new TreeSet<>(), declared=new HashSet<>(), obligations=new HashSet<>();
    for(String c:List.of(code(origin),code(destination)))if(!c.isEmpty())relevant.add(c);
    for(var d:declarations){String c=code(d.countryCode());if(c.isEmpty())continue; relevant.add(c);declared.add(c);if("CONTINUING_OBLIGATION".equals(d.kind()))obligations.add(c);}
    for(var e:evidence){String c=code(e.countryCode());if(!c.isEmpty()&&("CREDIT".equals(e.domain())||"CASHFLOW".equals(e.domain())))relevant.add(c);}
    List<Country> rows=new ArrayList<>();int represented=0,review=0;
    boolean test=testMode||evidence.stream().anyMatch(Evidence::testOnly);
    for(String c:relevant){var records=evidence.stream().filter(e->c.equals(code(e.countryCode()))).toList();
      int credit=(int)records.stream().filter(e->"CREDIT".equals(e.domain())).count();int banking=(int)records.stream().filter(e->"CASHFLOW".equals(e.domain())).count();
      boolean has=credit+banking>0;if(has)represented++;
      boolean gap=credit==0||banking==0||obligations.contains(c);if(gap)review++;
      String ca=c.equals("IN")?"PROVIDER_TEST_ONLY":c.equals("US")?"SYNTHETIC_ONLY":"NOT_INTEGRATED";
      String ba=c.equals("US")?"SANDBOX_ONLY":c.equals("IN")?"INTEGRATION_PENDING":"NOT_INTEGRATED";
      rows.add(new Country(c,credit,banking,ca,ba,declared.contains(c),obligations.contains(c),!has?"NO_RECORDS":test?"TEST_ONLY":"ASSURANCE_NOT_ESTABLISHED",gap));
    }
    return new Result(VERSION,test?"DEMO_ONLY":"REVIEW_REQUIRED","WITHHELD",rows.size(),represented,review,obligations.size(),test,List.copyOf(rows));
  }
}
