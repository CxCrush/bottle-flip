const controller=require('../src/metrics.js');
const {flipControls,CLASSIC_STAGES}=require('../src/campaign.js');

// Separate, optional anonymous telemetry. Neither the leaderboard ID nor the
// nickname is part of an activity snapshot. Never reuse consent across hosts.
function createActivity({wx,request,origin,data,save,canSync=()=>true}){
  if(!request||!origin)return null;
  const root='bottle.metrics.'+origin+'.';
  const consent={
    get usageDisabled(){return !canSync()||data.metricsOrigin!==origin},
    set usageDisabled(off){
      if(off)delete data.metricsOrigin;
      else if(canSync())data.metricsOrigin=origin;
    }
  };
  const read=k=>{try{return wx.getStorageSync(root+k)||null}catch{return null}};
  const store=(key,value)=>{
    try{
      if(value)wx.setStorageSync(root+key,value);
      else wx.removeStorageSync(root+key);
    }catch{}
  };
  const keys=()=>wx.getStorageInfoSync().keys.filter(k=>k.startsWith(root)).map(k=>k.slice(root.length));
  const send=row=>new Promise((resolve,reject)=>{
    request({url:origin+'/api/activity',method:'POST',timeout:8000,
      header:{'Content-Type':'application/json'},data:JSON.stringify(row),fail:reject,
      success:res=>resolve({ok:res.statusCode===200,status:res.statusCode})});
  });
  const random=()=>Array.from({length:4},()=>Math.floor(Math.random()*4294967296).toString(16).padStart(8,'0')).join('');
  const saveRecords=()=>save(data);
  return controller({isHosted:true,records:consent,dayAt:flipControls.dayAt,stageCount:CLASSIC_STAGES.length,saveRecords},
    {read,store,keys,random,send,now:Date.now});
}
module.exports=createActivity;
