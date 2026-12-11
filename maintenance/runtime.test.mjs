import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';
const {resolveRuntime}=createRequire(import.meta.url)('./runtime.cjs');
test('runtime selection keeps data separate, honors explicit override and refuses damaged state',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'qqtk-runtime-')),other=path.join(root,'Program Files','DSH rc3');
 assert.equal(resolveRuntime(root,{}).runtimeRoot,root);fs.mkdirSync(path.join(root,'data/maintenance'),{recursive:true});const state=path.join(root,'data/maintenance/host-runtime.json');
 fs.writeFileSync(state,'\uFEFF'+JSON.stringify({schemaVersion:1,runtimeRoot:other}));assert.equal(resolveRuntime(root,{}).runtimeRoot,other);assert.equal(resolveRuntime(root,{DSH_CHARACTER_HOST_ROOT:root}).runtimeRoot,root);
 fs.writeFileSync(state,'invalid');assert.throws(()=>resolveRuntime(root,{}));assert.equal(resolveRuntime(root,{DSH_RUNTIME_ROOT:other}).runtimeRoot,other);
 assert.throws(()=>resolveRuntime(root,{DSH_RUNTIME_ROOT:'relative'}),/absolute/);
});
test('maintenance composes and starts the candidate with the selected runtime, never the install root Host',()=>{
 // After a runtime move (host-runtime.json) the install root may still hold an
 // older Host, e.g. 0.2.1, which cannot compose a 0.2.2-only Character.
 const manage=fs.readFileSync(new URL('./manage.ps1',import.meta.url),'utf8'),cli=String.raw`'resources\runtime\cli\bin\dsh.cmd'`;
 assert(!manage.includes('(Join-Path $taskRoot '+cli),'composition must not use the install root CLI');
 assert(manage.includes('(Join-Path $taskRuntime '+cli+') --profile qqbot-validation --dump-config'));
 assert(manage.includes("$taskExe = Join-Path $taskRuntime 'DeepSeek Harness.exe'"));
});
test('DeployValidated is unattended and waits for Gateway readiness of the new Host process',()=>{
 const manage=fs.readFileSync(new URL('./manage.ps1',import.meta.url),'utf8');
 // A renamed Profile's modules directory must be rebuilt without a TTY prompt.
 assert(manage.includes('install --frozen-lockfile --ignore-scripts --offline --config.confirm-modules-purge=false'));
 // DSH 0.2.2 prints no QQ ready line; Remote Ops records readiness with the Host pid.
 assert(manage.includes("$taskHealthFile = Join-Path $taskState 'qq-health.json'"));
 assert(manage.includes("$taskHealth.detail -eq 'ready'")&&manage.includes('[int64]$taskHealth.at -ge $taskStartedAt'),'a health record from before this start is stale');
 assert(manage.includes('($taskPids -contains [int]$taskHealth.pid)'),'the record must come from a process of the selected Host');
 const start=manage.indexOf('function Start-TaskHost'),stamp=manage.indexOf('$taskStartedAt =',start),launch=manage.indexOf('Start-Process -FilePath $taskExe',start);
 assert(start>0&&stamp>start&&stamp<launch,'the start time is taken before launching');
});
test('maintenance scripts decode Node JSON output as UTF-8 before parsing it',()=>{
 // A Chinese Preset name in `ops.cjs health` made Windows PowerShell 5.1 (GBK console)
 // fail ConvertFrom-Json; the readiness loop swallowed it and rolled back a ready Host.
 for(const name of ['manage.ps1','watchdog.ps1']){
  const s=fs.readFileSync(new URL('./'+name,import.meta.url),'utf8'),set=s.indexOf('[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false'),parse=s.indexOf('ConvertFrom-Json');
  assert(set>0&&parse>set,name+' sets UTF-8 before its first JSON parse');
 }
});
test('SwitchCharacter stops, repoints, restarts and verifies, and falls back to the previous character on failure',()=>{
 const manage=fs.readFileSync(new URL('./manage.ps1',import.meta.url),'utf8');
 assert(/ValidateSet\([^)]*'SwitchCharacter'/.test(manage),'SwitchCharacter is a valid action');
 const queue=manage.split('\n').find(line=>line.includes('Unsupported queued action'));
 assert(queue&&!queue.includes('SwitchCharacter'),'a switch is never queued; the watchdog runs it synchronously');
 assert(manage.includes("elseif ($Action -eq 'SwitchCharacter')"));
 const slice=(name)=>{const from=manage.indexOf('function '+name);assert(from>=0,name+' is a named function');const next=manage.indexOf('\nfunction ',from+10);return manage.slice(from,next<0?manage.length:next);};
 const flow=slice('Invoke-CharacterSwitch'),at=(text,from=0)=>{const i=flow.indexOf(text,from);assert(i>=0,text+' is in the switch flow');return i;};
 const recovery=at('Restore-TaskCharacter'),pending=at("'pending'",recovery),check=at("'check'",pending),stop=at('Stop-TaskHost',check),apply=at("'apply'",stop),stamp=at('$taskStartedAt =',apply),launch=at('Start-TaskHost',stamp),verify=at("Wait-TaskCharacterServed $taskStartedAt 'target'",launch),fail=at('catch',verify),ok=at("'ok'",fail);
 assert(recovery<pending&&pending<check&&check<stop&&stop<apply&&apply<stamp&&stamp<launch&&launch<verify&&verify<fail&&fail<ok,'recovery precedes new requests, and success is recorded outside rollback handling');
 const normalStop=slice('Stop-TaskHost {');assert(normalStop.indexOf('Wait-TaskIdle')<normalStop.indexOf('Stop-TaskHostProcesses'));
 assert(slice('Wait-TaskCharacterServed').includes("'verify'"));
 // Failure: restore, then record what happened and whether the previous character is back.
 const restore=at('Restore-TaskCharacter',fail),finish=at("'finish'",restore);assert(restore<finish&&finish<ok);
 // Restore stops only this attempt's Host, then reverts the link, then starts the previous character.
 const undo=slice('Restore-TaskCharacter'),stopNew=undo.indexOf('Stop-TaskHostProcesses'),revert=undo.indexOf("'revert'"),restart=undo.indexOf('Start-TaskHost'),ready=undo.indexOf("Wait-TaskCharacterServed $taskStartedAt 'previous'");
 assert(stopNew>=0&&stopNew<revert&&revert<restart&&restart<ready,'shutdown precedes revert, and rollback verifies the previous Host after restart');
 assert(slice('Stop-TaskHostProcesses').includes("throw 'Harness did not stop.'"));
 assert(flow.includes('Format-SwitchReason')&&slice('Format-SwitchReason').includes('\"'),'the failure reason is stripped of double quotes before it becomes a native argument');
 assert(!/Backup-TaskProfile/.test(flow),'a switch makes no Profile backup');
});
test('the watchdog runs a requested switch outside the maintenance lock and does not count it as a start',()=>{
 const watchdog=fs.readFileSync(new URL('./watchdog.ps1',import.meta.url),'utf8'),lines=watchdog.split('\n');
 const index=lines.findIndex(line=>line.includes('-Action SwitchCharacter'));assert(index>0,'the watchdog triggers SwitchCharacter');
 assert(lines[index].includes('character-switch.json'),'only when a request file exists');
 assert(lines[index].includes('$taskSwitchJournal')&&watchdog.includes("Join-Path $taskState 'character-switch.inprogress.json'"),'an interrupted journal triggers recovery');
 assert(!lines[index].includes('-Queue')&&!lines[index].includes('$taskStarts'),'synchronous and not a counted start');
 const lock=watchdog.indexOf('$taskGuard=[IO.File]::Open'),release=watchdog.indexOf('finally { if($taskGuard){$taskGuard.Dispose()} }'),offset=lines.slice(0,index).join('\n').length;
 assert(lock>0&&release>lock&&offset>release,'the call comes after the maintenance lock try/finally');
 assert(watchdog.indexOf('if (Test-Path -LiteralPath $taskSwitchJournal)')<watchdog.indexOf('Start-Process -FilePath $taskExe'),'the journal gates a restart while the lock is held');
 assert(lines.findIndex(line=>line.includes('-Action Restart'))>index,'the switch and queued restart are mutually exclusive');
});

test('hostLayout: a macOS app bundle or its Contents; any other folder keeps the Windows layout',()=>{
 const {hostLayout}=createRequire(import.meta.url)('./runtime.cjs');
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'qqtk-layout-')),app=path.join(base,'DeepSeek Harness.app'),contents=path.join(app,'Contents');
 try{
  fs.mkdirSync(path.join(contents,'MacOS'),{recursive:true});
  for(const root of [app,contents]){const l=hostLayout(root,'darwin');
   assert.equal(l.bundle,true);assert.equal(l.root,contents);assert.equal(l.exe,path.join(contents,'MacOS','DeepSeek Harness'));assert.equal(l.archive,path.join(contents,'Resources','app.asar'));}
  const flat=hostLayout(base,'darwin');assert.equal(flat.bundle,false);assert.equal(flat.exe,path.join(base,'DeepSeek Harness.exe'));assert.equal(flat.archive,path.join(base,'resources','app.asar'));
  assert.equal(hostLayout(app,'win32').bundle,false,'Windows never reads an app bundle');
 }finally{fs.rmSync(base,{recursive:true,force:true});}
});
