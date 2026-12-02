package com.synergyresources.gcp.passport.service;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.synergyresources.gcp.passport.plaid.FinancialIntelligence;

/** Explicit typed aggregate projection for both publication and authorized reports. */
final class FinancialIntelligencePublication {
  private FinancialIntelligencePublication() {}
  static JsonNode from(ObjectMapper mapper, JsonNode raw) {
    if (!raw.isObject() || !FinancialIntelligence.supportedVersion(raw.path("methodology").asText())
        || !raw.path("currencies").isArray()) return null;
    try {
      var safe = mapper.readerFor(FinancialIntelligence.Result.class)
          .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
          .with(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
          .<FinancialIntelligence.Result>readValue(raw.traverse(mapper));
      if (safe.currencies() == null || safe.currencies().stream().anyMatch(p -> p == null || p.currency() == null
          || p.accounts() == null || p.months() == null || p.incoming() == null || p.outgoing() == null)) return null;
      com.fasterxml.jackson.databind.node.ObjectNode result = mapper.valueToTree(safe);
      if (!raw.hasNonNull("reconciliation")) result.remove("reconciliation");
      return result;
    } catch (java.io.IOException | IllegalArgumentException invalid) {
      return null;
    }
  }
}
