'use strict';
const Settings=require('../../models/AppSetting');
const {defaults}=require('./core');
const key=process.env.NODE_ENV==='test'&&/^test-[a-f0-9]{24}$/.test(process.env.MOVIE_SHOP_SETTINGS_TEST_KEY||'')?process.env.MOVIE_SHOP_SETTINGS_TEST_KEY:'main';
async function readSettings(){
  const data=await Settings.findById(key).lean();
  return data?Object.fromEntries(Object.keys(defaults).map(k=>[k,data[k]??defaults[k]])):{...defaults};
}
module.exports={key,readSettings};
