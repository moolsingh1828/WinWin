// Test the actual inline editor logic without browser or npm dependencies.
const fs = require('node:fs')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const page = fs.readFileSync(__dirname + '/ReelDesk.html','utf8')
const source = page.split('<script>')[1].split('</script>')[0]
new vm.Script(source)
const nodes = new Map()
const document = {getElementById(id) {
  if (!nodes.has(id)) nodes.set(id, {})
  return nodes.get(id)
}}
const scope = vm.createContext({document,window:{},location:{protocol:'file:'},assert,clearInterval,structuredClone,confirm:()=>true})
vm.runInContext(source.slice(0,source.indexOf('try{let r=indexedDB.open')),scope)
vm.runInContext(`
show(4)
assert.match(el('view').innerHTML, /figure.webp/)
assert.equal(currentImageKey({design:{coat:'008800'}}),'portrait')
assert.equal(currentImageKey({design:{framing:'Full body'}}),'figure')
let form={elements:{namedItem: k=>({options:[{value:baseLook[k]},{value:studioDefaults[k]}]})}}
let oldStyle={coat:'123456',hair:'ab12ab',mood:'Joy'}
assert.equal(checkedStyle(oldStyle,form).framing,'Portrait')
assert.equal(checkedStyle(studioDefaults,form).framing,'Full body')
for(const extra of [{yaw:181},{brows:"unknown"},{hair:'<script>'},{age:'unknown'},{framing:'bad'}]){
  assert.throws(()=>checkedStyle({...oldStyle,...extra},form))
}
let castMember={id:'CHAR-001',name:'Ria',active:true,voice:'ria',design:oldStyle}
db.cast.push(castMember)
castKey=castMember.id
show(4)
assert.match(el('view').innerHTML,/portrait.webp/)
assert.equal(designTarget(),castMember)
assert.equal(settingsFor(castMember).coat,'123456')
assert.equal(currentImageKey(db),'figure')
assert.equal(checkedStyle({...oldStyle,yaw:180},form).yaw,180)
const a='data:image/png;base64,AAAA', b='data:image/png;base64,BBBB'
castMember.portrait=a;castMember.lastDesign={...baseLook}
let change={...baseLook,mood:'Laugh'}
archiveRender(castMember,change,b)
assert.equal(castMember.gallery.length,2)
assert.equal(castMember.gallery[0].png,a)
assert.equal(castMember.gallery[1].settings.mood,'Laugh')
change.mood='Sad'
assert.equal(castMember.gallery[1].settings.mood,'Laugh')
assert.throws(()=>archiveRender(castMember,change,'file:///bad'))
save=()=>{}
assignStill(1)
assert.equal(artwork({actor:castMember,emotion:'LAUGH'}),b)
assignStill(0)
assert.equal(artwork({actor:castMember,emotion:'Happy'}),a)
assert.equal(artwork({actor:castMember,emotion:'Joy'}),a)
db.sets.push({id:'BG-001',name:'Home'})
let episode={text:'[SCENE 01]\\n[BACKGROUND: HOME]\\n[RIA - LAUGH]\\nHaha!',clips:{}}
assert.equal(freeze(episode),true)
assert.equal(episode.snapshot.cast[0].gallery,undefined)
forgetStill(1)
assert.equal(castMember.portrait,a)
assert.equal(castMember.art.Laugh,b)
castMember.art.Laugh=a
assert.equal(artwork(parse(episode).lines[0]),b)
`,scope)
console.log('Editor checks passed')
