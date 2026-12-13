import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach,describe,expect,it} from 'vitest';
import {AlarmRuntimeHealthStore} from './runtime-health.js';
const roots:string[]=[];afterEach(()=>roots.splice(0).forEach(root=>rmSync(root,{recursive:true,force:true})));
describe('alarm runtime health',()=>{it('persists machine-local component degradation and recovery',()=>{const root=mkdtempSync(join(tmpdir(),'radio-health-'));roots.push(root);const path=join(root,'health.json');const store=new AlarmRuntimeHealthStore(path,()=>new Date('2030-01-01T00:00:00Z'));store.record({alarmId:'a',component:'scheduler',healthy:false,message:'registration failed'});expect(new AlarmRuntimeHealthStore(path).get('a','scheduler')[0]).toMatchObject({healthy:false,message:'registration failed'});store.record({alarmId:'a',component:'scheduler',healthy:true,message:'repaired'});expect(store.get('a','scheduler')).toHaveLength(1);expect(store.get('a','scheduler')[0]?.healthy).toBe(true);});});
it('keeps concurrent runner power health occurrence-scoped',()=>{const root=mkdtempSync(join(tmpdir(),'radio-health-many-'));roots.push(root);const store=new AlarmRuntimeHealthStore(join(root,'health.json'));store.record({alarmId:'a',occurrenceAt:'2030-01-01T08:00:00Z',component:'power',healthy:true,active:true,message:'first'});store.record({alarmId:'a',occurrenceAt:'2030-01-01T09:00:00Z',component:'power',healthy:false,active:false,message:'second'});expect(store.get('a','power')).toHaveLength(2);});
it('preserves active entries while bounding recent inactive health', () => {
  const root = mkdtempSync(join(tmpdir(), 'radio-health-cap-'));
  roots.push(root);
  const path = join(root, 'health.json');
  const updatedAt = '2030-01-01T00:00:00Z';
  const history = Array.from({length: 400}, (_, index) => ({
    alarmId: `a-${index}`, occurrenceAt: new Date(2_000_000_000_000 + index * 60_000).toISOString(),
    component: 'power', healthy: true, active: false, message: 'old', updatedAt
  }));
  writeFileSync(path, JSON.stringify({version: 1, entries: history}));
  const store = new AlarmRuntimeHealthStore(path, () => new Date(updatedAt));
  store.record({alarmId: 'active', occurrenceAt: updatedAt, component: 'power', healthy: true, active: true, message: 'active'});
  expect(store.list().filter(item => !item.active)).toHaveLength(256);
  expect(store.get('active')).toContainEqual(expect.objectContaining({active: true}));
});
it('ages out stale active records and caps abnormal active accumulation', () => {
  const root = mkdtempSync(join(tmpdir(), 'radio-health-active-cap-'));
  roots.push(root);
  const path = join(root, 'health.json');
  const updatedAt = '2030-01-01T00:00:00Z';
  const entries = ['2029-01-01T00:00:00Z', updatedAt].flatMap(timestamp =>
    Array.from({length: 200}, (_, index) => ({
      alarmId: `${timestamp}-${index}`, occurrenceAt: timestamp, component: 'power',
      healthy: true, active: true, message: 'active', updatedAt: timestamp
    }))
  );
  writeFileSync(path, JSON.stringify({version: 1, entries}));
  const store = new AlarmRuntimeHealthStore(path, () => new Date(updatedAt));
  store.record({alarmId: 'new', component: 'power', healthy: true, active: true, message: 'active'});
  const active = store.list().filter(item => item.active);
  expect(active).toHaveLength(128);
  expect(active.every(item => Date.parse(item.updatedAt) === Date.parse(updatedAt))).toBe(true);
  expect(active[0]?.alarmId).toBe('new');
});
it('rejects invalid persisted health entries',()=>{const root=mkdtempSync(join(tmpdir(),'radio-health-bad-'));roots.push(root);const path=join(root,'health.json');writeFileSync(path,JSON.stringify({version:1,entries:[{alarmId:'a',component:'bogus',healthy:'yes'}]}));expect(new AlarmRuntimeHealthStore(path).list()).toEqual([]);});
