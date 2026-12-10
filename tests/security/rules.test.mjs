import {before,after,test} from 'node:test';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,updateDoc,serverTimestamp,writeBatch,deleteDoc,getDocs,collection} from 'firebase/firestore';
import fs from 'node:fs';
let env; const trip='trips/demo',sec=trip+'/sections/departure';
const google={firebase:{sign_in_provider:'google.com'}};
const db=id=>env.authenticatedContext(id,google).firestore();
let seq=0;async function membership(d,uid,kind){const id='membership'+(++seq),b=writeBatch(d);b.set(doc(d,trip+'/membershipEvents/'+id),{uid,kind,createdAt:serverTimestamp()});b.set(doc(d,trip+'/members/'+uid),kind==='JOINED'?{role:'MEMBER',membershipEventId:id,joinedAt:serverTimestamp()}:{role:'REVOKED',membershipEventId:id});return b.commit();}
async function statusChange(d,status){const id='status'+(++seq),b=writeBatch(d);b.set(doc(d,sec+'/statusEvents/'+id),{uid:'owner',status,createdAt:serverTimestamp()});b.update(doc(d,sec),{status,statusEventId:id});return b.commit();}
async function ballot(d,uid,revision,optionId='agree',proposalVersion=0){const ref=doc(d,sec+'/votes/'+uid),prev=(await getDoc(ref)).data(),eventId='event'+(++seq);const b=writeBatch(d);b.set(ref,{revision,optionId,proposalVersion,eventId,updatedAt:serverTimestamp()});b.set(doc(d,sec+'/voteEvents/'+eventId),{uid,revision,optionId,proposalVersion,previousOption:prev?.optionId??'',previousRevision:prev?.revision??0,previousVersion:prev?.proposalVersion??0,createdAt:serverTimestamp()});return b.commit();}
before(async()=>{env=await initializeTestEnvironment({projectId:'demo-trip-planner',firestore:{rules:fs.readFileSync('firestore.rules','utf8')}});await env.withSecurityRulesDisabled(async ctx=>{const d=ctx.firestore();await setDoc(doc(d,trip),{ownerId:'owner'});await setDoc(doc(d,trip+'/members/member'),{role:'MEMBER'});await setDoc(doc(d,sec),{title:'Departure',value:'06:00',revision:1,status:'OPEN'});});});
after(async()=>{await env?.cleanup();});
test('public section only, membership cannot be self assigned',async()=>{const guest=env.unauthenticatedContext().firestore();await assertSucceeds(getDoc(doc(guest,sec)));await assertFails(getDoc(doc(guest,trip)));await assertFails(setDoc(doc(db('outsider'),trip+'/members/outsider'),{role:'MEMBER'}));await assertSucceeds(setDoc(doc(db('outsider'),trip+'/requests/outsider'),{displayName:'Guest',createdAt:serverTimestamp()}));await assertFails(setDoc(doc(db('owner'),trip+'/members/outsider'),{role:'MEMBER'}));await assertSucceeds(membership(db('owner'),'outsider','JOINED'));});
test('vote identity, revision, locked state',async()=>{const d=db('member');const vote={revision:1,optionId:'agree',updatedAt:serverTimestamp()};await assertSucceeds(ballot(d,'member',1));await assertFails(setDoc(doc(d,sec+'/votes/owner'),vote));await assertFails(setDoc(doc(d,sec+'/votes/member'),{...vote,revision:2}));await assertFails(updateDoc(doc(d,sec),{status:'LOCKED'}));await assertSucceeds(statusChange(db('owner'),'LOCKED'));await assertFails(setDoc(doc(d,sec+'/votes/member'),vote));await assertSucceeds(statusChange(db('owner'),'OPEN'));await assertFails(ballot(d,'member',1,'neutral'));await assertFails(ballot(d,'member',1,'missing',1));});
test('private feedback and atomic proposal resolution',async()=>{const d=db('member'),o=db('owner'),p=sec+'/proposals/p1';await assertSucceeds(setDoc(doc(d,p),{authorId:'member',baseRevision:1,proposedValue:'05:30',reason:'Earlier',status:'PENDING',createdAt:serverTimestamp()}));await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),p)));await assertFails(updateDoc(doc(d,p),{status:'ACCEPTED'}));await assertFails(updateDoc(doc(o,p),{status:'ACCEPTED',resolvedAt:serverTimestamp(),resolvedBy:'owner'}));const batch=writeBatch(o);batch.update(doc(o,p),{status:'ACCEPTED',resolvedAt:serverTimestamp(),resolvedBy:'owner'});batch.update(doc(o,sec),{value:'05:30',revision:2,status:'OPEN',acceptedProposalId:'p1'});await assertSucceeds(batch.commit());await assertFails(setDoc(doc(d,sec+'/votes/member'),{revision:1,optionId:'agree',updatedAt:serverTimestamp()}));});

