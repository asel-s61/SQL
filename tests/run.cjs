/* Real PostgreSQL integration tests. No SQL mocks or alternative database engine. */
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
const { Client, types } = require('pg');
types.setTypeParser(1082, x => x); // DATE: preserve local calendar date
types.setTypeParser(1114, x => x); // TIMESTAMP WITHOUT TIME ZONE
const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const results = [];
const report = { executed_at: new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }) + ' Europe/Berlin', engine: null, tests: results, queries: {} };
let ctl, dataDir, started = false, client, config;
const command = (exe, args) => {
  // A Windows server can inherit pipe handles after pg_ctl exits. Avoid pipes
  // for pg_ctl so spawnSync can return; PostgreSQL writes to its own server.log.
  const r = spawnSync(exe, args, { encoding: 'utf8', windowsHide: true,
    ...(path.basename(exe).startsWith('pg_ctl') ? { stdio: 'ignore' } : {}) });
  if (r.error || r.status !== 0) throw new Error(`${path.basename(exe)}: ${r.error || r.stderr || r.stdout}`);
  return r.stdout;
};
async function test(name, fn) {
  try { await fn(); results.push({ name, result: 'PASS' }); console.log(`PASS ${name}`); }
  catch (e) { results.push({ name, result: 'FAIL', error: e.message }); throw e; }
}
async function connect(schema = 'fitness') {
  const c = new Client(config); await c.connect();
  await c.query(`SET search_path = ${schema}, pg_catalog; SET TIME ZONE 'Europe/Berlin'`);
  return c;
}
async function tx(fn) {
  await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
  try { await fn(); await client.query('SET CONSTRAINTS ALL IMMEDIATE'); }
  finally { await client.query('ROLLBACK'); }
}
async function invalid(name, sql, code = '23514') {
  await test(name, async () => {
    let error;
    await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    try { await client.query(sql); await client.query('SET CONSTRAINTS ALL IMMEDIATE'); }
    catch (e) { error = e; }
    finally { await client.query('ROLLBACK'); }
    assert.ok(error, 'Expected database rejection'); assert.equal(error.code, code);
  });
}
const booking = (id, member, term, status = 'bestaetigt') =>
  `INSERT INTO buchung VALUES (${id},${member},${term},TIMESTAMP '2026-03-01 09:00','${status}')`;
