// Интеграционные проверки логики редакторов. Рендеринг и события DOM проверяет Chromium.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const folder = await mkdtemp(join(tmpdir(), 'house-'));
after(() => rm(folder, {recursive:true, force:true}));
const src = new URL('../custom_components/sberstack_ui/www/house/', import.meta.url);
await cp(src, join(folder, 'house'), {recursive:true});
await writeFile(join(folder, 'package.json'), '{"type":"module"}');
const defined = {};
globalThis.customElements = {define:(key, cls) => { defined[key] = cls; }, get: key => defined[key]};
await writeFile(join(folder, 'ui.js'), `
  export const define = customElements.define;
  export class LitElement {
    connectedCallback() {}
    disconnectedCallback() {}
    dispatchEvent(e) { this.event = e; }
  }
  export const html = (strings, ...values) => ({strings, values});
  export const css = html;
  export const base = css, controls = css;
`);
const load = name => import(pathToFileURL(join(folder, 'house', name)));
await load("components/intent-modal.js");
const {conditionError, newCondition} = await load("components/condition-editor.js");
const {SberhomeSpeakerSettings} = await load("components/speaker-settings.js");
const {DICTS} = await load("i18n/dicts.js");
const {parseSchedule,buildSchedule,editableSchedule,scheduleError} = await load("schedules.js");
const {automationYaml} = await load("components/intent-automation.js");

test("Совпадение словарей и подстановок", () => {
  assert.deepEqual(Object.keys(DICTS.en).sort(), Object.keys(DICTS.ru).sort());
  const placeholders = value => Array.from(value.matchAll(/\{(\w+)\}/g), m => m[1]).sort();
  for (const [language, entries] of Object.entries(DICTS)) {
    for (const [key, value] of Object.entries(entries)) {
      assert.ok(DICTS.ru[key], language + "." + key);
      assert.deepEqual(placeholders(value), placeholders(DICTS.ru[key]), language + "." + key);
    }
  }
});

test("Продолжение для стереопары соответствует контракту автоматики HA", () => {
  const yaml = automationYaml({id:"001", name:"Утро"}, "music",
    {id:"media_player.pair", name:"Пара", device:"ha-pair"}, true, 'Рок: "утро"');
  assert.match(yaml, /scenario_id: "001"/);
  assert.match(yaml, /trigger_type: PHRASES/);
  assert.ok(yaml.includes('device_id: ["ha-pair"]'));
  assert.ok(yaml.includes('query: ' + JSON.stringify('Рок: "утро"')));
});

test("intent action reorder preserves draft selection and save", async () => {
  const Modal = defined['sberstack-house-intent-modal'];
  const source = {
    id: 'sc-1', name: 'Порядок', phrases: ['проверка'], is_ha_managed: true,
    actions: [
      {type: 'trigger_notify', data: {delay_seconds: 15}},
      {type: 'tts', data: {phrase: 'Готово', device_ids: ['speaker-1']}},
      {type: 'speaker_text', data: {text: 'Привет', device_id: 'speaker-1'}},
    ],
  };
  const snapshot = structuredClone(source);
  function makeModal(intent = source) {
    const modal = new Modal();
    modal.intent = intent;
    modal.willUpdate(new Map([['intent', null]]));
    return modal;
  }

  // Moving either direction preserves the selected action, even when crossed.
  for (const [idx, offset] of [[0, 1], [1, -1], [1, 1], [2, -1]]) {
    for (const selected of [null, 0, 1, 2]) {
      const modal = makeModal();
      modal._editingActionIdx = selected;
      const actions = modal._draft.actions;
      const active = selected === null ? null : actions[selected];
      const moved = actions[idx];
      modal._onMoveAction(idx, offset);
      assert.notEqual(modal._draft.actions, actions);
      assert.equal(modal._draft.actions[idx + offset], moved);
      assert.deepEqual(actions, snapshot.actions);
      assert.equal(modal._editingActionIdx === null ? null :
        modal._draft.actions[modal._editingActionIdx], active);
    }
  }

  const modal = makeModal();
  for (const [idx, offset] of [[0, -1], [2, 1], [-1, 1], [3, -1]]) {
    const before = modal._draft;
    modal._onMoveAction(idx, offset);
    assert.equal(modal._draft, before);
  }
  const single = makeModal({...source, actions: [source.actions[0]]});
  for (const offset of [-1, 1]) {
    const before = single._draft;
    single._onMoveAction(0, offset);
    assert.equal(single._draft, before);
  }
  const readOnly = makeModal({...source, is_ha_managed: false});
  const beforeReadOnly = readOnly._draft;
  readOnly._onMoveAction(0, 1);
  assert.equal(readOnly._draft, beforeReadOnly);
  const unknown = makeModal({...source, actions: [
    {type: 'FUTURE_COMMAND', unknown: true, data: {raw: {value: 42}}}, source.actions[1],
  ]});
  const beforeUnknown = unknown._draft;
  unknown._onMoveAction(0, 1);
  unknown._onMoveAction(1, -1);
  assert.equal(unknown._draft, beforeUnknown);

  // The real save handler sends exactly the chosen order and each action's delay.
  const requests = [];
  modal.hass = {callWS: async (request) => requests.push(request)};
  modal._onMoveAction(2, -1);
  modal._onMoveAction(1, -1);
  await modal._onSave();
  assert.equal(modal._error, '');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].type, 'sberhome/intents/update');
  assert.deepEqual(requests[0].spec.actions, [
    snapshot.actions[2], snapshot.actions[0], snapshot.actions[1],
  ]);
  assert.deepEqual(source, snapshot);
});

