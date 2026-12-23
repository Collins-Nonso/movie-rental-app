import {test,expect} from '@playwright/test';
const user={id:'runtime-user',firstName:'Runtime',lastName:'Fixture',email:'admin@example.test',isActive:true};
const stats={ready:true,uptimeSeconds:90,requests:30,inFlight:1,aborted:0,averageDurationMs:12,maxDurationMs:45,statusClasses:{'2xx':26,'3xx':0,'4xx':3,'5xx':1,other:0},groups:[{group:'auth',requests:10,errors:0,averageDurationMs:8},{group:'movies',requests:20,errors:1,averageDurationMs:14}]};
async function login(page,role){
 let reads=0;await page.route('**/api/v1/**',async route=>{
   const path=new URL(route.request().url()).pathname.replace('/api/v1','');
   const ok=data=>route.fulfill({json:{success:true,data}});
   if(path==='/auth/login')return ok({accessToken:'mock-access',refreshToken:'mock-refresh',user:{...user,role}});
   if(path==='/auth/me')return ok({...user,role});
   if(path==='/admin/dashboard')return ok({customers:{total:1,active:1},movies:{total:1,published:1},rentals:{total:1,active:1},wallets:{totalBalanceKobo:0},payments:{},revenue:{},recentCustomers:[],recentTransactions:[]});
   if(path==='/admin/dashboard/customer-growth')return ok({growth:[]});
   if(path==='/monitoring'){reads++;return ok({...stats,requests:30+reads-1,ready:reads===1});}
   if(path==='/wallet/balance')return ok({balanceKobo:0,currency:'NGN',status:'active'});
   if(path==='/movies')return ok([]);
   if(path==='/rentals'||path==='/invoices')return ok({items:[],pagination:{total:0}});
   if(path==='/engagement/notifications')return ok({items:[],unreadCount:0});
   return route.fulfill({status:404,json:{success:false,message:'Not found'}});
 });
 await page.goto('/login');await page.getByLabel('Email address').fill(user.email);await page.getByLabel('Password',{exact:true}).fill('DevelopmentTest123!');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page).toHaveURL(role==='admin'?/\/admin\/dashboard$/:/\/customer$/);
 return ()=>reads;
}
test('administrator system health shows metrics and explicit refresh changes readiness',async({page})=>{
 await page.setViewportSize({width:390,height:844});const reads=await login(page,'admin');
 await page.getByRole('button',{name:'Open navigation'}).click();await page.getByRole('link',{name:'System health'}).click();
 await expect(page.getByText('Ready',{exact:true})).toBeVisible();await expect(page.getByRole('cell',{name:'movies',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Refresh',exact:true}).click();await expect(page.getByText('Unavailable',{exact:true})).toBeVisible();expect(reads()).toBe(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('system health redirects unauthenticated and customer users',async({page})=>{
 await page.goto('/admin/system-health');await expect(page).toHaveURL(/\/login$/);
 const reads=await login(page,'customer');await page.evaluate(()=>{history.pushState({},'', '/admin/system-health');window.dispatchEvent(new PopStateEvent('popstate'));});
 await expect(page).toHaveURL(/\/customer$/);expect(reads()).toBe(0);
});
