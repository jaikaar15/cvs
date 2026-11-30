// Procedural arena sound. Mechanical voices follow measured motion, so loaded
// arms, automatic presets, released slingshots and remote players sound in sync.
import { getSettings, onSettings, type CvsSettings } from '../settings';

export type Cue = 'countdown' | 'go' | 'endgame' | 'end' | 'load' | 'warning' | 'click' | 'fire' | 'pickup' | 'score';
let muted=false;
let ctx:AudioContext | undefined;
let bus:GainNode | undefined;
let master:GainNode | undefined;
let noise:AudioBuffer | undefined;
let hooked=false;

export function cueAllowed(cue:Cue,s:Pick<CvsSettings,'sound'|'endgameCue'>,silent:boolean) {
  return !silent && s.sound && (cue!=='endgame'||s.endgameCue);
}
function syncMaster() {
  if(ctx && master) master.gain.setTargetAtTime(getSettings().sound && !muted && !document.hidden ? .46 : 0,ctx.currentTime,.018);
}
export function setMuted(value:boolean){muted=value;syncMaster();}
export function isMuted(){return muted;}
onSettings(syncMaster);

function unlock() {
  if(ctx){if(ctx.state!=='running')void ctx.resume().catch(()=>{});return;}
  const AC=globalThis.AudioContext ?? (globalThis as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  if(!AC)return;
  try {
    ctx=new AC();
    master=ctx.createGain();bus=ctx.createGain();
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-14;limiter.ratio.value=4;
    bus.connect(limiter);limiter.connect(master);master.connect(ctx.destination);
    // Stereo early reflections model a short indoor hall; direct sound stays clear.
    for(const [seconds,pan,level] of [[.043,-.65,.15],[.079,.58,.095],[.129,-.22,.048]]) {
      const delay=ctx.createDelay(), position=ctx.createStereoPanner(), gain=ctx.createGain(), absorb=ctx.createBiquadFilter();
      delay.delayTime.value=seconds;position.pan.value=pan;gain.gain.value=level;absorb.frequency.value=2200;
      bus.connect(delay).connect(absorb).connect(position).connect(gain).connect(limiter);
    }
    noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const samples=noise.getChannelData(0);
    for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
    syncMaster();void ctx.resume().catch(()=>{});
  }catch{ctx=undefined;}
}
export function hookAudioUnlock(target:Window|undefined=typeof window!=='undefined'?window:undefined) {
  if(!target || hooked)return;
  hooked=true;target.addEventListener('pointerdown',unlock,true);target.addEventListener('keydown',unlock,true);
  target.document.addEventListener('visibilitychange',syncMaster);
}
hookAudioUnlock();

function envelope(t:number,d:number,volume:number,attack:number) {
  const g=ctx!.createGain();
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+attack);
  g.gain.exponentialRampToValueAtTime(.0001,t+d);g.connect(bus!);return g;
}
function strike(t:number,hz:number,end:number,d:number,vol:number,type:OscillatorType='sine',attack=.004) {
  const osc=ctx!.createOscillator(),g=envelope(t,d,vol,attack);
  osc.type=type;osc.frequency.setValueAtTime(hz,t);osc.frequency.exponentialRampToValueAtTime(end,t+d);
  osc.connect(g);osc.onended=()=>{osc.disconnect();g.disconnect();};osc.start(t);osc.stop(t+d);
}
function burst(t:number,hz:number,d:number,vol:number,q=.7,attack=.003) {
  const src=ctx!.createBufferSource(), filter=ctx!.createBiquadFilter(), g=envelope(t,d,vol,attack);
  src.buffer=noise!;src.loop=true;filter.type='bandpass';filter.frequency.value=hz;filter.Q.value=q;
  src.connect(filter).connect(g);src.onended=()=>{src.disconnect();filter.disconnect();g.disconnect();};
  src.start(t,Math.random());src.stop(t+d);
}
export function playCue(cue:Cue) {
  if(!ctx || !bus || ctx.state!=='running'||!cueAllowed(cue,getSettings(),muted))return;
  const t=ctx.currentTime+.005;
  switch(cue) {
    case 'click': burst(t,1900,.038,.21);strike(t,340,170,.033,.09);break;
    case 'countdown': strike(t,620,235,.12,.24);burst(t,2300,.055,.24);break;
    case 'go': case 'end': {
      const root=cue==='go'?247:156, duration=cue==='go'?.48:.8;
      for(const [multiple,vol] of [[1,.38],[2,.19],[3,.14],[5,.055]]) {
        strike(t,root*multiple*.95,root*multiple,duration,vol,'sine',.055);
      }
      burst(t,850,.20,.26);break;
    }
    case 'endgame': for(const offset of [0,.18,.38]) { strike(t+offset,280,85,.19,.34);burst(t+offset,1850,.11,.25); }break;
    case 'warning': burst(t,1800,.11,.35);strike(t+.09,480,260,.18,.2,'triangle');break;
    case 'load': case 'pickup':
      burst(t,680,.18,cue==='load'?.66:.34,.6);burst(t+.024,2100,.11,.21);
      strike(t,106,47,.15,cue==='load'?.36:.18);break;
    case 'fire':
      burst(t,3200,.085,.85);strike(t,380,78,.22,.44,'triangle');burst(t+.042,630,.18,.53);break;
    case 'score':
      // Small, spatially scattered clusters of palms with a low crowd swell.
      burst(t,650,.65,.21,.7,.14);
      for(let i=0;i<18;i++)burst(t+.025+i*.026+Math.random()*.027,900+Math.random()*1700,.064,.19+Math.random()*.16);
      break;
  }
}

