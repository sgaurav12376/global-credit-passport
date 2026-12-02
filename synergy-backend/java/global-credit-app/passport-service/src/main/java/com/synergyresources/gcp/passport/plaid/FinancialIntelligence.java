package com.synergyresources.gcp.passport.plaid;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.*;
import java.util.function.Predicate;

/** Supplemental analytics only. No scoring inputs, raw identifiers or merchant data in output. */
public final class FinancialIntelligence {
  private FinancialIntelligence() {}
  public static final String VERSION = "GCP_FINANCIAL_INTELLIGENCE_V3";
  public static boolean supportedVersion(String version){return VERSION.equals(version)||"GCP_FINANCIAL_INTELLIGENCE_V2".equals(version)||"GCP_FINANCIAL_INTELLIGENCE_V1".equals(version);}
  public record Account(String item, String id, String type, String subtype, String mask,
      String currency, BigDecimal current, BigDecimal available, BigDecimal limit) {}
  public record Transaction(String item, String account, LocalDate date, String currency,
      BigDecimal amount, boolean pending, String primary, String detail, String merchant) {}
  public record Category(String name, BigDecimal amount, int count) {}
  public record Month(String month, boolean interiorMonth, int transactions, BigDecimal identifiedIncome,
      BigDecimal otherCredits, BigDecimal outflows, BigDecimal debtPayments, BigDecimal transferIn,
      BigDecimal transferOut, BigDecimal netActivityExcludingTransfers) {}
  public record Accounts(int records, int borrowingRecords, int depositRecords, int investmentRecords,
      int otherRecords, int potentialOverlapRecords, int missingMaskRecords,
      int debtBalancesAvailable, BigDecimal reportedDebtBalanceSum,
      int depositBalancesAvailable, BigDecimal reportedDepositBalanceSum,
      int availableDepositBalancesAvailable, BigDecimal reportedAvailableDepositSum,
      int creditLimitsAvailable, BigDecimal reportedCreditLimitSum) {}
  public record CurrencyProfile(String currency, Accounts accounts, List<Month> months,
      int interiorMonthsObserved, int interiorMonthsMissing, int pendingExcluded, int invalidExcluded,
      int recurringCreditCandidates, int recurringDebitCandidates, int negativeNetInteriorMonths,
      List<Category> incoming, List<Category> outgoing) {}
  public record Result(String methodology, int unconfirmedCurrencyAccounts,
      int unassignedTransactionsExcluded, List<CurrencyProfile> currencies, List<Reconciliation.Summary> reconciliation) {
    public Result(String methodology,int unconfirmedCurrencyAccounts,int unassignedTransactionsExcluded,List<CurrencyProfile> currencies){this(methodology,unconfirmedCurrencyAccounts,unassignedTransactionsExcluded,currencies,null);}
  }
  private record Key(String item, String id) {}
  private record Overlap(String type, String subtype, String mask) {}
  private record Recurring(Key account, String merchant, boolean credit) {}
  private static final BigDecimal ZERO=BigDecimal.ZERO;
  private static String text(String x) {return x==null?"":x.trim().toUpperCase(Locale.ROOT);}
  private static String currency(String x) {
    try {var c=Currency.getInstance(text(x));return c.getDefaultFractionDigits()>=0?c.getCurrencyCode():null;}
    catch(IllegalArgumentException e){return null;}
  }
  private static boolean debt(Account a){return Set.of("CREDIT","LOAN").contains(text(a.type()));}
  private static boolean deposit(Account a){return "DEPOSITORY".equals(text(a.type()));}
  private static boolean investment(Account a){return "INVESTMENT".equals(text(a.type()));}
  private static boolean knownMask(Account a){return text(a.mask()).matches("[0-9]{3,8}");}
  private static boolean nonnegative(BigDecimal n){return n!=null && n.signum()>=0;}
  private static BigDecimal total(List<Account> rows,java.util.function.Function<Account,BigDecimal> f,boolean permitted,boolean signed){
    if(!permitted||rows.isEmpty())return null;
    BigDecimal n=ZERO;
    for(Account a:rows){BigDecimal v=f.apply(a);if(v==null||(!signed&&v.signum()<0))return null;n=n.add(v);}
    return n;
  }
  private static Accounts accounts(List<Account> rows){
    Map<Overlap,List<Account>> matches=new HashMap<>();
    for(Account a:rows)if(knownMask(a))matches.computeIfAbsent(new Overlap(text(a.type()),text(a.subtype()),text(a.mask())),k->new ArrayList<>()).add(a);
    // A similar mask/type is only a review candidate; never merge records automatically.
    Set<Key> overlap=new HashSet<>();
    for(List<Account> candidates:matches.values())if(candidates.size()>1)for(Account a:candidates)overlap.add(new Key(a.item(),a.id()));
    int missing=(int)rows.stream().filter(a->!knownMask(a)).count();
    boolean sumsAllowed=overlap.isEmpty()&&missing==0;
    var debts=rows.stream().filter(FinancialIntelligence::debt).toList();
    var deposits=rows.stream().filter(FinancialIntelligence::deposit).toList();
    var credit=rows.stream().filter(a->"CREDIT".equals(text(a.type()))).toList();
    int investments=(int)rows.stream().filter(FinancialIntelligence::investment).count();
    return new Accounts(rows.size(),debts.size(),deposits.size(),investments,rows.size()-debts.size()-deposits.size()-investments,
      overlap.size(),missing,(int)debts.stream().filter(a->nonnegative(a.current())).count(),total(debts,Account::current,sumsAllowed,false),
      (int)deposits.stream().filter(a->a.current()!=null).count(),total(deposits,Account::current,sumsAllowed,true),
      (int)deposits.stream().filter(a->a.available()!=null).count(),total(deposits,Account::available,sumsAllowed,true),
      (int)credit.stream().filter(a->nonnegative(a.limit())).count(),total(credit,Account::limit,sumsAllowed,false));
  }
  private static String classify(Transaction t){
    String p=text(t.primary()),d=text(t.detail());
    if(t.amount().signum()<0){
      if(p.equals("TRANSFER_IN")||d.startsWith("TRANSFER_IN_"))return "Transfer in";
      if(d.contains("REFUND")||d.contains("REVERSAL"))return "Refund / reversal";
      if(p.equals("INCOME")&&d.equals("INCOME_WAGES"))return "Wages";
      if(p.equals("INCOME")&&d.equals("INCOME_INTEREST_EARNED"))return "Interest";
      if(p.equals("INCOME"))return "Other identified income";
      return "Other credits";
    }
    if(d.startsWith("TRANSFER_OUT_"))return "Transfer out";
    return switch(p){
      case "TRANSFER_OUT" -> "Transfer out";
      case "LOAN_PAYMENTS" -> "Debt payments";
      case "RENT_AND_UTILITIES" -> "Housing and utilities";
      case "FOOD_AND_DRINK", "GROCERIES" -> "Food";
      case "TRANSPORTATION", "TRAVEL" -> "Transport and travel";
      case "MEDICAL" -> "Health";
      case "GENERAL_MERCHANDISE", "ENTERTAINMENT", "PERSONAL_CARE" -> "Shopping and personal";
      case "BANK_FEES" -> "Bank fees";
      default -> "Other outflows";
    };
  }
  private static boolean income(String c){return c.equals("Wages");}
  private static Recurring creditKey(Transaction t){
    return new Recurring(new Key(t.item(),t.account()),text(t.merchant()).replaceAll("\\s+"," "),true);
  }
  private static boolean candidate(Transaction t){
    String key=text(t.merchant()),detail=text(t.detail()),primary=text(t.primary());
    return t.amount().signum()<0 && classify(t).equals("Other credits")
      && !key.isBlank() && !key.equals("UNKNOWN") && !key.equals("N/A")
      && !detail.startsWith("TRANSFER_") && !primary.startsWith("TRANSFER_")
      && java.util.stream.Stream.of("TRANSFER","REFUND","REVERSAL","VENMO","ZELLE","PAYPAL","CASH APP","INTEREST","INTRST","LOAN","CREDIT CARD","DEPOSIT","CASH","REIMBURS","INVEST","BROKER","DIVIDEND","TAX","GIFT","ATM").noneMatch(key::contains);
  }
  // Conservative USD-only heuristic, per account and source name, not verified wages.
  private static Set<Recurring> probableIncome(List<Transaction> rows,YearMonth first,YearMonth last,String currency){
    if(!"USD".equals(currency)||first==null||last==null)return Set.of();
    Map<Recurring,Map<YearMonth,BigDecimal>> groups=new HashMap<>();
    for(Transaction t:rows){YearMonth m=YearMonth.from(t.date());
      if(m.isAfter(first)&&m.isBefore(last)&&candidate(t))groups.computeIfAbsent(creditKey(t),k->new TreeMap<>()).merge(m,t.amount().abs(),BigDecimal::add);
    }
    Set<Recurring> result=new HashSet<>();
    for(var g:groups.entrySet()){
      var monthly=g.getValue();if(monthly.size()<3)continue;
      var dates=new ArrayList<>(monthly.keySet());
      if(java.time.temporal.ChronoUnit.MONTHS.between(dates.get(0),dates.get(dates.size()-1))!=dates.size()-1)continue;
      double mean=monthly.values().stream().mapToDouble(BigDecimal::doubleValue).average().orElse(0);
      if(!Double.isFinite(mean)||mean<200)continue;
      double variance=monthly.values().stream().mapToDouble(v->Math.pow(v.doubleValue()-mean,2)).average().orElse(Double.POSITIVE_INFINITY);
      if(Math.sqrt(variance)/mean<=0.20)result.add(g.getKey());
    }
    return result;
  }
  private static final class Bucket{
    BigDecimal amount=ZERO;int count;
    void add(BigDecimal n){amount=amount.add(n);count++;}
  }
  private static List<Category> categories(Map<String,Bucket> m){return m.entrySet().stream().map(e->new Category(e.getKey(),e.getValue().amount,e.getValue().count)).toList();}
  public static Result analyze(List<Account> input,List<Transaction> transactions){
    Map<Key,Account> byKey=new HashMap<>();
    for(Account a:input){Key k=new Key(a.item(),a.id());if(byKey.putIfAbsent(k,a)!=null)throw new IllegalArgumentException("Duplicate scoped account key");}
    Map<String,List<Account>> groups=new TreeMap<>(); int unknown=0,unassigned=0;
    for(Account a:input){String c=currency(a.currency());if(c==null)unknown++;else groups.computeIfAbsent(c,k->new ArrayList<>()).add(a);}
    Map<String,List<Transaction>> eligible=new HashMap<>();Map<String,Integer> pending=new HashMap<>(),invalid=new HashMap<>();
    for(Transaction t:transactions){Account a=byKey.get(new Key(t.item(),t.account()));String c=a==null?null:currency(a.currency());
      if(c==null||a==null){unassigned++;continue;} if(!deposit(a))continue;
      if(t.pending()){pending.merge(c,1,Integer::sum);continue;}
      if(t.amount()==null||t.date()==null||!c.equals(currency(t.currency()))){invalid.merge(c,1,Integer::sum);continue;}
      eligible.computeIfAbsent(c,k->new ArrayList<>()).add(t);
    }
    List<CurrencyProfile> result=new ArrayList<>();
    List<Reconciliation.Summary> reconciliation=new ArrayList<>();
    for(var entry:groups.entrySet()){
      String c=entry.getKey();var list=eligible.getOrDefault(c,List.of());var byMonth=new TreeMap<YearMonth,List<Transaction>>();
      for(Transaction t:list)byMonth.computeIfAbsent(YearMonth.from(t.date()),k->new ArrayList<>()).add(t);
      YearMonth first=byMonth.isEmpty()?null:byMonth.firstKey(),last=byMonth.isEmpty()?null:byMonth.lastKey();
      Set<Recurring> probable=probableIncome(list,first,last,c);
      reconciliation.add(Reconciliation.analyze(c,entry.getValue(),list,first,last));
      List<Month> months=new ArrayList<>();var in=new TreeMap<String,Bucket>();var out=new TreeMap<String,Bucket>();
      Map<Recurring,Set<YearMonth>> recurring=new HashMap<>();int interiors=0,negative=0;
      for(var me:byMonth.entrySet()){
        YearMonth month=me.getKey();boolean interior=month.isAfter(first)&&month.isBefore(last);
        if(interior)interiors++;
        BigDecimal inc=ZERO,other=ZERO,spent=ZERO,paid=ZERO,tin=ZERO,tout=ZERO;
        for(Transaction t:me.getValue()){
          if(t.amount().signum()==0)continue;
          String cat=classify(t);if(interior&&candidate(t)&&probable.contains(creditKey(t)))cat="Unclassified recurring credits";BigDecimal amount=t.amount().abs();boolean credit=t.amount().signum()<0;
          if(interior){
            String bucket=cat.equals("Transfer in")&&IncomeEvidence.interestHint(t.merchant(),t.detail())?"Transfer in - interest classification conflict":cat;
            (credit?in:out).computeIfAbsent(bucket,k->new Bucket()).add(amount);
          }
          if(credit){if(cat.equals("Transfer in"))tin=tin.add(amount);else if(income(cat))inc=inc.add(amount);else other=other.add(amount);}
          else if(cat.equals("Transfer out"))tout=tout.add(amount);else {spent=spent.add(amount);if(cat.equals("Debt payments"))paid=paid.add(amount);}
          if(interior&&!text(t.merchant()).isEmpty()&&!cat.startsWith("Transfer")&&!cat.equals("Refund / reversal"))
            recurring.computeIfAbsent(new Recurring(new Key(t.item(),t.account()),text(t.merchant()),credit),k->new HashSet<>()).add(month);
        }
        BigDecimal net=inc.add(other).subtract(spent);if(interior&&net.signum()<0)negative++;
        months.add(new Month(month.toString(),interior,me.getValue().size(),inc,other,spent,paid,tin,tout,net));
      }
      int expected=first==null?0:(int)Math.max(0,java.time.temporal.ChronoUnit.MONTHS.between(first,last)-1);
      int recurringIn=0,recurringOut=0;for(var r:recurring.entrySet())if(r.getValue().size()>=3){if(r.getKey().credit())recurringIn++;else recurringOut++;}
      result.add(new CurrencyProfile(c,accounts(entry.getValue()),List.copyOf(months),interiors,Math.max(0,expected-interiors),pending.getOrDefault(c,0),invalid.getOrDefault(c,0),recurringIn,recurringOut,negative,categories(in),categories(out)));
    }
    return new Result(VERSION,unknown,unassigned,List.copyOf(result),List.copyOf(reconciliation));
  }
}