test('organizer can revoke membership; revoked member loses feedback access',async()=>{const o=db('owner'),m=db('outsider');await assertSucceeds(getDocs(collection(m,sec+'/proposals')));await assertSucceeds(getDocs(collection(m,trip+'/members')));await assertFails(deleteDoc(doc(m,trip+'/members/member')));await assertSucceeds(getDocs(collection(o,trip+'/members')));await assertFails(deleteDoc(doc(o,trip+'/members/outsider')));await assertSucceeds(membership(o,'outsider','REVOKED'));await assertFails(getDocs(collection(m,sec+'/proposals')));await assertFails(setDoc(doc(m,sec+'/votes/outsider'),{revision:2,optionId:'agree',updatedAt:serverTimestamp()}));});

test('Google profile belongs to active member; guest cannot read directory',async()=>{
 const m=env.authenticatedContext('member',{...google,name:'Member A',picture:'https://lh3.googleusercontent.com/a/test'}).firestore();
 const profile=trip+'/profiles/member',data={displayName:'Member A',photoURL:'https://lh3.googleusercontent.com/a/test'};
 await assertSucceeds(setDoc(doc(m,profile),data));
 await assertFails(setDoc(doc(m,profile),{...data,displayName:'Fake name'}));
 await assertFails(setDoc(doc(m,trip+'/profiles/owner'),data));
 await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),profile)));
 await assertSucceeds(getDoc(doc(db('owner'),profile)));
});
test('self leave requires immutable matching event in atomic batch; can reapply',async()=>{
 const m=db('member'),o=db('owner'),membership=trip+'/members/member',event=trip+'/departures/leave1';
 await assertFails(updateDoc(doc(m,membership),{role:'LEFT',departureId:'leave1'}));
 await assertFails(setDoc(doc(m,event),{uid:'member',createdAt:serverTimestamp()}));
 await assertFails(deleteDoc(doc(m,membership)));
 const batch=writeBatch(m);batch.set(doc(m,event),{uid:'member',createdAt:serverTimestamp()});batch.set(doc(m,membership),{role:'LEFT',departureId:'leave1'});await assertSucceeds(batch.commit());
 await assertFails(getDocs(collection(m,sec+'/votes')));
 await assertFails(getDocs(collection(m,trip+'/departures')));
 await assertSucceeds(getDoc(doc(o,event)));
 await assertFails(deleteDoc(doc(o,event)));
 await assertSucceeds(setDoc(doc(m,trip+'/requests/member'),{displayName:'Member A',createdAt:serverTimestamp()}));
 const join=writeBatch(o);join.set(doc(o,trip+'/membershipEvents/rejoin'),{uid:'member',kind:'JOINED',createdAt:serverTimestamp()});join.set(doc(o,membership),{role:'MEMBER',membershipEventId:'rejoin',joinedAt:serverTimestamp()});await assertSucceeds(join.commit());
 await assertSucceeds(getDoc(doc(m,event)));
});

test('one ballot across proposals, audit is immutable and owner-only',async()=>{const m=db('member'),o=db('owner');const p=sec+'/proposals/p2';await assertSucceeds(setDoc(doc(m,p),{authorId:'member',baseRevision:2,proposedValue:'06:15',reason:'',status:'PENDING',createdAt:serverTimestamp()}));await assertSucceeds(ballot(m,'member',2,'p2',1));await assertSucceeds(ballot(m,'member',2));await assertFails(deleteDoc(doc(m,sec+'/votes/member')));await assertFails(getDocs(collection(m,sec+'/voteEvents')));const audit=await assertSucceeds(getDocs(collection(o,sec+'/voteEvents')));await assertFails(deleteDoc(audit.docs[0].ref));await assertFails(ballot(m,'member',2,'p2',2));await assertFails(setDoc(doc(m,sec+'/comments/new'),{authorId:'member',revision:2,body:'old',createdAt:serverTimestamp()}));});