test("regime editor validates preserves metadata and saves", async () => {
  const source = {
    id: 'scenario', name: 'Периоды', phrases: ['проверка'], is_ha_managed: true,
    actions: [{type: 'regime_command', data: {
      _raw: {Id: 'wrapper'},
      commands: [
        {period: 'morning', device_id: 'speaker-1', text: 'Первый', _raw: {Id: 'one', start_delay: '5s'}},
        {period: 'night', device_id: 'speaker-2', text: 'Второй', _raw: {Id: 'two', start_delay: '9s'}},
      ],
    }}],
  };
  const snapshot = structuredClone(source);
  const modal = new defined['sberstack-house-intent-modal']();
  modal.intent = source;
  modal.willUpdate(new Map([['intent', null]]));
  modal.hass = {language: 'ru'};
  assert.equal(modal._validate(), null);
  modal._onRegimeCommandChange(0, 1, 'period', 'evening');
  modal._onRegimeCommandChange(0, 1, 'text', 'Изменённый');
  assert.deepEqual(modal._draft.actions[0].data.commands[1]._raw, {Id: 'two', start_delay: '9s'});
  modal._onRemoveRegimeCommand(0, 0);
  assert.equal(modal._draft.actions[0].data.commands[0].text, 'Изменённый');
  modal._onRemoveRegimeCommand(0, 0);
  assert.equal(modal._draft.actions[0].data.commands.length, 1);
  modal._onAddRegimeCommand(0);
  assert.equal(modal._validate(), modal.t('intents.regime_invalid'));
  const requests = [];
  modal.hass.callWS = async (request) => requests.push(request);
  await modal._onSave();
  assert.equal(requests.length, 0);
  modal._onRegimeCommandChange(0, 1, 'period', 'evening'); // Duplicate must be blocked.
  modal._onRegimeCommandChange(0, 1, 'device_id', 'speaker-1');
  modal._onRegimeCommandChange(0, 1, 'text', 'Новая');
  assert.equal(modal._validate(), modal.t('intents.regime_invalid'));
  modal._onRegimeCommandChange(0, 1, 'period', 'morning');
  assert.equal(modal._validate(), null);
  modal._onAddRegimeCommand(0);
  assert.equal(modal._draft.actions[0].data.commands[2].period, 'night');
  modal._onAddRegimeCommand(0);
  assert.equal(modal._draft.actions[0].data.commands.length, 3);
  modal._onRemoveRegimeCommand(0, 2);
  await modal._onSave();
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].spec.actions, modal._draft.actions);
  assert.deepEqual(requests[0].spec.actions[0].data._raw, {Id: 'wrapper'});
  assert.equal(requests[0].spec.actions[0].data.commands[0]._raw.Id, 'two');
  assert.equal(requests[0].spec.actions[0].data.commands[1]._raw, undefined);
  for (const bad of [null, [], 'bad', [null], [{}],
      [{period: 'day', device_id: 'speaker', text: 'Text'}],
      [{period: 'night', device_id: 1, text: 'Text'}],
      [{period: 'night', device_id: 'speaker', text: '  '}]]) {
    modal._draft.actions[0].data.commands = bad;
    assert.equal(modal._validate(), modal.t('intents.regime_invalid'));
  }
  for (const state of [{is_ha_managed: false},
      {actions: [{...snapshot.actions[0], unknown: true}]}]) {
    modal._draft = {...structuredClone(snapshot), ...state};
    const before = modal._draft;
    modal._onAddRegimeCommand(0);
    modal._onRemoveRegimeCommand(0, 0);
    modal._onRegimeCommandChange(0, 0, 'text', 'Forbidden');
    assert.equal(modal._draft, before);
  }
  assert.deepEqual(source, snapshot);
});

