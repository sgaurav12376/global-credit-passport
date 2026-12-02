package com.synergyresources.gcp.passport.plaid;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.*;

/** Aggregate candidates only. Never merges accounts, removes payments, or changes scoring. */
public final class Reconciliation {
  private Reconciliation() {}
  public static final String VERSION="GCP_RECONCILIATION_V1";
  public record Summary(String methodology,String currency,int maskOverlapGroups,int equalBalanceGroups,
      int distinctBalanceGroups,int unknownBalanceGroups,int transferCandidatePairs,
      BigDecimal candidateAmount,BigDecimal totalTransferIn,BigDecimal totalTransferOut,
      BigDecimal unmatchedTransferIn,BigDecimal unmatchedTransferOut,int ambiguousTransferRecords) {}
  private record Mask(String type,String subtype,String mask) {}
  private static String norm(String s){return s==null?"":s.trim().toUpperCase(Locale.ROOT);}
  private static boolean transfer(FinancialIntelligence.Transaction t){String d=norm(t.detail()),p=norm(t.primary());return t.amount().signum()<0?(p.equals("TRANSFER_IN")||d.startsWith("TRANSFER_IN_")):(p.equals("TRANSFER_OUT")||d.startsWith("TRANSFER_OUT_"));}
  static Summary analyze(String currency,List<FinancialIntelligence.Account> accounts,List<FinancialIntelligence.Transaction> eligible,YearMonth first,YearMonth last){
    Map<Mask,List<FinancialIntelligence.Account>> groups=new HashMap<>();
    for(var a:accounts)if(norm(a.mask()).matches("[0-9]{3,8}"))groups.computeIfAbsent(new Mask(norm(a.type()),norm(a.subtype()),norm(a.mask())),k->new ArrayList<>()).add(a);
    int overlap=0,equal=0,different=0,unknown=0;
    for(var g:groups.values())if(g.size()>1){overlap++;if(g.stream().anyMatch(a->a.current()==null))unknown++;else if(g.stream().allMatch(a->a.current().compareTo(g.get(0).current())==0))equal++;else different++;}
    var ts=eligible.stream().filter(t->first!=null&&last!=null&&YearMonth.from(t.date()).isAfter(first)&&YearMonth.from(t.date()).isBefore(last)&&t.amount().signum()!=0&&transfer(t)).toList();
    BigDecimal in=BigDecimal.ZERO,out=BigDecimal.ZERO,matched=BigDecimal.ZERO;
    Map<BigDecimal,List<Integer>> credits=new HashMap<>();
    for(int i=0;i<ts.size();i++){var t=ts.get(i);if(t.amount().signum()<0){in=in.add(t.amount().abs());credits.computeIfAbsent(t.amount().abs().stripTrailingZeros(),k->new ArrayList<>()).add(i);}else out=out.add(t.amount());}
    Map<Integer,List<Integer>> edges=new HashMap<>();
    for(int i=0;i<ts.size();i++){var a=ts.get(i);if(a.amount().signum()<=0)continue;for(int j:credits.getOrDefault(a.amount().stripTrailingZeros(),List.of())){var b=ts.get(j);if(Objects.equals(a.item(),b.item())&&Objects.equals(a.account(),b.account()))continue;if(Math.abs(ChronoUnit.DAYS.between(a.date(),b.date()))>3)continue;edges.computeIfAbsent(i,k->new ArrayList<>()).add(j);edges.computeIfAbsent(j,k->new ArrayList<>()).add(i);}}
    int pairs=0,ambiguous=0;
    for(var e:edges.entrySet()){int i=e.getKey();var neighbors=e.getValue();if(neighbors.size()!=1||edges.get(neighbors.get(0)).size()!=1){ambiguous++;continue;}if(ts.get(i).amount().signum()>0){pairs++;matched=matched.add(ts.get(i).amount());}}
    return new Summary(VERSION,currency,overlap,equal,different,unknown,pairs,matched,in,out,in.subtract(matched),out.subtract(matched),ambiguous);
  }
}