type Pose = {left:number;right:number;arm:number;carriage:number};
type Voice = {osc:OscillatorNode;gain:GainNode;filter:BiquadFilterNode};
let motors:Voice[]=[];
let last:Pose|undefined, lastTime=0, lastShot=-10, driving=false;
function voice(type:OscillatorType,hz:number) {
  const osc=ctx!.createOscillator(),filter=ctx!.createBiquadFilter(),gain=ctx!.createGain();
  osc.type=type;osc.frequency.value=hz;filter.frequency.value=900;gain.gain.value=0;
  osc.connect(filter).connect(gain).connect(bus!);osc.start();return {osc,filter,gain};
}
export function robotSound(pose?:Pose) {
  if(!ctx||!bus)return;
  const t=ctx.currentTime;
  if(!pose || document.hidden || !getSettings().sound || muted) {
    if(driving)for(const v of motors)v.gain.gain.setTargetAtTime(0,t,.025);
    driving=false;last=undefined;return;
  }
  if(!last || t-lastTime>.25){last=pose;lastTime=t;return;}
  const dt=t-lastTime;if(dt<.04)return;
  const wheels=Math.min(1,(Math.abs(pose.left-last.left)+Math.abs(pose.right-last.right))/(dt*48));
  const arm=Math.min(1,Math.abs(pose.arm-last.arm)/(dt*2.2));
  const slide=(pose.carriage-last.carriage)/dt;
  if(slide<-.32 && t-lastShot>.4){playCue('fire');lastShot=t;}
  const winch=Math.min(1,Math.max(0,slide)*12);
  if(!motors.length)motors=[voice('triangle',70),voice('sawtooth',200),voice('triangle',360)];
  const levels=[wheels,wheels,Math.max(arm,winch)];
  for(let i=0;i<motors.length;i++){
    const v=motors[i], n=levels[i];
    const freq=[67+145*n,175+500*n,260+370*n][i];
    v.osc.frequency.setTargetAtTime(freq,t,.065);
    v.filter.frequency.setTargetAtTime(320+1100*n,t,.07);
    v.gain.gain.setTargetAtTime(n*[.14,.035,.105][i],t,.05);
  }
  driving=true;last=pose;lastTime=t;
}