test("condition tree editor preserves branches and blocks invalid save", async () => {
  const source={id:'s',name:'Условия',phrases:['проверка'],is_ha_managed:true,actions:[{type:'trigger_notify',data:{}}],triggers:[
   {type:'group',data:{relation:'AND',_raw:{Id:'group'},conditions:[
    {type:'device',data:{device_id:'sensor',attribute:{key:'leak',type:'BOOL',bool_value:true},operator:'EQUAL',_raw:{Id:'one'}}},
    {type:'unknown',unknown:true,data:{raw:{type:'FUTURE',opaque:[1,2]}}},
    {type:'check_scenario',data:{scenario_id:'other',status:'pending',_raw:{Id:'three'}}},
   ]}},
  ]};
  const before=structuredClone(source);
  const modal=new defined['sberstack-house-intent-modal']();modal.intent=source;
  modal.willUpdate(new Map([['intent',null]]));modal.hass={language:'ru'};
  const editor=new defined['sberstack-house-condition-editor']();editor.node=modal._draft.triggers[0];
  editor.dispatchEvent=e=>{editor.node=e.detail.node;modal._onConditionChange(0,e.detail.node);};
  assert.equal(conditionError(editor.node),false);
  editor._setField('relation','OR');
  assert.equal(modal._draft.triggers[0].data.relation,'OR');
  assert(conditionError(editor.node));
  editor._setField('relation','AND');
  const leaf=new defined['sberstack-house-condition-editor']();leaf.node=editor.node.data.conditions[0];
  leaf.dispatchEvent=e=>{leaf.node=e.detail.node;editor._setChild(0,e.detail.node);};
  leaf._setField('device_id','other-sensor');
  assert.deepEqual(leaf.node.data.attribute,{});
  assert.equal(leaf.node.data.parent_id,'');
  const requests=[];modal.hass.callWS=async request=>requests.push(request);
  await modal._onSave();assert.equal(requests.length,0);
  assert.equal(modal._error,modal.t('conditions.invalid'));
  leaf._setField('attribute',{key:'temperature',type:'FLOAT',float_value:18});
  assert.equal(modal._validate(),null);
  editor._removeChild(1);
  assert.equal(editor.node.data.conditions[1].data._raw.Id,'three');
  editor._addChild('group'); // The cloud rejects a group inside AND.
  assert.equal(editor.node.data.conditions.length,2);
  editor._addChild('check_device');
  assert(conditionError(editor.node));
  editor._removeChild(2);
  await modal._onSave();assert.equal(requests.length,1);
  assert.deepEqual(requests[0].spec.triggers,[editor.node]);
  assert.deepEqual(editor.node.data._raw,{Id:'group'});
  const snapshot=structuredClone(editor.node);editor.disabled=true;
  editor._setField('relation','AND');editor._addChild('device');editor._removeChild(0);
  assert.deepEqual(editor.node,snapshot);
  const unknown=new defined['sberstack-house-condition-editor']();unknown.node=source.triggers[0].data.conditions[1];
  unknown.dispatchEvent=()=>assert.fail('unknown must not emit edits');
  unknown._setField('status','x');unknown._addChild('device');unknown._removeChild(0);
  assert.deepEqual(source,before);
  for(const node of [null,newCondition('group'),newCondition('device'),newCondition('check_scenario'),
   {type:'group',data:{relation:'BAD',conditions:[source.triggers[0].data.conditions[2]]}}]) assert(conditionError(node));
  for(const language of ['ru','en','be','kk','uz']){
   editor.hass={language};
   for(const key of ['title','group','device','check_device','check_scenario','and','or','invalid']){
    assert.notEqual(editor.t('conditions.'+key),'conditions.'+key);
   }
  }
});

