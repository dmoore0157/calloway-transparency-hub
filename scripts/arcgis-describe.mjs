// Describe an ArcGIS REST service or layer: prints the layer list, fields and coded domains. Used while wiring up
// scripts/build-roads-kytc.mjs. Usage: NODE_USE_ENV_PROXY=1 node scripts/arcgis-describe.mjs <url> [--fields] [--sample "<where>"]
const [url, ...rest] = process.argv.slice(2);
if (!url) { console.error('usage: node scripts/arcgis-describe.mjs <service-or-layer-url> [--fields] [--sample <where>]'); process.exit(2); }
const get = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': 'calloway-transparency-hub/roads (build script)' } }); if (!r.ok) throw new Error(`${r.status} ${u}`); const t = await r.text(); try { return JSON.parse(t); } catch { throw new Error('not JSON: ' + t.slice(0, 300)); } };
const j = await get(url + (url.includes('?') ? '&' : '?') + 'f=json');
if (j.error) { console.log(JSON.stringify(j.error)); process.exit(1); }
if (j.layers && !j.fields) { console.log(j.serviceDescription?.slice(0, 300) ?? ''); for (const l of j.layers) console.log(`${l.id}\t${l.name}\t${l.geometryType ?? ''}\tparent=${l.parentLayerId}`); }
if (j.fields) {
  console.log(`name=${j.name} type=${j.geometryType} max=${j.maxRecordCount} formats=${j.supportedQueryFormats} pagination=${j.advancedQueryCapabilities?.supportsPagination} sr=${j.extent?.spatialReference?.wkid}`);
  for (const f of j.fields) console.log(`${f.name}\t${f.type}\t${f.alias}${f.domain ? '\t' + JSON.stringify(f.domain.codedValues?.slice(0, 40) ?? f.domain) : ''}`);
}
const si = rest.indexOf('--sample');
if (si >= 0) { const where = rest[si + 1] ?? '1=1'; const s = await get(`${url}/query?where=${encodeURIComponent(where)}&outFields=*&returnGeometry=false&resultRecordCount=3&f=json`); console.log(JSON.stringify(s.features?.map((f) => f.attributes) ?? s, null, 1)); }
