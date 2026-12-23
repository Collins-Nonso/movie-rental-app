import {test,expect} from '@playwright/test';
const user={id:'123456789012345678901234',firstName:'Casey',lastName:'Morgan',email:'customer@example.test',isActive:true};
const now='2026-12-23T10:00:00Z',reviewId=user.id+':'+user.id;
async function setup(page,role='admin',{paused=false}={}){
  let settings={supportEmail:'',supportHours:'',supportEnabled:!paused,reviewsEnabled:true,revision:0},announcements=[],reviews=[{_id:reviewId,movie:{title:'Evening Adventure'},rating:5,comment:'Test review',hidden:false,moderationRevision:1,updatedAt:now}],tickets=[],read=false;
  const writes=[],list=items=>({items,page:1,hasNext:false});
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname.replace('/api/v1',''),method=req.method(),body=req.postData()?req.postDataJSON():null;
    const ok=data=>route.fulfill({json:{success:true,data}});
    if(path==='/auth/login')return ok({accessToken:'mock-access',refreshToken:'mock-refresh',user:{...user,role}});
    if(path==='/auth/me')return ok({...user,role});
    if(path==='/admin/dashboard')return ok({customers:{total:1,active:1},movies:{total:1,published:1},rentals:{total:1,active:1},wallets:{totalBalanceKobo:0},payments:{},revenue:{},recentCustomers:[],recentTransactions:[]});
    if(path==='/admin/dashboard/customer-growth')return ok({growth:[]});
    if(path==='/wallet/balance')return ok({balanceKobo:0,currency:'NGN',status:'active'});
    if(path==='/movies')return ok([]);
    if(path==='/rentals'||path==='/invoices')return ok(list([]));
    if(path==='/operations/settings')return ok(settings);
    if(path==='/operations/admin/settings'&&method==='PUT'){writes.push({path,body});const {reason,...data}=body;settings={...data,revision:data.revision+1};return ok(settings);}
    if(path==='/operations/admin/announcements'&&method==='GET')return ok(list(announcements));
    if(path==='/operations/admin/announcements'&&method==='POST'){writes.push({path,body});announcements=[{...body,_id:body.requestId,createdAt:now,expiresAt:'2099-01-01T00:00:00Z'}];return ok({id:body.requestId});}
    if(path.endsWith('/archive')){writes.push({path,body});announcements[0].archivedAt=now;return ok({archived:true});}
    if(path==='/operations/admin/reviews')return ok(list(reviews));
    if(path.endsWith('/moderation')){writes.push({path,body});reviews[0]={...reviews[0],hidden:body.hidden,moderationRevision:body.revision+1,moderationReason:body.reason};return ok({hidden:body.hidden,revision:body.revision+1});}
    if(path==='/operations/tickets'&&method==='POST'){writes.push({path,body});tickets=[{_id:body.requestId,subject:body.subject,category:body.category,status:'open',revision:0,messages:[{role:'customer',at:now,text:body.message}],createdAt:now,updatedAt:now}];return ok(tickets[0]);}
    if(path==='/operations/admin/tickets'&&tickets.length===0)tickets=[{_id:user.id,user:user.id,subject:'Playback assistance',category:'streaming',status:'open',revision:0,messages:[{role:'customer',at:now,text:'Please help'}],createdAt:now,updatedAt:now}];
    if(path==='/operations/tickets'||path==='/operations/admin/tickets')return ok(list(tickets));
    if(path.endsWith('/replies')){writes.push({path,body});tickets[0].revision++;tickets[0].messages.push({role,at:now,text:body.message});return ok(tickets[0]);}
    if(path.endsWith('/status')&&path.includes('/operations/admin/tickets/')){writes.push({path,body});tickets[0].revision++;tickets[0].status=body.status;return ok(tickets[0]);}
    if(path.startsWith('/operations/tickets/')||path.startsWith('/operations/admin/tickets/'))return ok(tickets[0]);
    const feed=()=>({items:[{key:'announcement:'+user.id,title:'Store update',detail:'New films available',path:null,at:now,read}],unreadCount:read?0:1});
    if(path==='/engagement/notifications')return ok(feed());
    if(path==='/engagement/notifications/read'){writes.push({path,body});read=true;return ok(feed());}
    return route.fulfill({status:404,json:{success:false,message:'Not found'}});
  });
  await page.goto('/login');await page.getByLabel('Email address').fill(user.email);await page.getByLabel('Password',{exact:true}).fill('DevelopmentTest123!');await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(role==='admin'?/\/admin\/dashboard$/:/\/customer$/);
  return writes;
}
test('admin saves versioned operational settings with explicit reason',async({page})=>{
 const writes=await setup(page);await page.getByRole('link',{name:'System settings',exact:true}).click();
 await page.getByLabel('Support email (optional)').fill('help@example.test');
 await page.getByLabel('Allow new support tickets').uncheck();
 await page.getByLabel('Reason (required)').fill('Scheduled maintenance');
 await page.getByRole('button',{name:'Save settings'}).click();
 await expect(page.getByText('Revision 1')).toBeVisible();
 expect(writes[0].body).toMatchObject({supportEmail:'help@example.test',supportEnabled:false,revision:0,reason:'Scheduled maintenance'});
});
test('admin publishes and archives an announcement',async({page})=>{
 const writes=await setup(page);await page.getByRole('link',{name:'Announcements',exact:true}).click();
 await page.getByLabel('Announcement title').fill('New movies');
 await page.getByLabel('Message',{exact:true}).fill('New titles are ready.');
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Publish announcement'}).click();
 await expect(page.getByRole('heading',{name:'New movies'})).toBeVisible();
 expect(writes[0].body).toMatchObject({audience:'all',customerId:null,durationDays:7});
 await page.getByRole('button',{name:'Archive announcement'}).click();
 await page.getByRole('dialog').getByLabel('Reason (required)').fill('Announcement completed');
 await page.getByRole('button',{name:'Confirm archive'}).click();
 await expect(page.getByText('Archived',{exact:true})).toBeVisible();
 expect(writes).toHaveLength(2);
});
test('admin hides and restores a review with revision and reason',async({page})=>{
 const writes=await setup(page);await page.getByRole('link',{name:'Review moderation',exact:true}).click();
 await page.getByRole('button',{name:'Hide review'}).click();await page.getByRole('dialog').getByLabel('Reason (required)').fill('Review is off topic');
 await page.getByRole('button',{name:'Confirm hide'}).click();
 await expect(page.getByRole('button',{name:'Restore review'})).toBeVisible();
 await page.getByRole('button',{name:'Restore review'}).click();await page.getByRole('dialog').getByLabel('Reason (required)').fill('Review approved again');
 await page.getByRole('button',{name:'Confirm restore'}).click();
 await expect(page.getByRole('button',{name:'Hide review'})).toBeVisible();
 expect(writes.map(x=>x.body)).toEqual([{hidden:true,revision:1,reason:'Review is off topic'},{hidden:false,revision:2,reason:'Review approved again'}]);
});
test('customer opens private support ticket and sends message on mobile',async({page})=>{
 await page.setViewportSize({width:390,height:844});const writes=await setup(page,'customer');
 await page.getByRole('button',{name:'Open navigation'}).click();await page.getByRole('link',{name:'Help centre'}).click();
 await page.getByLabel('Subject').fill('Streaming problem');await page.getByLabel('Category').selectOption('streaming');await page.getByLabel('Describe your issue').fill('The movie does not play.');
 await page.getByRole('button',{name:'Submit ticket'}).click();await expect(page.getByRole('heading',{name:'Streaming problem'})).toBeVisible();
 await page.getByLabel('Reply',{exact:true}).fill('Please check my rental.');await page.getByRole('button',{name:'Send reply'}).click();
 await expect(page.getByRole('article').getByText('Please check my rental.',{exact:true})).toBeVisible();
 expect(writes[1].body).toEqual({message:'Please check my rental.',revision:0});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('admin replies to ticket and resolves it',async({page})=>{
 const writes=await setup(page);await page.getByRole('link',{name:'Support tickets',exact:true}).click();
 await page.getByRole('button',{name:'Open ticket'}).click();
 await page.getByLabel('Reply',{exact:true}).fill('We have fixed the issue.');await page.getByRole('button',{name:'Send reply'}).click();
 await expect(page.getByRole('article').getByText('We have fixed the issue.',{exact:true})).toBeVisible();
 await page.getByLabel('Reason (required)').fill('Playback verified');await page.getByRole('button',{name:'Resolve ticket'}).click();
 await expect(page.getByText('This ticket is resolved.')).toBeVisible();await expect(page.getByRole('button',{name:'Send reply'})).toHaveCount(0);
 expect(writes[1].body).toEqual({revision:1,status:'resolved',reason:'Playback verified'});
});
test('announcement feed is read-only text with persistent read action',async({page})=>{
 const writes=await setup(page,'customer');await page.getByRole('link',{name:'Open notifications'}).click();
 await expect(page.getByRole('article').getByText('Store update')).toBeVisible();await expect(page.getByRole('link',{name:'Store update'})).toHaveCount(0);
 await page.getByRole('button',{name:'Mark all as read'}).click();await expect(page.getByRole('heading',{name:'0 unread'})).toBeVisible();
 expect(writes[0].body.keys).toEqual(['announcement:'+user.id]);
});
test('customer cannot open admin operations and paused support hides create form',async({page})=>{
 await page.goto('/admin/settings');await expect(page).toHaveURL(/\/login$/);
 await setup(page,'customer',{paused:true});
 await page.evaluate(()=>{history.pushState({},'', '/admin/reviews');window.dispatchEvent(new PopStateEvent('popstate'));});
 await expect(page).toHaveURL(/\/customer$/);
 await page.getByRole('link',{name:'Help centre'}).click();
 await expect(page.getByText('New tickets are paused. You may still reply to open tickets.')).toBeVisible();await expect(page.getByRole('button',{name:'Submit ticket'})).toHaveCount(0);
});