test('proposal editing preserves support for reason-only changes, invalidates old version after content edit',async()=>{
 const m=db('member'),o=db('owner'),p=sec+'/proposals/p2',ref=doc(m,p);
 async function edit(d,uid,value,reason,version,id){const prior=(await getDoc(doc(d,p))).data();const b=writeBatch(d);b.update(doc(d,p),{proposedValue:value,reason,version,editId:id});b.set(doc(d,p+'/edits/'+id),{authorId:uid,createdAt:serverTimestamp(),previousValue:prior.proposedValue,previousReason:prior.reason,previousVersion:prior.version??1,value,reason,version});return b.commit();}
 await assertSucceeds(ballot(m,'member',2,'p2',1));
 await assertFails(updateDoc(ref,{proposedValue:'06:30'}));
 await assertFails(edit(o,'owner','06:30','',2,'foreign'));
 await assertFails(edit(m,'member','06:30','',1,'noBump'));
 await assertSucceeds(edit(m,'member','06:15','New reason',1,'reason'));
 await assertSucceeds(ballot(o,'owner',2,'p2',1));
 await assertSucceeds(edit(m,'member','06:30','New reason',2,'content'));
 await assertFails(ballot(o,'owner',2,'p2',1));
 await assertSucceeds(ballot(o,'owner',2,'p2',2));
 await assertFails(deleteDoc(doc(m,p+'/edits/content')));
 await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(),p+'/edits')));
 await assertSucceeds(getDocs(collection(o,p+'/edits')));
 await assertSucceeds(statusChange(o,'LOCKED'));
 await assertFails(edit(m,'member','06:45','',3,'locked'));
 await assertSucceeds(statusChange(o,'OPEN'));
});

test('complete multi-account decision flow: atomic proposal and ballot, private audit, locked accept, withdrawal',async()=>{
 const m=db('member'),o=db('owner'),guest=env.unauthenticatedContext().firestore(),p=sec+'/proposals/flow';
 const prior=(await getDoc(doc(m,sec+'/votes/member'))).data();
 const eventId='flowEvent',proposal={authorId:'member',baseRevision:2,proposedValue:'06:40',reason:'',status:'PENDING',createdAt:serverTimestamp()};
 const vote={revision:2,optionId:'flow',proposalVersion:1,eventId,updatedAt:serverTimestamp()};
 const event={uid:'member',revision:2,optionId:'flow',proposalVersion:1,previousOption:prior?.optionId??'',previousRevision:prior?.revision??0,previousVersion:prior?.proposalVersion??0,createdAt:serverTimestamp()};
 await assertFails(setDoc(doc(m,sec+'/votes/member'),vote));
 await assertFails(setDoc(doc(m,sec+'/voteEvents/'+eventId),event));
 const batch=writeBatch(m);batch.set(doc(m,p),proposal);batch.set(doc(m,sec+'/votes/member'),vote);batch.set(doc(m,sec+'/voteEvents/'+eventId),event);await assertSucceeds(batch.commit());
 await assertSucceeds(ballot(o,'owner',2,'flow',1));
 await assertFails(getDocs(collection(guest,sec+'/votes')));
 await assertFails(getDocs(collection(m,sec+'/voteEvents')));
 await assertSucceeds(getDoc(doc(o,sec+'/voteEvents/'+eventId)));
 await assertSucceeds(statusChange(o,'LOCKED'));
 const accept=()=>{const b=writeBatch(o);b.update(doc(o,p),{status:'ACCEPTED',resolvedAt:serverTimestamp(),resolvedBy:'owner'});b.update(doc(o,sec),{value:'06:40',revision:3,status:'OPEN',acceptedProposalId:'flow'});return b.commit();};
 await assertFails(accept());await assertFails(ballot(m,'member',2));await assertSucceeds(statusChange(o,'OPEN'));
 await assertSucceeds(updateDoc(doc(m,p),{status:'WITHDRAWN',withdrawnAt:serverTimestamp()}));await assertFails(ballot(o,'owner',2,'flow',1));await assertFails(accept());
 await assertSucceeds(ballot(m,'member',2));await assertSucceeds(ballot(o,'owner',2));
});

