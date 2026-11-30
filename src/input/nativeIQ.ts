import { emptyInput } from './keyboard';
import { deadzone } from './gamepad';

const axes = ['leftX','leftY','rightX','rightY'] as const;
const buttons = ['lUp','lDown','rUp','rDown','eUp','eDown','fUp','fDown'] as const;
export const iqPrompts = ['Release both sticks and all buttons',
  'Left stick fully right','Left stick fully left','Left stick fully up','Left stick fully down',
  'Right stick fully right','Right stick fully left','Right stick fully up','Right stick fully down',
  ...buttons.map(b => 'Hold ' + b.replace('Up','-Up').replace('Down','-Down').toUpperCase())];
type Axis = { index:number; signed:boolean; center:number; positive:number; negative:number };
type Button = { index:number; mask:number; high:boolean };
type Mapping = { length:number; axes:Axis[]; buttons:Button[] };
const value = (b:number, signed:boolean) => signed && b >= 128 ? b - 256 : b;
type Samples = number[][];
export function iqMapping(steps:Samples[]): Mapping {
  const neutral = steps[0]?.[0];
  if (steps.length !== iqPrompts.length || !neutral || steps.some(s => s.length < 3 || s.some(p => p.length !== neutral.length))) throw Error('Missing stable USB samples.');
  const mappedAxes:Axis[] = [], mappedButtons:Button[] = [];
  for (let a=0;a<4;a++) {
    const plus=1+2*a, minus=plus+1;
    let best:Axis | undefined, bestRange=0;
    for(let i=0;i<neutral.length;i++) for(const signed of [true,false]) {
      if(mappedAxes.some(v=>v.index===i)) continue;
      const center=value(neutral[i],signed), positive=value(steps[plus][0][i],signed), negative=value(steps[minus][0][i],signed);
      const range=Math.min(Math.abs(positive-center),Math.abs(negative-center));
      if ((positive-center)*(negative-center)>=0 || range<15 || range<=bestRange) continue;
      if(steps.some((group,k)=>group.some(p=>Math.abs(value(p[i],signed)-(k===plus?positive:k===minus?negative:center))>range*.15))) continue;
      best={index:i,signed,center,positive,negative};bestRange=range;
    }
    if (!best) throw Error('Could not identify '+axes[a]+'. Repeat calibration, moving one stick axis at a time.');
    mappedAxes.push(best);
  }
  for(let b=0;b<buttons.length;b++) {
    let found:Button|undefined;
    for(let i=0;i<neutral.length&&!found;i++) for(let bit=0;bit<8;bit++) {
      const mask=1<<bit, high=!(neutral[i]&mask);
      if(steps.every((group,k)=>group.every(p=>Boolean(p[i]&mask)===(k===9+b?high:!high)))) { found={index:i,mask,high};break; }
    }
    if(!found) throw Error('Could not identify '+buttons[b]+'. Release the previous button before holding the next.');
    mappedButtons.push(found);
  }
  return {length:neutral.length,axes:mappedAxes,buttons:mappedButtons};
}
export function iqInput(profile:Mapping, bytes:number[]) {
  if(profile.length!==bytes.length) return null;
  const out=emptyInput();
  profile.axes.forEach((a,i)=>{
    const delta=value(bytes[a.index],a.signed)-a.center;
    const v=delta/(a.positive-a.center);
    out[axes[i]]=deadzone(v>=0?v:-delta/(a.negative-a.center));
  });
  profile.buttons.forEach((b,i)=>{out[buttons[i]]=Boolean(bytes[b.index]&b.mask)===b.high;});
  return out;
}
export function nativeIQBridge(): { postMessage(action:string):Promise<any> } | undefined {
  return (window as any).webkit?.messageHandlers?.iqUSB;
}
export async function openNativeIQ(bridge:NonNullable<ReturnType<typeof nativeIQBridge>>) {
  const error=await bridge.postMessage('connect');
  if(error) throw Error(error);
  let status='Waiting for joystick reports', latest:number[] = [], time=0, closed=false;
  let profile:Mapping|undefined;
  const key='cvs.iq-usb.mapping.v1';
  try { profile=JSON.parse(localStorage.getItem(key)??'null')??undefined; } catch {}
  const samples:Samples=[], steps:Samples[]=[];
  const listeners=new Set<(b:Uint8Array,source:'native')=>void>();
  let timer:ReturnType<typeof setTimeout>;
  async function read() {
    try {
      const packet=await bridge.postMessage('read');
      if(closed)return;
      status=packet.error??packet.status;
      if(packet.error){latest=[];return;}
      if(Array.isArray(packet.sample)){
        latest=packet.sample; time=performance.now();
        samples.push(latest);if(samples.length>4)samples.shift();
        for(const cb of listeners)cb(Uint8Array.from(latest),'native');
      }
    } catch {status='USB connection lost.';latest=[];return;}
    timer=setTimeout(read,25);
  }
  void read();
  return {
    transport:'native' as const, get description(){return status;}, debugBuffer:[] as Uint8Array[],
    getInput:()=>profile && performance.now()-time<220 ? iqInput(profile,latest) : null,
    onRaw(cb:(b:Uint8Array,source:'native')=>void){ listeners.add(cb);return ()=>{listeners.delete(cb);}; },
    get prompt(){return iqPrompts[steps.length];},
    get calibrated(){return !!profile;},
    capture(){
      if(samples.length<3 || performance.now()-time>220)throw Error(status);
      steps.push(samples.splice(0));
      if(steps.length===iqPrompts.length){
        try {profile=iqMapping(steps); try { localStorage.setItem(key,JSON.stringify(profile)); } catch {}}
        finally {steps.length=0;}
      }
    },
    async disconnect(){closed=true;clearTimeout(timer);listeners.clear();await bridge.postMessage('disconnect');}
  };
}
