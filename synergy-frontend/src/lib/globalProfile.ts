export type FinancialTrust = {methodology:string;assessmentStatus:string;comprehensiveIndexStatus:string;countriesConsidered:number;representedCountries:number;countriesNeedingReview:number;declaredObligationCountries:number;testEvidence:boolean;countries?:{countryCode:string;creditRecords:number;bankingRecords:number;creditAccess:string;bankingAccess:string;declared:boolean;continuingObligation:boolean;assurance:string;needsReview:boolean}[]};
export type CountryHistoryEntry = {countryCode:string;kind:string;startDate:string;endDate:string|null};
export type GlobalProfile = {methodology:string;status:string;index:number|null;availableWeight:number;contributingCountries:number;
 countries:{countryCode:string;creditRecords:number;cashflowRecords:number}[];
 factors:{key:string;label:string;weight:number;score:number|null;contributions:{countryCode:string;score:number;provider:string;sourceSystem:string;evidenceStatus:string}[]}[]};
export const historyKinds = {RESIDENCE:'Residence',EMPLOYMENT:'Employment',FINANCIAL_RELATIONSHIP:'Financial relationship',CONTINUING_OBLIGATION:'Continuing obligation'};
export function regionName(code:string){try{return new Intl.DisplayNames(['en'],{type:'region'}).of(code)||code}catch{return code}}