test('new activity events require atomic writes and are immutable',async()=>{const o=db('owner'),m=db('member');await assertFails(updateDoc(doc(o,sec),{status:'LOCKED'}));await assertFails(setDoc(doc(o,sec+'/statusEvents/forged'),{uid:'owner',status:'LOCKED',createdAt:serverTimestamp()}));await assertSucceeds(statusChange(o,'LOCKED'));await assertSucceeds(getDocs(collection(m,sec+'/statusEvents')));await assertSucceeds(statusChange(o,'OPEN'));await assertFails(setDoc(doc(o,trip+'/membershipEvents/forged'),{uid:'member',kind:'JOINED',createdAt:serverTimestamp()}));await assertSucceeds(getDocs(collection(m,trip+'/membershipEvents')));});

test('online trip creation restricted to existing organizer, atomic owner record, public metadata and archive',async()=>{await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),'trips/toc-tien-thi-vai-20261212'),{ownerId:'owner'});});const o=db('owner'),m=db('member'),g=env.unauthenticatedContext().firestore(),id='online-test';const data={ownerId:'owner',title:'Test',date:'2026-12-12',summary:'Public draft',state:'ACTIVE',createdAt:serverTimestamp()};await assertFails(setDoc(doc(o,'onlineTrips/'+id),data));await assertFails(setDoc(doc(o,'trips/'+id),{ownerId:'owner'}));const make=(d,uid)=>{const b=writeBatch(d);b.set(doc(d,'onlineTrips/'+id),{...data,ownerId:uid});b.set(doc(d,'trips/'+id),{ownerId:uid});return b.commit();};await assertFails(make(m,'member'));await assertSucceeds(make(o,'owner'));await assertSucceeds(getDoc(doc(g,'onlineTrips/'+id)));await assertFails(getDoc(doc(g,'trips/'+id)));await assertFails(updateDoc(doc(m,'onlineTrips/'+id),{state:'ARCHIVED'}));await assertFails(updateDoc(doc(o,'onlineTrips/'+id),{ownerId:'member'}));await assertSucceeds(updateDoc(doc(o,'onlineTrips/'+id),{state:'ARCHIVED'}));await assertSucceeds(updateDoc(doc(o,'onlineTrips/'+id),{state:'ACTIVE'}));await assertFails(deleteDoc(doc(o,'onlineTrips/'+id)));});

test('online itinerary: public reads, owner-only edits, archived protection and section preservation',async()=>{const o=db('owner'),m=db('member'),g=env.unauthenticatedContext().firestore(),path='onlineTrips/online-test/activities/a1',v={title:'Breakfast',time:'07:00–07:30',location:'A',detail:'Food',reviewable:true,position:0};await assertFails(setDoc(doc(m,path),v));await assertFails(setDoc(doc(o,path),{...v,time:'29:00'}));await assertSucceeds(setDoc(doc(o,path),v));await assertSucceeds(getDoc(doc(g,path)));await assertFails(updateDoc(doc(m,path),{position:1}));await assertSucceeds(updateDoc(doc(o,path),{position:1}));await assertSucceeds(updateDoc(doc(o,'onlineTrips/online-test'),{state:'ARCHIVED'}));await assertFails(updateDoc(doc(o,path),{title:'Changed'}));await assertFails(deleteDoc(doc(o,path)));await assertSucceeds(updateDoc(doc(o,'onlineTrips/online-test'),{state:'ACTIVE'}));await assertSucceeds(deleteDoc(doc(o,path)));await assertSucceeds(setDoc(doc(o,path),v));await env.withSecurityRulesDisabled(async ctx=>{await setDoc(doc(ctx.firestore(),'trips/online-test/sections/a1'),{title:'Breakfast',value:'07:00',revision:1,status:'OPEN'});});await assertFails(deleteDoc(doc(o,path)));await assertFails(updateDoc(doc(o,path),{title:'Changed'}));});

