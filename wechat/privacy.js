// The native privacy agreement and each feature's own switch are separate.
// Never start a request on the strength of a preference saved by an older SDK.
function createPrivacy(wx,enabled){
  let approved=false,revision=0,waiting=null,resolveDialog=null,exposed=false;
  const allowed=()=>approved;
  const notify=title=>{try{wx.showToast?.({title,icon:'none',duration:2500})}catch{}};
  const state={checking:false,feature:'',visible:false};
  const supported=enabled&&typeof wx.requirePrivacyAuthorize==='function'&&
    typeof wx.getPrivacySetting==='function'&&typeof wx.openPrivacyContract==='function';
  function open(){
    const fail=()=>notify('指引暂不可用，可继续离线玩');
    try{
      if(!wx.openPrivacyContract){fail();return}
      wx.openPrivacyContract({fail});
    }catch{fail()}
  }
  function finish(token,ok,message=''){
    if(!waiting||token!==waiting.token)return;
    const entry=waiting;
    waiting=resolveDialog=null;exposed=false;state.visible=false;state.feature='';
    approved=ok;
    if(ok)entry.accept();
    else if(message)notify(message);
  }
  // This callback is reported only after the Canvas dialog was actually drawn.
  function shown(){
    if(!state.visible||exposed)return;
    exposed=true;
    try{resolveDialog({event:'exposureAuthorization'})}
    catch{finish(waiting?.token,false,'授权暂不可用，已保留本机进度')}
  }
  // Called by the Canvas button handler directly inside wx.onTouchEnd.
  function decide(yes){
    if(!state.visible||!exposed||!waiting)return;
    const token=waiting.token,respond=resolveDialog;
    state.visible=false;resolveDialog=null;
    waiting.declined=!yes;
    try{respond({event:yes?'agree':'disagree'})}
    catch{finish(token,false,'未能授权，可继续离线玩')}
    if(!yes)finish(token,false);
  }
  if(supported&&typeof wx.onNeedPrivacyAuthorization==='function'){
    wx.onNeedPrivacyAuthorization(resolve=>{
      if(!waiting||state.visible)return;
      resolveDialog=resolve;state.visible=true;exposed=false;
    });
  }
  function ask(feature,accept){
    if(waiting||state.checking){notify('正在确认隐私设置，请稍候');return}
    if(!supported){notify('请更新微信，当前可离线玩');return}
    const token=++revision;
    waiting={token,accept,declined:false};state.feature=feature;
    try{
      wx.requirePrivacyAuthorize({
        success:()=>finish(token,!state.visible&&!waiting?.declined),
        fail:()=>finish(token,false,waiting?.declined?'':'未获授权，已保留本机进度')
      });
    }catch{finish(token,false,'授权暂不可用，可继续离线玩')}
  }
  // Re-check on return from background. A changed policy requires a fresh
  // opt-in instead of silently resuming an old player's pending uploads.
  function restore(remembered,resume,reset){
    if(waiting||state.checking)return;
    approved=false;
    if(!remembered||!supported)return;
    state.checking=true;
    const token=++revision;
    function done(setting){
      if(token!==revision||!state.checking)return;
      state.checking=false;
      if(setting?.needAuthorization===false){approved=true;resume()}
      else if(setting?.needAuthorization===true){reset();notify('隐私指引有更新，已暂停联网')}
      else notify('无法确认授权，暂时离线玩');
    }
    try{wx.getPrivacySetting({success:done,fail:()=>done(null)})}
    catch{done(null)}
  }
  return {state,allowed,ask,open,shown,decide,restore};
}
module.exports=createPrivacy;
