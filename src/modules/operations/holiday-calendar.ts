export type CalendarHoliday={date:string;name:string};
const fixed=[
 ["01-01","Confraternização Universal"],["04-21","Tiradentes"],["05-01","Dia do Trabalho"],
 ["09-07","Independência do Brasil"],["10-12","Nossa Senhora Aparecida"],["11-02","Finados"],
 ["11-15","Proclamação da República"],["11-20","Dia de Zumbi e da Consciência Negra"],["12-25","Natal"],
] as const;
const cache=new Map<number,CalendarHoliday[]>();
export function easterDay(year:number){
 const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114;
 return new Date(Date.UTC(year,Math.floor(n/31)-1,n%31+1)).toISOString().slice(0,10);
}
export function shiftCalendarDay(day:string,offset:number){return new Date(+new Date(day+"T12:00Z")+offset*86400000).toISOString().slice(0,10);}
/** The national operational calendar already observed by task scheduling. Local closures are added separately. */
export function nationalOperationHolidays(year:number):readonly CalendarHoliday[]{
 let rows=cache.get(year);if(!rows){rows=[...fixed.map(([day,name])=>({date:`${year}-${day}`,name})),{date:shiftCalendarDay(easterDay(year),-2),name:"Paixão de Cristo"}].sort((a,b)=>a.date.localeCompare(b.date));cache.set(year,rows);}return rows;
}
export function nonWorkingCalendar(from:string,to:string,extra:readonly CalendarHoliday[]=[]){
 const names=new Map(extra.map(row=>[row.date,row.name]));
 for(let year=Number(from.slice(0,4));year<=Number(to.slice(0,4));year++)for(const row of nationalOperationHolidays(year))if(!names.has(row.date))names.set(row.date,row.name);
 const rows:CalendarHoliday[]=[];
 for(let day=from;day<=to;day=shiftCalendarDay(day,1)){const weekend=[0,6].includes(new Date(day+"T12:00Z").getUTCDay()),name=names.get(day);if(name||weekend)rows.push({date:day,name:name||(new Date(day+"T12:00Z").getUTCDay()===6?"Sábado":"Domingo")});}
 return rows;
}