test('online collaboration section must match a real reviewable activity and archive blocks decisions',async()=>{const o=db('owner'),m=db('member'),id='online-test',p='onlineTrips/'+id+'/activities/collab',s='trips/'+id+'/sections/collab';const a={title:'Lunch',time:'12:00',location:'A',detail:'Food',reviewable:true,position:2};const section={title:'Lunch',value:'12:00 — Food',revision:1,status:'OPEN'};await assertFails(setDoc(doc(o,s),section));await assertSucceeds(setDoc(doc(o,p),a));await assertFails(setDoc(doc(m,s),section));await assertFails(setDoc(doc(o,s),{...section,title:'Wrong'}));await assertSucceeds(setDoc(doc(o,s),section));await assertSucceeds(updateDoc(doc(o,p),{position:3}));await assertFails(updateDoc(doc(o,p),{detail:'Changed'}));await assertFails(deleteDoc(doc(o,p)));await assertSucceeds(updateDoc(doc(o,'onlineTrips/'+id),{state:'ARCHIVED'}));await assertFails(setDoc(doc(o,s+'/proposals/p1'),{authorId:'owner',baseRevision:1,proposedValue:'13:00 — Food',reason:'',status:'PENDING',createdAt:serverTimestamp()}));await assertSucceeds(updateDoc(doc(o,'onlineTrips/'+id),{state:'ACTIVE'}));await assertSucceeds(setDoc(doc(o,s+'/proposals/p1'),{authorId:'owner',baseRevision:1,proposedValue:'13:00 — Food',reason:'',status:'PENDING',createdAt:serverTimestamp()}));});

test('online resources are public, owner-managed and read-only when archived',async()=>{const o=db('owner'),m=db('member'),g=env.unauthenticatedContext().firestore(),p='onlineTrips/online-test/resources/r1',v={kind:'LINK',title:'Guide',detail:'Public guide',url:'https://example.com/guide'};await assertFails(setDoc(doc(m,p),v));await assertFails(setDoc(doc(o,p),{...v,url:'javascript:alert(1)'}));await assertFails(setDoc(doc(o,p),{...v,kind:'CHECKLIST'}));await assertSucceeds(setDoc(doc(o,p),v));await assertSucceeds(getDoc(doc(g,p)));await assertSucceeds(getDocs(collection(g,'onlineTrips/online-test/resources')));await assertFails(updateDoc(doc(m,p),{title:'Changed'}));await assertSucceeds(updateDoc(doc(o,p),{title:'Updated'}));await assertSucceeds(updateDoc(doc(o,'onlineTrips/online-test'),{state:'ARCHIVED'}));await assertFails(deleteDoc(doc(o,p)));await assertFails(updateDoc(doc(o,p),{title:'Archived edit'}));await assertSucceeds(updateDoc(doc(o,'onlineTrips/online-test'),{state:'ACTIVE'}));await assertSucceeds(deleteDoc(doc(o,p)));await assertSucceeds(setDoc(doc(o,p),{kind:'CHECKLIST',title:'Water',detail:'',url:''}));});

test('online lifecycle enforces transitions and separates planning from voting',async()=>{const o=db('owner'),m=db('member'),p='onlineTrips/online-test',a=p+'/activities/lifecycle',v={title:'Start',time:'06:00',location:'A',detail:'Go',reviewable:true,position:8},s='trips/online-test/sections/lifecycle';await assertFails(updateDoc(doc(o,p),{state:'COMPLETED'}));await assertFails(updateDoc(doc(m,p),{state:'PLANNING'}));await assertSucceeds(updateDoc(doc(o,p),{state:'PLANNING'}));await assertSucceeds(setDoc(doc(o,a),v));await assertFails(setDoc(doc(o,s),{title:'Start',value:'06:00 — Go',revision:1,status:'OPEN'}));await assertSucceeds(updateDoc(doc(o,p),{state:'REVIEW'}));await assertFails(updateDoc(doc(o,a),{position:9}));await assertSucceeds(setDoc(doc(o,s),{title:'Start',value:'06:00 — Go',revision:1,status:'OPEN'}));await assertSucceeds(updateDoc(doc(o,p),{state:'FINALIZED'}));await assertFails(setDoc(doc(o,s+'/proposals/p'),{authorId:'owner',baseRevision:1,proposedValue:'07:00 — Go',reason:'',status:'PENDING',createdAt:serverTimestamp()}));await assertFails(updateDoc(doc(o,p),{title:'Changed'}));await assertFails(setDoc(doc(m,'trips/online-test/requests/member'),{displayName:'Member',createdAt:serverTimestamp()}));await assertSucceeds(updateDoc(doc(o,p),{state:'IN_PROGRESS'}));await assertFails(updateDoc(doc(o,p),{state:'ARCHIVED'}));await assertSucceeds(updateDoc(doc(o,p),{state:'COMPLETED'}));await assertSucceeds(updateDoc(doc(o,p),{state:'ARCHIVED'}));await assertSucceeds(updateDoc(doc(o,p),{state:'ACTIVE'}));});