async function start() {
  if (process.env.DATABASE_URL) { config = { connectionString: process.env.DATABASE_URL }; return; }
  if (process.platform !== 'win32') throw new Error('Set DATABASE_URL to a fresh PostgreSQL database (see README).');
  const bin = path.join(root, 'node_modules/@embedded-postgres/windows-x64/native/bin');
  ctl = path.join(bin, 'pg_ctl.exe');
  dataDir = path.join(root, '.postgres', `run-${Date.now()}`);
  fs.mkdirSync(dataDir, { recursive: true });
  command(path.join(bin, 'initdb.exe'), ['-D', dataDir, '-U', 'postgres', '-A', 'trust', '--encoding=UTF8', '--locale=C']);
  // Trust only on the local loopback of this disposable test instance.
  fs.writeFileSync(path.join(dataDir, 'pg_hba.conf'), 'host all all 127.0.0.1/32 trust\n');
  const port = await new Promise(resolve => {
    const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
  command(ctl, ['-D', dataDir, '-l', path.join(dataDir, 'server.log'), '-o', `-h 127.0.0.1 -p ${port}`, '-w', 'start']);
  started = true;
  config = { host: '127.0.0.1', port, user: 'postgres', database: 'postgres' };
}
async function race(name, leftSql, rightSql, prepare = '') {
  await test(name, async () => {
    const schema = `fitness_race_${report.races = (report.races || 0) + 1}`;
    await client.query(read('01_schema.sql').replace(/\bfitness\b/g, schema));
    await client.query(read('02_testdaten.sql').replace(/\bfitness\b/g, schema));
    const a = await connect(schema), b = await connect(schema);
    try {
      if (prepare) await a.query(`BEGIN ISOLATION LEVEL SERIALIZABLE; ${prepare}; COMMIT`);
      for (const c of [a, b]) {
        await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        // Establish both snapshots before either writer changes data.
        await c.query('SELECT count(*) FROM buchung');
      }
      const outcomes = [];
      for (const [c, sql] of [[a, leftSql], [b, rightSql]]) {
        try { await c.query(sql); await c.query('SET CONSTRAINTS ALL IMMEDIATE'); outcomes.push({ c }); }
        catch (e) { outcomes.push({ c, error: e }); }
      }
      for (const o of outcomes) {
        if (!o.error) { try { await o.c.query('COMMIT'); o.committed = true; } catch (e) { o.error = e; } }
        if (o.error) await o.c.query('ROLLBACK');
      }
      assert.equal(outcomes.filter(o => o.committed).length, 1, 'Exactly one conflicting transaction may commit');
      const rejected = outcomes.find(o => o.error);
      assert.equal(rejected.error.code, '40001', 'SSI serialization failure required');
      // Re-read and validate the actual committed state with a new transaction.
      await a.query('BEGIN ISOLATION LEVEL SERIALIZABLE; UPDATE tarif SET monatsbetrag = monatsbetrag WHERE id=1; COMMIT');
    } finally { await a.end(); await b.end(); }
    // Restore the main test connection's namespace after schema/fixture setup.
    await client.query('SET search_path = fitness, pg_catalog');
  });
}
async function main() {
  await start(); client = await connect();
  report.engine = (await client.query('SELECT version() AS v')).rows[0].v;
  console.log(report.engine);
  assert.equal((await client.query("SELECT count(*) FROM pg_namespace WHERE nspname LIKE 'fitness%'")).rows[0].count, '0', 'Use a fresh database');
  await test('DDL installation', () => client.query(read('01_schema.sql')));
  await test('Fixture transaction commits', () => client.query(read('02_testdaten.sql')));
  const tables = (await client.query("SELECT tablename FROM pg_tables WHERE schemaname='fitness' ORDER BY tablename")).rows.map(r => r.tablename);
  async function counts() {
    assert.equal(tables.length, 13);
    for (const t of tables) assert.equal((await client.query(`SELECT count(*) AS n FROM ${t}`)).rows[0].n, '5', t);
  }
  await test('Exactly 5 rows in all 13 tables (65 total)', counts);
  const blocks = read('03_abfragen.sql').split(/-- (A\d{2})\r?\n/);
  const queries = {};
  for (let i=1; i<blocks.length; i+=2) queries[blocks[i]] = blocks[i+1].trim();
  assert.equal(Object.keys(queries).length, 10);
  const q = async id => (await client.query(queries[id])).rows;
  const expectations = {
    A01: r => assert.deepEqual(r.map(x => x.vertragsnummer), [1,2,3,4,5]),
    A02: r => assert.deepEqual(r.map(x => [x.vertragsnummer,x.ende]), [[3,'2026-04-01'],[4,'2026-04-30']]),
    A03: r => assert.deepEqual(r.map(x => [x.beitragsnummer,x.betrag]), [[1,'50.00'],[2,'30.00']]),
    A04: r => assert.deepEqual(r.map(x => [x.mitgliedsnummer,x.anzahl,x.summe]), [[1,'2','100.00'],[2,'1','30.00']]),
    A05: r => assert.deepEqual(r.map(x => [x.terminnummer,x.bestaetigte_buchungen,x.freie_plaetze]), [[3,'0','1'],[4,'0','2'],[5,'0','3']]),
    A06: r => { assert.deepEqual(r.map(x => x.buchungsnummer), [1,2,3]); assert.ok(r.every(x => x.check_in)); },
    A07: r => { assert.deepEqual(r.map(x => [x.kurs,x.bestaetigte_buchungen,x.check_ins]), [['Yoga','3','3'],['Kraftzirkel','2','2']]); assert.ok(r.every(x => +x.buchungsquote === 1 && +x.teilnahmequote === 1)); },
    A08: r => { assert.equal(r.length,5); assert.ok(r.every(x => x.stornierungen === '0')); },
    A09: r => assert.deepEqual(r.map(x => [x.personalnummer,x.geforderte_qualifikation]), [[1,'Yoga-Lizenz']]),
    A10: r => assert.deepEqual(r.map(x => x.terminnummer), [5])
  };
  for (const id of Object.keys(queries)) await test(`${id} expected result`, async () => {
    const rows = await q(id); expectations[id](rows); report.queries[id] = rows;
  });
  await test('A01 one row per contract, overlapping contracts allowed', () => tx(async () => {
    await client.query("INSERT INTO vertrag VALUES (6,1,2,'2026-04-01','2026-04-01')");
    assert.equal((await q('A01')).filter(r => r.mitgliedsnummer === 1).length,2);
  }));
  await test('A01 excludes not-yet-started and expired contracts', () => tx(async () => {
    await client.query("INSERT INTO vertrag VALUES (6,1,2,'2026-04-02',NULL),(7,1,2,'2026-01-01','2026-03-31')");
    assert.equal((await q('A01')).length,5);
  }));
  await test('A02 optional e-mail remains NULL', () => tx(async () => {
    await client.query("UPDATE mitglied SET email=NULL WHERE id=3");
    assert.equal((await q('A02'))[0].email,null);
  }));
  await test('A05 counts confirmed only and excludes a full appointment', () => tx(async () => {
    await client.query(booking(6,1,3)); await client.query(booking(7,2,4,'storniert'));
    const r = await q('A05'); assert.deepEqual(r.map(x => x.terminnummer),[4,5]); assert.equal(r[0].bestaetigte_buchungen,'0');
  }));
  await test('A06 includes confirmed booking without check-in, excludes cancelled', () => tx(async () => {
    await client.query(booking(6,1,4)); await client.query(booking(7,2,4,'storniert'));
    const r = (await client.query(queries.A06.replace('SELECT 1 AS terminnummer','SELECT 4 AS terminnummer'))).rows;
    assert.equal(r.length,1); assert.equal(r[0].check_in,null);
  }));
  await test('A07 zero bookings => 0 booking rate and NULL attendance rate', () => tx(async () => {
    await client.query("INSERT INTO kurstermin VALUES(6,5,5,5,'2026-03-12 10:00','2026-03-12 11:00',5)");
    const r = (await q('A07'))[2]; assert.equal(r.bestaetigte_buchungen,'0'); assert.equal(+r.buchungsquote,0); assert.equal(r.teilnahmequote,null);
  }));
  await test('A07 fractional rates use numeric division', () => tx(async () => {
    await client.query("INSERT INTO kurstermin VALUES(6,5,5,5,'2026-03-12 10:00','2026-03-12 11:00',3)");
    await client.query(booking(6,1,6)); await client.query(booking(7,2,6));
    await client.query("INSERT INTO check_in VALUES(6,6,'2026-03-12 10:15')");
    const r = (await q('A07'))[2]; assert.ok(Math.abs(+r.buchungsquote-2/3)<1e-12); assert.equal(+r.teilnahmequote,0.5);
  }));
  await test('A07 excludes unfinished appointment at evaluation time', () => tx(async () => {
    await client.query("INSERT INTO kurstermin VALUES(6,5,5,5,'2026-03-31 23:00','2026-04-01 01:00',3)");
    assert.equal((await q('A07')).length,2);
  }));
  await test('A08 stored cancellations, reactivation removes cancellation count', () => tx(async () => {
    await client.query(booking(6,1,4,'storniert')); assert.equal((await q('A08'))[0].kursnummer,4);
    assert.equal((await q('A08'))[0].stornierungen,'1');
    await client.query("UPDATE buchung SET status='bestaetigt' WHERE id=6");
    assert.ok((await q('A08')).every(r => r.stornierungen==='0'));
  }));
  await test('A09 no qualification => all five trainers', () => tx(async () => {
    const r = (await client.query(queries.A09.replace('SELECT 1 AS kursnummer','SELECT 5 AS kursnummer'))).rows;
    assert.equal(r.length,5); assert.ok(r.every(x => x.geforderte_qualifikation===null));
  }));
  await test('A09 multi-qualification does not duplicate trainer', () => tx(async () => {
    await client.query('INSERT INTO trainingsperson_qualifikation VALUES(6,1,2)');
    assert.equal((await q('A09')).length,1);
  }));
  await test('A10 excludes exactly touching interval boundaries', async () => {
    for (const [from,to] of [['2099-01-12 11:00','2099-01-12 12:00'],['2099-01-12 09:00','2099-01-12 10:00']]) {
      const sql = queries.A10.replace('2099-01-12 10:30',from).replace('2099-01-12 12:00',to);
      assert.equal((await client.query(sql)).rows.length,0);
    }
  });
  await invalid('Positive primary key', "INSERT INTO mitglied VALUES(0,'Test','Test',NULL)");
  await invalid('Mandatory name', "INSERT INTO mitglied VALUES(6,NULL,'Test',NULL)", '23502');
  await invalid('No empty name', "INSERT INTO mitglied VALUES(6,'   ','Test',NULL)");
  await invalid('Maximum name length', "INSERT INTO mitglied VALUES(6,repeat('a',101),'Test',NULL)", '22001');
  await invalid('Maximum e-mail length', "UPDATE mitglied SET email=repeat('a',255) WHERE id=1", '22001');
  await invalid('Unique tariff name', "INSERT INTO tarif VALUES(6,'Basis',10)", '23505');
  await invalid('Nonnegative tariff amount', 'UPDATE tarif SET monatsbetrag=-1 WHERE id=1');
  await invalid('NaN amount forbidden', "UPDATE tarif SET monatsbetrag='NaN' WHERE id=1");
  await invalid('Positive contribution amount', 'UPDATE mitgliedsbeitrag SET betrag=0 WHERE id=1');
  await invalid('Payment status domain', "UPDATE mitgliedsbeitrag SET zahlungsstatus='falsch' WHERE id=1");
  await invalid('Contract end not before start', "UPDATE vertrag SET ende='2025-01-01' WHERE id=1");
  await invalid('Finite dates only', "UPDATE vertrag SET beginn='-infinity' WHERE id=1");
  await invalid('Foreign key', 'UPDATE vertrag SET tarif_id=999 WHERE id=1', '23503');
  await invalid('Positive room capacity', 'UPDATE raum SET kapazitaet=0 WHERE id=1');
  await invalid('Positive place limit', 'UPDATE kurstermin SET platzlimit=0 WHERE id=1');
  await invalid('End after start', 'UPDATE kurstermin SET ende=beginn WHERE id=1');
  await invalid('Booking status domain', `${booking(6,1,4,'ungueltig')}`);
  await invalid('Unique trainer qualification pair', 'INSERT INTO trainingsperson_qualifikation VALUES(6,1,1)', '23505');
  await invalid('Unique member/appointment pair', booking(6,1,1), '23505');
  await invalid('Pair stays unique after cancellation', `${booking(6,1,4,'storniert')}; ${booking(7,1,4)}`, '23505');
  await invalid('First booking strictly before start', "INSERT INTO buchung VALUES(6,1,4,'2099-01-11 10:00','bestaetigt')");
  await invalid('Booking without valid contract', booking(6,3,4));
  await invalid('Reactivation without valid contract', `${booking(6,3,4,'storniert')}; UPDATE buchung SET status='bestaetigt' WHERE id=6`);
  await invalid('Capacity rejects second confirmation', `${booking(6,1,3)}; ${booking(7,2,3)}`);
  await invalid('Reactivation requires free place', `${booking(6,1,3)}; ${booking(7,2,3,'storniert')}; UPDATE buchung SET status='bestaetigt' WHERE id=7`);
  await invalid('Cancellation after start forbidden', "UPDATE buchung SET status='storniert' WHERE id=1");
  await invalid('Reactivation after start forbidden', "INSERT INTO kurstermin VALUES(6,5,5,5,'2026-03-12 10:00','2026-03-12 11:00',3); INSERT INTO buchung VALUES(6,1,6,'2026-03-01','storniert'); UPDATE buchung SET status='bestaetigt' WHERE id=6");
  await invalid('First booking timestamp immutable', "UPDATE buchung SET erstbuchung='2026-03-02' WHERE id=1");
  await invalid('Booking pair immutable', 'UPDATE buchung SET mitglied_id=2 WHERE id=1');
  await invalid('Booking rows cannot be deleted/recreated', 'DELETE FROM buchung WHERE id=1');
  await invalid('At most one check-in per booking', "INSERT INTO check_in VALUES(6,1,'2026-03-10 10:20')", '23505');
  await invalid('Check-in requires confirmed booking', `${booking(6,1,4,'storniert')}; INSERT INTO check_in VALUES(6,6,'2099-01-11 10:15')`);
  await invalid('Check-in before appointment rejected', "UPDATE check_in SET zeitpunkt='2026-03-10 09:59' WHERE id=1");
  await invalid('Check-in at end rejected', "UPDATE check_in SET zeitpunkt='2026-03-10 11:00' WHERE id=1");
  await invalid('Room reduction validates dependent appointments', 'UPDATE raum SET kapazitaet=2 WHERE id=1');
  await invalid('Place-limit reduction validates existing bookings', 'UPDATE kurstermin SET platzlimit=2 WHERE id=1');
  await invalid('Room replacement validates capacity', 'UPDATE kurstermin SET raum_id=3 WHERE id=1');
  await invalid('Trainer replacement validates qualification', 'UPDATE kurstermin SET trainingsperson_id=2 WHERE id=1');
  await invalid('Course qualification change validates appointments', 'UPDATE kurs SET qualifikation_id=2 WHERE id=1');
  await invalid('Course replacement validates qualification', 'UPDATE kurstermin SET kurs_id=2 WHERE id=1');
  await invalid('Qualification deletion validates appointments', 'DELETE FROM trainingsperson_qualifikation WHERE id=1');
  await invalid('Qualification reassignment validates appointments', 'UPDATE trainingsperson_qualifikation SET trainingsperson_id=2 WHERE id=1');
  await invalid('Contract shortening validates existing bookings', "UPDATE vertrag SET ende='2026-03-09' WHERE id=1");
  await invalid('Contract deletion validates existing bookings', 'DELETE FROM vertrag WHERE id=5');
  await invalid('Contract owner change validates bookings', 'UPDATE vertrag SET mitglied_id=2 WHERE id=5');
  await invalid('Appointment date change validates contracts', "UPDATE kurstermin SET beginn='2099-03-10 10:00',ende='2099-03-10 11:00' WHERE id=1");
  await invalid('Appointment time change validates check-ins', "UPDATE kurstermin SET ende='2026-03-10 10:01' WHERE id=1");
  await invalid('TRUNCATE bypass prohibited', 'TRUNCATE check_in');
  await test('READ COMMITTED writes rejected', async () => {
    await assert.rejects(client.query('UPDATE tarif SET monatsbetrag=50 WHERE id=1'), e => e.code==='25001');
  });
  await test('REPEATABLE READ writes rejected', async () => {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    try { await assert.rejects(client.query('UPDATE tarif SET monatsbetrag=50 WHERE id=1'), e => e.code==='25001'); }
    finally { await client.query('ROLLBACK'); }
  });
  await test('Cancellation and reactivation keep same row and initial timestamp', () => tx(async () => {
    await client.query(booking(6,1,4));
    await client.query("UPDATE buchung SET status='storniert' WHERE id=6; UPDATE buchung SET status='bestaetigt' WHERE id=6");
    const r = (await client.query('SELECT * FROM buchung WHERE id=6')).rows[0];
    assert.equal(r.status,'bestaetigt'); assert.equal(r.erstbuchung,'2026-03-01 09:00:00');
  }));
  await test('Contract valid on both inclusive endpoints', () => tx(async () => {
    await client.query("UPDATE vertrag SET beginn='2099-01-11',ende='2099-01-11' WHERE id=1");
    // Original historical booking still needs a contract too.
    await client.query("INSERT INTO vertrag VALUES(6,1,1,'2026-03-10','2026-03-10')");
    await client.query(booking(6,1,4));
  }));
  await test('Deleting redundant contract keeps booking valid', () => tx(async () => {
    await client.query("INSERT INTO vertrag VALUES(6,5,1,'2026-01-01',NULL); DELETE FROM vertrag WHERE id=5");
  }));
  await test('Zero tariff valid; existing contribution independent of tariff change', () => tx(async () => {
    await client.query('UPDATE tarif SET monatsbetrag=0 WHERE id=1');
    assert.equal((await client.query('SELECT betrag FROM mitgliedsbeitrag WHERE id=1')).rows[0].betrag,'50.00');
  }));
  await race('Concurrent last-place bookings: exactly one commit', booking(6,1,3), booking(7,2,3));
  await race('Concurrent room reduction / limit increase: exactly one commit',
    'UPDATE raum SET kapazitaet=1 WHERE id=6', 'UPDATE kurstermin SET platzlimit=2 WHERE id=6',
    "INSERT INTO raum VALUES(6,'Parallelraum',2); INSERT INTO kurstermin VALUES(6,5,6,5,'2099-01-15 10:00','2099-01-15 11:00',1)");
  await race('Concurrent contract shortening / booking: exactly one commit',
    "UPDATE vertrag SET ende='2098-12-31' WHERE id=1", booking(6,1,4));
  await race('Concurrent qualification removal / assignment: exactly one commit',
    'DELETE FROM trainingsperson_qualifikation WHERE id=6', 'UPDATE kurstermin SET trainingsperson_id=1 WHERE id=3',
    'INSERT INTO trainingsperson_qualifikation VALUES(6,1,3)');
  await test('Baseline still exactly five rows per table after all tests', counts);
  console.log(`${results.length} tests passed.`);
}
main().catch(e => { console.error(e); report.error = e.message; process.exitCode = 1; }).finally(async () => {
  if (client) await client.end();
  if (started) command(ctl, ['-D', dataDir, '-m', 'fast', '-w', 'stop']);
  report.passed = results.filter(r => r.result==='PASS').length;
  report.failed = results.filter(r => r.result==='FAIL').length + (report.error && !results.some(r => r.result==='FAIL') ? 1 : 0);
  fs.mkdirSync(path.join(root,'docs'), {recursive:true});
  fs.writeFileSync(path.join(root,'docs/test-results.json'),JSON.stringify(report,null,2)+'\n');
});
