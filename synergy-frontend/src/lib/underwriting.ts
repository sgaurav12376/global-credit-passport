export type UnderwritingReview = {
 methodology:string;status:string;assurance:string;affordability:string;
 observedIndex:number|null;availableEvidenceReadiness:number|null;bureauConsistency:number|null;
 countriesConsidered:number|null;countriesRepresented:number|null;countriesNeedingReview:number|null;declaredObligationCountries:number|null;
 cashflow:{currency:string;observedMonths:number;probableMonthlyIncome:number|null;monthlyOtherCredits:number|null;monthlyOutflows:number|null;monthlyObservedRepayments:number|null;monthlyNetExcludingTransfers:number|null;transfersIn:number|null;transfersOut:number|null;missingMonths:number;possibleOverlapRecords:number;missingMasks:number;borrowingRecords:number;balancesSupplied:number;invalidTransactions:number}[];
 actions:string[];
};
