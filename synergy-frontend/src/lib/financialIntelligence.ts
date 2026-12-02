import type {ReconciliationSummary} from "./assurance";
export type FinancialIntelligence = {
  reconciliation?:ReconciliationSummary[];
  methodology:string; unconfirmedCurrencyAccounts:number; unassignedTransactionsExcluded:number;
  currencies:{currency:string; accounts:{records:number; borrowingRecords:number;depositRecords:number;investmentRecords:number;otherRecords:number;potentialOverlapRecords:number;missingMaskRecords:number;debtBalancesAvailable:number;reportedDebtBalanceSum?:number|null;depositBalancesAvailable:number;reportedDepositBalanceSum?:number|null;availableDepositBalancesAvailable:number;reportedAvailableDepositSum?:number|null;creditLimitsAvailable:number;reportedCreditLimitSum?:number|null};
    months:{month:string;interiorMonth:boolean;transactions:number;identifiedIncome:number;otherCredits:number;outflows:number;debtPayments:number;transferIn:number;transferOut:number;netActivityExcludingTransfers:number}[];
    interiorMonthsObserved:number;interiorMonthsMissing:number;pendingExcluded:number;invalidExcluded:number;recurringCreditCandidates:number;recurringDebitCandidates:number;negativeNetInteriorMonths:number;incoming:{name:string;amount:number;count:number}[];outgoing:{name:string;amount:number;count:number}[];}[];
};
