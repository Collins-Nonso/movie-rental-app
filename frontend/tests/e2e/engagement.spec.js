import {test,expect} from '@playwright/test';
const user={id:'customer-1',firstName:'Casey',lastName:'Morgan',email:'customer@example.test',role:'customer',isActive:true};
const movie={_id:'movie-a',title:'Evening Adventure',genres:['Adventure'],description:'A fictional film.',releaseYear:2026,durationMinutes:100,rentalPriceKobo:100000,rentalDurationHours:48,isPublished:true,isAvailable:true};
async function setup(page,{canReview=true,role='customer'}={}){
  let choices={favourite:false,watchlist:false},ownReview=null,read=false;
  let writes=[];
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname.replace('/api/v1',''),method=req.method();
    const body=req.postData()?req.postDataJSON():null;
    const ok=data=>route.fulfill({json:{success:true,data}});
    if(path==='/auth/login')return ok({accessToken:'mock-access',refreshToken:'mock-refresh',user:{...user,role}});
    if(path==='/auth/me')return ok({...user,role});
    if(path==='/wallet/balance')return ok({balanceKobo:500000,currency:'NGN',status:'active'});
    if(path==='/movies')return ok([movie]);
    if(path==='/movies/movie-a')return ok(movie);
    if(path==='/rentals'||path==='/invoices')return ok({items:[],pagination:{total:0}});
    if(path==='/engagement/movies/movie-a')return ok({preferences:choices,ownReview,canReview,count:ownReview?1:0,average:ownReview?.rating??null,reviews:ownReview?[{...ownReview,updatedAt:'2026-12-20T00:00:00Z'}]:[]});
    if(path==='/engagement/movies/movie-a/preference'&&method==='PUT'){writes.push({path,body});choices={...choices,[body.kind]:body.enabled};return ok(choices);}
    if(path==='/engagement/movies/movie-a/review'&&method==='PUT'){writes.push({path,body});ownReview=body;return ok({saved:true});}
    if(path==='/engagement/movies/movie-a/review'&&method==='DELETE'){writes.push({path,method});ownReview=null;return ok({removed:true});}
    if(path==='/engagement/preferences'){const kind=new URL(req.url()).searchParams.get('kind');return ok({items:choices[kind]?[movie]:[],page:1,hasNext:false});}
    const feed=()=>({items:[{key:'rental-confirmed:123456789012345678901234',at:'2026-12-20T00:00:00Z',title:'Rental confirmed',detail:'Evening Adventure',path:'/customer/rentals/rental-1',read}],unreadCount:read?0:1});
    if(path==='/engagement/notifications')return ok(feed());
    if(path==='/engagement/notifications/read'){writes.push({path,body});read=true;return ok(feed());}
    return route.fulfill({status:404,json:{success:false,message:'Not found'}});
  });
  await page.goto('/login');await page.getByLabel('Email address').fill(user.email);
  await page.getByLabel('Password',{exact:true}).fill('DevelopmentTest123!');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(role==='customer'?/\/customer$/:/\/admin\/dashboard$/);
  return writes;
}
async function details(page){
  await page.getByRole('link',{name:'Movie catalogue',exact:true}).click();
  await page.getByRole('link',{name:/Evening Adventure/}).click();
  await expect(page.getByRole('heading',{name:'Ratings and reviews'})).toBeVisible();
}
test('favourites and watchlist are saved and independent',async({page})=>{
  const writes=await setup(page);await details(page);
  await page.getByRole('button',{name:'Add to favourites'}).click();
  await expect(page.getByRole('button',{name:'Favourited'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Add to watchlist'}).click();
  await expect(page.getByRole('button',{name:'On watchlist'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('link',{name:'Saved movies',exact:true}).click();
  await expect(page.getByRole('link',{name:/Evening Adventure/})).toBeVisible();
  await page.getByRole('button',{name:'Watchlist',exact:true}).click();
  await expect(page.getByRole('link',{name:/Evening Adventure/})).toBeVisible();
  await page.getByRole('link',{name:/Evening Adventure/}).click();
  await page.getByRole('button',{name:'On watchlist'}).click();
  await expect(page.getByRole('button',{name:'Add to watchlist'})).toBeVisible();
  expect(writes.map(x=>x.body)).toEqual([{kind:'favourite',enabled:true},{kind:'watchlist',enabled:true},{kind:'watchlist',enabled:false}]);
});
test('verified renter can create edit and delete a review',async({page})=>{
  const writes=await setup(page);await details(page);
  await page.getByLabel('Your rating').selectOption('4');
  await page.getByLabel('Your review (optional)').fill('Enjoyable film');
  await page.getByRole('button',{name:'Submit review'}).click();
  await expect(
  page.getByRole('article').getByText('Enjoyable film', { exact: true })
).toBeVisible();
  await page.getByLabel('Your rating').selectOption('5');
  await page.getByRole('button',{name:'Update review'}).click();
  await expect(page.getByText('5.0 / 5 · 1 rating')).toBeVisible();
  await page.getByRole('button',{name:'Delete my review'}).click();
  await expect(page.getByText('Not rated yet')).toBeVisible();
  expect(writes).toHaveLength(3);
});
test('non-renter cannot submit review',async({page})=>{
  const writes=await setup(page,{canReview:false});await details(page);
  await expect(page.getByText('Rent this movie to leave a verified review.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Submit review'})).toHaveCount(0);
  expect(writes).toHaveLength(0);
});
test('notification bell and mark all update unread count without wallet writes',async({page})=>{
  const writes=await setup(page);
  await expect(page.getByLabel('1 unread notifications')).toBeVisible();
  await page.getByRole('link',{name:'Open notifications'}).click();
  await expect(page.getByRole('heading',{name:'1 unread'})).toBeVisible();
  await page.getByRole('button',{name:'Mark all as read'}).click();
  await expect(page.getByRole('heading',{name:'0 unread'})).toBeVisible();
  expect(writes).toEqual([{path:'/engagement/notifications/read',body:{keys:['rental-confirmed:123456789012345678901234']}}]);
});
test('saved movies and notifications are protected and responsive',async({page})=>{
  await page.goto('/customer/saved');await expect(page).toHaveURL(/\/login$/);
  await page.goto('/customer/notifications');await expect(page).toHaveURL(/\/login$/);
  await page.setViewportSize({width:390,height:844});await setup(page);
  await page.getByRole('link',{name:'Open notifications'}).click();
  await expect(page.getByRole('heading',{name:'Notifications',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
