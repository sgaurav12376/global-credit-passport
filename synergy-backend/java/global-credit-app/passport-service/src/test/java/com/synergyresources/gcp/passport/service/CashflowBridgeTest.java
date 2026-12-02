package com.synergyresources.gcp.passport.service;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class CashflowBridgeTest {
 final ObjectMapper m=new ObjectMapper();
 @Test void bridgeMatchesArithmetic()throws Exception{
 var raw=m.readTree("""
 {"currencyCode":"USD","averageMonthlyDetectedIncome":1000,"averageMonthlyInterestIncome":8.44,"averageMonthlyOutflows":284.92,"averageMonthlySustainableNetCashflow":723.52,"monthlyCashflow":[{"month":"2026-04-01","completeMonth":true},{"month":[2026,5,1],"completeMonth":true}]}
 """);var fi=m.readTree("""
 {"methodology":"GCP_FINANCIAL_INTELLIGENCE_V2","currencies":[{"currency":"USD","months":[{"month":"2026-04","interiorMonth":true,"identifiedIncome":1000,"otherCredits":0,"outflows":284.92},{"month":"2026-05","interiorMonth":true,"identifiedIncome":1000,"otherCredits":0,"outflows":284.92}]}]}
 """);var r=CashflowBridge.build(m,raw,fi);assertNotNull(r);assertEquals(0,r.path("difference").decimalValue().compareTo(new java.math.BigDecimal("8.44")));assertEquals(0,r.path("roundingResidual").decimalValue().signum());assertNotNull(CashflowBridge.lenderView(m,r));
 ((com.fasterxml.jackson.databind.node.ObjectNode)fi.path("currencies").get(0).path("months").get(1)).put("month","2026-06");assertNull(CashflowBridge.build(m,raw,fi));
 }
}
