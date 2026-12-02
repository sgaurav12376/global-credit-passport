package com.synergyresources.gcp.passport.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;

/** Borrower declarations only. No provider lookup or identity assertion. */
public final class CountryHistory {
  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final Set<String> COUNTRIES = Set.of(Locale.getISOCountries());
  private static final Set<String> KINDS = Set.of("RESIDENCE", "EMPLOYMENT", "FINANCIAL_RELATIONSHIP", "CONTINUING_OBLIGATION");
  private CountryHistory() {}
  public record Entry(String countryCode, String kind, String startDate, String endDate) {}

  public static List<Entry> validate(List<Entry> entries) {
    if (entries == null || entries.size() > 50) throw new IllegalArgumentException("Provide up to 50 country history entries");
    var result = new LinkedHashSet<Entry>();
    LocalDate today = LocalDate.now(ZoneOffset.UTC);
    for (Entry e : entries) {
      if (e == null || e.countryCode() == null || e.kind() == null || e.startDate() == null)
        throw new IllegalArgumentException("Country, relationship and start date are required");
      String country = e.countryCode().trim().toUpperCase(Locale.ROOT);
      if (country.equals("UK")) country = "GB";
      if (!COUNTRIES.contains(country) || !KINDS.contains(e.kind())) throw new IllegalArgumentException("Invalid country or relationship");
      LocalDate start, end;
      try {
        start = LocalDate.parse(e.startDate());
        end = e.endDate() == null || e.endDate().isBlank() ? null : LocalDate.parse(e.endDate());
      } catch (RuntimeException ex) { throw new IllegalArgumentException("Invalid history date"); }
      if (start.isBefore(LocalDate.of(1900,1,1)) || start.isAfter(today) || (end != null && (end.isBefore(start) || end.isAfter(today))))
        throw new IllegalArgumentException("History dates must be chronological and not in the future");
      if (e.kind().equals("CONTINUING_OBLIGATION") && end != null) throw new IllegalArgumentException("Continuing obligations must have no end date");
      result.add(new Entry(country,e.kind(),start.toString(),end == null ? null : end.toString()));
    }
    return List.copyOf(result);
  }
  public static String encode(List<Entry> entries) {
    try { return MAPPER.writeValueAsString(validate(entries)); }
    catch (com.fasterxml.jackson.core.JsonProcessingException ex) { throw new IllegalStateException("Cannot save country history",ex); }
  }
  public static List<Entry> decode(String value) {
    if (value == null || value.isBlank()) return List.of();
    try { return validate(MAPPER.readValue(value,new TypeReference<List<Entry>>(){})); }
    catch (com.fasterxml.jackson.core.JsonProcessingException ex) { throw new IllegalStateException("Invalid stored country history",ex); }
  }
}
