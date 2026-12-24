import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

const catalogue=JSON.parse(readFileSync(new URL('../src/voice-lines.json',import.meta.url),'utf8'));
const directory=new URL('../public/voice/',import.meta.url);
const waveFile=id=>readFileSync(new URL(id+'.wav',directory));

test('every dialogue entry ships with a unique, playable mono PCM recording',()=>{
  const ids=new Set();
  for(const [event,lines] of Object.entries(catalogue)){
    assert.ok(lines.length,event);
    for(const [id,caption] of lines){
      assert.ok(caption.trim() && !ids.has(id),id);
      ids.add(id);
      const data=waveFile(id);
      assert.equal(data.toString('ascii',0,4),'RIFF',id);
      assert.equal(data.toString('ascii',8,12),'WAVE',id);
      assert.equal(data.readUInt32LE(4)+8,data.length,id);
      const chunks=new Map();
      for(let pos=12;pos+8<=data.length;){
        const size=data.readUInt32LE(pos+4);
        chunks.set(data.toString('ascii',pos,pos+4),data.subarray(pos+8,pos+8+size));
        pos+=8+size+(size%2);
      }
      const format=chunks.get('fmt ');
      assert.equal(format.readUInt16LE(0),1,id);
      assert.equal(format.readUInt16LE(2),1,id);
      assert.equal(format.readUInt32LE(4),24000,id);
      assert.equal(format.readUInt16LE(14),16,id);
      const samples=chunks.get('data');
      assert.ok(samples.length>=24000,id);
      let energy=0;
      for(let i=0;i<samples.length;i+=2)energy+=(samples.readInt16LE(i)/32768)**2;
      assert.ok(Math.sqrt(energy/(samples.length/2))>.015,'silent recording '+id);
    }
  }
  assert.deepEqual([...ids].map(id=>id+'.wav').sort(),readdirSync(directory).filter(name=>name.endsWith('.wav')).sort());
});

test('the first wave plays the approved audition verbatim',()=>{
  const [id]=catalogue.wave[0];
  const audition=readFileSync(new URL('../试听/小深-轻声接话.wav',import.meta.url));
  assert.deepEqual(waveFile(id),audition);
});
