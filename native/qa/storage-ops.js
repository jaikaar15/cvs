// Loaded only by the separate native QA executable; never bundled by native/build.sh.
// Parameters are supplied by WKWebView.callAsyncJavaScript, not interpolated into code.
const libraryKey = 'cvs.autonomous.v1';
const markerKey = 'cvs.native-storage-qa.v1';
const names = ['CVS QA original', 'CVS QA legacy', 'CVS QA routine'];
const fourthName = 'CVS QA after upgrade';
const plan = {version:1,kind:'plan',name:names[0],robot:'robohive',scenario:'basic',outcome:'motion',waypoints:[{x:0,y:20*.0254,actions:[]}]};
const fixture = [plan, {...plan,name:names[1],waypoints:[{x:60*.0254,y:20*.0254,actions:[]}]},
  {version:1,kind:'routine',name:names[2],robot:'robohive',scenario:'basic',outcome:'motion',commands:[{kind:'wait',seconds:.1}]}];
if (location.origin !== 'http://127.0.0.1:5186') throw Error('Unexpected QA origin');
if (!/^[0-9a-f-]{36}$/i.test(nonce)) throw Error('Missing QA session identifier');
if (!['seed', 'inspect'].includes(mode)) throw Error('Unsupported QA operation');
const current = localStorage.getItem(libraryKey);
const marker = localStorage.getItem(markerKey);
if (mode === 'seed') {
  // A seed is never an overwrite, including an empty/corrupt library or another QA session.
  if (current !== null || marker !== null) throw Error('Refusing to replace existing storage; inspect it or use a fresh disposable account');
  localStorage.setItem(markerKey, nonce);
  try { localStorage.setItem(libraryKey, JSON.stringify(fixture)); }
  catch(error) { localStorage.removeItem(markerKey); throw error; }
}
if (localStorage.getItem(markerKey) !== nonce) throw Error('This library does not belong to the initialized QA session');
const raw = localStorage.getItem(libraryKey);
let entries;
try { entries = JSON.parse(raw ?? 'null'); }
catch { throw Error('Invalid library JSON; contents withheld and unchanged'); }
const allowed = new Set([...names, fourthName]);
if (!Array.isArray(entries) || entries.length < 3 || entries.length > 4 ||
    entries.some(p => !p || typeof p !== 'object' || !allowed.has(p.name)) ||
    new Set(entries.map(p => p.name)).size !== entries.length || names.some(n => !entries.some(p => p.name === n))) {
  throw Error('Unexpected library entries; contents withheld and unchanged');
}
return JSON.stringify({mode,origin:location.origin,libraryKey,nonce,count:entries.length,names:entries.map(p=>p.name),entries});
