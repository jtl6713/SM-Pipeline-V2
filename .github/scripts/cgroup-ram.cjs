'use strict';
// Linux os.freemem() can report the host outside our cgroup. Use the smaller
// of host free RAM and the actual remaining kernel-enforced allowance in CI.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
if(process.env.CI!=='true'||process.platform!=='linux')throw Error('Linux CI only');
const group=fs.readFileSync('/proc/self/cgroup','utf8').trim().match(/^0::(\/.*)$/m);
const base=path.join('/sys/fs/cgroup',group[1]);
const read=k=>Number(fs.readFileSync(path.join(base,'memory.'+k),'utf8').trim());
if(read('max')!==5*1024**3 || read('swap.max')!==0)throw Error('kernel limit missing');
const free=os.freemem;
os.freemem=()=>Math.min(free(),Math.max(0,read('max')-read('current')));
