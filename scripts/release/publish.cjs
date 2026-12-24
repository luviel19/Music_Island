'use strict';
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const repo='luviel19/Music_Island',base='repos/'+repo;
const requireOK=(condition,message)=>{if(!condition)throw Error(message)};
const digest=file=>'sha256:'+createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const gh=(args,input)=>execFileSync('gh',args,{encoding:'utf8',input,maxBuffer:32*1024*1024});
function api(route,method='GET',fields){
  return JSON.parse(gh(['api',base+route,'--method',method,...(fields?['--input','-']:[])],
    fields?JSON.stringify(fields):undefined));
}
function verifyAssets(assets,expected,complete){
  if(complete)requireOK(assets.length===expected.size,'Incomplete release');
  const found=new Set();
  for(const a of assets){
    requireOK(!found.has(a.name)&&a.state==='uploaded'&&a.digest===expected.get(a.name),'Unexpected release asset '+a.name);
    found.add(a.name);
  }
  return found;
}
function publish(version,sha,request=api,cli=gh){
  requireOK(/^\d+\.\d+\.\d+$/.test(version)&&/^[a-f0-9]{40}$/.test(sha),'Invalid release target');
  const tag='v'+version;
  const names=['Setup-'+version+'.exe','Android-'+version+'.apk','Connect-'+version+'.zip'].map(n=>'Music-Island-'+n);
  const expected=new Map(names.map(file=>[file,digest('files/'+file)]));
  const checkHead=()=>requireOK(request('/commits/main').sha===sha,'main changed during release');
  checkHead();
  const matches=request('/releases?per_page=100').filter(r=>r.tag_name===tag);
  requireOK(matches.length<=1,'Multiple drafts found');
  let draft=matches[0];
  if(!draft){
    const body=request('/releases/generate-notes','POST',{tag_name:tag,target_commitish:sha}).body;
    draft=request('/releases','POST',{tag_name:tag,name:'Music Island '+version,target_commitish:sha,draft:true,body});
  }
  requireOK(draft.draft&&!draft.prerelease,'Release is already published');
  const target=draft.target_commitish;
  // 0.3.6 was staged before the workflow existed. Keep the two verified files intact.
  if(tag==='v0.3.6'&&draft.id===495659864&&target==='65015331b5c74e3c7f0bf19ec9197cd17db62c89'){
    const diff=request('/compare/'+target+'...'+sha);
    requireOK(['identical','ahead'].includes(diff.status)&&diff.files.length<300&&
      diff.files.every(f=>[f.filename,f.previous_filename].filter(Boolean).every(name=>
        name==='.github/workflows/release.yml'||name.startsWith('scripts/release/'))),'Application changed since staging');
    expected.set(names[0],'sha256:2697f6eb876ee7f7d8c8d5ed64fef7564ce75f4a4b59da77312c47a6d1cc25c8');
    expected.set(names[2],'sha256:0b1d5101ee8f97382936488317745f591c5f9c14163d6a92538f9ea9c7792056');
  }else requireOK(target===sha,'Draft targets a different commit');
  const found=verifyAssets(draft.assets,expected,false);
  for(const name of names){
    if(found.has(name))continue;
    requireOK(digest('files/'+name)===expected.get(name),'Missing previously staged file');
    cli(['release','upload',tag,'files/'+name,'--repo',repo]);
  }
  const route='/releases/'+draft.id;
  const final=request(route);
  requireOK(final.draft&&!final.prerelease&&final.tag_name===tag&&final.target_commitish===target&&final.body===draft.body,'Draft changed');
  verifyAssets(final.assets,expected,true);
  checkHead();
  const sums=names.map(n=>expected.get(n).slice(7)+'  '+n).join('\n');
  const body=(final.body||'').trimEnd()+'\n\n### SHA-256\n\n~~~text\n'+sums+'\n~~~\n';
  const published=request(route,'PATCH',{draft:false,make_latest:'true',body,target_commitish:target});
  requireOK(!published.draft&&published.tag_name===tag,'Check release state');
  verifyAssets(published.assets,expected,true);
  console.log(published.html_url);
}
if(require.main===module){
  requireOK(process.env.GITHUB_REPOSITORY===repo&&process.env.GITHUB_REF==='refs/heads/main','Expected main');
  publish(process.env.VERSION,process.env.GITHUB_SHA);
}
module.exports={verifyAssets,publish};
