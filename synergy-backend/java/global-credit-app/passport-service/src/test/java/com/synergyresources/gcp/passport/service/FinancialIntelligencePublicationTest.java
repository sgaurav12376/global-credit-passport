package com.synergyresources.gcp.passport.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.synergyresources.gcp.passport.plaid.FinancialIntelligence;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class FinancialIntelligencePublicationTest {
  private final ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();
  @Test void aggregateExcludesInputIdentifiersAndMerchant() {
    var account = new FinancialIntelligence.Account("private-item", "private-account", "depository", "checking", "987654", "USD", BigDecimal.TEN, null, null);
    var transaction = new FinancialIntelligence.Transaction("private-item", "private-account", LocalDate.of(2026,1,1), "USD", BigDecimal.TEN, false, "FOOD_AND_DRINK", "", "private-merchant");
    var result = FinancialIntelligence.analyze(List.of(account),List.of(transaction));
    var safe = FinancialIntelligencePublication.from(mapper,mapper.valueToTree(result));
    assertNotNull(safe); assertEquals(FinancialIntelligence.VERSION,safe.path("methodology").asText());
    assertFalse(safe.toString().contains("private-item")); assertFalse(safe.toString().contains("private-account"));
    assertFalse(safe.toString().contains("private-merchant")); assertFalse(safe.toString().contains("987654"));
  }
  @Test void preservesHistoricalV1Projection(){
    ObjectNode old=mapper.valueToTree(FinancialIntelligence.analyze(List.of(),List.of()));
    old.put("methodology","GCP_FINANCIAL_INTELLIGENCE_V1");
    assertEquals(old,FinancialIntelligencePublication.from(mapper,old));
  }
  @Test void rejectsUnknownPayloadFieldAndLegacyMissingField() {
    ObjectNode raw = mapper.valueToTree(FinancialIntelligence.analyze(List.of(),List.of()));
    raw.put("rawTransaction", "secret");
    assertNull(FinancialIntelligencePublication.from(mapper,raw));
    assertNull(FinancialIntelligencePublication.from(mapper,mapper.createObjectNode().path("financialIntelligence")));
  }
}