test("attribute form condition mode and readonly", async () => {
  const form=new defined['sberstack-house-attr-form']();
  const requests=[];form.deviceId='sensor';form.conditionMode=true;
  form.hass={callWS:async request=>{requests.push(request);return {fields:[{key:'leak',type:'BOOL',current:false}]};}};
  await form._fetchSchema();assert.equal(requests[0].include_readonly,true);
  assert.equal(form._fields[0].key,'leak');
  form.conditionMode=false;await form._fetchSchema();assert.equal(requests[1].include_readonly,undefined);
  form.value=[{key:'leak',type:'BOOL',bool_value:true}];form.disabled=true;
  form._toggle({key:'leak',type:'BOOL'},false);form._set({key:'leak',type:'BOOL'},false);
  assert.equal(form.value[0].bool_value,true);
  assert.deepEqual(form._defaultAttr({key:'label',type:'STRING',current:'a'}),{key:'label',type:'STRING',string_value:'a'});
  assert.deepEqual(form._buildAttr({key:'label',type:'STRING'},'b'),{key:'label',type:'STRING',string_value:'b'});
});

test("schedule editor preserves opaque rules and validates drafts", async () => {
  const RULE = "DTSTART;TZID=Europe/Moscow:20300115T080000\n" +
    "RRULE:FREQ=DAILY;WKST=MO;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=0;BYSECOND=0";
  const INVALID_RULES = [
    null, 7, "", RULE + "\n", RULE + ";COUNT=3",
    RULE.replace("DAILY", "MONTHLY"), RULE.replace("WKST=MO;", "INTERVAL=2;"),
    RULE.replace("BYHOUR=9", "BYHOUR=9,18"), RULE.replace("BYHOUR=9", "BYHOUR=24"),
    RULE.replace("BYMINUTE=0", "BYMINUTE=60"), RULE.replace("BYSECOND=0", "BYSECOND=1"),
    RULE.replace("MO,TU,WE,TH,FR", "1MO"), RULE.replace("MO,TU,WE,TH,FR", "MO,MO"),
    RULE.replace("MO,TU,WE,TH,FR", "XX"), RULE.replace("Europe/Moscow", "Invalid/Zone"),
    RULE.replace("Europe/Moscow", "/etc/passwd"), RULE.replace("20300115", "20300230"),
    RULE.replace("080000", "250000"), RULE.replace("20300115", "00000115"),
    RULE.replaceAll("\n", "\r\n"),
  ];

  const rule=RULE;
  for(const invalid of INVALID_RULES) assert.equal(parseSchedule(invalid),null,JSON.stringify(invalid));
  assert.equal(parseSchedule(rule,'UTC'),null);
  assert.equal(parseSchedule(rule).start,'20300115T080000');
  assert.equal(buildSchedule([],9,0,'Europe/Moscow'),null);
  for(const [days,hour,minute,zone,start] of [
    [['MO','MO'],9,0,'Europe/Moscow',null], [['XX'],9,0,'Europe/Moscow',null],
    [['MO'],24,0,'Europe/Moscow',null], [['MO'],9,60,'Europe/Moscow',null],
    [['MO'],-1,0,'Europe/Moscow',null], [['MO'],9,-1,'Europe/Moscow',null],
    [['MO'],9,0,'Invalid/Zone',null], [['MO'],9,0,'Europe/Moscow','20300230T090000'],
  ]) assert.equal(buildSchedule(days,hour,minute,zone,start),null);
  assert.ok(parseSchedule(buildSchedule(['MO'],9,0,'Europe/Moscow')));
  const raw={type:'TIME',time_data:{execute_at:null,rrule:rule},device_data:null};
  const trigger={type:'time',data:{rrule:rule,_raw:raw}};
  function modal(triggers=[trigger],phrases=['проверка'],language='ru') {
    const m=new defined['sberstack-house-intent-modal']();
    m.intent={id:'scene',name:'Проверка',enabled:true,is_ha_managed:true,phrases,
      triggers:structuredClone(triggers),raw_extras:{timezone:'Europe/Moscow'},
      actions:[{type:'scenario_status',data:{scenario_id:'target',active:true}}]};
    m.hass={language,callWS:async(payload)=>{m.sent=structuredClone(payload);return {};}};
    m.willUpdate(new Map([['intent',null]]));return m;
  }
  const m=modal(),snapshot=structuredClone(m.intent);
  m._onScheduleChange(0,{time:'10:25'});
  assert.equal(parseSchedule(m._draft.triggers[0].data.rrule).start,'20300115T080000');
  assert.equal(parseSchedule(m._draft.triggers[0].data.rrule).hour,10);
  assert.equal(m._validate(),null);
  await m._onSave();
  assert.equal(m.sent.type,'sberhome/intents/update');
  assert.deepEqual(m.sent.spec.triggers[0].data._raw,raw);
  assert.deepEqual(m.intent,snapshot);
  const invalid=modal();
  invalid._onScheduleChange(0,{days:[]});
  assert.match(invalid._validate(),/день/);
  await invalid._onSave();assert.equal(invalid.sent,undefined);
  assert.deepEqual(invalid._scheduleDrafts[0].days,[]);
  assert.equal(invalid._draft.triggers[0].data.rrule,rule);
  invalid._onScheduleChange(0,{days:['SU']});
  invalid._onScheduleChange(0,{time:''});
  await invalid._onSave();assert.equal(invalid.sent,undefined);
  assert.equal(invalid._scheduleDrafts[0].time,'');
  invalid._onScheduleChange(0,{time:'00:00'});
  assert.equal(invalid._validate(),null);
  assert.equal(parseSchedule(invalid._draft.triggers[0].data.rrule).hour,0);
  assert.deepEqual(parseSchedule(invalid._draft.triggers[0].data.rrule).days,['SU']);

  for(const time_data of [null,{},'future',{rrule:null},{rrule:7},
      {execute_at:'2030-01-15T09:00:00Z',rrule:''},{rrule:rule+';COUNT=3'},
      {rrule:rule,future:true}]) {
    const original={type:'TIME',time_data};
    const data={_raw:original};
    if(time_data&&Object.hasOwn(time_data,'rrule')) data.rrule=time_data.rrule;
    const t={type:'time',data};
    assert.equal(editableSchedule(t,'Europe/Moscow'),null);
    assert.equal(scheduleError(t,'Europe/Moscow'),null);
    const readonly=modal([t]);
    assert.match(readonly._triggerDigest(t),/только чтение/);
    assert.ok(!readonly._renderTimeTriggerBody(t,0,false).strings.join('').includes('<input'));
    readonly._onScheduleChange(0,{time:'12:00'});
    assert.deepEqual(readonly._draft.triggers[0],t);
    readonly._draft.name='Другое имя';
    assert.equal(readonly._validate(),null);
    await readonly._onSave();assert.deepEqual(readonly.sent.spec.triggers[0],t);
  }
  assert.equal(scheduleError({data:{_raw:[]}},'Europe/Moscow'),'schedules.invalid');
  assert.equal(scheduleError({data:{_raw:{type:'DEVICE'}}},'Europe/Moscow'),'schedules.invalid');
  assert.equal(scheduleError({data:{rrule:''}},'Europe/Moscow'),'schedules.invalid');
  const changed=structuredClone(trigger);changed.data.rrule=rule.replace('20300115','20260115');
  assert.equal(scheduleError(changed,'Europe/Moscow'),'schedules.read_only');
  const opaque=structuredClone(trigger);opaque.data._raw.time_data.rrule+=';COUNT=3';
  assert.equal(scheduleError(opaque,'Europe/Moscow'),'schedules.read_only');
  const zoneMismatch=modal();zoneMismatch._draft.raw_extras.timezone='UTC';
  assert.match(zoneMismatch._triggerDigest(trigger),/только чтение/);
  assert.equal(zoneMismatch._validate(),null);
  for(const language of ['ru','en','be','kk','uz']) {
    const last=modal([trigger],[],language);last._removeTrigger(0);
    const error=last._validate();assert.ok(error&&!error.startsWith('schedules.'));
    await last._onSave();assert.equal(last.sent,undefined);
  }
  const shifted=modal([trigger,trigger]);shifted._onScheduleChange(1,{time:''});
  shifted._removeTrigger(0);assert.equal(shifted._scheduleDrafts[0].time,'');
  assert.ok(shifted._validate());
  const external=modal();external._draft.is_ha_managed=false;
  external._onScheduleChange(0,{time:'10:00'});
  assert.equal(external._draft.triggers[0].data.rrule,rule);
  external._onScheduleChange(5,{time:'10:00'});
  const newScene=modal([]);newScene.isNew=true;newScene._addTrigger('time');
  assert.ok(editableSchedule(newScene._draft.triggers[0],'Europe/Moscow'));
});

