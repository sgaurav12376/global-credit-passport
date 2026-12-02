package com.synergyresources.gcp.passport.normalization;

import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class PlaidCashflowNormalizationAdapter
    implements NormalizationAdapter<JsonNode, GcpNormalized.CashflowDataset> {
  public String adapterId() { return "plaid-cashflow"; }
  public String adapterVersion() { return "1.6.0"; }

  public GcpNormalized.CashflowDataset normalize(JsonNode source, NormalizationContext context) {
    String currency = com.synergyresources.gcp.passport.plaid.PlaidCurrencyValidation
        .confirmedCurrency(1, 1, 0, source.path("currencyCode").asText(null));
    // New currency-aware snapshots with unavailable currency or incomplete history cannot supply monetary metrics.
    if (source.isObject() && source.has("currencyCode") && (currency == null || source.path("completeMonthsAnalyzed").asInt(0) < 2)) {
      var safe = ((com.fasterxml.jackson.databind.node.ObjectNode) source.deepCopy());
      for (String field : List.of("averageMonthlyDetectedIncome", "averageMonthlyOutflows",
          "averageMonthlyDebtPayments", "averageMonthlySustainableNetCashflow", "incomeStabilityPercent")) safe.remove(field);
      safe.putArray("monthlyCashflow");
      source = safe;
    }
    boolean v3 = "GCP_FINANCIAL_INTELLIGENCE_V3".equals(source.path("financialIntelligence").path("methodology").asText());
    if (v3) {
      var safe = ((com.fasterxml.jackson.databind.node.ObjectNode) source.deepCopy());
      for (String field : List.of("averageMonthlyDetectedIncome", "averageMonthlySustainableNetCashflow", "incomeStabilityPercent", "averageMonthlyObservedNetCashflow", "averageMonthlyInterestIncome")) safe.remove(field);
      // Legacy monthly records are not eligible income evidence either.
      safe.putArray("monthlyCashflow");
      source = safe;
    }
    List<String> fields = new ArrayList<>();
    add(fields, source, "analyzedTransactions");
    add(fields, source, "coverageStart");
    add(fields, source, "coverageEnd");
    add(fields, source, "averageMonthlyDetectedIncome");
    add(fields, source, "averageMonthlyOutflows");
    add(fields, source, "incomeStabilityPercent");
    int completeness = Math.min(100, Math.round(fields.size() * 100f / 6f));
    List<String> warnings = new ArrayList<>();
    if (v3) warnings.add("Income and sustainable capacity withheld: independent income corroboration not established; legacy recurrence and interest classifications are not eligible.");
    if (currency == null) warnings.add("Currency not confirmed; financial metrics withheld");
    Integer completeMonths = integer(source, "completeMonthsAnalyzed");
    if (completeMonths == null || completeMonths < 2) {
      warnings.add("Fewer than two complete months of cash-flow history are available");
      completeness = Math.min(completeness, 50);
    }
    return new GcpNormalized.CashflowDataset(
        "GCP_CASHFLOW_V1",
        new GcpNormalized.Provenance(
            context.countryCode(), context.provider(), context.sourceSystem(),
            context.providerReference(), context.consentVersion(), context.consentedAt(),
            context.retrievedAt(), context.documentSha256(), adapterId(), adapterVersion()
        ),
        new GcpNormalized.CashflowMetrics(
            integer(source, "institutionConnections"), integer(source, "depositoryAccounts"),
            integer(source, "analyzedTransactions"), date(source, "coverageStart"),
            date(source, "coverageEnd"), completeMonths,
            decimal(source, "averageMonthlyDetectedIncome"),
            decimal(source, "averageMonthlyOutflows"),
            decimal(source, "averageMonthlyDebtPayments"),
            decimal(source, "averageMonthlySustainableNetCashflow"),
            decimal(source, "incomeStabilityPercent")
        ),
        source.path("monthlyCashflow"),
        new GcpNormalized.DataQuality(completeness, List.copyOf(fields), List.copyOf(warnings)),
        currency, GcpNormalized.EvidenceEnvironment.UNKNOWN
    );
  }

  private void add(List<String> fields, JsonNode source, String field) {
    if (!source.path(field).isMissingNode() && !source.path(field).isNull()) fields.add(field);
  }
  private Integer integer(JsonNode node, String field) {
    return node.path(field).isNumber() ? node.path(field).intValue() : null;
  }
  private BigDecimal decimal(JsonNode node, String field) {
    return node.path(field).isNumber() ? node.path(field).decimalValue() : null;
  }
  private LocalDate date(JsonNode node, String field) {
    try { return LocalDate.parse(node.path(field).asText()); }
    catch (RuntimeException ignored) { return null; }
  }
}
