import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import test from 'node:test';

// Isolated PostgreSQL only. No network, customer data or production credentials.
const modulePath=process.env.LOEWENASS_PGLITE_MODULE;
const pgTest=modulePath?test:test.skip;
const {PGlite}=modulePath?await import(pathToFileURL(modulePath).href):{};
const source=await readFile(new URL('../supabase/LoewenAss_V35_Betriebstagebuch.sql',import.meta.url),'utf8');
const fn=source.match(/create or replace function public\.la_record_staff_action_v35\([\s\S]*?\n\$\$;/)[0];
const grants=source.slice(source.indexOf('-- Auch direkte'),source.indexOf('-- 4. Automatische'));
const migration=await readFile(new URL('../supabase/migrations/20261012082619_restrict_staff_audit_writer_v44.sql',import.meta.url),'utf8');
const signature='public.la_record_staff_action_v35(uuid,text,text,text,text,uuid,text[],text)';
const staff='33333333-3333-4333-8333-333333333333';
const disabled='44444444-4444-4444-8444-444444444444';
const customer='11111111-1111-4111-8111-111111111111';

async function fixture() {
  const db=new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private;
    create table public.profiles(id uuid primary key,role text,is_active boolean);
    insert into public.profiles values
      ('${staff}','admin',true),('${disabled}','backoffice',false),('${customer}','customer',true);
    create table private.test_events(actor_id uuid,label text);
    create function private.la_v35_write_event(text,text,text,uuid,uuid,text,text,text[],text)
    returns uuid language plpgsql as $$ begin
      insert into private.test_events values($4,$3);
      return '55555555-5555-4555-8555-555555555555'::uuid;
    end; $$;
  `);
  await db.exec(fn);
  // Reproduce the observed production drift: explicit grants survive PUBLIC revocation.
  await db.exec(`grant execute on function ${signature} to anon,authenticated,service_role`);
  return db;
}
const invoke=(db,actor=staff)=>db.query("select public.la_record_staff_action_v35($1,'test_only','Synthetic event','customer_account')",[actor]);
async function count(db) {
  await db.exec('reset role');
  return (await db.query('select count(*)::int n from private.test_events')).rows[0].n;
}

pgTest('V44 removes explicit client grants; anonymous and signed-in callers cannot impersonate staff',async()=>{
  const db=await fixture();
  try {
    await db.exec(migration);
    for(const role of ['anon','authenticated']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(invoke(db),error=>error.code==='42501'&&/permission denied for function/.test(error.message));
      assert.equal(await count(db),0);
    }
  } finally {await db.close();}
});

pgTest('V44 preserves server audit writing and rejects inactive or customer actor IDs',async()=>{
  const db=await fixture();
  try {
    await db.exec(migration);
    await db.exec('set role service_role');
    await invoke(db);
    for(const actor of [disabled,customer]) {
      await assert.rejects(invoke(db,actor),error=>error.code==='42501'&&/Mitarbeiter-Nachweis/.test(error.message));
    }
    assert.equal(await count(db),1);
  } finally {await db.close();}
});

pgTest('V44 is repeatable and reapplying V35 cannot reopen client access',async()=>{
  const db=await fixture();
  try {
    await db.exec(migration);
    await db.exec(migration);
    await db.exec(fn);
    await db.exec(grants);
    const {rows}=await db.query(`select
      has_function_privilege('anon',$1,'execute') as anon,
      has_function_privilege('authenticated',$1,'execute') as authenticated,
      has_function_privilege('service_role',$1,'execute') as service`,[signature]);
    assert.deepEqual(rows[0],{anon:false,authenticated:false,service:true});
    assert.equal(await count(db),0);
  } finally {await db.close();}
});