test("audio controls handle errors lifecycle and native navigation", async () => {
  const audioKeys = Object.keys(DICTS.en).filter(k => k.startsWith('audio.'));
  assert.ok(audioKeys.length > 10);
  for (const lang of ['ru', 'be', 'kk', 'uz']) {
    for (const key of audioKeys) assert.ok(DICTS[lang][key], `${lang}.${key}`);
  }
  const device = {serial: 'speaker-one', enabled: false, available: false, state: 'disabled',
    error: null, error_message: null, entity_id: 'media_player.speaker_audio',
    model_supported: true, auth_available: true};
  const panel = new SberhomeSpeakerSettings();
  panel.serial = device.serial;
  const requests = [];
  panel.hass = {language: 'en', callWS: async request => {
    requests.push(request);
    if (request.type === 'sberhome/audio/configure') throw {code: 'audio_unavailable'};
    return request.type === 'sberhome/staros/list' ? {speaker_present: false} : {devices: [device]};
  }};
  panel.connectedCallback();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(panel._audioData[0].enabled, false);
  assert.equal(requests.filter(r => r.type === 'sberhome/audio/test').length, 0);
  await panel._testAudio(device);
  assert.equal(requests.filter(r => r.type === 'sberhome/audio/test').length, 0);
  await panel._testAudio({...device, enabled: true, available: false});
  assert.equal(requests.filter(r => r.type === 'sberhome/audio/test').length, 0);
  await panel._configureAudio(device);
  assert.equal(panel._audioData[0].enabled, false);
  assert.ok(panel._audioError);
  assert.equal(panel._audioBusy, false);
  panel._openAudioPlayer(device);
  assert.equal(panel.event.type, 'hass-more-info');
  assert.deepEqual(panel.event.detail, {entityId: 'media_player.speaker_audio'});
  assert.equal(panel.event.bubbles, true);
  assert.equal(panel.event.composed, true);
  // Test errors remain visible after a successful status refresh.
  const ready = {...device, enabled: true, available: true, state: 'idle'};
  panel.hass.callWS = async request => {
    if (request.type === 'sberhome/audio/test') throw {code: 'audio_playback_failed'};
    return {devices: [ready]};
  };
  await panel._testAudio(ready);
  assert.equal(panel._audioError, panel.t('audio.playback_failed'));
  // Duplicate test/enable and manual refresh cannot supersede an in-flight action.
  let resolveTest;
  let tests = 0;
  panel.hass.callWS = async request => {
    if (request.type === 'sberhome/audio/test') {
      tests++;
      return new Promise(resolve => {resolveTest = resolve;});
    }
    return {devices: [ready]};
  };
  const testing = panel._testAudio(ready);
  await panel._testAudio(ready);
  await panel._loadAudio();
  assert.equal(tests, 1);
  resolveTest({success: true});
  await testing;
  assert.equal(panel._audioBusy, false);
  assert.ok(panel._audioNotice);
  const resolvers = [];
  panel.hass.callWS = request => {
    requests.push(request);
    return new Promise(resolve => {resolvers.push(resolve);});
  };
  const pending = panel._loadAudio();
  panel.serial = 'speaker-two';
  panel.updated(new Map([['serial', 'speaker-one']]));
  resolvers[0]({devices: [ready]});
  await pending;
  assert.equal(panel._audioData.length, 0);
  panel.disconnectedCallback();
  resolvers[1]({devices: [{...device, serial: 'speaker-two', enabled: true}]});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(panel._audioData.length, 0);
  assert.equal(requests.filter(r => r.type === 'sberhome/audio/test').length, 0);
  // Unsupported endpoints remain separate from working cloud settings.
  panel.hass.callWS = async () => {throw {code: 'unknown_command', message: 'private details'};};
  panel.connectedCallback();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(panel._audioError);
  assert.ok(!panel._audioError.includes('private details'));
  panel._data = {speaker_present: true, available: true, devices: [{serial: 'speaker-two'}],
    settings: {'speaker-two': [{name: 'Existing cloud setting', platform: 'switch', state: 'on'}]}};
  panel._loading = false;
  const text = value => {
    if (Array.isArray(value)) return value.map(text).join('');
    if (value?.strings) return value.strings.map((s, i) => s + text(value.values[i])).join('');
    return typeof value === 'string' ? value : '';
  };
  assert.ok(text(panel.render()).includes('Existing cloud setting'));
  assert.ok(text(panel.render()).includes(panel.t('audio.request_failed')));
  panel._audioData = [{...ready, state: 'buffering'}];
  assert.ok(text(panel._renderAudioOutputs()).includes('Preparing audio…'));
  panel._audioData = [{...device, model_supported: false}];
  panel._audioError = '';
  assert.equal(panel._renderAudioOutputs(), '');
  panel.disconnectedCallback();
});

