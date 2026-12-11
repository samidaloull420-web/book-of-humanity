import {readBookReceiver} from "./book-receiver.mjs";
import {humanityCampaignPrice} from "./campaign-pricing.mjs";

const text=(value,min,max)=>typeof value==="string"&&value.trim().length>=min&&value.length<=max;
export function bookReleaseState(env={},now=Date.now()){
 const pricing=humanityCampaignPrice(env.HUMANITY_CAMPAIGN_START_UTC,now);
 const termsReady=/^[a-zA-Z0-9._-]{1,64}$/.test(env.HUMANITY_TERMS_VERSION||"")&&
  [env.HUMANITY_FINAL_TERMS_AR,env.HUMANITY_FINAL_TERMS_EN].every(t=>text(t,300,24000));
 const receiver=readBookReceiver(env);
 // Operator recording of approved terms and verified fulfillment, not a claim of regulatory approval.
 const servicesReady=!!(env.DB&&typeof env.BROWSER?.quickAction==="function"&&env.TRON_GRID_API_KEY&&env.RESEND_API_KEY&&env.TURNSTILE_SECRET_KEY&&text(env.HUMANITY_REGISTRATION_SECRET,32,1024));
 const serviceOpen=env.HUMANITY_BOOK_SERVICE==="approved-retain-paid-order-service"&&!!receiver&&servicesReady&&env.HUMANITY_BOOK_VERIFIED_RECEIVER===receiver.address;
 const checkoutOpen=serviceOpen&&termsReady&&pricing.state==="scheduled-preview"&&
  env.HUMANITY_BOOK_SALES==="approved-open-book-sales"&&env.HUMANITY_MERCHANT_APPROVAL==="verified-merchant-and-withdrawal"&&
  env.HUMANITY_BOOK_VERIFIED_RECEIVER===receiver?.address;
 return {checkoutOpen,serviceOpen,pricing:{...pricing,paymentEnabled:checkoutOpen}};
}
