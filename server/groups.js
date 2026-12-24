'use strict';
const {randomUUID}=require('node:crypto');
const limit=12;
const nameOf=kind=>kind==='phone'?'Телефон':'Компьютер';
const fail=status=>{throw Object.assign(Error('group'),{status})};
function sqlite(filename){
  const db=new (require('node:sqlite').DatabaseSync)(filename);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS pairs(pc TEXT PRIMARY KEY,phone TEXT UNIQUE NOT NULL);
    CREATE TABLE IF NOT EXISTS devices(
      hash TEXT PRIMARY KEY, groupId TEXT NOT NULL, id TEXT UNIQUE NOT NULL,
      kind TEXT NOT NULL, name TEXT NOT NULL, totals TEXT
    );
    CREATE INDEX IF NOT EXISTS by_group ON devices(groupId);`);
  const query=db.prepare('SELECT groupId,id,kind,name FROM devices WHERE hash=?');
  const members=db.prepare('SELECT id,name,kind FROM devices WHERE groupId=? ORDER BY rowid');
  const insert=db.prepare('INSERT INTO devices(hash,groupId,id,kind,name) VALUES(?,?,?,?,?)');
  const save=db.prepare('UPDATE devices SET totals=? WHERE id=? AND groupId=? AND totals IS NOT ?');
  const stats=db.prepare('SELECT id,totals FROM devices WHERE groupId=? AND id<>? AND totals IS NOT NULL');
  const rename=db.prepare('UPDATE devices SET name=? WHERE groupId=? AND id=?');
  const drop=db.prepare('DELETE FROM devices WHERE groupId=? AND id=?');
  const list=g=>members.all(g);
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const r=fn();db.exec('COMMIT');return r}
    catch(e){db.exec('ROLLBACK');throw e}
  }
  function add(group,hash,kind){
    const names=list(group).map(d=>d.name);
    if(names.length>=limit)fail(409);
    const base=nameOf(kind);
    let name=base;
    for(let n=2;names.some(v=>v.toLowerCase()===name.toLowerCase());n++)name=base+' '+n;
    insert.run(hash,group,randomUUID(),kind,name);
  }
  function pair(p){
    const group=p.owner?.groupId||randomUUID();
    if(p.owner){
      if(query.get(p.owner.hash)?.groupId!==group)fail(403);
    }else add(group,p.host,p.kind);
    add(group,p.guest,p.guestKind);
    return group;
  }
  // Existing credentials are hashes. Only opaque, unrelated UUIDs leave the server.
  transaction(()=>{
    for(const p of db.prepare("SELECT pc AS host,phone AS guest,'pc' AS kind,'phone' AS guestKind FROM pairs").all())pair(p);
    db.exec('DELETE FROM pairs');
  });
  return {find:hash=>query.get(hash),list,add:p=>transaction(()=>pair(p)),
    remove(member,id){
      return transaction(()=>{
        const group=member.groupId;
        if(!drop.run(group,id).changes)fail(404);
        const left=list(group);
        if(left.length===1)drop.run(group,left[0].id);
        return list(group);
      });
    },
    rename(member,input){
      const name=typeof input==='string'?input.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim():'';
      if(!name||name.length>26)fail(400);
      if(list(member.groupId).some(p=>p.id!==member.id&&p.name.toLowerCase()===name.toLowerCase()))fail(409);
      rename.run(name,member.groupId,member.id);
    },
    save(member,data){
      const encoded=data===null?null:JSON.stringify(data);
      return !!save.run(encoded,member.id,member.groupId,encoded).changes;
    },
    others(member){
      return stats.all(member.groupId,member.id).map(r=>({id:r.id,days:JSON.parse(r.totals)}));
    },
    close:()=>db.close()};
}
module.exports={sqlite,limit};
