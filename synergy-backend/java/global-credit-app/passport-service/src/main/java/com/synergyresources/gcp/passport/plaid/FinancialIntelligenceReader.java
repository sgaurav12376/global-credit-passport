package com.synergyresources.gcp.passport.plaid;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;

/** Called inside existing repeatable-read cashflow snapshot transaction. */
final class FinancialIntelligenceReader {
  private FinancialIntelligenceReader() {}
  static FinancialIntelligence.Result read(JdbcTemplate jdbc, UUID borrower, List<String> items) {
    List<Object> args=new ArrayList<>();args.add(borrower);
    String filter="";
    if(items!=null){if(items.isEmpty())throw new IllegalArgumentException("No scoped items");args.addAll(items);filter=" AND item_id IN ("+String.join(",",Collections.nCopies(items.size(),"?"))+")";}
    var accounts=jdbc.query("SELECT item_id,account_id,account_type,account_subtype,mask,currency_code,current_balance,available_balance,credit_limit FROM plaid_accounts WHERE borrower_id = ?"+filter,
      (rs,n)->new FinancialIntelligence.Account(rs.getString("item_id"),rs.getString("account_id"),rs.getString("account_type"),rs.getString("account_subtype"),rs.getString("mask"),rs.getString("currency_code"),rs.getBigDecimal("current_balance"),rs.getBigDecimal("available_balance"),rs.getBigDecimal("credit_limit")),args.toArray());
    var transactions=jdbc.query("SELECT item_id,account_id,transaction_date,currency_code,amount,pending,personal_category_primary,personal_category_detail,COALESCE(NULLIF(TRIM(merchant_name), ''), NULLIF(TRIM(transaction_name), '')) AS merchant_name FROM plaid_transactions WHERE borrower_id = ? AND active"+filter,
      (rs,n)->new FinancialIntelligence.Transaction(rs.getString("item_id"),rs.getString("account_id"),rs.getObject("transaction_date",java.time.LocalDate.class),rs.getString("currency_code"),rs.getBigDecimal("amount"),rs.getBoolean("pending"),rs.getString("personal_category_primary"),rs.getString("personal_category_detail"),rs.getString("merchant_name")),args.toArray());
    return FinancialIntelligence.analyze(accounts,transactions);
  }
}
