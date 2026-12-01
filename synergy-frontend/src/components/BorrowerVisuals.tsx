export function FinanceIcon({name}: {name:string}) {
 const paths: Record<string,string> = {
 overview:'M3 10 12 3l9 7v10h-6v-7H9v7H3z',
 financial:'M3 5h17v14H3z M3 9h17 M15 14h2',
 score:'M4 20h16 M6 16v-5 M12 16V5 M18 16V9',
 sharing:'M3 9 12 3l9 6z M5 10v8 M10 10v8 M14 10v8 M19 10v8 M3 21h18',
 credit:'M4 20h16 M6 16v-5 M12 16V5 M18 16V9',
 banking:'M3 8h17 M16 4l4 4-4 4 M21 16H4 M8 12l-4 4 4 4',
 audit:'M12 3l8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6z M8 12l3 3 5-6',
 loans:'M3 5h18v14H3z M3 10h18 M6 15h4',
 assets:'M4 12a8 8 0 0 1 8-8h5l2 4 2 2v6h-3l-1 4h-3v-3H9v3H6l-1-4H3v-4z M14 9h2',
 other:'M5 12h1 M11 12h1 M17 12h1'
 };
 return <svg className="bh-finance-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] || paths.other}/></svg>;
}
export function ProfileRing({value}: {value?: number|null}) {
 const available = typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
 return <div className="bh-profile-ring" role="img" aria-label={available ? `Financial profile index ${value} out of 100` : 'Financial profile index unavailable'}><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43" fill="none" stroke="#dce6ef" strokeWidth="7"/>{available && <circle cx="50" cy="50" r="43" fill="none" stroke="#126abd" strokeWidth="7" pathLength="100" strokeDasharray={`${value} 100`} strokeLinecap="round" transform="rotate(-90 50 50)"/>}</svg><span><b>{available ? value : '—'}</b><small>{available ? '/100' : 'Unavailable'}</small></span></div>;
}
