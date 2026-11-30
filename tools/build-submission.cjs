const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const report = JSON.parse(read('docs/test-results.json'));
if (report.failed || !report.engine || report.passed !== report.tests.length) throw new Error('A successful test report is required. Run npm test first.');
let md = read('docs/technik.md').replace('# Technische Dokumentation: Fitnessstudio', '# Abgabefassung: Fitnessstudio – Kapitel 2.1–2.7');
md = md.replace('## 2.2 Transformation', 'Persönliche Prüfung des Entwurfs: Datum: ____________________  Unterschrift: ____________________\n\n## 2.2 Transformation');
for (const [marker,file] of [['SCHEMA','01_schema.sql'],['FIXTURES','02_testdaten.sql'],['QUERIES','03_abfragen.sql']]) {
  // A callback preserves PostgreSQL dollar quoting ($$); a replacement string
  // would treat $$ as JavaScript's replacement escape and corrupt the SQL.
  md = md.replace(`<!-- SQL_${marker} -->`, () => '### Vollständiger SQL-Text: '+file+'\n\n```sql\n'+read(file).trim()+'\n```');
}
for (const file of ['01_schema.sql','02_testdaten.sql','03_abfragen.sql']) {
  if (!md.includes(read(file).trim())) throw new Error('SQL text was altered: '+file);
}
md += [
  '', '', '## 2.7 Zusicherung nach persönlicher Prüfung', '',
  `Ausgeführte Tests: ${report.executed_at}. Datenbanksystem: ${report.engine}.`,
  `Ergebnis: ${report.passed} Tests bestanden, ${report.failed} fehlgeschlagen.`,
  'Die Tests wurden mit `npm.cmd test` ausgeführt. Sie prüfen A01–A10,',
  'genau fünf Zeilen je Tabelle, Grenzwerte, ungültige Buchungen und abhängige Änderungen.',
  'Vier Konflikttests mit zwei Datenbanksitzungen ergaben jeweils einen Commit',
  'und einen Serialisierungsfehler (40001). Das vollständige maschinenlesbare',
  'Protokoll liegt in docs/test-results.json. Ein PDF-Export wurde nicht ausgeführt;',
  'bei eigenem Export sind Darstellung und Kopierbarkeit des SQL-Texts zu prüfen.', '',
  'Verwendete KI-Werkzeuge: OpenAI Codex, KI-Assistent in dieser Sitzung, für',
  'Modellprüfung, relationales Schema, SQL, synthetische Testdaten, Tests und',
  'Dokumentation. Die genaue Modellkennung wird nicht behauptet. GitHub-Connector,',
  'Git, PowerShell, Node.js und PostgreSQL waren Ausführungs- und Prüfwerkzeuge.', '',
  'Die folgende Erklärung ist ein auszufüllender Entwurf. Sie wird erst durch',
  'die persönliche Prüfung und Unterschrift der abgebenden Person wirksam.',
  'Die KI gibt keine persönliche Eigenständigkeitszusicherung ab.', '',
  'Ich habe den fachlichen Entwurf, die SQL-Umsetzung und die angegebenen',
  'Testergebnisse persönlich geprüft. Die eingesetzten Hilfsmittel und',
  'KI-Werkzeuge sind offengelegt. Notwendige Anpassungen an die für meine',
  'Abgabe geltenden Vorgaben habe ich vorgenommen.', '',
  'Name: ________________________________________', '',
  'Ort, Datum: ___________________________________', '',
  'Unterschrift: __________________________________', '',
  'Eigene Prüfanmerkungen / noch zu klärende Punkte:', '',
  '____________________________________________________________', '',
  '____________________________________________________________', '',
  '### Tatsächliche Testliste', ''
].join('\n');
md += '\n'+report.tests.map(t => `- ${t.result}: ${t.name}`).join('\n')+'\n';
// Small, dependency-free renderer for the deliberately restricted document:
// headings, paragraphs, ordered/unordered lists, GFM tables and fenced code.
const escape = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const inline = s => escape(s).replace(/`([^`]+)`/g,'<code>$1</code>');
const lines = md.split(/\r?\n/); const html = [];
for (let i=0;i<lines.length;) {
  const l = lines[i];
  if (!l.trim()) { i++; continue; }
  if (l.startsWith('```')) {
    const body=[]; for(i++;i<lines.length && !lines[i].startsWith('```');i++) body.push(lines[i]);
    html.push('<pre><code>'+escape(body.join('\n'))+'</code></pre>'); i++; continue;
  }
  const heading = /^(#{1,6}) (.*)$/.exec(l);
  if (heading) { const n=heading[1].length; html.push(`<h${n}>${inline(heading[2])}</h${n}>`); i++; continue; }
  if(l.startsWith('|')) {
    const rows=[]; while(i<lines.length && lines[i].startsWith('|')) rows.push(lines[i++]);
    html.push('<table>');
    rows.forEach((row,j)=> {
      if (j===1 && /^\|[-:| ]+\|$/.test(row)) return;
      const tag=j===0?'th':'td';
      html.push('<tr>'+row.slice(1,-1).split('|').map(c=>`<${tag}>${inline(c.trim())}</${tag}>`).join('')+'</tr>');
    }); html.push('</table>'); continue;
  }
  if (/^(\d+\. |- )/.test(l)) {
    const ordered=/^\d/.test(l), tag=ordered?'ol':'ul'; html.push(`<${tag}>`);
    while(i<lines.length && (ordered ? /^\d+\. / : /^- /).test(lines[i])) {
      html.push('<li>'+inline(lines[i++].replace(/^(\d+\. |- )/,''))+'</li>');
    } html.push(`</${tag}>`); continue;
  }
  const para=[];
  while(i<lines.length && lines[i].trim() && !/^(#|\||```|\d+\. |- )/.test(lines[i])) para.push(lines[i++]);
  html.push('<p>'+inline(para.join(' '))+'</p>');
}
const out = path.join(root,'abgabe-lokal'); fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'Abgabefassung.md'),md);
fs.writeFileSync(path.join(out,'Abgabefassung.html'), `<!doctype html>
<html lang="de"><meta charset="utf-8"><title>Fitnessstudio – Abgabefassung</title>
<style>
@page {size:A4; margin:18mm} body{font:11pt/1.45 Arial,sans-serif;max-width:180mm;margin:20px auto;color:#111}
h1{font-size:22pt}h2{font-size:17pt;margin-top:24pt}h3{font-size:12pt} h1,h2,h3{break-after:avoid}
table{border-collapse:collapse;font-size:9pt;width:100%;margin:12pt 0}th,td{border:1px solid #999;padding:5px;text-align:left;vertical-align:top}tr{break-inside:avoid}
pre{font:8pt/1.35 Consolas,'Courier New',monospace;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid #bbb;padding:8px}code{font-family:Consolas,'Courier New',monospace}
@media print{body{margin:0;max-width:none}h2{break-before:page}pre{border:0;padding:0}}
</style><body>${html.join('\n')}</body></html>`);
console.log('Created abgabe-lokal/Abgabefassung.md and Abgabefassung.html (local only).');
