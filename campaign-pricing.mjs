export function humanityCampaignPrice(startUTC,now=Date.now()){
 const durationDays=30,dayMs=86400000;
 const base={currency:"USDT",network:"TRC20",durationDays,firstDayUSDT:10,lastDayUSDT:39,paymentEnabled:false};
 if(typeof startUTC!=="string"||!/^\d{4}-\d{2}-\d{2}T00:00:00Z$/.test(startUTC)||!Number.isFinite(now))return {...base,state:"unscheduled",startUTC:null,endUTC:null,day:null,priceUSDT:null,nextChangeUTC:null};
 const start=Date.parse(startUTC);
 if(!Number.isFinite(start)||new Date(start).toISOString()!==startUTC.replace("Z",".000Z"))return {...base,state:"unscheduled",startUTC:null,endUTC:null,day:null,priceUSDT:null,nextChangeUTC:null};
 const end=start+durationDays*dayMs,dates={startUTC,endUTC:new Date(end).toISOString()};
 if(now<start)return {...base,...dates,state:"upcoming",day:null,priceUSDT:null,nextChangeUTC:startUTC};
 if(now>=end)return {...base,...dates,state:"ended",day:null,priceUSDT:null,nextChangeUTC:null};
 const day=1+Math.floor((now-start)/dayMs);
 return {...base,...dates,state:"scheduled-preview",day,priceUSDT:day+9,amountMicrousd:(day+9)*1000000,nextChangeUTC:new Date(start+day*dayMs).toISOString()};
}
