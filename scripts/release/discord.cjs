'use strict';
// An authenticated archive in a separate draft keeps the proprietary AAR out of git.
const {execFileSync}=require('node:child_process');
const {createDecipheriv}=require('node:crypto');
const fs=require('node:fs');
function unpack(data,key){
  if(data.length<32||key.length!==32)throw Error('Missing SDK data');
  const box=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
  box.setAuthTag(data.subarray(12,28));
  return Buffer.concat([box.update(data.subarray(28)),box.final()]);
}
if(require.main===module){
  const {SDK_KEY,SDK_ASSET,GITHUB_REPOSITORY}=process.env;
  if(!SDK_KEY||!/^\d+$/.test(SDK_ASSET||''))throw Error('Run the Android setup on the original signing PC.');
  const data=execFileSync('gh',['api','repos/'+GITHUB_REPOSITORY+'/releases/assets/'+SDK_ASSET,
    '-H','Accept: application/octet-stream'],{maxBuffer:256*1024*1024,env:{PATH:process.env.PATH,HOME:process.env.HOME,GH_TOKEN:process.env.GH_TOKEN}});
  const aar=unpack(data,Buffer.from(SDK_KEY,'base64'));
  if(aar.readUInt32LE(0)!==0x04034b50)throw Error('Invalid Android SDK');
  fs.writeFileSync('discord_partner_sdk.aar',aar,{flag:'wx',mode:0o600});
}
module.exports={unpack};
