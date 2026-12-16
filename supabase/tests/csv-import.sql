-- Run ONLY against a disposable local Supabase with all migrations applied.
-- Transactional synthetic fixtures; no repository demo/hotel seed.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values
 ('10000000-0000-0000-0000-000000000001','admin@synthetic.invalid'),
 ('10000000-0000-0000-0000-000000000002','other@synthetic.invalid'),
 ('10000000-0000-0000-0000-000000000003','viewer@synthetic.invalid');
insert into spend.companies(id,name,slug) values
 ('20000000-0000-0000-0000-000000000001','Synthetic One','synthetic-one'),
 ('20000000-0000-0000-0000-000000000002','Synthetic Two','synthetic-two');
insert into spend.members(company_id,user_id,name,email,role,status) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Synthetic Admin','admin@synthetic.invalid','admin','active'),
 ('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','Synthetic Other','other@synthetic.invalid','cfo','active'),
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','Synthetic Viewer','viewer@synthetic.invalid','viewer','active');
create function pg_temp.assert_true(ok boolean, label text) returns void language plpgsql as $$ begin
 if ok is distinct from true then raise exception 'FAIL: %', label; end if;
 raise notice 'PASS: %', label;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}',true);
do $$ begin
 begin
  perform spend.import_synthetic_csv('20000000-0000-0000-0000-000000000001','[{"source":"synthetic-csv-v1","source_id":"syn-no-policy","posted_on":"2026-12-01","merchant":"Synthetic Shop","amount_cents":100,"currency":"USD","category":"supplies"}]');
  raise exception 'FAIL: unapproved policy accepted';
 exception when no_data_found then raise notice 'PASS: approval required'; end;
end $$;
insert into spend.import_policies(company_id) values('20000000-0000-0000-0000-000000000001');
select pg_temp.assert_true(spend.import_synthetic_csv('20000000-0000-0000-0000-000000000001', '[
 {"source":"synthetic-csv-v1","source_id":"syn-a","posted_on":"2026-12-01","merchant":"Synthetic Shop","amount_cents":10000,"currency":"USD","category":"supplies"},
 {"source":"synthetic-csv-v1","source_id":"syn-b","posted_on":"2026-12-01","merchant":"Synthetic Shop","amount_cents":10000,"currency":"USD","category":"supplies"},
 {"source":"synthetic-csv-v1","source_id":"syn-c","posted_on":"2026-12-01","merchant":"Synthetic Travel","amount_cents":10001,"currency":"USD","category":"travel"},
 {"source":"synthetic-csv-v1","source_id":"syn-d","posted_on":"2026-12-01","merchant":"Synthetic Unknown","amount_cents":50,"currency":"USD","category":"unknown"}
]') = 4, 'distinct identical-looking purchases retained');
select pg_temp.assert_true(spend.import_synthetic_csv('20000000-0000-0000-0000-000000000001', '[{"source":"synthetic-csv-v1","source_id":"syn-a","posted_on":"2026-12-01","merchant":"Synthetic Shop","amount_cents":10000,"currency":"USD","category":"supplies"}]')=0,'re-upload is idempotent');
select pg_temp.assert_true((select count(*)=2 from spend.import_transactions where review_state='pending_review'), 'threshold and unknown category require review');
select pg_temp.assert_true((select review_state='no_flag' from spend.import_transactions where source_id='syn-a'),'exact threshold not flagged');
select pg_temp.assert_true((select policy_reason like '%exceeds approved 10000%' from spend.import_transactions where source_id='syn-c'),'structured policy reason saved');
select pg_temp.assert_true((select policy_reason like '%Unknown category%' from spend.import_transactions where source_id='syn-d'),'unknown explanation saved');
do $$ begin
 begin
  perform spend.import_synthetic_csv('20000000-0000-0000-0000-000000000001','[
  {"source":"synthetic-csv-v1","source_id":"syn-new","posted_on":"2026-12-01","merchant":"Synthetic Shop","amount_cents":100,"currency":"USD","category":"supplies"},
  {"source":"synthetic-csv-v1","source_id":"syn-a","posted_on":"2026-12-01","merchant":"Synthetic Shop","amount_cents":1,"currency":"USD","category":"supplies"}]');
  raise exception 'FAIL: changed ID accepted';
 exception when unique_violation then raise notice 'PASS: changed source ID rejected'; end;
end $$;
select pg_temp.assert_true((select count(*)=4 from spend.import_transactions),'conflict rolls back entire batch');
-- Direct table access cannot forge evaluation or actor metadata.
insert into spend.import_transactions(company_id,source,source_id,posted_on,merchant,amount_cents,currency,category,review_state,policy_version,policy_reason,imported_by)
 values('20000000-0000-0000-0000-000000000001','synthetic-csv-v1','syn-forged','2026-12-01','Synthetic Shop',20000,'USD','travel','no_flag','fake','fake','10000000-0000-0000-0000-000000000002');
select pg_temp.assert_true((select review_state='pending_review' and policy_version='usd-over-100-v1' and imported_by=auth.uid() from spend.import_transactions where source_id='syn-forged'),'direct insert cannot forge policy result or actor');
do $$ begin
 begin update spend.import_transactions set amount_cents=1; raise exception 'FAIL: update allowed';
 exception when insufficient_privilege then raise notice 'PASS: rows immutable'; end;
 begin insert into spend.import_policies(company_id) values('20000000-0000-0000-0000-000000000002'); raise exception 'FAIL: cross tenant policy';
 exception when insufficient_privilege then raise notice 'PASS: cross tenant approval blocked'; end;
 begin perform spend.import_synthetic_csv('20000000-0000-0000-0000-000000000002','[]'); raise exception 'FAIL: cross tenant import';
 exception when insufficient_privilege then raise notice 'PASS: cross tenant import blocked'; end;
end $$;
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000002","aal":"aal2","role":"authenticated"}',true);
select pg_temp.assert_true((select count(*)=0 from spend.import_transactions),'other tenant cannot read rows');
insert into spend.import_policies(company_id) values('20000000-0000-0000-0000-000000000002');
select pg_temp.assert_true(spend.import_synthetic_csv('20000000-0000-0000-0000-000000000002','[{"source":"synthetic-csv-v1","source_id":"syn-a","posted_on":"2026-12-01","merchant":"Synthetic Shop","amount_cents":10000,"currency":"USD","category":"supplies"}]')=1,'same source ID independent across tenants; CFO allowed');
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000003","aal":"aal2","role":"authenticated"}',true);
select pg_temp.assert_true((select count(*)=0 from spend.import_transactions),'viewer cannot read company-wide imports');
do $$ begin
 begin perform spend.import_synthetic_csv('20000000-0000-0000-0000-000000000001','[]'); raise exception 'FAIL: viewer import';
 exception when insufficient_privilege then raise notice 'PASS: viewer cannot import'; end;
end $$;
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000001","aal":"aal1","role":"authenticated"}',true);
select pg_temp.assert_true(not spend.can_import_synthetic('20000000-0000-0000-0000-000000000001'),'MFA required');
reset role;
update spend.members set app_access=false where user_id='10000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-0000-0000-000000000001","aal":"aal2","role":"authenticated"}',true);
select pg_temp.assert_true(not spend.can_import_synthetic('20000000-0000-0000-0000-000000000001'),'disabled app access denied');
set local role anon;
do $$ begin
 begin perform spend.import_synthetic_csv('20000000-0000-0000-0000-000000000001','[]'); raise exception 'FAIL: anonymous import';
 exception when insufficient_privilege then raise notice 'PASS: anonymous denied'; end;
end $$;
rollback;
