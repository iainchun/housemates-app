import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const q = (s, p) => db.query(s, p);
await db.exec(`
create role authenticated; create role anon;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create publication supabase_realtime;
grant usage on schema public, auth to authenticated; grant execute on function auth.uid() to authenticated;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),('00000000-0000-0000-0000-00000000000c');
`);
const schema = fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
await db.exec(schema);
await db.exec(schema);   // running it again must be safe
const A='00000000-0000-0000-0000-00000000000a',B='00000000-0000-0000-0000-00000000000b',C='00000000-0000-0000-0000-00000000000c';
async function as(uid, fn){ await db.exec(`set role authenticated; select set_config('test.uid','${uid}',false);`); try { return await fn(); } finally { await db.exec('reset role'); } }
const ok=(c,m)=>{ if(!c) throw new Error('FAIL: '+m); console.log('ok -',m); };
const fails=async(fn,m)=>{ try{ await fn(); }catch(e){ console.log('ok -',m,'('+e.message+')'); return; } throw new Error('FAIL (no error): '+m); };

const hid = (await as(A, ()=>q(`select create_household('Maple St','Maya') as id`))).rows[0].id;
const code = (await q(`select invite_code from households`)).rows[0].invite_code;
ok(/^[A-Z2-9]{6}$/.test(code), 'invite code '+code);
await as(A, ()=>q(`insert into members(household_id,name) values($1,'Jordan')`,[hid]));
const prev = (await as(B, ()=>q(`select * from preview_household($1)`,[code.toLowerCase()]))).rows;
ok(prev.length===2 && prev.some(r=>r.member_name==='Jordan' && !r.claimed), 'preview shows unclaimed Jordan (code is case-insensitive)');
await as(B, ()=>q(`select join_household($1,$2,'')`,[code, prev.find(r=>r.member_name==='Jordan').member_id]));
ok((await as(B, ()=>q(`select count(*)::int n from members`))).rows[0].n===2, 'B claimed Jordan and sees the house');
await fails(()=>as(B, ()=>q(`select create_household('Other','J')`)), 'cannot be in two houses');
// names: one of each per house
await fails(()=>as(C, ()=>q(`select join_household($1,null,' maya ')`,[code])), 'cannot join with a name already in the house');
await fails(()=>as(A, ()=>q(`insert into members(household_id,name) values($1,'JORDAN')`,[hid])), 'cannot add a housemate with a taken name');
await fails(()=>as(B, ()=>q(`update members set name='Maya' where user_id=$1`,[B])), 'cannot rename yourself to a taken name');
await as(B, ()=>q(`update members set name='Jordy' where user_id=$1`,[B]));
ok((await q(`select name from members where user_id=$1`,[B])).rows[0].name==='Jordy', 'can change your own name');
await as(B, ()=>q(`update members set name='Jordan' where user_id=$1`,[B]));
await q(`insert into auth.users values ('00000000-0000-0000-0000-00000000000d')`);
await as('00000000-0000-0000-0000-00000000000d', ()=>q(`select create_household('Elm St','Maya')`));
ok((await q(`select count(*)::int n from members where name='Maya'`)).rows[0].n===2, 'the same name is fine in a different house');
await q(`delete from households where name='Elm St'`);
// currency: optional when creating a house, and only the house can change it
ok((await q(`select currency from households where id=$1`,[hid])).rows[0].currency==='CAD', 'older apps create houses in CAD');
await fails(()=>as('00000000-0000-0000-0000-00000000000d', ()=>q(`select create_household('Oak St','Di','euros')`)), 'a made-up currency is refused');
await as('00000000-0000-0000-0000-00000000000d', ()=>q(`select create_household('Oak St','Di','EUR')`));
ok((await q(`select currency from households where name='Oak St'`)).rows[0].currency==='EUR', 'a house can start in another currency');
await q(`delete from households where name='Oak St'`);
await as(B, ()=>q(`update households set currency='GBP' where id=$1`,[hid]));
ok((await q(`select currency from households where id=$1`,[hid])).rows[0].currency==='GBP', 'a housemate can change the currency');
await as(C, ()=>q(`update households set currency='USD' where id=$1`,[hid]));
ok((await q(`select currency from households where id=$1`,[hid])).rows[0].currency==='GBP', 'an outsider cannot change the currency');
// chores + buys
const ch = (await as(A, ()=>q(`insert into chores(household_id,name,freq_type,mode,people) values($1,'Dishes','daily','rotate',array(select id from members)) returning id`,[hid]))).rows[0].id;
await as(B, ()=>q(`insert into chore_done(household_id,chore_id,date) values($1,$2,current_date)`,[hid,ch]));
const mA=(await q(`select id from members where name='Maya'`)).rows[0].id;
await as(B, ()=>q(`insert into buys(household_id,item,amount_cents,paid_by,split) values($1,'TP',2899,$2,array(select id from members))`,[hid,mA]));
// outsider
ok((await as(C, ()=>q(`select (select count(*) from households)+(select count(*) from members)+(select count(*) from chores)+(select count(*) from buys) n`))).rows[0].n==0, 'outsider C sees nothing');
const r = await as(C, ()=>q(`update chores set name='hacked'`)); ok(r.affectedRows===0, 'outsider cannot edit chores');
await fails(()=>as(C, ()=>q(`insert into buys(household_id,item,amount_cents,paid_by,split) values($1,'x',1,$2,array[$2::uuid])`,[hid,mA])), 'outsider cannot add buys');
await fails(()=>as(C, ()=>q(`insert into members(household_id,user_id,name) values($1,$2,'Sneak')`,[hid,C])), 'outsider cannot add themselves directly');
await fails(()=>as(B, ()=>q(`update members set user_id=$1 where name='Maya'`,[B])), 'member cannot hijack another account');
await fails(()=>as(C, ()=>q(`select release_member($1)`,[mA])), 'outsider cannot free up names');
// reinstall flow: A frees Jordan, C claims it
const mJ=(await q(`select id from members where name='Jordan'`)).rows[0].id;
await as(A, ()=>q(`select release_member($1)`,[mJ]));
await as(C, ()=>q(`select join_household($1,$2,'')`,[code,mJ]));
ok((await q(`select user_id from members where id=$1`,[mJ])).rows[0].user_id===C, 'freed name can be claimed again');
await fails(()=>as(B, ()=>q(`select join_household($1,$2,'')`,[code,mJ])), 'claimed name cannot be taken twice');
await as(A, ()=>q(`update households set name='Maple Street' where id=$1`,[hid]));
// live updates need full row data for deletes
ok((await q(`select count(*)::int n from pg_class where relnamespace='public'::regnamespace and relkind='r' and relreplident='f'`)).rows[0].n===6, 'deletes are broadcast for all 6 tables');
await db.exec('set role anon'); await fails(()=>q(`select * from preview_household($1)`,[code]), 'signed-out callers get nothing'); await fails(()=>q(`select is_member(gen_random_uuid())`), 'signed-out callers cannot run is_member'); await db.exec('reset role');
// feedback: anyone signed in can send it, nobody can read it in the app
await as(C, ()=>q(`insert into feedback(kind,message) values('bug','It broke')`));
ok((await q(`select user_id from feedback`)).rows[0].user_id===C, 'feedback is saved with its sender');
await fails(()=>as(C, ()=>q(`select * from feedback`)), 'feedback cannot be read from the app');
await fails(()=>as(C, ()=>q(`insert into feedback(kind,message,user_id) values('bug','x',$1)`,[A])), 'feedback cannot be sent as someone else');
await fails(()=>as(C, ()=>q(`insert into feedback(kind,message) values('bug','  ')`)), 'empty feedback is refused');
await db.exec('set role anon'); await fails(()=>q(`insert into feedback(kind,message) values('bug','x')`), 'signed-out callers cannot send feedback'); await db.exec('reset role');
// removing people: B is outside the house by now
await fails(()=>as(B, ()=>q(`select remove_member($1)`,[mA])), 'outsider cannot remove a housemate');
const add = async (n)=>(await as(A, ()=>q(`insert into members(household_id,name) values($1,$2) returning id`,[hid,n]))).rows[0].id;
const mS=await add('Sam'), mP=await add('Priya');
await as(A, ()=>q(`update chores set people = people || array[$1,$2]::uuid[]`,[mS,mP]));
await as(A, ()=>q(`insert into buys(household_id,item,amount_cents,paid_by,split) values($1,'Soap',500,$2,array[$2,$3]::uuid[])`,[hid,mA,mS]));
await as(A, ()=>q(`select remove_member($1)`,[mS]));
await as(A, ()=>q(`select remove_member($1)`,[mP]));
const gone=(await q(`select id, left_at from members where id in ($1,$2)`,[mS,mP])).rows;
ok(gone.length===1 && gone[0].id===mS && gone[0].left_at, 'someone in shared buys is marked moved out; others are deleted');
const turn=async()=>(await q(`select people from chores where id=$1`,[ch])).rows[0].people;
ok(!(await turn()).some(p=>p===mS||p===mP), 'removed people are off the rotation');
await as(A, ()=>q(`select leave_household()`));
ok(!(await turn()).includes(mA), 'leaving takes you off the rotation');
ok((await as(A, ()=>q(`select count(*)::int n from households`))).rows[0].n===0, 'after leaving, A no longer sees the house');
await as(A, ()=>q(`select join_household($1,$2,'')`,[code,mA]));
ok((await q(`select left_at from members where id=$1`,[mA])).rows[0].left_at===null, 'coming back with the code undoes moving out');
await as(C, ()=>q(`select delete_my_account()`));
ok((await q(`select user_id from members where id=$1`,[mJ])).rows[0].user_id===null && (await q(`select count(*)::int n from auth.users where id=$1`,[C])).rows[0].n===0, 'deleting account removes user, keeps name for balances');
ok((await q(`select user_id from feedback`)).rows[0].user_id===null, 'deleting account unlinks their feedback');
console.log('ALL SQL TESTS PASSED');
