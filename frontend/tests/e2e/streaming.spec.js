import {test,expect} from '@playwright/test';
const movieId='a'.repeat(24),rentalId='b'.repeat(24),revision='21cdcbdf-74a0-4894-b107-23a163ecbce2';
const movie={_id:movieId,title:'Streaming Demo',description:'Test movie',genres:['Drama'],releaseYear:2026,durationMinutes:2,rentalPriceKobo:0,rentalDurationHours:24,isPublished:true,isAvailable:true};
const rental={_id:rentalId,movie,movieTitle:movie.title,status:'active',rentalPriceKobo:0,startDate:new Date(Date.now()-60000).toISOString(),endDate:new Date(Date.now()+3600000).toISOString()};
async function mock(page,{denied=false,ready=false}={}){
  let user,mediaReady=ready;const requests=[];
  await page.route('**/api/v1/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname.replace('/api/v1','');
    requests.push({path,method:req.method(),headers:req.headers()});
    const ok=data=>route.fulfill({json:{success:true,data}});
    if(path==='/auth/login'){const email=req.postDataJSON().email;user={id:'c'.repeat(24),email,firstName:'Test',lastName:'User',role:email.startsWith('admin')?'admin':'customer',isActive:true};return ok({accessToken:'fake-access',refreshToken:'fake-refresh',user});}
    if(path==='/auth/me')return ok(user);
    if(path==='/admin/dashboard')return ok({customers:{total:0},movies:{total:1},rentals:{total:1},wallets:{totalBalanceKobo:0},recentCustomers:[],recentTransactions:[]});
    if(path==='/admin/dashboard/customer-growth')return ok({growth:[]});
    if(path==='/movies/admin'||path==='/movies')return ok([movie]);
    if(path==='/wallet/balance')return ok({balanceKobo:0,status:'active',currency:'NGN'});
    if(path==='/rentals')return ok({items:[rental],pagination:{total:1,totalPages:1}});
    if(path==='/invoices')return ok({items:[],pagination:{total:0,totalPages:1}});
    if(path==='/rentals/'+rentalId)return ok(rental);
    if(path==='/streaming/admin/movies/'+movieId+'/media'){
      if(req.method()==='PUT')mediaReady=true;
      return ok({title:movie.title,ready:mediaReady,maxBytes:536870912,...(mediaReady?{mediaRevision:revision,durationSeconds:120,sizeBytes:1000,uploadedAt:new Date().toISOString()}: {})});
    }
    if(path==='/streaming/rentals/'+rentalId+'/access'){
      if(denied)return route.fulfill({status:403,json:{success:false,message:'Rental access is not active'}});
      return ok({title:movie.title,mediaRevision:revision,durationSeconds:120,positionSeconds:30,completed:false,expiresAt:new Date(Date.now()+300000).toISOString(),rentalEndsAt:rental.endDate});
    }
    if(path==='/streaming/rentals/'+rentalId+'/video')return route.fulfill({status:200,contentType:'video/mp4',body:Buffer.from('mock video response')});
    if(path==='/streaming/history')return ok({items:[{id:'history-1',rentalId,title:movie.title,positionSeconds:30,completed:false,canWatch:true,currentVersion:true,status:'active',updatedAt:new Date().toISOString()},{id:'history-2',rentalId:'d'.repeat(24),title:'Expired movie',positionSeconds:50,completed:true,canWatch:false,currentVersion:true,status:'expired',updatedAt:new Date().toISOString()}]});
    if(path.endsWith('/progress'))return ok({positionSeconds:30,completed:false});
    return route.fulfill({status:404,json:{success:false,message:'Not found'}});
  });return requests;
}
async function login(page,role){
  await page.goto('/login');await page.getByLabel('Email address').fill(role+'@example.test');
  await page.getByLabel('Password',{exact:true}).fill('DevelopmentTest123!');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(role==='admin'?/\/admin\/dashboard$/:/\/customer$/);
}
test('admin uploads a private raw MP4 with explicit replacement confirmation',async({page})=>{
  const reqs=await mock(page,{ready:true});await login(page,'admin');
  await page.getByRole('link',{name:'Movies',exact:true}).click();
  await page.getByRole('link',{name:'Manage video for Streaming Demo'}).click();
  await expect(page.getByText('Video uploaded',{exact:true})).toBeVisible();
  await page.getByLabel('Movie video file').setInputFiles({name:'fixture.mp4',mimeType:'video/mp4',buffer:Buffer.from('mock')});
  await expect(page.getByRole('button',{name:'Replace video'})).toBeDisabled();
  await page.getByLabel(/Replace the current movie/).check();
  await page.getByRole('button',{name:'Replace video'}).click();
  await expect(page.getByText('Video uploaded',{exact:true})).toBeVisible();
  await expect.poll(()=>reqs.some(r=>r.method==='PUT'&&r.headers['content-type']==='video/mp4'&&r.headers['x-media-revision']===revision)).toBeTruthy();
});
test('customer player uses a clean URL and watch history respects expired access',async({page})=>{
  await mock(page);await login(page,'customer');
  await page.getByRole('link',{name:'My rentals',exact:true}).click();
  await page.getByRole('link',{name:/Streaming Demo/}).click();
  await page.getByRole('link',{name:'Watch movie'}).click();
  await expect(page.getByLabel('Movie player')).toHaveAttribute('src','/api/v1/streaming/rentals/'+rentalId+'/video');
  await expect(page.getByText('Resume from 00:00:30')).toBeVisible();
  await page.getByRole('link',{name:'Watch history'}).click();
  await expect(page.getByText('Saved at 00:00:30')).toBeVisible();
  await expect(page.getByRole('link',{name:'Continue watching'})).toHaveCount(1);
  await expect(page.getByRole('link',{name:'Rental details'})).toHaveCount(1);
});
test('denied rental never renders a video element',async({page})=>{
  await mock(page,{denied:true});await login(page,'customer');
  await page.getByRole('link',{name:'My rentals',exact:true}).click();
  await page.getByRole('link',{name:/Streaming Demo/}).click();
  await page.getByRole('link',{name:'Watch movie'}).click();
  await expect(page.getByRole('alert')).toContainText('Rental access is not active');
  await expect(page.locator('video')).toHaveCount(0);
});
test('admin selects AVI and full-HD conversion options',async({page})=>{
  const reqs=await mock(page);await login(page,'admin');
  await page.getByRole('link',{name:'Movies',exact:true}).click();
  await page.getByRole('link',{name:'Manage video for Streaming Demo'}).click();
  await page.getByLabel('Movie video file').setInputFiles({name:'fixture.avi',mimeType:'video/x-msvideo',buffer:Buffer.from('mock')});
  await page.getByLabel('Output resolution').selectOption('1080');
  await page.getByRole('button',{name:'Upload video'}).click();
  await expect(page.getByText('Video uploaded',{exact:true})).toBeVisible();
  await expect.poll(()=>reqs.some(r=>r.method==='PUT'&&r.headers['x-video-format']==='avi'&&r.headers['x-video-quality']==='1080')).toBeTruthy();
});
