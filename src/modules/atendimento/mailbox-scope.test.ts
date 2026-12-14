import {expect,it} from 'vitest';
import {mailboxScope} from './mailbox-scope';
const base={organizationId:'org',userId:'operator',canManage:false,view:'GENERAL'};
it('lets operators see the general mailbox and scopes their own mailbox',()=>{expect(mailboxScope(base).assignedToId).toBeUndefined();expect(mailboxScope({...base,view:'MINE'}).assignedToId).toBe('operator');for(const view of ['WAITING','RESOLVED','SPAM','ARCHIVED','TRASH'])expect(mailboxScope({...base,view}).assignedToId).toBe('operator');});
it('keeps client, collaborator, status and archive filters independent',()=>{const where=mailboxScope({...base,canManage:true,view:'SPAM',assignedToId:'person',clientId:'client'});expect(where).toMatchObject({organizationId:'org',source:{in:['GMAIL','MANUAL']},assignedToId:'person',clientId:'client',status:'SPAM'});expect(mailboxScope({...base,canManage:true,view:'RESOLVED',assignedToId:'person'}).status).toBe('RESOLVED');expect(mailboxScope({...base,view:'ARCHIVED'}).history).toEqual({some:{type:'MAILBOX_ARCHIVED'},none:{type:'MAILBOX_TRASHED'}});});
it('scopes unidentified clients and always keeps My Mailbox owned by the authenticated user',()=>{expect(mailboxScope({...base,view:'MINE',assignedToId:'other',clientId:'UNIDENTIFIED'})).toMatchObject({assignedToId:'operator',clientId:null});});

it("excludes trash from active folders and shows all statuses in Trash",()=>{expect(mailboxScope(base).history).toEqual({none:{type:{in:["MAILBOX_ARCHIVED","MAILBOX_TRASHED"]}}});const trash=mailboxScope({...base,view:"TRASH"});expect(trash.history).toEqual({some:{type:"MAILBOX_TRASHED"}});expect(trash.status).toBeUndefined();});

it.each(['ACCOUNTS_RECEIVABLE','ACCOUNTS_PAYABLE'])('removes resolved tickets from %s without removing them from global folders',box=>{
 const queue=mailboxScope({...base,box,clientId:'client',portfolio:'MINE',search:'invoice'});
 expect(queue.AND).toContainEqual({routingArea:box,status:{not:'RESOLVED'}});
 expect(queue.clientId).toBe('client');expect(queue.OR).toHaveLength(4);expect(queue.AND).toHaveLength(2);
 const general=mailboxScope(base);expect(general.status).toEqual({not:'SPAM'});expect(general.AND).toBeUndefined();
 const completed=mailboxScope({...base,view:'RESOLVED'});expect(completed.status).toBe('RESOLVED');expect(completed.AND).toBeUndefined();
});

it("keeps a creator’s sent conversations accessible even without a client in their portfolio",()=>{const scope=mailboxScope({organizationId:"org",userId:"creator",canManage:false,view:"SENT",portfolio:"MINE"});expect(scope.history).toMatchObject({some:{type:"GMAIL_NEW_MESSAGE_SENT",userId:"creator"}});expect(scope.assignedToId).toBeUndefined();expect(scope.AND).toBeUndefined();expect(scope.organizationId).toBe("org");});