test("audio panel refreshes only meaningful ha states", async () => {
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const player = 'media_player.renamed_audio';
  const toggle = 'switch.user_named_output';
  const diagnostic = 'sensor.user_named_status';
  const entity = (entity_id, translation_key, device_id = 'ha-one') =>
    ({entity_id, device_id, platform: 'sberhome', translation_key});
  const registry = {
    [player]: entity(player, 'audio_output'),
    [toggle]: entity(toggle, 'audio_output_enabled'),
    [diagnostic]: entity(diagnostic, 'audio_status'),
    'switch.other_speaker': entity('switch.other_speaker', 'audio_output_enabled', 'ha-two'),
    'switch.cloud_setting': entity('switch.cloud_setting', 'staros_child_lock'),
  };
  let state = {serial: 'speaker-one', enabled: true, available: true, state: 'playing',
    error: null, error_message: null, entity_id: player, model_supported: true, auth_available: true};
  let calls = 0;
  let delayed = null;
  const panel = new SberhomeSpeakerSettings();
  panel.serial = 'speaker-one';
  panel.hass = {language: 'en', entities: registry,
    devices: {'ha-one': {identifiers: [['sberhome', 'speaker-one']]},
      'ha-two': {identifiers: [['sberhome', 'speaker-two']]}},
    states: {[player]: {state: 'playing', attributes: {media_position: 1}},
      [toggle]: {state: 'on', attributes: {}}, [diagnostic]: {state: 'playing', attributes: {error_code: null}}},
    callWS: async request => {
      if (request.type === 'sberhome/staros/list') return {speaker_present: false};
      assert.equal(request.type, 'sberhome/audio/status');
      calls++;
      if (delayed) return new Promise(resolve => delayed.push(resolve));
      return {devices: [{...state}]};
    }};
  const change = states => {
    const previous = panel.hass;
    panel.hass = {...previous, states: {...previous.states, ...states}};
    panel.updated(new Map([['hass', previous]]));
  };
  panel.connectedCallback();
  await flush();
  const initial = calls;
  change({'sensor.temperature': {state: '25'}});
  change({[player]: {state: 'playing', attributes: {media_position: 99}, last_updated: 'new'}});
  change({'switch.cloud_setting': {state: 'on'}, 'switch.other_speaker': {state: 'on'}});
  await flush();
  assert.equal(calls, initial, 'irrelevant HA updates must not refresh audio');
  // EOF from standard HA player refreshes the status shown by the panel.
  state = {...state, state: 'idle'};
  change({[player]: {state: 'idle', attributes: {}}, [diagnostic]: {state: 'idle', attributes: {}}});
  await flush();
  assert.equal(calls, initial + 1);
  assert.equal(panel._audioData[0].state, 'idle');
  panel.updated(new Map([['_audioData', []]]));
  await flush();
  assert.equal(calls, initial + 1, 'status rendering must not cause another status request');
  // A diagnostic error attribute can change without its state string changing.
  state = {...state, error: 'audio_unavailable'};
  change({[diagnostic]: {state: 'idle', attributes: {error_code: 'audio_unavailable'}}});
  await flush();
  assert.equal(panel._audioData[0].error, 'audio_unavailable');
  // Coalesce a burst while a response is in flight; never publish its stale snapshot.
  delayed = [];
  state = {...state, error: null, state: 'playing'};
  change({[player]: {state: 'playing', attributes: {}}});
  assert.equal(delayed.length, 1);
  change({[player]: {state: 'idle', attributes: {}}});
  state = {...state, enabled: false, available: false, state: 'idle'};
  change({[toggle]: {state: 'off', attributes: {}}});
  assert.equal(delayed.length, 1);
  delayed[0]({devices: [{...state, enabled: true, available: true, state: 'playing'}]});
  await flush();
  assert.equal(panel._audioData[0].state, 'idle');
  assert.equal(delayed.length, 2, 'one follow-up refresh should cover the burst');
  delayed[1]({devices: [{...state}]});
  await flush();
  assert.equal(panel._audioData[0].enabled, false);
  assert.equal(panel._audioLoading, false);
  assert.equal(delayed.length, 2);
  // A native first enable is visible even before status supplies a player entity_id.
  delayed = null;
  panel._audioData = [{...state, entity_id: null}];
  state = {...state, enabled: true, available: true};
  change({[toggle]: {state: 'on', attributes: {}}});
  await flush();
  assert.equal(panel._audioData[0].enabled, true);
  // Native changes during a panel action survive a stale configure acknowledgement.
  let resolveConfigure;
  const statusRequest = panel.hass.callWS;
  panel.hass = {...panel.hass, callWS: request => request.type === 'sberhome/audio/configure'
    ? new Promise(resolve => {resolveConfigure = resolve;}) : statusRequest(request)};
  const configuring = panel._configureAudio(state);
  const beforeActionRefresh = calls;
  state = {...state, enabled: false, available: false};
  change({[toggle]: {state: 'off', attributes: {}}});
  assert.equal(calls, beforeActionRefresh);
  resolveConfigure({devices: [{...state, enabled: true, available: true}]});
  await configuring;
  assert.equal(calls, beforeActionRefresh + 1);
  assert.equal(panel._audioData[0].enabled, false);
  assert.equal(panel._audioBusy, false);
  // An entity removal invalidates an in-flight status; disconnect cancels its follow-up.
  delayed = [];
  change({[player]: {state: 'playing', attributes: {}}});
  const previous = panel.hass;
  panel.hass = {...previous, states: {...previous.states}};
  delete panel.hass.states[player];
  panel.updated(new Map([['hass', previous]]));
  panel.disconnectedCallback();
  const beforeDisconnect = panel._audioData;
  delayed[0]({devices: [{...state, state: 'playing'}]});
  await flush();
  assert.equal(panel._audioData, beforeDisconnect);
  assert.equal(delayed.length, 1);
});
